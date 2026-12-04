'use strict';
// CERCO: rede, telas (entrada, mundos, sala), HUD, mochila/baú/loja e sons.
const $ = s => document.querySelector(s);
const J = window.J = {
  ws: null, nick: null, perfil: null, menu: null, sala: null, meuId: 0, tela: 'login',
  snaps: [], ultimo: null, eu: null, inv: S.novoInv(), eq: { colete: null, capacete: null }, sel: 0, cont: null,
  mapa: null, base: null, built: new Map(), nomes: new Map(), stats: new Map(), horario: 'dia',
  invAberto: false, placarAberto: false, mapaAberto: false, obra: false, tipoObra: 'parede', meuPos: { x: 0, y: 0 },
  feed: [], numeros: [], vinheta: 0, hit: 0, hitHs: false, mortoPor: '', travado: false,
};
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const din = v => '$' + Math.floor(v).toLocaleString('pt-BR');
const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const COR = ['#3b82f6', '#ef4444'], COR_CLARA = ['#93c5fd', '#fca5a5'], ICT = ['🦈', '🦂'];
J.COR = COR; J.COR_CLARA = COR_CLARA;
// cada jogador do seu time tem uma cor (setinha no minimapa e marca em cima da cabeça)
J.CORES_ALIADOS = ['#facc15', '#22d3ee', '#a3e635', '#f472b6', '#fb923c', '#c084fc'];
J.corAliado = (id, time) => { const l = (J.ultimo ? J.ultimo.P : []).filter(p => p[9] === time).map(p => p[0]).sort((a, b) => a - b); const i = l.indexOf(id); return J.CORES_ALIADOS[(i < 0 ? 0 : i) % J.CORES_ALIADOS.length]; };
// altura do chão em metros num ponto (x, y em px do servidor)
J.altM = (x, y) => (J.mapa || J.base) ? S.alturaEm(J.mapa || J.base, x, y) * S.ESC : 0;
// configurações (salvas neste computador)
J.teclaRoubar = () => ((J.cfg && J.cfg.teclas && J.cfg.teclas.roubar) || 'y').toUpperCase();
J.TECLAS_PADRAO = { frente: 'w', tras: 's', esq: 'a', dir: 'd', correr: 'shift', agachar: 'c', agacharAlt: 'z', pular: ' ', recarregar: 'r', curar: 'h', usarE: 'e', roubar: 'y', carro: 'f', buzina: 'g', construir: 'b', trocaObra: 'q', ombro: 'n', camera: 'v', mochila: 'tab', loja: 'l', mapa: 'm', placar: 'x', graficos: 'p', torreta: 't' };
J.nomeTecla = e => e.code === 'Space' ? ' ' : e.key.length === 1 ? e.key.toLowerCase() : e.key.toLowerCase();
J.CFG_PADRAO = { versao: 2, mira: 'padrao', assist: 0.6, sens: 1, sensMira: 0.75, sensLuneta: 0.45, retic: 'ff', invY: false, agachar: 'segurar', camModo: '3p', fov: 72, camDist: 3.0, camLado: 1, tremor: true, volGeral: 0.9, volTiros: 0.85, volPassos: 1, volCarro: 0.8, volAmbiente: 0.6, volInterface: 0.8, qualidade: 'media', autoQualidade: true, brilho: 1, fps: true, suavizar: 0.15, escala: 1, sombras: true, grama: true, distancia: 'media', limiteFps: 144 };
try { J.cfg = Object.assign({}, J.CFG_PADRAO, JSON.parse(localStorage.getItem('cerco_cfg') || '{}')); } catch (e) { J.cfg = Object.assign({}, J.CFG_PADRAO); }
if (!J.cfg.versao) { J.cfg.fps = true; J.cfg.versao = 2; }
// versão 3: "ilimitado" deixava a placa de vídeo no máximo o tempo todo (quadros irregulares); passa a 144 com ritmo fixo
if (J.cfg.versao < 3) { if (!J.cfg.limiteFps) J.cfg.limiteFps = 144; J.cfg.versao = 3; localStorage.setItem('cerco_cfg', JSON.stringify(J.cfg)); }
// versão 4: tiros estavam abafados demais (EQ + vol 0.55)
if (J.cfg.versao < 4) { if ((J.cfg.volTiros ?? 1) <= 0.6) J.cfg.volTiros = 0.85; J.cfg.versao = 4; localStorage.setItem('cerco_cfg', JSON.stringify(J.cfg)); }
J.cfg.teclas = Object.assign({}, J.TECLAS_PADRAO, J.cfg.teclas || {});
// versão 5: agachar no Ctrl fechava o jogo (Ctrl+W = fechar aba, e o navegador não deixa o site bloquear).
// Quem estava com Ctrl passa para C (e o alternativo, que era C, vai para Z).
if (J.cfg.versao < 5) {
  if (J.cfg.teclas.agachar === 'control') J.cfg.teclas.agachar = 'c';
  if (J.cfg.teclas.agacharAlt === 'c' || J.cfg.teclas.agacharAlt === 'control') J.cfg.teclas.agacharAlt = 'z';
  J.cfg.versao = 5; localStorage.setItem('cerco_cfg', JSON.stringify(J.cfg));
}
// fechar a aba sem querer no meio da partida (Ctrl+W, Ctrl+Q…): o navegador pergunta antes
addEventListener('beforeunload', e => { if (J.tela === 'jogo' && J.ws && J.ws.readyState === 1) { e.preventDefault(); e.returnValue = ''; } });
J.salvarCfg = () => { localStorage.setItem('cerco_cfg', JSON.stringify(J.cfg)); if (window.AU) AU.atualizarVolumes(); if (window.W3) { if (W3.qualidade() !== J.cfg.qualidade) W3.trocarQualidade(J.cfg.qualidade); else W3.aplicarQualidade && W3.aplicarQualidade(); } };

