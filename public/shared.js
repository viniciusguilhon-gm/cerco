'use strict';
// CERCO: código compartilhado entre o servidor (Node) e o navegador.
// Mapa, itens, armas e a física (jogador a pé e carro). Os dois lados rodam a mesma conta,
// assim o seu boneco e o seu carro respondem na hora e o servidor confere.
(function (raiz) {
const S = {};
S.TILE = 40; S.W = 200; S.H = 120; S.TW = 96; S.TH = 64; S.OX = 52; S.OY = 28; S.R = 14; S.TICK = 30; S.DT = 1 / 30; S.ESC = 0.03; // 1 px = 3 cm → 200×120 tiles = 240×144 m
S.MW = S.W * S.TILE; S.MH = S.H * S.TILE;
S.MAPA_VER = 9;
// bases nos extremos Oeste/Leste: coluna absoluta onde começa a base da esquerda; a da direita é o espelho
S.BX = 8;
// POIs no eixo central (mesma distância das duas bases). Coordenadas locais da cidade (somar OX/OY).
// cx = (x0+x1)/2 = 47.5 → absoluto OX+47.5 = 99.5 = eixo do espelho (W-1)/2
S.POSTO_L = { x0: 38, y0: 11, x1: 57, y1: 18, cx: 47.5, cy: 14.5 };  // de frente para a avenida norte (entra direto da rua)   // rota norte
S.PRACA_L = { x0: 38, y0: 19, x1: 57, y1: 26, cx: 47.5, cy: 22.5 };     // praça central (drops)
S.BANCO_L = { x0: 38, y0: 36, x1: 57, y1: 45, cx: 47.5, cy: 40.5 };   // logo abaixo da rotatória   // setor urbano, adjacente à praça
S.DESM_L = { x0: 38, y0: 46, x1: 57, y1: 52, cx: 47.5, cy: 49 };     // pátio aberto para a avenida sul    // rota sul
S.PREP = 45;          // segundos de preparação no começo de cada sessão (bases fechadas)
S.NOMES_TIMES = ['Tubarões', 'Escorpiões'];
// tipos de sólido: 0 livre, 1 parede do mapa, 2 parede construída, 3 porta construída, 4 baixo (sacos, bomba de gasolina: dá para pular), 5 janela
// alturas em px (1 px = 3 cm)
S.ALT = { 1: 140, 2: 83, 3: 83, 4: 30, 5: 140, 6: 110, 7: 0 };  // paredes de 4,2 m (pé-direito mais alto)  // 6 árvore, 7 água
S.JANELA = [30, 78];  // a bala passa pela janela entre 0,9 m e 2,34 m (dá para atirar em pé e agachado)
// ~60% das janelas ficam abertas (sem vidro): dá para atirar pelo vão; sorteio fixo pelo tile
S.janelaAberta = i => ((Math.imul(i, 2654435761) >>> 0) % 5) < 3;
// chão: 0 grama, 1 rua, 2 casa, 3 base Tubarões, 4 base Escorpiões, 5 banco, 6 calçada, 7 posto, 8 desmanche, 9 garagem, 10 terra
S.CHAO = { GRAMA: 0, RUA: 1, CASA: 2, BASE0: 3, BASE1: 4, BANCO: 5, CALCADA: 6, POSTO: 7, DESMANCHE: 8, GARAGEM: 9, TERRA: 10, AGUA: 11, AREIA: 12, TUNEL: 13 };

// ---------------- itens ----------------
// cat = categoria (munição própria); base = modelo 3D de partida; rajada = tiros por clique
// m = metros (1 px = 3 cm). ideal = até onde dá 100% do dano; max = onde chega no dano mínimo (minPct);
// depois do max fica no mínimo (as dozes zeram). alc = até onde a bala voa. hs = multiplicador de cabeça.
// cad = segundos entre tiros (tiros/s = 1/cad). Referência: Free Fire, Fortnite, CS2, Battlefield.
const M = m => Math.round(m / 0.03);
S.ARMAS = {
  pistola:      { nome: 'Pistola 9mm',          cat: 'pistola', base: 'pistola',  dmg: 22, cad: 1 / 4.5,  vel: 2600,  pente: 12,  rec: 1.3, disp: 0.022, ideal: 16,  max: 36,  minPct: 0.55, alc: M(200), balas: 1, mun: 'leve',       coice: 0.035, auto: false },
  revolver:     { nome: 'Revólver .357',        cat: 'pistola', base: 'revolver', dmg: 45, cad: 1 / 1.8,  vel: 3000,  pente: 6,   rec: 2.2, disp: 0.012, ideal: 22,  max: 45,  minPct: 0.65, alc: M(200), balas: 1, mun: 'leve',       coice: 0.08,  auto: false, hs: 2.1 },
  pistolaAuto:  { nome: 'Pistola Automática',   cat: 'pistola', base: 'pistola',  dmg: 15, cad: 1 / 11.5, vel: 2500,  pente: 20,  rec: 1.5, disp: 0.045, ideal: 12,  max: 28,  minPct: 0.45, alc: M(200), balas: 1, mun: 'leve',       coice: 0.02,  auto: true },
  smg:          { nome: 'Submetralhadora',      cat: 'smg',     base: 'smg',      dmg: 15, cad: 1 / 12.8, vel: 2600,  pente: 30,  rec: 1.8, disp: 0.05,  ideal: 15,  max: 34,  minPct: 0.45, alc: M(200), balas: 1, mun: 'mun_smg',    coice: 0.016, auto: true },
  smgTatica:    { nome: 'Submetralhadora Tática', cat: 'smg',   base: 'smg',      dmg: 17, cad: 1 / 11.5, vel: 2800,  pente: 35,  rec: 2.0, disp: 0.036, ideal: 20,  max: 40,  minPct: 0.50, alc: M(200), balas: 1, mun: 'mun_smg',    coice: 0.015, auto: true },
  escopeta:     { nome: 'Doze de Bomba',        cat: 'doze',    base: 'escopeta', dmg: 12, cad: 1 / 1.1,  vel: 2200,  pente: 6,   rec: 2.4, disp: 0.11,  ideal: 7,   max: 15,  minPct: 0,    alc: M(15),  balas: 8, mun: 'cartucho',   coice: 0.09,  auto: false },
  escopetaAuto: { nome: 'Doze Automática',      cat: 'doze',    base: 'escopeta', dmg: 9,  cad: 1 / 2.8,  vel: 2200,  pente: 8,   rec: 2.8, disp: 0.13,  ideal: 6,   max: 13,  minPct: 0,    alc: M(13),  balas: 8, mun: 'cartucho',   coice: 0.07,  auto: true },
  rifle:        { nome: 'Fuzil de Assalto',     cat: 'fuzil',   base: 'rifle',    dmg: 26, cad: 1 / 8.5,  vel: 3600,  pente: 30,  rec: 2.2, disp: 0.03,  ideal: 42,  max: 85,  minPct: 0.75, alc: M(230), balas: 1, mun: 'pesada',     coice: 0.024, auto: true },
  fuzilTatico:  { nome: 'Fuzil Tático (rajada)', cat: 'fuzil',  base: 'rifle',    dmg: 29, cad: 1 / 2.8,  vel: 3900,  pente: 30,  rec: 2.3, disp: 0.02,  ideal: 52,  max: 98,  minPct: 0.80, alc: M(230), balas: 1, mun: 'pesada',     coice: 0.02,  auto: false, rajada: 3, intervalo: 0.07 },
  sniper:       { nome: 'Sniper de Ferrolho',   cat: 'sniper',  base: 'sniper',   dmg: 90, cad: 1 / 0.8,  vel: 0,     pente: 5,   rec: 2.8, disp: 0.002, ideal: 140, max: 260, minPct: 0.90, alc: M(300), balas: 1, mun: 'mun_sniper', coice: 0.12,  auto: false, hs: 2.0, quadril: 0.06 },
  sniperPesada: { nome: 'Sniper Pesada',        cat: 'sniper',  base: 'sniper',   dmg: 115, cad: 1 / 0.5, vel: 0,     pente: 4,   rec: 3.4, disp: 0.002, ideal: 160, max: 280, minPct: 0.95, alc: M(320), balas: 1, mun: 'mun_sniper', coice: 0.16,  auto: false, hs: 2.0, quadril: 0.07 },
  metralhadora: { nome: 'Metralhadora',         cat: 'metralhadora', base: 'rifle', dmg: 23, cad: 1 / 10.5, vel: 3400, pente: 100, rec: 5.0, disp: 0.055, ideal: 38,  max: 78,  minPct: 0.70, alc: M(230), balas: 1, mun: 'mun_mg',     coice: 0.02,  auto: true, pesada: true },
  dourada:      { nome: 'Fuzil Dourado',        cat: 'fuzil',   base: 'rifle',    dmg: 36, cad: 1 / 9.5,  vel: 3800,  pente: 40,  rec: 1.9, disp: 0.024, ideal: 55,  max: 105, minPct: 0.80, alc: M(230), balas: 1, mun: 'pesada',     coice: 0.02,  auto: true, rarFixa: 4 },
};
// sniper: vel 0 = instantânea (o tiro percorre todo o alcance no mesmo passo do servidor, igual ao traçante)
for (const a of Object.values(S.ARMAS)) if (!a.vel) a.vel = a.alc / S.DT;
// dano pela distância (metros): 100% até o ideal, cai em linha reta até o mínimo no max; depois fica no mínimo
// (dozes: os chumbos se espalham e não ferem mais depois do max)
S.calcularDanoPorDistancia = function (arma, m) {
  const a = typeof arma === 'string' ? S.ARMAS[arma] : arma; if (!a || a.ideal == null) return 1;
  if (m <= a.ideal) return 1;
  if (m >= a.max) return a.cat === 'doze' ? 0 : a.minPct;
  return 1 - (1 - a.minPct) * (m - a.ideal) / (a.max - a.ideal);
};
// precisão por movimento e mira, por categoria: ads = mirando (sniper parada mirando é exata),
// anda/corre/ar = penalidade andando, correndo e no ar
S.DISP_CAT = {
  sniper:       { ads: 0,    anda: 1.6,  corre: 2.2, ar: 2.2 },
  fuzil:        { ads: 0.30, anda: 1.35, corre: 1.9, ar: 2.0 },
  metralhadora: { ads: 0.40, anda: 1.4,  corre: 2.0, ar: 2.2 },
  smg:          { ads: 0.45, anda: 1.15, corre: 1.4, ar: 1.4 },
  pistola:      { ads: 0.45, anda: 1.2,  corre: 1.5, ar: 1.6 },
  doze:         { ads: 0.80, anda: 1.0,  corre: 1.1, ar: 1.2 },
};
// abertura da mira (radianos) de quem atira agora. p: { inp.ads, vx, vy, chao, agach, correndo, bloom, ultTiroT }
S.dispersao = function (a, p, agora) {
  const c = S.DISP_CAT[a.cat] || S.DISP_CAT.fuzil, vel = Math.hypot(p.vx || 0, p.vy || 0), ads = !!(p.inp && p.inp.ads);
  const parado = vel < 40 && p.chao !== false;
  if (a.cat === 'sniper' && ads && parado) return 0; // luneta parada: 100% no centro da cruz
  let mov = 1;
  if (p.chao === false) mov = c.ar; else if (p.correndo) mov = c.corre; else if (vel >= 40) mov = 1 + (c.anda - 1) * Math.min(1, vel / 200);
  const base = a.cat === 'sniper' && !ads ? (a.quadril || 0.06) : a.disp * (ads ? c.ads : 1);
  const descansado = agora - (p.ultTiroT ?? -9) > S.RAJADA.janela;
  return base * mov * (p.agach ? 0.7 : 1) * (descansado ? 0.5 : 1) + (a.cat === 'sniper' ? 0 : (p.bloom || 0));
};
// margem do corpo para o acerto (px além do raio do boneco)
S.MARGEM_HIT = { sniper: 5, padrao: 8 };
// raridade: muda a cor e melhora a arma (dano, pente, precisão, recarga)
S.RARIDADES = [
  { nome: 'Comum',    cor: '#9ca3af', m: 1 },
  { nome: 'Incomum',  cor: '#22c55e', m: 1.05 },
  { nome: 'Raro',     cor: '#3b82f6', m: 1.10 },
  { nome: 'Épico',    cor: '#a855f7', m: 1.15 },
  { nome: 'Lendário', cor: '#f59e0b', m: 1.20 },
];
S.rarDe = s => { if (!s) return 0; const a = S.ARMAS[s.id]; if (a && a.rarFixa != null) return a.rarFixa; return Math.max(0, Math.min(4, s.r | 0)); };
const cacheStats = {};
// números de verdade da arma, já com a raridade
S.statsArma = function (id, r) {
  const a = S.ARMAS[id]; if (!a) return null; r = a.rarFixa != null ? a.rarFixa : Math.max(0, Math.min(4, r | 0));
  const k = id + r; if (cacheStats[k]) return cacheStats[k];
  const m = S.RARIDADES[r].m;
  return (cacheStats[k] = Object.assign({}, a, { r, dmg: a.dmg * m, pente: Math.round(a.pente * (1 + (m - 1) * 1.4)), disp: a.disp / m, coice: a.coice / m, rec: a.rec / Math.sqrt(m) }));
};
// sorteia a raridade: sorte 0 = perto de casa (quase tudo comum), 1 = lugar perigoso (muito mais raro)
S.sortearRaridade = function (sorte = 0) {
  // menos raro: mais incomum/raro/épico de base (antes 52% das armas vinham comuns)
  const pesos = [40 - 30 * sorte, 30, 17 + 10 * sorte, 9 + 12 * sorte, 4 + 8 * sorte].map(v => Math.max(1, v)), tot = pesos.reduce((a, b) => a + b, 0);
  let x = Math.random() * tot; for (let i = 0; i < 5; i++) { x -= pesos[i]; if (x < 0) return i; } return 0;
};
S.novaArma = (id, r) => ({ id, q: 1, r: S.ARMAS[id].rarFixa != null ? S.ARMAS[id].rarFixa : r | 0, p: S.statsArma(id, r).pente });

// ---------------- perfis cinéticos de coice (ombro / arma / mira / câmera) ----------------
// Padrão FPS (CS/CoD/BF): miraSobe/miraLado em RADIANOS por tiro (independentes de coice).
 // 1ºs tiros sobem; depois de ~4–6 a lateral cresce. coice = punch visual (VM/braço/retícula).
S.RECOIL_ESCALA = { cam: 1.0, osso: 0.55, arma: 0.5, vm: 0.55, tremor: 0.55 };
S.mulRecoil = function (coice) {
  return 0.82 + Math.min(0.55, (coice == null ? 0.03 : coice) * 5.5);
};
S.PERFIS_RECOIL_ARMA = {
  // miraSobe ≈ °/tiro: pistola~1.3° smg~0.8° fuzil~1.1° MG~1.6° doze~4° sniper~4.5°
  doze: {
    miraSobe: 0.070, miraLado: 0.012, spraySobe: 0.02, sprayLado: 0.02, sprayReset: 0.55,
    coiceTraseiro: 0.55, coiceCima: 0.72, coiceLateral: 0.14, tremorRajada: 0.08,
    velocidadeRecuperacao: 0.85, fatorAgachado: 0.78, fatorMira: 0.68,
    stiff: 55, damp: 9.5, decay: 2.0, pesoAnim: 0.9, clip: 0.8,
    camPunch: 1.0, tremorCam: 0.22, vmPunch: 14, vmKickV: 36, abertura: 120,
  },
  metralhadora: {
    // LMG: maior subida sustentada da mira + balanço no braço (padrão CS/BF)
    miraSobe: 0.028, miraLado: 0.010, spraySobe: 0.045, sprayLado: 0.038, sprayReset: 0.38,
    coiceTraseiro: 0.22, coiceCima: 0.42, coiceLateral: 0.28, tremorRajada: 0.55,
    velocidadeRecuperacao: 1.2, fatorAgachado: 0.8, fatorMira: 0.72,
    stiff: 145, damp: 17, decay: 3.2, pesoAnim: 0.35, clip: 1.35,
    camPunch: 0.95, tremorCam: 0.12, vmPunch: 9, vmKickV: 28, abertura: 95,
  },
  fuzil: {
    // AR: sobe firme; após ~5 tiros começa o “sweep” lateral
    miraSobe: 0.019, miraLado: 0.007, spraySobe: 0.038, sprayLado: 0.032, sprayReset: 0.30,
    coiceTraseiro: 0.26, coiceCima: 0.45, coiceLateral: 0.16, tremorRajada: 0.22,
    velocidadeRecuperacao: 1.2, fatorAgachado: 0.78, fatorMira: 0.68,
    stiff: 115, damp: 15, decay: 2.6, pesoAnim: 0.48, clip: 1.08,
    camPunch: 0.95, tremorCam: 0.07, vmPunch: 10, vmKickV: 26, abertura: 100,
  },
  smg: {
    miraSobe: 0.013, miraLado: 0.009, spraySobe: 0.028, sprayLado: 0.034, sprayReset: 0.24,
    coiceTraseiro: 0.18, coiceCima: 0.32, coiceLateral: 0.2, tremorRajada: 0.38,
    velocidadeRecuperacao: 1.5, fatorAgachado: 0.82, fatorMira: 0.74,
    stiff: 155, damp: 18, decay: 3.2, pesoAnim: 0.32, clip: 1.3,
    camPunch: 0.9, tremorCam: 0.07, vmPunch: 8, vmKickV: 24, abertura: 88,
  },
  pistola: {
    miraSobe: 0.023, miraLado: 0.008, spraySobe: 0.02, sprayLado: 0.02, sprayReset: 0.22,
    coiceTraseiro: 0.3, coiceCima: 0.42, coiceLateral: 0.12, tremorRajada: 0.06,
    velocidadeRecuperacao: 1.4, fatorAgachado: 0.84, fatorMira: 0.76,
    stiff: 125, damp: 16, decay: 2.8, pesoAnim: 0.7, clip: 1.15,
    camPunch: 0.95, tremorCam: 0.06, vmPunch: 11, vmKickV: 26, abertura: 95,
  },
  sniper: {
    miraSobe: 0.078, miraLado: 0.010, spraySobe: 0.01, sprayLado: 0.01, sprayReset: 0.55,
    coiceTraseiro: 0.62, coiceCima: 0.7, coiceLateral: 0.1, tremorRajada: 0.04,
    velocidadeRecuperacao: 0.95, fatorAgachado: 0.75, fatorMira: 0.62,
    stiff: 50, damp: 9.0, decay: 1.8, pesoAnim: 0.85, clip: 0.75,
    camPunch: 1.05, tremorCam: 0.24, vmPunch: 13, vmKickV: 34, abertura: 110,
  },
  // --- overrides por arma (id) ---
  escopeta: { miraSobe: 0.080, coiceTraseiro: 0.62, coiceCima: 0.78, vmPunch: 15, abertura: 130 },
  escopetaAuto: { miraSobe: 0.055, miraLado: 0.014, coiceTraseiro: 0.48, coiceCima: 0.58, tremorRajada: 0.16, velocidadeRecuperacao: 0.95 },
  revolver: { miraSobe: 0.032, coiceTraseiro: 0.42, coiceCima: 0.55, camPunch: 1.05, vmPunch: 13 },
  pistolaAuto: { miraSobe: 0.014, tremorRajada: 0.22, coiceCima: 0.3, velocidadeRecuperacao: 1.45 },
  sniperPesada: { miraSobe: 0.095, coiceTraseiro: 0.72, coiceCima: 0.82, velocidadeRecuperacao: 0.82, camPunch: 1.1, tremorCam: 0.28, vmPunch: 15 },
  fuzilTatico: { miraSobe: 0.017, miraLado: 0.006, coiceCima: 0.4, tremorRajada: 0.14 },
  dourada: { miraSobe: 0.016, coiceCima: 0.38, tremorRajada: 0.18, velocidadeRecuperacao: 1.28 },
  smgTatica: { miraSobe: 0.011, miraLado: 0.007, coiceCima: 0.26, coiceLateral: 0.14, tremorRajada: 0.28, fatorMira: 0.68, abertura: 78 },
};
/** Perfil cinético da arma: override por id, senão categoria, senão fuzil. */
S.perfilRecoil = function (armaOuId, idOpc) {
  const id = typeof armaOuId === 'string' ? armaOuId : (idOpc || null);
  const a = typeof armaOuId === 'string' ? S.ARMAS[armaOuId] : armaOuId;
  const cat = (a && a.cat) || 'fuzil';
  const base = S.PERFIS_RECOIL_ARMA[cat] || S.PERFIS_RECOIL_ARMA.fuzil;
  const over = id && S.PERFIS_RECOIL_ARMA[id];
  return over ? Object.assign({}, base, over) : Object.assign({}, base);
};

S.ITENS = {
  pistola:   { nome: 'Pistola 9mm', tipo: 'arma', pilha: 1, desc: 'Arma inicial, confiável. Munição de pistola.' },
  revolver:  { nome: 'Revólver .357', tipo: 'arma', pilha: 1, desc: 'Lento, mas cada tiro dói muito. Munição de pistola.' },
  pistolaAuto: { nome: 'Pistola Automática', tipo: 'arma', pilha: 1, desc: 'Segura o gatilho: rajada curta de perto. Munição de pistola.' },
  smg:       { nome: 'Submetralhadora', tipo: 'arma', pilha: 1, desc: 'Atira muito rápido. Munição de submetralhadora.' },
  smgTatica: { nome: 'Submetralhadora Tática', tipo: 'arma', pilha: 1, desc: 'Mais precisa e com pente maior. Munição de submetralhadora.' },
  escopeta:  { nome: 'Doze de Bomba', tipo: 'arma', pilha: 1, desc: 'Arrasa de perto. Cartucho 12.' },
  escopetaAuto: { nome: 'Doze Automática', tipo: 'arma', pilha: 1, desc: 'Doze que não precisa bombear. Cartucho 12.' },
  rifle:     { nome: 'Fuzil de Assalto', tipo: 'arma', pilha: 1, desc: 'Automático e preciso. Munição de fuzil.' },
  fuzilTatico: { nome: 'Fuzil Tático', tipo: 'arma', pilha: 1, desc: 'Rajada de 3 tiros por clique, alcance longo. Munição de fuzil.' },
  sniper:    { nome: 'Sniper de Ferrolho', tipo: 'arma', pilha: 1, desc: 'Um tiro na cabeça derruba. Munição de sniper.' },
  sniperPesada: { nome: 'Sniper Pesada', tipo: 'arma', pilha: 1, desc: 'O maior dano do jogo. Lenta. Munição de sniper.' },
  metralhadora: { nome: 'Metralhadora', tipo: 'arma', pilha: 1, desc: 'Pente de 100 balas, recarga bem lenta. Munição de metralhadora.' },
  dourada:   { nome: 'Fuzil Dourado', tipo: 'arma', pilha: 1, desc: 'Sempre lendário. Só vem no pacote. Munição de fuzil.' },
  leve:      { nome: 'Munição de pistola', tipo: 'mun', pilha: 150, desc: 'Pistola 9mm, revólver e pistola automática.' },
  mun_smg:   { nome: 'Munição de submetralhadora', tipo: 'mun', pilha: 180, desc: 'Submetralhadoras.' },
  cartucho:  { nome: 'Cartucho 12', tipo: 'mun', pilha: 40, desc: 'Doze de bomba e doze automática.' },
  pesada:    { nome: 'Munição de fuzil', tipo: 'mun', pilha: 120, desc: 'Fuzil de assalto, fuzil tático e fuzil dourado.' },
  mun_sniper:{ nome: 'Munição de sniper', tipo: 'mun', pilha: 30, desc: 'Snipers.' },
  mun_mg:    { nome: 'Munição de metralhadora', tipo: 'mun', pilha: 300, desc: 'Metralhadora.' },
  bandagem:  { nome: 'Bandagem', tipo: 'cura', pilha: 8, cura: 25, tempo: 2.0, desc: '+25 de vida (2 s).' },
  kit:       { nome: 'Kit médico', tipo: 'cura', pilha: 3, cura: 80, tempo: 4.0, desc: '+80 de vida (4 s).' },
  colete:    { nome: 'Colete', tipo: 'equip', pilha: 1, desc: 'Nível 1/2/3: tiro no corpo tira 15/22/30% menos vida. Não quebra. Vestir: clique direito.' },
  capacete:  { nome: 'Capacete', tipo: 'equip', pilha: 1, desc: 'Nível 1/2/3: tiro na cabeça dá 1,75/1,6/1,45x em vez de 2x. Não quebra. Vestir: clique direito.' },
  mochila:   { nome: 'Mochila', tipo: 'equip', pilha: 1, desc: 'Nível 1/2/3: +4/+8/+12 espaços para carregar. Vestir: clique direito.' },
  placa:     { nome: 'Placa de proteção', tipo: 'placa', pilha: 4, desc: 'Não é mais usada (o colete não quebra). Pode largar.' },
  adrenalina:{ nome: 'Adrenalina', tipo: 'adrenalina', pilha: 3, desc: 'Corre 25% mais rápido por 12 s e cura +20 aos poucos.' },
  granada:   { nome: 'Granada', tipo: 'arremesso', pilha: 4, desc: 'Segure o clique para mirar (o arco mostra onde cai) e solte para jogar. Botão direito joga curto. Segurando, o pavio corre: solte antes de acabar!' },
  fumaca:    { nome: 'Granada de fumaça', tipo: 'arremesso', pilha: 4, desc: 'Cortina de fumaça por 15 s. Ninguém enxerga através dela.' },
  c4:        { nome: 'C4', tipo: 'explosivo', pilha: 3, desc: 'Clique: gruda no chão à frente. Botão direito: joga e gruda na 1ª parede, portão ou carro. Derruba paredes e arromba portões.' },
  sensor:    { nome: 'Sensor de movimento', tipo: 'sensor', pilha: 4, desc: 'Clique para instalar na sua base. Avisa o time quando um inimigo passa correndo perto (agachado passa).' },
  armadilha: { nome: 'Armadilha de choque', tipo: 'armadilha', pilha: 4, desc: 'Clique para instalar na sua base. Quem pisa fica lento e marcado no mapa por alguns segundos.' },
  material:  { nome: 'Material', tipo: 'recurso', pilha: 300, desc: 'Para construir (tecla B).' },
  reparo:    { nome: 'Kit de reparo', tipo: 'reparo', pilha: 3, desc: 'Conserta o carro perto de você (+300).' },
  torreta:   { nome: 'Torreta remota', tipo: 'torreta', pilha: 1, desc: 'Clique para montar no chão à sua frente. Sozinha vigia 110° (28 m); com T você controla pelo tablet (360°, 48 m). Dura 90 s ou 150 balas.' },
  galao:     { nome: 'Galão de gasolina', tipo: 'combustivel', pilha: 2, desc: 'Clique perto de um carro: +25 litros. Salva quem ficou sem gasolina no meio do caminho.' },
};
S.LOJA = [
  ['pistolaAuto', 1, 380, 1], ['smg', 1, 450, 1], ['revolver', 1, 420, 2], ['escopeta', 1, 600, 3], ['smgTatica', 1, 700, 4], ['rifle', 1, 950, 5],
  ['escopetaAuto', 1, 900, 6], ['fuzilTatico', 1, 1100, 6], ['sniper', 1, 1250, 7], ['metralhadora', 1, 1500, 8], ['sniperPesada', 1, 1700, 9],
  ['leve', 60, 60, 1], ['mun_smg', 60, 60, 1], ['cartucho', 16, 70, 1], ['pesada', 45, 100, 1], ['mun_sniper', 10, 100, 1], ['mun_mg', 100, 150, 1],
  ['bandagem', 3, 80, 1], ['kit', 1, 160, 1], ['adrenalina', 1, 200, 3],
  ['colete', 1, 320, 2, 1], ['colete', 1, 650, 6, 2], ['capacete', 1, 220, 2, 1], ['capacete', 1, 480, 6, 2], ['mochila', 1, 300, 2, 1], ['mochila', 1, 700, 5, 2],
  ['granada', 1, 220, 3], ['fumaca', 1, 150, 2], ['c4', 1, 420, 4], ['torreta', 1, 1000, 3], ['sensor', 2, 180, 2], ['armadilha', 2, 220, 3], ['material', 50, 120, 1], ['reparo', 1, 180, 1], ['galao', 1, 140, 1],
]; // [item, quantidade, preço, nível, raridade/nível do item]
// proteção: o nível vem no campo r do item (1, 2 ou 3; item antigo sem r = nível 2)
S.ARMADURA = {
  // Só reduzem o dano das armas (não viram vida extra e não quebram). Antes seguravam 45-70% do dano até
  // gastar 130-240 pontos, o que deixava quem tinha colete quase imortal.
  // colete: red = quanto do dano de bala no corpo ele tira. capacete: mult = multiplicador do tiro na cabeça
  // (sem capacete 2x; sniper 2,5x). d só serve para a barra/ícone (fica sempre cheio)
  colete:   [null, { red: 0.15, d: 100 }, { red: 0.22, d: 100 }, { red: 0.30, d: 100 }],
  capacete: [null, { mult: 1.75, d: 100 }, { mult: 1.6, d: 100 }, { mult: 1.45, d: 100 }],
};
S.nivelEq = s => Math.max(1, Math.min(3, s && s.r ? s.r : 2));
S.capInv = eq => S.INV + (eq && eq.mochila ? 4 * S.nivelEq(eq.mochila) : 0);
S.ADREN = { tempo: 12, vel: 1.25, cura: 20 };
S.FUMACA = { tempo: 15, raio: 150 };
// ---------------- torreta controlada remotamente ----------------
// Fonte única dos números (servidor, tela e testes leem daqui). Distâncias em px (1 px = 3 cm), ângulos em radianos.
S.TORRETA = {
  hpMax: 250, duracao: 90, municao: 150, porJogador: 1, porTime: 2,
  cano: 44,          // altura do cano acima do chão (px) ≈ 1,3 m
  corpo: 18,         // raio do corpo para levar tiro (px)
  colocar: 42,       // distância à frente do jogador onde ela é montada (px)
  reparo: 60,        // vida por segundo que o Engenheiro devolve segurando E
  vel: 3200,         // velocidade da bala (px/s)
  // modo automático (vigia): cone frontal fixo, trava no alvo 0,6 s (com bip) antes de atirar
  auto: { alcance: Math.round(28 / S.ESC), cone: 110 * Math.PI / 180, travar: 0.6, dano: 12, cadencia: 6, disp: 0.045, giro: 4.5, varre: 0.7 },
  // modo manual (tablet): gira 360°, mais longe, mais rápido e preciso
  manual: { alcance: Math.round(48 / S.ESC), dano: 15, cadencia: 9, disp: 0.015, pitchMax: 0.9 },
};
// lugar para montar a torreta: '' = pode; senão o motivo (servidor e o holograma da tela usam a mesma regra)
S.lugarTorreta = (mapa, x, y) => {
  const T = S.TILE, tx = Math.floor(x / T), ty = Math.floor(y / T);
  if (tx < 1 || ty < 1 || tx >= S.W - 1 || ty >= S.H - 1) return 'Fora do mapa';
  const I = (a, b) => b * S.W + a, sol = (a, b) => { const s = mapa.solid[I(a, b)]; return s && s !== 6 && s !== 7; };
  if (mapa.solid[I(tx, ty)]) return 'Tem parede ou objeto aí';
  if (mapa.floor[I(tx, ty)] === S.CHAO.AGUA) return 'Não dá para montar na água';
  if (mapa.andar && mapa.andar[I(tx, ty)] === 2) return 'Não dá para montar na escada';
  // vão de porta ou portão: parede dos dois lados
  if ((sol(tx - 1, ty) && sol(tx + 1, ty)) || (sol(tx, ty - 1) && sol(tx, ty + 1))) return 'Não dá para bloquear porta ou portão';
  for (const tm of [0, 1]) {
    if (Math.hypot(S.COFRES[tm].x - x, S.COFRES[tm].y - y) < 90) return 'Não dá para montar no cofre';
    if (Math.hypot(S.BAUS[tm].x - x, S.BAUS[tm].y - y) < 50 || Math.hypot(S.LOJAS[tm].x - x, S.LOJAS[tm].y - y) < 50) return 'Não dá para montar em cima do baú ou da loja';
    if (S.CELAS[tm].dentro.some(d => Math.hypot(d.x - x, d.y - y) < 50)) return 'Não dá para montar na cela';
  }
  return '';
};
// granada: arremesso (servidor e o arco de mira da tela usam a mesma conta)
// v = força (px/s), sobe = quanto o braço levanta acima da mira, g = gravidade, raio/dano da explosão, pavio (s)
// barreira tática (tecla B, estilo parede de gel): sobe na hora a 2,2 m na sua frente, de lado para a mira
// dist (px) · custo de material · hp por bloco · cooldown (s) · largura em blocos · engenheiro paga metade e ganha +30% de vida
S.BARREIRA = { dist: 73, custo: 15, hp: 220, cd: 0.6, larg: 3, tipo: 2, engCusto: 0.5, engHp: 1.3, ajuste: 17 };
// blocos (índices do mapa) que a barreira ocupa: linha de 3 blocos atravessada na frente de quem planta.
// lado/recuo (px) deslocam um pouco quando o lugar exato está ocupado.
S.tilesBarreira = function (x, y, ang, lado = 0, recuo = 0) {
  const B = S.BARREIRA, c = Math.cos(ang), s = Math.sin(ang), d = B.dist - recuo;
  const cx = x + c * d - s * lado, cy = y + s * d + c * lado, T = S.TILE;
  const tx = Math.floor(cx / T), ty = Math.floor(cy / T), r = (B.larg - 1) / 2, out = [];
  // olhando mais para os lados (x) a barreira fica em pé no eixo y, e vice-versa: sem buracos na diagonal
  for (let k = -r; k <= r; k++) { const ax = Math.abs(c) >= Math.abs(s) ? tx : tx + k, ay = Math.abs(c) >= Math.abs(s) ? ty + k : ty; if (ax >= 1 && ay >= 1 && ax < S.W - 1 && ay < S.H - 1) out.push(ay * S.W + ax); }
  return out;
};
// rajada: os 3 primeiros tiros seguidos saem fechados; do 4º em diante a mira abre aos poucos.
// janela = intervalo máximo entre tiros para contar como a mesma rajada; recupera = tempo para a mira fechar ao soltar
S.RAJADA = { livres: 3, janela: 0.3, recupera: 0.18, bloomMax: 0.03 };
S.GRANADA = { v: 640, sobe: 0.3, g: 340, raio: 175, dano: 115, pavio: 2.6,
  curto: { v: 310, sobe: 0.15 },          // botão direito: joga por baixo, cai perto (~12 m)
  restParede: 0.42, restChao: 0.32,       // quanto volta no quique (parede/concreto e chão)
  atritoParede: 0.8, atritoChao: 0.7,     // quanto perde de velocidade de lado ao bater
  arrasto: 0.12,                          // freio do ar por segundo (leve)
  rolar: 0.86,                            // freio rolando no chão, por passo
  preparo: 0.4,                           // segurando a granada de fragmentação: depois disso o pavio começa a correr
  c4v: 380 };                             // C4 jogada: curta, gruda no que bater
// saída da mão: altura do ombro (50 px), 20 px à frente, na direção da mira. modo: '' longo, 'curto', 'c4'
S.lancarGranada = (x, y, z, ang, pitch, vx, vy, modo) => {
  const G = S.GRANADA, v = modo === 'curto' ? G.curto.v : modo === 'c4' ? G.c4v : G.v, sobe = modo === 'curto' ? G.curto.sobe : G.sobe;
  const pt = Math.max(-0.5, Math.min(1.2, pitch + sobe)), cp = Math.cos(pt);
  return { x: x + Math.cos(ang) * 20, y: y + Math.sin(ang) * 20, z: z + 50, vx: cp * Math.cos(ang) * v + (vx || 0) * 0.5, vy: cp * Math.sin(ang) * v + (vy || 0) * 0.5, vz: Math.sin(pt) * v, quiques: 0 };
};
// a granada bate em algo sólido neste ponto (gz = altura acima do terreno)? Árvore: só o tronco; janela: passa pelo vão
S.granadaBate = function (m, x, y, gz) {
  const T = S.TILE, tx = Math.floor(x / T), ty = Math.floor(y / T); if (tx < 0 || ty < 0 || tx >= S.W || ty >= S.H) return true;
  const i = ty * S.W + tx, s = m.solid[i], an = m.andar ? m.andar[i] : 0;
  if (s === 6) return gz < S.ALT[6] && (x - tx * T - T / 2) ** 2 + (y - ty * T - T / 2) ** 2 < (S.TRONCO + 3) ** 2;
  if (an === 3 && gz > S.LAJE) return true;
  if (!s || s === 7 || s === 8) return false;
  const al = an === 4 ? 2 : 1, gj = al === 2 && gz >= S.LAJE ? gz - S.LAJE : gz;
  if (s === 4) return gz < 30;
  if (s === 2 || s === 3) return gz < S.ALT[2];
  if (s === 5) return (gj < 33 || gj > 70) && gz < S.ALT[5] * al;
  return gz < S.ALT[1] * al;
};
// um passo de física (o mesmo no servidor e no arco da tela). g: {x,y,z,vx,vy,vz,quiques,fumaca,c4,preso}
// devolve '' / 'parede' / 'chao' (para o som do quique)
S.passoGranada = function (m, g, dt) {
  if (g.preso) return '';
  const G = S.GRANADA;
  g.vz -= G.g * dt; const ar = 1 - G.arrasto * dt; g.vx *= ar; g.vy *= ar;
  const gz = g.z - S.alturaEm(m, g.x, g.y);
  let ev = '';
  const nx = g.x + g.vx * dt, ny = g.y + g.vy * dt;
  if (S.granadaBate(m, nx, g.y, gz)) { if (g.c4) { g.preso = 1; g.vx = g.vy = g.vz = 0; return 'parede'; } if (Math.abs(g.vx) > 30) ev = 'parede'; g.vx *= -G.restParede; g.vy *= G.atritoParede; g.quiques++; } else g.x = nx;
  if (S.granadaBate(m, g.x, ny, gz)) { if (g.c4) { g.preso = 1; g.vx = g.vy = g.vz = 0; return 'parede'; } if (Math.abs(g.vy) > 30) ev = 'parede'; g.vy *= -G.restParede; g.vx *= G.atritoParede; g.quiques++; } else g.y = ny;
  g.z += g.vz * dt;
  const ter = S.alturaEm(m, g.x, g.y), hg = ter + S.pisoEm(m, g.x, g.y, g.z - ter + 8);
  if (g.z <= hg) {
    g.z = hg;
    if (g.c4) { g.preso = 1; g.vx = g.vy = g.vz = 0; return 'chao'; }
    if (Math.abs(g.vz) > 40) { ev = ev || 'chao'; g.quiques++; }
    g.vz = -g.vz * G.restChao; g.vx *= G.atritoChao; g.vy *= G.atritoChao;
    if (g.fumaca && g.quiques >= 1) { g.vx *= 0.35; g.vy *= 0.35; } // fumaça para logo onde caiu
    if (Math.abs(g.vz) < 25) { g.vz = 0; g.vx *= G.rolar; g.vy *= G.rolar; }
  }
  return ev;
};
// trajetória completa (pontos a cada passo do servidor). seg: 0 até a 1ª batida em parede, 1 depois
S.simularTrajetoriaGranada = function (m, g0, tempoMax, dt) {
  dt = dt || S.DT; const g = Object.assign({}, g0), pts = []; let seg = 0, parou = 0;
  for (let t = 0; t < tempoMax; t += dt) {
    const ev = S.passoGranada(m, g, dt);
    if (ev === 'parede') seg = 1;
    pts.push([g.x, g.y, g.z, seg]);
    if (g.preso || (g.vz === 0 && Math.hypot(g.vx, g.vy) < 4)) { if (++parou > 2) break; }
  }
  return { pts, fim: { x: g.x, y: g.y, z: g.z } };
};
// ---------------- portões da base: abertos no começo; o time tranca/destranca com E (por dentro) ----------------
// trancado = porta do time (o time passa, o inimigo não). Tem vida: tiro, granada e C4 arrombam. O cadeado
// (bloco do meio) é o ponto fraco: dano em dobro. hp cresce com a melhoria "muro" (400 normal, até 800).
S.PORTAO = { hp: 400, hpPorMuro: 200, cd: 6, fraco: 2, voltaQuebrado: 20 };
// [nome, blocos relativos à base (x, y)] — o lado direito é o espelho
S.PORTOES_REL = [
  ['portão da garagem', [[17, 30], [17, 31], [17, 32], [17, 33]]],
  ['portão dos fundos', [[2, 23], [2, 24], [2, 25]]],
  ['porta leste de cima', [[17, 23], [17, 24]]],
  ['porta leste de baixo', [[17, 39], [17, 40]]],
  ['porta norte', [[9, 18], [10, 18]]],
  ['porta sul', [[9, 45], [10, 45]]],
];
S.portoesDoTime = team => S.PORTOES_REL.map(([nome, rel], k) => {
  const tiles = rel.map(([x, y]) => { const ax = S.BX + x; return (S.OY + y) * S.W + (team ? S.espelho(ax) : ax); });
  const cx = tiles.reduce((a, i) => a + (i % S.W), 0) / tiles.length, cy = tiles.reduce((a, i) => a + ((i / S.W) | 0), 0) / tiles.length;
  return { k, nome, team, tiles, x: (cx + 0.5) * S.TILE, y: (cy + 0.5) * S.TILE, fraco: tiles[(tiles.length - 1) >> 1] };
});
// ---------------- sensores e armadilhas leves (informação e atraso, não matam) ----------------
// sensor: avisa o time quando um inimigo passa RÁPIDO perto (agachado/devagar passa); vida baixa, dá para atirar nele.
// armadilha: choque que deixa o invasor lento e marcado no mapa por alguns segundos; some ao disparar.
S.SENSOR = { raio: 150, velMin: 140, hp: 35, aviso: 8, max: 6, marca: 5 };
S.ARMADILHA = { raio: 34, lento: 2.5, fator: 0.45, marca: 4, max: 6 };
S.CLASSES = {
  atirador:   { nome: 'Vini Malvadeza',  nivel: 1, icone: '😈', desc: '+12% de dano e pente 20% maior em todas as armas' },
  engenheiro: { nome: 'Engenheiro',      nivel: 1, icone: '🔧', desc: 'Constrói pela metade do preço, paredes 50% mais fortes e conserta carro mais rápido' },
  medico:     { nome: 'Padre Curador',   nivel: 2, icone: '🙏', desc: 'Cura e usa kit médico bem mais rápido; cada cura dá +20 de vida aos aliados por perto' },
  hacker:     { nome: 'Railtú Hacker',   nivel: 3, icone: '💻', desc: 'Inimigo que você acerta fica marcado no mapa do seu time por 10 s' },
  assaltante: { nome: 'Nathã do Camino', nivel: 4, icone: '💰', desc: 'Rouba o cofre inimigo 2x mais rápido, carrega mais dinheiro e corre mais' },
  blindado:   { nome: 'Mestre Raul',     nivel: 5, icone: '🛡️', desc: 'Colete e capacete gastam 40% menos: duram bem mais' },
  silencioso: { nome: 'Diogo Lua',       nivel: 6, icone: '🌙', desc: 'Fuzis e snipers com silenciador: o tiro quase não faz barulho e não te mostra no mapa' },
};
// armas de longa distância (as que ganham silenciador com o Diogo Lua)
S.LONGA = new Set(['fuzil', 'sniper']);
S.silenciado = (cls, armaId) => cls === 'silencioso' && !!S.ARMAS[armaId] && S.LONGA.has(S.ARMAS[armaId].cat);
// pente com o bônus de classe (Vini Malvadeza: +20%)
S.penteDe = (a, cls) => cls === 'atirador' ? Math.round(a.pente * 1.2) : a.pente;
S.CARROS = {
  // velocidades balanceadas (~30% menores): quem está a pé consegue mirar e reagir a uma fuga de carro
  sedan:  { nome: 'Sedã',     max: 620, vel: 560, acel: 415, assentos: 4, tanque: 60, consumo: 1 },
  suv:    { nome: 'SUV',      max: 900, vel: 500, acel: 355, assentos: 4, tanque: 70, consumo: 1.3 },
  police: { nome: 'Viatura',  max: 750, vel: 600, acel: 440, assentos: 4, tanque: 55, consumo: 1.15 },
  esportivo: { nome: 'Esportivo (2 portas)', max: 520, vel: 680, acel: 510, assentos: 2, tanque: 50, consumo: 1.25 },
  van:    { nome: 'Van',      max: 1100, vel: 450, acel: 300, assentos: 4, tanque: 80, consumo: 1.4 },
};
S.INV = 24; S.HOTBAR = 6; S.BAU = 30;
S.META = [5000, 10000, 20000];
S.mesmoItem = (a, b) => a && b && a.id === b.id && S.ITENS[a.id].pilha > 1;

// ---------------- mapa ----------------
// A cidade (96×64) fica no meio de um mapa maior (200×120 = 240×144 m) com 3 rotas: norte (posto),
// centro (praça + banco) e sul (desmanche). Bases nos extremos Oeste/Leste, espelhadas.
const I = (x, y) => y * S.W + x;
S.I = I;
S.espelho = x => S.W - 1 - x;
S.criarMapa = function () {
  const W = S.W, H = S.H, OX = S.OX, OY = S.OY, TW = S.TW, solid = new Uint8Array(W * H), floor = new Uint8Array(W * H);
  const gS = (x, y, v) => { if (x >= 0 && y >= 0 && x < W && y < H) solid[I(x, y)] = v; };
  const gF = (x, y, v) => { if (x >= 0 && y >= 0 && x < W && y < H) floor[I(x, y)] = v; };
  const gRet = (x0, y0, x1, y1, f) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) gF(x, y, f); };
  // ---- campo aberto em volta ----
  gRet(0, 0, W - 1, H - 1, S.CHAO.GRAMA);
  // avenidas E–O da cidade continuam até o anel (rota norte e rota sul)
  // 7 faixas (8,4 m): dá para dirigir e ultrapassar sem raspar no meio-fio
  gRet(8, OY + 2, W - 9, OY + 10, S.CHAO.CALCADA); gRet(8, OY + 3, W - 9, OY + 9, S.CHAO.RUA);
  gRet(8, OY + 53, W - 9, OY + 61, S.CHAO.CALCADA); gRet(8, OY + 54, W - 9, OY + 60, S.CHAO.RUA);
  // estradas curvas: anel, ligações norte (lago/posto) e sul (túnel/desmanche)
  const curva = new Uint8Array(W * H);
  for (const cv of S.CURVAS) for (const [x, y] of S.amostrarCurva(cv)) {
    const r = cv.larg / 2;
    for (let ty = Math.floor(y - r - 1.5); ty <= Math.ceil(y + r + 1.5); ty++) for (let tx = Math.floor(x - r - 1.5); tx <= Math.ceil(x + r + 1.5); tx++) {
      if (tx < 1 || ty < 1 || tx >= W - 1 || ty >= H - 1) continue;
      const d = Math.hypot(tx + 0.5 - x, ty + 0.5 - y), i = I(tx, ty);
      if (d <= r) { floor[i] = S.CHAO.RUA; curva[i] = 1; } else if (d <= r + 1.1 && floor[i] === S.CHAO.GRAMA) { floor[i] = S.CHAO.TERRA; curva[i] = 2; }
    }
  }
  // lago (região alta / estrada do lago), fora das ruas
  for (let y = 8; y <= 26; y++) for (let x = 70; x <= 130; x++) {
    const n = S.lagoForma(x + 0.5, y + 0.5);
    const f0 = floor[I(x, y)], natural = f0 === S.CHAO.GRAMA || f0 === S.CHAO.TERRA || f0 === S.CHAO.AREIA;
    if (n < 1 && natural && !curva[I(x, y)]) gF(x, y, S.CHAO.AGUA); else if (n < 1.22 && f0 === S.CHAO.GRAMA) gF(x, y, S.CHAO.AREIA);
  }
  // túnel coberto no vale sul
  const tY = S.TUNEL.y0;
  for (let x = S.TUNEL.x0 + 4; x <= S.TUNEL.x1 - 4; x++) {
    for (let dy = 0; dy < 4; dy++) gF(x, tY + dy, S.CHAO.TUNEL);
    // paredes só no trecho coberto (antes cruzavam a estrada que entra no túnel)
    if (x >= S.TUNEL.c0 && x <= S.TUNEL.c1) { gS(x, tY - 1, 1); gS(x, tY + 4, 1); }
  }
  // ---- cidade no meio ----
  const setS = (x, y, v) => gS(x + OX, y + OY, v), setF = (x, y, v) => gF(x + OX, y + OY, v);
  const esp = x => TW - 1 - x;
  const ret = (x0, y0, x1, y1, f) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) setF(x, y, f); };
  const sym = f => (x0, y0, x1, y1, ...r) => { f(x0, y0, x1, y1, ...r, false); f(esp(x1), y0, esp(x0), y1, ...r, true); };
  const predio = (x0, y0, x1, y1, fl, portas, janelas, e) => {
    if (e) portas = portas.map(([x, y]) => [esp(x), y]);
    if (fl === 3 && e) fl = 4;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      setF(x, y, fl);
      if (x !== x0 && x !== x1 && y !== y0 && y !== y1) continue;
      if (portas.some(([gx, gy]) => gx === x && gy === y)) continue;
      const canto = (x === x0 || x === x1) && (y === y0 || y === y1);
      const lado = (x === x0 || x === x1) ? y - y0 : (e ? x1 - x : x - x0);
      const pertoPorta = portas.some(([gx, gy]) => Math.abs(gx - x) + Math.abs(gy - y) <= 1);
      setS(x, y, (janelas && !canto && !pertoPorta && lado % 3 === 2) ? 5 : 1);
    }
  };
  const P = sym(predio), R = sym((x0, y0, x1, y1, f) => ret(x0, y0, x1, y1, f));
  const parede = (x, y, v = 1) => { setS(x, y, v); setS(esp(x), y, v); };
  R(20, 10, 28, 53, S.CHAO.CALCADA); R(21, 10, 27, 53, S.CHAO.RUA);                // ruas laterais N–S (7 faixas)
  R(-2, 29, 37, 34, S.CHAO.CALCADA); R(-2, 30, 37, 33, S.CHAO.RUA);               // rota centro: bases → praça/banco
  // ---- Praça Central (aberta, cobertura média, sem prédios fechando o céu) ----
  const Pr = S.PRACA_L;
  ret(Pr.x0, Pr.y0, Pr.x1, Pr.y1, S.CHAO.GRAMA);
  const pc0 = Pr.y0 + 3, pc1 = Pr.y0 + 5; // faixa de calçada que corta a praça
  ret(46, Pr.y0, 49, Pr.y1, S.CHAO.CALCADA); ret(Pr.x0, pc0, Pr.x1, pc1, S.CHAO.CALCADA);
  for (let x = Pr.x0; x <= Pr.x1; x++) for (const y of [Pr.y0, Pr.y1]) {
    if (x >= 46 && x <= 49) continue;
    setS(x, y, 4);
  }
  for (let y = Pr.y0 + 1; y < Pr.y1; y++) for (const x of [Pr.x0, Pr.x1]) {
    if (y >= pc0 && y <= pc1) continue;
    setS(x, y, 4);
  }
  for (const [x, y] of [[47, pc0], [48, pc0], [47, pc0 + 1], [48, pc0 + 1], [46, pc0 + 1], [49, pc0 + 1]]) setS(x, y, 4);
  // rotatória no centro: a estrada das bases atravessa a cidade contornando um monumento (que ainda tapa a visão base→base)
  ret(Pr.x0, Pr.y1 + 1, Pr.x1, Pr.y1 + 1, S.CHAO.CALCADA);
  ret(Pr.x0, 28, Pr.x1, 34, S.CHAO.RUA);
  ret(Pr.x0, 35, Pr.x1, 35, S.CHAO.CALCADA);
  ret(44, 29, 51, 33, S.CHAO.CALCADA); // ilha da rotatória (calçada em volta do monumento)
  for (let y = 30; y <= 32; y++) for (let x = 45; x <= 50; x++) setS(x, y, 1);
  // ---- bases nos extremos (portão dos fundos liga no anel) ----
  const BX = S.BX - OX;
  const PB = (x0, y0, x1, y1, fl, portas, jan) => {
    for (const e of [false, true]) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const ax = e ? S.espelho(OX + BX + x) : OX + BX + x, ay = OY + y;
      gF(ax, ay, fl === 3 && e ? 4 : fl);
      if (x !== x0 && x !== x1 && y !== y0 && y !== y1) continue;
      if (portas.some(([gx, gy]) => gx === x && gy === y)) continue;
      const canto = (x === x0 || x === x1) && (y === y0 || y === y1), lado = (x === x0 || x === x1) ? y - y0 : x - x0;
      const pertoPorta = portas.some(([gx, gy]) => Math.abs(gx - x) + Math.abs(gy - y) <= 1);
      gS(ax, ay, (jan && !canto && !pertoPorta && lado % 3 === 2) ? 5 : 1);
    }
  };
  const RB = (x0, y0, x1, y1, f) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { gF(OX + BX + x, OY + y, f); gF(S.espelho(OX + BX + x), OY + y, f); } };
  const pB = (x, y, v = 1) => { gS(OX + BX + x, OY + y, v); gS(S.espelho(OX + BX + x), OY + y, v); };
  PB(2, 18, 17, 45, 3, [[17, 23], [17, 24], [17, 39], [17, 40], [17, 30], [17, 31], [17, 32], [17, 33], [9, 18], [10, 18], [9, 45], [10, 45], [2, 23], [2, 24], [2, 25]], false);
  RB(10, 29, 16, 34, S.CHAO.GARAGEM);
  PB(3, 28, 8, 35, 3, [[8, 31], [8, 32]], false);
  for (const [x, y] of [[13, 22], [13, 25], [13, 38], [13, 41], [6, 41]]) pB(x, y, 4);
  PB(3, 18, 7, 22, 3, [], false);
  pB(7, 20, 8); pB(7, 21, 8);
  pB(5, 31); pB(5, 32);
  pB(15, 19, 4); pB(15, 44, 4);
  RB(18, 29, 19, 34, S.CHAO.CALCADA); RB(18, 30, 19, 33, S.CHAO.RUA);
  RB(0, 22, 1, 26, S.CHAO.CALCADA); RB(0, 23, 1, 25, S.CHAO.RUA);
  // portão principal → rota centro: a base ficou nos extremos; sem isso o carro saía do portão e batia em árvore
  gRet(S.BX + 18, OY + 29, OX - 1, OY + 34, S.CHAO.CALCADA);
  gRet(S.BX + 18, OY + 30, OX - 1, OY + 33, S.CHAO.RUA);
  gRet(S.espelho(OX - 1), OY + 29, S.espelho(S.BX + 18), OY + 34, S.CHAO.CALCADA);
  gRet(S.espelho(OX - 1), OY + 30, S.espelho(S.BX + 18), OY + 33, S.CHAO.RUA);
  // ---- Posto (rota norte) ----
  const Po = S.POSTO_L;
  ret(Po.x0, Po.y0, Po.x1, Po.y1, S.CHAO.POSTO);
  for (const [x, y] of [[44, Po.y0 + 2], [44, Po.y0 + 3], [51, Po.y0 + 2], [51, Po.y0 + 3]]) setS(x, y, 4);
  predio(46, Po.y1 - 2, 49, Po.y1, S.CHAO.CASA, [[47, Po.y1 - 2], [48, Po.y1 - 2]], true, false); // lojinha no fundo, porta para as bombas
  // ---- Desmanche (rota sul) ----
  const Ds = S.DESM_L;
  ret(Ds.x0, Ds.y0, Ds.x1, Ds.y1, S.CHAO.DESMANCHE);
  predio(38, Ds.y0 + 1, 42, Ds.y1, S.CHAO.DESMANCHE, [[42, Ds.y0 + 3], [42, Ds.y0 + 4]], false, false);
  predio(53, Ds.y0 + 1, 57, Ds.y1, S.CHAO.DESMANCHE, [[53, Ds.y0 + 3], [53, Ds.y0 + 4]], false, false);
  for (const [x, y] of [[44, Ds.y0], [51, Ds.y0]]) setS(x, y, 4); // pneus nos cantos do fundo (fora do caminho)
  // ---- bairros (espelhados): casas com folga de 2–3 tiles entre si ----
  // armazéns (sobrado)
  P(2, 19, 14, 26, S.CHAO.CASA, [[7, 26], [8, 26], [14, 22], [2, 23]], true);
  P(2, 37, 14, 44, S.CHAO.CASA, [[7, 37], [8, 37], [14, 40], [2, 41]], true);
  // divisórias internas dos armazéns (fora do vão das escadas; buraco = porta)
  for (const y of [23, 24, 25]) parede(8, y);
  for (const y of [38, 39, 40]) parede(8, y);
  parede(4, 23); parede(5, 23); parede(6, 23); parede(7, 23);
  parede(4, 40); parede(5, 40); parede(6, 40); parede(7, 40);
  // casas norte: folga x=9..12 entre elas
  P(2, 11, 8, 16, S.CHAO.CASA, [[4, 16], [5, 16]], true);
  P(13, 11, 19, 16, S.CHAO.CASA, [[15, 16], [16, 16], [19, 13]], true);
  parede(5, 13); // divisória no sobrado pequeno
  parede(17, 13); parede(17, 14); // cômodos na casa de terraço (fora da escada)
  // casas sul
  P(2, 47, 8, 52, S.CHAO.CASA, [[4, 47], [5, 47]], true);
  P(13, 47, 19, 52, S.CHAO.CASA, [[15, 47], [16, 47], [19, 50]], true);
  parede(5, 50);
  parede(17, 49); parede(17, 50);
  // coluna da avenida: sobrado + terraços (com folga vertical)
  P(29, 12, 35, 18, S.CHAO.CASA, [[32, 18], [33, 18], [29, 13]], true);
  parede(33, 15); parede(34, 15);
  P(29, 22, 34, 26, S.CHAO.CASA, [[34, 24]], false); // terraço (escada externa + porta no telhado)
  P(29, 39, 34, 43, S.CHAO.CASA, [[34, 41]], false);
  P(29, 46, 35, 52, S.CHAO.CASA, [[32, 46], [33, 46], [29, 47]], true);
  parede(33, 49); parede(34, 49);
  for (const [x, y] of [[18, 24], [18, 39]]) parede(x, y, 4); // sacos de areia na calçada (fora da rua)
  // Banco Central (adjacente à praça; no eixo E–O tapa visão entre portões)
  const Ba = S.BANCO_L;
  predio(Ba.x0, Ba.y0, Ba.x1, Ba.y1, S.CHAO.BANCO, [[47, Ba.y0], [48, Ba.y0], [47, Ba.y1], [48, Ba.y1], [Ba.x0, Ba.y0 + 5], [Ba.x0, Ba.y0 + 6], [Ba.x1, Ba.y0 + 5], [Ba.x1, Ba.y0 + 6]], true, false);
  for (const [x, y] of [[43, Ba.y0 + 3], [52, Ba.y0 + 3], [43, Ba.y0 + 8], [52, Ba.y0 + 8]]) setS(x, y, 1);
  for (let x = 45; x <= 50; x++) setS(x, Ba.y0 + 7, 4);
  // casebres no campo
  for (const [x, y] of S.CASEBRES) for (const e of [false, true]) {
    for (let yy = y; yy <= y + 4; yy++) for (let xx = x; xx <= x + 5; xx++) {
      const ax = e ? S.espelho(xx) : xx; gF(ax, yy, S.CHAO.CASA);
      const borda = xx === x || xx === x + 5 || yy === y || yy === y + 4, porta = yy === y + 4 && (xx === x + 2 || xx === x + 3);
      if (borda && !porta) gS(ax, yy, (yy === y && (xx === x + 2)) ? 5 : 1);
    }
  }
  // ---- fardos + árvores só em pontos estratégicos (cobertura nas rotas/flancos; sem mata densa) ----
  let sem = 7; const rnd = () => (sem = (sem * 16807) % 2147483647) / 2147483647;
  const livre = (x, y) => x > 1 && y > 1 && x < W - 2 && y < H - 2 && floor[I(x, y)] === S.CHAO.GRAMA && !solid[I(x, y)];
  // fardos (roda/feno amarelo): poucos pontos de cobertura — antes 32 tentativas lotavam o campo
  for (let k = 0; k < 10; k++) { const x = 12 + Math.floor(rnd() * 76), y = 10 + Math.floor(rnd() * 96); if (livre(x, y) && livre(S.espelho(x), y)) { gS(x, y, 4); gS(S.espelho(x), y, 4); } }
  {
    const dist = new Int16Array(W * H).fill(99), q = [], D4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let i = 0; i < W * H; i++) if ((solid[i] && solid[i] !== 6) || (floor[i] !== S.CHAO.GRAMA && floor[i] !== S.CHAO.TERRA)) { dist[i] = 0; q.push(i); }
    for (let k = 0; k < q.length; k++) { const c = q[k], x = c % W, y = (c / W) | 0, d1 = dist[c] + 1; for (let di = 0; di < 4; di++) { const nx = x + D4[di][0], ny = y + D4[di][1]; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const n = I(nx, ny); if (dist[n] > d1) { dist[n] = d1; q.push(n); } } }
    // focos (metade oeste): saída da base, flancos N/S, casebres e mid entre rotas — espelhados
    const FOCOS = [
      [22, 40], [28, 44], [27, 47],                         // saída base → campo
      [35, 18], [46, 13], [60, 14], [72, 10],               // flanco norte (acima da avenida)
      [35, 100], [48, 105], [65, 98], [78, 108],            // flanco sul / vale
      [42, 55], [48, 48],                                  // mid entre rotas
      [18, 22], [34, 95], [33, 74], [9, 10], [44, 18], [9, 114], [44, 103], // ao redor dos casebres
      [26, 74], [24, 79], [12, 25], [15, 95],               // rotação campo / sniper longe
    ];
    const OFF = [[0, 0], [2, 1], [-1, 2], [1, -2], [3, -1], [-2, -1]];
    const pos = [], CEL = 4, grade = new Map();
    const perto = (x, y, r) => {
      const r2 = r * r, n = Math.ceil(r / CEL), cx = Math.floor(x / CEL), cy = Math.floor(y / CEL);
      for (let dy = -n; dy <= n; dy++) for (let dx = -n; dx <= n; dx++) {
        const lista = grade.get((cx + dx) + ',' + (cy + dy)); if (!lista) continue;
        for (let i = 0; i < lista.length; i++) { const a = lista[i][0] - x, b = lista[i][1] - y; if (a * a + b * b < r2) return true; }
      }
      return false;
    };
    const plantar = (x, y) => {
      const e = S.espelho(x); if (!livre(x, y) || !livre(e, y)) return false;
      if (Math.min(dist[I(x, y)], dist[I(e, y)]) < 2) return false;
      if (perto(x, y, 3.8)) return false;
      pos.push([x, y]); const gk = Math.floor(x / CEL) + ',' + Math.floor(y / CEL); let gl = grade.get(gk); if (!gl) grade.set(gk, gl = []); gl.push([x, y]);
      gS(x, y, 6); gS(e, y, 6); return true;
    };
    for (const [fx, fy] of FOCOS) {
      let n = 0;
      for (const [dx, dy] of OFF) {
        if (n >= 2) break;
        if (plantar(fx + dx, fy + dy)) n++;
      }
    }
    S._arvoresCentro = pos.length;
  }
  for (let x = 0; x < W; x++) { gS(x, 0, 1); gS(x, H - 1, 1); }
  for (let y = 0; y < H; y++) { gS(0, y, 1); gS(W - 1, y, 1); }
  const mapa = { W, H, solid, floor, curva };
  S.marcarSobrados(mapa);
  S.mobiliar(mapa);
  mapa.alt = S.calcularAlturas(mapa);
  S.marcarTelhados(mapa);
  return mapa;
};
// ---------------- telhados que dá para pisar + escadas de mão ----------------
// mapa.telh: um item por casa/prédio com telhado. 'duas' = duas águas (cumeeira no lado maior, ~34°),
// 'plano' = laje (banco). alt = altura do beiral em px (1 andar = S.LAJE; sobrado = 2 andares).
// O desenho (mundo3d) e a física (fisica.js) usam esta mesma lista.
S.TELHADO = { incl: 0.68, beiral: 0.3 };
S.ESCADA_V = 150; // subida na escada de mão (px/s ≈ 4,5 m/s) // inclinação (altura/meia-largura) e quanto passa da parede (m)
S.marcarTelhados = function (mapa) {
  const W = S.W, H = S.H, fl = mapa.floor, an = mapa.andar, visto = new Uint8Array(W * H), telh = [], escT = [];
  const alto2 = i => an && (an[i] === 3 || an[i] === 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, f = fl[i]; if ((f !== S.CHAO.CASA && f !== S.CHAO.BANCO) || visto[i]) continue;
    let x0 = x, x1 = x, y0 = y, y1 = y; const fila = [i]; visto[i] = 1;
    while (fila.length) { const c = fila.pop(), a = c % W, b = (c / W) | 0; x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = a + dx, ny = b + dy, j = ny * W + nx; if (nx >= 0 && ny >= 0 && nx < W && ny < H && fl[j] === f && !visto[j]) { visto[j] = 1; fila.push(j); } } }
    if (f === S.CHAO.BANCO) { telh.push({ tipo: 'plano', x0, y0, x1, y1, alt: Math.round(4.6 / S.ESC) }); continue; }
    if (an && an[y0 * W + x0] === 5) continue; // casa com terraço: já tem laje de pisar
    const t = { tipo: 'duas', x0, y0, x1, y1, alt: S.LAJE * (alto2(y0 * W + x0) || alto2(y1 * W + x1) ? 2 : 1), id: telh.length, aoLongoX: (x1 - x0) >= (y1 - y0) };
    telh.push(t);
    // escada de mão: no lado comprido (beiral), numa parede cheia (sem janela nem porta), com chão livre do lado de fora
    const aoLongoX = t.aoLongoX, cand = [];
    const lados = aoLongoX ? [[0, -1, y0], [0, 1, y1]] : [[-1, 0, x0], [1, 0, x1]];
    for (const [nx, ny, fixo] of lados) {
      const a0 = aoLongoX ? x0 : y0, a1 = aoLongoX ? x1 : y1, meio = (a0 + a1) / 2;
      for (let k = a0 + 1; k <= a1 - 1; k++) {
        const tx = aoLongoX ? k : fixo, ty = aoLongoX ? fixo : k, iw = ty * W + tx;
        if (mapa.solid[iw] !== 1) continue;
        let livre = true;
        for (let d = 1; d <= 2 && livre; d++) for (let s = -1; s <= 1 && livre; s++) {
          const ox = tx + nx * d + (aoLongoX ? s : 0), oy = ty + ny * d + (aoLongoX ? 0 : s);
          if (ox < 1 || oy < 1 || ox >= W - 1 || oy >= H - 1) { livre = false; break; }
          const io = oy * W + ox; if (mapa.solid[io] || fl[io] === S.CHAO.CASA || fl[io] === S.CHAO.AGUA) livre = false;
        }
        if (livre) cand.push({ tx, ty, nx, ny, d: Math.abs(k - meio) });
      }
    }
    if (!cand.length) continue;
    cand.sort((a, b) => a.d - b.d);
    const c = cand[0], T = S.TILE;
    // ponto da escada: rente à face de fora da parede, no meio do quadrado
    escT.push({ x: (c.tx + 0.5) * T + c.nx * (T / 2 + 2), y: (c.ty + 0.5) * T + c.ny * (T / 2 + 2), nx: c.nx, ny: c.ny, topo: t.alt, tx: c.tx, ty: c.ty, telhado: t.id });
  }
  mapa.telh = telh; mapa.escT = escT;
};
// subir na escada de mão: perto dela, de frente e andando para a parede. Devolve a escada (ou null).
S.escadaPerto = function (mapa, p, inp) {
  if (!mapa.escT) return null;
  for (const e of mapa.escT) {
    const dx = p.x - e.x, dy = p.y - e.y, perp = dx * e.nx + dy * e.ny, lado = -dx * e.ny + dy * e.nx;
    if (Math.abs(lado) > 18 || perp < -6 || perp > S.R + 14) continue;
    if ((p.z || 0) > e.topo + 30) continue;
    const empurra = (inp.mx || 0) * -e.nx + (inp.my || 0) * -e.ny;
    if (empurra > 0.35 || (p.naEscada && empurra > -0.2 && !inp.pula)) return e;
  }
  return null;
};
// ---------------- móveis dentro das casas ----------------
// mapa.movel[i]: 1 sofá, 2 mesa com cadeiras, 3 cama, 4 caixotes, 5 armário baixo. Viram obstáculo baixo (tipo 4: bloqueia
// a passagem e segura bala até 0,9 m = cobertura agachado). Só encostados em parede, longe de porta e escada, e nunca
// fecham o caminho: depois de pôr cada móvel, toda a casa continua alcançável a partir das portas.
S.mobiliar = function (mapa) {
  const W = S.W, H = S.H, sol = mapa.solid, fl = mapa.floor, an = mapa.andar, movel = new Uint8Array(W * H);
  mapa.movel = movel;
  let sem = 91; const rnd = () => (sem = (sem * 16807) % 2147483647) / 2147483647;
  const I = (x, y) => y * W + x, D4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const parede = i => sol[i] === 1 || sol[i] === 5;
  const visto = new Uint8Array(W * H);
  for (let y0 = 1; y0 < H - 1; y0++) for (let x0 = 1; x0 < W / 2; x0++) {
    const i0 = I(x0, y0); if (visto[i0] || fl[i0] !== S.CHAO.CASA || sol[i0]) continue;
    // um cômodo: quadrados de casa livres ligados entre si
    const quarto = [], fila = [i0]; visto[i0] = 1;
    while (fila.length) { const c = fila.pop(); quarto.push(c); const x = c % W, y = (c / W) | 0; for (const [dx, dy] of D4) { const n = I(x + dx, y + dy); if (!visto[n] && fl[n] === S.CHAO.CASA && !sol[n]) { visto[n] = 1; fila.push(n); } } }
    if (quarto.length < 6) continue;
    // portas: quadrados livres do cômodo encostados em chão de fora
    const portas = quarto.filter(c => D4.some(([dx, dy]) => { const n = c + dx + dy * W; return fl[n] !== S.CHAO.CASA && !sol[n]; }));
    const alcancavel = () => { const v = new Set(), f2 = [...portas.filter(c => !sol[c])]; for (const c of f2) v.add(c); while (f2.length) { const c = f2.pop(); for (const [dx, dy] of D4) { const n = c + dx + dy * W; if (!v.has(n) && fl[n] === S.CHAO.CASA && !sol[n]) { v.add(n); f2.push(n); } } } return quarto.filter(c => !sol[c]).every(c => v.has(c)); };
    // o que cada lugar tem: galpão/armazém grande = caixotes e prateleiras; casa = um conjunto de casa de verdade
    // (sofá, mesa com cadeiras, cama, armário), cada um no máximo uma vez, na ordem de importância
    const galpao = quarto.length >= 55;
    const tipos = galpao ? [4, 5, 4, 4, 5, 4] : [1, 2, 3, 5]; let postos = 0;
    const maxPostos = galpao ? Math.min(6, Math.floor(quarto.length / 14)) : Math.min(4, Math.max(2, Math.floor(quarto.length / 8)));
    // começa pelos cantos encostados em parede, de forma estável (sem depender da ordem do preenchimento)
    quarto.sort((a, b) => a - b);
    for (const passada of [0, 1]) for (const c of quarto) {
      if (postos >= maxPostos) break;
      const x = c % W, y = (c / W) | 0;
      if (an && an[c]) { if (an[c] === 2) continue; }
      // longe de escada (2 quadrados) e de porta (1 quadrado)
      let perto = false; for (let dy = -2; dy <= 2 && !perto; dy++) for (let dx = -2; dx <= 2; dx++) { const n = I(x + dx, y + dy), d = Math.max(Math.abs(dx), Math.abs(dy)); if ((an && an[n] === 2) || (d <= 1 && (portas.includes(n) || movel[n]))) { perto = true; break; } }
      if (perto) continue;
      const lados = D4.filter(([dx, dy]) => parede(I(x + dx, y + dy)));
      if (lados.length < 1 || lados.length > 2 || (passada === 0 && rnd() > (galpao ? 0.35 : 0.6))) continue;
      // espelho também precisa estar livre (o mapa é simétrico)
      const e = I(S.espelho(x), y);
      if (sol[e] || fl[e] !== S.CHAO.CASA) continue;
      sol[c] = 4; sol[e] = 4;
      if (!alcancavel()) { sol[c] = 0; sol[e] = 0; continue; }
      const tp = tipos[postos % tipos.length];
      movel[c] = tp; movel[e] = tp; postos++;
    }
  }
};
// ---------------- sobrados: prédios de 2 andares com escada ----------------
// andar[i]: 1 = laje do 2º andar (piso de cima), 2 = escada, 3 = porta (no andar de cima vira parede), 4 = parede/janela alta (2 andares),
//          5 = parede de casa com terraço (dá para andar por cima), 6 = porta de casa com terraço (laje por cima)
S.LAJE = 140; // altura do piso de cima (px) = altura de um andar (4,2 m)
// [prédio x0, y0, x1, y1] e [escada x0, y0, x1, y1, sobe para: 'x+','x-','y+','y-'] em coordenadas da cidade (o lado direito é o espelho)
S.SOBRADOS = [
  { r: [2, 19, 14, 26], e: [4, 20, 9, 21, 'x+'] },   // armazém
  { r: [2, 37, 14, 44], e: [4, 42, 9, 43, 'x+'] },   // galpão
  { r: [29, 12, 35, 18], e: [30, 13, 31, 16, 'y+'] },  // junto ao posto
  { r: [29, 46, 35, 52], e: [30, 47, 31, 50, 'y+'] }, // junto ao desmanche
  { r: [2, 11, 8, 16], e: [3, 12, 6, 13, 'x+'] },
  { r: [2, 47, 8, 52], e: [3, 50, 6, 51, 'x+'] },
];
// terraços: telhado plano. `interno` = sobe por escada de dentro; senão escada de fora.
// `porta` = vão na mureta do telhado (acesso / posição de tiro)
S.TERRACOS = [
  { r: [29, 22, 34, 26], e: [35, 24, 37, 25, 'x-'], porta: [34, 24] },
  { r: [29, 39, 34, 43], e: [35, 41, 37, 42, 'x-'], porta: [34, 41] },
  // casas com escada interna até o telhado (porta = vão na mureta em cima da porta do térreo)
  { r: [13, 11, 19, 16], e: [14, 12, 15, 14, 'y+'], interno: 1, porta: [16, 16] },
  { r: [13, 47, 19, 52], e: [14, 49, 15, 51, 'y-'], interno: 1, porta: [16, 47] },
];
S.marcarSobrados = function (mapa) {
  const W = S.W, andar = new Uint8Array(W * S.H), esc = [], T = S.TILE;
  for (const sb of S.SOBRADOS) for (const lado of [0, 1]) {
    const X = x => lado ? S.espelho(S.OX + x) : S.OX + x, Y = y => S.OY + y;
    const [a, b, c, d] = sb.r, x0 = Math.min(X(a), X(c)), x1 = Math.max(X(a), X(c)), y0 = Y(b), y1 = Y(d);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * W + x, s = mapa.solid[i], bordaP = x === x0 || x === x1 || y === y0 || y === y1;
      if (bordaP) andar[i] = (s === 1 || s === 5) ? 4 : 3;   // parede alta, ou porta (fechada em cima)
      else if (s === 1 || s === 5) andar[i] = 4;              // parede de dentro também vai até o teto
      else andar[i] = 1;                                       // laje
    }
    let [ea, eb, ec, ed, dir] = sb.e;
    if (lado && dir[0] === 'x') dir = dir === 'x+' ? 'x-' : 'x+';
    const ex0 = Math.min(X(ea), X(ec)), ex1 = Math.max(X(ea), X(ec)), ey0 = Y(eb), ey1 = Y(ed);
    for (let y = ey0; y <= ey1; y++) for (let x = ex0; x <= ex1; x++) andar[y * W + x] = 2;
    esc.push({ x0: ex0 * T, y0: ey0 * T, x1: (ex1 + 1) * T, y1: (ey1 + 1) * T, dir, tx0: ex0, ty0: ey0, tx1: ex1, ty1: ey1 });
  }
  for (const tc of S.TERRACOS) for (const lado of [0, 1]) {
    const X = x => lado ? S.espelho(S.OX + x) : S.OX + x, Y = y => S.OY + y;
    const [a, b, c, d] = tc.r, x0 = Math.min(X(a), X(c)), x1 = Math.max(X(a), X(c)), y0 = Y(b), y1 = Y(d);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * W + x, s = mapa.solid[i], bordaP = x === x0 || x === x1 || y === y0 || y === y1;
      andar[i] = (s === 1 || s === 5) ? 5 : bordaP ? 6 : 1;
    }
    // porta no terraço: abre a mureta (vão para sair / atirar)
    if (tc.porta) {
      const ax = X(tc.porta[0]), ay = Y(tc.porta[1]), i = ay * W + ax;
      mapa.solid[i] = 0; andar[i] = 1;
    }
    let [ea, eb, ec, ed, dir] = tc.e;
    if (lado && dir[0] === 'x') dir = dir === 'x+' ? 'x-' : 'x+';
    const ex0 = Math.min(X(ea), X(ec)), ex1 = Math.max(X(ea), X(ec)), ey0 = Y(eb), ey1 = Y(ed);
    for (let y = ey0; y <= ey1; y++) for (let x = ex0; x <= ex1; x++) if (!mapa.solid[y * W + x]) andar[y * W + x] = 2;
    esc.push({ x0: ex0 * T, y0: ey0 * T, x1: (ex1 + 1) * T, y1: (ey1 + 1) * T, dir, tx0: ex0, ty0: ey0, tx1: ex1, ty1: ey1, fora: tc.interno ? 0 : 1 });
  }
  mapa.andar = andar; mapa.esc = esc;
};
// altura da escada (px acima do chão) num ponto: 0 no pé, S.LAJE no alto
S.rampaEm = function (mapa, x, y) {
  for (const e of mapa.esc) if (x >= e.x0 && x < e.x1 && y >= e.y0 && y < e.y1) {
    const k = e.dir === 'x+' ? (x - e.x0) / (e.x1 - e.x0) : e.dir === 'x-' ? (e.x1 - x) / (e.x1 - e.x0) : e.dir === 'y+' ? (y - e.y0) / (e.y1 - e.y0) : (e.y1 - y) / (e.y1 - e.y0);
    return Math.max(0, Math.min(1, k)) * S.LAJE;
  }
  return 0;
};
// onde o pé apoia (px acima do terreno), sabendo a altura atual z: laje do 2º andar, escada ou chão
S.pisoEm = function (mapa, x, y, z) {
  if (!mapa.andar) return 0;
  const tx = Math.floor(x / S.TILE), ty = Math.floor(y / S.TILE); if (tx < 0 || ty < 0 || tx >= S.W || ty >= S.H) return 0;
  const a = mapa.andar[ty * S.W + tx];
  if (a === 1 || a === 5 || a === 6) return z >= S.LAJE - 16 ? S.LAJE : 0;
  if (a === 2) { const r = S.rampaEm(mapa, x, y); return z >= r - 46 ? r : 0; }
  return 0;
};
S.andarEm = (mapa, tx, ty) => mapa.andar ? mapa.andar[ty * S.W + tx] : 0;
const C = (x, y) => ({ x: (S.OX + x) * S.TILE, y: (S.OY + y) * S.TILE });
const Cm = (x, y) => ({ x: S.MW - (S.OX + x) * S.TILE, y: (S.OY + y) * S.TILE });
// mesma coisa, mas dentro da base (que fica nas pontas do mapa)
const Cb = (x, y) => ({ x: (S.BX + x) * S.TILE, y: (S.OY + y) * S.TILE });
const Cbm = (x, y) => ({ x: S.MW - (S.BX + x) * S.TILE, y: (S.OY + y) * S.TILE });
S.Cb = Cb; S.Cbm = Cbm;
S.COFRES = [Cb(5.5, 32), Cbm(5.5, 32)];
S.BAUS = [Cb(15.5, 19.5), Cbm(15.5, 19.5)];
S.LOJAS = [Cb(15.5, 44.5), Cbm(15.5, 44.5)];
// cela de cada base: dentro (quadrados livres) e a grade
S.CELAS = [0, 1].map(t => {
  const gx = t ? S.espelho(S.BX + 7) : S.BX + 7, dentro = [];
  for (let y = 19; y <= 21; y++) for (let x = 4; x <= 6; x++) { const tx = t ? S.espelho(S.BX + x) : S.BX + x; dentro.push({ x: tx * S.TILE + 20, y: (S.OY + y) * S.TILE + 20 }); }
  return { dentro, grade: [S.I(gx, S.OY + 20), S.I(gx, S.OY + 21)], porta: { x: gx * S.TILE + 20, y: (S.OY + 21) * S.TILE } };
});
S.ehCofre = (x, y) => (y === S.OY + 31 || y === S.OY + 32) && (x === S.BX + 5 || x === S.espelho(S.BX + 5));
S.TERRITORIOS = [
  Object.assign(C(S.POSTO_L.cx, S.POSTO_L.cy), { nome: 'Posto Guilhon', icone: '⛽', r: 190, desc: '+$60 no cofre a cada 30 s e conserta carros' }),
  Object.assign(C(S.DESM_L.cx, S.DESM_L.cy), { nome: 'Desmanche', icone: '🔧', r: 190, desc: '+$60 no cofre a cada 30 s e +20 de material' }),
];
// casebres no campo (tiles absolutos no oeste; o leste é espelho)
// (4 deles ficavam em cima da estrada do anel; agora todos com 3 quadrados de folga de qualquer estrada)
S.CASEBRES = [[20, 18], [30, 98], [29, 70], [5, 6], [40, 14], [5, 110], [40, 99]];
S.PLANOS = (() => { const l = [[S.BX + 1, S.OY + 15, S.BX + 21, S.OY + 48]]; for (const [x, y] of S.CASEBRES) l.push([x - 2, y - 2, x + 8, y + 7]); for (const t of S.TERRACOS) l.push([S.OX + Math.min(t.r[0], t.e[0]) - 1, S.OY + Math.min(t.r[1], t.e[1]) - 1, S.OX + Math.max(t.r[2], t.e[2]) + 1, S.OY + Math.max(t.r[3], t.e[3]) + 1]); return l.flatMap(([a, b, c, d]) => [[a, b, c, d], [S.W - c, b, S.W - a, d]]); })();
// ---------------- farm ----------------
const Tp = (x, y) => ({ x: x * S.TILE + 20, y: y * S.TILE + 20 }); // tile absoluto
// pontos de spawn raro: ~65% praça/entorno, ~35% secundários (túnel, lago, morros)
S.LENDARIAS = [
  Object.assign(Tp(S.OX + S.PRACA_L.cx, S.OY + S.PRACA_L.cy), { nome: 'Praça Central', zona: 'praca' }),
  Object.assign(Tp(S.OX + 44, S.OY + 22), { nome: 'entorno oeste da praça', zona: 'praca' }),
  Object.assign(Tp(S.OX + 52, S.OY + 26), { nome: 'entorno leste da praça', zona: 'praca' }),
  Object.assign(Tp(S.OX + 48, S.OY + 20), { nome: 'fonte da praça', zona: 'praca' }),
  Object.assign(Tp(100, 104), { nome: 'meio do túnel', zona: 'sec' }),
  Object.assign(Tp(48, 9), { nome: 'estrada do lago (oeste)', zona: 'sec' }),
  Object.assign(Tp(152, 9), { nome: 'estrada do lago (leste)', zona: 'sec' }),
  Object.assign(Tp(28, 92), { nome: 'morro do sudoeste', zona: 'sec' }),
  Object.assign(Tp(172, 92), { nome: 'morro do sudeste', zona: 'sec' }),
];
// pacote aéreo: mesma lógica de zonas (praça prioritária)
S.DROP_ZONAS = {
  praca: [
    [S.OX + S.PRACA_L.cx, S.OY + S.PRACA_L.cy], [S.OX + 42, S.OY + 22], [S.OX + 54, S.OY + 22],
    [S.OX + 42, S.OY + 27], [S.OX + 54, S.OY + 27], [S.OX + 48, S.OY + 21],
  ],
  sec: [[55, 18], [145, 18], [40, 100], [160, 100], [100, 14], [70, 88], [130, 88]],
};
S.sortearZona = function (pesoPraca = 0.65) {
  const naPraca = Math.random() < pesoPraca;
  const lista = naPraca ? S.DROP_ZONAS.praca : S.DROP_ZONAS.sec;
  return lista[Math.floor(Math.random() * lista.length)];
};
S.sortearLendaria = function () {
  const prim = S.LENDARIAS.filter(l => l.zona === 'praca');
  const sec = S.LENDARIAS.filter(l => l.zona !== 'praca');
  const pool = Math.random() < 0.65 ? prim : sec;
  return pool[Math.floor(Math.random() * pool.length)];
};
S.ASSALTOS = [Object.assign(Tp(S.OX + 12, S.OY + 16), { nome: 'Mercadinho Oeste' }), Object.assign(Tp(S.espelho(S.OX + 12), S.OY + 16), { nome: 'Mercadinho Leste' }), Object.assign(Tp(S.OX + 11, S.OY + 47), { nome: 'Farmácia Oeste' }), Object.assign(Tp(S.espelho(S.OX + 11), S.OY + 47), { nome: 'Farmácia Leste' })];
S.ASSALTO = { tempo: 12, volta: 180, min: 450, max: 750 };
S.CARGA_PONTOS = [Tp(24, 22), Tp(176, 22), Tp(34, 106), Tp(166, 106)];
S.CARGA = { cofre: 900, portador: 150 };
S.OFICINAS = [Cb(9.5, 40.5), Cbm(9.5, 40.5)];
S.MELHORIAS = {
  oficina: { nome: 'Oficina', icone: '🏭', precos: [800, 1600, 3000], desc: n => `+$${[0, 40, 80, 130][n]} no cofre a cada 30 s` },
  bau:     { nome: 'Baú maior', icone: '📦', precos: [1000, 2000], desc: n => `+${n * 10} espaços no baú do time` },
  muro:    { nome: 'Muros reforçados', icone: '🧱', precos: [900, 1800], desc: n => `Construções ${n * 40}% mais fortes` },
  alarme:  { nome: 'Alarme da base', icone: '🚨', precos: [600], desc: () => 'Avisa quando um inimigo entra na base' },
};
S.RENDA_OFICINA = [0, 40, 80, 130];
S.DESMANCHE = { tempo: 30, cofre: 1000 };
S.BANCO = { x0: (S.OX + S.BANCO_L.x0 + 1) * S.TILE, y0: (S.OY + S.BANCO_L.y0) * S.TILE, x1: (S.OX + S.BANCO_L.x1) * S.TILE, y1: (S.OY + S.BANCO_L.y1) * S.TILE, x: (S.OX + S.BANCO_L.cx) * S.TILE, y: (S.OY + S.BANCO_L.cy) * S.TILE };
S.SPAWN_CARROS = [
  Object.assign(Cb(13, 32), { ang: 0, tipo: 'suv', team: 0 }), Object.assign(Cbm(13, 32), { ang: Math.PI, tipo: 'suv', team: 1 }),
  // cidade: no meio da pista (coords absolutas), longe de saco/árvore que enroscava o carro
  { x: 76.5 * S.TILE, y: 40.5 * S.TILE, ang: Math.PI / 2, tipo: 'sedan', team: -1 },
  { x: 123.5 * S.TILE, y: 40.5 * S.TILE, ang: Math.PI / 2, tipo: 'police', team: -1 },
  { x: 76.5 * S.TILE, y: 82.5 * S.TILE, ang: -Math.PI / 2, tipo: 'van', team: -1 },
  { x: 123.5 * S.TILE, y: 82.5 * S.TILE, ang: -Math.PI / 2, tipo: 'sedan', team: -1 },
  // anel na saída do portão (antes nascia dentro do muro da base)
  { x: 28.5 * S.TILE, y: 60.5 * S.TILE, ang: 0, tipo: 'esportivo', team: -1 },
  { x: (S.W - 28.5) * S.TILE, y: 60.5 * S.TILE, ang: Math.PI, tipo: 'esportivo', team: -1 },
];
S.CAIXAS = (() => {
  const l = [], T = S.TILE;
  for (const [x, y] of [[4, 12], [8, 15], [12, 12], [17, 15], [4, 51], [8, 48], [12, 51], [17, 48], [30, 10], [34, 15], [30, 52], [34, 50], [29, 20], [29, 44], [20, 21], [20, 42], [39, 10], [39, 53]])
    { l.push({ x: (S.OX + x) * T + 20, y: (S.OY + y) * T + 20 }); l.push({ x: S.espelho(S.OX + x) * T + 20, y: (S.OY + y) * T + 20 }); }
  for (const [x, y] of [[28, 20], [10, 38], [12, 82], [6, 64], [32, 112], [30, 96]])
    { l.push({ x: x * T + 20, y: y * T + 20, fora: 1 }); l.push({ x: S.espelho(x) * T + 20, y: y * T + 20, fora: 1 }); }
  for (const [x, y] of [[18, 34], [50, 18], [55, 108], [34, 106], [78, 24], [20, 94]])
    { l.push({ x: x * T + 20, y: y * T + 20 }); l.push({ x: S.espelho(x) * T + 20, y: y * T + 20 }); }
  for (const [x, y] of S.CASEBRES) for (const [dx, dy] of [[1, 1], [4, 2]]) { l.push({ x: (x + dx) * T + 20, y: (y + dy) * T + 20, fora: 1 }); l.push({ x: S.espelho(x + dx) * T + 20, y: (y + dy) * T + 20, fora: 1 }); }
  const cid = (x, y) => { l.push({ x: (S.OX + x) * T + 20, y: (S.OY + y) * T + 20 }); l.push({ x: S.espelho(S.OX + x) * T + 20, y: (S.OY + y) * T + 20 }); };
  for (const [x, y] of [[4, 21], [7, 24], [11, 21], [13, 24], [4, 39], [7, 42], [11, 39], [13, 42]]) cid(x, y);
  // loot extra na praça (simétrico via cid)
  for (const [x, y] of [[42, 21], [54, 21], [42, 27], [54, 27]]) cid(x, y);
  return l;
})();
S.N_CAIXAS = 16; // caixas especiais por partida: só épicas (roxas) e lendárias (douradas), abrem com E
S.CAIXA_LENDARIA = 0.3; // chance de uma caixa nascer lendária (o resto é épica)
// loot no chão (estilo battle royale): espalhado pelo mapa todo e dentro das casas; chegue perto e aperte F
// n = itens na partida · casa = parte dentro das casas · dist = distância mínima entre itens (px) · volta = segundos
// para um item pego nascer de novo em outro lugar · raio = distância para pegar (px)
S.LOOT_CHAO = { n: 260, casa: 0.5, dist: 110, volta: 45, raio: 60 };
// sorteia um item de chão. sorte 0..1 (longe de casa, alto, fora da cidade = mais raro)
S.sortearLootChao = function (sorte) {
  const r = Math.random(), mun = { leve: 30, pesada: 30, cartucho: 10, mun_smg: 40, mun_sniper: 6, mun_mg: 50 };
  if (r < 0.22) { const ids = Object.keys(S.ARMAS).filter(k => k !== 'dourada'), id = ids[Math.floor(Math.random() * ids.length)], rr = Math.min(3, S.sortearRaridade(sorte * 0.6)); const a = S.novaArma(id, rr); return { id, q: 1, r: a.r, p: a.p }; }
  if (r < 0.48) { const k = Object.keys(mun)[Math.floor(Math.random() * 6)]; return { id: k, q: mun[k] }; }
  if (r < 0.60) return { id: 'bandagem', q: 2 };
  if (r < 0.65) return { id: 'kit', q: 1 };
  if (r < 0.74) { const id = ['colete', 'capacete', 'mochila'][Math.floor(Math.random() * 3)]; return { id, q: 1, r: Math.random() < 0.25 + sorte * 0.3 ? 2 : 1 }; }
  if (r < 0.79) return { id: 'granada', q: 1 };
  if (r < 0.83) return { id: 'fumaca', q: 1 };
  if (r < 0.89) return { id: 'placa', q: 1 };
  if (r < 0.96) return { id: 'material', q: 20 + Math.floor(Math.random() * 16) };
  if (r < 0.98) return { id: 'adrenalina', q: 1 };
  return { id: Math.random() < 0.5 ? 'galao' : 'reparo', q: 1 };
};
S.SPAWNS = (mapa) => {
  const r = [[], []];
  for (let y = 19; y <= 44; y++) for (let x = 9; x <= 15; x++) {
    if (y >= 28 && y <= 35) continue;
    const gx = S.BX + x, gy = S.OY + y;
    if (!mapa.solid[I(gx, gy)]) r[0].push({ x: gx * S.TILE + 20, y: gy * S.TILE + 20 });
    if (!mapa.solid[I(S.espelho(gx), gy)]) r[1].push({ x: S.espelho(gx) * S.TILE + 20, y: gy * S.TILE + 20 });
  }
  return r;
};
// ---------------- estradas curvas, lago e morros ----------------
const espX = p => p.map(([x, y]) => [S.W - x, y]);
S.CURVAS = (() => {
  // anel perimetral do mapa 200×120 + ramais norte (posto/lago) e sul (túnel)
  const anel = { fechada: true, larg: 6, pts: [[28, 7], [50, 9.5], [72, 6], [100, 6], [128, 6], [150, 9.5], [172, 7], [186, 16], [194, 35], [195, 60], [194, 85], [186, 104], [172, 112], [150, 109], [128, 113], [100, 111], [72, 113], [50, 109], [28, 112], [14, 104], [6, 85], [5, 60], [6, 35], [14, 16]] };
  const lado = [
    { larg: 6, pts: [[72, 34], [70, 26], [66, 18], [68, 11], [72, 7]] },          // liga cidade → anel norte
    { larg: 5, pts: [[66, 90], [62, 96], [66, 104], [72, 104]] },                 // liga → túnel
    { larg: 5, pts: [[66, 104], [62, 108], [68, 112]] },
  ];
  return [anel, ...lado, ...lado.map(c => ({ larg: c.larg, pts: espX(c.pts) }))];
})();
S.amostrarCurva = function (cv) {
  const p = cv.pts, n = p.length, out = [], seg = cv.fechada ? n : n - 1;
  const g = i => cv.fechada ? p[(i + n) % n] : p[Math.max(0, Math.min(n - 1, i))];
  for (let i = 0; i < seg; i++) {
    const p0 = g(i - 1), p1 = g(i), p2 = g(i + 1), p3 = g(i + 2), L = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), k = Math.max(2, Math.ceil(L / 0.3));
    for (let j = 0; j < k; j++) {
      const t = j / k, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  if (!cv.fechada) out.push(p[n - 1]);
  return out;
};
// forma do lago: < 1 é água
// encaixado entre o anel (norte), a avenida (sul) e as duas estradas laterais, sem encostar em nenhuma
S.lagoForma = (x, y) => { const dx = (x - 100) / 16, dy = (y - 18) / 5, a = Math.atan2(dy, dx); return Math.hypot(dx, dy) / (1 + 0.14 * Math.sin(3 * a) + 0.08 * Math.cos(4 * a) + 0.05 * Math.sin(a)); };
// morros: [x, y, raio, altura em m] — bordas N/S e flancos (snipers); espelhados
S.MORROS = (() => { const l = [[34, 21, 14, 10.5], [52, 19, 10, 7.5], [34, 47, 11, 8], [43, 71, 11, 8.5], [20, 97, 14, 10.5], [51, 97, 11, 8], [76, 16, 9, 6.5], [9, 86, 10, 6]]; /* nos maiores campos abertos (longe de estrada, base e casa) */ return l.filter(m => m[2] > 0).flatMap(m => [m, [S.W - m[0], m[1], m[2], m[3]]]); })();
// morrinhos baixos na praça e faixas verdes em volta da cidade
S.MORROS_BAIXOS = (() => { const l = [[86, 50, 4, 2.1], [86, 68, 4, 2.1], [92, 48, 3, 1.6], [92, 70, 3, 1.6], [48, 24, 5, 2.6], [72, 94, 5, 2.4]]; return l.flatMap(m => [m, [S.W - m[0], m[1], m[2], m[3]]]); })();
// túnel no vale sul
S.TUNEL = { x0: 60, x1: S.W - 60, y0: 102, rampa: 14, fundo: -3.5, morro: 2.0 };
// trecho coberto (quadrados) e paredes de contenção: as duas fileiras de muro de ponta a ponta
S.TUNEL.c0 = S.TUNEL.x0 + S.TUNEL.rampa; S.TUNEL.c1 = S.TUNEL.x1 - S.TUNEL.rampa - 1;
S.TUNEL.p0 = S.TUNEL.x0 + 4; S.TUNEL.p1 = S.TUNEL.x1 - 4;
S.tunelParede = (x, y) => (y === S.TUNEL.y0 - 1 || y === S.TUNEL.y0 + 4) && x >= S.TUNEL.p0 && x <= S.TUNEL.p1;
S.calcularAlturas = function (mapa) {
  const W = S.W, H = S.H, alt = new Float32Array((W + 1) * (H + 1)), sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  // distância (em tiles) até qualquer coisa que não seja grama/terra/árvore
  let gramaLonge = null;
  if (mapa && mapa.floor) {
    gramaLonge = new Int16Array(W * H).fill(99); const q = [], D4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let i = 0; i < W * H; i++) { const f = mapa.floor[i], s = mapa.solid[i]; if ((s && s !== 6) || (f !== S.CHAO.GRAMA && f !== S.CHAO.TERRA)) { gramaLonge[i] = 0; q.push(i); } }
    for (let k = 0; k < q.length; k++) { const c = q[k], x = c % W, y = (c / W) | 0, d1 = gramaLonge[c] + 1; for (let di = 0; di < 4; di++) { const nx = x + D4[di][0], ny = y + D4[di][1]; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const n = ny * W + nx; if (gramaLonge[n] > d1) { gramaLonge[n] = d1; q.push(n); } } }
  }
  // distância (em tiles) até a rua mais perto: os morros grandes não sobem em cima de rua
  let ruaLonge = null;
  if (mapa && mapa.floor) {
    ruaLonge = new Int16Array(W * H).fill(99); const q = [], D4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let i = 0; i < W * H; i++) if (mapa.floor[i] === S.CHAO.RUA || (mapa.curva && mapa.curva[i] === 1)) { ruaLonge[i] = 0; q.push(i); }
    for (let k = 0; k < q.length; k++) { const c = q[k], x = c % W, y = (c / W) | 0, d1 = ruaLonge[c] + 1; for (let di = 0; di < 4; di++) { const nx = x + D4[di][0], ny = y + D4[di][1]; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const n = ny * W + nx; if (ruaLonge[n] > d1) { ruaLonge[n] = d1; q.push(n); } } }
  }
  const pertoDe = (arr, cx, cy) => { let g = 99; for (const [dx, dy] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) { const x = cx + dx, y = cy + dy; if (x >= 0 && y >= 0 && x < W && y < H) g = Math.min(g, arr[y * W + x]); } return g; };
  for (let cy = 0; cy <= H; cy++) for (let cx = 0; cx <= W; cx++) {
    let h = 0;
    for (const [mx, my, r, a] of S.MORROS) { const d = Math.hypot(cx - mx, cy - my) / r; if (d < 1) h += a * (0.5 + 0.5 * Math.cos(Math.PI * d)) ** 1.05; } // perfil mais largo (encosta longa)
    const dCid = Math.max(S.OX - 2 - cx, cx - (S.OX + S.TW + 2), S.OY - 2 - cy, cy - (S.OY + S.TH + 2), 0);
    h *= sm(0, 6, dCid) * sm(1, 5, Math.min(cx, cy, W - cx, H - cy));
    if (ruaLonge) h *= sm(1, 5, pertoDe(ruaLonge, cx, cy)); // o morro desce até o nível antes de chegar na rua
    // morrinhos baixos perto do centro: só na grama, longe de rua, casa e calçada
    if (gramaLonge) { let hb = 0; for (const [mx, my, r, a] of S.MORROS_BAIXOS) { const d = Math.hypot(cx - mx, cy - my) / r; if (d < 1) hb += a * (0.5 + 0.5 * Math.cos(Math.PI * d)); } if (hb) { let g = 99; for (const [dx, dy] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) { const x = cx + dx, y = cy + dy; if (x >= 0 && y >= 0 && x < W && y < H) g = Math.min(g, gramaLonge[y * W + x]); } h += hb * sm(0.5, 2.5, g); } }
    // bases e casebres em chão plano (com borda suave)
    for (const [a, b, c, d] of S.PLANOS) { const dd = Math.max(a - cx, cx - c - 1, b - cy, cy - d - 1, 0); h *= sm(0, 4, dd); }
    // túnel: a pista desce em rampa entre dois muros de contenção e o meio fica 3,5 m abaixo do chão.
    // Por fora dos muros o chão fica no nível, e sobre o trecho coberto sobe um morro (a terra em cima do túnel).
    const tY = S.TUNEL.y0, TU = S.TUNEL;
    if (cy >= tY - 7 && cy <= tY + 8 && cx >= TU.x0 - 2 && cx <= TU.x1 + 2) {
      const fx = sm(TU.x0, TU.x0 + TU.rampa, cx) * sm(TU.x1, TU.x1 - TU.rampa, cx);
      const entreMuros = cx >= TU.p0 && cx <= TU.p1 + 1;
      if (entreMuros && cy >= tY && cy <= tY + 4) h = TU.fundo * fx; // pista (vértices entre os muros)
      else if (entreMuros) {
        // morro por cima: cheio no trecho coberto, morrendo 3 quadrados depois das bocas; ao sul acaba antes da avenida
        const mx = sm(TU.c0 - 3, TU.c0, cx) * sm(TU.c1 + 4, TU.c1 + 1, cx);
        const d = cy < tY ? tY - 1 - cy : cy - (tY + 5), perfil = cy < tY ? [1, 0.95, 0.8, 0.55, 0.3, 0.1][d] || 0 : [1, 0.5][d] || 0;
        h = Math.max(h * (1 - perfil * mx), TU.morro * perfil * mx);
      } else {
        const fy = cy < tY + 2 ? sm(tY - 3, tY - 1, cy) : sm(tY + 7, tY + 3, cy);
        h = h * (1 - fy) + TU.fundo * fx * fy;
      }
    }
    const lg = S.lagoForma(cx, cy); if (lg < 1.25) h = Math.min(h, -1.4 * sm(1.25, 0.55, lg));
    alt[cy * (W + 1) + cx] = h;
  }
  // sem barranco: nenhuma encosta passa de ~40° (dá para subir andando). Onde passa, os dois vértices se
  // aproximam um pouco de cada vez (o alto desce, o baixo sobe), até ficar no limite. "fixo" = não mexe (ruas).
  const limitarEncostas = (fixo) => {
    const lim = Math.tan(40 * Math.PI / 180) * S.TILE * S.ESC, limD = lim * Math.SQRT2, N = W + 1;
    // o muro do túnel separa a pista do morro: ali o degrau é de propósito (fica escondido dentro do muro)
    const TU = S.TUNEL, ladoTunel = (k) => { const cx = k % N, cy = (k / N) | 0; if (cx < TU.p0 || cx > TU.p1 + 1 || cy < TU.y0 - 1 || cy > TU.y0 + 5) return 0; return cy >= TU.y0 && cy <= TU.y0 + 4 ? 1 : 2; };
    const aplicar = (k, v, lv) => {
      const d = alt[k] - alt[v], ex = Math.abs(d) - lv; if (ex <= 0.001) return false;
      const lk = ladoTunel(k), lv2 = ladoTunel(v); if (lk && lv2 && lk !== lv2) return false;
      const fk = fixo && fixo[k], fv = fixo && fixo[v]; if (fk && fv) return false;
      const c = ex * Math.sign(d) * (fk || fv ? 1 : 0.5);
      if (!fk) alt[k] -= c; if (!fv) alt[v] += c; return true;
    };
    for (let passo = 0; passo < 40; passo++) {
      let mexeu = 0;
      for (let cy = 0; cy <= H; cy++) {
        const row = cy * N;
        for (let cx = 0; cx <= W; cx++) {
          const k = row + cx;
          if (cx < W && aplicar(k, k + 1, lim)) mexeu++;
          if (cy < H && aplicar(k, k + N, lim)) mexeu++;
          if (cx < W && cy < H && aplicar(k, k + N + 1, limD)) mexeu++;
        }
      }
      if (!mexeu) break;
    }
  };
  limitarEncostas(null);
  // ruas sem calombo: no asfalto o chão é alisado várias vezes, virando ladeira suave (o túnel fica como está)
  if (mapa && mapa.floor) {
    const naRua = (cx, cy) => { for (let dy = -1; dy <= 0; dy++) for (let dx = -1; dx <= 0; dx++) { const x = cx + dx, y = cy + dy; if (x >= 0 && y >= 0 && x < W && y < H) { const i = y * W + x, f = mapa.floor[i]; if (f === S.CHAO.RUA || (mapa.curva && mapa.curva[i])) return true; } } return false; };
    const tY = S.TUNEL.y0;
    const lista = []; for (let cy = 1; cy < H; cy++) for (let cx = 1; cx < W; cx++) if (naRua(cx, cy) && !(cy >= tY - 4 && cy <= tY + 8 && cx >= S.TUNEL.x0 - 2 && cx <= S.TUNEL.x1 + 2)) lista.push(cy * (W + 1) + cx);
    const R2 = 3, fixo = new Uint8Array((W + 1) * (H + 1)); for (const k of lista) fixo[k] = 1;
    for (let passo = 0; passo < 6; passo++) {
      const novo = new Float32Array(lista.length);
      lista.forEach((k, i) => { const cx = k % (W + 1), cy = (k / (W + 1)) | 0; let s = 0, n = 0; for (let dy = -R2; dy <= R2; dy++) for (let dx = -R2; dx <= R2; dx++) { const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x > W || y > H) continue; s += alt[y * (W + 1) + x]; n++; } novo[i] = s / n; });
      lista.forEach((k, i) => { alt[k] = novo[i]; });
    }
    limitarEncostas(fixo); // a rua já alisada fica parada; o barranco em volta dela é que se ajeita
  }
  return alt;
};
// altura do chão (em px) no ponto x, y (px)
S.alturaEm = function (mapa, x, y) {
  const a = mapa && mapa.alt; if (!a) return 0;
  const W = S.W, fx = Math.max(0, Math.min(W - 0.001, x / S.TILE)), fy = Math.max(0, Math.min(S.H - 0.001, y / S.TILE)), ix = fx | 0, iy = fy | 0, tx = fx - ix, ty = fy - iy, k = iy * (W + 1) + ix;
  // cada quadrado é 2 triângulos com a diagonal (x+1, y) → (x, y+1): a MESMA do chão desenhado (three.js)
  // e do chão físico (Rapier). Assim o pé fica exatamente no chão que aparece na tela.
  const a00 = a[k], a10 = a[k + 1], a01 = a[k + W + 1], a11 = a[k + W + 2];
  const h = tx + ty < 1 ? a00 + (a10 - a00) * tx + (a01 - a00) * ty : a11 + (a01 - a11) * (1 - tx) + (a10 - a11) * (1 - ty);
  return h / S.ESC;
};
S.naAgua = (mapa, x, y) => S.floorAt(mapa, x, y) === S.CHAO.AGUA;
S.floorAt = (mapa, x, y) => { const tx = Math.floor(x / S.TILE), ty = Math.floor(y / S.TILE); return (tx < 0 || ty < 0 || tx >= S.W || ty >= S.H) ? -1 : mapa.floor[I(tx, ty)]; };
S.naBase = (mapa, x, y, team) => S.floorAt(mapa, x, y) === 3 + team || S.floorAt(mapa, x, y) === S.CHAO.GARAGEM && (x < S.MW / 2) === (team === 0);
S.baseInimiga = (mapa, i, team) => { const f = mapa.floor[i]; if (f === (team === 0 ? 4 : 3)) return true; if (f === S.CHAO.GARAGEM) return ((i % S.W) < S.W / 2) !== (team === 0); return false; };

