'use strict';
// CERCO 3D: bonecos, armas (em 3ª e 1ª pessoa) e carros.
(() => {
const T3 = window.THREE;
const M3 = window.M3 = {};
// ---------------- utilidades compartilhadas ----------------
function rng(seed) { let s = seed % 2147483647; if (s <= 0) s += 2147483646; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
const aleat = rng(2026), R = () => aleat();
function tela2d(w, h, f) { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); return c; }
function tex(canvas, rx = 1, ry = rx, srgb = true) { const t = new T3.CanvasTexture(canvas); t.wrapS = t.wrapT = T3.RepeatWrapping; t.repeat.set(rx, ry); if (srgb) t.colorSpace = T3.SRGBColorSpace; t.anisotropy = 8; return t; }
function grao(g, w, h, amp) { const d = g.getImageData(0, 0, w, h), a = d.data; for (let i = 0; i < a.length; i += 4) { const n = (R() - 0.5) * amp; a[i] += n; a[i + 1] += n; a[i + 2] += n; } g.putImageData(d, 0, 0); }
function manchas(g, w, h, n, cor, rmin, rmax) { for (let i = 0; i < n; i++) { const x = R() * w, y = R() * h, r = rmin + R() * (rmax - rmin); const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, cor); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); } }
const G = {}, geo = (k, f) => G[k] || (G[k] = f());
const M = {}, mat = (k, o) => M[k] || (M[k] = new T3.MeshStandardMaterial(o));
Object.assign(M3, { rng, R, tela2d, tex, grao, manchas, geo, mat });

// tecido com trama (para roupas)
function texTecido(base, jeans) {
  // trama mais grossa e suave: linha de 1 px tremia (moiré) na câmera ao correr
  return tex(tela2d(128, 128, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 4) { g.fillStyle = 'rgba(0,0,0,.04)'; g.fillRect(0, y, w, 2); }
    if (jeans) for (let x = 0; x < w; x += 6) { g.fillStyle = 'rgba(255,255,255,.04)'; g.fillRect(x, 0, 2, h); }
    manchas(g, w, h, 5, 'rgba(0,0,0,.1)', 12, 34); grao(g, w, h, 8);
  }), 1.5, 1.5);
}
function texRosto(pele, barba) {
  const c = new T3.Color(pele), hex = '#' + c.getHexString();
  return tex(tela2d(256, 128, (g, w, h) => {
    g.fillStyle = hex; g.fillRect(0, 0, w, h);
    const cx = w * 0.25;
    const gr = g.createRadialGradient(cx, 70, 5, cx, 70, 60); gr.addColorStop(0, 'rgba(255,190,170,.18)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (const s of [-1, 1]) {
      const ex = cx + s * 9.5;
      g.fillStyle = '#f4f1ea'; g.beginPath(); g.ellipse(ex, 57, 4.2, 2.6, 0, 0, 7); g.fill();
      g.fillStyle = '#3a2614'; g.beginPath(); g.arc(ex + s * 0.3, 57, 2.1, 0, 7); g.fill();
      g.fillStyle = '#000'; g.beginPath(); g.arc(ex + s * 0.3, 57, 1, 0, 7); g.fill();
      g.strokeStyle = 'rgba(30,18,10,.85)'; g.lineWidth = 1.8; g.beginPath(); g.moveTo(ex - 5, 51.5 - (s > 0 ? 0 : 0.5)); g.quadraticCurveTo(ex, 49, ex + 5, 51.5); g.stroke();
      g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 1; g.beginPath(); g.moveTo(ex - 4, 59.5); g.quadraticCurveTo(ex, 61, ex + 4, 59.5); g.stroke();
    }
    g.strokeStyle = 'rgba(90,40,35,.75)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(cx - 6, 79); g.quadraticCurveTo(cx, 81, cx + 6, 79); g.stroke();
    g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(cx - 1, 60, 2, 12);
    if (barba) { g.fillStyle = 'rgba(25,18,12,.45)'; g.beginPath(); g.ellipse(cx, 86, 15, 9, 0, 0, 7); g.fill(); g.fillRect(cx - 16, 75, 4, 12); g.fillRect(cx + 12, 75, 4, 12); }
    grao(g, w, h, 6);
  }), 1, 1);
}

