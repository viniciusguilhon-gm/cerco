# CERCO: modela colete (3 niveis), capacete (3 niveis) e calcas (jeans, cargo, moletom, bermuda)
# encaixados no corpo do boneco. Uso: blender -b --factory-startup -P equip.py -- corpo.gltf saida.glb
import bpy, bmesh, sys, math
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

args = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT = args[0], args[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC, merge_vertices=True)
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
body = max((o for o in bpy.data.objects if o.type == 'MESH'), key=lambda o: len(o.data.vertices))
olhos = next((o for o in bpy.data.objects if o.type == 'MESH' and o.name.lower().startswith('eye') and 'brow' not in o.name.lower()), None)
OSSO = {b.name: (arm.matrix_world @ b.head_local, arm.matrix_world @ b.tail_local) for b in arm.data.bones}
bm0 = bmesh.new(); bm0.from_mesh(body.data); bm0.verts.ensure_lookup_table(); bm0.faces.ensure_lookup_table()
TREE = BVHTree.FromBMesh(bm0)
GI = {g.name: g.index for g in body.vertex_groups}
def peso(i, nomes):
    s = 0
    for g in body.data.vertices[i].groups:
        if body.vertex_groups[g.group].name in nomes: s += g.weight
    return s
COL = bpy.context.scene.collection
TAU = math.pi * 2
def lerp(a, b, t): return a + (b - a) * t
def sstep(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a))); return t * t * (3 - 2 * t)

# ---------------- medidas do corpo ----------------
cab = [body.data.vertices[i].co.copy() for i in range(len(body.data.vertices)) if peso(i, {'Head'}) > 0.5]
HX = max(abs(p.x) for p in cab); HY0 = min(p.y for p in cab); HY1 = max(p.y for p in cab); HTOP = max(p.z for p in cab)
if olhos:
    ev = [olhos.matrix_world @ v.co for v in olhos.data.vertices]
    EYEZ = sum(p.z for p in ev) / len(ev); EYEY = min(p.y for p in ev)
else:
    EYEZ = HTOP - 0.11; EYEY = HY0 + 0.02
frente = [p for p in cab if p.y < (HY0 + HY1) / 2 - 0.03 and abs(p.x) < 0.03]
CHIN = min(frente, key=lambda p: p.z)
PEL = OSSO['pelvis'][0]; SP3 = OSSO['spine_03']; KNEE = OSSO['calf_l'][0].z; FOOTZ = OSSO['foot_l'][0].z
print('MEDIDAS head', round(HX, 3), round(HY0, 3), round(HY1, 3), round(HTOP, 3), 'eye', round(EYEZ, 3), 'chin', CHIN, 'pelvis', PEL.z, 'knee', KNEE)

# ---------------- materiais ----------------
def lin(c):
    c = c / 255.0
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
def material(nome, hexa, rug=0.85, met=0.0):
    m = bpy.data.materials.get(nome)
    if m: return m
    m = bpy.data.materials.new(nome)
    try: m.use_nodes = True
    except Exception: pass
    h = hexa.lstrip('#'); rgb = [lin(int(h[i:i + 2], 16)) for i in (0, 2, 4)]
    bs = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None) if m.node_tree else None
    if bs:
        bs.inputs['Base Color'].default_value = (*rgb, 1)
        bs.inputs['Roughness'].default_value = rug
        bs.inputs['Metallic'].default_value = met
    m.diffuse_color = (*rgb, 1)
    return m

# ---------------- ajudantes de malha ----------------
def objeto(nome, bm, mat, liso=True):
    for f in bm.faces: f.smooth = liso
    me = bpy.data.meshes.new(nome); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(nome, me); COL.objects.link(o); o.data.materials.append(mat)
    return o
def modif(o, tipo, **kw):
    m = o.modifiers.new(tipo.lower(), tipo)
    for k, v in kw.items(): setattr(m, k, v)
    return m
def aplicar(o):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    o.modifiers.clear(); old = o.data; o.data = me; bpy.data.meshes.remove(old)
def afiar(o, graus=40):
    bm = bmesh.new(); bm.from_mesh(o.data)
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(graus): e.smooth = False
    bm.to_mesh(o.data); bm.free()
def casca_solida(o, grossura, desloc=1.0, chanfro=0.0, par=False):
    modif(o, 'SOLIDIFY', thickness=grossura, offset=desloc, use_rim=True, use_even_offset=par)
    if chanfro: modif(o, 'BEVEL', width=chanfro, segments=2, limit_method='ANGLE', angle_limit=math.radians(35))
    aplicar(o); afiar(o)
    return o
def juntar(nome, objs):
    objs = [o for o in objs if o]
    with bpy.context.temp_override(active_object=objs[0], selected_editable_objects=objs, object=objs[0]):
        bpy.ops.object.join()
    objs[0].name = nome; objs[0].data.name = nome
    return objs[0]
def uv_metros(bm, escala=2.0):
    uv = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        for l in f.loops:
            p = l.vert.co
            if abs(n.z) > 0.7: l[uv].uv = (p.x * escala, p.y * escala)
            elif abs(n.x) > abs(n.y): l[uv].uv = (p.y * escala, p.z * escala)
            else: l[uv].uv = (p.x * escala, p.z * escala)
def grade(pts, fechado_u=False, mat=None, nome='grade', liso=True, para_fora=None):
    """pts[v][u] -> malha de quads. para_fora: ponto de referencia; vira as faces para longe dele."""
    bm = bmesh.new(); nv = len(pts); nu = len(pts[0])
    V = [[bm.verts.new(p) for p in linha] for linha in pts]
    uu = nu if fechado_u else nu - 1
    for j in range(nv - 1):
        for i in range(uu):
            i2 = (i + 1) % nu
            try: bm.faces.new((V[j][i], V[j][i2], V[j + 1][i2], V[j + 1][i]))
            except ValueError: pass
    bm.normal_update()
    if para_fora is not None:
        bm.faces.ensure_lookup_table()
        if len(bm.faces):
            f = bm.faces[len(bm.faces) // 2]
            ref = para_fora(f.calc_center_median()) if callable(para_fora) else para_fora
            if f.normal.dot(f.calc_center_median() - ref) < 0:
                bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    uv_metros(bm)
    return objeto(nome, bm, mat, liso)
def caixa(nome, centro, ex, ey, ez, tam, mat, chanfro=0.004):
    """caixa com eixos proprios (ex, ey, ez unitarios) e tamanho (sx, sy, sz)"""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    M = Matrix((
        (ex.x * tam[0], ey.x * tam[1], ez.x * tam[2], centro.x),
        (ex.y * tam[0], ey.y * tam[1], ez.y * tam[2], centro.y),
        (ex.z * tam[0], ey.z * tam[1], ez.z * tam[2], centro.z),
        (0, 0, 0, 1)))
    bmesh.ops.transform(bm, matrix=M, verts=bm.verts)
    if chanfro:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=chanfro, segments=2, affect='EDGES', profile=0.5, clamp_overlap=True)
    uv_metros(bm)
    o = objeto(nome, bm, mat, liso=False); afiar(o, 30)
    for p in o.data.polygons: p.use_smooth = True
    return o
