'use strict';
// CERCO 3D: laço principal, câmera (3ª/1ª pessoa e carro), controles, previsão e efeitos.
(() => {
const T3 = window.THREE, { renderer, scene, camera, TM } = W3, { tela2d, geo, mat } = M3;
const ESC = S.ESC, px = v => v * ESC, lerp = (a, b, t) => a + (b - a) * t;
const G3 = window.G3 = {};
let pendX = 0, pendY = 0, modoCam = J.cfg.camModo || '3p', assistAtrito = 1, dragCima = 0, alvoMira = null, ultMirando = false, ultFl = 0, ultTrocaSom = 0, respiraEm = 0, fpsMostrado = 0;
// sobreposição 2D (nomes, números de dano, luneta)
const sobre = document.createElement('canvas'); sobre.style.cssText = 'position:fixed;inset:0;pointer-events:none'; $('#palco').appendChild(sobre);
const ctx = sobre.getContext('2d');
function ajustar() { sobre.width = innerWidth; sobre.height = innerHeight; }
addEventListener('resize', ajustar); ajustar();
// cena separada para os braços em 1ª pessoa (desenhados por cima, sem atravessar parede)
const vmScene = new T3.Scene(); vmScene.environment = scene.environment;
vmScene.add(new T3.HemisphereLight(0xdde8ff, 0x554433, 1.2)); const vmLuz = new T3.DirectionalLight(0xffffff, 2.2); vmLuz.position.set(1, 2, 1); vmScene.add(vmLuz);
let vm = null;

// ---------------- estado ----------------
let ctlTorre = 0, yawCorpo = 0, pitchCorpo = 0; // tablet da torreta: id da que eu controlo e onde eu olhava antes
let yaw = 0, pitch = 0.12, recuo = 0, tremor = 0, fov = 70, distCam = 3.2, mirando = false;
let pred = null, predCarro = null, angMira = 0, pitchMira = 0, ultimoInicio = null, agachaToggle = false, abertura = 6;
const teclas = {}, mouse = { esq: false, dir: false };
const tecla = (...k) => k.some(x => teclas[x]) ? 1 : 0;
const K = a => (J.cfg.teclas && J.cfg.teclas[a]) || J.TECLAS_PADRAO[a];
const ray = new T3.Raycaster(), centro = new T3.Vector2(), pontoMira = new T3.Vector3();
const bonecos = new Map(), carros3d = new Map(), objetos = { C: new Map(), S: new Map(), O: new Map() };
let listaAtual = [], carrosAtual = [], meuCarro = null;
const tela = renderer.domElement;
G3.travar = () => { if (J.tela === 'jogo' && !J.invAberto && !document.pointerLockElement) try { let r = null; try { r = tela.requestPointerLock({ unadjustedMovement: true }); } catch (e1) { r = null; } if (r && r.catch) r.catch(() => { try { const r2 = tela.requestPointerLock(); if (r2 && r2.catch) r2.catch(() => {}); } catch (e2) { } }); else if (!r) { const r2 = tela.requestPointerLock(); if (r2 && r2.catch) r2.catch(() => {}); } } catch (e) { } };
tela.addEventListener('click', () => { if (!J.travado) G3.travar(); });
G3.bonecos = bonecos;
G3.dbg = (y, p, m) => { if (y != null) yaw = y; if (p != null) pitch = p; if (m) modoCam = m; return { yaw, pitch, modoCam, pred, mira: [pontoMira.x, pontoMira.z] }; };
document.addEventListener('pointerlockchange', () => { J.travado = document.pointerLockElement === tela; if (!J.travado) { mouse.esq = mouse.dir = false; } });
document.addEventListener('mousemove', e => {
  if (!J.travado) return;
  const cf = J.cfg, luneta = mirando && (S.ARMAS[itemNaMao()] || {}).cat === 'sniper';
  const k = 0.0021 * cf.sens * (mirando ? (luneta ? cf.sensLuneta : cf.sensMira) : 1) * (fov / 70) * assistAtrito;
  const my = e.movementY * (cf.invY ? -1 : 1);
  if (my < 0) dragCima += -my;
  // pulo falso do navegador (acontece ao travar o mouse): só ignora valores absurdos; movimento rápido de verdade passa
  if (Math.abs(e.movementX) > 2500 || Math.abs(my) > 2500) return;
  pendX += e.movementX * k; pendY += my * k;
  if (vm) { vm.swayX = (vm.swayX || 0) - e.movementX * 0.0004; vm.swayY = (vm.swayY || 0) + e.movementY * 0.0004; }
});
tela.addEventListener('contextmenu', e => e.preventDefault());
tela.addEventListener('mousedown', e => {
  if (!J.travado) return;
  if (e.button === 0) { mouse.esq = true; cliqueEsq(); }
  if (e.button === 2) { mouse.dir = true; if (J.obra) desmontar(); else comecarArremesso(true); }
});
addEventListener('mouseup', e => {
  if (e.button === 0) mouse.esq = false; if (e.button === 2) mouse.dir = false;
  // soltou o botão que estava segurando a granada: joga (esquerdo = longe, direito = curto/por baixo)
  if (G3.jogando && (e.button === 0) === !G3.jogando.curto) { J.enviar({ t: 'usar', curto: G3.jogando.curto ? 1 : 0 }); G3.jogando = null; }
});
// granada/fumaça: segura e mostra o arco; C4 só no botão direito (o esquerdo arma no chão na hora)
function comecarArremesso(curto) {
  const id = itemNaMao(), d = id && S.ITENS[id]; if (!d || G3.jogando) return false;
  if (d.tipo === 'arremesso' || (d.tipo === 'explosivo' && curto)) {
    G3.jogando = { curto, id, ini: performance.now() };
    if (id === 'granada') { J.enviar({ t: 'pino' }); J.som('pino', 1); }
    return true;
  }
  return false;
}
function cancelarArremesso() { if (!G3.jogando) return; G3.jogando = null; J.enviar({ t: 'cancelaGranada' }); }
tela.addEventListener('wheel', e => { if (!J.travado || J.tela !== 'jogo') return; const n = (J.sel + (e.deltaY > 0 ? 1 : -1) + S.HOTBAR) % S.HOTBAR; J.enviar({ t: 'sel', n }); J.sel = n; J.som('troca', 0.8); }, { passive: true });
addEventListener('keydown', e => {
  if (J.tela !== 'jogo') return;
  const k = J.nomeTecla(e); teclas[k] = true; if (e.code === 'Space') { teclas[' '] = true; e.preventDefault(); }
  if (e.ctrlKey && ['w', 's', 'd', 'a'].includes(k)) e.preventDefault();
  if (e.repeat || J.invAberto && k !== 'e') return;
  if (k >= '1' && k <= '6') { G3.jogando = null; J.enviar({ t: 'sel', n: +k - 1 }); J.sel = +k - 1; J.som('troca', 1); }
  if (k === K('recarregar')) { if (G3.jogando) cancelarArremesso(); else J.enviar({ t: 'recarregar' }); }
  if (k === K('curar')) J.enviar({ t: 'curar' });
  if (k === K('carro')) { const l = !meuCarro && lootPerto(); J.enviar(l ? { t: 'veiculo', id: l[0] } : { t: 'veiculo' }); }
  if (k === K('usarE')) J.enviar({ t: 'e' });
  if (k === K('buzina')) J.enviar({ t: 'buzina' });
  if (k === K('torreta')) J.enviar({ t: 'torreta' });
  if ((k === K('agachar') || k === K('agacharAlt')) && J.cfg.agachar === 'alternar' && !e.repeat) agachaToggle = !agachaToggle;
  // Shift liga a corrida e Shift de novo desliga (não precisa segurar)
  // correndo sozinho e apertou W/A/S/D: para na hora e desliga a corrida
  if (G3.correLigado && [K('frente'), K('tras'), K('esq'), K('dir'), 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) { G3.correLigado = false; G3.pararAteSoltar = true; J.aviso('🛑 Parou de correr'); }
  if (k === K('correr')) { G3.correLigado = !G3.correLigado; J.aviso(G3.correLigado ? '🏃 Correndo para onde a câmera aponta (Shift de novo para parar)' : '🛑 Parou de correr'); }
  // B: barreira tática. Toque = planta na hora; segurando = holograma no chão e planta ao soltar
  if (k === K('construir')) { if (J.obra) { J.obra = false; } else if (!G3.bSegura) { G3.bSegura = performance.now(); } }
  // Q: fortificar a base (parede/porta/mureta clicando); Q de novo troca a peça
  if (k === K('trocaObra')) { if (!J.obra) { J.obra = true; J.aviso('🧱 Fortificar: clique constrói · botão direito desmonta · Q troca a peça · B sai'); } else { const t = ['parede', 'porta', 'mureta']; J.tipoObra = t[(t.indexOf(J.tipoObra) + 1) % 3]; } }
  if (k === K('ombro')) { J.cfg.camLado = -(J.cfg.camLado || 1); J.salvarCfg(); }
  if (k === K('camera')) { modoCam = modoCam === '3p' ? '1p' : '3p'; J.cfg.camModo = modoCam; J.salvarCfg(); J.aviso(modoCam === '1p' ? 'Câmera em 1ª pessoa (V volta)' : 'Câmera em 3ª pessoa'); }
  if (k === K('graficos')) { J.cfg.qualidade = W3.trocarQualidade(); J.salvarCfg(); J.aviso('Gráficos: ' + J.cfg.qualidade.toUpperCase()); }
  if (k === '-' || k === '=' || k === '+') { J.cfg.sens = Math.max(0.2, Math.min(3, J.cfg.sens + (k === '-' ? -0.05 : 0.05))); J.salvarCfg(); J.aviso(`Sensibilidade do mouse: ${J.cfg.sens.toFixed(2)}`); }
});
addEventListener('keyup', e => {
  const k = J.nomeTecla(e); teclas[k] = false; if (e.code === 'Space') teclas[' '] = false;
  if (k === K('construir') && G3.bSegura) { G3.bSegura = 0; if (J.tela === 'jogo' && J.travado) J.enviar({ t: 'barreira', a: +angMira.toFixed(3) }); }
});
addEventListener('blur', () => { for (const k in teclas) teclas[k] = false; mouse.esq = mouse.dir = false; G3.bSegura = 0; cancelarArremesso(); });

function itemNaMao() { const s = J.inv[J.sel]; return s ? s.id : ''; }
function cliqueEsq() {
  if (ctlTorre) return; // no tablet o clique é o gatilho da torreta
  if (J.obra) { construir(); return; }
  const id = itemNaMao();
  if (comecarArremesso(false)) return;
  if (id && !S.ARMAS[id]) J.enviar({ t: 'usar' });
}
function tileMira() { const tx = Math.floor(pontoMira.x / TM), ty = Math.floor(pontoMira.z / TM); return [tx, ty]; }
function construir() { const [tx, ty] = tileMira(); J.enviar({ t: 'construir', tx, ty, tipo: J.tipoObra }); }
function desmontar() { const [tx, ty] = tileMira(); J.enviar({ t: 'construir', tx, ty, tipo: 'desmontar' }); }
let ultimoTileObra = -1;

// envio dos controles (30 vezes por segundo)
function vetorMov() {
  let fw = tecla(K('frente'), 'arrowup') - tecla(K('tras'), 'arrowdown'); const st = tecla(K('dir'), 'arrowright') - tecla(K('esq'), 'arrowleft');
  // parou a corrida apertando W/A/S/D: fica parado até soltar as teclas (ou ligar a corrida de novo)
  if (G3.pararAteSoltar) { if (G3.correLigado || (!fw && !st)) G3.pararAteSoltar = false; else return [0, 0]; }
  if (G3.correLigado && !fw) fw = 1; // corrida ligada: vai sozinho para onde a câmera aponta
  if (!fw && !st) return [0, 0];
  const mx = Math.cos(yaw) * fw - Math.sin(yaw) * st, my = Math.sin(yaw) * fw + Math.cos(yaw) * st, l = Math.hypot(mx, my);
  return [mx / l, my / l];
}
function entradas() {
  const livre = J.travado && !J.invAberto;
  if (ctlTorre) return { mx: 0, my: 0, corre: false, agacha: false, pula: false, ads: false, f: livre && mouse.esq, e: false, ca: 0, cv: 0, cf: false };
  const [mx, my] = livre ? vetorMov() : [0, 0];
  const agacha = livre && (J.cfg.agachar === 'alternar' ? agachaToggle : (tecla(K('agachar')) || tecla(K('agacharAlt'))));
  const id = itemNaMao(), arma = !!S.ARMAS[id];
  return { mx, my, corre: livre && !!G3.correLigado && !agacha, agacha, pula: livre && tecla(K('pular')), ads: livre && mouse.dir && !J.obra && !G3.jogando, f: livre && mouse.esq && arma && !J.obra, e: livre && tecla(K('usarE')), rb: livre && tecla(K('roubar')),
    ca: livre ? tecla(K('frente'), 'arrowup') - tecla(K('tras'), 'arrowdown') : 0, cv: livre ? tecla(K('dir'), 'arrowright') - tecla(K('esq'), 'arrowleft') : 0, cf: livre && tecla(K('pular')) };
}
setInterval(() => {
  if (J.tela !== 'jogo') return;
  const e = entradas();
  const meP = J.ultimo && J.ultimo.P.find(p => p[0] === J.meuId);
  if (meP && meP[15]) G3.correLigado = false; // entrou no carro: a corrida automática desliga
  if (meP && !meP[8]) G3.correLigado = false; // morreu: desliga também
  if (meP && meP[15] && J.eu && J.eu.assento === 0) { e.mx = e.my = 0; e.pula = false; } else { e.ca = e.cv = 0; e.cf = false; }
  // fg: folga de interpolação desta tela (ms). O servidor volta no tempo ping + fg para conferir o acerto: assim
  // o tiro pega onde você VIU o inimigo, mesmo ele correndo (antes o servidor supunha 70 ms fixos e errava)
  e.fg = Math.round((J.folga != null ? J.folga : 0.07) * 1000);
  J.enviar(Object.assign(ctlTorre ? { t: 'in', a: +yaw.toFixed(3), pt: +(-pitch).toFixed(3) } : { t: 'in', a: +angMira.toFixed(3), pt: +pitchMira.toFixed(3) }, e));
  if (J.obra && mouse.esq && J.travado) { const [tx, ty] = tileMira(), i = ty * S.W + tx; if (i !== ultimoTileObra) { ultimoTileObra = i; construir(); } } else ultimoTileObra = -1;
}, 33);

// ---------------- objetos do jogo ----------------
const mCaixote = new T3.MeshStandardMaterial({ map: M3.tex(tela2d(128, 128, (g, w, h) => { g.fillStyle = '#8a6236'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 21) { g.fillStyle = `rgba(0,0,0,${0.1 + Math.random() * 0.15})`; g.fillRect(0, y, w, 21); g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(0, y, w, 2); } g.strokeStyle = '#5b3d1e'; g.lineWidth = 12; g.strokeRect(6, 6, w - 12, h - 12); g.beginPath(); g.moveTo(10, 10); g.lineTo(w - 10, h - 10); g.stroke(); M3.grao(g, w, h, 30); })), roughness: 0.85 });
// caixote de madeira com foto de verdade (Poly Haven, CC0)
if (!J.cfg || J.cfg.qualidade !== 'baixa') {
  const ld = new T3.TextureLoader(), base = 'modelos/real/wooden_crate_01/textures/wooden_crate_01_';
  const cor = ld.load(base + 'diff_1k.jpg'); cor.colorSpace = T3.SRGBColorSpace;
  // a foto é o atlas do modelo; aqui usamos só um quadrado de tábuas (canto de baixo à esquerda)
  cor.repeat.set(0.34, 0.34); cor.offset.set(0.01, 0.01);
  mCaixote.map = cor; mCaixote.roughness = 0.8; mCaixote.needsUpdate = true;
}
function sinc(mapa3d, itens, criar) {
  const vivos = new Set();
  for (const it of itens) { vivos.add(it[0]); if (!mapa3d.has(it[0])) mapa3d.set(it[0], criar(it)); }
  for (const [id, o] of mapa3d) if (!vivos.has(id)) { scene.remove(o); mapa3d.delete(id); }
}
function criarCaixote([, x, y]) { const b = new T3.Mesh(geo('caixote', () => new T3.BoxGeometry(0.8, 0.8, 0.8)), mCaixote); b.position.set(px(x), 0.4 + J.altM(x, y), px(y)); b.rotation.y = (x * 13 + y) % 3 * 0.3; b.castShadow = b.receiveShadow = true; scene.add(b); return b; }
// ---------- caixas de suprimento premium (todas de uma vez: 3 desenhos para o mapa inteiro) ----------
let cx3d = null;
function caixaArredondada(w, h, d, r) {
  const s = new T3.Shape(), x0 = -w / 2, y0 = -h / 2;
  s.moveTo(x0 + r, y0); s.lineTo(x0 + w - r, y0); s.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + r); s.lineTo(x0 + w, y0 + h - r); s.quadraticCurveTo(x0 + w, y0 + h, x0 + w - r, y0 + h);
  s.lineTo(x0 + r, y0 + h); s.quadraticCurveTo(x0, y0 + h, x0, y0 + h - r); s.lineTo(x0, y0 + r); s.quadraticCurveTo(x0, y0, x0 + r, y0);
  const g = new T3.ExtrudeGeometry(s, { depth: d - 0.04, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1, curveSegments: 2 }); g.translate(0, 0, -(d - 0.04) / 2); return g;
}
function pintar(g, cor) { g = g.index ? g.toNonIndexed() : g; const c = new T3.Color(cor), a = []; for (let i = 0; i < g.attributes.position.count; i++) a.push(c.r, c.g, c.b); g.setAttribute('color', new T3.Float32BufferAttribute(a, 3)); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k); return g; }
function montarCaixas() {
  const n = S.CAIXAS.length;
  // corpo + tampa + travas num desenho só (cores por vértice)
  const corpo = pintar(caixaArredondada(0.92, 0.46, 0.62, 0.06), 0x6b7684); corpo.translate(0, 0.25, 0);
  const tampa = pintar(caixaArredondada(0.98, 0.12, 0.68, 0.04), 0x424b57); tampa.translate(0, 0.53, 0);
  const pes = pintar(new T3.BoxGeometry(0.96, 0.05, 0.66), 0x2a3038); pes.translate(0, 0.025, 0);
  const trava = (x) => { const t = pintar(new T3.BoxGeometry(0.1, 0.12, 0.04), 0xe2e6ec); t.translate(x, 0.45, 0.335); return t; };
  const alca = (s) => { const t = pintar(new T3.BoxGeometry(0.04, 0.05, 0.3), 0xc5cbd3); t.translate(s * 0.5, 0.32, 0); return t; };
  const selo = pintar(new T3.BoxGeometry(0.2, 0.012, 0.2), 0xf5b301); selo.translate(0, 0.625, 0);   // selo amarelo na tampa
  const geoC = T3.BufferGeometryUtils.mergeGeometries([corpo, tampa, pes, trava(-0.26), trava(0.26), alca(-1), alca(1), selo]);
  const mC = new T3.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.18, envMapIntensity: 1.3 });
  const geoF = new T3.BoxGeometry(0.985, 0.05, 0.685); geoF.translate(0, 0.38, 0);
  const mF = new T3.MeshBasicMaterial({ toneMapped: false });
  const geoI = new T3.OctahedronGeometry(0.15, 0); geoI.scale(1, 1.4, 1);
  const mI = new T3.MeshBasicMaterial({ toneMapped: false, transparent: true, opacity: 0.9 });
  const im = (g, m) => { const o = new T3.InstancedMesh(g, m, n); o.frustumCulled = false; o.castShadow = false; o.receiveShadow = m === mC; scene.add(o); return o; };
  cx3d = { corpo: im(geoC, mC), faixa: im(geoF, mF), icone: im(geoI, mI), base: [], vis: new Uint8Array(n), chave: '' };
  const d = new T3.Object3D(), corCid = new T3.Color(0xa855f7), corRara = new T3.Color(0xffc531); // épica roxa · lendária dourada
  S.CAIXAS.forEach((c, i) => { const r = (c.x * 13 + c.y * 7) % 6.28; cx3d.base.push({ x: px(c.x), y: J.altM(c.x, c.y), z: px(c.y), r }); cx3d.faixa.setColorAt(i, c.fora ? corRara : corCid); cx3d.icone.setColorAt(i, c.fora ? corRara : corCid); });
  cx3d.faixa.instanceColor.needsUpdate = cx3d.icone.instanceColor.needsUpdate = true;
  cx3d.d = d; cx3d.corCid = corCid; cx3d.corRara = corRara;
}
function atualizarCaixas(lista, tempo) {
  if (!cx3d) montarCaixas();
  const d = cx3d.d, chave = lista.map(c => c[0] + ':' + c[1] + ':' + c[2] + ':' + (c[4] || 0)).join(',');
  if (chave !== cx3d.chave) {
    // as caixas mudam de lugar (sorteadas pelo servidor): posição e cor vêm do retrato
    cx3d.chave = chave; cx3d.vis.fill(0);
    let cor = false;
    for (const c of lista) {
      const i = c[0], b = cx3d.base[i]; if (!b) continue; cx3d.vis[i] = 1;
      if (b.sx !== c[1] || b.sz !== c[2] || b.sh !== (c[4] || 0)) { b.sx = c[1]; b.sz = c[2]; b.sh = c[4] || 0; b.x = px(c[1]); b.y = J.altM(c[1], c[2]) + px(b.sh); b.z = px(c[2]); b.r = (c[1] * 13 + c[2] * 7) % 6.28; const k = c[3] ? cx3d.corRara : cx3d.corCid; cx3d.faixa.setColorAt(i, k); cx3d.icone.setColorAt(i, k); cor = true; }
    }
    if (cor) cx3d.faixa.instanceColor.needsUpdate = cx3d.icone.instanceColor.needsUpdate = true;
    cx3d.base.forEach((b, i) => { d.position.set(b.x, b.y, b.z); d.rotation.set(0, b.r, 0); d.scale.setScalar(cx3d.vis[i] ? 1 : 0); d.updateMatrix(); cx3d.corpo.setMatrixAt(i, d.matrix); cx3d.faixa.setMatrixAt(i, d.matrix); });
    cx3d.corpo.instanceMatrix.needsUpdate = cx3d.faixa.instanceMatrix.needsUpdate = true;
  }
  // diamante girando e flutuando (só os perto da câmera mexem; longe fica parado)
  const cam = camera.position;
  cx3d.base.forEach((b, i) => { const perto = (b.x - cam.x) ** 2 + (b.z - cam.z) ** 2 < 3600; d.position.set(b.x, b.y + 1.35 + (perto ? Math.sin(tempo * 2 + i) * 0.08 : 0), b.z); d.rotation.set(0, perto ? tempo * 1.6 + i : 0, 0); d.scale.setScalar(cx3d.vis[i] ? 1 : 0); d.updateMatrix(); cx3d.icone.setMatrixAt(i, d.matrix); });
  cx3d.icone.instanceMatrix.needsUpdate = true;
  cx3d.faixa.material.color.setScalar(1); // brilho fixo; a cor vem de cada caixa
}
// ---------- sensores e armadilhas ----------
const sens3d = new Map();
function atualizarSensores3d(lista, meuTime, tempo) {
  const vistos = new Set();
  for (const [id, x, y, team, tipo] of lista) {
    const meu = team === meuTime, perto = Math.hypot(x - J.meuPos.x, y - J.meuPos.y) < 130;
    if (tipo === 1 && !meu && !perto) continue; // armadilha inimiga: só aparece bem de perto
    vistos.add(id);
    let o = sens3d.get(id);
    if (!o) {
      o = new T3.Group();
      if (tipo === 0) {
        const haste = new T3.Mesh(new T3.CylinderGeometry(0.03, 0.04, 0.5, 6), mat('poste', { color: 0x2a2d31, roughness: 0.5, metalness: 0.7 })); haste.position.y = 0.25; o.add(haste);
        const cx = new T3.Mesh(new T3.BoxGeometry(0.16, 0.12, 0.1), mat('sensorCx', { color: 0x3a3f46, roughness: 0.4, metalness: 0.5 })); cx.position.y = 0.55; o.add(cx);
        const led = new T3.Mesh(new T3.SphereGeometry(0.025, 8, 6), new T3.MeshBasicMaterial({ color: meu ? 0x22c55e : 0xef4444, toneMapped: false })); led.position.set(0, 0.57, 0.055); o.add(led); o.userData.led = led;
      } else {
        const pl = new T3.Mesh(new T3.CylinderGeometry(0.22, 0.24, 0.04, 14), mat('armadilha', { color: 0x30343a, roughness: 0.5, metalness: 0.6 })); pl.position.y = 0.02; o.add(pl);
        const an = new T3.Mesh(new T3.TorusGeometry(0.16, 0.012, 6, 24), new T3.MeshBasicMaterial({ color: 0x38bdf8, toneMapped: false })); an.rotation.x = Math.PI / 2; an.position.y = 0.045; o.add(an); o.userData.led = an;
      }
      scene.add(o); sens3d.set(id, o);
    }
    o.position.set(px(x), J.altM(x, y), px(y));
    if (o.userData.led) o.userData.led.visible = Math.floor(tempo * 2 + id) % 2 === 0;
  }
  for (const [id, o] of sens3d) if (!vistos.has(id)) { scene.remove(o); sens3d.delete(id); }
}
// ---------- loot no chão: modelo 3D do item deitado + anel brilhando na cor da raridade ----------
const loot3d = new Map(); let lootVer = -1, lootProx = 0;
const corRaridade = l => { const d = S.ITENS[l[4]]; const r = S.ARMAS[l[4]] ? (l[5] || 0) : d && d.tipo === 'equip' ? Math.min(4, (l[5] || 1)) : 0; return new T3.Color(S.RARIDADES[r].cor); };
function lootPerto() {
  if (!J.chao || !J.euAgora) return null; const p = J.euAgora; let best = null, bd = S.LOOT_CHAO.raio;
  for (const l of J.chao.values()) { if (Math.abs((l[3] || 0) - (p.z || 0)) > 60) continue; const d = Math.hypot(l[1] - p.x, l[2] - p.y); if (d < bd) { bd = d; best = l; } }
  return best;
}
const geoAnelLoot = new T3.RingGeometry(0.28, 0.36, 28); geoAnelLoot.rotateX(-Math.PI / 2);
function criarLoot3d(l) {
  const g = new T3.Group(); let o = null;
  try { o = M3.criarItemMao(l[4]); } catch (e) { o = null; }
  if (o) {
    o.scale.multiplyScalar(S.ARMAS[l[4]] ? 1.35 : 1.7);
    if (S.ARMAS[l[4]]) o.rotation.set(0, 0.4, Math.PI / 2); // arma deitada de lado no chão
    const piv = new T3.Group(); piv.add(o); const b = new T3.Box3().setFromObject(piv), c = new T3.Vector3(); b.getCenter(c);
    o.position.x -= c.x; o.position.z -= c.z; o.position.y -= b.min.y - 0.02; g.add(piv);
    piv.traverse(m => { if (m.isMesh) { m.castShadow = false; m.receiveShadow = true; } });
  }
  const cor = corRaridade(l), anel = new T3.Mesh(geoAnelLoot, new T3.MeshBasicMaterial({ color: cor, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false }));
  anel.position.y = 0.025; g.add(anel); g.userData.anel = anel;
  // armas raras (azul para cima) ganham um feixe de luz fino, como nos battle royales
  if (S.ARMAS[l[4]] && (l[5] || 0) >= 2) { const f = new T3.Mesh(new T3.CylinderGeometry(0.03, 0.12, 2.2, 8, 1, true), new T3.MeshBasicMaterial({ color: cor, transparent: true, opacity: 0.25, blending: T3.AdditiveBlending, depthWrite: false, toneMapped: false })); f.position.y = 1.1; g.add(f); }
  g.position.set(px(l[1]), J.altM(l[1], l[2]) + px(l[3] || 0), px(l[2])); g.rotation.y = (l[0] * 2.39) % 6.28;
  scene.add(g); return g;
}
function atualizarLoot3d(tempo) {
  if (!J.chao) return;
  const agora = performance.now(), p0 = J.meuPos;
  if (J.chaoVer !== lootVer || agora > lootProx) {
    lootVer = J.chaoVer; lootProx = agora + 400;
    const vistos = new Set();
    for (const l of J.chao.values()) { if (Math.hypot(l[1] - p0.x, l[2] - p0.y) * ESC > 40) continue; vistos.add(l[0]); if (!loot3d.has(l[0])) loot3d.set(l[0], criarLoot3d(l)); }
    for (const [id, g] of loot3d) if (!vistos.has(id)) { scene.remove(g); loot3d.delete(id); }
  }
  const perto = lootPerto();
  for (const [id, g] of loot3d) { const a = g.userData.anel; const s = 1 + Math.sin(tempo * 3 + id) * 0.08 + (perto && perto[0] === id ? 0.35 : 0); a.scale.setScalar(s); }
}
// ---------- holograma da barreira (segurando B): verde = cabe, vermelho = bloqueado ----------
let holo = null;
function atualizarHolograma(p) {
  const mostra = !!(G3.bSegura && performance.now() - G3.bSegura > 150 && p && p.vivo && !p.carro);
  if (!holo) { if (!mostra) return; holo = new T3.InstancedMesh(new T3.BoxGeometry(TM * 0.98, 2.5, TM * 0.98), new T3.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.35, depthWrite: false, toneMapped: false }), S.BARREIRA.larg); holo.frustumCulled = false; scene.add(holo); }
  holo.visible = mostra; if (!mostra) return;
  const tiles = S.tilesBarreira(p.x, p.y, angMira), d = new T3.Object3D();
  let livre = tiles.length > 0; for (const i of tiles) if (J.mapa.solid[i] || (J.mapa.andar && J.mapa.andar[i] === 2)) livre = false;
  tiles.forEach((i, k) => { const x = (i % S.W + 0.5) * TM, z = (Math.floor(i / S.W) + 0.5) * TM; d.position.set(x, J.altM(x / ESC, z / ESC) + 1.25, z); d.updateMatrix(); holo.setMatrixAt(k, d.matrix); });
  holo.count = tiles.length; holo.instanceMatrix.needsUpdate = true;
  holo.material.color.setHex(livre && S.contar(J.inv, 'material') >= S.BARREIRA.custo * (J.eu && J.eu.cls === 'engenheiro' ? S.BARREIRA.engCusto : 1) ? 0x22c55e : 0xef4444);
}
// ---------- arco de mira da granada: pontinhos mostrando o caminho + círculo de onde vai estourar ----------
// mesma conta do servidor (S.lancarGranada); sem alocar nada por quadro
const ARCO_N = 36;
let arco = null;
function atualizarArco(p, tempo) {
  const J0 = G3.jogando, mostra = !!(J0 && p && p.vivo && !p.carro && !(p.fl & 128) && p.item === J0.id);
  if (J0 && !mostra && p && p.item !== J0.id) G3.jogando = null;
  if (!arco) {
    if (!mostra) return;
    const pts = new T3.InstancedMesh(new T3.SphereGeometry(0.06, 6, 4), new T3.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, toneMapped: false, depthWrite: false }), ARCO_N);
    pts.frustumCulled = false; pts.renderOrder = 5; pts.setColorAt(0, new T3.Color(1, 1, 1));
    const alvo = new T3.Mesh(new T3.RingGeometry(0.9, 1, 48), new T3.MeshBasicMaterial({ color: 0xff5a3c, transparent: true, opacity: 0.6, side: T3.DoubleSide, depthWrite: false, toneMapped: false }));
    alvo.rotation.x = -Math.PI / 2; alvo.renderOrder = 5;
    scene.add(pts); scene.add(alvo); arco = { pts, alvo, d: new T3.Object3D(), c0: new T3.Color(0x9be7ff), c1: new T3.Color(0xffa036) };
  }
  arco.pts.visible = arco.alvo.visible = mostra; if (!mostra) return;
  const fum = J0.id === 'fumaca', c4 = J0.id === 'c4', hz = J.altM(p.x, p.y) / S.ESC + (p.z || 0);
  const g0 = S.lancarGranada(p.x, p.y, hz, angMira, pitchMira, p.vpx || 0, p.vpy || 0, c4 ? 'c4' : J0.curto ? 'curto' : '');
  if (c4) g0.c4 = 1; if (fum) g0.fumaca = 1;
  const resta = c4 ? 3 : fum ? 1.6 : (J.eu && J.eu.pino > 0 ? J.eu.pino : S.GRANADA.pavio);
  const sim = S.simularTrajetoriaGranada(J.mapa, g0, resta, S.DT), passo = Math.max(1, Math.ceil(sim.pts.length / ARCO_N));
  const d = arco.d; let n = 0;
  for (let k = 0; k < sim.pts.length && n < ARCO_N; k += passo) { const [x, y, z, seg] = sim.pts[k]; d.position.set(px(x), px(z) + 0.05, px(y)); d.scale.setScalar(seg ? 0.8 : 1); d.updateMatrix(); arco.pts.setMatrixAt(n, d.matrix); arco.pts.setColorAt(n, seg ? arco.c1 : arco.c0); n++; }
  d.scale.setScalar(0); d.updateMatrix(); for (let i = n; i < ARCO_N; i++) arco.pts.setMatrixAt(i, d.matrix);
  arco.pts.instanceMatrix.needsUpdate = true; if (arco.pts.instanceColor) arco.pts.instanceColor.needsUpdate = true;
  const f = sim.fim, rpx = c4 ? 140 : fum ? S.FUMACA.raio : S.GRANADA.raio, r = px(rpx);
  // inimigo visível dentro do círculo: fica vermelho forte
  const meuTime = J.euAgora ? J.euAgora.team : -1;
  const pega = !fum && listaAtual.some(q => q.vivo && q.team !== meuTime && q.visto && Math.hypot(q.x - f.x, q.y - f.y) < rpx);
  arco.alvo.position.set(px(f.x), px(f.z) + 0.06, px(f.y)); arco.alvo.scale.setScalar(r * (0.97 + Math.sin(tempo * 6) * 0.03));
  arco.alvo.material.color.setHex(fum ? 0xdfe6ee : pega ? 0xff1a1a : 0xffb020); arco.alvo.material.opacity = pega ? 0.85 : 0.55;
}
// tic-tac do pavio enquanto segura a granada (mais rápido no fim)
let ultTic = 0;
function ticPavio() {
  const r = J.eu && J.eu.pino; if (!G3.jogando || G3.jogando.id !== 'granada' || !(r > 0)) return;
  const int = r < 1 ? 0.25 : 0.5, agora = performance.now() / 1000; if (agora - ultTic >= int) { ultTic = agora; J.som('tic', r < 1 ? 1 : 0.6); }
}
// ---------- torreta remota: modelos, laser, holograma de montagem e HUD do tablet ----------
const torretas3d = new Map();
let fantasmaT = null, hudT = null, ultHudT = '';
function atualizarTorretas3d(Sn, dt, tempo, meuTime, podeMontar) {
  const lista = Sn.Tu || [], vistas = new Set(), TT = S.TORRETA;
  for (const o of lista) {
    const [id, x, y, z, team, yawT, pitchT, hp, mun, rest, ctl, trava] = o;
    vistas.add(id);
    let t = torretas3d.get(id);
    if (!t) { t = W3.criarTorreta(team); scene.add(t.g); torretas3d.set(id, t); t.yaw = yawT; t.pitch = pitchT; t.recuo = 0; t.somGiro = 0; }
    // o retrato chega a 20 Hz: o giro é suavizado; a minha (no tablet) segue o mouse na hora
    let d = yawT - t.yaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
    const antes = t.yaw;
    if (id === ctlTorre) { t.yaw = yaw; t.pitch = -pitch; } else { t.yaw += d * Math.min(1, dt * 14); t.pitch += (pitchT - t.pitch) * Math.min(1, dt * 14); }
    let giro = t.yaw - antes; while (giro > Math.PI) giro -= Math.PI * 2; while (giro < -Math.PI) giro += Math.PI * 2;
    if (Math.abs(giro) > dt * 0.9 && tempo > t.somGiro) { t.somGiro = tempo + 0.22; if (id === ctlTorre) AU.som('giroTorreta', 0.5); else AU.somEm('giroTorreta', x, y, z + TT.cano, 0.7); }
    t.g.position.set(px(x), J.altM(x, y) + px(z), px(y));
    t.recuo = Math.max(0, t.recuo - dt * 12);
    t.cabeca.rotation.y = -t.yaw; t.inclina.rotation.z = t.pitch; t.inclina.position.x = -t.recuo * 0.025;
    t.cabeca.visible = id !== ctlTorre; // a câmera do tablet fica dentro da cabeça
    // LED: cor do time; vermelho piscando travando; vermelho fixo atirando
    t.ledMat.color.setHex(trava ? 0xff1f1f : (team ? 0xef4444 : 0x3b82f6)); t.led.visible = trava !== 1 || Math.floor(tempo * 12) % 2 === 0;
    // laser fino até a 1ª coisa no caminho (recalcula 10x por segundo)
    if (!(tempo < t.proxLaser)) {
      t.proxLaser = tempo + 0.1;
      const z0 = S.alturaEm(J.mapa, x, y) + z + TT.cano + 5, cp = Math.cos(t.pitch);
      const L = alcanceBala(x + Math.cos(t.yaw) * 26, y + Math.sin(t.yaw) * 26, z0, cp * Math.cos(t.yaw), cp * Math.sin(t.yaw), Math.sin(t.pitch), ctl ? TT.manual.alcance : TT.auto.alcance, -1);
      t.laser.scale.x = Math.max(0.2, px(L) - 0.2);
    }
    t.laserMat.opacity = (trava ? 0.85 : ctl ? 0.6 : 0.32) * (0.85 + Math.random() * 0.15);
    t.laser.visible = id !== ctlTorre;
  }
  for (const [id, t] of torretas3d) if (!vistas.has(id)) { scene.remove(t.g); torretas3d.delete(id); }
  // holograma verde/vermelho de onde ela vai ficar (com o item na mão)
  const mostra = podeMontar && !ctlTorre && itemNaMao() === 'torreta';
  if (mostra && !fantasmaT) {
    fantasmaT = W3.criarTorreta(0); const mh = new T3.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.4, depthWrite: false, toneMapped: false });
    fantasmaT.g.traverse(m => { if (m.isMesh) { m.material = mh; m.castShadow = false; m.receiveShadow = false; } }); fantasmaT.mat = mh; fantasmaT.laser.visible = false; scene.add(fantasmaT.g);
  }
  if (fantasmaT) {
    fantasmaT.g.visible = mostra;
    if (mostra) {
      const x = J.meuPos.x + Math.cos(yaw) * TT.colocar, y = J.meuPos.y + Math.sin(yaw) * TT.colocar;
      const meus = lista.filter(o => o[12] === J.meuId).length, doTime = lista.filter(o => o[4] === meuTime).length;
      const ok = !S.lugarTorreta(J.mapa, x, y) && meus < TT.porJogador && doTime < TT.porTime && !listaAtual.some(q => q.vivo && q.id !== J.meuId && Math.hypot(q.x - x, q.y - y) < S.R + TT.corpo);
      fantasmaT.g.position.set(px(x), J.altM(x, y) + (pred ? px(pred.z) : 0), px(y)); fantasmaT.cabeca.rotation.y = -yaw;
      fantasmaT.mat.color.setHex(ok ? 0x22c55e : 0xef4444); fantasmaT.mat.opacity = 0.28 + 0.14 * Math.sin(tempo * 5);
    }
  }
}
// HUD do tablet: retículo, vida e munição da torreta, tecla de sair e alerta vermelho se o corpo apanhar
function atualizarHudTorreta(tu) {
  if (!hudT) {
    hudT = document.createElement('div'); hudT.id = 'hudTorreta';
    hudT.innerHTML = '<div class="tvMold"></div><div class="tvRet"><i></i><i></i><i></i><i></i><b></b></div><div class="tvInfo"><span class="tvTit">📟 TORRETA REMOTA</span><div class="tvBar"><i></i></div><span class="tvTxt"></span></div><div class="tvSair"></div><div class="tvAlerta">⚠ SEU CORPO ESTÁ SENDO ATACADO</div>';
    document.body.appendChild(hudT);
  }
  const alerta = !!(J.alertaCorpo && performance.now() - J.alertaCorpo < 2600);
  const chave = tu ? [tu[7], tu[8], tu[9]].join(',') + alerta : 'x' + alerta;
  if (chave === ultHudT) return; ultHudT = chave;
  hudT.classList.toggle('on', !!tu); hudT.classList.toggle('alerta', alerta);
  if (!tu) return;
  hudT.querySelector('.tvBar i').style.width = Math.max(0, Math.min(100, tu[7] / S.TORRETA.hpMax * 100)) + '%';
  hudT.querySelector('.tvTxt').textContent = `VIDA ${tu[7]}/${S.TORRETA.hpMax} · ${tu[8]} BALAS · ${tu[9]} s`;
  hudT.querySelector('.tvSair').innerHTML = `${kb(String(K('torreta')).toUpperCase())} Sair do controle · clique atira · botão direito aproxima`;
}
// ---------- objetos do farm: caixa lendária, carga, oficinas e lojas para assaltar ----------
const farm3d = {};
function feixe(cor) { const m = new T3.Mesh(new T3.CylinderGeometry(0.35, 0.6, 40, 12, 1, true), new T3.MeshBasicMaterial({ color: cor, transparent: true, opacity: 0.22, blending: T3.AdditiveBlending, depthWrite: false, side: T3.DoubleSide, toneMapped: false })); m.position.y = 20; return m; }
function criarLendaria() {
  const g = new T3.Group();
  const ouro = new T3.MeshStandardMaterial({ color: 0xd4a017, roughness: 0.25, metalness: 1, emissive: 0x6a4a00, emissiveIntensity: 0.4 });
  const madeira = new T3.MeshStandardMaterial({ color: 0x4a2a14, roughness: 0.7 });
  const corpo = new T3.Mesh(new T3.BoxGeometry(1.2, 0.7, 0.8), madeira); corpo.position.y = 0.35; corpo.castShadow = true; g.add(corpo);
  const tampa = new T3.Mesh(new T3.CylinderGeometry(0.4, 0.4, 1.2, 16, 1, false, 0, Math.PI), madeira); tampa.rotation.z = Math.PI / 2; tampa.position.y = 0.7; g.add(tampa);
  for (const x of [-0.45, 0, 0.45]) { const f = new T3.Mesh(new T3.BoxGeometry(0.08, 1.15, 0.84), ouro); f.position.set(x, 0.55, 0); g.add(f); }
  const tranca = new T3.Mesh(new T3.BoxGeometry(0.18, 0.22, 0.06), ouro); tranca.position.set(0, 0.55, 0.43); g.add(tranca);
  g.add(feixe(0xfbbf24)); // a luz dourada é W3.luzFixa(0) (luz nova no meio do jogo recompilaria todos os shaders)
  scene.add(g); return g;
}
function criarCarga() {
  const g = new T3.Group();
  const m = new T3.MeshStandardMaterial({ color: 0x5b6b3a, roughness: 0.6, metalness: 0.3 });
  const b = new T3.Mesh(new T3.BoxGeometry(1.1, 0.6, 0.7), m); b.position.y = 0.3; b.castShadow = true; g.add(b);
  for (const z of [-0.36, 0.36]) { const f = new T3.Mesh(new T3.BoxGeometry(1.12, 0.1, 0.02), new T3.MeshStandardMaterial({ color: 0xfacc15 })); f.position.set(0, 0.45, z); g.add(f); }
  g.add(feixe(0xa855f7)); scene.add(g); return g;
}
function criarOficina(team) {
  const g = new T3.Group(), cor = team === 0 ? 0x2563eb : 0xdc2626;
  const caixa = new T3.Mesh(new T3.BoxGeometry(1.6, 1.1, 1.0), new T3.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.5, metalness: 0.6 })); caixa.position.y = 0.55; caixa.castShadow = true; g.add(caixa);
  const faixa = new T3.Mesh(new T3.BoxGeometry(1.62, 0.15, 1.02), new T3.MeshStandardMaterial({ color: cor })); faixa.position.y = 0.95; g.add(faixa);
  const cano = new T3.Mesh(new T3.CylinderGeometry(0.08, 0.08, 0.9, 10), new T3.MeshStandardMaterial({ color: 0x1f2937, metalness: 0.8, roughness: 0.4 })); cano.position.set(0.5, 1.5, 0.2); g.add(cano);
  const led = new T3.Mesh(new T3.SphereGeometry(0.07, 8, 6), new T3.MeshBasicMaterial({ color: 0x22c55e, toneMapped: false })); led.position.set(-0.6, 0.8, 0.51); g.add(led); g.userData.led = led; g.userData.cano = cano;
  const o = S.OFICINAS[team]; g.position.set(px(o.x), J.altM(o.x, o.y), px(o.y)); g.visible = false; scene.add(g); return g;
}
function criarPlacaLoja(a) {
  const g = new T3.Group();
  const sp = new T3.Sprite(new T3.SpriteMaterial({ map: new T3.CanvasTexture(tela2d(256, 64, (c) => { c.fillStyle = 'rgba(10,15,25,.75)'; c.fillRect(0, 6, 256, 52); c.fillStyle = '#fde047'; c.font = '800 26px Segoe UI'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('🏪 ' + a.nome, 128, 33); })), depthTest: true }));
  sp.scale.set(3, 0.75, 1); sp.position.y = 3.2; g.add(sp); g.userData.sp = sp;
  // a sirene usa W3.luzFixa(1), posicionada na loja que está tocando o alarme
  g.position.set(px(a.x), J.altM(a.x, a.y), px(a.y)); scene.add(g); return g;
}
function atualizarFarm3d(Sn, tempo) {
  const luzLe = W3.luzFixa(0), luzSir = W3.luzFixa(1);
  if (Sn.Le) { if (!farm3d.le) farm3d.le = criarLendaria(); farm3d.le.visible = true; farm3d.le.position.set(px(Sn.Le[0]), J.altM(Sn.Le[0], Sn.Le[1]), px(Sn.Le[1])); luzLe.color.setHex(0xffc040); luzLe.distance = 9; luzLe.position.copy(farm3d.le.position); luzLe.position.y += 1.5; luzLe.intensity = Sn.Le[2] ? 6 + Math.sin(tempo * 20) * 4 : 6; } else { if (farm3d.le) farm3d.le.visible = false; luzLe.intensity = 0; }
  if (Sn.Cg && !Sn.Cg[2]) { if (!farm3d.cg) farm3d.cg = criarCarga(); farm3d.cg.visible = true; farm3d.cg.position.set(px(Sn.Cg[0]), J.altM(Sn.Cg[0], Sn.Cg[1]), px(Sn.Cg[1])); } else if (farm3d.cg) farm3d.cg.visible = false;
  if (Sn.Of) for (const tm of [0, 1]) { if (!farm3d['of' + tm]) farm3d['of' + tm] = criarOficina(tm); const o = farm3d['of' + tm]; o.visible = Sn.Of[tm][0] > 0; o.userData.led.material.color.setHex(Sn.Of[tm][1] ? 0xef4444 : 0x22c55e); }
  let sirene = null;
  if (Sn.As) S.ASSALTOS.forEach((a, k) => { const key = 'as' + k; if (!farm3d[key]) farm3d[key] = criarPlacaLoja(a); if (Sn.As[k] && Sn.As[k][1] && !sirene) sirene = farm3d[key]; farm3d[key].userData.sp.material.opacity = Sn.As[k] && Sn.As[k][0] ? 1 : 0.45; });
  if (sirene) { luzSir.color.setHex(0xff2020); luzSir.distance = 10; luzSir.position.copy(sirene.position); luzSir.position.y += 2.6; luzSir.intensity = Math.floor(tempo * 6) % 2 ? 8 : 0; } else luzSir.intensity = 0;
}
function etiqueta(txt, cor) { return new T3.Sprite(new T3.SpriteMaterial({ map: new T3.CanvasTexture(tela2d(128, 64, (g) => { g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(8, 10, 112, 44); g.fillStyle = cor; g.font = '900 30px Segoe UI'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, 64, 33); })), depthTest: false })); }
function criarSaco([, x, y, v]) {
  const g = new T3.Group();
  const s = new T3.Mesh(geo('sacoChao', () => new T3.SphereGeometry(0.22, 14, 10)), mat('sacoDinheiro', { color: 0x8a6a2e, roughness: 0.9 })); s.scale.set(1, 1.15, 0.9); s.position.y = 0.24; s.castShadow = true; g.add(s);
  const sp = etiqueta('$' + v, '#fde047'); sp.scale.set(0.8, 0.4, 1); sp.position.y = 0.9; g.add(sp);
  g.position.set(px(x), J.altM(x, y), px(y)); scene.add(g); return g;
}
// bolsa tática que cai no chão: lona com relevo, tampas nas pontas, alças, fivelas e anel de luz para achar de longe
let matBolsa = null;
function criarBolsa([, x, y, z]) {
  if (!matBolsa) {
    const lona = M3.tex(tela2d(128, 128, (g2, w, h) => { g2.fillStyle = '#3b4430'; g2.fillRect(0, 0, w, h); for (let yy = 0; yy < h; yy += 3) { g2.fillStyle = `rgba(0,0,0,${0.06 + Math.random() * 0.05})`; g2.fillRect(0, yy, w, 1); } for (let xx = 0; xx < w; xx += 3) { g2.fillStyle = 'rgba(255,255,255,.03)'; g2.fillRect(xx, 0, 1, h); } M3.grao(g2, w, h, 10); }), 3, 2);
    matBolsa = { lona: new T3.MeshStandardMaterial({ map: lona, roughness: 0.92 }), escuro: new T3.MeshStandardMaterial({ color: 0x1b1f17, roughness: 0.6 }), metal: new T3.MeshStandardMaterial({ color: 0xb9bec6, roughness: 0.3, metalness: 0.9 }), anel: new T3.MeshBasicMaterial({ color: 0x38e1ff, transparent: true, opacity: 0.55, toneMapped: false, depthWrite: false }) };
  }
  const M = matBolsa, g = new T3.Group(), add = (gg, m, px2, py, pz, rx = 0, ry = 0, rz = 0) => { const o = new T3.Mesh(gg, m); o.position.set(px2, py, pz); o.rotation.set(rx, ry, rz); o.castShadow = true; g.add(o); return o; };
  add(geo('bolsaCorpo', () => new T3.CapsuleGeometry(0.19, 0.42, 6, 14)), M.lona, 0, 0.2, 0, 0, 0, Math.PI / 2).scale.set(1, 1, 0.85);
  for (const s of [-1, 1]) add(geo('bolsaTampa', () => new T3.CylinderGeometry(0.17, 0.17, 0.03, 18)), M.escuro, s * 0.39, 0.2, 0, 0, 0, Math.PI / 2);
  for (const s of [-1, 1]) { add(geo('bolsaFaixa', () => new T3.TorusGeometry(0.192, 0.012, 6, 20)), M.escuro, s * 0.14, 0.2, 0, 0, Math.PI / 2, 0); add(geo('bolsaFivela', () => new T3.BoxGeometry(0.03, 0.05, 0.02)), M.metal, s * 0.14, 0.2, 0.19); }
  add(geo('bolsaAlca', () => new T3.TorusGeometry(0.14, 0.018, 6, 16, Math.PI)), M.escuro, 0, 0.36, 0);
  add(geo('bolsaZiper', () => new T3.BoxGeometry(0.5, 0.012, 0.012)), M.metal, 0, 0.385, 0.0);
  const anel = new T3.Mesh(geo('bolsaAnel', () => new T3.RingGeometry(0.55, 0.62, 32)), M.anel); anel.rotation.x = -Math.PI / 2; anel.position.y = 0.03; g.add(anel);
  const sp = etiqueta('🎒', '#fff'); sp.scale.set(0.6, 0.3, 1); sp.position.y = 0.9; g.add(sp);
  g.position.set(px(x), J.altM(x, y) + px(z || 0), px(y)); g.rotation.y = x % 6; scene.add(g); return g; // z: morreu no 2º andar/terraço
}
const c4s = [], gran = [];
function criarC4() { const g = new T3.Group(); const b = new T3.Mesh(new T3.BoxGeometry(0.3, 0.12, 0.2), mat('c4', { color: 0x5b5b3e, roughness: 0.8 })); b.position.y = 0.06; b.castShadow = true; g.add(b); const led = new T3.Mesh(new T3.SphereGeometry(0.03, 8, 6), new T3.MeshStandardMaterial({ color: 0xff0000, emissive: 0xff0000, emissiveIntensity: 3 })); led.position.set(0.08, 0.14, 0); g.add(led); g.userData.led = led; scene.add(g); return g; }
function criarGranada() { const g = new T3.Mesh(geo('granada3d', () => new T3.SphereGeometry(0.06, 12, 10)), mat('granadaM', { color: 0x3f5a2a, roughness: 0.6 })); g.scale.set(1, 1.25, 1); g.castShadow = true; scene.add(g); return g; }
let forte3d = null, drop3d = null, dropVisto = '', anelBanco = null;
function criarForte() {
  const g = new T3.Group();
  const aco = mat('carroAco', { color: 0x8b9096, roughness: 0.32, metalness: 0.8 }), escuro = mat('carroEscuro', { color: 0x1e2226, roughness: 0.5, metalness: 0.4 }), vidro = mat('vidroCF', { color: 0x10161f, roughness: 0.05, metalness: 0.9 }), pneu = mat('pneuCF', { color: 0x111111, roughness: 0.9 });
  const b = (sx, sy, sz, x, y, z, m) => { const o = new T3.Mesh(new T3.BoxGeometry(sx, sy, sz), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  b(3.8, 0.35, 1.7, 0, 0.55, 0, escuro); const bau = b(2.6, 1.7, 1.75, -0.55, 1.55, 0, aco); b(1.1, 1.25, 1.7, 1.35, 1.3, 0, aco); b(0.05, 0.55, 1.5, 1.92, 1.55, 0, vidro);
  const logo = new T3.MeshStandardMaterial({ map: M3.tex(W3.texPlaca('$ VALORES', '#1f3b2a', '#0e1f15', 512, 160)), roughness: 0.4 });
  for (const zz of [0.885, -0.885]) { const p = new T3.Mesh(new T3.PlaneGeometry(2.0, 0.62), logo); p.position.set(-0.55, 1.6, zz); if (zz < 0) p.rotation.y = Math.PI; g.add(p); }
  for (const [wx, wz] of [[1.2, 0.8], [1.2, -0.8], [-0.6, 0.8], [-0.6, -0.8], [-1.4, 0.8], [-1.4, -0.8]]) { const w = new T3.Mesh(geo('rodaCF', () => new T3.CylinderGeometry(0.42, 0.42, 0.3, 18)), pneu); w.rotation.x = Math.PI / 2; w.position.set(wx, 0.42, wz); g.add(w); }
  const giro = new T3.Mesh(new T3.CylinderGeometry(0.09, 0.09, 0.14, 10), new T3.MeshStandardMaterial({ color: 0xffa000, emissive: 0xff8c00, emissiveIntensity: 2 })); giro.position.set(1.3, 2.0, 0); g.add(giro);
  g.userData = { giro, bau }; scene.add(g); return g;
}
function criarDrop() {
  const g = new T3.Group();
  const cx = new T3.Mesh(new T3.BoxGeometry(1.0, 1.0, 1.0), new T3.MeshStandardMaterial({ color: 0x0b5fa5, roughness: 0.5, metalness: 0.3 })); cx.position.y = 0.5; cx.castShadow = true; g.add(cx);
  const fita = new T3.Mesh(new T3.BoxGeometry(1.02, 0.15, 1.02), new T3.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xfacc15, emissiveIntensity: 0.8 })); fita.position.y = 0.5; g.add(fita);
  const feixe = new T3.Mesh(new T3.CylinderGeometry(0.35, 0.35, 60, 12, 1, true), new T3.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.22, blending: T3.AdditiveBlending, depthWrite: false, side: T3.DoubleSide })); feixe.position.y = 30; g.add(feixe);
  const para = new T3.Mesh(new T3.SphereGeometry(1.8, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), new T3.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.8, side: T3.DoubleSide })); para.position.y = 4; para.castShadow = true; g.add(para);
  g.userData = { cx, fita, para, ini: 0 }; scene.add(g); return g;
}
function criarAnelBanco() {
  const B = S.BANCO, w = px(B.x1 - B.x0), d = px(B.y1 - B.y0);
  const f = new T3.Shape(); f.moveTo(-w / 2, -d / 2); f.lineTo(w / 2, -d / 2); f.lineTo(w / 2, d / 2); f.lineTo(-w / 2, d / 2); f.lineTo(-w / 2, -d / 2);
  const furo = new T3.Path(), k = 0.35; furo.moveTo(-w / 2 + k, -d / 2 + k); furo.lineTo(-w / 2 + k, d / 2 - k); furo.lineTo(w / 2 - k, d / 2 - k); furo.lineTo(w / 2 - k, -d / 2 + k); furo.lineTo(-w / 2 + k, -d / 2 + k); f.holes.push(furo);
  const g = new T3.Mesh(new T3.ShapeGeometry(f), new T3.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.25, depthWrite: false }));
  g.rotation.x = -Math.PI / 2; g.position.set(px(B.x), 0.04, px(B.y)); g.visible = false; scene.add(g); return g;
}
const fantasma = new T3.Mesh(new T3.BoxGeometry(TM, 1, TM), new T3.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.35, depthWrite: false })); fantasma.visible = false; scene.add(fantasma);