// ---------------- rede ----------------
// se a internet piscar, reconecta sozinho, entra com o mesmo nome e volta para o mesmo mundo
let tentativasVolta = 0;
function conectar() {
  const ws = J.ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host);
  ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch (er) { return; } receber(m); };
  ws.onopen = () => { tentativasVolta = 0; };
  ws.onclose = () => {
    if (J.ws !== ws) return;
    const nick = J.nick, codigo = J.codigo, estava = J.tela;
    if (nick && tentativasVolta < 8 && !J.semVolta) {
      tentativasVolta++; aviso('📶 Conexão caiu. Reconectando…', true);
      setTimeout(() => {
        conectar();
        J.ws.addEventListener('open', () => { J.enviar({ t: 'entrar', nick }); if (codigo && (estava === 'jogo' || estava === 'sala')) setTimeout(() => J.enviar({ t: 'sala', codigo }), 400); }, { once: true });
      }, Math.min(5000, 800 * tentativasVolta));
      return;
    }
    mostrarTela('login'); $('#erroLogin').textContent = 'Conexão perdida com o servidor. Recarregue a página (F5).';
  };
}
// mensagem pequena a cada 15 s: mantém a conexão viva pela internet (alguns caminhos derrubam conexão parada)
setInterval(() => { if (J.ws && J.ws.readyState === 1) J.ws.send('{"t":"p"}'); }, 15000);
J.enviar = o => { if (J.ws && J.ws.readyState === 1) J.ws.send(JSON.stringify(o)); };
function receber(m) {
  switch (m.t) {
    case 'erro': $('#erroLogin').textContent = m.txt; $('#erroMenu').textContent = m.txt; $('#estadoSala').textContent = m.txt; aviso(m.txt); break;
    case 'bemvindo': J.nick = m.nick; localStorage.setItem('cerco_nick', m.nick); break;
    case 'perfil': J.perfil = m.p; renderMenu(); renderSala(); if (window.LB) LB.atualizar(); break;
    case 'link': J.link = m.url; if (window.LB) LB.atualizar(); break;
    case 'outraAba': J.semVolta = true; aviso('Você entrou com esse nome em outra janela. Esta aqui foi desligada.', true); break;
    case 'menu': J.menu = m; mostrarTela('menu'); renderMenu(); if (window.LB) LB.atualizar(); break;
    case 'nasala': J.meuId = m.id; J.codigo = m.codigo; history.replaceState(null, '', '#' + m.codigo); break;
    case 'sala': {
      J.sala = m; for (const p of m.jogadores) J.nomes.set(p.id, p);
      const t = J.tela;
      if ((t === 'jogo' && m.estado === 'lobby') || (t === 'resultado' && m.estado === 'lobby') || (t !== 'jogo' && t !== 'resultado')) mostrarTela('sala');
      renderSala(); break;
    }
    case 'inicio': iniciarJogo(m); break;
    case 'inv': J.inv = m.inv; J.eq = m.eq; J.sel = m.sel; J.invSujo = true; J.invVer = (J.invVer || 0) + 1; break;
    case 'cont': if (window.AU) { if (m.fechar) { if (J.cont && J.cont.tipo === 'bau') AU.som('bauFecha'); } else if (!J.cont || J.cont.tipo !== m.tipo) AU.som(m.tipo === 'bau' ? 'bauAbre' : m.tipo === 'bolsa' ? 'mochilaAbre' : 'item'); }
      if (m.fechar) { J.cont = null; if (J.invAberto && !J.manterInv) fecharInv(); } else { J.cont = m; abrirInv(true); } J.invSujo = true; break;
    case 's': receberSnap(m); break;
    case 'fim': mostrarResultado(m); break;
    default: if (window.LB) LB.receber(m);
  }
}
function mostrarTela(t) {
  J.tela = t;
  for (const id of ['login', 'menu', 'sala', 'resultado']) $('#' + id).classList.toggle('on', id === t);
  $('#hud').classList.toggle('on', t === 'jogo');
  if (t !== 'jogo') { fecharInv(); if (document.pointerLockElement) document.exitPointerLock(); }
}
// a física 3D (1,6 MB) já vem carregando enquanto a pessoa está no lobby: a partida começa sem esperar
setTimeout(() => { if (window.FIS && !J.rapier) FIS.carregar().then(R => { J.rapier = J.rapier || R; }).catch(() => { }); }, 2500);
function iniciarJogo(m) {
  J.meuId = m.id; J.horario = m.horario;
  // loot do chão: a lista inteira chega aqui; depois o servidor só avisa o que some e o que aparece
  J.chao = new Map((m.chao || []).map(l => [l[0], l])); J.chaoVer = (J.chaoVer || 0) + 1;
  // o relevo trava a aba: mostra a tela de carregamento e só então gera o mapa
  if (!J.base) {
    if (window.W3 && W3.avisoCarga) W3.avisoCarga('Gerando o relevo…', 0.04);
    else { const car = document.querySelector('#carregando'); if (car) car.style.display = 'flex'; }
    setTimeout(() => { if (!J.base) J.base = S.criarMapa(); iniciarJogo(m); }, 40);
    return;
  }
  J.mapa = { W: S.W, H: S.H, solid: J.base.solid.slice(), floor: J.base.floor, alt: J.base.alt, curva: J.base.curva, andar: J.base.andar, esc: J.base.esc, telh: J.base.telh, escT: J.base.escT, movel: J.base.movel, tTeam: new Int8Array(S.W * S.H).fill(-1), prep: false };
  J.built.clear();
  if (J.fis) { try { J.fis.mundo.free(); } catch (e) { } J.fis = null; }
  for (const t of m.built) aplicarTile(t);
  // a sala usa a física 3D (Rapier)? Monta o mesmo mundo aqui para o seu boneco andar igual ao servidor
  if (m.fis && window.FIS) { const mapa = J.mapa; (J.rapier ? Promise.resolve(J.rapier) : FIS.carregar()).then(R => { J.rapier = R; if (J.mapa === mapa) { J.fis = FIS.criar(R, S, mapa); J.fis.carroBateCarro = true; } }).catch(e => console.warn('Física 3D não carregou no navegador, usando a antiga', e)); }
  J.snaps = []; J.ultimo = null; J.feed = []; J.cont = null;
  mostrarTela('jogo');
  if (window.G3) G3.iniciar();
}
function aplicarTile([i, s, team, hp, max]) {
  J.mapa.solid[i] = s || J.base.solid[i]; J.mapa.tTeam[i] = s ? team : -1;
  if (s) J.built.set(i, { s, team, hp, max }); else J.built.delete(i);
  if (J.fis) J.fis.mudou(i);
}
// campos fixos: o servidor só manda quando mudam (ou a cada 2 s); sem eles no pacote, vale o último recebido
const FIXOS_SNAP = ['C', 'As', 'Of', 'ce', 'meta', 'Rc', 'cofre', 'prox'];
function receberSnap(m) {
  m.rt = performance.now();
  const ant = J.ultimo; for (const k of FIXOS_SNAP) if (m[k] === undefined) m[k] = ant && ant[k] !== undefined ? ant[k] : (k === 'meta' || k === 'prox' || k === 'cofre' ? (k === 'cofre' ? [0, 0] : k === 'prox' ? ['', 0] : 0) : []);
  // relógio do servidor: a internet entrega os retratos em ritmo irregular; o movimento segue o tempo
  // de jogo de cada retrato (tm), não a hora de chegada. relOff = menor atraso visto (vai se ajustando devagar).
  if (m.tm != null) {
    const x = m.rt / 1000 - m.tm; if (J.relOff == null || x < J.relOff || x - J.relOff > 1) J.relOff = x; else J.relOff += (x - J.relOff) * 0.002;
    // folga adaptativa: guarda o maior atraso recente de chegada (servidor engasgando, internet oscilando) e
    // esquece devagar (~10 s). A folga de interpolação acompanha esse pico, então um retrato atrasado não
    // congela os outros jogadores na tela (antes: folga fixa de 100 ms, congelava e depois pulava)
    const atraso = Math.min(0.4, Math.max(0, x - J.relOff));
    J.picoAtraso = Math.max(atraso, (J.picoAtraso || 0) * 0.996);
  }
  J.snaps.push(m); if (J.snaps.length > 40) J.snaps.shift();
  J.ultimo = m; J.eu = m.eu;
  for (const t of m.tc) aplicarTile(t);
  if (m.pl) for (const s of m.pl) J.stats.set(s[0], s);
  const me = m.P.find(p => p[0] === J.meuId);
  for (const f of m.fx) { processarFx(f, me); if (window.G3) try { G3.fx(f, me); } catch (e) { console.error(e); } }
}
// par de retratos em volta do "agora" do servidor menos a folga (80–280 ms, adaptativa)
J.parSnaps = function () {
  const sn = J.snaps; if (!sn.length) return null;
  const usaTm = J.relOff != null && sn[sn.length - 1].tm != null;
  // folga um pouco menor e mais rápida a acompanhar o pico → menos “filme travado”
  const alvo = Math.min(0.28, Math.max(0.08, (J.picoAtraso || 0) + 0.05)), ag = performance.now();
  const passo = Math.min(0.1, (ag - (J.folgaT || ag)) / 1000); J.folgaT = ag;
  J.folga = J.folga == null ? 0.1 : J.folga + (alvo - J.folga) * Math.min(1, passo * (alvo > J.folga ? 5 : 0.6));
  const agora = usaTm ? ag / 1000 - J.relOff - J.folga : ag - 70, tk = s => usaTm ? s.tm : s.rt;
  let a = null, b = null, iA = -1;
  for (let i = sn.length - 1; i >= 0; i--) if (tk(sn[i]) <= agora) { a = sn[i]; iA = i; b = sn[i + 1] || null; break; }
  if (!a) { a = sn[0]; b = sn[1] || sn[0]; iA = 0; }
  let al = 0, extrap = 0;
  if (b && tk(b) > tk(a)) {
    al = Math.min(1, (agora - tk(a)) / (tk(b) - tk(a)));
  } else {
    // passou do último retrato: segura no fim do segmento e extrapola com velocidade (evita congelar)
    if (iA > 0) { b = a; a = sn[iA - 1]; al = 1; }
    else { b = a; al = 1; }
    extrap = Math.min(0.14, Math.max(0, agora - tk(b)));
  }
  return { a, b, al, extrap, seg: (usaTm ? a.tm : a.rt) + '>' + (usaTm ? b.tm : b.rt) };
};
// Hermite cúbico + derivada (velocidade fiel ao arco, não só lerp linear dos extremos)
const hermite = (p0, p1, m0, m1, t) => {
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * p0 + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * p1 + (t3 - t2) * m1;
};
const hermiteV = (p0, p1, m0, m1, t) => {
  const t2 = t * t;
  return (6 * t2 - 6 * t) * p0 + (3 * t2 - 4 * t + 1) * m0 + (-6 * t2 + 6 * t) * p1 + (3 * t2 - 2 * t) * m1;
};
J._velCache = J._velCache || new Map();
J.interpolados = function () {
  const ps = J.parSnaps(); if (!ps) return [];
  const { a, b, al, extrap, seg } = ps;
  const pa = new Map(a.P.map(p => [p[0], p]));
  const usaTm = a.tm != null && b.tm != null;
  const dtSnap = Math.max(1e-3, usaTm ? Math.abs(b.tm - a.tm) : (Math.abs(b.rt - a.rt) / 1000));
  const cache = J._velCache, vivos = new Set();
  const out = b.P.map(q => {
    const p = pa.get(q[0]) || q, id = q[0]; vivos.add(id);
    const tp = Math.hypot(q[1] - p[1], q[2] - p[2]) > 150, morto = !q[8];
    let x = q[1], y = q[2], z = q[3], vpx = 0, vpy = 0;
    if (morto) {
      x = q[1]; y = q[2]; z = q[3]; cache.set(id, { vx: 0, vy: 0, vz: 0, seg });
    } else if (!tp) {
      const prev = cache.get(id);
      const vxB = (q[1] - p[1]) / dtSnap, vyB = (q[2] - p[2]) / dtSnap, vzB = (q[3] - p[3]) / dtSnap;
      // entrada: no mesmo segmento reusa a tangente inicial; em segmento novo, a saída do anterior
      let vxA, vyA, vzA;
      if (prev && prev.seg === seg) { vxA = prev.vxA; vyA = prev.vyA; vzA = prev.vzA; }
      else if (prev) { vxA = prev.vx; vyA = prev.vy; vzA = prev.vz; }
      else { vxA = vxB; vyA = vyB; vzA = vzB; }
      const m0x = vxA * dtSnap, m1x = vxB * dtSnap, m0y = vyA * dtSnap, m1y = vyB * dtSnap, m0z = vzA * dtSnap, m1z = vzB * dtSnap;
      x = hermite(p[1], q[1], m0x, m1x, al);
      y = hermite(p[2], q[2], m0y, m1y, al);
      z = hermite(p[3], q[3], m0z, m1z, al);
      vpx = hermiteV(p[1], q[1], m0x, m1x, al) / dtSnap;
      vpy = hermiteV(p[2], q[2], m0y, m1y, al) / dtSnap;
      const vpz = hermiteV(p[3], q[3], m0z, m1z, al) / dtSnap;
      if (extrap > 0) { x += vpx * extrap; y += vpy * extrap; z += vpz * extrap; }
      cache.set(id, { vx: vxB, vy: vyB, vz: vzB, vxA, vyA, vzA, seg });
    } else cache.set(id, { vx: 0, vy: 0, vz: 0, vxA: 0, vyA: 0, vzA: 0, seg });
    let dang = q[4] - p[4]; while (dang > Math.PI) dang -= Math.PI * 2; while (dang < -Math.PI) dang += Math.PI * 2;
    // ângulo no mesmo ritmo da posição (antes saltava cedo e parecia “travado” na mira)
    return {
      id, x, y, z, vpx, vpy,
      ang: p[4] + dang * al, pitch: p[5] + (q[5] - p[5]) * al,
      hp: q[6], colete: q[7], vivo: !!q[8], team: q[9], cash: q[10], item: q[11], acao: q[12], cls: q[13], fl: q[14], carro: q[15],
    };
  });
  for (const id of cache.keys()) if (!vivos.has(id)) cache.delete(id);
  return out;
};
J.carrosInterp = function () {
  const ps = J.parSnaps(); if (!ps) return [];
  const { a, b, al, extrap } = ps;
  const pa = new Map(a.V.map(v => [v[0], v]));
  const usaTm = a.tm != null && b.tm != null;
  const dtSnap = Math.max(1e-3, usaTm ? Math.abs(b.tm - a.tm) : (Math.abs(b.rt - a.rt) / 1000));
  return b.V.map(q => {
    const p = pa.get(q[0]) || q;
    let d = q[3] - p[3]; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
    let x = p[1] + (q[1] - p[1]) * al, y = p[2] + (q[2] - p[2]) * al;
    if (extrap > 0 && dtSnap > 0) { x += ((q[1] - p[1]) / dtSnap) * extrap; y += ((q[2] - p[2]) / dtSnap) * extrap; }
    const z0 = p[18] || 0, z1 = q[18] || 0, vz1 = q[19] || 0;
    return { id: q[0], x, y, ang: p[3] + d * al, hp: q[4], max: q[5], tipo: q[6], mot: q[7], vf: q[8], vira: q[9], morto: !!q[10], team: q[11], gas: q[12], tanque: q[13], abastecendo: !!q[14], casa: q[15], desm: q[16] || 0, desmTime: q[17], z: z0 + (z1 - z0) * al, vz: vz1, chao: z1 <= 1 };
  });
};

