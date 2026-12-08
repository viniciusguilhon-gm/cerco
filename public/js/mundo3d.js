'use strict';
// CERCO 3D: renderizador, céu, luz e a cidade (feita a partir do mapa compartilhado).
(() => {
const T3 = window.THREE, { tela2d, tex, grao, manchas, geo, mat, rng } = M3;
const R = M3.R;
const W3 = window.W3 = {};
const ox = S.OX, oy = S.OY, bx = S.BX;
// centro do posto e do galpão do desmanche (derivados das constantes do mapa)
const POC = { x: ox + S.POSTO_L.cx, y: oy + S.POSTO_L.cy }, DEC = { x: ox + S.DESM_L.cx, y: oy + S.DESM_L.cy };
const PRC = { x: ox + S.PRACA_L.cx, y: oy + S.PRACA_L.cy }, BNC = { x: ox + S.BANCO_L.cx, y: oy + S.BANCO_L.cy };
const TM = S.TILE * S.ESC, W = S.W, H = S.H, AX = W * TM, AZ = H * TM, CX = AX / 2, CZ = AZ / 2;
Object.assign(W3, { TM, AX, AZ });
W3.ALT = { casa: 4.2, banco: 4.6, base: 4.2, borda: 5.2, galpao: 4.8, construida: 2.5, baixa: 0.95 }; // pé-direito alto
const LAJE_M = () => S.LAJE * S.ESC; // piso do 2º andar (m)
const alto2 = (x, y) => { const a = base().andar ? base().andar[y * W + x] : 0; return a === 3 || a === 4; };
let qualidade = (J.cfg && J.cfg.qualidade) || 'media';
W3.qualidade = () => qualidade;

// ---------------- renderizador ----------------
// Luzes pontuais num laço de verdade, em vez de desenrolado. A cena tem 10 PointLights fixas (postes, clarão de tiro,
// efeitos: o número não pode mudar sem recompilar tudo), e o three.js copia o cálculo de cada uma dentro de TODO shader
// iluminado: ~60% do tempo de "Preparando a placa de vídeo" era compilar essas cópias. Nenhuma delas faz sombra, então
// o laço pode ser normal (a mesma conta, o mesmo resultado). Se um dia uma luz pontual fizer sombra, vale o original.
{
  const ck = T3.ShaderChunk, orig = ck.lights_fragment_begin.split('\r\n').join('\n');
  const ini = orig.indexOf('#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )'), fim = orig.indexOf('#pragma unroll_loop_end', ini);
  if (ini >= 0 && fim > ini && orig.indexOf('getPointLightInfo( pointLight, geometryPosition, directLight );', ini) < fim) {
    const laco = `#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct ) && !( defined( USE_SHADOWMAP ) && NUM_POINT_LIGHT_SHADOWS > 0 )
	PointLight pointLight;
	for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {
		pointLight = pointLights[ i ];
		getPointLightInfo( pointLight, geometryPosition, directLight );
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
#elif`;
    ck.lights_fragment_begin = orig.slice(0, ini) + laco + orig.slice(ini + 3);
  } else console.warn('three.js mudou: luzes pontuais continuam desenroladas');
}
const renderer = new T3.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = T3.SRGBColorSpace;
renderer.toneMapping = T3.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = T3.PCFSoftShadowMap; // borda da sombra suave
$('#palco').appendChild(renderer.domElement);
const scene = new T3.Scene();
const camera = new T3.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 900);
scene.add(camera);
const pmrem = new T3.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new T3.RoomEnvironment(), 0.04).texture;
Object.assign(W3, { renderer, scene, camera });
let composer = null, sol = null;
function aplicarQualidade() {
  const cf = J.cfg || {}, escala = cf.escala || 1;
  const pr = Math.min(devicePixelRatio || 1, qualidade === 'alta' ? 1.5 : qualidade === 'media' ? 1 : 0.75) * escala;
  renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight);
  const sombraAntes = renderer.shadowMap.enabled;
  renderer.shadowMap.enabled = qualidade !== 'baixa' && cf.sombras !== false;
  if (W3.grama) W3.grama.visible = qualidade !== 'baixa' && cf.grama !== false;
  const dv = { curta: 0.55, media: 1, longa: 1.6 }[cf.distancia || 'media']; camera.far = 900 * dv; camera.updateProjectionMatrix(); W3.distVista = dv; if (scene.fog && preset) scene.fog.far = preset.nLonge * dv;
  if (sol) { const n = qualidade === 'alta' ? 2048 : 1024; if (sol.shadow.mapSize.x !== n) { sol.shadow.mapSize.set(n, n); if (sol.shadow.map) { sol.shadow.map.dispose(); sol.shadow.map = null; } } }
  // recompilar os materiais congela a tela por segundos: só quando ligar/desligar sombra (o único caso que exige)
  if (sombraAntes !== renderer.shadowMap.enabled) scene.traverse(o => { if (o.material && !Array.isArray(o.material)) o.material.needsUpdate = true; });
  // pós-processamento (bloom + grade) só na alta: na média o quadro extra derruba o jogo para baixo de 100 FPS
  if (qualidade === 'alta' && T3.EffectComposer && T3.ShaderPass) {
    if (!composer) {
      const rt = new T3.WebGLRenderTarget(innerWidth, innerHeight, { type: T3.HalfFloatType, samples: 2 });
      composer = new T3.EffectComposer(renderer, rt);
      composer.addPass(new T3.RenderPass(scene, camera));
      W3.bloom = new T3.UnrealBloomPass(new T3.Vector2(innerWidth, innerHeight), 0.22, 0.45, 0.9); composer.addPass(W3.bloom);
      composer.addPass(new T3.ShaderPass(GRADE));
      composer.addPass(new T3.OutputPass());
    }
    W3.bloom.enabled = qualidade === 'alta';
    composer.setPixelRatio(pr); composer.setSize(innerWidth, innerHeight);
  }
}
// cores: mais saturação (principalmente no que está apagado), contraste leve e um tom quente de sol
const GRADE = {
  uniforms: { tDiffuse: { value: null }, sat: { value: 0.96 }, vib: { value: 0.0 }, contraste: { value: 1.1 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float sat, vib, contraste; varying vec2 vUv;
    void main(){ vec4 t = texture2D(tDiffuse, vUv); vec3 c = t.rgb;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)), s0 = mx > 0.0001 ? (mx - mn) / mx : 0.0;
      c = mix(vec3(l), c, sat + vib * (1.0 - s0));
      c = max(vec3(0.0), (c - 0.18) * contraste + 0.18);
      // sombra puxando para o azul-petróleo e luz para o âmbar (look de filme de ação), bem de leve
      float lc = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c *= mix(vec3(0.95, 1.0, 1.04), vec3(1.04, 1.0, 0.95), smoothstep(0.05, 0.6, lc));
      vec2 vq = vUv - 0.5; c *= 1.0 - dot(vq, vq) * 0.45;
      gl_FragColor = vec4(c, t.a); }`,
};
W3.aplicarQualidade = () => aplicarQualidade();
W3.trocarQualidade = q => { qualidade = q || (qualidade === 'alta' ? 'media' : qualidade === 'media' ? 'baixa' : 'alta'); localStorage.setItem('cerco_qualidade', qualidade); aplicarQualidade(); return qualidade; };
// sombra do sol: acompanha a câmera, mas sempre andando de pixel em pixel do mapa de sombra, medido no
// espaço da própria luz. Antes ela pulava de 4 em 4 m (um número quebrado de pixels): a cada pulo todas as
// bordas de sombra eram redesenhadas meio pixel para o lado e o chão "tremia" enquanto você andava.
let solAlvo = null;
const solR = new T3.Vector3(), solU = new T3.Vector3(), solP = new T3.Vector3(), CIMA = new T3.Vector3(0, 1, 0);
renderer.shadowMap.autoUpdate = false;
W3.render = () => {
  const alta = qualidade === 'alta';
  const alvo = solAlvo || camera.position;
  if (sol) {
    const sc = sol.shadow.camera, px = (sc.right - sc.left) / sol.shadow.mapSize.x;
    // eixos da câmera de sombra (os mesmos que o three.js monta olhando do sol para o alvo)
    solR.crossVectors(CIMA, solDir); if (solR.lengthSq() < 1e-6) solR.set(1, 0, 0); solR.normalize();
    solU.crossVectors(solDir, solR).normalize();
    solP.set(alvo.x, 0, alvo.z);
    const r = Math.round(solP.dot(solR) / px) * px, u = Math.round(solP.dot(solU) / px) * px, f = solP.dot(solDir);
    solP.copy(solR).multiplyScalar(r).addScaledVector(solU, u).addScaledVector(solDir, f);
    sol.target.position.copy(solP); sol.position.copy(solP).addScaledVector(solDir, 140);
    sol.target.updateMatrixWorld();
    renderer.shadowMap.needsUpdate = true; // todo quadro: sombra intercalada faz o boneco correndo "tremer"
  } else {
    renderer.shadowMap.needsUpdate = false;
  }
  if (alta && composer) composer.render(); else renderer.render(scene, camera);
};
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); aplicarQualidade(); });

// ---------------- céu e luz ----------------
const PRESETS = {
  dia:   { sol: [-0.5, 0.62, -0.42], solCor: 0xfff1dc, solI: 3.6, hemiC: 0xc6d6ea, hemiG: 0x4a5236, hemiI: 0.95, topo: 0x3a6fb4, horiz: 0xc9d7e3, nevoa: 0xbfcad3, nPerto: 55, nLonge: 360, exp: 1.12, nuvens: 1.0, estrelas: 0, noite: 0 },
  tarde: { sol: [-0.85, 0.22, 0.45], solCor: 0xffbd85, solI: 3.0, hemiC: 0xe6c3a6, hemiG: 0x45432c, hemiI: 0.8, topo: 0x44599a, horiz: 0xe3ac85, nevoa: 0xcfa58c, nPerto: 70, nLonge: 320, exp: 1.05, nuvens: 0.85, estrelas: 0, noite: 0.4 },
  noite: { sol: [0.4, 0.75, 0.3], solCor: 0x9ab8ff, solI: 0.5, hemiC: 0x3a4d75, hemiG: 0x15161a, hemiI: 0.55, topo: 0x030712, horiz: 0x1b2442, nevoa: 0x111a2e, nPerto: 30, nLonge: 170, exp: 1.3, nuvens: 0.3, estrelas: 1, noite: 1 },
};
const ceuMat = new T3.ShaderMaterial({
  side: T3.BackSide, depthWrite: false, fog: false,
  uniforms: { topo: { value: new T3.Color() }, horiz: { value: new T3.Color() }, chao: { value: new T3.Color() }, solDir: { value: new T3.Vector3(0, 1, 0) }, solCor: { value: new T3.Color() }, nuvens: { value: 0.8 }, estrelas: { value: 0 }, tempo: { value: 0 } },
  vertexShader: 'varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }',
  fragmentShader: `uniform vec3 topo, horiz, chao, solDir, solCor; uniform float nuvens, estrelas, tempo; varying vec3 vDir;
    float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
    float ns(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x), mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x), f.y); }
    float fbm(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<3;i++){ v+=a*ns(p); p*=2.03; a*=0.5; } return v; }
    void main(){ vec3 d = normalize(vDir); float h = d.y;
      vec3 c = mix(horiz, topo, pow(clamp(h,0.0,1.0), 0.55));
      if (h < 0.0) c = mix(horiz, chao, clamp(-h*5.0, 0.0, 1.0));
      float s = max(dot(d, normalize(solDir)), 0.0);
      c += solCor * (pow(s, 900.0) * 30.0 + pow(s, 10.0) * 0.35);
      if (h > 0.0) {
        vec2 uv = d.xz / (h + 0.12) * 1.3 + vec2(tempo*0.004, tempo*0.002);
        // nuvens fofas: bem brancas por cima, sombreadas por baixo
        float n = fbm(uv * 0.8); float cl = smoothstep(0.5, 0.72, n) * nuvens * smoothstep(0.0, 0.22, h);
        float sombraN = smoothstep(0.55, 0.9, fbm(uv * 0.8 + vec2(0.06, 0.04)));
        vec3 cn = mix(vec3(1.0, 1.0, 1.02), mix(horiz, vec3(0.72, 0.78, 0.9), 0.5), sombraN * 0.55) + solCor * 0.08; c = mix(c, cn, cl);
        float st = step(0.9975, h2(floor(d.xz / (h + 0.3) * 260.0))) * estrelas * smoothstep(0.05, 0.4, h); c += vec3(st) * (1.0 - cl);
      }
      gl_FragColor = vec4(c, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});
const ceu = new T3.Mesh(new T3.SphereGeometry(600, 32, 16), ceuMat); ceu.frustumCulled = false; ceu.renderOrder = -10; scene.add(ceu);
const hemi = new T3.HemisphereLight(0xc4dcff, 0x5e5444, 0.8); scene.add(hemi);
sol = new T3.DirectionalLight(0xfff1d8, 3); sol.castShadow = true;
sol.shadow.mapSize.set(2048, 2048); sol.shadow.bias = -0.0004; sol.shadow.normalBias = 0.035;
Object.assign(sol.shadow.camera, { left: -38, right: 38, top: 38, bottom: -38, near: 1, far: 300 });
scene.add(sol); scene.add(sol.target);
scene.fog = new T3.Fog(0xc2d3e3, 90, 420);
let preset = PRESETS.dia, solDir = new T3.Vector3(0, 1, 0);
const lampadas = [], noturnos = [];
W3.noite = () => preset.noite;
W3.aplicarPreset = function (nome) {
  preset = PRESETS[nome] || PRESETS.dia;
  solDir = new T3.Vector3(...preset.sol).normalize();
  sol.color.setHex(preset.solCor); sol.intensity = preset.solI;
  hemi.color.setHex(preset.hemiC); hemi.groundColor.setHex(preset.hemiG); hemi.intensity = preset.hemiI;
  const u = ceuMat.uniforms; u.topo.value.setHex(preset.topo); u.horiz.value.setHex(preset.horiz); u.solDir.value.copy(solDir);
  u.solCor.value.setHex(preset.solCor).multiplyScalar(nome === 'noite' ? 0.3 : 1); u.nuvens.value = preset.nuvens; u.estrelas.value = preset.estrelas;
  u.chao.value.setHex(preset.nevoa).multiplyScalar(0.5);
  aguaU.topo.value.setHex(preset.topo); aguaU.horiz.value.setHex(preset.horiz); aguaU.solDir.value.copy(solDir); aguaU.solCor.value.setHex(preset.solCor); aguaU.noite.value = preset.noite;
  scene.fog.color.setHex(preset.nevoa); scene.fog.near = preset.nPerto; scene.fog.far = preset.nLonge * (W3.distVista || 1);
  renderer.toneMappingExposure = preset.exp; W3.expBase = preset.exp; scene.environmentIntensity = nome === 'noite' ? 0.12 : 0.38;
  for (const l of lampadas) l.bulbo.emissiveIntensity = preset.noite > 0 ? 3 : 0.1;
  for (const m of noturnos) m.emissiveIntensity = Math.max(m.userData.min || 0, (m.userData.max || 1.4) * preset.noite);
};
// a sombra acompanha a câmera (o mapa é grande)
// postes: bulbos emissivos ficam acesos à noite em todos; PointLights reais só nos N mais perto (performance).
// O NÚMERO de luzes na cena tem que ser fixo desde a carga: no three.js cada luz entra no shader de todo
// material, e acender/apagar (visible) ou criar uma luz nova recompila TODOS os shaders (tela congelada).
// Então: poste não tem luz própria, o pool fica sempre visível (só a intensidade muda) e efeitos do jogo
// (baú lendário, sirene de assalto) usam as luzes fixas de W3.luzFixa.
const poolLuz = []; for (let i = 0; i < 4; i++) { const l = new T3.PointLight(0xffd9a0, 0, 32, 1.6); scene.add(l); poolLuz.push(l); }
const luzesFixas = []; for (let i = 0; i < 2; i++) { const l = new T3.PointLight(0xffffff, 0, 10, 2); scene.add(l); luzesFixas.push(l); }
W3.luzFixa = i => luzesFixas[i];
let proxPool = 0;
function atualizarPool(alvo) {
  const agora = performance.now(); if (agora < proxPool) return; proxPool = agora + 250;
  const perto = lampadas.filter(l => l.pos && (preset.noite > 0 || l.tunel)).sort((a, b) => a.pos.distanceToSquared(alvo) - b.pos.distanceToSquared(alvo)).slice(0, poolLuz.length);
  poolLuz.forEach((p, i) => { const l = perto[i]; if (l) { p.position.copy(l.pos); p.distance = Math.max(l.alc || 28, 30); p.intensity = l.tunel ? 30 : preset.noite * 55; } else p.intensity = 0; });
}
W3.atualizarSol = function (alvo) {
  atualizarPool(alvo); W3.cortarGrama && W3.cortarGrama(alvo);
  solAlvo = alvo; // posição do sol é aplicada em W3.render, junto com o mapa de sombra
  ceu.position.copy(camera.position);
};
W3.tempoVento = { value: 0 };
W3.tempoCeu = t => { ceuMat.uniforms.tempo.value = t; aguaU.tempo.value = t; W3.tempoVento.value = t; };

