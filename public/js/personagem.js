'use strict';
// CERCO 3D: bonecos realistas (Quaternius, CC0) com esqueleto e animações de verdade.
// As roupas são pintadas por shader em cima do corpo, nas cores do vestiário.
(() => {
const T3 = window.THREE, { geo, mat } = M3;
const DIR = 'modelos/personagens/', DIR_EQ = 'modelos/equip/';
const base = {}; let clips = null, pronto = false, equipGlb = {};
const procedural = { criar: M3.criarBoneco, animar: M3.animarBoneco, pose: M3.poseLobby, trocar: M3.trocarItem };
const loader = new T3.GLTFLoader(), texLoader = new T3.TextureLoader();
const CABELOS = { repartido: 'Hair_SimpleParted', raspado: 'Hair_Buzzed', longo: 'Hair_Long', coque: 'Hair_Buns' };
const SUPERIOR = /^(spine_02|spine_03|neck_01|Head|clavicle_|upperarm_|lowerarm_|hand_|index_|middle_|pinky_|ring_|thumb_)/;
const TACICO = {}; // modelos táticos (SWAT/soldado) removidos: só o boneco base
function tex(nome, srgb) { const t = texLoader.load(DIR + nome); t.flipY = false; if (srgb) t.colorSpace = T3.SRGBColorSpace; t.anisotropy = 4; return t; }

M3.carregarPersonagens = function () {
  if (M3._carga) return M3._carga;
  const corpo = (k, arq, pele) => loader.loadAsync(DIR + arq).then(g => {
    // recebe sombra no próprio corpo = acne que “treme” na roupa ao correr (casca + pele)
    g.scene.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; o.frustumCulled = false; } });
    base[k] = { cena: g.scene, pele: tex(pele, true) };
  });
  const tatico = (k, arq) => loader.loadAsync(DIR_EQ + arq).then(g => {
    g.scene.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; o.frustumCulled = false; } });
    base[k] = { cena: g.scene, clips: g.animations || [], tatico: true };
  }).catch(() => {});
  const eq = (k, arq) => loader.loadAsync(DIR_EQ + arq).then(g => { equipGlb[k] = g.scene; }).catch(() => {});
  const cabelo = n => loader.loadAsync(DIR + 'cabelos/' + n + '.gltf').then(g => { base[n] = g.scene; }).catch(() => {});
  M3._carga = Promise.all([
    corpo('masculino', 'Superhero_Male_FullBody.gltf', 'T_Superhero_Male_Ligh.jpg'),
    corpo('feminino', 'Superhero_Female_FullBody.gltf', 'T_Superhero_Female_Light_BaseColor.jpg'),
    eq('armadura', 'armadura_metal.glb'),
    eq('armaduraCouro', 'armadura_a.glb'),
    eq('plateCarrier', 'plate_carrier.glb'),
    eq('armourVest', 'armour_vest.glb'),
    // peças modeladas no Blender (blender/equip.py); o ?v= força o navegador a baixar a versão nova
    ...['masculino', 'feminino'].map(k => loader.loadAsync(DIR_EQ + 'equip_' + k + '.glb?v=4').then(g => { base['equip_' + k] = g.scene; }).catch(e => console.warn('peças do Blender não carregaram', e))),
    ...['Hair_SimpleParted', 'Hair_Buzzed', 'Hair_BuzzedFemale', 'Hair_Long', 'Hair_Buns', 'Hair_Beard'].map(cabelo),
    loader.loadAsync(DIR + 'animacoes.glb').then(g => { clips = {}; for (const c of g.animations) clips[c.name] = c; }),
  ]).then(() => { pronto = true; M3.real = true; }).catch(e => { console.warn('Bonecos realistas não carregaram, usando os simples.', e); });
  return M3._carga;
};
M3.real = false;