// ---------------- efeitos de interface (avisos estilo shooter) ----------------
const AVISO_ICO = { info: 'ℹ️', ok: '✓', warn: '!', danger: '⚠', event: '★' };
function partirAviso(txt) {
  const s = String(txt || '').trim();
  const m = s.match(/^([\p{Extended_Pictographic}\uFE0F\u200D]{1,4})\s*(.+)$/u);
  const icon = m ? m[1] : '';
  let rest = m ? m[2] : s;
  // "TÍTULO! resto" ou "TÍTULO: resto"
  const p = rest.match(/^([^:!?\n]{2,32})([:!?])\s+(.+)$/);
  if (p) return { icon, titulo: p[1].trim(), txt: p[3].trim() };
  const p2 = rest.match(/^(.{2,28}?)\s*·\s+(.+)$/);
  if (p2) return { icon, titulo: p2[1].trim(), txt: p2[2].trim() };
  return { icon, titulo: '', txt: rest };
}
function tipoAviso(txt, big, alerta, tipo) {
  if (tipo) return tipo;
  if (alerta) return 'danger';
  const t = String(txt || '').toLowerCase();
  if (/sem gasolina|travou|alerta|perigo|caiu a conexão|desligada/.test(t)) return 'danger';
  if (/reserva|acabando|combustível|reconect/.test(t)) return 'warn';
  if (/eliminou|derrubou|rendeu|abastecido|copiado|nível/.test(t)) return 'ok';
  if (/cofre|territór|evento|meta|domin/.test(t) || big) return 'event';
  return 'info';
}
function aviso(txt, big, alerta, tipo) {
  // compat: aviso(txt), aviso(txt, true, true), aviso(txt, false, false, 'ok'), aviso(txt, { tipo, big, titulo })
  let opts = {};
  if (big && typeof big === 'object') { opts = big; big = !!opts.big; alerta = !!opts.alerta; tipo = opts.tipo || tipo; }
  else if (typeof big === 'string') { tipo = big; big = !!opts.big; }
  const kind = tipoAviso(txt, big, alerta, tipo);
  const { icon, titulo, txt: corpo } = partirAviso(opts.titulo ? `${opts.icon || ''} ${opts.titulo}: ${txt}` : txt);
  const title = opts.titulo || titulo;
  const body = opts.txt || corpo || String(txt || '');
  const box = $('#msgs'); if (!box) return;
  // evita spam: se o último aviso for igual, só reinicia a barra
  const ultimo = box.lastElementChild;
  if (ultimo && ultimo.dataset.key === body && !opts.force) {
    ultimo.classList.remove('sai');
    const bar = ultimo.querySelector('.aviso__bar');
    if (bar) { bar.style.animation = 'none'; void bar.offsetWidth; bar.style.animation = ''; }
    clearTimeout(+ultimo.dataset.tid); clearTimeout(+ultimo.dataset.tid2);
    const dur = +(ultimo.dataset.dur || 2800);
    ultimo.dataset.tid = setTimeout(() => { ultimo.classList.add('sai'); ultimo.dataset.tid2 = setTimeout(() => ultimo.remove(), 360); }, dur);
    return;
  }
  const d = document.createElement('div');
  const ehBig = !!(big || opts.big || alerta || kind === 'danger');
  const dur = opts.dur || (alerta || kind === 'danger' ? 5200 : ehBig || kind === 'event' ? 4000 : 2600);
  d.className = `aviso aviso--${kind}${ehBig || kind === 'event' ? ' aviso--big' : ''}${kind === 'danger' ? ' aviso--pulse' : ''}`;
  d.dataset.key = body; d.dataset.dur = dur;
  d.innerHTML = `<div class="aviso__icon">${icon || AVISO_ICO[kind] || '•'}</div><div class="aviso__body">${title ? `<b class="aviso__titulo">${esc(title)}</b>` : ''}<span class="aviso__txt">${esc(body)}</span></div><i class="aviso__bar" style="animation-duration:${dur}ms"></i>`;
  box.appendChild(d);
  // no máximo 3 avisos na tela. ATENÇÃO: o antigo "while (box.children.length > 3)" nunca terminava (o aviso só
  // sai do DOM depois, no setTimeout) e CONGELAVA o jogo no 4º aviso seguido: abates em sequência, sacos do
  // carro-forte… A página travava e o som cortava. Agora conta só os que ainda não estão saindo.
  const vivos = [...box.children].filter(c => !c.classList.contains('sai'));
  for (let k = 0; k < vivos.length - 3; k++) { const old = vivos[k]; old.classList.add('sai'); clearTimeout(+old.dataset.tid); clearTimeout(+old.dataset.tid2); setTimeout(() => old.remove(), 280); }
  d.dataset.tid = setTimeout(() => { d.classList.add('sai'); d.dataset.tid2 = setTimeout(() => d.remove(), 360); }, dur);
}
J.aviso = aviso;
function volumeEm(x, y) { const d = Math.hypot(x - J.meuPos.x, y - J.meuPos.y); return Math.max(0, 1 - d / 1800) ** 1.6; }
function processarFx(f, me) {
  const meuTime = me ? me[9] : 0;
  switch (f.k) {
    case 'msg': if ((f.id && f.id !== J.meuId) || (f.soTime !== undefined && f.soTime !== meuTime)) break; aviso(f.txt, f.big, f.alerta); if (f.alerta) som('alerta', 1); else if (f.evento) som('evento', 1); break;
    case 'tiro': if (f.id === J.meuId) som('tiro_' + f.w, f.sil ? 0.3 : 1); else if (window.AU) AU.somEm('tiro_' + f.w, f.x, f.y, f.z, f.sil ? 0.18 : 1);
      if (!f.sil) (J.tiroMapa || (J.tiroMapa = new Map())).set(f.id, performance.now()); break; // tiro sem silenciador mostra quem atirou no mapa por 3 s
    // torreta remota
    case 'tiroT': if (window.AU) { if (J.eu && J.eu.torre === f.id) som('tiro_torreta', 0.9); else AU.somEm('tiro_torreta', f.x, f.y, f.z); } break;
    case 'trava': if (window.AU) AU.somEm('travaBip', f.x, f.y, 50, 1.3); if (f.alvo === J.meuId) aviso('🎯 TRAVADO! Uma torreta inimiga mirando em você', true, true); break;
    case 'torretaMonta': if (window.AU) AU.somEm('montaTorreta', f.x, f.y, 30, 1); break;
    case 'torretaFim': if (window.AU) AU.somEm(f.boom ? 'torretaQuebra' : 'torretaDesliga', f.x, f.y, f.z, 1.2); break;
    case 'tablet': if (f.id === J.meuId) som('tablet', 1); break;
    case 'operador': if (f.id === J.meuId) { J.alertaCorpo = performance.now(); som('alerta', 1); } break;
    case 'dobj': // acertou carro, carro-forte ou construção: número branco + marcador mais leve
      if (f.by === J.meuId) { J.hit = Math.max(J.hit, 0.75); J.hitHs = false; som('hit', 0.55); J.numeros.push({ x: f.x, y: f.y, z: f.z, txt: String(f.d), t: 0, obj: 1 }); }
      break;
    case 'hit':
      if (f.by === J.meuId) {
        J.hit = 1; J.hitHs = !!f.hs; som(f.qb ? 'quebraColete' : f.hs ? 'cabeca' : f.ab ? 'colete' : 'hit', 1);
        if (f.d > 0) J.numeros.push({ x: f.x, y: f.y, z: f.z, txt: String(f.d), t: 0, hs: f.hs });
        if (f.ab > 0) J.numeros.push({ x: f.x, y: f.y, z: f.z + 8, txt: String(f.ab), t: 0, az: 1, dx: 22 });
      }
      if (f.alvo === J.meuId) {
        J.vinheta = 1; if (window.G3) G3.tremer(0.25); som('dor', 1);
        // de onde veio o tiro: guarda a posição de quem atirou para o indicador em volta da mira
        const atk = f.by && f.by !== J.meuId && J.ultimo && J.ultimo.P && J.ultimo.P.find(q => q[0] === f.by);
        if (atk) { J.danoDe = (J.danoDe || []).filter(d => d.by !== f.by && performance.now() - d.t < 2500); J.danoDe.push({ by: f.by, x: atk[1], y: atk[2], t: performance.now(), forte: Math.min(1, 0.45 + f.d / 60) }); }
      }
      break;
    case 'caiu': case 'rendeu': {
      const ic = f.k === 'caiu' ? '🩸' : '🔗', txt = f.k === 'caiu' ? 'derrubou' : 'rendeu';
      J.feed.unshift({ html: `<span class="${f.ta ? 'b' : 'a'}">${esc(f.a || '?')}</span><span class="ic">${ic}</span><small>${txt}</small><span class="${f.tb ? 'b' : 'a'}">${esc(f.b)}</span>`, t: performance.now() }); J.feed = J.feed.slice(0, 5); desenharFeed();
      if (f.ida === J.meuId) { som('kill', 1); aviso(f.k === 'caiu' ? `🩸 DERRUBOU ${f.b} · Segure E para render ou finalize` : `🔗 Você rendeu ${f.b}`, true, false, 'ok'); }
      if (f.idb === J.meuId) { som('morte', 1); J.mortoPor = f.a || ''; }
      break;
    }
    case 'levantou': som('curado', volumeEm(f.x, f.y)); break;
    case 'splash': AU.somEm('splash', f.x, f.y, 5, f.grande ? 1.4 : 1); break;
    case 'grade': AU.somEm('bauAbre', f.x, f.y, 40, 1.2); break;
    case 'kill': {
      const lin = f.a ? `<span class="${f.ta ? 'b' : 'a'}">${esc(f.a)}</span><span class="ic">${f.hs ? '🎯' : ''}${iconeMorte(f.w)}</span><span class="${f.tb ? 'b' : 'a'}">${esc(f.b)}</span>` : `<span class="ic">${iconeMorte(f.w)}</span><span class="${f.tb ? 'b' : 'a'}">${esc(f.b)}</span>`;
      J.feed.unshift({ html: lin, t: performance.now() }); J.feed = J.feed.slice(0, 5); desenharFeed();
      if (f.ida === J.meuId) { som('kill', 1); aviso(f.hs ? `🎯 HEADSHOT · ${f.b}` : `✓ Você eliminou ${f.b}`, false, false, 'ok'); }
      if (f.idb === J.meuId) { som('morte', 1); J.mortoPor = f.a || ''; }
      break;
    }
    case 'boom': AU.somEm('boom', f.x, f.y, 40, 1.2); break;
    case 'quebra': AU.somEm('quebra', f.x, f.y); break;
    case 'moeda': case 'dep': AU.somEm('moeda', f.x, f.y); break;
    case 'nivel': if (f.id === J.meuId) som('nivel', 1); break;
    case 'batida': AU.somEm('batida', f.x, f.y, 20, Math.min(1.2, f.f / 350)); break;
    case 'buzina': AU.somEm('buzina', f.x, f.y, 30); break;
    case 'porta': AU.somEm('porta', f.x, f.y, 30); break;
    case 'vidro': AU.somEm('vidro', f.x, f.y, f.z, 0.7); break;
    case 'renda': if (f.team === meuTime) aviso(`💵 ${f.nome}: +${din(f.v)} no cofre`, false, false, 'event'); break;
    case 'reparo': AU.somEm('reparo', f.x, f.y); break;
    case 'abastece': AU.somEm('abastece', f.x, f.y); break;
    case 'placa': if (f.id === J.meuId) som('kit', 0.7); break;
    case 'sensor': if (f.soTime === undefined || f.soTime === meuTime) { (J.alertasMapa = J.alertasMapa || []).push({ x: f.x, y: f.y, t: performance.now() }); som('alerta', 0.7); } break;
    case 'pino': if (f.id !== J.meuId && window.AU) AU.somEm('pino', f.x, f.y, 10, 0.8); break;
    case 'portao': if (window.AU) AU.somEm(f.tr ? 'tranca' : 'destranca', f.x, f.y, 20, 0.9); break;
    case 'lootRem': if (J.chao) { J.chao.delete(f.id); J.chaoVer++; } if (f.por === J.meuId) som('pegar', 1); break;
    case 'lootAdd': if (J.chao) { J.chao.set(f.l[0], f.l); J.chaoVer++; } break;
    case 'barreira': if (f.id === J.meuId) som('barreira', 1); else if (window.AU) AU.somEm('barreira', f.x, f.y, 30, 0.8); break;
    case 'barreiraNao': if (f.id === J.meuId) som('semBala', 1); break;
    case 'adren': if (f.id === J.meuId) { som('curado', 1); J.vinheta = 0.6; } break;
    case 'fumaca': AU.somEm('fumacaSai', f.x, f.y, 10, 1); break;
    case 'gas':
      if (f.id !== J.meuId) break;
      if (f.nivel === 2) { aviso('⛽ COMBUSTÍVEL BAIXO · Posto Guilhon ou galão', true, false, 'warn'); som('alertaGas', 0.8); }
      else if (f.nivel === 1) { aviso('⛽ RESERVA · O carro vai parar logo', true, true); som('alertaGas', 1); }
      else if (f.nivel === 0) { aviso('⛽ SEM GASOLINA · F para descer · Posto Guilhon / garagem / galão', true, true); som('motorMorre', 1); }
      else if (f.nivel === 4) aviso('⛽ Tanque abastecido', false, false, 'ok');
      break;
    case 'joga': AU.som('granada', f.id === J.meuId ? 1 : 0); break;
  }
}
function iconeMorte(w) { return { torreta: '🛰️', carro: '🚗', boom: '💥', batida: '💥', queda: '⬇', escopeta: '🔫', sniper: '🎯' }[w] || '🔫'; }
function desenharFeed() {
  const agora = performance.now(), box = $('#feed'); if (!box) return;
  J.feed = J.feed.filter(f => agora - f.t < 6500);
  box.innerHTML = J.feed.map(f => {
    const age = agora - f.t, sai = age > 5600 ? ' sai' : '';
    return `<div class="kf${sai}">${f.html}</div>`;
  }).join('');
}
setInterval(desenharFeed, 400);

// ---------------- ícones dos itens (desenhados por código) ----------------
const ICONES = {};
J.icone = function (id) {
  if (ICONES[id]) return ICONES[id];
  const c = document.createElement('canvas'); c.width = c.height = 96; const g = c.getContext('2d');
  g.lineJoin = 'round'; g.lineCap = 'round';
  const forma = (pts, cor, borda = '#0a0a0a') => { g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.fillStyle = cor; g.fill(); g.lineWidth = 3; g.strokeStyle = borda; g.stroke(); };
  const arma = (corpo, cano, cab, extra, cor = '#2b2f36') => { forma(corpo, cor); if (cano) forma(cano, '#1b1e23'); if (cab) forma(cab, extra || '#3a2a1a'); };
  switch (id) {
    case 'pistola': forma([[18, 34], [70, 34], [70, 46], [44, 46], [40, 70], [26, 70], [28, 46], [18, 46]], '#2b2f36'); forma([[70, 37], [80, 37], [80, 43], [70, 43]], '#1b1e23'); break;
    case 'smg': arma([[12, 36], [72, 36], [72, 50], [12, 50]], [[72, 40], [86, 40], [86, 46], [72, 46]]); forma([[44, 50], [52, 50], [50, 76], [42, 76]], '#1b1e23'); forma([[22, 50], [32, 50], [30, 66], [20, 66]], '#2b2f36'); break;
    case 'escopeta': forma([[8, 44], [30, 38], [30, 50], [10, 58]], '#6b4423'); forma([[30, 38], [62, 38], [62, 50], [30, 50]], '#2b2f36'); forma([[62, 40], [92, 40], [92, 46], [62, 46]], '#1b1e23'); forma([[60, 47], [84, 47], [84, 52], [60, 52]], '#6b4423'); break;
    case 'rifle': case 'dourada': {
      const cc = id === 'dourada' ? '#d4a017' : '#2b2f36';
      forma([[6, 40], [24, 38], [24, 52], [8, 56]], cc); forma([[24, 36], [66, 36], [66, 50], [24, 50]], cc); forma([[66, 40], [90, 40], [90, 45], [66, 45]], '#1b1e23');
      forma([[46, 50], [56, 50], [60, 72], [50, 74]], id === 'dourada' ? '#b8860b' : '#1b1e23'); forma([[30, 50], [38, 50], [36, 64], [28, 64]], cc); forma([[36, 30], [52, 30], [52, 36], [36, 36]], '#111');
      break;
    }
    case 'sniper': forma([[4, 44], [26, 40], [26, 52], [6, 58]], '#3b4a32'); forma([[26, 40], [60, 40], [60, 50], [26, 50]], '#3b4a32'); forma([[60, 42], [94, 42], [94, 46], [60, 46]], '#1b1e23'); forma([[30, 28], [56, 28], [56, 36], [30, 36]], '#111'); forma([[34, 50], [40, 50], [38, 62], [32, 62]], '#1b1e23'); break;
    case 'leve': case 'pesada': case 'cartucho': {
      const n = id === 'cartucho' ? 3 : 4, cor = id === 'cartucho' ? '#b91c1c' : '#c08a2a';
      for (let i = 0; i < n; i++) { const x = 22 + i * (52 / n) + (id === 'cartucho' ? 4 : 0), w = id === 'cartucho' ? 14 : 10, h = id === 'pesada' ? 52 : id === 'leve' ? 36 : 42, y = 80 - h;
        g.fillStyle = cor; g.fillRect(x, y + h * 0.3, w, h * 0.7); g.strokeStyle = '#0a0a0a'; g.lineWidth = 2.5; g.strokeRect(x, y + h * 0.3, w, h * 0.7);
        g.fillStyle = id === 'cartucho' ? '#d4a017' : '#a16207'; g.fillRect(x, y + h - 6, w, 6);
        if (id !== 'cartucho') { g.beginPath(); g.moveTo(x, y + h * 0.3); g.quadraticCurveTo(x + w / 2, y - 4, x + w, y + h * 0.3); g.fillStyle = '#b45309'; g.fill(); g.stroke(); } }
      break;
    }
    case 'bandagem': g.save(); g.translate(48, 50); g.rotate(-0.5); forma([[-36, -14], [36, -14], [36, 14], [-36, 14]], '#f1f0ea'); g.fillStyle = '#e7d9c4'; g.fillRect(-12, -14, 24, 28); g.strokeStyle = '#111'; g.lineWidth = 2; g.strokeRect(-12, -14, 24, 28); g.fillStyle = '#dc2626'; g.fillRect(-3, -10, 6, 20); g.fillRect(-10, -3, 20, 6); g.restore(); break;
    case 'kit': forma([[16, 30], [80, 30], [80, 78], [16, 78]], '#dc2626'); forma([[38, 22], [58, 22], [58, 30], [38, 30]], '#7f1d1d'); g.fillStyle = '#fff'; g.fillRect(42, 40, 12, 30); g.fillRect(33, 49, 30, 12); break;
    case 'colete': forma([[26, 18], [40, 18], [48, 28], [56, 18], [70, 18], [78, 40], [74, 82], [22, 82], [18, 40]], '#3f4a3a'); g.fillStyle = '#2b3328'; g.fillRect(28, 46, 16, 12); g.fillRect(52, 46, 16, 12); break;
    case 'capacete': g.beginPath(); g.moveTo(14, 66); g.quadraticCurveTo(14, 20, 48, 20); g.quadraticCurveTo(82, 20, 82, 66); g.closePath(); g.fillStyle = '#44503c'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#111'; g.stroke(); g.fillStyle = '#2f3829'; g.fillRect(10, 62, 76, 8); g.strokeRect(10, 62, 76, 8); break;
    case 'granada': g.beginPath(); g.ellipse(46, 58, 22, 26, 0, 0, 7); g.fillStyle = '#3f5a2a'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#111'; g.stroke(); forma([[38, 26], [56, 26], [56, 34], [38, 34]], '#6b7280'); g.beginPath(); g.arc(66, 28, 8, 0, 7); g.strokeStyle = '#9ca3af'; g.stroke(); g.strokeStyle = 'rgba(0,0,0,.35)'; for (const y of [50, 62]) { g.beginPath(); g.moveTo(26, y); g.lineTo(66, y); g.stroke(); } break;
    case 'c4': forma([[14, 40], [82, 40], [82, 72], [14, 72]], '#7c7350'); g.fillStyle = '#111'; g.fillRect(36, 30, 24, 14); g.fillStyle = '#ef4444'; g.beginPath(); g.arc(54, 37, 4, 0, 7); g.fill(); g.strokeStyle = '#dc2626'; g.lineWidth = 3; g.beginPath(); g.moveTo(36, 36); g.bezierCurveTo(20, 20, 30, 10, 44, 18); g.stroke(); g.strokeStyle = '#2563eb'; g.beginPath(); g.moveTo(60, 36); g.bezierCurveTo(76, 18, 66, 10, 54, 18); g.stroke(); break;
    case 'material': for (let i = 0; i < 3; i++) forma([[14 + i * 4, 70 - i * 16], [82 - i * 4, 70 - i * 16], [82 - i * 4, 82 - i * 16], [14 + i * 4, 82 - i * 16]], ['#9a6b3a', '#b07a44', '#8a5a2a'][i]); break;
    case 'reparo': g.save(); g.translate(48, 48); g.rotate(-0.8); forma([[-6, -8], [6, -8], [6, 34], [-6, 34]], '#9ca3af'); g.beginPath(); g.arc(0, -18, 16, 0, 7); g.fillStyle = '#9ca3af'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#111'; g.stroke(); g.fillStyle = '#141a23'; g.fillRect(-5, -36, 10, 18); g.restore(); break;
    default: g.fillStyle = '#888'; g.fillRect(20, 20, 56, 56);
  }
  return (ICONES[id] = c.toDataURL());
};