// ---------------- física do jogador ----------------
// mapa.solid, mapa.tTeam (dono das construções), mapa.prep (true = bases fechadas)
S.bloqueia = function (mapa, i, team, z) {
  const s = mapa.solid[i];
  if (mapa.andar && s === 0) {
    const a = mapa.andar[i];
    if (a === 3 && z > S.LAJE - 16) return true;
    if (a === 2) { const tx = i % S.W, ty = (i / S.W) | 0, r = S.rampaEm(mapa, (tx + 0.5) * S.TILE, (ty + 0.5) * S.TILE); if (z < r - 46) return true; }
  }
  if (s === 0) return mapa.prep && S.baseInimiga(mapa, i, team);
  if (mapa.andar && mapa.andar[i] === 5 && z >= S.LAJE - 16) return false; // em cima do terraço, a parede é chão
  if (s === 4) return z < 28;
  if (s === 3) return mapa.tTeam[i] !== team;
  return true;
};
S.bloqueado = function (mapa, px, py, team, z, r = S.R) {
  const T = S.TILE, x0 = Math.floor((px - r) / T), x1 = Math.floor((px + r) / T), y0 = Math.floor((py - r) / T), y1 = Math.floor((py + r) / T);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
    if (tx < 0 || ty < 0 || tx >= S.W || ty >= S.H) return true;
    if (mapa.solid[I(tx, ty)] === 6) continue; // árvore: tronco redondo, tratado em empurrarArvores
    if (!S.bloqueia(mapa, I(tx, ty), team, z)) continue;
    const cx = Math.max(tx * T, Math.min(px, tx * T + T)), cy = Math.max(ty * T, Math.min(py, ty * T + T));
    if ((px - cx) ** 2 + (py - cy) ** 2 < r * r) return true;
  }
  return false;
};
// tronco das árvores: círculo pequeno no meio do quadrado; quem encosta escorrega em volta (não gruda)
S.TRONCO = 16; // raio do tronco (px): 0,48 m → tronco de ~1 m, dá para se esconder atrás
S.empurrarArvores = function (mapa, p, r = S.R) {
  const T = S.TILE, x0 = Math.floor((p.x - r - S.TRONCO) / T), x1 = Math.floor((p.x + r + S.TRONCO) / T), y0 = Math.floor((p.y - r - S.TRONCO) / T), y1 = Math.floor((p.y + r + S.TRONCO) / T);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
    if (tx < 0 || ty < 0 || tx >= S.W || ty >= S.H || mapa.solid[I(tx, ty)] !== 6) continue;
    const cx = tx * T + T / 2, cy = ty * T + T / 2, dx = p.x - cx, dy = p.y - cy, d = Math.hypot(dx, dy), min = r + S.TRONCO;
    if (d >= min) continue;
    const nx = d > 0.01 ? dx / d : 1, ny = d > 0.01 ? dy / d : 0, nx2 = cx + nx * min, ny2 = cy + ny * min;
    if (!S.bloqueado(mapa, nx2, ny2, p.team, p.z || 0, r)) { p.x = nx2; p.y = ny2; }
    // tira só a parte da velocidade que vai contra o tronco
    const vn = (p.vx || 0) * nx + (p.vy || 0) * ny; if (vn < 0) { p.vx -= vn * nx; p.vy -= vn * ny; }
  }
};
S.VEL = { anda: 240, corre: 372, // +20% (era 200 andando e 310 correndo)
  agachado: 105, mira: 145, ar: 0.35, escolta: 0.55, atirando: 0.82 }; // escolta: quem carrega um preso no ombro; atirando: segurando o gatilho