// ---------------- armas ----------------
const mArma = {};
function matsArma() {
  if (mArma.metal) return mArma;
  mArma.metal = new T3.MeshStandardMaterial({ color: 0x23262b, roughness: 0.34, metalness: 0.8 });
  mArma.pol = new T3.MeshStandardMaterial({ color: 0x15161a, roughness: 0.72 });
  mArma.mad = new T3.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.55 });
  mArma.ouro = new T3.MeshStandardMaterial({ color: 0xd4a017, roughness: 0.2, metalness: 1 });
  mArma.verde = new T3.MeshStandardMaterial({ color: 0x3b4a32, roughness: 0.65 });
  mArma.lente = new T3.MeshStandardMaterial({ color: 0x0a1626, roughness: 0.05, metalness: 0.9, emissive: 0x0a2a4a, emissiveIntensity: 0.4 });
  return mArma;
}
// eixo da arma: cano para +z, origem no punho
M3.criarArma = function (k) {
  const m = matsArma(), g = new T3.Group();
  const add = (geom, mt, x, y, z, rx = 0) => { const o = new T3.Mesh(geom, mt); o.position.set(x, y, z); o.rotation.x = rx; o.castShadow = true; g.add(o); return o; };
  const caixa = (sx, sy, sz, x, y, z, mt) => add(new T3.BoxGeometry(sx, sy, sz), mt, x, y, z);
  const cano = (r, l, z, y, mt, seg = 12) => add(new T3.CylinderGeometry(r, r, l, seg), mt, 0, y, z, Math.PI / 2);
  const cap = (r, l, x, y, z, mt, rx = 0) => add(new T3.CapsuleGeometry(r, l, 4, 10), mt, x, y, z, rx);
  const corpo = k === 'dourada' ? m.ouro : k === 'sniper' ? m.verde : m.metal;
  if (k === 'pistola') {
    caixa(0.032, 0.036, 0.19, 0, 0.045, 0.05, m.metal); cano(0.008, 0.03, 0.155, 0.045, m.pol);
    const pun = caixa(0.03, 0.11, 0.05, 0, -0.01, -0.01, m.pol); pun.rotation.x = 0.25;
    caixa(0.012, 0.03, 0.04, 0, 0.012, 0.035, m.pol);
  } else if (k === 'smg') {
    caixa(0.045, 0.07, 0.28, 0, 0.04, 0.07, corpo); cano(0.012, 0.13, 0.27, 0.05, m.metal);
    caixa(0.03, 0.15, 0.045, 0, -0.06, 0.1, m.pol).rotation.x = -0.1;
    caixa(0.03, 0.09, 0.045, 0, -0.02, -0.03, m.pol).rotation.x = 0.25;
    cap(0.01, 0.16, 0, 0.03, -0.14, m.metal, Math.PI / 2);
    caixa(0.02, 0.025, 0.06, 0, 0.085, 0.05, m.pol);
  } else if (k === 'escopeta') {
    caixa(0.05, 0.075, 0.3, 0, 0.04, 0.07, m.metal); cano(0.017, 0.5, 0.45, 0.065, m.metal); cano(0.014, 0.42, 0.42, 0.03, m.metal);
    cap(0.024, 0.16, 0, 0.025, 0.34, m.mad, Math.PI / 2);
    const cor = caixa(0.042, 0.09, 0.26, 0, 0.005, -0.18, m.mad); cor.rotation.x = 0.12;
    caixa(0.028, 0.09, 0.04, 0, -0.04, -0.03, m.mad).rotation.x = 0.3;
  } else if (k === 'sniper') {
    caixa(0.045, 0.075, 0.4, 0, 0.04, 0.08, corpo); cano(0.01, 0.62, 0.58, 0.055, m.metal); cano(0.02, 0.06, 0.9, 0.055, m.metal);
    cano(0.024, 0.3, 0.1, 0.13, m.pol); cano(0.03, 0.04, 0.27, 0.13, m.pol); cano(0.03, 0.04, -0.06, 0.13, m.pol);
    add(new T3.CircleGeometry(0.024, 16), m.lente, 0, 0.13, 0.252);
    const cor = caixa(0.045, 0.11, 0.3, 0, 0.0, -0.24, corpo); cor.rotation.x = 0.08;
    caixa(0.03, 0.09, 0.045, 0, -0.04, 0.05, m.pol).rotation.x = 0.25;
    caixa(0.012, 0.12, 0.012, 0.02, -0.05, 0.42, m.metal).rotation.z = 0.4; caixa(0.012, 0.12, 0.012, -0.02, -0.05, 0.42, m.metal).rotation.z = -0.4;
  } else { // fuzil e fuzil dourado
    caixa(0.05, 0.085, 0.4, 0, 0.04, 0.08, corpo); cano(0.012, 0.36, 0.45, 0.06, m.metal); cano(0.02, 0.06, 0.63, 0.06, m.metal);
    cap(0.027, 0.18, 0, 0.055, 0.36, m.pol, Math.PI / 2);
    const pente = caixa(0.035, 0.15, 0.06, 0, -0.07, 0.14, k === 'dourada' ? m.ouro : m.pol); pente.rotation.x = -0.25;
    const cor = caixa(0.045, 0.1, 0.22, 0, 0.02, -0.2, k === 'dourada' ? m.ouro : m.pol); cor.rotation.x = 0.08;
    caixa(0.03, 0.09, 0.045, 0, -0.03, -0.01, m.pol).rotation.x = 0.3;
    caixa(0.03, 0.035, 0.1, 0, 0.105, 0.08, m.pol); caixa(0.008, 0.03, 0.008, 0, 0.13, 0.13, m.metal);
  }
  g.userData.ponta = k === 'pistola' ? 0.17 : k === 'sniper' ? 0.93 : k === 'escopeta' ? 0.7 : k === 'smg' ? 0.34 : 0.66;
  g.userData.mira = k === 'sniper' ? 0.13 : k === 'pistola' ? 0.07 : 0.11;
  return g;
};
M3.criarItemMao = function (id) {
  if (S.ARMAS[id]) return M3.criarArma(id);
  const g = new T3.Group();
  const mk = (geom, cor, x = 0, y = 0, z = 0) => { const o = new T3.Mesh(geom, mat('item' + cor, { color: cor, roughness: 0.6 })); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
  if (id === 'granada') { mk(geo('gr', () => new T3.SphereGeometry(0.045, 14, 10)), 0x3f5a2a).scale.set(1, 1.2, 1); mk(geo('grt', () => new T3.CylinderGeometry(0.015, 0.015, 0.03, 8)), 0x6b7280, 0, 0.06, 0); }
  else if (id === 'c4') mk(geo('c4m', () => new T3.BoxGeometry(0.12, 0.05, 0.2)), 0x7c7350, 0, 0, 0.05);
  else if (id === 'bandagem') mk(geo('band', () => new T3.CylinderGeometry(0.04, 0.04, 0.06, 14)), 0xf1f0ea).rotation.z = Math.PI / 2;
  else if (id === 'kit') { mk(geo('kitm', () => new T3.BoxGeometry(0.16, 0.12, 0.08)), 0xdc2626, 0, 0, 0.04); }
  else if (id === 'material') mk(geo('mat', () => new T3.BoxGeometry(0.05, 0.05, 0.4)), 0x9a6b3a, 0, 0, 0.1);
  else if (id === 'reparo') mk(geo('chave', () => new T3.BoxGeometry(0.025, 0.025, 0.25)), 0x9ca3af, 0, 0, 0.08);
  else if (id === 'colete' || id === 'capacete') mk(geo('eqm', () => new T3.BoxGeometry(0.15, 0.12, 0.05)), 0x44503c);
  else if (id) mk(geo('cxm', () => new T3.BoxGeometry(0.08, 0.06, 0.1)), 0xa16207);
  g.userData.ponta = 0.1;
  return g;
};

// ---------------- bonecos ----------------
const PELES = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0x6b4226, 0xffdbac, 0xb07a4f];
const CABELOS = [0x1c1410, 0x3b2314, 0x5a3a1e, 0x0f0f0f, 0x7a5a32, 0x241a12];
const CALCAS = ['#27344a', '#1d2430', '#3d3a33', '#2a2a2a', '#4a5a3a', '#30302a'];
const JAQ = [['#1e4f9c', '#245bb3', '#173e7a', '#2b5f9e'], ['#a12a24', '#8f2420', '#b8352c', '#7d1f1c']];
const TENIS = [0x161616, 0xe5e5e5, 0x3a2a1a, 0x23272d];
// tronco feito por torno (sem quinas)
function perfilTorso(esc = 1) {
  const p = [[0.0, 0], [0.135, 0.0], [0.15, 0.06], [0.155, 0.16], [0.17, 0.27], [0.195, 0.37], [0.205, 0.43], [0.19, 0.48], [0.14, 0.515], [0.07, 0.535], [0.0, 0.54]];
  return new T3.LatheGeometry(p.map(([r, y]) => new T3.Vector2(r * esc, y)), 22);
}
Object.assign(M3, { texTecido, perfilTorso });
M3.criarBoneco = function (id, team, cls) {
  const r = rng(id * 7919 + 17), pick = a => a[Math.floor(r() * a.length) % a.length];
  const pele = pick(PELES), cabeloC = pick(CABELOS);
  const mPele = mat('pele' + pele, { color: pele, roughness: 0.58 });
  const jaqC = pick(JAQ[team]), calC = pick(CALCAS);
  const mJaq = mat('jaq' + jaqC, { map: texTecido(jaqC), roughness: 0.82 });
  const mCal = mat('cal' + calC, { map: texTecido(calC, true), roughness: 0.9 });
  const mCam = mat('cam' + team, { color: team ? 0x2b1414 : 0x141c2b, roughness: 0.9 });
  const mSap = mat('tenis' + pick(TENIS), { color: pick(TENIS), roughness: 0.55 });
  const mSola = mat('sola', { color: 0xdedede, roughness: 0.8 });
  const mCab = mat('cab' + cabeloC, { color: cabeloC, roughness: 0.95 });
  const barba = r() < 0.35;
  const mRosto = cls === 'assaltante' ? mat('balaclava', { color: 0x141414, roughness: 0.95 }) : mat('rosto' + pele + (barba ? 'b' : ''), { map: texRosto(pele, barba), roughness: 0.6 });
  const raiz = new T3.Group(), corpo = new T3.Group(); corpo.rotation.order = 'YXZ'; raiz.add(corpo);
  const quadril = new T3.Group(); quadril.position.y = 0.95; corpo.add(quadril);
  const tronco = new T3.Group(); tronco.position.y = 0.06; quadril.add(tronco);
  const m = (g, mt, pai, x, y, z, sx = 1, sy = 1, sz = 1) => { const o = new T3.Mesh(g, mt); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = true; o.receiveShadow = false; pai.add(o); return o; };
  // quadril e tronco
  m(geo('pelvis', () => new T3.SphereGeometry(0.16, 18, 12)), mCal, quadril, 0, 0.02, 0, 1.05, 0.62, 0.72);
  m(geo('cinto', () => new T3.TorusGeometry(0.15, 0.018, 6, 22)), mat('cinto', { color: 0x1a1410, roughness: 0.5 }), quadril, 0, 0.08, 0, 1, 0.72, 1).rotation.x = Math.PI / 2;
  const torso = m(geo('torso', () => perfilTorso()), mJaq, tronco, 0, 0, 0, 1, 1, 0.68);
  m(geo('gola', () => new T3.TorusGeometry(0.07, 0.025, 8, 18)), mCam, tronco, 0, 0.52, 0.0, 1, 1, 0.9).rotation.x = Math.PI / 2;
  // zíper/detalhe da jaqueta
  m(geo('ziper', () => new T3.BoxGeometry(0.008, 0.42, 0.006)), mat('ziper', { color: 0x9ca3af, metalness: 0.8, roughness: 0.3 }), tronco, 0, 0.27, 0.137);
  const colete = m(geo('colete', () => perfilTorso(1.09)), mat('coleteTatico', { map: texTecido('#3f4a3a'), roughness: 0.85 }), tronco, 0, 0.1, 0, 1, 0.8, 0.72); colete.visible = false;
  m(geo('pesc', () => new T3.CylinderGeometry(0.048, 0.055, 0.13, 12)), mPele, tronco, 0, 0.58, 0.005);
  // cabeça
  const cabeca = new T3.Group(); cabeca.position.y = 0.72; tronco.add(cabeca);
  m(geo('cabeca', () => new T3.SphereGeometry(0.115, 28, 20)), mRosto, cabeca, 0, 0, 0, 0.88, 1.06, 0.98);
  m(geo('queixo', () => new T3.SphereGeometry(0.07, 14, 10)), mRosto, cabeca, 0, -0.065, 0.035, 1.05, 0.7, 0.9);
  const nariz = m(geo('nariz', () => new T3.CapsuleGeometry(0.014, 0.03, 3, 8)), mRosto, cabeca, 0, -0.012, 0.11); nariz.rotation.x = 0.35;
  for (const s of [-1, 1]) m(geo('orelha', () => new T3.SphereGeometry(0.026, 8, 8)), mRosto, cabeca, 0.1 * s, 0, 0, 0.45, 1, 0.8);
  const penteado = Math.floor(r() * 3);
  if (cls !== 'assaltante') {
    if (penteado === 0) m(geo('cabeloCurto', () => new T3.SphereGeometry(0.121, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.5)), mCab, cabeca, 0, 0.012, -0.008, 0.92, 1.1, 1.03);
    else if (penteado === 1) { m(geo('cabeloAlto', () => new T3.SphereGeometry(0.124, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.55)), mCab, cabeca, 0, 0.022, -0.012, 0.95, 1.22, 1.05); }
    else m(geo('cabeloRaspado', () => new T3.SphereGeometry(0.118, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.47)), mat('rasp' + cabeloC, { color: cabeloC, roughness: 1, transparent: true, opacity: 0.85 }), cabeca, 0, 0.008, -0.004, 0.9, 1.07, 1.0);
  } else m(geo('fendaOlho', () => new T3.BoxGeometry(0.12, 0.03, 0.02)), mPele, cabeca, 0, 0.022, 0.101);
  const extras = new T3.Group(); cabeca.add(extras);
  if (cls === 'atirador') {
    const mb = mat('bone' + team, { color: team ? 0x3b0d0d : 0x0d1a3b, roughness: 0.8 });
    m(geo('bone', () => new T3.SphereGeometry(0.127, 22, 10, 0, Math.PI * 2, 0, Math.PI * 0.47)), mb, extras, 0, 0.028, -0.004, 0.93, 1, 1.04);
    m(geo('aba', () => new T3.CylinderGeometry(0.085, 0.085, 0.012, 20, 1, false, -Math.PI / 2, Math.PI)), mb, extras, 0, 0.05, 0.085, 1, 1, 0.9).rotation.x = 0.12;
  }
  if (cls === 'engenheiro') {
    m(geo('capaceteObra', () => new T3.SphereGeometry(0.135, 22, 10, 0, Math.PI * 2, 0, Math.PI * 0.5)), mat('capObra', { color: 0xf5c518, roughness: 0.3 }), extras, 0, 0.035, 0, 1, 0.95, 1.06);
    m(geo('abaObra', () => new T3.CylinderGeometry(0.15, 0.15, 0.012, 24)), mat('capObra', {}), extras, 0, 0.038, 0.01, 1, 1, 1.05);
    const ref = m(geo('coleteRef', () => perfilTorso(1.07)), mat('refletivo', { color: 0xff7a1a, roughness: 0.5, emissive: 0x552200, emissiveIntensity: 0.4 }), tronco, 0, 0.12, 0, 1, 0.72, 0.71);
    m(geo('faixaRef', () => new T3.TorusGeometry(0.18, 0.012, 6, 22)), mat('faixaPrata', { color: 0xdddddd, metalness: 0.6, roughness: 0.25, emissive: 0x333333 }), tronco, 0, 0.26, 0, 1, 0.71, 1).rotation.x = Math.PI / 2;
    ref.userData.classe = 1;
  }
  if (cls === 'medico') {
    const mBranco = mat('mochilaBranca', { color: 0xeeeeee, roughness: 0.6 });
    m(geo('mochila', () => new T3.CapsuleGeometry(0.12, 0.16, 4, 10)), mBranco, tronco, 0, 0.32, -0.15, 1.15, 1, 0.55);
    const mCruz = mat('cruz', { color: 0xdc2626, roughness: 0.5 });
    m(geo('cruzV', () => new T3.BoxGeometry(0.045, 0.14, 0.01)), mCruz, tronco, 0, 0.34, -0.222); m(geo('cruzH', () => new T3.BoxGeometry(0.14, 0.045, 0.01)), mCruz, tronco, 0, 0.34, -0.222);
  }
  // capacete militar (quando o jogador tem capacete)
  const capMil = m(geo('capMil', () => new T3.SphereGeometry(0.138, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.55)), mat('capMil', { color: 0x44503c, roughness: 0.7 }), cabeca, 0, 0.03, -0.005, 0.98, 0.95, 1.06);
  capMil.visible = false;
  const saco = m(geo('saco', () => new T3.SphereGeometry(0.17, 16, 12)), mat('saco', { color: 0x7a5a2a, roughness: 0.95 }), tronco, 0, 0.3, -0.24, 1.1, 1.2, 0.8);
  saco.visible = false;
  // braços
  const braco = lado => {
    const ombro = new T3.Group(); ombro.position.set(0.2 * lado, 0.47, 0); ombro.rotation.order = 'YXZ'; tronco.add(ombro);
    m(geo('ombro', () => new T3.SphereGeometry(0.07, 14, 10)), mJaq, ombro, 0, 0, 0);
    m(geo('braco', () => new T3.CapsuleGeometry(0.055, 0.2, 6, 12)), mJaq, ombro, 0, -0.14, 0);
    const cot = new T3.Group(); cot.position.y = -0.28; ombro.add(cot);
    m(geo('cotovelo', () => new T3.SphereGeometry(0.05, 10, 8)), mJaq, cot, 0, 0, 0);
    m(geo('antebraco', () => new T3.CapsuleGeometry(0.046, 0.17, 6, 12)), mJaq, cot, 0, -0.11, 0);
    m(geo('punho', () => new T3.CylinderGeometry(0.038, 0.04, 0.04, 10)), mPele, cot, 0, -0.225, 0);
    const mao = new T3.Group(); mao.position.y = -0.27; cot.add(mao);
    m(geo('palma', () => new T3.SphereGeometry(0.042, 12, 10)), mPele, mao, 0, 0, 0, 0.75, 1.05, 0.95);
    m(geo('dedos', () => new T3.CapsuleGeometry(0.02, 0.035, 3, 8)), mPele, mao, 0, -0.045, 0.012, 1.7, 1, 0.9);
    m(geo('polegar', () => new T3.CapsuleGeometry(0.014, 0.03, 3, 8)), mPele, mao, -0.03 * lado, -0.01, 0.03).rotation.z = 0.6 * lado;
    return { ombro, cot, mao };
  };
  const perna = lado => {
    const coxa = new T3.Group(); coxa.position.set(0.092 * lado, -0.01, 0); quadril.add(coxa);
    m(geo('coxa', () => new T3.CapsuleGeometry(0.078, 0.3, 6, 12)), mCal, coxa, 0, -0.21, 0);
    const joelho = new T3.Group(); joelho.position.y = -0.43; coxa.add(joelho);
    m(geo('joelho', () => new T3.SphereGeometry(0.066, 10, 8)), mCal, joelho, 0, 0, 0);
    m(geo('canela', () => new T3.CapsuleGeometry(0.062, 0.31, 6, 12)), mCal, joelho, 0, -0.2, 0);
    const pe = new T3.Group(); pe.position.y = -0.43; joelho.add(pe);
    const ten = m(geo('tenis', () => new T3.CapsuleGeometry(0.052, 0.15, 4, 12)), mSap, pe, 0, -0.025, 0.05); ten.rotation.x = Math.PI / 2; ten.scale.set(1.05, 1, 0.8);
    const sol = m(geo('sola', () => new T3.BoxGeometry(0.1, 0.02, 0.25)), mSola, pe, 0, -0.06, 0.05);
    return { coxa, joelho, pe };
  };
  const bD = braco(-1), bE = braco(1), pD = perna(-1), pE = perna(1);
  const hit = new T3.Mesh(geo('hit', () => new T3.CylinderGeometry(0.45, 0.45, 1.85, 8)), new T3.MeshBasicMaterial({ visible: false }));
  hit.position.y = 0.92; raiz.add(hit);
  return { raiz, corpo, quadril, tronco, cabeca, extras, colete, capMil, bD, bE, pD, pE, saco, hit, item: null, itemK: '', fase: 0, mira: 0, giro: 0, queda: 0, agach: 0, ar: 0, x: 0, z: 0, vx: 0, vz: 0, ultTiro: -9, team, cls, passo: 0, sentado: 0, recarga: 0 };
};
M3.trocarItem = function (b, k) {
  if (b.itemK === k) return;
  if (b.item) b.bD.mao.remove(b.item);
  b.item = k ? M3.criarItemMao(k) : null; b.itemK = k;
  if (b.item) { b.item.rotation.x = Math.PI / 2; b.item.position.set(0, -0.03, 0.02); b.bD.mao.add(b.item); }
};
const lerp = (a, b, t) => a + (b - a) * t;
// p: {x,y,z,ang,pitch,vivo,fl,item,cash,carro}; cabeçaVisivel=false em 1ª pessoa
M3.animarBoneco = function (b, p, dt, agora, ehEu, alturaChao) {
  const x = p.x * S.ESC, z = p.y * S.ESC, y = (p.z || 0) * S.ESC + (alturaChao || 0) + (J.altM ? J.altM(p.x, p.y) : 0);
  if (b.x === 0 && b.z === 0) { b.x = x; b.z = z; }
  const vx = (x - b.x) / Math.max(dt, 1e-3), vz = (z - b.z) / Math.max(dt, 1e-3);
  b.vx = lerp(b.vx, vx, Math.min(1, dt * 12)); b.vz = lerp(b.vz, vz, Math.min(1, dt * 12));
  b.x = x; b.z = z;
  b.raiz.position.set(x, y, z);
  const fl = p.fl || 0, agach = fl & 1, correndo = fl & 2, ads = fl & 4, recarregando = fl & 8, curando = fl & 16, noChao = fl & 32 || !p.z;
  b.capMil.visible = !!(fl & 64); b.extras.visible = !(fl & 64);
  b.colete.visible = p.colete > 0;
  const sentado = !!p.carro;
  const naAgua = !sentado && p.vivo && J.mapa && S.naAgua(J.mapa, p.x, p.y);
  b.sentado = lerp(b.sentado, sentado ? 1 : 0, Math.min(1, dt * 10));
  b.nadando = lerp(b.nadando || 0, naAgua ? 1 : 0, Math.min(1, dt * 8));
  // afunda no banco para o boneco não ficar pra fora do teto/janela
  if (b.sentado > 0.01 && !b._bancoCarro) b.raiz.position.y -= b.sentado * 0.55;
  if (b.nadando > 0.01) b.raiz.position.y -= b.nadando * 0.5;
  const vel = sentado ? 0 : Math.hypot(b.vx, b.vz), amp = Math.min(1.25, vel / 5);
  const kN = b.nadando || 0;
  const angVel = vel > 0.45 ? Math.atan2(b.vz, b.vx) : p.ang;
  if (b.angCorpo == null) b.angCorpo = p.ang;
  const comArmaLook = !!S.ARMAS[p.item];
  const localAtira = ehEu && !!(window.G3 && G3.atirando) && comArmaLook;
  const mirandoLook = comArmaLook && (ads || localAtira || agora - b.ultTiro < 1.35);
  // com arma o corpo inteiro segue a mira (sem torcer peito vs perna) — nunca a direção do strafe
  let alvoHips = p.ang, taxaH = 10;
  if (mirandoLook || (comArmaLook && !correndo)) {
    alvoHips = p.ang;
    let g = p.ang - b.angCorpo; while (g > Math.PI) g -= Math.PI * 2; while (g < -Math.PI) g += Math.PI * 2;
    if (mirandoLook && Math.abs(g) > 0.25) { b.angCorpo = alvoHips; g = 0; }
    taxaH = mirandoLook ? (Math.abs(g) > 0.12 ? 36 : 24) : 16;
  } else if (!sentado && p.vivo && vel > 0.55) alvoHips = angVel;
  let dh = alvoHips - b.angCorpo; while (dh > Math.PI) dh -= Math.PI * 2; while (dh < -Math.PI) dh += Math.PI * 2;
  b.angCorpo += dh * Math.min(1, dt * taxaH);
  const yaw = Math.PI / 2 - b.angCorpo;
  const fw = b.vx * Math.cos(b.angCorpo) + b.vz * Math.sin(b.angCorpo), st = -b.vx * Math.sin(b.angCorpo) + b.vz * Math.cos(b.angCorpo);
  let giro = vel > 0.6 ? Math.atan2(st, Math.abs(fw)) * 0.6 : 0; giro = Math.max(-0.75, Math.min(0.75, giro));
  b.giro = lerp(b.giro, giro, Math.min(1, dt * 8));
  b.agach = lerp(b.agach, agach ? 1 : 0, Math.min(1, dt * 10));
  b.ar = lerp(b.ar, noChao ? 0 : 1, Math.min(1, dt * 12));
  b.corpo.rotation.y = yaw;
  b.quadril.rotation.y = -b.giro;
  b.aimYaw = lerp(b.aimYaw || 0, 0, Math.min(1, dt * 12));
  b.tronco.rotation.y = b.giro;
  b.fase += naAgua
    ? dt * (2.8 + Math.min(4, vel * 0.9))
    : (fw >= -0.3 ? 1 : -1) * vel * dt * (Math.PI * 2 / (correndo ? 1.9 : 1.45));
  const s = Math.sin(b.fase), c = Math.cos(b.fase), A = amp * (1 - b.ar);
  const kAg = b.agach, kS = b.sentado;
  // pernas (na água: pernada de nado crawl)
  const passoC = correndo ? 0.85 : 0.62;
  const swimAmp = kN * (0.55 + Math.min(0.7, vel / 4));
  b.pD.coxa.rotation.x = s * passoC * A * (1 - kN) - kAg * 1.15 - b.ar * 0.6 - kS * 1.5 + s * swimAmp * 0.9 - kN * 0.35;
  b.pE.coxa.rotation.x = -s * passoC * A * (1 - kN) - kAg * 0.6 - b.ar * 0.25 - kS * 1.5 - s * swimAmp * 0.9 - kN * 0.35;
  b.pD.joelho.rotation.x = Math.max(0, -c) * 1.2 * A * (1 - kN) + 0.05 + kAg * 1.85 + b.ar * 1.1 + kS * 1.5 + kN * 0.6;
  b.pE.joelho.rotation.x = Math.max(0, c) * 1.2 * A * (1 - kN) + 0.05 + kAg * 1.0 + b.ar * 0.5 + kS * 1.5 + kN * 0.6;
  b.pD.pe.rotation.x = -kAg * 0.6; b.pE.pe.rotation.x = kAg * 0.35;
  b.quadril.position.y = 0.95 - 0.035 * A + Math.abs(c) * 0.05 * A - kAg * 0.36 - kS * 0.42 - kN * 0.2;
  const pitch = p.pitch || 0;
  const pitchAlvo = comArmaLook && !naAgua ? Math.max(-1.05, Math.min(1.15, pitch)) : 0;
  const pTaxa = mirandoLook ? (ehEu ? 42 : 28) : 12;
  b.aimPitch = lerp(b.aimPitch || 0, pitchAlvo, Math.min(1, dt * pTaxa));
  if (mirandoLook && Math.abs(pitchAlvo - b.aimPitch) > 0.3) b.aimPitch = pitchAlvo;
  // tronco ~55% do pitch; cabeça e braços completam (alinharMira pode corrigir no mesmo quadro)
  b.tronco.rotation.x = (correndo ? 0.22 : 0.06) * A * (1 - kN) + kAg * 0.25 - kS * 0.15 + b.aimPitch * 0.55 + kN * 1.15;
  if (ehEu && A > 0.3 && noChao && !naAgua) { const passo = Math.floor(b.fase / Math.PI); if (passo !== b.passo) { b.passo = passo; J.som('passo', agach ? 0.15 : correndo ? 0.5 : 0.35); } }
  // braços: mira quando atira, mira com o botão direito, ou corre de arma baixa; na água = braçada
  const comArma = comArmaLook && !naAgua;
  const atirando = agora - b.ultTiro < 1.55 || ads || mirandoLook;
  const alvoMira = comArma && !correndo ? (atirando || mirandoLook ? 1 : 0.55) : 0;
  b.mira = lerp(b.mira, alvoMira, Math.min(1, dt * (mirandoLook ? 16 : 10)));
  b.recarga = lerp(b.recarga, recarregando && !naAgua ? 1 : 0, Math.min(1, dt * 8));
  const pu = -b.aimPitch * Math.max(b.mira, 0.45) * 1.05, pistola = (S.ARMAS[p.item] || {}).cat === 'pistola';
  const balanco = comArma ? 0 : s * 0.5 * A * (1 - kN);
  const bracoNado = kN * (1.1 + s * swimAmp * 0.85);
  // coice procedural (escopeta sobe / MG treme) — usa perfil de S.PERFIS_RECOIL_ARMA se houver
  if ((b.kickY || b.kickX || b.armShake || b.kickZ) && p.vivo) {
    const rec = b.kickRecup || 1;
    const k = (b.kickStiff || 90) * rec, d = (b.kickDamp || 14) * Math.sqrt(rec);
    b.kickVX = (b.kickVX || 0) + (-k * (b.kickX || 0) - d * (b.kickVX || 0)) * dt;
    b.kickVY = (b.kickVY || 0) + (-k * (b.kickY || 0) - d * (b.kickVY || 0)) * dt;
    b.kickVZ = (b.kickVZ || 0) + (-k * 0.65 * (b.kickZ || 0) - d * (b.kickVZ || 0)) * dt;
    b.kickX = (b.kickX || 0) + b.kickVX * dt; b.kickY = (b.kickY || 0) + b.kickVY * dt;
    b.kickZ = (b.kickZ || 0) + b.kickVZ * dt;
    b.armShake = Math.max(0, (b.armShake || 0) - dt * (b.kickShakeDecay || 2.4) * rec);
    if (b.kickTremor > 0.05 && agora - (b.ultTiro || -9) < 0.14) {
      const t = agora, amp = b.kickTremor;
      b.kickX += Math.sin(t * 37) * amp * 0.01; b.kickY += Math.cos(t * 29) * amp * 0.007;
    } else if (b.kickTremor) b.kickTremor = Math.max(0, b.kickTremor - dt * 2.2);
  }
  if (b.item && M3.atualizarRecoilArma) M3.atualizarRecoilArma(b.item, dt, b.kickPerfil);
  const tKick = performance.now() * 0.001, sh = b.armShake || 0;
  const f1 = b.kickCat === 'metralhadora' ? 28 : b.kickCat === 'smg' ? 55 : 48;
  const f2 = b.kickCat === 'metralhadora' ? 21 : b.kickCat === 'smg' ? 71 : 61;
  const kx = (b.kickX || 0) + sh * Math.sin(tKick * f1) * 0.12, ky = (b.kickY || 0) + sh * Math.cos(tKick * f2) * 0.09;
  b.bD.ombro.rotation.set(lerp(-0.12 + balanco, -1.5, b.mira) + pu + b.recarga * 0.3 - kS * 0.6 - ky * 0.32 - bracoNado, comArma ? (pistola ? 0.28 : 0.12) * b.mira + b.aimYaw * 0.15 + kx * 0.12 : 0, comArma ? kx * 0.1 : -0.08);
  b.bD.cot.rotation.x = lerp(comArma ? -0.7 : -0.25, -0.08, b.mira) - (correndo && comArma ? 0.5 : 0) - ky * 0.12 - kN * 0.4;
  b.bE.ombro.rotation.set(lerp(-0.12 - balanco, -1.35, b.mira) + pu + b.recarga * 0.6 - (curando ? 0.9 : 0) - kS * 0.6 - ky * 0.12 - kN * (1.1 - s * swimAmp * 0.85), comArma ? (pistola ? -0.5 : -0.72) * b.mira + b.aimYaw * 0.15 : 0, comArma ? 0 : 0.08);
  b.bE.cot.rotation.x = lerp(comArma ? -0.9 : -0.25, pistola ? -0.15 : -0.55, b.mira) - b.recarga * 0.7 - (curando ? 1.2 : 0) - kN * 0.4;
  b.cabeca.rotation.x = -Math.max(-0.75, Math.min(0.75, b.aimPitch * 0.78));
  b.cabeca.rotation.y = b.aimYaw * 0.45;
  M3.trocarItem(b, p.item || '');
  if (b.item) b.item.visible = !curando;
  b.saco.visible = p.cash >= 250; if (b.saco.visible) { const k = 0.55 + Math.min(0.8, p.cash / 1500); b.saco.scale.set(1.1 * k, 1.2 * k, 0.8 * k); }
  b.queda = p.vivo ? 0 : Math.min(1, b.queda + dt * 2.4);
  const q = b.queda * b.queda * (3 - 2 * b.queda);
  b.corpo.rotation.x = -1.45 * q + kN * 0.2; b.corpo.position.y = 0.12 * q;
};