def varrer(nome, pts, normais, larg, alt, mat, fechar=True):
    """fita retangular seguindo a linha pts (normais = 'para fora' em cada ponto)"""
    bm = bmesh.new(); aneis = []
    n = len(pts)
    for k in range(n):
        T = (pts[min(k + 1, n - 1)] - pts[max(k - 1, 0)]).normalized()
        N = (normais[k] - T * normais[k].dot(T)).normalized()
        Bv = T.cross(N).normalized()
        p = pts[k]
        cs = [p + Bv * (-larg / 2), p + Bv * (larg / 2), p + Bv * (larg / 2) + N * alt, p + Bv * (-larg / 2) + N * alt]
        aneis.append([bm.verts.new(c) for c in cs])
    for k in range(n - 1):
        a, b = aneis[k], aneis[k + 1]
        for q in range(4):
            bm.faces.new((a[q], a[(q + 1) % 4], b[(q + 1) % 4], b[q]))
    if fechar:
        bm.faces.new(aneis[0][::-1]); bm.faces.new(aneis[-1])
    bm.normal_update()
    # garante normais para fora
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    uv_metros(bm)
    o = objeto(nome, bm, mat, liso=False); afiar(o, 50)
    for p in o.data.polygons: p.use_smooth = True
    return o
def fora_do_corpo(p, folga):
    loc, nrm, idx, d = TREE.find_nearest(p)
    if loc is None: return p
    v = p - loc
    if v.dot(nrm) < folga: return loc + nrm * folga
    return p
def bezier(a, b, c, n=12):
    return [a * (1 - t) ** 2 + b * 2 * (1 - t) * t + c * t * t for t in [k / (n - 1) for k in range(n)]]

# ---------------- campo em volta de um eixo: raio do corpo em cada angulo ----------------
class Campo:
    """raios a partir de um eixo. eixo(s) -> (centro, e1, e2); direcao(a) = sin(a)*e1 - cos(a)*e2"""
    def __init__(s, eixo, s0, s1, ds, na=144, alis=10, rmax=0.45, a0=-math.pi, a1=math.pi):
        s.eixo = eixo; s.ss = [s0 + ds * j for j in range(int(round((s1 - s0) / ds)) + 1)]
        s.a0, s.a1, s.na = a0, a1, na
        s.angs = [a0 + (a1 - a0) * i / na for i in range(na + 1)]
        raw = []
        for sv in s.ss:
            c, e1, e2 = eixo(sv); linha = []
            for a in s.angs:
                d = e1 * math.sin(a) - e2 * math.cos(a)
                h = TREE.ray_cast(c, d, rmax)
                linha.append(h[3] if h[0] is not None else None)
            # preenche buracos pelo vizinho
            ok = [x for x in linha if x is not None]
            base = sum(ok) / len(ok) if ok else 0.1
            for i in range(len(linha)):
                if linha[i] is None:
                    viz = [linha[k] for k in range(max(0, i - 6), min(len(linha), i + 7)) if linha[k] is not None]
                    linha[i] = sum(viz) / len(viz) if viz else base
            raw.append(linha)
        s.raw = raw
        R = [l[:] for l in raw]
        nj, ni = len(R), len(R[0])
        for it in range(alis):
            N = [l[:] for l in R]
            for j in range(nj):
                for i in range(ni):
                    vz = [R[j][max(i - 1, 0)], R[j][min(i + 1, ni - 1)], R[max(j - 1, 0)][i], R[min(j + 1, nj - 1)][i]]
                    N[j][i] = max(R[j][i] * 0.4 + sum(vz) * 0.15, raw[j][i])
            R = N
        s.R = R
    def r(s, sv, a):
        fj = (sv - s.ss[0]) / ((s.ss[-1] - s.ss[0]) or 1) * (len(s.ss) - 1)
        fj = max(0, min(len(s.ss) - 1.0001, fj)); j = int(fj); tj = fj - j
        a = s.a0 + ((a - s.a0) % TAU) if (s.a1 - s.a0) > 6.2 else a
        fi = (a - s.a0) / (s.a1 - s.a0) * s.na
        fi = max(0, min(s.na - 0.0001, fi)); i = int(fi); ti = fi - i
        j2 = min(j + 1, len(s.ss) - 1)
        return lerp(lerp(s.R[j][i], s.R[j][i + 1], ti), lerp(s.R[j2][i], s.R[j2][i + 1], ti), tj)
    def p(s, sv, a, off=0.0):
        c, e1, e2 = s.eixo(sv)
        return c + (e1 * math.sin(a) - e2 * math.cos(a)) * (s.r(sv, a) + off)
    def a_de_x(s, sv, x, costas=False):
        """angulo cujo ponto tem esse x (frente: a em [0, pi/2]; costas: [pi/2, pi])"""
        ax = abs(x)
        lo, hi = (0.0, math.pi / 2) if not costas else (math.pi / 2, math.pi)
        for _ in range(28):
            m = (lo + hi) / 2
            xm = abs(s.p(sv, m).x)
            if not costas: lo, hi = (m, hi) if xm < ax else (lo, m)
            else: lo, hi = (m, hi) if xm > ax else (lo, m)
        a = (lo + hi) / 2
        return a if x >= 0 else -a

X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
def eixo_tronco(z):
    # coluna: interpola o y dos ossos do tronco
    pts = [OSSO['pelvis'][0], OSSO['spine_01'][0], OSSO['spine_02'][0], OSSO['spine_03'][0], OSSO['spine_03'][1]]
    if z <= pts[0].z: y = pts[0].y
    elif z >= pts[-1].z: y = pts[-1].y
    else:
        y = pts[0].y
        for a, b in zip(pts, pts[1:]):
            if a.z <= z <= b.z: y = lerp(a.y, b.y, (z - a.z) / ((b.z - a.z) or 1)); break
    return Vector((0, y + 0.01, z)), X, Y
def eixo_perna(lado):
    t0, t1 = OSSO['thigh_' + lado]; c0, c1 = OSSO['calf_' + lado]
    def f(z):
        if z >= t1.z: a, b = t0, t1
        else: a, b = c0, c1
        t = (z - a.z) / ((b.z - a.z) or 1)
        p = a.lerp(b, t)
        return Vector((p.x, p.y, z)), X, Y
    return f

TR = Campo(eixo_tronco, PEL.z - 0.12, SP3[1].z + 0.02, 0.01, na=180, alis=14)
ZB = PEL.z + 0.11             # base do colete (cintura)
ZT = SP3[1].z - 0.055         # topo das placas (abaixo da clavicula)
print('COLETE z', ZB, ZT)