// multiplicador de velocidade: classe, peso do dinheiro, curando, segurando E
S.mult = (cls, cash, curando, lento, adren, pesada) => (cls === 'assaltante' ? 1.06 : 1) * (1 - Math.min(0.25, cash / (cls === 'assaltante' ? 9000 : 6000))) * (curando ? 0.5 : 1) * (lento ? 0.45 : 1) * (adren ? S.ADREN.vel : 1) * (pesada ? 0.88 : 1);
// pulo: gravidade de jogo (o real, 10 m/s², parecia lua): sobe ~1 m (passa saco e mureta) e volta em ~0,6 s.
// queda: dano a partir da velocidade de quem cai de ~2,6 m (pular da laje de 3,6 m dói um pouco)
// inteligência dos bots (regra do mundo): tempo de reação (s), erro de mira (rad), até onde enxergam (px),
// fração do tempo que seguram o gatilho, se fazem zigue-zague/agacham no tiroteio e quanta vida curam
S.BOT_NIVEIS = {
  facil:   { nome: 'Fácil',         reage: 0.9,  mira: 0.16,  pitch: 0.1,  alcance: 450, gatilho: 0.45, desvia: 0.3, agacha: 0.05, kits: 1 },
  normal:  { nome: 'Normal',        reage: 0.4,  mira: 0.06,  pitch: 0.04, alcance: 650, gatilho: 1,    desvia: 1,   agacha: 0.25, kits: 2 },
  dificil: { nome: 'Difícil',       reage: 0.25, mira: 0.035, pitch: 0.025, alcance: 850, gatilho: 1,   desvia: 1,   agacha: 0.35, kits: 3 },
  pro:     { nome: 'Muito difícil', reage: 0.15, mira: 0.02,  pitch: 0.015, alcance: 1000, gatilho: 1,  desvia: 1,   agacha: 0.45, kits: 4 },
};
S.PULO = { v: 245, g: 780, queda: 450 };
S.alturaOlho = (agach, noCarro) => noCarro ? 44 : agach ? 38 : 54;
S.alturaCorpo = agach => agach ? 42 : 60;
// p: {x,y,z,vx,vy,vz,chao,est(stamina),agach,team,mult}; inp: {mx,my,corre,agacha,pula,ads}
// Movimento (referência: Free Fire / Combat Master): arranca e para rápido, dá para corrigir no ar e, correndo,
// apertar agachar faz DESLIZAR (carrinho rápido e baixo, bom para sair da mira e entrar na cobertura).
S.MOV = { acc: 5040, freio: 6720, ar: 1140, desliza: { vel: 1.45, dur: 0.7, espera: 0.85, min: 288, // +20% junto com a velocidade
  atrito: 420, mira: 700 } };
