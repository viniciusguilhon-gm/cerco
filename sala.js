'use strict';
// CERCO: uma sala (mundo salvo) com toda a regra do jogo.
const S = require('./public/shared.js');
// física 3D (Rapier): ligada por padrão. Para voltar à antiga: variável CERCO_FISICA=antiga
const FIS = require('./public/fisica.js');
let RAPIER = null;
const fisicaPronta = process.env.CERCO_FISICA === 'antiga' ? Promise.resolve(null) : FIS.carregar().then(R => { RAPIER = R; if (!process.env.CERCO_QUIETO) console.log('  Física 3D (Rapier ' + R.version() + ') ligada.'); return R; }).catch(e => { console.log('  Rapier não carregou, usando a física antiga:', e.message); return null; });
const T = S.TILE, W = S.W, H = S.H, DT = S.DT, R = S.R;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const HIST = 48; // 48 passos = 1,6 s de histórico de posição por jogador (ping + folga da tela + voo da bala)
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
const NOMES_BOTS = ['Zeca', 'Jão', 'Biel', 'Duda', 'Kiko', 'Tonho', 'Lelê', 'Juca', 'Tatá', 'Nino', 'Bebeto', 'Quinho'];
const AGENDA = [['carro', 100, 240], ['drop', 200, 300], ['banco', 290, 360], ['lendaria', 150, 240], ['carga', 230, 300]]; // [evento, primeira vez, repete a cada] (s)

function novoMundo() {
  return { guerra: 1, cofre: [0, 0], terr: S.TERRITORIOS.map(() => ({ dono: -1, prog: 0 })), baus: [Array(S.BAU).fill(null), Array(S.BAU).fill(null)],
    melh: [{ oficina: 0, bau: 0, muro: 0, alarme: 0 }, { oficina: 0, bau: 0, muro: 0, alarme: 0 }],
    built: [], membros: {}, bots: [], tempo: 0, historico: [], criado: Date.now(), ultimo: Date.now() };
}

const FIXOS = ['C', 'As', 'Of', 'ce', 'meta', 'Rc', 'cofre', 'prox'];
class Sala {
  constructor(srv, codigo, dados) {
    this.srv = srv; this.codigo = codigo;
    this.nome = dados.nome; this.criador = dados.criador;
    this.cfg = Object.assign({ tam: 3, meta: 10000, tempo: 0, horario: 'ciclo', bots: true, prisao: 5, botNivel: 'normal' }, dados.cfg || {});
    this.mundo = Object.assign(novoMundo(), dados.mundo || {});
    if (this.mundo.mapaVer !== S.MAPA_VER) { this.mundo.built = []; this.mundo.mapaVer = S.MAPA_VER; }
    if (!this.mundo.melh) this.mundo.melh = [{ oficina: 0, bau: 0, muro: 0, alarme: 0 }, { oficina: 0, bau: 0, muro: 0, alarme: 0 }];
    for (const t of [0, 1]) this.ajustarBau(t);
    this.mapa = S.criarMapa(); this.mapa.tTeam = new Int8Array(W * H).fill(-1); this.mapa.prep = false;
    this.solidBase = this.mapa.solid.slice();
    this.tHP = new Float32Array(W * H); this.tMax = new Float32Array(W * H);
    this.spawns = S.SPAWNS(this.mapa);
    this.carregarConstrucoes();
    this.jogadores = new Map(); this.estado = 'lobby'; this.sujo = false;
    this.nextId = 1; this.fxs = []; this.tcs = [];
    for (const b of this.mundo.bots) this.novoJogador(b.nick, true, b.team, b.cls);
  }
  get vazia() { return ![...this.jogadores.values()].some(p => !p.bot); }
  humanos() { return [...this.jogadores.values()].filter(p => !p.bot); }
  // host = quem criou a sala; se ele não estiver na sala, o humano que entrou primeiro segura até ele voltar
  host() { const h = this.humanos(); return h.find(p => p.nick.toLowerCase() === String(this.criador).toLowerCase()) || h[0] || null; }
  ehHost(p) { return !!p && this.host() === p; }
  naPartida() { return [...this.jogadores.values()].filter(p => p.naPartida); }

  // ---------------- salvar ----------------
  carregarConstrucoes() {
    const m = this.mapa;
    m.solid.set(this.solidBase); m.tTeam.fill(-1); this.tHP.fill(0); this.tMax.fill(0);
    const ehPortao = new Set(); for (const tm of [0, 1]) for (const g of S.portoesDoTime(tm)) for (const i of g.tiles) ehPortao.add(i);
    for (const [i, s, team, hp, max] of this.mundo.built) { if (this.solidBase[i] || ehPortao.has(i)) continue; m.solid[i] = s; m.tTeam[i] = team; this.tHP[i] = hp; this.tMax[i] = max; }
  }
  paraSalvar() {
    const built = [];
    for (let i = 0; i < W * H; i++) if (this.mapa.solid[i] && !this.solidBase[i] && !(this.portaoDe && this.portaoDe[i] >= 0)) built.push([i, this.mapa.solid[i], this.mapa.tTeam[i], Math.round(this.tHP[i]), Math.round(this.tMax[i])]);
    this.mundo.built = built;
    for (const p of this.jogadores.values()) if (!p.bot) this.guardarMembro(p);
    this.mundo.bots = [...this.jogadores.values()].filter(p => p.bot).map(p => ({ nick: p.nick, team: p.team, cls: p.cls }));
    this.mundo.ultimo = Date.now();
    return { codigo: this.codigo, nome: this.nome, criador: this.criador, cfg: this.cfg, mundo: this.mundo };
  }
  guardarMembro(p) {
    const k = p.nick.toLowerCase(), m = this.mundo.membros[k] || (this.mundo.membros[k] = { nick: p.nick, abates: 0, mortes: 0, roubado: 0, depositado: 0 });
    m.team = p.team; m.cls = p.cls; m.nick = p.nick;
    if (p.naPartida && p.vivo) { m.inv = p.inv; m.eq = p.eq; m.cash = Math.floor(p.cash); }
  }

  // ---------------- jogadores ----------------
  contagem() { const c = [0, 0]; for (const p of this.jogadores.values()) c[p.team]++; return c; }
  novoJogador(nick, bot, team, cls) {
    const c = this.contagem();
    if (team == null) team = c[0] <= c[1] ? 0 : 1;
    const p = {
      id: this.nextId++, nick, bot, team, cls: cls || 'atirador', ws: null, prof: null, naPartida: false,
      x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, chao: true, est: 100, agach: false, ang: 0, pitch: 0,
      hp: 100, eq: { colete: null, capacete: null }, inv: S.novoInv(), sel: 0, vivo: false, renasceEm: 0, inp: {}, cash: 0,
      recarga: null, proxTiro: 0, curando: null, acao: null, abrindo: null, carro: 0, assento: -1, bloom: 0, ultimoDano: 0,
      stats: { abates: 0, mortes: 0, roubado: 0, depositado: 0, construido: 0, xp: 0, cabeca: 0 }, invSujo: true, rouboAcc: 0, atropelo: 0,
    };
    if (bot) { p.cls = cls || Object.keys(S.CLASSES)[Math.floor(Math.random() * 4)]; p.papel = ['ladrao', 'coletor', 'guarda', 'territorio'][Math.floor(Math.random() * 4)]; }
    this.jogadores.set(p.id, p);
    return p;
  }
  entrar(ws, prof, timePref) {
    const k = prof.nick.toLowerCase(), m = this.mundo.membros[k];
    let team = timePref === 0 || timePref === 1 ? timePref : m ? m.team : null;
    const c = this.contagem(), tam = this.cfg.tam;
    if (team != null && c[team] >= tam) { if (!this.tirarBot(team)) team = null; }
    if (team == null) { team = c[0] <= c[1] ? 0 : 1; if (this.contagem()[team] >= tam && !this.tirarBot(team)) { team = 1 - team; if (this.contagem()[team] >= tam && !this.tirarBot(team)) return null; } }
    const p = this.novoJogador(prof.nick, false, team, m && m.cls);
    p.ws = ws; p.prof = prof;
    if (!S.CLASSES[p.cls] || this.srv.nivel(p) < S.CLASSES[p.cls].nivel) p.cls = prof.cls && S.CLASSES[prof.cls] && this.srv.nivel(p) >= S.CLASSES[prof.cls].nivel ? prof.cls : 'atirador';
    if (!this.mundo.membros[k]) { this.mundo.membros[k] = { nick: prof.nick, abates: 0, mortes: 0, roubado: 0, depositado: 0, team, cls: p.cls }; }
    this.sujo = true;
    this.enviarSala();
    return p;
  }
  tirarBot(team) { for (const [id, q] of this.jogadores) if (q.bot && q.team === team) { this.removerDoJogo(q); this.jogadores.delete(id); return true; } return false; }
  sair(p) {
    if (this.fis) this.fis.tirarCorpo(p.id);
    if (p.carro) this.sairCarro(p, true);
    this.guardarMembro(p);
    this.fecharCont(p);
    this.jogadores.delete(p.id);
    this.sujo = true;
    if (this.vazia && this.estado === 'jogo') this.pausar();
    this.enviarSala();
  }
  pausar() {
    this.estado = 'lobby';
    for (const p of this.jogadores.values()) { this.removerDoJogo(p); p.naPartida = false; }
    this.carros = null;
    this.srv.salvarSala(this);
  }
  removerDoJogo(p) { if (p.carro && this.carros) this.sairCarro(p, true); }

  kitInicial(p) {
    p.eq = { colete: null, capacete: null, mochila: null }; p.inv = S.novoInv(p.eq);
    p.inv[0] = S.novaArma('pistola', 0);
    S.guardar(p.inv, 'leve', p.cls === 'atirador' ? 60 : 36);
    S.guardar(p.inv, 'bandagem', 2);
    S.guardar(p.inv, 'material', p.cls === 'engenheiro' ? 60 : 30); // dá para 2 barreiras logo de cara
    p.sel = 0; p.invSujo = true;
  }
  colocarNaPartida(p) {
    this.mandarTudo = true; // quem entra recebe os campos fixos no próximo pacote
    if (p.naPartida || this.estado !== 'jogo') return;
    p.naPartida = true;
    const m = this.mundo.membros[p.nick.toLowerCase()];
    if (!p.bot && m && m.inv) { p.inv = m.inv; p.eq = Object.assign({ colete: null, capacete: null, mochila: null }, m.eq || {}); this.ajustarInv(p); p.cash = m.cash || 0; p.sel = 0; p.invSujo = true; }
    else { this.kitInicial(p); p.cash = 100; }
    if (this.treino && !p.bot) this.kitTreino(p);
    if (p.bot) { const arma = ['smg', 'escopeta', 'rifle', 'smgTatica', 'revolver', 'pistolaAuto', 'fuzilTatico', 'escopetaAuto'][Math.floor(Math.random() * 8)]; if (Math.random() < 0.6) { p.inv[1] = S.novaArma(arma, S.sortearRaridade(0.2)); p.sel = 1; } }
    this.nascer(p);
    if (p.ws) p.ws.send(JSON.stringify({ t: 'inicio', id: p.id, built: this.listaConstrucoes(), chao: (this.chao || []).map(l => this.lootRede(l)), horario: this.horario(), fis: this.fis ? 1 : 0 }));
  }
  horario() { if (this.cfg.horario !== 'ciclo') return this.cfg.horario; return ['dia', 'tarde', 'noite'][Math.floor(Date.now() / 600000) % 3]; }
  nascer(p) {
    const l = this.spawns[p.team], s = l[Math.floor(Math.random() * l.length)];
    p.estado = ''; p.escoltadoPor = 0;
    Object.assign(p, { x: s.x, y: s.y, z: 0, vx: 0, vy: 0, vz: 0, chao: true, zf: null, est: 100, hp: 100, vivo: true, acao: null, recarga: null, curando: null, proxTiro: 0, path: null, bloom: 0 });
    p.ang = p.team === 0 ? 0 : Math.PI; p.pitch = 0;
    if (this.treino && !p.bot) this.kitTreino(p); // treino: volta sempre com tudo
    else if (!p.inv.some(s2 => s2 && S.ARMAS[s2.id])) this.kitInicial(p);
  }

  // modo treino: sem preparação, kit completo, munição infinita, renasce na hora, carro sem gasolina acabar,
  // bots viram bonecos de treino (não atiram) e a guerra não termina
  get treino() { return this.cfg.modo === 'treino'; }
  kitTreino(p) {
    p.eq = { colete: { d: S.ARMADURA.colete[3].d, r: 3 }, capacete: { d: S.ARMADURA.capacete[3].d, r: 3 }, mochila: { d: 0, r: 3 } };
    p.inv = S.novoInv(p.eq);
    let k = 0;
    for (const id of Object.keys(S.ARMAS)) { const a = S.novaArma(id, S.ARMAS[id].rarFixa != null ? S.ARMAS[id].rarFixa : 4); p.inv[k++] = a; }
    for (const [id, q] of [['granada', 4], ['fumaca', 4], ['c4', 3], ['kit', 3], ['bandagem', 8], ['adrenalina', 3], ['material', 300], ['reparo', 3], ['galao', 2], ['torreta', 1]]) S.guardar(p.inv, id, q);
    for (const id of new Set(Object.values(S.ARMAS).map(a => a.mun))) S.guardar(p.inv, id, S.ITENS[id].pilha);
    p.cash = 99999; p.sel = 0; p.invSujo = true;
  }
  // ---------------- sessão ----------------
  comecar() {
    if (this.estado !== 'lobby') return;
    this.estado = 'jogo'; this.t = 0;
    // cada partida nova começa com a mochila zerada (só quem cair e voltar na MESMA partida recupera o que tinha)
    for (const k in this.mundo.membros) { const mb = this.mundo.membros[k]; mb.inv = null; mb.eq = null; mb.cash = 0; }
    this.balas = []; this.granadas = []; this.fumacas = []; this.lendaria = null; this.carga = null; this.assaltos = S.ASSALTOS.map(() => ({ volta: 0, alarme: 0 })); this.sabotada = [0, 0]; this.alarmeBase = [-99, -99]; this.c4s = []; this.sacos = []; this.bolsas = []; this.torretas = []; this.nObj = 1;
    this.sortearCaixas(); this.sortearChao();
    this.iniciarPortoes(); this.sensores = [];
    this.carros = S.SPAWN_CARROS.map((s, i) => this.novoCarro(i + 1, s));
    this.forte = null; this.drop = null; this.banco = { ativo: false, prog: [0, 0], fim: 0 };
    // a agenda não é sempre igual: a 1ª vez de cada evento varia ±20% e cada repetição ±25%
    this.agenda = AGENDA.map(([k, a, r]) => ({ k, t: a * (0.8 + Math.random() * 0.4), r }));
    this.ultimoDrop = -1; this.ultimaAvenida = -1;
    this.proxRenda = 30; this.alertas = [-99, -99]; this.avisouPrep = false; this.celaAberta = [0, 0];
    for (const tm of [0, 1]) for (const i of S.CELAS[tm].grade) this.mapa.solid[i] = 8;
    if (this.fis) { try { this.fis.mundo.free(); } catch (e) { } this.fis = null; }
    if (RAPIER) { try { this.fis = FIS.criar(RAPIER, S, this.mapa); } catch (e) { console.log('Física 3D falhou nesta sala, usando a antiga:', e.message); this.fis = null; } }
    // completa os times com bots
    if (this.cfg.bots) for (const tm of [0, 1]) while (this.contagem()[tm] < this.cfg.tam) this.addBot(tm);
    for (const p of this.jogadores.values()) this.colocarNaPartida(p);
    if (this.treino) { this.t = S.PREP; this.avisouPrep = true; this.fx({ k: 'msg', txt: '🎯 MODO TREINO: todas as armas, munição infinita, renasce na hora. Bots são bonecos que não atiram.', big: 1 }); }
    else this.fx({ k: 'msg', txt: `🛠️ PREPARAÇÃO (${S.PREP} s): abra caixas, compre na loja (L) e fortifique a base (B)`, big: 1 });
    this.enviarSala();
  }
  // caixas em lugares sorteados pelo mapa todo (cidade, campo, morros), longe umas das outras.
  // Cada round sorteia de novo; caixa aberta volta depois em OUTRO lugar.
  lugarLivreCaixa(tx, ty) {
    const m = this.mapa, i = S.I(tx, ty);
    if (m.solid[i] || (m.andar && m.andar[i] === 2) || [3, 4, 5, 9, 11, 13].includes(m.floor[i]) || m.floor[i] === S.CHAO.AGUA) return false;
    const x = tx * T + 20, y = ty * T + 20;
    return !S.naBase(m, x, y, 0) && !S.naBase(m, x, y, 1);
  }
  // quadrados de dentro das casas (térreo e, nos sobrados, também o 2º andar)
  casasLivres() {
    if (this._casas) return this._casas; const m = this.mapa, l = [];
    for (let i = 0; i < m.solid.length; i++) if (m.floor[i] === S.CHAO.CASA && !m.solid[i] && !(m.andar && m.andar[i] === 2) && this.lugarLivreCaixa(i % W, (i / W) | 0)) l.push(i);
    return (this._casas = l);
  }
  // casa = true: a caixa vai para dentro de uma casa (às vezes no 2º andar do sobrado)
  novaPosCaixa(c, outras, casa) {
    c.z = 0;
    // equilíbrio: a caixa nasce no lado do mapa (oeste/leste) que tem menos caixas, longe de quem está vivo
    // (não brota na cara de ninguém) e longe de onde estava antes
    const ant = c.x != null ? { x: c.x, y: c.y } : null, meio = S.MW / 2;
    let oeste = 0, leste = 0; for (const o of outras) if (o !== c && !(o.volta > this.t)) { if (o.x < meio) oeste++; else leste++; }
    const lado = oeste === leste ? 0 : oeste < leste ? -1 : 1, vivos = this.naPartida().filter(q => q.vivo);
    const ok = (x, y, n) => {
      if (n < 250 && lado && (lado < 0 ? x >= meio : x < meio)) return false;
      if (n < 400 && vivos.some(q => (q.x - x) ** 2 + (q.y - y) ** 2 < 400 * 400)) return false;
      if (n < 500 && ant && (ant.x - x) ** 2 + (ant.y - y) ** 2 < 650 * 650) return false;
      return true;
    };
    if (casa) {
      const l = this.casasLivres(), m = this.mapa;
      for (let n = 0; n < 300 && l.length; n++) {
        const i = l[Math.floor(Math.random() * l.length)], x = (i % W) * T + 20, y = ((i / W) | 0) * T + 20, z = m.andar && m.andar[i] === 1 && Math.random() < 0.5 ? S.LAJE : 0;
        const minD = n < 200 ? 200 : 90; // ~6 m entre caixas da mesma casa
        if (!ok(x, y, n)) continue;
        if (outras.some(o => o !== c && (o.z || 0) === z && (o.x - x) ** 2 + (o.y - y) ** 2 < minD * minD)) continue;
        const tx = i % W, ty = (i / W) | 0;
        c.x = x; c.y = y; c.z = z; c.fora = tx < S.OX || tx >= S.OX + S.TW || ty < S.OY || ty >= S.OY + S.TH ? 1 : 0; return;
      }
    }
    for (let n = 0; n < 700; n++) {
      const tx = 3 + Math.floor(Math.random() * (W - 6)), ty = 3 + Math.floor(Math.random() * (H - 6));
      if (!this.lugarLivreCaixa(tx, ty)) continue;
      // bem espalhadas: 15 m de distância de qualquer outra caixa (se não couber, aceita 10 m, depois 6 m)
      const x = tx * T + 20, y = ty * T + 20, minD = n < 450 ? 500 : n < 620 ? 330 : 200;
      if (!ok(x, y, n)) continue;
      if (outras.some(o => o !== c && (o.x - x) ** 2 + (o.y - y) ** 2 < minD * minD)) continue;
      c.x = x; c.y = y; c.fora = tx < S.OX || tx >= S.OX + S.TW || ty < S.OY || ty >= S.OY + S.TH ? 1 : 0; return;
    }
  }
  sortearCaixas() {
    this.caixas = [];
    // 40% das caixas dentro das casas (loot de casa), o resto espalhado pelo mapa
    const N = Math.min(S.CAIXAS.length, S.N_CAIXAS), nCasa = Math.round(N * 0.4);
    for (let i = 0; i < N; i++) { const c = { id: i, x: S.CAIXAS[i].x, y: S.CAIXAS[i].y, fora: 0, volta: 0, z: 0 }; this.novaPosCaixa(c, this.caixas, i < nCasa); c.rar = Math.random() < S.CAIXA_LENDARIA ? 4 : 3; c.fora = c.rar === 4 ? 1 : 0; this.caixas.push(c); }
  }
  lootRede(l) { return [l.id, Math.round(l.x), Math.round(l.y), Math.round(l.z || 0), l.it.id, l.it.r || 0, l.it.q || 1]; }
  // lugar para um item de chão: metade dentro das casas (às vezes no 2º andar), o resto pelo mapa todo
  posLootChao(casa) {
    const m = this.mapa, L = S.LOOT_CHAO, perto = (x, y, z, d) => this.chao.some(o => (o.z || 0) === z && (o.x - x) ** 2 + (o.y - y) ** 2 < d * d);
    if (casa) {
      const l = this.casasLivres();
      for (let n = 0; n < 60 && l.length; n++) {
        const i = l[Math.floor(Math.random() * l.length)], z = m.andar && m.andar[i] === 1 && Math.random() < 0.45 ? S.LAJE : 0;
        const x = (i % W) * T + 8 + Math.random() * 24, y = ((i / W) | 0) * T + 8 + Math.random() * 24;
        if (!perto(x, y, z, L.dist * 0.6)) return { x, y, z };
      }
    }
    for (let n = 0; n < 200; n++) {
      const tx = 3 + Math.floor(Math.random() * (W - 6)), ty = 3 + Math.floor(Math.random() * (H - 6));
      if (!this.lugarLivreCaixa(tx, ty)) continue;
      const x = tx * T + 8 + Math.random() * 24, y = ty * T + 8 + Math.random() * 24;
      if (!perto(x, y, 0, L.dist)) return { x, y, z: 0 };
    }
    return null;
  }
  novoLootChao(casa) {
    const pos = this.posLootChao(casa); if (!pos) return null;
    const lado = Math.min(1, Math.abs(pos.x - S.MW / 2) / (S.MW * 0.5)), fora = (pos.x / T < S.OX || pos.x / T >= S.OX + S.TW) ? 0.2 : 0;
    const l = { id: this.nLoot = (this.nLoot || 0) + 1, x: pos.x, y: pos.y, z: pos.z, it: S.sortearLootChao(Math.min(1, lado * 0.4 + fora + (pos.z ? 0.2 : 0))) };
    this.chao.push(l); return l;
  }
  sortearChao() {
    this.chao = []; this.voltaChao = []; this.nLoot = 0;
    for (let k = 0; k < S.LOOT_CHAO.n; k++) this.novoLootChao(k < S.LOOT_CHAO.n * S.LOOT_CHAO.casa);
  }
  // F perto de um item do chão: pega (colete/capacete/mochila vestem sozinhos se forem melhores)
  pegarChao(p, m) {
    if (!p.vivo || p.estado || p.carro || !this.chao) return false;
    let alvo = null, bd = S.LOOT_CHAO.raio;
    for (const l of this.chao) { if (Math.abs((l.z || 0) - (p.z || 0)) > 60) continue; const d = dist(p, l); if (d < bd || (m && m.id === l.id && d < S.LOOT_CHAO.raio)) { if (m && m.id === l.id) { alvo = l; break; } bd = d; alvo = l; } }
    if (!alvo) return false;
    const it = alvo.it, d0 = S.ITENS[it.id];
    if (d0.tipo !== 'equip' || !this.autoEquipar(p, it.id, { r: it.r })) {
      const teste = p.inv.map(s => s && Object.assign({}, s)), extra = S.ARMAS[it.id] ? { r: it.r, p: it.p } : it.r ? { r: it.r } : null;
      if (S.guardar(teste, it.id, it.q, extra)) { this.aviso(p, '🎒 Mochila cheia'); return true; }
      this.receber(p, it.id, it.q, extra);
      this.aviso(p, `+ ${it.q > 1 ? it.q + ' ' : ''}${d0.nome}${S.ARMAS[it.id] ? ' ' + S.RARIDADES[it.r || 0].nome : it.r ? ' nível ' + it.r : ''}`);
    }
    this.chao.splice(this.chao.indexOf(alvo), 1); this.voltaChao.push(this.t + S.LOOT_CHAO.volta);
    this.fx({ k: 'lootRem', id: alvo.id, por: p.id });
    return true;
  }
  atualizarChao() {
    if (!this.voltaChao) return;
    for (let i = this.voltaChao.length - 1; i >= 0; i--) if (this.t >= this.voltaChao[i]) { this.voltaChao.splice(i, 1); const l = this.novoLootChao(Math.random() < S.LOOT_CHAO.casa); if (l) this.fx({ k: 'lootAdd', l: this.lootRede(l) }); }
  }
  addBot(team) {
    const usados = new Set([...this.jogadores.values()].map(q => q.nick));
    const nome = 'Bot ' + (NOMES_BOTS.find(n => !usados.has('Bot ' + n)) || this.nextId);
    const b = this.novoJogador(nome, true, team);
    if (this.estado === 'jogo') this.colocarNaPartida(b);
    return b;
  }
  novoCarro(id, s) {
    const d = S.CARROS[s.tipo];
    const gas = s.team >= 0 ? d.tanque : Math.round(d.tanque * (0.25 + Math.random() * 0.45));
    return { id, tipo: s.tipo, gas, tanque: d.tanque, avisoGas: gas / d.tanque, x: s.x, y: s.y, z: 0, vz: 0, chao: true, ang: s.ang, vx: 0, vy: 0, w: 0, vf: 0, hp: d.max, max: d.max, assentos: Array(d.assentos).fill(0), spawn: s, morto: false, renasce: 0, inp: {}, motTeam: -1, ultimoDono: 0 };
  }