def placa(nome, W, z0, z1, off, costas, mat, chanfro_topo=0.075, nu=16, nv=24, cintura=0.0):
    pts = []
    for jv in range(nv + 1):
        z = lerp(z0, z1, jv / nv)
        hw = W / 2
        if z > z1 - chanfro_topo: hw = W / 2 - (z - (z1 - chanfro_topo)) * 0.95
        if cintura and z < z0 + 0.06: hw -= (z0 + 0.06 - z) * cintura
        linha = []
        for iu in range(nu + 1):
            x = lerp(-hw, hw, iu / nu)
            a = TR.a_de_x(z, x, costas)
            linha.append(TR.p(z, a, off))
        pts.append(linha)
    nj, ni = len(pts), len(pts[0])
    for it in range(30):
        N = [[q.copy() for q in l] for l in pts]
        for j in range(nj):
            for i in range(ni):
                vz = [pts[j][max(i - 1, 0)], pts[j][min(i + 1, ni - 1)], pts[max(j - 1, 0)][i], pts[min(j + 1, nj - 1)][i]]
                m = (vz[0] + vz[1] + vz[2] + vz[3]) / 4
                q = pts[j][i].lerp(m, 0.6); q.z = pts[j][i].z
                if i in (0, ni - 1): q.x = pts[j][i].x
                N[j][i] = fora_do_corpo(q, off * 0.75)
        pts = N
    return grade(pts, mat=mat, nome=nome, para_fora=lambda c: eixo_tronco(c.z)[0])
def faixa_tronco(nome, z0, z1, off, mat, nv=6, na=72, faixa=None):
    pts = []
    for jv in range(nv + 1):
        z = lerp(z0, z1, jv / nv); linha = []
        for ia in range(na):
            a = -math.pi + TAU * ia / na
            linha.append(TR.p(z, a, off))
        pts.append(linha)
    return grade(pts, fechado_u=True, mat=mat, nome=nome, para_fora=lambda c: eixo_tronco(c.z)[0])
def alca_ombro(nome, lado, off, larg, alt, mat, zf, zc):
    """alca por cima do ombro, da placa da frente ate a de tras"""
    x = lado * 0.098
    pf = TR.p(zf, TR.a_de_x(zf, x, False), off)
    pc = TR.p(zc, TR.a_de_x(zc, x, True), off)
    pts = []
    n = 14
    for k in range(n):
        t = k / (n - 1)
        y = lerp(pf.y - 0.01, pc.y + 0.01, t)
        h = TREE.ray_cast(Vector((x, y, 2.2)), Vector((0, 0, -1)), 2.0)
        ztop = (h[0].z + off) if h[0] is not None else lerp(pf.z, pc.z, t)
        z = max(ztop, lerp(pf.z, pc.z, t)) if 0 < k < n - 1 else lerp(pf.z, pc.z, t)
        pts.append(Vector((x, y, z)))
    pts[0] = pf + Vector((0, 0, -0.02)); pts[-1] = pc + Vector((0, 0, -0.02))
    # alisa a linha
    for _ in range(4):
        pts = [pts[0]] + [(pts[k - 1] + pts[k] * 2 + pts[k + 1]) / 4 for k in range(1, n - 1)] + [pts[-1]]
    pts = [pts[0]] + [fora_do_corpo(p, off) for p in pts[1:-1]] + [pts[-1]]
    nor = []
    for p in pts:
        c = eixo_tronco(min(p.z, SP3[1].z))[0]
        nor.append((p - Vector((0, c.y, min(p.z, SP3[1].z) - 0.15))).normalized())
    return varrer(nome, pts, nor, larg, alt, mat)
def na_frente(z, x, off, costas=False):
    a = TR.a_de_x(z, x, costas); p = TR.p(z, a, off)
    c = eixo_tronco(z)[0]
    n = Vector((p.x - c.x, p.y - c.y, 0)).normalized()
    return p, n
def bolso(nome, z, x, w, h, d, off, mat, matTampa=None, costas=False, inclina=0.0):
    p, n = na_frente(z, x, off, costas)
    ez = Z; ex = ez.cross(n).normalized() if not costas else n.cross(ez).normalized()
    ex = Z.cross(n).normalized()
    c = p + n * (d / 2)
    partes = [caixa(nome, c, ex, n, ez, (w, d, h), mat, 0.006)]
    if matTampa:
        partes.append(caixa(nome + 't', c + n * (d / 2 + 0.002) + ez * (h / 2 - 0.022), ex, n, ez, (w * 1.04, 0.008, 0.05), matTampa, 0.003))
    return partes