// velocidade horizontal do passo (usada pela física antiga, pela física 3D e pela previsão da tela). Devolve se está correndo.
S.velJogador = function (mapa, p, inp, dt) {
  let mx = inp.mx || 0, my = inp.my || 0; const ml = Math.hypot(mx, my); if (ml > 1) { mx /= ml; my /= ml; }
  const D = S.MOV.desliza, querAgachar = !!inp.agacha, v = Math.hypot(p.vx, p.vy);
  p.esperaDesliza = Math.max(0, (p.esperaDesliza || 0) - dt);
  if (p.desliza > 0) { p.desliza -= dt; if (p.desliza <= 0 || !querAgachar || !p.chao) p.desliza = 0; }
  else if (querAgachar && !p.agachAnt && p.correndo && p.chao && v > D.min && !p.esperaDesliza && !p.naAgua) {
    // começa o carrinho: impulso na direção em que já estava correndo
    p.desliza = D.dur; p.esperaDesliza = D.dur + D.espera;
    const nv = Math.max(v, S.VEL.corre * (p.mult || 1) * D.vel); p.vx = p.vx / v * nv; p.vy = p.vy / v * nv;
  }
  p.agachAnt = querAgachar;
  p.agach = querAgachar && p.chao !== false;
  p.naAgua = S.naAgua(mapa, p.x, p.y);
  if (p.desliza > 0) {
    // deslizando: perde velocidade aos poucos e só dá para virar um pouco
    const vv = Math.hypot(p.vx, p.vy), nv = Math.max(S.VEL.agachado, vv - D.atrito * dt), k = vv > 0 ? nv / vv : 0;
    p.vx *= k; p.vy *= k;
    if (ml > 0.1) { const pass = D.mira * dt; p.vx += mx * pass * 0.5; p.vy += my * pass * 0.5; const v2 = Math.hypot(p.vx, p.vy); if (v2 > nv) { p.vx = p.vx / v2 * nv; p.vy = p.vy / v2 * nv; } }
    return false;
  }
  const movendo = ml > 0.1;
  const corre = !!inp.corre && movendo && !p.agach && !inp.ads; // sem fôlego: corre quanto quiser
  let alvo = p.agach ? S.VEL.agachado : corre ? S.VEL.corre : inp.ads ? S.VEL.mira : S.VEL.anda;
  if (p.naAgua) alvo = S.VEL.agachado * 0.9;
  alvo *= (p.mult || 1);
  const acc = p.chao ? (movendo ? S.MOV.acc : S.MOV.freio) : S.MOV.ar;
  let dx = mx * alvo - p.vx, dy = my * alvo - p.vy; const dl = Math.hypot(dx, dy), mxc = acc * dt;
  if (dl > mxc) { dx = dx / dl * mxc; dy = dy / dl * mxc; }
  p.vx += dx; p.vy += dy;
  return corre;
};
S.passoJogador = function (mapa, p, inp, dt) {
  const corre = S.velJogador(mapa, p, inp, dt);
  p.est = 100;
  // pulo e gravidade (pular deslizando: sai do carrinho e leva o embalo)
  let pousou = 0;
  // pulo só ao apertar (segurando o espaço não fica pulando sem parar); bots podem segurar
  const pulo = !!inp.pula && (p.bot || !p.pulaSegurado); p.pulaSegurado = !!inp.pula;
  if (p.chao && pulo && (!p.agach || p.desliza > 0) && !p.naAgua && !(p.esperaPulo > 0)) { p.desliza = 0; p.agach = false; p.vz = S.PULO.v; p.chao = false; p.esperaPulo = 0.25; }
  p.esperaPulo = Math.max(0, (p.esperaPulo || 0) - dt);
  let piso = S.pisoEm(mapa, p.x, p.y, p.z);
  if (p.chao && p.z > piso && p.z - piso < 14 && p.vz <= 0) p.z = piso; // degrau para baixo: acompanha
  if (!p.chao || p.z > piso) {
    p.vz -= S.PULO.g * dt; p.z += p.vz * dt;
    if (p.z <= piso) { pousou = -p.vz; p.z = piso; p.vz = 0; p.chao = true; } else p.chao = false;
  } else if (p.z < piso) p.z = piso; // subindo a escada
  S.moverCirculo(mapa, p, p.vx * dt, p.vy * dt, p.team, p.z);
  piso = S.pisoEm(mapa, p.x, p.y, p.z); if (p.chao && p.z < piso) p.z = piso;
  p.correndo = corre;
  return pousou;
};
S.moverCirculo = function (mapa, p, dx, dy, team, z) {
  if (S.bloqueado(mapa, p.x, p.y, team, z)) { p.x += dx; p.y += dy; return; } // destrava se ficou preso
  const passos = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 10));
  for (let k = 0; k < passos; k++) {
    const sx = dx / passos, sy = dy / passos;
    if (!S.bloqueado(mapa, p.x + sx, p.y, team, z)) p.x += sx; else { p.vx = 0; dx = 0; }
    if (!S.bloqueado(mapa, p.x, p.y + sy, team, z)) p.y += sy; else { p.vy = 0; dy = 0; }
    S.empurrarArvores(mapa, p);
  }
};

