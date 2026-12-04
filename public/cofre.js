'use strict';
// CERCO: Cofre de skins (roupas, máscaras, tênis, mochilas, skins de arma...) + capas e avatares do perfil.
// Usado pelo servidor (require) e pelo navegador (depois do shared.js). Tudo original, sem marca de ninguém.
(function (raiz) {
const S = typeof module !== 'undefined' && module.exports ? require('./shared.js') : raiz.S;

S.RARIDADE_COFRE = {
  comum: { nome: 'Comum', cor: '#9ca3af' },
  raro: { nome: 'Raro', cor: '#3b82f6' },
  epico: { nome: 'Épico', cor: '#a855f7' },
  lendario: { nome: 'Lendário', cor: '#f59e0b' },
};
S.CATS_COFRE = [
  ['traje', 'Trajes', '🧥'], ['roupa', 'Roupas', '👕'], ['calca', 'Calças', '👖'], ['tenis', 'Tênis', '👟'], ['chapeu', 'Chapéus', '🧢'],
  ['mascara', 'Máscaras', '🎭'], ['acessorio', 'Acessórios', '🕶'], ['mochila', 'Mochilas', '🎒'], ['arma', 'Skins de arma', '🔫'], ['aparencia', 'Aparência', '🧑'],
];
// campos novos do visual (além dos do vestiário)
S.MASCARAS = { nenhuma: 'Nenhuma', branca: 'Máscara branca', bandana: 'Bandana no rosto', caveira: 'Caveira', gas: 'Máscara de gás', visor: 'Visor neon', oni: 'Máscara de demônio', dourada: 'Máscara dourada' };
S.MOCHILAS = {
  nenhuma: null,
  urbana: { cor: '#1f2937', detalhe: '#4b5563' }, escolar: { cor: '#1e4f9c', detalhe: '#facc15' }, tatica: { cor: '#4a5a3a', detalhe: '#2b3324' },
  grana: { cor: '#3f6212', detalhe: '#a3e635', grana: 1 }, neon: { cor: '#111827', detalhe: '#22d3ee', brilho: 1 }, blindada: { cor: '#b8860b', detalhe: '#fde68a', metal: 1 },
};
S.SKINS_ARMA = {
  padrao: null,
  carbono: { cor: '#1a1a1a', rough: 0.35, metal: 0.6 }, camuflada: { cor: '#4a5a3a', rough: 0.9, metal: 0.1 }, oceano: { cor: '#0e7490', rough: 0.4, metal: 0.4, emis: '#083344' },
  rubi: { cor: '#9f1239', rough: 0.3, metal: 0.5, emis: '#4c0519' }, neon: { cor: '#0f172a', rough: 0.3, metal: 0.4, emis: '#22d3ee', ei: 1.1 }, cromada: { cor: '#e5e7eb', rough: 0.08, metal: 1 },
  galaxia: { cor: '#3b0764', rough: 0.25, metal: 0.5, emis: '#7c3aed', ei: 0.9 }, ouro: { cor: '#d4a017', rough: 0.22, metal: 1, emis: '#3b2a00', ei: 0.4 },
};

// req: { nivel, abates, vitorias, depositado, levantou, assist } = o que precisa para liberar
const I = (id, cat, nome, rar, req, look, desc) => ({ id, cat, nome, rar, req, look, desc: desc || '' });
S.COFRE = [
  // roupas (parte de cima)
  I('r_jaqueta', 'roupa', 'Jaqueta Grafite', 'comum', { nivel: 1 }, { roupa: 'jaqueta', corRoupa: '#1f2937' }),
  I('r_moletomNeve', 'roupa', 'Moletom Neve', 'comum', { nivel: 1 }, { roupa: 'moletom', corRoupa: '#e5e7eb' }),
  I('r_camisetaMar', 'roupa', 'Camiseta Oceano', 'comum', { nivel: 1 }, { roupa: 'camiseta', corRoupa: '#1e4f9c' }),
  I('r_regata', 'roupa', 'Regata Brasa', 'comum', { nivel: 2 }, { roupa: 'regata', corRoupa: '#a12a24' }),
  I('r_moletomRoxo', 'roupa', 'Moletom Noite Roxa', 'raro', { nivel: 3 }, { roupa: 'moletom', corRoupa: '#7c3aed' }),
  I('r_jaquetaLaranja', 'roupa', 'Jaqueta Entregador', 'raro', { nivel: 4 }, { roupa: 'jaqueta', corRoupa: '#ea580c' }),
  I('r_colete', 'roupa', 'Colete Tático Mata', 'raro', { nivel: 4 }, { roupa: 'colete', corRoupa: '#166534' }),
  I('r_moletomRosa', 'roupa', 'Moletom Choque', 'raro', { nivel: 5 }, { roupa: 'moletom', corRoupa: '#be185d' }),
  I('r_jaquetaPetroleo', 'roupa', 'Jaqueta Petróleo', 'epico', { nivel: 6 }, { roupa: 'jaqueta', corRoupa: '#0e7490' }),
  I('r_terno', 'roupa', 'Terno Executivo', 'epico', { nivel: 8 }, { roupa: 'terno', corRoupa: '#1f2937' }),
  I('r_ternoOuro', 'roupa', 'Terno Dourado', 'lendario', { nivel: 12 }, { roupa: 'terno', corRoupa: '#d4a017' }),
  // calças
  I('c_jeans', 'calca', 'Jeans Escuro', 'comum', { nivel: 1 }, { calca: 'jeans', corCalca: '#27344a' }),
  I('c_cargoPreta', 'calca', 'Cargo Preta', 'comum', { nivel: 1 }, { calca: 'cargo', corCalca: '#1d2430' }),
  I('c_moletom', 'calca', 'Moletom Cinza', 'comum', { nivel: 2 }, { calca: 'moletom', corCalca: '#3d3a33' }),
  I('c_bermuda', 'calca', 'Bermuda Areia', 'raro', { nivel: 3 }, { calca: 'bermuda', corCalca: '#8b7355' }),
  I('c_militar', 'calca', 'Cargo Militar', 'raro', { nivel: 4 }, { calca: 'cargo', corCalca: '#4a5a3a' }),
  I('c_branca', 'calca', 'Jeans Branco', 'epico', { nivel: 6 }, { calca: 'jeans', corCalca: '#e5e7eb' }),
  I('c_vinho', 'calca', 'Moletom Vinho', 'epico', { nivel: 7 }, { calca: 'moletom', corCalca: '#7f1d1d' }),
  // tênis
  I('t_preto', 'tenis', 'Clássico Preto', 'comum', { nivel: 1 }, { tenis: '#161616' }),
  I('t_branco', 'tenis', 'Branco Limpo', 'comum', { nivel: 1 }, { tenis: '#f5f5f5' }),
  I('t_couro', 'tenis', 'Bota de Couro', 'raro', { nivel: 2 }, { tenis: '#3a2a1a' }),
  I('t_fogo', 'tenis', 'Vermelho Fogo', 'raro', { nivel: 3 }, { tenis: '#dc2626' }),
  I('t_azul', 'tenis', 'Azul Elétrico', 'epico', { nivel: 5 }, { tenis: '#2563eb' }),
  I('t_ouro', 'tenis', 'Dourado Lenda', 'lendario', { nivel: 10 }, { tenis: '#facc15' }),
  // chapéus
  I('h_nada', 'chapeu', 'Sem chapéu', 'comum', { nivel: 1 }, { chapeu: 'nenhum' }),
  I('h_bonePreto', 'chapeu', 'Boné Preto', 'comum', { nivel: 1 }, { chapeu: 'bone', corChapeu: '#111111' }),
  I('h_boneTras', 'chapeu', 'Boné pra Trás', 'comum', { nivel: 2 }, { chapeu: 'boneTras', corChapeu: '#a12a24' }),
  I('h_touca', 'chapeu', 'Touca Inverno', 'raro', { nivel: 3 }, { chapeu: 'touca', corChapeu: '#e5e7eb' }),
  I('h_bandana', 'chapeu', 'Bandana Mata', 'raro', { nivel: 4 }, { chapeu: 'bandana', corChapeu: '#166534' }),
  I('h_panama', 'chapeu', 'Chapéu Panamá', 'epico', { nivel: 6 }, { chapeu: 'chapeu', corChapeu: '#e5e7eb' }),
  I('h_boneOuro', 'chapeu', 'Boné Dourado', 'lendario', { nivel: 9 }, { chapeu: 'bone', corChapeu: '#facc15' }),
  // máscaras
  I('m_nada', 'mascara', 'Rosto livre', 'comum', { nivel: 1 }, { mascara: 'nenhuma' }),
  I('m_branca', 'mascara', 'Máscara Branca', 'comum', { nivel: 1 }, { mascara: 'branca' }),
  I('m_bandana', 'mascara', 'Bandana no Rosto', 'comum', { nivel: 2 }, { mascara: 'bandana' }),
  I('m_balaclava', 'mascara', 'Balaclava', 'raro', { nivel: 4 }, { acessorio: 'balaclava', mascara: 'nenhuma' }),
  I('m_caveira', 'mascara', 'Caveira', 'raro', { nivel: 3 }, { mascara: 'caveira' }),
  I('m_gas', 'mascara', 'Máscara de Gás', 'epico', { nivel: 5 }, { mascara: 'gas' }),
  I('m_visor', 'mascara', 'Visor Neon', 'epico', { nivel: 7 }, { mascara: 'visor' }),
  I('m_oni', 'mascara', 'Máscara de Demônio', 'epico', { abates: 30 }, { mascara: 'oni' }, 'Faça 30 abates'),
  I('m_dourada', 'mascara', 'Máscara Dourada', 'lendario', { vitorias: 5 }, { mascara: 'dourada' }, 'Vença 5 guerras'),
  // acessórios
  I('a_nada', 'acessorio', 'Sem acessório', 'comum', { nivel: 1 }, { acessorio: 'nenhum' }),
  I('a_oculos', 'acessorio', 'Óculos de Grau', 'comum', { nivel: 1 }, { acessorio: 'oculos' }),
  I('a_oculosSol', 'acessorio', 'Óculos Escuros', 'raro', { nivel: 3 }, { acessorio: 'oculosSol' }),
  I('a_corrente', 'acessorio', 'Corrente de Ouro', 'epico', { nivel: 5 }, { acessorio: 'corrente' }),
  // mochilas
  I('b_nada', 'mochila', 'Sem mochila', 'comum', { nivel: 1 }, { mochila: 'nenhuma' }),
  I('b_urbana', 'mochila', 'Mochila Urbana', 'comum', { nivel: 1 }, { mochila: 'urbana' }),
  I('b_escolar', 'mochila', 'Mochila de Escola', 'comum', { nivel: 2 }, { mochila: 'escolar' }),
  I('b_tatica', 'mochila', 'Mochila Tática', 'raro', { nivel: 4 }, { mochila: 'tatica' }),
  I('b_grana', 'mochila', 'Saco de Grana', 'epico', { depositado: 5000 }, { mochila: 'grana' }, 'Deposite $5.000 no cofre do time'),
  I('b_neon', 'mochila', 'Mochila Neon', 'epico', { nivel: 8 }, { mochila: 'neon' }),
  I('b_blindada', 'mochila', 'Mochila Blindada de Ouro', 'lendario', { depositado: 25000 }, { mochila: 'blindada' }, 'Deposite $25.000 no cofre do time'),
  // skins de arma (valem para todas as armas)
  I('w_padrao', 'arma', 'Original de Fábrica', 'comum', { nivel: 1 }, { armaSkin: 'padrao' }),
  I('w_carbono', 'arma', 'Fibra de Carbono', 'comum', { nivel: 2 }, { armaSkin: 'carbono' }),
  I('w_camuflada', 'arma', 'Camuflada', 'raro', { nivel: 3 }, { armaSkin: 'camuflada' }),
  I('w_oceano', 'arma', 'Oceano', 'raro', { nivel: 4 }, { armaSkin: 'oceano' }),
  I('w_rubi', 'arma', 'Rubi', 'epico', { nivel: 6 }, { armaSkin: 'rubi' }),
  I('w_galaxia', 'arma', 'Galáxia', 'epico', { levantou: 10 }, { armaSkin: 'galaxia' }, 'Levante 10 amigos caídos'),
  I('w_neon', 'arma', 'Neon Ciano', 'epico', { nivel: 8 }, { armaSkin: 'neon' }),
  I('w_cromada', 'arma', 'Cromada', 'lendario', { nivel: 10 }, { armaSkin: 'cromada' }),
  I('w_ouro', 'arma', 'Ouro Maciço', 'lendario', { abates: 100 }, { armaSkin: 'ouro' }, 'Faça 100 abates'),
];
// trajes completos = os visuais prontos que já existiam
const RAR_SKIN = { 1: 'comum', 2: 'comum', 3: 'raro', 4: 'raro', 5: 'raro', 6: 'epico', 8: 'epico', 10: 'epico', 12: 'lendario' };
for (const s of S.SKINS) S.COFRE.push(I('s_' + s.id, 'traje', s.nome, RAR_SKIN[s.nivel] || 'epico', { nivel: s.nivel }, Object.assign({}, s.look, { skin: s.id })));
S.COFRE.sort((a, b) => S.CATS_COFRE.findIndex(c => c[0] === a.cat) - S.CATS_COFRE.findIndex(c => c[0] === b.cat));

const NOME_REQ = { nivel: n => 'Nível ' + n, abates: n => n + ' abates', vitorias: n => n + ' vitórias', depositado: n => '$' + n.toLocaleString('pt-BR') + ' depositados', levantou: n => n + ' amigos levantados', assist: n => n + ' assistências' };
// st = { nivel, abates, vitorias, depositado, levantou, assist }
S.temItem = (it, st) => !!it && Object.entries(it.req || {}).every(([k, n]) => ((st && st[k]) || 0) >= n);
S.reqTexto = it => Object.entries(it.req || {}).map(([k, n]) => (NOME_REQ[k] || (x => k + ' ' + x))(n)).join(' · ');
const ROSTO = ['mascara', 'bandanaRosto', 'balaclava'];
// veste um item por cima do visual atual (máscara nova tira a antiga e vice-versa)
S.vestirItem = function (v, it) {
  const r = Object.assign({}, v, it.look);
  if (it.cat === 'mascara' && it.look.mascara && it.look.mascara !== 'nenhuma' && ROSTO.includes(v.acessorio)) r.acessorio = 'nenhum';
  if (it.cat === 'mascara' && it.id === 'm_nada' && ROSTO.includes(v.acessorio)) r.acessorio = 'nenhum';
  return r;
};
S.itemEquipado = (v, it) => !!v && Object.entries(it.look).every(([k, x]) => k === 'skin' ? true : (v[k] || S.VISUAL_EXTRA_PADRAO[k]) === x) && (it.cat !== 'mascara' || it.id !== 'm_nada' || !ROSTO.includes(v.acessorio));
S.VISUAL_EXTRA_PADRAO = { mascara: 'nenhuma', mochila: 'nenhuma', armaSkin: 'padrao' };
// valida o visual inteiro (vestiário + campos novos do cofre); st = estatísticas do dono
S.validarCofre = function (v, st) {
  const nivel = (st && st.nivel) || 1, r = S.validarVisual(v, nivel);
  const ok = (campo, tabela) => { const val = v && v[campo]; if (!val || !(val in tabela)) return S.VISUAL_EXTRA_PADRAO[campo]; const it = S.COFRE.find(i => i.look[campo] === val); return !it || S.temItem(it, st) ? val : S.VISUAL_EXTRA_PADRAO[campo]; };
  r.mascara = ok('mascara', S.MASCARAS); r.mochila = ok('mochila', S.MOCHILAS); r.armaSkin = ok('armaSkin', S.SKINS_ARMA);
  if (r.mascara !== 'nenhuma' && ROSTO.includes(r.acessorio)) r.acessorio = 'nenhum';
  return r;
};

// ---------------- capa e avatar do perfil ----------------
S.CAPAS = [
  { id: 'aurora', nome: 'Aurora', css: 'linear-gradient(120deg,#0f172a 0%,#1e3a8a 35%,#7c3aed 70%,#db2777 100%)', req: { nivel: 1 } },
  { id: 'por', nome: 'Pôr do sol', css: 'linear-gradient(120deg,#1c1917 0%,#9a3412 40%,#f59e0b 75%,#fde68a 100%)', req: { nivel: 1 } },
  { id: 'mar', nome: 'Maré', css: 'linear-gradient(120deg,#022c22 0%,#0f766e 40%,#22d3ee 80%,#a5f3fc 100%)', req: { nivel: 2 } },
  { id: 'brasa', nome: 'Brasa', css: 'linear-gradient(120deg,#0c0a09 0%,#7f1d1d 45%,#ef4444 80%,#fb923c 100%)', req: { nivel: 3 } },
  { id: 'neon', nome: 'Neon', css: 'linear-gradient(120deg,#020617 0%,#312e81 35%,#06b6d4 65%,#a3e635 100%)', req: { nivel: 5 } },
  { id: 'mata', nome: 'Mata', css: 'linear-gradient(120deg,#052e16 0%,#166534 45%,#65a30d 80%,#d9f99d 100%)', req: { abates: 20 } },
  { id: 'realeza', nome: 'Realeza', css: 'linear-gradient(120deg,#1e1b4b 0%,#581c87 40%,#b45309 75%,#fde047 100%)', req: { vitorias: 3 } },
  { id: 'ouro', nome: 'Ouro', css: 'linear-gradient(120deg,#422006 0%,#a16207 35%,#facc15 65%,#fef9c3 100%)', req: { nivel: 12 } },
];
S.AVATARES = [
  { id: 'tubarao', ic: '🦈', req: { nivel: 1 } }, { id: 'escorpiao', ic: '🦂', req: { nivel: 1 } }, { id: 'raposa', ic: '🦊', req: { nivel: 1 } }, { id: 'lobo', ic: '🐺', req: { nivel: 1 } },
  { id: 'caveira', ic: '💀', req: { nivel: 2 } }, { id: 'fogo', ic: '🔥', req: { nivel: 2 } }, { id: 'raio', ic: '⚡', req: { nivel: 3 } }, { id: 'coroa', ic: '👑', req: { vitorias: 1 } },
  { id: 'alvo', ic: '🎯', req: { abates: 10 } }, { id: 'grana', ic: '💰', req: { depositado: 2000 } }, { id: 'cruz', ic: '⛑️', req: { levantou: 3 } }, { id: 'diamante', ic: '💎', req: { nivel: 8 } },
];
S.MOLDURAS = [
  { id: 'cinza', cor: 'linear-gradient(135deg,#64748b,#cbd5e1)', req: { nivel: 1 } }, { id: 'azul', cor: 'linear-gradient(135deg,#1d4ed8,#22d3ee)', req: { nivel: 2 } },
  { id: 'roxa', cor: 'linear-gradient(135deg,#7c3aed,#ec4899)', req: { nivel: 4 } }, { id: 'ouro', cor: 'linear-gradient(135deg,#b45309,#fde047)', req: { nivel: 8 } },
];
S.validarPerfilVisual = function (pv, st) {
  const pega = (lista, id) => { const x = lista.find(o => o.id === id); return x && S.temItem(x, st) ? x.id : lista[0].id; };
  pv = pv || {};
  return { capa: pega(S.CAPAS, pv.capa), avatar: pega(S.AVATARES, pv.avatar), moldura: pega(S.MOLDURAS, pv.moldura) };
};

if (typeof module !== 'undefined' && module.exports) module.exports = S;
})(typeof window !== 'undefined' ? window : globalThis);