// ---------------- braços em 1ª pessoa ----------------
M3.criarViewmodel = function (team) {
  const g = new T3.Group();
  const mJ = mat('vmJaq' + team, { map: texTecido(JAQ[team][0]), roughness: 0.8 }), mP = mat('vmPele', { color: 0xd9a06a, roughness: 0.6 });
  const mao = (lado) => {
    const a = new T3.Group();
    const ant = new T3.Mesh(geo('vmAnt', () => new T3.CapsuleGeometry(0.045, 0.32, 6, 12)), mJ); ant.rotation.x = Math.PI / 2; ant.position.z = 0.18; a.add(ant);
    const m = new T3.Mesh(geo('vmMao', () => new T3.SphereGeometry(0.045, 12, 10)), mP); m.scale.set(0.85, 0.8, 1.2); m.position.z = -0.02; a.add(m);
    g.add(a); return a;
  };
  const dir = mao(1), esq = mao(-1);
  const armaG = new T3.Group(); g.add(armaG);
  g.traverse(o => { if (o.isMesh) { o.castShadow = false; o.renderOrder = 10; } });
  return { g, dir, esq, armaG, k: null, item: null, bob: 0, recuo: 0, troca: 0 };
};
M3.vmItem = function (vm, k) {
  if (vm.k === k) return;
  vm.k = k; vm.troca = 1;
  if (vm.item) vm.armaG.remove(vm.item);
  vm.item = k ? M3.criarItemMao(k) : null;
  if (vm.item) { vm.item.traverse(o => { if (o.isMesh) { o.castShadow = false; o.material = o.material.clone(); o.material.depthTest = true; } }); const sk = J.perfil && J.perfil.visual && J.perfil.visual.armaSkin; if (sk && S.ARMAS[k] && M3.pintarArma) M3.pintarArma(vm.item, sk); vm.armaG.add(vm.item); }
};