// ---------------- física do carro ----------------
S.CARRO_C = [-46, 0, 46]; S.CARRO_R = 31; // três círculos ao longo do carro (4,2 m x 1,9 m)
// ar: g = gravidade (px/s²); no crest, se a pista cair mais que "gruda" e ainda havia embalo de subida, o carro voa
S.CARRO_AR = { g: 620, folga: 75, velMin: 400, vzMax: 190 }; // folga: quanto (px/s) o chão precisa "fugir" além da gravidade para o carro decolar
// depois do movimento no plano: acompanha o morro ou sai voando (c.z = folga acima do terreno, em px)
S.passoCarroAltura = function (mapa, c, x0, y0, dt) {
  const h0 = S.alturaEm(mapa, x0, y0), h1 = S.alturaEm(mapa, c.x, c.y);
  c.z = c.z || 0; c.vz = c.vz || 0;
  if (c.chao !== false) c.chao = true;
  if (c.chao) {
    const vzSeguir = dt > 1e-8 ? (h1 - h0) / dt : 0;
    const vel = Math.hypot(c.vx || 0, c.vy || 0);
    // decola quando o chão "foge" mais rápido do que a gravidade puxa: o embalo de subida (vz do passo
    // anterior) menos a gravidade ainda é maior que a descida do terreno. Crista de morro e fim de rampa em
    // alta velocidade = pulo; lombada pequena ou devagar = continua no chão.
    const vzEmbalo = (c._vzSolo || 0) - S.CARRO_AR.g * dt;
    if (vel > S.CARRO_AR.velMin && vzEmbalo > vzSeguir + S.CARRO_AR.folga) {
      c.chao = false;
      c.vz = Math.min(S.CARRO_AR.vzMax, vzEmbalo); // teto do impulso: salto de filme, não foguete
      c.z = Math.max(0, h0 + c.vz * dt - h1);
      c._vzSolo = 0;
      return;
    } else {
      c.z = 0; c.vz = 0; c._vzSolo = vzSeguir;
      return;
    }
  }
  // no ar: integra em altura absoluta e reconverte para folga sobre o terreno
  const abs = h0 + c.z + c.vz * dt - 0.5 * S.CARRO_AR.g * dt * dt;
  c.vz -= S.CARRO_AR.g * dt;
  c.z = abs - h1;
  if (c.z <= 0.5) { c.z = 0; c.vz = 0; c.chao = true; c._vzSolo = 0; }
};
S.carroBateEm = function (mapa, c, x, y, ang) {
  const fx = Math.cos(ang), fy = Math.sin(ang), T = S.TILE, r = S.CARRO_R, team = c.motTeam;
  for (const o of S.CARRO_C) {
    const px = x + fx * o, py = y + fy * o;
    const x0 = Math.floor((px - r) / T), x1 = Math.floor((px + r) / T), y0 = Math.floor((py - r) / T), y1 = Math.floor((py + r) / T);
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
      if (tx < 0 || ty < 0 || tx >= S.W || ty >= S.H) return -2;
      const i = I(tx, ty), s = mapa.solid[i];
      // porta do próprio time: carro passa; saco/mureta baixa: passa por cima; árvore: só o tronco
      if (s === 3 && team >= 0 && mapa.tTeam && mapa.tTeam[i] === team) continue;
      if (s === 4) continue;
      if (s === 6) {
        const cx = tx * T + T / 2, cy = ty * T + T / 2;
        if ((px - cx) ** 2 + (py - cy) ** 2 < (r + S.TRONCO) ** 2) return i;
        continue;
      }
      const b = s !== 0 || (mapa.prep && team >= 0 && S.baseInimiga(mapa, i, team));
      if (!b) continue;
      const cx = Math.max(tx * T, Math.min(px, tx * T + T)), cy = Math.max(ty * T, Math.min(py, ty * T + T));
      if ((px - cx) ** 2 + (py - cy) ** 2 < r * r) return i;
    }
  }
  return -1;
};
// c: {x,y,ang,vx,vy,w,tipo}; inp: {acel(-1..1), vira(-1..1), freio}
S.passoCarro = function (mapa, c, inp, dt) {
  const d = S.CARROS[c.tipo] || S.CARROS.sedan;
  const noAr = c.chao === false;
  const fx = Math.cos(c.ang), fy = Math.sin(c.ang);
  let vf = c.vx * fx + c.vy * fy, vl = -c.vx * fy + c.vy * fx;
  let acel = inp.acel || 0, vira = inp.vira || 0;
  if (noAr) { acel *= 0.25; vira *= 0.35; } // no ar: pouco controle
  if (acel > 0) { if (vf < -10) vf += 1100 * dt; else vf += d.acel * acel * dt * Math.max(0, 1 - vf / d.vel); }
  else if (acel < 0) { if (vf > 10) vf -= 1100 * dt; else vf -= d.acel * 0.7 * dt * Math.max(0, 1 + vf / 280); }
  else { vf *= Math.pow(noAr ? 0.92 : 0.6, dt); vf -= Math.sign(vf) * Math.min(Math.abs(vf), (noAr ? 10 : 60) * dt); }
  const freio = !!inp.freio && !noAr;
  if (freio) vf *= Math.pow(0.45, dt);
  vl *= Math.exp(-(freio ? 1.6 : noAr ? 1.2 : 8.5) * dt);
  const vel = Math.abs(vf), fator = Math.min(1, vel / 160) * (2.6 - 1.4 * Math.min(1, vel / d.vel)) * (freio ? 1.35 : 1);
  const wAlvo = vira * fator * (vf >= 0 ? 1 : -1);
  c.w += (wAlvo - c.w) * Math.min(1, dt * 10);
  c.ang += c.w * dt;
  const nfx = Math.cos(c.ang), nfy = Math.sin(c.ang);
  c.vx = nfx * vf - nfy * vl; c.vy = nfy * vf + nfx * vl;
  const x0 = c.x, y0 = c.y;
  // movimento com colisão
  const passos = Math.max(1, Math.ceil(Math.hypot(c.vx, c.vy) * dt / 12));
  let batida = null;
  for (let k = 0; k < passos; k++) {
    const sx = c.vx * dt / passos, sy = c.vy * dt / passos;
    let i = S.carroBateEm(mapa, c, c.x + sx, c.y + sy, c.ang);
    if (i === -1) { c.x += sx; c.y += sy; continue; }
    const imp = Math.hypot(c.vx, c.vy);
    if (!batida) batida = { i, imp };
    // tenta deslizar em um eixo
    if (S.carroBateEm(mapa, c, c.x + sx, c.y, c.ang) === -1) { c.x += sx; c.vy *= -0.2; }
    else if (S.carroBateEm(mapa, c, c.x, c.y + sy, c.ang) === -1) { c.y += sy; c.vx *= -0.2; }
    else { c.vx *= -0.25; c.vy *= -0.25; }
    c.w *= 0.5;
    break;
  }
  // se o giro enfiou o carro na parede, desfaz o giro
  if (S.carroBateEm(mapa, c, c.x, c.y, c.ang) !== -1) {
    c.ang -= c.w * dt; c.w = 0;
    if (S.carroBateEm(mapa, c, c.x, c.y, c.ang) !== -1) { c.x -= c.vx * dt * 0.5; c.y -= c.vy * dt * 0.5; }
  }
  S.passoCarroAltura(mapa, c, x0, y0, dt);
  c.vf = c.vx * nfx + c.vy * nfy;
  return batida;
};
// gasolina: litros gastos por px andado (1 px = 3 cm) e por segundo com o motor ligado parado
S.GAS = { porPx: 0.0028, parado: 0.02, posto: 9, garagem: 3, galao: 25 };
// offsets no chão do carro (px): [frente, lateral]. Lateral menor = boneco dentro da cabine
S.ASSENTOS = [[6, -9], [6, 9], [-20, -9], [-20, 9]];
// Quaternius: raiz = pés; Driving_Loop deixa o quadril ~0,75–0,9 m acima → raiz fica abaixo do banco
S.ASSENTO_ALT = 0.05;

