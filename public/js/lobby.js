'use strict';
// CERCO: lobby (Início, Cofre, Amigos, Perfil, Missões, Mundos), Configurações e login com Google.
(() => {
const LB = window.LB = {};
const e$ = s => document.querySelector(s), eA = s => [...document.querySelectorAll(s)];
const escH = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const din = n => '$' + Math.floor(n || 0).toLocaleString('pt-BR');
let aba = 'inicio', social = { amigos: [], pedidos: [], grupo: null, convites: [] };
let catCofre = 'traje', itemSel = null, previa = null, perfilVendo = null, perfilDe = null;
J.mundoSel = localStorage.getItem('cerco_mundo') || '';

function toast(txt) { const d = document.createElement('div'); d.textContent = txt; e$('#toast').appendChild(d); setTimeout(() => d.remove(), 3500); }
LB.toast = toast;
// estatísticas que liberam itens (as minhas)
const meusNumeros = () => { const p = J.perfil || {}; return { nivel: p.nivel || 1, abates: p.abates || 0, vitorias: p.vitorias || 0, depositado: p.depositado || 0, levantou: p.levantou || 0, assist: p.assist || 0 }; };
// avatar com moldura (e nível / bolinha de online)
function avatar(pv, nivel, t, online) {
  const a = S.AVATARES.find(x => x.id === (pv && pv.avatar)) || S.AVATARES[0], m = S.MOLDURAS.find(x => x.id === (pv && pv.moldura)) || S.MOLDURAS[0];
  return `<div class="ava" style="--mold:${m.cor};${t ? `--t:${t}px` : ''}"><span>${a.ic}</span>${nivel != null ? `<em>${nivel}</em>` : ''}${online ? '<i class="on"></i>' : ''}</div>`;
}

// ---------------- abas ----------------
LB.abrirAba = function (a, extra) {
  if (a !== 'cofre') previa = null;
  aba = a;
  e$('#menu').classList.toggle('painel', a !== 'inicio');
  eA('.lbAbas button').forEach(b => b.classList.toggle('on', b.dataset.aba === a));
  eA('#menu .aba').forEach(x => x.classList.toggle('on', x.id === 'aba-' + a));
  if (a === 'amigos') J.enviar({ t: 'social' });
  if (a === 'perfil') { perfilVendo = extra || null; perfilDe = null; if (perfilVendo) J.enviar({ t: 'verPerfil', nick: perfilVendo }); }
  modo3d(); render();
};
function modo3d() {
  if (!window.L3) return;
  L3.modo(aba === 'cofre' ? (catCofre === 'arma' ? 'arma' : 'cofre') : aba === 'inicio' ? 'jogar' : 'painel');
  L3.virar && L3.virar(aba === 'cofre' && catCofre === 'mochila' ? Math.PI : 0);
}
eA('#menu [data-aba]').forEach(b => b.onclick = () => {
  if (b.dataset.cat) { catCofre = b.dataset.cat; itemSel = null; }
  LB.abrirAba(b.dataset.aba === aba && !b.dataset.cat ? 'inicio' : b.dataset.aba);
});
eA('[data-voltar]').forEach(b => b.onclick = () => LB.abrirAba('inicio'));
eA('[data-fechar]').forEach(b => b.onclick = () => e$('#' + b.dataset.fechar).classList.remove('on'));
eA('.modal').forEach(m => m.addEventListener('pointerdown', ev => { if (ev.target === m) m.classList.remove('on'); }));
const abrirMundos = () => { e$('#modalMundos').classList.add('on'); setTimeout(() => e$('#cNome').focus(), 50); };
e$('#btCriarSala').onclick = abrirMundos; e$('#btCriarSala2').onclick = abrirMundos;
e$('#lbNovidade').onclick = () => e$('#modalNovidades').classList.add('on');
e$('#btGesto').onclick = () => { L3.gesto && L3.gesto(); };
e$('#btCfg').onclick = () => LB.abrirCfg(); e$('#btCfg2').onclick = () => LB.abrirCfg();
e$('#lbPerfil').onclick = () => LB.abrirAba('perfil');

LB.receber = function (m) {
  if (m.t === 'social') { social = m; render(); if (e$('#modalChamar') && e$('#modalChamar').classList.contains('on')) renderChamar(); }
  else if (m.t === 'aviso') toast(m.txt);
  else if (m.t === 'convite') mostrarConvite(m.de);
  else if (m.t === 'conviteSala') mostrarConviteSala(m);
  else if (m.t === 'perfilDe') { if (perfilVendo && m.p.nick.toLowerCase() === perfilVendo.toLowerCase()) { perfilDe = m.p; render(); } }
  else if (m.t === 'protegida') { if (J.tela !== 'login' && J.trocarNome) J.trocarNome(); e$('#erroLogin').textContent = m.txt; const g = e$('#googleLogin'); if (g) { g.style.display = ''; g.classList.add('chama'); } }
};
LB.atualizar = () => render();
function souLider() { return !social.grupo || social.grupo.lider.toLowerCase() === (J.nick || '').toLowerCase(); }
function noGrupo(nick) { return !!social.grupo && social.grupo.membros.some(x => x.nick.toLowerCase() === nick.toLowerCase()); }

function render() {
  if (!J.perfil) return;
  // monta o mapa do jogo em segundo plano enquanto a pessoa está no lobby (JOGAR fica instantâneo)
  if (!LB._preparou && window.W3 && W3.construir) { LB._preparou = true; setTimeout(() => { if (J.tela === 'menu' || J.tela === 'sala') W3.construir(); else LB._preparou = false; }, 2500); }
  const p = J.perfil;
  const n = social.pedidos.length + social.convites.length; e$('#contAmigos').textContent = n ? n : '';
  const falta = (p.missoes || []).filter(m => !m.feito).length; e$('#contMissoes').textContent = falta ? falta : '';
  const pct = p.xpProx ? Math.min(100, (p.xpAtual || 0) / p.xpProx * 100) : 0;
  e$('#lbPerfil').innerHTML = `${avatar(p.pv, p.nivel, 46)}<div class="info"><b>${escH(p.nick)}${p.google ? ' <span title="Conta ligada ao Google">🔐</span>' : ''}</b><small>${escH(p.titulo)}</small><div class="xpb"><u style="width:${pct}%"></u></div></div>${n ? `<span class="alerta">${n}</span>` : ''}`;
  e$('#lbIdChip').innerHTML = p.id ? `<small>ID</small>#${p.id}` : '';
  e$('#lbXp').innerHTML = `⭐ ${p.xp.toLocaleString('pt-BR')} XP`;
  e$('#lbLink').style.display = J.link ? '' : 'none';
  e$('#meuIdBox').innerHTML = p.id ? `Seu ID: <b>#${escH(p.id)}</b> · passe para os seus amigos te adicionarem` : '';
  // personagens no palco: você no meio (com a prévia do Cofre) e o grupo em volta
  const meuVisual = previa || p.visual;
  const eu = { nick: p.nick, visual: meuVisual, nivel: p.nivel, lider: !!social.grupo && souLider(), eu: true };
  const outros = social.grupo ? social.grupo.membros.filter(x => x.nick.toLowerCase() !== p.nick.toLowerCase()).map(x => ({ nick: x.nick, visual: x.visual, nivel: x.nivel, lider: social.grupo.lider === x.nick })) : [];
  L3.grupo([eu, ...outros]);
  L3.armaSkin && L3.armaSkin(meuVisual.armaSkin || 'padrao');
  // modo / mundo escolhido
  const ms = (J.menu && J.menu.mundos) || [], sel = ms.find(x => x.codigo === J.mundoSel);
  e$('#lbModo').innerHTML = sel ? `<span>MUNDO · ${sel.cfg.tam}x${sel.cfg.tam} · META ${din(sel.cfg.meta)}</span><b>${escH(sel.nome)}</b><span>Código ${sel.codigo} · clique para trocar</span>` : `<span>MUNDO</span><b>Escolher mundo</b><span>Crie uma sala ou entre com um código</span>`;
  e$('#lbModo').onclick = abrirMundos;
  const lider = souLider();
  e$('#btJogar').disabled = !lider;
  e$('#lbGrupoTxt').textContent = social.grupo ? (lider ? `Você é o líder do squad (${social.grupo.membros.length}/4). Todos entram com você.` : `No squad de ${social.grupo.lider}. Esperando o líder apertar JOGAR.`) : '';
  renderOnline();
  if (aba === 'cofre') renderCofre();
  if (aba === 'amigos') renderAmigos();
  if (aba === 'perfil') renderPerfil();
  if (aba === 'mundos') renderMundos();
}
e$('#btJogar').onclick = () => {
  if (!souLider()) { toast('Só o líder do squad começa a partida'); return; }
  const ms = (J.menu && J.menu.mundos) || [];
  if (J.mundoSel && ms.some(x => x.codigo === J.mundoSel)) J.enviar({ t: 'sala', codigo: J.mundoSel });
  else abrirMundos();
};
// quando entra num mundo pelo modal, ele vira o escolhido; no login manda a sessão do Google junto
const envOrig = J.enviar;
J.enviar = o => {
  if (o && o.t === 'sala' && o.codigo) { J.mundoSel = String(o.codigo).toUpperCase(); localStorage.setItem('cerco_mundo', J.mundoSel); e$('#modalMundos').classList.remove('on'); }
  if (o && o.t === 'criar') e$('#modalMundos').classList.remove('on');
  if (o && o.t === 'entrar' && o.nick) { const s = localStorage.getItem('cerco_sessao_' + String(o.nick).toLowerCase()); if (s) o = Object.assign({}, o, { sessao: s }); }
  envOrig(o);
};
LB.aoEntrarSala = codigo => { J.mundoSel = codigo; localStorage.setItem('cerco_mundo', codigo); };

// ---------------- amigos online (coluna da direita) ----------------
function renderOnline() {
  const on = social.amigos.filter(a => a.online);
  let h = `<h4>🟢 ONLINE AGORA <b>${on.length}</b></h4>`;
  if (!on.length) h += `<div class="olVazio">Nenhum amigo online agora.<br>Adicione a galera pelo ID na aba Amigos.</div>`;
  for (const a of on.slice(0, 8)) {
    const dentro = noGrupo(a.nick);
    h += `<div class="olAmigo" data-perfil="${escH(a.nick)}">${avatar(a.pv, a.nivel, 36, true)}<div class="info"><b>${escH(a.nick)}</b><small>${dentro ? '👥 No seu squad' : escH(a.onde)}</small></div><button class="mais" data-convidar="${escH(a.nick)}" ${dentro ? 'disabled' : ''} title="Convidar para o squad">${dentro ? '✓' : '+'}</button></div>`;
  }
  h += `<button class="olVer" data-irAmigos>👥 Ver todos os amigos</button>`;
  const box = e$('#lbOnline');
  if (box._h === h) return; box._h = h; box.innerHTML = h;
  box.querySelectorAll('[data-convidar]').forEach(b => b.onclick = ev => { ev.stopPropagation(); J.enviar({ t: 'grupoConvidar', nick: b.dataset.convidar }); });
  box.querySelectorAll('[data-perfil]').forEach(b => b.onclick = () => LB.abrirAba('perfil', b.dataset.perfil));
  box.querySelector('[data-irAmigos]').onclick = () => LB.abrirAba('amigos');
}

// ---------------- Cofre ----------------
const IC_MASC = { m_nada: '🙂', m_branca: '⚪', m_bandana: '🧣', m_balaclava: '🥷', m_caveira: '💀', m_gas: '😷', m_visor: '🥽', m_oni: '👹', m_dourada: '🎭' };
const IC_ACES = { a_nada: '🙂', a_oculos: '👓', a_oculosSol: '🕶️', a_corrente: '📿' };
function amostra(it) {
  const l = it.look, bola = (bg, ic) => `<div class="amostra" style="background:${bg}">${ic}</div>`;
  switch (it.cat) {
    case 'traje': return bola(`linear-gradient(160deg,${l.corRoupa || '#334155'} 55%,${l.corCalca || '#1f2937'} 55%)`, '🧥');
    case 'roupa': return bola(l.corRoupa, '👕');
    case 'calca': return bola(l.corCalca, '👖');
    case 'tenis': return bola(l.tenis, '👟');
    case 'chapeu': return bola(l.chapeu === 'nenhum' ? 'rgba(255,255,255,.08)' : l.corChapeu, l.chapeu === 'nenhum' ? '🚫' : l.chapeu === 'touca' ? '🧶' : l.chapeu === 'chapeu' ? '👒' : '🧢');
    case 'mascara': return bola(it.id === 'm_dourada' ? 'linear-gradient(135deg,#b45309,#fde047)' : 'rgba(255,255,255,.08)', IC_MASC[it.id] || '🎭');
    case 'acessorio': return bola('rgba(255,255,255,.08)', IC_ACES[it.id] || '✨');
    case 'mochila': { const d = S.MOCHILAS[l.mochila]; return bola(d ? `linear-gradient(160deg,${d.cor},${d.detalhe})` : 'rgba(255,255,255,.08)', !d ? '🚫' : d.grana ? '💰' : '🎒'); }
    case 'arma': { const d = S.SKINS_ARMA[l.armaSkin]; return bola(d ? `linear-gradient(135deg,${d.cor},${d.emis || d.cor})` : 'linear-gradient(135deg,#475569,#1e293b)', '🔫'); }
  }
  return '';
}
function renderCofre() {
  const st = meusNumeros(), v = J.perfil.visual;
  const itens = S.COFRE.filter(i => i.cat === catCofre);
  const meus = S.COFRE.filter(i => S.temItem(i, st)).length;
  e$('#cofreConta').textContent = `${meus}/${S.COFRE.length} liberados`;
  e$('#cofreCats').innerHTML = S.CATS_COFRE.map(([k, nome, ic]) => {
    const l = S.COFRE.filter(i => i.cat === k), tem = l.filter(i => S.temItem(i, st)).length;
    return `<button data-cat="${k}" class="${k === catCofre ? 'on' : ''}"><i>${ic}</i>${nome}${l.length ? `<small>${tem}/${l.length}</small>` : ''}</button>`;
  }).join('');
  eA('#cofreCats button').forEach(b => b.onclick = () => { catCofre = b.dataset.cat; itemSel = null; previa = null; modo3d(); render(); });
  if (catCofre === 'aparencia') { renderAparencia(); return; }
  if (!itemSel || !itens.some(i => i.id === itemSel)) itemSel = (itens.find(i => S.itemEquipado(v, i)) || itens.find(i => S.temItem(i, st)) || itens[0]).id;
  e$('#cofreGrade').innerHTML = itens.map(it => {
    const tem = S.temItem(it, st), eq = S.itemEquipado(v, it), rar = S.RARIDADE_COFRE[it.rar];
    return `<button class="item ${it.id === itemSel ? 'sel' : ''} ${tem ? '' : 'trava'}" data-item="${it.id}" style="--rar:${rar.cor}" title="${escH(it.nome)}">
      <div class="ic">${amostra(it)}</div>${eq ? '<span class="tag">EM USO</span>' : ''}${tem ? '' : '<span class="cad">🔒</span>'}<div class="nm">${escH(it.nome)}</div></button>`;
  }).join('');
  eA('#cofreGrade [data-item]').forEach(b => b.onclick = () => { itemSel = b.dataset.item; const it = S.COFRE.find(i => i.id === itemSel); previa = S.vestirItem(J.perfil.visual, it); render(); });
  const it = S.COFRE.find(i => i.id === itemSel), tem = S.temItem(it, st), eq = S.itemEquipado(v, it), rar = S.RARIDADE_COFRE[it.rar];
  const reqTxt = tem ? (it.desc ? '✅ Conquistado: ' + escH(it.desc) : '✅ Liberado') : `🔒 Para liberar: <b>${escH(S.reqTexto(it))}</b>` + progressoReq(it, st);
  e$('#cofreDetalhe').style.setProperty('--rar', rar.cor);
  e$('#cofreDetalhe').innerHTML = `<div class="rar">${rar.nome} · ${S.CATS_COFRE.find(c => c[0] === it.cat)[1]}</div><h3>${escH(it.nome)}</h3><div class="req">${reqTxt}</div>
    <div class="acoes">${eq ? '<button class="btEquipado" disabled>✓ EM USO</button>' : tem ? '<button class="prim" id="btEquipar">EQUIPAR</button>' : '<button disabled>🔒 BLOQUEADO</button>'}${previa && !eq ? '<button id="btTirarPrevia" style="flex:0 0 auto">Desfazer prévia</button>' : ''}</div>
    ${it.cat === 'arma' ? '<p class="sub" style="margin:8px 0 0">A skin vale para todas as suas armas, na mão e em 1ª pessoa.</p>' : it.cat === 'mochila' ? '<p class="sub" style="margin:8px 0 0">Só enfeite: o tamanho da mochila no jogo continua vindo do loot.</p>' : ''}`;
  const be = e$('#btEquipar'); if (be) be.onclick = () => equipar(it);
  const bt = e$('#btTirarPrevia'); if (bt) bt.onclick = () => { previa = null; render(); };
}
function progressoReq(it, st) { return Object.entries(it.req).map(([k, n]) => `<span class="sub"> (você: ${k === 'depositado' ? din(st[k]) : (st[k] || 0)})</span>`).join(''); }
function equipar(it) {
  const v = S.validarCofre(S.vestirItem(J.perfil.visual, it), meusNumeros());
  J.perfil.visual = v; previa = null;
  J.enviar({ t: 'visual', v });
  if (window.AU && AU.som) try { AU.som('item'); } catch (e) { }
  toast(`✅ ${it.nome} equipado`); render();
}
// aparência do corpo (o antigo vestiário): muda na hora
const APAR = [['corpo', 'Corpo'], ['pele', 'Tom de pele'], ['cabelo', 'Cabelo'], ['corCabelo', 'Cor do cabelo'], ['barba', 'Barba']];
function renderAparencia() {
  const v = J.perfil.visual, nv = J.perfil.nivel;
  e$('#cofreGrade').innerHTML = APAR.map(([k, nome]) => {
    let h = `<div class="aparGrupo"><h4>${nome}</h4>`;
    if (k === 'pele' || k.startsWith('cor')) h += '<div class="cores">' + S.VISUAL[k].map(c => { const ok = S.liberado(k, c, nv); return `<div class="cor ${v[k] === c ? 'on' : ''} ${ok ? '' : 'trava'}" data-k="${k}" data-v="${c}" style="background:${c}" title="${ok ? '' : '🔒 nível ' + S.NIVEL_VISUAL[k + ':' + c]}"></div>`; }).join('') + '</div>';
    else h += '<div class="opGrid">' + S.VISUAL[k].map(x => { const ok = S.liberado(k, x, nv); return `<button class="${v[k] === x ? 'on' : ''}" data-k="${k}" data-v="${x}" ${ok ? '' : 'disabled'}>${S.NOMES_VISUAL[x] || x}${ok ? '' : '<br><small>🔒 nv ' + S.NIVEL_VISUAL[k + ':' + x] + '</small>'}</button>`; }).join('') + '</div>';
    return h + '</div>';
  }).join('') + (v.corpo === 'feminino' ? '<p class="sub aparGrupo">A barba só aparece no corpo masculino.</p>' : '');
  e$('#cofreDetalhe').style.setProperty('--rar', '#64748b');
  e$('#cofreDetalhe').innerHTML = '<div class="rar">Aparência</div><h3>Seu corpo</h3><div class="req">Muda na hora e fica salvo. Arraste o personagem para girar.</div>';
  eA('#cofreGrade [data-k]').forEach(el => el.onclick = () => {
    if (el.classList.contains('trava') || el.disabled) return;
    const v2 = S.validarCofre(Object.assign({}, J.perfil.visual, { [el.dataset.k]: el.dataset.v }), meusNumeros());
    J.perfil.visual = v2; J.enviar({ t: 'visual', v: v2 }); render();
  });
}

// ---------------- amigos e squad ----------------
e$('#lbIdChip').onclick = () => { const id = J.perfil && J.perfil.id; if (!id) return; (navigator.clipboard ? navigator.clipboard.writeText('#' + id) : Promise.reject()).then(() => toast(`ID #${id} copiado! Mande para o seu amigo`)).catch(() => toast(`Seu ID é #${id}`)); };
e$('#lbLink').onclick = () => { if (!J.link) return; const ok = () => toast('🔗 Link copiado! Cole no WhatsApp ou no Discord: os amigos clicam e entram no seu jogo'); (navigator.clipboard ? navigator.clipboard.writeText(J.link) : Promise.reject()).then(ok).catch(() => { prompt('Copie o link e mande para os amigos:', J.link); }); };
e$('#btAddAmigo').onclick = () => { const n = e$('#amigoNick').value.trim(); if (n.length >= 2) { J.enviar({ t: 'amigoPedir', nick: n }); e$('#amigoNick').value = ''; } };
e$('#amigoNick').addEventListener('keydown', ev => { if (ev.key === 'Enter') e$('#btAddAmigo').click(); });
function linhaAmigo(a) {
  const dentro = noGrupo(a.nick);
  return `<div class="amigo clic ${a.online ? '' : 'off'}" data-perfil="${escH(a.nick)}">${avatar(a.pv, a.nivel, 40, a.online)}<div class="info"><b>${escH(a.nick)}</b> <span class="st">${a.id ? '#' + escH(a.id) : ''}</span><div class="st ${a.online ? 'on' : ''}">${dentro ? '👥 No seu squad' : escH(a.onde)}</div></div>
    <div class="acoes">${a.online && !dentro ? `<button class="prim" data-ac="grupoConvidar" data-n="${escH(a.nick)}">+ SQUAD</button>` : ''}${a.codigo ? `<button data-entrar="${a.codigo}">Entrar no mundo</button>` : ''}<button data-ac="amigoRemover" data-n="${escH(a.nick)}" title="Desfazer amizade">✕</button></div></div>`;
}
function renderAmigos() {
  const on = social.amigos.filter(a => a.online), off = social.amigos.filter(a => !a.online);
  e$('#amigosOnline').innerHTML = on.length ? on.map(linhaAmigo).join('') : '<div class="vazio">Nenhum amigo online agora. Quando alguém entrar, aparece aqui com o botão para chamar para o squad.</div>';
  e$('#amigosOff').innerHTML = off.length ? off.map(linhaAmigo).join('') : (social.amigos.length ? '<div class="vazio">Todo mundo está online! 🎉</div>' : '<div class="vazio">Nenhum amigo ainda. Peça o ID do seu amigo (ex.: #4821) e adicione ao lado.</div>');
  e$('#pedidosBox').innerHTML = social.pedidos.length ? '<h3 style="margin-top:14px">Pedidos de amizade</h3>' + social.pedidos.map(n => `<div class="amigo"><b>${escH(n)}</b><span class="st">quer ser seu amigo</span><div class="acoes"><button class="prim" data-ac="amigoAceitar" data-n="${escH(n)}">Aceitar</button><button data-ac="amigoRecusar" data-n="${escH(n)}">Recusar</button></div></div>`).join('') : '';
  const g = social.grupo, lider = souLider();
  e$('#grupoBox').innerHTML = g ? g.membros.map(m => `<div class="amigo">${avatar(m.pv, m.nivel, 36, true)}<div class="info"><b>${escH(m.nick)}</b>${g.lider === m.nick ? ' 👑' : ''}<div class="st">Nv ${m.nivel}</div></div><div class="acoes">${lider && m.nick.toLowerCase() !== J.nick.toLowerCase() ? `<button data-ac="grupoExpulsar" data-n="${escH(m.nick)}">Tirar</button>` : ''}</div></div>`).join('') + `<div class="sub" style="margin:4px 0 8px">${g.membros.length}/4 no squad. O squad entra junto, no mesmo time.</div><button data-ac="grupoSair">Sair do squad</button>`
    : '<div class="vazio">Você está sozinho. Aperte <b>+ SQUAD</b> num amigo online (até 4 no squad). O squad entra junto no mesmo time.</div>';
  eA('#aba-amigos [data-ac]').forEach(b => b.onclick = ev => { ev.stopPropagation(); if (b.dataset.ac === 'amigoRemover' && !confirm(`Desfazer amizade com ${b.dataset.n}?`)) return; J.enviar({ t: b.dataset.ac, nick: b.dataset.n }); });
  eA('#aba-amigos [data-entrar]').forEach(b => b.onclick = ev => { ev.stopPropagation(); J.enviar({ t: 'sala', codigo: b.dataset.entrar }); });
  eA('#aba-amigos [data-perfil]').forEach(b => b.onclick = () => LB.abrirAba('perfil', b.dataset.perfil));
}
// convite para entrar numa sala (mundo) que um amigo abriu
function mostrarConviteSala(m) {
  const d = document.createElement('div'); d.className = 'convite';
  d.innerHTML = `<b>🌎 ${escH(m.de)} te chamou para a sala "${escH(m.nome)}"</b><div class="linha"><button class="prim">Entrar na sala</button><button>Agora não</button></div>`;
  const [ok, nao] = d.querySelectorAll('button');
  ok.onclick = () => { J.enviar({ t: 'sala', codigo: m.codigo }); d.remove(); };
  nao.onclick = () => d.remove();
  e$('#conviteBox').appendChild(d); setTimeout(() => d.remove(), 45000);
  J.som && J.som('evento', 1);
}
// na tela da sala: lista de amigos online para chamar
LB.abrirChamar = () => { J.enviar({ t: 'social' }); e$('#modalChamar').classList.add('on'); renderChamar(); };
function renderChamar() {
  const box = e$('#chamarLista'); if (!box) return;
  const naSala = new Set(((J.sala && J.sala.jogadores) || []).map(p => p.nick.toLowerCase()));
  const on = social.amigos.filter(a => a.online);
  box.innerHTML = on.length ? on.map(a => { const ja = naSala.has(a.nick.toLowerCase());
    return `<div class="amigo">${avatar(a.pv, a.nivel, 40, true)}<div class="info"><b>${escH(a.nick)}</b><div class="st on">${ja ? '✅ Já está nesta sala' : escH(a.onde)}</div></div><div class="acoes">${ja ? '' : `<button class="prim" data-chamar="${escH(a.nick)}">📨 Chamar</button>`}</div></div>`; }).join('')
    : '<div class="vazio">Nenhum amigo online agora. Mande o código da sala ou o link para os amigos.</div>';
  box.querySelectorAll('[data-chamar]').forEach(b => b.onclick = () => { J.enviar({ t: 'salaConvidar', nick: b.dataset.chamar }); b.disabled = true; b.textContent = '✓ Chamado'; });
}
function mostrarConvite(de) {
  const d = document.createElement('div'); d.className = 'convite';
  d.innerHTML = `<b>🎮 ${escH(de)} te chamou para o squad</b><div class="linha"><button class="prim">Entrar</button><button>Recusar</button></div>`;
  const [ok, nao] = d.querySelectorAll('button');
  ok.onclick = () => { J.enviar({ t: 'grupoAceitar', nick: de }); d.remove(); };
  nao.onclick = () => { J.enviar({ t: 'grupoRecusar', nick: de }); d.remove(); };
  e$('#conviteBox').appendChild(d); setTimeout(() => d.remove(), 30000);
  J.som && J.som('evento', 1);
}

// ---------------- perfil (o seu e o dos amigos) ----------------
function renderPerfil() {
  const meu = !perfilVendo || perfilVendo.toLowerCase() === (J.nick || '').toLowerCase();
  const p = meu ? J.perfil : perfilDe;
  if (!p) { e$('#perfilCapa').style.background = 'linear-gradient(120deg,#1e293b,#0f172a)'; e$('#perfilCorpo').innerHTML = '<div class="vazio" style="margin-top:70px">Carregando perfil…</div>'; return; }
  const capa = S.CAPAS.find(c => c.id === (p.pv && p.pv.capa)) || S.CAPAS[0];
  e$('#perfilCapa').style.background = capa.css;
  const amigo = !meu && social.amigos.find(a => a.nick.toLowerCase() === p.nick.toLowerCase());
  const acoes = meu ? `<button class="prim" id="btPersonalizar">🎨 Personalizar</button><button id="btContaPerfil">🔐 Conta</button>`
    : `<button id="btMeuPerfil">← Meu perfil</button>${amigo && amigo.online && !noGrupo(p.nick) ? `<button class="prim" id="btPerfilSquad">+ SQUAD</button>` : ''}${!amigo && !p.eu ? `<button class="prim" id="btPerfilAdd">Adicionar amigo</button>` : ''}`;
  const S1 = (ic, nome, val, extra, cls) => `<div class="stat ${cls || ''}"><i>${ic}</i><small>${nome}</small><b>${val}</b>${extra ? `<span>${extra}</span>` : ''}</div>`;
  const rk = ((J.menu && J.menu.ranking) || []).map((r, i) => `<div class="rankLin" data-perfil="${escH(r.nick)}"><span class="pos">${i + 1}º</span><b>${escH(r.nick)}</b><span class="sub">${r.vitorias} vitórias · ${r.abates} abates</span><span class="nv">Nv ${r.nivel}</span></div>`).join('');
  e$('#perfilCorpo').innerHTML = `<div class="perfilCab">${avatar(p.pv, p.nivel, 108, !meu && p.online)}<div class="perfilNome"><b>${escH(p.nick)}${p.google ? '<span class="selo g">🔐 Google</span>' : ''}</b><div class="sub">#${escH(p.id || '')} · <b>${escH(p.titulo)}</b> · nível ${p.nivel}</div></div><div class="perfilAcoes">${acoes}</div></div>
    <div class="statsGrade">
      ${S1('🎮', 'Partidas', p.partidas)}${S1('🏆', 'Vitórias', p.vitorias, p.partidas ? Math.round(p.vitorias / p.partidas * 100) + '% das partidas' : '')}${S1('💀', 'Abates', p.abates)}${S1('🤝', 'Assistências', p.assist)}
      ${S1('💰', 'Depósitos', din(p.depositado), `${p.depositos} ${p.depositos === 1 ? 'depósito' : 'depósitos'} no cofre`)}${S1('⛑️', 'Amigos levantados', p.levantou)}${S1('☠️', 'Mortes', p.mortes)}${S1('🎯', 'K/D', (p.kd || 0).toFixed(2), 'abates ÷ mortes', 'kd')}
    </div>
    <div class="cardVidro"><h3>🏆 Ranking da galera</h3><div class="rankLista">${rk || '<div class="vazio">Ninguém no ranking ainda.</div>'}</div></div>`;
  const q = s => e$(s);
  if (q('#btPersonalizar')) q('#btPersonalizar').onclick = abrirPersonalizar;
  if (q('#btContaPerfil')) q('#btContaPerfil').onclick = () => { cfgAba = 'conta'; LB.abrirCfg(); };
  if (q('#btMeuPerfil')) q('#btMeuPerfil').onclick = () => LB.abrirAba('perfil');
  if (q('#btPerfilSquad')) q('#btPerfilSquad').onclick = () => J.enviar({ t: 'grupoConvidar', nick: p.nick });
  if (q('#btPerfilAdd')) q('#btPerfilAdd').onclick = () => J.enviar({ t: 'amigoPedir', nick: p.nick });
  eA('#perfilCorpo [data-perfil]').forEach(b => b.onclick = () => LB.abrirAba('perfil', b.dataset.perfil));
}
function abrirPersonalizar() { e$('#modalPerfilEdit').classList.add('on'); renderPersonalizar(); }
function renderPersonalizar() {
  const st = meusNumeros(), pv = J.perfil.pv || {};
  const tit = it => S.temItem(it, st) ? '' : '🔒 ' + S.reqTexto(it);
  e$('#perfilEditCorpo').innerHTML = `<h3>Capa</h3><div class="escolhas">${S.CAPAS.map(c => `<button class="${pv.capa === c.id ? 'on' : ''}" data-pv="capa" data-id="${c.id}" ${S.temItem(c, st) ? '' : 'disabled'} title="${tit(c)}"><div class="capaOp" style="background:${c.css}">${c.nome}</div></button>`).join('')}</div>
    <h3>Avatar</h3><div class="escolhas">${S.AVATARES.map(a => `<button class="avaOp ${pv.avatar === a.id ? 'on' : ''}" data-pv="avatar" data-id="${a.id}" ${S.temItem(a, st) ? '' : 'disabled'} title="${tit(a)}">${a.ic}</button>`).join('')}</div>
    <h3>Moldura</h3><div class="escolhas">${S.MOLDURAS.map(m => `<button class="${pv.moldura === m.id ? 'on' : ''}" data-pv="moldura" data-id="${m.id}" ${S.temItem(m, st) ? '' : 'disabled'} title="${tit(m)}"><div class="moldOp" style="background:${m.cor}"></div></button>`).join('')}</div>
    <p class="sub">Passe o mouse num item com 🔒 para ver como liberar.</p>`;
  eA('#perfilEditCorpo [data-pv]').forEach(b => b.onclick = () => {
    const novo = Object.assign({}, J.perfil.pv, { [b.dataset.pv]: b.dataset.id });
    J.perfil.pv = S.validarPerfilVisual(novo, st); J.enviar({ t: 'perfilVisual', pv: J.perfil.pv }); renderPersonalizar(); render();
  });
}

// ---------------- mundos ----------------
function renderMundos() {
  e$('#listaMundos2').innerHTML = e$('#listaMundos').innerHTML;
  eA('#listaMundos2 [data-entrar]').forEach(b => b.onclick = () => J.enviar({ t: 'sala', codigo: b.dataset.entrar }));
  eA('#listaMundos2 [data-apagar]').forEach(b => b.onclick = () => { if (confirm('Apagar este mundo? Baús, construções e placar dele somem.')) J.enviar({ t: 'apagar', codigo: b.dataset.apagar }); });
}

// ---------------- login com Google ----------------
const G = { id: '', carga: null, cred: null, vincular: false };
fetch('/api/config').then(r => r.json()).then(c => {
  G.id = c.google || '';
  if (G.id) { e$('#googleLogin').style.display = ''; botaoGoogle(e$('#googleBotao')); }
}).catch(() => { });
function carregarGIS() {
  if (G.carga) return G.carga;
  G.carga = new Promise((ok, falha) => {
    const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
    s.onload = () => { try { google.accounts.id.initialize({ client_id: G.id, callback: aoGoogle, ux_mode: 'popup', auto_select: false, cancel_on_tap_outside: true }); ok(); } catch (e) { falha(e); } };
    s.onerror = () => { G.carga = null; falha(new Error('sem internet')); };
    document.head.appendChild(s);
  });
  return G.carga;
}
function botaoGoogle(el, vincular) {
  if (!el || !G.id) return;
  carregarGIS().then(() => {
    el.innerHTML = '';
    google.accounts.id.renderButton(el, { theme: 'filled_black', size: 'large', shape: 'pill', text: vincular ? 'continue_with' : 'signin_with', locale: 'pt-BR', width: 280 });
    el.onpointerdown = () => { G.vincular = !!vincular; };
  }).catch(() => { el.innerHTML = '<div class="sub">Não deu para carregar o botão do Google (sem internet?).</div>'; });
}
LB.aoGoogle = (resp, vincular) => { G.vincular = !!vincular; aoGoogle(resp); }; // usado nos testes
function aoGoogle(resp) {
  G.cred = resp.credential;
  enviarGoogle({ credential: G.cred, nick: G.vincular && J.nick ? J.nick : undefined });
}
function erroGoogle(txt) {
  if (e$('#modalGoogleNick').classList.contains('on')) e$('#erroGNick').textContent = txt;
  else if (J.tela === 'login') e$('#erroLogin').textContent = txt;
  else toast('⚠ ' + txt);
}
function enviarGoogle(corpo) {
  fetch('/api/google', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })
    .then(r => r.json()).catch(() => ({ erro: 'Sem conexão com o servidor do jogo.' }))
    .then(r => {
      if (r.erro) { erroGoogle(r.erro); return; }
      if (r.novo) {
        e$('#gNick').value = r.nome || localStorage.getItem('cerco_nick') || '';
        e$('#erroGNick').textContent = ''; e$('#modalGoogleNick').classList.add('on'); setTimeout(() => e$('#gNick').select(), 50);
        return;
      }
      if (!r.ok) return;
      e$('#modalGoogleNick').classList.remove('on');
      localStorage.setItem('cerco_sessao_' + r.nick.toLowerCase(), r.sessao);
      localStorage.setItem('cerco_nick', r.nick);
      if (J.nick && J.nick.toLowerCase() === r.nick.toLowerCase()) { toast('✅ Conta Google ligada! Seu progresso fica salvo para sempre.'); if (e$('#modalCfg').classList.contains('on')) renderCfg(); return; }
      if (J.nick) toast(`Essa conta Google é do apelido ${r.nick}. Entrando nele…`);
      e$('#erroLogin').textContent = ''; e$('#nick').value = r.nick; e$('#btEntrar').click();
    });
}
e$('#btGNick').onclick = () => { const n = e$('#gNick').value.trim(); if (n.length < 2) { e$('#erroGNick').textContent = 'O apelido precisa ter pelo menos 2 letras.'; return; } if (!G.cred) return; enviarGoogle({ credential: G.cred, nick: n }); };
e$('#gNick').addEventListener('keydown', ev => { if (ev.key === 'Enter') e$('#btGNick').click(); });
function sairDaConta(tudo) {
  const k = 'cerco_sessao_' + (J.nick || '').toLowerCase();
  J.enviar({ t: 'sairConta', sessao: localStorage.getItem(k), tudo: !!tudo });
  localStorage.removeItem(k); localStorage.removeItem('cerco_nick');
  try { window.google && google.accounts.id.disableAutoSelect(); } catch (e) { }
  setTimeout(() => { location.hash = ''; location.reload(); }, 250);
}

// ---------------- configurações ----------------
let cfgAba = 'controles';
const NOMES_CFG = { controles: 'Mira e controles', camera: 'Câmera', audio: 'Áudio', graficos: 'Gráficos', teclas: 'Teclas', conta: 'Conta' };
LB.abrirCfg = () => { e$('#modalCfg').classList.add('on'); renderCfg(); };
eA('.cfgAbas button').forEach(b => b.onclick = () => { cfgAba = b.dataset.cfg; renderCfg(); });
e$('#btCfgPadrao').onclick = () => { if (confirm('Voltar todas as configurações ao padrão?')) { J.cfg = Object.assign({}, J.CFG_PADRAO, { teclas: Object.assign({}, J.TECLAS_PADRAO) }); J.salvarCfg(); renderCfg(); } };
const LINHAS = {
  controles: [
    ['seg', 'mira', 'Tipo de mira', 'Padrão: gruda no inimigo e, arrastando para cima, puxa para a cabeça. Precisa: mira solta, sem ajuda.', [['padrao', 'Padrão'], ['precisa', 'Precisa']]],
    ['range', 'assist', 'Força da mira Padrão', 'Quanto a mira gruda no inimigo', 0, 1, 0.05, v => Math.round(v * 100) + '%'],
    ['range', 'sens', 'Sensibilidade geral', '', 0.2, 3, 0.05, v => v.toFixed(2)],
    ['range', 'sensMira', 'Sensibilidade mirando', 'Multiplica a geral quando segura o botão direito', 0.2, 1.5, 0.05, v => v.toFixed(2)],
    ['range', 'sensLuneta', 'Sensibilidade na luneta', 'Sniper', 0.1, 1.2, 0.05, v => v.toFixed(2)],
    ['range', 'suavizar', 'Suavizar câmera', '0% = resposta crua · mais = movimento mais macio', 0, 0.9, 0.05, v => Math.round(v * 100) + '%'],
    ['seg', 'retic', 'Retículo', '', [['ff', 'Círculo'], ['cruz', 'Cruz'], ['ponto', 'Ponto']]],
    ['seg', 'invY', 'Inverter mouse (cima/baixo)', '', [[false, 'Não'], [true, 'Sim']]],
    ['seg', 'agachar', 'Agachar', '', [['segurar', 'Segurar C'], ['alternar', 'Apertar C (liga/desliga)']]],
  ],
  camera: [
    ['seg', 'camModo', 'Câmera', 'V troca durante o jogo', [['3p', '3ª pessoa'], ['1p', '1ª pessoa']]],
    ['range', 'fov', 'Campo de visão', '', 55, 100, 1, v => v + '°'],
    ['range', 'camDist', 'Distância da câmera', '3ª pessoa', 2, 5, 0.1, v => v.toFixed(1) + ' m'],
    ['seg', 'camLado', 'Ombro', '', [[1, 'Direito'], [-1, 'Esquerdo']]],
    ['seg', 'tremor', 'Tremor da câmera', 'Ao atirar e com explosões', [[true, 'Ligado'], [false, 'Desligado']]],
  ],
  audio: [
    ['range', 'volGeral', 'Volume geral', '', 0, 1, 0.05, v => Math.round(v * 100) + '%'],
    ['range', 'volTiros', 'Tiros e explosões', '', 0, 1, 0.05, v => Math.round(v * 100) + '%'],
    ['range', 'volPassos', 'Passos', 'Os seus e os dos inimigos chegando', 0, 1.5, 0.05, v => Math.round(v * 100) + '%'],
    ['range', 'volCarro', 'Carros', '', 0, 1, 0.05, v => Math.round(v * 100) + '%'],
    ['range', 'volAmbiente', 'Ambiente', 'Vento, pássaros, grilos, cidade', 0, 1, 0.05, v => Math.round(v * 100) + '%'],
    ['range', 'volInterface', 'Mochila, baú e menus', '', 0, 1, 0.05, v => Math.round(v * 100) + '%'],
  ],
  graficos: [
    ['seg', 'qualidade', 'Qualidade', 'Baixa = mais rápido em PC fraco', [['alta', 'Alta'], ['media', 'Média'], ['baixa', 'Baixa']]],
    ['seg', 'autoQualidade', 'Baixar sozinho se travar', '', [[true, 'Sim'], [false, 'Não']]],
    ['range', 'escala', 'Resolução do jogo', 'Menos = muito mais leve (PC fraco: 60%)', 0.4, 1, 0.05, v => Math.round(v * 100) + '%'],
    ['seg', 'sombras', 'Sombras', 'Desligar ajuda muito em PC fraco', [[true, 'Ligadas'], [false, 'Desligadas']]],
    ['seg', 'grama', 'Grama no chão', '', [[true, 'Ligada'], [false, 'Desligada']]],
    ['seg', 'distancia', 'Distância de visão', '', [['curta', 'Curta'], ['media', 'Média'], ['longa', 'Longa']]],
    ['seg', 'limiteFps', 'Limite de FPS', 'Use o Hz do seu monitor (60, 144…). Ilimitado esquenta a placa e os quadros ficam irregulares', [[60, '60'], [120, '120'], [144, '144'], [240, '240'], [0, 'Ilimitado']]],
    ['range', 'brilho', 'Brilho', '', 0.6, 1.6, 0.05, v => Math.round(v * 100) + '%'],
    ['seg', 'fps', 'Mostrar FPS', '', [[false, 'Não'], [true, 'Sim']]],
  ],
};
  const ACOES = [['frente', 'Andar para frente'], ['tras', 'Andar para trás'], ['esq', 'Andar para a esquerda'], ['dir', 'Andar para a direita'], ['correr', 'Correr (aperte uma vez para ligar, de novo para desligar)'], ['agachar', 'Agachar (segurar)'], ['agacharAlt', 'Agachar (apertar)'], ['pular', 'Pular / freio de mão'],
    ['recarregar', 'Recarregar'], ['curar', 'Curar'], ['usarE', 'Interagir: levantar amigo, depositar, abrir caixa/baú/loja, trancar portão'], ['roubar', 'Atacar: roubar cofre, arrombar baú, render, assaltar, sabotar'], ['carro', 'Pegar loot do chão / entrar e sair do carro'], ['buzina', 'Buzina'], ['construir', 'Construir Barreira'], ['trocaObra', 'Fortificar (parede/porta/mureta)'], ['ombro', 'Trocar o ombro da câmera'],
    ['camera', '1ª / 3ª pessoa'], ['torreta', 'Controlar a torreta (tablet)'], ['mochila', 'Mochila'], ['loja', 'Loja'], ['mapa', 'Mapa grande'], ['placar', 'Placar (segurar)'], ['graficos', 'Qualidade dos gráficos']];
const nomeK = k => ({ ' ': 'Espaço', control: 'Ctrl', shift: 'Shift', alt: 'Alt', tab: 'Tab', arrowup: '↑', arrowdown: '↓', arrowleft: '←', arrowright: '→', enter: 'Enter', capslock: 'Caps Lock' }[k] || (k.length === 1 ? k.toUpperCase() : k));
let esperandoTecla = null;
addEventListener('keydown', ev => {
  if (!esperandoTecla) return;
  ev.preventDefault(); ev.stopImmediatePropagation();
  const k = J.nomeTecla(ev);
  if (k !== 'escape') {
    const t = J.cfg.teclas, antiga = t[esperandoTecla];
    for (const [a] of ACOES) if (a !== esperandoTecla && t[a] === k) t[a] = antiga; // troca com quem já usava essa tecla
    t[esperandoTecla] = k; J.salvarCfg();
  }
  esperandoTecla = null; renderCfg();
}, true);
function renderTeclas() {
  const t = J.cfg.teclas;
  e$('#cfgCorpo').innerHTML = '<p class="sub" style="margin:0 0 8px">Clique na ação e aperte a tecla nova. Se a tecla já estava em outra ação, as duas trocam de lugar. Esc cancela. O mouse continua: clique atira, botão direito mira, rodinha troca o item.</p>'
    + ACOES.map(([a, n]) => `<div class="cfgLinha"><span>${n}</span><button class="${esperandoTecla === a ? 'prim' : ''}" data-tecla="${a}" style="min-width:150px">${esperandoTecla === a ? 'Aperte uma tecla…' : nomeK(t[a])}</button></div>`).join('')
    + '<div style="margin-top:10px"><button id="btTeclasPadrao">Voltar as teclas ao padrão</button></div>';
  eA('#cfgCorpo [data-tecla]').forEach(b => b.onclick = () => { esperandoTecla = b.dataset.tecla; renderTeclas(); });
  e$('#btTeclasPadrao').onclick = () => { J.cfg.teclas = Object.assign({}, J.TECLAS_PADRAO); J.salvarCfg(); renderTeclas(); };
}
function renderConta() {
  const p = J.perfil || {};
  let h = `<div class="contaCaixa"><h3>👤 ${escH(p.nick || '')} <span class="sub">#${escH(p.id || '')}</span></h3>`;
  if (!G.id) h += `<p class="sub" style="margin:0">O login com Google ainda não foi ligado neste servidor. Quem cuida do servidor segue o passo a passo do arquivo <b>docs/LOGIN-GOOGLE.md</b>. Enquanto isso, o apelido continua funcionando normal.</p>`;
  else if (p.google) h += `<p style="margin:0">✅ Sua conta está ligada ao Google${p.google.email ? ` (<b>${escH(p.google.email)}</b>)` : ''}. Seu progresso fica salvo para sempre e ninguém mais entra com o seu apelido.</p>`;
  else h += `<p style="margin:0 0 10px">Ligue o apelido <b>${escH(p.nick || '')}</b> a uma conta Google: o nível, as skins e os amigos ficam salvos para sempre, e ninguém mais entra com o seu nome.</p><div id="googleBotaoCfg" class="googleBotao" style="justify-content:flex-start"></div>`;
  h += `</div><div class="cfgLinha"><span>Trocar de apelido<small>Entra com outro nome neste PC (o progresso fica salvo em cada nome)</small></span><button id="btTrocarNome">Trocar</button></div>
    <div class="cfgLinha"><span>Sair da conta<small>Neste PC. Para voltar, entre de novo${p.google ? ' com o Google' : ''}.</small></span><button id="btSairConta" class="perigo">Sair</button></div>`;
  if (p.google) h += `<div class="cfgLinha"><span>Sair de todos os PCs<small>Use se entrou num PC que não é seu</small></span><button id="btSairTudo" class="perigo">Sair de todos</button></div>`;
  e$('#cfgCorpo').innerHTML = h;
  if (e$('#googleBotaoCfg')) botaoGoogle(e$('#googleBotaoCfg'), true);
  e$('#btTrocarNome').onclick = () => { e$('#modalCfg').classList.remove('on'); J.trocarNome(); };
  e$('#btSairConta').onclick = () => { if (confirm('Sair da conta neste PC?')) sairDaConta(false); };
  if (e$('#btSairTudo')) e$('#btSairTudo').onclick = () => { if (confirm('Sair da conta em todos os PCs?')) sairDaConta(true); };
}
function renderCfg() {
  const c = J.cfg;
  eA('.cfgAbas button').forEach(x => x.classList.toggle('on', x.dataset.cfg === cfgAba));
  e$('#cfgNome').textContent = NOMES_CFG[cfgAba];
  e$('#btCfgPadrao').style.visibility = cfgAba === 'conta' ? 'hidden' : '';
  if (cfgAba === 'teclas') { renderTeclas(); return; }
  if (cfgAba === 'conta') { renderConta(); return; }
  e$('#cfgCorpo').innerHTML = LINHAS[cfgAba].map(([tipo, k, nome, desc, ...r]) => {
    if (tipo === 'seg') return `<div class="cfgLinha"><span>${nome}<small>${desc}</small></span><div class="seg">${r[0].map(([v, t]) => `<button data-k="${k}" data-v='${JSON.stringify(v)}' class="${c[k] === v ? 'on' : ''}">${t}</button>`).join('')}</div></div>`;
    const [min, max, passo, fmt] = r;
    return `<div class="cfgLinha"><span>${nome}<small>${desc}</small></span><input type="range" data-k="${k}" min="${min}" max="${max}" step="${passo}" value="${c[k]}"><span class="val" data-val="${k}">${fmt(+c[k])}</span></div>`;
  }).join('');
  eA('#cfgCorpo .seg button').forEach(b => b.onclick = () => { c[b.dataset.k] = JSON.parse(b.dataset.v); J.salvarCfg(); renderCfg(); });
  eA('#cfgCorpo input[type=range]').forEach(i => i.oninput = () => {
    c[i.dataset.k] = +i.value; J.salvarCfg();
    const def = LINHAS[cfgAba].find(l => l[1] === i.dataset.k); e$(`[data-val="${i.dataset.k}"]`).textContent = def[7](+i.value);
  });
}
// F10 ou Esc no jogo (com o mouse solto) abre as configurações; Esc no lobby fecha o painel aberto
addEventListener('keydown', ev => {
  if (ev.key === 'F10' || (ev.key === 'Escape' && J.tela === 'jogo' && !J.travado && !J.invAberto && !e$('#modalCfg').classList.contains('on'))) { LB.abrirCfg(); return; }
  if (ev.key !== 'Escape') return;
  const aberto = eA('.modal.on');
  if (aberto.length) { aberto.forEach(m => m.classList.remove('on')); return; }
  if (J.tela === 'menu' && aba !== 'inicio' && !/INPUT|SELECT|TEXTAREA/.test((document.activeElement || {}).tagName || '')) LB.abrirAba('inicio');
});
})();