  // ---------------- utilidades ----------------
  ajustarBau(t) { const tam = S.BAU + 10 * (this.mundo.melh[t].bau || 0), b = this.mundo.baus[t] || []; while (b.length < tam) b.push(null); while (b.length > tam && !b[b.length - 1]) b.pop(); this.mundo.baus[t] = b; }
  fx(o) { this.fxs.push(o); }
  aviso(p, txt) { if (p && !p.bot) this.fx({ k: 'msg', id: p.id, txt }); }
  xp(p, n) { if (p && !p.bot) { p.stats.xp += n; this.srv.xp(p, n); } }
  missao(p, id, n) { if (p && !p.bot) this.srv.missao(p, id, n); }
  alt(o) { return S.alturaEm(this.mapa, o.x, o.y); }
  visao(x0, y0, x1, y1, boom, z0, z1) { // boom: explosão (fumaça e árvore não seguram o estouro); z0/z1: altura absoluta (px)
    if (this.fis) { // física 3D: fumaça conferida à parte, o resto é um raio no mundo (laje, parede, morro, tronco)
      if (!boom && this.fumacas && this.fumacas.length) for (const f of this.fumacas) { const dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy || 1, k = Math.max(0, Math.min(1, ((f.x - x0) * dx + (f.y - y0) * dy) / L2)); if (Math.hypot(x0 + dx * k - f.x, y0 + dy * k - f.y) < S.FUMACA.raio * 0.8) return false; }
      return this.fis.visao(x0, y0, z0 != null ? z0 : S.alturaEm(this.mapa, x0, y0) + 50, x1, y1, z1 != null ? z1 : S.alturaEm(this.mapa, x1, y1) + 50, boom);
    }
    // morro no meio do caminho também tapa a visão
    const za = S.alturaEm(this.mapa, x0, y0) + 50, zb = S.alturaEm(this.mapa, x1, y1) + 50, nn = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 40);
    for (let i = 1; i < nn; i++) { const k = i / nn; if (S.alturaEm(this.mapa, x0 + (x1 - x0) * k, y0 + (y1 - y0) * k) > za + (zb - za) * k - 4) return false; }
    if (!boom && this.fumacas && this.fumacas.length) for (const f of this.fumacas) { const dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy || 1, k = Math.max(0, Math.min(1, ((f.x - x0) * dx + (f.y - y0) * dy) / L2)); if (Math.hypot(x0 + dx * k - f.x, y0 + dy * k - f.y) < S.FUMACA.raio * 0.8) return false; }
    const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / 16), sl = this.mapa.solid;
    for (let i = 1; i < n; i++) { const x = x0 + (x1 - x0) * i / n, y = y0 + (y1 - y0) * i / n, s = sl[S.I(Math.floor(x / T), Math.floor(y / T))]; if (s && s !== 4 && s !== 5 && s !== 7 && s !== 8 && !(boom && s === 6)) return false; }
    return true;
  }
  armaNaMao(p) { const s = p.inv[p.sel]; return s && S.ARMAS[s.id] ? s : null; }
  itemNaMao(p) { const s = p.inv[p.sel]; return s ? s.id : ''; }
  iniciarPortoes() {
    this.portoes = [...S.portoesDoTime(0), ...S.portoesDoTime(1)].map(g => Object.assign(g, { tranc: false, hp: 0, max: 0, prox: 0, quebradoAte: 0 }));
    this.portaoDe = new Int16Array(W * H).fill(-1);
    this.portoes.forEach((g, k) => { for (const i of g.tiles) { this.portaoDe[i] = k; if (this.mapa.solid[i] === 3) { this.mapa.solid[i] = 0; this.mapa.tTeam[i] = -1; this.tHP[i] = 0; this.tMax[i] = 0; if (this.fis) this.fis.mudou(i); } } });
  }
  alternarPortao(p, g) {
    const t = this.t;
    if (t < g.prox) { this.aviso(p, `⏳ Espere ${Math.ceil(g.prox - t)} s para mexer no ${g.nome} de novo`); return; }
    if (!g.tranc && t < g.quebradoAte) { this.aviso(p, `🔧 ${g.nome} foi arrombado: dá para trancar de novo em ${Math.ceil(g.quebradoAte - t)} s`); return; }
    if (!g.tranc) {
      for (const i of g.tiles) { const tx = i % W, ty = (i / W) | 0; for (const q of this.jogadores.values()) { if (!q.vivo || !q.naPartida) continue; const nx = Math.max(tx * T, Math.min(q.x, tx * T + T)), ny = Math.max(ty * T, Math.min(q.y, ty * T + T)); if ((q.x - nx) ** 2 + (q.y - ny) ** 2 < (R + 2) ** 2) { this.aviso(p, 'Tem gente no vão do portão'); return; } } }
      g.max = S.PORTAO.hp + S.PORTAO.hpPorMuro * (this.mundo.melh[g.team].muro || 0); g.hp = g.max; g.tranc = true;
      for (const i of g.tiles) { this.mapa.solid[i] = 3; this.mapa.tTeam[i] = g.team; this.tHP[i] = g.hp; this.tMax[i] = g.max; this.mudouTile(i); }
      this.fx({ k: 'msg', soTime: g.team, txt: `🔒 ${p.nick} trancou o ${g.nome} (${g.max} de vida)` }); this.fx({ k: 'portao', x: Math.round(g.x), y: Math.round(g.y), tr: 1 });
    } else {
      g.tranc = false;
      for (const i of g.tiles) { this.mapa.solid[i] = 0; this.mapa.tTeam[i] = -1; this.tHP[i] = 0; this.tMax[i] = 0; this.mudouTile(i); }
      this.fx({ k: 'msg', soTime: g.team, txt: `🔓 ${p.nick} abriu o ${g.nome}` }); this.fx({ k: 'portao', x: Math.round(g.x), y: Math.round(g.y), tr: 0 });
    }
    g.prox = t + S.PORTAO.cd;
  }
  // dano num portão trancado: todos os blocos dividem a mesma vida; o cadeado (bloco do meio) leva o dobro
  danoPortao(g, i, amt, donoId) {
    g.hp -= amt * (i === g.fraco ? S.PORTAO.fraco : 1);
    if (g.hp <= 0) {
      g.tranc = false; g.quebradoAte = this.t + S.PORTAO.voltaQuebrado; g.prox = 0;
      for (const j of g.tiles) { this.mapa.solid[j] = 0; this.mapa.tTeam[j] = -1; this.tHP[j] = 0; this.tMax[j] = 0; this.mudouTile(j); }
      this.fx({ k: 'quebra', x: Math.round(g.x), y: Math.round(g.y) });
      const a = this.jogadores.get(donoId);
      this.fx({ k: 'msg', soTime: g.team, txt: `💥 ARROMBARAM o ${g.nome}!`, alerta: 1, big: 1 });
      if (a) this.fx({ k: 'msg', soTime: a.team, txt: `💥 ${a.nick} arrombou o ${g.nome} dos ${S.NOMES_TIMES[g.team]}!` });
      return;
    }
    for (const j of g.tiles) { this.tHP[j] = g.hp; this.mudouTile(j); }
  }
  // ---------- sensores e armadilhas ----------
  instalar(p, s, tipo) {
    const C = tipo === 'sensor' ? S.SENSOR : S.ARMADILHA;
    const pertoPortao = this.portoes.some(g => g.team === p.team && dist(p, g) < 260);
    if (!this.dentroDaBase(p) && !pertoPortao) { this.aviso(p, '📡 Instale dentro da sua base ou nos acessos dela'); return; }
    if (this.sensores.filter(o => o.team === p.team && o.tipo === tipo).length >= C.max) { this.aviso(p, `Seu time já tem ${C.max} ${tipo === 'sensor' ? 'sensores' : 'armadilhas'}`); return; }
    const x = p.x + Math.cos(p.ang) * 30, y = p.y + Math.sin(p.ang) * 30;
    if (S.bloqueado(this.mapa, x, y, p.team, 0, 6)) { this.aviso(p, 'Não cabe aí'); return; }
    S.tirar(p.inv, s.id, 1); p.invSujo = true;
    this.sensores.push({ id: this.nObj++, x, y, team: p.team, tipo, hp: S.SENSOR.hp, prox: 0 });
    this.aviso(p, tipo === 'sensor' ? '📡 Sensor instalado: avisa quem passar correndo' : '⚡ Armadilha de choque instalada');
  }
  atualizarSensores() {
    const t = this.t, vivos = this.naPartida().filter(q => q.vivo && !q.estado && !q.carro);
    for (let k = this.sensores.length - 1; k >= 0; k--) {
      const s = this.sensores[k];
      for (const q of vivos) {
        if (q.team === s.team) continue;
        const d = dist(q, s);
        if (s.tipo === 'armadilha') {
          if (d < S.ARMADILHA.raio && (q.z || 0) < 10) {
            q.lentoAte = t + S.ARMADILHA.lento; q.marcadoAte = t + S.ARMADILHA.marca;
            this.sensores.splice(k, 1);
            this.fx({ k: 'choque', x: Math.round(s.x), y: Math.round(s.y) });
            this.aviso(q, '⚡ Você pisou numa armadilha: lento e marcado no mapa!');
            this.fx({ k: 'msg', soTime: s.team, txt: `⚡ A armadilha pegou ${q.nick}!`, alerta: 1 }); this.fx({ k: 'sensor', soTime: s.team, x: Math.round(s.x), y: Math.round(s.y) });
            break;
          }
        } else if (d < S.SENSOR.raio && Math.hypot(q.vx, q.vy) > S.SENSOR.velMin && t >= s.prox && this.visao(s.x, s.y, q.x, q.y)) {
          s.prox = t + S.SENSOR.aviso; q.marcadoAte = Math.max(q.marcadoAte || 0, t + S.SENSOR.marca);
          this.fx({ k: 'msg', soTime: s.team, txt: '📡 SENSOR: inimigo passando na base!', alerta: 1 }); this.fx({ k: 'sensor', soTime: s.team, x: Math.round(s.x), y: Math.round(s.y) });
        }
      }
    }
  }
  danoSensores(x, y, r, dmg, team) {
    for (let k = this.sensores.length - 1; k >= 0; k--) { const s = this.sensores[k]; if (s.team === team || dist(s, { x, y }) > r) continue; s.hp -= dmg; if (s.hp <= 0) { this.sensores.splice(k, 1); this.fx({ k: 'quebra', x: Math.round(s.x), y: Math.round(s.y) }); } }
  }
  dentroDaBase(p) { return S.naBase(this.mapa, p.x, p.y, p.team); }
  carro(id) { return this.carros && this.carros.find(c => c.id === id); }
  listaConstrucoes() { const l = []; for (let i = 0; i < W * H; i++) if (this.mapa.solid[i] && !this.solidBase[i]) l.push([i, this.mapa.solid[i], this.mapa.tTeam[i], Math.round(this.tHP[i]), Math.round(this.tMax[i])]); return l; }
  mudouTile(i) { if (this.fis) this.fis.mudou(i); this.tcs.push([i, this.mapa.solid[i], this.mapa.tTeam[i], Math.round(this.tHP[i]), Math.round(this.tMax[i])]); this.sujo = true; }

  // ---------------- combate ----------------
  recarregar(p) {
    const s = this.armaNaMao(p); if (!s || p.recarga) return;
    const a = S.statsArma(s.id, s.r); if (s.p >= S.penteDe(a, p.cls)) return;
    if (!p.bot && S.contar(p.inv, a.mun) <= 0) { this.aviso(p, `Sem ${S.ITENS[a.mun].nome.toLowerCase()}! Abra caixas ou compre na loja`); return; }
    p.recarga = { fim: this.t + a.rec, slot: p.sel, dur: a.rec }; p.curando = null;
  }
  terminarRecarga(p) {
    const s = p.inv[p.recarga.slot]; p.recarga = null;
    if (!s || !S.ARMAS[s.id]) return;
    const a = S.statsArma(s.id, s.r), pente = S.penteDe(a, p.cls), need = pente - s.p;
    if (p.bot) { s.p = pente; return; }
    const tem = S.contar(p.inv, a.mun), v = Math.min(need, tem);
    S.tirar(p.inv, a.mun, v); s.p += v; p.invSujo = true;
  }
  livre(p) { return p.vivo && !p.estado; }
  atirar(p) {
    if (p.estado || p.naAgua) return;
    const s = this.armaNaMao(p); if (!s) return;
    if (p.carro && p.assento === 0) return;
    if (p.recarga || this.t < p.proxTiro || p.curando) return;
    if (s.p <= 0) { this.recarregar(p); return; }
    const a = S.statsArma(s.id, s.r);
    p.proxTiro = this.t + a.cad;
    if (a.rajada) p.rajada = { rest: a.rajada - 1, prox: this.t + a.intervalo, slot: p.sel };
    this.disparo(p, s, a);
  }
  // um tiro (a rajada do fuzil tático chama de novo sozinha)
  disparo(p, s, a) {
    if (!this.treino) s.p--; p.invSujo = true; // treino: o pente nunca acaba
    const dmg = a.dmg * (p.cls === 'atirador' ? 1.12 : 1);
    const ez = this.alt(p) + p.z + S.alturaOlho(p.agach, !!p.carro);
    const vel = Math.hypot(p.vx, p.vy);
    // precisão: andar abre pouco a mira, pular um pouco mais; o primeiro tiro depois de uma pausa sai bem preciso
    let disp = S.dispersao(a, p, this.t); // regras de precisão no shared.js (luneta parada = exata)
    void vel;
    if (p.bot) disp += 0.03;
    p.rajN = this.t - (p.ultTiroT || -9) < S.RAJADA.janela ? (p.rajN || 0) + 1 : 1;
    if (p.rajN > S.RAJADA.livres) p.bloom = Math.min(S.RAJADA.bloomMax, p.bloom + a.coice * 0.18 * Math.min(2, (p.rajN - S.RAJADA.livres) / 2));
    p.ultTiroT = this.t;
// quantos passos voltar no tempo: o que você vê está atrasado pela ida+volta do ping (o retrato veio e o
    // tiro foi) + ~70 ms de suavização da tela. Limite de 0,33 s para não premiar quem tem internet muito ruim.
    const rtt = p.ws && p.ws.rtt ? p.ws.rtt : 0, folga = p.folga != null ? p.folga : 100, atraso = p.bot ? 0 : Math.max(0, Math.min(HIST - 3, Math.round((rtt + folga) / (DT * 1000))));
    for (let i = 0; i < a.balas; i++) {
      const yaw = p.ang + gauss() * disp, pt = p.pitch + gauss() * disp * 0.7;
      const cp = Math.cos(pt);
      this.balas.push({ x: p.x + Math.cos(yaw) * 16, y: p.y + Math.sin(yaw) * 16, z: ez, vx: cp * Math.cos(yaw) * a.vel, vy: cp * Math.sin(yaw) * a.vel, vz: Math.sin(pt) * a.vel, dono: p.id, team: p.team, dmg, arma: s.id, rest: a.alc, alc0: a.alc, carro: p.carro, vidro: -1, atraso, nt: this.nTicks || 0, lag: !p.bot, rh: (R + (a.cat === 'sniper' ? S.MARGEM_HIT.sniper : S.MARGEM_HIT.padrao)) ** 2 }); // rh: raio de acerto
    }
    this.fx(Object.assign({ k: 'tiro', id: p.id, x: Math.round(p.x), y: Math.round(p.y), z: Math.round(ez), a: +p.ang.toFixed(3), p: +p.pitch.toFixed(3), w: s.id }, S.silenciado(p.cls, s.id) ? { sil: 1 } : {}));
    if (s.p === 0) this.recarregar(p);
  }
  dano(q, amt, atkId, arma, cabeca) {
    if (!q.vivo || q.estado === 'cela') return;
    if (q.ctlTorreta && amt > 0) { this.sairTorreta(q, '🚨 Seu corpo foi atingido! O controle da torreta caiu.'); this.fx({ k: 'operador', id: q.id }); }
    let segurou = 0, quebrou = 0;
    if (q.estado === 'caido') { // já no chão: o tiro finaliza
      q.sangue -= amt; this.fx({ k: 'hit', x: Math.round(q.x), y: Math.round(q.y), z: Math.round(q.z + 10), d: Math.round(amt), by: atkId, alvo: q.id });
      if (q.sangue <= 0) this.matar(q, this.jogadores.get(atkId) || this.jogadores.get(q.derrubadoPor), arma === 'boom' ? 'boom' : 'finalizou', false);
      return;
    }
    const atk = this.jogadores.get(atkId);
    if (cabeca) {
        let mult = (S.ARMAS[arma] && S.ARMAS[arma].hs) || 2;
        // capacete só diminui o multiplicador do tiro de arma na cabeça (sniper continua doendo mais)
        if (q.eq.capacete && S.ARMAS[arma]) { const m0 = mult, mc = S.ARMADURA.capacete[S.nivelEq(q.eq.capacete)].mult; mult = Math.min(mult, mult > 2 ? mc + 0.4 : mc); segurou = amt * (m0 - mult); }
        amt *= mult;
      } else if (q.eq.colete && S.ARMAS[arma]) {
        // colete: tira uma porcentagem do dano de bala no corpo (explosão e queda passam inteiras)
        const red = S.ARMADURA.colete[S.nivelEq(q.eq.colete)].red; segurou = amt * red; amt *= 1 - red;
      q.invSujo = true;
    }
    q.hp -= amt; q.ultimoDano = this.t; q.curando = null;
    if (atk && atk !== q && atk.team !== q.team) (q.danoDe || (q.danoDe = new Map())).set(atk.id, this.t); // para contar assistência
    if (atk && atk.cls === 'hacker' && atk.team !== q.team) q.marcadoAte = Math.max(q.marcadoAte || 0, this.t + 10); // Railtú Hacker
    this.fx({ k: 'hit', x: Math.round(q.x), y: Math.round(q.y), z: Math.round(this.alt(q) + q.z + (cabeca ? 54 : 36)), d: Math.round(amt), by: atkId, alvo: q.id, hs: cabeca ? 1 : 0, ab: Math.round(segurou), qb: quebrou, ax: atk ? Math.round(atk.x) : Math.round(q.x), ay: atk ? Math.round(atk.y) : Math.round(q.y) });
    if (cabeca && atk) { atk.stats.cabeca++; this.missao(atk, 'cabeca', 1); }
    if (q.hp <= 0) { if (!q.carro && !q.estado && arma !== 'queda') this.derrubar(q, atk, arma, cabeca); else this.matar(q, atk, arma, cabeca); }
  }
  // ---------- derrubado, rendido, escoltado, cela ----------
  derrubar(q, atk, arma, cabeca) {
    if (q.carro) this.sairCarro(q, true);
    Object.assign(q, { estado: 'caido', hp: 0, sangue: 60, fimSangue: this.t + 25, derrubadoPor: atk ? atk.id : 0, acao: null, recarga: null, curando: null, escoltadoPor: 0 });
    this.fecharCont(q);
    if (atk && atk.team !== q.team) this.xp(atk, 10);
    this.fx({ k: 'caiu', a: atk ? atk.nick : '', b: q.nick, w: arma, ta: atk ? atk.team : -1, tb: q.team, ida: atk ? atk.id : 0, idb: q.id, hs: cabeca ? 1 : 0, x: Math.round(q.x), y: Math.round(q.y) });
  }
  levantar(q, p) {
    Object.assign(q, { estado: '', hp: 30, sangue: 0, escoltadoPor: 0 });
    this.xp(p, 25); this.missao(p, 'resgatar', 1); if (this.srv.contarLevantar) this.srv.contarLevantar(p);
    this.aviso(q, `💪 ${p.nick} te levantou!`); this.aviso(p, `Você levantou ${q.nick}`);
    this.fx({ k: 'levantou', x: Math.round(q.x), y: Math.round(q.y) });
  }
  // render: pega metade da mochila e do dinheiro e algema
  render(q, p) {
    const levou = [];
    let alterna = 0;
    q.inv.forEach((s, i) => {
      if (!s) return;
      const pil = S.ITENS[s.id].pilha;
      if (pil > 1 && s.q > 1) { const v = Math.floor(s.q / 2); s.q -= v; levou.push(Object.assign({}, s, { q: v })); }
      else if (alterna++ % 2 === 0) { levou.push(s); q.inv[i] = null; }
    });
    if (q.eq.colete) { levou.push({ id: 'colete', q: 1, d: Math.round(q.eq.colete.d), r: S.nivelEq(q.eq.colete) }); q.eq.colete = null; }
    for (const it of levou) { const extra = Object.assign({}, it); delete extra.id; delete extra.q; this.receber(p, it.id, it.q, extra); }
    const din = Math.floor(q.cash / 2); q.cash -= din; p.cash += din;
    this.pagarRecompensa(q, p);
    q.invSujo = true; p.invSujo = true;
    Object.assign(q, { estado: 'preso', hp: 35, captorTeam: p.team, escoltadoPor: p.id, semGuarda: 0, fimPreso: this.t + 150 });
    this.xp(p, 30); this.missao(p, 'render', 1);
    this.aviso(p, `🔗 Você rendeu ${q.nick} e pegou metade da mochila${din ? ' e $' + din : ''}. Carregue até a cela da sua base (E baixa do ombro, F põe no carro)`);
    this.aviso(q, `🔗 ${p.nick} te rendeu e levou metade da sua mochila. Se ficar sem inimigo perto por 12 s, você foge`);
    this.fx({ k: 'rendeu', a: p.nick, b: q.nick, ta: p.team, tb: q.team, ida: p.id, idb: q.id, x: Math.round(q.x), y: Math.round(q.y) });
  }
  soltar(q, motivo) {
    if (q.carro) this.sairCarro(q, true);
    Object.assign(q, { estado: '', escoltadoPor: 0, captorTeam: -1 });
    this.aviso(q, motivo || '🔓 Você está livre! Volte para a sua base');
  }
  prender(q) {
    const cela = S.CELAS[q.captorTeam];
    if (q.carro) this.sairCarro(q, true);
    // o cofre de quem foi preso paga o time que prendeu (1x1: 25% e volta na hora para a base; outros modos: 15% e cela)
    const x1 = this.cfg.tam === 1, capt = q.captorTeam, multa = Math.floor(this.mundo.cofre[q.team] * (x1 ? 0.25 : 0.15));
    this.mundo.cofre[q.team] -= multa; this.mundo.cofre[capt] += multa; this.sujo = true;
    for (const p of this.naPartida()) if (p.team === capt && p.vivo && dist(p, q) < 500) { this.xp(p, 60); this.missao(p, 'prender', 1); }
    if (x1) {
      this.nascer(q); q.captorTeam = -1;
      this.aviso(q, `⛓️ Você foi preso e voltou para a base. Seu cofre perdeu $${multa} (25%)`);
      this.fx({ k: 'msg', txt: `⛓️ ${q.nick} foi preso! Os ${S.NOMES_TIMES[capt]} levaram $${multa} (25% do cofre)`, big: 1 });
      this.checarMeta(); return;
    }
    const pos = cela.dentro[Math.floor(Math.random() * cela.dentro.length)];
    Object.assign(q, { estado: 'cela', x: pos.x, y: pos.y, vx: 0, vy: 0, fimCela: this.t + (this.cfg.prisao || 5) * 60, escoltadoPor: 0, celaTeam: q.captorTeam });
    this.fx({ k: 'msg', txt: `⛓️ ${q.nick} foi preso na cela dos ${S.NOMES_TIMES[q.captorTeam]} por ${this.cfg.prisao || 5} min (+$${multa}: 15% do cofre inimigo)`, big: 1 });
    this.fx({ k: 'msg', soTime: q.team, txt: `🚨 ${q.nick} está preso na base inimiga! Invadam e abram a grade (segure E) para soltar`, alerta: 1, big: 1 });
    this.checarMeta();
  }
  abrirCela(team, p) {
    this.celaAberta[team] = this.t + 10;
    for (const i of S.CELAS[team].grade) { this.mapa.solid[i] = 0; if (this.fis) this.fis.mudou(i); }
    let n = 0;
    for (const q of this.naPartida()) if (q.estado === 'cela' && q.celaTeam === team) { this.soltar(q, `🔓 ${p.nick} abriu a grade! Fuja da base inimiga!`); n++; }
    if (n) { this.xp(p, 50 * n); this.missao(p, 'resgatar', n); }
    this.fx({ k: 'msg', txt: `🔓 A cela dos ${S.NOMES_TIMES[team]} foi aberta! ${n} preso(s) fugindo`, big: 1, alerta: 1 });
    this.fx({ k: 'grade', x: S.CELAS[team].porta.x, y: S.CELAS[team].porta.y });
  }
  atualizarPresos() {
    const t = this.t;
    for (const t2 of [0, 1]) if (this.celaAberta[t2] && t >= this.celaAberta[t2]) { this.celaAberta[t2] = 0; for (const i of S.CELAS[t2].grade) { this.mapa.solid[i] = 8; if (this.fis) this.fis.mudou(i); } }
    for (const q of this.naPartida()) {
      if (!q.vivo || !q.estado) continue;
      if (q.estado === 'caido') { if (t >= q.fimSangue) this.matar(q, this.jogadores.get(q.derrubadoPor), 'sangrou', false); continue; }
      if (q.estado === 'cela') {
        const c = S.CELAS[q.celaTeam], d = c.dentro.reduce((a, b) => dist(a, q) < dist(b, q) ? a : b);
        if (dist(q, d) > 40) { q.x = d.x; q.y = d.y; }
        if (t >= q.fimCela) { q.estado = ''; this.nascer(q); this.aviso(q, '⏰ Você cumpriu a pena e voltou para a base'); }
        continue;
      }
      // preso: segue quem escolta, foge se ninguém vigiar
      const guarda = this.naPartida().some(o => o.vivo && !o.estado && o.team === q.captorTeam && dist(o, q) < 360);
      q.semGuarda = guarda ? 0 : q.semGuarda + DT;
      if (q.semGuarda >= 12 || t >= q.fimPreso) { this.soltar(q, '🏃 Você fugiu! Ninguém estava vigiando'); this.fx({ k: 'msg', soTime: q.captorTeam, txt: `🏃 ${q.nick} fugiu!` }); continue; }
      const esc = q.escoltadoPor && this.jogadores.get(q.escoltadoPor);
      if (esc && (!esc.vivo || esc.estado)) q.escoltadoPor = 0;
      if (esc && esc.carro && !q.carro) { const c = this.carro(esc.carro), k = c && c.assentos.findIndex((a, i) => i > 0 && !a); if (k > 0) { c.assentos[k] = q.id; q.carro = c.id; q.assento = k; } }
      if (esc && !esc.carro && q.carro) this.sairCarro(q, true);
      if (esc && !q.carro) {
        // cola no escolta (cliente põe no ombro); sem “andar atrás” arrastando o corpo
        const bx = esc.x - Math.cos(esc.ang) * 6, by = esc.y - Math.sin(esc.ang) * 6, dx = bx - q.x, dy = by - q.y, dd = Math.hypot(dx, dy);
        q.ang = esc.ang; q.vx = 0; q.vy = 0; q.vz = 0; q.chao = true; q.z = 0;
        if (dd > 8) { if (dd > 280) { q.x = bx; q.y = by; } else S.moverCirculo(this.mapa, q, dx, dy, q.team, 0); }
        else { q.x = bx; q.y = by; }
      }
      if (S.naBase(this.mapa, q.x, q.y, q.captorTeam)) this.prender(q);
    }
  }
  matar(p, atk, arma, cabeca) {
    if (p.carro) this.sairCarro(p, true);
    p.estado = ''; p.escoltadoPor = 0;
      const danoDe = p.danoDe; p.danoDe = null;
    p.vivo = false; p.hp = 0; p.vx = 0; p.vy = 0; p.vz = 0; p.chao = true; p.renasceEm = this.t + (this.treino ? 1.5 : 4); // renascer mais rápido (era 6 s)
    p.stats.mortes++; p.acao = null; p.recarga = null; p.curando = null; p.inp = Object.assign({}, p.inp, { mx: 0, my: 0, f: false, pula: false, corre: false });
    this.fecharCont(p);
    // tudo o que ele carregava cai numa bolsa
    const itens = p.inv.filter(Boolean);
    for (const k of ['colete', 'capacete', 'mochila']) if (p.eq[k]) itens.push({ id: k, q: 1, d: Math.round(p.eq[k].d || 0), r: S.nivelEq(p.eq[k]) });
    // bot: antes a bolsa era sorteada (e só metade das vezes), mesmo que ele tivesse comprado um fuzil.
    // Agora ele larga o que tem de verdade (arma, colete) + a munição dela e um pouco de cura
    if (p.bot) {
      const arma = itens.find(x => S.ARMAS[x.id] && x.id !== 'pistola');
      if (arma && S.ARMAS[arma.id].mun) itens.push({ id: S.ARMAS[arma.id].mun, q: { cartucho: 12, mun_sniper: 8, mun_mg: 60 }[S.ARMAS[arma.id].mun] || 30 });
      if (Math.random() < 0.5) itens.push({ id: 'bandagem', q: 2 });
    }
    if (itens.length) this.criarBolsa(p.x, p.y, itens, p.nick, p.z || 0);
    p.eq = { colete: null, capacete: null, mochila: null }; p.inv = S.novoInv(p.eq); p.invSujo = true; p.adren = 0;
    const drop = Math.floor(p.cash * 0.7);
    if (drop > 0) this.sacos.push({ id: this.nObj++, x: p.x, y: p.y, v: drop });
    p.cash = 0;
    if (p.prof) this.srv.contarMorte(p);
    const mb = this.mundo.membros[p.nick.toLowerCase()]; if (mb) mb.mortes++;
    if (atk && atk !== p && atk.team !== p.team) {
      atk.stats.abates++; this.xp(atk, cabeca ? 35 : 25);
      if (atk.prof) this.srv.contarAbate(atk);
      // assistência: quem do time do matador deu dano nos últimos 15 s
      if (danoDe && this.srv.contarAssist) for (const [id, t] of danoDe) { const o = this.jogadores.get(id); if (o && o !== atk && o.prof && o.team === atk.team && this.t - t < 15) this.srv.contarAssist(o); }
      const ma = this.mundo.membros[atk.nick.toLowerCase()]; if (ma) ma.abates++;
      this.missao(atk, 'abates', 1); if (S.ARMAS[arma] && S.ARMAS[arma].cat === 'doze') this.missao(atk, 'escopeta', 1); if (arma === 'carro') this.missao(atk, 'atropelo', 1);
      this.pagarRecompensa(p, atk);
      // sequência de abates: a partir de 3 seguidos a cabeça vale dinheiro e aparece no mapa
      atk.seq = (atk.seq || 0) + 1;
      if (atk.seq >= 3) { atk.recompensa = Math.min(1000, 250 * (atk.seq - 2)); this.fx({ k: 'msg', txt: `🎯 ${atk.nick} (${S.NOMES_TIMES[atk.team]}) está com a cabeça a prêmio: $${atk.recompensa}! Aparece no mapa de todo mundo`, big: 1 }); }
    }
    p.seq = 0; p.recompensa = 0; p.carga = false;
    this.fx({ k: 'kill', a: atk ? atk.nick : '', b: p.nick, w: arma, ta: atk ? atk.team : -1, tb: p.team, ida: atk ? atk.id : 0, idb: p.id, hs: cabeca ? 1 : 0, x: Math.round(p.x), y: Math.round(p.y) });
  }
  pagarRecompensa(q, p) {
    if (!q.recompensa || !p || p.team === q.team) return;
    p.cash += q.recompensa; this.xp(p, 40);
    this.fx({ k: 'msg', txt: `🎯 ${p.nick} pegou a recompensa de $${q.recompensa} pela cabeça de ${q.nick}!`, big: 1 });
    q.recompensa = 0; q.seq = 0;
  }
  criarBolsa(x, y, itens, dono, z = 0) { this.bolsas.push({ id: this.nObj++, x, y, z, itens: itens.concat(Array(Math.max(0, 24 - itens.length)).fill(null)).slice(0, Math.max(24, itens.length)), fim: this.t + 240, dono }); }
  danoTile(i, amt, team, donoId, pos) {
    const m = this.mapa; if (m.tTeam[i] === team) return;
    const gi = this.portaoDe ? this.portaoDe[i] : -1; if (gi >= 0 && m.solid[i] === 3) { this.danoPortao(this.portoes[gi], i, amt, donoId); return; }
    this.tHP[i] -= amt;
    // número de dano para quem atirou (pos = ponto exato do impacto da bala; explosão = meio do quadrado)
    if (donoId) { const x = pos ? pos.x : (i % W) * T + 20, y = pos ? pos.y : Math.floor(i / W) * T + 20; this.fx({ k: 'dobj', by: donoId, d: Math.round(amt), x: Math.round(x), y: Math.round(y), z: Math.round(pos ? pos.z : S.alturaEm(m, x, y) + 50) }); }
    if (this.tHP[i] <= 0) {
      m.solid[i] = 0; m.tTeam[i] = -1; this.tHP[i] = 0; this.tMax[i] = 0;
      this.mudouTile(i);
      this.fx({ k: 'quebra', x: (i % W) * T + 20, y: Math.floor(i / W) * T + 20 });
      this.missao(this.jogadores.get(donoId), 'c4', 1);
    } else this.mudouTile(i);
  }
  danoCarro(c, amt, donoId, team) {
    if (c.morto) return;
    if (team != null && c.motTeam === team && c.assentos.some(Boolean)) return; // não fere o carro do próprio time com gente dentro
    c.hp -= amt; if (donoId) c.ultimoDono = donoId;
    if (donoId) this.fx({ k: 'dobj', by: donoId, d: Math.round(amt), x: Math.round(c.x), y: Math.round(c.y), z: Math.round(S.alturaEm(this.mapa, c.x, c.y) + (c.z || 0) + 45) });
    for (const id of c.assentos) { const q = id && this.jogadores.get(id); if (q && team != null && q.team !== team) this.dano(q, amt * 0.25, donoId, 'carro', false); }
    if (c.hp <= 0) this.explodirCarro(c);
  }
  explodirCarro(c) {
    c.morto = true; c.hp = 0; c.renasce = this.t + (this.treino ? 5 : 45);
    const mot = this.jogadores.get(c.ultimoDono);
    for (const id of c.assentos) { const q = id && this.jogadores.get(id); if (q) { this.sairCarro(q, true); this.dano(q, 90, c.ultimoDono, 'carro', false); } }
    this.explosao(c.x, c.y, 160, 70, 150, mot ? mot.team : -1, c.ultimoDono, true);
    c.vx = c.vy = c.w = 0;
  }
  danoForte(amt, donoId) {
    const c = this.forte; if (!c) return;
    c.hp -= amt; c.dmg[donoId] = (c.dmg[donoId] || 0) + amt;
    if (donoId) this.fx({ k: 'dobj', by: donoId, d: Math.round(amt), x: Math.round(c.x), y: Math.round(c.y), z: Math.round(S.alturaEm(this.mapa, c.x, c.y) + 70) });
    this.missao(this.jogadores.get(donoId), 'carroforte', amt);
    if (c.hp <= 0) {
      // 5 a 8 sacos de valores diferentes, espalhados sem padrão (total ~$1300-1900)
      const nS = 5 + Math.floor(Math.random() * 4), pesos = Array.from({ length: nS }, () => 0.6 + Math.random()), tot = pesos.reduce((a, b) => a + b, 0);
      for (let i = 0; i < nS; i++) { const a = i / nS * Math.PI * 2 + (Math.random() - 0.5) * 0.8, r = 35 + Math.random() * 45; this.sacos.push({ id: this.nObj++, x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r * 0.75, v: Math.max(80, Math.round(c.grana * pesos[i] / tot / 10) * 10) }); }
      this.fx({ k: 'boom', x: Math.round(c.x), y: Math.round(c.y), grande: 1 });
      this.fx({ k: 'msg', txt: '💥 CARRO-FORTE EXPLODIDO! Corra pegar os sacos de dinheiro', big: 1 });
      for (const [id, d] of Object.entries(c.dmg)) { const p = this.jogadores.get(+id); if (p && d >= 150) this.xp(p, 30); }
      this.forte = null;
    }
  }
  explosao(x, y, raio, dmgJog, dmgTile, team, donoId, grande, ez) { // ez: altura do estouro acima do chão (sobrado: a laje separa os andares)
    this.fx({ k: 'boom', x: Math.round(x), y: Math.round(y), grande: grande ? 1 : 0 });
    const m = this.mapa;
    const tx0 = Math.floor((x - raio) / T), tx1 = Math.floor((x + raio) / T), ty0 = Math.floor((y - raio) / T), ty1 = Math.floor((y + raio) / T);
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
      if (tx < 1 || ty < 1 || tx >= W - 1 || ty >= H - 1) continue;
      const i = S.I(tx, ty);
      if (m.solid[i] && !this.solidBase[i] && Math.hypot(tx * T + 20 - x, ty * T + 20 - y) < raio) this.danoTile(i, dmgTile, team, donoId);
    }
    for (const p of this.jogadores.values()) {
      if (!p.vivo || !p.naPartida || p.carro) continue;
      if (p.team === team && p.id !== donoId) continue;
      const d = dist(p, { x, y }); if (d >= raio || !this.visao(x, y, p.x, p.y, true, this.alt({ x, y }) + 30, this.alt(p) + p.z + 30)) continue;
      if (ez != null && this.mapa.andar) { const ai = this.mapa.andar[S.I(Math.floor(p.x / T), Math.floor(p.y / T))]; if ((ai === 1 || ai === 2 || ai === 3) && (p.z >= S.LAJE - 16) !== (ez >= S.LAJE - 16)) continue; }
      this.dano(p, dmgJog * (1 - d / raio * 0.6) * (p.id === donoId ? 0.5 : 1), donoId, 'boom', false);
      const k = (1 - d / raio) * 300; p.vx += (p.x - x) / (d || 1) * k; p.vy += (p.y - y) / (d || 1) * k; p.vz = Math.max(p.vz, k * 0.25); p.chao = false;
    }
    for (const c of this.carros) if (!c.morto && dist(c, { x, y }) < raio + 40) this.danoCarro(c, dmgJog * 3, donoId, team);
    for (const tt of [...this.torretas]) { const d = dist(tt, { x, y }); if (tt.team !== team && d < raio + S.TORRETA.corpo) this.danoTorreta(tt, dmgJog * 1.6 * (1 - Math.min(1, d / (raio + S.TORRETA.corpo)) * 0.6), donoId); }
    if (this.sensores) this.danoSensores(x, y, raio, dmgJog * 2, team);
    if (this.forte && dist(this.forte, { x, y }) < raio + 50) this.danoForte(dmgJog * 3.5, donoId);
  }
  atualizarBalas() {
    const m = this.mapa;
    for (let i = this.balas.length - 1; i >= 0; i--) {
      const b = this.balas[i], passo = Math.hypot(b.vx, b.vy, b.vz) * DT, n = Math.ceil(passo / 12);
      let morta = false;
      // física 3D: um raio pelo caminho deste passo acha a 1ª coisa do cenário (chão, parede, laje, degrau,
      // tronco, saco, porta). Jogadores, carros e carro-forte seguem conferidos a cada 12 px (com o atraso).
      let dCen = Infinity, tCen = -1;
      if (this.fis) { const h = this.fis.raio(b.x, b.y, b.z, b.vx, b.vy, b.vz, Math.min(passo, Math.max(0, b.rest))); if (h) { dCen = h.d; tCen = h.tile; } }
      let andou = 0;
      for (let s = 0; s < n && !morta; s++) {
        const zAnt = b.z - S.alturaEm(this.mapa, b.x, b.y);
        if (this.fis && andou + passo / n >= dCen) { // chegou no cenário: para no ponto exato do impacto
          const k = (dCen - andou) / passo; b.x += b.vx * DT * k; b.y += b.vy * DT * k; b.z += b.vz * DT * k;
          const st = tCen >= 0 ? m.solid[tCen] : 0;
          if (tCen >= 0 && (st === 2 || st === 3 || st === 4) && !this.solidBase[tCen]) this.danoTile(tCen, b.dmg * (b.arma === 'escopeta' ? 0.6 : 1), b.team, b.dono, b);
          this.fx({ k: 'faisca', x: Math.round(b.x), y: Math.round(b.y), z: Math.round(b.z) });
          morta = true; break;
        }
        andou += passo / n;
        b.x += b.vx * DT / n; b.y += b.vy * DT / n; b.z += b.vz * DT / n; b.rest -= passo / n;
        if (b.rest <= 0 || b.x < 0 || b.y < 0 || b.x >= S.MW || b.y >= S.MH) { morta = true; break; }
        const hc = S.alturaEm(this.mapa, b.x, b.y), bz = b.z - hc;
        if (this.fis) { // vidro só se a janela estiver fechada (aberta = vão livre pra atirar)
          const ti = S.I(Math.floor(b.x / T), Math.floor(b.y / T));
          if (m.solid[ti] === 5 && b.vidro !== ti && !S.janelaAberta(ti)) {
            const zj = (m.andar && m.andar[ti] === 4 && bz >= S.LAJE) ? bz - S.LAJE : bz;
            if (zj >= S.JANELA[0] && zj <= S.JANELA[1]) { b.vidro = ti; this.fx({ k: 'vidro', x: Math.round(b.x), y: Math.round(b.y), z: Math.round(b.z) }); }
          }
        } else {
        if (bz < 0) { this.fx({ k: 'faisca', x: Math.round(b.x), y: Math.round(b.y), z: Math.round(hc) }); morta = true; break; }
        const ti = S.I(Math.floor(b.x / T), Math.floor(b.y / T)), st = m.solid[ti], an = m.andar ? m.andar[ti] : 0;
        // laje do 2º andar: bala não atravessa o piso de cima (nem de baixo para cima)
        if ((an === 1 || an === 3 || an === 6) && (zAnt - S.LAJE) * (bz - S.LAJE) <= 0) { this.fx({ k: 'faisca', x: Math.round(b.x), y: Math.round(b.y), z: Math.round(b.z) }); morta = true; break; }
        const alto = an === 4 ? 2 : 1; // parede de sobrado vai até o 2º andar
        if (st && bz < 150 * alto) {
          let bate = false;
          if (st === 7 || st === 8) bate = false;
          else if (st === 6) { const cx = (ti % W) * T + T / 2, cy = Math.floor(ti / W) * T + T / 2; bate = bz < S.ALT[6] && (b.x - cx) ** 2 + (b.y - cy) ** 2 < (S.TRONCO + 2) ** 2; } // só o tronco segura bala (a copa é folha)
          else if (st === 1) bate = bz < S.ALT[1] * alto || this.solidBase[ti] && ((ti % W) === 0 || (ti % W) === W - 1 || ti < W || ti >= W * (H - 1));
          else if (st === 2 || st === 3) bate = bz < S.ALT[2];
          else if (st === 4) bate = bz < S.ALT[4];
          else if (st === 5) { const zj = alto === 2 && bz >= S.LAJE ? bz - S.LAJE : bz; bate = (zj < S.JANELA[0] || zj > S.JANELA[1]) && bz < S.ALT[5] * alto; if (!bate && b.vidro !== ti && !S.janelaAberta(ti)) { b.vidro = ti; this.fx({ k: 'vidro', x: Math.round(b.x), y: Math.round(b.y), z: Math.round(b.z) }); } }
          if (bate) {
            if ((st === 2 || st === 3 || st === 4) && !this.solidBase[ti]) this.danoTile(ti, b.dmg * (b.arma === 'escopeta' ? 0.6 : 1), b.team, b.dono);
            this.fx({ k: 'faisca', x: Math.round(b.x), y: Math.round(b.y), z: Math.round(b.z) });
            morta = true; break;
          }
        }
        } // fim da física antiga das balas
        for (const q of this.jogadores.values()) {
          if (!q.vivo || !q.naPartida || q.team === b.team || q.carro) continue;
          // compensação de atraso: quem atira vê o alvo um pouco no passado (internet + suavização da tela).
          // A bala acerta se pegar o alvo onde ele está AGORA ou onde ele estava na tela de quem atirou.
          let qx = q.x, qy = q.y, qz = this.alt(q) + q.z, ok = (qx - b.x) ** 2 + (qy - b.y) ** 2 <= (b.rh || (R + 3) ** 2);
          // confere o passo estimado e os vizinhos (±33 ms): a estimativa do ping nunca é exata
          // a bala é lenta (~100 m/s): enquanto voa, o alvo correndo já saiu do lugar. Conta o alvo onde ele estava na tela
          // de quem atirou NO CLIQUE (ping + folga + tempo de voo), como jogo de tiro. Bots ficam só com a posição atual.
          const volta = b.lag ? b.atraso + ((this.nTicks || 0) - (b.nt || 0)) : 0;
          if (!ok && b.lag && q.hist && volta < HIST - 3) for (let dk = -2; dk <= 2 && !ok; dk++) { const k = ((q.histI - volta + dk) % HIST + HIST) % HIST; qx = q.hist[k * 3]; qy = q.hist[k * 3 + 1]; qz = q.hist[k * 3 + 2]; ok = qx !== 0 && (qx - b.x) ** 2 + (qy - b.y) ** 2 <= (b.rh || (R + 3) ** 2); }
          if (!ok) continue;
          const zz = b.z - qz, alt = S.alturaCorpo(q.agach);
          if (zz < -2 || zz > alt + 4) continue;
          const fd = S.calcularDanoPorDistancia(b.arma, ((b.alc0 || b.rest) - b.rest) * S.ESC);
          if (fd > 0) this.dano(q, b.dmg * fd, b.dono, b.arma, zz > alt - 11); morta = true; break;
        }
        if (morta) break;
        if (this.torretas.length) for (const tt of this.torretas) {
          if (tt.team === b.team || (tt.x - b.x) ** 2 + (tt.y - b.y) ** 2 > S.TORRETA.corpo ** 2) continue;
          const zz = b.z - (S.alturaEm(m, tt.x, tt.y) + tt.z); if (zz < -2 || zz > S.TORRETA.cano + 10) continue;
          this.danoTorreta(tt, b.dmg, b.dono); this.fx({ k: 'faisca', x: Math.round(b.x), y: Math.round(b.y), z: Math.round(b.z) }); morta = true; break;
        }
        if (morta) break;
        for (const c of this.carros) {
          if (c.morto || c.id === b.carro || bz > 52) continue;
          const dx = b.x - c.x, dy = b.y - c.y, ca = Math.cos(c.ang), sa = Math.sin(c.ang);
          if (Math.abs(dx * ca + dy * sa) < 72 && Math.abs(-dx * sa + dy * ca) < 33) { this.danoCarro(c, b.dmg, b.dono, b.team); this.fx({ k: 'faisca', x: Math.round(b.x), y: Math.round(b.y), z: Math.round(b.z) }); morta = true; break; }
        }
        if (morta) break;
        const f = this.forte;
        if (f && b.z < 85 && Math.abs(b.x - f.x) < 66 && Math.abs(b.y - f.y) < 30) { this.danoForte(b.dmg, b.dono); this.fx({ k: 'faisca', x: Math.round(b.x), y: Math.round(b.y), z: Math.round(b.z) }); morta = true; }
      }
      if (morta) this.balas.splice(i, 1);
    }
  }
  // ---------------- torreta controlada remotamente ----------------
  montarTorreta(p) {
    const TT = S.TORRETA, t = this.t;
    if (p.carro || p.naAgua || p.estado) return;
    if (!p.chao) { this.aviso(p, 'Fique no chão para montar a torreta'); return; }
    if (this.torretas.filter(o => o.dono === p.id).length >= TT.porJogador) { this.aviso(p, '🛰️ Você já tem uma torreta montada'); return; }
    if (this.torretas.filter(o => o.team === p.team).length >= TT.porTime) { this.aviso(p, `🛰️ Seu time já tem ${TT.porTime} torretas montadas`); return; }
    const x = p.x + Math.cos(p.ang) * TT.colocar, y = p.y + Math.sin(p.ang) * TT.colocar;
    const motivo = S.lugarTorreta(this.mapa, x, y); if (motivo) { this.aviso(p, '🛰️ ' + motivo); return; }
    if (this.naPartida().some(q => q.vivo && Math.hypot(q.x - x, q.y - y) < R + TT.corpo)) { this.aviso(p, '🛰️ Tem alguém no lugar'); return; }
    if (this.torretas.some(o => Math.hypot(o.x - x, o.y - y) < TT.corpo * 2.5)) { this.aviso(p, '🛰️ Muito perto de outra torreta'); return; }
    // no chão firme na mesma altura do jogador (térreo ou 2º andar do sobrado)
    const z = S.pisoEm(this.mapa, x, y, p.z), dz = Math.abs(S.alturaEm(this.mapa, x, y) + z - (this.alt(p) + p.z));
    if (dz > 24) { this.aviso(p, '🛰️ Chão desnivelado demais aí'); return; }
    if (!this.visao(p.x, p.y, x, y, true, this.alt(p) + p.z + 30, S.alturaEm(this.mapa, x, y) + z + 30)) { this.aviso(p, '🛰️ Tem parede no caminho'); return; }
    if (S.tirar(p.inv, 'torreta', 1) !== 0) return;
    p.invSujo = true;
    this.torretas.push({ id: this.nObj++, x, y, z, team: p.team, dono: p.id, hp: TT.hpMax, mun: TT.municao, fim: t + TT.duracao, yaw: p.ang, base: p.ang, pitch: 0, ctl: 0, alvo: 0, travaIni: 0, prox: 0, mYaw: p.ang, mPitch: 0 });
    this.fx({ k: 'torretaMonta', x: Math.round(x), y: Math.round(y), z: Math.round(z) });
    this.aviso(p, '🛰️ Torreta montada! Vigia 110° à frente sozinha. Aperte T para controlar pelo tablet.');
  }
  alternarTorreta(p) {
    if (p.ctlTorreta) { this.sairTorreta(p, '📟 Saiu do controle da torreta'); return; }
    const tt = this.torretas.find(o => o.dono === p.id);
    if (!tt) { this.aviso(p, '📟 Você não tem torreta montada'); return; }
    if (!p.vivo || p.estado || p.carro) { this.aviso(p, '📟 Agora não dá para usar o tablet'); return; }
    p.ctlTorreta = tt.id; tt.ctl = p.id; tt.mYaw = tt.yaw; tt.mPitch = tt.pitch; tt.alvo = 0;
    p.acao = null; p.recarga = null; p.curando = null; p.rajada = null; p.inp = { mx: 0, my: 0 }; this.fecharCont(p);
    this.aviso(p, '📟 Controlando a torreta. Seu corpo fica parado e exposto! T sai.');
    this.fx({ k: 'tablet', id: p.id });
  }
  sairTorreta(p, motivo) {
    const tt = this.torretas.find(o => o.id === p.ctlTorreta);
    if (tt) tt.ctl = 0;
    p.ctlTorreta = 0; p.inp = { mx: 0, my: 0 };
    if (motivo) this.aviso(p, motivo);
  }
  danoTorreta(tt, amt, donoId) {
    tt.hp -= amt;
    if (tt.hp <= 0) this.removerTorreta(tt, 'destruida', this.jogadores.get(donoId));
  }
  removerTorreta(tt, motivo, por) {
    const i = this.torretas.indexOf(tt); if (i < 0) return;
    this.torretas.splice(i, 1);
    const op = tt.ctl && this.jogadores.get(tt.ctl), dono = this.jogadores.get(tt.dono);
    if (op) this.sairTorreta(op, '');
    const txt = motivo === 'destruida' ? `💥 Sua torreta foi destruída${por ? ' por ' + por.nick : ''}!` : motivo === 'municao' ? '🛰️ Sua torreta ficou sem munição' : '🛰️ O tempo da sua torreta acabou';
    if (dono) this.aviso(dono, txt);
    if (por && por.team !== tt.team) this.xp(por, 25);
    this.fx({ k: 'torretaFim', x: Math.round(tt.x), y: Math.round(tt.y), z: Math.round(S.alturaEm(this.mapa, tt.x, tt.y) + tt.z + S.TORRETA.cano), boom: motivo === 'destruida' ? 1 : 0 });
  }
  // um tiro da torreta (modo auto ou manual)
  tiroTorreta(tt, modo) {
    const TT = S.TORRETA, cfg = TT[modo], z0 = S.alturaEm(this.mapa, tt.x, tt.y) + tt.z + TT.cano;
    tt.mun--; tt.prox = this.t + 1 / cfg.cadencia;
    const yaw = tt.yaw + gauss() * cfg.disp, pt = tt.pitch + gauss() * cfg.disp * 0.7, cp = Math.cos(pt);
    const ox = tt.x + Math.cos(tt.yaw) * 24, oy = tt.y + Math.sin(tt.yaw) * 24;
    this.balas.push({ x: ox, y: oy, z: z0, vx: cp * Math.cos(yaw) * TT.vel, vy: cp * Math.sin(yaw) * TT.vel, vz: Math.sin(pt) * TT.vel, dono: tt.dono, team: tt.team, dmg: cfg.dano, arma: 'torreta', rest: cfg.alcance, carro: 0, vidro: -1, atraso: 0, nt: this.nTicks || 0, lag: true, rh: (R + 6) ** 2 });
    this.fx({ k: 'tiroT', id: tt.id, x: Math.round(ox), y: Math.round(oy), z: Math.round(z0), a: +tt.yaw.toFixed(3), p: +tt.pitch.toFixed(3), m: modo === 'manual' ? 1 : 0 });
  }
  atualizarTorretas() {
    const t = this.t, TT = S.TORRETA, A = TT.auto;
    for (const tt of [...this.torretas]) {
      if (tt.hp <= 0) { this.removerTorreta(tt, 'destruida'); continue; }
      if (t >= tt.fim) { this.removerTorreta(tt, 'tempo'); continue; }
      if (tt.mun <= 0) { this.removerTorreta(tt, 'municao'); continue; }
      const giraPara = (alvoYaw, vel) => { let d = alvoYaw - tt.yaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; const pass = vel * DT; tt.yaw += Math.max(-pass, Math.min(pass, d)); return Math.abs(d); };
      const op = tt.ctl && this.jogadores.get(tt.ctl);
      if (op && op.ctlTorreta === tt.id) {
        // MANUAL: o operador gira 360° e atira (o servidor valida munição e cadência)
        tt.alvo = 0; tt.yaw = tt.mYaw; tt.pitch = tt.mPitch;
        if (op.inp.f && t >= tt.prox) this.tiroTorreta(tt, 'manual');
        continue;
      }
      tt.ctl = 0;
      // AUTOMÁTICO: só o cone da frente; fumaça e parede escondem o alvo; trava 0,6 s antes de atirar
      const z0 = S.alturaEm(this.mapa, tt.x, tt.y) + tt.z + TT.cano;
      let alvo = null, bd = A.alcance;
      for (const q of this.naPartida()) {
        if (!q.vivo || q.team === tt.team || q.estado === 'cela' || q.estado === 'preso') continue;
        const d = dist(tt, q); if (d >= bd) continue;
        let da = Math.atan2(q.y - tt.y, q.x - tt.x) - tt.base; while (da > Math.PI) da -= Math.PI * 2; while (da < -Math.PI) da += Math.PI * 2;
        if (Math.abs(da) > A.cone / 2) continue;
        if (!this.visao(tt.x, tt.y, q.x, q.y, false, z0, this.alt(q) + q.z + 40)) continue;
        bd = d; alvo = q;
      }
      if (!alvo) {
        tt.alvo = 0;
        // varredura lenta de um lado para o outro do cone
        giraPara(tt.base + Math.sin(t * A.varre + tt.id) * A.cone / 2 * 0.9, A.giro * 0.4); tt.pitch *= 0.9;
        continue;
      }
      if (tt.alvo !== alvo.id) { tt.alvo = alvo.id; tt.travaIni = t; this.fx({ k: 'trava', id: tt.id, x: Math.round(tt.x), y: Math.round(tt.y), alvo: alvo.id }); }
      const falta = giraPara(Math.atan2(alvo.y - tt.y, alvo.x - tt.x), A.giro);
      tt.pitch = Math.atan2(this.alt(alvo) + alvo.z + (alvo.agach ? 28 : 36) - z0, Math.max(1, bd));
      if (t - tt.travaIni >= A.travar && falta < 0.12 && t >= tt.prox) this.tiroTorreta(tt, 'auto');
    }
  }
  atualizarGranadas() {
    const m = this.mapa;
    for (let i = this.granadas.length - 1; i >= 0; i--) {
      const g = this.granadas[i];
      const ev = S.passoGranada(m, g, DT); // a mesma conta do arco da tela
      if (ev && !g.c4) this.fx({ k: 'quique', x: Math.round(g.x), y: Math.round(g.y), s: ev === 'parede' ? 1 : 0 });
      if (g.c4 && g.preso) { this.granadas.splice(i, 1); this.c4s.push({ x: g.x, y: g.y, team: g.team, dono: g.dono, fim: this.t + 4 }); this.fx({ k: 'quique', x: Math.round(g.x), y: Math.round(g.y), s: 1 }); continue; }
      if (this.t >= g.fim && g.c4) { this.granadas.splice(i, 1); this.explosao(g.x, g.y, 140, 125, 900, g.team, g.dono, false); continue; }
      if (this.t >= g.fim && g.fumaca) { this.granadas.splice(i, 1); this.fumacas.push({ x: g.x, y: g.y, fim: this.t + S.FUMACA.tempo }); this.fx({ k: 'fumaca', x: Math.round(g.x), y: Math.round(g.y) }); continue; }
      if (this.t >= g.fim) { this.granadas.splice(i, 1); this.explosao(g.x, g.y, S.GRANADA.raio, S.GRANADA.dano, 260, g.team, g.dono, false, g.z - S.alturaEm(m, g.x, g.y)); }
    }
    for (let i = this.c4s.length - 1; i >= 0; i--) if (this.t >= this.c4s[i].fim) { const c = this.c4s[i]; this.c4s.splice(i, 1); this.explosao(c.x, c.y, 140, 125, 900, c.team, c.dono, false); }
  }

  // ---------------- carros ----------------
  entrarCarro(p) {
    if (!p.vivo || p.estado || p.carro || p.curando) return;
    let melhor = null, bd = 130;
    for (const c of this.carros) { if (c.morto) continue; const d = dist(p, c); if (d < bd && c.assentos.some(a => !a)) { bd = d; melhor = c; } }
    if (!melhor) return;
    if (melhor.motTeam >= 0 && melhor.motTeam !== p.team && melhor.assentos[0]) { this.aviso(p, 'O carro está com inimigo dentro'); return; }
    // carro sendo desmanchado: quem desmancha não mexe; o dono que entrar recupera
    if (melhor.desm) {
      if (p.team === melhor.desm.team) { this.aviso(p, `🔧 Desmanchando… faltam ${Math.ceil(melhor.desm.fim - this.t)} s. Proteja o carro!`); return; }
      melhor.desm = null;
      this.fx({ k: 'msg', txt: `🚗 ${p.nick} (${S.NOMES_TIMES[p.team]}) recuperou o carro no Desmanche!`, big: 1 }); this.xp(p, 40);
    }
    let k = melhor.assentos[0] ? melhor.assentos.findIndex(a => !a) : 0;
    melhor.assentos[k] = p.id; p.carro = melhor.id; p.assento = k; p.acao = null; p.recarga = null; this.fecharCont(p);
    if (k === 0) { melhor.motTeam = p.team; melhor.ultimoDono = p.id; const fr = melhor.gas / melhor.tanque; if (fr < 0.25) this.fx({ k: 'gas', id: p.id, nivel: fr <= 0 ? 0 : fr < 0.1 ? 1 : 2, carro: melhor.id }); }
    this.fx({ k: 'porta', x: Math.round(melhor.x), y: Math.round(melhor.y) });
  }
  sairCarro(p, forcado) {
    if (!forcado && p.estado === 'preso') return;
    const c = this.carro(p.carro); p.carro = 0;
    if (!c) { p.assento = -1; return; }
    c.assentos[p.assento] = 0; p.assento = -1;
    if (!c.assentos[0]) { c.motTeam = c.assentos.some(Boolean) ? c.motTeam : -1; c.inp = {}; }
    const ca = Math.cos(c.ang), sa = Math.sin(c.ang);
    for (const [ox, oy] of [[0, -62], [0, 62], [-95, 0], [95, 0], [-60, -62], [60, 62]]) {
      const x = c.x + ca * ox - sa * oy, y = c.y + sa * ox + ca * oy;
      if (!S.bloqueado(this.mapa, x, y, p.team, 0)) { p.x = x; p.y = y; break; }
    }
    p.z = 0; p.vz = 0; p.chao = true; p.vx = c.vx * 0.3; p.vy = c.vy * 0.3;
    if (!forcado) this.fx({ k: 'porta', x: Math.round(c.x), y: Math.round(c.y) });
  }
  // gasolina: gasta andando, abastece no Posto, na garagem da própria base ou com galão
  combustivel(c, mot, andou) {
    if (this.treino) { c.gas = c.tanque; return; }
    const d = S.CARROS[c.tipo];
    if (mot && c.gas > 0) c.gas = Math.max(0, c.gas - andou * S.GAS.porPx * d.consumo - S.GAS.parado * DT);
    const parado = Math.abs(c.vf || 0) < 70, ps = S.TERRITORIOS[0];
    let enche = 0, onde = '';
    if (parado && dist(c, ps) < ps.r + 50) { enche = S.GAS.posto * (this.mundo.terr[0].dono >= 0 && mot && this.mundo.terr[0].dono === mot.team ? 1.6 : 1); onde = 'posto'; }
    else if (parado && c.motTeam >= 0 && S.floorAt(this.mapa, c.x, c.y) === S.CHAO.GARAGEM && S.naBase(this.mapa, c.x, c.y, c.motTeam)) { enche = S.GAS.garagem; onde = 'garagem'; }
    if (enche && c.gas < c.tanque) { c.gas = Math.min(c.tanque, c.gas + enche * DT); c.abastecendo = onde; } else c.abastecendo = '';
    // avisos para quem está dentro
    const frac = c.gas / c.tanque, nivel = frac <= 0 ? 0 : frac < 0.1 ? 1 : frac < 0.25 ? 2 : 3;
    const antes = c.avisoGas >= 0.25 ? 3 : c.avisoGas >= 0.1 ? 2 : c.avisoGas > 0 ? 1 : 0;
    if (nivel < antes) for (const id of c.assentos) if (id) this.fx({ k: 'gas', id, nivel, carro: c.id });
    if (nivel === 3 && antes < 3 && c.abastecendo) for (const id of c.assentos) if (id) this.fx({ k: 'gas', id, nivel: 4, carro: c.id });
    c.avisoGas = frac;
  }
  afundarCarro(c) {
    c.morto = true; c.hp = 0; c.renasce = this.t + (this.treino ? 5 : 45); c.vx = c.vy = c.w = 0;
    for (const id of c.assentos) { const q = id && this.jogadores.get(id); if (q) this.sairCarro(q, true); }
    this.fx({ k: 'splash', x: Math.round(c.x), y: Math.round(c.y), grande: 1 });
    this.fx({ k: 'msg', txt: `🌊 Um ${S.CARROS[c.tipo].nome.toLowerCase()} afundou no lago!` });
  }
  molhar(p) {
    const tinha = p.inv.some(Boolean);
    p.inv = S.novoInv(p.eq); p.sel = 0; p.recarga = null; p.curando = null; p.invSujo = true;
    this.fx({ k: 'splash', x: Math.round(p.x), y: Math.round(p.y) });
    if (tinha) this.aviso(p, '🌊 Você caiu no lago e a sua mochila afundou! (colete e capacete continuam)');
  }
  atualizarCarros() {
    const m = this.mapa;
    for (const c of this.carros) {
      if (c.morto) {
        if (this.fis) this.fis.posCarro(c); // carro destruído não é obstáculo
        if (this.t >= c.renasce && !this.carros.some(o => o !== c && !o.morto && dist(o, c.spawn) < 160)) Object.assign(c, this.novoCarro(c.id, c.spawn));
        continue;
      }
      const mot = c.assentos[0] && this.jogadores.get(c.assentos[0]);
      const inp = mot ? { acel: c.gas > 0 ? (mot.inp.ca || 0) : 0, vira: mot.inp.cv || 0, freio: !!mot.inp.cf } : { acel: 0, vira: 0, freio: true };
      m.prep = this.t < S.PREP;
      const x0 = c.x, y0 = c.y;
      const bat = this.fis ? this.fis.passoCarro(c, inp, DT) : S.passoCarro(m, c, inp, DT);
      this.combustivel(c, mot, Math.hypot(c.x - x0, c.y - y0));
      if (S.naAgua(m, c.x, c.y)) { this.afundarCarro(c); continue; }
      m.prep = false;
      if (bat && bat.imp > 170) {
        const forca = bat.imp - 170;
        c.hp -= forca * 0.12;
        const i = bat.i;
        if (i >= 0 && !this.solidBase[i] && m.solid[i]) this.danoTile(i, bat.imp * 0.75, c.motTeam, c.assentos[0]);
        this.fx({ k: 'batida', x: Math.round(c.x + Math.cos(c.ang) * 60 * Math.sign(c.vf || 1)), y: Math.round(c.y + Math.sin(c.ang) * 60 * Math.sign(c.vf || 1)), f: Math.round(forca) });
        for (const id of c.assentos) { const q = id && this.jogadores.get(id); if (q && forca > 300) this.dano(q, (forca - 300) * 0.06, 0, 'batida', false); }
        if (c.hp <= 0) { this.explodirCarro(c); continue; }
      }
      // atropelar e empurrar quem está a pé
      const ca = Math.cos(c.ang), sa = Math.sin(c.ang), vel = Math.abs(c.vf || 0);
      for (const q of this.jogadores.values()) {
        if (!q.vivo || !q.naPartida || q.carro) continue;
        const dx = q.x - c.x, dy = q.y - c.y, lx = dx * ca + dy * sa, ly = -dx * sa + dy * ca;
        if (Math.abs(lx) > 72 + R || Math.abs(ly) > 32 + R || q.z > 40) continue;
        if (vel > 200 && mot && q.team !== mot.team && this.t - q.atropelo > 0.6) {
          q.atropelo = this.t; this.dano(q, vel * 0.11, mot.id, 'carro', false);
          q.vz = 120; q.chao = false;
          c.vx *= 0.85; c.vy *= 0.85;
        }
        // empurra para fora do carro
        const lado = ly >= 0 ? 1 : -1, alvoLy = lado * (32 + R + 1);
        const px = c.x + ca * lx - sa * alvoLy, py = c.y + sa * lx + ca * alvoLy;
        if (!S.bloqueado(m, px, py, q.team, q.z)) { q.x = px; q.y = py; }
        q.vx += c.vx * 0.5; q.vy += c.vy * 0.5;
      }
      // conserto no posto (dono do território)
      const ps = S.TERRITORIOS[0];
      if (this.mundo.terr[0].dono >= 0 && mot && mot.team === this.mundo.terr[0].dono && dist(c, ps) < ps.r + 60 && c.hp < c.max) c.hp = Math.min(c.max, c.hp + 40 * DT);
      // quem está dentro anda junto
      c.assentos.forEach((id, k) => { const q = id && this.jogadores.get(id); if (!q) return; const [ox, oy] = S.ASSENTOS[k] || [0, 0]; q.x = c.x + ca * ox - sa * oy; q.y = c.y + sa * ox + ca * oy; q.z = c.z || 0; q.vx = c.vx; q.vy = c.vy; });
    }
    // carro contra carro
    for (let a = 0; a < this.carros.length; a++) for (let b = a + 1; b < this.carros.length; b++) {
      const A = this.carros[a], B = this.carros[b]; if (A.morto || B.morto) continue;
      if (dist(A, B) > 200) continue;
      for (const oa of S.CARRO_C) for (const ob of S.CARRO_C) {
        const ax = A.x + Math.cos(A.ang) * oa, ay = A.y + Math.sin(A.ang) * oa, bx = B.x + Math.cos(B.ang) * ob, by = B.y + Math.sin(B.ang) * ob;
        const d = Math.hypot(bx - ax, by - ay), min = S.CARRO_R * 2;
        if (d >= min || d === 0) continue;
        const nx = (bx - ax) / d, ny = (by - ay) / d, pen = (min - d) / 2;
        A.x -= nx * pen; A.y -= ny * pen; B.x += nx * pen; B.y += ny * pen;
        const rel = (B.vx - A.vx) * nx + (B.vy - A.vy) * ny;
        if (rel < 0) {
          A.vx += nx * rel * 0.6; A.vy += ny * rel * 0.6; B.vx -= nx * rel * 0.6; B.vy -= ny * rel * 0.6;
          if (-rel > 220) { const dmg = (-rel - 220) * 0.1; this.danoCarro(A, dmg, B.assentos[0], null); this.danoCarro(B, dmg, A.assentos[0], null); this.fx({ k: 'batida', x: Math.round((ax + bx) / 2), y: Math.round((ay + by) / 2), f: Math.round(-rel) }); }
        }
      }
    }
  }

  // ---------------- inventário e contêineres ----------------
  contDe(p) {
    const a = p.abrindo; if (!a) return null;
    if (a.tipo === 'bau') return this.mundo.baus[a.team];
    if (a.tipo === 'bolsa') { const b = this.bolsas.find(o => o.id === a.id); return b ? b.itens : null; }
    return null;
  }
  posCont(p) { const a = p.abrindo; if (!a) return null; if (a.tipo === 'bau') return S.BAUS[a.team]; if (a.tipo === 'loja') return S.LOJAS[p.team]; const b = this.bolsas.find(o => o.id === a.id); return b; }
  abrirCont(p, a) { p.abrindo = a; p.acao = null; this.enviarCont(p); }
  fecharCont(p) { if (!p.abrindo) return; p.abrindo = null; if (p.ws) p.ws.send('{"t":"cont","fechar":1}'); }
  enviarCont(p) {
    if (!p.ws || !p.abrindo) return;
    const a = p.abrindo, l = this.contDe(p);
    p.ws.send(JSON.stringify({ t: 'cont', tipo: a.tipo, team: a.team, id: a.id, itens: l || [], dono: a.tipo === 'bolsa' ? (this.bolsas.find(o => o.id === a.id) || {}).dono : null }));
  }
  contMudou(l) { for (const q of this.jogadores.values()) if (q.abrindo && this.contDe(q) === l) this.enviarCont(q); if (this.mundo.baus.includes(l)) this.sujo = true; }
  usarE(p) {
    if (!p.vivo || p.estado || p.carro || this.estado !== 'jogo') return;
    let pr = null, bdp = 80; for (const q of this.naPartida()) if (q.estado === 'preso' && q.captorTeam === p.team && !q.carro && dist(p, q) < bdp) { bdp = dist(p, q); pr = q; }
    if (pr) { pr.escoltadoPor = pr.escoltadoPor === p.id ? 0 : p.id; this.aviso(p, pr.escoltadoPor ? `🔗 Carregando ${pr.nick} no ombro` : `Você baixou ${pr.nick} (ele fica algemado)`); return; }
    if (p.abrindo) { this.fecharCont(p); return; }
    const meuBau = S.BAUS[p.team];
    if (dist(p, meuBau) < 80) { this.abrirCont(p, { tipo: 'bau', team: p.team }); return; }
    // bolsa: alcance maior (era 1,8 m, difícil de acertar em cima do corpo) e só no mesmo andar
    let bb = null, bd = 85; for (const b of this.bolsas) { const d = dist(p, b); if (d < bd && Math.abs((b.z || 0) - (p.z || 0)) < 60) { bd = d; bb = b; } }
    if (bb) { this.abrirCont(p, { tipo: 'bolsa', id: bb.id }); return; }
    if (dist(p, S.LOJAS[p.team]) < 90) { this.abrirCont(p, { tipo: 'loja' }); return; }
    let gp = null, gd = 75; for (const g of this.portoes || []) if (g.team === p.team) { const d = dist(p, g); if (d < gd) { gd = d; gp = g; } }
    if (gp) { this.alternarPortao(p, gp); return; }
  }
  slot(p, c, i) {
    if (c === 'inv') return { l: p.inv, i };
    if (c === 'cont') { const l = this.contDe(p); return l ? { l, i } : null; }
    return null;
  }
  podeEm(c, i, item) { return true; }
  mover(p, m) {
    if (!p.naPartida) return;
    const de = m.de || {}, para = m.para || {};
    if (de.c === 'eq' || para.c === 'eq') { this.moverEq(p, de, para); return; }
    const A = this.slot(p, de.c, de.i | 0), B = this.slot(p, para.c, para.i | 0);
    if (!A || !B || !(A.i >= 0 && A.i < A.l.length) || !(B.i >= 0 && B.i < B.l.length) || (A.l === B.l && A.i === B.i)) return;
    if (A.l !== p.inv || B.l !== p.inv) { if (!this.contPerto(p)) return; }
    const a = A.l[A.i], b = B.l[B.i]; if (!a) return;
    // tirou colete/capacete/mochila de uma bolsa ou baú: veste direto se for melhor que o do corpo
    if (A.l !== p.inv && B.l === p.inv && S.ITENS[a.id].tipo === 'equip' && this.autoEquipar(p, a.id, { r: a.r, d: a.d })) { A.l[A.i] = null; this.depoisDeMover(p, A.l, B.l); return; }
    let q = m.q ? Math.max(1, Math.min(a.q, m.q | 0)) : a.q;
    if (b && S.mesmoItem(a, b)) { const v = Math.min(q, S.ITENS[a.id].pilha - b.q); b.q += v; a.q -= v; if (!a.q) A.l[A.i] = null; }
    else if (!b && q < a.q) { B.l[B.i] = Object.assign({}, a, { q }); a.q -= q; }
    else { A.l[A.i] = b; B.l[B.i] = a; }
    if (A.l === p.inv && A.i === p.sel || B.l === p.inv && B.i === p.sel) { p.recarga = null; p.curando = null; }
    this.depoisDeMover(p, A.l, B.l);
  }
  contPerto(p) { const pos = this.posCont(p); return pos && dist(p, pos) < 130 && p.vivo; }
  // pegar tudo da bolsa/baú aberto: veste o que for melhor, guarda o resto; o que não couber fica
  pegarTudo(p) {
    if (!p.naPartida || !this.contPerto(p)) return; const l = this.contDe(p); if (!l) return;
    let cheia = false;
    for (let i = 0; i < l.length; i++) {
      const it = l[i]; if (!it) continue;
      if (S.ITENS[it.id].tipo === 'equip' && this.autoEquipar(p, it.id, { r: it.r, d: it.d })) { l[i] = null; continue; }
      const extra = Object.assign({}, it); delete extra.id; delete extra.q;
      const sobra = S.guardar(p.inv, it.id, it.q, extra);
      if (sobra) { it.q = sobra; cheia = true; } else l[i] = null;
    }
    if (cheia) this.aviso(p, 'Mochila cheia: o resto ficou na bolsa');
    this.depoisDeMover(p, l, p.inv);
  }
  depoisDeMover(p, la, lb) {
    p.invSujo = true;
    for (const l of new Set([la, lb])) if (l !== p.inv) { this.contMudou(l); const b = this.bolsas.find(o => o.itens === l); if (b && !b.itens.some(Boolean)) { this.bolsas.splice(this.bolsas.indexOf(b), 1); for (const q of this.jogadores.values()) if (q.abrindo && q.abrindo.id === b.id) this.fecharCont(q); } }
  }
  rapido(p, m) {
    if (!p.naPartida) return;
    const A = this.slot(p, m.c, m.i | 0); if (!A || !A.l[A.i]) return;
    const it = A.l[A.i];
    let alvo, ordem;
    if (A.l === p.inv) {
      const cont = this.contDe(p);
      if (cont && this.contPerto(p)) alvo = cont;
      else { alvo = p.inv; ordem = A.i < S.HOTBAR ? [...Array(p.inv.length - S.HOTBAR).keys()].map(k => k + S.HOTBAR) : [...Array(S.HOTBAR).keys()]; }
    } else { if (!this.contPerto(p)) return; alvo = p.inv; }
    A.l[A.i] = null;
    const extra = Object.assign({}, it); delete extra.id; delete extra.q;
    const sobra = S.guardar(alvo, it.id, it.q, extra, ordem);
    if (sobra) { if (A.l[A.i]) S.guardar(A.l, it.id, sobra, extra); else A.l[A.i] = Object.assign({}, it, { q: sobra }); }
    this.depoisDeMover(p, A.l, alvo);
  }
  moverEq(p, de, para) {
    if (para.c === 'eq' && de.c === 'inv') {
      const s = p.inv[de.i | 0]; if (!s || S.ITENS[s.id].tipo !== 'equip') return;
      const k = s.id; const velho = p.eq[k], nv = S.nivelEq(s);
      if (k === 'mochila' && velho && !this.podeTirarMochila(p, S.INV + 4 * nv)) { this.aviso(p, '🎒 Esvazie os espaços extras antes de trocar de mochila'); return; }
      p.eq[k] = { d: s.d != null ? s.d : (S.ARMADURA[k] ? S.ARMADURA[k][nv].d : 0), r: nv }; p.inv[de.i | 0] = velho ? { id: k, q: 1, d: Math.round(velho.d || 0), r: S.nivelEq(velho) } : null;
      this.ajustarInv(p);
      this.aviso(p, k === 'colete' ? `🦺 Vestiu o colete nível ${nv}` : k === 'capacete' ? `⛑️ Colocou o capacete nível ${nv}` : `🎒 Mochila nível ${nv}: +${4 * nv} espaços`);
    } else if (de.c === 'eq' && (para.c === 'inv' || para.c == null)) {
      const k = de.slot; if (!p.eq[k]) return;
      if (k === 'mochila' && !this.podeTirarMochila(p, S.INV)) { this.aviso(p, '🎒 Esvazie os espaços extras antes de tirar a mochila'); return; }
      const livre = para.c === 'inv' && !p.inv[para.i | 0] ? para.i | 0 : p.inv.findIndex(x => !x);
      if (livre < 0) { this.aviso(p, 'Mochila cheia'); return; }
      p.inv[livre] = { id: k, q: 1, d: Math.round(p.eq[k].d || 0), r: S.nivelEq(p.eq[k]) }; p.eq[k] = null; this.ajustarInv(p);
    }
    p.invSujo = true;
  }
  largar(p, m) {
    if (!p.naPartida || !p.vivo) return;
    const i = m.i | 0, s = p.inv[i]; if (!s) return;
    const q = m.q ? Math.max(1, Math.min(s.q, m.q | 0)) : s.q;
    const it = Object.assign({}, s, { q }); s.q -= q; if (!s.q) p.inv[i] = null;
    let b = this.bolsas.find(o => dist(o, p) < 50 && o.itens.some(x => !x));
    if (b) { const extra = Object.assign({}, it); delete extra.id; delete extra.q; S.guardar(b.itens, it.id, it.q, extra); this.contMudou(b.itens); }
    else this.criarBolsa(p.x + Math.cos(p.ang) * 30, p.y + Math.sin(p.ang) * 30, [it], p.nick);
    p.invSujo = true;
  }
  // a mochila muda o tamanho do inventário
  ajustarInv(p) {
    const cap = S.capInv(p.eq);
    while (p.inv.length < cap) p.inv.push(null);
    while (p.inv.length > cap && !p.inv[p.inv.length - 1]) p.inv.pop();
    p.invSujo = true;
  }
  podeTirarMochila(p, novaCap) { for (let i = novaCap; i < p.inv.length; i++) if (p.inv[i]) return false; return true; }
  // colete, capacete e mochila: vestem sozinhos. Nível maior substitui o que estava no corpo (o antigo some);
  // nível igual ou menor só troca se o vestido estiver mais gasto; senão vai para a mochila como antes.
  autoEquipar(p, id, extra) {
    const d0 = S.ITENS[id]; if (!d0 || d0.tipo !== 'equip') return false;
    const nv = Math.max(1, (extra && extra.r) || 1), cur = p.eq[id], nvCur = cur ? S.nivelEq(cur) : 0;
    const dNovo = extra && extra.d != null ? extra.d : (S.ARMADURA[id] ? S.ARMADURA[id][nv].d : 0);
    if (cur && (nvCur > nv || (nvCur === nv && (cur.d || 0) >= dNovo))) return false;
    p.eq[id] = { d: dNovo, r: nv }; this.ajustarInv(p);
    this.aviso(p, id === 'colete' ? `🦺 Colete nível ${nv} vestido` : id === 'capacete' ? `⛑️ Capacete nível ${nv} colocado` : `🎒 Mochila nível ${nv}: +${4 * nv} espaços`);
    return true;
  }
  receber(p, id, q, extra) {
    if (this.autoEquipar(p, id, extra)) { p.invSujo = true; return; }
    const sobra = S.guardar(p.inv, id, q, extra);
    if (sobra) { this.criarBolsa(p.x, p.y, [Object.assign({ id, q: sobra }, extra || {})], p.nick); this.aviso(p, 'Mochila cheia: o resto ficou no chão'); }
    p.invSujo = true;
  }
  comprar(p, k) {
    if (!p.vivo || !p.naPartida) return;
    const it = S.LOJA[k | 0]; if (!it) return;
    const [id, q, preco, nivel, rn] = it;
    if (!this.dentroDaBase(p)) { this.aviso(p, 'A loja só funciona dentro da sua base'); return; }
    if (this.srv.nivel(p) < nivel) { this.aviso(p, `🔒 ${S.ITENS[id].nome} libera no nível ${nivel}`); return; }
    if (p.cash < preco) { this.aviso(p, 'Dinheiro na mão insuficiente'); return; }
    const teste = p.inv.map(s => s && Object.assign({}, s));
    const extra = S.ARMAS[id] ? { r: 0, p: S.statsArma(id, 0).pente } : rn ? { r: rn } : null;
    if (S.guardar(teste, id, q, extra)) { this.aviso(p, 'Mochila cheia'); return; }
    p.inv = teste; p.cash -= preco; p.invSujo = true;
    this.aviso(p, `🛒 Comprou ${S.ITENS[id].nome}${rn ? ' nível ' + rn : ''}${q > 1 ? ' x' + q : ''}`);
  }
  comprarMelhoria(p, k) {
    const d = S.MELHORIAS[k]; if (!d || !p.vivo || !p.naPartida) return;
    if (!this.dentroDaBase(p)) { this.aviso(p, 'Melhorias só dentro da sua base'); return; }
    const mh = this.mundo.melh[p.team], nv = mh[k] || 0; if (nv >= d.precos.length) { this.aviso(p, `${d.nome} já está no máximo`); return; }
    const preco = d.precos[nv]; if (p.cash < preco) { this.aviso(p, `Precisa de $${preco} na mão`); return; }
    p.cash -= preco; mh[k] = nv + 1; this.sujo = true; if (k === 'bau') this.ajustarBau(p.team);
    this.fx({ k: 'msg', soTime: p.team, txt: `${d.icone} ${p.nick} comprou ${d.nome} nível ${nv + 1}: ${d.desc(nv + 1)}`, big: 1 });
  }
  usarItem(p, m) {
    m = m || {};
    if (p.estado) return;
    const s = p.inv[p.sel]; if (!s || !p.vivo) return;
    const d = S.ITENS[s.id];
    if (d.tipo === 'cura') this.curar(p, s.id);
    else if (d.tipo === 'equip') this.moverEq(p, { c: 'inv', i: p.sel }, { c: 'eq' });
    else if (d.tipo === 'arremesso') {
      if (this.t < p.proxTiro || (p.carro && p.assento === 0)) return;
      S.tirar(p.inv, s.id, 1); p.invSujo = true; p.proxTiro = this.t + 0.8;
      // cozinhou: o pavio começou a correr depois de 0,4 s segurando
      let pavio = S.GRANADA.pavio;
      if (s.id === 'granada' && p.pino) pavio = Math.max(0.05, pavio - Math.max(0, this.t - p.pino - S.GRANADA.preparo));
      p.pino = 0;
      const g = S.lancarGranada(p.x, p.y, this.alt(p) + p.z, p.ang, p.pitch, p.vx, p.vy, m.curto ? 'curto' : '');
      this.granadas.push(Object.assign(g, { fim: this.t + (s.id === 'fumaca' ? 1.6 : pavio), dono: p.id, team: p.team, fumaca: s.id === 'fumaca' }));
      this.fx({ k: 'arremesso', id: p.id });
      this.fx({ k: 'joga', id: p.id });
    } else if (d.tipo === 'explosivo') {
      if (this.t < S.PREP) { this.aviso(p, 'C4 só depois da preparação'); return; }
      if (p.carro) return;
      S.tirar(p.inv, 'c4', 1); p.invSujo = true;
      if (m.curto) { // botão direito: joga e gruda na 1ª coisa que bater (parede, portão, carro, chão)
        const g = S.lancarGranada(p.x, p.y, this.alt(p) + p.z, p.ang, p.pitch, p.vx, p.vy, 'c4');
        this.granadas.push(Object.assign(g, { c4: 1, fim: this.t + 9, dono: p.id, team: p.team }));
        this.aviso(p, '💣 C4 jogada: explode 4 s depois de grudar'); this.fx({ k: 'joga', id: p.id }); return;
      }
      this.c4s.push({ x: p.x + Math.cos(p.ang) * 22, y: p.y + Math.sin(p.ang) * 22, team: p.team, dono: p.id, fim: this.t + 4 });
      this.aviso(p, '💣 C4 armada! Saia de perto (4 s)');
    } else if (d.tipo === 'torreta') {
      this.montarTorreta(p);
    } else if (d.tipo === 'sensor' || d.tipo === 'armadilha') { this.instalar(p, s, d.tipo);
    } else if (d.tipo === 'placa') {
      this.aviso(p, '🦺 O colete não quebra mais: a placa não é necessária (pode largar)');
    } else if (d.tipo === 'adrenalina') {
      if (p.adren > this.t) { this.aviso(p, '💉 A adrenalina ainda está fazendo efeito'); return; }
      S.tirar(p.inv, 'adrenalina', 1); p.adren = this.t + S.ADREN.tempo; p.invSujo = true; this.aviso(p, '💉 Adrenalina! Corra!'); this.fx({ k: 'adren', id: p.id });
    } else if (d.tipo === 'combustivel') {
      let c = null, bd = 160; for (const o of this.carros) if (!o.morto && dist(o, p) < bd && o.gas < o.tanque - 1) { bd = dist(o, p); c = o; }
      if (!c) { this.aviso(p, 'Chegue perto de um carro com o tanque não cheio'); return; }
      S.tirar(p.inv, 'galao', 1); p.invSujo = true;
      c.gas = Math.min(c.tanque, c.gas + S.GAS.galao);
      this.aviso(p, `⛽ +${S.GAS.galao} litros no ${S.CARROS[c.tipo].nome.toLowerCase()} (${Math.round(c.gas)}/${c.tanque})`); this.fx({ k: 'abastece', x: Math.round(c.x), y: Math.round(c.y) });
    } else if (d.tipo === 'reparo') {
      let c = null, bd = 150; for (const o of this.carros) if (!o.morto && dist(o, p) < bd && o.hp < o.max) { bd = dist(o, p); c = o; }
      if (!c) { this.aviso(p, 'Chegue perto de um carro estragado'); return; }
      S.tirar(p.inv, 'reparo', 1); p.invSujo = true;
      c.hp = Math.min(c.max, c.hp + (p.cls === 'engenheiro' ? 450 : 300));
      this.aviso(p, '🔧 Carro consertado'); this.fx({ k: 'reparo', x: Math.round(c.x), y: Math.round(c.y) });
    }
  }
  curar(p, id) {
    if (p.estado) return;
    if (!id) id = S.contar(p.inv, 'bandagem') && p.hp < 100 ? (p.hp < 45 && S.contar(p.inv, 'kit') ? 'kit' : 'bandagem') : S.contar(p.inv, 'kit') ? 'kit' : null;
    if (!id || !S.contar(p.inv, id)) { this.aviso(p, 'Sem bandagem nem kit médico'); return; }
    if (p.hp >= 100) { this.aviso(p, 'Vida cheia'); return; }
    const d = S.ITENS[id];
    p.curando = { fim: this.t + d.tempo * (p.cls === 'medico' ? 0.5 : 1), id, dur: d.tempo * (p.cls === 'medico' ? 0.5 : 1) }; p.recarga = null;
  }

  // ---------------- construção ----------------
  construir(p, m) {
    if (!p.vivo || p.carro) return;
    const tx = m.tx | 0, ty = m.ty | 0;
    if (tx < 1 || ty < 1 || tx >= W - 1 || ty >= H - 1) return;
    const i = S.I(tx, ty), mp = this.mapa;
    if (m.tipo === 'desmontar') {
      if (mp.solid[i] && !this.solidBase[i] && mp.tTeam[i] === p.team && Math.hypot(tx * T + 20 - p.x, ty * T + 20 - p.y) < 240) {
        const v = mp.solid[i] === 3 ? 7 : mp.solid[i] === 4 ? 3 : 5;
        mp.solid[i] = 0; mp.tTeam[i] = -1; this.tHP[i] = 0; this.tMax[i] = 0; this.mudouTile(i); this.receber(p, 'material', v);
      }
      return;
    }
    if (mp.solid[i]) return;
    if (Math.hypot(tx * T + 20 - p.x, ty * T + 20 - p.y) > 240) return;
    const f = mp.floor[i];
    if (S.baseInimiga(mp, i, p.team) || f === S.CHAO.BANCO) { this.aviso(p, 'Não dá para construir aqui'); return; }
    for (const q of this.jogadores.values()) {
      if (!q.vivo || !q.naPartida) continue;
      const nx = Math.max(tx * T, Math.min(q.x, tx * T + T)), ny = Math.max(ty * T, Math.min(q.y, ty * T + T));
      if ((q.x - nx) ** 2 + (q.y - ny) ** 2 < (R + 2) ** 2) return;
    }
    for (const c of this.carros) if (!c.morto && dist(c, { x: tx * T + 20, y: ty * T + 20 }) < 95) return;
    for (const c of this.caixas) if (Math.floor(c.x / T) === tx && Math.floor(c.y / T) === ty) return;
    for (const s of [...S.BAUS, ...S.LOJAS, ...S.COFRES, ...S.CELAS.map(c => c.porta)]) if (Math.hypot(s.x - tx * T - 20, s.y - ty * T - 20) < 50) return;
    const tipo = m.tipo === 'porta' ? 3 : m.tipo === 'mureta' ? 4 : 2;
    let custo = tipo === 3 ? 15 : tipo === 4 ? 6 : 10; if (p.cls === 'engenheiro') custo = Math.ceil(custo / 2);
    if (S.contar(p.inv, 'material') < custo) { this.aviso(p, '🧱 Sem material! Abra caixas, compre na loja ou domine o Desmanche'); return; }
    let n = 0; for (let k = 0; k < W * H; k++) if (mp.solid[k] && !this.solidBase[k] && mp.tTeam[k] === p.team) n++;
    if (n >= 220) { this.aviso(p, 'Seu time chegou no limite de 220 construções'); return; }
    S.tirar(p.inv, 'material', custo); p.invSujo = true;
    const hp = (tipo === 3 ? 260 : tipo === 4 ? 220 : 360) * (p.cls === 'engenheiro' ? 1.5 : 1) * (1 + 0.4 * (this.mundo.melh[p.team].muro || 0));
    mp.solid[i] = tipo; mp.tTeam[i] = p.team; this.tHP[i] = hp; this.tMax[i] = hp;
    this.mudouTile(i);
    p.stats.construido++; this.xp(p, 1); this.missao(p, 'construir', 1);
  }

  // por que não dá para pôr um bloco de barreira aqui ('' = dá)
  motivoBloco(p, i) {
    const mp = this.mapa, tx = i % W, ty = (i / W) | 0;
    if (mp.solid[i]) return 'ocupado';
    if (mp.andar && mp.andar[i] === 2) return 'escada';
    const f = mp.floor[i];
    if (S.baseInimiga(mp, i, p.team) || f === S.CHAO.BANCO || f === S.CHAO.AGUA || f === S.CHAO.TUNEL) return 'lugar';
    for (const q of this.jogadores.values()) {
      if (!q.vivo || !q.naPartida) continue;
      const nx = Math.max(tx * T, Math.min(q.x, tx * T + T)), ny = Math.max(ty * T, Math.min(q.y, ty * T + T));
      if ((q.x - nx) ** 2 + (q.y - ny) ** 2 < (R + 2) ** 2) return 'gente';
    }
    for (const c of this.carros) if (!c.morto && dist(c, { x: tx * T + 20, y: ty * T + 20 }) < 80) return 'carro';
    for (const c of this.caixas) if (Math.floor(c.x / T) === tx && Math.floor(c.y / T) === ty) return 'caixa';
    for (const s of [...S.BAUS, ...S.LOJAS, ...S.COFRES, ...S.CELAS.map(c => c.porta)]) if (Math.hypot(s.x - tx * T - 20, s.y - ty * T - 20) < 60) return 'interacao';
    return '';
  }
  // tecla B: barreira na hora, na frente, atravessada na mira (tenta ajustar ±0,5 m antes de recusar)
  barreira(p, m) {
    if (!p.vivo || p.carro || p.estado || this.estado !== 'jogo') return;
    const B = S.BARREIRA;
    if (this.t < (p.proxBarreira || 0)) return;
    const custo = Math.ceil(B.custo * (p.cls === 'engenheiro' ? B.engCusto : 1));
    if (S.contar(p.inv, 'material') < custo) { this.aviso(p, '🧱 Sem material para a barreira'); this.fx({ k: 'barreiraNao', id: p.id }); return; }
    let n = 0; for (let k = 0; k < W * H; k++) if (this.mapa.solid[k] && !this.solidBase[k] && this.mapa.tTeam[k] === p.team) n++;
    if (n + B.larg > 220) { this.aviso(p, 'Seu time chegou no limite de 220 construções'); return; }
    const ang = typeof m.a === 'number' && isFinite(m.a) ? m.a : p.ang;
    let melhor = null;
    for (const [lado, recuo] of [[0, 0], [B.ajuste, 0], [-B.ajuste, 0], [0, B.ajuste], [B.ajuste, B.ajuste], [-B.ajuste, B.ajuste]]) {
      const tiles = S.tilesBarreira(p.x, p.y, ang, lado, recuo), livres = tiles.filter(i => !this.motivoBloco(p, i));
      const meio = tiles[(tiles.length - 1) >> 1];
      if (!livres.includes(meio)) continue;
      if (!melhor || livres.length > melhor.length) melhor = livres;
      if (livres.length === tiles.length) break;
    }
    if (!melhor) { this.aviso(p, '🚫 Local bloqueado'); this.fx({ k: 'barreiraNao', id: p.id }); return; }
    S.tirar(p.inv, 'material', custo); p.invSujo = true; p.proxBarreira = this.t + B.cd;
    const hp = B.hp * (p.cls === 'engenheiro' ? B.engHp : 1) * (1 + 0.4 * (this.mundo.melh[p.team].muro || 0));
    for (const i of melhor) { this.mapa.solid[i] = B.tipo; this.mapa.tTeam[i] = p.team; this.tHP[i] = hp; this.tMax[i] = hp; this.mudouTile(i); }
    p.recarga = null; // barreira rápida cancela a recarga
    this.fx({ k: 'barreira', id: p.id, x: Math.round(p.x), y: Math.round(p.y) });
    p.stats.construido++; this.missao(p, 'construir', 1);
  }

  // ---------------- ações segurando E ----------------
  interagir(p) {
    const t = this.t;
    if (p.estado) { p.acao = null; return; }
    // E = ajudar e pegar (levantar, algema, cela, depositar, caixas...). T (rb) = atacar (roubar cofre, arrombar baú, render, assaltar, sabotar)
    const E = !!p.inp.e, RB = !!p.inp.rb;
    if ((!E && !RB) || p.carro || p.curando) { if (p.acao && p.acao.k !== 'roubo' && p.acao.k !== 'vender') p.acao = null; if (!E && !RB) p.acao = null; return; }
    {
      let alvo = null, dur = 0, tipo = '', bd = 70;
      for (const q of this.naPartida()) {
        if (q === p || !q.vivo || !q.estado || q.carro) continue; const d = dist(p, q); if (d >= bd) continue;
        if (q.estado === 'caido' && q.team === p.team && E) { alvo = q; dur = p.cls === 'medico' ? 2 : 4; tipo = 'levantar'; bd = d; }
        else if (q.estado === 'caido' && q.team !== p.team && RB) { alvo = q; dur = p.cls === 'assaltante' ? 2 : 3; tipo = 'render'; bd = d; }
        else if (q.estado === 'preso' && q.team === p.team && E) { alvo = q; dur = 5; tipo = 'algema'; bd = d; }
      }
      if (!alvo && p.cls === 'engenheiro') {
        let tt = null, bt = 70; for (const o of this.torretas) if (o.team === p.team && o.hp < S.TORRETA.hpMax && dist(p, o) < bt) { bt = dist(p, o); tt = o; }
        if (tt) {
          tt.hp = Math.min(S.TORRETA.hpMax, tt.hp + S.TORRETA.reparo * DT);
          p.acao = { k: 'reparoT', alvo: tt, ini: this.t, dur: 1, prog: tt.hp / S.TORRETA.hpMax };
          if (!(p.somReparoT > this.t)) { p.somReparoT = this.t + 0.5; this.fx({ k: 'reparo', x: Math.round(tt.x), y: Math.round(tt.y) }); }
          if (tt.hp >= S.TORRETA.hpMax) this.aviso(p, '🔧 Torreta consertada');
          return;
        }
      }
      const cela = S.CELAS[1 - p.team];
      if (!alvo && E && dist(p, cela.porta) < 75 && !this.celaAberta[1 - p.team] && this.naPartida().some(q => q.estado === 'cela' && q.celaTeam === 1 - p.team && q.team === p.team)) { alvo = cela; dur = 6; tipo = 'cela'; }
      if (alvo) {
        if (!p.acao || p.acao.alvo !== alvo) { p.acao = { k: tipo, alvo, ini: this.t, dur, prog: 0 }; if (tipo === 'cela') this.fx({ k: 'msg', soTime: 1 - p.team, txt: '🚨 ESTÃO ABRINDO A CELA DA SUA BASE!', alerta: 1, big: 1 }); return; }
        p.acao.prog = (this.t - p.acao.ini) / dur;
        if (p.acao.prog >= 1) { p.acao = null; if (tipo === 'levantar') this.levantar(alvo, p); else if (tipo === 'render') this.render(alvo, p); else if (tipo === 'algema') { this.soltar(alvo, `🔓 ${p.nick} tirou suas algemas!`); this.xp(p, 30); this.missao(p, 'resgatar', 1); } else if (tipo === 'cela') this.abrirCela(1 - p.team, p); }
        return;
      }
    }
    const meu = S.COFRES[p.team], deles = S.COFRES[1 - p.team], c = this.mundo.cofre;
    if (E && dist(p, meu) < 90) {
      if (p.cash >= 1) {
        const v = Math.floor(p.cash); c[p.team] += v; p.cash -= v; p.stats.depositado += v; this.sujo = true;
        const mb = this.mundo.membros[p.nick.toLowerCase()]; if (mb) mb.depositado += v;
        if (this.srv.contarDeposito) this.srv.contarDeposito(p, v);
        this.xp(p, Math.floor(v / 100) * 3); this.missao(p, 'deposito', v);
        this.aviso(p, `💰 Depositou $${v} no cofre`); this.fx({ k: 'dep', x: meu.x, y: meu.y });
        this.checarMeta();
      }
      p.acao = null; return;
    }
    if (RB && dist(p, deles) < 90) {
      if (t < S.PREP) { p.acao = null; return; }
      const cap = p.cls === 'assaltante' ? 1400 : 900;
      const v = Math.min((p.cls === 'assaltante' ? 240 : 120) * DT, c[1 - p.team], cap - p.cash);
      if (v > 0) {
        c[1 - p.team] -= v; p.cash += v; p.stats.roubado += v; p.rouboAcc += v; this.sujo = true;
        const mb = this.mundo.membros[p.nick.toLowerCase()]; if (mb) mb.roubado += v;
        while (p.rouboAcc >= 100) { p.rouboAcc -= 100; this.xp(p, 5); this.missao(p, 'roubo', 100); if (p.prof) this.srv.contarRoubo(p, 100); }
        if (t - this.alertas[1 - p.team] > 6) { this.alertas[1 - p.team] = t; this.fx({ k: 'msg', soTime: 1 - p.team, txt: '🚨 ESTÃO ROUBANDO O SEU COFRE!', alerta: 1, big: 1 }); }
      }
      p.acao = { k: 'roubo', prog: Math.min(1, p.cash / cap) };
      return;
    }
    const bauDeles = S.BAUS[1 - p.team];
    let alvo = null, dur = 0, tipo = '';
    if (RB && dist(p, bauDeles) < 80 && t >= S.PREP) { alvo = bauDeles; dur = p.cls === 'assaltante' ? 5 : 9; tipo = 'arrombar'; }
    else if (E && this.drop && this.t >= (this.drop.pousa || 0) && dist(p, this.drop) < 55) { alvo = this.drop; dur = 4; tipo = 'drop'; }
    else if (E && this.lendaria && dist(p, this.lendaria) < 60) { alvo = this.lendaria; dur = 10; tipo = 'lendaria'; }
    else if (E && this.carga && !this.carga.por && dist(p, this.carga) < 55) { alvo = this.carga; dur = 1.5; tipo = 'carga'; }
    else if (RB && t >= S.PREP && dist(p, S.OFICINAS[1 - p.team]) < 60 && this.mundo.melh[1 - p.team].oficina && t >= this.sabotada[1 - p.team]) { alvo = S.OFICINAS[1 - p.team]; dur = 8; tipo = 'sabotar'; }
    else if (RB && t >= S.PREP && S.ASSALTOS.some((a, k) => dist(p, a) < 60 && this.assaltos[k].volta <= t)) { const k = S.ASSALTOS.findIndex((a, k2) => dist(p, a) < 60 && this.assaltos[k2].volta <= t); alvo = S.ASSALTOS[k]; dur = S.ASSALTO.tempo; tipo = 'assalto'; }
    else if (E) { let bd = 50; for (const cx of this.caixas) if (cx.volta <= t && Math.abs((cx.z || 0) - (p.z || 0)) < 60) { const d = dist(p, cx); if (d < bd) { bd = d; alvo = cx; dur = 1.2; tipo = 'caixa'; } } }
    if (!alvo) { p.acao = null; return; }
    if (!p.acao || p.acao.alvo !== alvo) { p.acao = { k: tipo, alvo, ini: t, dur, prog: 0 }; if (tipo === 'arrombar') this.fx({ k: 'msg', soTime: 1 - p.team, txt: '🚨 ESTÃO ARROMBANDO O SEU BAÚ!', alerta: 1, big: 1 });
      if (tipo === 'lendaria') { this.lendaria.abrindo = this.t + 10; this.fx({ k: 'msg', txt: `⭐ ${p.nick} (${S.NOMES_TIMES[p.team]}) está abrindo a CAIXA LENDÁRIA no ${this.lendaria.nome}!`, big: 1, alerta: 1 }); this.fx({ k: 'lendSom', x: Math.round(alvo.x), y: Math.round(alvo.y) }); }
      if (tipo === 'assalto') { const k = S.ASSALTOS.indexOf(alvo); this.assaltos[k].alarme = this.t + 25; this.fx({ k: 'msg', txt: `🚨 ALARME! Estão assaltando o ${alvo.nome}!`, big: 1, alerta: 1 }); this.fx({ k: 'alarme', x: Math.round(alvo.x), y: Math.round(alvo.y) }); }
      if (tipo === 'sabotar') this.fx({ k: 'msg', soTime: 1 - p.team, txt: '🚨 ESTÃO SABOTANDO A OFICINA DA SUA BASE!', alerta: 1, big: 1 });
      return; }
    p.acao.prog = (t - p.acao.ini) / dur;
    if (p.acao.prog >= 1) {
      p.acao = null;
      if (tipo === 'caixa') this.abrirCaixa(p, alvo);
      else if (tipo === 'drop') this.abrirDrop(p);
      else if (tipo === 'arrombar') { this.abrirCont(p, { tipo: 'bau', team: 1 - p.team }); this.xp(p, 20); }
      else if (tipo === 'lendaria') this.abrirLendaria(p);
      else if (tipo === 'carga') { this.carga.por = p.id; p.carga = true; this.fx({ k: 'msg', txt: `📦 ${p.nick} (${S.NOMES_TIMES[p.team]}) pegou a CARGA! Leve até o cofre da sua base`, big: 1 }); }
      else if (tipo === 'sabotar') { this.sabotada[1 - p.team] = this.t + 120; this.xp(p, 30); p.cash += 200; this.fx({ k: 'msg', txt: `🔧 ${p.nick} sabotou a oficina dos ${S.NOMES_TIMES[1 - p.team]} por 2 minutos (+$200)`, big: 1 }); }
      else if (tipo === 'assalto') { const k = S.ASSALTOS.indexOf(alvo), v = S.ASSALTO.min + Math.floor(Math.random() * (S.ASSALTO.max - S.ASSALTO.min)); this.assaltos[k].volta = this.t + S.ASSALTO.volta; p.cash += v; this.xp(p, 25); this.aviso(p, `💵 Assalto feito: +$${v}. Fuja e deposite no cofre!`); }
    }
  }
  // quanto mais longe da sua base, mais alto e fora da cidade, mais raro o que vem na caixa
  // e melhora com o tempo de partida (até +0,25 aos 25 min): no fim as caixas valem mais
  sorteCaixa(p, c) {
    const minha = S.COFRES[p.team].x, lado = Math.min(1, Math.abs(c.x - minha) / (S.MW * 0.5));
    return Math.max(0, Math.min(1, lado * 0.55 + Math.min(1, S.alturaEm(this.mapa, c.x, c.y) * S.ESC / 8) * 0.2 + (c.fora ? 0.15 : 0) + Math.min(0.25, this.t / 6000)));
  }
  // quantas caixas devem estar no mapa agora: muitas no começo (para todo mundo se equipar), menos com o tempo,
  // e proporcional ao número de jogadores na partida
  alvoCaixas() {
    const N = this.caixas.length, nJog = this.naPartida().length;
    const fase = this.t < S.PREP + 120 ? 1 : this.t < 900 ? 0.85 : 0.7;
    return Math.max(8, Math.round(N * fase * Math.max(0.55, Math.min(1, nJog / 8))));
  }
  // tempo até a caixa voltar: 40-70 s, mais demorado se já tem caixa demais no mapa, mais rápido se tem pouca
  voltaCaixa() {
    const ativas = this.caixas.filter(o => !(o.volta > this.t)).length, alvo = this.alvoCaixas();
    return (40 + Math.random() * 30) * Math.max(0.6, Math.min(2.2, (ativas / alvo) ** 1.5));
  }
  abrirCaixa(p, c) {
    // caixa especial: épica (roxa) ou lendária (dourada). Sempre arma da raridade da caixa + munição,
    // proteção nível 2 (épica) ou 3 (lendária), um item tático e dinheiro
    const rar = c.rar || 3, ids = Object.keys(S.ARMAS).filter(k => k !== 'dourada' && k !== 'pistola'), id = ids[Math.floor(Math.random() * ids.length)], a = S.novaArma(id, rar);
    c.volta = this.t + 60; this.novaPosCaixa(c, this.caixas, Math.random() < 0.4); c.rar = Math.random() < S.CAIXA_LENDARIA ? 4 : 3; c.fora = c.rar === 4 ? 1 : 0;
    this.xp(p, rar === 4 ? 25 : 12); this.missao(p, 'caixas', 1);
    this.receber(p, id, 1, { r: a.r, p: a.p });
    this.receber(p, S.ARMAS[id].mun, { cartucho: 16, mun_sniper: 10, mun_mg: 100 }[S.ARMAS[id].mun] || 45);
    const eq = ['colete', 'capacete', 'mochila'][Math.floor(Math.random() * 3)]; this.receber(p, eq, 1, { r: rar === 4 ? 3 : 2 });
    const extra = ['granada', 'placa', 'kit', 'adrenalina', 'fumaca'][Math.floor(Math.random() * 5)]; this.receber(p, extra, 1);
    const v = rar === 4 ? 300 : 150; p.cash += v;
    this.aviso(p, `${rar === 4 ? '🟨 CAIXA LENDÁRIA' : '🟪 CAIXA ÉPICA'}: ${S.ITENS[id].nome} ${S.RARIDADES[rar].nome}, ${S.ITENS[eq].nome.toLowerCase()} nível ${rar === 4 ? 3 : 2}, ${S.ITENS[extra].nome.toLowerCase()} e ${v}`);
    if (rar === 4) this.fx({ k: 'msg', txt: `🟨 ${p.nick} (${S.NOMES_TIMES[p.team]}) abriu uma caixa lendária!` });
    return;
    const sorte = this.sorteCaixa(p, c);
    c.volta = this.t + this.voltaCaixa(); this.novaPosCaixa(c, this.caixas, Math.random() < 0.4); this.xp(p, 3); this.missao(p, 'caixas', 1);
    const dar = (id, q, txt, extra) => { this.receber(p, id, q, extra || null); this.aviso(p, '📦 ' + txt); };
    // chance de arma/armadura: maior para quem só tem a pistola, e garantida depois de 5 caixas seguidas sem nenhuma
    const soPistola = !p.inv.some(x => x && S.ARMAS[x.id] && x.id !== 'pistola');
    p.semPremio = (p.semPremio || 0) + 1;
    // chances (por caixa): arma 25%, colete 10%, capacete 8%, mochila 4%, placa/adrenalina/fumaça 8%, o resto 45%
    const r0 = p.semPremio >= 5 ? Math.random() * 0.43 : Math.random() * (soPistola ? 0.75 : 1);
    if (r0 < 0.47) p.semPremio = 0;
    if (r0 < 0.25) {
      // arma boa: raridade puxada para cima (+0,25 de sorte) e vem com munição para usar na hora
      const ids = Object.keys(S.ARMAS).filter(k => k !== 'dourada' && k !== 'pistola'), id = ids[Math.floor(Math.random() * ids.length)], rr = S.sortearRaridade(Math.min(1, sorte + 0.25)), a = S.novaArma(id, rr);
      dar(id, 1, `${S.ITENS[id].nome} ${S.RARIDADES[rr].nome.toUpperCase()}!`, { r: a.r, p: a.p });
      const mun = S.ARMAS[id].mun; if (mun && S.ITENS[mun]) this.receber(p, mun, { cartucho: 14, mun_sniper: 10, mun_mg: 80 }[mun] || 40);
      if (rr >= 3) this.fx({ k: 'msg', txt: `✨ ${p.nick} achou ${S.ITENS[id].nome} ${S.RARIDADES[rr].nome}!` }); return;
    }
    if (r0 < 0.47) {
      const id = r0 < 0.35 ? 'colete' : r0 < 0.43 ? 'capacete' : 'mochila', nv = Math.max(1, Math.min(3, S.sortearRaridade(sorte)));
      // bug antigo: peça igual ou pior que a sua ia para a mochila (ocupava espaço e parecia que a caixa não deu nada).
      // Agora: se a sua já é melhor, a caixa troca por algo útil (placa para colete, munição/cura para o resto)
      if (this.autoEquipar(p, id, { r: nv })) return;
      if (id === 'colete' || id === 'capacete') { dar('bandagem', 3, `${S.ITENS[id].nome} nível ${nv}: o seu é igual ou melhor, virou +3 bandagens`); return; }
      dar('bandagem', 3, 'Mochila igual à sua: virou +3 bandagens'); return;
    }
    if (r0 < 0.55) { const id = ['granada', 'adrenalina', 'fumaca'][Math.floor(Math.random() * 3)]; dar(id, 1, `+1 ${S.ITENS[id].nome.toLowerCase()}`); return; }
    const r = Math.random();
    // resto: munição virou o mais comum (34%) e vem mais; 75% das vezes é a da arma que você tem
    if (r < 0.24) { const v = Math.round((60 + Math.floor(Math.random() * 120)) * (1 + sorte) / 5) * 5; p.cash += v; this.aviso(p, `📦 +$${v}`); }
    else if (r < 0.36) { const v = 20 + Math.floor(Math.random() * 20); dar('material', v, `+${v} de material`); }
    else if (r < 0.70) { const naMao = p.inv.find(x => x && S.ARMAS[x.id] && x.id !== 'pistola'), k = naMao && Math.random() < 0.75 ? S.ARMAS[naMao.id].mun : ['leve', 'pesada', 'cartucho', 'mun_smg', 'mun_sniper', 'mun_mg'][Math.floor(Math.random() * 6)], v = { cartucho: 16, mun_sniper: 12, mun_mg: 90 }[k] || 45; dar(k, v, `+${v} ${S.ITENS[k].nome.toLowerCase()}`); }
    else if (r < 0.82) dar('bandagem', 2, '+2 bandagens');
    else if (r < 0.88) dar('kit', 1, '+1 kit médico');
    else if (r < 0.93) dar('granada', 1, '+1 granada');
    else if (r < 0.97) dar('kit', 1, '+1 kit médico');
    else if (r < 0.99) dar('galao', 1, 'Um galão de gasolina!');
    else dar('reparo', 1, '+1 kit de reparo');
  }
  abrirLendaria(p) {
    const ids = Object.keys(S.ARMAS).filter(k => k !== 'dourada' && k !== 'pistola'), id = ids[Math.floor(Math.random() * ids.length)], rr = Math.random() < 0.4 ? 4 : 3, a = S.novaArma(id, rr);
    this.receber(p, id, 1, { r: a.r, p: a.p }); this.receber(p, S.ARMAS[id].mun, { cartucho: 24, mun_sniper: 15, mun_mg: 150 }[S.ARMAS[id].mun] || 60);
    const eq = ['colete', 'capacete', 'mochila'][Math.floor(Math.random() * 3)]; this.receber(p, eq, 1, { r: 3 });
    this.receber(p, 'adrenalina', 1); p.cash += 400; this.xp(p, 40);
    this.fx({ k: 'msg', txt: `⭐ ${p.nick} (${S.NOMES_TIMES[p.team]}) abriu a CAIXA LENDÁRIA: ${S.ITENS[id].nome} ${S.RARIDADES[rr].nome}!`, big: 1 });
    this.lendaria = null;
  }
  // carga: cai no chão se quem leva cair; paga ao chegar no cofre
  atualizarCarga() {
    const c = this.carga; if (!c || !c.por) return;
    const p = this.jogadores.get(c.por);
    if (!p || !p.vivo || p.estado || !p.naPartida) { if (p) p.carga = false; c.por = 0; if (p) { c.x = p.x; c.y = p.y; } this.fx({ k: 'msg', txt: '📦 A carga caiu no chão!' }); return; }
    c.x = p.x; c.y = p.y;
    if (dist(p, S.COFRES[p.team]) < 110) {
      this.mundo.cofre[p.team] += S.CARGA.cofre; p.cash += S.CARGA.portador; p.carga = false; this.carga = null; this.sujo = true; this.xp(p, 60);
      this.fx({ k: 'msg', txt: `📦 ${p.nick} entregou a carga! +$${S.CARGA.cofre} no cofre dos ${S.NOMES_TIMES[p.team]}`, big: 1 }); this.fx({ k: 'dep', x: p.x, y: p.y }); this.checarMeta();
    }
  }
  // desmanche: só carro da BASE INIMIGA. O motorista para dentro do desmanche e segura E (1,5 s);
  // o carro fica 30 s sendo desmanchado. Se um dono (time do carro) entrar nele antes, recupera.
  venderCarro(p) {
    const c = this.carro(p.carro); if (!c || p.assento !== 0 || c.desm) return;
    const d = S.TERRITORIOS[1], parado = Math.abs(c.vf || 0) < 40;
    if (!p.inp.e || !parado || dist(c, d) > d.r) { if (p.acao && p.acao.k === 'vender') p.acao = null; return; }
    const casa = c.spawn ? c.spawn.team : -1;
    if (casa !== 1 - p.team) { if (!p.avisouVenda || this.t - p.avisouVenda > 4) { p.avisouVenda = this.t; this.aviso(p, casa === p.team ? '🔧 Esse carro é da sua base. Só dá para desmanchar carro da base inimiga' : '🔧 Só dá para desmanchar carro roubado da base inimiga'); } return; }
    if (!p.acao || p.acao.k !== 'vender') { p.acao = { k: 'vender', alvo: c, ini: this.t, dur: 1.5, prog: 0 }; return; }
    p.acao.prog = (this.t - p.acao.ini) / 1.5;
    if (p.acao.prog < 1) return;
    p.acao = null;
    for (const id of c.assentos) { const q = id && this.jogadores.get(id); if (q) this.sairCarro(q, true); }
    c.vx = c.vy = c.w = c.vf = 0;
    c.desm = { team: p.team, fim: this.t + S.DESMANCHE.tempo, por: p.id };
    this.fx({ k: 'msg', txt: `🔧 ${p.nick} (${S.NOMES_TIMES[p.team]}) começou a desmanchar o ${S.CARROS[c.tipo].nome.toLowerCase()} dos ${S.NOMES_TIMES[casa]}! (${S.DESMANCHE.tempo} s)`, big: 1 });
    this.fx({ k: 'msg', soTime: casa, txt: `🚨 ESTÃO DESMANCHANDO O CARRO DA SUA BASE! Corra até o Desmanche e entre nele (F) para recuperar`, alerta: 1, big: 1 });
  }
  atualizarDesmanche() {
    for (const c of this.carros || []) {
      const d = c.desm; if (!d) continue;
      if (c.morto) { c.desm = null; continue; }
      if (this.t < d.fim) continue;
      c.desm = null;
      const p = this.jogadores.get(d.por), casa = c.spawn ? c.spawn.team : -1;
      this.mundo.cofre[d.team] += S.DESMANCHE.cofre; this.sujo = true;
      if (p) { this.xp(p, 60); }
      c.morto = true; c.renasce = this.t + 90; c.hp = 0; c.vx = c.vy = c.w = 0;
      this.fx({ k: 'msg', txt: `🔧 O ${S.CARROS[c.tipo].nome.toLowerCase()} dos ${S.NOMES_TIMES[casa]} foi desmanchado! +$${S.DESMANCHE.cofre} no cofre dos ${S.NOMES_TIMES[d.team]}`, big: 1 });
      this.fx({ k: 'dep', x: Math.round(c.x), y: Math.round(c.y) });
      this.checarMeta();
    }
  }
  abrirDrop(p) {
    // conteúdo sorteado: 40% Fuzil Dourado, senão uma arma lendária; armadura nível 2-3; cura, munição e dinheiro variam
    let arma = 'dourada';
    if (Math.random() < 0.6) { const ids = Object.keys(S.ARMAS).filter(k => k !== 'dourada' && k !== 'pistola'); arma = ids[Math.floor(Math.random() * ids.length)]; }
    const dd = arma === 'dourada' ? S.novaArma('dourada') : S.novaArma(arma, 4); this.receber(p, arma, 1, { r: dd.r, p: dd.p });
    const mun = S.ARMAS[arma].mun; if (mun && S.ITENS[mun]) this.receber(p, mun, { cartucho: 20, mun_sniper: 15, mun_mg: 120 }[mun] || 70);
    const nv = () => Math.random() < 0.6 ? 3 : 2;
    for (const k of ['colete', 'capacete']) { const r = nv(), at = p.eq[k]; if (!at || (at.r || 0) < r || at.d < S.ARMADURA[k][r].d) p.eq[k] = { d: S.ARMADURA[k][r].d, r }; }
    const cura = Math.random() < 0.5 ? ['kit', 1 + Math.floor(Math.random() * 2)] : ['bandagem', 3 + Math.floor(Math.random() * 3)]; this.receber(p, cura[0], cura[1]);
    if (Math.random() < 0.4) this.receber(p, ['granada', 'adrenalina', 'fumaca'][Math.floor(Math.random() * 3)], 1);
    if (Math.random() < 0.15) { this.receber(p, 'torreta', 1); this.aviso(p, '🛰️ Veio uma TORRETA REMOTA no pacote!'); }
    p.cash += 200 + Math.floor(Math.random() * 6) * 50; p.invSujo = true;
    this.fx({ k: 'msg', txt: `📦 ${p.nick} (${S.NOMES_TIMES[p.team]}) pegou o PACOTE: ${S.ITENS[arma].nome}${arma === 'dourada' ? '' : ' lendária'}!`, big: 1 });
    this.xp(p, 20); this.drop = null;
  }

  // ---------------- eventos, territórios e objetivo ----------------
  evento(k) {
    if (k === 'carro') {
      // avenida: evita repetir a última (70%); sentido, velocidade, blindagem e paradas sorteados
      const avs = [7.5, 56.5]; let av = Math.floor(Math.random() * avs.length); if (av === this.ultimaAvenida && Math.random() < 0.7) av = 1 - av; this.ultimaAvenida = av;
      const dir = Math.random() < 0.5 ? 1 : -1, y = (S.OY + avs[av]) * T, nJog = this.naPartida().length;
      const hp = Math.round(Math.min(2400, Math.max(1400, 1300 + nJog * 110)) * (0.9 + Math.random() * 0.2));
      const nPar = Math.random() < 0.35 ? 0 : Math.random() < 0.6 ? 1 : 2, paradas = [];
      for (let i = 0; i < nPar; i++) paradas.push(S.MW * (0.25 + Math.random() * 0.5));
      paradas.sort((a, b) => dir > 0 ? a - b : b - a);
      this.forte = { x: dir > 0 ? 90 : S.MW - 90, y, dir, hp, max: hp, dmg: {}, vel: 58 + Math.random() * 26, paradas, parado: 0, grana: Math.round(1300 + Math.random() * 600) };
      this.fx({ k: 'msg', txt: '🚚 Um CARRO-FORTE está passando na avenida! Exploda ele para pegar o dinheiro', big: 1, evento: 1 });
    } else if (k === 'drop') {
      // ~65% praça/entorno, ~35% secundário; evita sólidos e chão inválido
      // a praça segue mais provável, mas não repete o mesmo ponto da vez anterior e espalha até ±4 quadrados
      let tx, ty, n = 0, zona;
      do {
        zona = S.sortearZona(0.55); if (zona === this.ultimoDrop && n < 20) { n++; continue; }
        tx = Math.max(2, Math.min(W - 3, Math.round(zona[0] + (Math.random() - 0.5) * 8)));
        ty = Math.max(2, Math.min(H - 3, Math.round(zona[1] + (Math.random() - 0.5) * 8)));
        n++;
      } while ((tx === undefined || this.mapa.solid[S.I(tx, ty)] || [3, 4, 5, 9, 11, 13].includes(this.mapa.floor[S.I(tx, ty)])) && n < 600);
      this.ultimoDrop = zona;
      this.drop = { x: tx * T + 20, y: ty * T + 20, pousa: this.t + 9 }; // 9 s descendo de paraquedas (igual à tela)
      this.fx({ k: 'msg', txt: '📦 Um PACOTE caiu de paraquedas! Arma lendária, colete e capacete', big: 1, evento: 1 });
    } else if (k === 'lendaria') {
      const l = S.sortearLendaria(); this.lendaria = Object.assign({}, l);
      this.fx({ k: 'msg', txt: `⭐ Uma CAIXA LENDÁRIA apareceu no ${l.nome}! Abrir demora 10 s e faz barulho`, big: 1, evento: 1 });
    } else if (k === 'carga') {
      if (this.carga) return;
      const l = S.CARGA_PONTOS[Math.floor(Math.random() * S.CARGA_PONTOS.length)]; this.carga = { x: l.x, y: l.y, por: 0 };
      this.fx({ k: 'msg', txt: `📦 Uma CARGA caiu no mapa! Leve até o cofre da sua base: +$${S.CARGA.cofre} (veja o 📦 no mapa)`, big: 1, evento: 1 });
    } else if (k === 'banco') {
      this.banco = { ativo: true, prog: [0, 0], fim: this.t + 50 };
      this.fx({ k: 'msg', txt: '🏦 O BANCO ABRIU! Fique dentro dele, sem inimigos, por 20 s: $2000', big: 1, evento: 1 });
    }
  }
  atualizarEventos() {
    const t = this.t;
    for (const a of this.agenda) if (t >= a.t) { a.t += a.r * (0.75 + Math.random() * 0.5); this.evento(a.k); }
    const f = this.forte;
    if (f) {
      // paradas no caminho: o carro-forte para um tempo para "descarregar" (chance de emboscada)
      const pa = f.paradas[0];
      if (f.parado > 0) { f.parado -= DT; if (f.parado <= 0) this.fx({ k: 'msg', txt: '🚚 O carro-forte voltou a andar!' }); }
      else if (pa !== undefined && (f.dir > 0 ? f.x >= pa : f.x <= pa)) { f.paradas.shift(); f.parado = 5 + Math.random() * 5; this.fx({ k: 'msg', txt: `🚚 O carro-forte PAROU por ${Math.round(f.parado)} s para descarregar!` }); }
      else f.x += f.dir * f.vel * DT;
      if (f.x < 60 || f.x > S.MW - 60) { this.forte = null; this.fx({ k: 'msg', txt: '🚚 O carro-forte escapou...' }); }
    }
    const bk = this.banco;
    if (bk.ativo) {
      const n = [0, 0], dentro = [[], []], B = S.BANCO;
      for (const p of this.naPartida()) if (p.vivo && p.x > B.x0 && p.x < B.x1 && p.y > B.y0 && p.y < B.y1) { n[p.team]++; dentro[p.team].push(p); }
      if (n[0] && !n[1]) bk.prog[0] += DT; else if (n[1] && !n[0]) bk.prog[1] += DT;
      let venc = -1;
      if (bk.prog[0] >= 20) venc = 0; else if (bk.prog[1] >= 20) venc = 1;
      else if (t >= bk.fim) venc = bk.prog[0] > bk.prog[1] ? 0 : bk.prog[1] > bk.prog[0] ? 1 : -2;
      if (venc !== -1) {
        bk.ativo = false;
        if (venc >= 0) {
          let l = dentro[venc]; if (!l.length) l = this.naPartida().filter(p => p.vivo && p.team === venc);
          const parte = l.length ? Math.floor(2000 / l.length) : 0;
          for (const p of l) { p.cash += parte; this.xp(p, 50); this.missao(p, 'banco', 1); }
          this.fx({ k: 'msg', txt: `🏦 Os ${S.NOMES_TIMES[venc]} assaltaram o banco! Levem os $2000 para o cofre`, big: 1 });
        } else this.fx({ k: 'msg', txt: '🏦 Ninguém dominou o banco. O cofre fechou.' });
      }
    }
    // territórios
    S.TERRITORIOS.forEach((tr, k) => {
      const st = this.mundo.terr[k], n = [0, 0], quem = [[], []];
      for (const p of this.naPartida()) if (p.vivo && dist(p, tr) < tr.r) { n[p.team]++; quem[p.team].push(p); }
      if (n[0] && n[1]) { st.disputa = 1; return; }
      st.disputa = 0;
      const tm = n[0] ? 0 : n[1] ? 1 : -1; if (tm < 0) return;
      const sinal = tm === 0 ? -1 : 1, antes = st.prog;
      st.prog = Math.max(-1, Math.min(1, st.prog + sinal * DT / 10 * Math.min(3, n[tm])));
      if (st.dono >= 0 && st.dono !== tm && Math.sign(st.prog) !== Math.sign(antes) && antes !== 0) { this.fx({ k: 'msg', txt: `${tr.icone} Os ${S.NOMES_TIMES[st.dono]} perderam o ${tr.nome}`, soTime: st.dono, alerta: 1 }); st.dono = -1; this.sujo = true; }
      if (Math.abs(st.prog) >= 1 && st.dono !== tm) {
        st.dono = tm; this.sujo = true;
        this.fx({ k: 'msg', txt: `${tr.icone} Os ${S.NOMES_TIMES[tm]} dominaram o ${tr.nome}! (${tr.desc})`, big: 1 });
        for (const p of quem[tm]) { this.xp(p, 40); this.missao(p, 'territorio', 1); }
      }
    });
    if (t >= this.proxRenda) {
      this.proxRenda += 30;
      for (const tm of [0, 1]) { const nv = this.mundo.melh[tm].oficina || 0; if (nv && t >= this.sabotada[tm]) { const v = S.RENDA_OFICINA[nv]; this.mundo.cofre[tm] += v; this.sujo = true; this.fx({ k: 'renda', team: tm, v, nome: 'Oficina' }); } }
      S.TERRITORIOS.forEach((tr, k) => {
        const d = this.mundo.terr[k].dono; if (d < 0) return;
        this.mundo.cofre[d] += 60; this.sujo = true;
        this.fx({ k: 'renda', team: d, v: 60, nome: tr.nome });
        if (k === 1) for (const p of this.naPartida()) if (p.team === d && p.vivo) this.receber(p, 'material', 20);
      });
      this.checarMeta();
    }
  }
  checarMeta() {
    if (this.treino) return;
    const c = this.mundo.cofre, meta = this.cfg.meta;
    if (c[0] >= meta || c[1] >= meta) this.fimGuerra(c[0] >= c[1] ? 0 : 1);
  }
  fimGuerra(venc) {
    if (this.estado !== 'jogo') return;
    this.estado = 'fim';
    const placar = this.naPartida().map(p => ({ nick: p.nick, team: p.team, bot: p.bot, abates: p.stats.abates, mortes: p.stats.mortes, roubado: Math.floor(p.stats.roubado), depositado: p.stats.depositado, construido: p.stats.construido, cabeca: p.stats.cabeca, xp: p.stats.xp }))
      .sort((a, b) => (b.abates * 100 + b.roubado + b.depositado / 2) - (a.abates * 100 + a.roubado + a.depositado / 2));
    for (const p of this.humanos()) if (p.naPartida) { this.srv.fimDeGuerra(p, p.team === venc); }
    const cofre = this.mundo.cofre.map(Math.floor);
    this.srv.broadcastSala(this, { t: 'fim', venc, cofre, placar, guerra: this.mundo.guerra, meta: this.cfg.meta });
    this.mundo.historico.unshift({ guerra: this.mundo.guerra, venc, cofre, data: Date.now() }); this.mundo.historico = this.mundo.historico.slice(0, 20);
    // nova guerra no mesmo mundo: zera cofres, construções, territórios e a MOCHILA de cada jogador
    // (todo round começa do zero com o kit inicial). Os baús das bases continuam.
    for (const p of this.jogadores.values()) this.guardarMembro(p);
    for (const k in this.mundo.membros) { const mb = this.mundo.membros[k]; mb.inv = null; mb.eq = null; mb.cash = 0; }
    this.mundo.guerra++; this.mundo.melh = [{ oficina: 0, bau: 0, muro: 0, alarme: 0 }, { oficina: 0, bau: 0, muro: 0, alarme: 0 }]; this.mundo.cofre = [0, 0]; this.mundo.terr = S.TERRITORIOS.map(() => ({ dono: -1, prog: 0 })); this.mundo.built = []; this.mundo.tempo = 0;
    this.carregarConstrucoes();
    this.srv.salvarSala(this);
    setTimeout(() => { if (this.estado === 'fim') { this.estado = 'lobby'; for (const p of this.jogadores.values()) { p.naPartida = false; p.carro = 0; } this.carros = null; this.enviarSala(); } }, 15000);
  }

  // ---------------- bots ----------------
  passavel(i, b) {
    const s = this.mapa.solid[i];
    if (s === 1 || s === 5 || s === 6 || s === 7 || s === 8 || this.mapa.floor[i] === S.CHAO.AGUA || (this.mapa.andar && this.mapa.andar[i] === 2)) return false;
    if (s === 4) return true;
    if (s >= 2) return this.mapa.tTeam[i] === b.team ? s === 3 : true;
    if (this.t < S.PREP && S.baseInimiga(this.mapa, i, b.team)) return false;
    return true;
  }
  bfs(b, sx, sy, gx, gy) {
    const n = W * H, prev = new Int32Array(n).fill(-1), q = new Int32Array(n), s = S.I(sx, sy), g = S.I(gx, gy);
    let h = 0, tl = 0; prev[s] = s; q[tl++] = s;
    while (h < tl) {
      const c = q[h++]; if (c === g) break;
      const cx = c % W, cy = (c / W) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const ni = S.I(nx, ny); if (prev[ni] !== -1 || !this.passavel(ni, b)) continue;
        prev[ni] = c; q[tl++] = ni;
      }
    }
    if (prev[g] === -1) return null;
    const path = []; for (let c = g; c !== s; c = prev[c]) path.push(c);
    return path.reverse();
  }
  pensarBot(b) {
    if (this.treino) { const fase = Math.sin(this.t * 0.8 + b.id); b.inp = { mx: Math.abs(fase) > 0.3 ? Math.sign(fase) * 0.6 : 0, my: 0 }; return; }
    const t = this.t;
    b.inp = { mx: 0, my: 0 };
    const NV = S.BOT_NIVEIS[this.cfg.botNivel] || S.BOT_NIVEIS.normal;
    if (b.hp < 45 && !b.curando && (b.kitsBot = (b.kitsBot ?? NV.kits)) > 0 && t - b.ultimoDano > 2) { b.kitsBot--; b.curando = { fim: t + 3, id: 'kit', dur: 3, bot: 1 }; }
    const naBase = this.dentroDaBase(b);
    if (naBase && b.cash >= 500 && !b.inv[1]) { const k = b.cash >= 1000 ? ['rifle', 'fuzilTatico', 'escopetaAuto'][Math.floor(Math.random() * 3)] : ['smg', 'revolver', 'pistolaAuto'][Math.floor(Math.random() * 3)]; b.inv[1] = S.novaArma(k, 0); b.sel = 1; b.cash -= b.cash >= 1000 ? 950 : 450; }
    if (naBase && b.cash >= 600 && !b.eq.colete) { b.eq.colete = { d: 80, r: 1 }; b.cash -= 320; }
    let alvo = null, bd = 1e9;
    for (const p of this.naPartida()) if (p.vivo && p.team !== b.team && p.estado !== 'cela' && p.estado !== 'preso') { const d = dist(b, p); if (d < NV.alcance && d < bd && this.visao(b.x, b.y, p.x, p.y, false, this.alt(b) + b.z + 54, this.alt(p) + p.z + 40)) { bd = d; alvo = p; } }
    if (!alvo) for (const tt of this.torretas) if (tt.team !== b.team) { const d = dist(b, tt); if (d < NV.alcance && d < bd && this.visao(b.x, b.y, tt.x, tt.y, false, this.alt(b) + b.z + 54, this.alt(tt) + tt.z + S.TORRETA.cano)) { bd = d; alvo = { x: tt.x, y: tt.y, z: tt.z - 6, agach: true }; } }
    if (alvo) {
      if (b.reage === undefined) b.reage = t + NV.reage;
      if (t >= b.reage) {
        b.ang = Math.atan2(alvo.y - b.y, alvo.x - b.x) + gauss() * NV.mira;
        b.pitch = Math.atan2(this.alt(alvo) + alvo.z + (alvo.agach ? 30 : 44) - (this.alt(b) + b.z + 54), bd) + gauss() * NV.pitch;
        // bot fácil atira em rajadas curtas com pausas (não segura o gatilho o tempo todo)
        if (NV.gatilho >= 1 || ((t + b.id * 0.37) % 1.6) < 1.6 * NV.gatilho) b.inp.f = 1;
      }
    } else b.reage = t + NV.reage;
    if (alvo && bd < 280) {
      if (!(t < b.trocaStrafe)) { b.trocaStrafe = t + 0.5 + Math.random(); b.lado = Math.random() < 0.5 ? 1 : -1; b.agachaBot = Math.random() < NV.agacha; }
      const a = Math.atan2(alvo.y - b.y, alvo.x - b.x) + Math.PI / 2 * b.lado;
      b.inp.mx = Math.cos(a) * NV.desvia; b.inp.my = Math.sin(a) * NV.desvia; b.inp.agacha = b.agachaBot;
      return;
    }
    let dest = null, segurarE = false;
    const deles = S.COFRES[1 - b.team], cap = b.cls === 'assaltante' ? 1400 : 900, c = this.mundo.cofre;
    const terrAlvo = S.TERRITORIOS.findIndex((tr, k) => this.mundo.terr[k].dono !== b.team);
    if (b.carga) dest = S.COFRES[b.team];
    else if (t >= S.PREP && dist(b, deles) < 85 && c[1 - b.team] > 1 && b.cash < cap * 0.95) segurarE = true;
    else if (this.carga && !this.carga.por && b.papel !== 'guarda' && dist(b, this.carga) < 2800) { dest = this.carga; segurarE = dist(b, this.carga) < 50; }
    else if (this.lendaria && b.papel === 'coletor' && dist(b, this.lendaria) < 3200) { dest = this.lendaria; segurarE = dist(b, this.lendaria) < 55; }
    else if (b.cash >= 350) { dest = { x: S.COFRES[b.team].x + (b.team ? -60 : 60), y: S.COFRES[b.team].y }; segurarE = dist(b, S.COFRES[b.team]) < 85; }
    else if (t >= S.PREP && b.papel === 'ladrao' && c[1 - b.team] >= 150) dest = { x: deles.x + (b.team ? 60 : -60), y: deles.y };
    else if (this.banco.ativo && b.papel !== 'guarda') dest = S.BANCO;
    else if (this.forte && b.papel !== 'guarda') {
      dest = { x: this.forte.x, y: this.forte.y + (this.forte.y < S.MH / 2 ? 90 : -90) };
      if (!alvo && dist(b, this.forte) < 600 && this.visao(b.x, b.y, this.forte.x, this.forte.y)) { b.ang = Math.atan2(this.forte.y - b.y, this.forte.x - b.x); b.pitch = 0; b.inp.f = 1; }
    }
    else if (this.drop && dist(b, this.drop) < 1400) { dest = this.drop; segurarE = dist(b, this.drop) < 50; }
    else if ((b.papel === 'territorio' || b.papel === 'coletor' && Math.random() < 0.002) && terrAlvo >= 0 && t >= S.PREP * 0.5) dest = S.TERRITORIOS[terrAlvo];
    else if (b.papel === 'guarda' && t >= S.PREP) dest = { x: S.COFRES[b.team].x + (b.team ? -320 : 320), y: S.COFRES[b.team].y };
    else { let bc = null, bdc = 1e9, chao = false; for (const cx of this.caixas) if (cx.volta <= t && !cx.z) { const d = dist(b, cx); if (d < bdc) { bdc = d; bc = cx; } } for (const l of this.chao || []) if (!l.z) { const d = dist(b, l) * 1.6; if (d < bdc) { bdc = d; bc = l; chao = true; } } if (bc) { dest = bc; if (chao) { if (dist(b, bc) < 40) this.pegarChao(b, { id: bc.id }); } else segurarE = bdc < 46; } }
    if (segurarE) { b.inp.e = 1; b.inp.rb = 1; return; }
    if (!dest) return;
    const sx = Math.floor(b.x / T), sy = Math.floor(b.y / T);
    const gx = Math.max(0, Math.min(W - 1, Math.floor(dest.x / T))), gy = Math.max(0, Math.min(H - 1, Math.floor(dest.y / T))), gi = S.I(gx, gy);
    if (b.alvoTile !== gi || !(t < b.repath) || !b.path) { b.path = this.bfs(b, sx, sy, gx, gy); b.alvoTile = gi; b.repath = t + 1.2; }
    let mx, my;
    if (b.path && b.path.length) {
      let nx = b.path[0], wx = (nx % W) * T + 20, wy = Math.floor(nx / W) * T + 20;
      if (Math.hypot(wx - b.x, wy - b.y) < 14) { b.path.shift(); if (!b.path.length) return; nx = b.path[0]; wx = (nx % W) * T + 20; wy = Math.floor(nx / W) * T + 20; }
      const s = this.mapa.solid[nx];
      if (s >= 2 && s !== 4 && this.mapa.tTeam[nx] !== b.team && Math.hypot(wx - b.x, wy - b.y) < 90) {
        b.ang = Math.atan2(wy - b.y, wx - b.x); b.pitch = 0; b.inp.f = 1;
        if (t >= S.PREP && !(t < b.proxC4) && Math.random() < 0.01) { b.proxC4 = t + 8; this.c4s.push({ x: b.x, y: b.y, team: b.team, dono: b.id, fim: t + 4 }); }
        return;
      }
      if (s === 4 && Math.hypot(wx - b.x, wy - b.y) < 60) b.inp.pula = 1;
      mx = wx - b.x; my = wy - b.y;
    } else { mx = dest.x - b.x; my = dest.y - b.y; }
    const l = Math.hypot(mx, my) || 1; b.inp.mx = mx / l; b.inp.my = my / l;
    b.inp.corre = l > 200 && b.est > 30 && !b.inp.f; // bot que está atirando não corre
    if (!b.inp.f) { b.ang = Math.atan2(my, mx); b.pitch = 0; }
  }

  // anda um passo: física 3D do Rapier se estiver ligada, senão a antiga do shared.js
  // passo físico do jogador (antes também se chamava "mover" e apagava o mover do inventário: arrastar item não funcionava)
  andarFisica(p, inp) { return this.fis ? this.fis.passoJogador(p, inp, DT) : S.passoJogador(this.mapa, p, inp, DT); }
  // ---------------- laço ----------------
  tick() {
    if (this.estado !== 'jogo') return;
    this.t += DT; this.mundo.tempo += DT; const t = this.t; this.nTicks = (this.nTicks || 0) + 1;
    if (!this.avisouPrep && t >= S.PREP) { this.avisouPrep = true; this.fx({ k: 'msg', txt: '⚔️ A GUERRA COMEÇOU! As bases estão abertas', big: 1 }); }
    this.atualizarEventos();
    if (this.estado !== 'jogo') return;
    const m = this.mapa;
    if (this.fis) this.fis.atualizar();
    // quem está levando um preso pelo braço anda mais devagar
    this.escoltando = new Set(); for (const q of this.naPartida()) if (q.estado === 'preso' && q.escoltadoPor && !q.carro) this.escoltando.add(q.escoltadoPor);
    for (const p of this.naPartida()) {
      if (!p.vivo) { if (t >= p.renasceEm) { this.nascer(p); p.invSujo = true; } continue; }
      if (p.estado) {
        if (p.estado === 'caido' && !p.carro) { m.prep = false; p.mult = 0.2; this.andarFisica(p, Object.assign({}, p.inp, { corre: false, pula: false, agacha: true })); }
        // preso na cela: anda lá dentro (as paredes e a grade seguram), sem correr nem pular
        else if (p.estado === 'cela' && !p.carro) { m.prep = false; p.mult = 0.55; this.andarFisica(p, Object.assign({}, p.inp, { corre: false, pula: false })); }
        continue;
      }
      if (p.bot) this.pensarBot(p);
      if (p.carro) this.venderCarro(p);
      if (this.mundo.melh[1 - p.team].alarme && S.naBase(m, p.x, p.y, 1 - p.team) && t >= S.PREP && t - this.alarmeBase[1 - p.team] > 15) { this.alarmeBase[1 - p.team] = t; this.fx({ k: 'msg', soTime: 1 - p.team, txt: '🚨 ALARME: inimigo dentro da base!', alerta: 1, big: 1 }); }
      p.bloom = Math.max(0, p.bloom - S.RAJADA.bloomMax / S.RAJADA.recupera * DT);
      // histórico das últimas posições (para a compensação de atraso dos tiros)
      if (!p.hist) { p.hist = new Float32Array(HIST * 3); p.histI = 0; }
      p.histI = (p.histI + 1) % HIST; p.hist[p.histI * 3] = p.x; p.hist[p.histI * 3 + 1] = p.y; p.hist[p.histI * 3 + 2] = this.alt(p) + p.z;
      if (p.rajada && t >= p.rajada.prox) { const s = p.inv[p.rajada.slot], a = s && S.statsArma(s.id, s.r); if (!a || p.sel !== p.rajada.slot || s.p <= 0 || p.recarga || p.estado || p.curando) p.rajada = null; else { this.disparo(p, s, a); if (--p.rajada.rest <= 0) p.rajada = null; else p.rajada.prox = t + a.intervalo; } }
      if (p.adren > t) p.hp = Math.min(100, p.hp + S.ADREN.cura / S.ADREN.tempo * DT);
      if (p.recarga && t >= p.recarga.fim) this.terminarRecarga(p);
      if (p.recarga && p.recarga.slot !== p.sel) p.recarga = null;
      if (p.curando && t >= p.curando.fim) {
        const d = S.ITENS[p.curando.id];
        if (p.curando.bot || S.tirar(p.inv, p.curando.id, 1) === 0) {
          p.hp = Math.min(100, p.hp + d.cura * (p.cls === 'medico' ? 1.2 : 1));
          if (p.cls === 'medico') for (const q of this.naPartida()) if (q !== p && q.vivo && !q.estado && q.team === p.team && dist(p, q) < 160 && q.hp < 100) { q.hp = Math.min(100, q.hp + 20); this.aviso(q, `🙏 ${p.nick} te curou (+20 de vida)`); }
        }
        p.curando = null; p.invSujo = true;
      }
      if (!p.carro) {
        m.prep = t < S.PREP;
        const naMao = p.inv[p.sel];
        p.mult = S.mult(p.cls, p.cash, !!p.curando, p.acao && p.acao.k !== 'roubo', p.adren > t, !!(naMao && S.ARMAS[naMao.id] && S.ARMAS[naMao.id].pesada));
        if (p.carga) p.mult *= 0.8;
        if (this.escoltando.has(p.id)) p.mult *= S.VEL.escolta;
        if (p.inp.f && !p.inp.corre && naMao && S.ARMAS[naMao.id]) p.mult *= S.VEL.atirando; // atirando anda um pouco mais devagar (mais controle)
        if (p.lentoAte > t) p.mult *= S.ARMADILHA.fator; // pisou na armadilha de choque
        const pouso = this.andarFisica(p, p.inp);
        if (p.naAgua) { if (!p.molhado) { p.molhado = true; this.molhar(p); } } else p.molhado = false;
        m.prep = false;
        if (pouso > S.PULO.queda) this.dano(p, (pouso - S.PULO.queda) * 0.25, 0, 'queda', false);
      }
      // segurou o botão = atira sem parar em todas as armas (cada uma no seu ritmo: pistola rápido, sniper devagar)
      // correndo (Shift) não atira: solte o Shift para mirar e atirar
      if (p.ctlTorreta && (p.estado || p.carro || !this.torretas.some(o => o.id === p.ctlTorreta))) this.sairTorreta(p, '');
      if (p.inp.f && !p.ctlTorreta && !(p.correndo && !p.carro)) { const s = p.inv[p.sel]; if (s && S.ARMAS[s.id]) { this.atirar(p); p.segurouTiro = true; } }
      else p.segurouTiro = false;
      this.interagir(p);
      if (p.cls === 'medico') {
        if (t - p.ultimoDano > 3) p.hp = Math.min(100, p.hp + 3 * DT);
        for (const q of this.naPartida()) if (q !== p && q.vivo && q.team === p.team && dist(p, q) < 140) q.hp = Math.min(100, q.hp + 4 * DT);
      }
      for (let i = this.sacos.length - 1; i >= 0; i--) { const s = this.sacos[i]; if (dist(p, s) < 34) { p.cash += s.v; this.sacos.splice(i, 1); this.aviso(p, `💵 +$${s.v}`); this.fx({ k: 'moeda', x: Math.round(s.x), y: Math.round(s.y) }); } }
      if (p.abrindo && p.abrindo.tipo !== 'loja' && !this.contPerto(p)) this.fecharCont(p);
      if (p.abrindo && p.abrindo.tipo === 'loja' && !this.dentroDaBase(p)) this.fecharCont(p);
    }
    this.atualizarPresos();
    this.atualizarCarga();
    this.atualizarDesmanche();
    this.atualizarCarros();
    this.atualizarTorretas();
    this.atualizarBalas();
    this.atualizarGranadas(); this.atualizarChao();
    if (this.sensores) this.atualizarSensores();
    for (const p of this.naPartida()) if (p.pino && p.vivo && t - p.pino - S.GRANADA.preparo >= S.GRANADA.pavio) {
      p.pino = 0; S.tirar(p.inv, 'granada', 1); p.invSujo = true; this.aviso(p, '💥 Você segurou demais a granada!');
      this.explosao(p.x, p.y, S.GRANADA.raio, S.GRANADA.dano, 260, p.team, p.id, false, p.z + 50);
    }
    for (let i = this.fumacas.length - 1; i >= 0; i--) if (t >= this.fumacas[i].fim) this.fumacas.splice(i, 1);
    for (let i = this.bolsas.length - 1; i >= 0; i--) if (t >= this.bolsas[i].fim) { const b = this.bolsas[i]; this.bolsas.splice(i, 1); for (const q of this.jogadores.values()) if (q.abrindo && q.abrindo.id === b.id) this.fecharCont(q); }
    if (this.cfg.tempo > 0 && this.mundo.tempo >= this.cfg.tempo * 60 && this.estado === 'jogo') { const c = this.mundo.cofre; this.fimGuerra(c[0] >= c[1] ? 0 : 1); return; }
    this.enviarSnapshot();
  }
  enviarSnapshot() {
    // física a 30 Hz; retrato a cada tick (antes 20 Hz / 2 de 3: colegas e inimigos ficavam “picotados”).
    // Efeitos (fx) e paredes (tc) saem no mesmo pacote.
    const t = this.t, lista = this.naPartida(), c = this.mundo.cofre;
    this.nSnap = (this.nSnap || 0) + 1;
    const px1 = v => Math.round(v * 10) / 10; // 1 décimo de px ≈ 3 mm — bem mais fiel que inteiro
    const base = {
      tm: +t.toFixed(3), prep: Math.max(0, Math.ceil(S.PREP - t)), cofre: c.map(Math.floor), meta: this.cfg.meta,
      rest: this.cfg.tempo > 0 ? Math.max(0, Math.ceil(this.cfg.tempo * 60 - this.mundo.tempo)) : -1,
      prox: this.agenda.reduce((a, e) => (e.t < a[1] ? [e.k, e.t] : a), ['', 1e9]).map((v, i) => i ? Math.ceil(v - t) : v),
      P: lista.map(p => {
        const fl = (p.agach ? 1 : 0) | (p.correndo ? 2 : 0) | (p.inp.ads ? 4 : 0) | (p.recarga ? 8 : 0) | (p.curando ? 16 : 0) | (p.chao ? 32 : 0) | (p.eq.capacete ? 64 : 0) | (p.estado === 'caido' ? 128 : 0) | (p.estado === 'preso' ? 256 : 0) | (p.estado === 'cela' ? 512 : 0) | (p.escoltadoPor ? 1024 : 0) | (p.carga ? 2048 : 0) | (this.escoltando && this.escoltando.has(p.id) ? 4096 : 0);
        return [p.id, px1(p.x), px1(p.y), px1(p.z), +p.ang.toFixed(3), +p.pitch.toFixed(3), Math.ceil(p.hp), p.eq.colete ? Math.ceil(p.eq.colete.d) : 0, p.vivo ? 1 : 0, p.team, Math.floor(p.cash), this.itemNaMao(p), p.acao ? Math.round((p.acao.prog || 0) * 100) / 100 : -1, p.cls, fl, p.carro];
      }),
      V: this.carros.map(v => [v.id, px1(v.x), px1(v.y), +v.ang.toFixed(3), Math.ceil(v.hp), v.max, v.tipo, v.assentos[0], Math.round(v.vf || 0), +(((this.jogadores.get(v.assentos[0]) || {}).inp || {}).cv || 0).toFixed(2), v.morto ? 1 : 0, v.motTeam, Math.ceil(v.gas), v.tanque, v.abastecendo ? 1 : 0, v.spawn ? v.spawn.team : -1, v.desm ? Math.ceil(v.desm.fim - t) : 0, v.desm ? v.desm.team : -1, Math.round(v.z || 0), Math.round(v.vz || 0)]),
      G: this.granadas.map(g => [Math.round(g.x), Math.round(g.y), Math.round(g.z), g.fumaca ? 1 : g.c4 ? 2 : 0, g.team]),
      Sz: (this.sensores || []).map(s => [s.id, Math.round(s.x), Math.round(s.y), s.team, s.tipo === 'sensor' ? 0 : 1]),
      Mk: this.naPartida().filter(q => q.vivo && q.marcadoAte > t).map(q => [q.id, Math.round(q.x), Math.round(q.y), q.team]),
      Fu: this.fumacas.map(f => [Math.round(f.x), Math.round(f.y), +(f.fim - t).toFixed(1)]),
      Tu: this.torretas.map(o => [o.id, Math.round(o.x), Math.round(o.y), Math.round(o.z), o.team, +o.yaw.toFixed(3), +o.pitch.toFixed(3), Math.ceil(o.hp), o.mun, Math.max(0, Math.ceil(o.fim - t)), o.ctl ? 1 : 0, o.alvo ? (t - o.travaIni < S.TORRETA.auto.travar ? 1 : 2) : 0, o.dono]),
      K: this.c4s.map(k => [Math.round(k.x), Math.round(k.y), k.team, +(k.fim - t).toFixed(1)]),
      O: this.bolsas.map(b => [b.id, Math.round(b.x), Math.round(b.y), Math.round(b.z || 0)]),
      S: this.sacos.map(s => [s.id, Math.round(s.x), Math.round(s.y), s.v]),
      C: this.caixas.filter(cx => cx.volta <= t).map(cx => [cx.id, cx.x, cx.y, cx.fora, cx.z || 0]),
      F: this.forte ? [Math.round(this.forte.x), this.forte.y, Math.ceil(this.forte.hp), this.forte.max, this.forte.dir] : null,
      D: this.drop ? [this.drop.x, this.drop.y] : null,
      bk: this.banco.ativo ? [+this.banco.prog[0].toFixed(1), +this.banco.prog[1].toFixed(1), Math.ceil(this.banco.fim - t)] : null,
      tr: this.mundo.terr.map(s => [s.dono, +s.prog.toFixed(2), s.disputa ? 1 : 0]),
      ce: this.celaAberta.map(v => v ? 1 : 0),
      Le: this.lendaria ? [this.lendaria.x, this.lendaria.y, this.lendaria.abrindo > t ? 1 : 0] : null,
      Cg: this.carga ? [Math.round(this.carga.x), Math.round(this.carga.y), this.carga.por] : null,
      As: this.assaltos.map(a => [a.volta > t ? 0 : 1, a.alarme > t ? 1 : 0]),
      Rc: lista.filter(p => p.recompensa > 0 && p.vivo).map(p => [p.id, p.recompensa]),
      Of: [0, 1].map(tm => [this.mundo.melh[tm].oficina || 0, this.sabotada[tm] > t ? 1 : 0]),
      fx: this.fxs, tc: this.tcs,
    };
    // campos que quase nunca mudam (lista de caixas, assaltos, oficinas, cela, meta, recompensas): só vão no pacote
    // quando mudam, a cada 2 s e logo depois que alguém entra. O navegador guarda o último valor. Só a lista de
    // caixas era ~1/3 de cada pacote.
    const tudo = this.nSnap % 60 === 0 || this.mandarTudo; this.mandarTudo = false;
    if (!this.fixos) this.fixos = {};
    for (const k of FIXOS) { const v = JSON.stringify(base[k]); if (!tudo && this.fixos[k] === v) delete base[k]; else this.fixos[k] = v; }
    if (this.nSnap % 10 === 0) base.pl = lista.map(p => [p.id, p.stats.abates, p.stats.mortes, Math.floor(p.stats.roubado), p.stats.depositado, p.stats.cabeca]);
    const corpo = JSON.stringify(base).slice(1);
    for (const p of lista) {
      if (p.bot || !p.ws) continue;
      const s = p.inv[p.sel], a = s && S.ARMAS[s.id];
      const eu = { lento: p.lentoAte > t ? 1 : 0, pino: p.pino ? +(S.GRANADA.pavio - Math.max(0, t - p.pino - S.GRANADA.preparo)).toFixed(2) : 0, sta: Math.round(p.est), sel: p.sel, ping: Math.round(p.ws.rtt || 0), pente: a ? s.p : -1, mun: a ? S.contar(p.inv, a.mun) : 0, adr: p.adren > t ? +(p.adren - t).toFixed(1) : 0,
        melh: this.mundo.melh[p.team], carga: p.carga ? 1 : 0, rec: p.recarga ? +(p.recarga.fim - t).toFixed(1) : 0, recDur: p.recarga ? +(p.recarga.dur || 1).toFixed(2) : 0, cura: p.curando ? [+(p.curando.fim - t).toFixed(1), p.curando.dur] : 0,
        renasce: p.vivo ? 0 : +(p.renasceEm - t).toFixed(1), torre: p.ctlTorreta || 0, acao: p.acao ? p.acao.k : null, base: this.dentroDaBase(p) ? 1 : 0, ab: p.abrindo ? p.abrindo.tipo : null, assento: p.assento,
        est: p.estado || '', estT: p.estado === 'caido' ? Math.ceil(p.fimSangue - t) : p.estado === 'cela' ? Math.ceil(p.fimCela - t) : p.estado === 'preso' ? Math.ceil(12 - p.semGuarda) : 0, porQuem: p.estado === 'caido' ? ((this.jogadores.get(p.derrubadoPor) || {}).nick || '') : '' };
      if (p.invSujo) { p.ws.send(JSON.stringify({ t: 'inv', inv: p.inv, eq: p.eq, sel: p.sel })); p.invSujo = false; }
      p.ws.send('{"t":"s","eu":' + JSON.stringify(eu) + ',' + corpo);
    }
    for (const p of lista) if (p.bot) p.invSujo = false;
    this.fxs = []; this.tcs = [];
  }

  // ---------------- mensagens ----------------
  resumo() {
    return {
      codigo: this.codigo, nome: this.nome, criador: this.criador, host: this.host() ? this.host().nick : this.criador, cfg: this.cfg, estado: this.estado,
      jogadores: [...this.jogadores.values()].map(p => ({ id: p.id, nick: p.nick, team: p.team, cls: p.cls, bot: p.bot, naPartida: p.naPartida, visual: p.prof ? p.prof.visual : S.visualAleatorio(p.id * 13 + p.nick.length), nivel: p.bot ? 0 : this.srv.nivel(p), titulo: p.bot ? 'Bot' : S.tituloDe(this.srv.nivel(p)) })),
      mundo: { guerra: this.mundo.guerra, cofre: this.mundo.cofre.map(Math.floor), terr: this.mundo.terr.map(s => s.dono), historico: this.mundo.historico.slice(0, 6), tempo: Math.floor(this.mundo.tempo),
        membros: Object.values(this.mundo.membros).map(m => ({ nick: m.nick, team: m.team, abates: m.abates, mortes: m.mortes, roubado: Math.floor(m.roubado || 0), depositado: m.depositado || 0 })).sort((a, b) => b.depositado + b.roubado - a.depositado - a.roubado).slice(0, 12) },
    };
  }
  enviarSala() { this.srv.broadcastSala(this, Object.assign({ t: 'sala' }, this.resumo())); }
  onMsg(p, m) {
    const lobby = this.estado === 'lobby';
    switch (m.t) {
      case 'time': {
        if (p.naPartida) return;
        const novo = 1 - p.team; if (this.contagem()[novo] >= this.cfg.tam && !this.tirarBot(novo)) { this.srv.erro(p, 'O outro time está cheio'); return; }
        p.team = novo; this.sujo = true; this.enviarSala(); return;
      }
      case 'classe': if (!p.naPartida && S.CLASSES[m.c] && this.srv.nivel(p) >= S.CLASSES[m.c].nivel) { p.cls = m.c; if (p.prof) p.prof.cls = m.c; this.enviarSala(); } return;
      case 'bot': if (!this.ehHost(p)) { this.srv.erro(p, 'Só o host da sala põe bots.'); return; } if (lobby && [...this.jogadores.values()].length < this.cfg.tam * 2) { const tm = m.team === 1 ? 1 : 0; if (this.contagem()[tm] < this.cfg.tam) { this.addBot(tm); this.enviarSala(); } } return;
      case 'tirarbots': if (!this.ehHost(p)) return; if (lobby) { for (const [id, q] of this.jogadores) if (q.bot) this.jogadores.delete(id); this.enviarSala(); } return;
      case 'cfg':
        if (!this.ehHost(p)) { this.srv.erro(p, 'Só o host da sala muda as regras.'); return; }
        if (!lobby) return;
        if ([1, 2, 3, 4].includes(m.tam)) { this.cfg.tam = m.tam; for (const tm of [0, 1]) while (this.contagem()[tm] > m.tam && this.tirarBot(tm)); }
        if (S.META.includes(m.meta)) this.cfg.meta = m.meta;
        if ([0, 20, 40, 60].includes(m.tempo)) this.cfg.tempo = m.tempo;
        if (['ciclo', 'dia', 'tarde', 'noite'].includes(m.horario)) this.cfg.horario = m.horario;
        if (typeof m.bots === 'boolean') this.cfg.bots = m.bots;
        if ([3, 5, 10].includes(m.prisao)) this.cfg.prisao = m.prisao;
        if (S.BOT_NIVEIS[m.botNivel]) this.cfg.botNivel = m.botNivel;
        if (['guerra', 'treino'].includes(m.modo)) this.cfg.modo = m.modo;
        this.sujo = true; this.enviarSala(); return;
      case 'comecar': if (lobby) { if (!this.ehHost(p)) { this.srv.erro(p, `Só o host da sala (${(this.host() || {}).nick || this.criador}) começa a partida.`); return; } this.comecar(); } else if (this.estado === 'jogo' && !p.naPartida) { this.colocarNaPartida(p); this.enviarSala(); } return;
    }
    if (this.estado !== 'jogo' || !p.naPartida) return;
    switch (m.t) {
      case 'in': {
        const n = v => (typeof v === 'number' && isFinite(v)) ? Math.max(-1, Math.min(1, v)) : 0;
        if (p.ctlTorreta) { // controlando pelo tablet: a mira vai para a torreta, o corpo fica parado
          const tt = this.torretas.find(o => o.id === p.ctlTorreta);
          if (tt) { if (typeof m.a === 'number' && isFinite(m.a)) tt.mYaw = m.a; if (typeof m.pt === 'number' && isFinite(m.pt)) tt.mPitch = Math.max(-S.TORRETA.manual.pitchMax, Math.min(S.TORRETA.manual.pitchMax, m.pt)); }
          p.inp = { mx: 0, my: 0, f: !!m.f };
          return;
        }
        // folga de interpolação que a tela de quem atira está usando agora (ms): entra na compensação de atraso
        if (typeof m.fg === 'number' && isFinite(m.fg)) p.folga = Math.max(0, Math.min(400, m.fg));
        p.inp = { mx: n(m.mx), my: n(m.my), corre: !!m.corre, agacha: !!m.agacha, pula: !!m.pula, ads: !!m.ads, f: !!m.f, e: !!m.e, rb: !!m.rb, ca: n(m.ca), cv: n(m.cv), cf: !!m.cf };
        if (typeof m.a === 'number' && isFinite(m.a)) p.ang = m.a;
        if (typeof m.pt === 'number' && isFinite(m.pt)) p.pitch = Math.max(-1.3, Math.min(1.3, m.pt));
        return;
      }
    }
    if (!p.vivo) return;
    switch (m.t) {
      case 'sel': { const n = m.n | 0; if (n >= 0 && n < S.HOTBAR && n !== p.sel) { p.sel = n; p.recarga = null; p.curando = null; p.pino = 0; p.invSujo = true; } return; }
      case 'recarregar': this.recarregar(p); return;
        case 'usar': if (!p.ctlTorreta) this.usarItem(p, m); return;
        case 'torreta': this.alternarTorreta(p); return;
        case 'pino': { const s = p.inv[p.sel]; if (s && s.id === 'granada' && !p.pino) { p.pino = this.t; this.fx({ k: 'pino', id: p.id, x: Math.round(p.x), y: Math.round(p.y) }); } return; }
        case 'cancelaGranada': p.pino = 0; return;
      case 'curar': this.curar(p, null); return;
      case 'e': this.usarE(p); return;
      case 'veiculo': if (p.carro) this.sairCarro(p); else if (!this.pegarChao(p, m.id ? { id: m.id } : null)) this.entrarCarro(p); return;
      case 'pegar': this.pegarChao(p, { id: m.id }); return;
      case 'construir': this.construir(p, m); return;
      case 'barreira': this.barreira(p, m); return;
      case 'comprar': this.comprar(p, m.k); return;
      case 'mover': this.mover(p, m); return;
      case 'rapido': this.rapido(p, m); return;
      case 'pegarTudo': this.pegarTudo(p); return;
      case 'largar': this.largar(p, m); return;
      case 'melhoria': this.comprarMelhoria(p, m.k); return;
      case 'equipar': this.moverEq(p, { c: 'inv', i: m.i }, { c: 'eq' }); return;
      case 'desequipar': this.moverEq(p, { c: 'eq', slot: ['capacete', 'mochila'].includes(m.slot) ? m.slot : 'colete' }, { c: 'inv', i: m.i }); return;
      case 'fecharcont': this.fecharCont(p); return;
      case 'loja': if (this.dentroDaBase(p) && !p.carro) this.abrirCont(p, { tipo: 'loja' }); return;
      case 'buzina': if (p.carro && p.assento === 0) { const c = this.carro(p.carro); if (c && !(this.t < (c.buz || 0))) { c.buz = this.t + 0.6; this.fx({ k: 'buzina', x: Math.round(c.x), y: Math.round(c.y) }); } } return;
    }
  }
}
module.exports = { Sala, novoMundo, fisicaPronta };