def colete(nivel):
    cores = {1: ('#2f3542', '#20242c'), 2: ('#4a5236', '#2e3324'), 3: ('#6b5d45', '#2a2620')}
    mt = material('tec_colete%d' % nivel, cores[nivel][0], 0.9)
    mw = material('tec_fita%d' % nivel, cores[nivel][1], 0.85)
    mp = material('plast_preto', '#16181b', 0.5)
    partes = []
    if nivel == 1:
        # colete macio: frente e costas inteiras + laterais com fitas elasticas
        f = placa('c1f', 0.33, ZB - 0.01, ZT + 0.005, 0.016, False, mt, chanfro_topo=0.09, cintura=0.4)
        b = placa('c1c', 0.34, ZB - 0.01, ZT + 0.02, 0.016, True, mt, chanfro_topo=0.09, cintura=0.4)
        partes += [casca_solida(f, 0.012, 1, 0.004), casca_solida(b, 0.012, 1, 0.004)]
        for zz in (ZB + 0.05, ZB + 0.17):
            partes.append(casca_solida(faixa_tronco('c1e', zz, zz + 0.045, 0.02, mw, nv=2), 0.006, 1))
        for lado in (-1, 1):
            partes.append(alca_ombro('c1o', lado, 0.018, 0.05, 0.01, mt, ZT - 0.03, ZT - 0.01))
    else:
        W = 0.29 if nivel == 2 else 0.31
        off = 0.03
        f = placa('cf', W, ZB + 0.02, ZT, off, False, mt)
        b = placa('cc', W + 0.01, ZB + 0.02, ZT + 0.02, off, True, mt)
        g = 0.024 if nivel == 2 else 0.03
        partes += [casca_solida(f, g, 1, 0.005), casca_solida(b, g, 1, 0.005)]
        # faixa de cintura (cummerbund)
        hc = 0.14 if nivel == 2 else 0.18
        partes.append(casca_solida(faixa_tronco('cb', ZB + 0.01, ZB + 0.01 + hc, 0.024, mt, nv=4), 0.014, 1, 0.003))
        # alcas acolchoadas
        for lado in (-1, 1):
            partes.append(alca_ombro('co', lado, off + 0.004, 0.06, 0.018, mt, ZT - 0.035, ZT - 0.015))
        # porta-carregadores na frente (3) com tampa
        zp = ZB + 0.085
        for x in (-0.085, 0.0, 0.085):
            partes += bolso('mag', zp, x, 0.075, 0.13, 0.04, off + g, mt, mw)
        # fitas MOLLE na frente de cima
        for k in range(3):
            zz = ZB + 0.19 + k * 0.032
            p, n = na_frente(zz, 0, off + g)
            partes.append(caixa('molle', p + n * 0.002, Z.cross(n).normalized(), n, Z, (W * 0.78, 0.004, 0.016), mw, 0.0015))
        # alca de puxar nas costas
        p, n = na_frente(ZT - 0.04, 0, off + g, True)
        ex = Z.cross(n).normalized()
        pts = [p + ex * (-0.05) + Z * -0.01, p + ex * -0.035 + n * 0.035 + Z * 0.005, p + ex * 0.035 + n * 0.035 + Z * 0.005, p + ex * 0.05 + Z * -0.01]
        pts = bezier(pts[0], (pts[1] + pts[2]) / 2 + n * 0.012, pts[3], 10)
        partes.append(varrer('alca', pts, [n] * len(pts), 0.03, 0.008, mw))
        # placa de identificacao (velcro) no peito
        p, n = na_frente(ZT - 0.06, 0, off + g)
        partes.append(caixa('velcro', p + n * 0.002, Z.cross(n).normalized(), n, Z, (0.11, 0.004, 0.05), mw, 0.002))
        if nivel == 3:
            # bolso administrativo no peito, radio no lado esquerdo, protecao de ombro e virilha
            partes += bolso('admin', ZB + 0.22, 0.0, 0.17, 0.1, 0.03, off + g + 0.002, mt, mw)
            p, n = na_frente(ZB + 0.08, 0.17, 0.024 + 0.014, False)
            a = TR.a_de_x(ZB + 0.08, 0.13, False) + 0.75
            pr = TR.p(ZB + 0.08, a, 0.04); nr = Vector((pr.x, pr.y - eixo_tronco(pr.z)[0].y, 0)).normalized()
            partes.append(caixa('radio', pr + nr * 0.025 + Z * 0.04, Z.cross(nr).normalized(), nr, Z, (0.065, 0.04, 0.13), mw, 0.006))
            partes.append(caixa('antena', pr + nr * 0.025 + Z * 0.15 + Z.cross(nr).normalized() * 0.02, X, Y, Z, (0.008, 0.008, 0.12), mp, 0.002))
            # virilha: aba pendurada abaixo da placa da frente
            pts = []
            for jv in range(7):
                z = lerp(ZB - 0.1, ZB + 0.03, jv / 6); hw = lerp(0.055, 0.1, jv / 6); linha = []
                for iu in range(9):
                    x = lerp(-hw, hw, iu / 8); a = TR.a_de_x(z, x, False)
                    linha.append(fora_do_corpo(TR.p(z, a, 0.045), 0.04))
                pts.append(linha)
            partes.append(casca_solida(grade(pts, mat=mt, nome='virilha', para_fora=lambda c: eixo_tronco(c.z)[0]), 0.012, 1, 0.003))
            # ombreiras em volta do braco
            for lado, nome in ((1, 'l'), (-1, 'r')):
                u0, u1 = OSSO['upperarm_' + nome]
                def eixo_braco(sx, u0=u0, u1=u1, lado=lado):
                    t = (sx - abs(u0.x)) / (abs(u1.x) - abs(u0.x)); c = u0.lerp(u1, t)
                    return c, Vector((0, -1, 0)), Vector((0, 0, -1))
                cb = Campo(eixo_braco, abs(u0.x) + 0.02, abs(u0.x) + 0.15, 0.01, na=40, alis=6, rmax=0.2, a0=-1.3, a1=1.3)
                pts = [[cb.p(sx, a, 0.03) for a in [lerp(-1.25, 1.25, i / 16) for i in range(17)]] for sx in [lerp(abs(u0.x) + 0.02, abs(u0.x) + 0.15, j / 8) for j in range(9)]]
                ce = u0.lerp(u1, 0.4)
                partes.append(casca_solida(grade(pts, mat=mt, nome='ombro_' + nome, para_fora=Vector((ce.x, ce.y, ce.z - 0.02))), 0.014, 1, 0.004))
    o = juntar('colete%d' % nivel, partes)
    return o

# ---------------- capacete ----------------
CY = (HY0 + HY1) / 2 + 0.012
CZ = EYEZ + 0.012
RX = HX + 0.03; RY = (HY1 - HY0) / 2 + 0.018; RZ = HTOP - CZ + 0.032
def E(th, a, k=1.0, flare=0.0):
    f = 1 + flare
    return Vector((0, CY, CZ)) + Vector((RX * k * f * math.sin(th) * math.sin(a), -RY * k * f * math.sin(th) * math.cos(a), RZ * k * math.cos(th)))
