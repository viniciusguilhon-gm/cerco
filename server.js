'use strict';
// CERCO: Guerra de Quadrilhas (servidor). Sem dependências: só precisa do Node.js.
// Rodar: node server.js   (ou 2 cliques no JOGAR.bat)
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), os = require('os');
const S = require('./public/shared.js');
require('./public/cofre.js'); // cofre de skins, capas e avatares (completa o S)
const { Sala, fisicaPronta } = require('./sala.js');

const PORTA = +process.env.PORTA || +process.env.PORT || 3000;
// cópia de teste (outra porta) usa outra pasta de dados, para não mexer nos mundos de verdade
if (PORTA !== 3000 && !process.env.CERCO_DADOS) process.env.CERCO_DADOS = require('path').join(__dirname, 'dados-teste');
const PUB = path.join(__dirname, 'public');
const DADOS = process.env.CERCO_DADOS || path.join(__dirname, 'dados');
const DIR_SALAS = path.join(DADOS, 'salas');
const ARQ_PERFIS = path.join(DADOS, 'jogadores.json');
fs.mkdirSync(DIR_SALAS, { recursive: true });

const MISSOES = [
  { id: 'abates',     txt: 'Elimine 8 inimigos',                   alvo: 8,    xp: 150 },
  { id: 'cabeca',     txt: 'Acerte 10 tiros na cabeça',            alvo: 10,   xp: 150 },
  { id: 'roubo',      txt: 'Roube $1500 do cofre inimigo',         alvo: 1500, xp: 200 },
  { id: 'deposito',   txt: 'Deposite $2000 no cofre do seu time',  alvo: 2000, xp: 150 },
  { id: 'construir',  txt: 'Construa 15 paredes, portas ou muretas', alvo: 15, xp: 100 },
  { id: 'caixas',     txt: 'Abra 12 caixas',                       alvo: 12,   xp: 100 },
  { id: 'carroforte', txt: 'Dê 400 de dano no carro-forte',        alvo: 400,  xp: 150 },
  { id: 'territorio', txt: 'Domine 2 territórios',                 alvo: 2,    xp: 200 },
  { id: 'atropelo',   txt: 'Elimine 2 inimigos atropelando',       alvo: 2,    xp: 200 },
  { id: 'vitoria',    txt: 'Vença 1 guerra',                       alvo: 1,    xp: 300 },
  { id: 'escopeta',   txt: 'Elimine 3 inimigos de escopeta',       alvo: 3,    xp: 150 },
  { id: 'c4',         txt: 'Destrua 6 construções inimigas',       alvo: 6,    xp: 150 },
  { id: 'banco',      txt: 'Ganhe o assalto ao banco',             alvo: 1,    xp: 200 },
  { id: 'render',     txt: 'Renda 3 inimigos',                     alvo: 3,    xp: 200 },
  { id: 'prender',    txt: 'Prenda 1 inimigo na cela da sua base', alvo: 1,    xp: 250 },
  { id: 'resgatar',   txt: 'Resgate um amigo preso ou derrubado',  alvo: 2,    xp: 200 },
];

