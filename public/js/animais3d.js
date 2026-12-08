'use strict';
// CERCO 3D: animais da ilha dos caranguejos (caranguejo e porco selvagem).
// Modelos feitos de formas simples (sem arquivo externo). Frente do bicho = +x; tudo em metros.
// O servidor manda a lista S.An = [id, tipo, x, y, ângulo, vida%, correndo, humor] a 20 Hz; aqui a posição é suavizada.
(() => {
const T3 = window.THREE, { geo, mat } = M3, ESC = S.ESC, px = v => v * ESC;
const scene = W3.scene;
const ARR = (a, b, t) => { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return a + d * t; };

// ---------- modelos ----------
// junta as peças paradas de cada parte que se mexe (corpo, cabeça, garra, perna) num mesh só, com a cor de cada peça
// nos vértices. Antes cada bicho tinha ~30 peças (e cada uma era desenhada de novo na sombra): uns 8 caranguejos e
// 4 porcos na tela davam mais de 600 draw calls. Peças de aspereza parecida (passos de 0,2) dividem o mesmo material.
// A geometria pronta fica guardada por chave: todos os bichos iguais usam a mesma.
const GF = {};
function fundir(pai, chave, excluir = [], sombra = true) {
  pai.updateMatrixWorld(true);
  const inv = new T3.Matrix4().copy(pai.matrixWorld).invert(), grupos = new Map(), pecas = [];
  const visitar = o => { for (const f of o.children) { if (excluir.includes(f)) continue; if (f.isMesh) pecas.push(f); else visitar(f); } };
  visitar(pai);
  for (const o of pecas) { const k = Math.round(o.material.roughness * 5) / 5; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(o); }
  for (const [k, lista] of grupos) {
    const ck = chave + '|' + k;
    const geom = GF[ck] || (GF[ck] = T3.BufferGeometryUtils.mergeGeometries(lista.map(o => {
      const g0 = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      for (const n of Object.keys(g0.attributes)) if (n !== 'position' && n !== 'normal') g0.deleteAttribute(n);
      g0.applyMatrix4(new T3.Matrix4().multiplyMatrices(inv, o.matrixWorld));
      const c = o.material.color, cor = new Float32Array(g0.attributes.position.count * 3);
      for (let i = 0; i < cor.length; i += 3) { cor[i] = c.r; cor[i + 1] = c.g; cor[i + 2] = c.b; }
      g0.setAttribute('color', new T3.BufferAttribute(cor, 3));
      return g0;
    }), false));
    const rough = Math.round(lista.reduce((t, o) => t + o.material.roughness, 0) / lista.length * 100) / 100;
    const m = new T3.Mesh(geom, mat('animalVC' + rough, { color: 0xffffff, vertexColors: true, roughness: rough }));
    m.castShadow = sombra; m.receiveShadow = lista.some(o => o.receiveShadow); pai.add(m);
    for (const o of lista) o.parent.remove(o);
  }
}
function criarCaranguejo() {
  const g = new T3.Group(), corpo = new T3.Group(); g.add(corpo);
  const casco = mat('crCasco', { color: 0xd8472a, roughness: 0.55 }), escuro = mat('crEscuro', { color: 0x9c2a16, roughness: 0.6 }), claro = mat('crClaro', { color: 0xf0b48a, roughness: 0.7 });
  const add = (pai, geom, m, x, y, z, sx = 1, sy = 1, sz = 1) => { const o = new T3.Mesh(geom, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = true; pai.add(o); return o; };
  const esfera = geo('crEsf', () => new T3.SphereGeometry(1, 14, 10));
  add(corpo, esfera, casco, 0, 0.1, 0, 0.14, 0.075, 0.2);                       // casco achatado (mais largo que comprido)
  add(corpo, esfera, claro, 0, 0.06, 0, 0.12, 0.05, 0.17);                      // barriga
  for (const s of [-1, 1]) {
    const olho = new T3.Group(); olho.position.set(0.11, 0.17, s * 0.07); corpo.add(olho);
    add(olho, geo('crHaste', () => new T3.CylinderGeometry(0.008, 0.008, 0.05, 6)), escuro, 0, 0.02, 0);
    add(olho, esfera, mat('crOlhoB', { color: 0xf5f1e6, roughness: 0.4 }), 0, 0.055, 0, 0.022, 0.022, 0.022);
    add(olho, esfera, mat('crOlhoP', { color: 0x050505, roughness: 0.3 }), 0.012, 0.058, 0, 0.012, 0.012, 0.012);
  }
  // garras: braço + mão grande + pinça
  const garras = [];
  for (const s of [-1, 1]) {
    const g1 = new T3.Group(); g1.position.set(0.12, 0.1, s * 0.17); corpo.add(g1);
    add(g1, geo('crBraco', () => new T3.CylinderGeometry(0.014, 0.018, 0.14, 6)), casco, 0.05, 0.02, s * 0.04).rotation.set(s * 0.5, 0, Math.PI / 2 - 0.2);
    add(g1, esfera, escuro, 0.14, 0.03, s * 0.07, 0.07, 0.045, 0.055);
    const dedo = add(g1, geo('crDedo', () => new T3.ConeGeometry(0.03, 0.09, 6)), escuro, 0.22, 0.03, s * 0.07); dedo.rotation.z = -Math.PI / 2;
    garras.push(g1);
  }
  // 4 pernas de cada lado (articuladas na lateral do casco)
  const pernas = [];
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
    const p = new T3.Group(); p.position.set(0.075 - i * 0.05, 0.09, s * 0.17); corpo.add(p);
    const coxa = add(p, geo('crPerna', () => new T3.CylinderGeometry(0.008, 0.01, 0.17, 5)), casco, 0, 0, s * 0.07); coxa.rotation.x = s * (Math.PI / 2 - 0.55);
    const pe = add(p, geo('crPe', () => new T3.CylinderGeometry(0.006, 0.008, 0.14, 5)), escuro, 0, -0.045, s * 0.15); pe.rotation.x = s * 0.25;
    p.userData = { s, i }; pernas.push(p);
  }
  fundir(corpo, 'crCorpo', [...garras, ...pernas]);
  garras.forEach((gr, i) => fundir(gr, 'crGarra' + i));
  pernas.forEach(p => fundir(p, 'crPerna' + p.userData.s + p.userData.i, [], false)); // perninha de 1 cm: a sombra não aparece
  return { g, corpo, garras, pernas, alt: 0.16 };
}

function criarPorco() {
  const g = new T3.Group(), corpo = new T3.Group(); g.add(corpo);
  const pelo = mat('pcPelo', { color: 0x4a3a30, roughness: 0.95 }), peloEsc = mat('pcPeloEsc', { color: 0x2a201a, roughness: 0.95 }), focinho = mat('pcFocinho', { color: 0x8a6a60, roughness: 0.8 });
  const presa = mat('pcPresa', { color: 0xf1e9d4, roughness: 0.5 }), olhoM = mat('pcOlho', { color: 0x050505, roughness: 0.3 });
  const add = (pai, geom, m, x, y, z, sx = 1, sy = 1, sz = 1) => { const o = new T3.Mesh(geom, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = true; o.receiveShadow = true; pai.add(o); return o; };
  const esfera = geo('pcEsf', () => new T3.SphereGeometry(1, 16, 12));
  add(corpo, esfera, pelo, -0.08, 0.62, 0, 0.62, 0.36, 0.33);                    // barriga/traseira
  add(corpo, esfera, pelo, 0.3, 0.68, 0, 0.4, 0.4, 0.35);                        // peito e ombros (mais alto: porco-do-mato é "empinado")
  // juba de cerdas escuras no dorso
  for (let i = 0; i < 9; i++) add(corpo, geo('pcCerda', () => new T3.ConeGeometry(0.045, 0.16, 5)), peloEsc, 0.55 - i * 0.12, 1.0 - Math.abs(i - 2.5) * 0.015 - i * 0.012, 0).rotation.z = -0.15;
  // cabeça (gira inteira na mordida)
  const cabeca = new T3.Group(); cabeca.position.set(0.62, 0.66, 0); corpo.add(cabeca);
  add(cabeca, esfera, pelo, 0.05, 0, 0, 0.26, 0.22, 0.21);
  const foc = add(cabeca, geo('pcFoc', () => new T3.CylinderGeometry(0.075, 0.1, 0.24, 10)), focinho, 0.3, -0.05, 0); foc.rotation.z = Math.PI / 2 + 0.12;
  add(cabeca, geo('pcNarina', () => new T3.CylinderGeometry(0.09, 0.09, 0.03, 10)), mat('pcNariz', { color: 0x5e4038, roughness: 0.7 }), 0.43, -0.065, 0).rotation.z = Math.PI / 2 + 0.12;
  const olhos = [];
  for (const s of [-1, 1]) {
    add(cabeca, geo('pcPresa', () => new T3.ConeGeometry(0.022, 0.15, 6)), presa, 0.34, -0.13, s * 0.075).rotation.set(0, 0, 0.35);
    add(cabeca, geo('pcOrelha', () => new T3.ConeGeometry(0.07, 0.17, 6)), pelo, -0.02, 0.2, s * 0.13).rotation.set(s * 0.45, 0, -0.2);
    olhos.push(add(cabeca, esfera, olhoM, 0.17, 0.07, s * 0.15, 0.025, 0.025, 0.025));
  }
  add(corpo, geo('pcRabo', () => new T3.CylinderGeometry(0.012, 0.02, 0.22, 6)), peloEsc, -0.7, 0.72, 0).rotation.z = 0.9;
  // 4 pernas, articuladas no quadril/ombro (gira em z para balançar para frente e para trás)
  const pernas = [];
  for (const [x, z] of [[0.36, 0.17], [0.36, -0.17], [-0.34, 0.17], [-0.34, -0.17]]) {
    const p = new T3.Group(); p.position.set(x, 0.42, z); corpo.add(p);
    add(p, geo('pcPerna', () => new T3.CylinderGeometry(0.06, 0.04, 0.36, 7)), pelo, 0, -0.18, 0);
    add(p, geo('pcCasco', () => new T3.CylinderGeometry(0.045, 0.05, 0.07, 7)), peloEsc, 0, -0.39, 0);
    pernas.push(p);
  }
  // os olhos ficam soltos: trocam de material quando o porco fica bravo
  fundir(corpo, 'pcCorpo', [cabeca, ...pernas]);
  fundir(cabeca, 'pcCabeca', olhos);
  pernas.forEach((p, i) => fundir(p, 'pcPerna' + i));
  return { g, corpo, cabeca, pernas, olhos, olhoM, alt: 1.15 };
}

// humor do porco em cima da cabeça: "!" amarelo = incomodado (afaste-se); símbolo de raiva vermelho = vai atacar
const texHumor = {};
function desenharHumor(k) {
  if (texHumor[k]) return texHumor[k];
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const c = cv.getContext('2d');
  c.lineJoin = 'round'; c.lineCap = 'round';
  if (k === 1) {
    c.fillStyle = '#facc15'; c.strokeStyle = '#1a1a1a'; c.lineWidth = 8;
    c.beginPath(); c.moveTo(64, 10); c.lineTo(120, 112); c.lineTo(8, 112); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#1a1a1a'; c.fillRect(57, 42, 14, 40); c.beginPath(); c.arc(64, 96, 8, 0, Math.PI * 2); c.fill();
  } else {
    // "veia saltando" de raiva: 4 arcos vermelhos com contorno escuro
    for (const [cor, lw] of [['#2a0505', 26], ['#ef2b2b', 14]]) {
      c.strokeStyle = cor; c.lineWidth = lw;
      for (const [x, y] of [[40, 40], [88, 40], [40, 88], [88, 88]]) {
        c.beginPath(); const sx = x < 64 ? -1 : 1, sy = y < 64 ? -1 : 1;
        c.moveTo(x + sx * 24, y - sy * 2); c.quadraticCurveTo(x - sx * 2, y - sy * 2, x - sx * 2, y + sy * 24); c.stroke();
      }
    }
  }
  const t = new T3.CanvasTexture(cv); t.colorSpace = T3.SRGBColorSpace || t.colorSpace;
  return (texHumor[k] = new T3.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
}
const olhoRaiva = new T3.MeshStandardMaterial({ color: 0xff2a1a, emissive: 0xff1a0a, emissiveIntensity: 2.2, roughness: 0.3 });
function mostrarHumor(a, humor, tempo) {
  if (a.tp !== 1) return;
  if (humor !== a.humor) {
    a.humor = humor;
    if (!a.marca && humor) { a.marca = new T3.Sprite(desenharHumor(humor)); a.marca.renderOrder = 6; a.g.add(a.marca); }
    if (a.marca) { a.marca.visible = !!humor; if (humor) a.marca.material = desenharHumor(humor); }
    for (const o of a.olhos) o.material = humor === 2 ? olhoRaiva : a.olhoM;
  }
  if (a.marca && humor) {
    const pulso = humor === 2 ? 1 + Math.abs(Math.sin(tempo * 7)) * 0.25 : 1;
    a.marca.scale.setScalar((humor === 2 ? 0.85 : 0.75) * pulso);
    a.marca.position.set(0, a.alt + 0.75 +Math.sin(tempo * 4 + a.semente) * 0.05, 0);
  }
}

// barrinha de vida que aparece quando o bicho apanhou (sempre de frente para a câmera)
function criarBarra(larg) {
  const b = new T3.Group();
  const fundo = new T3.Mesh(new T3.PlaneGeometry(larg, 0.07), new T3.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.75, depthWrite: false }));
  const cheio = new T3.Mesh(new T3.PlaneGeometry(larg - 0.02, 0.05), new T3.MeshBasicMaterial({ color: 0xef4444, depthWrite: false }));
  cheio.position.z = 0.002; cheio.geometry.translate((larg - 0.02) / 2, 0, 0); cheio.position.x = -(larg - 0.02) / 2;
  b.add(fundo, cheio); b.userData = { cheio }; b.visible = false; b.renderOrder = 5;
  return b;
}
W3.criarAnimal = function (tp) {
  const a = tp === 1 ? criarPorco() : criarCaranguejo();
  a.tp = tp; a.barra = criarBarra(tp === 1 ? 0.8 : 0.45); a.g.add(a.barra); a.barra.position.y = a.alt + 0.25;
  return a;
};

// ---------- cena: um modelo por bicho vivo ----------
const vivos = new Map(), mortos = [];
let animaFase = 0;
function posicionar(a, x, y, agua) {
  const h = J.altM(x, y);
  a.g.position.set(px(x), Math.max(h, 0.02) + (agua ? -0.3 : 0), px(y));
}
function animar(a, dt, tempo, vel) {
  const mexe = Math.min(1, vel / (a.tp === 1 ? 70 : 28)), correndo = a.corre;
  a.fase += dt * (a.tp === 1 ? (correndo ? 13 : 6.5) : (correndo ? 26 : 12)) * mexe;
  if (a.tp === 1) {
    const amp = (correndo ? 0.75 : 0.45) * mexe;
    a.pernas.forEach((p, i) => { p.rotation.z = Math.sin(a.fase + (i === 1 || i === 2 ? Math.PI : 0)) * amp; });
    a.corpo.position.y = Math.abs(Math.sin(a.fase)) * 0.035 * mexe;
    a.corpo.position.x = a.lunge * 0.22; a.cabeca.rotation.z = -a.lunge * 0.55 + Math.sin(tempo * 1.7 + a.semente) * 0.05;
    a.corpo.rotation.z = a.lunge * 0.05;
    a.lunge = Math.max(0, a.lunge - dt * 5);
  } else {
    // anda de lado: as pernas de um lado e do outro balançam em contrafase
    a.pernas.forEach((p, i) => { const { s, i: k } = p.userData; p.rotation.z = Math.sin(a.fase + k * 1.1 + (s > 0 ? Math.PI : 0)) * 0.55 * mexe; });
    a.garras.forEach((gr, i) => {
      const ergue = correndo ? 0.9 : 0.15 + Math.max(0, Math.sin(tempo * 2.2 + a.semente + i * 2)) * 0.4 * (1 - mexe * 0.5);
      gr.rotation.z = ergue * 0.5; gr.rotation.x = (i ? 1 : -1) * Math.sin(tempo * 9 + i) * 0.08 * ergue;
    });
    a.corpo.position.y = 0.01 + Math.abs(Math.sin(a.fase * 0.5)) * 0.008 * mexe;
  }
}
W3.atualizarAnimais = function (Sn, dt, tempo) {
  const lista = Sn.An || [], vistos = new Set();
  const k = Math.min(1, dt * 11);
  for (const [id, tp, x, y, ang, pct, corre, humor] of lista) {
    vistos.add(id);
    let a = vivos.get(id);
    if (!a) { a = W3.criarAnimal(tp); a.fase = Math.random() * 6; a.semente = Math.random() * 10; a.lunge = 0; a.x = x; a.y = y; a.ang = ang; a.vel = 0; scene.add(a.g); vivos.set(id, a); }
    const longe = Math.hypot(x - a.x, y - a.y) > 200;
    const ox = a.x, oy = a.y;
    if (longe) { a.x = x; a.y = y; a.ang = ang; } else { a.x += (x - a.x) * k; a.y += (y - a.y) * k; a.ang = ARR(a.ang, ang, Math.min(1, dt * 9)); }
    const v = dt > 0 ? Math.hypot(a.x - ox, a.y - oy) / dt : 0; a.vel += (v - a.vel) * Math.min(1, dt * 8);
    a.corre = !!corre;
    const agua = a.tp === 1 && J.altM(a.x, a.y) < -0.15;
    posicionar(a, a.x, a.y, agua);
    a.g.rotation.y = -a.ang + (a.tp === 0 ? Math.PI / 2 : 0);               // caranguejo anda de lado: o corpo fica atravessado
    if (agua) a.g.position.y += Math.sin(tempo * 3 + a.semente) * 0.015;
    // caranguejo longe (mais de 25 m): as perninhas de 1 cm dão menos de 1 pixel; esconde e economiza 8 draw calls
    if (a.tp === 0) { const c = W3.camera.position, pv = (a.g.position.x - c.x) ** 2 + (a.g.position.z - c.z) ** 2 < 625; if (pv !== a.pernasVis) { a.pernasVis = pv; for (const p of a.pernas) p.visible = pv; } }
    animar(a, dt, tempo, a.vel);
    mostrarHumor(a, humor || 0, tempo);
    a.barra.visible = pct < 100; if (pct < 100) { a.barra.userData.cheio.scale.x = Math.max(0.02, pct / 100); a.barra.quaternion.copy(W3.camera.quaternion); a.barra.quaternion.premultiply(a.g.quaternion.clone().invert()); }
  }
  // sumiu do retrato = morreu: cai de lado (porco) ou de barriga para cima (caranguejo) e some
  for (const [id, a] of vivos) if (!vistos.has(id)) { vivos.delete(id); a.barra.visible = false; if (a.marca) a.marca.visible = false; mortos.push({ a, t0: tempo }); }
  for (let i = mortos.length - 1; i >= 0; i--) {
    const { a, t0 } = mortos[i], t = tempo - t0, q = Math.min(1, t * 3.2);
    const ang = q * (a.tp === 1 ? Math.PI / 2 : Math.PI);
    a.corpo.rotation.x = ang; a.corpo.position.z = a.tp === 1 ? -0.62 * Math.sin(ang) : 0; a.corpo.position.y = a.tp === 1 ? 0.3 * Math.sin(ang) : 0.2 * q;
    const sobra = 2.2 - t; if (sobra < 0.6) a.g.scale.setScalar(Math.max(0.001, sobra / 0.6));
    if (t > 2.2) { scene.remove(a.g); mortos.splice(i, 1); }
  }
};
// reação aos eventos do servidor
W3.animalMorde = function (id) { const a = vivos.get(id); if (a) a.lunge = 1; };
})();
