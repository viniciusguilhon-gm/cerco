// teste automático do servidor (roda no npm test e na Action do GitHub)
{ const log0 = console.log; console.log = (...a) => { if (String(a[0]).startsWith('ERRO')) process.exitCode = 1; log0(...a); }; }
const { Sala } = require(require('path').join(__dirname, '..', 'sala.js'));
const S = require(require('path').join(__dirname, '..', 'public', 'shared.js'));
const srv = { nivel: () => 99, xp() {}, missao() {}, contarMorte() {}, contarAbate() {}, contarRoubo() {}, fimDeGuerra() {}, broadcastSala() {}, salvarSala() {}, erro() {} };
const ok = (c, m) => console.log(c ? 'OK  ' : 'ERRO', m);
const T = S.TILE;
// corredor E–O livre e plano (o mapa novo tem morro/árvore onde os testes antigos fixavam 40,27)
const corredorEO = (mapa, n = 28) => {
  const livre = (tx, ty) => tx > 1 && ty > 1 && tx < S.W - 2 && ty < S.H - 2 && !mapa.solid[S.I(tx, ty)] && !(mapa.andar && mapa.andar[S.I(tx, ty)]) && mapa.floor[S.I(tx, ty)] !== S.CHAO.AGUA;
  for (let ty = 8; ty < S.H - 8; ty++) for (let tx = 8; tx < S.W - n - 8; tx++) {
    let bom = true, h0 = S.alturaEm(mapa, tx * T + 20, ty * T + 20);
    for (let k = 0; k <= n && bom; k++) { if (!livre(tx + k, ty) || !livre(tx + k, ty - 1) || !livre(tx + k, ty + 1)) bom = false; else if (Math.abs(S.alturaEm(mapa, (tx + k) * T + 20, ty * T + 20) - h0) > 4) bom = false; }
    if (bom) return [tx, ty];
  }
  return [10, 10];
};
// 1) caixas sorteadas: diferentes a cada partida, espalhadas, nenhuma em parede/água/base
{
  const a = new Sala(srv, 'A', { nome: 't', criador: 'x', cfg: { tam: 1, meta: 99999, bots: true } }); a.comecar();
  const b = new Sala(srv, 'B', { nome: 't', criador: 'x', cfg: { tam: 1, meta: 99999, bots: true } }); b.comecar();
  const iguais = a.caixas.filter((c, i) => c.x === b.caixas[i].x && c.y === b.caixas[i].y).length;
  ok(iguais < 3, `caixas mudam de lugar entre partidas (${iguais}/${a.caixas.length} iguais)`);
  let ruins = 0; for (const c of a.caixas) if (!a.lugarLivreCaixa(Math.floor(c.x / T), Math.floor(c.y / T))) ruins++;
  ok(!ruins, `nenhuma caixa em parede, água ou base (${ruins} ruins)`);
  // espalhamento: o loot comum fica no chão (pega com F) e cobre o mapa todo; as caixas são só as especiais
  const reg = new Set(a.chao.map(l => Math.floor(l.x / S.MW * 4) + ',' + Math.floor(l.y / S.MH * 3)));
  ok(reg.size >= 11 && a.caixas.length === S.N_CAIXAS && a.caixas.every(c => c.rar === 3 || c.rar === 4), `loot do chão espalhado: ${reg.size}/12 regiões do mapa (${a.chao.length} itens) · ${a.caixas.length} caixas especiais (épicas e lendárias)`);
  // as caixas de dentro das casas ficam juntas de propósito (loot de casa); a distância vale para as de fora
  const m0 = a.mapa, deFora = a.caixas.filter(c => m0.floor[S.I(Math.floor(c.x / T), Math.floor(c.y / T))] !== S.CHAO.CASA);
  let dmin = 1e9; for (const c of deFora) for (const d of deFora) if (c !== d) dmin = Math.min(dmin, Math.hypot(c.x - d.x, c.y - d.y));
  ok(dmin >= 110, `distância mínima entre caixas ${Math.round(dmin * S.ESC)} m`);
  // abrir: volta em outro lugar
  const [p] = [...a.jogadores.values()]; const c = a.caixas[0], x0 = c.x, y0 = c.y; a.abrirCaixa(p, c);
  ok(c.x !== x0 || c.y !== y0, 'caixa aberta volta em outro lugar');
}
// 2) mochila zera a cada partida nova e a cada guerra nova
{
  const s = new Sala(srv, 'C', { nome: 't', criador: 'x', cfg: { tam: 1, meta: 99999, bots: true } });
  s.mundo.membros.vini = { nick: 'vini', team: 0, inv: (() => { const v = S.novoInv(); v[1] = S.novaArma('sniper', 4); return v; })(), eq: { colete: { d: 80, r: 3 } }, cash: 5000 };
  s.comecar();
  const p = s.novoJogador('vini', false, 0); p.ws = { send() {} }; s.colocarNaPartida(p);
  ok(!p.inv.some(x => x && x.id === 'sniper') && p.cash === 100 && !p.eq.colete, `partida nova: mochila do zero (cash ${p.cash}, arma ${p.inv[0] && p.inv[0].id})`);
  const amigo = s.novoJogador('amigo', false, 1); amigo.ws = { send() {} }; s.colocarNaPartida(amigo); p.inv[1] = S.novaArma('rifle', 2); p.cash = 900; s.sair(p);
  const p2 = s.novoJogador('vini', false, 0); p2.ws = { send() {} }; s.colocarNaPartida(p2);
  ok(p2.inv.some(x => x && x.id === 'rifle') && p2.cash === 900, 'caiu e voltou na MESMA partida: recupera a mochila');
  s.fimGuerra(1); ok(!s.mundo.membros.vini.inv && s.mundo.membros.vini.cash === 0, 'fim da guerra: mochila apagada para o próximo round');
}
// 3) granada: alcance olhando reto e dano em quem está perto
{
  const s = new Sala(srv, 'G', { nome: 't', criador: 'x', cfg: { tam: 1, meta: 99999, bots: true } }); s.comecar();
  const [a, b] = [...s.jogadores.values()]; for (const q of [a, b]) { q.bot = false; q.inp = {}; }
  const [gx, gy] = corredorEO(s.mapa, 28);
  a.x = gx * T + 20; a.y = gy * T + 20; a.ang = 0; a.pitch = 0; a.vx = a.vy = 0; s.t = 60;
  a.inv[2] = null; S.guardar(a.inv, 'granada', 3); a.sel = a.inv.findIndex(x => x && x.id === 'granada'); a.proxTiro = 0; s.usarItem(a);
  const g = s.granadas[0]; let maxX = 0;
  for (let i = 0; i < 30 * 3 && s.granadas.length; i++) { s.atualizarGranadas(); if (s.granadas[0]) maxX = s.granadas[0].x; s.fxs = []; }
  const alc = (maxX - a.x) * S.ESC;
  ok(alc > 15, `granada olhando reto vai ${alc.toFixed(1)} m (antes ~7 m)`);
  // explosão: alvo a 4 m de onde estourou, atrás de uma árvore/fumaça não importa
  b.x = maxX + 130; b.y = a.y; b.hp = 100; b.eq = { colete: null, capacete: null }; b.vivo = true;
  s.fumacas.push({ x: maxX + 60, y: a.y, fim: s.t + 10 });
  s.explosao(maxX, a.y, S.GRANADA.raio, S.GRANADA.dano, 260, a.team, a.id, false);
  ok(b.hp < 100 || b.estado === 'caido', `explosão a 4 m fere mesmo com fumaça no meio (hp ${Math.round(b.hp)}, ${b.estado || 'em pé'})`);
}
// 4) partida 4x4 de 3 min sem erro
{
  const s = new Sala(srv, 'T', { nome: 't', criador: 'x', cfg: { tam: 4, meta: 99999, bots: true } }); s.comecar(); let erros = 0, ms = 0;
  for (let i = 0; i < 30 * 180; i++) { const t0 = process.hrtime.bigint(); try { s.tick(); s.snapshot && s.snapshot(); } catch (e) { erros++; if (erros < 2) console.log(e.stack.split('\n').slice(0, 3).join(' | ')); } ms += Number(process.hrtime.bigint() - t0) / 1e6; s.fxs = []; s.tcs = []; }
  ok(!erros, `partida 4x4 de 3 min sem erro (${(ms / 5400).toFixed(3)} ms por passo, ${[...s.jogadores.values()].reduce((x, p) => x + p.stats.abates, 0)} abates)`);
}