// ---------------- efeitos ----------------
function particulas(max, aditivo) {
  const g = new T3.BufferGeometry(), pos = new Float32Array(max * 3), cr = new Float32Array(max * 3), tam = new Float32Array(max), alf = new Float32Array(max);
  for (const [n, a, k] of [['position', pos, 3], ['cor', cr, 3], ['tam', tam, 1], ['alf', alf, 1]]) g.setAttribute(n, new T3.BufferAttribute(a, k).setUsage(T3.DynamicDrawUsage));
  const m = new T3.ShaderMaterial({
    uniforms: { escala: { value: 500 }, mapa: { value: W3.texBola } }, transparent: true, depthWrite: false, blending: aditivo ? T3.AdditiveBlending : T3.NormalBlending,
    vertexShader: 'attribute float tam; attribute float alf; attribute vec3 cor; varying float vA; varying vec3 vC; uniform float escala; void main(){ vA = alf; vC = cor; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = tam * escala / max(0.1, -mv.z); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform sampler2D mapa; varying float vA; varying vec3 vC; void main(){ float a = texture2D(mapa, gl_PointCoord).a * vA; if (a < 0.01) discard; gl_FragColor = vec4(vC, a); }',
  });
  const pts = new T3.Points(g, m); pts.frustumCulled = false; scene.add(pts);
  const lista = [];
  return { m, add(o) { if (lista.length >= max) lista.shift(); lista.push(o); },
    update(dt) {
      let n = 0;
      for (let i = lista.length - 1; i >= 0; i--) { const p = lista[i]; p.t += dt; if (p.t >= p.dur) { lista.splice(i, 1); continue; } p.vy -= (p.grav || 0) * dt; const dr = Math.pow(p.arrasto || 0.3, dt); p.vx *= dr; p.vy *= dr; p.vz *= dr; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < 0.02) { p.y = 0.02; p.vy *= -0.3; p.vx *= 0.6; p.vz *= 0.6; } }
      for (const p of lista) { const k = p.t / p.dur; pos[n * 3] = p.x; pos[n * 3 + 1] = p.y; pos[n * 3 + 2] = p.z; cr[n * 3] = p.c.r; cr[n * 3 + 1] = p.c.g; cr[n * 3 + 2] = p.c.b; tam[n] = lerp(p.s0, p.s1, k); alf[n] = p.a * (1 - k) * Math.min(1, p.t * 30 + 0.2); n++; }
      g.setDrawRange(0, n); for (const a of ['position', 'cor', 'tam', 'alf']) g.attributes[a].needsUpdate = true;
    } };
}
const pAd = particulas(1800, true), pNo = particulas(1400, false);
const cor = h => new T3.Color(h);
const C = { faisca: cor(0xffd27a), sangue: cor(0x6e0a0a), fumaca: cor(0x6b6b6b), fumacaClara: cor(0xa8a49a), fogo: cor(0xff7a1a), ouro: cor(0xffd23a), poeira: cor(0x9a9080), entulho: cor(0x6e6a64), vidro: cor(0xcfe8ff), verde: cor(0x4ade80), cartucho: cor(0xd4a017) };
function emitir(sis, n, x, y, z, o) {
  for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, e = (Math.random() - 0.3) * (o.cone ?? 1.5), v = o.vel * (0.3 + Math.random() * 0.7);
    sis.add({ x, y, z, vx: Math.cos(a) * Math.cos(e) * v + (o.dx || 0), vy: Math.sin(e) * v + (o.sobe || 0), vz: Math.sin(a) * Math.cos(e) * v + (o.dz || 0), t: 0, dur: o.dur * (0.6 + Math.random() * 0.7), s0: o.s0, s1: o.s1 ?? o.s0, c: o.c, a: o.a ?? 1, grav: o.grav ?? 0, arrasto: o.arrasto ?? 0.2 }); }
}
const MAX_TR = 96, tracos = [];
const trGeo = new T3.CylinderGeometry(0.5, 0.5, 1, 6, 1, true); trGeo.rotateX(Math.PI / 2);
const trMatCore = new T3.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, blending: T3.AdditiveBlending, depthWrite: false, toneMapped: false, side: T3.DoubleSide });
const trMatGlow = new T3.MeshBasicMaterial({ color: 0xffc266, transparent: true, opacity: 0.35, blending: T3.AdditiveBlending, depthWrite: false, toneMapped: false, side: T3.DoubleSide });
const trMesh = new T3.InstancedMesh(trGeo, trMatCore, MAX_TR);
const trGlow = new T3.InstancedMesh(trGeo.clone(), trMatGlow, MAX_TR);
trMesh.frustumCulled = false; trGlow.frustumCulled = false;
trMesh.setColorAt(0, new T3.Color(1, 1, 1)); trGlow.setColorAt(0, new T3.Color(1, 1, 1));
scene.add(trGlow); scene.add(trMesh);
const dmy = new T3.Object3D(), trCor = new T3.Color();
const texClarao = new T3.CanvasTexture(tela2d(128, 128, (g) => {
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,245,1)'); gr.addColorStop(0.12, 'rgba(255,230,160,1)');
  gr.addColorStop(0.35, 'rgba(255,170,60,.75)'); gr.addColorStop(0.65, 'rgba(255,90,20,.25)'); gr.addColorStop(1, 'rgba(255,40,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(255,245,210,.85)'; g.lineWidth = 3;
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + 0.2; g.beginPath(); g.moveTo(64 + Math.cos(a) * 8, 64 + Math.sin(a) * 8); g.lineTo(64 + Math.cos(a) * 58, 64 + Math.sin(a) * 58); g.stroke(); }
}));
function estiloTraco(cat) {
  if (cat === 'sniper') return { v: 420, len: 9, lar: 0.028, glow: 0.09, cor: 0xfff2c4, gcor: 0xffb040 };
  if (cat === 'doze') return { v: 220, len: 1.6, lar: 0.045, glow: 0.12, cor: 0xffd090, gcor: 0xff7a20 };
  if (cat === 'smg' || cat === 'pistola') return { v: 300, len: 2.4, lar: 0.018, glow: 0.055, cor: 0xffe8b0, gcor: 0xffa040 };
  return { v: 340, len: 3.4, lar: 0.022, glow: 0.07, cor: 0xffefc0, gcor: 0xff9840 };
}
// nuvens das granadas de fumaça: 18 bolas cinzas grandes por nuvem, sem custo de física
const texFumaca = new T3.CanvasTexture(tela2d(128, 128, (g) => { const gr = g.createRadialGradient(64, 64, 6, 64, 64, 62); gr.addColorStop(0, 'rgba(200,200,196,1)'); gr.addColorStop(0.6, 'rgba(170,170,166,.85)'); gr.addColorStop(1, 'rgba(150,150,146,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }));
const nuvens = new Map();
function atualizarNuvens(Fu, dt) {
  const vivos = new Set();
  for (const f of Fu || []) {
    const k = f[0] + ',' + f[1]; vivos.add(k); let n = nuvens.get(k);
    if (!n) {
      n = { g: new T3.Group(), cresce: 0, bolas: [] }; const h = J.altM(f[0], f[1]);
      n.g.position.set(px(f[0]), h, px(f[1])); scene.add(n.g); nuvens.set(k, n);
      for (let i = 0; i < 18; i++) { const s = new T3.Sprite(new T3.SpriteMaterial({ map: texFumaca, transparent: true, depthWrite: false, opacity: 0.92, color: 0xd4d4d0 })); const a = Math.random() * 6.28, r = Math.random() * 2.8; s.userData = { x: Math.cos(a) * r, z: Math.sin(a) * r, y: 0.8 + Math.random() * 2.6, s: 3.2 + Math.random() * 2.2, gira: (Math.random() - 0.5) * 0.3 }; n.g.add(s); n.bolas.push(s); }
      AU.somEm && AU.somEm('granada', f[0], f[1], 20, 0.6);
    }
    n.cresce = Math.min(1, n.cresce + dt * 0.8); const some = Math.min(1, f[2] / 2);
    for (const s of n.bolas) { const u = s.userData; s.position.set(u.x * n.cresce, u.y * n.cresce, u.z * n.cresce); s.scale.setScalar(u.s * (0.3 + 0.7 * n.cresce)); s.material.opacity = 0.92 * some; s.material.rotation += u.gira * dt; }
  }
  for (const [k, n] of nuvens) if (!vivos.has(k)) { scene.remove(n.g); n.bolas.forEach(s => s.material.dispose()); nuvens.delete(k); }
}
const claroes = [];
for (let i = 0; i < 16; i++) { const s = new T3.Sprite(new T3.SpriteMaterial({ map: texClarao, blending: T3.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false })); s.visible = false; scene.add(s); claroes.push({ s, t: 1, dur: 0.08 }); }
const luzes = [];
for (let i = 0; i < 4; i++) { const l = new T3.PointLight(0xffb060, 0, 9, 2); scene.add(l); luzes.push({ l, t: 1, dur: 0.1, max: 0 }); }
function piscar(x, y, z, int, dur, dist = 9, c = 0xffb060) { const L = luzes.reduce((a, b) => (a.t / a.dur > b.t / b.dur ? a : b)); L.l.position.set(x, y, z); L.l.color.setHex(c); L.l.distance = dist; L.max = int; L.t = 0; L.dur = dur; }
const bolas = [];
for (let i = 0; i < 4; i++) { const m = new T3.Mesh(new T3.SphereGeometry(1, 20, 14), new T3.MeshBasicMaterial({ color: 0xffa040, transparent: true, blending: T3.AdditiveBlending, depthWrite: false, toneMapped: false })); m.visible = false; scene.add(m); bolas.push({ m, t: 1, dur: 0.5, r: 1 }); }
const texMancha = new T3.CanvasTexture(tela2d(128, 128, (g) => { for (let i = 0; i < 9; i++) { const x = 64 + (Math.random() - 0.5) * 50, y = 64 + (Math.random() - 0.5) * 50, r = 14 + Math.random() * 30; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(0.7, 'rgba(255,255,255,.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); } }));
const decs = [];
for (let i = 0; i < 50; i++) { const m = new T3.Mesh(new T3.CircleGeometry(1, 20), new T3.MeshStandardMaterial({ map: texMancha, color: 0x000000, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, roughness: 0.4 })); m.rotation.x = -Math.PI / 2; m.visible = false; scene.add(m); decs.push({ m, t: 0, dur: 1, op: 1 }); }
let decI = 0;
function decalque(x, z, r, c, dur, op = 0.85) { const d = decs[decI++ % decs.length]; d.m.position.set(x, 0.012 + (decI % 10) * 0.0008, z); d.m.scale.setScalar(r); d.m.rotation.z = Math.random() * 6; d.m.material.color.setHex(c); d.m.material.opacity = op; d.op = op; d.m.visible = true; d.t = 0; d.dur = dur; }
G3.tremer = k => { tremor = Math.max(tremor, k); };
// até onde a bala vai (mesma regra do servidor)
function alcanceBala(x, y, z, dx, dy, dz, max, quem) {
  const sl = J.mapa.solid;
  // física 3D: o cenário (chão, parede, laje, degrau, tronco, saco) é um raio só, igual ao do servidor
  if (J.fis) { const h = J.fis.raio(x, y, z, dx, dy, dz, max); if (h) max = Math.max(1, h.d); }
  for (let d = 10; d < max; d += 10) {
    if (J.fis) { // só gente e carro no caminho
      const bx = x + dx * d, by = y + dy * d, bzA = z + dz * d, bz = bzA - S.alturaEm(J.mapa, bx, by);
      for (const p of listaAtual) { if (!p.vivo || p.id === quem || p.carro) continue; if ((p.x - bx) ** 2 + (p.y - by) ** 2 < 289 && bzA - S.alturaEm(J.mapa, p.x, p.y) - p.z > -2 && bzA - S.alturaEm(J.mapa, p.x, p.y) - p.z < S.alturaCorpo(p.fl & 1) + 4) return d; }
      for (const v of carrosAtual) { if (v.morto || bz > 52) continue; const ex = bx - v.x, ey = by - v.y, ca = Math.cos(v.ang), sa = Math.sin(v.ang); if (Math.abs(ex * ca + ey * sa) < 72 && Math.abs(-ex * sa + ey * ca) < 33) { const q = listaAtual.find(pp => pp.id === quem); if (!q || q.carro !== v.id) return d; } }
      continue;
    }
    const bx = x + dx * d, by = y + dy * d, bzA = z + dz * d, bz = bzA - S.alturaEm(J.mapa, bx, by);
    if (bz < 0) return d;
    const tx = Math.floor(bx / 40), ty = Math.floor(by / 40); if (tx < 0 || ty < 0 || tx >= S.W || ty >= S.H) return d;
    const s = sl[ty * S.W + tx], an = J.mapa.andar ? J.mapa.andar[ty * S.W + tx] : 0, al = an === 4 ? 2 : 1;
    if ((an === 1 || an === 3 || an === 6) && Math.abs(bz - S.LAJE) < Math.abs(dz) * 10 + 2) return d; // laje do sobrado/terraço
    if (an === 3 && !s && bz > S.LAJE) return d;
    const zj = al === 2 && bz >= S.LAJE ? bz - S.LAJE : bz;
    if (s && s !== 7 && s !== 8 && bz < 150 * al) { if (s === 6 && bz < 110 && (bx - tx * 40 - 20) ** 2 + (by - ty * 40 - 20) ** 2 < (S.TRONCO + 2) ** 2 || s === 1 && bz < S.ALT[1] * al || (s === 2 || s === 3) && bz < 83 || s === 4 && bz < 30 || s === 5 && (zj < S.JANELA[0] || zj > S.JANELA[1]) && bz < S.ALT[5] * al) return d; }
    for (const p of listaAtual) { if (!p.vivo || p.id === quem || p.carro) continue; if ((p.x - bx) ** 2 + (p.y - by) ** 2 < 289 && bzA - S.alturaEm(J.mapa, p.x, p.y) - p.z > -2 && bzA - S.alturaEm(J.mapa, p.x, p.y) - p.z < S.alturaCorpo(p.fl & 1) + 4) return d; }
    for (const v of carrosAtual) { if (v.morto || bz > 52) continue; const ex = bx - v.x, ey = by - v.y, ca = Math.cos(v.ang), sa = Math.sin(v.ang); if (Math.abs(ex * ca + ey * sa) < 72 && Math.abs(-ex * sa + ey * ca) < 33) { const q = listaAtual.find(pp => pp.id === quem); if (!q || q.carro !== v.id) return d; } }
  }
  return max;
}
const vTmp = new T3.Vector3();
function pontaDaArma(id) {
  if (id === J.meuId && modoCam === '1p' && vm && vm.item && !meuCarro) { vm.item.updateMatrixWorld(); return vm.item.localToWorld(vTmp.set(0, 0.05, vm.item.userData.ponta)).clone(); }
  const b = bonecos.get(id);
  if (b && b.item) { b.raiz.updateMatrixWorld(true); return b.item.localToWorld(vTmp.set(0, 0.05, b.item.userData.ponta)).clone(); }
  return null;
}
G3.fx = function (f, me) {
  if (!W3.pronto() || document.hidden) return;
  switch (f.k) {
    case 'tiro': {
      const a = S.ARMAS[f.w] || S.ARMAS.pistola, pf = S.perfilRecoil(a, f.w), b = bonecos.get(f.id);
      if (b) { b.ultTiro = performance.now() / 1000; M3.disparou(b, a, f.w); }
      const ehEu = f.id === J.meuId;
      const ponta = pontaDaArma(f.id) || new T3.Vector3(px(f.x), px(f.z), px(f.y));
      const c = claroes.find(q => q.t >= q.dur) || claroes[0]; c.s.position.copy(ponta); c.t = 0; c.dur = a.cat === 'sniper' ? 0.1 : a.cat === 'doze' ? 0.09 : 0.055; c.s.visible = true;
      c.s0 = (a.cat === 'doze' || a.cat === 'sniper') ? 1.15 : 0.62; c.s.scale.setScalar(c.s0); c.s.material.rotation = Math.random() * 6; c.s.material.opacity = 1;
      piscar(ponta.x, ponta.y, ponta.z, (a.cat === 'doze' || a.cat === 'sniper') ? 42 : 18, 0.07);
      emitir(pNo, 2, ponta.x, ponta.y, ponta.z, { vel: 0.45, dur: 0.45, s0: 0.06, s1: 0.22, c: C.fumacaClara, a: 0.22, sobe: 0.25 });
      emitir(pAd, a.cat === 'doze' ? 5 : 2, ponta.x, ponta.y, ponta.z, { vel: 3.5, dur: 0.18, s0: 0.035, s1: 0.01, c: C.faisca, grav: 6, cone: 0.9 });
      const est = estiloTraco(a.cat);
      for (let i = 0; i < a.balas; i++) {
        const yw = f.a + (Math.random() - 0.5) * 2 * a.disp * (a.balas > 1 ? 1 : 0.3), pt = f.p + (Math.random() - 0.5) * a.disp * (a.balas > 1 ? 1 : 0.3), cp = Math.cos(pt);
        const dx = cp * Math.cos(yw), dy = cp * Math.sin(yw), dz = Math.sin(pt);
        const max = alcanceBala(f.x, f.y, f.z, dx, dy, dz, a.alc, f.id);
        const ox = f.x, oy = f.y, oz = f.z;
        const fimx = px(ox + dx * max), fimy = px(oz + dz * max), fimz = px(oy + dy * max);
        const L = Math.hypot(fimx - ponta.x, fimy - ponta.y, fimz - ponta.z);
        if (tracos.length < MAX_TR && L > 0.5) tracos.push({ x: ponta.x, y: ponta.y, z: ponta.z, dx: (fimx - ponta.x) / L, dy: (fimy - ponta.y) / L, dz: (fimz - ponta.z) / L, d: 0, max: L, v: est.v * (0.92 + Math.random() * 0.12), len: est.len, lar: est.lar * (a.balas > 1 ? 0.85 : 1), glow: est.glow, cor: est.cor, gcor: est.gcor });
      }
      if (!ehEu && me && f.id !== J.meuId) {
        const atirador = listaAtual.find(q => q.id === f.id);
        if (atirador && atirador.team !== me[9]) { const ex = J.meuPos.x - f.x, ey = J.meuPos.y - f.y, t = ex * Math.cos(f.a) + ey * Math.sin(f.a); if (t > 60) { const d = Math.abs(-ex * Math.sin(f.a) + ey * Math.cos(f.a)); if (d < 70) AU.som('zumbido', 1 - d / 90); } }
      }
      if (ehEu) {
        // Padrão FPS: miraSobe/miraLado em radianos (NÃO amarrado ao coice pequeno das autos).
        // Índice de spray: tiros iniciais sobem; após ~4–6 cresce a lateral (CS/CoD/BF).
        const agoraR = performance.now() / 1000;
        const resetS = pf.sprayReset || 0.3;
        if (!G3.sprayT || agoraR - G3.sprayT > resetS) G3.sprayN = 0;
        G3.sprayT = agoraR; G3.sprayN = (G3.sprayN || 0) + 1;
        const n = G3.sprayN;
        const escC = (S.RECOIL_ESCALA && S.RECOIL_ESCALA.cam) || 1;
        const escV = (S.RECOIL_ESCALA && S.RECOIL_ESCALA.vm) || 0.55;
        const fat = (mirando ? (pf.fatorMira || 0.7) : 1) * (pred && pred.agach ? (pf.fatorAgachado || 0.8) : 1);
        const vRamp = 1 + Math.min(0.65, (n - 1) * (pf.spraySobe || 0.03));
        const hRamp = n <= 3 ? 0.3 : Math.min(1.5, 0.3 + (n - 3) * (pf.sprayLado || 0.03));
        const sobe = (pf.miraSobe || 0.015) * fat * escC * vRamp * (0.92 + Math.random() * 0.16);
        const lado = (pf.miraLado || 0.006) * fat * escC * hRamp;
        const zig = (n % 8 < 4) ? 1 : -1;
        pitch -= sobe;
        yaw += zig * lado * 0.4 + (Math.random() - 0.5) * lado * 0.7;
        // punch visual (câmera/VM) continua no coice — separado da subida da mira
        const k = a.coice * fat * (pf.camPunch || 1) * escC;
        recuo += k * 0.9;
        if (J.cfg.tremor) tremor = Math.max(tremor, (pf.tremorCam || 0.08) * 0.7);
        if (vm) {
          vm.kickPerfil = pf;
          vm.recuo = Math.min(1.1, (vm.recuo || 0) + a.coice * (pf.vmPunch || 10) * escV);
          vm.recuoV = (vm.recuoV || 0) + a.coice * (pf.vmKickV || 26) * escV;
          vm.swayY = (vm.swayY || 0) - sobe * 0.35;
          if ((pf.tremorRajada || 0) > 0.35) {
            vm.swayX = (vm.swayX || 0) + (Math.random() - 0.5) * 0.028 * pf.tremorRajada;
            vm.swayY = (vm.swayY || 0) + (Math.random() - 0.5) * 0.014 * pf.tremorRajada;
          }
          if (vm.item && M3.impulsarArma) M3.impulsarArma(vm.item, pf, (0.55 + a.coice * 4) * ((S.RECOIL_ESCALA && S.RECOIL_ESCALA.arma) || 0.5));
        }
        abertura = Math.min(28, abertura + a.coice * (pf.abertura || 100) * 0.75 + sobe * 18);
        emitir(pAd, 1, ponta.x, ponta.y, ponta.z, { vel: 2.5, dur: 0.7, s0: 0.03, c: C.cartucho, grav: 9, cone: 0.6, dx: Math.sin(yaw) * -1.5, dz: Math.cos(yaw) * 1.5 });
      }
      break;
    }
    case 'faisca': emitir(pAd, 6, px(f.x), px(f.z || 40), px(f.y), { vel: 5, dur: 0.25, s0: 0.06, s1: 0.02, c: C.faisca, grav: 9 }); emitir(pNo, 2, px(f.x), px(f.z || 40), px(f.y), { vel: 0.6, dur: 0.8, s0: 0.2, s1: 0.5, c: C.poeira, a: 0.35, sobe: 0.4 }); if (!f.z) decalque(px(f.x), px(f.y), 0.08, 0x111111, 15, 0.6); break;
    case 'vidro': emitir(pAd, 10, px(f.x), px(f.z), px(f.y), { vel: 3, dur: 0.6, s0: 0.04, c: C.vidro, grav: 9, a: 0.8 }); break;
    case 'hit': emitir(pNo, f.hs ? 16 : 9, px(f.x), px(f.z), px(f.y), { vel: 2.6, dur: 0.5, s0: 0.09, s1: 0.05, c: C.sangue, grav: 9, a: 0.9 }); if (Math.random() < 0.35) decalque(px(f.x) + (Math.random() - 0.5), px(f.y) + (Math.random() - 0.5), 0.25 + Math.random() * 0.2, 0x4a0606, 20); break;
    case 'kill': case 'caiu': decalque(px(f.x), px(f.y), 0.8, 0x3d0404, 30, 0.9); break;
    case 'splash': emitir(pNo, f.grande ? 60 : 30, px(f.x), 0.2, px(f.y), { vel: f.grande ? 5 : 3, dur: 0.9, s0: 0.12, s1: 0.04, c: C.vidro, grav: 9, a: 0.8, sobe: 3 }); break;
    case 'levantou': emitir(pAd, 16, px(f.x), 1, px(f.y), { vel: 2, dur: 0.6, s0: 0.06, c: C.verde, sobe: 1.5 }); break;
    case 'boom': {
      const x = px(f.x), z = px(f.y), r = (f.grande ? 170 : 140) * ESC;
      const b = bolas.find(q => q.t >= q.dur) || bolas[0]; b.m.position.set(x, 0.6, z); b.t = 0; b.dur = f.grande ? 0.7 : 0.5; b.r = r * 0.7; b.m.visible = true;
      piscar(x, 2, z, 220, 0.6, 30, 0xff9040);
      emitir(pAd, 50, x, 0.8, z, { vel: 9, dur: 0.6, s0: 0.9, s1: 0.2, c: C.fogo, arrasto: 0.05, sobe: 1 });
      emitir(pNo, 40, x, 1, z, { vel: 3, dur: 2.6, s0: 1.2, s1: 3.2, c: C.fumaca, a: 0.55, sobe: 2, arrasto: 0.3 });
      emitir(pNo, 30, x, 0.5, z, { vel: 8, dur: 1.2, s0: 0.08, c: C.entulho, grav: 12, cone: 1.2 });
      decalque(x, z, r * 0.6, 0x0a0a0a, 40, 0.8);
      tremor = Math.max(tremor, Math.max(0, 1.4 - Math.hypot(camera.position.x - x, camera.position.z - z) / 25));
      if (Math.hypot(f.x - J.meuPos.x, f.y - J.meuPos.y) * ESC < 7) J.som('zumbidoLongo', 1); break;
    }
    case 'quebra': emitir(pNo, 26, px(f.x), 1.2, px(f.y), { vel: 5, dur: 1, s0: 0.12, c: C.entulho, grav: 12 }); emitir(pNo, 10, px(f.x), 1, px(f.y), { vel: 1.2, dur: 1.8, s0: 0.6, s1: 1.8, c: C.fumacaClara, a: 0.45, sobe: 0.6 }); break;
    case 'dep': emitir(pAd, 30, px(f.x), 1.2, px(f.y), { vel: 3, dur: 0.9, s0: 0.12, s1: 0.04, c: C.ouro, grav: 6, sobe: 3 }); break;
    case 'moeda': emitir(pAd, 12, px(f.x), 0.5, px(f.y), { vel: 1.5, dur: 0.6, s0: 0.1, s1: 0.03, c: C.ouro, sobe: 2 }); break;
    case 'batida': emitir(pAd, 14, px(f.x), 0.6, px(f.y), { vel: 5, dur: 0.35, s0: 0.05, c: C.faisca, grav: 9 }); emitir(pNo, 6, px(f.x), 0.5, px(f.y), { vel: 1, dur: 1.2, s0: 0.4, s1: 1.1, c: C.poeira, a: 0.4, sobe: 0.5 }); if (f.f > 250) G3.tremer(Math.min(0.8, f.f / 900)); break;
    case 'reparo': emitir(pAd, 16, px(f.x), 1, px(f.y), { vel: 2, dur: 0.6, s0: 0.06, c: C.verde, sobe: 1.5 }); break;
    case 'tiroT': {
      const tq = torretas3d.get(f.id), cfg = f.m ? S.TORRETA.manual : S.TORRETA.auto;
      let ponta = null; if (tq) { tq.inclina.updateMatrixWorld(true); ponta = tq.inclina.localToWorld(vTmp.copy(tq.ponta)).clone(); tq.recuo = 1; }
      if (!ponta) ponta = new T3.Vector3(px(f.x), px(f.z), px(f.y));
      const c = claroes.find(q => q.t >= q.dur) || claroes[0]; c.s.position.copy(ponta); c.t = 0; c.dur = 0.06; c.s.visible = true; c.s0 = 0.55; c.s.scale.setScalar(c.s0); c.s.material.rotation = Math.random() * 6; c.s.material.opacity = 1;
      piscar(ponta.x, ponta.y, ponta.z, 10, 0.05);
      const cp = Math.cos(f.p), dx = cp * Math.cos(f.a), dy = cp * Math.sin(f.a), dz = Math.sin(f.p);
      const max = alcanceBala(f.x, f.y, f.z, dx, dy, dz, cfg.alcance, -1);
      const fimx = px(f.x + dx * max), fimy = px(f.z + dz * max), fimz = px(f.y + dy * max), L = Math.hypot(fimx - ponta.x, fimy - ponta.y, fimz - ponta.z);
      if (tracos.length < MAX_TR && L > 0.5) {
        const est = estiloTraco('smg');
        tracos.push({ x: ponta.x, y: ponta.y, z: ponta.z, dx: (fimx - ponta.x) / L, dy: (fimy - ponta.y) / L, dz: (fimz - ponta.z) / L, d: 0, max: L, v: est.v, len: est.len, lar: est.lar, glow: est.glow, cor: est.cor, gcor: est.gcor });
      }
      if (J.eu && J.eu.torre === f.id) { recuo += 0.006; if (J.cfg.tremor) tremor = Math.max(tremor, 0.08); }
      break;
    }
    case 'torretaMonta': emitir(pNo, 10, px(f.x), J.altM(f.x, f.y) + px(f.z || 0) + 0.1, px(f.y), { vel: 1, dur: 0.9, s0: 0.15, s1: 0.5, c: C.poeira, a: 0.4, sobe: 0.5 }); emitir(pAd, 8, px(f.x), J.altM(f.x, f.y) + px(f.z || 0) + 1.3, px(f.y), { vel: 1.5, dur: 0.5, s0: 0.05, c: C.verde, sobe: 1 }); break;
    case 'torretaFim': {
      const x = px(f.x), y = px(f.z || 40), z = px(f.y);
      if (f.boom) { emitir(pAd, 26, x, y, z, { vel: 6, dur: 0.5, s0: 0.5, s1: 0.1, c: C.fogo, sobe: 1 }); emitir(pAd, 22, x, y, z, { vel: 7, dur: 0.4, s0: 0.06, c: C.faisca, grav: 9 }); emitir(pNo, 18, x, y, z, { vel: 1.5, dur: 2, s0: 0.5, s1: 1.6, c: C.fumaca, a: 0.5, sobe: 1.4 }); piscar(x, y, z, 80, 0.3, 14, 0xff9040); }
      else emitir(pNo, 8, x, y, z, { vel: 0.8, dur: 1, s0: 0.15, s1: 0.5, c: C.fumacaClara, a: 0.35, sobe: 0.6 });
      break;
    }
    case 'quique': J.som(f.s ? 'quiqueParede' : 'quique', Math.max(0.1, 1 - Math.hypot(f.x - J.meuPos.x, f.y - J.meuPos.y) / 900)); break;
    case 'choque': emitir(pAd, 26, px(f.x), 0.3, px(f.y), { vel: 3, dur: 0.4, s0: 0.05, c: C.vidro, grav: 4, sobe: 2 }); J.som('choque', Math.max(0.15, 1 - Math.hypot(f.x - J.meuPos.x, f.y - J.meuPos.y) / 700)); break;
  }
};

// ---------------- início ----------------
G3.iniciar = function () {
  const car = $('#carregando');
  const entrar = () => { car.style.display = 'none'; W3.aplicarPreset(J.horario); G3.travar(); };
  if (!W3.pronto()) {
    if (W3.avisoCarga) W3.avisoCarga('Montando a cidade…', W3.progresso || 0.02); else car.style.display = 'flex';
    W3.construir().then(entrar)
      .catch(e => { console.error('Falha ao montar a cidade', e); const t = $('#cargaTitulo'), s = $('#cargaTxt'); if (t) t.textContent = 'Erro ao montar o mapa'; if (s) s.textContent = 'Recarregue a página (F5). O detalhe está no console.'; });
  } else entrar();
  pred = null; predCarro = null; J.obra = false; G3.correLigado = false;
  for (const b of bonecos.values()) scene.remove(b.raiz); bonecos.clear();
  for (const c of carros3d.values()) scene.remove(c.raiz); carros3d.clear();
  W3.limparConstruidos && W3.pronto() && W3.limparConstruidos();
};

// ---------------- laço principal ----------------
let ultT = performance.now(), tempoJogo = 0, fpsA = 0, fpsN = 0, proxQuadro = 0;
const v3 = new T3.Vector3(), lookV = new T3.Vector3(), ladoV = new T3.Vector3(), focoV = new T3.Vector3();
function projetar(x, y, z) { v3.set(x, y, z).project(camera); if (v3.z > 1) return null; return { x: (v3.x + 1) / 2 * sobre.width, y: (1 - v3.y) / 2 * sobre.height }; }
function visivel(x0, y0, x1, y1) {
  // fumaça no meio: não enxerga (e a mira não gruda)
  const Fu = J.ultimo && J.ultimo.Fu; if (Fu) for (const f of Fu) { const dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy || 1, k = Math.max(0, Math.min(1, ((f[0] - x0) * dx + (f[1] - y0) * dy) / L2)); if (Math.hypot(x0 + dx * k - f[0], y0 + dy * k - f[1]) < S.FUMACA.raio * 0.8) return false; }
  const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / 16), sl = J.mapa.solid; for (let i = 1; i < n; i++) { const x = x0 + (x1 - x0) * i / n, y = y0 + (y1 - y0) * i / n, s = sl[Math.floor(y / 40) * S.W + Math.floor(x / 40)]; if (s && s !== 4 && s !== 5 && s !== 7 && s !== 8) return false; } return true; }
requestAnimationFrame(laco);
function laco(agora) {
  requestAnimationFrame(laco);
  // limite de FPS com ritmo fixo: o próximo quadro é marcado no relógio (sem acumular atraso), então os quadros
  // saem certinhos em vez de irregulares
  const lim = J.cfg.limiteFps || 0;
  if (lim) { const passo = 1000 / lim; if (agora < proxQuadro - 0.5) return; proxQuadro = Math.max(proxQuadro + passo, agora - passo); }
  const dt = Math.min(0.05, (agora - ultT) / 1000); ultT = agora;
  const ativo = J.tela === 'jogo' && J.ultimo && W3.pronto();
  renderer.domElement.style.visibility = ativo ? 'visible' : 'hidden'; sobre.style.visibility = ativo ? 'visible' : 'hidden';
  if (!ativo) { AU.limparMotores(); return; }
  const Sn = J.ultimo, tempo = agora / 1000;
  const me = Sn.P.find(p => p[0] === J.meuId); if (!me) return;
  const meuTime = me[9], vivo = !!me[8], estado = (J.eu && J.eu.est) || '';
  {
    const novo = (J.eu && J.eu.torre) || 0, tu = novo && Sn.Tu ? Sn.Tu.find(o => o[0] === novo) : null;
    if (novo && !ctlTorre && tu) { yawCorpo = yaw; pitchCorpo = pitch; yaw = tu[5]; pitch = -tu[6]; } // entrou: a câmera começa olhando para onde a torreta olha
    if (!novo && ctlTorre) { yaw = yawCorpo; pitch = pitchCorpo; } // saiu: volta a olhar de onde estava
    ctlTorre = tu ? novo : 0;
  }
  J.mapa.prep = Sn.prep > 0;
  if (!vm) { vm = M3.criarViewmodel(meuTime); vmScene.add(vm.g); }
  // aplica o mouse com suavização (0 = cru, 1 = bem macio)
  { const s = J.cfg.suavizar ?? 0.15, taxa = s <= 0.01 ? 1 : 1 - Math.exp(-dt * (90 - 80 * s)); /* igual em qualquer FPS */ const ax = pendX * taxa, ay = pendY * taxa; yaw += ax; pitch = Math.max(-1.2, Math.min(1.3, pitch + ay)); pendX -= ax; pendY -= ay; }
  const inp = entradas();
  // carros
  carrosAtual = J.carrosInterp();
  if (J.fis) for (const v of carrosAtual) if (!(predCarro && predCarro.id === v.id)) J.fis.posCarro({ id: v.id, x: v.x, y: v.y, ang: v.ang, z: v.z || 0, morto: v.morto });
  meuCarro = me[15] ? carrosAtual.find(v => v.id === me[15]) : null;
  const souMotorista = meuCarro && J.eu && J.eu.assento === 0;
  if (souMotorista) {
    const sv = Sn.V.find(v => v[0] === meuCarro.id);
    if (!predCarro || predCarro.id !== meuCarro.id) predCarro = { id: meuCarro.id, x: sv[1], y: sv[2], ang: sv[3], vx: 0, vy: 0, w: 0, z: sv[18] || 0, vz: sv[19] || 0, chao: (sv[18] || 0) <= 1, tipo: sv[6], motTeam: meuTime };
    let rest = dt; while (rest > 1e-4) { const h = Math.min(rest, 1 / 60), ic = { acel: meuCarro.gas > 0 ? inp.ca : 0, vira: inp.cv, freio: inp.cf }; if (J.fis) J.fis.passoCarro(predCarro, ic, h); else S.passoCarro(J.mapa, predCarro, ic, h); rest -= h; }
    const ex = sv[1] - predCarro.x, ey = sv[2] - predCarro.y;
    if (Math.hypot(ex, ey) > 160) { predCarro.x = sv[1]; predCarro.y = sv[2]; predCarro.ang = sv[3]; predCarro.z = sv[18] || 0; predCarro.vz = sv[19] || 0; predCarro.chao = (sv[18] || 0) <= 1; }
    else { const k = Math.min(1, dt * 3); predCarro.x += ex * k; predCarro.y += ey * k; let da = sv[3] - predCarro.ang; while (da > Math.PI) da -= Math.PI * 2; while (da < -Math.PI) da += Math.PI * 2; predCarro.ang += da * k; if (sv[18] != null) predCarro.z += ((sv[18] || 0) - (predCarro.z || 0)) * k; }
    Object.assign(meuCarro, { x: predCarro.x, y: predCarro.y, ang: predCarro.ang, vf: predCarro.vf, z: predCarro.z || 0, vz: predCarro.vz || 0, chao: predCarro.chao !== false, vira: inp.cv, freando: inp.cf || inp.ca < 0 && predCarro.vf > 30 });
    if (inp.cf && Math.abs(predCarro.vf || 0) > 250 && performance.now() > (G3.derrapa || 0)) { G3.derrapa = performance.now() + 330; AU.som('derrapa', 0.9); }
  } else { predCarro = null; }
  if (souMotorista && meuCarro.gas <= 0 && inp.ca && performance.now() > (G3.engasgo || 0)) { G3.engasgo = performance.now() + 900; AU.som('engasga', 1); }
  for (const v of carrosAtual) if (!v.morto && v.mot) AU.motor(v.id, v.gas > 0, v.x, v.y, v.vf || 0, meuCarro && v.id === meuCarro.id && souMotorista ? inp.ca : Math.min(1, Math.abs(v.vf || 0) / 400), meuCarro && v.id === meuCarro.id);
  AU.limparMotores();
  // previsão do seu boneco
  if (!meuCarro && vivo && !estado) {
    if (!pred || Math.hypot(me[1] - pred.x, me[2] - pred.y) > 100 || ultimoInicio !== J.snaps[0]) {
      if (!pred || Math.hypot(me[1] - pred.x, me[2] - pred.y) > 100) { pred = { id: 'eu', x: me[1], y: me[2], z: me[3], vx: 0, vy: 0, vz: 0, chao: true, est: 100, team: meuTime, agach: false }; }
      ultimoInicio = J.snaps[0];
    }
    pred.mult = S.mult(me[13], me[10], !!(me[14] & 16), J.eu && J.eu.acao && J.eu.acao !== 'roubo' && me[12] >= 0, !!(J.eu && J.eu.adr > 0), !!(S.ARMAS[me[11]] && S.ARMAS[me[11]].pesada)) * (me[14] & 2048 ? 0.8 : 1) * (me[14] & 4096 ? S.VEL.escolta : 1) * (inp.f && !inp.corre && S.ARMAS[me[11]] ? S.VEL.atirando : 1) * (J.eu && J.eu.lento ? S.ARMADILHA.fator : 1);
    pred.est = J.eu && J.eu.sta != null ? J.eu.sta : 100;
    const noChaoAntes = pred.chao;
    // mesma física do servidor: Rapier (3D) quando a sala usa, senão a antiga
    if (J.fis) J.fis.atualizar(); pred.team = meuTime;
    let rest = dt, pouso = 0; while (rest > 1e-4) { const h = Math.min(rest, 1 / 60); pouso = Math.max(pouso, J.fis ? J.fis.passoJogador(pred, inp, h) : S.passoJogador(J.mapa, pred, inp, h)); rest -= h; }
    if (noChaoAntes && !pred.chao && pred.vz > 0) J.som('pulo', 1);
    if (pouso > 90) {
      J.som('pouso', Math.min(1.2, pouso / 230)); if (vm) vm.pouso = 1;
      const euB = bonecos.get(J.meuId); if (euB && euB.real) { euB.squash = Math.min(1, 0.6 + pouso / 400); euB.landPeso = 1; if (euB.acts && euB.acts.land) { euB.acts.land.reset().play(); euB.acts.land.peso = 1; } }
    }
    if (pred.correndo && pred.est < 30 && performance.now() > respiraEm) { respiraEm = performance.now() + 650; J.som('respira', 1); }
    // onde o servidor vai estar quando receber o que você já fez: posição do pacote + velocidade x (ping de ida e volta +
    // idade do pacote). Com 0,09 s fixo, quem jogava pelo link (ping 120–250 ms) era puxado para trás andando.
    const idade = J.ultimo && J.ultimo.rt ? (performance.now() - J.ultimo.rt) : 0;
    const lead = Math.max(0.05, Math.min(0.4, ((J.eu && J.eu.ping) || 60) / 1000 + idade / 1000 + 0.017));
    const ax = me[1] + pred.vx * lead, ay = me[2] + pred.vy * lead, err = Math.hypot(ax - pred.x, ay - pred.y);
    if (err > 22) { const k = Math.min(1, dt * ((inp.mx || inp.my) ? 1.6 : 5)); pred.x += (ax - pred.x) * k; pred.y += (ay - pred.y) * k; }
    if (pred.chao && me[3] > 2) pred.z = me[3];
  } else if (!vivo || estado) pred = null;
  if (meuCarro) { pred = null; J.meuPos = { x: meuCarro.x, y: meuCarro.y }; }
  else J.meuPos = pred ? { x: pred.x, y: pred.y } : { x: me[1], y: me[2] };
  const mx = J.meuPos.x, my = J.meuPos.y;
  // jogadores
  listaAtual = J.interpolados();
  for (const p of listaAtual) {
    // local: corpo/braço usam o olhar da câmera DESTE quadro (não o angMira atrasado do frame anterior)
    if (p.id === J.meuId) { if (pred) { p.x = pred.x; p.y = pred.y; p.z = pred.z; p.vpx = pred.vx; p.vpy = pred.vy; p.fl = (p.fl & ~1) | (pred.agach ? 1 : 0) | (inp.ads ? 4 : 0) | (pred.correndo ? 2 : 0) | (pred.chao ? 32 : 0); } p.ang = yaw; p.pitch = -(pitch - recuo); p.item = itemNaMao(); J.euAgora = p; }
    if (p.carro) { const v = carrosAtual.find(c => c.id === p.carro); if (v) { const k = v.mot === p.id ? 0 : listaAtual.filter(q => q.carro === v.id && q.id !== v.mot).findIndex(q => q.id === p.id) + 1; const [ox, oy] = S.ASSENTOS[k] || [0, 0], ca = Math.cos(v.ang), sa = Math.sin(v.ang); p.x = v.x + ca * ox - sa * oy; p.y = v.y + sa * ox + ca * oy; p.z = v.z || 0; p.motorista = v.mot === p.id; if (p.id !== J.meuId || v.mot === p.id) p.ang = v.ang; } }
    // inimigo só conta como visto com linha de visão — dinheiro na mão não marca no mapa
    p.visto = p.team === meuTime || (Math.hypot(p.x - mx, p.y - my) < 1500 && visivel(mx, my, p.x, p.y));
  }
  const sniperAds = !!(inp.ads && vivo && !estado && (S.ARMAS[itemNaMao()] || {}).cat === 'sniper' && !souMotorista);
  const vistos = new Set();
  for (const p of listaAtual) {
    vistos.add(p.id);
    let b = bonecos.get(p.id);
    const vis = (J.nomes.get(p.id) || {}).visual, chaveV = vis ? JSON.stringify(Object.assign(S.visualPadrao(), vis)) : '';
    if (b && (b.cls !== p.cls || b.team !== p.team || b.real !== M3.real || (chaveV && b.lookKey !== chaveV))) { scene.remove(b.raiz); b = null; }
    if (!b) { b = M3.criarBoneco(p.id, p.team, p.cls, vis); scene.add(b.raiz); bonecos.set(p.id, b); }
    if (!p.vivo && b.queda >= 1) b.morto = (b.morto || 0) + dt; else b.morto = 0;
    b.raiz.visible = b.morto < 5 && !(p.id === J.meuId && !meuCarro && vivo && !ctlTorre && (modoCam === '1p' || sniperAds));
    M3.animarBoneco(b, p, dt, tempo, p.id === J.meuId, p.carro ? (S.ASSENTO_ALT || 0.12) : 0);
    if (p.id !== J.meuId && p.vivo && !p.carro && (p.fl & 32) && !(p.fl & 1024)) {
      const vel = Math.hypot(b.vx, b.vz);
      if (vel > 0.6) { b.passoO = (b.passoO || 0) + vel * dt / ((p.fl & 2) ? 1.55 : vel > 3.6 ? 1.3 : 0.75); if (Math.floor(b.passoO) !== b.passoNo) { b.passoNo = Math.floor(b.passoO); AU.somEm('passo', p.x, p.y, 4, (p.fl & 1) ? 0.08 : (p.fl & 2) ? 0.65 : 0.4, AU.superficie(p.x, p.y)); } }
    }
    if (p.id !== J.meuId) { const fl = p.fl || 0; if ((fl & 8) && !(b.flAnt & 8)) AU.somEm('recarga', p.x, p.y, 45, 0.7, { dur: S.ARMAS[p.item] ? S.statsArma(p.item, 0).rec : 1.2, chave: 'p' + p.id }); else if (!(fl & 8) && (b.flAnt & 8)) AU.pararSom('p' + p.id); b.flAnt = fl; }
  }
  // preso no ombro do escolta (saco / fireman visual)
  for (const p of listaAtual) {
    if (!(p.fl & 1024) || p.carro || !p.vivo) { const bp = bonecos.get(p.id); if (bp) bp._noOmbro = false; continue; }
    const esc = listaAtual.find(q => (q.fl & 4096) && Math.hypot(q.x - p.x, q.y - p.y) < 220);
    const bp = bonecos.get(p.id), be = esc && bonecos.get(esc.id);
    if (!bp || !be) continue;
    const ang = esc.ang, lat = -0.22, atras = -0.05, alt = 1.38 + (be.sitSink || 0) * -0.2;
    bp.raiz.position.set(
      be.raiz.position.x + Math.cos(ang) * atras - Math.sin(ang) * lat,
      be.raiz.position.y + alt,
      be.raiz.position.z + Math.sin(ang) * atras + Math.cos(ang) * lat
    );
    bp.raiz.rotation.y = Math.PI / 2 - ang + 0.35;
    bp._noOmbro = true;
  }
  for (const [id, b] of bonecos) if (!vistos.has(id)) { scene.remove(b.raiz); bonecos.delete(id); }
  // carros 3D
  const noite = W3.noite() > 0.5;
  const vistosC = new Set();
  for (const v of carrosAtual) {
    vistosC.add(v.id);
    let c = carros3d.get(v.id);
    if (c && c.tipo !== v.tipo) { scene.remove(c.raiz); c = null; }
    // o modelo de verdade chega depois: troca o provisório quando terminar de carregar
    if (c && !c.real && M3.temCarroReal && M3.temCarroReal(v.tipo)) { scene.remove(c.raiz); carros3d.delete(v.id); c = null; }
    if (!c) { c = M3.criarCarro(v.tipo); c.real = !!(M3.temCarroReal && M3.temCarroReal(v.tipo)); scene.add(c.raiz); carros3d.set(v.id, c); c.raiz.traverse(o => { if (o.isMesh) { o.userData.carro = v.id; } }); }
    if (!c.temModelo && M3.criarCarro && c.rodas.length === 0 && performance.now() % 1000 < 20) { scene.remove(c.raiz); carros3d.delete(v.id); continue; }
    M3.animarCarro(c, v, dt, noite);
    if (v.morto && Math.random() < dt * 8) emitir(pNo, 1, px(v.x), 1.2, px(v.y), { vel: 0.5, dur: 2.5, s0: 0.6, s1: 2.4, c: C.fumaca, a: 0.5, sobe: 1.6 });
    else if (!v.morto && v.hp < v.max * 0.35 && Math.random() < dt * 5) emitir(pNo, 1, px(v.x + Math.cos(v.ang) * 50), 1.0, px(v.y + Math.sin(v.ang) * 50), { vel: 0.3, dur: 1.8, s0: 0.3, s1: 1.2, c: C.fumaca, a: 0.35, sobe: 1.2 });
  }
  for (const [id, c] of carros3d) if (!vistosC.has(id)) { scene.remove(c.raiz); carros3d.delete(id); }
  // motorista/passageiro colados no assento visual do carro (altura + inclinação do morro)
  for (const p of listaAtual) {
    const b = bonecos.get(p.id);
    if (!b) continue;
    if (!p.carro || !p.vivo) { b._bancoCarro = false; continue; }
    const v = carrosAtual.find(c => c.id === p.carro), c3 = carros3d.get(p.carro);
    if (!v || !c3 || v.morto) { b._bancoCarro = false; continue; }
    const k = v.mot === p.id ? 0 : listaAtual.filter(q => q.carro === v.id && q.id !== v.mot).findIndex(q => q.id === p.id) + 1;
    const [ox, oy] = S.ASSENTOS[k] || [0, 0], ca = Math.cos(v.ang), sa = Math.sin(v.ang);
    const wx = px(v.x + ca * ox - sa * oy), wz = px(v.y + sa * ox + ca * oy);
    const pitch = c3.corpo.rotation.x || 0, roll = c3.corpo.rotation.z || 0;
    // sink + base baixa: cabeça dentro da cabine (~1,3–1,4 m); táticos (Duck) afundam mais
    const sink = b.sitSink || (!b.real ? (b.sentado || 0) * 0.4 : 0);
    const seatH = (b.tatico ? 0.10 : b.real === false ? 0.22 : 0.02) - sink;
    const wy = c3.raiz.position.y + seatH + Math.sin(pitch) * (ox * S.ESC) - Math.sin(roll) * (oy * S.ESC);
    b.raiz.position.set(wx, wy, wz);
    b.raiz.rotation.y = Math.PI / 2 - v.ang;
    if (!b._noOmbro) { b.giro.rotation.x = pitch; b.giro.rotation.z = (b.lean || 0) + roll * 0.55; }
    b._bancoCarro = true;
  }
  // objetos
  atualizarCaixas(Sn.C, tempo); sinc(objetos.S, Sn.S, criarSaco); sinc(objetos.O, Sn.O, criarBolsa);
  for (const g of objetos.S.values()) g.children[0].position.y = 0.24 + Math.sin(tempo * 3 + g.position.x) * 0.03;
  while (c4s.length < Sn.K.length) c4s.push(criarC4());
  c4s.forEach((g, i) => { const k = Sn.K[i]; g.visible = !!k; if (k) { g.position.set(px(k[0]), J.altM(k[0], k[1]), px(k[1])); const on = Math.floor(tempo * (k[3] < 1.5 ? 16 : 6)) % 2 === 0; if (on && !g.userData.led.visible) AU.somEm('c4bip', k[0], k[1], 5, 0.8); g.userData.led.visible = on; } });
  while (gran.length < Sn.G.length) gran.push(criarGranada());
  atualizarNuvens(Sn.Fu, dt);
  gran.forEach((g, i) => { const k = Sn.G[i]; g.visible = !!k; if (k) { g.position.set(px(k[0]), px(k[2]) + 0.07, px(k[1])); g.rotation.x += dt * 8; } });
  atualizarArco(J.euAgora, tempo);
  atualizarTorretas3d(Sn, dt, tempo, meuTime, vivo && !estado && !meuCarro);
    atualizarHolograma(J.euAgora); atualizarLoot3d(tempo); ticPavio(); atualizarSensores3d(Sn.Sz || [], meuTime, tempo);
  if (Sn.F) { if (!forte3d) forte3d = criarForte(); const [x, y, , , dir] = Sn.F; forte3d.visible = true; forte3d.position.x = lerp(forte3d.position.x || px(x), px(x), Math.min(1, dt * 10)); forte3d.position.z = px(y); forte3d.rotation.y = dir > 0 ? 0 : Math.PI; forte3d.userData.giro.rotation.y += dt * 8; forte3d.userData.giro.material.emissiveIntensity = 1 + Math.sin(tempo * 10); }
  else if (forte3d) { forte3d.visible = false; forte3d.position.x = 0; }
  if (Sn.D) {
    if (!drop3d) drop3d = criarDrop();
    if (dropVisto !== Sn.D.join()) { dropVisto = Sn.D.join(); drop3d.userData.ini = tempo; }
    // descida de paraquedas: começa alto, vai freando perto do chão (ease-out), balança de leve e o
    // paraquedas murcha devagar depois do pouso (antes: 22 m em linha reta e sumia de uma vez)
    const DUR = 9, dt0 = tempo - drop3d.userData.ini, q = Math.min(1, dt0 / DUR), e = 1 - (1 - q) * (1 - q), alt = (1 - e) * 45;
    const bal = Math.sin(tempo * 1.3) * 0.55 * (1 - q), balZ = Math.cos(tempo * 1.05) * 0.35 * (1 - q);
    drop3d.visible = true; drop3d.position.set(px(Sn.D[0]), J.altM(Sn.D[0], Sn.D[1]), px(Sn.D[1]));
    const U = drop3d.userData; U.cx.position.set(bal, 0.5 + alt, balZ); U.fita.position.set(bal, 0.5 + alt, balZ); U.cx.rotation.z = -bal * 0.15; U.fita.rotation.z = -bal * 0.15;
    U.para.position.set(bal * 0.4, 4 + alt, balZ * 0.4); U.para.rotation.z = bal * 0.12;
    const murcha = q < 1 ? 0 : Math.min(1, (dt0 - DUR) / 0.9); U.para.visible = murcha < 1; U.para.scale.set(1 + murcha * 0.3, 1 - murcha * 0.9, 1 + murcha * 0.3); if (q >= 1) U.para.position.y = 4 - murcha * 3.2;
  } else if (drop3d) drop3d.visible = false;
  atualizarFarm3d(Sn, tempo);
  if (!anelBanco) anelBanco = criarAnelBanco();
  anelBanco.visible = !!Sn.bk; if (Sn.bk) anelBanco.material.opacity = 0.25 + 0.2 * Math.sin(tempo * 6);
  W3.sincronizarConstruidos(meuTime);
  // prepara os "programas" da placa de vídeo de tudo de uma vez (boneco, carros, efeitos), para não engasgar
  // na primeira vez que um carro ou um inimigo aparece na tela
  if (W3.cidadePronta && !G3.compilado) {
    G3.compilado = true;
    const tmp = [];
    try {
      for (const t of ['esportivo', 'sedan', 'suv', 'van', 'police']) { const c = M3.criarCarro(t); tmp.push(c.raiz); }
      const b = M3.criarBoneco(99999, 0, 'atirador', (J.perfil && J.perfil.visual) || undefined); if (b && b.raiz) tmp.push(b.raiz);
      // o que aparece na hora de um abate (bolsa de loot, saco de dinheiro) e granada/C4: antes o 1º abate
      // montava esses materiais na hora e a tela congelava um instante
      tmp.push(criarBolsa([0, 0, 0, 0]), criarSaco([0, 0, 0, 100]), criarGranada(), criarC4());
      for (const o of tmp) { o.position.copy(camera.position); scene.add(o); }
      const fim = () => { for (const o of tmp) scene.remove(o); };
      if (renderer.compileAsync) renderer.compileAsync(scene, camera).then(fim, fim); else { renderer.compile(scene, camera); fim(); }
    } catch (e) { for (const o of tmp) scene.remove(o); }
  }
  if (W3.cidadePronta && !W3.satelite && !G3.fotoFeita && tempoJogo > 1) { G3.fotoFeita = true; try { W3.fotoSatelite([...bonecos.values()].map(b => b.raiz).concat([fantasma, trMesh, trGlow])); } catch (e) { console.warn(e); } }
  W3.atualizarBandeiras(Sn.tr, tempo);
  // grade das celas (aberta durante um resgate)
  if (Sn.ce) for (const tm of [0, 1]) { const ab = !!Sn.ce[tm]; for (const i of S.CELAS[tm].grade) { const s = ab ? 0 : 8; if (J.mapa.solid[i] !== s) { J.mapa.solid[i] = s; if (J.fis) J.fis.mudou(i); } } W3.grade && W3.grade(tm, ab, dt); }

  // ---------------- câmera ----------------
  const id = itemNaMao(), arma = S.ARMAS[id];
  G3.atirando = !!(inp.f && vivo && !estado && !!arma);
  mirando = inp.ads && vivo && !estado && !!arma && !(souMotorista);
  const sniper = (S.ARMAS[id] || {}).cat === 'sniper';
  if (mirando !== ultMirando) ultMirando = mirando;
  // FOV: andando cfg → correndo +3 → ADS 62 → sniper 32
  const F0 = J.cfg.fov, fovAlvo = ctlTorre ? (mouse.dir ? F0 * 0.55 : F0) : mirando ? (sniper ? 32 : 62) : (meuCarro ? F0 + 2 : pred && pred.correndo ? F0 + 3 : F0);
  fov = lerp(fov, fovAlvo, Math.min(1, dt * 10)); if (Math.abs(camera.fov - fov) > 0.04) { camera.fov = fov; camera.updateProjectionMatrix(); }
  // punch visual (recuo) volta; a subida da mira (pitch) o jogador compensa — quase sem auto-retorno (padrão FPS)
  const volta = Math.min(recuo, dt * 0.9 * (mouse.esq ? 0.35 : 1)); recuo -= volta;
  if (!mouse.esq && !G3.atirando && !(G3.sprayT && performance.now() / 1000 - G3.sprayT < 0.2)) {
    if (recuo > 0.001) pitch = Math.max(-1.2, Math.min(1.3, pitch + volta * 0.12));
  }
  const pV = pitch - recuo;
  tremor = Math.max(0, tremor - dt * 2.5);
  const look = lookV.set(Math.cos(pV) * Math.cos(yaw), -Math.sin(pV), Math.cos(pV) * Math.sin(yaw));
  const lado = ladoV.set(-Math.sin(yaw), 0, Math.cos(yaw));
  let olho;
  const tuCtl = ctlTorre && Sn.Tu ? Sn.Tu.find(o => o[0] === ctlTorre) : null;
  if (tuCtl) {
    const zc = J.altM(tuCtl[1], tuCtl[2]) + px(tuCtl[3] + S.TORRETA.cano) + 0.3;
    camera.position.set(px(tuCtl[1]) + Math.cos(yaw) * 0.12, zc, px(tuCtl[2]) + Math.sin(yaw) * 0.12); olho = camera.position.clone();
  } else if (meuCarro) {
    const cx = px(meuCarro.x), cz = px(meuCarro.y);
    if (souMotorista && Math.abs(meuCarro.vf || 0) > 120 && !mouse.dir) { let alvoY = meuCarro.ang, d = alvoY - yaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; yaw += d * Math.min(1, dt * 1.6); }
    const piv = new T3.Vector3(cx, 1.7 + J.altM(meuCarro.x, meuCarro.y) + px(meuCarro.z || 0), cz);
    const des = piv.clone().addScaledVector(look, -(mirando ? 4.5 : 7.5)).add(new T3.Vector3(0, 0.9, 0));
    camera.position.copy(piv).lerp(des, livreAte(piv, des)); olho = piv;
  } else if (!vivo) {
    const piv = new T3.Vector3(px(me[1]), 0.8 + J.altM(me[1], me[2]), px(me[2])); yaw += dt * 0.25;
    const des = piv.clone().add(new T3.Vector3(-Math.cos(yaw) * 5, 3.5, -Math.sin(yaw) * 5)); camera.position.copy(des); look.copy(piv).sub(des).normalize(); olho = piv;
  } else {
    const agach = pred ? pred.agach : false, zz = pred ? px(pred.z) : 0;
    const altOlho = px(S.alturaOlho(agach, false)) + zz + J.altM(mx, my);
    // luneta: câmera no olho (esconde o corpo) — evita cabeça/ombro dentro do scope
    if ((modoCam === '1p') || (sniper && mirando)) {
      const vel = pred ? Math.hypot(pred.vx, pred.vy) : 0;
      if (modoCam === '1p') {
        vm.bob += vel * dt * 0.055 * (pred && pred.chao ? 1 : 0);
        const bobY = Math.sin(vm.bob * 2) * 0.025 * Math.min(1, vel / 175) * (mirando ? 0.25 : 1);
        camera.position.set(px(mx), altOlho + bobY - (vm.pouso || 0) * 0.08, px(my));
      } else camera.position.set(px(mx), altOlho, px(my));
      olho = camera.position.clone();
    } else {
      const piv = new T3.Vector3(px(mx), altOlho + 0.05, px(my));
      // dentro de casa a câmera chega mais perto e mais para o ombro (não fica brigando com parede e teto)
      const tI = Math.floor(my / S.TILE) * S.W + Math.floor(mx / S.TILE), fI = J.mapa.floor[tI], dentroCasa = fI === S.CHAO.CASA || fI === S.CHAO.BANCO;
      const D = J.cfg.camDist * (dentroCasa ? 0.62 : 1);
      // ADS: não cola no eixo — mantém distância e vai pro ombro (libera o centro da mira)
      distCam = lerp(distCam, mirando ? D * 0.62 : agach ? D * 0.82 : D, Math.min(1, dt * (dentroCasa ? 6 : 10)));
      G3._ombro = lerp(G3._ombro == null ? (J.cfg.camLado || 1) : G3._ombro, J.cfg.camLado || 1, Math.min(1, dt * 8));
      const lat = (mirando ? (dentroCasa ? 0.48 : 0.62) : dentroCasa ? 0.34 : 0.42) * G3._ombro;
      const ombro = piv.clone().addScaledVector(lado, lat);
      const des = ombro.clone().addScaledVector(look, -distCam).add(new T3.Vector3(0, mirando ? 0.28 : 0.12, 0));
      camera.position.copy(ombro).lerp(des, livreAte(ombro, des));
      // pivô de tiro no ombro em ADS (paralaxe bate com a câmera)
      olho = mirando ? ombro.clone().add(new T3.Vector3(0, 0.08, 0)) : piv;
    }
  }
  if (!J.cfg.tremor) tremor = 0;
  if (tremor > 0) camera.position.add(new T3.Vector3((Math.random() - 0.5) * tremor * 0.08, (Math.random() - 0.5) * tremor * 0.08, (Math.random() - 0.5) * tremor * 0.08));
  camera.lookAt(focoV.copy(camera.position).add(look));
  W3.atualizarSol(camera.position); W3.tempoCeu(tempo);
  AU.ouvinte(camera.position, look); AU.ambiente(true, W3.noite() > 0.5);
  renderer.toneMappingExposure = (W3.expBase || 1) * (J.cfg.brilho || 1);
  // sons de recarga e cura do seu personagem
  const flMe = me[14];
  if ((flMe & 8) && !(ultFl & 8)) { J.som('recarga', 1, { dur: (J.eu && J.eu.recDur) || 1.2, chave: 'eu' }); J.recIni = performance.now(); J.recDur = (J.eu && J.eu.recDur) || 1.2; }
  else if (!(flMe & 8) && (ultFl & 8)) { window.AU && AU.pararSom('eu'); J.recIni = 0; } // cancelou (troca de arma, barreira, cura, carro): corta o som
  { const arco = G3.arcoRec || (G3.arcoRec = document.getElementById('arcoRec')); if (arco) { if (J.recIni && (flMe & 8)) { const pr = Math.min(1, (performance.now() - J.recIni) / (J.recDur * 1000)); arco.style.display = 'block'; arco.firstChild.style.strokeDashoffset = (113.1 * (1 - pr)).toFixed(1); } else if (arco.style.display !== 'none') arco.style.display = 'none'; } }
  if ((flMe & 16) && !(ultFl & 16)) J.som(J.eu && J.eu.cura && J.eu.cura[1] >= 2.4 ? 'kit' : 'bandagem', 1);
  if (!(flMe & 16) && (ultFl & 16) && me[6] > 0) J.som('curado', 1);
  ultFl = flMe;
  mirarAssistido(dt, me, meuTime, !!arma && vivo && !estado && !souMotorista && !ctlTorre);
  // sticky aim mexeu yaw/pitch: reaplica o olhar antes de calcular o tiro
  {
    const p2 = pitch - recuo;
    look.set(Math.cos(p2) * Math.cos(yaw), -Math.sin(p2), Math.cos(p2) * Math.sin(yaw));
    camera.lookAt(focoV.copy(camera.position).add(look));
  }
  atualizarHudTorreta(tuCtl);
  // ponto da mira (centro da tela) → ângulo do tiro a partir do olho
  const dirM = new T3.Vector3(); camera.getWorldDirection(dirM);
  const minD = Math.max(0.35, camera.position.distanceTo(olho) * 0.85);
  const h = marcharMira(camera.position, dirM, minD, 300);
  if (h) pontoMira.copy(h); else pontoMira.copy(camera.position).addScaledVector(dirM, 300);
  G3.miraDano = !!h && miraEmAlgoQueLevaDano(pontoMira, dirM, meuTime);
  if (J.obra && h) pontoMira.addScaledVector(dirM, -0.25);
  const eyeY = J.altM(mx, my) + (meuCarro ? px(44) : px(S.alturaOlho(pred ? pred.agach : false, false)) + (pred ? px(pred.z) : 0));
  // 1ª pessoa: mira = olhar da câmera (sem paralaxe). 3ª: olho → ponto sob a retícula
  if ((modoCam === '1p' || (sniper && mirando)) && !meuCarro && !ctlTorre) {
    angMira = yaw; pitchMira = -(pitch - recuo);
  } else {
    const ax = pontoMira.x - px(mx), az = pontoMira.z - px(my), hd = Math.hypot(ax, az);
    const ay = pontoMira.y - eyeY;
    angMira = hd > 0.15 ? Math.atan2(az, ax) : yaw;
    pitchMira = Math.atan2(ay, Math.max(0.35, hd));
  }
  // alinha o boneco local à mira real do tiro (mesmo quadro: yaw+pitch pós-mixer, updateMatrixWorld na ponta)
  {
    const bEu = bonecos.get(J.meuId), euP = listaAtual.find(q => q.id === J.meuId);
    if (bEu && euP && vivo && !estado && !souMotorista) {
      euP.ang = angMira; euP.pitch = pitchMira;
      const forcar = !!(G3.atirando || mirando || S.ARMAS[euP.item]);
      // o cano da arma aponta para o ponto exato sob a retícula (3ª pessoa)
      bEu.alvoLocal = true; (bEu.alvoArmaW || (bEu.alvoArmaW = new T3.Vector3())).copy(pontoMira);
      if (M3.alinharMira) M3.alinharMira(bEu, angMira, pitchMira, forcar);
    }
  }
  // fantasma de construção
  fantasma.visible = !!(J.obra && vivo && !meuCarro);
  if (fantasma.visible) {
    const [tx, ty] = tileMira(), i = ty * S.W + tx;
    const ok = tx > 0 && ty > 0 && tx < S.W - 1 && ty < S.H - 1 && !J.mapa.solid[i] && !S.baseInimiga(J.mapa, i, meuTime) && J.mapa.floor[i] !== 5 && Math.hypot((tx + 0.5) * 40 - mx, (ty + 0.5) * 40 - my) <= 240;
    const alt = J.tipoObra === 'mureta' ? 0.95 : 2.5;
    fantasma.scale.set(1, alt, J.tipoObra === 'porta' ? 0.3 : 1); fantasma.position.set((tx + 0.5) * TM, alt / 2, (ty + 0.5) * TM);
    fantasma.material.color.setHex(ok ? 0x22c55e : 0xef4444);
    const vizH = J.mapa.solid[i - 1] || J.mapa.solid[i + 1]; fantasma.rotation.y = vizH || !(J.mapa.solid[i - S.W] || J.mapa.solid[i + S.W]) ? 0 : Math.PI / 2;
  }
  W3.atualizarTelhados(px(mx), px(my), camera.position, dt, pred ? px(pred.z || 0) : 0);
  // braços em 1ª pessoa
  const usarVm = modoCam === '1p' && vivo && !estado && !meuCarro && !ctlTorre;
  vm.g.visible = usarVm;
  if (usarVm) {
    M3.vmItem(vm, id);
    // spring do recuo 1P a partir do perfil da arma + sway
    const vpf = vm.kickPerfil || (S.ARMAS[id] && S.perfilRecoil(S.ARMAS[id], id)) || {};
    const recup = Math.max(0.35, vpf.velocidadeRecuperacao || 1);
    const sk = 70 * recup, sd = 12 * Math.sqrt(recup);
    vm.recuoV = (vm.recuoV || 0) + (-sk * (vm.recuo || 0) - sd * (vm.recuoV || 0)) * dt;
    vm.recuo = Math.max(0, (vm.recuo || 0) + vm.recuoV * dt); if (vm.recuo < 0.001 && Math.abs(vm.recuoV) < 0.01) { vm.recuo = 0; vm.recuoV = 0; }
    if (vm.item && M3.atualizarRecoilArma) M3.atualizarRecoilArma(vm.item, dt, vpf);
    // tremor contínuo de rajada no VM enquanto segura o gatilho
    if (G3.atirando && (vpf.tremorRajada || 0) > 0.4) {
      const t = performance.now() * 0.001, amp = vpf.tremorRajada * 0.012;
      vm.swayX = (vm.swayX || 0) + Math.sin(t * 43) * amp;
      vm.swayY = (vm.swayY || 0) + Math.cos(t * 31) * amp * 0.7;
    }
    vm.troca = Math.max(0, vm.troca - dt * 3); vm.pouso = Math.max(0, (vm.pouso || 0) - dt * 8);
    const vel = pred ? Math.hypot(pred.vx, pred.vy) / 175 : 0, corre = pred && pred.correndo ? 1 : 0;
    const walkSwayX = Math.sin((vm.bob || 0) * 0.7) * 0.008 * vel, walkSwayY = Math.cos((vm.bob || 0) * 0.9) * 0.006 * vel;
    vm.swayX = lerp((vm.swayX || 0) + walkSwayX * dt * 4, 0, Math.min(1, dt * 5));
    vm.swayY = lerp((vm.swayY || 0) + walkSwayY * dt * 4, 0, Math.min(1, dt * 5));
    vm.mira = lerp(vm.mira || 0, mirando ? 1 : 0, Math.min(1, dt * 14));
    const rec = J.eu && J.eu.rec > 0 ? 1 : 0; vm.rec = lerp(vm.rec || 0, rec, Math.min(1, dt * (rec ? 12.5 : 4.5)));
    vm.g.position.copy(camera.position); vm.g.quaternion.copy(camera.quaternion);
    const bx = Math.cos(vm.bob) * 0.012 * vel * (1 - vm.mira * 0.8), by = Math.abs(Math.sin(vm.bob)) * 0.012 * vel * (1 - vm.mira * 0.8);
    const ag = vm.armaG, miraY = vm.item ? vm.item.userData.mira : 0.1;
    // hipfire mais perto do centro: o cano acompanha a retícula (antes ficava 15 cm à direita)
    const hipX = mouse.esq ? 0.04 : 0.1;
    const kickZ = (vpf.coiceTraseiro || 0.5) * 0.04;
    ag.position.set(lerp(hipX, 0, vm.mira) + bx + vm.swayX, lerp(-0.12, -miraY + 0.0, vm.mira) - by + vm.swayY - vm.troca * 0.25 - vm.rec * 0.08 - vm.pouso * 0.04, lerp(-0.32, -0.3, vm.mira) + vm.recuo * (0.04 + kickZ));
    ag.rotation.set(vm.recuo * (0.1 + (vpf.coiceCima || 0.5) * 0.06) - vm.rec * 0.6 - corre * 0.35, Math.PI + corre * 0.5, -vm.rec * 0.3 + corre * 0.2 + vm.swayX * 0.8);
    const ponta = vm.item ? vm.item.userData.ponta : 0.2;
    vm.dir.position.copy(ag.position).add(new T3.Vector3(0.0, -0.04, 0.03)); vm.dir.rotation.set(0.25, 0.15, 0);
    vm.esq.position.copy(ag.position).add(new T3.Vector3(-0.03, -0.03, -Math.min(0.28, ponta * 0.45) + vm.rec * 0.1)); vm.esq.rotation.set(0.2, -0.35, 0);
    vm.esq.visible = !!S.ARMAS[id] && id !== 'pistola' || id === 'pistola';
  }
  // efeitos
  pAd.update(dt); pNo.update(dt);
  const escala = renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360)); pAd.m.uniforms.escala.value = pNo.m.uniforms.escala.value = escala;
  let n = 0;
  for (let i = tracos.length - 1; i >= 0; i--) {
    const t = tracos[i]; t.d += t.v * dt;
    if (t.d - t.len > t.max) {
      // faísca no fim do rastro
      const fx = t.x + t.dx * t.max, fy = t.y + t.dy * t.max, fz = t.z + t.dz * t.max;
      if (Math.random() < 0.55) emitir(pAd, 2, fx, fy, fz, { vel: 2.2, dur: 0.15, s0: 0.03, s1: 0.008, c: C.faisca, grav: 8, cone: 1.1 });
      tracos.splice(i, 1);
    }
  }
  for (const t of tracos) {
    const fim = Math.min(t.d, t.max), ini = Math.max(0, t.d - t.len), L = fim - ini; if (L <= 0.05) continue;
    const vida = 1 - Math.min(1, Math.max(0, (t.d - t.max) / Math.max(0.2, t.len))); // some no fim
    const fade = Math.min(1, t.d / (t.len * 0.35)) * (0.55 + 0.45 * vida);
    dmy.position.set(t.x + t.dx * (ini + L / 2), t.y + t.dy * (ini + L / 2), t.z + t.dz * (ini + L / 2));
    dmy.lookAt(dmy.position.x + t.dx, dmy.position.y + t.dy, dmy.position.z + t.dz);
    dmy.scale.set(t.lar, t.lar, L); dmy.updateMatrix(); trMesh.setMatrixAt(n, dmy.matrix);
    trCor.setHex(t.cor || 0xffefc0).multiplyScalar(0.55 + 0.45 * fade); trMesh.setColorAt(n, trCor);
    dmy.scale.set((t.glow || 0.07), (t.glow || 0.07), L * 1.05); dmy.updateMatrix(); trGlow.setMatrixAt(n, dmy.matrix);
    trCor.setHex(t.gcor || 0xff9840).multiplyScalar(0.4 + 0.6 * fade); trGlow.setColorAt(n, trCor);
    n++;
  }
  trMesh.count = n; trGlow.count = n;
  trMesh.instanceMatrix.needsUpdate = true; trGlow.instanceMatrix.needsUpdate = true;
  if (trMesh.instanceColor) trMesh.instanceColor.needsUpdate = true;
  if (trGlow.instanceColor) trGlow.instanceColor.needsUpdate = true;
  for (const c of claroes) {
    c.t += dt;
    if (c.t >= c.dur) c.s.visible = false;
    else { const k = c.t / c.dur; c.s.material.opacity = 1 - k * k; c.s.scale.setScalar((c.s0 || 0.5) * (1 + k * 1.1)); }
  }
  for (const L of luzes) { L.t += dt; L.l.intensity = L.t < L.dur ? L.max * (1 - L.t / L.dur) : 0; }
  for (const b of bolas) { b.t += dt; if (b.t >= b.dur) { b.m.visible = false; continue; } const k = b.t / b.dur; b.m.scale.setScalar(b.r * (0.3 + 0.7 * Math.sqrt(k))); b.m.material.opacity = 1 - k; b.m.material.color.setHex(k < 0.3 ? 0xffe08a : 0xff6a20); }
  for (const d of decs) { if (!d.m.visible) continue; d.t += dt; if (d.t > d.dur) d.m.visible = false; else d.m.material.opacity = d.op * Math.min(1, (d.dur - d.t) / 3); }
  // desenha
  W3.render();
  if (usarVm) { renderer.autoClear = false; renderer.clearDepth(); renderer.render(vmScene, camera); renderer.autoClear = true; }
  // medidor de fps: baixa a qualidade sozinho se o PC sofrer
  fpsA += dt; fpsN++; tempoJogo += dt;
  G3.fq = (G3.fq || 0) + 1; G3.ft = (G3.ft || 0) + (agora - (G3.fu || agora)); G3.fu = agora;
  if (G3.ft >= 500) { G3.fpsReal = G3.fq * 1000 / G3.ft; G3.fq = 0; G3.ft = 0; }
  if (fpsA > 3 && tempoJogo > 12) { const fps = fpsN / fpsA; fpsMostrado = fps; fpsA = 0; fpsN = 0; if (J.cfg.autoQualidade && fps < 38 && W3.qualidade() !== 'baixa' && !document.hidden && tempoJogo - (G3.ultBaixou || -99) > 40 && (G3.ultBaixou = tempoJogo)) J.aviso('Gráficos ajustados para ' + W3.trocarQualidade(W3.qualidade() === 'alta' ? 'media' : 'baixa').toUpperCase() + ' (P troca)'); }
  // abertura da mira
  const velN = pred ? Math.hypot(pred.vx, pred.vy) / 175 : 0;
  // mesma regra de precisão do servidor (S.dispersao): a cruz abre exatamente o quanto o tiro abre
  const base = arma ? S.dispersao(arma, { inp: { ads: mirando }, vx: pred ? pred.vx : 0, vy: pred ? pred.vy : 0, chao: pred ? pred.chao : true, agach: pred && pred.agach, correndo: pred && pred.correndo }, 99) * 2 * 260 : 4; void velN;
  abertura = lerp(abertura, Math.max(3, base), Math.min(1, dt * 10));
  sobreposicao(Sn, me, meuTime, tempo, dt, sniper && mirando && fov < 40);
  J.atualizarHUD(dt, me, { naMira: !!alvoMira || !!G3.miraDano, fps: G3.fpsReal || fpsMostrado, carro: meuCarro, abertura, mostrarMira: vivo && !(sniper && mirando) && !J.invAberto && !ctlTorre, prompt: contexto(Sn, me, meuTime), lista: listaAtual, carros: carrosAtual, yaw });
}
// mira Padrão: gruda no inimigo e, puxando o mouse para cima, sobe para a cabeça
function mirarAssistido(dt, me, meuTime, podeMirar) {
  dragCima = Math.max(0, dragCima - dt * 60);
  // o "freio" da mira volta ao normal aos poucos (nada de tranco na sensibilidade)
  assistAtrito += (1 - assistAtrito) * (1 - Math.exp(-dt * 6)); alvoMira = null;
  // a ajuda só age quando você está atirando ou mirando: andando e olhando em volta, a câmera é só sua
  if (J.cfg.mira !== 'padrao' || !podeMirar || !J.travado || J.invAberto || !(mouse.esq || mirando)) return;
  // todas as armas grudam no corpo do inimigo, menos a sniper (essa é só na habilidade)
  const armaMao = S.ARMAS[itemNaMao()], gruda = !!armaMao && armaMao.cat !== 'sniper';
  if (!gruda) { G3.alvoAnt = null; return; }
  const forca = Math.max(0.85, J.cfg.assist ?? 0.6);
  const cam = camera.position, look = G3.vLook || (G3.vLook = new T3.Vector3()); camera.getWorldDirection(look);
  let melhor = null, melhorAng = 1e9;
  for (const p of listaAtual) {
    if (!p.vivo || p.team === meuTime || !p.visto) continue;
    const ag = (p.fl & 1), base = px(p.z || 0) + (p.carro ? 0.3 : 0) + J.altM(p.x, p.y);
    const corpo = new T3.Vector3(px(p.x), base + (ag ? 0.75 : 1.1), px(p.y)), cabeca = new T3.Vector3(px(p.x), base + (ag ? 1.15 : 1.62), px(p.y));
    const dir = corpo.clone().sub(cam), dist = dir.length(); if (dist > 90) continue;
    const ang = dir.normalize().angleTo(look), raio = Math.atan(0.9 / dist) + (mirando ? 0.07 : 0.1) * forca;
    if (ang < raio && ang < melhorAng && visivel(J.meuPos.x, J.meuPos.y, p.x, p.y)) { melhorAng = ang; melhor = { p, corpo, cabeca, dist }; }
  }
  if (!melhor) { G3.alvoAnt = null; return; }
  alvoMira = melhor;
  const alvoAtrito = 1 - 0.3 * forca; assistAtrito += (alvoAtrito - assistAtrito) * (1 - Math.exp(-dt * 10));
  // linha do tempo da rajada: 0 a 0,25 s gruda no peito; depois, puxando o mouse para cima, solta a trava
  // vertical e o ímã passa para a cabeça (nunca puxa de volta para o peito enquanto você sobe a mira)
  if (mouse.esq && !G3.inicioFogo) G3.inicioFogo = performance.now(); if (!mouse.esq) G3.inicioFogo = 0;
  const tFogo = G3.inicioFogo ? (performance.now() - G3.inicioFogo) / 1000 : 0;
  const capa = dragCima > 18 || (G3.alvoAnt && G3.alvoAnt.capa && G3.alvoAnt.id === melhor.p.id && mouse.esq);
  const subindo = dragCima > 4 && !capa;
  const alvo = capa ? melhor.cabeca : melhor.corpo;
  const d = alvo.clone().sub(cam), yawT = Math.atan2(d.z, d.x), pitchT = -Math.asin(d.y / d.length()) + recuo;
  let dy = yawT - yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
  const forte = mouse.esq && tFogo < 0.25 ? 16 : mouse.esq ? 11 : 6;
  const kk = 1 - Math.exp(-dt * (capa ? 14 : forte) * forca);
  yaw += dy * kk;
  if (!subindo) pitch += (pitchT - pitch) * (capa ? 1 - Math.exp(-dt * 9 * forca) : kk);
  G3.alvoAnt = { id: melhor.p.id, capa: !!capa };
}
// mira vermelha (como no Free Fire): o ponto sob a retícula é algo que leva dano?
// inimigo, carro (menos o seu com gente do seu time), carro-forte ou construção do outro time
function miraEmAlgoQueLevaDano(pt, dir, meuTime) {
  const sx = pt.x / ESC, sy = pt.z / ESC, sz = pt.y / ESC;
  for (const q of listaAtual) { if (!q.vivo || q.id === J.meuId || q.team === meuTime) continue; if ((q.x - sx) ** 2 + (q.y - sy) ** 2 < 900) { const zz = sz - (q.z || 0) - S.alturaEm(J.mapa, q.x, q.y); if (zz > -8 && zz < 72) return true; } }
  for (const v of carrosAtual) { if (v.morto || (meuCarro && v.id === meuCarro.id)) continue; const ex = sx - v.x, ey = sy - v.y, ca = Math.cos(v.ang), sa = Math.sin(v.ang); if (Math.abs(ex * ca + ey * sa) < 80 && Math.abs(-ex * sa + ey * ca) < 40 && sz - S.alturaEm(J.mapa, v.x, v.y) < 60) return true; }
  const F = J.ultimo && J.ultimo.F; if (F && Math.abs(sx - F[0]) < 72 && Math.abs(sy - F[1]) < 36) return true;
  // construção: o ponto cai na superfície; anda 15 cm para dentro para achar o quadrado
  const ix = Math.floor((pt.x + dir.x * 0.15) / TM), iz = Math.floor((pt.z + dir.z * 0.15) / TM), i = iz * S.W + ix, b = J.built && J.built.get(i);
  return !!(b && b.team !== meuTime);
}
function marcharMira(o, d, ini, fim) {
  const outros = listaAtual.filter(p => p.vivo && p.id !== J.meuId);
  const cs = carrosAtual.filter(v => !v.morto && (!meuCarro || v.id !== meuCarro.id));
  const p = new T3.Vector3();
    for (let t = ini; t < fim; t += t < 20 ? 0.22 : t < 120 ? 0.45 : 0.6) {
    p.copy(o).addScaledVector(d, t);
    const hg = J.altM(p.x / ESC, p.z / ESC); if (p.y <= hg) return p.clone().setY(hg);
    if (W3.paredeEm(p.x, p.z, p.y)) return p.clone();
    const sx = p.x / ESC, sy = p.z / ESC, sz = p.y / ESC;
    for (const q of outros) { if ((q.x - sx) ** 2 + (q.y - sy) ** 2 < 400) { const zz = sz - (q.z || 0) - S.alturaEm(J.mapa, q.x, q.y); if (zz > -5 && zz < (q.fl & 1 ? 46 : 66)) return p.clone(); } }
    for (const v of cs) { if (sz > 52) continue; const ex = sx - v.x, ey = sy - v.y, ca = Math.cos(v.ang), sa = Math.sin(v.ang); if (Math.abs(ex * ca + ey * sa) < 72 && Math.abs(-ex * sa + ey * ca) < 33) return p.clone(); }
    if (forte3d && forte3d.visible && J.ultimo.F && Math.abs(sx - J.ultimo.F[0]) < 66 && Math.abs(sy - J.ultimo.F[1]) < 30 && sz < 85) return p.clone();
  }
  return null;
}
function livreAte(a, b) {
  const passos = 24;
  for (let i = 1; i <= passos; i++) { const t = i / passos, x = lerp(a.x, b.x, t), y = lerp(a.y, b.y, t), z = lerp(a.z, b.z, t); if (W3.paredeEm(x, z, y) || y < J.altM(x / ESC, z / ESC) + 0.15) return Math.max(0.05, (i - 1.5) / passos); }
  return 1;
}
const kb = t => `<kbd>${t}</kbd>`;
function contexto(Sn, me, meuTime) {
  if (!me[8] || (J.eu && J.eu.est) || ctlTorre) return '';
  if (Sn.Tu && me[13] === 'engenheiro') for (const o of Sn.Tu) if (o[4] === meuTime && o[7] < S.TORRETA.hpMax && Math.hypot(o[1] - J.meuPos.x, o[2] - J.meuPos.y) < 70) return `🔧 Segure ${kb('E')} para consertar a torreta (${o[7]}/${S.TORRETA.hpMax})`;
  {
    const p0 = J.meuPos;
    const q = listaAtual.find(o => o.vivo && o.id !== J.meuId && !o.carro && (o.fl & 384) && Math.hypot(o.x - p0.x, o.y - p0.y) < 70);
    if (q) {
      const n = ((J.nomes.get(q.id) || {}).nick) || '';
      if (q.fl & 128) return q.team === meuTime ? `${kb('E')} segure para LEVANTAR ${n}` : `${kb(J.teclaRoubar())} segure para RENDER ${n} (pega metade da mochila) · ou atire para finalizar`;
      if (q.fl & 256) return q.team === meuTime ? `${kb('E')} segure para tirar as algemas de ${n}` : `${kb('E')} ${q.fl & 1024 ? 'baixar do ombro' : 'carregar no ombro'} · ${kb('F')} com ele junto põe no carro · leve até a cela da sua base`;
    }
    const cela = S.CELAS[1 - meuTime], presos = listaAtual.filter(o => o.team === meuTime && (o.fl & 512)).length;
    if (presos && Math.hypot(cela.porta.x - p0.x, cela.porta.y - p0.y) < 75) return `${kb('E')} segure para ABRIR A GRADE e soltar ${presos} amigo(s)`;
  }
  const p = { x: J.meuPos.x, y: J.meuPos.y, z: me[3] || 0 }, d = o => Math.hypot(o.x - p.x, o.y - p.y), cash = me[10];
  if (meuCarro && meuCarro.gas <= 0) return `⛽ <b>Sem gasolina!</b> ${kb('F')} descer e ir a pé · abasteça no Posto Guilhon, na garagem da base ou com um galão`;
  if (meuCarro && meuCarro.abastecendo) return `⛽ Abastecendo… fique parado (${Math.ceil(meuCarro.gas)}/${meuCarro.tanque} L)`;
  if (meuCarro && J.eu && J.eu.assento === 0 && Math.hypot(meuCarro.x - S.TERRITORIOS[1].x, meuCarro.y - S.TERRITORIOS[1].y) < S.TERRITORIOS[1].r)
    return meuCarro.casa === 1 - meuTime ? `🔧 Pare o carro e segure ${kb('E')} para DESMANCHAR (${S.DESMANCHE.tempo} s, +$${S.DESMANCHE.cofre} no cofre). Os donos podem recuperar!` : '🔧 Desmanche: só aceita carro roubado da base inimiga';
  // carro sendo desmanchado aqui perto
  for (const v of carrosAtual) if (v.desm && Math.hypot(v.x - J.meuPos.x, v.y - J.meuPos.y) < 150) return v.desmTime === meuTime ? `🔧 Desmanchando… faltam ${v.desm} s. Proteja o carro dos donos!` : `🚗 ${kb('F')} entrar no carro para RECUPERAR (faltam ${v.desm} s)`;
  if (meuCarro) return `${kb('F')} sair do carro${J.eu && J.eu.assento === 0 ? ' · ' + kb('Espaço') + ' freio de mão · ' + kb('G') + ' buzina' : ' · você pode atirar daqui'}`;
  if (J.obra) return '';
  if (d(S.COFRES[meuTime]) < 90) return cash > 0 ? `${kb('E')} segure para depositar ${'$' + cash} no cofre` : '💰 Cofre do seu time: traga dinheiro aqui';
  if (d(S.COFRES[1 - meuTime]) < 90) return Sn.prep > 0 ? '🔒 Cofre inimigo fechado durante a preparação' : `${kb(J.teclaRoubar())} segure para ROUBAR o cofre inimigo`;
  if (d(S.BAUS[meuTime]) < 80) return `${kb('E')} abrir o baú do time`;
  if (d(S.BAUS[1 - meuTime]) < 80) return Sn.prep > 0 ? '🔒 Baú inimigo' : `${kb(J.teclaRoubar())} segure para ARROMBAR o baú inimigo`;
  for (const o of Sn.O) if (Math.hypot(o[1] - p.x, o[2] - p.y) < 85 && Math.abs((o[3] || 0) - (p.z || 0)) < 60) return `${kb('E')} abrir a bolsa`;
  if (d(S.LOJAS[meuTime]) < 90) return `${kb('E')} ou ${kb('L')} abrir a loja`;
  // portões da sua base: E tranca/abre (trancado o inimigo não passa; tem vida e o cadeado é o ponto fraco)
  G3.portoes = G3.portoes || [S.portoesDoTime(0), S.portoesDoTime(1)];
  for (const g of G3.portoes[meuTime]) if (d(g) < 75) { const tr = J.mapa.solid[g.tiles[0]] === 3; return `${kb('E')} ${tr ? 'ABRIR' : 'TRANCAR'} o ${g.nome}${tr ? '' : ' (o inimigo só passa arrombando)'}`; }
  for (const g of G3.portoes[1 - meuTime]) if (d(g) < 90 && J.mapa.solid[g.tiles[0]] === 3) return '🔒 Portão trancado: atire no cadeado (meio), jogue granada ou grude C4 (botão direito)';
  if (Sn.D && Math.hypot(Sn.D[0] - p.x, Sn.D[1] - p.y) < 55) return `${kb('E')} segure para abrir o pacote`;
  if (Sn.Le && Math.hypot(Sn.Le[0] - p.x, Sn.Le[1] - p.y) < 60) return `⭐ ${kb('E')} segure 10 s para abrir a CAIXA LENDÁRIA (todo mundo vai ouvir!)`;
  if (Sn.Cg && !Sn.Cg[2] && Math.hypot(Sn.Cg[0] - p.x, Sn.Cg[1] - p.y) < 55) return `📦 ${kb('E')} pegar a CARGA e levar até o cofre da sua base (+$${S.CARGA.cofre})`;
  if (J.eu && J.eu.carga) return `📦 Você está com a CARGA: leve até o cofre da sua base (fica mais lento)`;
  if (Sn.Of && Sn.Of[1 - meuTime][0] && !Sn.Of[1 - meuTime][1] && d(S.OFICINAS[1 - meuTime]) < 60) return Sn.prep > 0 ? '🔒 Oficina inimiga' : `🔧 ${kb(J.teclaRoubar())} segure 8 s para SABOTAR a oficina inimiga (+$200)`;
  if (d(S.OFICINAS[meuTime]) < 60) return Sn.Of && Sn.Of[meuTime][1] ? '🏭 Sua oficina foi sabotada: volta a render em breve' : `🏭 Oficina da base: compre melhorias na loja (${kb('L')})`;
  if (Sn.As) for (let k = 0; k < S.ASSALTOS.length; k++) if (d(S.ASSALTOS[k]) < 60) return Sn.As[k][0] ? (Sn.prep > 0 ? `🏪 ${S.ASSALTOS[k].nome}` : `🏪 ${kb(J.teclaRoubar())} segure ${S.ASSALTO.tempo} s para ASSALTAR o ${S.ASSALTOS[k].nome} (o alarme toca!)`) : `🏪 ${S.ASSALTOS[k].nome}: o caixa está vazio, volte depois`;
  { const l = lootPerto(); if (l) { const d = S.ITENS[l[4]]; return `${kb('F')} pegar ${l[6] > 1 ? l[6] + ' ' : ''}${d ? d.nome : l[4]}${S.ARMAS[l[4]] ? ' ' + S.RARIDADES[l[5] || 0].nome : l[5] && d && d.tipo === 'equip' ? ' nível ' + l[5] : ''}`; } }
  for (const c of Sn.C) if (Math.hypot(c[1] - p.x, c[2] - p.y) < 50 && Math.abs((c[4] || 0) - (p.z || 0)) < 60) return `${kb('E')} segure para abrir a caixa ${c[3] ? 'LENDÁRIA' : 'ÉPICA'}`;
  for (const v of carrosAtual) if (!v.morto && Math.hypot(v.x - p.x, v.y - p.y) < 130) return `${kb('F')} entrar no ${S.CARROS[v.tipo].nome.toLowerCase()}${v.mot ? ' (passageiro)' : ''}`;
  const s = J.inv[J.sel];
  if (s && !S.ARMAS[s.id]) { const t = S.ITENS[s.id].tipo; if (t === 'combustivel') return `${kb('Clique')} abastecer carro perto (+${S.GAS.galao} L)`; if (t === 'cura') return `${kb('Clique')} usar ${S.ITENS[s.id].nome.toLowerCase()}`; if (t === 'arremesso') return `${kb('Segure o clique')} mira e solta longe · ${kb('Botão direito')} joga curto · ${kb('R')} cancela`; if (t === 'explosivo') return `${kb('Clique')} arma no chão · ${kb('Botão direito')} joga e gruda (portão, parede, carro)`; if (t === 'sensor' || t === 'armadilha') return `${kb('Clique')} instalar ${t === 'sensor' ? 'o sensor' : 'a armadilha'} (na sua base ou nos acessos)`; if (t === 'torreta') return `${kb('Clique')} montar a torreta à frente (vigia 110° sozinha) · ${kb(String(K('torreta')).toUpperCase())} controla pelo tablet`; if (t === 'equip') return `${kb('Clique')} vestir`; if (t === 'reparo') return `${kb('Clique')} consertar carro perto`; if (t === 'placa') return 'Placa: não é mais usada, pode largar'; if (t === 'adrenalina') return `${kb('Clique')} tomar adrenalina`; }
  return '';
}
function sobreposicao(Sn, me, meuTime, tempo, dt, luneta) {
  const c = ctx, Wc = sobre.width, Hc = sobre.height;
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, Wc, Hc);
  if (J.vinheta > 0) { const g = c.createRadialGradient(Wc / 2, Hc / 2, Hc * 0.3, Wc / 2, Hc / 2, Hc * 0.8); g.addColorStop(0, 'rgba(220,38,38,0)'); g.addColorStop(1, `rgba(220,38,38,${0.45 * J.vinheta})`); c.fillStyle = g; c.fillRect(0, 0, Wc, Hc); }
  // indicador de dano: arco vermelho em volta da mira apontando para quem atirou (some em 2,5 s).
  // Ângulo no mapa menos a direção da câmera: 0 = na sua frente (em cima), positivo = à direita
  if (J.danoDe && J.danoDe.length && J.meuPos) {
    const agora = performance.now(), R = Math.min(Wc, Hc) * 0.17;
    J.danoDe = J.danoDe.filter(d => agora - d.t < 2500);
    for (const d of J.danoDe) {
      const rel = Math.atan2(d.y - J.meuPos.y, d.x - J.meuPos.x) - yaw, a = rel - Math.PI / 2, al = (1 - (agora - d.t) / 2500) * d.forte;
      c.save(); c.translate(Wc / 2, Hc / 2); c.rotate(a);
      c.strokeStyle = `rgba(239,68,68,${al})`; c.lineWidth = Math.max(6, R * 0.07); c.lineCap = 'round';
      c.shadowColor = `rgba(0,0,0,${al * 0.7})`; c.shadowBlur = 6;
      c.beginPath(); c.arc(0, 0, R, -0.32, 0.32); c.stroke();
      c.fillStyle = `rgba(239,68,68,${al})`; c.beginPath(); c.moveTo(R + R * 0.16, 0); c.lineTo(R + R * 0.05, -R * 0.07); c.lineTo(R + R * 0.05, R * 0.07); c.closePath(); c.fill();
      c.restore();
    }
  }
  if (me[6] < 30 && me[8]) { const g = c.createRadialGradient(Wc / 2, Hc / 2, Hc * 0.35, Wc / 2, Hc / 2, Hc * 0.85); g.addColorStop(0, 'rgba(120,0,0,0)'); g.addColorStop(1, `rgba(120,0,0,${0.35 + Math.sin(tempo * 5) * 0.1})`); c.fillStyle = g; c.fillRect(0, 0, Wc, Hc); }
  // de onde veio o tiro: arco vermelho em volta da mira (1,6 s), virado para o atirador
  if (J.setasDano) for (let i = J.setasDano.length - 1; i >= 0; i--) {
    const sd = J.setasDano[i]; sd.t += dt; if (sd.t > 1.6) { J.setasDano.splice(i, 1); continue; }
    const rel = Math.atan2(sd.y - J.meuPos.y, sd.x - J.meuPos.x) - yaw - Math.PI / 2, r = Math.min(Wc, Hc) * 0.16;
    c.save(); c.translate(Wc / 2, Hc / 2); c.rotate(rel); c.globalAlpha = Math.min(1, (1.6 - sd.t) * 1.6);
    c.lineWidth = 7; c.strokeStyle = 'rgba(239,68,68,.85)'; c.beginPath(); c.arc(0, 0, r, -Math.PI / 2 - 0.42, -Math.PI / 2 + 0.42); c.stroke();
    c.fillStyle = 'rgba(239,68,68,.9)'; c.beginPath(); c.moveTo(-9, -r - 6); c.lineTo(9, -r - 6); c.lineTo(0, -r - 20); c.closePath(); c.fill(); c.restore();
  }
  // granada inimiga a menos de 7 m e à vista: ícone piscando em volta da mira, virado para ela
  for (const g of Sn.G || []) {
    if (g[3] !== 0 || g[4] === meuTime) continue;
    const dd = Math.hypot(g[0] - J.meuPos.x, g[1] - J.meuPos.y) * ESC; if (dd > 7 || !visivel(J.meuPos.x, J.meuPos.y, g[0], g[1])) continue;
    const rel = Math.atan2(g[1] - J.meuPos.y, g[0] - J.meuPos.x) - yaw - Math.PI / 2, r = Math.min(Wc, Hc) * 0.2;
    c.save(); c.translate(Wc / 2 + Math.sin(-rel) * -r, Hc / 2 - Math.cos(rel) * r); c.globalAlpha = Math.floor(tempo * 6) % 2 ? 1 : 0.55;
    c.fillStyle = 'rgba(0,0,0,.6)'; c.beginPath(); c.arc(0, 0, 20, 0, 7); c.fill(); c.strokeStyle = '#ef4444'; c.lineWidth = 3; c.stroke();
    c.font = '900 20px Segoe UI'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('💣', 0, 1); c.font = '800 11px Segoe UI'; c.fillStyle = '#fecaca'; c.fillText(dd.toFixed(0) + ' m', 0, 30); c.restore();
  }
  // segurando a granada cozinhando: anel na mira que vai fechando com o pavio
  if (G3.jogando && G3.jogando.id === 'granada' && J.eu && J.eu.pino > 0) {
    const fr = J.eu.pino / S.GRANADA.pavio, pul = 1 + Math.sin(tempo * (fr < 0.4 ? 22 : 10)) * 0.08;
    c.lineWidth = 4; c.strokeStyle = fr < 0.4 ? '#ef4444' : '#fbbf24'; c.beginPath(); c.arc(Wc / 2, Hc / 2, 26 * pul, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * fr); c.stroke();
    c.font = '900 13px Segoe UI'; c.textAlign = 'center'; c.fillStyle = '#fff'; c.fillText(J.eu.pino.toFixed(1) + ' s', Wc / 2, Hc / 2 + 44);
  }
  c.textAlign = 'center'; c.textBaseline = 'middle';
  const p0 = J.meuPos;
  for (const p of listaAtual) {
    // só o próprio time: nome, seta e vida. inimigo sem marcador (nem $ atrás da parede)
    if (!p.vivo || p.id === J.meuId || p.team !== meuTime) continue;
    const dist = Math.hypot(p.x - p0.x, p.y - p0.y) * ESC;
    const s = projetar(px(p.x), px(p.z) + J.altM(p.x, p.y) + (p.carro ? 2.4 : 2.15), px(p.y)); if (!s) continue;
    const info = J.nomes.get(p.id), nome = info ? info.nick : '?', ic = S.CLASSES[p.cls] ? S.CLASSES[p.cls].icone : '';
    const k = Math.max(0.65, Math.min(1, 14 / Math.max(dist, 1)));
    const corA = J.corAliado(p.id, meuTime);
    c.font = `700 ${Math.round(13 * k)}px Segoe UI`; c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,.85)';
    c.strokeText(`${ic} ${nome}`, s.x, s.y - 12); c.fillStyle = corA; c.fillText(`${ic} ${nome}`, s.x, s.y - 12);
    { const ty = s.y - 34; c.beginPath(); c.moveTo(s.x - 8, ty - 9); c.lineTo(s.x + 8, ty - 9); c.lineTo(s.x, ty + 2); c.closePath(); c.fillStyle = corA; c.fill(); c.lineWidth = 2; c.strokeStyle = 'rgba(0,0,0,.8)'; c.stroke(); }
    const bw = 44 * k; c.fillStyle = 'rgba(0,0,0,.7)'; c.fillRect(s.x - bw / 2, s.y - 2, bw, 5);
    c.fillStyle = p.hp > 50 ? '#22c55e' : p.hp > 25 ? '#eab308' : '#ef4444'; c.fillRect(s.x - bw / 2, s.y - 2, bw * p.hp / 100, 5);
    if (p.colete > 0) { c.fillStyle = '#60a5fa'; c.fillRect(s.x - bw / 2, s.y + 3, bw * Math.min(1, p.colete / S.ARMADURA.colete[3].d), 2); }
    if (p.cash >= 500) { c.font = '800 12px Segoe UI'; c.strokeText('$' + p.cash, s.x, s.y + 14); c.fillStyle = '#fde047'; c.fillText('$' + p.cash, s.x, s.y + 14); }
    if (p.acao >= 0) { c.strokeStyle = '#facc15'; c.lineWidth = 3; c.beginPath(); c.arc(s.x, s.y - 30, 9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, p.acao)); c.stroke(); }
  }
  // contagem do desmanche em cima do carro
  for (const v of carrosAtual) {
    if (!v.desm) continue; const s = projetar(px(v.x), J.altM(v.x, v.y) + 2.6, px(v.y)); if (!s) continue;
    const txt = `🔧 DESMANCHANDO ${v.desm}s`; c.font = '900 16px Segoe UI'; c.lineWidth = 4; c.strokeStyle = 'rgba(0,0,0,.85)'; c.strokeText(txt, s.x, s.y);
    c.fillStyle = v.casa === meuTime ? '#f87171' : '#fde047'; c.fillText(txt, s.x, s.y);
    const fr = 1 - v.desm / S.DESMANCHE.tempo; c.fillStyle = 'rgba(0,0,0,.7)'; c.fillRect(s.x - 40, s.y + 12, 80, 6); c.fillStyle = '#f59e0b'; c.fillRect(s.x - 40, s.y + 12, 80 * fr, 6);
  }
  for (let i = J.numeros.length - 1; i >= 0; i--) {
    const n = J.numeros[i]; n.t += dt; if (n.t > 0.8) { J.numeros.splice(i, 1); continue; }
    const s = projetar(px(n.x), px(n.z) + 0.3 + n.t * 0.8, px(n.y)); if (!s) continue;
    c.globalAlpha = 1 - n.t / 0.8; const esc = n.hs ? 1 + Math.max(0, 0.25 - n.t) * 2 : 1; c.font = `900 ${Math.round((n.hs ? 26 : n.az ? 16 : 19) * esc)}px Segoe UI`; c.lineWidth = 4; c.strokeStyle = '#000'; c.strokeText(n.txt, s.x + (n.dx || 0), s.y); c.fillStyle = n.hs ? '#fbbf24' : n.az ? '#60a5fa' : n.obj ? '#f1f5f9' : '#ffffff'; c.fillText(n.txt, s.x + (n.dx || 0), s.y); c.globalAlpha = 1;
  }
  for (const [i, b] of J.built) {
    if (b.hp >= b.max) continue;
    const x = (i % S.W + 0.5) * TM, z = (Math.floor(i / S.W) + 0.5) * TM; if (Math.hypot(x - px(p0.x), z - px(p0.y)) > 22) continue;
    const s = projetar(x, b.s === 4 ? 1.2 : 2.8, z); if (!s) continue;
    c.fillStyle = '#111'; c.fillRect(s.x - 18, s.y, 36, 4); c.fillStyle = b.team === meuTime ? '#60a5fa' : '#f97316'; c.fillRect(s.x - 18, s.y, 36 * Math.max(0, b.hp / b.max), 4);
  }
  for (const v of carrosAtual) { if (v.morto || v.hp >= v.max) continue; const s = projetar(px(v.x), 2.3, px(v.y)); if (!s || Math.hypot(v.x - p0.x, v.y - p0.y) > 900) continue; c.fillStyle = '#111'; c.fillRect(s.x - 30, s.y, 60, 5); c.fillStyle = '#f97316'; c.fillRect(s.x - 30, s.y, 60 * v.hp / v.max, 5); }
  if (Sn.F && forte3d) { const s = projetar(forte3d.position.x, 2.6, forte3d.position.z); if (s) { c.fillStyle = '#111'; c.fillRect(s.x - 40, s.y, 80, 6); c.fillStyle = '#f97316'; c.fillRect(s.x - 40, s.y, 80 * Sn.F[2] / Sn.F[3], 6); } }
  if (luneta) {
    const r = Math.min(Wc, Hc) * 0.42; c.fillStyle = '#000'; c.beginPath(); c.rect(0, 0, Wc, Hc); c.arc(Wc / 2, Hc / 2, r, 0, Math.PI * 2, true); c.fill();
    c.strokeStyle = 'rgba(0,0,0,.85)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(Wc / 2 - r, Hc / 2); c.lineTo(Wc / 2 + r, Hc / 2); c.moveTo(Wc / 2, Hc / 2 - r); c.lineTo(Wc / 2, Hc / 2 + r); c.stroke();
    c.fillStyle = '#ef4444'; c.beginPath(); c.arc(Wc / 2, Hc / 2, 2, 0, 7); c.fill();
  }
}
})();
