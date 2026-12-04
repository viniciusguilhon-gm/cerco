'use strict';
// CERCO: áudio 3D gerado na hora (sem arquivos). Cada barulho vem da direção certa.
(() => {
const AU = window.AU = {};
let ac = null, mestre = null, ruidoBuf = null, cats = {}, ambiente = null, motores = new Map();
const CATS = { tiros: 'volTiros', passos: 'volPassos', carro: 'volCarro', ambiente: 'volAmbiente', interface: 'volInterface', efeitos: 'volTiros' };
// Saída (mixer): categorias -> bus de tiros -> mestre -> limiter -> caixas de som. Fica numa função porque o
// vigia remonta tudo se a saída "travar" (um NaN que entra num filtro/compressor deixa o jogo inteiro mudo).
let saida = null; const vozes = [];
function montarSaida() {
  const velha = saida;
  // limiter leve no master: corta pico sem esmagar o restante
  mestre = ac.createGain(); const comp = ac.createDynamicsCompressor();
  comp.threshold.value = -12; comp.knee.value = 16; comp.ratio.value = 3.5; comp.attack.value = 0.003; comp.release.value = 0.2;
  mestre.connect(comp); comp.connect(ac.destination);
  const an = ac.createAnalyser(); an.fftSize = 512; comp.connect(an);
  for (const k of Object.keys(CATS)) { if (!cats[k]) cats[k] = ac.createGain(); else try { cats[k].disconnect(); } catch (e) { } if (k !== 'tiros') cats[k].connect(mestre); }
  // bus de tiros: claro, só um corte leve no extremo agudo (antes ficava abafado)
  const tirosLP = ac.createBiquadFilter(); tirosLP.type = 'lowpass'; tirosLP.frequency.value = 11000; tirosLP.Q.value = 0.5;
  const tirosHS = ac.createBiquadFilter(); tirosHS.type = 'highshelf'; tirosHS.frequency.value = 4500; tirosHS.gain.value = -2;
  const tirosComp = ac.createDynamicsCompressor();
  tirosComp.threshold.value = -16; tirosComp.knee.value = 12; tirosComp.ratio.value = 3.5; tirosComp.attack.value = 0.002; tirosComp.release.value = 0.18;
  cats.tiros.connect(tirosLP); tirosLP.connect(tirosHS); tirosHS.connect(tirosComp); tirosComp.connect(mestre);
  if (velha) {
    try { velha.mestre.disconnect(); velha.comp.disconnect(); } catch (e) { }
    // sons contínuos podem carregar o NaN nos próprios filtros: recria motores e ambiente do zero
    for (const m of motores.values()) { try { m.g.disconnect(); m.o.stop(); m.o2.stop(); } catch (e) { } }
    motores.clear();
    if (ambiente) { try { ambiente.g.disconnect(); ambiente.g2.disconnect(); } catch (e) { } ambiente = null; }
  }
  saida = { mestre, comp, an, buf: new Float32Array(an.fftSize) };
  atualizarVolumes();
}
// vigia (1x por segundo): se o navegador suspendeu o áudio (troca de aba, Alt+Tab, fone desconectado), retoma;
// se a saída estiver com NaN/infinito, remonta o mixer. Antes o som sumia "do nada" até recarregar a página.
setInterval(() => {
  if (!ac || !saida) return;
  if (ac.state !== 'running' && ac.state !== 'closed') ac.resume().catch(() => { });
  // relógio do áudio parado com o áudio “ligado” (driver/dispositivo trocado): suspende e retoma
  else if (ac.state === 'running' && saida.t0 === ac.currentTime) ac.suspend().then(() => ac.resume()).catch(() => { });
  saida.t0 = ac.currentTime;
  saida.an.getFloatTimeDomainData(saida.buf);
  for (let i = 0; i < saida.buf.length; i++) if (!Number.isFinite(saida.buf[i])) { console.warn('Áudio travou (NaN): remontando a saída'); montarSaida(); AU.remontagens = (AU.remontagens || 0) + 1; break; }
}, 1000);
addEventListener('visibilitychange', () => { if (ac && !document.hidden && ac.state !== 'running') ac.resume().catch(() => { }); });
addEventListener('focus', () => { if (ac && ac.state !== 'running') ac.resume().catch(() => { }); });
function iniciar() {
  if (ac) { if (ac.state !== 'running') ac.resume().catch(() => { }); return; }
  try {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    montarSaida();
    ruidoBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = ruidoBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    atualizarVolumes(); carregarPassos(); carregarUi(); carregarTiros();
  } catch (e) { ac = null; }
}
addEventListener('pointerdown', iniciar); addEventListener('keydown', iniciar);
function atualizarVolumes() {
  if (!ac) return; const c = J.cfg || {};
  mestre.gain.value = c.volGeral ?? 0.9;
  for (const [k, ck] of Object.entries(CATS)) cats[k].gain.value = c[ck] ?? 1;
}
AU.atualizarVolumes = atualizarVolumes;
// ---------------- peças de som ----------------
function saidaEm(cat, pos) {
  const dest = cats[cat] || mestre;
  if (!pos || !Number.isFinite(pos[0]) || !Number.isFinite(pos[1]) || !Number.isFinite(pos[2])) return dest;
  // de longe abafa um pouco; de perto mantém o crack do tiro
  const dist = Math.hypot(pos[0] - ouvinte.x, pos[1] - ouvinte.y, pos[2] - ouvinte.z);
  // HRTF (3D “de fone”) é caro: só para o que está perto; longe usa o panorama simples (tiroteio com
  // metralhadora e bots criava dezenas de HRTF ao mesmo tempo e o áudio do navegador engasgava/cortava)
  const p = ac.createPanner(); p.panningModel = dist < 30 ? 'HRTF' : 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = 3; p.rolloffFactor = 1.1; p.maxDistance = 200;
  p.positionX.value = pos[0]; p.positionY.value = pos[1]; p.positionZ.value = pos[2];
  const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = Math.max(2800, Math.min(12000, 14000 / (1 + dist / 70)));
  f.connect(p); p.connect(dest); return f;
}
function ruido(freq, dur, vol, saida, tipo = 'lowpass', q = 0.8, ataque = 0.002, freq2) {
  const s = ac.createBufferSource(); s.buffer = ruidoBuf; const f = ac.createBiquadFilter(); f.type = tipo; f.Q.value = q;
  const t = ac.currentTime; f.frequency.setValueAtTime(freq, t); if (freq2) f.frequency.exponentialRampToValueAtTime(freq2, t + dur);
  const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + ataque); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
  s.connect(f); f.connect(g); g.connect(saida); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
}
function tom(freq, dur, vol, saida, tipo = 'sine', freq2, atraso = 0) {
  const o = ac.createOscillator(); o.type = tipo; const g = ac.createGain(), t = ac.currentTime + atraso;
  o.frequency.setValueAtTime(freq, t); if (freq2) o.frequency.exponentialRampToValueAtTime(freq2, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
  o.connect(g); g.connect(saida); o.start(t); o.stop(t + dur + 0.05);
}
const depois = (ms, f) => setTimeout(f, ms);
const pendentes = new Map(); // sons em etapas que podem ser cortados (recarga cancelada)
// ---------------- passos gravados (Kenney Impact Sounds, CC0) ----------------
const PASSOS = {}, GRUPO_PASSO = { chao: 'concrete', grama: 'grass', terra: 'snow', areia: 'snow', madeira: 'wood' };
function carregarPassos() {
  for (const g of ['concrete', 'grass', 'snow', 'wood']) {
    PASSOS[g] = [];
    for (let i = 0; i < 5; i++) fetch(`sons/passos/footstep_${g}_00${i}.ogg`).then(r => r.ok ? r.arrayBuffer() : Promise.reject()).then(b => ac.decodeAudioData(b)).then(buf => PASSOS[g].push(buf)).catch(() => {});
  }
}
// ---------------- UI gravada (Kenney Interface Sounds, CC0) ----------------
const UI = {}, UI_MAP = {
  clique: ['click_001', 'click_002', 'click_003'],
  item: ['pluck_001', 'pluck_002'],
  troca: ['switch_001', 'switch_002'],
  nivel: ['confirmation_001', 'confirmation_002'],
  moeda: ['bong_001'],
  curado: ['confirmation_002'],
  tablet: ['maximize_001'],
  semBala: ['error_001'],
};
function carregarUi() {
  const nomes = new Set();
  for (const lista of Object.values(UI_MAP)) for (const n of lista) nomes.add(n);
  for (const n of nomes) fetch(`sons/ui/${n}.ogg`).then(r => r.ok ? r.arrayBuffer() : Promise.reject()).then(b => ac.decodeAudioData(b)).then(buf => { UI[n] = buf; }).catch(() => {});
}
function tocarUi(nome, vol, saida) {
  const lista = UI_MAP[nome]; if (!lista) return false;
  const prontos = lista.map(n => UI[n]).filter(Boolean); if (!prontos.length) return false;
  tocarAmostra(prontos[Math.floor(Math.random() * prontos.length)], vol * 2.4, saida, 0.92 + Math.random() * 0.16);
  return true;
}
function tocarAmostra(buf, vol, saida, taxa = 1) {
  if (!Number.isFinite(vol) || !Number.isFinite(taxa)) return;
  const s = ac.createBufferSource(); s.buffer = buf; s.playbackRate.value = taxa;
  const g = ac.createGain(); g.gain.value = vol; s.connect(g); g.connect(saida); s.start();
}
// ---------------- tiros gravados (Free Firearm Sound Library, CC0) ----------------
const TIROS = {}, TIRO_ALT = { pistola: ['pistola', 'pistola_b'], rifle: ['rifle', 'rifle_b'], dourada: ['dourada', 'rifle_b'] };
function carregarTiros() {
  const nomes = ['pistola', 'pistola_b', 'pistolaAuto', 'revolver', 'smg', 'smgTatica', 'escopeta', 'escopetaAuto', 'rifle', 'rifle_b', 'fuzilTatico', 'dourada', 'sniper', 'sniperPesada', 'metralhadora', 'torreta'];
  for (const n of nomes) fetch(`sons/tiros/${n}.ogg`).then(r => r.ok ? r.arrayBuffer() : Promise.reject()).then(b => ac.decodeAudioData(b)).then(buf => { TIROS[n] = buf; }).catch(() => {});
}
function tocarTiroGravado(arma, vol, pos) {
  const alts = TIRO_ALT[arma] || [arma];
  const prontos = alts.map(n => TIROS[n]).filter(Boolean);
  if (!prontos.length && TIROS.pistola) prontos.push(TIROS.pistola);
  if (!prontos.length) return false;
  const o = saidaEm('tiros', pos);
  // EQ leve: presença no crack, sem o muro de filtro que abafava
  const hs = ac.createBiquadFilter(); hs.type = 'highshelf'; hs.frequency.value = 5000; hs.gain.value = -1.5;
  const g = ac.createGain(); const t = ac.currentTime;
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol * 1.45, t + 0.004); g.gain.exponentialRampToValueAtTime(vol * 0.95, t + 0.06);
  hs.connect(g); g.connect(o);
  tocarAmostra(prontos[Math.floor(Math.random() * prontos.length)], 1, hs, 0.97 + Math.random() * 0.06);
  if (pos) depois(100 + Math.random() * 70, () => ruido(900, 0.28, vol * 0.05, saidaEm('tiros', pos), 'bandpass', 0.6, 0.04));
  return true;
}
// ---------------- catálogo ----------------
const TIRO = {
  pistola: [2600, 0.16, 1, 180, 0.08], smg: [3200, 0.09, 0.85, 160, 0.05], escopeta: [1100, 0.42, 1.5, 90, 0.2],
  rifle: [2100, 0.18, 1.1, 140, 0.1], sniper: [900, 0.7, 1.5, 70, 0.4], dourada: [2400, 0.16, 1.05, 300, 0.08],
  revolver: [1500, 0.3, 1.35, 110, 0.18], pistolaAuto: [2900, 0.11, 0.9, 200, 0.05], smgTatica: [2900, 0.1, 0.85, 150, 0.05], escopetaAuto: [1200, 0.36, 1.35, 95, 0.16],
  fuzilTatico: [1900, 0.2, 1.15, 130, 0.12], sniperPesada: [700, 0.85, 1.7, 55, 0.5], metralhadora: [1700, 0.2, 1.2, 100, 0.1],
  torreta: [3000, 0.08, 0.8, 210, 0.05],
};
function tocar(nome, vol, pos, extra) {
  if (!ac || !(vol > 0.01) || !Number.isFinite(vol)) return; // volume inválido (NaN) não chega no mixer
  if (pos && !(Number.isFinite(pos[0]) && Number.isFinite(pos[1]) && Number.isFinite(pos[2]))) pos = null;
  // limite de vozes: no pico de um tiroteio os sons de longe são descartados (os seus e os perto continuam)
  const agoraA = ac.currentTime; while (vozes.length && vozes[0] < agoraA) vozes.shift();
  if (pos && vozes.length > 40 && Math.hypot(pos[0] - ouvinte.x, pos[2] - ouvinte.z) > 12) return;
  vozes.push(agoraA + 0.5);
  const V = 0.25 * vol;
  if (nome.startsWith('tiro_')) {
    const arma = nome.slice(5);
    if (tocarTiroGravado(arma, V * 1.15, pos)) return;
    const [fq, dur, k, tf, cauda] = TIRO[arma] || TIRO.pistola, o = saidaEm('tiros', pos);
    const kk = k * 0.9, fqS = Math.min(fq, 3200);
    ruido(fqS, dur, V * kk, o); tom(tf, dur * 0.5, V * 0.4 * kk, o, 'triangle', tf * 0.35);
    ruido(400, dur + cauda, V * 0.28 * kk, o, 'lowpass', 0.5, 0.014);
    if (pos) depois(120 + Math.random() * 80, () => ruido(520, 0.4 + cauda, V * 0.09 * kk, saidaEm('tiros', pos), 'lowpass', 0.4, 0.07));
    return;
  }
  const s = c => saidaEm(c, pos);
  if (tocarUi(nome, V, s('interface'))) return;
  switch (nome) {
    case 'passo': { const lista = PASSOS[GRUPO_PASSO[extra] || 'concrete']; if (lista && lista.length) { tocarAmostra(lista[Math.floor(Math.random() * lista.length)], V * 0.85, s('passos'), 0.88 + Math.random() * 0.24); break; } }
    // eslint-disable-next-line no-fallthrough
    case 'passoSint': { const o = s('passos'), grama = extra === 'grama', terra = extra === 'terra'; ruido(grama ? 900 : terra ? 650 : 1500, grama ? 0.11 : 0.07, V * 0.22, o, grama ? 'bandpass' : 'lowpass', grama ? 1.2 : 0.7); if (!grama) tom(110 + Math.random() * 30, 0.05, V * 0.1, o, 'sine', 70); if (grama) ruido(3800, 0.06, V * 0.06, o, 'highpass'); break; }
    case 'pulo': ruido(500, 0.12, V * 0.2, s('passos')); break;
    case 'pouso': { const o = s('passos'); ruido(300, 0.18, V * 0.35, o); tom(80, 0.1, V * 0.2, o, 'sine', 50); break; }
    case 'respira': ruido(1200, 0.45, V * 0.12, s('passos'), 'bandpass', 2, 0.15); break;
    case 'miraIn': case 'miraOut': break; // ADS sem clique de UI
    case 'recarga': { // tirar o pente, encaixar o novo, puxar o ferrolho: no tempo da recarga da arma (extra.dur), cancelável (extra.chave)
      const o = s('tiros'), d = Math.max(0.4, (extra && extra.dur) || 1.2) * 1000, ch = extra && extra.chave; if (ch) AU.pararSom(ch);
      const ts = [depois(d * 0.08, () => { tom(900, 0.04, V * 0.5, o, 'square'); ruido(1600, 0.05, V * 0.35, o, 'bandpass', 3); }),
        depois(d * 0.55, () => { ruido(1400, 0.06, V * 0.55, o, 'bandpass', 3); tom(420, 0.04, V * 0.4, o, 'square'); }),
        depois(d * 0.86, () => { tom(600, 0.05, V * 0.6, o, 'square'); ruido(2200, 0.04, V * 0.4, o, 'highpass'); })];
      if (ch) pendentes.set(ch, ts); break; }
    case 'recargaFase': break; // as etapas já tocam dentro de "recarga" (no tempo da arma)
    case 'semBala': tom(2400, 0.03, V * 0.5, s('tiros'), 'square'); break;
    case 'troca': { // troca de arma: pegar/sacar (metal + tecido)
      const o = s('interface');
      ruido(700, 0.07, V * 0.4, o, 'bandpass', 2.2, 0.004, 1400);
      tom(220, 0.055, V * 0.32, o, 'triangle', 160);
      ruido(2800, 0.045, V * 0.22, o, 'highpass', 0.8, 0.02);
      tom(880, 0.03, V * 0.18, o, 'square', 0, 0.05);
      break;
    }
    case 'hit': tom(1200, 0.05, V * 0.7, s('interface'), 'square', 900); break;
    case 'pino': { const o = s('efeitos'); tom(2600, 0.03, V * 0.5, o, 'square', 1800); ruido(5000, 0.05, V * 0.3, o, 'highpass', 1, 0.002); tom(1400, 0.04, V * 0.4, o, 'triangle', 0, 0.09); break; }
    case 'tic': tom(1900, 0.025, V * 0.45, s('interface'), 'square'); break;
    case 'quiqueParede': tom(1700, 0.05, V * 0.7, s('efeitos'), 'triangle', 900); tom(2600, 0.04, V * 0.35, s('efeitos'), 'square', 0, 0.01); break;
    case 'zumbidoLongo': { const o = s('efeitos'); tom(3900, 1.2, V * 0.16, o, 'sine', 3700); break; }
    case 'choque': { const o = s('efeitos'); ruido(4200, 0.25, V * 0.7, o, 'bandpass', 4, 0.003); tom(120, 0.2, V * 0.5, o, 'sawtooth', 60); break; }
    case 'tranca': { const o = s('efeitos'); tom(300, 0.08, V * 0.7, o, 'square', 140); ruido(900, 0.12, V * 0.6, o, 'bandpass', 2, 0.002); break; }
    case 'destranca': { const o = s('efeitos'); tom(180, 0.06, V * 0.6, o, 'square', 320); ruido(1300, 0.1, V * 0.5, o, 'bandpass', 2, 0.002); break; }
    case 'pegar': { const o = s('interface'); ruido(2400, 0.05, V * 0.35, o, 'bandpass', 2); tom(880, 0.05, V * 0.35, o, 'triangle', 0, 0.03); break; }
    case 'colete': tom(900, 0.05, V * 0.6, s('interface'), 'triangle', 700); ruido(3000, 0.03, V * 0.3, s('interface'), 'highpass'); break;
    case 'quebraColete': { const o = s('interface'); ruido(2600, 0.16, V * 0.8, o, 'bandpass', 2, 0.005, 900); tom(500, 0.12, V * 0.6, o, 'sawtooth', 220); break; }
    case 'barreira': { const o = s('efeitos'); ruido(260, 0.22, V * 0.9, o, 'lowpass', 1, 0.01, 120); tom(110, 0.18, V * 0.7, o, 'sine', 70); break; }
    case 'cabeca': tom(1800, 0.07, V * 0.9, s('interface'), 'square', 1400); tom(2400, 0.06, V * 0.6, s('interface'), 'square', 0, 0.04); break;
    case 'dor': { const o = s('efeitos'); tom(160, 0.12, V * 0.8, o, 'sine', 90); ruido(400, 0.1, V * 0.5, o); break; }
    case 'zumbido': ruido(1800, 0.26, V * 0.18, s('tiros'), 'bandpass', 2.2, 0.03, 750); break;
    case 'kill': tom(660, 0.09, V, s('interface'), 'triangle'); tom(990, 0.14, V, s('interface'), 'triangle', 0, 0.08); break;
    case 'morte': tom(300, 0.5, V, s('interface'), 'sawtooth', 80); break;
    case 'boom': { const o = s('tiros'); ruido(320, 1.4, V * 1.6, o); tom(55, 0.75, V * 1.1, o, 'sine', 26); depois(200, () => ruido(220, 1.4, V * 0.5, saidaEm('tiros', pos), 'lowpass', 0.5, 0.1)); break; }
    case 'quebra': ruido(700, 0.35, V, s('efeitos')); ruido(2500, 0.2, V * 0.4, s('efeitos'), 'highpass'); break;
    case 'vidro': { const o = s('efeitos'); ruido(5200, 0.3, V, o, 'highpass'); for (let i = 0; i < 4; i++) tom(2500 + Math.random() * 3000, 0.12, V * 0.25, o, 'triangle', 0, i * 0.04); break; }
    case 'moeda': tom(1300, 0.07, V * 0.6, s('interface'), 'square'); tom(1950, 0.12, V * 0.6, s('interface'), 'square', 0, 0.06); break;
    case 'nivel': [523, 659, 784, 1046].forEach((f, i) => tom(f, 0.22, V, s('interface'), 'triangle', 0, i * 0.09)); break;
    case 'alerta': for (let i = 0; i < 3; i++) tom(i % 2 ? 520 : 780, 0.14, V * 0.8, s('interface'), 'square', 0, i * 0.16); break;
    case 'evento': tom(440, 0.15, V * 0.7, s('interface'), 'triangle'); tom(660, 0.25, V * 0.7, s('interface'), 'triangle', 0, 0.12); break;
    case 'batida': { const o = s('carro'); ruido(260, 0.5, V * 1.8, o); tom(70, 0.3, V, o, 'square', 40); ruido(3000, 0.3, V * 0.5, o, 'highpass'); break; }
    case 'buzina': { const o = s('carro'); tom(410, 0.45, V * 0.7, o, 'square'); tom(520, 0.45, V * 0.5, o, 'square'); break; }
    case 'porta': { const o = s('carro'); ruido(900, 0.08, V * 0.6, o); depois(90, () => { ruido(400, 0.14, V * 0.8, saidaEm('carro', pos)); tom(120, 0.08, V * 0.5, saidaEm('carro', pos), 'sine'); }); break; }
    case 'alertaGas': for (let i = 0; i < 3; i++) tom(1100, 0.09, V * 0.55, s('interface'), 'square', 0, i * 0.18); break;
    case 'motorMorre': { const o = s('carro'); tom(90, 0.9, V * 0.8, o, 'sawtooth', 30); ruido(300, 0.6, V * 0.5, o); break; }
    case 'engasga': { const o = s('carro'); for (let i = 0; i < 3; i++) { tom(70, 0.08, V * 0.6, o, 'sawtooth', 45, i * 0.12); ruido(400, 0.06, V * 0.4, saidaEm('carro', pos)); } break; }
    case 'fumacaSai': { const o = s('efeitos'); ruido(1800, 2.6, V * 0.6, o, 'bandpass', 0.6, 0.05, 500); ruido(400, 2.0, V * 0.4, o, 'lowpass', 0.5, 0.1); break; }
    case 'abastece': ruido(900, 1.2, V * 0.35, s('efeitos'), 'bandpass', 2, 0.1, 600); tom(180, 1.0, V * 0.12, s('efeitos'), 'sine', 260); break;
    case 'splash': { const o = s('efeitos'); ruido(1200, 0.6, V * 1.1, o, 'lowpass', 0.6, 0.01, 300); ruido(4000, 0.35, V * 0.5, o, 'highpass'); break; }
    case 'derrapa': ruido(2200, 0.35, V * 0.5, s('carro'), 'bandpass', 4, 0.05); break;
    case 'reparo': for (let i = 0; i < 3; i++) depois(i * 110, () => ruido(1800, 0.06, V * 0.6, saidaEm('efeitos', pos), 'bandpass', 4)); break;
    case 'quique': tom(900, 0.04, V * 0.6, s('efeitos'), 'triangle', 500); break;
    case 'item': { // coletar / mover item: “ploc” de loot
      const o = s('interface');
      tom(520, 0.035, V * 0.28, o, 'sine', 380);
      tom(980, 0.05, V * 0.45, o, 'triangle', 0, 0.02);
      tom(1480, 0.07, V * 0.32, o, 'sine', 1100, 0.045);
      ruido(2200, 0.05, V * 0.16, o, 'bandpass', 2.5, 0.01, 4200);
      break;
    }
    case 'mochilaAbre': ruido(2500, 0.28, V * 0.45, s('interface'), 'bandpass', 3, 0.02, 5000); break; // zíper
    case 'mochilaFecha': ruido(4500, 0.22, V * 0.4, s('interface'), 'bandpass', 3, 0.02, 2200); break;
    case 'bauAbre': { const o = s('interface'); tom(120, 0.5, V * 0.35, o, 'sawtooth', 70); ruido(900, 0.35, V * 0.3, o, 'bandpass', 5, 0.1); tom(1400, 0.03, V * 0.4, o, 'square'); break; } // rangido + trinco
    case 'bauFecha': { const o = s('interface'); ruido(300, 0.18, V * 0.9, o); tom(90, 0.12, V * 0.5, o, 'sine', 60); break; }
    case 'bandagem': for (let i = 0; i < 5; i++) depois(i * 140, () => ruido(3500, 0.09, V * 0.4, saidaEm('efeitos', pos), 'bandpass', 2)); break; // fita rasgando
    case 'kit': { ruido(2500, 0.25, V * 0.4, s('efeitos'), 'bandpass', 3, 0.02, 4500); depois(500, () => ruido(6000, 0.6, V * 0.3, saidaEm('efeitos', pos), 'highpass', 0.7, 0.05)); break; } // zíper + spray
    case 'curado': tom(880, 0.12, V * 0.4, s('interface'), 'sine'); tom(1320, 0.18, V * 0.35, s('interface'), 'sine', 0, 0.1); break;
    case 'granada': tom(1500, 0.04, V * 0.5, s('efeitos'), 'square'); ruido(1200, 0.12, V * 0.3, s('efeitos')); break;
    case 'c4bip': tom(2000, 0.06, V * 0.5, s('efeitos'), 'square'); break;
    // torreta remota
    case 'montaTorreta': { const o = s('efeitos'); for (let i = 0; i < 3; i++) depois(i * 130, () => { ruido(1600, 0.07, V * 0.7, saidaEm('efeitos', pos), 'bandpass', 4); tom(220 + i * 60, 0.05, V * 0.4, saidaEm('efeitos', pos), 'square'); }); depois(450, () => tom(880, 0.12, V * 0.5, saidaEm('efeitos', pos), 'triangle', 1320)); break; }
    case 'travaBip': { const o = s('efeitos'); tom(1760, 0.07, V * 0.8, o, 'square'); tom(1760, 0.07, V * 0.8, o, 'square', 0, 0.12); break; } // bip duplo: travou em alguém
    case 'giroTorreta': ruido(900, 0.12, V * 0.35, s('efeitos'), 'bandpass', 6, 0.01, 1400); tom(95, 0.1, V * 0.25, s('efeitos'), 'sawtooth', 110); break;
    case 'torretaQuebra': { const o = s('efeitos'); ruido(2600, 0.5, V * 0.9, o, 'highpass'); for (let i = 0; i < 5; i++) tom(1800 + Math.random() * 2500, 0.08, V * 0.3, o, 'square', 0, i * 0.05); ruido(300, 0.7, V * 1.2, o); tom(70, 0.5, V, o, 'sine', 35); break; }
    case 'torretaDesliga': tom(660, 0.25, V * 0.5, s('efeitos'), 'triangle', 220); break;
    case 'tablet': { const o = s('interface'); tom(1200, 0.05, V * 0.5, o, 'sine'); tom(1600, 0.08, V * 0.5, o, 'sine', 0, 0.06); ruido(5000, 0.15, V * 0.12, o, 'highpass'); break; }
  }
}
AU.som = (nome, vol = 1, extra) => tocar(nome, vol, null, extra);
AU.pararSom = ch => { const l = pendentes.get(ch); if (l) { l.forEach(clearTimeout); pendentes.delete(ch); } };
// x, y em px do servidor; z em px (altura)
AU.somEm = (nome, x, y, z = 40, vol = 1, extra) => { if (!ac) return; tocar(nome, vol, [x * S.ESC, z * S.ESC, y * S.ESC], extra); };
// ouvinte = câmera
const ouvinte = { x: 0, y: 0, z: 0 };
AU.ouvinte = function (pos, frente) {
  if (!ac || !Number.isFinite(pos.x) || !Number.isFinite(pos.y) || !Number.isFinite(pos.z) || !Number.isFinite(frente.x) || !Number.isFinite(frente.z)) return; const L = ac.listener, t = ac.currentTime;
  ouvinte.x = pos.x; ouvinte.y = pos.y; ouvinte.z = pos.z;
  if (L.positionX) { L.positionX.setTargetAtTime(pos.x, t, 0.02); L.positionY.setTargetAtTime(pos.y, t, 0.02); L.positionZ.setTargetAtTime(pos.z, t, 0.02); L.forwardX.setTargetAtTime(frente.x, t, 0.02); L.forwardY.setTargetAtTime(frente.y, t, 0.02); L.forwardZ.setTargetAtTime(frente.z, t, 0.02); L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0; }
  else { L.setPosition(pos.x, pos.y, pos.z); L.setOrientation(frente.x, frente.y, frente.z, 0, 1, 0); }
};
// ---------------- motores dos carros (contínuos) ----------------
AU.motor = function (id, ligado, x, y, vel, acel, meu) {
  if (!ac) return;
  if (!Number.isFinite(vel)) vel = 0; if (!Number.isFinite(acel)) acel = 0;
  let m = motores.get(id);
  if (!m && ligado) {
    const o = ac.createOscillator(), o2 = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain();
    o.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; g.gain.value = 0;
    const pan = ac.createPanner(); pan.panningModel = 'HRTF'; pan.distanceModel = 'inverse'; pan.refDistance = 3; pan.rolloffFactor = 1.6;
    o.connect(f); o2.connect(f); f.connect(g); g.connect(pan); pan.connect(cats.carro); o.start(); o2.start();
    m = { o, o2, f, g, pan }; motores.set(id, m);
  }
  if (!m) return;
  const t = ac.currentTime, rpm = Math.min(1, Math.abs(vel) / 800), marcha = (rpm * 4) % 1;
  m.o.frequency.setTargetAtTime(38 + marcha * 55 + rpm * 30, t, 0.08); m.o2.frequency.setTargetAtTime(19 + marcha * 27 + rpm * 15, t, 0.08);
  // motor mais baixo (era alto demais e cansava): metade do volume e menos chiado agudo
  m.f.frequency.setTargetAtTime(300 + Math.abs(acel) * 450 + rpm * 380, t, 0.1);
  m.g.gain.setTargetAtTime(ligado ? (meu ? 0.028 : 0.04) + Math.abs(acel) * 0.018 : 0, t, 0.15);
  if (!meu && !(Number.isFinite(x) && Number.isFinite(y))) return;
  if (meu) { m.pan.positionX.value = ouvinte.x; m.pan.positionY.value = ouvinte.y - 1; m.pan.positionZ.value = ouvinte.z; }
  else { m.pan.positionX.value = x * S.ESC; m.pan.positionY.value = 0.6; m.pan.positionZ.value = y * S.ESC; }
  m.visto = performance.now();
};
AU.limparMotores = function () { const agora = performance.now(); for (const [id, m] of motores) if (agora - m.visto > 1500) { m.g.gain.value = 0; try { m.o.stop(); m.o2.stop(); } catch (e) { } motores.delete(id); } };
// ---------------- ambiente ----------------
AU.ambiente = function (ligado, noite, perto) {
  if (!ac) return;
  if (!ambiente && ligado) {
    const s = ac.createBufferSource(); s.buffer = ruidoBuf; s.loop = true;
    const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420; const g = ac.createGain(); g.gain.value = 0;
    s.connect(f); f.connect(g); g.connect(cats.ambiente); s.start();
    const s2 = ac.createBufferSource(); s2.buffer = ruidoBuf; s2.loop = true; const f2 = ac.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = 120; const g2 = ac.createGain(); g2.gain.value = 0;
    s2.connect(f2); f2.connect(g2); g2.connect(cats.ambiente); s2.start(0.7);
    ambiente = { g, f, g2, prox: 0 };
  }
  if (!ambiente) return;
  const t = ac.currentTime;
  ambiente.g.gain.setTargetAtTime(ligado ? 0.05 + Math.sin(t * 0.3) * 0.02 : 0, t, 0.5); // vento
  ambiente.f.frequency.setTargetAtTime(350 + Math.sin(t * 0.17) * 150, t, 0.5);
  ambiente.g2.gain.setTargetAtTime(ligado ? 0.06 : 0, t, 0.5); // cidade ao longe
  if (!ligado || t < ambiente.prox) return;
  ambiente.prox = t + 0.6 + Math.random() * 2.5;
  const ang = Math.random() * Math.PI * 2, d = 25 + Math.random() * 40;
  const pos = [ouvinte.x + Math.cos(ang) * d, 6, ouvinte.z + Math.sin(ang) * d], o = saidaEm('ambiente', pos);
  if (noite) { for (let i = 0; i < 6; i++) tom(4200 + Math.random() * 300, 0.04, 0.05, o, 'sine', 0, i * 0.07); } // grilo
  else if (Math.random() < 0.7) { const f0 = 2500 + Math.random() * 2000; for (let i = 0; i < 2 + Math.floor(Math.random() * 3); i++) tom(f0, 0.09, 0.05, o, 'sine', f0 * (1.3 + Math.random() * 0.3), i * 0.13); } // pássaro
  if (Math.random() < 0.04) { const o2 = saidaEm('ambiente', [ouvinte.x + 90, 4, ouvinte.z + 60]); for (let i = 0; i < 4; i++) tom(700, 0.45, 0.04, o2, 'sine', 1000, i * 0.5); } // sirene longe
};
// ---------------- passos dos outros (escutar inimigos chegando) ----------------
AU.superficie = function (x, y) {
  if (!J.mapa) return 'chao'; const f = S.floorAt(J.mapa, x, y);
  return f === 0 ? 'grama' : f === 10 || f === 8 ? 'terra' : f === 12 ? 'areia' : f === 2 || f === 9 ? 'madeira' : 'chao';
};
setInterval(atualizarVolumes, 500);
})();