// ---------------- sons (gerados na hora, sem arquivos) ----------------
let ac = null, ruidoBuf = null, mestre = null;
function iniciarAudio() {
  if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
  try {
    ac = new (window.AudioContext || window.webkitAudioContext)(); mestre = ac.createGain(); mestre.gain.value = 0.9; mestre.connect(ac.destination);
    ruidoBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = ruidoBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  } catch (e) { ac = null; }
}
addEventListener('pointerdown', iniciarAudio); addEventListener('keydown', iniciarAudio);
function ruido(freq, dur, vol, tipo = 'lowpass', q = 0.8) {
  const s = ac.createBufferSource(); s.buffer = ruidoBuf; const f = ac.createBiquadFilter(); f.type = tipo; f.frequency.value = freq; f.Q.value = q;
  const g = ac.createGain(), t = ac.currentTime; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f); f.connect(g); g.connect(mestre); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
}
function tom(freq, dur, vol, tipo = 'sine', freq2) {
  const o = ac.createOscillator(); o.type = tipo; const g = ac.createGain(), t = ac.currentTime;
  o.frequency.setValueAtTime(freq, t); if (freq2) o.frequency.exponentialRampToValueAtTime(freq2, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(g); g.connect(mestre); o.start(t); o.stop(t + dur + 0.05);
}
function som(nome, vol, extra) {
  if (window.AU) return AU.som(nome, vol, extra);
  if (!ac || vol <= 0.02) return;
  const V = 0.22 * vol;
  switch (nome) {
    case 'tiro_pistola': ruido(2600, 0.14, V); tom(180, 0.07, V * 0.6, 'square', 60); break;
    case 'tiro_smg': ruido(3200, 0.08, V * 0.85); tom(160, 0.04, V * 0.4, 'square', 70); break;
    case 'tiro_escopeta': ruido(1100, 0.38, V * 1.4); tom(90, 0.18, V, 'square', 40); break;
    case 'tiro_rifle': ruido(2100, 0.16, V); tom(140, 0.09, V * 0.6, 'square', 50); break;
    case 'tiro_sniper': ruido(900, 0.6, V * 1.4); tom(70, 0.35, V, 'sawtooth', 30); break;
    case 'tiro_dourada': ruido(2400, 0.15, V); tom(300, 0.06, V * 0.4, 'triangle', 120); break;
    case 'hit': tom(1200, 0.05, V * 0.7, 'square', 900); break;
    case 'cabeca': tom(1800, 0.07, V * 0.9, 'square', 1400); setTimeout(() => tom(2400, 0.06, V * 0.6, 'square'), 40); break;
    case 'kill': tom(660, 0.09, V, 'triangle'); setTimeout(() => tom(990, 0.14, V, 'triangle'), 80); break;
    case 'morte': tom(300, 0.5, V, 'sawtooth', 80); break;
    case 'boom': ruido(380, 1.3, V * 2.4); tom(55, 0.7, V * 1.6, 'sine', 28); break;
    case 'quebra': ruido(700, 0.3, V); break;
    case 'moeda': tom(1300, 0.07, V * 0.6, 'square'); setTimeout(() => tom(1950, 0.12, V * 0.6, 'square'), 60); break;
    case 'nivel': [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tom(f, 0.22, V, 'triangle'), i * 90)); break;
    case 'alerta': for (let i = 0; i < 3; i++) setTimeout(() => tom(i % 2 ? 520 : 780, 0.14, V * 0.8, 'square'), i * 160); break;
    case 'evento': tom(440, 0.15, V * 0.7, 'triangle'); setTimeout(() => tom(660, 0.25, V * 0.7, 'triangle'), 120); break;
    case 'passo': ruido(380 + Math.random() * 260, 0.07, V * 0.35); break;
    case 'pulo': ruido(500, 0.1, V * 0.3); break;
    case 'pouso': ruido(300, 0.14, V * 0.5); break;
    case 'recarga': tom(900, 0.04, V * 0.5, 'square'); break;
    case 'recargaFase': if ((extra | 0) === 1) { ruido(1400, 0.07, V * 0.5, 'bandpass', 3); tom(720, 0.04, V * 0.4, 'square'); } else if ((extra | 0) === 2) { tom(600, 0.05, V * 0.55, 'square'); ruido(2200, 0.05, V * 0.4, 'highpass'); } break;
    case 'clique': tom(1500, 0.03, V * 0.4, 'square'); break;
    case 'batida': ruido(260, 0.45, V * 1.6); tom(70, 0.25, V, 'square', 40); break;
    case 'buzina': tom(410, 0.45, V * 0.7, 'square'); tom(520, 0.45, V * 0.5, 'square'); break;
    case 'porta': ruido(900, 0.08, V * 0.6); setTimeout(() => ruido(500, 0.12, V * 0.6), 90); break;
    case 'vidro': ruido(5200, 0.25, V, 'highpass'); tom(3200, 0.08, V * 0.3, 'triangle'); break;
    case 'reparo': for (let i = 0; i < 3; i++) setTimeout(() => ruido(1800, 0.06, V * 0.6, 'bandpass', 4), i * 110); break;
    case 'item': tom(520, 0.03, V * 0.25, 'sine', 380); setTimeout(() => tom(980, 0.05, V * 0.4, 'triangle'), 20); setTimeout(() => tom(1480, 0.07, V * 0.28, 'sine'), 45); break;
    case 'troca': ruido(700, 0.07, V * 0.35, 'bandpass', 2); tom(220, 0.05, V * 0.28, 'triangle', 160); setTimeout(() => ruido(2800, 0.04, V * 0.18, 'highpass'), 40); break;
  }
}
J.som = som;
// motor do carro: um oscilador contínuo que muda de tom com a velocidade
let motor = null;
J.motor = function (ligado, vel, acel) {
  if (!ac) return;
  if (!motor && ligado) {
    const o = ac.createOscillator(), o2 = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain();
    o.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; f.frequency.value = 600; g.gain.value = 0;
    o.connect(f); o2.connect(f); f.connect(g); g.connect(mestre); o.start(); o2.start(); motor = { o, o2, f, g };
  }
  if (!motor) return;
  const t = ac.currentTime, rpm = Math.min(1, Math.abs(vel) / 800), marcha = (rpm * 4) % 1;
  motor.o.frequency.setTargetAtTime(38 + marcha * 55 + rpm * 30, t, 0.08); motor.o2.frequency.setTargetAtTime(19 + marcha * 27 + rpm * 15, t, 0.08);
  motor.f.frequency.setTargetAtTime(400 + Math.abs(acel) * 600 + rpm * 500, t, 0.1);
  motor.g.gain.setTargetAtTime(ligado ? 0.05 + Math.abs(acel) * 0.035 : 0, t, 0.15);
};

// ---------------- telas ----------------
$('#nick').value = localStorage.getItem('cerco_nick') || '';
function entrar() {
  const nick = $('#nick').value.trim();
  if (J.ws && J.nick && nick.toLowerCase() !== J.nick.toLowerCase()) { const w = J.ws; J.ws = null; w.onclose = null; w.close(); J.nick = null; J.sala = null; J.menu = null; }
  else if (J.ws && J.nick) { mostrarTela('menu'); return; }
  if (nick.length < 2) { $('#erroLogin').textContent = 'Escolha um apelido com pelo menos 2 letras.'; return; }
  if (!J.ws || J.ws.readyState > 1) conectar();
  const ir = () => J.enviar({ t: 'entrar', nick });
  if (J.ws.readyState === 1) ir(); else J.ws.addEventListener('open', ir, { once: true });
}
$('#btEntrar').onclick = entrar;
// já tem nome salvo: entra direto no lobby
if (($('#nick').value || '').trim().length >= 2) setTimeout(entrar, 30);
J.trocarNome = () => { mostrarTela('login'); $('#erroLogin').textContent = ''; $('#nick').select(); $('#nick').focus(); };
$('#nick').addEventListener('keydown', e => { if (e.key === 'Enter') entrar(); });
$('#btCriar').onclick = () => J.enviar({ t: 'criar', nome: $('#cNome').value, tam: +$('#cTam').value, meta: +$('#cMeta').value, tempo: +$('#cTempo').value, horario: $('#cHora').value, bots: $('#cBots').checked, prisao: +$('#cPrisao').value, botNivel: $('#cBotNivel').value, modo: $('#cModo').value });
const entrarCodigo = () => { const c = $('#codigo').value.trim().toUpperCase(); if (c.length >= 4) J.enviar({ t: 'sala', codigo: c }); };
$('#btCodigo').onclick = entrarCodigo;
$('#codigo').addEventListener('keydown', e => { if (e.key === 'Enter') entrarCodigo(); });
$('#btSairSala').onclick = () => { J.sala = null; history.replaceState(null, '', location.pathname); J.enviar({ t: 'sairsala' }); };
$('#btCopiar').onclick = () => { const c = J.sala && J.sala.codigo; if (!c) return; navigator.clipboard && navigator.clipboard.writeText(c).then(() => { $('#btCopiar').textContent = 'Copiado!'; setTimeout(() => $('#btCopiar').textContent = 'Copiar', 1500); }); };
$('#btTime').onclick = () => J.enviar({ t: 'time' });
$('#btBotA').onclick = () => J.enviar({ t: 'bot', team: 0 });
$('#btBotB').onclick = () => J.enviar({ t: 'bot', team: 1 });
$('#btTirar').onclick = () => J.enviar({ t: 'tirarbots' });
$('#btComecar').onclick = () => J.enviar({ t: 'comecar' });
if (location.hash.length > 4) $('#codigo').value = location.hash.slice(1, 6);