// clona um modelo com esqueleto (SkeletonUtils não vem no pacote: refaz os ossos na mão)
function clonarComEsqueleto(src) {
  const c = src.clone(true), mapa = new Map();
  const a = [], b = []; src.traverse(o => a.push(o)); c.traverse(o => b.push(o)); a.forEach((o, i) => mapa.set(o, b[i]));
  c.traverse(o => { if (o.isSkinnedMesh) { const s = o.skeleton; o.bind(new T3.Skeleton(s.bones.map(bn => mapa.get(bn)), s.boneInverses.map(m => m.clone())), o.bindMatrix.clone()); } });
  return c;
}
function filtrar(clip, superior) {
  const c = clip.clone(); c.tracks = c.tracks.filter(t => SUPERIOR.test(t.name.split('.')[0]) === superior); return c;
}
// shader das roupas: decide a cor de cada ponto do corpo pela posição em pose de T
function materialRoupa(orig, v, b) {
  const m = orig.clone();
  m.map = b.pele; m.roughness = 1; m.metalness = 0;
  // o modelo vem com o traje de super-herói em cores de vértice e mapas de rugosidade/metal: o three.js aplica
  // essas cores DEPOIS da cor da roupa, e apareciam manchas e "rasgos" na camisa e na pele. Só a pele e o relevo ficam.
  m.vertexColors = false; m.roughnessMap = null; m.metalnessMap = null; m.metalness = 0;
  if (m.normalScale) m.normalScale.set(0.6, 0.6);
  const c = x => new T3.Color(x);
  const manga = { regata: 0, camiseta: 1, jaqueta: 2, moletom: 2, colete: 2, terno: 2 }[v.roupa] ?? 2;
  const tipo = { jaqueta: 1, moletom: 2, camiseta: 3, regata: 4, colete: 5, terno: 6 }[v.roupa] || 1;
  const u = {
    uRoupa: { value: c(v.roupa === 'colete' ? '#2b3036' : v.corRoupa) }, uVest: { value: c(v.roupa === 'colete' ? v.corRoupa : '#3f4a3a') }, uCalca: { value: c(v.corCalca) }, uTenis: { value: c(v.tenis) },
    uPele: { value: (() => { const r = c('#f2c9a8'), k = c(v.pele); return new T3.Color(k.r / r.r, k.g / r.g, k.b / r.b); })() },
    uManga: { value: manga }, uTipo: { value: tipo }, uBermuda: { value: v.calca === 'bermuda' ? 1 : 0 }, uJeans: { value: v.calca === 'jeans' ? 1 : 0 },
    uY: { value: new T3.Vector4(b.y.neck, b.y.pelvis, b.y.calf, b.y.foot) }, uX: { value: new T3.Vector3(b.x.upper, b.x.lower, b.x.hand) },
  };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vRest; uniform vec3 uRoupa, uVest, uCalca, uTenis, uPele, uX; uniform vec4 uY; uniform float uManga, uTipo, uBermuda, uJeans;
      float hsh(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719))) * 43758.5453); }
      float pano;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      {
        float ax = abs(vRest.x), y = vRest.y, z = vRest.z;
        float neck = uY.x, pelvis = uY.y, calf = uY.z, foot = uY.w;
        vec3 corPano = vec3(-1.0);
        bool braco = ax > uX.x * 0.9 && y > neck - 0.26;
        // sem ruído por ponto: o corpo fica embaixo da casca da roupa e qualquer granulado aqui
        // aparece piscando nas dobras (cotovelo, ombro) quando o boneco anda
        float trama = 1.0;
        if (!braco && y > pelvis - 0.05 && y < neck + 0.015) {
          corPano = uRoupa;
          if (uTipo == 4.0 && y > neck - 0.13 && ax > 0.12) corPano = vec3(-1.0);
          if (uTipo == 1.0 && ax < 0.006 && z > 0.0) corPano = vec3(0.6);
          if (uTipo == 2.0 && z > 0.0 && ax < 0.11 && y < pelvis + 0.2 && y > pelvis + 0.06) corPano *= 0.82;
          if (uTipo == 5.0 && y < neck - 0.03 && y > pelvis + 0.04) { corPano = uVest; if (z > 0.05 && ax > 0.04 && ax < 0.13 && y > pelvis + 0.2 && y < pelvis + 0.32) corPano *= 0.75; }
          if (uTipo == 6.0 && z > 0.0 && ax < max(0.0, (y - (neck - 0.3)) * 0.4) && y > neck - 0.3) { corPano = vec3(0.95); if (ax < 0.012) corPano = vec3(0.45, 0.05, 0.05); }
          if (y > neck - 0.025) corPano *= 0.85;
        }
        if (braco && corPano.x < 0.0) {
          float lim = uManga == 0.0 ? 0.0 : uManga == 1.0 ? uX.x + 0.13 : uX.z - 0.015;
          if (ax < lim) corPano = uTipo == 5.0 ? uRoupa : uRoupa;
          if (uManga == 2.0 && ax > uX.z - 0.05 && ax < lim) corPano *= 0.8;
        }
        if (y < pelvis + 0.08 && y > foot + 0.055 && !braco) {
          if (uBermuda < 0.5 || y > calf + 0.08) {
            corPano = uCalca;
            if (uJeans > 0.5) corPano *= 0.92 + 0.08 * step(0.01, abs(ax - 0.02)); // costura lateral suave
          }
          if (abs(y - (pelvis + 0.04)) < 0.014) corPano = vec3(0.1, 0.08, 0.06);
        }
        if (y < foot + 0.07 && !braco) { corPano = uTenis; if (y < 0.022) corPano = vec3(0.9); }
        pano = corPano.x < 0.0 ? 0.0 : 1.0;
        if (pano > 0.5) diffuseColor.rgb = corPano * trama;
        else diffuseColor.rgb = clamp(diffuseColor.rgb * uPele, 0.0, 1.0);
      }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.93, pano);');
  };
  m.customProgramCacheKey = () => 'roupa';
  m.userData.u = u;
  return m;
}
// ---------- roupas com volume ----------
// cada peça é uma "casca" copiada do próprio corpo (mesmos ossos, então mexe junto), só nas partes que a peça cobre,
// empurrada um pouco para fora. O corpo continua pintado por baixo, então não aparece buraco.
const cacheCasca = {};
function casca(corpo, chave, fica, grossura, alisar = 0) {
  const k = corpo.geometry.uuid + chave + alisar;
  if (cacheCasca[k]) return cacheCasca[k];
  const g0 = corpo.geometry, pos = g0.attributes.position, nor = g0.attributes.normal, n = pos.count;
  const ok = new Uint8Array(n); for (let i = 0; i < n; i++) ok[i] = fica(pos.getX(i), pos.getY(i), pos.getZ(i)) ? 1 : 0;
  const g = new T3.BufferGeometry();
  for (const nome of Object.keys(g0.attributes)) g.setAttribute(nome, g0.attributes[nome].clone());
  const p = g.attributes.position, idx = g0.index ? g0.index.array : null, tri = [];
  // alisa a peça (tecido não marca músculo): vértices iguais na mesma posição andam juntos, para não abrir costura
  if (alisar) {
    const chave = i => Math.round(pos.getX(i) * 2000) + ',' + Math.round(pos.getY(i) * 2000) + ',' + Math.round(pos.getZ(i) * 2000);
    const grupo = new Int32Array(n), mapa = new Map(); let ng = 0;
    for (let i = 0; i < n; i++) { const k2 = chave(i); let gi = mapa.get(k2); if (gi === undefined) { gi = ng++; mapa.set(k2, gi); } grupo[i] = gi; }
    const viz = Array.from({ length: ng }, () => new Set()), gp = new Float32Array(ng * 3), gok = new Uint8Array(ng);
    for (let i = 0; i < n; i++) { const gi = grupo[i]; gp[gi * 3] = pos.getX(i); gp[gi * 3 + 1] = pos.getY(i); gp[gi * 3 + 2] = pos.getZ(i); if (ok[i]) gok[gi] = 1; }
    const nt0 = idx ? idx.length : n; for (let i = 0; i < nt0; i += 3) { const v3 = [idx ? idx[i] : i, idx ? idx[i + 1] : i + 1, idx ? idx[i + 2] : i + 2].map(j => grupo[j]); for (const a of v3) for (const b of v3) if (a !== b) viz[a].add(b); }
    for (let it = 0; it < alisar; it++) {
      const novo = gp.slice();
      for (let gi = 0; gi < ng; gi++) { if (!gok[gi] || !viz[gi].size) continue; let sx = 0, sy = 0, sz = 0; for (const o of viz[gi]) { sx += gp[o * 3]; sy += gp[o * 3 + 1]; sz += gp[o * 3 + 2]; } const c = viz[gi].size; novo[gi * 3] = gp[gi * 3] * 0.4 + sx / c * 0.6; novo[gi * 3 + 1] = gp[gi * 3 + 1] * 0.7 + sy / c * 0.3; novo[gi * 3 + 2] = gp[gi * 3 + 2] * 0.4 + sz / c * 0.6; }
      gp.set(novo);
    }
    for (let i = 0; i < n; i++) if (ok[i]) { const gi = grupo[i]; p.setXYZ(i, gp[gi * 3], gp[gi * 3 + 1], gp[gi * 3 + 2]); }
    // luz do tecido: normais da forma alisada, somadas por posição (costuras ficam lisas)
    const gn = new Float32Array(ng * 3), a = new T3.Vector3(), b = new T3.Vector3(), c = new T3.Vector3(), e1 = new T3.Vector3(), e2 = new T3.Vector3();
    for (let i = 0; i < nt0; i += 3) {
      const ia = idx ? idx[i] : i, ib = idx ? idx[i + 1] : i + 1, ic = idx ? idx[i + 2] : i + 2;
      a.fromArray(gp, grupo[ia] * 3); b.fromArray(gp, grupo[ib] * 3); c.fromArray(gp, grupo[ic] * 3);
      e1.subVectors(b, a); e2.subVectors(c, a); e1.cross(e2);
      for (const j of [ia, ib, ic]) { const gi = grupo[j]; gn[gi * 3] += e1.x; gn[gi * 3 + 1] += e1.y; gn[gi * 3 + 2] += e1.z; }
    }
    const nn = g.attributes.normal;
    for (let i = 0; i < n; i++) if (ok[i]) { const gi = grupo[i]; a.set(gn[gi * 3], gn[gi * 3 + 1], gn[gi * 3 + 2]).normalize(); if (a.dot(b.set(nor.getX(i), nor.getY(i), nor.getZ(i))) < 0) a.negate(); nn.setXYZ(i, a.x, a.y, a.z); }
  }
  for (let i = 0; i < n; i++) if (ok[i]) { const t = typeof grossura === 'function' ? grossura(pos.getX(i), pos.getY(i), pos.getZ(i)) : grossura; p.setXYZ(i, p.getX(i) + nor.getX(i) * t, p.getY(i) + nor.getY(i) * t, p.getZ(i) + nor.getZ(i) * t); }
  const nt = idx ? idx.length : n; for (let i = 0; i < nt; i += 3) { const a = idx ? idx[i] : i, b = idx ? idx[i + 1] : i + 1, c = idx ? idx[i + 2] : i + 2; if (ok[a] && ok[b] && ok[c]) tri.push(a, b, c); }
  g.setIndex(tri);
  return (cacheCasca[k] = g);
}
// ---------- peças modeladas no Blender (blender/equip.py): colete e capacete nível 1-3 e as 4 calças ----------
// vêm na pose de T, no mesmo espaço do corpo; os pesos do esqueleto são copiados dos vértices do corpo mais próximos
const cacheSkin = {};
const FILTRO_OSSO = {
  tronco: /^(pelvis|spine_0[123]|neck_01)$/,
  ombro: /^(upperarm_|clavicle_)/,
  perna: /^(pelvis|spine_01|thigh_|calf_|foot_)/,
  pe: /^(foot_|ball_|calf_)/,
};
function partesEquip(fem, nome) {
  const cena = base['equip_' + (fem ? 'feminino' : 'masculino')]; if (!cena) return null;
  const o = cena.getObjectByName(nome); if (!o) return null;
  const partes = []; o.updateMatrixWorld(true);
  o.traverse(m => { if (m.isMesh) partes.push(m); });
  return partes.length ? partes : null;
}
function skinar(geo0, corpo, esq, filtro) {
  const k = corpo.geometry.uuid + geo0.uuid;
  if (cacheSkin[k]) return cacheSkin[k];
  const gb = corpo.geometry, bp = gb.attributes.position, si = gb.attributes.skinIndex, sw = gb.attributes.skinWeight;
  // vértices do corpo que valem para cada filtro (pelo osso que mais manda neles), num grid de 4 cm
  const C = 0.04, grids = {};
  const grade = nomeF => {
    if (grids[nomeF]) return grids[nomeF];
    const re = FILTRO_OSSO[nomeF], g = new Map();
    for (let i = 0; i < bp.count; i++) {
      let mx = 0, bi = 0; for (let c = 0; c < 4; c++) { const w = sw.getComponent(i, c); if (w > mx) { mx = w; bi = si.getComponent(i, c); } }
      const bn = esq.bones[bi]; if (!bn || !re.test(bn.name)) continue;
      const ch = Math.floor(bp.getX(i) / C) + ',' + Math.floor(bp.getY(i) / C) + ',' + Math.floor(bp.getZ(i) / C);
      let l = g.get(ch); if (!l) g.set(ch, l = []); l.push(i);
    }
    return (grids[nomeF] = g);
  };
  const g = geo0.clone(), pos = g.attributes.position, n = pos.count;
  const ind = new Uint16Array(n * 4), pes = new Float32Array(n * 4);
  const melhor = [], acc = new Map();
  for (let v = 0; v < n; v++) {
    const x = pos.getX(v), y = pos.getY(v), z = pos.getZ(v);
    const gr = grade(filtro(x, y, z));
    const cx = Math.floor(x / C), cy = Math.floor(y / C), cz = Math.floor(z / C);
    melhor.length = 0;
    for (let r = 1; r <= 4 && melhor.length < 4; r++) {
      melhor.length = 0;
      for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) for (let c = -r; c <= r; c++) {
        const l = gr.get((cx + a) + ',' + (cy + b) + ',' + (cz + c)); if (!l) continue;
        for (const i of l) { const d = (bp.getX(i) - x) ** 2 + (bp.getY(i) - y) ** 2 + (bp.getZ(i) - z) ** 2; melhor.push([d, i]); }
      }
    }
    melhor.sort((p, q) => p[0] - q[0]);
    acc.clear();
    const lim = Math.min(4, melhor.length);
    for (let q = 0; q < lim; q++) {
      const [d, i] = melhor[q], f = 1 / (Math.sqrt(d) + 0.01);
      for (let c = 0; c < 4; c++) { const w = sw.getComponent(i, c); if (w > 0) { const b = si.getComponent(i, c); acc.set(b, (acc.get(b) || 0) + w * f); } }
    }
    const top = [...acc.entries()].sort((p, q) => q[1] - p[1]).slice(0, 4), soma = top.reduce((s, e) => s + e[1], 0) || 1;
    for (let c = 0; c < 4; c++) { ind[v * 4 + c] = top[c] ? top[c][0] : 0; pes[v * 4 + c] = top[c] ? top[c][1] / soma : (c === 0 && !top.length ? 1 : 0); }
  }
  g.setAttribute('skinIndex', new T3.Uint16BufferAttribute(ind, 4));
  g.setAttribute('skinWeight', new T3.Float32BufferAttribute(pes, 4));
  return (cacheSkin[k] = g);
}
// material da peça: tecido ganha a trama; a calça pega a cor escolhida no vestiário
const cacheMatEq = {};
function matEquip(m0, v) {
  const nome = m0.name || '';
  // cores do vestiário: calça (corCalca), camiseta (corRoupa) e tênis (tenis)
  const corV = { calca: 'calca', calcaDet: 'calca', camisa: 'roupa', camisaDet: 'roupa', tenis: 'tenis' }[nome];
  if (corV && v) {
    const cor = new T3.Color(corV === 'calca' ? v.corCalca : corV === 'roupa' ? v.corRoupa : v.tenis);
    if (/Det$/.test(nome)) cor.multiplyScalar(0.82);
    return corV === 'tenis' ? new T3.MeshStandardMaterial({ color: cor, roughness: 0.6 }) : matPeca(cor, 0.9);
  }
  if (cacheMatEq[nome]) return cacheMatEq[nome];
  const m = m0.clone();
  if (/^tec_/.test(nome)) { m.normalMap = tecidoNormal(); m.normalScale = new T3.Vector2(0.4, 0.4); }
  return (cacheMatEq[nome] = m);
}
// empurra a peça para fora, na horizontal a partir do eixo do tronco (fica por cima de jaqueta/moletom grossos)
const cacheInfla = {};
function inflar(g, extra) {
  if (!(extra > 0.0005)) return g;
  const k = g.uuid + ':' + extra.toFixed(4); if (cacheInfla[k]) return cacheInfla[k];
  const n = g.clone(), p = n.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), d = Math.hypot(x, z) || 1; p.setXYZ(i, x + x / d * extra, p.getY(i), z + z / d * extra); }
  n.computeBoundingSphere();
  return (cacheInfla[k] = n);
}
let texTecido = null;
function tecidoNormal() {
  if (texTecido) return texTecido;
  // trama de tecido suave (ondas, sem degrau de pixel). A antiga era um xadrez de 4 px repetido 24x: na tela
  // isso virava serrilhado e brilho piscando na roupa quando o boneco andava (“textura tremendo”)
  const c = M3.tela2d(128, 128, (g, w, h) => {
    const img = g.createImageData(w, h), d = img.data, k = Math.PI * 2 / 16;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const t = Math.sin((x + y) * k) * 0.3, nx = t, ny = t, i = (y * w + x) * 4; // sarja: diagonais suaves
      d[i] = 128 + nx * 127; d[i + 1] = 128 + ny * 127; d[i + 2] = 255; d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  });
  texTecido = new T3.CanvasTexture(c); texTecido.wrapS = texTecido.wrapT = T3.RepeatWrapping; texTecido.repeat.set(10, 10);
  texTecido.anisotropy = 8; // de lado (perna, braço) a trama não vira chuvisco
  return texTecido;
}
function matPeca(cor, rug, extra) { return new T3.MeshStandardMaterial(Object.assign({ color: cor, roughness: rug, metalness: 0, normalMap: tecidoNormal(), normalScale: new T3.Vector2(0.15, 0.15) }, extra || {})); }
function anelTecido(rx, rz, esp, alt, m) {
  const o = new T3.Mesh(geo('anelTec' + ((rx * 100) | 0) + ((rz * 100) | 0), () => new T3.TorusGeometry(1, esp, 6, 28)), m);
  o.rotation.x = Math.PI / 2; o.scale.set(rx, rz, alt); return o;
}
function vestir(corpo, esq, v, b, fem) {
  const neck = b.y.neck, pelvis = b.y.pelvis, calf = b.y.calf, foot = b.y.foot, up = b.x.upper, hand = b.x.hand, lower = b.x.lower;
  const manga = { regata: 0, camiseta: 1, jaqueta: 2, moletom: 2, colete: 2, terno: 2 }[v.roupa] ?? 2;
  const braco = (ax, y) => ax > up * 0.88 && y > neck - 0.28;
  // camiseta: manga até o meio do bíceps; jaqueta/moletom: quase no pulso
  const limManga = manga === 0 ? 0 : manga === 1 ? up + (lower - up) * 0.42 : hand - 0.02;
  // camisa cobre a cintura por fora da calça; calça sobe um pouco por baixo (camadas sem z-fight)
  const barraCima = pelvis - 0.02;
  const ficaCima = (x, y) => {
    const ax = Math.abs(x);
    if (braco(ax, y)) return ax < limManga && y > neck - 0.32;
    if (v.roupa === 'regata' && y > neck - 0.14 && ax > 0.11) return false;
    // colete de roupa: só tronco (sem manga longa), ombros cobertos
    if (v.roupa === 'colete' && braco(ax, y)) return ax < up + 0.06;
    return y > barraCima && y < neck + 0.012 && ax < up * 1.05;
  };
  const bermuda = v.calca === 'bermuda';
  const ficaBaixo = (x, y) => {
    const ax = Math.abs(x);
    if (braco(ax, y)) return false;
    const baixo = bermuda ? calf + 0.08 : foot + 0.055;
    return y < pelvis + 0.085 && y > baixo;
  };
  const ficaPe = (x, y) => !braco(Math.abs(x), y) && y < foot + 0.07;
  const grossoBase = { jaqueta: 0.02, moletom: 0.022, colete: 0.014, terno: 0.015, camiseta: 0.008, regata: 0.007 }[v.roupa] || 0.011;
  const pecas = [];
  // peças do Blender (quando o arquivo carregou): calça, camiseta e tênis
  const calcaB = partesEquip(fem, 'calca_' + v.calca), camisaB = v.roupa === 'camiseta' && partesEquip(fem, 'camiseta'), tenisB = partesEquip(fem, 'tenis');
  const ombroX = up - 0.01;
  const peca = (geo, m) => { const s = new T3.SkinnedMesh(geo, m); s.bind(esq, corpo.bindMatrix); s.castShadow = false; s.receiveShadow = false; s.frustumCulled = false; corpo.parent.add(s); pecas.push(s); return s; };
  const corCima = v.roupa === 'colete' ? '#2a3038' : v.corRoupa;
  const rugCima = v.roupa === 'jaqueta' ? 0.66 : v.roupa === 'terno' ? 0.7 : v.roupa === 'moletom' ? 0.94 : 0.88;
  // grossura da casca: mais fina nos braços, mais volume no peito, barra da camisa um pouco mais grossa (fica por cima da calça)
  const grossoCima = (x, y) => {
    const ax = Math.abs(x), noBraco = braco(ax, y);
    let t = grossoBase + 0.007;
    if (noBraco) t *= 0.72;
    else {
      t += 0.004; // peito/costas
      if (y < pelvis + 0.12) t += 0.01; // barra por cima da calça
      if (y > neck - 0.08) t *= 0.85; // ombro/gola mais justa
    }
    return t;
  };
  if (camisaB) for (const m of camisaB) peca(skinar(m.geometry, corpo, esq, x => Math.abs(x) > ombroX ? 'ombro' : 'tronco'), matEquip(m.material, v));
  else peca(casca(corpo, 'cima2' + v.roupa, ficaCima, grossoCima, 7), matPeca(corCima, rugCima, v.roupa === 'jaqueta' ? { normalScale: new T3.Vector2(0.12, 0.12) } : null));
  // calça: jeans mais justa; cargo/moletom mais folgada na coxa; bermuda corta acima do joelho
  const jeans = v.calca === 'jeans', cargo = v.calca === 'cargo', moletomP = v.calca === 'moletom';
  const grossoBaixo = (x, y) => {
    let t = jeans ? 0.012 : cargo ? 0.02 : moletomP ? 0.018 : 0.014;
    t += 0.006;
    if (y > pelvis - 0.02) t *= 0.75; // cintura por baixo da camisa
    if (y < calf + 0.15 && y > foot + 0.1) t *= jeans ? 0.85 : 1.05; // canela
    if (cargo && y < pelvis - 0.05 && y > calf + 0.15) t += 0.008; // coxa baggy
    return t;
  };
  const mCal = matPeca(v.corCalca, jeans ? 0.78 : moletomP ? 0.95 : 0.88, jeans ? { normalScale: new T3.Vector2(0.22, 0.22) } : null);
  if (calcaB) for (const m of calcaB) peca(skinar(m.geometry, corpo, esq, () => 'perna'), matEquip(m.material, v));
  else peca(casca(corpo, 'baixo2' + v.calca, ficaBaixo, grossoBaixo, 6), mCal);
  if (tenisB) for (const m of tenisB) peca(skinar(m.geometry, corpo, esq, () => 'pe'), matEquip(m.material, v));
  else peca(casca(corpo, 'pe2', ficaPe, (x, y) => y < 0.028 ? 0.02 : 0.011), new T3.MeshStandardMaterial({ color: v.tenis, roughness: 0.52, metalness: 0.05 }));
  // detalhes (gola, zíper, cinto, barras) — pose de T, presos nos ossos
  const det = new T3.Group(), add = (g, m, x, y, z, rx = 0, ry = 0, rz = 0) => { const o = new T3.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = false; det.add(o); return o; };
  const escuro = new T3.Color(corCima).multiplyScalar(0.72);
  const metal = mat('zipMetal', { color: 0xb8bcc4, roughness: 0.3, metalness: 0.9 });
  const tr = medirTronco(corpo, neck);
  const pz = tr.frente(pelvis + 0.35) + grossoBase + 0.012;
  const rxCint = fem ? 0.155 : 0.168, rzCint = fem ? 0.108 : 0.118;
  if (v.roupa === 'jaqueta') {
    add(geo('golaJ2', () => new T3.TorusGeometry(0.078, 0.02, 8, 24, Math.PI * 1.55)), matPeca(escuro, 0.55), 0, neck - 0.008, 0.01, Math.PI / 2, 0, Math.PI * 0.25 + Math.PI / 2);
    add(geo('ziperJ2', () => new T3.BoxGeometry(0.007, 1, 0.005)), metal, 0, (neck + pelvis) / 2 + 0.02, pz).scale.y = (neck - pelvis) * 0.88;
    for (const s of [-1, 1]) add(geo('bolsoJaq', () => caixaRedonda(0.09, 0.08, 0.02, 0.008)), matPeca(escuro, 0.7), s * 0.1, pelvis + 0.14, pz + 0.01);
  } else if (v.roupa === 'moletom') {
    const cap = add(geo('capuz2', () => new T3.SphereGeometry(0.135, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62)), matPeca(corCima, 0.94), 0, neck + 0.01, -0.06, -1.85, 0, 0);
    cap.scale.set(1.05, 0.72, 0.95);
    add(geo('bolsoCang2', () => caixaRedonda(0.22, 0.1, 0.035, 0.015)), matPeca(escuro, 0.94), 0, pelvis + 0.15, pz + 0.01);
    for (const s of [-1, 1]) add(geo('cordao2', () => new T3.CylinderGeometry(0.004, 0.004, 0.14, 6)), mat('cordaoB', { color: 0xf1f5f9, roughness: 0.8 }), s * 0.028, neck - 0.09, pz + 0.02);
  } else if (v.roupa === 'colete') {
    // colete fashion: placas arredondadas + alças de ombro (não boxes chatas)
    const mv = matPeca(v.corRoupa, 0.78), mv2 = matPeca(new T3.Color(v.corRoupa).multiplyScalar(0.78), 0.82);
    const yPeito = pelvis + (neck - pelvis) * 0.55;
    add(geo('placaFv', () => caixaRedonda(0.26, 0.34, 0.045, 0.02)), mv, 0, yPeito, tr.frente(yPeito) + grossoBase + 0.02);
    add(geo('placaTv', () => caixaRedonda(0.26, 0.36, 0.04, 0.02)), mv, 0, yPeito, tr.costas(yPeito) - grossoBase - 0.02);
    for (const x of [-0.08, 0, 0.08]) add(geo('bolsoVest', () => caixaRedonda(0.07, 0.085, 0.04, 0.01)), mv2, x, pelvis + 0.18, tr.frente(pelvis + 0.18) + grossoBase + 0.04);
    for (const s of [-1, 1]) {
      const al = add(geo('alcaVest', () => new T3.TorusGeometry(0.07, 0.014, 6, 16, Math.PI)), mv2, s * 0.1, neck - 0.04, 0.02, Math.PI / 2, 0, s > 0 ? -0.4 : 0.4 + Math.PI);
      al.scale.set(1, 0.85, 1);
    }
  } else if (v.roupa === 'terno') {
    add(geo('gravata2', () => new T3.BoxGeometry(0.032, 0.28, 0.01)), mat('gravataV', { color: 0x7f1d1d, roughness: 0.5 }), 0, neck - 0.18, pz + 0.01);
    add(geo('lapela', () => new T3.BoxGeometry(0.12, 0.16, 0.008)), matPeca(escuro, 0.65), 0.06, neck - 0.12, pz);
  } else if ((v.roupa === 'camiseta' && !camisaB) || v.roupa === 'regata') {
    // gola redonda baixa
    const gola = anelTecido(0.075, 0.07, 0.012, 0.7, matPeca(escuro, 0.9));
    gola.position.set(0, neck - 0.02, 0.015); det.add(gola);
  }
  // punhos / barra da manga
  if (manga === 2) for (const [s, osso] of [[1, 'lowerarm_l'], [-1, 'lowerarm_r']]) {
    const i = esq.bones.findIndex(bn => bn.name === osso); if (i < 0) continue;
    const pt = new T3.Vector3().setFromMatrixPosition(esq.boneInverses[i].clone().invert());
    const punho = anelTecido(0.055, 0.055, 0.01, 0.9, matPeca(escuro, rugCima));
    punho.position.set(pt.x + s * 0.02, pt.y - 0.16, pt.z); prender(esq, osso, punho);
  }
  // cinto + fivela (encaixa na cintura medida)
  if (!calcaB) {
  const cinto = add(geo('cinto2', () => new T3.CylinderGeometry(1, 1, 0.038, 28, 1, true)), mat('cintoC', { color: 0x1a120e, roughness: 0.42, side: T3.DoubleSide }), 0, pelvis + 0.04, 0);
  cinto.scale.set(rxCint + 0.012, 1, rzCint + 0.012);
  add(geo('fivela2', () => caixaRedonda(0.048, 0.034, 0.012, 0.004)), metal, 0, pelvis + 0.04, rzCint + 0.014);
  // costura frontal do jeans
  if (jeans) add(geo('costuraJ', () => new T3.BoxGeometry(0.004, 0.22, 0.003)), matPeca(new T3.Color(v.corCalca).multiplyScalar(0.55), 0.9), 0, pelvis - 0.08, rzCint + 0.002);
  }
  prender(esq, 'spine_02', det);
  // barra da calça / bermuda (anel no tornozelo ou abaixo do joelho)
  const yBarra = bermuda ? calf + 0.1 : foot + 0.07;
  if (!calcaB) for (const [s, osso] of [[1, bermuda ? 'calf_l' : 'foot_l'], [-1, bermuda ? 'calf_r' : 'foot_r']]) {
    const i = esq.bones.findIndex(bn => bn.name === osso); if (i < 0) continue;
    const pt = new T3.Vector3().setFromMatrixPosition(esq.boneInverses[i].clone().invert());
    const r = bermuda ? 0.07 : 0.055;
    const barra = anelTecido(r, r, moletomP ? 0.014 : 0.009, 1, matPeca(new T3.Color(v.corCalca).multiplyScalar(0.85), 0.9));
    barra.position.set(pt.x, bermuda ? pt.y + 0.05 : pt.y + 0.02, pt.z);
    prender(esq, osso, barra);
  }
  // bolsos cargo volumosos na coxa
  if (cargo && !calcaB) for (const [s, osso] of [[1, 'thigh_l'], [-1, 'thigh_r']]) {
    const i = esq.bones.findIndex(bn => bn.name === osso); if (i < 0) continue;
    const pt = new T3.Vector3().setFromMatrixPosition(esq.boneInverses[i].clone().invert());
    const bolso = new T3.Mesh(geo('bolsoCargo2', () => caixaRedonda(0.055, 0.13, 0.07, 0.012)), matPeca(new T3.Color(v.corCalca).multiplyScalar(0.82), 0.9));
    bolso.position.set(pt.x + s * 0.09, pt.y - 0.18, pt.z + 0.02); bolso.castShadow = true; prender(esq, osso, bolso);
    const aba = new T3.Mesh(geo('abaCargo', () => caixaRedonda(0.052, 0.03, 0.072, 0.008)), matPeca(new T3.Color(v.corCalca).multiplyScalar(0.7), 0.9));
    aba.position.set(pt.x + s * 0.09, pt.y - 0.11, pt.z + 0.02); prender(esq, osso, aba);
  }
  return pecas;
}
// prende um objeto (feito na pose de T, em metros do modelo) num osso
function prender(esq, nome, obj) {
  const i = esq.bones.findIndex(b => b.name === nome); if (i < 0) return;
  const h = new T3.Group(); h.matrixAutoUpdate = false; h.matrix.copy(esq.boneInverses[i]);
  esq.bones[i].add(h); h.add(obj); return h;
}
function acessorios(v, esq, b, team, corpo, fem) {
  const hy = b.y.head, g = new T3.Group(), add = (geom, m, x, y, z, sx = 1, sy = 1, sz = 1) => { const o = new T3.Mesh(geom, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = true; g.add(o); return o; };
  const topo = hy + b.cabeca, cz = 0.02;
  const mChap = mat('chap' + v.corChapeu, { color: v.corChapeu, roughness: 0.85 });
  const R = b.raio;
  const chapeu = new T3.Group(); g.add(chapeu);
  const ch = (geom, m, x, y, z, sx, sy, sz) => { const o = add(geom, m, x, y, z, sx, sy, sz); g.remove(o); chapeu.add(o); return o; };
  if (v.chapeu === 'bone' || v.chapeu === 'boneTras') {
    const s = new T3.Group(); chapeu.add(s); s.position.set(0, topo - R * 0.55, cz); if (v.chapeu === 'boneTras') s.rotation.y = Math.PI;
    const c1 = new T3.Mesh(geo('boneR', () => new T3.SphereGeometry(1, 22, 10, 0, Math.PI * 2, 0, Math.PI * 0.5)), mChap); c1.scale.set(R * 1.02, R * 0.85, R * 1.08); s.add(c1);
    const aba = new T3.Mesh(geo('abaR', () => new T3.CylinderGeometry(1, 1, 0.012, 20, 1, false, -Math.PI / 2, Math.PI)), mChap); aba.scale.set(R * 0.8, 1, R * 0.95); aba.position.set(0, 0.0, R * 0.85); aba.rotation.x = 0.12; s.add(aba);
  } else if (v.chapeu === 'touca') ch(geo('toucaR', () => new T3.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.56)), mChap, 0, topo - R * 0.62, cz, R * 1.05, R * 1.05, R * 1.1);
  else if (v.chapeu === 'bandana') ch(geo('bandR', () => new T3.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.42)), mChap, 0, topo - R * 0.5, cz, R * 1.03, R * 0.9, R * 1.08);
  else if (v.chapeu === 'chapeu') { ch(geo('copaR', () => new T3.CylinderGeometry(0.85, 1, 1, 22)), mChap, 0, topo - 0.01, cz, R * 0.95, 0.11, R * 0.95); ch(geo('abaChR', () => new T3.CylinderGeometry(1, 1, 0.012, 26)), mChap, 0, topo - 0.065, cz, R * 1.75, 1, R * 1.75); }
  if (v.acessorio === 'oculos' || v.acessorio === 'oculosSol') {
    const lente = v.acessorio === 'oculosSol' ? mat('lenteEsc', { color: 0x0a0a0a, roughness: 0.05, metalness: 0.6 }) : mat('lenteClara', { color: 0xbfd7ea, roughness: 0.05, transparent: true, opacity: 0.35 });
    const arm = mat('armacao', { color: 0x111111, roughness: 0.4 });
    for (const s of [-1, 1]) { add(geo('lenteR', () => new T3.CylinderGeometry(0.024, 0.024, 0.005, 16)), lente, 0.033 * s, b.y.olho, b.z.olho + 0.012).rotation.x = Math.PI / 2; add(geo('haste', () => new T3.BoxGeometry(0.004, 0.006, 0.1)), arm, 0.072 * s, b.y.olho + 0.004, b.z.olho - 0.045); }
    add(geo('ponteR', () => new T3.BoxGeometry(0.11, 0.006, 0.006)), arm, 0, b.y.olho + 0.016, b.z.olho + 0.014);
  }
  if (v.acessorio === 'mascara') add(geo('mascR', () => new T3.SphereGeometry(1, 16, 10, -Math.PI * 0.45, Math.PI * 0.9, Math.PI * 0.45, Math.PI * 0.4)), mat('mascaraB', { color: 0xe8f1f5, roughness: 0.8, side: T3.DoubleSide }), 0, b.y.olho - 0.035, b.z.olho - 0.07, R * 0.9, R * 0.9, R * 0.95);
  if (v.acessorio === 'bandanaRosto') add(geo('bandRostoR', () => new T3.SphereGeometry(1, 18, 10, -Math.PI * 0.6, Math.PI * 1.2, Math.PI * 0.5, Math.PI * 0.4)), mChap, 0, b.y.olho - 0.02, b.z.olho - 0.075, R * 0.92, R * 0.95, R * 1.0);
  if (v.acessorio === 'balaclava') add(geo('balaR', () => new T3.SphereGeometry(1, 22, 16)), mat('balaclava', { color: 0x141414, roughness: 0.95 }), 0, hy + b.cabeca * 0.45, cz - 0.01, R * 1.04, b.cabeca * 0.62, R * 1.12);
  if (v.acessorio === 'corrente') { const o = add(geo('correnteR', () => new T3.TorusGeometry(0.09, 0.008, 6, 24)), mat('ouro', { color: 0xd4a017, roughness: 0.25, metalness: 1 }), 0, b.y.neck - 0.05, 0.03); o.rotation.x = Math.PI / 2.4; }
  try { mascaraCofre(v, add, b, hy, cz, R); } catch (e) { console.warn('máscara', e); }
  // capacete do jogo: casco largo o bastante para cobrir o cabelo (o antigo era do tamanho da cabeça e o
  // cabelo atravessava), aba de borracha em volta
  const capMil = new T3.Group(); g.add(capMil); capMil.visible = false;
  {
    const mCap = mat('capMil2', { color: 0x46523d, roughness: 0.78, metalness: 0.05 }), mBorda = mat('capBorda', { color: 0x23271f, roughness: 0.9 });
    const rx = R * 1.32, rz = R * 1.42, ry = b.cabeca * 0.8, cy = hy + b.cabeca * 0.42, zc = cz - 0.01, CORTE = 0.56;
    const casco = new T3.Mesh(geo('capCasco', () => new T3.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI * CORTE)), mCap);
    casco.scale.set(rx, ry, rz); casco.position.set(0, cy, zc); capMil.add(casco);
    const yb = cy + Math.cos(Math.PI * CORTE) * ry, rb = Math.sin(Math.PI * CORTE);
    const borda = new T3.Mesh(geo('capAba', () => new T3.TorusGeometry(1, 0.07, 6, 32)), mBorda);
    borda.rotation.x = Math.PI / 2; borda.scale.set(rx * rb * 1.01, rz * rb * 1.01, 0.12); borda.position.set(0, yb, zc); capMil.add(borda);
    capMil.traverse(o => { if (o.isMesh) o.castShadow = true; });
  }
  // capacete modelado no Blender: um por nível, no lugar do casco simples
  let capNiv = null;
  if (partesEquip(fem, 'capacete1')) {
    while (capMil.children.length) capMil.remove(capMil.children[0]);
    capNiv = [null];
    for (let n = 1; n <= 3; n++) {
      const gr = new T3.Group(); gr.visible = n === 1;
      for (const m of partesEquip(fem, 'capacete' + n)) { const o = new T3.Mesh(m.geometry, matEquip(m.material)); o.castShadow = true; gr.add(o); }
      capMil.add(gr); capNiv.push(gr);
    }
  }
  prender(esq, 'Head', g);
  if (team >= 0) for (const s of [-1, 1]) { const ba = new T3.Mesh(geo('bracR', () => new T3.CylinderGeometry(0.058, 0.058, 0.05, 12)), mat('bracadeira' + team, { color: team ? 0xef4444 : 0x3b82f6, emissive: team ? 0x7f1d1d : 0x1e3a8a, emissiveIntensity: 0.6 })); ba.rotation.z = Math.PI / 2; ba.position.set(s * (b.x.upper + 0.12), b.y.ombro, -0.06); const hh = prender(esq, s > 0 ? 'upperarm_l' : 'upperarm_r', ba); }
  { const tC = new T3.Group(); try { mochilaCofre(v, tC, b); } catch (e) { console.warn('mochila', e); } if (tC.children.length) prender(esq, 'spine_02', tC); }
  // mochila do jogo (nível 1-3), modelada no Blender, nas costas
  let mochilaB = null, mochilaNiv = null;
  if (corpo && partesEquip(fem, 'mochila1')) {
    const extra = Math.max(0, ({ jaqueta: 0.02, moletom: 0.022, colete: 0.014, terno: 0.015, camiseta: 0.008, regata: 0.007 }[v.roupa] || 0.011) + 0.011 - 0.012 - (v.roupa === 'camiseta' ? 0.007 : 0));
    mochilaB = new T3.Group(); mochilaB.visible = false; corpo.parent.add(mochilaB); mochilaNiv = [null];
    for (let n = 1; n <= 3; n++) {
      const gr = new T3.Group(); gr.visible = n === 1; mochilaB.add(gr); mochilaNiv.push(gr);
      for (const m of partesEquip(fem, 'mochila' + n)) {
        const s = new T3.SkinnedMesh(skinar(inflar(m.geometry, extra), corpo, esq, () => 'tronco'), matEquip(m.material));
        s.bind(esq, corpo.bindMatrix); s.castShadow = true; s.frustumCulled = false; gr.add(s);
      }
    }
  }
  return { capMil, capNiv, chapeu, mochilaB, mochilaNiv };
}
// ---------- peças do Cofre: máscaras (rosto inteiro), mochilas nas costas e pintura das armas ----------
// placa do rosto: pedaço de elipsoide virado para a frente (+z), da testa ao queixo
const geoRosto = () => geo('rostoCofre', () => new T3.SphereGeometry(1, 24, 16, Math.PI * 0.5 - Math.PI * 0.36, Math.PI * 0.72, Math.PI * 0.2, Math.PI * 0.62));
function mascaraCofre(v, add, b, hy, cz, R) {
  const tipo = v.mascara; if (!tipo || tipo === 'nenhuma') return;
  const cy = hy + b.cabeca * 0.45, sx = R * 1.1, sy = b.cabeca * 0.66, sz = R * 1.2, frente = cz + sz * 0.93;
  const placa = m => { const o = add(geoRosto(), m, 0, cy, cz, sx, sy, sz); o.material.side = T3.DoubleSide; return o; };
  const olhos = (m, w, h) => { for (const s of [-1, 1]) add(geo('olhoMasc', () => new T3.SphereGeometry(1, 12, 8)), m, 0.036 * s, b.y.olho, frente - 0.006, w, h, 0.012); };
  const preto = mat('mascPreto', { color: 0x050505, roughness: 0.9 });
  if (tipo === 'branca') {
    placa(mat('mascBranca', { color: 0xf4f6f8, roughness: 0.55 }));
    olhos(preto, 0.022, 0.012);
    add(geo('bocaBranca', () => new T3.BoxGeometry(1, 1, 1)), preto, 0, b.y.olho - 0.075, frente - 0.014, 0.03, 0.004, 0.01);
  } else if (tipo === 'bandana') {
    const o = add(geo('rostoBaixo', () => new T3.SphereGeometry(1, 24, 10, Math.PI * 0.5 - Math.PI * 0.42, Math.PI * 0.84, Math.PI * 0.5, Math.PI * 0.34)), mat('mascBandana', M3.texTecido ? { map: M3.texTecido('#a11d1d'), roughness: 0.9, side: T3.DoubleSide } : { color: 0xa11d1d, roughness: 0.9, side: T3.DoubleSide }), 0, cy, cz, sx * 1.02, sy, sz * 1.02);
    const n = add(geo('noBandana', () => new T3.ConeGeometry(1, 1, 8)), mat('mascBandana', {}), 0, b.y.olho - 0.1, cz - sz * 0.9, 0.03, 0.08, 0.02); n.rotation.x = Math.PI;
  } else if (tipo === 'caveira') {
    placa(mat('mascCaveira', { color: 0xeeeae0, roughness: 0.7 }));
    olhos(preto, 0.026, 0.024);
    add(geo('narizCav', () => new T3.ConeGeometry(1, 1, 3)), preto, 0, b.y.olho - 0.04, frente, 0.012, 0.022, 0.006).rotation.z = Math.PI;
    for (let i = -3; i <= 3; i++) add(geo('denteCav', () => new T3.BoxGeometry(1, 1, 1)), preto, i * 0.012, b.y.olho - 0.078, frente - 0.012, 0.003, 0.02, 0.01);
  } else if (tipo === 'gas') {
    placa(mat('mascGas', { color: 0x2b2f33, roughness: 0.6, metalness: 0.2 }));
    for (const s of [-1, 1]) { const l = add(geo('lenteGas', () => new T3.CylinderGeometry(1, 1, 1, 18)), mat('vidroGas', { color: 0x9bd3c8, roughness: 0.05, metalness: 0.5, emissive: 0x0b3b34, emissiveIntensity: 0.6 }), 0.037 * s, b.y.olho, frente + 0.004, 0.026, 0.012, 0.026); l.rotation.x = Math.PI / 2; }
    const f = add(geo('filtroGas', () => new T3.CylinderGeometry(1, 1.1, 1, 18)), mat('filtroGas', { color: 0x4b5563, roughness: 0.45, metalness: 0.6 }), 0, b.y.olho - 0.075, frente + 0.02, 0.03, 0.05, 0.03); f.rotation.x = Math.PI / 2;
  } else if (tipo === 'visor') {
    placa(mat('mascVisor', { color: 0x0b0f17, roughness: 0.4, metalness: 0.3 }));
    const faixa = add(geo('faixaVisor', () => new T3.TorusGeometry(1, 0.09, 6, 30, Math.PI * 0.62)), mat('neonVisor', { color: 0x22d3ee, emissive: 0x22d3ee, emissiveIntensity: 2.2, toneMapped: false }), 0, b.y.olho, cz, sx * 1.02, sz * 1.03, 0.14);
    faixa.rotation.x = Math.PI / 2; faixa.rotation.z = Math.PI * 0.19;
  } else if (tipo === 'oni') {
    placa(mat('mascOni', { color: 0xa11d1d, roughness: 0.45 }));
    olhos(mat('olhoOni', { color: 0xfff1c1, emissive: 0xffd166, emissiveIntensity: 1.4 }), 0.024, 0.01);
    for (const s of [-1, 1]) { const c = add(geo('chifre', () => new T3.ConeGeometry(1, 1, 10)), mat('chifreOni', { color: 0xf5f0e6, roughness: 0.5 }), 0.05 * s, cy + sy * 0.78, cz + sz * 0.45, 0.016, 0.06, 0.016); c.rotation.z = -s * 0.35; }
    for (const s of [-1, 1]) add(geo('presa', () => new T3.ConeGeometry(1, 1, 6)), mat('chifreOni', {}), 0.022 * s, b.y.olho - 0.07, frente - 0.006, 0.007, 0.022, 0.007).rotation.z = Math.PI;
  } else if (tipo === 'dourada') {
    placa(mat('mascOuro', { color: 0xd4a017, roughness: 0.2, metalness: 1, emissive: 0x2a1c00, emissiveIntensity: 0.6 }));
    olhos(preto, 0.024, 0.014);
    add(geo('bocaOuro', () => new T3.BoxGeometry(1, 1, 1)), preto, 0, b.y.olho - 0.075, frente - 0.012, 0.035, 0.005, 0.01);
  }
}
let texGrana = null;
function mochilaCofre(v, t, b) {
  const d = S.MOCHILAS && S.MOCHILAS[v.mochila]; if (!d) return;
  const add = (g, m, x, y, z, sx = 1, sy = 1, sz = 1) => { const o = new T3.Mesh(g, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = true; t.add(o); return o; };
  const extra = d.metal ? { metalness: 0.9, roughness: 0.25 } : {};
  const mCorpo = d.metal ? mat('moch' + v.mochila, Object.assign({ color: d.cor }, extra)) : matPeca(d.cor, 0.8);
  const mDet = d.brilho ? mat('mochDetN' + v.mochila, { color: d.detalhe, emissive: d.detalhe, emissiveIntensity: 2, toneMapped: false }) : mat('mochDet' + v.mochila, Object.assign({ color: d.detalhe, roughness: 0.7 }, extra));
  const y0 = b.y.pelvis + 0.36, z0 = -0.2;
  if (d.grana) {
    if (!texGrana && M3.tela2d) texGrana = M3.tex(M3.tela2d(128, 128, (g, w, h) => { g.fillStyle = d.cor; g.fillRect(0, 0, w, h); g.fillStyle = d.detalhe; g.font = 'bold 90px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('$', w / 2, h / 2 + 4); }), 1, 1);
    add(geo('sacoGrana', () => new T3.SphereGeometry(1, 18, 14)), texGrana ? mat('sacoGranaM', { map: texGrana, roughness: 0.9 }) : mCorpo, 0, y0, z0 - 0.02, 0.17, 0.2, 0.13);
    add(geo('noGrana', () => new T3.CylinderGeometry(1, 1.4, 1, 12)), mDet, 0, y0 + 0.21, z0 - 0.02, 0.035, 0.05, 0.035);
  } else {
    add(geo('mochCorpo', () => new T3.BoxGeometry(1, 1, 1, 2, 2, 2)), mCorpo, 0, y0, z0, 0.3, 0.38, 0.15);
    add(geo('mochTampa', () => new T3.CylinderGeometry(1, 1, 1, 16, 1, false, 0, Math.PI)), mCorpo, 0, y0 + 0.19, z0, 0.15, 0.3, 0.075).rotation.set(0, Math.PI / 2, Math.PI / 2);
    add(geo('mochBolso', () => new T3.BoxGeometry(1, 1, 1)), mDet, 0, y0 - 0.07, z0 - 0.085, 0.22, 0.15, 0.04);
    if (v.mochila === 'tatica') for (const s of [-1, 1]) add(geo('mochBolsoLado', () => new T3.BoxGeometry(1, 1, 1)), mDet, s * 0.17, y0 - 0.03, z0, 0.05, 0.16, 0.11);
    if (d.brilho) for (const s of [-1, 1]) add(geo('mochFaixa', () => new T3.BoxGeometry(1, 1, 1)), mDet, s * 0.152, y0, z0 - 0.02, 0.008, 0.34, 0.012);
  }
  // alças por cima dos ombros
  const mAlca = mat('mochAlca', { color: 0x1a1a1a, roughness: 0.8 });
  for (const s of [-1, 1]) {
    add(geo('alcaTopo', () => new T3.BoxGeometry(1, 1, 1)), mAlca, s * 0.1, b.y.ombro + 0.035, -0.02, 0.045, 0.02, 0.24);
    add(geo('alcaFrente', () => new T3.BoxGeometry(1, 1, 1)), mAlca, s * 0.1, b.y.ombro - 0.1, 0.105, 0.04, 0.25, 0.015);
  }
}
// pinta a arma com a skin escolhida no Cofre (vale para a arma na mão e para a de 1ª pessoa)
M3.pintarArma = function (obj, skin) {
  const d = obj && S.SKINS_ARMA && S.SKINS_ARMA[skin]; if (!d) return;
  obj.traverse(o => {
    if (!o.isMesh || !o.material || Array.isArray(o.material) || o.material.transparent) return;
    const m = o.material.clone(); m.color && m.color.set(d.cor);
    if (m.map) m.color.multiplyScalar(1.6);
    if ('roughness' in m) m.roughness = d.rough; if ('metalness' in m) m.metalness = d.metal;
    if (d.emis && m.emissive) { m.emissive.set(d.emis); m.emissiveIntensity = d.ei || 0.5; }
    o.material = m;
  });
};

// ---------- colete e mochila do jogo ----------
// medidas reais do tronco (pose de T): onde fica a frente, as costas, a lateral e o topo do ombro em cada altura.
// Com isso colete e mochila encostam por FORA da roupa em vez de afundar no corpo
const cacheTronco = {};
function medirTronco(corpo, neck) {
  const k = corpo.geometry.uuid; if (cacheTronco[k]) return cacheTronco[k];
  const pos = corpo.geometry.attributes.position, N = 120, P = 0.02; // faixas de 2 cm
  const fr = new Float32Array(N).fill(-9), co = new Float32Array(N).fill(9), la = new Float32Array(N).fill(0);
  let ombroTopo = -9;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), f = Math.floor(y / P); if (f < 0 || f >= N) continue;
    const ax = Math.abs(x);
    if (ax < 0.07) { if (z > fr[f]) fr[f] = z; if (z < co[f]) co[f] = z; }
    if (Math.abs(z) < 0.06 && ax > la[f] && ax < 0.24) la[f] = ax;
    // topo do ombro: fora do pescoço e abaixo dele (senão pega a cabeça)
    if (ax > 0.09 && ax < 0.14 && Math.abs(z) < 0.07 && y < neck - 0.01 && y > ombroTopo) ombroTopo = y;
  }
  const amostra = (arr, y, vazio) => { const f = Math.max(0, Math.min(N - 1, Math.floor(y / P))); for (let d = 0; d < 6; d++) { for (const g of [f - d, f + d]) if (g >= 0 && g < N && arr[g] !== vazio) return arr[g]; } return 0; };
  return (cacheTronco[k] = { frente: y => amostra(fr, y, -9), costas: y => amostra(co, y, 9), lado: y => amostra(la, y, 0), ombroTopo });
}
// caixa com cantos arredondados (mochila, bolsos) a partir de uma caixa subdividida
function caixaRedonda(w, h, d, r) {
  const g = new T3.BoxGeometry(w, h, d, 6, 6, 4), p = g.attributes.position, v = new T3.Vector3(), c = new T3.Vector3();
  const hx = w / 2 - r, hy = h / 2 - r, hz = d / 2 - r;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); c.set(Math.max(-hx, Math.min(hx, v.x)), Math.max(-hy, Math.min(hy, v.y)), Math.max(-hz, Math.min(hz, v.z)));
    v.sub(c); if (v.lengthSq() > 1e-10) v.setLength(r); v.add(c); p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals(); return g;
}
function pintarEquip(o, cor, metal = 0.25, rug = 0.62) {
  o.traverse(n => {
    if (n.scale && Math.abs(n.scale.x - 100) < 0.5) n.scale.set(1, 1, 1);
    if (!n.isMesh) return;
    n.castShadow = true; n.receiveShadow = false; n.frustumCulled = false;
    const src = Array.isArray(n.material) ? n.material[0] : n.material;
    const m = src.clone();
    m.color = new T3.Color(cor); m.metalness = metal; m.roughness = rug;
    m.emissive = new T3.Color(0x000000); m.emissiveIntensity = 0;
    // mantém mapa de cor se existir (plate carrier PBR), só tingindo
    if (m.map) m.color.multiply(new T3.Color(cor));
    n.material = m;
  });
}
function encaixarNoPeito(obj, tr, neck, pelvis, up, folgaZ) {
  obj.updateMatrixWorld(true);
  const box = new T3.Box3().setFromObject(obj), sz = new T3.Vector3(), c = new T3.Vector3();
  box.getSize(sz); box.getCenter(c);
  const alvoH = Math.max(0.28, (neck - pelvis) * 0.72);
  const alvoW = Math.max(0.26, up * 1.55);
  const esc = Math.min(alvoH / Math.max(0.01, sz.y), alvoW / Math.max(0.01, sz.x));
  obj.scale.multiplyScalar(esc);
  obj.updateMatrixWorld(true);
  box.setFromObject(obj); box.getSize(sz); box.getCenter(c);
  const yPeito = pelvis + (neck - pelvis) * 0.52;
  // costas do colete (min Z, modelo +Z = frente) encostam no peito + folga da roupa
  obj.position.set(-c.x, yPeito - c.y, tr.frente(yPeito) + folgaZ - box.min.z);
}
function equipamento(corpo, esq, v, b) {
  const neck = b.y.neck, pelvis = b.y.pelvis, up = b.x.upper, tr = medirTronco(corpo, neck);
  const braco = (ax, y) => ax > up * 0.88 && y > neck - 0.28;
  // grossura da roupa de cima (casca do vestir), para tudo ficar por fora dela
  const tCima = ({ jaqueta: 0.02, moletom: 0.022, colete: 0.014, terno: 0.015, camiseta: 0.008, regata: 0.007 }[v.roupa] || 0.011) + 0.007;
  const tCol = tCima + 0.028; // colete: ~2,8 cm por fora da roupa
  // base soft do colete (casca alisada) — evita buraco entre o GLB e a camisa
  const ficaColete = (x, y) => !braco(Math.abs(x), y) && y > pelvis + 0.05 && y < neck - 0.02 && Math.abs(x) < up * 0.92;
  const mCol = matPeca('#2f3629', 0.88), cas = new T3.SkinnedMesh(casca(corpo, 'coleteEq2' + v.roupa, ficaColete, tCol, 4), mCol);
  cas.bind(esq, corpo.bindMatrix); cas.castShadow = true; cas.frustumCulled = false; cas.visible = false; corpo.parent.add(cas);
  const det = new T3.Group(); det.visible = false;
  // plate carrier CC0 (3dassets) — principal; fallback Quaternius armor
  let armGlb = null;
  const srcCarrier = equipGlb.plateCarrier || equipGlb.armourVest || equipGlb.armadura;
  if (srcCarrier) {
    armGlb = srcCarrier.clone(true);
    pintarEquip(armGlb, '#3d4634', 0.35, 0.58);
    encaixarNoPeito(armGlb, tr, neck, pelvis, up, tCol + 0.01);
    // ombros: alças um pouco abertas no eixo X para não cravar no deltóide
    armGlb.scale.x *= 1.04;
    armGlb.visible = false; det.add(armGlb);
  } else {
    // fallback procedural se o GLB falhar
    const yb = pelvis + 0.22, zF = tr.frente(yb) + tCol, mBolso = matPeca('#2f3529', 0.88);
    for (const x of [-0.085, 0, 0.085]) { const o = new T3.Mesh(geo('bolsoCol', () => caixaRedonda(0.075, 0.1, 0.045, 0.012)), mBolso); o.position.set(x, yb, zF + 0.018); o.castShadow = true; det.add(o); }
    const yp = neck - 0.13, pl = new T3.Mesh(geo('placaCol', () => caixaRedonda(0.22, 0.28, 0.04, 0.015)), matPeca('#3a4234', 0.7));
    pl.position.set(0, yp - 0.05, tr.frente(yp) + tCol + 0.01); det.add(pl);
  }
  // cinta inferior do colete (segura na cintura)
  const cinta = new T3.Mesh(geo('cintaCol', () => new T3.CylinderGeometry(1, 1, 0.05, 28, 1, true)), matPeca('#252b20', 0.8));
  cinta.scale.set(up * 0.95 + tCol, 1, up * 0.62 + tCol); cinta.position.set(0, pelvis + 0.08, 0); det.add(cinta);
  prender(esq, 'spine_02', det);
  const colete = { get visible() { return cas.visible; }, set visible(x) { cas.visible = x; det.visible = x; if (armGlb) armGlb.visible = x; } };
  // mochila (com dinheiro): corpo, bolso da frente, tampa, zíper, alças em curva por cima do ombro
  const saco = new T3.Group(); saco.visible = false;
  const mLona = matPeca('#4a3f2c', 0.92), mEsc = matPeca('#2e271b', 0.9), metal = mat('zipMetal', { color: 0xb8bcc4, roughness: 0.3, metalness: 0.9 });
  const W = 0.3, H = 0.36, D = 0.13, yc = neck - 0.25;
  const zCostas = y => tr.costas(y) - tCima; // costas da roupa
  const mochila = new T3.Group(); saco.add(mochila);
  const zc = zCostas(yc) - D / 2 - 0.006;
  const parte = (g, m, x, y, z) => { const o = new T3.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; mochila.add(o); return o; };
  parte(geo('mochCorpo', () => caixaRedonda(W, H, D, 0.045)), mLona, 0, yc, zc);
  parte(geo('mochBolso', () => caixaRedonda(W * 0.72, H * 0.42, 0.05, 0.02)), mEsc, 0, yc - H * 0.18, zc - D / 2 - 0.012);
  parte(geo('mochTampa', () => caixaRedonda(W * 0.94, 0.05, D * 0.9, 0.02)), mEsc, 0, yc + H / 2 - 0.01, zc - 0.01);
  parte(geo('mochZip', () => new T3.BoxGeometry(W * 0.62, 0.006, 0.004)), metal, 0, yc - H * 0.06, zc - D / 2 - 0.038);
  // maço de notas aparecendo pela tampa
  const nota = parte(geo('mochNota', () => new T3.BoxGeometry(0.13, 0.05, 0.06)), mat('notaDin', { color: 0x5f8f4a, roughness: 0.8 }), 0.04, yc + H / 2 + 0.02, zc + 0.01); nota.rotation.z = 0.12;
  parte(geo('mochCinta', () => new T3.BoxGeometry(0.02, 0.052, 0.062)), mat('cintaDin', { color: 0xe8dcb0, roughness: 0.7 }), 0.04, yc + H / 2 + 0.02, zc + 0.01).rotation.z = 0.12;
  // alças: do topo da mochila, por cima do ombro, descendo pela frente e voltando por baixo do braço.
  // Duas versões (sem e com colete), para a alça nunca entrar no colete
  const alcas = folga => {
    const g = new T3.Group(), m = mEsc;
    for (const s of [-1, 1]) {
      const yTop = tr.ombroTopo + tCima + folga + 0.016, yF = tr.ombroTopo - 0.1, yBaixo = yc - H * 0.38;
      const pts = [
        new T3.Vector3(s * 0.075, yc + H * 0.36, zCostas(yc + H * 0.36) - folga - 0.004),
        new T3.Vector3(s * 0.085, yTop - 0.03, zCostas(yTop - 0.05) - folga - 0.004),
        new T3.Vector3(s * 0.095, yTop, (tr.frente(yTop - 0.04) + tr.costas(yTop - 0.04)) / 2),
        new T3.Vector3(s * 0.1, yF, tr.frente(yF) + tCima + folga + 0.006),
        new T3.Vector3(s * 0.12, yF - 0.12, tr.frente(yF - 0.12) + tCima + folga + 0.006),
        new T3.Vector3(s * (tr.lado(yBaixo + 0.04) + tCima + folga + 0.008), yBaixo + 0.04, 0),
        new T3.Vector3(s * 0.12, yBaixo, zCostas(yBaixo) - folga - 0.01),
      ];
      const tubo = new T3.TubeGeometry(new T3.CatmullRomCurve3(pts), 40, 0.011, 6, false);
      const o = new T3.Mesh(tubo, m); o.castShadow = true; g.add(o);
    }
    saco.add(g); return g;
  };
  const alcaSem = alcas(0), alcaCom = alcas(tCol - tCima);
  saco.userData = { mochila, alcaSem, alcaCom, dz: tCol - tCima };
  prender(esq, 'spine_02', saco);
  // colete modelado no Blender (nível 1-3): substitui o colete acima quando o arquivo carregou
  const femE = v.corpo === 'feminino';
  if (partesEquip(femE, 'colete1')) {
    const extra = Math.max(0, tCima - 0.012 - (v.roupa === 'camiseta' && partesEquip(femE, 'camiseta') ? 0.007 : 0)), ombroX = up - 0.01;
    const coleteB = new T3.Group(); coleteB.visible = false; corpo.parent.add(coleteB); const coleteNiv = [null];
    for (let n = 1; n <= 3; n++) {
      const gr = new T3.Group(); gr.visible = n === 1; coleteB.add(gr); coleteNiv.push(gr);
      for (const m of partesEquip(femE, 'colete' + n)) {
        const s = new T3.SkinnedMesh(skinar(inflar(m.geometry, extra), corpo, esq, x => Math.abs(x) > ombroX ? 'ombro' : 'tronco'), matEquip(m.material));
        s.bind(esq, corpo.bindMatrix); s.castShadow = true; s.frustumCulled = false; gr.add(s);
      }
    }
    return { colete: coleteB, coleteNiv, saco };
  }
  return { colete, saco };
}
// por cima do colete a mochila vai um pouco para trás e usa as alças compridas
function ajustarMochila(b) {
  const u = b.saco && b.saco.userData; if (!u || !u.mochila || !b.saco.visible) return;
  const com = b.colete.visible; if (u.com === com) return; u.com = com;
  u.mochila.position.z = com ? -u.dz : 0; u.alcaSem.visible = !com; u.alcaCom.visible = com;
}

function clipTatico(lista, ...cands) {
  for (const c of cands) {
    const hit = lista.find(a => a.name === c || a.name.endsWith('|' + c) || a.name.endsWith('_' + c));
    if (hit) return hit;
  }
  return lista.find(a => cands.some(c => a.name.includes(c))) || null;
}
function criarBonecoTatico(id, team, cls, v) {
  const B = base[v.corpo]; if (!B || !B.cena) return null;
  const modelo = clonarComEsqueleto(B.cena);
  let corpo = null, esq = null;
  modelo.traverse(o => { if (o.isSkinnedMesh && !corpo) { corpo = o; esq = o.skeleton; } if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
  if (!corpo || !esq) return null;
  // o soldado.glb traz o arsenal inteiro (AK, sniper, lança-foguete, pá, facas…) visível no corpo:
  // aparecia arma dupla/atravessada por cima da arma do jogo. Fica só o corpo, cabeça e ombreiras.
  modelo.traverse(o => { if (o.isMesh && /^(Sniper|SMG|RocketLauncher|Revolver|Pistol|GrenadeLauncher|ShortCannon|Shotgun|Shovel|Knife|AK)/i.test(o.name)) o.visible = false; });
  const bone = n => esq.bones.find(bn => bn.name === n) || esq.bones.find(bn => bn.name.toLowerCase() === n.toLowerCase()) || null;
  const hand = bone('Wrist.R') || bone('hand_r') || bone('Hand.R');
  const head = bone('Head') || bone('head');
  const med = { y: { neck: 1.35, pelvis: 0.9, calf: 0.4, foot: 0.05, head: 1.55, ombro: 1.4 }, x: { upper: 0.18, lower: 0.2, hand: 0.55 }, z: {}, cabeca: 0.22, raio: 0.11 };
  med.y.olho = med.y.head + 0.05; med.z.olho = 0.08;
  const raiz = new T3.Group(), giro = new T3.Group(); raiz.add(giro); giro.add(modelo);
  const hit = new T3.Mesh(geo('hit', () => new T3.CylinderGeometry(0.45, 0.45, 1.85, 8)), new T3.MeshBasicMaterial({ visible: false })); hit.position.y = 0.92; raiz.add(hit);
  const mixer = new T3.AnimationMixer(modelo), acts = {}, lista = B.clips || [];
  const map = {
    idle: ['Idle_Gun', 'Idle', 'Idle_Neutral'], walk: ['Walk', 'Run'], jog: ['Run', 'Run_Gun', 'Walk'], sprint: ['Run_Shoot', 'Run_Gun', 'Run'],
    // strafe ao mirar/atirar (SWAT Quaternius)
    strafeL: ['Run_Left', 'Walk_Left', 'Left'], strafeR: ['Run_Right', 'Walk_Right', 'Right'], walkBack: ['Run_Back', 'Walk_Back', 'Back'],
    cIdle: ['Idle', 'Idle_Gun'], cWalk: ['Walk', 'Run'], jump: ['Jump', 'Idle'], drive: ['Duck', 'Idle', 'Idle_Gun'], sit: ['Duck', 'Idle'],
    hold: ['Idle_Gun', 'Idle_Gun_Pointing', 'Idle'], aimN: ['Idle_Gun_Pointing', 'Idle_Gun'], aimU: ['Idle_Gun_Pointing'], aimD: ['Idle_Gun'],
    reload: ['Interact', 'Idle'], cura: ['Interact'], morte: ['Death'], tiro: ['Gun_Shoot', 'Idle_Gun_Shoot', 'Punch'],
    holdGrana: ['Idle'], arremesso: ['Punch', 'Interact'], land: ['Jump_Land', 'Idle'], conversa: ['Wave', 'Idle'], danca: ['Wave'],
    rasteja: ['Duck', 'Idle'], rastejaP: ['Duck', 'Idle'], carrega: ['Interact', 'Idle_Gun', 'Idle'],
    swim: ['Swim', 'Swim_Fwd', 'Walk', 'Run'], swimIdle: ['Swim_Idle', 'Idle', 'Duck'],
  };
  const usados = new Map();
  for (const [k, cands] of Object.entries(map)) {
    const c = clipTatico(lista, ...cands); if (!c) continue;
    let a = usados.get(c.name);
    if (!a) {
      a = mixer.clipAction(c); a.enabled = true; a.setEffectiveWeight(0);
      if (k === 'morte' || k === 'tiro' || k === 'arremesso' || k === 'land') { a.setLoop(T3.LoopOnce); a.clampWhenFinished = true; }
      a.play(); a.alvo = 0; a.peso = 0; usados.set(c.name, a);
    }
    acts[k] = a;
  }
  const holder = new T3.Group(); if (hand) { const g = new T3.Group(); g.add(holder); hand.add(g); } else modelo.add(holder);
  // SWAT/soldado já vêm com capacete/colete no mesh: flags só controlam visibilidade lógica
  const capMil = new T3.Group(); capMil.visible = false; if (head) head.add(capMil); else modelo.add(capMil);
  const colete = { visible: false }, saco = new T3.Group(); saco.visible = false;
  const chapeu = new T3.Group(); chapeu.visible = true;
  return {
    raiz, giro, modelo, mixer, acts, esq, hit, med, holder, maoGrupo: holder, item: null, itemK: '',
    queda: 0, ultTiro: -9, team, cls, real: true, armaSkin: v && v.armaSkin, tatico: true, passo: 0, fase: 0, x: 0, z: 0, vx: 0, vz: 0, giroV: 0, lean: 0,
    up: 0, lookKey: JSON.stringify(v), mortoAnim: false, noChaoAnt: true, squash: 0, landPeso: 0,
    spine02: bone('Chest') || bone('spine_02') || bone('Torso'),
    spine03: bone('spine_03') || bone('UpperChest') || null, // nunca o mesmo osso que spine02
    neck: bone('Neck') || bone('neck_01'), head: bone('Head') || bone('head'),
    clavR: bone('Shoulder.R') || bone('clavicle_r'), clavL: bone('Shoulder.L') || bone('clavicle_l'),
    upperR: bone('upperarm_r') || bone('UpperArm.R'), upperL: bone('upperarm_l') || bone('UpperArm.L'),
    thighL: bone('UpperLeg.L') || bone('thigh_l') || bone('LeftUpLeg'), thighR: bone('UpperLeg.R') || bone('thigh_r') || bone('RightUpLeg'),
    handR: hand,
    aimSpine: 0, aimYaw: 0, kickX: 0, kickY: 0, kickVX: 0, kickVY: 0, recAnt: false, recCancel: 0,
    throwPeso: 0, ultArremesso: -9, capMil, chapeu, colete, saco, coque: [],
  };
}
M3.criarBoneco = function (id, team, cls, look) {
  if (!pronto) { const b = procedural.criar(id, team, cls, look); b.real = false; return b; }
  const v = Object.assign(S.visualPadrao(), look && typeof look === 'object' ? look : S.visualAleatorio(id * 31 + 7));
  if (TACICO[v.corpo] && base[v.corpo]) {
    const bt = criarBonecoTatico(id, team, cls, v);
    if (bt) return bt;
  }
  const fem = v.corpo === 'feminino', B = base[fem ? 'feminino' : 'masculino'];
  if (!B) { const b = procedural.criar(id, team, cls, look); b.real = false; return b; }
  const modelo = clonarComEsqueleto(B.cena);
  let corpo = null, esq = null;
  modelo.traverse(o => { if (o.isSkinnedMesh && /Superhero/.test(o.material.name)) { corpo = o; esq = o.skeleton; } if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
  if (!corpo) { modelo.traverse(o => { if (o.isSkinnedMesh && !corpo) { corpo = o; esq = o.skeleton; } }); }
  // medidas do corpo na pose de T
  const p = n => { const i = esq.bones.findIndex(b => b.name === n); const m = esq.boneInverses[i].clone().invert(); return new T3.Vector3().setFromMatrixPosition(m); };
  const med = { y: { neck: p('neck_01').y, pelvis: p('pelvis').y, calf: p('calf_l').y, foot: p('foot_l').y, head: p('Head').y, ombro: p('upperarm_l').y }, x: { upper: p('upperarm_l').x, lower: p('lowerarm_l').x, hand: p('hand_l').x }, z: {} };
  med.cabeca = fem ? 0.22 : 0.21; med.raio = fem ? 0.105 : 0.11;
  med.y.olho = med.y.head + (fem ? 0.105 : 0.11); med.z.olho = fem ? 0.075 : 0.085;
  corpo.material = materialRoupa(corpo.material, v, Object.assign({ pele: B.pele }, med));
  try { vestir(corpo, esq, v, med, fem); } catch (e) { console.warn('roupa', e); }
  // cabelo, barba e sobrancelha na cor escolhida
  const corCab = new T3.Color(v.corCabelo).multiplyScalar(2.2);
  modelo.traverse(o => { if (o.isMesh && o !== corpo && /Hair/.test(o.material.name)) { o.material = o.material.clone(); o.material.color.copy(corCab); } });
  const hairs = [];
  if (v.acessorio !== 'balaclava') {
    let nh = CABELOS[v.cabelo]; if (nh === 'Hair_Buzzed' && fem) nh = 'Hair_BuzzedFemale';
    if (nh && base[nh] && !(v.chapeu === 'chapeu' && nh === 'Hair_Buns')) hairs.push(base[nh]);
    if (v.barba === 'cheia' && !fem && base.Hair_Beard) hairs.push(base.Hair_Beard);
  }
  const coque = [];
  for (const h of hairs) { const o = h.clone(true); if (h === base.Hair_Buns) coque.push(o); o.traverse(m => { if (m.isMesh) { m.material = m.material.clone(); m.material.color.copy(corCab); m.castShadow = true; } }); prender(esq, 'Head', o); }
  const ac = acessorios(v, esq, med, team, corpo, fem);
  const eq = equipamento(corpo, esq, v, med);
  // recorte pela câmera (frustum culling): antes todo boneco era desenhado e animado na GPU sempre, até fora da
  // tela e no mapa de sombra. A esfera vem do corpo em pose de T (braços abertos) com folga para as animações
  corpo.geometry.boundingSphere || corpo.geometry.computeBoundingSphere();
  const esfCorpo = corpo.geometry.boundingSphere.clone(); esfCorpo.radius *= 1.3;
  modelo.traverse(o => {
    if (!o.isSkinnedMesh) return;
    if (o === corpo || o.bindMatrix.equals(corpo.bindMatrix)) o.boundingSphere = esfCorpo.clone();
    else { o.geometry.boundingSphere || o.geometry.computeBoundingSphere(); o.boundingSphere = o.geometry.boundingSphere.clone(); o.boundingSphere.radius *= 1.3; }
    o.frustumCulled = true;
  });
  const raiz = new T3.Group(), giro = new T3.Group(); raiz.add(giro); giro.add(modelo);
  const hit = new T3.Mesh(geo('hit', () => new T3.CylinderGeometry(0.45, 0.45, 1.85, 8)), new T3.MeshBasicMaterial({ visible: false })); hit.position.y = 0.92; raiz.add(hit);
  const mixer = new T3.AnimationMixer(modelo), acts = {};
  const ac1 = (nome, k, sup, once) => { const c = clips[nome]; if (!c) return; const a = mixer.clipAction(sup === undefined ? c : filtrar(c, sup)); a.enabled = true; a.setEffectiveWeight(0); if (once) { a.setLoop(T3.LoopOnce); a.clampWhenFinished = true; } a.play(); acts[k] = a; a.alvo = 0; };
  const LOC = { idle: 'Idle_Loop', walk: 'Walk_Loop', jog: 'Jog_Fwd_Loop', sprint: 'Sprint_Loop', cIdle: 'Crouch_Idle_Loop', cWalk: 'Crouch_Fwd_Loop', jump: 'Jump_Loop', drive: 'Driving_Loop', sit: 'Sitting_Idle_Loop' };
  for (const [k, n] of Object.entries(LOC)) { ac1(n, k); ac1(n, k + '_low', false); }
  ac1('Pistol_Idle_Loop', 'hold', true); ac1('Pistol_Aim_Neutral', 'aimN', true); ac1('Pistol_Aim_Up', 'aimU', true); ac1('Pistol_Aim_Down', 'aimD', true);
  ac1('Pistol_Reload', 'reload', true); ac1('Interact', 'cura', true);
  ac1('Death01', 'morte', undefined, true); ac1('Pistol_Shoot', 'tiro', true, true);
  // granada / fumaça: pose de mão + arremesso por cima (Spell_Simple = lançamento)
  ac1('Spell_Simple_Idle_Loop', 'holdGrana', true); ac1('Spell_Simple_Shoot', 'arremesso', true, true);
  ac1('Jump_Land', 'land', undefined, true);
  ac1('Idle_Talking_Loop', 'conversa'); ac1('Dance_Loop', 'danca');
  // caído esperando socorro: corpo deitado de bruços + braçada/perna do nado = rastejando no chão
  ac1('Swim_Fwd_Loop', 'rasteja'); ac1('Swim_Idle_Loop', 'rastejaP');
  // nado na água (mesmos clips, ações separadas para não misturar com rasteja)
  ac1('Swim_Fwd_Loop', 'swim'); ac1('Swim_Idle_Loop', 'swimIdle');
  // carregando preso no ombro (Push_Loop = braços à frente segurando)
  ac1('Push_Loop', 'carrega');
  const bone = n => esq.bones.find(bn => bn.name === n) || null;
  const holder = prender(esq, 'hand_r', new T3.Group());
  const b = {
    raiz, giro, modelo, mixer, acts, esq, hit, med, holder, maoGrupo: holder.children[0], item: null, itemK: '',
    queda: 0, ultTiro: -9, team, cls, real: true, armaSkin: v && v.armaSkin, passo: 0, fase: 0, x: 0, z: 0, vx: 0, vz: 0, giroV: 0, lean: 0,
    up: 0, lookKey: JSON.stringify(v), mortoAnim: false, noChaoAnt: true, squash: 0, landPeso: 0,
    spine02: bone('spine_02'), spine03: bone('spine_03'), neck: bone('neck_01'), head: bone('Head'),
    clavR: bone('clavicle_r'), clavL: bone('clavicle_l'),
    upperR: bone('upperarm_r'), upperL: bone('upperarm_l'),
    thighL: bone('thigh_l'), thighR: bone('thigh_r'), handR: bone('hand_r'),
    aimSpine: 0, aimYaw: 0, kickX: 0, kickY: 0, kickVX: 0, kickVY: 0, recAnt: false, recCancel: 0,
    throwPeso: 0, ultArremesso: -9,
    ...ac, ...eq, coque,
  };
  // pecinhas presas nos ossos (gola, zíper, bolsos, cinto, cabelo, corrente…): ~40 por boneco, cada uma uma chamada
  // de desenho e outra de sombra. Sombra só do corpo; e longe (> 30 m) elas saem da camada da câmera (ver animarBoneco).
  b.detalhes = [];
  modelo.traverse(o => { if (!o.isMesh || o.isSkinnedMesh) return; for (let q = o; q; q = q.parent) if (q === holder) return; o.castShadow = false; b.detalhes.push(o); });
  return b;
};
// arma na mão: na pose de T a mão direita aponta para -x
M3.armaAjuste = { x: 0.07, y: -0.015, z: -0.03 };
// troca de arma animada: a arma de agora desce (~0,15 s), troca no ponto mais baixo e a nova sobe.
// Sem arma -> com arma só sobe; com arma -> mão vazia (curar, carro, morrer) some na hora.
const TROCA_DUR = 0.3;
function trocarItemReal(b, k, imediato) {
  if (imediato || !k || !b.itemK) {
    if (b.troca && !imediato && k) { b.troca.para = k; return; }
    b.troca = null;
    if (b.itemK !== k) { trocarItemAgora(b, k); if (k && !imediato) { b.troca = { t: TROCA_DUR / 2, para: k, trocou: true }; b.trocaFase = 1; } }
    return;
  }
  if (b.troca) { b.troca.para = k; return; }
  if (b.itemK === k) return;
  b.troca = { t: 0, para: k, trocou: false };
}
function avancarTroca(b, dt) {
  const tr = b.troca; if (!tr) { b.trocaFase = 0; return; }
  tr.t += dt;
  if (!tr.trocou && tr.t >= TROCA_DUR / 2) { trocarItemAgora(b, tr.para); tr.trocou = true; }
  else if (tr.trocou && tr.para !== b.itemK && tr.t >= TROCA_DUR / 2) { tr.t = 0; tr.trocou = false; } // trocou de ideia no meio: baixa de novo
  b.trocaFase = Math.sin(Math.PI * Math.min(1, tr.t / TROCA_DUR));
  if (tr.t >= TROCA_DUR) { b.troca = null; b.trocaFase = 0; }
}
function trocarItemAgora(b, k) {
  if (b.itemK === k) return;
  if (b.item) b.maoGrupo.remove(b.item.userData.piv);
  b.itemK = k; b.item = k ? M3.criarItemMao(k) : null;
  if (b.item && b.armaSkin && S.ARMAS[k]) M3.pintarArma(b.item, b.armaSkin); // skin escolhida no Cofre
  if (b.item) {
    const A = M3.armaAjuste;
    const piv = new T3.Group();
    if (b.tatico) piv.position.set(0, 0, 0); // suporte preso direto no osso da mão
    else piv.position.set(-(b.med.x.hand + A.x), b.med.y.ombro + A.y, A.z);
    // empunhadura: quat fixo (mão T-pose → cano +Z). Guardar q0 para recoil/mira não destruírem.
    piv.quaternion.set(0.5, -0.5, -0.5, 0.5);
    piv.userData.q0 = piv.quaternion.clone();
    piv.userData.z0 = piv.position.z;
    piv.add(b.item); b.maoGrupo.add(piv); b.item.userData.piv = piv;
  }
}
const lerp = (a, c, t) => a + (c - a) * t;
const clamp01 = x => Math.max(0, Math.min(1, x));
const smoothstep = (a, c, x) => { const t = clamp01((x - a) / Math.max(1e-6, c - a)); return t * t * (3 - 2 * t); };
// combate: fadeIn ~0.08 s, fadeOut ~0.22 s; locomoção ~dt*8; cancel reload ~0.08 s
const COMBATE = new Set(['hold', 'aimN', 'aimU', 'aimD', 'reload', 'cura', 'tiro', 'holdGrana', 'arremesso', 'carrega']);
function pesos(b, alvos, dt) {
  for (const [k, a] of Object.entries(b.acts)) {
    const alvo = alvos[k] || 0, cur = a.peso || 0, sobe = alvo > cur;
    let taxa = 8;
    if (COMBATE.has(k)) taxa = sobe ? (k === 'arremesso' ? 16 : k === 'carrega' ? 10 : 12.5) : (k === 'reload' && b.recCancel > 0 ? 12.5 : k === 'arremesso' ? 6 : 4.5);
    else if (k === 'land') taxa = sobe ? 18 : 6;
    else if (k === 'morte') taxa = sobe ? 14 : 8;
    a.peso = lerp(cur, alvo, Math.min(1, dt * taxa));
    a.setEffectiveWeight(a.peso);
  }
}
// blend contínuo: vel em m/s (px/s * ESC). Anda≈6, corre≈9,3.
// Com Shift (correndo), trava no sprint para o ciclo não misturar com jog e “pular” frames.
function pesosLoc(vel, correndo) {
  const w = {};
  if (vel < 0.35 && !correndo) { w.idle = 1; return w; }
  if (correndo || vel > 8.2) { w.sprint = 1; return w; }
  const iW = 1 - smoothstep(0.2, 1.2, vel);
  // anda (~6): principalmente jog; walk só em passo bem lento
  const wW = smoothstep(0.25, 1.0, vel) * (1 - smoothstep(3.2, 4.8, vel));
  const jW = smoothstep(3.4, 5.0, vel) * (1 - smoothstep(7.4, 8.4, vel));
  const sW = smoothstep(7.6, 8.6, vel);
  let s = iW + wW + jW + sW; if (s < 1e-4) { w.idle = 1; return w; }
  if (iW > 0) w.idle = iW / s; if (wW > 0) w.walk = wW / s; if (jW > 0) w.jog = jW / s; if (sW > 0) w.sprint = sW / s;
  return w;
}
/** Locomoção mirando/atirando: strafe L/R e ré quando o corpo aponta pra mira. */
function pesosLocMira(vel, fw, st, correndo, temStrafe) {
  if (vel < 0.35 && !correndo) return { idle: 1 };
  // sprint só pra frente; de lado/trás vira strafe/ré
  if (correndo && fw > 1.2 && Math.abs(st) < Math.abs(fw) * 0.7) return { sprint: 1 };
  const absFw = Math.abs(fw), absSt = Math.abs(st), tot = absFw + absSt + 1e-3;
  const wSide = absSt / tot, wFwd = absFw / tot;
  const out = {};
  if (temStrafe && wSide > 0.32 && absSt > 0.45) {
    // st>0 = esquerda no espaço do corpo
    if (st > 0) out.strafeL = wSide; else out.strafeR = wSide;
    if (fw < -0.5) out.walkBack = wFwd;
    else if (fw > 0.5) { out.jog = wFwd * 0.55; out.walk = wFwd * 0.45; }
  } else if (fw < -0.55) {
    if (temStrafe) out.walkBack = 1; else out.walk = 1;
  } else {
    return pesosLoc(vel, false);
  }
  let s = 0; for (const k of Object.keys(out)) s += out[k];
  if (s < 1e-4) return { idle: 1 };
  for (const k of Object.keys(out)) out[k] /= s;
  return out;
}
// refs = velocidade do clip em m/s (anda 200px→6, corre 310→9,3). Ajuste fino anti-patinação.
const REF_VEL = { walk: 5.4, jog: 6.15, sprint: 9.4, cWalk: 3.2, strafeL: 5.6, strafeR: 5.6, walkBack: 5.2 };
const wrapPi = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
function suavizarLoc(b, alvo, dt) {
  if (!b.locW) b.locW = {};
  const keys = new Set([...Object.keys(b.locW), ...Object.keys(alvo || {})]);
  const out = {}; let soma = 0;
  for (const k of keys) {
    const a = (alvo && alvo[k]) || 0, cur = b.locW[k] || 0;
    // hysteresis: sobe rápido ao sprint, desce mais lento (não corta o ciclo no meio)
    const taxa = k === 'sprint' ? (a > cur ? 14 : 5) : 10;
    const v = lerp(cur, a, Math.min(1, dt * taxa));
    if (v > 0.01) { out[k] = v; soma += v; } else b.locW[k] = 0;
  }
  if (soma < 1e-4) { b.locW = { idle: 1 }; return b.locW; }
  for (const k of Object.keys(out)) out[k] /= soma;
  b.locW = out; return out;
}
function aplicarLocAlvos(alvos, locPesos, up, b) {
  for (const [k, w] of Object.entries(locPesos)) {
    // modelos táticos (SWAT/soldado) não têm faixa full/_low separada
    if (up && b && !b.tatico) { alvos[k + '_low'] = (alvos[k + '_low'] || 0) + w; } else { alvos[k] = (alvos[k] || 0) + w; }
  }
}
function springKick(b, dt) {
  // spring-damper: escopeta/sniper = mola macia (sobe e volta lento); MG/SMG = rígida (treme)
  // velocidadeRecuperacao do perfil escala a taxa de retorno da mola
  const rec = b.kickRecup || 1;
  const k = (b.kickStiff || 90) * rec, d = (b.kickDamp || 14) * Math.sqrt(rec);
  b.kickVX += (-k * b.kickX - d * b.kickVX) * dt;
  b.kickVY += (-k * b.kickY - d * b.kickVY) * dt;
  b.kickVZ = (b.kickVZ || 0) + (-k * 0.65 * (b.kickZ || 0) - d * (b.kickVZ || 0)) * dt;
  b.kickX += b.kickVX * dt; b.kickY += b.kickVY * dt; b.kickZ = (b.kickZ || 0) + b.kickVZ * dt;
  b.armShake = Math.max(0, (b.armShake || 0) - dt * (b.kickShakeDecay || 2.4) * rec);
  // tremor contínuo em rajada (MG/SMG) enquanto o tiro ainda está “quente”
  const agoraKick = performance.now() * 0.001;
  const fogo = b._fogoAtivo || (agoraKick - (b.ultTiro || -9) < 0.14);
  if (b.kickTremor && b.kickTremor > 0.05 && fogo) {
    const t = agoraKick, amp = b.kickTremor;
    b.kickX += Math.sin(t * 37.3) * amp * 0.012 * dt * 60;
    b.kickY += Math.cos(t * 29.1) * amp * 0.008 * dt * 60;
    b.armShake = Math.min(1.5, (b.armShake || 0) + amp * 0.035 * dt * 60);
  } else if (b.kickTremor) {
    b.kickTremor = Math.max(0, b.kickTremor - dt * 2.2);
    b._fogoAtivo = false;
  }
  if (b.item && M3.atualizarRecoilArma) M3.atualizarRecoilArma(b.item, dt, b.kickPerfil);
}
/** Pitch residual pós-mixer. Ossos: quat local. Arma: empunhadura em quat base (nunca Euler no piv — isso verticalizava o cano). */
const _qMira = new T3.Quaternion(), _eulX = new T3.Vector3(1, 0, 0), _eulZ = new T3.Vector3(0, 0, 1), _eulY = new T3.Vector3(0, 1, 0);
const _eAim = new T3.Euler(0, 0, 0, 'YXZ');
function addPitchQuat(bone, ang) {
  if (!bone || !ang) return;
  _qMira.setFromAxisAngle(_eulX, ang);
  bone.quaternion.multiply(_qMira);
}
// Esqueletos táticos (soldado/SWAT) têm os ossos orientados diferente: girar no "X do osso" dobrava o tronco
// de lado. Aqui o giro é num eixo do mundo: 'p' = inclinar para cima (+) / baixo, 'r' = rolar, 'y' = virar.
const _eixoW = new T3.Vector3(), _qPai = new T3.Quaternion(), _qGiro = new T3.Quaternion();
function girarOsso(b, bone, eixo, ang) {
  if (!bone || !ang || !bone.parent) return;
  const a = b.angCorpo || 0, c = Math.cos(a), s = Math.sin(a);
  if (eixo === 'p') _eixoW.set(-s, 0, c); else if (eixo === 'r') _eixoW.set(c, 0, s); else _eixoW.set(0, 1, 0);
  bone.parent.updateWorldMatrix(true, false); bone.parent.getWorldQuaternion(_qPai);
  _qGiro.setFromAxisAngle(_eixoW, ang);
  // q_local = pai⁻¹ · giro · pai  (aplicado antes da rotação local do osso)
  _qMira.copy(_qPai).invert().multiply(_qGiro).multiply(_qPai);
  bone.quaternion.premultiply(_qMira);
}
function miraShake(b) {
  const t = performance.now() * 0.001, shake = b.armShake || 0;
  const f1 = b.kickCat === 'metralhadora' ? 28 : b.kickCat === 'smg' ? 55 : 48;
  const f2 = b.kickCat === 'metralhadora' ? 21 : b.kickCat === 'smg' ? 71 : 61;
  return { sx: shake * Math.sin(t * f1) * 0.22, sy: shake * Math.cos(t * f2) * 0.18 };
}
/** Restaura quat de grip (0.5,-0.5,-0.5,0.5) e soma pitch/recoil em cima. */
function aplicarPivArma(b, pitchOverride) {
  if (!b.item || !b.item.userData || !b.item.userData.piv) return;
  const piv = b.item.userData.piv, ud = piv.userData;
  if (!ud.q0) { ud.q0 = piv.quaternion.clone(); ud.z0 = piv.position.z; }
  const ky = b.kickY || 0, kx = b.kickX || 0, kz = b.kickZ || 0;
  const sp = pitchOverride != null ? pitchOverride : (b.aimSpine || 0);
  const { sx, sy } = miraShake(b);
  piv.position.z = ud.z0 - ky * 0.022 - kz * 0.018;
  piv.quaternion.copy(ud.q0);
  // cano na mira: gira a arma em volta da mão até o cano apontar para o ponto da retícula (antes a arma
  // seguia só a animação do braço e ficava apontando ao lado da mira). O coice entra por cima disso.
  const w = apontarCano(b, piv), tf = b.trocaFase || 0;
  _eAim.set(-ky * 0.12 - sy * 0.1 - sp * 0.28 * (1 - w) + tf * 1.05, kx * 0.08 + sx * 0.12 - tf * 0.35, 0);
  piv.position.z -= tf * 0.06;
  _qMira.setFromEuler(_eAim);
  piv.quaternion.multiply(_qMira);
}
const _vO = new T3.Vector3(), _vD = new T3.Vector3(), _vC = new T3.Vector3(), _qW = new T3.Quaternion(), _qP = new T3.Quaternion(), _qC = new T3.Quaternion(), _qId = new T3.Quaternion(), _qL = new T3.Quaternion();
/** Gira o piv da arma para o cano (+Z do item) apontar para b.alvoArmaW. Devolve o peso aplicado (0 = não mexeu). */
function apontarCano(b, piv) {
  const w = (b.pesoMiraArma || 0) * (1 - (b.trocaFase || 0)), alvo = b.alvoArmaW;
  if (w < 0.01 || !alvo || !b.item || !piv.parent) return 0;
  b.raiz.updateMatrixWorld(true);
  b.item.getWorldPosition(_vO);
  _vD.copy(alvo).sub(_vO); const d = _vD.length(); if (d < 0.6) return 0; _vD.divideScalar(d);
  b.item.getWorldQuaternion(_qW); _vC.set(0, 0, 1).applyQuaternion(_qW);
  _qC.setFromUnitVectors(_vC, _vD);
  // nunca torce o pulso mais que ~40° (animação estranha ou alvo atrás do ombro)
  const ang = 2 * Math.acos(Math.min(1, Math.abs(_qC.w))), lim = b.tatico ? Math.PI : 0.7;
  const k = w * (ang > lim ? lim / ang : 1);
  _qId.identity(); _qId.slerp(_qC, k);
  piv.parent.getWorldQuaternion(_qP);
  _qL.copy(_qP).invert().multiply(_qId).multiply(_qP);
  piv.quaternion.premultiply(_qL);
  return k;
}
function aplicarKickOssos(b) {
  const kz = b.kickZ || 0, ky = b.kickY || 0, kx = b.kickX || 0;
  const { sx, sy } = miraShake(b);
  if (b.tatico) {
    // coice em eixo do mundo: braço sobe, ombro treme de leve, tronco recua para trás
    if (ky || kx || kz || sx || sy) {
      girarOsso(b, b.upperR, 'p', ky * 0.14 + sy * 0.2);
      girarOsso(b, b.upperL, 'p', ky * 0.06);
      girarOsso(b, b.upperR, 'y', kx * 0.08 + sx * 0.25);
      girarOsso(b, b.spine02, 'p', kz * 0.12);
    }
    aplicarPivArma(b);
    return;
  }
  if (ky || kx || kz || sx || sy) {
    addPitchQuat(b.upperR, -ky * 0.18);
    addPitchQuat(b.upperL, -ky * 0.07);
    if (b.upperR) { _qMira.setFromAxisAngle(_eulZ, kx * 0.1 + sx * 0.35); b.upperR.quaternion.multiply(_qMira); }
    if (b.clavR) { addPitchQuat(b.clavR, -ky * 0.22 - sy * 0.5); _qMira.setFromAxisAngle(_eulZ, kx * 0.14 + sx * 0.55); b.clavR.quaternion.multiply(_qMira); }
    if (b.clavL) addPitchQuat(b.clavL, -ky * 0.1 - sy * 0.22);
    if (b.handR) {
      addPitchQuat(b.handR, -ky * 0.28 - sy * 0.25);
      _qMira.setFromAxisAngle(_eulY, kx * 0.15 + sx * 0.28);
      b.handR.quaternion.multiply(_qMira);
    }
    addPitchQuat(b.spine02, -kz * 0.2);
    addPitchQuat(b.spine03, -kz * 0.28);
  }
  aplicarPivArma(b);
}
function posMixerProcedural(b, pitch, mirando) {
  // clips aimU/aimD já inclinaram o tronco; residual leve + kick. Nunca mexer hand/clav com Euler.
  const pAlvo = mirando ? Math.max(-1.05, Math.min(1.15, pitch || 0)) : 0;
  const gap = Math.abs(pAlvo - (b.aimSpine || 0));
  const taxa = mirando ? (gap > 0.2 ? 0.85 : 0.55) : 0.3;
  b.aimSpine = lerp(b.aimSpine || 0, pAlvo, Math.min(1, taxa));
  b.aimYaw = lerp(b.aimYaw || 0, 0, Math.min(1, 0.5));
  const sp = b.aimSpine;
  if (b.tatico) {
    // táticos não têm clip de mirar para cima/baixo: a inclinação vem toda daqui, em eixo do mundo
    // (soma ~0,75 do ângulo entre coluna, pescoço e cabeça; braços acompanham)
    // osso sem trilha na animação: o mixer não o reescreve, então o giro somaria a cada quadro (parte do corpo
    // rodando sem parar). Se ele está igual ao que deixamos no quadro passado, volta para a pose de descanso.
    const ossos = [b.spine02, b.spine03, b.neck, b.head, b.upperR, b.upperL];
    for (const o of ossos) { if (!o) continue; const u = o.userData; if (!u.q0) u.q0 = o.quaternion.clone(); else if (u.qFim && o.quaternion.equals(u.qFim)) o.quaternion.copy(u.q0); }
    b.raiz.updateMatrixWorld(true);
    const lim = Math.max(-0.95, Math.min(0.95, sp));
    girarOsso(b, b.spine02, 'p', lim * 0.3);
    if (b.spine03 && b.spine03 !== b.spine02) girarOsso(b, b.spine03, 'p', lim * 0.2);
    girarOsso(b, b.neck, 'p', lim * 0.12);
    girarOsso(b, b.head, 'p', lim * 0.1);
    aplicarKickOssos(b);
    for (const o of ossos) if (o) (o.userData.qFim || (o.userData.qFim = new T3.Quaternion())).copy(o.quaternion);
    b._pitchBone = sp;
    return;
  }
  // residual: coluna ~50%, pescoço/cabeça ~30% do residual (clips já fizeram o grosso)
  const res = b.tatico ? 0.55 : 0.28; // táticos sem aimU/aimD reais → residual maior
  const s2 = b.spine02, s3 = b.spine03;
  addPitchQuat(s2, sp * 0.28 * res);
  if (s3 && s3 !== s2) addPitchQuat(s3, sp * 0.32 * res);
  addPitchQuat(b.neck, sp * 0.22 * res);
  addPitchQuat(b.head, sp * 0.18 * res);
  // braço: só residual leve no upper (sem hand/clav de pitch)
  addPitchQuat(b.upperR, -sp * 0.2 * res);
  addPitchQuat(b.upperL, -sp * 0.08 * res);
  aplicarKickOssos(b);
  b._pitchBone = sp;
  if (mirando && b._strafeAmt) {
    const s = Math.max(-0.7, Math.min(0.7, b._strafeAmt));
    if (b.thighL) { _qMira.setFromAxisAngle(_eulZ, s * 0.12); b.thighL.quaternion.multiply(_qMira); }
    if (b.thighR) { _qMira.setFromAxisAngle(_eulZ, s * 0.12); b.thighR.quaternion.multiply(_qMira); }
  }
}
/** Alinha yaw do corpo + pitchSm à mira real (sem delta em osso — evita mesh derretido). */
M3.alinharMira = function (b, ang, pitch, forcar) {
  if (!b || ang == null) return;
  if (b.angCorpo == null || forcar) b.angCorpo = ang;
  else {
    let d = wrapPi(ang - b.angCorpo);
    b.angCorpo += d * (Math.abs(d) > 0.4 || forcar ? 1 : 0.7);
  }
  if (b.real) b.raiz.rotation.y = Math.PI / 2 - b.angCorpo;
  else if (b.corpo) b.corpo.rotation.y = Math.PI / 2 - b.angCorpo;
  if (pitch != null) {
    const sp = Math.max(-1.05, Math.min(1.15, pitch));
    b.pitchSm = sp; b.aimSpine = sp; b._pitchBone = sp;
    if (!b.real) b.aimPitch = sp;
    aplicarPivArma(b, sp);
  }
  if (b.raiz) b.raiz.updateMatrixWorld(true);
};
const wrapAbs = a => { a = ((a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; return Math.abs(a); };
M3.animarBoneco = function (b, p, dt, agora, ehEu, alturaChao) {
  if (!b.real) return procedural.animar(b, p, dt, agora, ehEu, alturaChao);
  const x = p.x * S.ESC, z = p.y * S.ESC, y = (p.z || 0) * S.ESC + (alturaChao || 0) + (J.altM ? J.altM(p.x, p.y) : 0);
  if (b.x === 0 && b.z === 0) { b.x = x; b.z = z; }
  const fl = p.fl || 0, caidoE = fl & 128, presoE = fl & 256, celaE = fl & 512, escoltadoE = fl & 1024, escoltandoE = fl & 4096, agach = fl & 1, correndo = fl & 2, ads = fl & 4, recarregando = fl & 8, curando = fl & 16, noChao = (fl & 32) || !p.z;
  if (b.pitchSm == null) b.pitchSm = p.pitch || 0;
  // morto / no ombro: sem velocidade residual (evita “andar” deitado)
  if (!p.vivo || escoltadoE) { b.vx = 0; b.vz = 0; }
  else {
    const vx = (x - b.x) / Math.max(dt, 1e-3), vz = (z - b.z) / Math.max(dt, 1e-3);
    // remoto: suaviza a velocidade da locomoção (snap a 20 Hz não pode trocar walk/jog a cada quadro)
    if (p.vpx !== undefined) {
      const taxa = ehEu ? 1 : Math.min(1, dt * 12);
      b.vx = lerp(b.vx, p.vpx * S.ESC, taxa); b.vz = lerp(b.vz, p.vpy * S.ESC, taxa);
    } else { b.vx = lerp(b.vx, vx, Math.min(1, dt * 10)); b.vz = lerp(b.vz, vz, Math.min(1, dt * 10)); }
  }
  b.x = x; b.z = z;
  // morte: o corpo é jogado ~0,7 m para trás enquanto cai (antes ficava preso no lugar)
  if (!p.vivo) { b.tMorte = (b.tMorte || 0) + dt; const k = 0.7 * Math.sqrt(Math.min(1, b.tMorte / 0.55)) * (b.deitado0 ? 0.2 : 1); b.raiz.position.set(x - Math.cos(p.ang) * k, y, z - Math.sin(p.ang) * k); }
  else if (!escoltadoE) { b.tMorte = 0; b.deitado0 = (b.deita || 0) > 0.5; b.raiz.position.set(x, y, z); }
  else { b.tMorte = 0; } // posição no ombro é aplicada depois (jogo3d)
  b.capMil.visible = !!(fl & 64); b.chapeu.visible = !(fl & 64); b.colete.visible = p.colete > 0;
  if (b.coque) for (const o of b.coque) o.visible = !(fl & 64);
  // nível do capacete, colete e mochila (bits 13-14, 15-16 e 17-18 do fl): mostra o modelo certo
  if (b.capNiv) { const n = (fl >> 13) & 3 || 1; if (b.capN !== n) { b.capN = n; for (let i = 1; i <= 3; i++) b.capNiv[i].visible = i === n; } }
  if (b.coleteNiv) { const n = (fl >> 15) & 3 || 1; if (b.colN !== n) { b.colN = n; for (let i = 1; i <= 3; i++) b.coleteNiv[i].visible = i === n; } }
  const nMoch = (fl >> 17) & 3;
  if (b.mochilaNiv) { b.mochilaB.visible = nMoch > 0 && !!p.vivo; if (nMoch && b.mocN !== nMoch) { b.mocN = nMoch; for (let i = 1; i <= 3; i++) b.mochilaNiv[i].visible = i === nMoch; } }
  const sentado = !!p.carro, motorista = sentado && p.motorista;
  const naAgua = !sentado && p.vivo && !caidoE && !escoltadoE && J.mapa && S.naAgua(J.mapa, p.x, p.y);
  // sink no banco: raiz = pés → precisa afundar bastante pra caber sob o teto (~1,4 m)
  const sinkAlvo = sentado ? (b.tatico ? 0.35 : 0.28) : 0;
  b.sitSink = lerp(b.sitSink || 0, sinkAlvo, Math.min(1, dt * 10));
  if (b.sitSink > 0.001 && !b._bancoCarro) b.raiz.position.y -= b.sitSink;
  // peito na linha d'água (lago fica a ~0,02 m do chão)
  if (naAgua) b.raiz.position.y -= 0.55;
  b.saco.visible = !sentado && p.cash >= 250 && !(b.mochilaNiv && nMoch);
  ajustarMochila(b);
  const vel = sentado ? 0 : Math.hypot(b.vx, b.vz);
  const comArma0 = !!S.ARMAS[p.item];
  const localAtira = ehEu && !!(window.G3 && G3.atirando) && comArma0;
  // combate: ADS / atirando / tiro recente → tronco 100% na mira (não no strafe)
  const mirandoJa = comArma0 && (ads || localAtira || agora - b.ultTiro < 1.35);
  b.mirandoJa = mirandoJa; // o jogo3d só prende o seu boneco na mira quando está em combate
  const pitchTaxa = mirandoJa ? (ehEu ? 48 : 32) : (ehEu ? 28 : 16);
  b.pitchSm = lerp(b.pitchSm, p.pitch || 0, Math.min(1, dt * pitchTaxa));
  if (mirandoJa && Math.abs((p.pitch || 0) - b.pitchSm) > 0.35) b.pitchSm = lerp(b.pitchSm, p.pitch || 0, Math.min(1, dt * 30));
  // com arma: corpo inteiro aponta pra mira (sem twist de peito vs perna).
  // sem arma: quadril segue o passo.
  const angVel = vel > 0.45 ? Math.atan2(b.vz, b.vx) : p.ang;
  if (b.angCorpo == null) b.angCorpo = p.ang;
  {
    let alvoCorpo = p.ang, taxa = 9;
    if (mirandoJa) {
      // arma na mão / atirando: corpo aponta pra mira (strafe com a arma)
      alvoCorpo = p.ang;
      const gap = Math.abs(wrapPi(p.ang - b.angCorpo));
      if (mirandoJa && gap > 0.25) taxa = 40;
      else taxa = mirandoJa ? (gap > 0.12 ? 36 : 24) : 16;
    } else if (!sentado && !caidoE && p.vivo && vel > 0.55) {
      alvoCorpo = angVel;
      taxa = 30; // vira para o lado do movimento sem atraso visível
    }
    b.angCorpo += wrapPi(alvoCorpo - b.angCorpo) * Math.min(1, dt * taxa);
  }
  const fw = b.vx * Math.cos(b.angCorpo) + b.vz * Math.sin(b.angCorpo), st = -b.vx * Math.sin(b.angCorpo) + b.vz * Math.cos(b.angCorpo);
  // twist mínimo nas pernas: animações são só pra frente — giro grande = pés patinando
  const giroMax = mirandoJa ? 0.12 : 0.08;
  let giro = vel > 0.7 ? Math.atan2(st, Math.max(0.2, Math.abs(fw))) * (mirandoJa ? 0.2 : 0.15) : 0;
  giro = Math.max(-giroMax, Math.min(giroMax, giro));
  b.giroV = lerp(b.giroV, giro, Math.min(1, dt * 10));
  b.raiz.rotation.y = Math.PI / 2 - b.angCorpo; b.giro.rotation.y = -b.giroV;
  const leanAlvo = (!sentado && !naAgua && noChao && p.vivo && !caidoE) ? Math.max(-0.08, Math.min(0.08, -st * 0.01)) : 0;
  b.giroVPrev = b.giroV; b.lean = lerp(b.lean || 0, leanAlvo, Math.min(1, dt * 7));
  b.giro.rotation.z = b.lean;
  const comArma = !!S.ARMAS[p.item], atirando = agora - b.ultTiro < 1.0;
  const itemInfo = p.item && S.ITENS[p.item], comGrana = !!(itemInfo && itemInfo.tipo === 'arremesso');
  const rastejando = p.vivo && caidoE && !sentado;
  // pouso: ar → chão
  if (b.noChaoAnt === false && noChao && p.vivo && !sentado && !caidoE) {
    b.squash = 1; b.landPeso = 1;
    if (b.acts.land) { b.acts.land.reset().play(); b.acts.land.peso = 1; }
  }
  b.noChaoAnt = noChao;
  b.squash = Math.max(0, (b.squash || 0) - dt / 0.12);
  b.landPeso = Math.max(0, (b.landPeso || 0) - dt * 3.5);
  const sq = b.squash > 0 ? 1 - 0.08 * Math.sin(clamp01(1 - b.squash) * Math.PI) : 1;
  b.giro.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
  b._squashY = (1 - sq) * 0.06;
  // locomoção contínua (com hysteresis + lock no sprint quando Shift)
  let locPesos = null, modoEsp = null;
  b._strafeAmt = 0;
  if (!p.vivo || caidoE || escoltadoE) { locPesos = null; b.locW = null; }
  else if (presoE && !escoltadoE && !sentado) { locPesos = suavizarLoc(b, { cIdle: 1 }, dt); modoEsp = 'cIdle'; }
  else if (sentado) { locPesos = suavizarLoc(b, motorista ? { drive: 1 } : { sit: 1 }, dt); modoEsp = motorista ? 'drive' : 'sit'; }
  else if (naAgua) {
    const move = vel > 0.35;
    locPesos = suavizarLoc(b, move ? { swim: 1 } : { swimIdle: 1 }, dt);
    modoEsp = move ? 'swim' : 'swimIdle';
  }
  else if (!noChao) { locPesos = suavizarLoc(b, { jump: 1 }, dt); modoEsp = 'jump'; }
  else if (escoltandoE) {
    // carrega no ombro: passo pesado (sem sprint)
    locPesos = suavizarLoc(b, vel > 0.45 ? { walk: 1 } : { idle: 1 }, dt);
    modoEsp = vel > 0.45 ? 'walk' : 'idle';
  } else if (agach) {
    locPesos = suavizarLoc(b, vel > 0.5 ? { cWalk: 1 } : { cIdle: 1 }, dt);
    modoEsp = vel > 0.5 ? 'cWalk' : 'cIdle';
  } else if (mirandoJa && !correndo) {
    const temStrafe = !!(b.acts.strafeL || b.acts.strafeR);
    locPesos = suavizarLoc(b, pesosLocMira(vel, fw, st, false, temStrafe), dt);
    modoEsp = locPesos.strafeL > 0.4 ? 'strafeL' : locPesos.strafeR > 0.4 ? 'strafeR' : locPesos.walkBack > 0.4 ? 'walkBack' : locPesos.jog > 0.4 ? 'jog' : locPesos.walk > 0.4 ? 'walk' : 'idle';
    // Mixamo sem clip lateral: marca strafe p/ offset pós-mixer nas coxas
    b._strafeAmt = (!temStrafe && vel > 0.45) ? Math.max(-1, Math.min(1, st / Math.max(1.2, vel))) : 0;
  } else {
    locPesos = suavizarLoc(b, pesosLoc(vel, !!correndo), dt);
    modoEsp = locPesos.sprint > 0.5 ? 'sprint' : locPesos.jog > 0.5 ? 'jog' : locPesos.walk > 0.5 ? 'walk' : 'idle';
  }
  // ré: inverte o ciclo do walk quando não há clip de walkBack
  const tras = (fw < -0.45 && vel > 0.4 && !(locPesos && locPesos.walkBack > 0.3)) ? -1 : 1;
  const sprintando = !!(correndo || (locPesos && locPesos.sprint > 0.6));
  // parte de cima
  let up = 0; const alvos = {}; b._poseMira = false;
  // movimento livre: correndo sem mirar/atirar, braços balançam com a arma baixa (nada de correr apontando)
  const correLivre = vel > 3.4 && !mirandoJa;
  const jogandoGrana = (b.throwPeso || 0) > 0.05 || agora - (b.ultArremesso || -9) < 0.45;
  if (p.vivo && escoltandoE && !sentado) { up = 1; alvos.carrega = 1; }
  else if (p.vivo && !caidoE && !presoE && !celaE && !motorista && !sprintando && !naAgua) {
    if (curando) { up = 1; alvos.cura = 1; }
    else if (jogandoGrana && b.acts.arremesso) { up = 1; alvos.arremesso = Math.max(b.throwPeso || 0.85, 0.5); }
    else if (comGrana) { up = 1; alvos.holdGrana = 1; }
    else if (comArma && recarregando) {
      up = 1; alvos.reload = 1;
      if (!b.recAnt && b.acts.reload) {
        const a = b.acts.reload; a.reset().play();
        let rec = (S.ARMAS[p.item] || {}).rec || 1.5;
        if (ehEu && J.inv && J.inv[J.sel] && S.statsArma) { const st = S.statsArma(J.inv[J.sel].id, J.inv[J.sel].r); if (st) rec = st.rec; }
        a.timeScale = (a.getClip().duration || 1.2) / Math.max(0.35, rec);
      }
    } else if (comArma && (ads || atirando || mirandoJa)) { // só mira de verdade (a câmera inclinada não basta: o corpo pode estar virado para outro lado)
      // Mixamo: aimU/aimD/aimN cobrem o pitch; residual pós-mixer só reforça. Tático: aimN ≈ Idle_Gun_Pointing.
      up = 1; b._poseMira = true;
      if (b.acts.aimU || b.acts.aimD) {
        const pt = Math.max(-1, Math.min(1, b.pitchSm / 1.05));
        alvos.aimU = Math.max(0, pt); alvos.aimD = Math.max(0, -pt); alvos.aimN = Math.max(0.12, 1 - Math.abs(pt));
      } else alvos.aimN = 1;
    } else if (comArma && !correLivre) { up = 1; alvos.hold = 1; }
  }
  // cano na mira: entra rápido ao mirar/atirar, sai suave ao baixar a arma
  const taticoArma = b.tatico && comArma && !sprintando && !correLivre;
  b.pesoMiraArma = lerp(b.pesoMiraArma || 0, b._poseMira || taticoArma ? 1 : 0, Math.min(1, dt * (b._poseMira ? 18 : 8)));
  if (!ehEu || !b.alvoLocal || !b._poseMira) {
    // outros jogadores: alvo = 30 m à frente do olho, na direção em que estão olhando
    // (tático segurando sem mirar: cano à frente e um pouco para baixo, posição de "pronto")
    // sem mirar, a arma aponta para a frente do CORPO (no movimento livre o corpo pode estar de costas para a câmera)
    const pt = b._poseMira ? (p.pitch || 0) : -0.4, olhoY = y + (b.med && b.med.y.olho ? b.med.y.olho : 1.55) * (agach ? 0.72 : 1), aa = b._poseMira ? p.ang : b.angCorpo;
    (b.alvoArmaW || (b.alvoArmaW = new T3.Vector3())).set(x + Math.cos(pt) * Math.cos(aa) * 30, olhoY + Math.sin(pt) * 30, z + Math.cos(pt) * Math.sin(aa) * 30);
  }
  // cancel visual da recarga
  if (b.recAnt && !recarregando) b.recCancel = 0.12;
  b.recAnt = !!recarregando;
  b.recCancel = Math.max(0, (b.recCancel || 0) - dt);
  if (locPesos) aplicarLocAlvos(alvos, locPesos, up, b);
  if (b.landPeso > 0.05 && noChao) alvos.land = Math.min(1, b.landPeso);
  if (!p.vivo || caidoE || escoltadoE) alvos.morte = 1;
  b.deita = lerp(b.deita || 0, rastejando ? 1 : 0, Math.min(1, dt * 6));
  if (rastejando) { b.giroV = 0; b.giro.rotation.y = 0; b.giro.rotation.z = 0; b.lean = 0; }
  // no ombro: corpo mole dobrado (Death congelada + inclinação)
  if (escoltadoE) {
    b.giroV = 0; b.lean = 0;
    b.giro.rotation.y = 0;
    b.giro.rotation.x = lerp(b.giro.rotation.x || 0, 1.25, Math.min(1, dt * 7));
    b.giro.rotation.z = lerp(b.giro.rotation.z || 0, 0.55, Math.min(1, dt * 7));
  } else if (naAgua && (b.tatico || !b.acts.swim)) {
    // táticos sem clip de nado: deita o tronco na água
    b.giroV = 0; b.giro.rotation.y = 0; b.giro.rotation.z = 0; b.lean = 0;
    b.giro.rotation.x = lerp(b.giro.rotation.x || 0, 1.05, Math.min(1, dt * 6));
  } else if (!rastejando && !naAgua && (b.giro.rotation.x || 0) > 0.02) {
    b.giro.rotation.x = lerp(b.giro.rotation.x, 0, Math.min(1, dt * 8));
  }
  if (alvos.tiro === undefined && b.acts.tiro) alvos.tiro = b.tiroPeso || 0;
  b.tiroPeso = Math.max(0, (b.tiroPeso || 0) - dt * 4);
  b.throwPeso = Math.max(0, (b.throwPeso || 0) - dt * 2.2);
  pesos(b, alvos, dt);
  // some a granada da mão no meio do arremesso (já saiu voando)
  if (b.item && b.item.visible !== undefined) {
    const a = b.acts.arremesso, mid = a && a.peso > 0.2 && a.time > 0.12 && a.time < 0.55;
    b.item.visible = !(mid || (jogandoGrana && !comGrana && (b.throwPeso || 0) > 0.15));
  }
  // stride sync: timeScale acompanha a velocidade real → pés plantam em vez de patinar
  for (const k of ['walk', 'jog', 'sprint', 'cWalk', 'swim']) {
    const ref = REF_VEL[k];
    let esc = 1;
    if (k === 'swim') esc = Math.max(0.7, Math.min(1.35, vel / 2.2));
    else if (ref) {
      if (k === 'sprint') esc = Math.max(0.9, Math.min(1.12, vel / ref));
      else esc = Math.max(0.85, Math.min(1.22, vel / ref));
    }
    for (const s of ['', '_low']) { const a = b.acts[k + s]; if (a && (a.peso || 0) > 0.02) a.timeScale = esc * (k === 'swim' ? 1 : tras); }
  }
  // mesma fase no par full/_low e ao entrar no sprint (evita “pulo” de quadro na troca)
  for (const k of ['walk', 'jog', 'sprint', 'cWalk', 'idle', 'cIdle']) {
    const a = b.acts[k], low = b.acts[k + '_low'];
    if (a && low && (a.peso > 0.05 || low.peso > 0.05)) {
      if (a.peso >= low.peso) low.time = a.time; else a.time = low.time;
    }
  }
  if (locPesos && locPesos.sprint > 0.4 && locPesos.jog > 0.05) {
    const sp = b.acts.sprint || b.acts.sprint_low, jg = b.acts.jog || b.acts.jog_low;
    if (sp && jg) { const d = sp.getClip().duration, dj = jg.getClip().duration; if (d > 0 && dj > 0) sp.time = (jg.time / dj) * d; }
  }
  springKick(b, dt);
  const noChaoMorto = !p.vivo || caidoE || escoltadoE;
  if (noChaoMorto && !b.mortoAnim) {
    b.mortoAnim = true;
    if (b.acts.morte) {
      b.acts.morte.reset().play(); b.acts.morte.paused = false;
      if (escoltadoE) { const d = b.acts.morte.getClip().duration || 1; b.acts.morte.time = d * 0.42; b.acts.morte.paused = true; b.acts.morte.peso = 1; }
      else if (b.deita > 0.5) { b.acts.morte.time = Math.max(0, b.acts.morte.getClip().duration - 0.45); b.acts.morte.peso = 1; }
    }
  }
  if (escoltadoE && b.acts.morte) { const d = b.acts.morte.getClip().duration || 1; b.acts.morte.time = d * 0.42; b.acts.morte.paused = true; }
  if (!noChaoMorto) { if (b.acts.morte) b.acts.morte.paused = false; b.mortoAnim = false; }
  // LOD de animação: perto (= combate / colegas) atualiza todo quadro; só longe de verdade pula 1
  // (antes 2–4× além de 30 m → movimento “cortado” ao olhar amigo/inimigo)
  let passoAnim = 1; const cam = window.W3 && W3.camera;
  if (cam && !ehEu) {
    const d2 = (x - cam.position.x) ** 2 + (z - cam.position.z) ** 2; passoAnim = d2 > 14400 ? 2 : 1;
    // longe: detalhes pequenos da roupa somem (camada 1 = a câmera não desenha); o corpo e a arma continuam
    const longe = d2 > 900;
    if (b.detalhes && b.longe !== longe) { b.longe = longe; for (const o of b.detalhes) o.layers.set(longe ? 1 : 0); }
  }
  b.mixDt = (b.mixDt || 0) + dt; b.mixN = ((b.mixN || 0) + 1) % passoAnim;
  if (b.mixN === 0) {
    b.mixer.update(b.mixDt); b.mixDt = 0;
    const miraTronco = comArma && !sprintando && !motorista && !curando && !recarregando && p.vivo && !caidoE && !presoE && !naAgua;
    posMixerProcedural(b, b.pitchSm, ads || mirandoJa || (miraTronco && !correLivre && wrapAbs(p.ang - b.angCorpo) < 0.6)); // tronco só segue a câmera se o corpo está virado para ela
  }
  // “gravidade” dos pés: afunda até o pé mais baixo tocar o solo (evita flutuação/patinação)
  let plantY = b._squashY || 0;
  if (noChao && !sentado && !naAgua && p.vivo && !caidoE && b.esq) {
    if (!b._footL) {
      b._footL = b.esq.bones.find(o => /^(foot_l|Foot\.L)$/i.test(o.name)) || b.esq.bones.find(o => /foot_l|Foot\.L/i.test(o.name));
      b._footR = b.esq.bones.find(o => /^(foot_r|Foot\.R)$/i.test(o.name)) || b.esq.bones.find(o => /foot_r|Foot\.R/i.test(o.name));
    }
    if (b._footL || b._footR) {
      b.raiz.updateMatrixWorld(true);
      let yMin = 9;
      const wp = b._footWP || (b._footWP = new T3.Vector3());
      for (const f of [b._footL, b._footR]) {
        if (!f) continue; f.getWorldPosition(wp); if (wp.y < yMin) yMin = wp.y;
      }
      const solo = (J.altM ? J.altM(p.x, p.y) : 0) + (alturaChao || 0);
      const erro = yMin - solo - 0.015;
      if (erro > 0.008 && erro < 0.28) plantY -= erro;
      else if (erro < -0.04) plantY += Math.max(-0.06, erro * 0.35);
    }
  }
  b.giro.position.y = lerp(b.giro.position.y || 0, plantY, Math.min(1, dt * 16));
  b.queda = p.vivo ? 0 : Math.min(1, b.queda + dt * 1.2);
  trocarItemReal(b, (p.vivo && !caidoE && !presoE && !celaE && !motorista && !curando && !escoltandoE && !escoltadoE && !naAgua) ? (p.item || '') : '');
  avancarTroca(b, dt);
  if (ehEu && vel > 0.5 && noChao && !sentado && !escoltadoE && !naAgua) {
    const passoRef = modoEsp === 'sprint' ? 1.55 : modoEsp === 'jog' ? 1.3 : 0.75;
    b.fase += vel * dt / passoRef;
    const passo = Math.floor(b.fase);
    if (passo !== b.passo) { b.passo = passo; J.som && J.som('passo', agach ? 0.12 : modoEsp === 'sprint' ? 0.55 : modoEsp === 'jog' ? 0.42 : 0.32, window.AU ? AU.superficie(p.x, p.y) : ''); }
  }
};
M3.disparou = function (b, arma, idArma) {
  if (!b) return;
  const info = (arma && typeof arma === 'object' && arma.cat) ? arma : { auto: !!arma, cat: 'pistola', coice: 0.03 };
  const cat = info.cat || 'pistola', auto = !!info.auto;
  const pf = (S.perfilRecoil ? S.perfilRecoil(info, idArma) : null) || S.PERFIS_RECOIL_ARMA[cat] || S.PERFIS_RECOIL_ARMA.fuzil;
  if (b.real && b.acts.tiro) {
    const a = b.acts.tiro;
    if (!a.isRunning()) a.reset().play();
    else if (!auto && a.time > 0.16) { a.time = 0.03; a.paused = false; } // semi: volta perto do início sem cortar para o quadro 0
    a.timeScale = pf.clip || 1;
  }
  const mul = S.mulRecoil ? S.mulRecoil(info.coice) : (0.82 + Math.min(0.55, (info.coice || 0.03) * 5.5));
  const escO = (S.RECOIL_ESCALA && S.RECOIL_ESCALA.osso) || 0.55;
  const escT = (S.RECOIL_ESCALA && S.RECOIL_ESCALA.tremor) || 0.55;
  b.tiroPeso = Math.max(b.tiroPeso || 0, (pf.pesoAnim || 0.6) * (auto ? 0.75 : 1));
  b.kickPerfil = pf; b.kickCat = cat;
  b.kickStiff = pf.stiff; b.kickDamp = pf.damp; b.kickShakeDecay = pf.decay;
  b.kickRecup = pf.velocidadeRecuperacao || 1;
  const latSign = (cat === 'metralhadora' || cat === 'smg')
    ? (Math.random() < 0.5 ? -1 : 1) * (0.45 + Math.random() * 0.4)
    : (Math.random() - 0.5) * 0.9;
  const cimaMul = auto && cat !== 'doze' ? 0.55 + Math.random() * 0.25 : 0.85 + Math.random() * 0.2;
  b.kickVX = (b.kickVX || 0) + (pf.coiceLateral || 0.2) * latSign * mul * escO;
  b.kickVY = (b.kickVY || 0) + (pf.coiceCima || 0.4) * cimaMul * mul * escO;
  b.kickZ = (b.kickZ || 0) + (pf.coiceTraseiro || 0.3) * mul * escO;
  b.armShake = Math.min(0.85, (b.armShake || 0) * 0.4 + (pf.tremorRajada || 0.1) * mul * 0.35 * escT);
  b.kickTremor = Math.min(0.8, (b.kickTremor || 0) * 0.45 + (pf.tremorRajada || 0) * mul * escT);
  b._fogoAtivo = true;
  if (b.item && M3.impulsarArma) M3.impulsarArma(b.item, pf, mul * ((S.RECOIL_ESCALA && S.RECOIL_ESCALA.arma) || 0.5));
};
// arremesso de granada / fumaça
M3.arremessou = function (b) {
  if (!b) return;
  b.ultArremesso = performance.now() / 1000; b.throwPeso = 1;
  if (!b.real || !b.acts.arremesso) return;
  const a = b.acts.arremesso; a.reset().play(); a.timeScale = 1.15; a.peso = 1;
  b.kickVX += 0.25; b.kickVY += 0.4;
};
M3.trocarItem = function (b, k) { if (b.real) trocarItemReal(b, k, true); else if (procedural.trocar) procedural.trocar(b, k); };
M3.poseLobby = function (b, t, fase, dt, anim) {
  if (!b.real) return procedural.pose(b, t, fase);
  const alvos = { [anim || 'idle']: 1 }; pesos(b, alvos, dt || 0.016);
  b.mixer.update(dt || 0.016);
};
M3.carregarPersonagens();
})();