// ---------------- inventário ----------------
S.novoInv = eq => Array(S.capInv(eq)).fill(null);
S.contar = (inv, id) => inv.reduce((a, s) => a + (s && s.id === id ? s.q : 0), 0);
// põe itens no inventário (empilha, depois slots vazios). Devolve o que sobrou.
S.guardar = function (inv, id, q, extra, ordem) {
  const pil = S.ITENS[id].pilha, idx = ordem || [...Array(inv.length).keys()];
  if (pil > 1) for (const i of idx) { const s = inv[i]; if (s && s.id === id && s.q < pil) { const v = Math.min(q, pil - s.q); s.q += v; q -= v; if (!q) return 0; } }
  for (const i of idx) if (!inv[i]) { const v = Math.min(q, pil); inv[i] = Object.assign({ id, q: v }, extra || {}); q -= v; if (!q) return 0; }
  return q;
};
S.tirar = function (inv, id, q) {
  for (let i = inv.length - 1; i >= 0 && q > 0; i--) { const s = inv[i]; if (s && s.id === id) { const v = Math.min(q, s.q); s.q -= v; q -= v; if (!s.q) inv[i] = null; } }
  return q;
};

// ---------------- visual do personagem (vestiário) ----------------
S.VISUAL = {
  corpo: ['masculino', 'feminino'], // só o boneco base (SWAT e soldado saíram)
  pele: ['#ffdbac', '#f1c27d', '#e0ac69', '#c68642', '#a96f43', '#8d5524', '#6b4226', '#4a2c1a'],
  cabelo: ['repartido', 'raspado', 'longo', 'coque', 'careca'],
  corCabelo: ['#0f0f0f', '#241a12', '#3b2314', '#5a3a1e', '#7a5a32', '#c9a15a', '#b23a1f', '#e5e5e5'],
  barba: ['nenhuma', 'cheia'],
  roupa: ['jaqueta', 'moletom', 'camiseta', 'regata', 'colete', 'terno'],
  corRoupa: ['#1f2937', '#e5e7eb', '#1e4f9c', '#a12a24', '#166534', '#7c3aed', '#ea580c', '#facc15', '#0e7490', '#be185d', '#57534e', '#d4a017'],
  calca: ['jeans', 'cargo', 'moletom', 'bermuda'],
  corCalca: ['#27344a', '#1d2430', '#3d3a33', '#2a2a2a', '#4a5a3a', '#8b7355', '#e5e7eb', '#7f1d1d'],
  tenis: ['#161616', '#f5f5f5', '#3a2a1a', '#dc2626', '#2563eb', '#facc15'],
  chapeu: ['nenhum', 'bone', 'boneTras', 'touca', 'bandana', 'chapeu'],
  corChapeu: ['#111111', '#e5e7eb', '#1e4f9c', '#a12a24', '#166534', '#facc15', '#7c3aed', '#ea580c'],
  acessorio: ['nenhum', 'oculos', 'oculosSol', 'corrente', 'mascara', 'bandanaRosto', 'balaclava'],
};
S.NOMES_VISUAL = {
  masculino: 'Masculino', feminino: 'Feminino', swat: 'SWAT', soldado: 'Soldado', repartido: 'Repartido', raspado: 'Raspado', longo: 'Longo', coque: 'Coques', careca: 'Careca',
  nenhuma: 'Sem barba', cheia: 'Barba cheia',
  jaqueta: 'Jaqueta', moletom: 'Moletom', camiseta: 'Camiseta', regata: 'Regata', colete: 'Colete tático', terno: 'Terno',
  jeans: 'Jeans', cargo: 'Cargo', bermuda: 'Bermuda',
  nenhum: 'Nada', bone: 'Boné', boneTras: 'Boné pra trás', touca: 'Touca', bandana: 'Bandana', chapeu: 'Chapéu',
  oculos: 'Óculos', oculosSol: 'Óculos escuros', corrente: 'Corrente de ouro', mascara: 'Máscara', bandanaRosto: 'Bandana no rosto', balaclava: 'Balaclava',
};
// peças que só liberam com nível
S.NIVEL_VISUAL = { 'cabelo:longo': 2, 'cabelo:coque': 3, 'roupa:colete': 4, 'roupa:terno': 8, 'chapeu:chapeu': 6, 'acessorio:corrente': 5, 'acessorio:balaclava': 4, 'acessorio:oculosSol': 3, 'corRoupa:#d4a017': 12, 'tenis:#facc15': 10 };
S.SKINS = [
  { id: 'padrao', nome: 'Cria da Vila', nivel: 1, look: { cabelo: 'repartido', roupa: 'jaqueta', corRoupa: '#1f2937', calca: 'jeans', corCalca: '#27344a', tenis: '#161616', chapeu: 'nenhum', acessorio: 'nenhum' } },
  { id: 'motoboy', nome: 'Motoboy', nivel: 2, look: { roupa: 'jaqueta', corRoupa: '#ea580c', calca: 'jeans', corCalca: '#1d2430', chapeu: 'boneTras', corChapeu: '#111111', acessorio: 'oculos', tenis: '#161616' } },
  { id: 'rolezeiro', nome: 'Rolezeiro', nivel: 3, look: { roupa: 'regata', corRoupa: '#e5e7eb', calca: 'bermuda', corCalca: '#2a2a2a', chapeu: 'bone', corChapeu: '#a12a24', acessorio: 'oculosSol', tenis: '#f5f5f5' } },
  { id: 'seguranca', nome: 'Segurança', nivel: 4, look: { roupa: 'colete', corRoupa: '#1f2937', calca: 'cargo', corCalca: '#1d2430', chapeu: 'nenhum', acessorio: 'oculosSol', cabelo: 'raspado', tenis: '#161616' } },
  { id: 'assaltante', nome: 'Assaltante', nivel: 5, look: { roupa: 'moletom', corRoupa: '#111111', calca: 'moletom', corCalca: '#2a2a2a', chapeu: 'nenhum', acessorio: 'balaclava', tenis: '#161616' } },
  { id: 'malandro', nome: 'Malandro', nivel: 6, look: { roupa: 'camiseta', corRoupa: '#facc15', calca: 'bermuda', corCalca: '#e5e7eb', chapeu: 'chapeu', corChapeu: '#e5e7eb', acessorio: 'corrente', tenis: '#f5f5f5' } },
  { id: 'chefao', nome: 'Chefão', nivel: 8, look: { roupa: 'terno', corRoupa: '#1f2937', calca: 'jeans', corCalca: '#1d2430', chapeu: 'chapeu', corChapeu: '#111111', acessorio: 'corrente', cabelo: 'repartido', tenis: '#161616' } },
  { id: 'dourado', nome: 'Lenda Dourada', nivel: 12, look: { roupa: 'terno', corRoupa: '#d4a017', calca: 'jeans', corCalca: '#111111', chapeu: 'nenhum', acessorio: 'oculosSol', tenis: '#facc15', cabelo: 'longo' } },
];
// TUDO LIBERADO: nenhuma classe, item da loja, skin ou peça do vestiário exige nível (o nível continua só como medalha)
S.SEM_NIVEL = true;
for (const c of Object.values(S.CLASSES)) c.nivel = 1;
for (const it of S.LOJA) it[3] = 1;
for (const s of S.SKINS) s.nivel = 1;
for (const k of Object.keys(S.NIVEL_VISUAL)) delete S.NIVEL_VISUAL[k];
S.visualPadrao = () => ({ corpo: 'masculino', pele: '#c68642', cabelo: 'repartido', corCabelo: '#241a12', barba: 'nenhuma', roupa: 'jaqueta', corRoupa: '#1f2937', calca: 'jeans', corCalca: '#27344a', tenis: '#161616', chapeu: 'nenhum', corChapeu: '#111111', acessorio: 'nenhum', skin: 'padrao' });
S.liberado = (campo, valor, nivel) => nivel >= (S.NIVEL_VISUAL[campo + ':' + valor] || 1);
S.validarVisual = function (v, nivel) {
  const r = S.visualPadrao();
  if (!v || typeof v !== 'object') return r;
  for (const k of Object.keys(S.VISUAL)) if (S.VISUAL[k].includes(v[k]) && S.liberado(k, v[k], nivel)) r[k] = v[k];
  const sk = S.SKINS.find(s => s.id === v.skin); if (sk && nivel >= sk.nivel) r.skin = sk.id;
  return r;
};
S.visualAleatorio = function (seed) {
  let s = (seed * 9301 + 49297) % 233280; const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const v = S.visualPadrao();
  for (const k of Object.keys(S.VISUAL)) { const l = S.VISUAL[k].filter(x => S.liberado(k, x, 6)); v[k] = l[Math.floor(rnd() * l.length)]; }
  if (rnd() < 0.5) v.chapeu = 'nenhum'; if (rnd() < 0.6) v.acessorio = 'nenhum'; if (v.roupa === 'terno' && rnd() < 0.7) v.roupa = 'jaqueta';
  return v;
};

// ---------------- nível ----------------
S.TITULOS = [[1, 'Novato'], [3, 'Ladrão de Galinha'], [5, 'Pivete'], [8, 'Assaltante'], [12, 'Chefe da Quadrilha'], [16, 'Mestre do Cofre'], [20, 'Lenda do Bairro']];
S.xpNivel = n => 120 + n * 80;
S.nivelDe = function (xp) { let n = 1, need = S.xpNivel(1); while (xp >= need) { xp -= need; n++; need = S.xpNivel(n); } return { nivel: n, xpAtual: Math.floor(xp), xpProx: need }; };
S.tituloDe = n => { let t = S.TITULOS[0][1]; for (const [l, s] of S.TITULOS) if (n >= l) t = s; return t; };

if (typeof module !== 'undefined' && module.exports) module.exports = S; else raiz.S = S;
})(typeof window !== 'undefined' ? window : globalThis);