// ---------------- perfis (nível fica salvo pelo apelido) ----------------
let perfis = {};
try { perfis = JSON.parse(fs.readFileSync(ARQ_PERFIS, 'utf8')); } catch (e) { perfis = {}; }
let perfisSujo = false;
function gravar(arq, obj) { fs.writeFileSync(arq + '.tmp', JSON.stringify(obj)); fs.renameSync(arq + '.tmp', arq); }
function salvarPerfis() { if (!perfisSujo) return; try { gravar(ARQ_PERFIS, perfis); perfisSujo = false; } catch (e) { console.log('Erro ao salvar progresso:', e.message); } }
function hoje() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function checarMissoes(p) {
  if (!p.missoes || p.missoes.dia !== hoje() || p.missoes.lista.some(m => !MISSOES.find(x => x.id === m.id))) {
    p.missoes = { dia: hoje(), lista: [...MISSOES].sort(() => Math.random() - 0.5).slice(0, 3).map(m => ({ id: m.id, prog: 0, feito: false })) };
    perfisSujo = true;
  }
}
// ID de amigo: 4 números que ninguém mais tem (ex.: #4821)
function novoIdAmigo() {
  const usados = new Set(Object.values(perfis).map(p => p.id).filter(Boolean));
  for (let i = 0; i < 5000; i++) { const id = String(1000 + Math.floor(Math.random() * 9000)); if (!usados.has(id)) return id; }
  return String(10000 + Object.keys(perfis).length);
}
// acha alguém pelo apelido, pelo ID ("4821" ou "#4821") ou pelos dois ("Vini#4821")
function acharPerfil(txt) {
  const t = String(txt || '').trim(); if (!t) return null;
  const m = t.match(/#?(\d{4,5})$/);
  if (m) { const k = Object.keys(perfis).find(k => perfis[k].id === m[1]); if (k) return k; }
  const k = t.replace(/#\d*$/, '').trim().toLowerCase();
  return perfis[k] ? k : null;
}
function perfil(nick) {
  const k = nick.toLowerCase();
  let p = perfis[k];
  if (!p) { p = perfis[k] = { nick, xp: 0, abates: 0, mortes: 0, roubado: 0, vitorias: 0, partidas: 0, cls: 'atirador', missoes: null }; perfisSujo = true; }
  if (!p.amigos) p.amigos = []; if (!p.pedidos) p.pedidos = [];
  if (!p.id) { p.id = novoIdAmigo(); perfisSujo = true; }
  if (!p.visual) p.visual = S.visualAleatorio(k.length * 97 + k.charCodeAt(0));
  for (const c of ['assist', 'levantou', 'depositado', 'depositos']) if (typeof p[c] !== 'number') { p[c] = 0; perfisSujo = true; }
  if (!p.pv) p.pv = S.validarPerfilVisual({ avatar: S.AVATARES[(k.charCodeAt(0) || 0) % 4].id }, statsDe(p));
  checarMissoes(p); return p;
}
// números que liberam itens do cofre, capas e avatares
function statsDe(p) { return { nivel: S.nivelDe(p.xp).nivel, abates: p.abates || 0, vitorias: p.vitorias || 0, depositado: p.depositado || 0, levantou: p.levantou || 0, assist: p.assist || 0 }; }
// estatísticas que aparecem no perfil (o seu e o dos amigos)
function estatisticas(p) {
  return { partidas: p.partidas || 0, vitorias: p.vitorias || 0, abates: p.abates || 0, mortes: p.mortes || 0, assist: p.assist || 0, levantou: p.levantou || 0,
    depositado: Math.floor(p.depositado || 0), depositos: p.depositos || 0, roubado: Math.floor(p.roubado || 0), kd: Math.round((p.abates || 0) / Math.max(1, p.mortes || 0) * 100) / 100 };
}
function resumoPerfil(p) {
  checarMissoes(p);
  const nv = S.nivelDe(p.xp);
  return { visual: p.visual, nick: p.nick, id: p.id, xp: p.xp, ...estatisticas(p), ...nv, titulo: S.tituloDe(nv.nivel), pv: p.pv, google: p.google ? { email: p.googleEmail || '' } : null, googleAtivo: !!googleClientId(),
    missoes: p.missoes.lista.map(m => { const d = MISSOES.find(x => x.id === m.id); return { prog: Math.floor(m.prog), feito: m.feito, txt: d.txt, alvo: d.alvo, xp: d.xp }; }) };
}
function ranking() {
  return Object.values(perfis).map(p => ({ nick: p.nick, nivel: S.nivelDe(p.xp).nivel, xp: p.xp, abates: p.abates, vitorias: p.vitorias }))
    .sort((a, b) => b.xp - a.xp).slice(0, 10);
}
const enviar = (ws, o) => ws && ws.send(JSON.stringify(o));
function enviarPerfil(p) { if (p.ws) enviar(p.ws, { t: 'perfil', p: resumoPerfil(p.prof) }); }

// o que a sala usa do servidor
const srv = {
  nivel: p => p.bot ? 99 : S.nivelDe(p.prof.xp).nivel,
  xp(p, n) {
    if (!p.prof || n <= 0) return;
    const antes = S.nivelDe(p.prof.xp).nivel; p.prof.xp += n; perfisSujo = true;
    const dep = S.nivelDe(p.prof.xp).nivel;
    if (dep > antes && p.sala) { p.sala.fx({ k: 'msg', id: p.id, txt: `⭐ SUBIU PARA O NÍVEL ${dep}! Título: ${S.tituloDe(dep)}`, big: 1 }); p.sala.fx({ k: 'nivel', id: p.id }); enviarPerfil(p); }
  },
  missao(p, id, n) {
    if (!p.prof) return; checarMissoes(p.prof);
    for (const m of p.prof.missoes.lista) {
      if (m.id !== id || m.feito) continue;
      const d = MISSOES.find(x => x.id === id); m.prog += n; perfisSujo = true;
      if (m.prog >= d.alvo) { m.prog = d.alvo; m.feito = true; if (p.sala) p.sala.fx({ k: 'msg', id: p.id, txt: `✅ Missão concluída: ${d.txt} (+${d.xp} XP)`, big: 1 }); srv.xp(p, d.xp); enviarPerfil(p); }
    }
  },
  contarMorte(p) { p.prof.mortes++; perfisSujo = true; },
  contarAbate(p) { p.prof.abates++; perfisSujo = true; },
  contarRoubo(p, v) { p.prof.roubado += v; perfisSujo = true; },
  contarAssist(p) { if (!p.prof) return; p.prof.assist = (p.prof.assist || 0) + 1; perfisSujo = true; },
  contarLevantar(p) { if (!p.prof) return; p.prof.levantou = (p.prof.levantou || 0) + 1; perfisSujo = true; },
  contarDeposito(p, v) { if (!p.prof || !(v > 0)) return; p.prof.depositado = (p.prof.depositado || 0) + v; p.prof.depositos = (p.prof.depositos || 0) + 1; perfisSujo = true; },
  fimDeGuerra(p, venceu) { p.prof.partidas++; srv.xp(p, 60); if (venceu) { p.prof.vitorias++; srv.xp(p, 150); srv.missao(p, 'vitoria', 1); } perfisSujo = true; salvarPerfis(); enviarPerfil(p); },
  broadcastSala(sala, o) { const s = JSON.stringify(o); for (const p of sala.jogadores.values()) if (p.ws) p.ws.send(s); for (const e of sala.espectadores.values()) if (e.ws) e.ws.send(s); },
  salvarSala,
  erro(p, txt) { enviar(p.ws, { t: 'erro', txt }); },
};

// ---------------- salas (mundos salvos) ----------------
const salas = new Map();      // código -> Sala carregada
let indice = {};              // código -> resumo para a lista de mundos
const LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const arqSala = c => path.join(DIR_SALAS, c + '.json');
function resumoIndice(d) {
  return { codigo: d.codigo, nome: d.nome, criador: d.criador, cfg: d.cfg, guerra: d.mundo.guerra, cofre: d.mundo.cofre.map(Math.floor), ultimo: d.mundo.ultimo,
    membros: Object.values(d.mundo.membros || {}).map(m => m.nick), vitorias: [0, 1].map(t => (d.mundo.historico || []).filter(h => h.venc === t).length) };
}
for (const f of fs.readdirSync(DIR_SALAS)) {
  if (!f.endsWith('.json')) continue;
  try { const d = JSON.parse(fs.readFileSync(path.join(DIR_SALAS, f), 'utf8')); indice[d.codigo] = resumoIndice(d); } catch (e) { console.log('Mundo com defeito ignorado:', f); }
}
function novoCodigo() { let c; do { c = ''; for (let i = 0; i < 5; i++) c += LETRAS[crypto.randomInt(LETRAS.length)]; } while (indice[c]); return c; }
function salvarSala(sala) {
  try { const d = sala.paraSalvar(); gravar(arqSala(sala.codigo), d); indice[sala.codigo] = resumoIndice(d); sala.sujo = false; }
  catch (e) { console.log('Erro ao salvar o mundo', sala.codigo, e.message); }
}
function abrirSala(codigo) {
  codigo = String(codigo || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
  if (salas.has(codigo)) return salas.get(codigo);
  if (!indice[codigo]) return null;
  try { const d = JSON.parse(fs.readFileSync(arqSala(codigo), 'utf8')); const s = new Sala(srv, codigo, d); salas.set(codigo, s); return s; }
  catch (e) { console.log('Não consegui abrir o mundo', codigo, e.message); return null; }
}
function mundosDe(nick) {
  const k = nick.toLowerCase();
  return Object.values(indice).map(r => Object.assign({}, r, { meu: r.criador.toLowerCase() === k, jogou: r.membros.some(n => n.toLowerCase() === k), online: salas.has(r.codigo) ? salas.get(r.codigo).humanos().length : 0 }))
    .filter(r => r.meu || r.jogou).sort((a, b) => b.ultimo - a.ultimo);
}
function enviarMenu(c) { enviar(c, { t: 'menu', mundos: mundosDe(c.nick), ranking: ranking() }); }
setInterval(() => {
  for (const [cod, s] of salas) {
    if (s.sujo) salvarSala(s);
    if (s.semNinguem) { salvarSala(s); salas.delete(cod); }
  }
  salvarPerfis();
}, 20000);

// ---------------- mensagens ----------------
const online = new Set();
function onMsg(c, m) {
  if (m.t === 'entrar') {
    if (c.nick) return;
    const nick = String(m.nick || '').replace(/[<>&"'\\]/g, '').trim().slice(0, 16);
    if (nick.length < 2) { enviar(c, { t: 'erro', txt: 'Escolha um apelido com pelo menos 2 letras.' }); return; }
    // conta ligada a um Google: só entra quem tem a sessão salva por aquele login
    const pk = perfis[nick.toLowerCase()];
    if (pk && pk.google && googleClientId() && !sessaoValida(pk, m.sessao)) { enviar(c, { t: 'protegida', nick: pk.nick, txt: `A conta "${pk.nick}" está ligada a uma conta Google. Clique em "Entrar com Google" para entrar.` }); return; }
    // mesmo apelido entrando de novo (internet piscou, recarregou a página): a conexão antiga sai e a nova assume
    for (const o of [...online]) if (o !== c && o.nick && o.nick.toLowerCase() === nick.toLowerCase()) { try { enviar(o, { t: 'outraAba' }); o.fechar && o.fechar(); } catch (e) { } }
    c.nick = nick; c.prof = perfil(nick); c.prof.nick = nick;
    enviar(c, { t: 'bemvindo', nick });
    enviar(c, { t: 'perfil', p: resumoPerfil(c.prof) });
    if (LINK) enviar(c, { t: 'link', url: LINK });
    enviarMenu(c);
    avisarAmigos(c);
    console.log(`+ ${nick} entrou`);
    return;
  }
  if (m.t === 'p') return; // só mantém a conexão viva
  if (!c.nick) return;
  if (m.t === 'menu') { enviarMenu(c); return; }
  if (m.t === 'criar' || m.t === 'sala') {
    if (c.pl) sairDaSala(c);
    let sala;
    if (m.t === 'criar') {
      const codigo = novoCodigo(), nome = String(m.nome || '').replace(/[<>&"'\\]/g, '').trim().slice(0, 28) || `Mundo de ${c.nick}`;
        const cfg = { tam: [1, 2, 3, 4].includes(m.tam) ? m.tam : 3, meta: S.META.includes(m.meta) ? m.meta : 10000, tempo: [0, 20, 40, 60].includes(m.tempo) ? m.tempo : 0,
          horario: ['ciclo', 'dia', 'tarde', 'noite'].includes(m.horario) ? m.horario : 'ciclo', bots: m.bots !== false, prisao: [1.75, 3, 5, 10].includes(m.prisao) ? m.prisao : 1.75, botNivel: S.BOT_NIVEIS[m.botNivel] ? m.botNivel : 'normal', modo: m.modo === 'treino' ? 'treino' : 'guerra' };
      sala = new Sala(srv, codigo, { nome, criador: c.nick, cfg });
      salas.set(codigo, sala); salvarSala(sala);
      console.log(`* ${c.nick} criou o mundo "${nome}" (código ${codigo})`);
    } else {
      sala = abrirSala(m.codigo);
      if (!sala) { enviar(c, { t: 'erro', txt: 'Não achei nenhum mundo com esse código. Confira as letras.' }); return; }
    }
    if (m.esp) { entrarComoEspectador(c, sala); avisarAmigos(c); return; }
    if (!entrarEmSala(c, sala)) return;
    // o grupo vai junto, no mesmo time
    const g = c.grupo;
    if (g && g.lider === c) for (const o of g.membros) if (o !== c && !o.sala) { if (entrarEmSala(o, sala, c.pl.team)) enviar(o, { t: 'aviso', txt: `Você entrou com o squad no mundo "${sala.nome}"` }); }
    avisarAmigos(c);
    return;
  }
  // trocar dentro da mesma sala: jogador vira espectador (fora da guerra) e espectador volta a jogar
  if (m.t === 'assistir' && c.pl && c.sala && !c.pl.esp) {
    if (c.pl.naPartida) { enviar(c, { t: 'erro', txt: 'Saia da guerra antes de virar espectador.' }); return; }
    const sala = c.sala, velho = c.pl; entrarComoEspectador(c, sala); sala.sair(velho); return;
  }
  if (m.t === 'jogar' && c.pl && c.sala && c.pl.esp) {
    const sala = c.sala, velho = c.pl;
    // entra como jogador ANTES de sair da plateia: assim a sala nunca fica vazia (e não pausa a guerra) na troca
    if (!entrarEmSala(c, sala)) { c.pl = velho; return; }
    sala.sair(velho);
    if (sala.estado === 'jogo') { sala.colocarNaPartida(c.pl); sala.enviarSala(); } // guerra rolando: já entra jogando
    return;
  }
  if (m.t === 'sairsala') { sairDaSala(c); enviarMenu(c); avisarAmigos(c); return; }
  if (onSocial(c, m)) return;
  if (m.t === 'apagar') {
    const r = indice[m.codigo]; if (!r || r.criador.toLowerCase() !== c.nick.toLowerCase()) return;
    const s = salas.get(m.codigo); if (s && !s.semNinguem) { enviar(c, { t: 'erro', txt: 'Tem gente jogando nesse mundo agora.' }); return; }
    salas.delete(m.codigo); delete indice[m.codigo];
    try { fs.renameSync(arqSala(m.codigo), arqSala(m.codigo) + '.apagado'); } catch (e) { }
    enviarMenu(c); return;
  }
  if (c.pl && c.sala) c.sala.onMsg(c.pl, m);
}
function entrarEmSala(c, sala, timePref) {
  const pl = sala.entrar(c, c.prof, timePref);
  if (!pl) { enviar(c, { t: 'erro', txt: 'Esse mundo está cheio.' }); return false; }
  pl.sala = sala; c.pl = pl; c.sala = sala;
  enviar(c, { t: 'nasala', codigo: sala.codigo, id: pl.id });
  sala.enviarSala();
  return true;
}
function entrarComoEspectador(c, sala) {
  const e = sala.entrarEsp(c, c.prof);
  e.sala = sala; c.pl = e; c.sala = sala;
  enviar(c, { t: 'nasala', codigo: sala.codigo, id: e.id, esp: 1 });
  sala.enviarSala();
}
function sairDaSala(c) {
  const s = c.sala, p = c.pl; c.sala = null; c.pl = null;
  if (s && p) { s.sair(p); if (s.semNinguem) salvarSala(s); }
}
function desconectar(c) { online.delete(c); sairDaSala(c); sairDoGrupo(c); salvarPerfis(); if (c.nick) { avisarAmigos(c); console.log(`- ${c.nick} saiu`); } }

// ---------------- amigos e grupo ----------------
const conexao = k => [...online].find(o => o.nick && o.nick.toLowerCase() === k);
function infoJogador(k) {
  const p = perfis[k]; if (!p) return null;
  const o = conexao(k);
  return { nick: p.nick, id: p.id, nivel: S.nivelDe(p.xp).nivel, visual: p.visual, pv: p.pv, online: !!o, onde: !o ? 'Offline' : o.sala ? `Jogando em "${o.sala.nome}"` : 'No lobby', codigo: o && o.sala ? o.sala.codigo : null, grupo: o && o.grupo ? o.grupo.membros.length : 0 };
}
function enviarSocial(c) {
  if (!c || !c.nick) return;
  const p = c.prof, g = c.grupo;
  enviar(c, { t: 'social', amigos: p.amigos.map(infoJogador).filter(Boolean).sort((a, b) => b.online - a.online), pedidos: p.pedidos.map(k => perfis[k] && perfis[k].nick).filter(Boolean),
    grupo: g ? { lider: g.lider.nick, membros: g.membros.map(o => infoJogador(o.nick.toLowerCase())) } : null, convites: (c.convites || []).map(o => o.nick) });
}
function avisarAmigos(c) { if (!c.prof) return; enviarSocial(c); for (const k of c.prof.amigos) enviarSocial(conexao(k)); if (c.grupo) for (const o of c.grupo.membros) enviarSocial(o); }
function sairDoGrupo(c) {
  const g = c.grupo; if (!g) return; c.grupo = null;
  g.membros = g.membros.filter(o => o !== c);
  if (g.lider === c) g.lider = g.membros[0];
  if (g.membros.length <= 1) { for (const o of g.membros) { o.grupo = null; enviarSocial(o); } }
  else for (const o of g.membros) enviarSocial(o);
  enviarSocial(c);
}
function onSocial(c, m) {
  const eu = c.nick.toLowerCase(), p = c.prof; let alvo = String(m.nick || '').trim().toLowerCase();
  const erro = txt => enviar(c, { t: 'erro', txt });
  switch (m.t) {
    case 'visual': p.visual = S.validarCofre(m.v, statsDe(p)); perfisSujo = true; enviar(c, { t: 'perfil', p: resumoPerfil(p) }); avisarAmigos(c); if (c.sala) c.sala.enviarSala(); return true;
    case 'amigoPedir': {
      const achado = acharPerfil(m.nick); if (achado) alvo = achado;
      const q = perfis[alvo];
      if (!q) { erro('Não achei ninguém com esse ID ou apelido. Peça o ID dele (ex.: #4821), que aparece no canto de cima do lobby.'); return true; }
      if (alvo === eu) { erro('Esse é você 😅'); return true; }
      if (p.amigos.includes(alvo)) { erro(`${q.nick} já é seu amigo.`); return true; }
      if (p.pedidos.includes(alvo)) { p.pedidos = p.pedidos.filter(x => x !== alvo); p.amigos.push(alvo); q.amigos.push(eu); q.pedidos = q.pedidos.filter(x => x !== eu); }
      else if (!q.pedidos.includes(eu)) { q.pedidos.push(eu); const o = conexao(alvo); if (o) enviar(o, { t: 'aviso', txt: `👋 ${c.nick} quer ser seu amigo (aba Amigos)` }); }
      perfisSujo = true; enviar(c, { t: 'aviso', txt: `Pedido de amizade enviado para ${q.nick}` }); enviarSocial(c); enviarSocial(conexao(alvo)); return true;
    }
    case 'amigoAceitar': case 'amigoRecusar': {
      if (!p.pedidos.includes(alvo)) return true;
      p.pedidos = p.pedidos.filter(x => x !== alvo);
      if (m.t === 'amigoAceitar' && perfis[alvo]) { if (!p.amigos.includes(alvo)) p.amigos.push(alvo); if (!perfis[alvo].amigos.includes(eu)) perfis[alvo].amigos.push(eu); }
      perfisSujo = true; enviarSocial(c); enviarSocial(conexao(alvo)); return true;
    }
    case 'amigoRemover': p.amigos = p.amigos.filter(x => x !== alvo); if (perfis[alvo]) perfis[alvo].amigos = perfis[alvo].amigos.filter(x => x !== eu); perfisSujo = true; enviarSocial(c); enviarSocial(conexao(alvo)); return true;
    case 'grupoConvidar': {
      const o = conexao(alvo);
      if (!o) { erro('Esse amigo não está online.'); return true; }
      if (c.grupo && c.grupo.membros.length >= 4) { erro('O squad já tem 4 pessoas.'); return true; }
      if (c.grupo && c.grupo.membros.includes(o)) return true;
      o.convites = (o.convites || []).filter(x => x !== c); o.convites.push(c);
      enviar(o, { t: 'convite', de: c.nick }); enviarSocial(o);
      enviar(c, { t: 'aviso', txt: `Convite enviado para ${o.nick}` }); return true;
    }
    case 'grupoAceitar': case 'grupoRecusar': {
      const l = (c.convites || []).find(x => x.nick.toLowerCase() === alvo); c.convites = (c.convites || []).filter(x => x !== l);
      if (!l || !l.aberto || m.t === 'grupoRecusar') { enviarSocial(c); return true; }
      if (c.grupo) sairDoGrupo(c);
      let g = l.grupo; if (!g) { g = l.grupo = { lider: l, membros: [l] }; }
      if (g.membros.length >= 4) { erro('O squad já está cheio.'); enviarSocial(c); return true; }
      g.membros.push(c); c.grupo = g;
      for (const o of g.membros) { enviarSocial(o); if (o !== c) enviar(o, { t: 'aviso', txt: `🎉 ${c.nick} entrou no squad` }); }
      // se o líder já está num mundo, vai junto
      if (g.lider.sala && !c.sala) entrarEmSala(c, g.lider.sala, g.lider.pl && g.lider.pl.team);
      return true;
    }
    case 'grupoSair': sairDoGrupo(c); return true;
    case 'grupoExpulsar': { const g = c.grupo; if (!g || g.lider !== c) return true; const o = g.membros.find(x => x.nick.toLowerCase() === alvo); if (o && o !== c) { sairDoGrupo(o); enviar(o, { t: 'aviso', txt: 'Você saiu do squad' }); } return true; }
    case 'social': enviarSocial(c); return true;
    case 'salaConvidar': { // chama um amigo online para a sala em que você está
      const o = conexao(alvo);
      if (!c.sala) { erro('Entre numa sala primeiro.'); return true; }
      if (!o) { erro('Esse amigo não está online.'); return true; }
      if (o.sala === c.sala) { erro(`${o.nick} já está nesta sala.`); return true; }
      enviar(o, { t: 'conviteSala', de: c.nick, codigo: c.sala.codigo, nome: c.sala.nome });
      enviar(c, { t: 'aviso', txt: `📨 Convite da sala enviado para ${o.nick}` }); return true;
    }
    case 'perfilVisual': p.pv = S.validarPerfilVisual(m.pv, statsDe(p)); perfisSujo = true; enviar(c, { t: 'perfil', p: resumoPerfil(p) }); avisarAmigos(c); return true;
    case 'verPerfil': {
      const k = acharPerfil(m.nick) || alvo, q = perfis[k]; if (!q) { erro('Não achei esse jogador.'); return true; }
      const nv = S.nivelDe(q.xp).nivel, o = conexao(k);
      enviar(c, { t: 'perfilDe', p: { nick: q.nick, id: q.id, nivel: nv, titulo: S.tituloDe(nv), visual: q.visual, pv: q.pv, ...estatisticas(q), amigo: p.amigos.includes(k), eu: k === eu, online: !!o, google: !!q.google } });
      return true;
    }
    case 'sairConta': if (m.tudo) { p.sessoes = []; perfisSujo = true; } else if (m.sessao) { const h = hashSessao(m.sessao); p.sessoes = (p.sessoes || []).filter(x => x.h !== h); perfisSujo = true; } return true;
  }
  return false;
}

// ---------------- login com a conta Google (Google Identity Services) ----------------
// O Client ID fica FORA do código: variável GOOGLE_CLIENT_ID ou o arquivo google-client-id.txt na pasta do jogo.
// Passo a passo em docs/LOGIN-GOOGLE.md. Sem Client ID, o login por apelido continua como sempre.
const ARQ_GOOGLE = path.join(__dirname, 'google-client-id.txt');
function googleClientId() {
  let id = String(process.env.GOOGLE_CLIENT_ID || '').trim();
  if (!id) { try { id = fs.readFileSync(ARQ_GOOGLE, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).map(l => l.trim()).find(l => l && !l.startsWith('#')) || ''; } catch (e) { id = ''; } }
  return /^[\w.-]+\.apps\.googleusercontent\.com$/.test(id) ? id : '';
}
let chavesGoogle = { lista: [], ate: 0 };
async function pegarChavesGoogle(forcar) {
  if (!forcar && chavesGoogle.ate > Date.now() && chavesGoogle.lista.length) return chavesGoogle.lista;
  const r = await fetch(process.env.CERCO_GOOGLE_CERTS || 'https://www.googleapis.com/oauth2/v3/certs'); // a variável só serve para teste
  if (!r.ok) throw new Error('Google não respondeu as chaves (' + r.status + ')');
  const j = await r.json(), m = /max-age=(\d+)/.exec(r.headers.get('cache-control') || '');
  chavesGoogle = { lista: j.keys || [], ate: Date.now() + (m ? +m[1] : 3600) * 1000 };
  return chavesGoogle.lista;
}
const b64url = s => Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64');
// confere o "ID token" (JWT RS256) com as chaves públicas do Google, sem biblioteca nenhuma
async function verificarTokenGoogle(token) {
  const cid = googleClientId(); if (!cid) throw new Error('O login com Google ainda não foi configurado neste servidor.');
  const partes = String(token || '').split('.'); if (partes.length !== 3) throw new Error('Token inválido.');
  const cab = JSON.parse(b64url(partes[0]).toString('utf8')), dados = JSON.parse(b64url(partes[1]).toString('utf8'));
  if (cab.alg !== 'RS256') throw new Error('Token com assinatura desconhecida.');
  let jwk = (await pegarChavesGoogle()).find(k => k.kid === cab.kid);
  if (!jwk) jwk = (await pegarChavesGoogle(true)).find(k => k.kid === cab.kid); // o Google troca as chaves de tempos em tempos
  if (!jwk) throw new Error('Chave do Google não encontrada.');
  const chave = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  if (!crypto.verify('RSA-SHA256', Buffer.from(partes[0] + '.' + partes[1]), chave, b64url(partes[2]))) throw new Error('Assinatura do Google não confere.');
  if (!['accounts.google.com', 'https://accounts.google.com'].includes(dados.iss)) throw new Error('Token não veio do Google.');
  if (dados.aud !== cid) throw new Error('Token feito para outro Client ID.');
  if (!(dados.exp * 1000 > Date.now() - 60000)) throw new Error('Login expirado. Tente de novo.');
  if (!dados.sub) throw new Error('Token sem conta.');
  return dados;
}
// sessão salva no navegador depois do login com Google (guardamos só o resumo/hash dela)
const hashSessao = s => crypto.createHash('sha256').update(String(s)).digest('hex');
function sessaoValida(p, s) { if (!s || !p.sessoes) return false; const h = hashSessao(s); return p.sessoes.some(x => x.h === h); }
function novaSessao(p) { const s = crypto.randomBytes(24).toString('base64url'); p.sessoes = (p.sessoes || []).concat({ h: hashSessao(s), em: Date.now() }).slice(-8); perfisSujo = true; return s; }
const limpaNick = n => String(n || '').replace(/[<>&"'\\#]/g, '').trim().slice(0, 16);
async function loginGoogle(corpo) {
  const d = await verificarTokenGoogle(corpo.credential);
  let k = Object.keys(perfis).find(x => perfis[x].google === d.sub);
  if (!k) {
    const nick = limpaNick(corpo.nick);
    if (!nick) return { novo: true, nome: limpaNick(d.given_name || d.name || '') };
    if (nick.length < 2) return { erro: 'O apelido precisa ter pelo menos 2 letras.' };
    k = nick.toLowerCase();
    if (perfis[k] && perfis[k].google) return { erro: `O apelido "${perfis[k].nick}" já está ligado a outra conta Google. Escolha outro.` };
    const novo = !perfis[k];
    const p = perfil(nick); p.google = d.sub; p.googleEmail = d.email || ''; perfisSujo = true;
    console.log(`* ${p.nick} ${novo ? 'criou a conta' : 'ligou o apelido'} com Google`);
  }
  const p = perfis[k]; if (d.email) p.googleEmail = d.email;
  const sessao = novaSessao(p); salvarPerfis();
  // quem já está conectado com esse apelido recebe a novidade (aparece no perfil na hora)
  const o = conexao(k); if (o) enviar(o, { t: 'perfil', p: resumoPerfil(p) });
  return { ok: true, nick: p.nick, sessao };
}
function lerCorpo(req, max) {
  return new Promise((ok, falha) => { let n = 0; const partes = []; req.on('data', ch => { n += ch.length; if (n > max) { falha(new Error('grande demais')); req.destroy(); } else partes.push(ch); }); req.on('end', () => ok(Buffer.concat(partes).toString('utf8'))); req.on('error', falha); });
}
function api(req, res, u) {
  const json = (cod, o) => { res.writeHead(cod, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)); };
  if (u === '/api/config' && req.method === 'GET') { json(200, { google: googleClientId() }); return; }
  if (u === '/api/google' && req.method === 'POST') {
    lerCorpo(req, 16384).then(t => loginGoogle(JSON.parse(t || '{}'))).then(r => json(200, r)).catch(e => json(200, { erro: e.message || 'Não deu para entrar com Google.' }));
    return;
  }
  json(404, { erro: 'não existe' });
}

// ---------------- WebSocket mínimo (sem bibliotecas) ----------------
const CAUDA_ZIP = Buffer.from([0, 0, 0xff, 0xff]);
function aceitarWS(req, sock) {
  const key = req.headers['sec-websocket-key'];
  if (!key) { sock.destroy(); return; }
  const acc = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  // compressão (permessage-deflate): o navegador oferece e já descomprime sozinho. O retrato do jogo (~2,5 KB,
  // 30 vezes por segundo para cada jogador) fica ~2,5x menor: menos upload no PC que hospeda, menos travada.
  const ext = String(req.headers['sec-websocket-extensions'] || ''), zip = /permessage-deflate/i.test(ext);
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + acc + '\r\n' +
    (zip ? 'Sec-WebSocket-Extensions: permessage-deflate; server_no_context_takeover; client_no_context_takeover\r\n' : '') + '\r\n');
  sock.setNoDelay(true);
  const c = {
    nick: null, pl: null, sala: null, aberto: true, buf: Buffer.alloc(0), zip,
    send(str) {
      if (!this.aberto) return;
      let d = Buffer.from(str), b0 = 0x81;
      if (zip && d.length > 160) { const z = zlib.deflateRawSync(d, { level: 3, finishFlush: zlib.constants.Z_SYNC_FLUSH }); d = z.subarray(0, z.length - 4); b0 = 0xC1; }
      let h;
      if (d.length < 126) h = Buffer.from([b0, d.length]);
      else if (d.length < 65536) { h = Buffer.alloc(4); h[0] = b0; h[1] = 126; h.writeUInt16BE(d.length, 2); }
      else { h = Buffer.alloc(10); h[0] = b0; h[1] = 127; h.writeBigUInt64BE(BigInt(d.length), 2); }
      try { sock.write(Buffer.concat([h, d])); } catch (e) { }
    },
  };
  online.add(c);
  const fechar = () => { if (!c.aberto) return; c.aberto = false; desconectar(c); try { sock.destroy(); } catch (e) { } };
  c.fechar = fechar; c.visto = Date.now();
  // batimento: o servidor manda "ping" a cada 10 s; quem não responde nada em 35 s caiu de verdade
  c.ping = () => { if (Date.now() - c.visto > 35000) { fechar(); return; } c.pingEm = Date.now(); try { sock.write(Buffer.from([0x89, 0])); } catch (e) { } };
  setTimeout(() => c.aberto && c.ping(), 1500); // primeira medição do ping logo ao entrar
  sock.on('data', ch => {
    c.visto = Date.now();
    c.buf = Buffer.concat([c.buf, ch]);
    while (c.buf.length >= 2) {
      const op = c.buf[0] & 15, masked = c.buf[1] & 128, rsv1 = c.buf[0] & 0x40;
      let len = c.buf[1] & 127, off = 2;
      if (len === 126) { if (c.buf.length < 4) return; len = c.buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (c.buf.length < 10) return; len = Number(c.buf.readBigUInt64BE(2)); off = 10; }
      if (len > 1e6) { fechar(); return; }
      const mOff = off; if (masked) off += 4;
      if (c.buf.length < off + len) return;
      const pl = Buffer.from(c.buf.subarray(off, off + len));
      if (masked) { const mk = c.buf.subarray(mOff, mOff + 4); for (let i = 0; i < pl.length; i++) pl[i] ^= mk[i & 3]; }
      c.buf = c.buf.subarray(off + len);
      if (op === 8) { fechar(); return; }
      if (op === 10) { if (c.pingEm) { const r = Date.now() - c.pingEm; c.rtt = c.rtt ? c.rtt * 0.6 + r * 0.4 : r; c.pingEm = 0; } continue; } // pong: mede o ping
      if (op === 9) { try { sock.write(Buffer.concat([Buffer.from([0x8A, pl.length]), pl])); } catch (e) { } continue; }
      if (op === 1) { let m; try { const txt = rsv1 ? zlib.inflateRawSync(Buffer.concat([pl, CAUDA_ZIP]), { finishFlush: zlib.constants.Z_SYNC_FLUSH }) : pl; m = JSON.parse(txt.toString('utf8')); } catch (e) { continue; } try { onMsg(c, m); } catch (e) { console.log('Erro:', e.stack); } }
    }
  });
  sock.on('close', fechar); sock.on('error', fechar);
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.ogg': 'audio/ogg', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webp': 'image/webp', '.woff2': 'font/woff2' };
// arquivos ficam na memória (e compactados quando é texto/modelo); o navegador guarda imagens, modelos e sons
const zlib = require('zlib'), cacheArq = new Map();
const COMPACTA = new Set(['.html', '.js', '.mjs', '.css', '.gltf', '.bin', '.json', '.txt', '.svg', '.glb']), GUARDA = new Set(['.png', '.jpg', '.webp', '.glb', '.gltf', '.bin', '.ogg', '.mjs']);
// compacta em segundo plano (zlib.gzip usa as threads do libuv): gzipSync parava o servidor inteiro, e numa
// CPU fraca (plano grátis do Render, 0,1 CPU) o carro de 11 MB congelava as partidas por vários segundos.
// Pedidos do mesmo arquivo enquanto ele compacta esperam juntos (compacta uma vez só).
const lendo = new Map();
function lerArq(f, cb) {
  fs.stat(f, (e, st) => {
    if (e || !st.isFile()) return cb(e || new Error('não é arquivo'));
    const c = cacheArq.get(f); if (c && c.mtime === st.mtimeMs) return cb(null, c);
    const fila = lendo.get(f); if (fila) { fila.push(cb); return; }
    lendo.set(f, [cb]);
    const fim = (e2, item) => { const l = lendo.get(f) || []; lendo.delete(f); if (item) cacheArq.set(f, item); for (const k of l) k(e2, item); };
    fs.readFile(f, (e2, data) => {
      if (e2) return fim(e2);
      const ext = path.extname(f), item = { data, mtime: st.mtimeMs, etag: '"' + st.size.toString(36) + '-' + Math.floor(st.mtimeMs).toString(36) + '"', ext };
      if (!COMPACTA.has(ext) || data.length <= 1024) return fim(null, item);
      // gzip para todos e brotli (uns 15% menor nos arquivos grandes: física, animações, equipamentos) para quem aceita.
      // Brotli no nível 5: quase o tamanho do nível 9 gastando um quarto da CPU (o servidor grátis tem pouca CPU).
      zlib.gzip(data, { level: 6 }, (er, gz) => {
        item.gz = !er && gz.length <= data.length * 0.9 ? gz : null;
        if (!item.gz) return fim(null, item);
        zlib.brotliCompress(data, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: data.length } }, (eb, br) => { item.br = !eb && br.length < item.gz.length ? br : null; fim(null, item); });
      });
    });
  });
}
// os maiores arquivos já ficam prontos (lidos e compactados) logo que o servidor liga
const PESADOS = ['modelos/real/carro_conceito/CarConcept.glb', 'modelos/personagens/animacoes.glb', 'lib/three.min.js', 'lib/rapier.mjs', 'index.html'];
function aquecerCache() { for (const a of PESADOS) lerArq(path.join(PUB, a), () => {}); }
const servidor = http.createServer((req, res) => {
  let u; try { u = decodeURIComponent((req.url || '/').split('?')[0]); } catch (e) { res.writeHead(400); res.end(); return; }
  if (u === '/saude') { res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(respostaSaude()); return; }
  if (u.startsWith('/api/')) { api(req, res, u); return; }
  if (u === '/') u = '/index.html';
  const f = path.normalize(path.join(PUB, u));
  if (!f.startsWith(PUB)) { res.writeHead(403); res.end(); return; }
  lerArq(f, (err, it) => {
    if (err) { res.writeHead(404); res.end('Não encontrado'); return; }
    const cab = { 'Content-Type': MIME[it.ext] || 'application/octet-stream', 'ETag': it.etag, 'Cache-Control': GUARDA.has(it.ext) ? 'max-age=604800' : 'no-cache', 'Vary': 'Accept-Encoding' };
    if (req.headers['if-none-match'] === it.etag) { res.writeHead(304, cab); res.end(); return; }
    const ae = req.headers['accept-encoding'] || '';
    if (it.br && /\bbr\b/.test(ae)) { cab['Content-Encoding'] = 'br'; res.writeHead(200, cab); res.end(it.br); return; }
    if (it.gz && /\bgzip\b/.test(ae)) { cab['Content-Encoding'] = 'gzip'; res.writeHead(200, cab); res.end(it.gz); return; }
    res.writeHead(200, cab); res.end(it.data);
  });
});
servidor.on('upgrade', (req, sock) => aceitarWS(req, sock));
servidor.on('error', e => {
  if (e.code === 'EADDRINUSE') {
    console.log(`\n  O jogo JÁ ESTÁ ABERTO em outra janela preta (a porta ${PORTA} está em uso).`);
    console.log('  Feche as outras janelas pretas do CERCO e abra o JOGAR.bat de novo,');
    console.log(`  ou só abra no navegador: http://localhost:${PORTA}\n`);
    if (process.argv.includes('--abrir') && process.platform === 'win32') abrirNavegador(`http://localhost:${PORTA}`);
  } else console.log('\n  Erro ao ligar o servidor:', e.message, '\n');
  process.exitCode = 1;
});

setInterval(() => { for (const c of [...online]) if (c.ping) c.ping(); }, 10000);
// ---------------- saúde do servidor (GET /saude) ----------------
// mede engasgos: quanto o relógio do servidor atrasou (CPU estrangulada, coleta de lixo, disco) e quanto CPU
// os ticks gastam por segundo. No Render os engasgos também aparecem no log ("servidor engasgou").
const saude = { desde: new Date().toISOString(), engasgos: 0, piorMs: 0, ultimos: [], cpuTicksMsPorSeg: 0 };
{
  let esperado = performance.now() + 100;
  setInterval(() => {
    const ag = performance.now(), atraso = ag - esperado; esperado = ag + 100;
    if (atraso > saude.piorMs) saude.piorMs = Math.round(atraso);
    if (atraso > 100) {
      saude.engasgos++; saude.ultimos.push([new Date().toISOString().slice(11, 19), Math.round(atraso)]); if (saude.ultimos.length > 30) saude.ultimos.shift();
      if (atraso > 250) console.log(`  ⚠ servidor engasgou ${Math.round(atraso)} ms`);
    }
  }, 100);
}
let cpuTicks = 0, cpuDesde = Date.now();
let ultimo = process.hrtime.bigint(), acum = 0;
setInterval(() => {
  const agora = process.hrtime.bigint(); acum += Number(agora - ultimo) / 1e9; ultimo = agora;
  if (acum > S.DT * 4) acum = S.DT * 4;
  while (acum >= S.DT) { acum -= S.DT; for (const s of salas.values()) { try { s.tick(); } catch (e) { console.log('Erro no jogo:', e.stack); } } }
  cpuTicks += Number(process.hrtime.bigint() - agora) / 1e6;
  if (Date.now() - cpuDesde >= 5000) { saude.cpuTicksMsPorSeg = Math.round(cpuTicks / ((Date.now() - cpuDesde) / 1000)); cpuTicks = 0; cpuDesde = Date.now(); }
}, 1000 / S.TICK / 2);
function respostaSaude() {
  const m = process.memoryUsage(), jog = [...salas.values()].reduce((n, s) => n + s.naPartida().filter(p => !p.bot).length, 0);
  return JSON.stringify(Object.assign({ online: online.size, salas: salas.size, jogandoAgora: jog, memoriaMB: Math.round(m.rss / 1048576) }, saude), null, 1);
}

// espera a física 3D carregar (~0,2 s) antes de abrir as portas: nenhuma partida começa sem ela
fisicaPronta.then(() => servidor.listen(PORTA, '0.0.0.0', () => {
  console.log('\n  ==========================================');
  console.log('   CERCO: Guerra de Quadrilhas (servidor)');
  console.log('  ==========================================');
  console.log(`\n  Você abre:        http://localhost:${PORTA}`);
  for (const lst of Object.values(os.networkInterfaces())) for (const a of lst || []) if (a.family === 'IPv4' && !a.internal) console.log(`  Amigos abrem:     http://${a.address}:${PORTA}${a.address.startsWith('26.') ? '   <- Radmin VPN' : ''}`);
  console.log(`\n  Mundos salvos: ${Object.keys(indice).length}. Deixe esta janela aberta enquanto jogam.\n`);
  if (process.argv.includes('--abrir') && process.platform === 'win32') abrirNavegador(`http://localhost:${PORTA}`);
  if (!process.argv.includes('--sem-link')) criarLink();
  aquecerCache();
}));
// ---------------- link público para os amigos (Cloudflare Tunnel, grátis e sem conta) ----------------
// gera um endereço https://....trycloudflare.com que leva direto para este jogo. Muda a cada vez que abre.
let LINK = '', tunel = null;
function criarLink(tentativa = 1) {
  const exe = path.join(__dirname, 'ferramentas', process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared');
  if (!fs.existsSync(exe)) return;
  console.log('  Gerando o link para os amigos...');
  const cp = require('child_process');
  tunel = cp.spawn(exe, ['tunnel', '--no-autoupdate', '--url', `http://localhost:${PORTA}`], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let achou = false;
  const ler = buf => {
    const m = String(buf).match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
    if (!m || achou) return;
    achou = true; LINK = m[0];
    console.log('\n  ##########################################################');
    console.log('   LINK PARA OS AMIGOS (mande no WhatsApp ou no Discord):');
    console.log(`   ${LINK}`);
    console.log('   (já foi copiado: é só colar)');
    console.log('  ##########################################################\n');
    if (process.platform === 'win32') { try { const clip = cp.spawn('clip', [], { windowsHide: true }); clip.stdin.end(LINK); } catch (e) { } }
    for (const c of online) if (c.nick) enviar(c, { t: 'link', url: LINK });
  };
  tunel.stdout.on('data', ler); tunel.stderr.on('data', ler);
  tunel.on('exit', () => {
    tunel = null; if (LINK) { LINK = ''; for (const c of online) if (c.nick) enviar(c, { t: 'link', url: '' }); }
    if (tentativa < 3) { console.log('  O link caiu. Tentando de novo...'); setTimeout(() => criarLink(tentativa + 1), 5000); }
    else console.log('  Não deu para criar o link agora (sem internet?). Os amigos ainda podem entrar pelo Radmin VPN.');
  });
}
process.on('exit', () => { try { if (tunel) tunel.kill(); } catch (e) { } });
// abre Chrome ou Edge sem o limite de FPS do navegador (cai no navegador padrão se não achar)
function abrirNavegador(url) {
  const env = process.env, locais = [
    [env['ProgramFiles'], 'Google\\Chrome\\Application\\chrome.exe'], [env['ProgramFiles(x86)'], 'Google\\Chrome\\Application\\chrome.exe'], [env.LOCALAPPDATA, 'Google\\Chrome\\Application\\chrome.exe'],
    [env['ProgramFiles(x86)'], 'Microsoft\\Edge\\Application\\msedge.exe'], [env['ProgramFiles'], 'Microsoft\\Edge\\Application\\msedge.exe']];
  const exe = locais.filter(([a]) => a).map(([a, b]) => path.join(a, b)).find(p => fs.existsSync(p));
  const cp = require('child_process');
  if (!exe) { cp.exec(`start "" ${url}`); return; }
  const perfil = path.join(env.LOCALAPPDATA || DADOS, 'CERCO-navegador');
  cp.spawn(exe, ['--user-data-dir=' + perfil, '--disable-frame-rate-limit', '--disable-gpu-vsync', '--ignore-gpu-blocklist', '--start-maximized', '--app=' + url], { detached: true, stdio: 'ignore' }).unref();
}
function salvarTudo() { for (const s of salas.values()) salvarSala(s); perfisSujo = true; salvarPerfis(); }
process.on('SIGINT', () => { salvarTudo(); process.exit(0); });
process.on('SIGBREAK', () => { salvarTudo(); process.exit(0); });
process.on('SIGHUP', () => { salvarTudo(); process.exit(0); }); // janela preta fechada no Windows
process.on('exit', () => { try { for (const s of salas.values()) if (s.sujo) salvarSala(s); } catch (e) { } });
