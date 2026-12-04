'use strict';
// CERCO: cenário 3D do lobby (pôr do sol, palco e o seu grupo nos pedestais).
(() => {
const T3 = window.THREE;
const L3 = window.L3 = {};
const palco = $('#lbPalco');
let renderer = null, scene, camera, bonecos = [], pedestais = [], modo = 'jogar', giroMeu = 0, arrastando = null;
const POS = [[0, 0, 0], [-1.9, 0, -0.9], [1.9, 0, -0.9], [-3.6, 0, -1.9]];
const camAlvo = { jogar: { p: [0, 1.2, 6.6], o: [0, 1.45, -0.8] }, vest: { p: [-0.2, 1.1, 4.3], o: [-0.2, 0.98, 0] },
  cofre: { p: [0.55, 1.15, 4.1], o: [0.55, 0.98, 0] }, arma: { p: [2.06, 1.8, 2.24], o: [3.8, 1.7, -1.36] }, painel: { p: [0, 1.3, 7.4], o: [0, 1.3, -0.8] } };
let camP = new T3.Vector3(0, 1.6, 6), camO = new T3.Vector3(0, 1, 0);

function iniciar() {
  renderer = new T3.WebGLRenderer({ antialias: true });
  renderer.outputColorSpace = T3.SRGBColorSpace; renderer.toneMapping = T3.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T3.PCFSoftShadowMap;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  palco.appendChild(renderer.domElement);
  scene = new T3.Scene();
  camera = new T3.PerspectiveCamera(38, 1, 0.1, 400);
  const pm = new T3.PMREMGenerator(renderer); scene.environment = pm.fromScene(new T3.RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.45;
  montarHangar();
  addEventListener('resize', ajustar); ajustar();
  // girar o seu personagem arrastando
  renderer.domElement.addEventListener('pointerdown', e => { arrastando = e.clientX; });
  addEventListener('pointerup', () => { arrastando = null; });
  addEventListener('pointermove', e => { if (arrastando !== null) { giroMeu += (e.clientX - arrastando) * 0.012; arrastando = e.clientX; } });
  requestAnimationFrame(laco);
}
// ---------- hangar: chão de metal com faixas de luz, portão aberto para o mar, vitrine de arma e carro ----------
let vitrine = null, giroCarro = null, faixas = [];
function montarHangar() {
  const tx = M3.tela2d, tex = M3.tex, grao = M3.grao;
  // céu e mar lá fora (aparecem pelo portão do fundo)
  const ceu = new T3.Mesh(new T3.SphereGeometry(150, 32, 16), new T3.ShaderMaterial({ side: T3.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 v; void main(){ v = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec3 v; float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float ns(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x), mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x), f.y); }
      void main(){ float h = v.y; vec3 c = mix(vec3(0.62,0.85,1.0), vec3(0.12,0.42,0.92), smoothstep(0.0, 0.5, h));
        float n = ns(v.xz / (h + 0.15) * 2.5) * 0.6 + ns(v.xz / (h + 0.15) * 6.0) * 0.4; c = mix(c, vec3(1.0), smoothstep(0.55, 0.8, n) * smoothstep(0.02, 0.2, h) * 0.9);
        if (h < 0.0) c = vec3(0.05, 0.45, 0.6);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` }));
  scene.add(ceu);
  const mar = new T3.Mesh(new T3.PlaneGeometry(400, 200), new T3.MeshStandardMaterial({ color: 0x0f8fa8, roughness: 0.12, metalness: 0.3 })); mar.rotation.x = -Math.PI / 2; mar.position.set(0, -1.5, -110); scene.add(mar);
  for (const [x, z, r, hh, cor] of [[-30, -90, 18, 9, 0x6fb24a], [25, -100, 22, 12, 0x5aa040], [60, -130, 30, 16, 0x7aba52]]) { const m = new T3.Mesh(new T3.SphereGeometry(r, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), new T3.MeshStandardMaterial({ color: cor, roughness: 1 })); m.scale.y = hh / r; m.position.set(x, -1.5, z); scene.add(m); }
  // luzes: frente quente, contra-luz azul do portão, ambiente do hangar
  scene.add(new T3.HemisphereLight(0xcfe4ff, 0x3a3f4a, 1.1));
  const frente = new T3.DirectionalLight(0xfff1dc, 2.6); frente.position.set(-3, 7, 8); frente.castShadow = true; frente.shadow.mapSize.set(1024, 1024);
  Object.assign(frente.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 30 }); frente.shadow.bias = -0.0005; scene.add(frente);
  const contra = new T3.DirectionalLight(0x7fd8ff, 2.2); contra.position.set(0, 5, -12); scene.add(contra);
  // chão de metal (placas, rebites) com faixas de perigo e trilhas de luz laranja até o palco
  const chaoT = tx(512, 512, (g, w, h) => {
    g.fillStyle = '#4a515c'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 128) for (let x = 0; x < w; x += 128) { const gr = g.createLinearGradient(x, y, x + 128, y + 128); gr.addColorStop(0, '#59616d'); gr.addColorStop(1, '#434a55'); g.fillStyle = gr; g.fillRect(x + 2, y + 2, 124, 124); g.fillStyle = '#2c3038'; for (const [a, b] of [[8, 8], [120, 8], [8, 120], [120, 120]]) { g.beginPath(); g.arc(x + a, y + b, 3, 0, 7); g.fill(); } }
    for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.05})`; g.fillRect(Math.random() * w, Math.random() * h, 8, 1); }
    grao(g, w, h, 10);
  });
  const chao = new T3.Mesh(new T3.PlaneGeometry(26, 34), new T3.MeshStandardMaterial({ map: tex(chaoT, 6, 8), roughness: 0.45, metalness: 0.55 })); chao.rotation.x = -Math.PI / 2; chao.position.z = -4; chao.receiveShadow = true; scene.add(chao);
  const perigo = tex(tx(256, 32, (g, w, h) => { g.fillStyle = '#f5b301'; g.fillRect(0, 0, w, h); g.fillStyle = '#1b1b1b'; for (let x = -32; x < w + 32; x += 32) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 16, h); g.lineTo(x + 32, 0); g.lineTo(x + 16, 0); g.fill(); } }), 6, 1);
  for (const x of [-6, 6]) { const f = new T3.Mesh(new T3.PlaneGeometry(0.45, 30), new T3.MeshStandardMaterial({ map: perigo, roughness: 0.6 })); f.rotation.x = -Math.PI / 2; f.rotation.z = Math.PI / 2; f.position.set(x, 0.006, -4); f.material.map.rotation = 0; scene.add(f); }
  // trilhas de luz (laranja/amarelo) que pulsam, saindo do palco para a frente
  for (const [x, ang] of [[-1.1, 0.35], [1.1, -0.35], [-2.6, 0.6], [2.6, -0.6]]) {
    const m = new T3.MeshBasicMaterial({ color: 0xff8a1e, transparent: true, opacity: 0.85, toneMapped: false });
    const t = new T3.Mesh(new T3.PlaneGeometry(0.09, 7), m); t.rotation.x = -Math.PI / 2; t.rotation.z = ang; t.position.set(x + Math.sin(ang) * 3.2, 0.012, 3.0); scene.add(t); faixas.push(m);
  }
  // paredes laterais com painéis e faixas de luz azul
  const painel = tex(tx(256, 256, (g, w, h) => { g.fillStyle = '#353b46'; g.fillRect(0, 0, w, h); g.strokeStyle = '#232730'; g.lineWidth = 6; g.strokeRect(6, 6, w - 12, h - 12); g.fillStyle = '#414856'; g.fillRect(20, 20, w - 40, 60); g.fillRect(20, 100, 100, 130); g.fillStyle = '#2a2f38'; for (let i = 0; i < 6; i++) g.fillRect(140, 110 + i * 20, 90, 8); grao(g, w, h, 8); }), 6, 2);
  const mParede = new T3.MeshStandardMaterial({ map: painel, roughness: 0.55, metalness: 0.5 });
  for (const s of [-1, 1]) {
    const p = new T3.Mesh(new T3.BoxGeometry(0.4, 9, 34), mParede); p.position.set(s * 12.5, 4.5, -4); p.receiveShadow = true; scene.add(p);
    const luz = new T3.Mesh(new T3.BoxGeometry(0.06, 0.12, 30), new T3.MeshBasicMaterial({ color: 0x38d5ff, toneMapped: false })); luz.position.set(s * 12.25, 2.2, -4); scene.add(luz);
    // vigas inclinadas (laranja) como num hangar de verdade
    for (let z = -16; z <= 6; z += 5.5) { const v = new T3.Mesh(new T3.BoxGeometry(0.5, 0.5, 6), new T3.MeshStandardMaterial({ color: 0xd9822b, roughness: 0.5, metalness: 0.4 })); v.position.set(s * 10.2, 7.2, z); v.rotation.set(0, 0, s * 0.6); v.rotation.order = 'ZYX'; v.scale.set(1, 1, 0.12); scene.add(v); }
  }
  // fundo: portão grande aberto (moldura) mostrando céu e mar
  const mMoldura = new T3.MeshStandardMaterial({ color: 0x2b3038, roughness: 0.4, metalness: 0.7 });
  for (const [x, y, w, h] of [[-9.5, 4.5, 6, 9], [9.5, 4.5, 6, 9], [0, 8.2, 13, 1.6]]) { const b = new T3.Mesh(new T3.BoxGeometry(w, h, 0.6), mMoldura); b.position.set(x, y, -20); scene.add(b); }
  const borda = new T3.Mesh(new T3.BoxGeometry(13.2, 0.15, 0.2), new T3.MeshBasicMaterial({ color: 0x38d5ff, toneMapped: false })); borda.position.set(0, 7.35, -19.6); scene.add(borda);
  // teto com faixas de luz branca
  const teto = new T3.Mesh(new T3.PlaneGeometry(26, 34), new T3.MeshStandardMaterial({ color: 0x23272f, roughness: 0.8 })); teto.rotation.x = Math.PI / 2; teto.position.set(0, 9, -4); scene.add(teto);
  for (const x of [-5, 0, 5]) { const l = new T3.Mesh(new T3.BoxGeometry(0.4, 0.06, 26), new T3.MeshBasicMaterial({ color: 0xffffff, toneMapped: false })); l.position.set(x, 8.95, -5); scene.add(l); }
  // palco principal (hexágono com borda laranja) e vagas do grupo
  for (const [x, , z] of POS) {
    const g = new T3.Group(), principal = !pedestais.length;
    const base = new T3.Mesh(new T3.CylinderGeometry(0.9, 1.0, 0.16, 6), new T3.MeshStandardMaterial({ color: 0x2f3540, roughness: 0.35, metalness: 0.7 })); base.position.y = 0.08; base.receiveShadow = true; g.add(base);
    const anel = new T3.Mesh(new T3.TorusGeometry(0.93, 0.03, 6, 6), new T3.MeshBasicMaterial({ color: principal ? 0xff9a2e : 0x38d5ff, toneMapped: false })); anel.rotation.x = Math.PI / 2; anel.rotation.z = Math.PI / 6; anel.position.y = 0.165; g.add(anel);
    const topo = new T3.Mesh(new T3.CircleGeometry(0.85, 6), new T3.MeshStandardMaterial({ color: 0x3a414d, emissive: principal ? 0x5a2a00 : 0x0a3040, emissiveIntensity: 0.6, roughness: 0.3, metalness: 0.6 })); topo.rotation.x = -Math.PI / 2; topo.rotation.z = Math.PI / 6; topo.position.y = 0.17; topo.receiveShadow = true; g.add(topo);
    g.position.set(x, 0, z); scene.add(g); pedestais.push(g);
  }
  // vitrine de arma à direita: moldura de metal com borda acesa e a arma girando dentro
  vitrine = new T3.Group();
  const caixa = new T3.Mesh(new T3.BoxGeometry(2.6, 1.4, 0.25), new T3.MeshStandardMaterial({ map: tex(tx(256, 128, (g, w, h) => { g.fillStyle = '#5b6470'; g.fillRect(0, 0, w, h); for (let y = 10; y < h; y += 14) { g.fillStyle = '#6b7480'; g.fillRect(8, y, w - 16, 7); } grao(g, w, h, 8); })), roughness: 0.4, metalness: 0.6 }));
  vitrine.add(caixa);
  for (const [x, y, w, h] of [[0, 0.72, 2.7, 0.06], [0, -0.72, 2.7, 0.06], [-1.33, 0, 0.06, 1.5], [1.33, 0, 0.06, 1.5]]) { const b = new T3.Mesh(new T3.BoxGeometry(w, h, 0.3), new T3.MeshBasicMaterial({ color: 0x2ee6d6, toneMapped: false })); b.position.set(x, y, 0); vitrine.add(b); }
  armaVitrine('padrao');
  vitrine.position.set(3.3, 1.75, -1.6); vitrine.rotation.y = -0.45; scene.add(vitrine);
  const luzV = new T3.PointLight(0x7ff0ff, 4, 5); luzV.position.set(2.6, 2, 0); scene.add(luzV);
  // carro esportivo de verdade num girador à esquerda
  giroCarro = new T3.Group(); giroCarro.position.set(-4.3, 0, -3.2); scene.add(giroCarro);
  const plat = new T3.Mesh(new T3.CylinderGeometry(2.6, 2.7, 0.12, 40), new T3.MeshStandardMaterial({ color: 0x2f3540, roughness: 0.3, metalness: 0.7 })); plat.position.y = 0.06; plat.receiveShadow = true; giroCarro.add(plat);
  const anelC = new T3.Mesh(new T3.TorusGeometry(2.62, 0.03, 6, 64), new T3.MeshBasicMaterial({ color: 0xff3d6e, toneMapped: false })); anelC.rotation.x = Math.PI / 2; anelC.position.y = 0.12; giroCarro.add(anelC);
  M3.carregarCarros().then(() => { try { const c = M3.criarCarro('esportivo'); c.raiz.position.y = 0.12; c.raiz.rotation.y = 0.8; c.raiz.traverse(o => { if (o.isMesh) { o.castShadow = true; } }); giroCarro.add(c.raiz); } catch (e) { } });
}
// arma da vitrine com a skin do Cofre
function armaVitrine(skin) {
  if (!vitrine) return;
  try {
    if (vitrine.userData.arma) vitrine.remove(vitrine.userData.arma);
    const arma = M3.criarArma('fuzilTatico'); arma.scale.setScalar(2.4); arma.rotation.y = -Math.PI / 2; arma.position.set(0.25, -0.05, 0.3);
    if (skin && M3.pintarArma) M3.pintarArma(arma, skin);
    vitrine.add(arma); vitrine.userData.arma = arma; vitrine.userData.skin = skin;
  } catch (e) { }
}
L3.armaSkin = skin => { if (!renderer) iniciar(); if (vitrine && vitrine.userData.skin !== skin) armaVitrine(skin); };
L3.virar = a => { giroMeu = a; };
// palmeira: tronco curvo em gomos e folhas compridas caídas
function palmeira(x, z, h, inc) {
  const g = new T3.Group(), mTronco = new T3.MeshStandardMaterial({ color: 0x8a6a4a, roughness: 0.95 }), mFolha = new T3.MeshStandardMaterial({ color: 0x3f8f3a, roughness: 0.8, side: T3.DoubleSide });
  const n = 9; let px = 0, py = 0;
  for (let i = 0; i < n; i++) {
    const k = i / n, r = 0.24 - k * 0.09, seg = new T3.Mesh(new T3.CylinderGeometry(r * 0.92, r, h / n * 1.05, 9), mTronco);
    const dx = Math.sin(k * 1.4) * inc * h * 0.12; seg.position.set(dx, py + h / n / 2, 0); seg.rotation.z = -inc * 0.35 * (k + 0.2); seg.castShadow = true; g.add(seg);
    const anel = new T3.Mesh(new T3.TorusGeometry(r * 0.98, 0.025, 5, 12), mTronco); anel.rotation.x = Math.PI / 2; anel.position.set(dx, py + h / n, 0); g.add(anel);
    py += h / n; px = dx;
  }
  // folha: plano curvado com recorte
  const folhaGeo = (() => { const L = h * 0.42, gg = new T3.PlaneGeometry(L, 0.9, 10, 2); const p = gg.attributes.position; for (let i = 0; i < p.count; i++) { const u = (p.getX(i) / L) + 0.5, w = Math.sin(Math.PI * Math.min(1, u * 1.2)) * (1 - u * 0.4); p.setY(i, p.getY(i) * w); p.setZ(i, -u * u * L * 0.55); } gg.translate(L / 2, 0, 0); gg.computeVertexNormals(); return gg; })();
  const copa = new T3.Group(); copa.position.set(px, py, 0); g.add(copa);
  for (let i = 0; i < 9; i++) { const f = new T3.Mesh(folhaGeo, mFolha); f.rotation.set(Math.PI / 2 - 0.15, 0, 0); const piv = new T3.Group(); piv.rotation.y = i / 9 * Math.PI * 2 + Math.random() * 0.3; piv.rotation.z = 0.15; f.castShadow = true; piv.add(f); copa.add(piv); }
  for (let i = 0; i < 4; i++) { const c = new T3.Mesh(new T3.SphereGeometry(0.16, 8, 6), new T3.MeshStandardMaterial({ color: 0x5a3e1b, roughness: 0.6 })); c.position.set(Math.cos(i * 1.6) * 0.22, -0.2, Math.sin(i * 1.6) * 0.22); copa.add(c); }
  g.position.set(x, 0, z); g.rotation.y = Math.random() * 6; g.userData.copa = copa; g.userData.fase = Math.random() * 6; palmeiras.push(g);
  return g;
}
// prédio pintado com janelas, toldo e letreiro
function predioColorido(x, z, w, h, d, cor, ry) {
  const g = new T3.Group();
  const tex = M3.tex(M3.tela2d(256, 256, (c, W, H) => { c.fillStyle = '#' + cor.toString(16).padStart(6, '0'); c.fillRect(0, 0, W, H); for (let yy = 30; yy < H - 70; yy += 60) for (let xx = 22; xx < W - 30; xx += 58) { c.fillStyle = '#1e2a3a'; c.fillRect(xx, yy, 34, 38); c.fillStyle = 'rgba(255,220,160,.55)'; c.fillRect(xx + 3, yy + 3, 28, 16); c.fillStyle = '#fff'; c.fillRect(xx - 3, yy + 38, 40, 5); } c.fillStyle = 'rgba(0,0,0,.2)'; c.fillRect(0, H - 70, W, 70); M3.grao(c, W, H, 16); }), 1, 1);
  const corpo = new T3.Mesh(new T3.BoxGeometry(w, h, d), new T3.MeshStandardMaterial({ map: tex, roughness: 0.85 })); corpo.position.y = h / 2; corpo.castShadow = corpo.receiveShadow = true; g.add(corpo);
  const toldo = new T3.Mesh(new T3.BoxGeometry(w * 0.8, 0.12, 1.4), new T3.MeshStandardMaterial({ color: 0xf8f4ec, roughness: 0.7 })); toldo.position.set(0, 2.6, d / 2 + 0.65); toldo.rotation.x = 0.2; g.add(toldo);
  const placa = new T3.Mesh(new T3.BoxGeometry(w * 0.6, 0.7, 0.12), new T3.MeshStandardMaterial({ color: 0x111827, emissive: [0xff4fa3, 0x4fd1ff, 0xffd84f, 0x7cff6b][Math.floor(Math.random() * 4)], emissiveIntensity: 1.4 })); placa.position.set(0, 3.5, d / 2 + 0.08); g.add(placa);
  const beiral = new T3.Mesh(new T3.BoxGeometry(w + 0.3, 0.3, d + 0.3), new T3.MeshStandardMaterial({ color: 0xf3efe6, roughness: 0.6 })); beiral.position.y = h + 0.15; g.add(beiral);
  g.position.set(x, 0, z); g.rotation.y = ry; return g;
}
const palmeiras = [];
let gestoAte = 0;
L3.gesto = () => { gestoAte = performance.now() / 1000 + 7; };
function ajustar() { if (!renderer) return; renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
L3.modo = m => { modo = m; };
// lista: [{nick, visual, nivel, lider, eu}]
let grupoChave = '';
L3.grupo = function (lista) {
  if (!renderer) iniciar();
  // só mostra o boneco realista: enquanto ele carrega, fica o aviso no pedestal
  if (!M3.real && !L3.forcar) { L3.esperando = true; L3._ini = L3._ini || performance.now(); if (!L3._tenta) L3._tenta = setInterval(() => { if (performance.now() - L3._ini > 20000) L3.forcar = true; if (M3.real || L3.forcar) { clearInterval(L3._tenta); L3._tenta = null; L3.esperando = false; window.LB && LB.atualizar(); } }, 250); return; }
  L3.esperando = false;
  const chave = JSON.stringify(lista.map(x => [x.nick, x.visual])) + M3.real;
  if (chave === grupoChave) { bonecos.forEach((b, i) => Object.assign(b.info, lista[i])); return; }
  grupoChave = chave;
  for (const b of bonecos) scene.remove(b.raiz);
  bonecos = lista.slice(0, 4).map((x, i) => {
    const b = M3.criarBoneco(1000 + i, -1, 'atirador', x.visual);
    b.raiz.position.set(POS[i][0], 0.145, POS[i][2]); b.raiz.rotation.y = i === 0 ? 0 : (i % 2 ? 0.35 : -0.35);
    b.raiz.traverse(o => { if (o.isMesh) o.castShadow = true; });
    scene.add(b.raiz); b.info = x; b.fase = i * 1.7; return b;
  });
};
L3.pronto = () => !!renderer;
const v3 = new T3.Vector3();
let ultimo = performance.now();
function laco(agora) {
  requestAnimationFrame(laco);
  const dt = Math.min(0.05, (agora - ultimo) / 1000); ultimo = agora;
  const ativo = J.tela === 'menu';
  renderer.domElement.style.visibility = ativo ? 'visible' : 'hidden';
  if (!ativo) { $('#lbVagas').innerHTML = ''; return; }
  const t = agora / 1000;
  const a = camAlvo[modo] || camAlvo.jogar;
  camP.lerp(v3.set(...a.p), Math.min(1, dt * 3)); camO.lerp(new T3.Vector3(...a.o), Math.min(1, dt * 3));
  camera.position.copy(camP); camera.lookAt(camO);
  bonecos.forEach((b, i) => {
    if (i === 0) b.raiz.rotation.y += ((giroMeu) - b.raiz.rotation.y) * Math.min(1, dt * 8);
    M3.poseLobby(b, t, b.fase, dt, i === 0 ? (t < gestoAte ? 'danca' : 'idle') : 'conversa');
    if (!b.real) b.raiz.position.y = 0.145;
  });
  for (const p of pedestais) p.children[1].material.emissiveIntensity = 2 + Math.sin(t * 2) * 0.6;
  for (const p of palmeiras) { const c = p.userData.copa; c.rotation.z = Math.sin(t * 0.9 + p.userData.fase) * 0.04; c.rotation.x = Math.cos(t * 0.7 + p.userData.fase) * 0.03; }
  if (vitrine && vitrine.userData.arma) vitrine.userData.arma.rotation.y = -Math.PI / 2 + Math.sin(t * 0.6) * 0.5;
  if (giroCarro) giroCarro.rotation.y = t * 0.15;
  faixas.forEach((m, i) => { m.opacity = 0.55 + 0.35 * Math.sin(t * 3 + i * 1.3); });
  renderer.render(scene, camera);
  // nomes e botões de "+" nas vagas livres
  const html = [];
  const proj = (x, y, z) => { v3.set(x, y, z).project(camera); return [(v3.x + 1) / 2 * innerWidth, (1 - v3.y) / 2 * innerHeight]; };
  if (L3.esperando) { const [sx, sy] = proj(0, 1.2, 0); html.push(`<div class="vaga nome" style="left:${sx}px;top:${sy}px">⏳ Carregando personagem…</div>`); }
  else if (modo === 'jogar') {
    POS.forEach(([x, , z], i) => {
      const b = bonecos[i];
      if (b) { const [sx, sy] = proj(x, 2.15, z); html.push(`<div class="vaga nome" style="left:${sx}px;top:${sy}px">${b.info.lider ? '👑 ' : ''}${escHtml(b.info.nick)}<small>Nv ${b.info.nivel || 1}</small></div>`); }
      else { const [sx, sy] = proj(x, 1.0, z); html.push(`<div class="vaga mais" data-convidar="1" style="left:${sx}px;top:${sy}px" title="Chamar amigo para o grupo">+</div>`); }
    });
  }
  const box = $('#lbVagas'), novo = html.join('');
  if (box._h !== novo) { box._h = novo; box.innerHTML = novo; for (const el of box.querySelectorAll('[data-convidar]')) el.onclick = () => window.LB && LB.abrirAba('amigos'); }
}
const escHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
})();