function caixaPerfil() {
  const p = J.perfil; if (!p) return '';
  return `<div><div style="font-weight:800;font-size:18px">${esc(p.nick)}</div><div class="sub">${esc(p.titulo)} · ${p.vitorias} vitórias · ${p.abates} abates</div>
    <div class="barra" style="width:220px"><i style="width:${Math.round(p.xpAtual / p.xpProx * 100)}%"></i></div><div class="sub" style="font-size:11px;margin-top:3px">${p.xpAtual}/${p.xpProx} XP</div></div><div class="nivelbig">${p.nivel}</div>`;
}
function renderMenu() {
  if (J.tela !== 'menu' || !J.menu) return;
  $('#perfilMenu').innerHTML = caixaPerfil();
  const p = J.perfil;
  $('#missoes').innerHTML = p ? p.missoes.map(m => `<div class="missao ${m.feito ? 'ok' : ''}">${m.feito ? '✅' : '🎯'} ${esc(m.txt)}<span class="p">${m.prog}/${m.alvo} · +${m.xp} XP</span></div>`).join('') : '';
  $('#ranking').innerHTML = `<table><tr><th>#</th><th>Jogador</th><th>Nv</th><th>Vitórias</th></tr>${J.menu.ranking.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.nick)}</td><td>${r.nivel}</td><td>${r.vitorias}</td></tr>`).join('')}</table>`;
  const l = J.menu.mundos;
  $('#listaMundos').innerHTML = l.length ? l.map(m => {
    const pa = Math.min(100, m.cofre[0] / m.cfg.meta * 100), pb = Math.min(100, m.cofre[1] / m.cfg.meta * 100);
    return `<div class="mundo"><div class="info"><b>${esc(m.nome)}</b> <span class="cod">${m.codigo}</span>
      <div class="sub">${m.cfg.tam}x${m.cfg.tam} · meta ${din(m.cfg.meta)} · guerra nº ${m.guerra} · placar ${m.vitorias[0]}x${m.vitorias[1]} · ${m.online ? `<span style="color:var(--verde)">${m.online} jogando agora</span>` : 'jogado ' + quando(m.ultimo)}</div>
      <div class="duas">🦈<div class="barra a"><i style="width:${pa}%"></i></div>${din(m.cofre[0])} · ${din(m.cofre[1])}<div class="barra b"><i style="width:${pb}%"></i></div>🦂</div></div>
      <div style="display:flex;flex-direction:column;gap:6px"><button class="prim" data-entrar="${m.codigo}">Entrar</button>${m.meu ? `<button class="perigo" data-apagar="${m.codigo}" title="Apagar este mundo">Apagar</button>` : ''}</div></div>`;
  }).join('') : '<div class="sub">Você ainda não tem mundos. Crie um ao lado ou entre com o código que um amigo passar.</div>';
  for (const b of document.querySelectorAll('[data-entrar]')) b.onclick = () => J.enviar({ t: 'sala', codigo: b.dataset.entrar });
  for (const b of document.querySelectorAll('[data-apagar]')) b.onclick = () => { if (confirm('Apagar este mundo? Baús, construções e placar dele somem.')) J.enviar({ t: 'apagar', codigo: b.dataset.apagar }); };
}
function quando(ms) { const m = (Date.now() - ms) / 60000; if (m < 60) return `há ${Math.max(1, Math.round(m))} min`; const h = m / 60; if (h < 24) return `há ${Math.round(h)} h`; return `há ${Math.round(h / 24)} dia(s)`; }
function renderSala() {
  const s = J.sala; if (!s || J.tela !== 'sala') return;
  $('#salaNome').textContent = s.nome; $('#salaCodigo').textContent = s.codigo;
  const host = s.host || s.criador, souHost = !!J.nick && host.toLowerCase() === J.nick.toLowerCase();
  $('#salaInfo').textContent = `Criada por ${s.criador} · guerra nº ${s.mundo.guerra} · ${s.cfg.tam === 1 ? '1 contra 1 (duelo)' : s.cfg.tam + ' contra ' + s.cfg.tam}${s.cfg.modo === 'treino' ? ' · 🎯 treino' : ''}`;
  $('#salaHost').innerHTML = `👑 HOST: ${esc(host)} <small>${souHost ? '(você manda nas regras)' : '(só ele muda as regras e começa)'}</small>`;
  const linha = p => `<div class="jog ${p.id === J.meuId ? 'eu' : ''}">${p.bot ? '🤖' : (S.CLASSES[p.cls] || {}).icone || ''} <b>${esc(p.nick)}</b>${!p.bot && p.nick === host ? ' <span class="coroa" title="Host da sala">👑 HOST</span>' : ''}${p.bot ? '' : `<span class="nv">Nv ${p.nivel}</span>`}${p.naPartida ? ' <span class="sub">🎮 jogando</span>' : ''}<span class="tit">${esc(p.titulo)}</span></div>`;
  for (const t of [0, 1]) {
    const l = s.jogadores.filter(p => p.team === t);
    $(t ? '#timeB' : '#timeA').innerHTML = l.map(linha).join('') + Array(Math.max(0, s.cfg.tam - l.length)).fill('<div class="jog vazio">vaga livre</div>').join('');
  }
  const eu = s.jogadores.find(p => p.id === J.meuId), nv = J.perfil ? J.perfil.nivel : 1;
  $('#classes').innerHTML = Object.entries(S.CLASSES).map(([k, c]) => `<button class="classe ${eu && eu.cls === k ? 'sel' : ''}" data-c="${k}" ${nv < c.nivel ? 'disabled' : ''}><b>${c.icone} ${c.nome}${nv < c.nivel ? ` 🔒 nv ${c.nivel}` : ''}</b><small>${c.desc}</small></button>`).join('');
  for (const b of document.querySelectorAll('.classe')) b.onclick = () => J.enviar({ t: 'classe', c: b.dataset.c });
  const jogando = s.estado === 'jogo';
  $('#btComecar').textContent = jogando ? '▶ ENTRAR NA GUERRA' : s.estado === 'fim' ? 'Aguarde…' : (s.mundo.tempo > 5 ? '▶ CONTINUAR GUERRA' : '▶ COMEÇAR GUERRA');
  $('#btComecar').disabled = s.estado === 'fim' || (!jogando && !souHost);
  if (!jogando && !souHost && s.estado !== 'fim') $('#btComecar').textContent = `⏳ Esperando ${host} começar`;
  for (const id of ['#btTime', '#btBotA', '#btBotB', '#btTirar']) $(id).disabled = id !== '#btTime' && (jogando || !souHost);
  $('#estadoSala').textContent = jogando ? 'A guerra já está rolando. Entre quando quiser.' : `Passe o código ${s.codigo} para os amigos entrarem neste mundo.`;
  const m = s.mundo, meta = s.cfg.meta;
  const terr = S.TERRITORIOS.map((t, k) => `${t.icone} ${t.nome}: <b style="color:${m.terr[k] >= 0 ? COR_CLARA[m.terr[k]] : 'var(--sub)'}">${m.terr[k] >= 0 ? S.NOMES_TIMES[m.terr[k]] : 'ninguém'}</b>`).join('<br>');
  $('#situacao').innerHTML = `<div class="duas" style="font-size:14px">🦈 ${din(m.cofre[0])}<div class="barra a"><i style="width:${Math.min(100, m.cofre[0] / meta * 100)}%"></i></div></div>
    <div class="duas" style="font-size:14px">🦂 ${din(m.cofre[1])}<div class="barra b"><i style="width:${Math.min(100, m.cofre[1] / meta * 100)}%"></i></div></div>
    <div class="sub" style="margin:8px 0">Meta: ${din(meta)} · tempo jogado nesta guerra: ${mmss(m.tempo)}${s.cfg.tempo ? ` de ${s.cfg.tempo}:00` : ''}</div><div style="font-size:13px;line-height:1.8">${terr}</div>
    ${m.historico.length ? `<div class="sub" style="margin-top:10px">Guerras anteriores: ${m.historico.map(h => `nº ${h.guerra} ${ICT[h.venc]}`).join(' · ')}</div>` : ''}
    ${m.membros.length ? `<table style="margin-top:10px"><tr><th>Jogador</th><th>Abates</th><th>Roubou</th><th>Depositou</th></tr>${m.membros.map(x => `<tr><td style="color:${COR_CLARA[x.team] || '#fff'}">${esc(x.nick)}</td><td>${x.abates}</td><td>${din(x.roubado)}</td><td>${din(x.depositado)}</td></tr>`).join('')}</table>` : ''}`;
  const dono = souHost;
  const sel = (id, ops, val) => `<select id="${id}" ${dono && !jogando ? '' : 'disabled'}>${ops.map(([v, t]) => `<option value="${v}" ${String(v) === String(val) ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
  $('#cfgSala').innerHTML = `<div class="cfg"><label>Times${sel('sTam', [[1, '1x1 (duelo)'], [2, '2x2'], [3, '3x3'], [4, '4x4']], s.cfg.tam)}</label><label>Meta${sel('sMeta', S.META.map(v => [v, din(v)]), meta)}</label>
    <label>Tempo${sel('sTempo', [[0, 'Sem limite'], [20, '20 min'], [40, '40 min'], [60, '60 min']], s.cfg.tempo)}</label><label>Hora${sel('sHora', [['ciclo', 'Muda sozinha'], ['dia', 'Dia'], ['tarde', 'Tarde'], ['noite', 'Noite']], s.cfg.horario)}</label>
    <label>Tempo na prisão${s.cfg.tam === 1 ? `<select id="sPrisao" disabled><option value="${s.cfg.prisao || 5}">Volta na hora (1x1)</option></select>` : sel('sPrisao', [[3, '3 minutos'], [5, '5 minutos'], [10, '10 minutos']], s.cfg.prisao || 5)}</label>
    <label>Inteligência dos bots${sel('sBotNivel', Object.entries(S.BOT_NIVEIS).map(([k, n]) => [k, n.nome]), s.cfg.botNivel || 'normal')}</label>
    <label>Modo${sel('sModo', [['guerra', 'Guerra'], ['treino', '🎯 Treino livre']], s.cfg.modo || 'guerra')}</label>
    <label class="check"><input type="checkbox" id="sBots" ${s.cfg.bots ? 'checked' : ''} ${dono && !jogando ? '' : 'disabled'}> Completar com bots</label>
    <div class="regraPrisao">⛓️ Preso entrega <b>${s.cfg.tam === 1 ? '25%' : '15%'}</b> do cofre do time para o inimigo${s.cfg.tam === 1 ? ' e volta na hora para a base' : ` e fica ${s.cfg.prisao || 5} min na cela`}.</div></div>
    ${dono ? (jogando ? '<div class="avisoHost">As regras ficam travadas enquanto a guerra está rolando.</div>' : '') : `<div class="avisoHost">👑 Só o host (${esc(host)}) muda as regras, põe bots e começa a partida.</div>`}`;
  const mandar = () => J.enviar({ t: 'cfg', tam: +$('#sTam').value, meta: +$('#sMeta').value, tempo: +$('#sTempo').value, horario: $('#sHora').value, bots: $('#sBots').checked, prisao: +$('#sPrisao').value, botNivel: $('#sBotNivel').value, modo: $('#sModo').value });
  for (const id of ['#sTam', '#sMeta', '#sTempo', '#sHora', '#sBots', '#sPrisao', '#sBotNivel', '#sModo']) $(id).onchange = mandar;
}
function mostrarResultado(m) {
  const me = J.ultimo && J.ultimo.P.find(p => p[0] === J.meuId), meuTime = me ? me[9] : 0;
  const nomeV = S.NOMES_TIMES[m.venc];
  $('#resultado').innerHTML = `<div class="venc" style="color:${COR[m.venc]}">${ICT[m.venc]} ${nomeV.toUpperCase()} VENCERAM A GUERRA Nº ${m.guerra}!</div>
    <div style="text-align:center;font-size:22px;margin-top:6px">${m.venc === meuTime ? '🏆 Vitória do seu time!' : 'Não foi dessa vez. A revanche começa na próxima guerra.'}</div>
    <div class="placarfinal"><span style="color:var(--azul)">🦈 ${din(m.cofre[0])}</span><span style="color:var(--sub)">meta ${din(m.meta)}</span><span style="color:var(--verm)">${din(m.cofre[1])} 🦂</span></div>
    <div class="card"><table><tr><th></th><th>Jogador</th><th>Abates</th><th>Mortes</th><th>Na cabeça</th><th>Roubou</th><th>Depositou</th><th>Construiu</th><th>XP</th></tr>
    ${m.placar.map((p, i) => `<tr style="color:${COR_CLARA[p.team]}"><td>${i === 0 ? '⭐' : ''}</td><td>${p.bot ? '🤖 ' : ''}${esc(p.nick)}</td><td>${p.abates}</td><td>${p.mortes}</td><td>${p.cabeca}</td><td>${din(p.roubado)}</td><td>${din(p.depositado)}</td><td>${p.construido}</td><td>${p.bot ? '-' : '+' + p.xp}</td></tr>`).join('')}</table>
    <div class="sub" style="text-align:center;margin-top:14px">O mundo continua salvo: baús e mochilas ficam. Cofres, construções e territórios recomeçam do zero. Voltando para a sala…</div></div>`;
  mostrarTela('resultado'); som(m.venc === meuTime ? 'nivel' : 'morte', 1);
}

// ---------------- HUD ----------------
// "dirty flag" automático: o HUD guarda cada elemento uma vez só (nada de procurar na página a cada quadro)
// e só escreve no DOM quando o valor muda de verdade. Escrever igual a cada quadro fazia o navegador
// recalcular estilo e layout ~144 vezes por segundo à toa.
const hudEl = new Map();
function hudPeca(sel) {
  let p = hudEl.get(sel); if (p) return p;
  const el = document.querySelector(sel); if (!el) return null;
  const ult = {}, ultEst = {};
  const est = new Proxy({}, { get: (t, k) => el.style[k], set: (t, k, v) => { if (ultEst[k] !== v) { ultEst[k] = v; el.style[k] = v; } return true; } });
  p = new Proxy(el, {
    get: (t, k) => { if (k === 'style') return est; const v = el[k]; return typeof v === 'function' ? v.bind(el) : v; },
    set: (t, k, v) => { if (k === 'textContent' || k === 'innerHTML' || k === 'className') { if (ult[k] === v) return true; ult[k] = v; } el[k] = v; return true; },
  });
  hudEl.set(sel, p); return p;
}
let hotbarChave = '';
J.atualizarHUD = function (dt, me, info) {
  const $ = hudPeca; // dentro do HUD, toda leitura/escrita de elemento passa pelo cache
  const S2 = J.ultimo; if (!S2 || !me) return;
  const meuTime = me[9], meta = S2.meta;
  $('#cofreA').textContent = din(S2.cofre[0]); $('#cofreB').textContent = din(S2.cofre[1]); $('#metaTxt').textContent = din(meta);
  $('#barA').style.width = Math.min(100, S2.cofre[0] / meta * 100) + '%'; $('#barB').style.width = Math.min(100, S2.cofre[1] / meta * 100) + '%';
  const pesado = (J._hudT = (J._hudT || 0) + dt) > 0.07; if (pesado) J._hudT = 0;
  if (pesado) $('#terrs').innerHTML = S.TERRITORIOS.map((t, k) => { const [d, , disp] = S2.tr[k]; return `<span class="terr ${d === 0 ? 't0' : d === 1 ? 't1' : 'tn'} ${disp ? 'disp' : ''}">${t.icone} ${t.nome}</span>`; }).join('');
  const nomesEv = { carro: '🚚 carro-forte', drop: '📦 pacote', banco: '🏦 banco', lendaria: '⭐ caixa lendária', carga: '📦 carga' };
  let rel = S2.prep > 0 ? `🛠️ Preparação: ${S2.prep}s` : S2.prox && S2.prox[0] ? `${nomesEv[S2.prox[0]]} em ${mmss(Math.max(0, S2.prox[1]))}` : '';
  if (S2.bk) rel = `🏦 Banco: 🦈 ${Math.floor(S2.bk[0])}s · 🦂 ${Math.floor(S2.bk[1])}s (fecha em ${S2.bk[2]}s)`;
  if (S2.rest >= 0) rel += ` · ⏱ ${mmss(S2.rest)}`;
  $('#relogio').textContent = rel;
  const eu = J.eu || {};
  $('#dinheiro').textContent = din(me[10]);
  $('#barVida').style.width = Math.max(0, me[6]) + '%'; $('#numVida').textContent = Math.max(0, me[6]);
  // colete: barra cheia se estiver vestido; o número mostra quanto ele tira do dano de bala no corpo
  { const c = J.eq && J.eq.colete, red = c ? S.ARMADURA.colete[S.nivelEq(c)].red : 0; $('#barColete').style.width = (c ? 100 : 0) + '%'; $('#numColete').textContent = c ? `-${Math.round(red * 100)}%` : '0'; }
  $('#barFolego').style.width = (eu.sta || 0) + '%'; $('#icCapacete').textContent = me[14] & 64 ? '⛑️' : '';
  // arma e munição
  const s = J.inv[J.sel], a = s && S.ARMAS[s.id];
  $('#armaNome').textContent = s ? J.nomeItem(s) + (eu.rec ? ' · recarregando…' : '') + (eu.adr ? ` · 💉 ${Math.ceil(eu.adr)}s` : '') : 'Mãos vazias';
  $('#armaNome').style.color = s && J.rarItem(s) >= 0 ? S.RARIDADES[J.rarItem(s)].cor : '';
  $('#armaMun').innerHTML = a ? `${eu.pente}<small> / ${eu.mun}</small>` : s && s.q > 1 ? `x${s.q}` : '';
  // barra rápida
  const chave = (J.invVer || 0) * 16 + J.sel; // número, não texto: sem criar lixo a cada quadro
  if (chave !== hotbarChave) { hotbarChave = chave; $('#hotbar').innerHTML = J.inv.slice(0, S.HOTBAR).map((it, i) => slotHtml(it, i, i === J.sel)).join(''); }
  // carro
  const v = info.carro;
  $('#carroHud').style.display = v ? 'block' : 'none';
  if (v) {
    const fr = v.tanque ? v.gas / v.tanque : 1, gb = $('#barGas');
    gb.style.width = Math.max(0, fr * 100) + '%'; gb.parentElement.classList.toggle('baixo', fr < 0.25); gb.parentElement.classList.toggle('pisca', fr < 0.1);
    $('#gasTxt').textContent = `⛽ ${Math.ceil(v.gas)} / ${v.tanque} L${v.abastecendo ? ' · abastecendo…' : fr <= 0 ? ' · VAZIO' : fr < 0.1 ? ' · RESERVA' : ''}`;
    $('#velo').textContent = Math.round(Math.abs(v.vf) * S.ESC * 3.6); $('#barCarro').style.width = (v.hp / v.max * 100) + '%'; $('#carroNome').textContent = `${S.CARROS[v.tipo].nome} · ${eu.assento === 0 ? 'motorista' : 'passageiro (pode atirar)'}`; }
  // mira dinâmica
  const ab = info.abertura;
  const mira = $('#mira'); mira.style.display = info.mostrarMira ? 'block' : 'none';
  const recando = !!(eu.rec > 0);
  mira.className = (J.cfg.retic || 'ff') + (info.naMira ? ' alvo' : '') + (recando ? ' recarregando' : '');
  const an = mira.querySelector('.anel'), ra = Math.round(ab * 1.6 + 12); if (an) { an.style.width = an.style.height = ra * 2 + 'px'; an.style.left = an.style.top = -ra + 'px'; }
  // arco de progresso da recarga (0→100%)
  {
    const circ = mira.querySelector('.recArco circle');
    if (circ) {
      if (recando) {
        if (!J._recTot || eu.rec > (J._recRest || 0) + 0.05) {
          const s = J.inv[J.sel], st = s && S.ARMAS[s.id] ? S.statsArma(s.id, s.r) : null;
          J._recTot = Math.max(eu.rec, st ? st.rec : eu.rec);
        }
        J._recRest = eu.rec;
        const k = Math.max(0, Math.min(1, 1 - eu.rec / Math.max(0.05, J._recTot)));
        const C = 2 * Math.PI * 20;
        circ.style.strokeDasharray = C; circ.style.strokeDashoffset = String(C * (1 - k));
        // áudio em camadas sincronizado ao progresso (1=encaixar, 2=ferrolho; 0=tirar no início)
        const fase = k < 0.05 ? 0 : k < 0.55 ? 1 : 2;
        if (J._recFase !== fase) {
          const ant = J._recFase; J._recFase = fase;
          if (fase === 0 || (ant >= 0 && fase > ant)) som('recargaFase', 0.85, fase);
        }
      } else { J._recTot = 0; J._recRest = 0; J._recFase = -1; circ.style.strokeDashoffset = '125.6'; }
    }
  }
  $('#fps').textContent = J.cfg.fps && info.fps ? Math.round(info.fps) + ' FPS' : '';
  mira.children[0].style.top = (-ab - 8) + 'px'; mira.children[1].style.top = ab + 'px'; mira.children[2].style.left = (-ab - 8) + 'px'; mira.children[3].style.left = ab + 'px';
  J.hit = Math.max(0, J.hit - dt * 4); const hm = $('#hitmarker'); hm.style.opacity = J.hit; hm.classList.toggle('hs', J.hitHs);
  // ação em andamento
  const prog = me[12] >= 0 ? me[12] : eu.cura ? 1 - eu.cura[0] / eu.cura[1] : -1;
  $('#progresso').style.display = prog >= 0 ? 'block' : 'none'; if (prog >= 0) $('#progresso i').style.width = Math.min(100, prog * 100) + '%';
  const pr = $('#prompt'); pr.style.display = info.prompt ? 'block' : 'none'; if (info.prompt) pr.innerHTML = info.prompt;
  $('#modoObra').style.display = J.obra ? 'block' : 'none';
  if (J.obra) { const c = { parede: 10, porta: 15, mureta: 6 }[J.tipoObra]; $('#modoObra').innerHTML = `🧱 FORTIFICAR: <b>${J.tipoObra.toUpperCase()}</b> (${c} de material · você tem ${S.contar(J.inv, 'material')}) · clique = construir · botão direito = desmontar a sua · Q troca · B sai`; }
  // morte
  const morto = !me[8], est = eu.est || '';
  const tela = $('#morte'); tela.style.display = morto || est ? 'flex' : 'none'; tela.classList.toggle('leve', !!est);
  if (morto) { $('#morte h2').textContent = 'VOCÊ FOI ELIMINADO'; $('#morteTxt').textContent = J.mortoPor ? `Quem te pegou: ${J.mortoPor}` : ''; $('#morteVolta').textContent = `Voltando na base em ${Math.ceil(eu.renasce || 0)} s…`; $('#morte small').textContent = 'Sua mochila ficou numa bolsa onde você caiu.'; }
  else if (est === 'caido') { $('#morte h2').textContent = '🩸 VOCÊ FOI DERRUBADO'; $('#morteTxt').textContent = `${eu.porQuem ? 'Por ' + eu.porQuem + ' · ' : ''}sangrando: ${Math.max(0, eu.estT)} s`; $('#morteVolta').textContent = 'Arraste-se para um lugar seguro (W A S D). Um amigo pode te levantar segurando E.'; $('#morte small').textContent = 'Se o inimigo te render, ele leva metade da mochila e te prende na base dele.'; }
  else if (est === 'preso') { $('#morte h2').textContent = '🔗 VOCÊ FOI RENDIDO'; $('#morteTxt').textContent = `Algemado / no ombro do inimigo. Sem inimigo por perto, você foge em ${Math.max(0, eu.estT)} s`; $('#morteVolta').textContent = 'Seus amigos podem tirar as algemas segurando E perto de você.'; $('#morte small').textContent = `Se chegar na base deles, você vai para a cela por ${(J.sala && J.sala.cfg.prisao) || 5} minutos.`; }
  else if (est === 'cela') { $('#morte h2').textContent = '⛓️ PRESO NA CELA INIMIGA'; $('#morteTxt').textContent = `Falta ${mmss(Math.max(0, eu.estT))} para sair`; $('#morteVolta').textContent = 'Seus amigos podem invadir a base e abrir a grade (segurando E).'; $('#morte small').textContent = ''; }
  $('#cliqueJogar').style.display = !J.travado && !J.invAberto && !morto && !J.mapaAberto ? 'block' : 'none';
  if (J.placarAberto && pesado) desenharPlacar(me);
  J.vinheta = Math.max(0, J.vinheta - dt * 2.5);
  if (pesado || J.mapaAberto && (J._mapaT = !J._mapaT)) desenharMinimapa(info, me);
  if (J.invAberto && J.invSujo) renderInv();
};
function slotHtml(it, i, sel, extra = '') {
  if (!it) return `<div class="slot ${sel ? 'sel' : ''}" ${extra}><span class="n">${i < 6 && !extra.includes('data-c="cont"') ? i + 1 : ''}</span></div>`;
  const d = S.ITENS[it.id], dur = it.d != null ? `<div class="dur"><i style="width:${Math.round(it.d)}%"></i></div>` : '';
  const q = S.ARMAS[it.id] ? `<span class="q">${it.p}</span>` : it.q > 1 ? `<span class="q">${it.q}</span>` : '';
  const rr = J.rarItem(it), cor = rr >= 0 ? S.RARIDADES[rr].cor : '', nv = S.ARMADURA[it.id] || it.id === 'mochila' ? `<span class="nv">Nv${S.nivelEq(it)}</span>` : '';
  const est = cor ? `style="--rar:${cor}"` : '';
  return `<div class="slot ${sel ? 'sel' : ''} ${cor ? 'rar' : ''}" ${est} ${extra} data-id="${it.id}" data-r="${it.r || 0}"><span class="n">${i < 6 && !extra.includes('data-c="cont"') ? i + 1 : ''}</span><img src="${J.icone(it.id)}" alt="">${q}${nv}${dur}</div>`;
}
// cor de raridade: armas pela raridade; colete, capacete e mochila pelo nível (1 verde, 2 azul, 3 roxo)
J.rarItem = it => !it ? -1 : S.ARMAS[it.id] ? S.rarDe(it) : (S.ARMADURA[it.id] || it.id === 'mochila') ? S.nivelEq(it) : -1;
J.nomeItem = it => { const d = S.ITENS[it.id], r = J.rarItem(it); return S.ARMAS[it.id] ? `${d.nome} ${S.RARIDADES[r].nome.toLowerCase()}` : r > 0 ? `${d.nome} nível ${r}` : d.nome; };

// ---------------- minimapa e mapa grande ----------------
let fundoMapa = null;
function prerenderMapa() {
  const c = document.createElement('canvas'); c.width = S.W * 4; c.height = S.H * 4; const g = c.getContext('2d');
  const cores = ['#3d5a2e', '#33363b', '#7b5a3c', '#25417a', '#7a2d2d', '#8a7a4a', '#7d7b74', '#6f6e68', '#5c5245', '#4a4d55', '#6b5a40', '#2b6a8a', '#cdb98c', '#1d1e20'];
  for (let y = 0; y < S.H; y++) for (let x = 0; x < S.W; x++) {
    const i = y * S.W + x, s = J.base.solid[i];
    g.fillStyle = s === 1 || s === 5 ? '#d6d2c8' : s === 4 ? '#a89a7a' : cores[J.base.floor[i]] || '#333';
    g.fillRect(x * 4, y * 4, 4, 4);
  }
  fundoMapa = c;
}
function desenharMapaEm(cv, info, me, grande) {
  if (!J.base) return; if (!fundoMapa) prerenderMapa();
  const fundo = (window.W3 && W3.satelite) || fundoMapa;
  const g = cv.getContext('2d'), Wc = cv.width, Hc = cv.height, Sn = J.ultimo, meuTime = me[9];
  let esc2, ox, oy;
  if (grande) { esc2 = Math.min(Wc / S.MW, Hc / S.MH); ox = (Wc - S.MW * esc2) / 2; oy = (Hc - S.MH * esc2) / 2; }
  else { esc2 = 0.075; ox = Wc / 2 - J.meuPos.x * esc2; oy = Hc / 2 - J.meuPos.y * esc2; }
  const P = (x, y) => [ox + x * esc2, oy + y * esc2];
  g.clearRect(0, 0, Wc, Hc); g.save();
  g.fillStyle = '#1d2b1a'; g.fillRect(0, 0, Wc, Hc);
  g.imageSmoothingEnabled = true; g.drawImage(fundo, ox, oy, S.MW * esc2, S.MH * esc2);
  // construções dos jogadores
  for (const [i, b] of J.built) { const [x, y] = P((i % S.W) * 40, Math.floor(i / S.W) * 40); g.fillStyle = b.team === meuTime ? 'rgba(96,165,250,.95)' : 'rgba(251,146,60,.95)'; g.fillRect(x, y, 40 * esc2 + 0.5, 40 * esc2 + 0.5); }
  // territórios: anel com a cor do dono e o progresso de captura
  S.TERRITORIOS.forEach((t, k) => {
    const [x, y] = P(t.x, t.y), [d, prog, disp] = Sn.tr[k], r = t.r * esc2, cor = d === 0 ? '59,130,246' : d === 1 ? '239,68,68' : '255,255,255';
    g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = `rgba(${cor},.22)`; g.fill(); g.lineWidth = grande ? 3 : 2; g.strokeStyle = disp ? (Math.floor(performance.now() / 250) % 2 ? '#facc15' : `rgba(${cor},.9)`) : `rgba(${cor},.9)`; g.stroke();
    if (prog) { g.beginPath(); g.arc(x, y, r + (grande ? 4 : 2.5), -Math.PI / 2, -Math.PI / 2 + Math.abs(prog) * Math.PI * 2); g.strokeStyle = prog < 0 ? '#60a5fa' : '#f87171'; g.lineWidth = grande ? 4 : 2.5; g.stroke(); }
    alfinete(g, x, y, t.icone, grande ? 1.3 : 0.8, `rgb(${cor})`);
  });
  S.COFRES.forEach((c, t) => { const [x, y] = P(c.x, c.y); alfinete(g, x, y, '💰', grande ? 1.2 : 0.75, COR[t]); });
  if (Sn.F) { const [x, y] = P(Sn.F[0], Sn.F[1]); alfinete(g, x, y, '🚚', grande ? 1.3 : 0.9, '#f59e0b', true); }
  if (Sn.D) { const [x, y] = P(Sn.D[0], Sn.D[1]); alfinete(g, x, y, '📦', grande ? 1.3 : 0.9, '#38bdf8', true); }
  if (Sn.bk) { const [x, y] = P(S.BANCO.x, S.BANCO.y); alfinete(g, x, y, '🏦', grande ? 1.4 : 0.95, '#facc15', true); }
  // farm: lojas para assaltar, caixa lendária, carga, oficinas
  if (Sn.As) S.ASSALTOS.forEach((a, k) => { const st = Sn.As[k]; if (!st) return; const [x, y] = P(a.x, a.y); if (st[1]) alfinete(g, x, y, '🚨', grande ? 1.2 : 0.85, '#ef4444', Math.floor(performance.now() / 300) % 2 === 0); else if (st[0] && grande) alfinete(g, x, y, '🏪', 0.95, '#22c55e'); });
  if (Sn.Le) { const [x, y] = P(Sn.Le[0], Sn.Le[1]); alfinete(g, x, y, '⭐', grande ? 1.4 : 0.95, Sn.Le[2] ? '#ef4444' : '#f59e0b', true); }
  if (Sn.Cg) { const [x, y] = P(Sn.Cg[0], Sn.Cg[1]); alfinete(g, x, y, '📦', grande ? 1.3 : 0.9, Sn.Cg[2] ? '#a855f7' : '#d97706', true); }
  if (Sn.Of) S.OFICINAS.forEach((o, tm) => { if (!Sn.Of[tm][0] || (!grande && tm !== meuTime)) return; const [x, y] = P(o.x, o.y); alfinete(g, x, y, '🏭', grande ? 1 : 0.7, Sn.Of[tm][1] ? '#6b7280' : COR[tm]); });
  // carro sendo desmanchado (todo mundo vê, para o dono correr atrás)
  for (const v of info.carros || []) if (v.desm) { const [x, y] = P(v.x, v.y); alfinete(g, x, y, '🔧', grande ? 1.3 : 0.9, v.casa === meuTime ? '#ef4444' : '#f59e0b', true); }
  // cabeças a prêmio aparecem para todo mundo
  if (Sn.Sz) for (const [, x0, y0, tm, tp] of Sn.Sz) if (tm === meuTime) { const [x, y] = P(x0, y0); alfinete(g, x, y, tp ? '⚡' : '📡', grande ? 0.8 : 0.55, '#22c55e'); }
  J.alertasMapa = (J.alertasMapa || []).filter(a => performance.now() - a.t < 6000);
  for (const a of J.alertasMapa) { const [x, y] = P(a.x, a.y); alfinete(g, x, y, '🚨', grande ? 1.3 : 0.95, '#ef4444', Math.floor(performance.now() / 250) % 2 === 0); }
  if (Sn.Mk) for (const [, x0, y0, tm] of Sn.Mk) if (tm !== meuTime) { const [x, y] = P(x0, y0); alfinete(g, x, y, '👁', grande ? 1.1 : 0.8, '#f43f5e', true); }
  if (Sn.Rc) for (const [id, v] of Sn.Rc) { const q = (info.lista || []).find(o => o.id === id); if (!q || q.id === J.meuId) continue; const [x, y] = P(q.x, q.y); alfinete(g, x, y, '🎯', grande ? 1.2 : 0.85, '#dc2626', true); }
  // carros: só do seu time (ou vazios). carro inimigo no mapa revelava a posição do outro time
  for (const v of info.carros || []) {
    if (v.morto) continue;
    if (v.mot && v.team >= 0 && v.team !== meuTime && !v.desm) continue;
    const [x, y] = P(v.x, v.y), L = Math.max(7, 140 * esc2), Lg = Math.max(4, 62 * esc2);
    g.save(); g.translate(x, y); g.rotate(v.ang);
    g.fillStyle = v.mot ? (v.team === meuTime ? '#60a5fa' : '#e5e7eb') : '#d1d5db'; g.strokeStyle = 'rgba(0,0,0,.8)'; g.lineWidth = 1.2;
    rr(g, -L / 2, -Lg / 2, L, Lg, Lg * 0.35); g.fill(); g.stroke(); g.fillStyle = 'rgba(15,23,42,.8)'; g.fillRect(L * 0.08, -Lg * 0.32, L * 0.2, Lg * 0.64);
    g.restore();
  }
  // jogadores: só aliados (seta). ponto vermelho de inimigo saiu — revelava a posição do outro time
  for (const p of info.lista || []) {
    if (!p.vivo || p.carro && p.id !== J.meuId) continue;
    const aliado = p.team === meuTime, ouviu = !aliado && J.tiroMapa && performance.now() - (J.tiroMapa.get(p.id) || 0) < 3000;
    if (!aliado && !p.visto && !ouviu) continue;
    const [x, y] = P(p.x, p.y);
    if (p.id === J.meuId) continue;
    if (p.fl & 512) { alfinete(g, x, y, '⛓️', grande ? 1.2 : 0.8, COR[meuTime], true); continue; }
    if (p.fl & 128) { alfinete(g, x, y, '🩸', grande ? 1.2 : 0.8, '#ef4444', true); continue; }
    seta(g, x, y, p.ang, grande ? 1.4 : 1.0, J.corAliado(p.id, meuTime));
    if (grande) { g.font = '700 13px Segoe UI'; g.textAlign = 'center'; g.lineWidth = 3; g.strokeStyle = '#000'; const n = (J.nomes.get(p.id) || {}).nick || ''; g.strokeText(n, x, y - 14); g.fillStyle = '#fff'; g.fillText(n, x, y - 14); }
  }
  // você: cone de visão e seta grande
  const [mx, my] = P(J.meuPos.x, J.meuPos.y);
  const cone = g.createRadialGradient(mx, my, 0, mx, my, grande ? 70 : 46); cone.addColorStop(0, 'rgba(255,255,255,.35)'); cone.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = cone; g.beginPath(); g.moveTo(mx, my); g.arc(mx, my, grande ? 70 : 46, info.yaw - 0.55, info.yaw + 0.55); g.closePath(); g.fill();
  seta(g, mx, my, info.yaw, grande ? 1.8 : 1.3, J.corAliado(J.meuId, meuTime));
  g.restore();
  if (!grande) {
    // moldura com sombra interna, bússola e escala
    const vin = g.createRadialGradient(Wc / 2, Hc / 2, Hc * 0.35, Wc / 2, Hc / 2, Wc * 0.62); vin.addColorStop(0, 'rgba(0,0,0,0)'); vin.addColorStop(1, 'rgba(0,0,0,.45)'); g.fillStyle = vin; g.fillRect(0, 0, Wc, Hc);
    g.font = '900 13px Segoe UI'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(0,0,0,.55)'; g.beginPath(); g.arc(Wc / 2, 11, 9, 0, 7); g.fill(); g.fillStyle = '#facc15'; g.fillText('N', Wc / 2, 11.5);
    g.fillStyle = 'rgba(255,255,255,.75)'; g.fillRect(Wc - 52, Hc - 10, 40, 2); g.font = '700 10px Segoe UI'; g.fillText('16 m', Wc - 32, Hc - 18);
  }
}
function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function seta(g, x, y, ang, k, cor) {
  g.save(); g.translate(x, y); g.rotate(ang); g.scale(k, k);
  g.beginPath(); g.moveTo(9, 0); g.lineTo(-6, -6.5); g.lineTo(-2.5, 0); g.lineTo(-6, 6.5); g.closePath();
  g.fillStyle = cor; g.fill(); g.lineWidth = 1.6; g.strokeStyle = 'rgba(0,0,0,.85)'; g.stroke(); g.restore();
}
function alfinete(g, x, y, icone, k, cor, pulsa) {
  const r = 9 * k, puls = pulsa ? 1 + Math.sin(performance.now() / 180) * 0.12 : 1;
  g.save(); g.beginPath(); g.arc(x, y, r * puls, 0, 7); g.fillStyle = 'rgba(10,14,20,.78)'; g.fill(); g.lineWidth = 2 * k; g.strokeStyle = cor; g.stroke();
  g.font = `${Math.round(11 * k)}px Segoe UI`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(icone, x, y + 0.5); g.restore();
}
function desenharMinimapa(info, me) {
  desenharMapaEm($('#minimapa'), info, me, false);
  if (J.mapaAberto) desenharMapaEm($('#mapaCv'), info, me, true);
}
function desenharPlacar(me) {
  const lista = J.ultimo.P.map(p => ({ id: p[0], team: p[9], st: J.stats.get(p[0]) || [0, 0, 0, 0, 0, 0] }));
  const col = t => lista.filter(p => p.team === t).sort((a, b) => b.st[1] - a.st[1]).map(p => { const n = J.nomes.get(p.id) || {}; return `<tr style="${p.id === J.meuId ? 'background:rgba(250,204,21,.12)' : ''}"><td>${n.bot ? '🤖' : ''}${esc(n.nick || '?')}</td><td>${p.st[1]}</td><td>${p.st[2]}</td><td>${p.st[5] || 0}</td><td>${din(p.st[3])}</td><td>${din(p.st[4])}</td></tr>`; }).join('');
  const tab = t => `<div style="flex:1"><h3 style="color:${COR[t]};margin:0 0 6px">${ICT[t]} ${S.NOMES_TIMES[t]} · ${din(J.ultimo.cofre[t])}</h3><table><tr><th>Jogador</th><th>Abates</th><th>Mortes</th><th>Cabeça</th><th>Roubou</th><th>Depositou</th></tr>${col(t)}</table></div>`;
  $('#placar').innerHTML = `<div style="display:flex;gap:18px">${tab(0)}${tab(1)}</div><div class="sub" style="text-align:center;margin-top:10px">Mundo ${esc(J.sala ? J.sala.nome : '')} · código ${J.codigo} · meta ${din(J.ultimo.meta)}</div>`;
}

// ---------------- mochila, baú e loja ----------------
function abrirInv(porCont) {
  if (J.tela !== 'jogo') return;
  J.invAberto = true; J.manterInv = !porCont || J.invAberto && J.manterInv;
  $('#inventario').classList.add('on'); if (document.pointerLockElement) document.exitPointerLock();
  J.invSujo = true; renderInv();
}
function fecharInv() {
  if (!J.invAberto) return;
  J.invAberto = false; J.manterInv = false; $('#inventario').classList.remove('on'); $('#dica').style.display = 'none';
  if (J.cont) J.enviar({ t: 'fecharcont' }); J.cont = null;
  if (window.G3) G3.travar();
}
J.abrirInv = abrirInv; J.fecharInv = fecharInv;
J.alternarInv = () => { if (J.invAberto) { fecharInv(); som('mochilaFecha', 1); } else { abrirInv(false); J.manterInv = true; som('mochilaAbre', 1); } };
function renderInv() {
  J.invSujo = false;
  $('#gHot').innerHTML = J.inv.slice(0, S.HOTBAR).map((it, i) => slotHtml(it, i, i === J.sel, `data-c="inv" data-i="${i}"`)).join('');
  $('#gMoc').innerHTML = J.inv.slice(S.HOTBAR).map((it, k) => slotHtml(it, 99, false, `data-c="inv" data-i="${k + S.HOTBAR}"`)).join('');
  for (const k of ['colete', 'capacete', 'mochila']) {
    const e = J.eq[k], el = $(k === 'colete' ? '#eqColete' : k === 'capacete' ? '#eqCapacete' : '#eqMochila'); if (!el) continue;
    const nv = e ? S.nivelEq(e) : 0, max = e && S.ARMADURA[k] ? S.ARMADURA[k][nv].d : 100;
    el.style.borderColor = e ? S.RARIDADES[nv].cor : '';
    const efeito = !e ? '' : k === 'colete' ? ` · -${Math.round(S.ARMADURA.colete[nv].red * 100)}%` : k === 'capacete' ? ` · ${S.ARMADURA.capacete[nv].mult}x` : ' · +' + 4 * nv;
    el.innerHTML = e ? `<img src="${J.icone(k)}" data-id="${k}" data-r="${nv}"><div style="position:absolute;bottom:4px;font-size:11px">Nv${nv}${efeito}</div>` : `${k === 'colete' ? '🦺 Colete' : k === 'capacete' ? '⛑️ Capacete' : '🎒 Mochila'}<br>(vazio)`;
  }
  const c = J.cont;
  $('#colCont').style.display = c ? 'block' : 'none';
  $('#lojaLista').innerHTML = ''; $('#gCont').innerHTML = '';
  if (c && c.tipo === 'loja') {
    $('#tituloCont').textContent = '🛒 Loja da base'; $('#subCont').innerHTML = `Você tem <b style="color:var(--ouro)">${din(J.ultimo ? (J.ultimo.P.find(p => p[0] === J.meuId) || [])[10] || 0 : 0)}</b> na mão. O que comprar vai para a mochila.`;
    const nv = J.perfil ? J.perfil.nivel : 1;
    $('#lojaLista').innerHTML = S.LOJA.map(([id, q, preco, nivel, rn], k) => `<button class="itemLoja" data-k="${k}" ${nv < nivel ? 'disabled' : ''} style="--rar:${S.RARIDADES[rn || 0].cor}"><img src="${J.icone(id)}"><div><b>${S.ITENS[id].nome}${rn ? ' nível ' + rn : ''}${q > 1 ? ' x' + q : ''}</b><small>${nv < nivel ? `🔒 nível ${nivel}` : esc(S.ITENS[id].desc)}</small></div><span class="preco">${din(preco)}</span></button>`).join('');
    // melhorias da base (o time todo ganha; zera na próxima guerra)
    const mh = (J.eu && J.eu.melh) || {};
    $('#lojaLista').innerHTML += `<div class="sub" style="grid-column:1/-1;margin-top:10px;font-weight:800;color:#fde047">🏗️ MELHORIAS DA BASE (valem para o time todo)</div>` + Object.entries(S.MELHORIAS).map(([k, d]) => {
      const n = mh[k] || 0, max = n >= d.precos.length;
      return `<button class="itemLoja melh" data-m="${k}" ${max ? 'disabled' : ''} style="--rar:${S.RARIDADES[Math.min(4, n + 1)].cor}"><div style="font-size:30px;width:40px;text-align:center">${d.icone}</div><div><b>${d.nome} ${max ? '(máximo)' : 'nível ' + (n + 1)}</b><small>${max ? d.desc(n) : d.desc(n + 1)}${n ? ' · agora: nível ' + n : ''}</small></div><span class="preco">${max ? '✔' : din(d.precos[n])}</span></button>`;
    }).join('');
    for (const b of document.querySelectorAll('.itemLoja:not(.melh)')) b.onclick = () => { J.enviar({ t: 'comprar', k: +b.dataset.k }); som('moeda', 0.5); };
    for (const b of document.querySelectorAll('.itemLoja.melh')) b.onclick = () => { J.enviar({ t: 'melhoria', k: b.dataset.m }); som('moeda', 0.5); setTimeout(() => { J.invSujo = true; }, 400); };
  } else if (c) {
    $('#tituloCont').textContent = c.tipo === 'bau' ? `📦 Baú dos ${S.NOMES_TIMES[c.team]}` : `🎒 Bolsa de ${c.dono || '?'}`;
    $('#subCont').innerHTML = (c.tipo === 'bau' ? 'Fica salvo no mundo. Todo o seu time usa o mesmo baú.' : 'Pegue o que quiser (Shift+clique pega um item). A bolsa some depois de alguns minutos.') + (c.tipo === 'bolsa' ? ' <button id="btPegarTudo" class="prim" style="margin-left:8px;padding:4px 12px">PEGAR TUDO</button>' : '');
    const bt = $('#btPegarTudo'); if (bt) bt.onclick = () => { J.enviar({ t: 'pegarTudo' }); som('item', 0.7); };
    $('#gCont').innerHTML = c.itens.map((it, i) => slotHtml(it, 99, false, `data-c="cont" data-i="${i}"`)).join('');
  }
}
// arrastar e soltar
let arrasto = null;
const inv = $('#inventario');
inv.addEventListener('contextmenu', e => e.preventDefault());
inv.addEventListener('pointerdown', e => {
  const el = e.target.closest('.slot[data-c], .slotEq'); if (!el) { if (e.target === inv) fecharInv(); return; }
  if (el.classList.contains('slotEq')) { if (J.eq[el.dataset.eq]) arrasto = { de: { c: 'eq', slot: el.dataset.eq }, el, x0: e.clientX, y0: e.clientY }; return; }
  const c = el.dataset.c, i = +el.dataset.i, l = c === 'inv' ? J.inv : J.cont && J.cont.itens; if (!l || !l[i]) return;
  if (e.button === 2) {
    const it = l[i];
    if (c === 'inv' && S.ITENS[it.id].tipo === 'equip') J.enviar({ t: 'equipar', i });
    else J.enviar({ t: 'rapido', c, i });
    som('item', 0.6); return;
  }
  if (e.shiftKey) { J.enviar({ t: 'rapido', c, i }); som('item', 0.6); return; }
  arrasto = { de: { c, i }, el, x0: e.clientX, y0: e.clientY, metade: e.ctrlKey };
});
addEventListener('pointermove', e => {
  if (arrasto) {
    if (!arrasto.fant && Math.hypot(e.clientX - arrasto.x0, e.clientY - arrasto.y0) > 5) {
      const img = arrasto.el.querySelector('img'); arrasto.fant = document.createElement('img'); arrasto.fant.className = 'fantasma'; arrasto.fant.src = img ? img.src : ''; document.body.appendChild(arrasto.fant);
    }
    if (arrasto.fant) { arrasto.fant.style.left = (e.clientX - 28) + 'px'; arrasto.fant.style.top = (e.clientY - 28) + 'px'; }
    for (const x of document.querySelectorAll('.alvo')) x.classList.remove('alvo');
    const sob = document.elementFromPoint(e.clientX, e.clientY), al = sob && sob.closest('.slot[data-c], .slotEq, .largar'); if (al) al.classList.add('alvo');
  }
  const dica = $('#dica');
  if (J.invAberto && !arrasto) {
    const el = e.target.closest && e.target.closest('[data-id]');
    if (el) { const id = el.dataset.id, d = S.ITENS[id], r = +(el.dataset.r || 0), it = { id, r }, rr = J.rarItem(it), a = S.ARMAS[id] && S.statsArma(id, r);
      const cab = rr >= 0 ? `<b style="color:${S.RARIDADES[rr].cor}">${J.nomeItem(it)}</b>` : `<b>${d.nome}</b>`;
      dica.innerHTML = `${cab}${esc(d.desc)}${a ? `<br><span class="sub">Dano ${a.dmg.toFixed(0)}${a.balas > 1 ? ' x' + a.balas : ''} · pente ${a.pente} · alcance ${Math.round(a.alc * S.ESC)} m · ${a.rajada ? 'rajada de ' + a.rajada : a.auto ? 'automática' : (60 / a.cad).toFixed(0) + ' tiros/min'}<br>Munição: ${S.ITENS[a.mun].nome}</span>` : ''}`; dica.style.display = 'block'; dica.style.left = (e.clientX + 16) + 'px'; dica.style.top = (e.clientY + 16) + 'px'; }
    else dica.style.display = 'none';
  } else dica.style.display = 'none';
});
addEventListener('pointerup', e => {
  if (!arrasto) return;
  const a = arrasto; arrasto = null; if (a.fant) a.fant.remove();
  for (const x of document.querySelectorAll('.alvo')) x.classList.remove('alvo');
  // só clicou (não arrastou) num item da bolsa/baú: vai direto para a mochila
  if (!a.fant) { if (a.de.c === 'cont') { J.enviar({ t: 'rapido', c: 'cont', i: a.de.i }); som('item', 0.6); } return; }
  const sob = document.elementFromPoint(e.clientX, e.clientY), al = sob && sob.closest('.slot[data-c], .slotEq, .largar');
  if (!al) return;
  if (al.classList.contains('largar')) { if (a.de.c === 'inv') J.enviar({ t: 'largar', i: a.de.i }); return; }
  if (al.classList.contains('slotEq')) { if (a.de.c === 'inv') J.enviar({ t: 'equipar', i: a.de.i }); return; }
  const para = { c: al.dataset.c, i: +al.dataset.i };
  if (a.de.c === 'eq') { if (para.c === 'inv') J.enviar({ t: 'desequipar', slot: a.de.slot, i: para.i }); return; }
  let q; if (a.metade) { const l = a.de.c === 'inv' ? J.inv : J.cont.itens, it = l[a.de.i]; if (it && it.q > 1) q = Math.ceil(it.q / 2); }
  J.enviar({ t: 'mover', de: a.de, para, q }); som('item', 0.5);
});

// teclas de interface
addEventListener('keydown', e => {
  if (J.tela !== 'jogo') return;
  const k = J.nomeTecla(e), TK = a => J.cfg.teclas[a];
  if (k === 'tab' || k === TK('mochila')) { e.preventDefault(); if (!e.repeat) J.alternarInv(); return; }
  if (e.repeat) return;
  if (k === 'escape') { if (J.invAberto) fecharInv(); J.mapaAberto = false; $('#mapaGrande').classList.remove('on'); }
  if (k === 'i' && TK('mochila') === 'tab') J.alternarInv();
  if (k === TK('loja')) { if (J.cont && J.cont.tipo === 'loja') fecharInv(); else if (J.eu && J.eu.base) J.enviar({ t: 'loja' }); else aviso('A loja só abre dentro da sua base'); }
  if (k === TK('placar')) { J.placarAberto = true; $('#placar').classList.add('on'); }
  if (k === TK('mapa')) { J.mapaAberto = !J.mapaAberto; $('#mapaGrande').classList.toggle('on', J.mapaAberto); }
});
addEventListener('keyup', e => { if (J.nomeTecla(e) === J.cfg.teclas.placar) { J.placarAberto = false; $('#placar').classList.remove('on'); } });