// ---------------- texturas ----------------
// cores bem distintas entre casas vizinhas (reboco / pintura de fachada)
const REBOCOS = [ // casas pintadas do interior do Maranhão (Santa Rita - MA): cores vivas, um pouco desbotadas de sol
  '#d9b65a', '#8fb3c4', '#9cc7b4', '#d99a82', '#b7a3c4', '#ece4d2', '#d08a4e', '#8fae74',
  '#e2c98e', '#7fa1b8', '#c98a8a', '#b9c78a', '#e0b07a', '#a6c2cf', '#cfa0b4', '#d4c48e',
];
function texReboco(cor, i) {
  return tela2d(256, 640, (g, w, h) => {
    g.fillStyle = cor; g.fillRect(0, 0, w, h);
    manchas(g, w, h, 10, 'rgba(0,0,0,.06)', 20, 80); manchas(g, w, h, 6, 'rgba(255,255,255,.08)', 20, 60);
    const gr = g.createLinearGradient(0, h * 0.75, 0, h); gr.addColorStop(0, 'rgba(60,45,30,0)'); gr.addColorStop(1, 'rgba(60,45,30,.35)'); g.fillStyle = gr; g.fillRect(0, h * 0.7, w, h * 0.3);
    g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(0, h - 44, w, 44); g.fillStyle = 'rgba(255,255,255,.15)'; g.fillRect(0, h - 46, w, 2);
    for (let k = 0; k < 2; k++) { if (R() < 0.4) { g.strokeStyle = 'rgba(70,60,50,.25)'; g.lineWidth = 1; g.beginPath(); let x = R() * w, y = R() * h * 0.6; g.moveTo(x, y); for (let s = 0; s < 6; s++) { x += (R() - 0.5) * 20; y += 8 + R() * 14; g.lineTo(x, y); } g.stroke(); } }
    if (i % 4 === 1) { g.fillStyle = 'rgba(0,0,0,.05)'; for (let y = 0; y < h - 50; y += 8) g.fillRect(0, y, w, 1); }
    grao(g, w, h, 12);
  });
}
function texTijolo() {
  return tela2d(256, 640, (g, w, h) => {
    g.fillStyle = '#8f877c'; g.fillRect(0, 0, w, h);
    const bw = 64, bh = 16;
    for (let y = 0, r = 0; y < h; y += bh, r++) for (let x = -(r % 2) * bw / 2; x < w; x += bw) { const t = 0.75 + R() * 0.35; g.fillStyle = `rgb(${158 * t | 0},${78 * t | 0},${55 * t | 0})`; g.fillRect(x + 1.5, y + 1.5, bw - 3, bh - 3); }
    manchas(g, w, h, 6, 'rgba(40,30,25,.25)', 30, 90); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, h - 40, w, 40); grao(g, w, h, 20);
  });
}
function texConcreto(faixa) {
  return tela2d(256, 640, (g, w, h) => {
    g.fillStyle = '#9a9b98'; g.fillRect(0, 0, w, h);
    manchas(g, w, h, 14, 'rgba(60,60,55,.18)', 20, 80); manchas(g, w, h, 8, 'rgba(255,255,255,.08)', 20, 60);
    g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(0, 0, 2, h); g.fillRect(0, h * 0.5, w, 2);
    for (let i = 0; i < 4; i++) { g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.arc(40 + (i % 2) * 176, h * (0.25 + Math.floor(i / 2) * 0.5), 4, 0, 7); g.fill(); }
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(30,30,30,.25)'); gr.addColorStop(0.2, 'rgba(0,0,0,0)'); gr.addColorStop(0.85, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(40,35,25,.4)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    if (faixa) { g.fillStyle = faixa; g.fillRect(0, h * 0.6, w, h * 0.08); g.fillStyle = 'rgba(255,255,255,.6)'; g.fillRect(0, h * 0.6, w, 3); }
    grao(g, w, h, 24);
  });
}
function texPedra() {
  return tela2d(256, 726, (g, w, h) => {
    g.fillStyle = '#d8d2c4'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 60) { g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, y, w, 3); g.fillStyle = 'rgba(255,255,255,.3)'; g.fillRect(0, y + 3, w, 2); }
    g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(0, 0, 3, h); manchas(g, w, h, 10, 'rgba(120,110,90,.15)', 20, 70);
    g.fillStyle = '#a08a55'; g.fillRect(0, h - 70, w, 70); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, h - 70, w, 4); grao(g, w, h, 12);
  });
}
function texMetal() {
  return tela2d(256, 512, (g, w, h) => {
    g.fillStyle = '#8b8f94'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) { const gr = g.createLinearGradient(x, 0, x + 16, 0); gr.addColorStop(0, 'rgba(0,0,0,.25)'); gr.addColorStop(0.5, 'rgba(255,255,255,.18)'); gr.addColorStop(1, 'rgba(0,0,0,.25)'); g.fillStyle = gr; g.fillRect(x, 0, 16, h); }
    manchas(g, w, h, 12, 'rgba(120,60,20,.25)', 10, 50); grao(g, w, h, 16);
  });
}
const PICHO = ['CERCO', 'ZN', '$$$', 'RUA', 'BONDE', 'VILA', 'TMJ', 'CRIA', 'QG', '011', '021'];
function texMuro(i) {
  return tela2d(256, 980, (g, w, h) => {
    g.fillStyle = '#8b8a85'; g.fillRect(0, 0, w, h);
    for (let y = 0, r = 0; y < h; y += 42, r++) for (let x = -(r % 2) * 64; x < w; x += 128) { const t = 0.85 + R() * 0.25; g.fillStyle = `rgb(${150 * t | 0},${148 * t | 0},${140 * t | 0})`; g.fillRect(x + 2, y + 2, 124, 38); }
    const cores = ['#e11d48', '#2563eb', '#16a34a', '#f59e0b', '#a855f7', '#0ea5e9', '#f8fafc', '#111'];
    if (i % 3 !== 2) {
      g.save(); g.translate(w / 2, h * 0.75); g.rotate((R() - 0.5) * 0.3);
      const t = PICHO[i % PICHO.length], c1 = cores[i % cores.length], c2 = cores[(i * 3 + 1) % cores.length];
      g.font = `900 ${t.length > 3 ? 60 : 90}px Impact, Arial Black, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = 14; g.strokeStyle = '#111'; g.strokeText(t, 0, 0); g.lineWidth = 6; g.strokeStyle = c2; g.strokeText(t, 0, 0); g.fillStyle = c1; g.fillText(t, 0, 0); g.restore();
    }
    manchas(g, w, h, 8, 'rgba(30,30,20,.22)', 20, 70); grao(g, w, h, 22);
  });
}
function texTelha() {
  return tex(tela2d(256, 256, (g, w, h) => {
    g.fillStyle = '#8a3b22'; g.fillRect(0, 0, w, h);
    for (let y = 0, r = 0; y < h; y += 32, r++) for (let x = -(r % 2) * 16; x < w; x += 32) {
      const t = 0.8 + R() * 0.3, gr = g.createLinearGradient(x, 0, x + 32, 0);
      gr.addColorStop(0, `rgb(${120 * t | 0},${45 * t | 0},${25 * t | 0})`); gr.addColorStop(0.5, `rgb(${190 * t | 0},${85 * t | 0},${50 * t | 0})`); gr.addColorStop(1, `rgb(${120 * t | 0},${45 * t | 0},${25 * t | 0})`);
      g.fillStyle = gr; g.fillRect(x, y, 32, 30); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x, y + 28, 32, 4);
    }
    manchas(g, w, h, 10, 'rgba(40,40,30,.25)', 10, 40); grao(g, w, h, 16);
  }), 1, 1);
}
function texTabuas(corBase) {
  return tela2d(128, 256, (g, w, h) => {
    for (let y = 0; y < h; y += 32) { const t = 0.75 + R() * 0.35, c = new T3.Color(corBase); g.fillStyle = `rgb(${c.r * 255 * t | 0},${c.g * 255 * t | 0},${c.b * 255 * t | 0})`; g.fillRect(0, y, w, 30); g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(0, y + 30, w, 2);
      for (let k = 0; k < 6; k++) { g.fillStyle = 'rgba(40,20,5,.2)'; g.fillRect(R() * w, y + R() * 28, 10 + R() * 30, 1); } g.fillStyle = '#333'; g.fillRect(6, y + 12, 4, 4); g.fillRect(w - 10, y + 12, 4, 4); }
    grao(g, w, h, 18);
  });
}
const texBola = new T3.CanvasTexture(tela2d(64, 64, (g) => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); }));
W3.texBola = texBola;
function texPlaca(txt, c1, c2, w = 512, h = 128, corTxt = '#fff', corBorda = 'rgba(255,255,255,.7)') {
  return tela2d(w, h, (g) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, c1); gr.addColorStop(1, c2); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.strokeStyle = corBorda; g.lineWidth = Math.max(6, h * 0.05); g.strokeRect(h * 0.04, h * 0.04, w - h * 0.08, h - h * 0.08);
    let fs = h * 0.5; g.font = `900 ${fs}px Segoe UI, Arial Black`; while (g.measureText(txt).width > w * 0.9 && fs > 10) { fs -= 2; g.font = `900 ${fs}px Segoe UI, Arial Black`; }
    g.fillStyle = corTxt; g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 8; g.fillText(txt, w / 2, h / 2 + 4);
  });
}
W3.texPlaca = texPlaca;
function carregarImg(src) {
  return new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.crossOrigin = 'anonymous'; i.src = src; });
}
function texOutdoorSoftlar(logo) {
  return tela2d(2048, 1024, (g, w, h) => {
    const fundo = g.createLinearGradient(0, 0, 0, h);
    fundo.addColorStop(0, '#0c4a8c'); fundo.addColorStop(0.55, '#0a3a72'); fundo.addColorStop(1, '#072a54');
    g.fillStyle = fundo; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(0, 0, w, 18); g.fillRect(0, h - 18, w, 18);
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 10; g.strokeRect(28, 28, w - 56, h - 56);
    if (logo) {
      const s = Math.min(h * 0.72, w * 0.34); g.drawImage(logo, w * 0.07, (h - s) / 2, s, s);
    } else {
      g.beginPath(); g.arc(w * 0.24, h * 0.5, h * 0.28, 0, Math.PI * 2); g.fillStyle = '#1259a8'; g.fill();
      g.fillStyle = '#fff'; g.font = '900 64px Segoe UI, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('🏠', w * 0.24, h * 0.5);
    }
    const tx = logo ? w * 0.62 : w * 0.68;
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 14;
    g.font = `900 ${Math.floor(h * 0.22)}px Segoe UI, Arial Black, sans-serif`;
    const soft = 'soft', lar = 'lar', fs = Math.floor(h * 0.22);
    g.font = `900 ${fs}px Segoe UI, Arial Black, sans-serif`;
    const twSoft = g.measureText(soft).width, twLar = g.measureText(lar).width, total = twSoft + twLar;
    g.fillStyle = '#4db0ff'; g.fillText(soft, tx - total / 2 + twSoft / 2, h * 0.38);
    g.fillStyle = '#ffffff'; g.fillText(lar, tx - total / 2 + twSoft + twLar / 2, h * 0.38);
    g.shadowBlur = 0;
    g.fillStyle = 'rgba(255,255,255,.95)'; g.font = `600 ${Math.floor(h * 0.07)}px Segoe UI, Arial`; g.letterSpacing = '8px';
    g.fillText('móveis on-line', tx, h * 0.55);
    g.fillStyle = 'rgba(180,220,255,.9)'; g.font = `700 ${Math.floor(h * 0.055)}px Segoe UI, Arial`;
    g.fillText('Sua casa completa. Entrega rápida.', tx, h * 0.72);
    g.fillStyle = '#ffd24a'; g.font = `800 ${Math.floor(h * 0.048)}px Segoe UI, Arial`;
    g.fillText('www.softlar.com.br', tx, h * 0.84);
  });
}
function texOutdoorMilton(foto) {
  return tela2d(2048, 1024, (g, w, h) => {
    const fundo = g.createLinearGradient(0, 0, w, h);
    fundo.addColorStop(0, '#0a3d8c'); fundo.addColorStop(0.5, '#0c5bb8'); fundo.addColorStop(1, '#08306e');
    g.fillStyle = fundo; g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffd200'; g.fillRect(0, 0, w, 48); g.fillRect(0, h - 48, w, 48);
    g.fillStyle = '#ffffff'; g.fillRect(0, 48, w, 10); g.fillRect(0, h - 58, w, 10);
    // foto do prefeito (esquerda) — reserva a faixa; textos ficam à direita dela
    const fx = w * 0.035, fy = h * 0.14, fw = w * 0.26, fh = h * 0.72;
    g.fillStyle = '#ffd200'; g.fillRect(fx - 8, fy - 8, fw + 16, fh + 16);
    g.fillStyle = '#ffffff'; g.fillRect(fx - 3, fy - 3, fw + 6, fh + 6);
    if (foto) {
      const s = Math.max(fw / foto.width, fh / foto.height);
      const sw = fw / s, sh = fh / s, sx = (foto.width - sw) / 2, sy = Math.max(0, (foto.height - sh) * 0.12);
      g.drawImage(foto, sx, sy, sw, sh, fx, fy, fw, fh);
    } else {
      g.fillStyle = '#1e5fad'; g.fillRect(fx, fy, fw, fh);
      g.fillStyle = '#fff'; g.font = `900 ${Math.floor(h * 0.12)}px Segoe UI`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('👤', fx + fw / 2, fy + fh / 2);
    }
    // textos só na área livre (entre foto e número)
    const x0 = fx + fw + w * 0.04, x1 = w * 0.76, tx = (x0 + x1) / 2, maxW = x1 - x0;
    const caber = (txt, tamanho, familia) => {
      let t = tamanho;
      do { g.font = `900 ${t}px ${familia}`; if (g.measureText(txt).width <= maxW) return t; t -= 4; } while (t > 28);
      return t;
    };
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 12;
    g.fillStyle = '#ffffff';
    g.font = `900 ${caber('VOTE CERTO', Math.floor(h * 0.11), 'Segoe UI, Arial Black, sans-serif')}px Segoe UI, Arial Black, sans-serif`;
    g.fillText('VOTE CERTO', tx, h * 0.22);
    g.fillStyle = '#ffd200';
    g.font = `900 ${caber('DR MILTON GONÇALVES', Math.floor(h * 0.09), 'Segoe UI, Arial Black, sans-serif')}px Segoe UI, Arial Black, sans-serif`;
    g.fillText('DR MILTON GONÇALVES', tx, h * 0.40);
    g.fillStyle = '#ffffff';
    g.font = `800 ${caber('PREFEITO DE SANTA RITA', Math.floor(h * 0.065), 'Segoe UI, Arial Black, sans-serif')}px Segoe UI, Arial Black, sans-serif`;
    g.fillText('PREFEITO DE SANTA RITA', tx, h * 0.56);
    g.shadowBlur = 0;
    g.fillStyle = 'rgba(255,255,255,.96)';
    g.font = `800 ${caber('VAMOS EM FRENTE', Math.floor(h * 0.055), 'Segoe UI, Arial')}px Segoe UI, Arial`;
    g.fillText('VAMOS EM FRENTE', tx, h * 0.72);
    // 33: anel branco, miolo azul, número branco
    const cx = w * 0.88, cy = h * 0.5, r = h * 0.22;
    g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fillStyle = '#ffffff'; g.fill();
    g.beginPath(); g.arc(cx, cy, r * 0.82, 0, Math.PI * 2); g.fillStyle = '#0a3d8c'; g.fill();
    g.fillStyle = '#ffffff'; g.font = `900 ${Math.floor(h * 0.22)}px Segoe UI, Arial Black, sans-serif`;
    g.fillText('33', cx, cy + 6);
  });
}

// ---------------- mundo ----------------
const solidos = [], telhados = [];
W3.solidos = solidos; W3.telhados = telhados;
let pronto = false;
const base = () => J.base;
const F = (x, y) => (x < 0 || y < 0 || x >= W || y >= H) ? -1 : base().floor[y * W + x];
const SB = (x, y) => (x < 0 || y < 0 || x >= W || y >= H) ? 1 : base().solid[y * W + x];
const parede = (x, y) => { const s = SB(x, y); return s === 1 || s === 5; };
const borda = (x, y) => x === 0 || y === 0 || x === W - 1 || y === H - 1;
W3.alturaParede = function (tx, ty) {
  if (borda(tx, ty)) return W3.ALT.borda;
  if (alto2(tx, ty)) return W3.ALT.casa * 2; // sobrado: parede vai até o 2º andar
  const f = F(tx, ty); return f === 5 ? W3.ALT.banco : f === 8 ? W3.ALT.galpao : W3.ALT.casa;
};
// monta o mapa em etapas (dá uma respirada entre elas). O lobby já chama isso em segundo plano,
// então quando a pessoa aperta JOGAR o mapa normalmente já está pronto.
let construindo = null;
W3.progresso = 0;
const respira = () => new Promise(r => setTimeout(r, 0));
function avisoCarga(txt, p) {
  if (p != null) W3.progresso = Math.max(W3.progresso || 0, p);
  const car = document.querySelector('#carregando');
  if (car) car.style.display = 'flex';
  const n = Math.min(100, Math.round((W3.progresso || 0) * 100));
  const el = document.querySelector('#cargaTxt'), bar = document.querySelector('#cargaBarra'), pct = document.querySelector('#cargaPct');
  if (el && txt) el.textContent = txt;
  if (bar) bar.style.width = n + '%';
  if (pct) pct.textContent = n + '%';
}
function esconderCarga() {
  const car = document.querySelector('#carregando');
  if (car) car.style.display = 'none';
}
W3.avisoCarga = avisoCarga;
W3.construir = function () {
  if (pronto) return Promise.resolve();
  if (construindo) return construindo;
  construindo = (async () => {
    // tempo de cada etapa (W3.tempos no console): para achar o que trava a carga
    const tIni = performance.now(); W3.tempos = [];
    const marca = (nome, t0) => W3.tempos.push([nome, Math.round(performance.now() - t0)]);
    // a tela de carregamento pinta um quadro antes do trabalho pesado
    avisoCarga('Preparando o mapa…', 0.02);
    await respira();
    if (!J.base) { avisoCarga('Gerando o relevo…', 0.04); const t0 = performance.now(); J.base = S.criarMapa(); marca('criarMapa', t0); await respira(); }
    const etapas = [
      ['Marcando os prédios…', rotularPredios],
      ['Pintando o chão…', pintarChao],
      null,
      ['Levantando as paredes…', construirParedes],
      ['Pintando as fachadas…', construirFachadas],
      ['Colocando os telhados…', construirTelhados],
      ['Levantando outdoors…', construirOutdoors],
      ['Montando os sobrados…', construirSobrados],
      ['Posto, banco e lojas…', construirEspeciais],
      ['Plantando a grama…', construirGrama],
      ['Lago, trilho e estação…', construirLagoFerrovia],
      ['Fechando os arredores…', construirEntorno],
      null,
    ];
    let ini = 0;
    for (let i = 0; i < etapas.length; i++) {
      if (i === 2) ini = scene.children.length;
      else if (i === etapas.length - 1) { avisoCarga('Juntando os prédios…', 0.72); const t0 = performance.now(); await mesclarNovos(ini); marca('mesclar', t0); }
      else { avisoCarga(etapas[i][0], (i + 1) / (etapas.length + 3)); const t0 = performance.now(); const r = etapas[i][1](); if (r && r.then) await r; marca(etapas[i][0], t0); }
      await respira();
    }
    avisoCarga('Trazendo árvores e postes…', 0.84);
    let t0 = performance.now();
    M3.carregarCarros();
    await carregarModelos(); marca('modelos + montarCidade', t0);
    aplicarQualidade();
    avisoCarga('Preparando a placa de vídeo…', 0.96);
    t0 = performance.now();
    // compila aqui (na tela de carga) também os shaders de carro e de boneco com colete, mochila e capacete:
    // antes isso ficava para o primeiro quadro da partida e congelava a tela ao entrar
    const extras = [];
    try {
      const tw = performance.now();
      await Promise.race([Promise.all([M3.carregarCarros(), M3._carga || null]), new Promise(r => setTimeout(r, 15000))]);
      marca('esperar carros e bonecos', tw);
      for (const t of ['esportivo', 'sedan', 'suv', 'van', 'police']) extras.push(M3.criarCarro(t).raiz);
      for (const corpo of ['masculino', 'feminino']) {
        const b = M3.criarBoneco(99990 + extras.length, 0, 'atirador', Object.assign(S.visualPadrao(), { corpo }));
        M3.animarBoneco(b, { x: 0, y: 0, z: 0, vivo: true, fl: 64 | 32, colete: 50, cash: 500, ang: 0, item: 'pistola' }, 0.016, 0, false, 0);
        extras.push(b.raiz);
      }
    } catch (e) { console.warn('pré-compilação parcial', e); }
    for (const o of extras) { o.position.set(camera.position.x, 0, camera.position.z); scene.add(o); }
    const tc = performance.now();
    try { if (renderer.compileAsync) await renderer.compileAsync(scene, camera); else renderer.compile(scene, camera); } catch (e) { /* o primeiro quadro compila o que faltar */ }
    for (const o of extras) scene.remove(o);
    marca('compileAsync', tc);
    marca('compilar shaders', t0);
    avisoCarga('Entrando na cidade…', 1);
    marca('TOTAL', tIni);
    pronto = true;
    // no lobby a tela some sozinha; no jogo quem esconde é o início da partida
    if (J.tela !== 'jogo') esconderCarga();
  })();
  return construindo;
};
// cada prédio recebe um estilo (cor de reboco, tijolo…)
let rotulo = null;
function rotularPredios() {
  rotulo = new Int16Array(W * H).fill(-1); let n = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, f = F(x, y); if (rotulo[i] >= 0 || ![2, 5].includes(f)) continue;
    const fila = [i]; rotulo[i] = n;
    while (fila.length) { const c = fila.pop(), cx = c % W, cy = (c / W) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = cx + dx, ny = cy + dy, j = ny * W + nx; if (F(nx, ny) === f && rotulo[j] < 0) { rotulo[j] = n; fila.push(j); } } }
    n++;
  }
}
function estiloParede(x, y) {
  if (borda(x, y)) return 'borda';
  const f = F(x, y);
  if (f === 5) return 'banco';
  if (f === 3) return 'base0'; if (f === 4) return 'base1';
  if (f === 8) return 'galpao';
  if (f === 2 && x >= S.ESTACAO.x0 && x <= S.ESTACAO.x1 && y >= S.ESTACAO.y0 && y <= S.ESTACAO.y1) return 'estacao'; // amarelo da Estação Carema
  if (f === 2) {
    const r = Math.max(0, rotulo[y * W + x]);
    const e = (r * 7 + 3) % (REBOCOS.length + 3);
    return e < 2 ? 'tijolo' : 'reboco' + ((r * 3 + e) % REBOCOS.length);
  }
  return 'muro' + ((x * 7 + y * 3) % 6);
}
// ---------- texturas de foto (Poly Haven, CC0): cor + relevo + aspereza ----------
const carregadorTex = new T3.TextureLoader(), PBR = {};
W3.realista = () => !(J.cfg && J.cfg.qualidade === 'baixa');
function pbr(id) {
  if (PBR[id]) return PBR[id];
  const ld = n => {
    const t = carregadorTex.load(`texturas/${id}/${n}.jpg`);
    t.wrapS = t.wrapT = T3.RepeatWrapping;
    t.anisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy());
    t.generateMipmaps = true; t.minFilter = T3.LinearMipmapLinearFilter; t.magFilter = T3.LinearFilter;
    return t;
  };
  const map = ld('cor'); map.colorSpace = T3.SRGBColorSpace;
  return (PBR[id] = { map, normalMap: ld('normal'), roughnessMap: ld('rugosidade') });
}
function matPbr(id, extra) { return new T3.MeshStandardMaterial(Object.assign({}, pbr(id), { roughness: 1, normalScale: new T3.Vector2(1, 1) }, extra || {})); }
const matParede = {};
function materialDe(k) {
  if (matParede[k]) return matParede[k];
  if (W3.realista()) {
    if (k === 'tijolo') return (matParede[k] = matPbr('red_brick_03'));
    if (k.startsWith('reboco')) return (matParede[k] = matPbr('painted_plaster_wall', { color: new T3.Color(REBOCOS[+k.slice(6)]).multiplyScalar(1.05) }));
    if (k === 'borda' || k.startsWith('muro')) return (matParede[k] = matPbr('concrete_wall_008', { color: k === 'borda' ? 0xb8b3aa : [0xc2bcb0, 0xb5ae9f, 0xadb1b3, 0xbcb09c, 0xb3b3ad, 0xa8a195][+k.slice(4) || 0] }));
    if (k === 'base0' || k === 'base1') return (matParede[k] = matPbr('concrete_wall_008', { color: k === 'base0' ? 0x8e9aab : 0xab9189 }));
    if (k === 'galpao') return (matParede[k] = matPbr('metal_plate', { metalness: 0.55, roughness: 0.42, color: 0xc8cdd2 }));
    if (k === 'banco') return (matParede[k] = matPbr('painted_plaster_wall', { color: 0xffd21f })); // amarelo do Banco do Brasil
    if (k === 'estacao') return (matParede[k] = matPbr('painted_plaster_wall', { color: 0xf3cf62 }));
  }
  let c;
  if (k === 'borda') c = texConcreto(); else if (k === 'banco') c = texReboco('#f6c800', 0); else if (k === 'estacao') c = texReboco('#ecc757', 0); else if (k === 'base0') c = texConcreto('#2a62c9'); else if (k === 'base1') c = texConcreto('#c02f2f');
  else if (k === 'galpao') c = texMetal(); else if (k === 'tijolo') c = texTijolo(); else if (k.startsWith('reboco')) c = texReboco(REBOCOS[+k.slice(6)], +k.slice(6)); else c = texMuro(+k.slice(4));
  return (matParede[k] = new T3.MeshStandardMaterial({ map: tex(c), roughness: k === 'galpao' ? 0.5 : 0.88, metalness: k === 'galpao' ? 0.5 : 0 }));
}

// chão com foto de verdade: a cor do mapa diz o que é (grama, asfalto, calçada, terra) e a textura de foto
// repetida por cima dá o detalhe de perto; o relevo vem do mapa normal do asfalto/grama
function detalharChao(m) {
  const T = { grama: pbr('aerial_grass_rock'), asf: pbr('asphalt_02'), conc: pbr('concrete_pavement'), terra: pbr('brown_mud_leaves_01') };
  // relevo mais baixo: mapa normal forte no chão “nada” na textura enquanto a câmera anda
  m.normalScale = new T3.Vector2(0.28, 0.28); m.bumpMap = null;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { tGrama: { value: T.grama.map }, tAsf: { value: T.asf.map }, tConc: { value: T.conc.map }, tTerra: { value: T.terra.map }, tNorG: { value: T.grama.normalMap } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMundo; varying vec3 vNorW;').replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\nvNorW = normalize(mat3(modelMatrix) * objectNormal);').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMundo = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vMundo; varying vec3 vNorW; uniform sampler2D tGrama, tAsf, tConc, tTerra, tNorG;')
      .replace('#include <map_fragment>', `#include <map_fragment>
      {
        vec3 c = diffuseColor.rgb; float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)); float sat = mx > 0.001 ? (mx - mn) / mx : 0.0; float lum = dot(c, vec3(0.299, 0.587, 0.114));
        float wG = clamp((c.g - max(c.r, c.b)) * 14.0, 0.0, 1.0);
        float cinza = clamp((0.32 - sat) * 5.0, 0.0, 1.0) * (1.0 - wG);
        float escuro = clamp((0.16 - lum) * 14.0, 0.0, 1.0);
        float wA = cinza * escuro, wC = cinza * (1.0 - escuro), wT = max(0.0, 1.0 - wG - wA - wC);
        vec2 u = vMundo.xz;
        vec3 dG = texture2D(tGrama, u / 4.0).rgb / vec3(0.105, 0.125, 0.06);
        vec3 dA = texture2D(tAsf, u / 3.0).rgb / vec3(0.09);
        vec3 dC = texture2D(tConc, u / 2.4).rgb / vec3(0.30);
        vec3 dT = texture2D(tTerra, u / 2.5).rgb / vec3(0.20, 0.16, 0.12);
        vec3 det = dG * wG + dA * wA + dC * wC + dT * wT;
        float lumDet = dot(det, vec3(0.299, 0.587, 0.114));
        // grama e terra pegam também a cor da foto; asfalto e calçada só o desenho (mantém as faixas e cores do mapa)
        // estilo vivo: a foto só dá o "desenho" (claro/escuro), a cor fica a do mapa, que é saturada
        // realista: grama e terra pegam a cor da foto; asfalto e calçada o desenho (mantém faixas)
        vec3 tom = mix(vec3(lumDet), det, clamp(wT + wG, 0.0, 1.0) * 0.55);
        // manchas grandes de cor (grama mais seca/mais verde, terra batida) quebram a repetição
        float mancha = sin(vMundo.x * 0.13 + sin(vMundo.z * 0.07) * 2.0) * sin(vMundo.z * 0.11 - vMundo.x * 0.05);
        tom *= mix(vec3(1.0), vec3(1.08, 1.03, 0.86), clamp(mancha, 0.0, 1.0) * wG * 0.6);
        tom *= mix(1.0, 0.78, wG) * mix(1.0, 0.85, wT); // grama e terra mais fechadas (nada de verde-limão)
        diffuseColor.rgb *= clamp(tom, 0.3, 2.0);
        // encostas: terra onde a grama começa a subir e rocha acinzentada onde fica íngreme (morro grande sem grama esticada)
        float inc = 1.0 - clamp(normalize(vNorW).y, 0.0, 1.0);
        float wE = smoothstep(0.06, 0.16, inc) * (1.0 - smoothstep(0.2, 0.32, inc)) * (wG + wT);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.95, 0.83, 0.62), wE * 0.55);
        vec3 rocha = texture2D(tTerra, u / 5.0).rgb / vec3(0.20, 0.16, 0.12);
        rocha = mix(vec3(dot(rocha, vec3(0.3, 0.59, 0.11))), rocha, 0.3) * vec3(0.31, 0.3, 0.29);
        float wR = smoothstep(0.18, 0.36, inc + (texture2D(tGrama, u / 9.0).g - 0.12) * 0.6) * (wG + wT);
        diffuseColor.rgb = mix(diffuseColor.rgb, rocha, clamp(wR, 0.0, 1.0) * 0.9);
      }`);
  };
  m.roughness = 0.95;
  // o uv do chão vai de 0 a 1 no mapa todo: o relevo repete a cada 3 m
  const nm = T.asf.normalMap.clone(); nm.repeat.set(AX / 3, AZ / 3); nm.needsUpdate = true; m.normalMap = nm;
}
async function pintarChao() {
  // atlas menor no mapa grande: de perto o relevo vem da foto (PBR), não destes pixels
  const P = 40, grande = W * H > 18000, tw = grande ? 12 : 22, cw = W * tw, ch = H * tw, esc = tw / P;
  const pad = {}, px = {};
  const variantes = (k, f) => {
    pad[k] = []; px[k] = [];
    for (let v = 0; v < 4; v++) {
      const src = tela2d(P, P, f), dst = document.createElement('canvas'); dst.width = tw; dst.height = tw;
      dst.getContext('2d').drawImage(src, 0, 0, tw, tw);
      pad[k].push(src);
      px[k].push(new Uint32Array(dst.getContext('2d').getImageData(0, 0, tw, tw).data.buffer.slice(0)));
    }
  };
  const asfalto = (g, w, h) => { g.fillStyle = '#3b3c3f'; g.fillRect(0, 0, w, h); for (let i = 0; i < 70; i++) { g.fillStyle = R() < 0.5 ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.15)'; g.fillRect(R() * w, R() * h, 1 + R() * 2, 1 + R() * 2); } if (R() < 0.15) manchas(g, w, h, 1, 'rgba(0,0,0,.35)', 6, 16); grao(g, w, h, 14); };
  const lajota = (cor, linha) => (g, w, h) => { g.fillStyle = cor; g.fillRect(0, 0, w, h); manchas(g, w, h, 2, 'rgba(0,0,0,.08)', 5, 14); g.fillStyle = linha; g.fillRect(0, 0, w, 1.5); g.fillRect(0, 0, 1.5, h); g.fillRect(0, h / 2, w, 1); g.fillRect(w / 2, 0, 1, h); grao(g, w, h, 16); };
  variantes(1, asfalto);
  variantes(6, lajota('#a19e95', 'rgba(0,0,0,.25)'));
  variantes(0, (g, w, h) => { g.fillStyle = '#56693a'; g.fillRect(0, 0, w, h); for (let i = 0; i < 110; i++) { g.fillStyle = ['#61733d', '#4b5d31', '#6d7a45', '#465530', '#7a7f4c'][i % 5]; g.fillRect(R() * w, R() * h, 1 + R() * 2, 2 + R() * 3); } if (R() < 0.15) manchas(g, w, h, 2, 'rgba(150,140,90,.35)', 4, 12); grao(g, w, h, 8); });
  variantes(2, (g, w, h) => { for (let k = 0; k < 4; k++) { const t = 0.8 + R() * 0.3; g.fillStyle = `rgb(${124 * t | 0},${86 * t | 0},${54 * t | 0})`; g.fillRect(0, k * 10, w, 10); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, k * 10, w, 1.2); g.fillRect(((k * 23) % w), k * 10, 1.2, 10); } grao(g, w, h, 12); });
  variantes(3, lajota('#5b6170', 'rgba(0,0,0,.2)'));
  variantes(4, lajota('#6a5d5c', 'rgba(0,0,0,.2)'));
  variantes(5, (g, w, h) => { g.fillStyle = '#d9d3c5'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(120,110,95,.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(R() * w, 0); g.bezierCurveTo(R() * w, R() * h, R() * w, R() * h, R() * w, h); g.stroke(); g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, 0, w, 1); g.fillRect(0, 0, 1, h); grao(g, w, h, 8); });
  variantes(7, (g, w, h) => { g.fillStyle = '#8c8a84'; g.fillRect(0, 0, w, h); manchas(g, w, h, 2, 'rgba(20,20,20,.25)', 6, 18); g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(0, 0, w, 1); g.fillRect(0, 0, 1, h); grao(g, w, h, 14); });
  variantes(8, (g, w, h) => { g.fillStyle = '#6a5c48'; g.fillRect(0, 0, w, h); manchas(g, w, h, 3, 'rgba(20,15,10,.35)', 6, 18); manchas(g, w, h, 2, 'rgba(60,60,60,.3)', 4, 10); grao(g, w, h, 22); });
  variantes(9, lajota('#55585e', 'rgba(255,255,255,.08)'));
  variantes(10, (g, w, h) => { g.fillStyle = '#8a7558'; g.fillRect(0, 0, w, h); manchas(g, w, h, 3, 'rgba(60,45,30,.4)', 6, 16); for (let i = 0; i < 25; i++) { g.fillStyle = 'rgba(200,190,170,.25)'; g.fillRect(R() * w, R() * h, 2, 2); } grao(g, w, h, 18); });
  variantes(11, (g, w, h) => { g.fillStyle = '#6b6248'; g.fillRect(0, 0, w, h); manchas(g, w, h, 2, 'rgba(70,80,50,.35)', 6, 16); grao(g, w, h, 12); }); // fundo do lago: lama e areia
  variantes(12, (g, w, h) => { g.fillStyle = '#cdb98c'; g.fillRect(0, 0, w, h); for (let i = 0; i < 60; i++) { g.fillStyle = R() < 0.5 ? 'rgba(255,255,255,.12)' : 'rgba(90,70,40,.15)'; g.fillRect(R() * w, R() * h, 1.5, 1.5); } grao(g, w, h, 12); });
  variantes(13, (g, w, h) => { g.fillStyle = '#6e675d'; g.fillRect(0, 0, w, h); for (let i = 0; i < 140; i++) { g.fillStyle = ['#8a8378', '#57524b', '#7a6d5e', '#9a948a', '#4a443d'][i % 5]; g.fillRect(R() * w, R() * h, 1.5 + R() * 2.5, 1.5 + R() * 2); } manchas(g, w, h, 1, 'rgba(60,40,25,.25)', 4, 10); grao(g, w, h, 20); }); // brita da ferrovia
  await respira();
  const piso = base().floor, curva = base().curva, buf = new Uint32Array(cw * ch);
  for (let y = 0; y < H; y++) {
    const yBase = y * tw * cw;
    for (let x = 0; x < W; x++) {
      const i = y * W + x, f = curva && curva[i] ? 0 : piso[i];
      const src = (px[f] || px[1])[(x * 7 + y * 13) % 4], x0 = x * tw;
      for (let row = 0; row < tw; row++) buf.set(src.subarray(row * tw, row * tw + tw), yBase + row * cw + x0);
    }
    if ((y & 31) === 31) { avisoCarga('Pintando o chão…', 0.1 + 0.14 * (y / H)); await respira(); }
  }
  const cvc = document.createElement('canvas'); cvc.width = cw; cvc.height = ch;
  const g = cvc.getContext('2d');
  g.putImageData(new ImageData(new Uint8ClampedArray(buf.buffer), cw, ch), 0, 0);
  g.scale(esc, esc);
  g.fillStyle = 'rgba(40,36,30,.5)';
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (piso[i] === 5 && !(curva && curva[i]) && (x + y) % 2) g.fillRect(x * P, y * P, P, P); }
  {
    // faixas das ruas
    g.fillStyle = '#d9b545';
    for (let x = 1; x < W - 1; x++) if (x % 3 === 0) for (const y of [oy + 6, oy + 57]) g.fillRect(x * P + 6, y * P + P / 2 - 3, P * 1.6, 5);
    for (const x0 of [ox + 24, ox + 71]) for (let y = 1; y < H - 1; y++) if (y % 3 === 0 && F(x0, y) === 1) g.fillRect(x0 * P + P / 2 - 3, y * P, 5, P * 1.6);
    // faixa central da rota praça/banco
    for (let x = 1; x < W - 1; x++) if (x % 3 === 0 && F(x, oy + 31) === 1) g.fillRect(x * P + 6, (oy + 31) * P + P / 2 - 3, P * 1.6, 5);
    g.fillStyle = 'rgba(240,240,235,.85)';
    for (const x0 of [ox + 21, ox + 68]) for (const y0 of [oy + 10, oy + 53]) for (let k = 0; k < 7; k++) g.fillRect((x0 + k) * P + 6, y0 * P + 4, P - 12, P - 8);
    // meio-fio
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (F(x, y) !== 6) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (F(x + dx, y + dy) === 1) {
        g.fillStyle = '#d0cdc4'; if (dx === 1) g.fillRect(x * P + P - 5, y * P, 5, P); if (dx === -1) g.fillRect(x * P, y * P, 5, P); if (dy === 1) g.fillRect(x * P, y * P + P - 5, P, 5); if (dy === -1) g.fillRect(x * P, y * P, P, 5);
        g.fillStyle = 'rgba(0,0,0,.35)'; if (dx === 1) g.fillRect(x * P + P, y * P, 3, P); if (dx === -1) g.fillRect(x * P - 3, y * P, 3, P); if (dy === 1) g.fillRect(x * P, y * P + P, P, 3); if (dy === -1) g.fillRect(x * P, y * P - 3, P, 3);
      }
    }
    // vagas e letreiros no chão
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '800 26px Segoe UI'; g.fillStyle = 'rgba(255,255,255,.22)';
    for (const t of [0, 1]) { const l = S.LOJAS[t], b = S.BAUS[t]; g.fillText('LOJA (L)', l.x, l.y - 46); g.fillText('BAÚ (E)', b.x, b.y + 46); }
    g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 4; for (const x0 of [bx + 10, W - bx - 17]) g.strokeRect(x0 * P, (oy + 30) * P, 7 * P, 4 * P);
    // estradas curvas desenhadas lisas: acostamento de terra, asfalto, faixas brancas e linha amarela
    const asf = g.createPattern(pad[1][0], 'repeat'), terra = g.createPattern(pad[10][1], 'repeat');
    g.lineJoin = 'round'; g.lineCap = 'round';
    const tracar = (cv, larg, estilo, tr) => { const pts = S.amostrarCurva(cv); g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x * P, y * P) : g.moveTo(x * P, y * P)); if (cv.fechada) g.closePath(); g.lineWidth = larg * P; g.strokeStyle = estilo; g.setLineDash(tr || []); g.stroke(); };
    for (const cv of S.CURVAS) tracar(cv, cv.larg + 2.2, terra);
    for (const cv of S.CURVAS) tracar(cv, cv.larg - 0.15, 'rgba(235,235,230,.9)');
    // cruzamentos: a rua reta passa por cima do acostamento e da faixa branca da curva, assim as duas se emendam
    if (curva) {
      const perto = new Uint8Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (curva[y * W + x]) for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
        const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H) perto[yy * W + xx] = 1;
      }
      g.fillStyle = asf;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (piso[y * W + x] === 1 && !curva[y * W + x] && perto[y * W + x]) g.fillRect(x * P - 2, y * P - 2, P + 4, P + 4);
    }
    for (const cv of S.CURVAS) tracar(cv, cv.larg - 0.45, asf);
    for (const cv of S.CURVAS) if (cv.larg >= 4) tracar(cv, 0.12, '#d9b545', [P * 1.3, P * 1.1]);
    g.setLineDash([]);
    // sombra de contato: quatro faixas prontas, em vez de um degradê novo em cada quadrado
    const Ls = 14;
    const faixaSombra = (horiz, escuroNoFim) => tela2d(horiz ? Ls : 8, horiz ? 8 : Ls, (gg, w, h) => {
      const gr = horiz ? gg.createLinearGradient(0, 0, w, 0) : gg.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(escuroNoFim ? 1 : 0, 'rgba(0,0,0,.42)'); gr.addColorStop(escuroNoFim ? 0 : 1, 'rgba(0,0,0,0)');
      gg.fillStyle = gr; gg.fillRect(0, 0, w, h);
    });
    const sEsq = faixaSombra(true, false), sDir = faixaSombra(true, true), sCima = faixaSombra(false, false), sBaixo = faixaSombra(false, true);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (SB(x, y) === 1) continue;
        const pinta = (dx, dy) => {
          const ns = SB(x + dx, y + dy); if (ns !== 1 && ns !== 5) return;
          if (dx === 1) g.drawImage(sDir, x * P + P - Ls, y * P, Ls, P);
          else if (dx === -1) g.drawImage(sEsq, x * P, y * P, Ls, P);
          else if (dy === 1) g.drawImage(sBaixo, x * P, y * P + P - Ls, P, Ls);
          else g.drawImage(sCima, x * P, y * P, P, Ls);
        };
        pinta(1, 0); pinta(-1, 0); pinta(0, 1); pinta(0, -1);
      }
      if ((y & 39) === 39) { avisoCarga('Pintando as sombras do chão…', 0.26 + 0.08 * (y / H)); await respira(); }
    }
  }
  const t = new T3.CanvasTexture(cvc); t.colorSpace = T3.SRGBColorSpace; t.anisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy()); t.generateMipmaps = true; t.minFilter = T3.LinearMipmapLinearFilter;
  try { renderer.initTexture(t); } catch (e) { } // manda para a placa de vídeo já (sem engasgo no primeiro quadro)
  const m = new T3.MeshStandardMaterial({ map: t, roughness: 0.92, bumpMap: t, bumpScale: 1.0 });
  if (W3.realista()) detalharChao(m);
  const gChao = new T3.PlaneGeometry(AX, AZ, W, H); gChao.rotateX(-Math.PI / 2);
  const pa = gChao.attributes.position, arr = pa.array, mapaAlt = base();
  for (let i = 0; i < pa.count; i++) { const o = i * 3; arr[o + 1] = S.alturaEm(mapaAlt, (arr[o] + CX) / S.ESC, (arr[o + 2] + CZ) / S.ESC) * S.ESC; }
  pa.needsUpdate = true;
  gChao.computeVertexNormals();
  const chao = new T3.Mesh(gChao, m); chao.position.set(CX, 0, CZ); chao.receiveShadow = true; chao.userData.naoMesclar = true;
  scene.add(chao); solidos.push(chao);
}

// paredes, janelas de vidro e batentes de porta
function construirParedes() {
  const tipos = {}, janelas = {}, add = (o, k, v) => (o[k] = o[k] || []).push(v);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const s = SB(x, y); if (s !== 1 && s !== 5) continue;
    if (S.ehCofre(x, y)) continue;
    const k = estiloParede(x, y);
    const k2 = alto2(x, y) ? k + '#2' : k;
    if (s === 5) add(janelas, k2, [x, y, parede(x - 1, y) && parede(x + 1, y)]); else add(tipos, k2, [x, y]);
  }
  const d = new T3.Object3D(), BRANCO = new T3.Color(1, 1, 1);
  // corIdx: posição da cor em cada item da lista (paredes que só mudam de cor dividem um InstancedMesh)
  const instanciar = (geom, material, lista, f, sombra = true, corIdx = -1) => {
    const im = new T3.InstancedMesh(geom, material, lista.length);
    lista.forEach((v, i) => { f(d, v); d.updateMatrix(); im.setMatrixAt(i, d.matrix); if (corIdx >= 0) im.setColorAt(i, v[corIdx] || BRANCO); });
    im.castShadow = sombra; im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im); return im;
  };
  // com textura de foto, o reboco das casas (16 cores), o banco e a estação usam a mesma textura e só mudam de cor;
  // o mesmo vale para o concreto da borda, dos muros e das bases. Cada cor era um InstancedMesh (e outro para a
  // tampa de cima): ~90 draw calls a mais, fora a sombra. Agora é 1 por textura e altura, com a cor em cada instância
  // (material branco x cor da instância = a mesma cor de antes).
  const familia = k => !W3.realista() ? null : (k.startsWith('reboco') || k === 'banco' || k === 'estacao') ? 'painted_plaster_wall' : (k === 'borda' || k.startsWith('muro') || k.startsWith('base')) ? 'concrete_wall_008' : null;
  const matFam = {}, matDe = k => { const f = familia(k); return f ? (matFam[f] || (matFam[f] = matPbr(f, { color: 0xffffff }))) : materialDe(k); };
  const corFam = k => familia(k) ? materialDe(k).color : null;
  const juntar = (fonte, altDe) => { const gr = {}; for (const [k2, lista] of Object.entries(fonte)) { const k = k2.split('#')[0], dois = k2.endsWith('#2'), alt = altDe(k), ch = (familia(k) || k) + '|' + alt + (dois ? '#2' : ''); const e = gr[ch] || (gr[ch] = { k, dois, alt, itens: [] }); const cor = corFam(k); for (const v of lista) e.itens.push([...v, cor]); } return Object.values(gr); };
  const tampa = mat('tampa', { color: 0x8d8a83, roughness: 0.8 }), tampas = [];
  for (const { k, dois, alt: alt1, itens } of juntar(tipos, k => k === 'borda' ? W3.ALT.borda : k === 'banco' ? W3.ALT.banco : k === 'galpao' ? W3.ALT.galpao : W3.ALT.casa)) {
    const alt = alt1 * (dois ? 2 : 1);
    const im = instanciar(geo('parede' + alt, () => { const g = new T3.BoxGeometry(TM, alt, TM); return g; }), matDe(k), itens, (o, [x, y]) => { o.position.set((x + 0.5) * TM, alt / 2, (y + 0.5) * TM); o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1); }, true, 2);
    solidos.push(im);
    for (const [x, y] of itens) tampas.push([x, y, alt]);
  }
  // janelas: parede embaixo (até 1 m), parede em cima (de 2,1 m), moldura branca e vidro
  const vidro = new T3.MeshPhysicalMaterial({ color: 0x9fb7c9, roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.32, envMapIntensity: 1.6, emissive: 0xffc775, emissiveIntensity: 0, depthWrite: false, side: T3.DoubleSide });
  vidro.userData.max = 0.9; noturnos.push(vidro);
  const moldura = mat('moldura', { color: 0xeeeae0, roughness: 0.5 });
  const todas = [];
  // vão da janela (m): o mesmo da física e da bala (S.JANELA)
  const j0 = S.JANELA[0] * S.ESC, j1 = S.JANELA[1] * S.ESC, jc = (j0 + j1) / 2, jh = j1 - j0;
  for (const { k, dois, alt, itens: lista } of juntar(janelas, k => k === 'banco' ? W3.ALT.banco : W3.ALT.casa)) {
    for (let andar = 0; andar < (dois ? 2 : 1); andar++) {
      const off = andar * alt;
      const im1 = instanciar(geo('janBaixo' + j0, () => new T3.BoxGeometry(TM, j0, TM)), matDe(k), lista, (o, [x, y]) => o.position.set((x + 0.5) * TM, off + j0 / 2, (y + 0.5) * TM), true, 3); solidos.push(im1);
      const hc = alt - j1;
      const im2 = instanciar(geo('janCima' + alt, () => new T3.BoxGeometry(TM, hc, TM)), matDe(k), lista, (o, [x, y]) => o.position.set((x + 0.5) * TM, off + j1 + hc / 2, (y + 0.5) * TM), true, 3); solidos.push(im2);
      todas.push(...lista.map(([x, y, h]) => [x, y, h, off]));
    }
    for (const [x, y] of lista) tampas.push([x, y, alt * (dois ? 2 : 1)]);
  }
  if (tampas.length) instanciar(geo('tampa', () => new T3.BoxGeometry(TM + 0.08, 0.12, TM + 0.08)), tampa, tampas, (o, [x, y, alt]) => o.position.set((x + 0.5) * TM, alt + 0.06, (y + 0.5) * TM));
  if (todas.length) {
    const rot = (o, [x, y, horiz, off]) => { o.position.set((x + 0.5) * TM, jc + (off || 0), (y + 0.5) * TM); o.rotation.set(0, horiz ? 0 : Math.PI / 2, 0); };
    const fechadas = todas.filter(([x, y]) => !S.janelaAberta(y * W + x)); // janela aberta: sem vidro nem travessa no meio
    if (fechadas.length) instanciar(geo('vidro' + jh, () => new T3.BoxGeometry(TM - 0.1, jh, 0.03)), vidro, fechadas, rot, false);
    const molduras = [];
    const mj = jh / 2 + 0.02;
    for (const v of todas) for (const [dx, dy, sx, sy] of [[0, -mj, 1, 0.06], [0, mj, 1, 0.06], [-0.57, 0, 0.06, jh], [0.57, 0, 0.06, jh], [0, 0, 0.04, jh]]) { if (!dx && !dy && S.janelaAberta(v[1] * W + v[0])) continue; molduras.push([v, dx, dy, sx, sy]); }
    instanciar(geo('cubo1', () => new T3.BoxGeometry(1, 1, 1)), moldura, molduras, (o, [[x, y, horiz, off], dx, dy, sx, sy]) => {
      const cx = (x + 0.5) * TM, cz = (y + 0.5) * TM, ux = horiz ? 1 : 0, uz = horiz ? 0 : 1;
      o.position.set(cx + ux * dx * (TM / 1.2), jc + dy + (off || 0), cz + uz * dx * (TM / 1.2)); o.rotation.set(0, horiz ? 0 : Math.PI / 2, 0); o.scale.set(sx * (sx === 1 ? TM : 1), sy, 0.1);
    });
    instanciar(geo('cubo1', () => new T3.BoxGeometry(1, 1, 1)), moldura, todas, (o, [x, y, horiz, off]) => { o.position.set((x + 0.5) * TM, j0 - 0.02 + (off || 0), (y + 0.5) * TM); o.rotation.set(0, horiz ? 0 : Math.PI / 2, 0); o.scale.set(TM + 0.1, 0.06, TM + 0.16); });
  }
  // batentes: vãos curtos entre paredes ganham verga em cima (parece porta de verdade)
  const vergas = [];
  const varrer = (horiz) => {
    const A = horiz ? H : W, B = horiz ? W : H;
    for (let a = 1; a < A - 1; a++) {
      let b = 1;
      while (b < B - 1) {
        const at = (bb) => horiz ? [bb, a] : [a, bb];
        if (SB(...at(b)) !== 0 || !parede(...at(b - 1))) { b++; continue; }
        let e = b; while (e < B - 1 && SB(...at(e)) === 0) e++;
        const n = e - b;
        // só é porta se a parede continua dos dois lados ao longo da linha (senão é o vão de um cômodo:
        // antes isso enchia o interior das casas de "vergas" a 2,25 m, e o teto parecia baixo, com rolos de porta no meio)
        if (n <= 4 && parede(...at(e)) && parede(...at(b - 2)) && parede(...at(e + 1))) {
          const [x0, y0] = at(b), fl = F(x0, y0);
          const lado = horiz ? [F(x0, y0 - 1), F(x0, y0 + 1)] : [F(x0 - 1, y0), F(x0 + 1, y0)];
          const predio = [2, 3, 4, 5, 8, 9].includes(fl) || lado.some(v => [2, 5].includes(v));
          if (predio && !borda(...at(b - 1))) vergas.push({ x0, y0, n, horiz, k: estiloParede(...at(b - 1)), alt: W3.alturaParede(...at(b - 1)) });
        }
        b = e + 1;
      }
    }
  };
  varrer(true); varrer(false);
  // portas na borda da casa que a varredura não pegou (porta encostada na quina, porta dupla no fim da parede):
  // antes ficava um buraco do alto da porta até o telhado. Agora todo vão de porta na fachada ganha verga.
  {
    const coberto = new Set();
    for (const v of vergas) for (let k = 0; k < v.n; k++) coberto.add(v.horiz ? (v.y0 * W + v.x0 + k) : ((v.y0 + k) * W + v.x0));
    const D4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const f = F(x, y); if ((f !== 2 && f !== 5) || SB(x, y) !== 0 || coberto.has(y * W + x)) continue;
      const fora = D4.find(([dx, dy]) => F(x + dx, y + dy) !== f && SB(x + dx, y + dy) === 0); if (!fora) continue;
      const horiz = fora[0] === 0; // fachada ao longo de x
      // parede da mesma fachada até 2 quadrados para cada lado (porta de 1 ou 2 folhas)
      let viz = null;
      for (const k of [1, -1, 2, -2]) { const ax = horiz ? x + k : x, ay = horiz ? y : y + k; if (parede(ax, ay) && F(ax, ay) === f) { viz = [ax, ay]; break; } }
      if (!viz) continue;
      vergas.push({ x0: x, y0: y, n: 1, horiz, k: estiloParede(...viz), alt: W3.alturaParede(...viz), solta: 1 });
    }
  }
  const mBat = mat('batenteMad', { color: 0x5a3a20, roughness: 0.6 });
  for (const v of vergas) {
    const larg = v.n * TM, alto = v.alt - 2.25;
    if (alto <= 0.05) continue;
    const g = new T3.Mesh(new T3.BoxGeometry(v.horiz ? larg : TM, alto, v.horiz ? TM : larg), materialDe(v.k));
    const cx = v.horiz ? (v.x0 + v.n / 2) * TM : (v.x0 + 0.5) * TM, cz = v.horiz ? (v.y0 + 0.5) * TM : (v.y0 + v.n / 2) * TM;
    g.position.set(cx, 2.25 + alto / 2, cz); g.castShadow = g.receiveShadow = true; scene.add(g); solidos.push(g);
    const t = new T3.Mesh(geo('tampa', () => new T3.BoxGeometry(TM + 0.08, 0.12, TM + 0.08)), tampa); t.scale.set(v.horiz ? v.n + 0.05 : 1, 1, v.horiz ? 1 : v.n + 0.05); t.position.set(cx, v.alt + 0.06, cz); scene.add(t);
    if (v.n <= 2 && !v.solta) for (const s of [-1, 1]) { const b = new T3.Mesh(geo('batV', () => new T3.BoxGeometry(0.08, 2.25, 0.08)), mBat); b.position.set(cx + (v.horiz ? s * (larg / 2 - 0.04) : TM * 0.0), 1.125, cz + (v.horiz ? 0 : s * (larg / 2 - 0.04))); b.castShadow = true; scene.add(b); }
    if (v.n >= 3) { // portão de garagem / entrada larga: porta de enrolar recolhida
      const rolo = new T3.Mesh(new T3.CylinderGeometry(0.18, 0.18, larg, 14), mat('rolo', { color: 0x6b7280, metalness: 0.6, roughness: 0.4 }));
      rolo.rotation.set(v.horiz ? 0 : Math.PI / 2, 0, v.horiz ? Math.PI / 2 : 0); rolo.position.set(cx, 2.1, cz); scene.add(rolo);
    }
  }
}

// ---------- fachadas no jeito do interior do Maranhão (Santa Rita - MA) ----------
// Peças modeladas no Blender (blender/casas_santarita.py → modelos/casas/fachada.glb): cornija e cunhal de cal,
// friso entre andares, guarnição da janela, veneziana e porta de madeira pintada. Aqui elas são encaixadas em
// cada parede de casa que dá para fora, com barrado escuro na base. Tudo em poucos InstancedMesh (1 por peça).
// Só enfeite: a colisão continua a das paredes do mapa (as peças saem no máximo 16 cm da parede).
const MADEIRAS = ['#2e5b7d', '#2f6a4c', '#7a2f24', '#5b3a22', '#3d6e78', '#8a6a1f', '#4a4f8a', '#6b2f3f'];
async function construirFachadas() {
  let kit; try { kit = await new T3.GLTFLoader().loadAsync('modelos/casas/fachada.glb'); } catch (e) { console.warn('fachada.glb', e); return; }
  const g = n => { let m = null; kit.scene.traverse(o => { if (o.isMesh && (o.name === n || (o.parent && o.parent.name === n))) m = o; }); return m && m.geometry; };
  const D4 = [[1, 0], [-1, 0], [0, 1], [0, -1]], ehCasa = (x, y) => F(x, y) === 2, LA = W3.ALT.casa;
  const L = { cornija: [], friso: [], cunhal_1: [], cunhal_2: [], guarnicao: [], veneziana: [], porta: [], barrado: [] };
  const corDe = (x, y) => { const k = estiloParede(x, y); return k.startsWith('reboco') ? +k.slice(6) : 7; };
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    if (!ehCasa(x, y)) continue;
    const s = SB(x, y), cx = (x + 0.5) * TM, cz = (y + 0.5) * TM;
    const fora = D4.filter(([dx, dy]) => !ehCasa(x + dx, y + dy) && F(x + dx, y + dy) >= 0);
    if (!fora.length) continue;
    let alt, cor, ehPorta = false;
    if (s === 1 || s === 5) { alt = W3.alturaParede(x, y); cor = corDe(x, y); }
    else if (s === 0) { // vão de porta na fachada: pega altura e cor da parede vizinha
      const [dx, dy] = fora[0], viz = [1, -1, 2, -2].map(k => dy === 0 ? [x, y + k] : [x + k, y]).find(([a, b]) => parede(a, b) && ehCasa(a, b));
      if (!viz) continue; alt = W3.alturaParede(...viz); cor = corDe(...viz); ehPorta = true;
    } else continue;
    const dois = alt > LA * 1.5;
    for (const [dx, dy] of fora) {
      const ry = Math.atan2(dx, dy), fx = cx + dx * TM / 2, fz = cz + dy * TM / 2, ux = dy, uz = -dx; // u = ao longo da fachada
      L.cornija.push([fx, alt - 0.34, fz, ry, 1, cor]);
      if (dois) L.friso.push([fx, LA - 0.1, fz, ry, 1, cor]);
      if (!ehPorta) L.barrado.push([fx + dx * 0.012, 0.32, fz + dy * 0.012, ry, 1, cor]);
      if (s === 5) for (let a = 0; a < (dois ? 2 : 1); a++) {
        L.guarnicao.push([fx, a * LA, fz, ry, 1, cor]);
        // venezianas abertas, deitadas na parede dos lados da janela (janela dupla: só nas pontas)
        for (const lado of [1, -1]) {
          if (SB(x + ux * lado, y + uz * lado) === 5) continue;
          L.veneziana.push([fx + ux * lado * TM / 2 + dx * 0.05, J0m() + a * LA, fz + uz * lado * TM / 2 + dy * 0.05, ry, lado, cor]);
        }
      }
      if (ehPorta) for (const lado of [1, -1]) { // folhas abertas para dentro, encostadas na parede de dentro
        if (!parede(x + ux * lado, y + uz * lado)) continue;
        L.porta.push([cx - dx * TM / 2 + ux * lado * TM / 2 - dx * 0.03, 0, cz - dy * TM / 2 + uz * lado * TM / 2 - dy * 0.03, ry + Math.PI, -lado, cor]);
      }
    }
    // cunhal na quina de fora (duas faces para fora, perpendiculares)
    if (!ehPorta) for (let i = 0; i < fora.length; i++) for (let j = i + 1; j < fora.length; j++) {
      const [ax, ay] = fora[i], [bx2, by2] = fora[j]; if (ax * bx2 + ay * by2 !== 0) continue;
      L[dois ? 'cunhal_2' : 'cunhal_1'].push([cx + (ax + bx2) * TM / 2, 0, cz + (ay + by2) * TM / 2, 0, 1, cor]);
    }
  }
  function J0m() { return S.JANELA[0] * S.ESC; }
  const cal = W3.realista() ? matPbr('painted_plaster_wall', { color: 0xf3eee2 }) : mat('cal', { color: 0xf1ece0, roughness: 0.85 });
  const madeira = new T3.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, side: T3.DoubleSide });
  const barradoM = W3.realista() ? matPbr('painted_plaster_wall', { color: 0xffffff }) : new T3.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
  const d = new T3.Object3D(), c = new T3.Color();
  const por = (nome, geom, m, cores, sombra) => {
    const lista = L[nome]; if (!lista.length || !geom) return;
    const im = new T3.InstancedMesh(geom, m, lista.length);
    lista.forEach(([x, yy, z, ry, sx, cor], i) => {
      d.position.set(x, yy, z); d.rotation.set(0, ry, 0); d.scale.set(sx, 1, 1); d.updateMatrix(); im.setMatrixAt(i, d.matrix);
      if (cores) im.setColorAt(i, cores(cor));
    });
    im.castShadow = !!sombra; im.receiveShadow = true; im.computeBoundingSphere(); im.userData.naoMesclar = true; scene.add(im);
  };
  for (const n of ['cornija', 'friso', 'cunhal_1', 'cunhal_2', 'guarnicao']) por(n, g(n), cal, null, n === 'cornija' || n.startsWith('cunhal'));
  const corMad = cor => c.set(MADEIRAS[cor % MADEIRAS.length]);
  por('veneziana', g('veneziana'), madeira, corMad); por('porta', g('porta'), madeira, corMad);
  // barrado: faixa de 0,65 m na base da parede, no tom escuro da cor da casa (como as casas pintadas do interior)
  por('barrado', geo('barrado', () => new T3.BoxGeometry(TM, 0.64, 0.024)), barradoM, cor => c.set(REBOCOS[cor % REBOCOS.length]).multiplyScalar(0.55));
}
// sobrados: laje de concreto (piso de madeira por cima) e escada de degraus
function construirSobrados() {
  const b = base(); if (!b.andar) return;
  const L = LAJE_M(), d = new T3.Object3D(), lista = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = b.andar[y * W + x]; if (a === 1 || a === 6) lista.push([x, y]); }
  const mLaje = W3.realista() ? matPbr('concrete_wall_008', { color: 0xb9b4aa }) : mat('laje', { color: 0xa8a39a, roughness: 0.9 });
  const mPiso = W3.realista() ? matPbr('wood_planks_grey', { color: 0xc9b9a0 }) : mat('pisoMad', { color: 0x8a7256, roughness: 0.8 });
  const im = new T3.InstancedMesh(geo('laje', () => new T3.BoxGeometry(TM, 0.22, TM)), mLaje, lista.length);
  const im2 = new T3.InstancedMesh(geo('pisoLaje', () => new T3.BoxGeometry(TM, 0.02, TM)), mPiso, lista.length);
  lista.forEach(([x, y], i) => { d.position.set((x + 0.5) * TM, L - 0.12, (y + 0.5) * TM); d.updateMatrix(); im.setMatrixAt(i, d.matrix); d.position.y = L - 0.005; d.updateMatrix(); im2.setMatrixAt(i, d.matrix); });
  for (const o of [im, im2]) { o.castShadow = o === im; o.receiveShadow = true; o.computeBoundingSphere(); o.userData.naoMesclar = true; scene.add(o); }
  solidos.push(im2);
  // escadas: degraus de 20 cm, cheios por baixo
  const mEsc = W3.realista() ? matPbr('concrete_wall_008', { color: 0xa9a59c }) : mat('escada', { color: 0x9a968e, roughness: 0.9 });
  const mCorr = mat('corrimao', { color: 0x2b2d31, roughness: 0.4, metalness: 0.7 });
  for (const e of b.esc) {
    const x0 = e.tx0 * TM, x1 = (e.tx1 + 1) * TM, z0 = e.ty0 * TM, z1 = (e.ty1 + 1) * TM, aoLongoX = e.dir[0] === 'x';
    const comp = aoLongoX ? x1 - x0 : z1 - z0, larg = aoLongoX ? z1 - z0 : x1 - x0, n = Math.max(6, Math.round(L / 0.2)), passo = comp / n;
    const g = new T3.Group();
    for (let k = 0; k < n; k++) {
      const hTopo = (k + 1) / n * L, s = new T3.Mesh(geo('degrau' + passo.toFixed(3) + larg.toFixed(2) + hTopo.toFixed(2), () => new T3.BoxGeometry(aoLongoX ? passo : larg, hTopo, aoLongoX ? larg : passo)), mEsc);
      const at = (k + 0.5) * passo, sobe = e.dir[1] === '+';
      const px = aoLongoX ? (sobe ? x0 + at : x1 - at) : (x0 + x1) / 2, pz = aoLongoX ? (z0 + z1) / 2 : (sobe ? z0 + at : z1 - at);
      s.position.set(px, hTopo / 2, pz); s.castShadow = s.receiveShadow = true; g.add(s);
    }
    // corrimão do lado de dentro
    const cr = new T3.Mesh(new T3.CylinderGeometry(0.03, 0.03, Math.hypot(comp, L), 6), mCorr);
    const sob = e.dir[1] === '+' ? 1 : -1, ang = Math.atan2(L, comp);
    if (aoLongoX) { cr.rotation.z = -(Math.PI / 2 - ang) * sob; cr.position.set((x0 + x1) / 2, L / 2 + 0.9, z1 - 0.05); }
    else { cr.rotation.x = (Math.PI / 2 - ang) * sob; cr.position.set(x1 - 0.05, L / 2 + 0.9, (z0 + z1) / 2); }
    g.add(cr); scene.add(g);
  }
}
// telhados: telha de barro nas casas, laje no banco
function construirTelhados() {
  const visto = new Uint8Array(W * H), mTelha = W3.realista() ? matPbr('roof_tiles_14', { side: T3.DoubleSide, color: 0xffeee6 }) : texTelha();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const f = F(x, y), i = y * W + x; if ((f !== 2 && f !== 5) || visto[i]) continue;
    let x0 = x, x1 = x, y0 = y, y1 = y; const fila = [i]; visto[i] = 1;
    while (fila.length) { const c = fila.pop(), a = c % W, b = (c / W) | 0; x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = a + dx, ny = b + dy, j = ny * W + nx; if (F(nx, ny) === f && !visto[j]) { visto[j] = 1; fila.push(j); } } }
    const w = (x1 - x0 + 1) * TM, d = (y1 - y0 + 1) * TM, cx = (x0 + x1 + 1) / 2 * TM, cz = (y0 + y1 + 1) / 2 * TM;
    if (f === 5) telhadoPlano(cx, cz, w, d, W3.ALT.banco, 3, 0x2a4fa8); // laje azul do banco
    else if (base().andar && base().andar[y0 * W + x0] === 5) terraco(x0, y0, x1, y1); // casa com terraço: telhado plano
    else telhadoDuasAguas(cx, cz, w, d, W3.ALT.casa * (alto2(x0, y0) || alto2(x1, y1) ? 2 : 1), mTelha, estiloParede(x0, y0));
  }
  // escadas de mão para subir no telhado (mesma lista da física: mapa.escT)
  const mEsc = mat('escadaMao', { color: 0x6b7078, roughness: 0.45, metalness: 0.7 });
  for (const e of (base().escT || [])) {
    const g = new T3.Group(), alto = e.topo * S.ESC + 0.95, tx = -e.ny, tz = e.nx; // tx/tz: ao longo da parede
    for (const s of [-1, 1]) { const r = new T3.Mesh(geo('escMaoTrilho' + alto.toFixed(2), () => new T3.BoxGeometry(0.06, alto, 0.06)), mEsc); r.position.set(tx * s * 0.25, alto / 2, tz * s * 0.25); r.castShadow = true; g.add(r); }
    for (let y = 0.3; y < alto - 0.1; y += 0.3) { const d = new T3.Mesh(geo('escMaoDegrau', () => new T3.CylinderGeometry(0.02, 0.02, 0.5, 6)), mEsc); d.rotation.set(0, 0, Math.PI / 2); d.rotation.y = Math.atan2(tz, tx) * -1; d.position.set(0, y, 0); g.add(d); }
    g.position.set(e.x * S.ESC + e.nx * 0.05, J.altM ? J.altM(e.x, e.y) : 0, e.y * S.ESC + e.ny * 0.05); scene.add(g);
  }
  // laje da sala do cofre, galpão do desmanche e cobertura do posto
  for (const t of [0, 1]) { const x0 = t ? S.espelho(bx + 8) : bx + 3; telhadoPlano((x0 + 3) * TM, (oy + 32) * TM, 6 * TM, 8 * TM, W3.ALT.casa, 1, 0x6f6c66); }
  const galpao = W3.realista()
    ? matPbr('corrugated_iron', { side: T3.DoubleSide, metalness: 0.62, roughness: 0.38, color: 0xb8bec4 })
    : new T3.MeshStandardMaterial({ map: tex(texMetal(), 4, 1), roughness: 0.45, metalness: 0.55, side: T3.DoubleSide });
  { const D = S.DESM_L, zc = (oy + (D.y0 + 1 + D.y1 + 1) / 2) * TM, prof = (D.y1 - D.y0) * TM;
    for (const xc of [ox + 40.5, ox + 55.5]) telhadoDuasAguas(xc * TM, zc, 5 * TM, prof, W3.ALT.galpao, galpao, 'galpao', 0.25); }
  // cobertura do posto (sobre as bombas)
  const g = new T3.Group();
  const mCob = mat('coberturaPosto', { color: 0xf2f2f2, roughness: 0.4 }), mFaixa = new T3.MeshStandardMaterial({ color: 0xd61f1f, emissive: 0xd61f1f, emissiveIntensity: 0 });
  mFaixa.userData.max = 1.2; noturnos.push(mFaixa);
  const cob = new T3.Mesh(new T3.BoxGeometry(14 * TM, 0.45, 4.2 * TM), mCob); cob.position.y = 4.6; cob.castShadow = cob.receiveShadow = true; g.add(cob);
  const fx = new T3.Mesh(new T3.BoxGeometry(14 * TM + 0.04, 0.22, 4.2 * TM + 0.04), mFaixa); fx.position.y = 4.55; g.add(fx);
  const luzes = new T3.Mesh(new T3.PlaneGeometry(13 * TM, 4 * TM), new T3.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6e0, emissiveIntensity: 0 })); luzes.material.userData.max = 2; noturnos.push(luzes.material);
  luzes.rotation.x = Math.PI / 2; luzes.position.y = 4.36; g.add(luzes);
  for (const [dx, dz] of [[-3.5, 0], [3.5, 0]]) { const pil = new T3.Mesh(new T3.CylinderGeometry(0.18, 0.18, 4.4, 14), mat('pilar', { color: 0xd8d8d8, roughness: 0.5 })); pil.position.set(dx * TM, 2.2, dz * TM); pil.castShadow = true; g.add(pil); }
  g.position.set(POC.x * TM, 0, (oy + S.POSTO_L.y0 + 3) * TM); scene.add(g);
  lampadas.push({ pos: new T3.Vector3(POC.x * TM, 4, POC.y * TM), alc: 26, bulbo: luzes.material });
  const placa = (txt, c1, c2, x, z, ry, larg = 4.2, alt = 3.9, corTxt, corBorda) => {
    larg *= 1.35; alt += 0.45; // maiores e mais altas: dá para ler de longe
    const m = new T3.MeshStandardMaterial({ map: tex(texPlaca(txt, c1, c2, 1024, 256, corTxt, corBorda)), roughness: 0.4, emissive: 0xffffff, emissiveIntensity: 0.5 });
    m.map.anisotropy = 8; m.emissiveMap = m.map; m.userData.max = 0.95; m.userData.min = 0.5; noturnos.push(m);
    const p = new T3.Mesh(new T3.BoxGeometry(larg, larg / 4, 0.1), m); p.position.set(x, alt, z); p.rotation.y = ry; p.castShadow = true; scene.add(p);
  };
  placa('BANCO DO BRASIL', '#ffd21f', '#f2b705', BNC.x * TM, (oy + S.BANCO_L.y0) * TM - 0.08, Math.PI, 6.4, 4.4, '#1d3f99', '#1d3f99');
  placa('BANCO DO BRASIL', '#ffd21f', '#f2b705', BNC.x * TM, (oy + S.BANCO_L.y1) * TM + 0.08, 0, 6.4, 4.4, '#1d3f99', '#1d3f99');
  // placa de madeira na areia da beira sul da ilha, virada para a margem: Ilha dos Caranguejos - MA
  {
    const [tx, ty] = S.ILHA.placa, x0 = tx * TM, z0 = ty * TM, y0 = J.altM ? J.altM(tx * S.TILE, ty * S.TILE) : 0, g = new T3.Group();
    const cv = tela2d(1024, 384, (c, w, h) => {
      for (let k = 0; k < 4; k++) { const t = 0.85 + Math.random() * 0.25; c.fillStyle = `rgb(${126 * t | 0},${86 * t | 0},${50 * t | 0})`; c.fillRect(0, k * h / 4, w, h / 4); c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(0, k * h / 4, w, 4);
        for (let i = 0; i < 40; i++) { c.strokeStyle = 'rgba(60,35,15,.25)'; c.lineWidth = 1.5; c.beginPath(); const yy = k * h / 4 + Math.random() * h / 4; c.moveTo(0, yy); c.bezierCurveTo(w * 0.3, yy + 6, w * 0.6, yy - 6, w, yy + 2); c.stroke(); } }
      c.strokeStyle = '#3b2412'; c.lineWidth = 14; c.strokeRect(7, 7, w - 14, h - 14);
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#f5e6c8'; c.shadowColor = 'rgba(0,0,0,.7)'; c.shadowBlur = 6;
      c.font = '900 92px Georgia, serif'; c.fillText('Ilha dos Caranguejos', w / 2, h * 0.4);
      c.font = '900 84px Georgia, serif'; c.fillText('— MA —', w / 2, h * 0.75);
    });
    const tMad = tex(cv); tMad.anisotropy = 8;
    const mTab = new T3.MeshStandardMaterial({ map: tMad, roughness: 0.85, emissive: 0xffffff, emissiveMap: tMad, emissiveIntensity: 0.25 }); mTab.userData.max = 0.7; mTab.userData.min = 0.25; noturnos.push(mTab);
    const mPau = mat('pauPlaca', { color: 0x5a3a1e, roughness: 0.9 });
    const tab = new T3.Mesh(new T3.BoxGeometry(3.2, 1.2, 0.12), mTab); tab.position.y = 2.1; tab.castShadow = true; g.add(tab);
    for (const s of [-1, 1]) { const pau = new T3.Mesh(new T3.CylinderGeometry(0.09, 0.11, 2.8, 8), mPau); pau.position.set(s * 1.3, 1.4, -0.1); pau.castShadow = true; g.add(pau); }
    g.position.set(x0, y0 - 0.05, z0); scene.add(g);
  }
  placa('⛽ POSTO GUILHON', '#c81e1e', '#7a0d0d', POC.x * TM, (POC.y + 2.2) * TM, 0, 7.2, 5.3);
  placa('DESMANCHE', '#3f3f46', '#18181b', DEC.x * TM, (oy + S.DESM_L.y0 + 0.5) * TM, 0, 4.6, 4.2);
  placa('🦈 TUBARÕES', '#1d4ed8', '#0b1f55', (bx + 18) * TM + 0.08, (oy + 27) * TM, Math.PI / 2, 4.2, 3.6);
  placa('ESCORPIÕES 🦂', '#b91c1c', '#4c0909', (W - 18 - bx) * TM - 0.08, (oy + 27) * TM, -Math.PI / 2, 4.2, 3.6);
  // (a fonte/monumento do meio saiu: o banco no centro da praça já é o ponto de referência)
}
// outdoors grandes às margens das avenidas (propaganda Softlar + campanha Dr Milton)
async function construirOutdoors() {
  const logo = await carregarImg('texturas/softlar.png');
  const fotoPrefeito = await carregarImg('img/prefeito.png');
  const mAco = mat('outdoorAco', { color: 0x3a3f46, roughness: 0.45, metalness: 0.75 });
  const mBase = mat('outdoorBase', { color: 0x555960, roughness: 0.7, metalness: 0.35 });
  const colocar = (canvas, tx, tz, ry, larg = 16, altPainel = 7.2) => {
    const g = new T3.Group();
    const chao = S.alturaEm(base(), tx / S.ESC, tz / S.ESC) * S.ESC;
    const peAlt = 4.2, painelY = peAlt + altPainel / 2;
    for (const sx of [-larg * 0.38, larg * 0.38]) {
      const pe = new T3.Mesh(new T3.CylinderGeometry(0.22, 0.28, peAlt + altPainel * 0.15, 10), mAco);
      pe.position.set(sx, peAlt * 0.5, 0); pe.castShadow = true; g.add(pe);
      const sapata = new T3.Mesh(new T3.BoxGeometry(0.9, 0.35, 0.9), mBase);
      sapata.position.set(sx, 0.18, 0); sapata.castShadow = sapata.receiveShadow = true; g.add(sapata);
    }
    const travessa = new T3.Mesh(new T3.BoxGeometry(larg * 0.82, 0.18, 0.18), mAco);
    travessa.position.set(0, peAlt - 0.2, 0); travessa.castShadow = true; g.add(travessa);
    const map = tex(canvas); map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const mFace = new T3.MeshStandardMaterial({ map, roughness: 0.55, metalness: 0.05, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0 });
    mFace.userData.max = 0.35; noturnos.push(mFace);
    const face = new T3.Mesh(new T3.BoxGeometry(larg, altPainel, 0.22), mFace);
    face.position.set(0, painelY, 0); face.castShadow = true; face.receiveShadow = true; g.add(face);
    const moldura = new T3.Mesh(new T3.BoxGeometry(larg + 0.35, altPainel + 0.35, 0.12), mAco);
    moldura.position.set(0, painelY, -0.08); moldura.castShadow = true; g.add(moldura);
    const passarela = new T3.Mesh(new T3.BoxGeometry(larg * 0.92, 0.08, 0.55), mAco);
    passarela.position.set(0, peAlt - 0.05, 0.35); g.add(passarela);
    g.position.set(tx, chao, tz); g.rotation.y = ry; scene.add(g);
  };
  // Softlar: avenida norte (oeste do posto), de frente para a pista
  colocar(texOutdoorSoftlar(logo), (ox + 28) * TM, (oy + 1.2) * TM, 0, 16.5, 7.4);
  // Dr Milton 33: avenida sul (leste do desmanche), de frente para quem sobe a cidade
  colocar(texOutdoorMilton(fotoPrefeito), (ox + 68) * TM, (oy + 62.2) * TM, Math.PI, 16.5, 7.4);
}
function telhadoPlano(cx, cz, w, d, alt, nAc, cor) {
  const grupo = new T3.Group(), mm = new T3.MeshStandardMaterial({ color: cor, roughness: 0.9, transparent: true });
  const laje = new T3.Mesh(new T3.BoxGeometry(w + 0.3, 0.22, d + 0.3), mm); laje.position.y = alt + 0.11; laje.castShadow = laje.receiveShadow = true; grupo.add(laje);
  for (const [px, pz, sx, sz] of [[0, -d / 2 - 0.1, w + 0.3, 0.12], [0, d / 2 + 0.1, w + 0.3, 0.12], [-w / 2 - 0.1, 0, 0.12, d + 0.3], [w / 2 + 0.1, 0, 0.12, d + 0.3]]) { const p = new T3.Mesh(new T3.BoxGeometry(sx, 0.5, sz), mm); p.position.set(px, alt + 0.45, pz); p.castShadow = true; grupo.add(p); }
  const mAr = new T3.MeshStandardMaterial({ color: 0xbfc3c7, roughness: 0.45, metalness: 0.6, transparent: true });
  for (let k = 0; k < nAc; k++) { const ac = new T3.Mesh(new T3.BoxGeometry(1.0, 0.7, 0.8), mAr); ac.position.set((R() - 0.5) * (w - 2), alt + 0.57, (R() - 0.5) * (d - 2)); ac.castShadow = true; grupo.add(ac); }
  grupo.position.set(cx, 0, cz); scene.add(grupo);
  telhados.push({ grupo, mats: [mm, mAr], x0: cx - w / 2, x1: cx + w / 2, z0: cz - d / 2, z1: cz + d / 2, op: 1, base: alt });
}
// terraço: laje de cobertura (o piso fica com a laje dos sobrados), pingadeira em volta e caixa d'água num canto
function terraco(x0, y0, x1, y1) {
  const L = W3.ALT.casa, g = new T3.Group(), mPing = mat('pingadeira', { color: 0xd8d2c6, roughness: 0.8 });
  const w = (x1 - x0 + 1) * TM, d = (y1 - y0 + 1) * TM, cx = (x0 + x1 + 1) / 2 * TM, cz = (y0 + y1 + 1) / 2 * TM;
  const topo = new T3.Mesh(new T3.BoxGeometry(w, 0.04, d), mat('laje', { color: 0xa8a39a, roughness: 0.9 })); topo.position.set(cx, L + 0.02, cz); topo.receiveShadow = true; g.add(topo);
  for (const [px, pz, sx, sz] of [[cx, cz - d / 2, w + 0.2, 0.18], [cx, cz + d / 2, w + 0.2, 0.18], [cx - w / 2, cz, 0.18, d], [cx + w / 2, cz, 0.18, d]]) { const p = new T3.Mesh(new T3.BoxGeometry(sx, 0.16, sz), mPing); p.position.set(px, L + 0.1, pz); p.castShadow = true; g.add(p); }
  const cxa = new T3.Mesh(new T3.CylinderGeometry(0.42, 0.38, 0.75, 14), mat('caixaDagua', { color: 0x2f6fb0, roughness: 0.5 })); cxa.position.set(x0 * TM + 0.6, L + 0.45, y0 * TM + 0.6); cxa.castShadow = true; g.add(cxa);
  // batente da porta do terraço (vão na mureta)
  const mBat = mat('portaTerraco', { color: 0x5a3a20, roughness: 0.65 });
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const borda = x === x0 || x === x1 || y === y0 || y === y1;
    if (!borda || SB(x, y) || (base().andar && base().andar[y * W + x] !== 1)) continue;
    const horiz = y === y0 || y === y1;
    const px = (x + 0.5) * TM, pz = (y + 0.5) * TM;
    for (const s of [-1, 1]) {
      const bat = new T3.Mesh(geo('batV', () => new T3.BoxGeometry(0.1, 1.1, 0.1)), mBat);
      bat.position.set(px + (horiz ? s * 0.45 : 0), L + 0.55, pz + (horiz ? 0 : s * 0.45));
      bat.castShadow = true; g.add(bat);
    }
    const verga = new T3.Mesh(new T3.BoxGeometry(horiz ? 1.1 : 0.14, 0.12, horiz ? 0.14 : 1.1), mBat);
    verga.position.set(px, L + 1.15, pz); verga.castShadow = true; g.add(verga);
  }
  scene.add(g);
}
function telhadoDuasAguas(cx, cz, w, d, alt, mTelha, kParede, incl = 0.68) { // caimento de telhado de casa de verdade (~34°)
  const aoLongoX = w >= d, L = (aoLongoX ? w : d) + 0.6, V = (aoLongoX ? d : w) + 0.6, h = V / 2 * incl;
  // duas águas (prisma) com a cumeeira ao longo do lado maior
  const g = new T3.BufferGeometry();
  const p = [-L / 2, 0, -V / 2, L / 2, 0, -V / 2, L / 2, h, 0, -L / 2, h, 0, -L / 2, 0, V / 2, L / 2, 0, V / 2, L / 2, h, 0, -L / 2, h, 0];
  const uv = [0, 0, L / 2, 0, L / 2, V / 3, 0, V / 3, 0, 0, L / 2, 0, L / 2, V / 3, 0, V / 3];
  g.setAttribute('position', new T3.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new T3.Float32BufferAttribute(uv, 2));
  g.setIndex([0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7]); g.computeVertexNormals();
  const mm = (mTelha.isMaterial ? mTelha : new T3.MeshStandardMaterial({ map: mTelha, roughness: 0.8, side: T3.DoubleSide })).clone(); mm.transparent = true; mm.map = mm.map; if (mm.map) { mm.map = mm.map.clone(); mm.map.needsUpdate = true; mm.map.repeat.set(1, 1); }
  const telha = new T3.Mesh(g, mm); telha.castShadow = telha.receiveShadow = true;
  // oitões (triângulos de parede nas pontas)
  const tri = new T3.BufferGeometry(); const V2 = V / 2 - 0.3;
  tri.setAttribute('position', new T3.Float32BufferAttribute([0, 0, -V2, 0, 0, V2, 0, h - 0.3 * incl, 0], 3)); tri.setAttribute('uv', new T3.Float32BufferAttribute([0, 0, 1, 0, 0.5, 0.3], 2)); tri.computeVertexNormals();
  const mo = materialDe(kParede).clone(); mo.transparent = true; mo.side = T3.DoubleSide;
  const grupo = new T3.Group();
  const corpoT = new T3.Group(); corpoT.add(telha);
  { const a = tri.clone(), b = tri.clone(); a.translate(-(L / 2 - 0.3), 0, 0); b.translate(L / 2 - 0.3, 0, 0); const o = new T3.Mesh(T3.BufferGeometryUtils.mergeGeometries([a, b]), mo); o.castShadow = false; corpoT.add(o); }
  if (!aoLongoX) corpoT.rotation.y = Math.PI / 2;
  corpoT.position.y = alt + 0.02; grupo.add(corpoT);
  // forro (por baixo, visto de dentro)
  grupo.position.set(cx, 0, cz); scene.add(grupo);
  telhados.push({ grupo, mats: [mm, mo], x0: cx - w / 2, x1: cx + w / 2, z0: cz - d / 2, z1: cz + d / 2, op: 1, base: alt });
}

// cofres, baús, loja, bombas, carcaças, balcão do banco e sacos de areia do mapa
const especiais = { bombas: [], pneus: [], balcao: [], sacos: [], moveis: [] };
// móveis das casas (procedurais): encostados na parede, virados para dentro do cômodo
function montarMoveis(lista) {
  if (!lista.length) return;
  const M = {
    tecido: [mat('mvTec0', { color: 0x5b6b7a, roughness: 0.95 }), mat('mvTec1', { color: 0x7a5b4a, roughness: 0.95 }), mat('mvTec2', { color: 0x4f6b52, roughness: 0.95 })],
    madeira: W3.realista() ? matPbr('wood_planks_grey', { color: 0xa0825f }) : mat('mvMad', { color: 0x7a5a3a, roughness: 0.8 }),
    escura: mat('mvEsc', { color: 0x3a2c20, roughness: 0.7 }), lencol: mat('mvLenc', { color: 0xe8e4dc, roughness: 0.9 }), metal: mat('mvMet', { color: 0x55595e, roughness: 0.5, metalness: 0.6 }),
  };
  const box = (g, w, h, d, m, x, y, z) => { const o = new T3.Mesh(new T3.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  for (const [tx, ty, tp] of lista) {
    // de que lado está a parede: o móvel encosta nela e "olha" para o cômodo
    const lados = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => parede(tx + dx, ty + dy));
    const [dx, dy] = lados[0] || [0, 1], g = new T3.Group();
    g.position.set((tx + 0.5) * TM, 0, (ty + 0.5) * TM); g.rotation.y = Math.atan2(-dx, -dy); // +z do móvel aponta para longe da parede
    const tec = M.tecido[(tx * 7 + ty * 3) % 3], fundo = -TM / 2 + 0.12; // encostado
    if (tp === 1) { // sofá
      box(g, 1.1, 0.42, 0.75, tec, 0, 0.21, fundo + 0.38); box(g, 1.1, 0.5, 0.18, tec, 0, 0.55, fundo + 0.09);
      for (const s of [-1, 1]) box(g, 0.14, 0.6, 0.75, tec, s * 0.55, 0.3, fundo + 0.38);
    } else if (tp === 2) { // mesa com cadeiras
      box(g, 0.95, 0.06, 0.7, M.madeira, 0, 0.74, 0.0); for (const [a, b] of [[-0.42, -0.3], [0.42, -0.3], [-0.42, 0.3], [0.42, 0.3]]) box(g, 0.06, 0.72, 0.06, M.escura, a, 0.36, b);
      for (const s of [-1, 1]) { box(g, 0.4, 0.05, 0.4, M.madeira, s * 0.32, 0.45, 0.48); box(g, 0.4, 0.45, 0.05, M.madeira, s * 0.32, 0.68, 0.66); }
    } else if (tp === 3) { // cama
      box(g, 1.0, 0.32, 1.15, M.escura, 0, 0.16, fundo + 0.58); box(g, 0.94, 0.16, 1.08, M.lencol, 0, 0.4, fundo + 0.6); box(g, 0.7, 0.1, 0.28, M.lencol, 0, 0.53, fundo + 0.22);
      box(g, 1.04, 0.7, 0.08, M.escura, 0, 0.35, fundo + 0.02);
    } else if (tp === 4) { // pilha de caixotes
      box(g, 0.6, 0.6, 0.6, M.madeira, -0.22, 0.3, fundo + 0.32); box(g, 0.55, 0.55, 0.55, M.madeira, 0.33, 0.275, fundo + 0.3); box(g, 0.5, 0.45, 0.5, M.madeira, -0.12, 0.83, fundo + 0.3);
    } else { // armário baixo (aparador)
      box(g, 1.1, 0.85, 0.45, M.madeira, 0, 0.425, fundo + 0.24); for (const s of [-1, 1]) box(g, 0.5, 0.7, 0.02, M.escura, s * 0.27, 0.43, fundo + 0.47); box(g, 0.3, 0.25, 0.2, M.metal, 0.25, 0.98, fundo + 0.2);
    }
    scene.add(g);
  }
}
function construirEspeciais() {
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (SB(x, y) !== 4) continue;
    const cx = (x + 0.5) * TM, cz = (y + 0.5) * TM, f = F(x, y);
    const ehBau = S.BAUS.some(b => Math.abs(b.x * S.ESC - cx) < 0.7 && Math.abs(b.y * S.ESC - cz) < 0.7), ehLoja = S.LOJAS.some(b => Math.abs(b.x * S.ESC - cx) < 0.7 && Math.abs(b.y * S.ESC - cz) < 0.7);
    if (ehBau || ehLoja) continue;
    const mv = base().movel && base().movel[y * W + x];
    if (mv) { especiais.moveis.push([x, y, mv]); continue; }
    if (f === 7) especiais.bombas.push([cx, cz]); else if (f === 8) especiais.pneus.push([cx, cz]); else if (f === 5) especiais.balcao.push([cx, cz]); else especiais.sacos.push([cx, cz, parede(x - 1, y) || SB(x - 1, y) === 4 || SB(x + 1, y) === 4]);
  }
  montarMoveis(especiais.moveis);
  // sacos de areia (forma orgânica)
  const saco = M3.geo('sacoAreia', () => { const g = new T3.CapsuleGeometry(0.16, 0.3, 2, 6); g.rotateZ(Math.PI / 2); g.scale(1, 0.62, 0.95); return g; });
  const mSaco = new T3.MeshStandardMaterial({ map: tex(tela2d(64, 64, (g, w, h) => { g.fillStyle = '#a8956a'; g.fillRect(0, 0, w, h); for (let i = 0; i < w; i += 3) { g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(i, 0, 1, h); g.fillRect(0, i, w, 1); } grao(g, w, h, 20); }), 2, 2), roughness: 0.95 });
  W3.geoSaco = saco; W3.matSaco = mSaco;
  const lista = [];
  for (const [cx, cz, horiz] of especiais.sacos) for (let camada = 0; camada < 4; camada++) for (let k = -1; k <= 1; k++) {
    const off = (camada % 2) * 0.2; if (k === 1 && camada % 2) continue;
    lista.push([cx + (horiz ? k * 0.4 + off : (R() - 0.5) * 0.05), 0.1 + camada * 0.21, cz + (horiz ? (R() - 0.5) * 0.05 : k * 0.4 + off), horiz]);
  }
  const d = new T3.Object3D();
  const im = new T3.InstancedMesh(saco, mSaco, lista.length);
  lista.forEach(([x, y, z, horiz], i) => { d.position.set(x, y, z); d.rotation.set(0, (horiz ? 0 : Math.PI / 2) + (R() - 0.5) * 0.2, (R() - 0.5) * 0.08); d.updateMatrix(); im.setMatrixAt(i, d.matrix); });
  im.castShadow = im.receiveShadow = true; scene.add(im); solidos.push(im);
  // bombas de gasolina
  for (const [cx, cz] of especiais.bombas) {
    const g = new T3.Group();
    const ilha = new T3.Mesh(new T3.BoxGeometry(1.1, 0.18, 1.1), mat('ilha', { color: 0xbdbdbd, roughness: 0.7 })); ilha.position.y = 0.09; g.add(ilha);
    const corpo = new T3.Mesh(new T3.BoxGeometry(0.55, 1.55, 0.4), mat('bomba', { color: 0xd61f1f, roughness: 0.4 })); corpo.position.y = 0.95; g.add(corpo);
    const visor = new T3.Mesh(new T3.PlaneGeometry(0.36, 0.25), new T3.MeshStandardMaterial({ color: 0x0b1220, emissive: 0x22c55e, emissiveIntensity: 0.6 })); visor.position.set(0, 1.35, 0.205); g.add(visor);
    const mang = new T3.Mesh(new T3.TorusGeometry(0.2, 0.025, 6, 16, Math.PI), mat('mangueira', { color: 0x111111 })); mang.position.set(0.3, 0.9, 0); mang.rotation.y = Math.PI / 2; g.add(mang);
    g.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; solidos.push(o); } });
    g.position.set(cx, 0, cz); scene.add(g);
  }
  // pilhas de pneus no desmanche
  const mPneu = mat('pneu', { color: 0x141414, roughness: 0.9 });
  for (const [cx, cz] of especiais.pneus) for (let k = 0; k < 3; k++) { const p = new T3.Mesh(geo('pneuT', () => new T3.TorusGeometry(0.32, 0.14, 10, 20)), mPneu); p.rotation.x = Math.PI / 2; p.position.set(cx + (R() - 0.5) * 0.1, 0.14 + k * 0.27, cz + (R() - 0.5) * 0.1); p.castShadow = true; scene.add(p); solidos.push(p); }
  // balcão do banco
  for (const [cx, cz] of especiais.balcao) {
    const b = new T3.Mesh(geo('balcao', () => new T3.BoxGeometry(TM, 1.0, TM * 0.7)), mat('madEsc', { color: 0x4a2f1c, roughness: 0.5 })); b.position.set(cx, 0.5, cz); b.castShadow = b.receiveShadow = true; scene.add(b); solidos.push(b);
    const tp = new T3.Mesh(geo('marmore', () => new T3.BoxGeometry(TM + 0.02, 0.06, TM * 0.78)), mat('marmore', { color: 0xe8e4dc, roughness: 0.15, metalness: 0.1 })); tp.position.set(cx, 1.03, cz); scene.add(tp);
  }
  // cofres
  const aco = mat('aco', { color: 0x8a919b, roughness: 0.4, metalness: 0.6 }), ouro = mat('ouro', { color: 0xd4a017, roughness: 0.25, metalness: 1 });
  S.COFRES.forEach((c, t) => {
    const g = new T3.Group();
    const corpo = new T3.Mesh(new T3.BoxGeometry(1.15, 2.3, 2.3), aco); corpo.position.y = 1.15; corpo.castShadow = corpo.receiveShadow = true; g.add(corpo);
    const fx = new T3.Mesh(new T3.BoxGeometry(1.2, 0.12, 2.34), new T3.MeshStandardMaterial({ color: t ? 0xdc2626 : 0x2563eb, emissive: t ? 0xdc2626 : 0x2563eb, emissiveIntensity: 1.2 })); fx.position.y = 2.0; g.add(fx);
    const lado = t ? -1 : 1;
    const roda = new T3.Mesh(new T3.TorusGeometry(0.38, 0.06, 10, 28), ouro); roda.position.set(0.6 * lado, 1.1, 0); roda.rotation.y = Math.PI / 2; g.add(roda);
    for (let k = 0; k < 3; k++) { const r = new T3.Mesh(new T3.CylinderGeometry(0.03, 0.03, 0.76, 6), ouro); r.position.set(0.62 * lado, 1.1, 0); r.rotation.x = k / 3 * Math.PI; g.add(r); }
    g.position.set(c.x * S.ESC, 0, c.y * S.ESC); scene.add(g); solidos.push(corpo);
  });
  // baús e lojas
  const mBau = new T3.MeshStandardMaterial({ map: tex(texTabuas('#7a4f24')), roughness: 0.7 }), ferro = mat('ferroBau', { color: 0x2b2b2b, metalness: 0.7, roughness: 0.4 });
  S.BAUS.forEach((b, t) => {
    const g = new T3.Group();
    const cx = new T3.Mesh(new T3.BoxGeometry(1.1, 0.62, 0.7), mBau); cx.position.y = 0.31; g.add(cx);
    const tampa = new T3.Mesh(new T3.CylinderGeometry(0.35, 0.35, 1.1, 16, 1, false, 0, Math.PI), mBau); tampa.rotation.set(0, 0, Math.PI / 2); tampa.position.y = 0.62; g.add(tampa);
    for (const s of [-0.4, 0.4]) { const fi = new T3.Mesh(new T3.BoxGeometry(0.06, 0.64, 0.72), ferro); fi.position.set(s, 0.32, 0); g.add(fi); }
    const tr = new T3.Mesh(new T3.BoxGeometry(0.14, 0.16, 0.06), ouro); tr.position.set(0, 0.55, 0.37); g.add(tr);
    g.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; solidos.push(o); } });
    g.position.set(b.x * S.ESC, 0, b.y * S.ESC); scene.add(g);
  });
  S.LOJAS.forEach((l, t) => {
    const g = new T3.Group();
    const bal = new T3.Mesh(new T3.BoxGeometry(1.2, 1.0, 0.8), mat('balcaoLoja', { color: 0x30343b, roughness: 0.6 })); bal.position.y = 0.5; g.add(bal);
    // monitor grande com "LOJA" acesa (antes uma telinha azul que não chamava atenção)
    const tTela = tex(tela2d(256, 160, (c, w, h) => { c.fillStyle = '#04140a'; c.fillRect(0, 0, w, h); c.fillStyle = '#22c55e'; c.font = '900 64px Segoe UI'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('🛒', w / 2, h * 0.36); c.font = '900 40px Segoe UI'; c.fillText('LOJA', w / 2, h * 0.78); }));
    const pe = new T3.Mesh(new T3.BoxGeometry(0.08, 0.35, 0.08), mat('peMonitor', { color: 0x1f2328, roughness: 0.5 })); pe.position.set(0, 1.17, 0); g.add(pe);
    const tela = new T3.Mesh(new T3.BoxGeometry(0.95, 0.62, 0.05), [mat('moldMonitor', { color: 0x15171a, roughness: 0.4 }), mat('moldMonitor', { color: 0x15171a }), mat('moldMonitor', { color: 0x15171a }), mat('moldMonitor', { color: 0x15171a }), new T3.MeshStandardMaterial({ map: tTela, emissive: 0xffffff, emissiveMap: tTela, emissiveIntensity: 1.1 }), new T3.MeshStandardMaterial({ map: tTela, emissive: 0xffffff, emissiveMap: tTela, emissiveIntensity: 1.1 })]);
    tela.position.set(0, 1.62, 0); tela.rotation.x = -0.12; g.add(tela);
    // letreiro que flutua em cima (sempre de frente para a câmera) e anel aceso no chão na cor do time
    const corT = t ? '#ef4444' : '#3b82f6';
    const sp = new T3.Sprite(new T3.SpriteMaterial({ map: tex(tela2d(512, 128, (c, w, h) => { c.fillStyle = 'rgba(8,12,20,.82)'; c.beginPath(); c.roundRect(6, 10, w - 12, h - 20, 26); c.fill(); c.strokeStyle = corT; c.lineWidth = 8; c.stroke(); c.fillStyle = '#fff'; c.font = '900 64px Segoe UI'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('🛒 LOJA (L)', w / 2, h / 2 + 3); })), depthWrite: false }));
    sp.scale.set(2.4, 0.6, 1); sp.position.set(0, 2.85, 0); g.add(sp);
    const anel = new T3.Mesh(new T3.RingGeometry(1.15, 1.35, 40), new T3.MeshBasicMaterial({ color: t ? 0xef4444 : 0x3b82f6, transparent: true, opacity: 0.75, depthWrite: false, toneMapped: false })); anel.rotation.x = -Math.PI / 2; anel.position.y = 0.04; g.add(anel);
    g.userData.naoMesclar = true;
    const arm = new T3.Mesh(new T3.BoxGeometry(1.2, 2.0, 0.3), mat('armario', { color: 0x3f3f46, roughness: 0.6 })); arm.position.set(0, 1.0, 0.7 * (l.y > 1280 ? 1 : -1)); g.add(arm);
    g.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; solidos.push(o); } });
    g.position.set(l.x * S.ESC, 0, l.y * S.ESC); scene.add(g);
  });
  // grades das celas (sobem quando alguém abre)
  const mGrade = mat('grade', { color: 0x2b2e33, roughness: 0.35, metalness: 0.85 });
  W3.grades = [0, 1].map(tm => {
    const g = new T3.Group(); g.userData.naoMesclar = true;
    // barras (com sombra) e travessas (sem) juntadas: a grade sobe inteira, nenhuma peça se mexe sozinha
    const barras = [], travessas = [], gB = geo('barra', () => new T3.CylinderGeometry(0.03, 0.03, 2.4, 8)), gT = geo('travessa', () => new T3.BoxGeometry(0.06, 0.06, TM));
    for (const i of S.CELAS[tm].grade) { const x = (i % W + 0.5) * TM, z = (Math.floor(i / W) + 0.5) * TM; for (let k = -2; k <= 2; k++) barras.push(gB.clone().translate(x, 1.2, z + k * 0.22)); for (const y of [0.3, 1.2, 2.3]) travessas.push(gT.clone().translate(x, y, z)); }
    if (barras.length) { const b = new T3.Mesh(T3.BufferGeometryUtils.mergeGeometries(barras, false), mGrade); b.castShadow = true; g.add(b); }
    if (travessas.length) g.add(new T3.Mesh(T3.BufferGeometryUtils.mergeGeometries(travessas, false), mGrade));
    scene.add(g); return g;
  });
  W3.grade = (tm, aberta, dt) => { const g = W3.grades[tm]; if (!g) return; g.position.y += ((aberta ? 2.3 : 0) - g.position.y) * Math.min(1, dt * 4); };
  // bandeiras dos territórios
  W3.bandeiras = S.TERRITORIOS.map(t => {
    const g = new T3.Group(); g.userData.naoMesclar = true;
    const mastro = new T3.Mesh(new T3.CylinderGeometry(0.05, 0.06, 6, 10), mat('mastro', { color: 0xd4d4d8, metalness: 0.7, roughness: 0.3 })); mastro.position.y = 3; mastro.castShadow = true; g.add(mastro);
    const pano = new T3.Mesh(new T3.PlaneGeometry(1.6, 1.0, 10, 4), new T3.MeshStandardMaterial({ color: 0xffffff, side: T3.DoubleSide, roughness: 0.8 })); pano.position.set(0.82, 5.4, 0); pano.castShadow = true; g.add(pano);
    const anel = new T3.Mesh(new T3.RingGeometry(t.r * S.ESC - 0.12, t.r * S.ESC, 64), new T3.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4, depthWrite: false })); anel.rotation.x = -Math.PI / 2; anel.position.y = 0.03; g.add(anel);
    const prog = new T3.Mesh(new T3.RingGeometry(t.r * S.ESC - 0.5, t.r * S.ESC - 0.15, 64, 1, 0, 0.01), new T3.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.55, depthWrite: false })); prog.rotation.x = -Math.PI / 2; prog.position.y = 0.035; g.add(prog);
    g.position.set(t.x * S.ESC, 0, t.y * S.ESC); scene.add(g);
    return { g, pano, anel, prog, r: t.r * S.ESC, ultimo: -9 };
  });
}
W3.atualizarBandeiras = function (tr, tempo) {
  if (!W3.bandeiras || !tr) return;
  W3.bandeiras.forEach((b, k) => {
    const [dono, prog, disp] = tr[k];
    const cor = dono === 0 ? 0x3b82f6 : dono === 1 ? 0xef4444 : 0xe5e7eb;
    b.pano.material.color.setHex(cor); b.anel.material.color.setHex(disp ? (Math.floor(tempo * 4) % 2 ? 0xfacc15 : 0xffffff) : cor);
    const pos = b.pano.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) { const x = pos.getX(i) + 0.8; pos.setZ(i, Math.sin(x * 3 - tempo * 5) * 0.12 * x); }
    pos.needsUpdate = true;
    if (Math.abs(prog - b.ultimo) > 0.005) { b.ultimo = prog; b.prog.geometry.dispose(); b.prog.geometry = new T3.RingGeometry(b.r - 0.5, b.r - 0.15, 64, 1, Math.PI / 2, Math.max(0.01, Math.abs(prog) * Math.PI * 2)); b.prog.material.color.setHex(prog < 0 ? 0x3b82f6 : 0xef4444); }
  });
};

// água: ondas que se mexem (várias ondas somadas), reflexo do céu mais forte olhando de lado (Fresnel),
// brilho do sol, cor clara na beira e escura no fundo, espuma na margem
const aguaU = { tempo: { value: 0 }, mascara: { value: null }, topo: { value: new T3.Color(0x2d6fd6) }, horiz: { value: new T3.Color(0xbcd4ec) }, solDir: { value: new T3.Vector3(0, 1, 0) }, solCor: { value: new T3.Color(0xffffff) }, noite: { value: 0 } };
function criarMatAgua(mascara) {
  aguaU.mascara.value = mascara;
  const m = new T3.ShaderMaterial({
    transparent: true, depthWrite: false, fog: true,
    uniforms: T3.UniformsUtils.merge([T3.UniformsLib.fog, {}]),
    vertexShader: `
      uniform float tempo; varying vec3 vMundo; varying vec2 vUv;
      #include <fog_pars_vertex>
      void main() {
        vUv = uv; vec3 p = position;
        vec4 mundo = modelMatrix * vec4(p, 1.0);
        float t = tempo;
        p.z += 0.035 * sin(mundo.x * 0.9 + t * 1.3) + 0.025 * sin(mundo.z * 1.3 - t * 1.1) + 0.015 * sin((mundo.x + mundo.z) * 2.1 + t * 2.0);
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        vMundo = (modelMatrix * vec4(p, 1.0)).xyz;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform float tempo, noite; uniform sampler2D mascara; uniform vec3 topo, horiz, solDir, solCor;
      varying vec3 vMundo; varying vec2 vUv;
      #include <fog_pars_fragment>
      // ondas: derivadas de várias ondas senoidais em direções diferentes
      vec2 onda(vec2 p, vec2 d, float f, float a, float v) { float k = dot(p, d) * f + tempo * v; return d * (a * f * cos(k)); }
      void main() {
        float m = texture2D(mascara, vUv).r;
        if (m < 0.02) discard;
        vec2 p = vMundo.xz, g = vec2(0.0);
        g += onda(p, normalize(vec2(1.0, 0.3)), 0.55, 0.06, 1.2);
        g += onda(p, normalize(vec2(-0.4, 1.0)), 0.9, 0.04, 1.6);
        g += onda(p, normalize(vec2(0.7, -0.7)), 1.7, 0.022, 2.3);
        g += onda(p, normalize(vec2(-1.0, -0.2)), 3.1, 0.012, 3.1);
        g += onda(p, normalize(vec2(0.2, 1.0)), 6.3, 0.006, 4.2);
        vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
        vec3 v = normalize(cameraPosition - vMundo);
        float fres = 0.03 + 0.97 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
        vec3 r = reflect(-v, n);
        vec3 ceu = mix(horiz, topo, clamp(r.y * 1.6, 0.0, 1.0));
        float sol = pow(max(dot(r, normalize(solDir)), 0.0), 420.0) * 6.0 + pow(max(dot(r, normalize(solDir)), 0.0), 40.0) * 0.25;
        // cor da água: verde-azulada clara na beira, azul petróleo no fundo
        float fundo = smoothstep(0.25, 0.95, m);
        vec3 corAgua = mix(vec3(0.12, 0.62, 0.62), vec3(0.02, 0.26, 0.42), fundo) * mix(1.0, 0.25, noite); // turquesa na beira, azul no fundo
        vec3 cor = mix(corAgua, ceu, fres) + solCor * sol * (1.0 - noite * 0.7);
        // espuma na margem
        float borda = 1.0 - smoothstep(0.15, 0.45, m);
        float ruido = 0.5 + 0.5 * sin(p.x * 3.7 + tempo * 1.5) * sin(p.y * 4.3 - tempo * 1.2);
        cor = mix(cor, vec3(0.92, 0.95, 0.95) * mix(1.0, 0.3, noite), borda * ruido * 0.55);
        float alfa = clamp(smoothstep(0.02, 0.3, m) * (0.62 + 0.3 * fres + 0.3 * fundo), 0.0, 0.98);
        gl_FragColor = vec4(cor, alfa);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  Object.assign(m.uniforms, aguaU);
  return m;
}
function construirLagoFerrovia() {
  // lago: espelho d'água com o contorno dos quadrados de água
  let x0 = W, x1 = 0, y0 = H, y1 = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (F(x, y) === S.CHAO.AGUA) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (x1 >= x0) {
    const nx = x1 - x0 + 3, ny = y1 - y0 + 3, k = 16;
    const masc = tela2d(nx * k, ny * k, (g) => { g.filter = 'blur(10px)'; g.fillStyle = '#fff'; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (F(x, y) === S.CHAO.AGUA) g.fillRect((x - x0 + 1) * k - 4, (y - y0 + 1) * k - 4, k + 8, k + 8); });
    const tm = new T3.CanvasTexture(masc);
    const agua = new T3.Mesh(new T3.PlaneGeometry(nx * TM, ny * TM, Math.min(160, nx * 2), Math.min(60, ny * 2)), criarMatAgua(tm));
    agua.rotation.x = -Math.PI / 2; agua.position.set((x0 - 1 + nx / 2) * TM, 0.02, (y0 - 1 + ny / 2) * TM); agua.userData.naoMesclar = true; agua.renderOrder = 2; scene.add(agua);
    W3.agua = agua;
  }
  construirIlha();
  construirFerrovia();
  construirEstacao();
}
// ilha dos caranguejos (no meio do lago, de frente para a placa da beira sul): pedras e tufos de capim
function construirIlha() {
  const IL = S.ILHA, hM = (tx, ty) => S.alturaEm(base(), tx * S.TILE, ty * S.TILE) * S.ESC;
  const noChao = (tx, ty, lim = 0.7) => S.ilhaForma(tx, ty) < lim;
  const g = new T3.Group();
  // pedras (esferas amassadas) espalhadas pela beira, sempre em terra firme
  const mPedra = mat('ilhaPedra', { color: 0x8a8780, roughness: 0.95 }), rnd = rng(77);
  for (let i = 0, n = 0; i < 80 && n < 9; i++) {
    const tx = IL.cx + (rnd() * 2 - 1) * IL.rx * 0.75, ty = IL.cy + (rnd() * 2 - 1) * IL.ry * 0.75;
    if (!noChao(tx, ty, 0.72)) continue; n++;
    const r = 0.14 + rnd() * 0.2, p = new T3.Mesh(geo('ilhaPedraG', () => new T3.IcosahedronGeometry(1, 1)), mPedra);
    p.scale.set(r * (1 + rnd() * 0.5), r * 0.6, r * (1 + rnd() * 0.5)); p.rotation.y = rnd() * 6; p.position.set(tx * TM, hM(tx, ty) + r * 0.2, ty * TM); p.castShadow = p.receiveShadow = true; g.add(p);
  }
  // tufos de capim
  const mCapim = mat('ilhaCapim', { color: 0x5c8a3a, roughness: 0.9, side: T3.DoubleSide });
  for (let i = 0, n = 0; i < 120 && n < 26; i++) {
    const tx = IL.cx + (rnd() * 2 - 1) * IL.rx * 0.7, ty = IL.cy + (rnd() * 2 - 1) * IL.ry * 0.7;
    if (!noChao(tx, ty, 0.5)) continue; n++;
    const t = new T3.Mesh(geo('ilhaCapimG', () => new T3.ConeGeometry(0.1, 0.42, 5)), mCapim); t.position.set(tx * TM, hM(tx, ty) + 0.18, ty * TM); t.scale.set(1 + rnd(), 0.7 + rnd() * 0.8, 1 + rnd()); t.rotation.z = (rnd() - 0.5) * 0.3; g.add(t);
  }
  scene.add(g);
}
// ferrovia: dormentes de concreto e dois trilhos de aço de borda a borda (o leito é plano, no nível 0),
// bocas escuras nos muros das pontas (o trem sai de dentro delas) e cruzes de santo andré nas passagens de nível
function construirFerrovia() {
  const TR = S.TREM, zC = TR.yC * TM, bitola = 1.6, d = new T3.Object3D();
  const mDorm = mat('dormente', { color: 0x8b857b, roughness: 0.95 });
  const mTrilho = new T3.MeshStandardMaterial({ color: 0x8a8d91, roughness: 0.35, metalness: 0.85 });
  const mAlma = mat('trilhoAlma', { color: 0x4a3a2c, roughness: 0.8, metalness: 0.3 }); // lateral enferrujada
  const passo = 0.62, n = Math.floor(AX / passo);
  const dorm = new T3.InstancedMesh(geo('dormente', () => new T3.BoxGeometry(0.26, 0.14, 2.5)), mDorm, n);
  for (let k = 0; k < n; k++) { d.position.set((k + 0.5) * passo, 0.05, zC); d.rotation.set(0, (R() - 0.5) * 0.03, 0); d.updateMatrix(); dorm.setMatrixAt(k, d.matrix); }
  dorm.receiveShadow = true; dorm.castShadow = false; dorm.computeBoundingSphere(); scene.add(dorm);
  for (const s of [-1, 1]) {
    const alma = new T3.Mesh(new T3.BoxGeometry(AX, 0.13, 0.07), mAlma); alma.position.set(CX, 0.185, zC + s * bitola / 2); alma.receiveShadow = true; scene.add(alma);
    const boleto = new T3.Mesh(new T3.BoxGeometry(AX, 0.04, 0.09), mTrilho); boleto.position.set(CX, 0.27, zC + s * bitola / 2); scene.add(boleto);
  }
  // bocas nos muros das pontas: vão escuro com moldura de concreto (o trem aparece e some por ali)
  const mBoca = new T3.MeshBasicMaterial({ color: 0x050505 }), mMold = materialDe('borda');
  for (const [x, s] of [[TM + 0.02, 1], [AX - TM - 0.02, -1]]) {
    const boca = new T3.Mesh(new T3.PlaneGeometry(4.2, 4.4), mBoca); boca.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2; boca.position.set(x, 2.2, zC); boca.userData.naoMesclar = true; scene.add(boca);
    for (const [dz, w, h, y] of [[-2.35, 0.5, 4.9, 2.45], [2.35, 0.5, 4.9, 2.45], [0, 5.2, 0.5, 4.65]]) { const m = new T3.Mesh(new T3.BoxGeometry(0.3, h, w), mMold); m.position.set(x + s * 0.15, y, zC + dz); m.castShadow = true; scene.add(m); }
  }
  // passagens de nível: onde a estrada atravessa o leito, uma cruz de santo andré de cada lado
  const curva = base().curva, mPoste = mat('posteCruz', { color: 0xdedede, roughness: 0.5 });
  const mCruz = new T3.MeshStandardMaterial({ map: tex(tela2d(256, 32, (g, w, h) => { for (let x = 0; x < w; x += 32) { g.fillStyle = (x / 32) % 2 ? '#c81e1e' : '#f5f5f5'; g.fillRect(x, 0, 32, h); } })), roughness: 0.5 });
  for (let x = 1; x < W - 1; x++) {
    if (!(curva[TR.yC * W + x] === 1 && curva[TR.yC * W + x - 1] !== 1)) continue;
    let x1 = x; while (x1 < W - 1 && curva[TR.yC * W + x1 + 1] === 1) x1++;
    for (const [px, pz] of [[x - 1.2, TR.y0 - 1.3], [x1 + 2.2, TR.y1 + 2.3]]) {
      const g = new T3.Group(), alt = S.alturaEm(base(), px * 40, pz * 40) * S.ESC;
      const poste = new T3.Mesh(new T3.CylinderGeometry(0.06, 0.06, 3.2, 8), mPoste); poste.position.y = 1.6; g.add(poste);
      for (const a of [0.6, -0.6]) { const b = new T3.Mesh(new T3.BoxGeometry(1.5, 0.22, 0.04), mCruz); b.position.y = 2.75; b.rotation.z = a; g.add(b); }
      g.position.set(px * TM, alt, pz * TM); g.traverse(o => { if (o.isMesh) o.castShadow = true; }); scene.add(g);
    }
    x = x1;
  }
}
// Estação Carema como a de verdade (foto de Santa Rita-MA): casinha comprida de reboco amarelo, pilastras e
// molduras vermelhas nas quinas e em volta das portas, telhado de barro de duas águas com beiral largo nos lados
// compridos apoiado em mãos-francesas verdes, "CAREMA" pintado no oitão e plataforma com borda caiada.
// As paredes e o telhado principal vêm do mapa (como as outras casas, com o estilo de parede 'estacao').
function construirEstacao() {
  const E = S.ESTACAO, H = W3.ALT.casa, cx = (E.x0 + E.x1 + 1) / 2 * TM;
  const xW = E.x0 * TM, xE = (E.x1 + 1) * TM, zN = E.y0 * TM, zS = (E.y1 + 1) * TM, largX = xE - xW, largZ = zS - zN;
  const pz1 = (E.py1 + 1) * TM, px0 = E.px0 * TM, px1 = (E.px1 + 1) * TM, pw = px1 - px0;
  const caixa = (sx, sy, sz, x, y, z, m, sombra = true) => { const o = new T3.Mesh(new T3.BoxGeometry(sx, sy, sz), m); o.position.set(x, y, z); o.castShadow = sombra; o.receiveShadow = true; scene.add(o); return o; };
  const mVermelho = mat('estVermelho', { color: 0xc0493c, roughness: 0.85 });
  const mVerde = mat('estVerde', { color: 0x2f6b4f, roughness: 0.6, metalness: 0.2 });
  // ---- pilastras vermelhas nas 4 quinas e faixa vermelha no alto das paredes ----
  for (const x of [xW, xE]) for (const z of [zN, zS]) caixa(0.5, H, 0.5, x + (x === xW ? 0.2 : -0.2), H / 2, z + (z === zN ? 0.2 : -0.2), mVermelho);
  for (const z of [zN - 0.04, zS + 0.04]) caixa(largX + 0.1, 0.28, 0.1, cx, H - 0.14, z, mVermelho);
  for (const x of [xW - 0.04, xE + 0.04]) caixa(0.1, 0.28, largZ + 0.1, x, H - 0.14, (zN + zS) / 2, mVermelho);
  // ---- molduras vermelhas em volta das portas e janelas (vãos vizinhos viram um só: porta dupla) ----
  const vaos = [...E.portas.map(([x, y]) => [x, y, 'p']), ...E.janelas.map(([x, y]) => [x, y, 'j'])];
  const feito = new Set();
  for (const [x, y, tipo] of vaos) {
    const k = x + ',' + y; if (feito.has(k)) continue; feito.add(k);
    const naFrente = y === E.y0 || y === E.y1, sai = naFrente ? (y === E.y0 ? -1 : 1) : (x === E.x0 ? -1 : 1);
    let a = naFrente ? x : y, b = a; // junta vãos vizinhos do mesmo tipo
    while (vaos.some(([vx, vy, vt]) => vt === tipo && (naFrente ? vy === y && vx === b + 1 : vx === x && vy === b + 1))) { b++; feito.add(naFrente ? b + ',' + y : x + ',' + b); }
    const ini = a * TM, fim = (b + 1) * TM, meio = (ini + fim) / 2, topo = tipo === 'p' ? 2.95 : 2.2, pe = tipo === 'p' ? 0 : 0.95;
    const face = naFrente ? (y === E.y0 ? zN : zS) + sai * 0.05 : (x === E.x0 ? xW : xE) + sai * 0.05;
    const lado = (u, h, yy, comp) => naFrente ? caixa(comp, h, 0.1, u, yy, face, mVermelho, false) : caixa(0.1, h, comp, face, yy, u, mVermelho, false);
    for (const u of [ini - 0.11, fim + 0.11]) lado(u, topo - pe + 0.22, (topo + pe) / 2 + 0.11, 0.22); // ombreiras
    lado(meio, 0.24, topo + 0.12, fim - ini + 0.44);                                                    // verga
    if (tipo === 'j') lado(meio, 0.12, pe - 0.06, fim - ini + 0.44);                                     // peitoril
  }
  // ---- "CAREMA" pintado nos dois oitões e a borda vermelha do triângulo ----
  const incl = S.TELHADO.incl, V = largZ + 0.6, hT = V / 2 * incl;
  const mLetra = new T3.MeshStandardMaterial({ map: tex(tela2d(512, 128, (g, w, h) => { g.font = '700 92px Georgia, Times New Roman, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#9c2f25'; g.fillText('CAREMA', w / 2, h / 2 + 4); })), transparent: true, alphaTest: 0.3, roughness: 0.9 });
  const ang = Math.atan2(hT, V / 2), lenBorda = Math.hypot(V / 2, hT);
  for (const [x, s] of [[xW, -1], [xE, 1]]) {
    const letra = new T3.Mesh(new T3.PlaneGeometry(2.6, 0.65), mLetra); letra.position.set(x + s * 0.04, H + 0.62, (zN + zS) / 2); letra.rotation.y = s * Math.PI / 2; scene.add(letra);
    for (const lado of [-1, 1]) { const b = caixa(0.12, 0.22, lenBorda, x + s * 0.06, H + 0.02 + hT / 2, (zN + zS) / 2 + lado * V / 4, mVermelho, false); b.rotation.x = lado * ang; }
  }
  // ---- beiral largo de telha de barro nos dois lados compridos, apoiado em mãos-francesas verdes ----
  const mTelhaBase = W3.realista() ? matPbr('roof_tiles_14', { side: T3.DoubleSide, color: 0xffeee6 }) : new T3.MeshStandardMaterial({ map: texTelha(), roughness: 0.8, side: T3.DoubleSide });
  const L = largX + 0.6;
  for (const [z, s, ext] of [[zS, 1, 2.1], [zN, -1, 1.3]]) {
    const queda = ext * 0.24, a = Math.atan2(queda, ext), g = new T3.Group();
    const geoB = new T3.PlaneGeometry(L, Math.hypot(ext, queda)), uv = geoB.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * L / 2, uv.getY(i) * ext / 3);
    const mm = mTelhaBase.clone(); mm.transparent = true;
    const aba = new T3.Mesh(geoB, mm); aba.rotation.x = -Math.PI / 2 + s * a; aba.position.set(0, -queda / 2, s * ext / 2); aba.castShadow = aba.receiveShadow = true; g.add(aba);
    const testeira = new T3.Mesh(new T3.BoxGeometry(L, 0.2, 0.05), mVerde); testeira.position.set(0, -queda - 0.08, s * ext); g.add(testeira); // tábua da ponta
    g.position.set(cx, H + 0.01, z); scene.add(g);
    telhados.push({ grupo: g, mats: [mm], x0: xW - 0.3, x1: xE + 0.3, z0: s > 0 ? z : z - ext, z1: s > 0 ? z + ext : z, op: 1 });
    // mãos-francesas: caibro sob o beiral + escora em diagonal até a parede, a cada ~2,4 m (nas pilastras e entre portas)
    const nM = Math.max(2, Math.round(largX / 2.4));
    for (let k = 0; k <= nM; k++) {
      const xm = xW + 0.25 + k * (largX - 0.5) / nM;
      const caibro = caixa(0.1, 0.1, ext, xm, H - 0.08 - queda / 2, z + s * ext / 2, mVerde); caibro.rotation.x = s * a;
      const dz = ext * 0.62, dy = 1.15, esc = caixa(0.09, 0.09, Math.hypot(dz, dy), xm, H - 0.1 - dy / 2, z + s * dz / 2, mVerde); esc.rotation.x = -s * Math.atan2(dy, dz);
      caixa(0.16, 0.3, 0.06, xm, H - 0.1 - dy, z + s * 0.03, mVerde, false); // chapinha presa na parede
    }
  }
  // ---- plataforma: borda caiada do lado do trilho e faixa amarela de segurança ----
  caixa(pw, 0.34, 0.32, (px0 + px1) / 2, 0.17, pz1 - 0.16, mat('meioPlat', { color: 0xe9e6dc, roughness: 0.9 }));
  caixa(pw, 0.012, 0.3, (px0 + px1) / 2, 0.006, pz1 - 0.7, mat('faixaPlat', { color: 0xe8c01c, roughness: 0.6 }), false);
  // ---- placa azul com o nome nas duas pontas da plataforma, em dois postes ----
  const mPlaca = new T3.MeshStandardMaterial({ map: tex(texPlaca('CAREMA', '#0f4c81', '#062a4a')), roughness: 0.45, emissive: 0xffffff, emissiveIntensity: 0 });
  mPlaca.emissiveMap = mPlaca.map; mPlaca.userData.max = 0.8; noturnos.push(mPlaca);
  const mPoste = mat('posteCruz', { color: 0xdedede, roughness: 0.5 });
  for (const x of [px0 + 1.6, px1 - 1.6]) {
    caixa(2.6, 0.65, 0.06, x, 2.35, pz1 - 1.4, mPlaca);
    for (const dx of [-1.1, 1.1]) { const p = new T3.Mesh(geo('posteEst', () => new T3.CylinderGeometry(0.05, 0.05, 2.7, 8)), mPoste); p.position.set(x + dx, 1.35, pz1 - 1.45); p.castShadow = true; scene.add(p); }
  }
  // ---- relógio pendurado no beiral, no meio da fachada do trilho ----
  const rel = new T3.Group();
  const cxRel = new T3.Mesh(new T3.CylinderGeometry(0.34, 0.34, 0.12, 24), mVerde); cxRel.rotation.x = Math.PI / 2; rel.add(cxRel);
  const mostr = new T3.MeshStandardMaterial({ map: tex(tela2d(128, 128, (g, w) => { g.fillStyle = '#f4f1e8'; g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 2, 0, Math.PI * 2); g.fill(); g.strokeStyle = '#222'; g.lineWidth = 4; for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; g.beginPath(); g.moveTo(w / 2 + Math.cos(a) * 50, w / 2 + Math.sin(a) * 50); g.lineTo(w / 2 + Math.cos(a) * 58, w / 2 + Math.sin(a) * 58); g.stroke(); } g.lineWidth = 6; g.beginPath(); g.moveTo(64, 64); g.lineTo(64, 28); g.moveTo(64, 64); g.lineTo(92, 70); g.stroke(); })), roughness: 0.4 });
  for (const s of [1, -1]) { const f = new T3.Mesh(new T3.CircleGeometry(0.31, 24), mostr); f.position.z = s * 0.065; if (s < 0) f.rotation.y = Math.PI; rel.add(f); }
  const haste = new T3.Mesh(new T3.CylinderGeometry(0.02, 0.02, 0.45, 6), mVerde); haste.position.y = 0.55; rel.add(haste);
  rel.position.set(cx, H - 0.95, zS + 1.3); scene.add(rel);
  // ---- bancos de madeira: na plataforma entre as portas, e no saguão ----
  const mMad = W3.realista() ? matPbr('wood_planks_grey', { color: 0xa0825f }) : mat('mvMad', { color: 0x7a5a3a, roughness: 0.8 }), mFerro = mat('ferroBanco', { color: 0x2b2d31, roughness: 0.4, metalness: 0.7 });
  const banco = (x, z, ry) => {
    const g = new T3.Group();
    for (const [y, dz, h, dd] of [[0.45, 0, 0.06, 0.42], [0.75, -0.2, 0.36, 0.05]]) { const t = new T3.Mesh(new T3.BoxGeometry(1.6, h, dd), mMad); t.position.set(0, y, dz); t.castShadow = true; g.add(t); }
    for (const s of [-0.7, 0.7]) { const p = new T3.Mesh(new T3.BoxGeometry(0.06, 0.45, 0.4), mFerro); p.position.set(s, 0.22, 0); g.add(p); }
    g.position.set(x, 0, z); g.rotation.y = ry; scene.add(g);
  };
  // um banco em cada trecho de parede entre as portas do lado do trilho
  const portaS = new Set(E.portas.filter(([, y]) => y === E.y1).map(([x]) => x)), trechos = [];
  for (let x = E.x0, ini = -1; x <= E.x1 + 1; x++) { const parede = x <= E.x1 && !portaS.has(x); if (parede && ini < 0) ini = x; if (!parede && ini >= 0) { if (x - ini >= 2) trechos.push((ini + x) / 2); ini = -1; } }
  for (const t of trechos) banco(t * TM, zS + 0.35, 0);
  banco((E.x0 + 3) * TM, zN + TM + 0.35, 0); banco((E.x1 - 2) * TM, zN + TM + 0.35, 0);
  // ---- arandelas na fachada do trilho e lâmpada no saguão (acendem à noite) ----
  const mBulbo = mat('bulboEst', { color: 0xfff4d6, emissive: 0xffe2b0, emissiveIntensity: 0.1 });
  for (const x of trechos.slice(1, -1).map(t => t * TM)) {
    const l = new T3.Mesh(geo('arandela', () => new T3.SphereGeometry(0.13, 12, 8)), mBulbo); l.position.set(x, 3.25, zS + 0.22); scene.add(l);
    lampadas.push({ pos: new T3.Vector3(x, 3.0, zS + 0.9), alc: 18, bulbo: mBulbo });
  }
  lampadas.push({ pos: new T3.Vector3(cx, 3.4, (zN + zS) / 2), alc: 14, bulbo: mBulbo });
}
// inclinação do terreno no quadrado (0 = plano, 1 = 45°): capim não nasce na encosta de rocha
function inclinacao(x, y) { const a = (xx, yy) => S.alturaEm(base(), xx * 40, yy * 40) * S.ESC; const dx = a(x + 1, y) - a(x - 1, y), dy = a(x, y + 1) - a(x, y - 1); return Math.hypot(dx, dy) / (2 * TM); }
function construirGrama() {
  const pos = [];
  // capim alto de campo: densidade cai no mapa grande p/ o 1º load não travar
  const porTile = qualidade === 'alta' ? (W * H > 18000 ? 3 : 6) : (W * H > 18000 ? 2 : 4);
  const passo = W * H > 18000 ? 3 : 2; // salta tiles no campo aberto
  for (let y = 1; y < H - 1; y += passo) for (let x = 1; x < W - 1; x += passo) if (F(x, y) === 0 && SB(x, y) === 0 && inclinacao(x, y) < 0.34) for (let k = 0; k < porTile; k++) pos.push([(x + R() * passo) * TM, (y + R() * passo) * TM]);
  const tg = new T3.CanvasTexture(tela2d(128, 128, (g) => {
    for (let i = 0; i < 70; i++) {
      const x = 4 + R() * 120, alto = 50 + R() * 76, grad = g.createLinearGradient(0, 128, 0, 128 - alto);
      grad.addColorStop(0, '#26331a'); grad.addColorStop(0.5, ['#4f6430', '#5a6d36', '#66743c', '#465a2b'][i % 4]); grad.addColorStop(1, ['#a39c62', '#8f9157', '#b3a872', '#7c864b'][i % 4]);
      g.strokeStyle = grad; g.lineWidth = 1.5 + R() * 2; g.lineCap = 'round'; g.beginPath(); g.moveTo(x, 128); g.quadraticCurveTo(x + (R() - 0.5) * 14, 128 - alto * 0.55, x + (R() - 0.5) * 26, 128 - alto); g.stroke();
    }
  }));
  tg.colorSpace = T3.SRGBColorSpace;
  // capim baixo (~40 cm): não esconde ninguém deitado demais
  const g1 = new T3.PlaneGeometry(0.6, 0.42); g1.translate(0, 0.21, 0);
  const g2 = g1.clone(); g2.rotateY(Math.PI / 3);
  const g3 = g1.clone(); g3.rotateY(-Math.PI / 3);
  const gg = T3.BufferGeometryUtils.mergeGeometries([g1, g2, g3]);
  // em blocos de 12x12 quadrados: só os blocos perto da câmera e na frente dela são desenhados
  const mat0 = new T3.MeshStandardMaterial({ map: tg, alphaTest: 0.42, side: T3.DoubleSide, roughness: 0.95 }), d = new T3.Object3D(), blocos = new Map(), B = 12 * TM;
  // vento: a ponta do capim balança (quanto mais alto no tufo, mais mexe); luz de baixo para cima mais clara
  mat0.onBeforeCompile = sh => {
    sh.uniforms.tempoVento = W3.tempoVento;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float tempoVento;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        { vec4 w = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0); float k = uv.y * uv.y;
          float onda = sin(w.x * 0.35 + w.z * 0.22 + tempoVento * 1.7) * 0.6 + sin(w.x * 1.3 - tempoVento * 2.9) * 0.25;
          transformed.x += onda * 0.07 * k; transformed.z += onda * 0.035 * k; }`);
    // a grama pega a normal "para cima" (fica clara como campo de verdade, sem cartões escuros)
    sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);\n#ifdef USE_TANGENT\nvec3 objectTangent = vec3(tangent.xyz);\n#endif');
  };
  for (const p of pos) { const ptx = Math.floor(p[0] / TM), pty = Math.floor(p[1] / TM); if (F(ptx, pty) !== 0 || SB(ptx, pty)) continue; // o tufo sorteado pode cair fora do quadrado de grama (pista do túnel, muro)
    const k = Math.floor(p[0] / B) + ',' + Math.floor(p[1] / B); if (!blocos.has(k)) blocos.set(k, []); blocos.get(k).push(p); }
  const grupo = new T3.Group(); grupo.userData.naoMesclar = true; W3.gramaBlocos = [];
  for (const lista of blocos.values()) {
    const im = new T3.InstancedMesh(gg, mat0, lista.length);
    lista.forEach(([x, z], i) => { d.position.set(x, S.alturaEm(base(), x / S.ESC, z / S.ESC) * S.ESC, z); d.rotation.y = R() * 3; const s = 0.75 + R() * 0.45; d.scale.set(s, s * (0.7 + R() * 0.5), s); d.updateMatrix(); im.setMatrixAt(i, d.matrix); });
    im.computeBoundingSphere(); im.receiveShadow = qualidade === 'alta'; im.castShadow = false; grupo.add(im); W3.gramaBlocos.push(im);
  }
  scene.add(grupo); W3.grama = grupo; grupo.visible = qualidade !== 'baixa' && (J.cfg || {}).grama !== false;
}
// grama longe não aparece mesmo (some na névoa): desliga os blocos distantes
W3.cortarGrama = function (alvo) {
  if (!W3.gramaBlocos) return; const lim2 = (qualidade === 'alta' ? 55 : 36) ** 2;
  for (const im of W3.gramaBlocos) { const c = im.boundingSphere.center; im.visible = (c.x - alvo.x) ** 2 + (c.z - alvo.z) ** 2 < lim2; }
};
function construirEntorno() {
  const asf = tela2d(256, 256, (g, w, h) => { g.fillStyle = '#38393c'; g.fillRect(0, 0, w, h); for (let i = 0; i < 900; i++) { g.fillStyle = R() < 0.5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.12)'; g.fillRect(R() * w, R() * h, 1 + R() * 2, 1 + R() * 2); } grao(g, w, h, 14); });
  // chão de fora do mapa: uma moldura em volta (não passa por baixo do mapa, senão aparece no lago)
  const mFora = new T3.MeshStandardMaterial({ map: tex(asf, 40, 40), roughness: 0.95 }), L = 500;
  for (const [x, z, w, d] of [[CX, -L / 2, AX + 2 * L, L], [CX, AZ + L / 2, AX + 2 * L, L], [-L / 2, CZ, L, AZ], [AX + L / 2, CZ, L, AZ]]) {
    const fora = new T3.Mesh(new T3.PlaneGeometry(w, d), mFora); fora.rotation.x = -Math.PI / 2; fora.position.set(x, -0.03, z); fora.receiveShadow = true; scene.add(fora);
  }
  const mCalc = new T3.MeshStandardMaterial({ map: tex(tela2d(128, 128, (g, w, h) => { g.fillStyle = '#9c998f'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, 0, w, 2); g.fillRect(0, 0, 2, h); grao(g, w, h, 18); })), roughness: 0.9 });
  const faixa = (x0, z0, x1, z1) => { const w = x1 - x0, d = z1 - z0, m = mCalc.clone(); m.map = mCalc.map.clone(); m.map.repeat.set(w / 2, d / 2); m.map.needsUpdate = true; const b = new T3.Mesh(new T3.BoxGeometry(w, 0.15, d), m); b.position.set(x0 + w / 2, 0.045, z0 + d / 2); b.receiveShadow = true; scene.add(b); };
  faixa(-3, -3, AX + 3, 0); faixa(-3, AZ, AX + 3, AZ + 3); faixa(-3, 0, 0, AZ); faixa(AX, 0, AX + 3, AZ);
  faixa(-16, -16, AX + 16, -13); faixa(-16, AZ + 13, AX + 16, AZ + 16); faixa(-16, -13, -13, AZ + 13); faixa(AX + 13, -13, AX + 16, AZ + 13);
  // holofotes do muro: só cantos + meio de cada lado (antes enchia o perímetro)
  const mPoste = mat('poste', { color: 0x2a2d31, roughness: 0.5, metalness: 0.7 });
  const pts = [
    [AX * 0.25, 0.7, 0], [AX * 0.75, 0.7, 0],
    [AX * 0.25, AZ - 0.7, 1], [AX * 0.75, AZ - 0.7, 1],
    [0.7, AZ * 0.5, 2], [AX - 0.7, AZ * 0.5, 3],
  ];
  for (const [x, z, lado] of pts) {
    const g = new T3.Group();
    const haste = new T3.Mesh(new T3.CylinderGeometry(0.06, 0.08, 2.2, 8), mPoste); haste.position.y = W3.ALT.borda + 1.1; g.add(haste);
    const cab = new T3.Mesh(new T3.BoxGeometry(0.7, 0.25, 0.4), mPoste); cab.position.y = W3.ALT.borda + 2.25; g.add(cab);
    const bulbo = new T3.MeshStandardMaterial({ color: 0xfff4d6, emissive: 0xfff0c8, emissiveIntensity: 0.1 });
    const b = new T3.Mesh(new T3.BoxGeometry(0.6, 0.06, 0.3), bulbo); b.position.y = W3.ALT.borda + 2.1; g.add(b);
    const dd = [[0, 1.6], [0, -1.6], [1.6, 0], [-1.6, 0]][lado];
    g.position.set(x, 0, z); scene.add(g); lampadas.push({ pos: new T3.Vector3(x + dd[0], W3.ALT.borda + 1.6, z + dd[1]), alc: 36, bulbo });
  }
}
// modelos Kenney (CC0) da cidade: prédios em volta, árvores, postes, placas…
const modelos = {};
// Objetos de foto (Poly Haven) vêm com detalhe de cinema: o hidrante tem 86 mil triângulos, cada arbusto 27 mil,
// o galão 20 mil. Repetidos pela cidade, só eles passavam de 1 milhão por quadro. Simplifica uma vez ao carregar:
// junta os vértices que caem na mesma "célula" de uma grade (celulas por lado do objeto), sem misturar regiões
// diferentes da textura (a emenda da textura continua no lugar). No tamanho em que aparecem, não se nota a diferença.
function triangulos(g) { return (g.index ? g.index.count : g.attributes.position.count) / 3; }
function decimar(g, celulas) {
  const pos = g.attributes.position, uv = g.attributes.uv, idx = g.index ? g.index.array : null, n = pos.count;
  if (!g.boundingBox) g.computeBoundingBox();
  const bb = g.boundingBox, tam = Math.max(bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z) || 1, cel = tam / celulas;
  const mapa = new Map(), novo = new Int32Array(n), P = [], U = [], soma = [];
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    let k = Math.floor((x - bb.min.x) / cel) + ',' + Math.floor((y - bb.min.y) / cel) + ',' + Math.floor((z - bb.min.z) / cel);
    if (uv) k += '|' + Math.floor(uv.getX(i) * 12) + ',' + Math.floor(uv.getY(i) * 12);
    let j = mapa.get(k);
    if (j === undefined) { j = P.length / 3; mapa.set(k, j); P.push(x, y, z); if (uv) U.push(uv.getX(i), uv.getY(i)); soma.push(1); }
    else { P[j * 3] += x; P[j * 3 + 1] += y; P[j * 3 + 2] += z; soma[j]++; }
    novo[i] = j;
  }
  for (let j = 0; j < soma.length; j++) { P[j * 3] /= soma[j]; P[j * 3 + 1] /= soma[j]; P[j * 3 + 2] /= soma[j]; }
  const I = [], vistos = new Set(), nt = idx ? idx.length : n;
  for (let t = 0; t < nt; t += 3) {
    const a = novo[idx ? idx[t] : t], b = novo[idx ? idx[t + 1] : t + 1], c = novo[idx ? idx[t + 2] : t + 2];
    if (a === b || b === c || a === c) continue;
    const ch = a < b ? (a < c ? a + ',' + (b < c ? b + ',' + c : c + ',' + b) : c + ',' + a + ',' + b) : (b < c ? b + ',' + (a < c ? a + ',' + c : c + ',' + a) : c + ',' + b + ',' + a);
    if (vistos.has(ch)) continue; vistos.add(ch); I.push(a, b, c);
  }
  const r = new T3.BufferGeometry();
  r.setAttribute('position', new T3.Float32BufferAttribute(P, 3));
  if (uv) r.setAttribute('uv', new T3.Float32BufferAttribute(U, 2));
  r.setIndex(I); r.computeVertexNormals(); r.computeBoundingSphere(); r.computeBoundingBox();
  return r;
}
function carregarModelos() {
  const lista = {
    commercial: ['building-skyscraper-a', 'building-skyscraper-b', 'building-skyscraper-c', 'building-skyscraper-d', 'building-a', 'building-b', 'building-c', 'building-d', 'building-e', 'building-g', 'building-h', 'detail-awning', 'detail-parasol-a'],
    suburban: ['tree-large', 'tree-small', 'fence-low', 'planter'],
    roads: ['light-square', 'light-curved', 'dumpster', 'traffic-light', 'construction-cone', 'construction-barrier', 'electricity-pole', 'road-sign-stop'],
    cars: ['sedan', 'suv', 'taxi', 'police', 'hatchback-sports', 'van', 'truck', 'delivery', 'sedan-sports', 'suv-luxury', 'debris-tire', 'box'],
  };
  const loader = new T3.GLTFLoader(), prom = [];
  for (const [pac, nomes] of Object.entries(lista)) for (const n of nomes) prom.push(loader.loadAsync(`modelos/${pac}/${n}.glb`).then(g => { modelos[n] = g.scene; g.scene.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); }).catch(() => {}));
  // objetos de foto (Poly Haven, CC0) leves o bastante para repetir pela cidade
  if (W3.realista()) for (const [n, id] of [
    ['bancoPraca', 'painted_wooden_bench'], ['barril', 'barrel_03'], ['carroCoberto', 'covered_car'],
    ['hidrante', 'fire_hydrant'], ['arbustoA', 'shrub_02'], ['arbustoB', 'shrub_04'],
    ['caixaMadeira', 'wooden_crate_01'], ['galao', 'metal_jerrycan'], ['caixaMedica', 'medical_box'],
    ['bancoMod', 'modular_street_seating'],
  ])
    prom.push(loader.loadAsync(`modelos/real/${id}/${id}.gltf`).then(g => {
      // o arquivo do hidrante traz duas versões lado a lado (nova e "aged"): ficava hidrante duplo em cada ponto
      const extras = []; g.scene.traverse(o => { if (o !== g.scene && /_aged/i.test(o.name)) extras.push(o); }); for (const o of extras) if (o.parent) o.parent.remove(o);
      modelos[n] = g.scene; g.scene.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; if (triangulos(o.geometry) > 3000) o.geometry = decimar(o.geometry, 26); } }); }).catch(() => {}));
  return Promise.all(prom).then(() => {
    for (const tp of TIPOS_ARV) for (let v = 0; v < 2; v++) { const a = arvoreTipo(tp); a.userData.alt = new T3.Box3().setFromObject(a).getSize(new T3.Vector3()).y; modelos['arv_' + tp + v] = a; }
    modelos['tree-large'] = modelos.arv_carvalho0; modelos['tree-small'] = modelos.arv_mangueira0;
    montarCidade();
  });
}
// árvore de verdade: tronco com casca de foto, galhos e copa feita de "cartões" de folhas desenhadas
let texFolhas = null;
function folhasTex() {
  if (texFolhas) return texFolhas;
  // cacho de folhas desenhado: centenas de folhas pequenas, mais escuras no miolo e com buracos (luz passa entre elas)
  const c = tela2d(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      const a = R() * Math.PI * 2, rr = Math.pow(R(), 0.7) * 120, x = w / 2 + Math.cos(a) * rr, y = h / 2 + Math.sin(a) * rr * 0.92;
      const tom = 0.55 + R() * 0.55 - (1 - rr / 120) * 0.25, cor = [[52, 74, 34], [66, 86, 38], [44, 64, 30], [78, 92, 46], [58, 72, 36], [88, 96, 52]][i % 6];
      g.save(); g.translate(x, y); g.rotate(a + (R() - 0.5) * 1.6); g.fillStyle = `rgb(${cor[0] * tom | 0},${cor[1] * tom | 0},${cor[2] * tom | 0})`;
      g.beginPath(); g.ellipse(0, 0, 5 + R() * 5, 2 + R() * 2.4, 0, 0, 7); g.fill();
      g.strokeStyle = 'rgba(20,28,12,.35)'; g.lineWidth = 0.6; g.beginPath(); g.moveTo(-4, 0); g.lineTo(4, 0); g.stroke(); g.restore();
    }
  });
  texFolhas = new T3.CanvasTexture(c); texFolhas.colorSpace = T3.SRGBColorSpace; texFolhas.anisotropy = 4;
  return texFolhas;
}
const matCopa = {};
// cacho: 3 cartões cruzados; a normal aponta para fora da copa (a luz contorna a árvore como folhagem de verdade)
function cachoFolhas(cx, cy, cz, tam, centro) {
  const geos = [];
  for (let k = 0; k < 3; k++) {
    const p = new T3.PlaneGeometry(tam, tam);
    p.rotateY(k * Math.PI / 3 + R() * 0.4); p.rotateX((R() - 0.5) * 0.9); p.translate(cx, cy, cz);
    const ps = p.attributes.position, nr = p.attributes.normal, v = new T3.Vector3();
    for (let i = 0; i < ps.count; i++) { v.set(ps.getX(i) - centro.x, (ps.getY(i) - centro.y) * 1.3, ps.getZ(i) - centro.z).normalize(); nr.setXYZ(i, v.x, v.y, v.z); }
    geos.push(p);
  }
  return geos;
}
// ---------- árvores de vários tipos, todas com tronco grosso (o mesmo raio da colisão: S.TRONCO) ----------
const TIPOS_ARV = ['carvalho', 'pinheiro', 'ipe', 'mangueira'];
const texFolhasP = {};
function folhasPaleta(chave, cores) {
  if (texFolhasP[chave]) return texFolhasP[chave];
  const c = tela2d(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      const a = R() * Math.PI * 2, rr = Math.pow(R(), 0.7) * 120, x = w / 2 + Math.cos(a) * rr, y = h / 2 + Math.sin(a) * rr * 0.92;
      const tom = 0.6 + R() * 0.5 - (1 - rr / 120) * 0.25, cor = cores[i % cores.length];
      g.save(); g.translate(x, y); g.rotate(a + (R() - 0.5) * 1.6); g.fillStyle = `rgb(${cor[0] * tom | 0},${cor[1] * tom | 0},${cor[2] * tom | 0})`;
      g.beginPath(); g.ellipse(0, 0, 5 + R() * 5, 2.5 + R() * 2.4, 0, 0, 7); g.fill(); g.restore();
    }
  });
  const tx = new T3.CanvasTexture(c); tx.colorSpace = T3.SRGBColorSpace; tx.anisotropy = 4; return (texFolhasP[chave] = tx);
}
function arvoreTipo(tipo) {
  const g = new T3.Group(), E = S.ESC;
  const casca = matCopa.casca || (matCopa.casca = W3.realista() ? matPbr('bark_willow_02', { color: 0x8a7a68 }) : new T3.MeshStandardMaterial({ color: 0x5e4a38, roughness: 0.95 }));
  const PAL = {
    carvalho: [[52, 74, 34], [66, 86, 38], [44, 64, 30], [78, 92, 46]],
    mangueira: [[34, 62, 28], [42, 72, 32], [28, 52, 24], [50, 80, 36]],
    ipe: [[214, 92, 160], [232, 120, 182], [190, 70, 140], [240, 170, 205], [70, 90, 46]],
  };
  const folha = k => matCopa['f' + k] || (matCopa['f' + k] = new T3.MeshStandardMaterial({ map: folhasPaleta(k, PAL[k]), alphaTest: 0.5, side: T3.DoubleSide, roughness: 0.82 }));
  const rT = S.TRONCO * E * 1.05; // raio do tronco na base = o da colisão
  const H = { carvalho: 8.8, pinheiro: 12, ipe: 7.5, mangueira: 6.5 }[tipo];
  const altT = tipo === 'pinheiro' ? H * 0.85 : tipo === 'mangueira' ? H * 0.5 : H * 0.62;
  // tronco grosso, um pouco torto, com a base alargada (raízes)
  const tronco = new T3.CylinderGeometry(rT * 0.55, rT, altT, 10, 5); tronco.translate(0, altT / 2, 0);
  { const ps = tronco.attributes.position, d = R() * 6; for (let i = 0; i < ps.count; i++) { const y = ps.getY(i), k = y / altT; ps.setX(i, ps.getX(i) + Math.sin(y * 0.5 + d) * 0.14 * k); ps.setZ(i, ps.getZ(i) + Math.cos(y * 0.45 + d) * 0.12 * k); } tronco.computeVertexNormals(); }
  const raiz = new T3.CylinderGeometry(rT * 1.0, rT * 1.55, 0.55, 10, 1); raiz.translate(0, 0.27, 0);
  const pecas = [tronco, raiz];
  if (tipo !== 'pinheiro') {
    const nG = tipo === 'mangueira' ? 6 : 4;
    for (let k = 0; k < nG; k++) {
      const a = k / nG * Math.PI * 2 + R() * 0.6, comp = (tipo === 'mangueira' ? 2.4 : 2.0) * (0.8 + R() * 0.4), y0 = altT * (0.8 + R() * 0.15);
      const gal = new T3.CylinderGeometry(rT * 0.2, rT * 0.42, comp, 6, 1); gal.translate(0, comp / 2, 0); gal.rotateZ(-0.8 - R() * 0.35); gal.rotateY(a); gal.translate(0, y0, 0); pecas.push(gal);
    }
  }
  const mt = new T3.Mesh(T3.BufferGeometryUtils.mergeGeometries(pecas.map(p => p.index ? p.toNonIndexed() : p)), casca); g.add(mt);
  mt.castShadow = mt.receiveShadow = true;
  if (tipo === 'pinheiro') {
    // camadas de cone verde-escuro, cada uma com a borda irregular
    const mP = matCopa.pinho || (matCopa.pinho = new T3.MeshStandardMaterial({ color: 0x2c4627, roughness: 0.9 }));
    const cones = [];
    for (let k = 0; k < 6; k++) {
      const y = 2.6 + k * 1.55, r = 2.9 - k * 0.42, h = 2.6;
      let c = new T3.ConeGeometry(r, h, 11, 2, true); c.translate(0, y + h / 2, 0);
      const ps = c.attributes.position; for (let i = 0; i < ps.count; i++) { const x = ps.getX(i), z = ps.getZ(i), yy = ps.getY(i), j = 1 + (Math.sin(x * 5 + k) * Math.cos(z * 4.3)) * 0.12; ps.setXYZ(i, x * j, yy - (Math.hypot(x, z) > r * 0.8 ? R() * 0.35 : 0), z * j); }
      c = c.toNonIndexed(); c.computeVertexNormals(); cones.push(c);
    }
    const mf = new T3.Mesh(T3.BufferGeometryUtils.mergeGeometries(cones), mP); mf.material.side = T3.DoubleSide; g.add(mf); mf.castShadow = false;
    return g;
  }
  // copa de cachos de folhas
  const raio = { carvalho: 3.0, ipe: 2.4, mangueira: 3.7 }[tipo], cy = altT + raio * (tipo === 'mangueira' ? 0.45 : 0.55), centro = new T3.Vector3(0, cy, 0), folhas = [];
  const n = { carvalho: 16, ipe: 12, mangueira: 24 }[tipo];
  for (let k = 0; k < n; k++) {
    const u = R(), v = R(), th = u * Math.PI * 2, ph = Math.acos(2 * v - 1) * 0.85, rr = raio * (0.45 + Math.pow(R(), 0.5) * 0.6);
    const x = Math.sin(ph) * Math.cos(th) * rr, z = Math.sin(ph) * Math.sin(th) * rr, y = Math.cos(ph) * rr * (tipo === 'mangueira' ? 0.6 : 0.78) + raio * 0.1;
    folhas.push(...cachoFolhas(x, cy + y, z, 2.3 * (0.8 + R() * 0.45), centro));
  }
  const mf = new T3.Mesh(T3.BufferGeometryUtils.mergeGeometries(folhas), folha(tipo)); g.add(mf); mf.castShadow = false;
  return g;
}
function arvoreReal(grande) {
  const g = new T3.Group();
  const casca = matCopa.casca || (matCopa.casca = W3.realista() ? matPbr('bark_willow_02', { color: 0x8a7a68 }) : new T3.MeshStandardMaterial({ color: 0x5e4a38, roughness: 0.95 }));
  const folha = matCopa.folha || (matCopa.folha = new T3.MeshStandardMaterial({ map: folhasTex(), alphaTest: 0.5, side: T3.DoubleSide, roughness: 0.82, color: 0xd8e0c8 }));
  const H = grande ? 8.5 : 6, rT = grande ? 0.24 : 0.17;
  // tronco um pouco torto + galhos subindo para a copa
  const tronco = new T3.CylinderGeometry(rT * 0.45, rT, H * 0.7, 7, 4); tronco.translate(0, H * 0.35, 0);
  { const ps = tronco.attributes.position, d = R() * 6; for (let i = 0; i < ps.count; i++) { const y = ps.getY(i); ps.setX(i, ps.getX(i) + Math.sin(y * 0.6 + d) * 0.12); ps.setZ(i, ps.getZ(i) + Math.cos(y * 0.5 + d) * 0.1); } tronco.computeVertexNormals(); }
  const pecas = [tronco];
  const nG = grande ? 5 : 3;
  for (let k = 0; k < nG; k++) {
    const a = k / nG * Math.PI * 2 + R() * 0.6, comp = (grande ? 2.2 : 1.6) * (0.8 + R() * 0.4), y0 = H * (0.42 + R() * 0.2);
    const gal = new T3.CylinderGeometry(rT * 0.18, rT * 0.38, comp, 5, 1); gal.translate(0, comp / 2, 0); gal.rotateZ(-0.85 - R() * 0.3); gal.rotateY(a); gal.translate(0, y0, 0);
    pecas.push(gal);
  }
  const mt = new T3.Mesh(T3.BufferGeometryUtils.mergeGeometries(pecas.map(p => p.index ? p.toNonIndexed() : p)), casca); g.add(mt);
  // copa: vários cachos num elipsoide irregular, mais cheia em cima
  const raio = grande ? 2.9 : 2.1, cy = H * 0.74, centro = new T3.Vector3(0, cy, 0), folhas = [];
  const n = grande ? 14 : 9;
  for (let k = 0; k < n; k++) {
    const u = R(), v = R(), th = u * Math.PI * 2, ph = Math.acos(2 * v - 1) * 0.85, rr = raio * (0.45 + Math.pow(R(), 0.5) * 0.6);
    const x = Math.sin(ph) * Math.cos(th) * rr, z = Math.sin(ph) * Math.sin(th) * rr, y = Math.cos(ph) * rr * 0.78 + raio * 0.1;
    folhas.push(...cachoFolhas(x, cy + y, z, (grande ? 2.3 : 1.8) * (0.8 + R() * 0.45), centro));
  }
  const mf = new T3.Mesh(T3.BufferGeometryUtils.mergeGeometries(folhas), folha); g.add(mf);
  // a copa não projeta sombra: folha com furo na sombra é o que mais derruba o FPS no meio do bosque
  mt.castShadow = mt.receiveShadow = true; mf.castShadow = false; mf.receiveShadow = false;
  return g;
}
function semSombra(o) { if (o) o.traverse(m => { if (m.isMesh) m.castShadow = false; }); return o; }
function instanciar(nome, x, z, ry, tamanho, porAltura, solido) {
  const b0 = modelos[nome]; if (!b0) return null;
  const o = b0.clone(true), piv = new T3.Group(); piv.add(o);
  const b = new T3.Box3().setFromObject(o), s = new T3.Vector3(); b.getSize(s);
  o.scale.setScalar(porAltura ? tamanho / s.y : tamanho / Math.max(s.x, s.z));
  b.setFromObject(o); const c = new T3.Vector3(); b.getCenter(c); o.position.set(-c.x, -b.min.y, -c.z);
  piv.position.set(x, S.alturaEm(base(), x / S.ESC, z / S.ESC) * S.ESC, z); piv.rotation.y = ry; scene.add(piv);
  if (solido) piv.traverse(m => { if (m.isMesh) solidos.push(m); });
  return piv;
}
function montarCidade() {
  const ini = scene.children.length;
  montarCidade2();
  mesclarNovos(ini);
  W3.cidadePronta = true;
}
// junta tudo o que é parado (prédios, carros estacionados, postes, enfeites) em poucos blocos por material e região:
// o PC desenha dezenas de peças por quadro em vez de mais de mil
// materiais iguais criados separadamente (mesma cor, mesma textura…) viram um só: cada material diferente era um
// bloco a mais na junção (havia ~260 cópias idênticas). Materiais "vivos" (que mudam à noite, somem, têm shader
// próprio) ficam de fora.
const MAT_UNICO = new Map();
function materialUnico(m) {
  if (!m || m.transparent || m.onBeforeCompile !== T3.Material.prototype.onBeforeCompile || m.userData.max != null || noturnos.includes(m)) return m;
  const c = x => (x && x.isColor ? x.getHexString() : x && x.uuid ? x.uuid : x == null ? '' : typeof x === 'object' ? JSON.stringify(x) : x);
  const sig = [m.type, c(m.color), c(m.map), c(m.normalMap), c(m.roughnessMap), c(m.emissive), c(m.emissiveMap), m.emissiveIntensity, m.roughness, m.metalness, m.vertexColors, m.side, m.alphaTest, m.envMapIntensity, m.flatShading, c(m.normalScale), m.clearcoat, m.sheen, m.transmission].join('|');
  const ja = MAT_UNICO.get(sig); if (ja) return ja;
  MAT_UNICO.set(sig, m); return m;
}
function mesclarNovos(ini) {
  const lista = scene.children.slice(ini), grupos = new Map(), tmp = new T3.Vector3();
  for (const raiz of lista) {
    if (raiz.userData.naoMesclar || raiz.isLight || raiz.isInstancedMesh || raiz.isPoints || raiz.isSprite) continue;
    if (telhados.some(t => t.grupo === raiz)) continue;
    let pula = false;
    raiz.traverse(o => { if (o.isLight || o.isInstancedMesh || o.isSprite || o.isSkinnedMesh || (o.isMesh && (Array.isArray(o.material) || o.material.transparent))) pula = true; });
    if (pula) continue;
    raiz.updateMatrixWorld(true);
    const meshes = []; raiz.traverse(o => { if (o.isMesh) meshes.push(o); });
    if (!meshes.length) continue;
    for (const o of meshes) {
      const g = o.geometry, attrs = Object.keys(g.attributes).sort().join(',');
      o.getWorldPosition(tmp);
      const fora = tmp.x < -2 || tmp.z < -2 || tmp.x > AX + 2 || tmp.z > AZ + 2;
      const mat = materialUnico(o.material);
      const k = mat.uuid + '|' + attrs + '|' + (g.index ? 1 : 0) + '|' + Math.floor(tmp.x / 60) + ',' + Math.floor(tmp.z / 60) + '|' + o.castShadow;
      let e = grupos.get(k); if (!e) { e = { mat, geos: [], fora, sombra: o.castShadow }; grupos.set(k, e); }
      const gc = g.clone(); gc.applyMatrix4(o.matrixWorld); e.geos.push(gc);
    }
    scene.remove(raiz);
    for (const o of meshes) { const i = solidos.indexOf(o); if (i >= 0) solidos.splice(i, 1); }
  }
  for (const e of grupos.values()) {
    let geo = null; try { geo = e.geos.length === 1 ? e.geos[0] : T3.BufferGeometryUtils.mergeGeometries(e.geos, false); } catch (er) { geo = null; }
    if (!geo) continue;
    const m = new T3.Mesh(geo, e.mat); m.castShadow = e.sombra && !e.fora; m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); scene.add(m);
  }
}
function montanhas() {
  const g = new T3.Group(), r = rng(7), mv = new T3.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), morros = [];
  for (let k = 0; k < 46; k++) {
    const a = k / 46 * Math.PI * 2 + r() * 0.08, rx = AX / 2 + 45 + r() * 60, rz = AZ / 2 + 45 + r() * 60;
    // morro: mata escura, capim seco no alto e rocha onde é íngreme
    const raio = 24 + r() * 30, alt = 12 + r() * 30, geo2 = new T3.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2);
    const ps = geo2.attributes.position, sem = r() * 10;
    for (let i = 0; i < ps.count; i++) { const x = ps.getX(i), y = ps.getY(i), z = ps.getZ(i), n = 1 + 0.18 * Math.sin(x * 3 + sem) * Math.sin(z * 2.6 + sem) + 0.08 * Math.sin(x * 9 + z * 7); ps.setXYZ(i, x * raio * n, y * alt * (0.9 + 0.2 * Math.sin(x * 4 + z * 3 + sem)), z * raio * n); }
    geo2.computeVertexNormals();
    const nr = geo2.attributes.normal, cores = [], cg = new T3.Color(), grama = new T3.Color(0x3f4d2a), gramaClara = new T3.Color(0x6b6a42), rocha = new T3.Color(0x76726a);
    for (let i = 0; i < ps.count; i++) { const ingreme = 1 - nr.getY(i), alto = ps.getY(i) / alt; cg.copy(grama).lerp(gramaClara, alto * 0.6).lerp(rocha, Math.max(0, Math.min(1, (ingreme - 0.35) * 2.5))); cores.push(cg.r, cg.g, cg.b); }
    geo2.setAttribute('color', new T3.Float32BufferAttribute(cores, 3));
    const m = new T3.Object3D(); m.position.set(CX + Math.cos(a) * rx, -2, CZ + Math.sin(a) * rz); m.rotation.y = r() * 6; m.updateMatrix();
    morros.push(geo2.applyMatrix4(m.matrix));
  }
  // os 46 morros viram um mesh só (era 1 draw call por morro); ficam em volta da cidade, quase sempre na tela
  const m = new T3.Mesh(T3.BufferGeometryUtils.mergeGeometries(morros, false), mv); m.frustumCulled = false; g.add(m);
  g.userData.naoMesclar = true; scene.add(g);
}
function montarCidade2() {
  montanhas();
  const r = rng(99), Rr = () => r();
  const predios = ['building-a', 'building-b', 'building-c', 'building-d', 'building-e', 'building-g', 'building-h'], torres = ['building-skyscraper-a', 'building-skyscraper-b', 'building-skyscraper-c', 'building-skyscraper-d'];
  const carros = ['sedan', 'suv', 'taxi', 'police', 'hatchback-sports', 'van', 'sedan-sports', 'suv-luxury', 'delivery', 'truck'];
  const lados = [
    { a: [-16, -22], b: [AX + 16, -22], ry: 0, n: [0, -1] }, { a: [-16, AZ + 22], b: [AX + 16, AZ + 22], ry: Math.PI, n: [0, 1] },
    { a: [-22, -6], b: [-22, AZ + 6], ry: Math.PI / 2, n: [-1, 0] }, { a: [AX + 22, -6], b: [AX + 22, AZ + 6], ry: -Math.PI / 2, n: [1, 0] },
  ];
  for (const L of lados) {
    const comp = Math.hypot(L.b[0] - L.a[0], L.b[1] - L.a[1]), ux = (L.b[0] - L.a[0]) / comp, uz = (L.b[1] - L.a[1]) / comp;
    for (let s = 6; s < comp - 4; s += 22) {
      const x = L.a[0] + ux * s, z = L.a[1] + uz * s;
      if (Rr() < 0.12) instanciar(Rr() < 0.5 ? 'tree-large' : 'tree-small', x + L.n[0] * (Rr() * 8), z + L.n[1] * (Rr() * 8), Rr() * 6, 6 + Rr() * 4, true);
    }
    for (let s = 3; s < comp - 2; s += 7 + Rr() * 9) { const x = L.a[0] + ux * s, z = L.a[1] + uz * s; }
    for (let s = 8; s < comp; s += 36) { const x = L.a[0] + ux * s, z = L.a[1] + uz * s; instanciar(Rr() < 0.5 ? 'tree-large' : 'tree-small', x - L.n[0] * 7.5, z - L.n[1] * 7.5, Rr() * 6, 5 + Rr() * 3, true); }
  }
  // postes só em pontos estratégicos (cruzamentos, POIs, saídas das bases) — coords locais da cidade
  // [x, y, ry] — ry aponta a lâmpada para a rua
  const luzesRua = [
    // avenida norte × ruas laterais
    [20, 2, 0], [28, 2, 0], [67, 2, 0], [75, 2, 0],
    // avenida sul × ruas laterais
    [20, 61, Math.PI], [28, 61, Math.PI], [67, 61, Math.PI], [75, 61, Math.PI],
    // rota centro (bases ↔ praça)
    [20, 29, Math.PI / 2], [75, 29, -Math.PI / 2], [37, 29, 0], [58, 29, 0],
    // posto / praça / desmanche
    [47, 10, 0], [38, 22, Math.PI / 2], [57, 22, -Math.PI / 2], [47, 53, Math.PI],
    // saídas das bases (lado Tubarão e Escorpião)
    [18, 30, Math.PI / 2], [S.TW - 19, 30, -Math.PI / 2],
  ].map(([x, y, ry]) => [ox + x, oy + y, ry]);
  const mBulboPoste = mat('bulboPoste', { color: 0xfff4d6, emissive: 0xffe2b0, emissiveIntensity: 0.1 });
  for (const [x, y, ry] of luzesRua) {
    if (F(x, y) !== 6 && F(x, y) !== 1) continue; // só calçada/rua
    if (SB(x, y) !== 0) continue;
    instanciar('light-curved', (x + 0.5) * TM, (y + 0.5) * TM, ry, 6.5, true);
    const bx = (x + 0.5) * TM + Math.sin(ry) * 1.4, bz = (y + 0.5) * TM + Math.cos(ry) * 1.4;
    const bulbo = mBulboPoste.clone();
    const esfera = new T3.Mesh(geo('bulboPoste', () => new T3.SphereGeometry(0.28, 8, 6)), bulbo);
    esfera.position.set(bx, 5.85, bz); esfera.castShadow = false; scene.add(esfera);
    lampadas.push({ bulbo, pos: new T3.Vector3(bx, 6, bz), alc: 28 });
  }
  const arvores = [];
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (F(x, y) === 0 && SB(x, y) === 0 && SB(x + 1, y) === 0 && SB(x - 1, y) === 0 && SB(x, y + 1) === 0 && SB(x, y - 1) === 0 && Rr() < 0.05) arvores.push([x, y]);
  // (árvores só de enfeite saíram: dava para atravessar. Agora toda árvore do mapa tem tronco de verdade)
  // bancos de praça nas calçadas, barris no desmanche e no posto, carros cobertos com lona
  if (modelos.bancoPraca) { let k = 0; for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) if (F(x, y) === 6 && SB(x, y) === 0 && !S.noCentro(x, y) && (x * 31 + y * 17) % 23 === 0 && k < 12) { const rua = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([dx, dy]) => F(x + dx, y + dy) === 1); if (!rua) continue; k++; semSombra(instanciar('bancoPraca', (x + 0.5) * TM - rua[0] * 0.3, (y + 0.5) * TM - rua[1] * 0.3, Math.atan2(rua[0], rua[1]), 1.6)); } }
  // objetos pequenos não precisam projetar sombra (é a parte mais cara da sombra e quase não aparece)
  if (modelos.barril) for (const [dx, dz] of [[-4.2, -2.4], [-3.6, -2.9], [4.1, 2.2], [4.6, 2.8], [3.9, -2.6]]) semSombra(instanciar('barril', (DEC.x + dx) * TM, (DEC.y + dz) * TM, Rr() * 6, 0.62));
  if (modelos.carroCoberto) for (const [x, y, ry] of [[ox + 40.5, oy + S.DESM_L.y0 + 4.5, Math.PI / 2], [ox + 55.5, oy + S.DESM_L.y0 + 4.5, Math.PI / 2]]) semSombra(instanciar('carroCoberto', x * TM, y * TM, ry, 4.4));
  // hidrantes, arbustos, caixas e galões (Poly Haven já no disco / novos props da cidade)
  if (modelos.hidrante) { let k = 0; for (let y = 3; y < H - 3; y++) for (let x = 3; x < W - 3; x++) if (F(x, y) === 6 && SB(x, y) === 0 && !S.noCentro(x, y) && (x * 17 + y * 41) % 37 === 0 && k < 10) { k++; semSombra(instanciar('hidrante', (x + 0.5) * TM, (y + 0.5) * TM, Rr() * 6, 0.85, true)); } }
  if (modelos.arbustoA || modelos.arbustoB) {
    let k = 0;
    for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
      if (F(x, y) !== 0 || SB(x, y) !== 0 || S.noCentro(x, y) || (x * 13 + y * 29) % 11 !== 0 || k >= 28) continue;
      const nome = ((x + y) & 1) ? 'arbustoA' : 'arbustoB'; if (!modelos[nome]) continue;
      k++; semSombra(instanciar(nome, (x + 0.45 + Rr() * 0.1) * TM, (y + 0.45 + Rr() * 0.1) * TM, Rr() * 6, 1.1 + Rr() * 0.5, true));
    }
  }
  if (modelos.caixaMadeira) for (const [dx, dz] of [[-5.1, 1.8], [-4.4, 2.4], [5.0, -1.6]]) semSombra(instanciar('caixaMadeira', (DEC.x + dx) * TM, (DEC.y + dz) * TM, Rr() * 6, 0.9));
  if (modelos.galao) for (const [x, y] of [[ox + 47.2, oy + 8.4], [ox + 48.1, oy + 8.7], [S.espelho(ox + 47.2), oy + 8.4]]) semSombra(instanciar('galao', x * TM, y * TM, Rr() * 6, 0.55));
  if (modelos.caixaMedica) for (const [x, y] of [[ox + 18.5, oy + 28.5], [S.espelho(ox + 18.5), oy + 28.5], [ox + 72.5, oy + 36.5]]) semSombra(instanciar('caixaMedica', x * TM, y * TM, Rr() * 1.2, 0.7));
  for (const [x, y] of [[ox + 10, oy + 17], [S.espelho(ox + 10), oy + 17], [ox + 10, oy + 46], [S.espelho(ox + 10), oy + 46]]) instanciar('dumpster', (x + 0.5) * TM, (y + 0.5) * TM, 0, 1.8);
  // semáforos só nos 4 cruzamentos principais (avenida N/S × ruas laterais) — 1 por esquina
  for (const [x, z] of [[24, 10], [71, 10], [24, 53], [71, 53]].map(([a, b]) => [a + ox, b + oy])) {
    instanciar('traffic-light', (x + 0.5) * TM, (z + 0.5) * TM, Math.atan2(CX - x * TM, CZ - z * TM), 4.5, true);
  }
  // ilhas de detalhe do centro (S.ILHAS): cada peça fica no quadrado que o mapa já marca como sólido
  // (o que se vê é o que bloqueia), encostada em fachada ou canto de muro. Espelhadas para o outro lado.
  const ilhaModelo = { vaso: [['planter'], 1.3], banco: [['bancoMod', 'bancoPraca', 'planter'], 1.8], cacamba: [['dumpster'], 1.8], cone: [['construction-cone'], 0.7] };
  for (const il of S.ILHAS) for (const e of [0, 1]) {
    const m = ilhaModelo[il.tipo]; if (!m) continue; // árvore: sai no laço das árvores (solid 6)
    const nome = m[0].find(n => modelos[n]); if (!nome) continue;
    const x = e ? S.espelho(ox + il.x) : ox + il.x, y = oy + il.y;
    const o = instanciar(nome, (x + 0.5) * TM, (y + 0.5) * TM, il.ry || 0, m[1], il.tipo === 'cone');
    if (o && il.tipo !== 'cacamba') semSombra(o);
  }
  // postes de energia: só nas entradas do anel (antes a cada 7 tiles no perímetro)
  for (const [x, y] of [[ox - 4, 2.4], [ox + S.TW / 2, 2.4], [ox + S.TW + 4, 2.4], [ox - 4, H - 2.4], [ox + S.TW / 2, H - 2.4], [ox + S.TW + 4, H - 2.4]]) {
    instanciar('electricity-pole', x * TM, y * TM, 0, 7, true);
  }
  // árvores de verdade nos bosques (cada uma ocupa o seu quadrado no mapa)
  const tipoArv = (x, y) => {
    const h = ((x * 73856093) ^ (y * 19349663)) >>> 0, p = h % 100, alto = S.alturaEm(base(), (x + 0.5) * 40, (y + 0.5) * 40) * S.ESC;
    const cidade = x >= ox - 2 && x <= ox + S.TW + 1 && y >= oy - 2 && y <= oy + S.TH + 1;
    if (p < 9) return 'ipe';
    if (cidade) return p < 55 ? 'mangueira' : 'carvalho';
    if (alto > 2.5) return p < 70 ? 'pinheiro' : 'carvalho';
    return p < 35 ? 'pinheiro' : p < 50 ? 'mangueira' : 'carvalho';
  };
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (SB(x, y) === 6) {
    const nome = 'arv_' + tipoArv(x, y) + ((x + y) & 1), m0 = modelos[nome];
    // tamanho do próprio modelo (±8%): o tronco fica do tamanho da colisão
    if (m0) instanciar(nome, (x + 0.5) * TM, (y + 0.5) * TM, Rr() * 6, m0.userData.alt * (0.92 + Rr() * 0.16), true);
  }
  // fardos de feno no campo
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (SB(x, y) === 4 && F(x, y) === 0 && !S.noCentro(x, y)) { const fe = new T3.Mesh(geo('feno', () => new T3.CylinderGeometry(0.55, 0.55, 1.0, 18)), mat('feno', { color: 0xc9a74e, roughness: 1 })); fe.rotation.z = Math.PI / 2; fe.rotation.y = Rr() * 3; fe.position.set((x + 0.5) * TM, 0.55 + S.alturaEm(base(), (x + 0.5) * 40, (y + 0.5) * 40) * S.ESC, (y + 0.5) * TM); fe.castShadow = fe.receiveShadow = true; scene.add(fe); }
  instanciar('detail-awning', (POC.x - 0.1) * TM, (oy + S.POSTO_L.y1 - 2.4) * TM, Math.PI, 3.2);
}
W3.pronto = () => pronto;
// foto de satélite: a cidade vista de cima, usada no minimapa e no mapa grande
W3.fotoSatelite = function (ocultar) {
  // Desenha direto no canvas do jogo (redimensionado por um instante) e copia para a imagem do minimapa.
  // Antes era num render target: render target usa saída linear e sem tone mapping, então o three.js
  // compilava uma 2ª versão de TODO shader da cidade só para esta foto (4–13 s de tela congelada ao entrar),
  // e ainda havia a leitura síncrona dos pixels de volta da placa.
  const w = 2048, h = Math.round(w * AZ / AX);
  const cam = new T3.OrthographicCamera(-AX / 2, AX / 2, AZ / 2, -AZ / 2, 1, 600);
  cam.position.set(CX, 400, CZ); cam.up.set(0, 0, -1); cam.lookAt(CX, 0, CZ); cam.updateMatrixWorld();
  // neblina "desligada" afastando-a, NÃO com scene.fog = null (isso também muda o shader de todo material)
  const fog = scene.fog, fogP = fog && [fog.near, fog.far];
  if (fog) { fog.near = 1e6; fog.far = 2e6; } ceu.visible = false;
  const vis = (ocultar || []).map(o => [o, o.visible]); vis.forEach(([o]) => { o.visible = false; });
  const ops = telhados.map(t => [t, t.op]); for (const t of telhados) { t.grupo.visible = true; for (const m of t.mats) { m.opacity = 1; } }
  const pr = renderer.getPixelRatio(), tam = renderer.getSize(new T3.Vector2()), auto = renderer.shadowMap.needsUpdate;
  renderer.setPixelRatio(1); renderer.setSize(w, h, false); // false: não mexe no tamanho na tela (CSS)
  renderer.render(scene, cam);
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  g.filter = 'brightness(1.08) contrast(1.06) saturate(1.15)';
  g.drawImage(renderer.domElement, 0, 0, w, h); // mesmo quadro (antes de ir para a tela): a imagem ainda está lá
  renderer.setPixelRatio(pr); renderer.setSize(tam.x, tam.y, false); renderer.shadowMap.needsUpdate = auto;
  if (fog) { fog.near = fogP[0]; fog.far = fogP[1]; } ceu.visible = true; vis.forEach(([o, v]) => { o.visible = v; });
  for (const [t, op] of ops) { t.op = op; for (const m of t.mats) m.opacity = op; }
  W3.satelite = c;
};

// ---------------- construções dos jogadores ----------------
const construidos = new Map();
const mPrego = mat('prego', { color: 0x2a2a2a, metalness: 0.6 });
const madeira = new T3.MeshStandardMaterial({ map: tex(texTabuas('#8a5f33')), roughness: 0.8 });
const corTime = t => t ? 0xc02f2f : 0x2a62c9;
const mFaixaT = t => mat('faixa' + t, { color: corTime(t), emissive: corTime(t), emissiveIntensity: 0.5 });
function criarConstruido(i, b) {
  const tx = i % W, ty = Math.floor(i / W), x = (tx + 0.5) * TM, z = (ty + 0.5) * TM, g = new T3.Group();
  const viz = (dx, dy) => { const j = (ty + dy) * W + tx + dx, s = J.mapa.solid[j]; return s && s !== 0; };
  const horiz = viz(-1, 0) || viz(1, 0) || !(viz(0, -1) || viz(0, 1));
  let alvoSolido = [];
  const add = (geom, m, px, py, pz, rx = 0, ry = 0, rz = 0) => { const o = new T3.Mesh(geom, m); o.position.set(px, py, pz); o.rotation.set(rx, ry, rz); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  if (b.s === 2) { // barricada de tábuas reforçada
    const mm = madeira.clone();
    for (let k = 0; k < 7; k++) alvoSolido.push(add(geo('tabua', () => new T3.BoxGeometry(TM + 0.06, 0.32, 0.07)), mm, (R() - 0.5) * 0.04, 0.2 + k * 0.34, 0.05, 0, 0, (R() - 0.5) * 0.05));
    for (const s of [-1, 1]) add(geo('poste', () => new T3.BoxGeometry(0.14, 2.5, 0.14)), mm, s * (TM / 2 - 0.08), 1.25, -0.06);
    add(geo('trava', () => new T3.BoxGeometry(0.1, 2.6, 0.06)), mm, 0, 1.25, -0.12, 0, 0, 0.42);
    add(geo('chapaFundo', () => new T3.BoxGeometry(TM, 2.5, 0.05)), mat('chapa', { color: 0x5b5f66, metalness: 0.5, roughness: 0.6 }), 0, 1.25, -0.03);
    const f = add(geo('faixaB', () => new T3.BoxGeometry(TM + 0.08, 0.12, 0.09)), mFaixaT(b.team), 0, 2.35, 0.06);
    g.userData.mats = [mm];
  } else if (b.s === 3) { // portão de metal
    const mFolha = new T3.MeshStandardMaterial({ map: tex(texMetal(), 1, 0.5), metalness: 0.6, roughness: 0.45 });
    const bat = mat('batentePortao', { color: 0x2a2d31, metalness: 0.6, roughness: 0.4 });
    for (const s of [-1, 1]) add(geo('batP', () => new T3.BoxGeometry(0.12, 2.5, 0.22)), bat, s * (TM / 2 - 0.06), 1.25, 0);
    add(geo('batT', () => new T3.BoxGeometry(TM, 0.16, 0.22)), bat, 0, 2.42, 0);
    const folha = add(geo('folhaP', () => new T3.BoxGeometry(TM - 0.24, 2.25, 0.06)), mFolha, 0, 1.14, 0);
    add(geo('faixaP', () => new T3.BoxGeometry(TM - 0.24, 0.14, 0.08)), mFaixaT(b.team), 0, 1.2, 0);
    alvoSolido.push(folha); g.userData.folha = folha; g.userData.mats = [mFolha];
  } else { // mureta de sacos de areia
    const mm = W3.matSaco.clone();
    for (let c = 0; c < 4; c++) for (let k = -1; k <= 1; k++) { if (k === 1 && c % 2) continue; alvoSolido.push(add(W3.geoSaco, mm, k * 0.4 + (c % 2) * 0.2, 0.1 + c * 0.21, 0, 0, (R() - 0.5) * 0.2, 0)); }
    add(geo('bandeirinha', () => new T3.BoxGeometry(0.3, 0.2, 0.02)), mFaixaT(b.team), 0.45, 1.05, 0);
    g.userData.mats = [mm];
  }
  if (!horiz) g.rotation.y = Math.PI / 2;
  g.position.set(x, 0, z); scene.add(g);
  for (const o of alvoSolido) solidos.push(o);
  g.userData.solidos = alvoSolido; g.userData.s = b.s; g.userData.team = b.team;
  return g;
}
function remover(i, g) { scene.remove(g); for (const o of g.userData.solidos) { const k = solidos.indexOf(o); if (k >= 0) solidos.splice(k, 1); } construidos.delete(i); }
W3.sincronizarConstruidos = function (meuTime) {
  for (const [i, b] of J.built) {
    let g = construidos.get(i);
    if (g && (g.userData.s !== b.s || g.userData.team !== b.team)) { remover(i, g); g = null; }
    if (!g) { g = criarConstruido(i, b); construidos.set(i, g); }
    const dano = 1 - Math.max(0, b.hp / b.max);
    for (const m of g.userData.mats) m.color.setScalar(1 - dano * 0.5);
    if (g.userData.folha) { const m = g.userData.folha.material; m.transparent = b.team === meuTime; m.opacity = b.team === meuTime ? 0.5 : 1; }
  }
  for (const [i, g] of construidos) if (!J.built.has(i)) remover(i, g);
};
W3.limparConstruidos = () => { for (const [i, g] of construidos) remover(i, g); };

// telhados somem quando você entra
W3.atualizarTelhados = function (px, pz, cam, dt, alturaEu) {
  for (const t of telhados) {
    const dentro = (x, z, m) => x > t.x0 - m && x < t.x1 + m && z > t.z0 - m && z < t.z1 + m;
    // em cima do telhado (ou subindo a escada até ele): o telhado fica à vista, é onde você está pisando
    const emCima = alturaEu != null && t.base != null && alturaEu >= t.base - 0.5;
    const alvo = !emCima && (dentro(px, pz, 0.1) || dentro(cam.x, cam.z, 0.5) && cam.y > 2) ? 0.05 : 1;
    t.op += (alvo - t.op) * Math.min(1, dt * 8);
    for (const m of t.mats) { m.opacity = t.op; m.transparent = t.op < 0.99; m.depthWrite = t.op > 0.5; }
    t.grupo.visible = t.op > 0.06;
  }
};
// colisão da câmera com as paredes
W3.paredeEm = function (x, z, y) {
  y -= S.alturaEm(J.mapa, x / S.ESC, z / S.ESC) * S.ESC;
  const tx = Math.floor(x / TM), tz = Math.floor(z / TM); if (tx < 0 || tz < 0 || tx >= W || tz >= H) return y < 5;
  const i = tz * W + tx, s = J.mapa.solid[i], an = J.mapa.andar ? J.mapa.andar[i] : 0;
  if ((an === 1 || an === 6) && Math.abs(y - LAJE_M()) < 0.18) return true;
  if (an === 3 && !s && y > LAJE_M() && y < W3.ALT.casa * 2) return true;
  if (!s) return false;
  if (s === 4) return y < W3.ALT.baixa;
  if (s === 2 || s === 3) return y < W3.ALT.construida;
  if (s === 5) { const L = W3.ALT.casa, yy = an === 4 && y > L ? y - L : y; return yy < S.JANELA[0] * S.ESC || yy > S.JANELA[1] * S.ESC && y < W3.alturaParede(tx, tz); }
  if (s === 7 || s === 8) return false;
  if (s === 6) { const dx = x - (tx + 0.5) * TM, dz = z - (tz + 0.5) * TM, r = (S.TRONCO + 2) * S.ESC; return y < 3.3 && dx * dx + dz * dz < r * r; } // só o tronco (a copa é folha)
  return y < W3.alturaParede(tx, tz) + 0.15;
};
W3.lampadas = lampadas;
// ---------- torreta remota: tripé articulado + cabeça giratória com cano duplo, LED do time e laser ----------
// frente da cabeça = +x (cabeca gira em y, inclina gira em z). Tudo em metros; a altura do cano vem de S.TORRETA.cano.
W3.criarTorreta = function (team) {
  const g = new T3.Group(), ALT = S.TORRETA.cano * S.ESC;
  const mMetal = mat('torMetal', { color: 0x3b4047, roughness: 0.42, metalness: 0.75 });
  const mEsc = mat('torEsc', { color: 0x1b1e22, roughness: 0.55, metalness: 0.55 });
  const mCamo = mat('torCamo', { color: 0x4d5336, roughness: 0.72, metalness: 0.18 });
  const mBorr = mat('torBorr', { color: 0x111214, roughness: 0.95 });
  const add = (pai, geom, m, x, y, z, sombra = true) => { const o = new T3.Mesh(geom, m); o.position.set(x, y, z); o.castShadow = sombra; o.receiveShadow = true; pai.add(o); return o; };
  // peça cilíndrica entre dois pontos (perna, haste)
  const seg = (pai, a, b, r, m) => { const d = new T3.Vector3().subVectors(b, a), L = d.length(); const o = add(pai, new T3.CylinderGeometry(r * 0.85, r, L, 8), m, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); o.quaternion.setFromUnitVectors(new T3.Vector3(0, 1, 0), d.normalize()); return o; };
  const cubo = ALT * 0.56;
  add(g, new T3.CylinderGeometry(0.085, 0.1, 0.16, 12), mMetal, 0, cubo, 0);                // cubo das pernas
  for (let k = 0; k < 3; k++) {
    const a = k / 3 * Math.PI * 2 + Math.PI / 6, c = Math.cos(a), s = Math.sin(a);
    const topo = new T3.Vector3(c * 0.07, cubo, s * 0.07), joelho = new T3.Vector3(c * 0.34, cubo * 0.46, s * 0.34), pe = new T3.Vector3(c * 0.56, 0.03, s * 0.56);
    seg(g, topo, joelho, 0.028, mMetal); seg(g, joelho, pe, 0.022, mMetal);
    add(g, new T3.SphereGeometry(0.036, 10, 8), mEsc, joelho.x, joelho.y, joelho.z);        // articulação
    add(g, new T3.CylinderGeometry(0.05, 0.06, 0.03, 10), mBorr, pe.x, 0.015, pe.z, false);  // pé de borracha
  }
  seg(g, new T3.Vector3(0, cubo, 0), new T3.Vector3(0, ALT - 0.1, 0), 0.04, mEsc);            // haste
  add(g, new T3.CylinderGeometry(0.11, 0.11, 0.05, 16), mMetal, 0, ALT - 0.09, 0);            // anel do giro
  const cabeca = new T3.Group(); cabeca.position.y = ALT; g.add(cabeca);
  const inclina = new T3.Group(); cabeca.add(inclina);
  add(inclina, new T3.BoxGeometry(0.42, 0.2, 0.3), mCamo, 0.02, 0.02, 0);                       // corpo
  add(inclina, new T3.BoxGeometry(0.3, 0.06, 0.32), mEsc, -0.02, 0.14, 0);                      // tampa
  add(inclina, new T3.BoxGeometry(0.16, 0.14, 0.08), mCamo, -0.04, -0.02, -0.19);               // caixa de munição
  add(inclina, new T3.BoxGeometry(0.06, 0.05, 0.06), mEsc, 0.16, 0.15, 0.08);                   // câmera/sensor
  const lente = add(inclina, new T3.CylinderGeometry(0.018, 0.018, 0.02, 12), new T3.MeshBasicMaterial({ color: 0x67e8f9, toneMapped: false }), 0.2, 0.15, 0.08, false); lente.rotation.z = Math.PI / 2;
  for (const z of [-0.06, 0.06]) {
    const cano = add(inclina, new T3.CylinderGeometry(0.022, 0.026, 0.56, 10), mEsc, 0.5, 0, z); cano.rotation.z = -Math.PI / 2;
    const freio = add(inclina, new T3.CylinderGeometry(0.034, 0.034, 0.07, 10), mMetal, 0.77, 0, z); freio.rotation.z = -Math.PI / 2;
  }
  const ledMat = new T3.MeshBasicMaterial({ color: team ? 0xef4444 : 0x3b82f6, toneMapped: false });
  const led = add(inclina, new T3.SphereGeometry(0.022, 10, 8), ledMat, -0.05, 0.18, 0, false);
  const laserMat = new T3.MeshBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: 0.45, blending: T3.AdditiveBlending, depthWrite: false, toneMapped: false });
  const lg = new T3.CylinderGeometry(0.006, 0.006, 1, 5); lg.rotateZ(-Math.PI / 2); lg.translate(0.5, 0, 0);
  const laser = new T3.Mesh(lg, laserMat); laser.position.set(0.2, 0.15, 0.08); laser.castShadow = false; laser.frustumCulled = false; inclina.add(laser);
  g.userData.naoMesclar = true;
  return { g, cabeca, inclina, led, ledMat, laser, laserMat, ponta: new T3.Vector3(0.82, 0, 0) };
};
})();