// ---------------- carros (Quaternius Ultimate Cars CC0 + Kenney van/LOD + Car Concept) ----------------
const carrosBase = {};
let carregando = null;
function prepararCarroQuaternius(cena) {
  const raiz = new T3.Group(); raiz.add(cena); raiz.updateMatrixWorld(true);
  const b0 = new T3.Box3().setFromObject(raiz), s0 = new T3.Vector3(); b0.getSize(s0);
  if (s0.x > s0.z) cena.rotation.y = Math.PI / 2;
  raiz.updateMatrixWorld(true);
  // rodas Quaternius: FrontLeft / FrontRight / BackWheels → nomes que o jogo já gira
  const achar = (re) => { let hit = null; cena.traverse(o => { if (!hit && re.test(o.name)) hit = o; }); return hit; };
  const map = [
    [achar(/FrontLeftWheel/i), 'wheel-front-left'],
    [achar(/FrontRightWheel/i), 'wheel-front-right'],
    [achar(/BackWheels/i), 'wheel-back-left'],
  ];
  for (const [node, nome] of map) {
    if (!node || !node.parent) continue;
    raiz.updateMatrixWorld(true);
    const c = new T3.Vector3(); new T3.Box3().setFromObject(node).getCenter(c);
    const eixo = new T3.Group(); eixo.position.copy(c); eixo.rotation.order = 'YXZ'; eixo.name = nome;
    raiz.add(eixo); eixo.updateMatrixWorld(true); eixo.attach(node);
  }
  raiz.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return raiz;
}
M3.carregarCarros = function () {
  if (carregando) return carregando;
  const loader = new T3.GLTFLoader();
  // Quaternius (desenhados) como padrão; Kenney fica de LOD/fallback (van não tem no pack Quaternius)
  const q = [
    ['sedan', 'modelos/cars/quaternius/sedan.glb'],
    ['suv', 'modelos/cars/quaternius/suv.glb'],
    ['police', 'modelos/cars/quaternius/police.glb'],
    ['esportivo', 'modelos/cars/quaternius/sports.glb'],
  ];
  const kenney = [
    ['van', 'modelos/cars/van.glb'],
    ['_sedanLeve', 'modelos/cars/kenney/sedan.glb'],
    ['_suvLeve', 'modelos/cars/kenney/suv.glb'],
    ['_policeLeve', 'modelos/cars/kenney/police.glb'],
    ['_esportivoLeve', 'modelos/cars/kenney/sedan-sports.glb'],
  ];
  // todos no mesmo padrão Quaternius/Kenney (a Ferrari/CarConcept real fica de fora por enquanto)
  const lista = q.map(([n, path]) => loader.loadAsync(path).then(g => {
    carrosBase[n] = prepararCarroQuaternius(g.scene);
  }).catch(() => {})).concat(kenney.map(([n, path]) => loader.loadAsync(path).then(g => {
    if (n === 'van') carrosBase.van = g.scene;
    else if (n === '_esportivoLeve') { carrosBase._esportivoLeve = g.scene; }
    else carrosBase[n] = g.scene;
  }).catch(() => {})));
  carregando = Promise.all(lista);
  return carregando;
};
// deixa o carro de verdade leve: tira motor e pedais, troca o vidro "de laboratório" por um vidro simples
// e junta as peças paradas por material (de ~100 peças para ~25)
function prepararCarroReal(cena) {
  const raiz = new T3.Group(); raiz.add(cena); raiz.updateMatrixWorld(true);
  const b = new T3.Box3().setFromObject(raiz), s = new T3.Vector3(); b.getSize(s);
  if (s.x > s.z) cena.rotation.y = Math.PI / 2;
  raiz.updateMatrixWorld(true);
  // frente para +z (onde estão os faróis)
  let farol = null; cena.traverse(o => { if (/Headlight/i.test(o.name) && !farol) farol = o; });
  const c0 = new T3.Vector3(); new T3.Box3().setFromObject(raiz).getCenter(c0);
  if (farol) { const p = new T3.Vector3(); new T3.Box3().setFromObject(farol).getCenter(p); if (p.z < c0.z) cena.rotation.y += Math.PI; }
  raiz.updateMatrixWorld(true);
  const vidro = new T3.MeshStandardMaterial({ color: 0x0a1118, roughness: 0.04, metalness: 0.9, transparent: true, opacity: 0.86, envMapIntensity: 2 }); // vidro escuro (o interior saiu)
  const rodas = [], tirar = [], porMat = new Map();
  cena.traverse(o => { if (/^Wheel(Front|Rear)[LR]$/.test(o.name)) rodas.push(o); });
  const naRoda = o => { for (let p = o; p; p = p.parent) if (rodas.includes(p)) return true; return false; };
  cena.traverse(o => {
    if (!o.isMesh) return;
    // fora: tudo que não aparece por fora (motor, interior, freios, discos, palhetas, placa): ~40% dos triângulos do carro
    if (/Engine|Pedal|Underside|Cage|Interior|Brake|Disc|License|Wiper|Gasket|Steering|Floormat|Dashboard|Seat/i.test(o.name)) { tirar.push(o); return; }
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach((m, i) => { if (m.transmission > 0 || /Glass|Window/i.test(m.name)) { if (Array.isArray(o.material)) o.material[i] = vidro; else o.material = vidro; } else if (m.isMeshPhysicalMaterial) { m.iridescence = 0; m.sheen = 0; } });
    o.castShadow = !naRoda(o); o.receiveShadow = true; // roda não precisa projetar sombra (a carroceria já faz)
    if (naRoda(o) || Array.isArray(o.material)) return;
    const k = o.material.uuid + '|' + Object.keys(o.geometry.attributes).sort().join(',') + (o.geometry.index ? 'i' : '');
    if (!porMat.has(k)) porMat.set(k, []); porMat.get(k).push(o);
  });
  for (const o of tirar) o.parent && o.parent.remove(o);
  const fixo = new T3.Group();
  for (const lista of porMat.values()) {
    try {
      const geos = lista.map(o => { const g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld); for (const nome of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'tangent'].includes(nome)) g.deleteAttribute(nome); return g; });
      const geo = geos.length === 1 ? geos[0] : T3.BufferGeometryUtils.mergeGeometries(geos, false);
      if (!geo) continue;
      const m = new T3.Mesh(geo, lista[0].material); m.castShadow = true; m.receiveShadow = true; m.name = 'fixo'; fixo.add(m);
      for (const o of lista) o.parent && o.parent.remove(o);
    } catch (e) { /* fica como estava */ }
  }
  raiz.add(fixo);
  // rodas: viram filhas diretas, com nomes no padrão que o jogo já sabe girar
  // cada roda ganha um eixo alinhado com o carro (gira em x, esterça em y)
  for (const r of rodas) {
    raiz.updateMatrixWorld(true);
    const c = new T3.Vector3(); new T3.Box3().setFromObject(r).getCenter(c);
    const eixo = new T3.Group(); eixo.position.copy(c); eixo.rotation.order = 'YXZ'; raiz.add(eixo); eixo.updateMatrixWorld(true); eixo.attach(r);
    eixo.name = r.name.replace(/^Wheel(Front|Rear)([LR])$/, (_, a, l) => `wheel-${a === 'Front' ? 'front' : 'back'}-${l === 'L' ? 'left' : 'right'}`);
  }
  return raiz;
}
M3.temCarroReal = tipo => !!(carrosBase[tipo] && carrosBase[tipo].userData.real);
M3.criarCarro = function (tipo) {
  const base = carrosBase[tipo] || carrosBase.sedan;
  const raiz = new T3.Group(), corpo = new T3.Group(); raiz.add(corpo);
  const rodas = [];
  if (base) {
    const o = base.clone(true);
    const b = new T3.Box3().setFromObject(o), sz = new T3.Vector3(); b.getSize(sz);
    // Quaternius/Kenney: comprimento no eixo Z; se vier de lado, gira
    if (sz.x > sz.z * 1.15) o.rotation.y += Math.PI / 2;
    o.updateMatrixWorld(true);
    b.setFromObject(o); b.getSize(sz);
    const k = 4.3 / Math.max(0.01, sz.z); o.scale.setScalar(k);
    b.setFromObject(o); o.position.y = -b.min.y; o.position.x = -(b.min.x + b.max.x) / 2; o.position.z = -(b.min.z + b.max.z) / 2;
    o.traverse(n => {
      if (n.isMesh && base.userData.real) { n.receiveShadow = true; if (!Array.isArray(n.material) && !n.material.transparent) n.material = n.material.clone(); }
      else if (n.isMesh) {
        // pintura com verniz (reflete o céu) em vez de plástico fosco
        n.castShadow = true; n.receiveShadow = true; const m0 = n.material;
        if (m0 && !m0.userData._pintura) {
          n.material = new T3.MeshPhysicalMaterial({ map: m0.map, color: m0.color ? m0.color.clone() : 0xffffff, metalness: 0.28, roughness: 0.34, clearcoat: J.cfg && J.cfg.qualidade === 'alta' ? 0.75 : 0.15, clearcoatRoughness: 0.14, envMapIntensity: 1.7 });
          n.material.userData._pintura = true;
        }
      }
      if (/^wheel/.test(n.name)) rodas.push({ n, frente: /front/.test(n.name), ry0: n.rotation.y });
    });
    // LOD: Quaternius de perto; Kenney leve de longe
    const leveKey = { sedan: '_sedanLeve', suv: '_suvLeve', police: '_policeLeve', esportivo: '_esportivoLeve' }[tipo];
    const baixo = leveKey && carrosBase[leveKey];
    if (baixo) {
      const lod = new T3.LOD(), l = baixo.clone(true);
      const bb = new T3.Box3().setFromObject(l), s2 = new T3.Vector3(); bb.getSize(s2);
      if (s2.x > s2.z * 1.15) l.rotation.y += Math.PI / 2;
      l.updateMatrixWorld(true); bb.setFromObject(l); bb.getSize(s2);
      l.scale.setScalar(4.3 / Math.max(0.01, s2.z));
      bb.setFromObject(l); l.position.set(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
      l.traverse(n => { if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; } });
      const pl = new T3.Group(); pl.add(l);
      // troca para o modelo leve só bem longe (antes 28 m: o carro "mudava de textura" logo ali na frente).
      // Acompanha a distância de visão das configurações.
      const dLod = { curta: 50, media: 90, longa: 160 }[(window.J && J.cfg && J.cfg.distancia) || "media"] || 90;
      lod.addLevel(o, 0); lod.addLevel(pl, dLod); corpo.add(lod);
    } else corpo.add(o);
  } else {
    const c = new T3.Mesh(new T3.BoxGeometry(1.9, 1.2, 4.2), mat('carroFake', { color: 0x666666 })); c.position.y = 0.7; corpo.add(c);
  }
  // faróis e lanternas: colados na caixa real do modelo (antes eram ±0,62 / ±2,17 e
  // no polícia Quaternius ficavam voando para fora da traseira)
  const farol = new T3.MeshStandardMaterial({ color: 0xfff7e0, emissive: 0xfff2c8, emissiveIntensity: 0.2, depthWrite: false });
  const lanterna = new T3.MeshStandardMaterial({ color: 0x550000, emissive: 0xff1a1a, emissiveIntensity: 0.2, depthWrite: false, side: T3.DoubleSide });
  corpo.updateMatrixWorld(true);
  const bbL = new T3.Box3().setFromObject(corpo), szL = new T3.Vector3(), cL = new T3.Vector3();
  bbL.getSize(szL); bbL.getCenter(cL);
  const xLuz = Math.min(0.55, szL.x * 0.28), yLuz = bbL.min.y + Math.max(0.35, szL.y * 0.42);
  const zFrente = bbL.max.z - 0.04, zTras = bbL.min.z + 0.04;
  const wLant = Math.min(0.32, szL.x * 0.22), hLant = Math.min(0.12, szL.y * 0.08);
  for (const s of [-1, 1]) {
    const f = new T3.Mesh(geo('farol', () => new T3.CircleGeometry(Math.min(0.12, szL.x * 0.07), 14)), farol);
    f.position.set(s * xLuz, yLuz, zFrente); f.renderOrder = 2; corpo.add(f);
    const l = new T3.Mesh(geo('lant', () => new T3.PlaneGeometry(wLant, hLant)), lanterna);
    l.position.set(s * xLuz, yLuz + 0.02, zTras); l.rotation.y = Math.PI; l.renderOrder = 2; corpo.add(l);
  }
  const luz = { intensity: 0 }; // farol só brilha (luz de verdade em cada carro pesava demais)
  const fogo = new T3.Group(); corpo.add(fogo); fogo.visible = false;
  return { raiz, corpo, rodas, farol, lanterna, luz, giroRoda: 0, inclina: 0, x: 0, z: 0, tipo };
};
M3.animarCarro = function (c, v, dt, noite) {
  const x = v.x * S.ESC, z = v.y * S.ESC;
  // carro acompanha o morro: sobe/desce e inclina; no ar usa folga (v.z) + pitch balístico
  const ca = Math.cos(v.ang), sa = Math.sin(v.ang), H0 = J.altM(v.x, v.y), folga = (v.z || 0) * S.ESC;
  const hf = J.altM(v.x + ca * 65, v.y + sa * 65), ht = J.altM(v.x - ca * 65, v.y - sa * 65), hl = J.altM(v.x + sa * 30, v.y - ca * 30), hr = J.altM(v.x - sa * 30, v.y + ca * 30);
  c.raiz.position.set(x, Math.max(H0, (hf + ht) / 2) + folga, z); c.raiz.rotation.y = Math.PI / 2 - v.ang;
  const lim = (a, m) => Math.max(-m, Math.min(m, a));
  const pitchChao = lim(-Math.atan2(hf - ht, 3.9), 0.32);
  const noAr = (v.z || 0) > 2 || v.chao === false;
  const pitchAr = lim(Math.atan2(-(v.vz || 0) * S.ESC, Math.max(1.5, Math.abs(v.vf || 0) * S.ESC)), 0.45);
  c.corpo.rotation.x = noAr ? lerp(c.corpo.rotation.x || 0, pitchAr, Math.min(1, dt * 6)) : pitchChao;
  const vel = (v.vf || 0) * S.ESC;
  c.giroRoda += vel * dt / 0.36;
  for (const r of c.rodas) { r.n.rotation.x = c.giroRoda; if (r.frente) r.n.rotation.y = r.ry0 + (v.vira || 0) * 0.45; }
  // inclina nas curvas e ao frear
  const alvo = -(v.vira || 0) * Math.min(1, Math.abs(vel) / 15) * 0.06;
  c.inclina = lerp(c.inclina, alvo, Math.min(1, dt * 5)); c.corpo.rotation.z = c.inclina + (noAr ? 0 : lim(Math.atan2(hl - hr, 1.8), 0.22));
  c.farol.emissiveIntensity = noite ? 3 : 0.3; c.luz.intensity = noite ? 60 : 0;
  c.lanterna.emissiveIntensity = (v.freando ? 4 : noite ? 1.5 : 0.2);
  c.raiz.visible = true;
  const morto = !!v.morto;
  if (morto !== !!c.mortoVis) {
    c.mortoVis = morto;
    c.corpo.traverse(o => { if (o.isMesh && o.material && o.material.color) { if (o.userData.cor0 === undefined) o.userData.cor0 = o.material.color.getHex(); o.material.color.setHex(morto ? 0x1c1a18 : o.userData.cor0); } });
  }
};
})();