def capacete(nivel):
    cores = {1: '#4b5236', 2: '#7a6a4f', 3: '#232427'}
    mc = material('casco%d' % nivel, cores[nivel], 0.55 if nivel == 3 else 0.7)
    mw = material('tec_capfita%d' % nivel, '#1d1f22', 0.85)
    mp = material('plast_preto', '#16181b', 0.5)
    mm = material('metal_escuro', '#3b3e44', 0.4, 0.8)
    if nivel == 1: frente, lado, tras, fl = EYEZ + 0.045, EYEZ - 0.03, EYEZ - 0.05, 0.10
    elif nivel == 2: frente, lado, tras, fl = EYEZ + 0.05, EYEZ - 0.012, EYEZ - 0.045, 0.04
    else: frente, lado, tras, fl = EYEZ + 0.055, EYEZ + 0.035, EYEZ - 0.035, 0.02
    def corte(a):
        aa = abs(a)
        z = lerp(frente, lado, sstep(0.25 * math.pi, 0.5 * math.pi, aa))
        if nivel == 3:  # corte alto em volta da orelha
            z = lerp(frente, lado, sstep(0.22 * math.pi, 0.4 * math.pi, aa))
            z = lerp(z, tras, sstep(0.62 * math.pi, 0.8 * math.pi, aa))
        else:
            z = lerp(z, tras, sstep(0.6 * math.pi, 0.92 * math.pi, aa))
        return z
    def th_rim(a):
        return math.acos(max(-0.98, min(0.98, (corte(a) - CZ) / RZ)))
    N, M = 64, 18
    bm = bmesh.new()
    topo = bm.verts.new(E(0, 0))
    aneis = []
    for m in range(1, M + 1):
        t = m / M; anel = []
        for i in range(N):
            a = -math.pi + TAU * i / N
            th = th_rim(a) * t
            anel.append(bm.verts.new(E(th, a, flare=fl * t ** 4)))
        aneis.append(anel)
    for i in range(N):
        bm.faces.new((topo, aneis[0][(i + 1) % N], aneis[0][i]))
    for m in range(M - 1):
        for i in range(N):
            bm.faces.new((aneis[m][i], aneis[m][(i + 1) % N], aneis[m + 1][(i + 1) % N], aneis[m + 1][i]))
    bm.normal_update()
    bm.faces.ensure_lookup_table()
    f = bm.faces[N * 3]
    if f.normal.dot(f.calc_center_median() - Vector((0, CY, CZ))) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    uv_metros(bm)
    casco = objeto('casco', bm, mc, True)
    partes = [casca_solida(casco, 0.012, -1, 0.004)]
    # borda de borracha
    pts = [E(th_rim(a) * 0.995, a, flare=fl) for a in [-math.pi + TAU * i / N for i in range(N + 1)]]
    nor = [(p - Vector((0, CY, CZ))).normalized() for p in pts]
    partes.append(varrer('borda', pts, nor, 0.016, 0.006, mp, fechar=False))
    # jugular (fita do queixo)
    for s in (-1, 1):
        a0 = s * math.pi * (0.5 if nivel < 3 else 0.62)
        p0 = E(th_rim(a0) * 0.97, a0, k=0.96)
        p2 = Vector((0, CHIN.y + 0.012, CHIN.z - 0.012))
        p1 = Vector((s * (HX - 0.012), lerp(p0.y, p2.y, 0.55), lerp(p0.z, p2.z, 0.62)))
        pts = [fora_do_corpo(p, 0.007) for p in bezier(p0, p1, p2, 14)]
        nor = []
        for p in pts:
            loc, n, _, _ = TREE.find_nearest(p); nor.append(n)
        partes.append(varrer('jugular', pts, nor, 0.016, 0.003, mw))
    if nivel >= 2:
        # suporte de visao noturna na frente
        th = th_rim(0) * 0.55; p = E(th, 0); n = (E(th, 0, 1.01) - p).normalized()
        ex = X; ez = n.cross(ex).normalized() * -1
        partes.append(caixa('nvg', p + n * 0.006, ex, n, ez, (0.07, 0.012, 0.05), mp, 0.004))
        partes.append(caixa('nvg2', p + n * 0.014 + ez * -0.012, ex, n, ez, (0.03, 0.012, 0.022), mm, 0.003))
        # trilhos dos lados
        for s in (-1, 1):
            a = s * math.pi * 0.5
            ths = [lerp(0.5, 0.93, k / 11) * th_rim(a + s * lerp(-0.35, 0.35, k / 11)) for k in range(12)]
            pts = [E(th, a + s * lerp(-0.35, 0.35, k / 11), 1.0) for k, th in enumerate(ths)]
            nor = [(p - Vector((0, CY, CZ))).normalized() for p in pts]
            partes.append(varrer('trilho', pts, nor, 0.02, 0.01, mp))
        # velcro no topo
        p = E(0.35, math.pi * 0.9); n = (p - Vector((0, CY, CZ))).normalized()
        partes.append(caixa('velcroCap', p, X, n, n.cross(X).normalized(), (0.09, 0.008, 0.06), mw, 0.003))
    if nivel == 3:
        # abafador (radio) nas orelhas
        for s in (-1, 1):
            c = Vector((s * (HX + 0.018), CY + 0.005, EYEZ - 0.03))
            bmc = bmesh.new()
            bmesh.ops.create_cone(bmc, cap_ends=True, segments=24, radius1=0.043, radius2=0.04, depth=0.036)
            bmesh.ops.bevel(bmc, geom=list(bmc.edges), offset=0.006, segments=2, affect='EDGES', profile=0.5, clamp_overlap=True)
            R = Matrix.Rotation(s * math.pi / 2, 4, 'Y'); bmesh.ops.transform(bmc, matrix=Matrix.Translation(c) @ R, verts=bmc.verts)
            uv_metros(bmc)
            o = objeto('abafador', bmc, mp, True); afiar(o, 40); partes.append(o)
        # contrapeso na nuca
        p = E(th_rim(math.pi) * 0.72, math.pi); n = (p - Vector((0, CY, CZ))).normalized()
        partes.append(caixa('bateria', p + n * 0.016, X, n, n.cross(X).normalized() * -1, (0.08, 0.03, 0.05), mw, 0.006))
    return juntar('capacete%d' % nivel, partes)

