'use strict';
// CERCO 3D: armas e itens com formato de verdade (perfis extrudados com cantos arredondados)
// e ícones da mochila gerados a partir desses modelos.
(() => {
const T3 = window.THREE, { mat, tela2d, tex, grao } = M3;
const cacheGeo = {};
// perfil lateral (x = para frente, y = para cima) extrudado na largura, com chanfro
function perfil(chave, pts, larg, bevel = 0.004) {
  if (cacheGeo[chave]) return cacheGeo[chave];
  const s = new T3.Shape(); pts.forEach(([x, y], i) => i ? s.lineTo(x, y) : s.moveTo(x, y));
  const g = new T3.ExtrudeGeometry(s, { depth: larg - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 6 });
  g.translate(0, 0, -(larg - bevel * 2) / 2); g.rotateY(-Math.PI / 2); g.computeVertexNormals();
  return (cacheGeo[chave] = g);
}
function cil(chave, r1, r2, h, seg = 14) { return cacheGeo[chave] || (cacheGeo[chave] = new T3.CylinderGeometry(r1, r2, h, seg)); }
const texMad = () => tex(tela2d(128, 128, (g, w, h) => { g.fillStyle = '#6b4423'; g.fillRect(0, 0, w, h); for (let i = 0; i < 40; i++) { g.strokeStyle = `rgba(${40 + Math.random() * 30},${20 + Math.random() * 15},8,.5)`; g.lineWidth = 1 + Math.random() * 2; g.beginPath(); const y = Math.random() * h; g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y + 4, w * 0.7, y - 4, w, y + 2); g.stroke(); } grao(g, w, h, 14); }), 2, 2);
const texMetalArma = () => tex(tela2d(64, 64, (g, w, h) => { g.fillStyle = '#2a2d32'; g.fillRect(0, 0, w, h); for (let i = 0; i < 200; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.05})`; g.fillRect(Math.random() * w, Math.random() * h, 3, 1); } grao(g, w, h, 10); }), 4, 4);
const M = {};
function mats() {
  if (M.metal) return M;
  M.metal = new T3.MeshStandardMaterial({ color: 0x2b2e33, map: texMetalArma(), roughness: 0.32, metalness: 0.85 });
  M.escuro = new T3.MeshStandardMaterial({ color: 0x15171a, roughness: 0.45, metalness: 0.7 });
  M.pol = new T3.MeshStandardMaterial({ color: 0x1a1b1e, roughness: 0.75, metalness: 0.05 });
  M.areia = new T3.MeshStandardMaterial({ color: 0x8c7a58, roughness: 0.7 });
  M.verde = new T3.MeshStandardMaterial({ color: 0x3f4d34, roughness: 0.7 });
  M.mad = new T3.MeshStandardMaterial({ map: texMad(), roughness: 0.55 });
  M.ouro = new T3.MeshStandardMaterial({ color: 0xd4a017, roughness: 0.18, metalness: 1 });
  M.ouroEsc = new T3.MeshStandardMaterial({ color: 0x8a6510, roughness: 0.3, metalness: 1 });
  M.lente = new T3.MeshStandardMaterial({ color: 0x0b2236, roughness: 0.02, metalness: 0.9, emissive: 0x0a3a6a, emissiveIntensity: 0.5 });
  M.vermelho = new T3.MeshStandardMaterial({ color: 0xc81e1e, roughness: 0.4 });
  M.branco = new T3.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.5 });
  M.latao = new T3.MeshStandardMaterial({ color: 0xc9962c, roughness: 0.25, metalness: 1 });
  M.cobre = new T3.MeshStandardMaterial({ color: 0xb8733b, roughness: 0.3, metalness: 1 });
  M.tecido = new T3.MeshStandardMaterial({ color: 0xece3cf, roughness: 0.95 });
  M.massa = new T3.MeshStandardMaterial({ color: 0xa79a72, roughness: 0.9 });
  M.fita = new T3.MeshStandardMaterial({ color: 0x3a3a3a, roughness: 0.6 });
  M.visor = new T3.MeshStandardMaterial({ color: 0x041204, emissive: 0x22ff55, emissiveIntensity: 1.6 });
  M.tabua = new T3.MeshStandardMaterial({ color: 0xb08050, map: texMad(), roughness: 0.75 });
  M.cinza = new T3.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.3, metalness: 0.9 });
  M.caixaVerde = new T3.MeshStandardMaterial({ color: 0x4a5a32, roughness: 0.55, metalness: 0.4 });
  M.colete = new T3.MeshStandardMaterial({ color: 0x3f4a34, roughness: 0.9 });
  M.capacete = new T3.MeshStandardMaterial({ color: 0x4b5640, roughness: 0.65 });
  return M;
}
function novo() { const g = new T3.Group(); g.add2 = (geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const o = new T3.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = true; g.add(o); return o; }; return g; }
const cano = (g, chave, r, comp, z0, y, m, seg) => g.add2(cil(chave, r, r, comp, seg), m, 0, y, z0 + comp / 2, Math.PI / 2);

// eixo da arma: cano para +z, punho na origem
M3.criarArma = function (id) {
  const m = mats(), g = novo(), k = (S.ARMAS[id] && S.ARMAS[id].base) || id;
  if (!M.tan) { M.tan = new T3.MeshStandardMaterial({ color: 0x9a8560, roughness: 0.65, metalness: 0.15 }); M.cromo = new T3.MeshStandardMaterial({ color: 0xc8ccd2, roughness: 0.15, metalness: 1 }); M.preto = new T3.MeshStandardMaterial({ color: 0x0f1012, roughness: 0.55, metalness: 0.3 }); }
  const corpo = id === 'dourada' ? m.ouro : id === 'sniper' ? m.verde : id === 'smgTatica' || id === 'fuzilTatico' ? M.tan : id === 'sniperPesada' || id === 'metralhadora' ? M.preto : m.metal;
  const det = id === 'dourada' ? m.ouroEsc : id === 'escopetaAuto' ? M.preto : m.pol;
  if (k === 'revolver') {
    // revólver: tambor, cano longo e cabo de madeira
    g.add2(perfil('rvFrame', [[-0.04, 0.02], [0.06, 0.02], [0.07, 0.03], [0.07, 0.07], [-0.03, 0.072], [-0.045, 0.06]], 0.03), M.cromo);
    g.add2(cil('rvTambor', 0.024, 0.024, 0.05, 12), M.cromo, 0, 0.045, 0.03, Math.PI / 2);
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; g.add2(cil('rvFuro', 0.005, 0.005, 0.052, 6), m.escuro, Math.cos(a) * 0.014, 0.045 + Math.sin(a) * 0.014, 0.03, Math.PI / 2); }
    cano(g, 'rvCano', 0.009, 0.15, 0.06, 0.058, M.cromo); g.add2(new T3.BoxGeometry(0.008, 0.012, 0.15), M.cromo, 0, 0.07, 0.135);
    g.add2(perfil('rvCabo', [[-0.035, 0.024], [0.0, 0.024], [-0.01, -0.07], [-0.03, -0.085], [-0.06, -0.075], [-0.05, 0.0]], 0.032), m.mad);
    g.add2(perfil('rvGuarda', [[0.0, 0.02], [0.035, 0.02], [0.04, -0.01], [0.005, -0.014], [0.008, -0.006], [0.032, -0.005], [0.03, 0.012]], 0.008), M.cromo);
    g.add2(new T3.BoxGeometry(0.006, 0.01, 0.008), M.cromo, 0, 0.078, 0.2);
    g.userData.ponta = 0.21; g.userData.mira = 0.078;
    g.userData.recoil = { z: 0, rx: 0, ry: 0, vz: 0, vrx: 0, vry: 0, shake: 0 };
    g.userData.recoilBase = { z: 0, rx: 0, ry: 0 };
    return g;
  }
  if (k === 'pistola') {
    g.add2(perfil('pSlide', [[-0.045, 0.024], [0.155, 0.024], [0.158, 0.03], [0.158, 0.058], [-0.04, 0.058], [-0.048, 0.05]], 0.03), m.metal);
    g.add2(perfil('pFrame', [[-0.035, 0.024], [0.13, 0.024], [0.13, 0.012], [0.04, 0.008], [0.03, -0.004], [0.012, -0.004], [0.006, 0.006], [-0.006, 0.006], [-0.012, -0.09], [-0.052, -0.093], [-0.058, -0.04], [-0.05, 0.0]], 0.028), m.pol);
    g.add2(perfil('pGuarda', [[0.005, 0.01], [0.04, 0.01], [0.045, -0.02], [0.006, -0.024], [0.008, -0.016], [0.036, -0.014], [0.033, 0.004], [0.012, 0.004]], 0.008), m.pol);
    g.add2(cil('pCano', 0.007, 0.007, 0.02), m.escuro, 0, 0.041, 0.16, Math.PI / 2);
    g.add2(new T3.BoxGeometry(0.006, 0.008, 0.008), m.escuro, 0, 0.062, 0.145); g.add2(new T3.BoxGeometry(0.016, 0.008, 0.008), m.escuro, 0, 0.062, -0.03);
    for (let i = 0; i < 5; i++) g.add2(new T3.BoxGeometry(0.031, 0.026, 0.003), m.escuro, 0, 0.041, -0.03 + i * 0.006);
  } else if (k === 'smg') {
    g.add2(perfil('sRec', [[-0.08, 0.02], [0.2, 0.02], [0.21, 0.035], [0.21, 0.075], [-0.07, 0.075], [-0.085, 0.06]], 0.045), corpo);
    g.add2(perfil('sGrip', [[-0.03, 0.022], [0.02, 0.022], [0.008, -0.08], [-0.035, -0.085], [-0.048, -0.02]], 0.032), det);
    g.add2(perfil('sMag', [[0.06, 0.022], [0.09, 0.022], [0.1, -0.13], [0.07, -0.135]], 0.028), det);
    g.add2(perfil('sGuarda', [[0.0, 0.02], [0.045, 0.02], [0.05, -0.012], [0.008, -0.016], [0.01, -0.008], [0.04, -0.006], [0.038, 0.012]], 0.008), det);
    cano(g, 'sCano', 0.012, 0.11, 0.21, 0.05, m.escuro); cano(g, 'sSup', 0.019, 0.07, 0.3, 0.05, m.escuro);
    g.add2(new T3.BoxGeometry(0.012, 0.03, 0.2), m.escuro, 0, 0.04, -0.17); g.add2(new T3.BoxGeometry(0.04, 0.06, 0.016), det, 0, 0.035, -0.27);
    g.add2(new T3.BoxGeometry(0.03, 0.022, 0.06), m.escuro, 0, 0.088, 0.06); g.add2(new T3.BoxGeometry(0.022, 0.016, 0.004), m.lente, 0, 0.09, 0.091);
  } else if (k === 'escopeta') {
    g.add2(perfil('eRec', [[-0.06, 0.02], [0.18, 0.02], [0.18, 0.075], [-0.04, 0.078], [-0.07, 0.06]], 0.048), m.metal);
    g.add2(perfil('eCoronha', [[-0.06, 0.06], [-0.04, 0.025], [-0.03, -0.06], [-0.07, -0.065], [-0.36, -0.03], [-0.38, 0.02], [-0.37, 0.075], [-0.1, 0.075]], 0.04), m.mad);
    cano(g, 'eCano', 0.017, 0.52, 0.18, 0.06, m.metal); cano(g, 'eTubo', 0.014, 0.42, 0.18, 0.028, m.escuro);
    g.add2(perfil('eBomba', [[0.24, 0.005], [0.42, 0.005], [0.43, 0.045], [0.25, 0.048]], 0.045), m.mad);
    g.add2(perfil('eGuarda', [[0.0, 0.022], [0.05, 0.022], [0.055, -0.012], [0.008, -0.016], [0.01, -0.008], [0.045, -0.006], [0.042, 0.014]], 0.008), m.escuro);
    g.add2(cil('eMira', 0.004, 0.004, 0.01), m.latao, 0, 0.082, 0.69);
  } else if (k === 'sniper') {
    g.add2(perfil('snRec', [[-0.08, 0.02], [0.26, 0.02], [0.27, 0.07], [-0.08, 0.072]], 0.045), corpo);
    g.add2(perfil('snCoronha', [[-0.08, 0.065], [-0.06, 0.02], [-0.04, -0.07], [-0.08, -0.075], [-0.14, -0.02], [-0.42, -0.04], [-0.44, 0.0], [-0.43, 0.085], [-0.2, 0.09], [-0.15, 0.065]], 0.045), corpo);
    g.add2(perfil('snGuarda', [[0.04, 0.022], [0.09, 0.022], [0.095, -0.012], [0.048, -0.016], [0.05, -0.008], [0.085, -0.006], [0.082, 0.014]], 0.008), m.escuro);
    cano(g, 'snCano', 0.011, 0.66, 0.26, 0.05, m.escuro); cano(g, 'snFreio', 0.017, 0.07, 0.9, 0.05, m.escuro, 8);
    cano(g, 'snLuneta', 0.022, 0.3, -0.02, 0.125, m.escuro); cano(g, 'snOc1', 0.03, 0.06, 0.26, 0.125, m.escuro); cano(g, 'snOc2', 0.026, 0.05, -0.06, 0.125, m.escuro);
    g.add2(new T3.CircleGeometry(0.027, 18), m.lente, 0, 0.125, 0.321); g.add2(new T3.BoxGeometry(0.012, 0.03, 0.02), m.escuro, 0, 0.09, 0.02); g.add2(new T3.BoxGeometry(0.012, 0.03, 0.02), m.escuro, 0, 0.09, 0.2);
    g.add2(new T3.CylinderGeometry(0.012, 0.012, 0.03, 10), m.escuro, 0.035, 0.11, 0.08, 0, 0, Math.PI / 2);
    for (const s of [-1, 1]) g.add2(new T3.CylinderGeometry(0.005, 0.005, 0.16, 6), m.escuro, s * 0.025, -0.05, 0.55, 0.3, 0, s * 0.35);
    g.add2(perfil('snMag', [[0.06, 0.022], [0.12, 0.022], [0.12, -0.03], [0.06, -0.03]], 0.035), m.pol);
  } else { // fuzil e fuzil dourado
    g.add2(perfil('rRec', [[-0.08, 0.02], [0.2, 0.02], [0.2, 0.082], [-0.06, 0.082], [-0.085, 0.06]], 0.045), corpo);
    g.add2(perfil('rCoronha', [[-0.08, 0.075], [-0.08, 0.02], [-0.12, 0.0], [-0.33, -0.02], [-0.34, 0.08], [-0.12, 0.085]], 0.04), det);
    g.add2(perfil('rGrip', [[-0.035, 0.022], [0.015, 0.022], [0.0, -0.085], [-0.04, -0.09], [-0.055, -0.02]], 0.03), det);
    g.add2(perfil('rMag', [[0.06, 0.022], [0.11, 0.022], [0.13, -0.08], [0.115, -0.15], [0.075, -0.145], [0.085, -0.075]], 0.03), id === 'dourada' ? m.ouroEsc : det);
    g.add2(perfil('rGuarda', [[0.0, 0.022], [0.05, 0.022], [0.055, -0.012], [0.008, -0.016], [0.01, -0.008], [0.045, -0.006], [0.042, 0.014]], 0.008), m.escuro);
    g.add2(perfil('rHand', [[0.2, 0.028], [0.44, 0.028], [0.45, 0.04], [0.45, 0.08], [0.2, 0.08]], 0.05), det);
    for (let i = 0; i < 6; i++) g.add2(new T3.BoxGeometry(0.052, 0.012, 0.018), m.escuro, 0, 0.054, 0.23 + i * 0.035);
    cano(g, 'rCano', 0.011, 0.2, 0.45, 0.055, m.escuro); cano(g, 'rFreio', 0.017, 0.05, 0.64, 0.055, m.escuro, 8);
    g.add2(new T3.BoxGeometry(0.03, 0.01, 0.3), m.escuro, 0, 0.087, 0.12);
    g.add2(new T3.BoxGeometry(0.034, 0.035, 0.07), m.escuro, 0, 0.11, 0.06); g.add2(new T3.BoxGeometry(0.028, 0.024, 0.003), m.lente, 0, 0.112, 0.096);
    g.add2(new T3.BoxGeometry(0.008, 0.03, 0.01), m.escuro, 0, 0.097, 0.44);
  }
  g.userData.ponta = k === 'pistola' ? 0.17 : k === 'sniper' ? 0.97 : k === 'escopeta' ? 0.7 : k === 'smg' ? 0.37 : 0.69;
  g.userData.mira = k === 'sniper' ? 0.125 : k === 'pistola' ? 0.062 : k === 'escopeta' ? 0.082 : 0.112;
  // variações de cada arma (peças extras em cima do modelo base)
  if (id === 'pistolaAuto') { g.add2(perfil('paMag', [[-0.045, -0.08], [-0.012, -0.08], [-0.01, -0.16], [-0.04, -0.165]], 0.024), m.pol); cano(g, 'paComp', 0.012, 0.035, 0.158, 0.041, m.escuro, 8); g.userData.ponta = 0.2; }
  if (id === 'smgTatica') { cano(g, 'stSup', 0.021, 0.14, 0.3, 0.05, m.escuro); g.add2(new T3.BoxGeometry(0.03, 0.05, 0.06), m.pol, 0, -0.01, 0.17); g.userData.ponta = 0.45; }
  if (id === 'escopetaAuto') { g.add2(perfil('eaMag', [[0.06, 0.02], [0.13, 0.02], [0.13, -0.08], [0.06, -0.08]], 0.05), M.preto); g.add2(new T3.BoxGeometry(0.03, 0.03, 0.08), m.escuro, 0, 0.095, 0.06); g.add2(new T3.BoxGeometry(0.024, 0.02, 0.003), m.lente, 0, 0.097, 0.101); }
  if (id === 'fuzilTatico') { cano(g, 'ftLun', 0.02, 0.2, -0.02, 0.135, m.escuro); g.add2(new T3.CircleGeometry(0.02, 16), m.lente, 0, 0.135, 0.181); cano(g, 'ftCano', 0.012, 0.12, 0.69, 0.055, m.escuro); g.userData.ponta = 0.81; g.userData.mira = 0.135; }
  if (id === 'sniperPesada') { g.scale.setScalar(1.12); cano(g, 'spFreio', 0.026, 0.1, 0.92, 0.05, m.escuro, 8); g.userData.ponta = 1.14; g.userData.mira = 0.14; }
  if (id === 'metralhadora') {
    cano(g, 'mgCano', 0.014, 0.28, 0.69, 0.055, m.escuro); g.add2(cil('mgCaixa', 0.06, 0.06, 0.07, 18), M.preto, 0, -0.05, 0.1, 0, 0, Math.PI / 2);
    for (const s of [-1, 1]) g.add2(new T3.CylinderGeometry(0.006, 0.006, 0.2, 6), m.escuro, s * 0.03, -0.04, 0.8, 0.25, 0, s * 0.3);
    g.add2(new T3.BoxGeometry(0.07, 0.035, 0.2), M.preto, 0, 0.1, 0.05); g.userData.ponta = 0.97;
  }
  // estado de recuo do modelo (impulso + mola em M3.impulsarArma / atualizarRecoilArma)
  g.userData.recoil = { z: 0, rx: 0, ry: 0, vz: 0, vrx: 0, vry: 0, shake: 0 };
  g.userData.recoilBase = { z: 0, rx: 0, ry: 0 };
  return g;
};
// junta as peças do item que usam o mesmo material num mesh só (armas e itens são desenhados inteiros, sem partes que
// se mexem): cada arma tinha 10 a 20 peças, e com bonecos armados e loot no chão isso passava de 100 draw calls (fora a
// sombra). A geometria juntada fica guardada por item e material: todas as cópias do mesmo item dividem a mesma.
const geoJunta = {};
function juntarPecas(g, id) {
  g.updateMatrixWorld(true);
  const inv = new T3.Matrix4().copy(g.matrixWorld).invert(), porMat = new Map();
  g.traverse(o => { if (o.isMesh && o.visible && !Array.isArray(o.material) && !o.material.transparent) { if (!porMat.has(o.material)) porMat.set(o.material, []); porMat.get(o.material).push(o); } });
  let i = 0;
  for (const [m, lista] of porMat) {
    const k = id + '|' + (i++);
    if (lista.length < 2) continue;
    let geom = geoJunta[k];
    if (!geom) {
      try {
        geom = T3.BufferGeometryUtils.mergeGeometries(lista.map(o => {
          const g0 = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
          for (const n of Object.keys(g0.attributes)) if (!['position', 'normal', 'uv'].includes(n)) g0.deleteAttribute(n);
          if (!g0.attributes.uv) g0.setAttribute('uv', new T3.BufferAttribute(new Float32Array(g0.attributes.position.count * 2), 2));
          return g0.applyMatrix4(new T3.Matrix4().multiplyMatrices(inv, o.matrixWorld));
        }), false);
      } catch (e) { geom = null; }
      if (!geom) continue;
      geoJunta[k] = geom;
    }
    const jm = new T3.Mesh(geom, m); jm.castShadow = lista.some(o => o.castShadow); g.add(jm);
    for (const o of lista) o.parent.remove(o);
  }
  return g;
}
const criarArmaPecas = M3.criarArma;
M3.criarArma = id => juntarPecas(criarArmaPecas(id), id);
/** Impulso no modelo 3D da arma (eixo local: recuo Z, pitch cima, yaw lateral). */
M3.impulsarArma = function (g, perfil, mul = 1) {
  if (!g || !g.userData) return;
  const r = g.userData.recoil || (g.userData.recoil = { z: 0, rx: 0, ry: 0, vz: 0, vrx: 0, vry: 0, shake: 0 });
  const pf = perfil || {};
  const m = Math.max(0.15, mul);
  r.vz -= (pf.coiceTraseiro || 0.3) * m * 0.042;
  r.vrx -= (pf.coiceCima || 0.4) * m * 0.2;
  r.vry += (Math.random() - 0.5) * 2 * (pf.coiceLateral || 0.15) * m * 0.14;
  r.shake = Math.min(0.7, (r.shake || 0) * 0.4 + (pf.tremorRajada || 0) * m * 0.28);
};
/** Integra mola do modelo da arma. Recoil soma SOBRE a pose de mira (piv no personagem.js); não zera aimYaw/aimPitch. */
M3.atualizarRecoilArma = function (g, dt, perfil) {
  if (!g || !g.userData) return;
  const r = g.userData.recoil; if (!r) return;
  const base = g.userData.recoilBase || (g.userData.recoilBase = { z: 0, rx: 0, ry: 0 });
  const pf = perfil || {};
  const recup = Math.max(0.35, pf.velocidadeRecuperacao || 1);
  const k = 95 * recup, d = 14 * Math.sqrt(recup);
  r.vz += (-k * r.z - d * r.vz) * dt;
  r.vrx += (-k * r.rx - d * r.vrx) * dt;
  r.vry += (-k * r.ry - d * r.vry) * dt;
  r.z += r.vz * dt; r.rx += r.vrx * dt; r.ry += r.vry * dt;
  r.shake = Math.max(0, (r.shake || 0) - dt * (2.2 * recup));
  const t = performance.now() * 0.001, sh = r.shake || 0;
  const sx = sh * Math.sin(t * 52) * 0.012, sy = sh * Math.cos(t * 41) * 0.01;
  // base = pose de empunhadura; r.* = coice/tremorRajada do perfil — composto no Group filho do piv de mira
  g.position.z = base.z + r.z + sx * 0.4;
  g.rotation.x = base.rx + r.rx + sy;
  g.rotation.y = base.ry + r.ry + sx;
};
M3.criarItemMao = function (id) {
  if (S.ARMAS[id]) return M3.criarArma(id);
  return juntarPecas(criarItemPecas(id), 'item:' + id);
};
function criarItemPecas(id) {
  const m = mats(), g = novo();
  if (id === 'kit') {
    // maleta de primeiros socorros: vermelha, cruz branca dos dois lados, zíper e alça
    g.add2(perfil('kitC2', [[-0.12, -0.075], [0.12, -0.075], [0.13, -0.06], [0.13, 0.055], [0.11, 0.075], [-0.11, 0.075], [-0.13, 0.055], [-0.13, -0.06]], 0.09, 0.014), m.vermelho);
    for (const s of [-1, 1]) { const cz = new T3.Group(); cz.position.set(s * 0.047, -0.005, 0); cz.rotation.y = Math.PI / 2; g.add(cz); for (const [w, h] of [[0.032, 0.095], [0.095, 0.032]]) cz.add(new T3.Mesh(new T3.BoxGeometry(w, h, 0.004), m.branco)); }
    g.add2(new T3.BoxGeometry(0.094, 0.006, 0.24), m.escuro, 0, 0.074, 0);
    g.add2(new T3.TorusGeometry(0.04, 0.009, 8, 18, Math.PI), m.pol, 0, 0.078, 0, 0, Math.PI / 2);
  } else if (id === 'bandagem') {
    // pacote de gaze lacrado (branco, faixa azul e cruz vermelha)
    if (!M.gaze) M.gaze = new T3.MeshStandardMaterial({ roughness: 0.55, map: tex(tela2d(256, 160, (gg, w, h) => { gg.fillStyle = '#f4f6f8'; gg.fillRect(0, 0, w, h); gg.fillStyle = '#1d4ed8'; gg.fillRect(0, h - 34, w, 34); gg.fillStyle = '#dc2626'; gg.fillRect(34, 40, 22, 66); gg.fillRect(12, 62, 66, 22); gg.fillStyle = '#111'; gg.font = '900 40px Segoe UI'; gg.fillText('GAZE', 100, 88); gg.fillStyle = '#fff'; gg.font = '700 20px Segoe UI'; gg.fillText('ESTÉRIL', 96, h - 10); gg.strokeStyle = 'rgba(0,0,0,.15)'; for (let x = 0; x < w; x += 6) { gg.beginPath(); gg.moveTo(x, 0); gg.lineTo(x, 8); gg.stroke(); } }), 1, 1) });
    g.add2(new T3.BoxGeometry(0.16, 0.1, 0.02), [m.branco, m.branco, m.branco, m.branco, M.gaze, M.gaze], 0, 0, 0);
    g.add2(new T3.BoxGeometry(0.165, 0.012, 0.022), m.branco, 0, 0.056, 0);  } else if (id === 'granada') {
    const corpo = new T3.LatheGeometry([[0.0, -0.055], [0.03, -0.05], [0.042, -0.02], [0.044, 0.01], [0.036, 0.04], [0.016, 0.055], [0.0, 0.056]].map(([a, b]) => new T3.Vector2(a, b)), 20);
    g.add2(corpo, m.verde);
    for (let i = -1; i <= 1; i++) g.add2(new T3.TorusGeometry(0.042 - Math.abs(i) * 0.004, 0.003, 6, 22), m.verde, 0, i * 0.022, 0, Math.PI / 2);
    g.add2(cil('grTopo', 0.014, 0.016, 0.02), m.cinza, 0, 0.065, 0);
    g.add2(new T3.BoxGeometry(0.012, 0.075, 0.006), m.cinza, 0.022, 0.035, 0.0, 0, 0, -0.25);
    g.add2(new T3.TorusGeometry(0.014, 0.0025, 6, 18), m.cinza, -0.025, 0.07, 0, 0, Math.PI / 2);
  } else if (id === 'torreta') {
    // tablet de controle da torreta: corpo emborrachado, tela verde com a mira e antena
    const tela = new T3.MeshBasicMaterial({ toneMapped: false, map: tex(tela2d(192, 128, (gg, w, h) => { gg.fillStyle = '#04140c'; gg.fillRect(0, 0, w, h); gg.strokeStyle = '#34d399'; gg.lineWidth = 3; gg.beginPath(); gg.arc(w / 2, h / 2, 26, 0, 7); gg.moveTo(w / 2 - 44, h / 2); gg.lineTo(w / 2 + 44, h / 2); gg.moveTo(w / 2, h / 2 - 40); gg.lineTo(w / 2, h / 2 + 40); gg.stroke(); gg.fillStyle = '#34d399'; gg.font = '700 16px monospace'; gg.fillText('TORRETA', 8, 20); gg.fillRect(8, h - 16, 90, 6); }), 1, 1) });
    g.add2(new T3.BoxGeometry(0.22, 0.015, 0.15), m.escuro, 0, 0, 0);
    g.add2(new T3.BoxGeometry(0.19, 0.004, 0.12), [m.escuro, m.escuro, tela, m.escuro, m.escuro, m.escuro], 0, 0.009, 0);
    for (const s of [-1, 1]) g.add2(new T3.BoxGeometry(0.03, 0.03, 0.17), m.pol, s * 0.115, 0, 0);
    g.add2(cil('antTab', 0.004, 0.004, 0.09), m.cinza, 0.09, 0.05, -0.06);
  } else if (id === 'c4') {
    for (let i = 0; i < 3; i++) g.add2(perfil('c4tij', [[-0.1, -0.02], [0.1, -0.02], [0.1, 0.02], [-0.1, 0.02]], 0.05, 0.006), m.massa, (i - 1) * 0.052, 0, 0);
    for (const z of [-0.06, 0.06]) g.add2(new T3.BoxGeometry(0.165, 0.045, 0.018), m.fita, 0, 0, z);
    g.add2(new T3.BoxGeometry(0.06, 0.02, 0.05), m.pol, 0, 0.03, 0); g.add2(new T3.BoxGeometry(0.04, 0.003, 0.025), m.visor, 0, 0.041, 0.0);
    const fio = (cor, pts) => g.add2(new T3.TubeGeometry(new T3.CatmullRomCurve3(pts.map(p => new T3.Vector3(...p))), 12, 0.003, 5), new T3.MeshStandardMaterial({ color: cor }));
    fio(0xdc2626, [[0.02, 0.035, 0.02], [0.05, 0.06, 0.05], [0.06, 0.02, 0.09]]); fio(0x2563eb, [[-0.02, 0.035, 0.02], [-0.05, 0.07, 0.04], [-0.06, 0.02, 0.08]]);
  } else if (id === 'material') {
    for (let i = 0; i < 3; i++) g.add2(perfil('tabua', [[-0.2, -0.012], [0.2, -0.012], [0.2, 0.012], [-0.2, 0.012]], 0.08, 0.004), m.tabua, (i - 1) * 0.02 * 0, i * 0.026 - 0.026, 0, 0, (i - 1) * 0.15);
  } else if (id === 'galao') {
    g.add2(perfil('galao', [[-0.1, -0.15], [0.1, -0.15], [0.11, -0.14], [0.11, 0.1], [0.06, 0.15], [-0.08, 0.15], [-0.1, 0.13]], 0.09, 0.012), m.vermelho);
    g.add2(perfil('galaoAlca', [[-0.07, 0.15], [0.03, 0.15], [0.03, 0.21], [-0.07, 0.21], [-0.07, 0.19], [0.01, 0.19], [0.01, 0.17], [-0.05, 0.17], [-0.05, 0.19], [-0.07, 0.19]], 0.03, 0.004), m.vermelho);
    g.add2(cil('galaoBico', 0.018, 0.02, 0.05), m.escuro, 0, 0.17, 0.08, 0.6);
    for (const y of [-0.06, 0.02]) g.add2(new T3.BoxGeometry(0.094, 0.01, 0.17), m.vermelho, 0, y, 0);
  } else if (id === 'reparo') {
    g.add2(perfil('chave', [[-0.13, -0.012], [0.08, -0.012], [0.09, -0.03], [0.13, -0.03], [0.14, -0.01], [0.11, -0.008], [0.11, 0.008], [0.14, 0.01], [0.13, 0.03], [0.09, 0.03], [0.08, 0.012], [-0.13, 0.012], [-0.14, 0]], 0.012, 0.003), m.cinza, 0, 0, 0, 0, 0, Math.PI / 2);
    g.add2(new T3.BoxGeometry(0.16, 0.08, 0.08), m.vermelho, 0, -0.03, -0.09);
  } else if (S.ITENS[id] && S.ITENS[id].tipo === 'mun') {
    const grande = id === 'pesada' || id === 'mun_sniper' || id === 'mun_mg';
    const corCx = { cartucho: m.vermelho, mun_smg: new T3.MeshStandardMaterial({ color: 0x2f4f7a, roughness: 0.5, metalness: 0.4 }), mun_sniper: new T3.MeshStandardMaterial({ color: 0x5a3a20, roughness: 0.5, metalness: 0.4 }), mun_mg: new T3.MeshStandardMaterial({ color: 0x3a3a3a, roughness: 0.5, metalness: 0.5 }) }[id] || m.caixaVerde;
    g.add2(perfil('cxMun' + grande, [[-0.07, -0.04], [0.07, -0.04], [0.07, 0.04], [-0.07, 0.04]], grande ? 0.1 : 0.07, 0.006), corCx);
    g.add2(new T3.TorusGeometry(0.025, 0.005, 6, 12, Math.PI), m.escuro, 0, 0.045, 0, 0, Math.PI / 2);
    for (let i = 0; i < 3; i++) {
      if (id === 'cartucho') { g.add2(cil('cart', 0.012, 0.012, 0.05), m.vermelho, -0.03 + i * 0.03, 0.068, 0.0); g.add2(cil('cartB', 0.0125, 0.0125, 0.012), m.latao, -0.03 + i * 0.03, 0.05, 0); }
      else { g.add2(cil('bal' + grande, 0.007, 0.007, grande ? 0.05 : 0.03), m.latao, -0.02 + i * 0.02, 0.045 + (grande ? 0.025 : 0.015), 0); g.add2(new T3.ConeGeometry(0.007, 0.015, 10), m.cobre, -0.02 + i * 0.02, 0.045 + (grande ? 0.057 : 0.037), 0); }
    }
  } else if (id === 'colete') {
    // colete tático (porta-placas): placa da frente arredondada, alças dos ombros, faixas laterais, 3 porta-carregadores e velcro
    const arr = (w, h, d, r) => { const s = new T3.Shape(), x0 = -w / 2, y0 = -h / 2; s.moveTo(x0 + r, y0); s.lineTo(x0 + w - r, y0); s.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + r); s.lineTo(x0 + w, y0 + h - r); s.quadraticCurveTo(x0 + w, y0 + h, x0 + w - r, y0 + h); s.lineTo(x0 + r, y0 + h); s.quadraticCurveTo(x0, y0 + h, x0, y0 + h - r); s.lineTo(x0, y0 + r); s.quadraticCurveTo(x0, y0, x0 + r, y0); const e = new T3.ExtrudeGeometry(s, { depth: d - 0.016, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 3, curveSegments: 6 }); e.translate(0, 0, -(d - 0.016) / 2); return e; };
    const mc = m.colete, esc = new T3.MeshStandardMaterial({ color: 0x252b20, roughness: 0.85 });
    g.add2(arr(0.26, 0.3, 0.05, 0.05), mc, 0, -0.01, 0);
    for (const s of [-1, 1]) { g.add2(arr(0.06, 0.12, 0.04, 0.02), mc, s * 0.09, 0.19, -0.01); g.add2(arr(0.05, 0.22, 0.03, 0.015), esc, s * 0.145, -0.03, -0.02); }
    for (const x of [-0.075, 0, 0.075]) { g.add2(arr(0.065, 0.1, 0.04, 0.012), mc, x, -0.085, 0.04); g.add2(new T3.BoxGeometry(0.07, 0.025, 0.045), esc, x, -0.03, 0.042); }
    g.add2(new T3.BoxGeometry(0.12, 0.05, 0.006), esc, 0, 0.08, 0.029);
    g.add2(new T3.BoxGeometry(0.05, 0.03, 0.007), new T3.MeshStandardMaterial({ color: 0xf5b301, roughness: 0.6 }), 0.05, 0.08, 0.031);
  } else if (id === 'capacete') {
    // capacete tático: casco com recorte nas orelhas, trilhos nos lados, suporte frontal e jugular
    const cap = new T3.SphereGeometry(0.15, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.52); cap.scale(1, 0.92, 1.08);
    g.add2(cap, m.capacete);
    g.add2(new T3.TorusGeometry(0.152, 0.008, 6, 32), new T3.MeshStandardMaterial({ color: 0x2b3024, roughness: 0.7 }), 0, 0.008, 0, Math.PI / 2).scale.set(1, 1.08, 1);
    for (const s of [-1, 1]) { g.add2(new T3.BoxGeometry(0.012, 0.03, 0.12), m.escuro, s * 0.148, 0.045, 0); g.add2(new T3.BoxGeometry(0.008, 0.07, 0.012), m.escuro, s * 0.12, -0.03, 0.02); }
    g.add2(new T3.BoxGeometry(0.05, 0.035, 0.02), m.escuro, 0, 0.09, 0.145, -0.5);
    g.add2(new T3.BoxGeometry(0.03, 0.02, 0.006), m.cinza, 0, 0.1, 0.156, -0.5);
  } else if (id === 'mochila') {
    // mochila tática: corpo arredondado de lona, bolso da frente com zíper, aba, bolsos laterais, alças e fivelas
    if (!M.lona) {
      const lona = tex(tela2d(128, 128, (gg, w, h) => { gg.fillStyle = '#56603e'; gg.fillRect(0, 0, w, h); for (let yy = 0; yy < h; yy += 3) { gg.fillStyle = `rgba(0,0,0,${0.05 + Math.random() * 0.05})`; gg.fillRect(0, yy, w, 1); } grao(gg, w, h, 10); }), 2, 2);
      M.lona = new T3.MeshStandardMaterial({ map: lona, roughness: 0.92 }); M.lonaEsc = new T3.MeshStandardMaterial({ color: 0x2f3524, roughness: 0.85 });
      M.etiqueta = new T3.MeshStandardMaterial({ color: 0xf97316, roughness: 0.6 });
    }
    const arred = (w, h, d, r) => { const s = new T3.Shape(), x0 = -w / 2, y0 = -h / 2; s.moveTo(x0 + r, y0); s.lineTo(x0 + w - r, y0); s.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + r); s.lineTo(x0 + w, y0 + h - r); s.quadraticCurveTo(x0 + w, y0 + h, x0 + w - r, y0 + h); s.lineTo(x0 + r, y0 + h); s.quadraticCurveTo(x0, y0 + h, x0, y0 + h - r); s.lineTo(x0, y0 + r); s.quadraticCurveTo(x0, y0, x0 + r, y0); const e = new T3.ExtrudeGeometry(s, { depth: d - 0.02, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 3, curveSegments: 6 }); e.translate(0, 0, -(d - 0.02) / 2); return e; };
    g.add2(arred(0.26, 0.34, 0.15, 0.06), M.lona);
    g.add2(arred(0.27, 0.08, 0.16, 0.035), M.lonaEsc, 0, 0.15, 0.005);                      // aba de cima
    g.add2(arred(0.19, 0.13, 0.06, 0.035), M.lona, 0, -0.07, 0.095);                        // bolso da frente
    g.add2(new T3.BoxGeometry(0.17, 0.006, 0.006), m.cinza, 0, -0.01, 0.128);               // zíper do bolso
    g.add2(new T3.BoxGeometry(0.012, 0.018, 0.008), m.cinza, 0.07, -0.01, 0.132);
    for (const s of [-1, 1]) { g.add2(arred(0.05, 0.14, 0.09, 0.02), M.lonaEsc, s * 0.15, -0.06, 0); g.add2(new T3.BoxGeometry(0.03, 0.16, 0.012), M.lonaEsc, s * 0.08, 0.01, -0.082); g.add2(new T3.BoxGeometry(0.035, 0.03, 0.01), m.cinza, s * 0.06, 0.11, 0.084); g.add2(new T3.BoxGeometry(0.022, 0.08, 0.005), M.lonaEsc, s * 0.06, 0.15, 0.083); }
    g.add2(new T3.TorusGeometry(0.035, 0.008, 6, 14, Math.PI), M.lonaEsc, 0, 0.19, 0);       // alça de mão
    g.add2(new T3.BoxGeometry(0.05, 0.025, 0.004), M.etiqueta, -0.06, -0.035, 0.127);       // etiqueta laranja
  } else if (id === 'placa') {
    g.add2(perfil('placa', [[-0.11, -0.15], [0.11, -0.15], [0.12, 0.1], [0.06, 0.16], [-0.06, 0.16], [-0.12, 0.1]], 0.025, 0.008), new T3.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.5, metalness: 0.6 }));
    g.add2(new T3.BoxGeometry(0.16, 0.03, 0.028), m.amarelo || m.latao, 0, 0.0, 0);
  } else if (id === 'adrenalina') {
    g.add2(cil('adrC', 0.018, 0.018, 0.15, 14), new T3.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.2, transparent: true, opacity: 0.85 }), 0, 0, 0, 0, 0, Math.PI / 2);
    g.add2(cil('adrL', 0.014, 0.014, 0.1, 12), new T3.MeshStandardMaterial({ color: 0xf97316, emissive: 0x7c2d12, emissiveIntensity: 0.6 }), 0, 0, 0, 0, 0, Math.PI / 2);
    g.add2(cil('adrT', 0.02, 0.02, 0.03, 12), new T3.MeshStandardMaterial({ color: 0xea580c, roughness: 0.4 }), -0.085, 0, 0, 0, 0, Math.PI / 2);
    g.add2(cil('adrA', 0.002, 0.002, 0.05, 6), m.cinza, 0.1, 0, 0, 0, 0, Math.PI / 2);
  } else if (id === 'fumaca') {
    g.add2(cil('fumC', 0.032, 0.032, 0.12, 18), new T3.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.6, metalness: 0.4 }));
    g.add2(new T3.CylinderGeometry(0.0325, 0.0325, 0.03, 18), new T3.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.6 }), 0, 0.02, 0);
    g.add2(cil('grTopo', 0.014, 0.016, 0.02), m.cinza, 0, 0.07, 0); g.add2(new T3.BoxGeometry(0.012, 0.08, 0.006), m.cinza, 0.024, 0.03, 0, 0, 0, -0.2);
  } else g.add2(new T3.BoxGeometry(0.08, 0.06, 0.1), m.pol);
  g.userData.ponta = 0.1;
  return g;
};

// ---------------- ícones (fotos 3D dos itens) ----------------
let rIcone = null, cenaIcone, camIcone;
const icones3d = {};
function prepararIcone() {
  rIcone = new T3.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  rIcone.setSize(160, 160); rIcone.outputColorSpace = T3.SRGBColorSpace; rIcone.toneMapping = T3.ACESFilmicToneMapping; rIcone.toneMappingExposure = 1.25;
  cenaIcone = new T3.Scene();
  const pm = new T3.PMREMGenerator(rIcone); cenaIcone.environment = pm.fromScene(new T3.RoomEnvironment(), 0.04).texture;
  cenaIcone.add(new T3.HemisphereLight(0xffffff, 0x445066, 1.4)); const d = new T3.DirectionalLight(0xffffff, 2.4); d.position.set(2, 3, 2); cenaIcone.add(d);
  const r = new T3.DirectionalLight(0x9ec5ff, 1.2); r.position.set(-2, 1, -2); cenaIcone.add(r);
  camIcone = new T3.PerspectiveCamera(24, 1, 0.01, 20);
}
M3.icone3d = function (id) {
  if (icones3d[id]) return icones3d[id];
  try {
    if (!rIcone) prepararIcone();
    const o = M3.criarItemMao(id), piv = new T3.Group(); piv.add(o);
    // armas de lado, um pouco viradas; itens em 3/4
    if (S.ARMAS[id]) { o.rotation.set(0, -Math.PI / 2 + 0.35, 0.12); } else o.rotation.set(0.35, 0.6, 0);
    cenaIcone.add(piv);
    const b = new T3.Box3().setFromObject(piv), c = new T3.Vector3(), s = new T3.Vector3(); b.getCenter(c); b.getSize(s);
    piv.position.sub(c);
    const raio = Math.max(s.x, s.y, s.z) * 0.62, dist = raio / Math.tan(camIcone.fov * Math.PI / 360) * 1.05;
    camIcone.position.set(0, raio * 0.25, dist); camIcone.lookAt(0, 0, 0);
    rIcone.render(cenaIcone, camIcone);
    icones3d[id] = rIcone.domElement.toDataURL();
    cenaIcone.remove(piv);
  } catch (e) { return null; }
  return icones3d[id];
};
const iconeAntigo = J.icone;
J.icone = id => M3.icone3d(id) || iconeAntigo(id);
})();