# ---------------- calcas ----------------
def calca(tipo):
    cintura = PEL.z + 0.065
    barra = {'jeans': FOOTZ + 0.07, 'cargo': FOOTZ + 0.075, 'moletom': FOOTZ + 0.06, 'bermuda': KNEE - 0.03}[tipo]
    def grosso(z):
        if tipo == 'jeans': return 0.011 + 0.004 * sstep(KNEE - 0.1, barra, z) * 0
        if tipo == 'cargo': return 0.02 + 0.006 * sstep(KNEE, barra, z)
        if tipo == 'moletom': return 0.024 - 0.012 * sstep(barra + 0.08, barra, z)
        return 0.022 + 0.02 * sstep(KNEE + 0.25, barra, z)
    bm = bm0.copy()
    fora = [v for v in bm.verts if not (barra <= v.co.z <= cintura) or (abs(v.co.x) > 0.32)]
    bmesh.ops.delete(bm, geom=fora, context='VERTS')
    # tira pedacos soltos pequenos (mao, etc.)
    bm.verts.ensure_lookup_table()
    borda = [v for v in bm.verts if v.is_boundary]
    for v in borda:
        v.co.z = cintura if v.co.z > (cintura + barra) / 2 else barra
    nao_borda = [v for v in bm.verts if not v.is_boundary]
    for volta in range(3):
        bmesh.ops.smooth_vert(bm, verts=nao_borda, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=False)
        bmesh.ops.smooth_vert(bm, verts=nao_borda, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=False)
        for v in bm.verts:
            v.co = fora_do_corpo(v.co, grosso(v.co.z))
    # borda sempre por fora tambem
    for v in bm.verts: v.co = fora_do_corpo(v.co, grosso(v.co.z))
    bm.normal_update()
    mc = material('calca', '#3a4a66', 0.9)
    mdet = material('calcaDet', '#2c3850', 0.9)
    mcinto = material('couro', '#1c1410', 0.45)
    mm = material('metal', '#b8bcc4', 0.3, 0.9)
    o = objeto('calca_' + tipo, bm, mc, True)
    partes = [casca_solida(o, 0.004, -1, par=False)]
    zc = cintura
    # cos (passante) e cinto
    TRp = TR
    def anel_tronco(nome, z0, z1, off, mat, g=0.005):
        return casca_solida(faixa_tronco(nome, z0, z1, off, mat, nv=2, na=72), g, 1)
    if tipo == 'moletom':
        partes.append(anel_tronco('cos', zc - 0.05, zc - 0.002, grosso(zc) + 0.002, mdet))
        for s in (-1, 1):
            p, n = na_frente(zc - 0.03, s * 0.025, grosso(zc) + 0.008)
            partes.append(caixa('cordao', p + n * 0.003 + Z * -0.06, X, n, Z, (0.006, 0.006, 0.12), material('cordao', '#e5e7eb', 0.8), 0.002))
    else:
        partes.append(anel_tronco('cinto', zc - 0.042, zc - 0.006, grosso(zc) + 0.004, mcinto, 0.006))
        p, n = na_frente(zc - 0.024, 0, grosso(zc) + 0.012)
        partes.append(caixa('fivela', p + n * 0.003, Z.cross(n).normalized(), n, Z, (0.05, 0.008, 0.04), mm, 0.003))
        for x in (-0.13, -0.07, 0.07, 0.13):
            p, n = na_frente(zc - 0.024, x, grosso(zc) + 0.01, False)
            partes.append(caixa('passante', p, Z.cross(n).normalized(), n, Z, (0.012, 0.006, 0.05), mc, 0.002))
        for x in (-0.06, 0.06):
            p, n = na_frente(zc - 0.024, x, grosso(zc) + 0.01, True)
            partes.append(caixa('passante', p, Z.cross(n).normalized(), n, Z, (0.012, 0.006, 0.05), mc, 0.002))
    # barras / punhos em cada perna
    for lado in ('l', 'r'):
        eixo = eixo_perna(lado)
        sx = 1 if lado == 'l' else -1
        cp = Campo(eixo, barra, min(cintura - 0.1, barra + 0.3), 0.01, na=48, alis=4, rmax=0.16)
        def anel_perna(nome, z0, z1, off, mat, g=0.005, frente=None):
            pts = []
            for jv in range(3):
                z = lerp(z0, z1, jv / 2); linha = []
                angs = [-math.pi + TAU * i / 40 for i in range(40)] if frente is None else [lerp(-frente, frente, i / 12) for i in range(13)]
                for a in angs: linha.append(fora_do_corpo(cp.p(z, a, off), off))
                pts.append(linha)
            return casca_solida(grade(pts, fechado_u=frente is None, mat=mat, nome=nome, para_fora=lambda c: eixo(c.z)[0]), g, 1)
        if tipo == 'jeans':
            partes.append(anel_perna('barra', barra, barra + 0.03, grosso(barra) + 0.003, mc, 0.004))
        elif tipo == 'moletom':
            partes.append(anel_perna('punho', barra, barra + 0.055, 0.012, mdet, 0.005))
        elif tipo == 'bermuda':
            partes.append(anel_perna('barra', barra, barra + 0.03, grosso(barra) + 0.002, mc, 0.004))
        if tipo in ('cargo', 'bermuda'):
            # bolso cargo do lado de fora da coxa
            zb = max(barra + 0.06, KNEE + 0.17) if tipo == 'cargo' else barra + 0.1
            c0 = eixo(zb)[0]
            h = TREE.ray_cast(c0, Vector((sx, 0, 0)), 0.3)
            if h[0] is not None:
                n = Vector((sx, 0, 0))
                pz = fora_do_corpo(h[0], grosso(zb)) + n * (0.003 + 0.018)
                partes.append(caixa('cargo', pz, Vector((0, sx * -1, 0)).normalized(), n, Z, (0.13, 0.036, 0.15), mdet, 0.008))
                partes.append(caixa('tampa', pz + n * 0.02 + Z * 0.06, Vector((0, -sx, 0)), n, Z, (0.14, 0.008, 0.05), mdet, 0.003))
        if tipo == 'cargo':
            partes.append(anel_perna('joelho', KNEE - 0.06, KNEE + 0.07, grosso(KNEE) + 0.003, mdet, 0.004, frente=0.9))
    return juntar('calca_' + tipo, partes)

# ---------------- roupas basicas: camiseta, tenis e mochila ----------------
def lacos_borda(bm):
    arestas = [e for e in bm.edges if e.is_boundary]; usadas = set(); adj = {}
    for e in arestas:
        for v in e.verts: adj.setdefault(v, []).append(e)
    lacos = []
    for e0 in arestas:
        if e0 in usadas: continue
        usadas.add(e0); laco = [e0.verts[0]]; v = e0.verts[1]
        while v != laco[0]:
            laco.append(v)
            nx = [e for e in adj[v] if e not in usadas]
            if not nx: break
            usadas.add(nx[0]); v = nx[0].other_vert(v)
        if len(laco) > 5: lacos.append([x.co.copy() for x in laco])
    return lacos
def faixa_borda(nome, pts, larg, alt, mat, folga):
    pts = [fora_do_corpo(p, folga) for p in pts]
    # alisa a linha (fechada)
    n = len(pts)
    for _ in range(3):
        pts = [(pts[k - 1] + pts[k] * 2 + pts[(k + 1) % n]) / 4 for k in range(n)]
    pts = pts + [pts[0], pts[1]]
    nor = [TREE.find_nearest(p)[1] for p in pts]
    return varrer(nome, pts, nor, larg, alt, mat, fechar=False)
def regiao_corpo(fica):
    bm = bm0.copy()
    gl = bm.verts.layers.deform.verify()
    fora = [v for v in bm.verts if not fica(v, v[gl])]
    bmesh.ops.delete(bm, geom=fora, context='VERTS')
    # tira ilhas pequenas
    bm.verts.ensure_lookup_table()
    visto = set(); ilhas = []
    for v in bm.verts:
        if v in visto: continue
        pilha = [v]; ilha = []; visto.add(v)
        while pilha:
            a = pilha.pop(); ilha.append(a)
            for e in a.link_edges:
                b = e.other_vert(a)
                if b not in visto: visto.add(b); pilha.append(b)
        ilhas.append(ilha)
    for ilha in ilhas:
        if len(ilha) < 40: bmesh.ops.delete(bm, geom=ilha, context='VERTS')
    return bm
def peso_bm(dv, nomes):
    return sum(w for gi_, w in dv.items() if body.vertex_groups[gi_].name in nomes)
UPX = OSSO['upperarm_l'][0].x
def camiseta():
    bainha = PEL.z + 0.06  # termina em cima do cinto (sem o cinto atravessar a camisa)
    manga = UPX + 0.15
    def fica(v, dv):
        p = v.co
        if p.z < bainha or abs(p.x) > manga: return False
        if peso_bm(dv, {'neck_01', 'Head'}) > 0.2: return False
        if abs(p.x) < 0.105 and p.z > SP3[1].z + (0.02 if p.y > 0.0 else -0.03) + (abs(p.x) / 0.105) ** 2 * 0.03: return False  # gola redonda
        if p.z < SP3[1].z - 0.25 and abs(p.x) > 0.3: return False
        return True
    bm = regiao_corpo(fica)
    for v in bm.verts:
        if v.is_boundary:
            if abs(v.co.x) > manga - 0.03 and v.co.z > PEL.z + 0.2: v.co.x = math.copysign(manga, v.co.x)
            elif v.co.z < bainha + 0.04: v.co.z = bainha
    def grosso(p):
        if abs(p.x) > UPX - 0.02 and p.z > SP3[1].z - 0.2: return 0.012 + 0.008 * sstep(UPX, manga, abs(p.x))
        return 0.012 + 0.012 * sstep(PEL.z + 0.22, bainha + 0.02, p.z)
    interior = [v for v in bm.verts if not v.is_boundary]
    for volta in range(4):
        for _ in range(2): bmesh.ops.smooth_vert(bm, verts=interior, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        bmesh.ops.smooth_vert(bm, verts=interior, factor=0.5, use_axis_x=False, use_axis_y=True, use_axis_z=False)
        for v in bm.verts: v.co = fora_do_corpo(v.co, grosso(v.co))
    bm.normal_update()
    lacos = lacos_borda(bm)
    mc = material('camisa', '#2b5cab', 0.9); md = material('camisaDet', '#22498a', 0.9)
    o = objeto('camiseta', bm, mc, True)
    partes = [casca_solida(o, 0.003, -1)]
    for laco in lacos:
        zs = sum(p.z for p in laco) / len(laco); xs = sum(abs(p.x) for p in laco) / len(laco)
        if zs > SP3[1].z - 0.1 and xs < 0.15:  # gola
            partes.append(faixa_borda('gola', laco, 0.02, 0.005, md, 0.012))
        elif xs > UPX:  # manga
            partes.append(faixa_borda('punhoManga', laco, 0.022, 0.004, md, grosso(laco[0]) + 0.001))
        else:  # barra
            partes.append(faixa_borda('barraCam', laco, 0.025, 0.004, md, grosso(laco[0]) + 0.001))
    return juntar('camiseta', partes)

def casco_convexo(pts):
    pts = sorted(set((round(p[0], 4), round(p[1], 4)) for p in pts))
    def cruz(o, a, b): return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, hi = [], []
    for p in pts:
        while len(lo) >= 2 and cruz(lo[-2], lo[-1], p) <= 0: lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(hi) >= 2 and cruz(hi[-2], hi[-1], p) <= 0: hi.pop()
        hi.append(p)
    return lo[:-1] + hi[:-1]
def tenis():
    topo = FOOTZ + 0.045
    def fica(v, dv):
        return v.co.z < topo and abs(v.co.x) < 0.35
    bm = regiao_corpo(fica)
    for v in bm.verts:
        if v.is_boundary: v.co.z = topo
    interior = [v for v in bm.verts if not v.is_boundary]
    for volta in range(2):
        bmesh.ops.smooth_vert(bm, verts=interior, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        for v in bm.verts: v.co = fora_do_corpo(v.co, 0.011 if v.co.z > 0.02 else 0.006)
    bm.normal_update()
    lacos = lacos_borda(bm)
    mt = material('tenis', '#2563eb', 0.6); ms = material('sola', '#f1f1ef', 0.75); ml = material('cadarco', '#eeeeee', 0.85)
    o = objeto('cabedal', bm, mt, True)
    partes = [casca_solida(o, 0.003, -1)]
    for laco in lacos:
        partes.append(faixa_borda('boca', laco, 0.018, 0.006, ms, 0.013))
    vs = [v.co for v in bm0.verts if v.co.z < 0.035 and abs(v.co.x) < 0.35]
    zmin = min(p.z for p in vs)
    for lado in (1, -1):
        pe = [p for p in vs if p.x * lado > 0]
        cx = sum(p.x for p in pe) / len(pe); cy = sum(p.y for p in pe) / len(pe)
        hull = casco_convexo([(p.x, p.y) for p in pe])
        hull = [(cx + (x - cx) * 1.12 + (0.006 if x > cx else -0.006), cy + (y - cy) * 1.06) for x, y in hull]
        bs = bmesh.new()
        baixo = [bs.verts.new((x, y, zmin - 0.006)) for x, y in hull]
        cima = [bs.verts.new((x, y, zmin + 0.03)) for x, y in hull]
        n = len(hull)
        for k in range(n):
            bs.faces.new((baixo[k], baixo[(k + 1) % n], cima[(k + 1) % n], cima[k]))
        bs.faces.new(baixo[::-1]); bs.faces.new(cima)
        bs.normal_update(); bmesh.ops.recalc_face_normals(bs, faces=bs.faces[:])
        bmesh.ops.bevel(bs, geom=[e for e in bs.edges if e.calc_face_angle(0) > 0.6], offset=0.006, segments=2, affect='EDGES', profile=0.5, clamp_overlap=True)
        uv_metros(bs)
        so = objeto('sola', bs, ms, False); afiar(so, 35)
        for p in so.data.polygons: p.use_smooth = True
        partes.append(so)
        # cadarco no peito do pe
        fx = OSSO['foot_' + ('l' if lado > 0 else 'r')][0].x
        for k in range(5):
            y = lerp(-0.01, -0.075, k / 4)
            h = TREE.ray_cast(Vector((fx, y, 0.4)), Vector((0, 0, -1)), 0.5)
            if h[0] is None: continue
            p = h[0] + h[1] * 0.0145
            ey = Vector((0, 0, 1)).cross(Vector((1, 0, 0))).normalized()
            partes.append(caixa('cadarco', p, X, h[1], X.cross(h[1]).normalized(), (0.036, 0.004, 0.006), ml, 0.0015))
    return juntar('tenis', partes)

def mochila(nivel):
    cores = {1: ('#2b5cab', '#1b2f55'), 2: ('#1e3a6b', '#5f6b7a'), 3: ('#20262e', '#2b5cab')}
    mc = material('tec_mochila%d' % nivel, cores[nivel][0], 0.85)
    md = material('tec_mochDet%d' % nivel, cores[nivel][1], 0.85)
    mp = material('plast_preto', '#16181b', 0.5)
    mz = material('metal', '#b8bcc4', 0.3, 0.9)
    # mesmo tamanho (pequena) em todos os niveis: so os adereços mudam
    larg, alt, prof = 0.27, 0.34, 0.12
    zc = SP3[0].z - 0.02
    h = TREE.ray_cast(Vector((0, 0.6, zc)), Vector((0, -1, 0)), 1.0)
    costas = h[0].y if h[0] is not None else 0.12
    y0 = costas + 0.045  # deixa folga para o colete
    def bloco(nome, c, tam, mat, raio):
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.transform(bm, matrix=Matrix.Translation(c) @ Matrix.Diagonal((tam[0], tam[1], tam[2], 1)), verts=bm.verts)
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=raio, segments=4, affect='EDGES', profile=0.5, clamp_overlap=True)
        uv_metros(bm)
        o = objeto(nome, bm, mat, True); afiar(o, 50); return o
    partes = []
    corpo_m = bloco('mochCorpo', Vector((0, y0 + prof / 2, zc)), (larg, prof, alt), mc, min(0.05, prof * 0.4))
    partes.append(corpo_m)
    # ziper em volta da frente
    pts = []
    for k in range(41):
        a = TAU * k / 40
        x = math.cos(a) * (larg / 2 - 0.02); z = math.sin(a) * (alt / 2 - 0.02)
        x = max(-larg / 2 + 0.03, min(larg / 2 - 0.03, x * 1.3)); z = max(-alt / 2 + 0.03, min(alt / 2 - 0.03, z * 1.3))
        pts.append(Vector((x, y0 + prof + 0.002, zc + z)))
    partes.append(varrer('ziper', pts, [Vector((0, 1, 0))] * len(pts), 0.008, 0.003, mp, fechar=False))
    # bolso da frente
    partes.append(bloco('mochBolso', Vector((0, y0 + prof + 0.02, zc - alt * 0.2)), (larg * 0.72, 0.045, alt * 0.38), md, 0.018))
    partes.append(caixa('puxador', Vector((0.05, y0 + prof + 0.045, zc - alt * 0.04)), X, Y, Z, (0.008, 0.006, 0.03), mz, 0.002))
    if nivel >= 2:
        # tampa de cima e garrafinha do lado
        partes.append(bloco('mochTampa', Vector((0, y0 + prof / 2 + 0.008, zc + alt / 2 - 0.018)), (larg * 0.98, prof * 1.06, 0.05), md, 0.02))
        for s in (-1, 1):
            partes.append(bloco('mochLado', Vector((s * (larg / 2 + 0.012), y0 + prof * 0.55, zc - alt * 0.24)), (0.03, prof * 0.6, alt * 0.34), md, 0.01))
            # fitas de compressao
            for dz in (-0.08, 0.1):
                partes.append(caixa('compr', Vector((s * (larg / 2 + 0.001), y0 + prof / 2, zc + dz)), Y, X * s, Z, (prof * 0.9, 0.006, 0.022), mp, 0.002))
    if nivel == 3:
        # painel MOLLE e cinto de quadril
        for k in range(4):
            partes.append(caixa('molle', Vector((0, y0 + prof + 0.004, zc + alt * 0.1 + k * 0.03)), X, Y, Z, (larg * 0.8, 0.005, 0.016), mp, 0.0015))
        zq = PEL.z + 0.05
        partes.append(casca_solida(faixa_tronco('quadril', zq, zq + 0.05, 0.03, md, nv=2), 0.01, 1, 0.003))
        p, n = na_frente(zq + 0.025, 0, 0.04)
        partes.append(caixa('fecho', p + n * 0.005, Z.cross(n).normalized(), n, Z, (0.05, 0.012, 0.035), mp, 0.004))
    # alcas: topo da mochila -> por cima do ombro -> desce na frente -> volta pelo lado ate o fundo
    for s in (-1, 1):
        x = s * 0.1
        zf = SP3[1].z - 0.28
        pf = TR.p(zf, TR.a_de_x(zf, x * 1.1, False), 0.04)
        pts = [Vector((x * 0.8, y0 + 0.01, zc + alt / 2 - 0.03)), Vector((x, y0 - 0.02, SP3[1].z + 0.01))]
        for k in range(1, 7):
            t = k / 7; y = lerp(0.02, -0.06, t)
            hh = TREE.ray_cast(Vector((x, y, 2.2)), Vector((0, 0, -1)), 2.0)
            if hh[0] is not None and hh[0].z > SP3[1].z - 0.15: pts.append(hh[0] + Vector((0, 0, 0.03)))
        pts.append(TR.p(SP3[1].z - 0.12, TR.a_de_x(SP3[1].z - 0.12, x * 1.05, False), 0.04))
        pts.append(pf)
        zl = zc - alt / 2 + 0.04
        a_lado = s * 1.55
        pts.append(TR.p(lerp(zf, zl, 0.6), s * 1.0, 0.04))
        pts.append(TR.p(zl, a_lado, 0.04))
        pts.append(Vector((s * (larg / 2 - 0.03), y0 + 0.01, zl)))
        # deixa a linha lisa e por fora do corpo
        lisa = []
        for k in range(len(pts) - 1):
            for q in range(4): lisa.append(pts[k].lerp(pts[k + 1], q / 4))
        lisa.append(pts[-1])
        for _ in range(5):
            lisa = [lisa[0]] + [(lisa[k - 1] + lisa[k] * 2 + lisa[k + 1]) / 4 for k in range(1, len(lisa) - 1)] + [lisa[-1]]
            lisa = [fora_do_corpo(p, 0.035) for p in lisa]
        nor = [TREE.find_nearest(p)[1] for p in lisa]
        partes.append(varrer('alcaMoch', lisa, nor, 0.05 if nivel > 1 else 0.042, 0.012, md if nivel != 1 else mp))
    if nivel >= 2:
        # fita do peito ligando as alcas
        zp = SP3[1].z - 0.17
        a = TR.p(zp, TR.a_de_x(zp, 0.095, False), 0.05); b = TR.p(zp, TR.a_de_x(zp, -0.095, False), 0.05)
        pts = bezier(a, (a + b) / 2 + Vector((0, -0.01, 0)), b, 8)
        partes.append(varrer('peito', pts, [Vector((0, -1, 0))] * 8, 0.02, 0.005, mp))
        partes.append(caixa('fivelaPeito', (a + b) / 2 + Vector((0, -0.012, 0)), X, Vector((0, -1, 0)), Z, (0.04, 0.01, 0.025), mp, 0.003))
    return juntar('mochila%d' % nivel, partes)

finais = []
for n in (1, 2, 3):
    finais.append(colete(n)); finais.append(capacete(n))
for t in ('jeans', 'cargo', 'moletom', 'bermuda'):
    finais.append(calca(t))
finais.append(camiseta()); finais.append(tenis())
for n in (1, 2, 3): finais.append(mochila(n))
for o in finais:
    print('PECA', o.name, len(o.data.vertices), 'verts', len(o.data.polygons), 'faces', [m.name for m in o.data.materials])
# exporta so as pecas (sem o corpo)
for o in bpy.data.objects: o.select_set(False)
for o in finais: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
                          export_animations=False, export_skins=False, export_morph=False, export_materials='EXPORT')
# salva um .blend para editar depois
if len(args) > 2:
    for o in bpy.data.objects:
        if o.type == 'MESH' and o not in finais and o != body: bpy.data.objects.remove(o)
    bpy.ops.wm.save_as_mainfile(filepath=args[2])
print('OK', OUT)
