// Otimiza os arquivos que o navegador baixa (sem baixar nada: só Node + ffmpeg do PC).
// Rodar: node ferramentas/otimizar-assets.js            (tudo)
//        node ferramentas/otimizar-assets.js hidrante equip   (só essas etapas; as de GLB não precisam do ffmpeg)
// - texturas JPG: regrava com qualidade boa e menos peso (rugosidade e objetos pequenos em 512 px)
// - animacoes.glb: tira as animações que o jogo não usa
// - CarConcept.glb: tira as peças que o jogo já descartava (motor, interior, freios...) e encolhe as imagens
// - hidrante: tira a versão "aged" que vinha lado a lado (o jogo já descartava) e as texturas dela
// - equipamentos: tira canais de UV e cor extras (TEXCOORD_1+, COLOR_1+) que o three.js não usa
// Os originais vão para assets-originais/ (fora de public/). Rodar de novo é seguro: parte sempre do original.
'use strict';
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process'), os = require('os');
const RAIZ = path.join(__dirname, '..'), PUB = path.join(RAIZ, 'public'), ORIG = path.join(RAIZ, 'assets-originais');
let ffmpeg = null;
const FFMPEG_ = () => ffmpeg || (ffmpeg = (() => {
  const tentativas = [process.env.FFMPEG, 'ffmpeg', path.join(os.homedir(), 'AppData/Local/Microsoft/WinGet/Packages')].filter(Boolean);
  try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); return 'ffmpeg'; } catch (e) { }
  const base = tentativas[2]; if (fs.existsSync(base)) for (const d of fs.readdirSync(base)) if (/FFmpeg/i.test(d)) { const p = path.join(base, d); for (const s of fs.readdirSync(p)) { const e = path.join(p, s, 'bin', 'ffmpeg.exe'); if (fs.existsSync(e)) return e; } }
  throw new Error('ffmpeg não encontrado');
})());
const kb = n => (n / 1024).toFixed(0) + ' KB';
// guarda o original uma vez e devolve o caminho dele
function original(rel) {
  const dst = path.join(ORIG, rel), src = path.join(PUB, rel);
  if (!fs.existsSync(dst)) { fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.copyFileSync(src, dst); }
  return dst;
}
function imagem(entrada, saida, lado, q, png) {
  const vf = `scale='min(${lado},iw)':'min(${lado},ih)':force_original_aspect_ratio=decrease`;
  const args = ['-y', '-loglevel', 'error', '-i', entrada, '-vf', vf];
  if (png) args.push('-pix_fmt', 'rgba'); else args.push('-q:v', String(q), '-pix_fmt', 'yuvj420p');
  execFileSync(FFMPEG_(), [...args, saida]);
}
let antes = 0, depois = 0;
// ---------------- 1) texturas ----------------
function texturas() {
  const alvos = [];
  for (const d of fs.readdirSync(path.join(PUB, 'texturas'))) { const p = path.join(PUB, 'texturas', d); if (fs.statSync(p).isDirectory()) for (const f of fs.readdirSync(p)) if (f.endsWith('.jpg')) alvos.push(['texturas/' + d + '/' + f, f.startsWith('rugosidade') ? 512 : 1024, f.startsWith('normal') ? 4 : 5]); }
  // objetos de foto espalhados pela cidade: os pequenos em 512; nos grandes (arbustos, pedra, capim, poste) só o mapa ARM encolhe
  const PEQ = ['fire_hydrant', 'metal_jerrycan', 'medical_box', 'modular_street_seating', 'stick_grenade'];
  for (const obj of [...PEQ, 'shrub_01', 'shrub_02', 'shrub_04', 'boulder_01', 'grass_medium_01', 'street_lamp_01']) { const p = path.join(PUB, 'modelos/real', obj, 'textures'); if (fs.existsSync(p)) for (const f of fs.readdirSync(p)) if (f.endsWith('.jpg')) alvos.push([`modelos/real/${obj}/textures/${f}`, /_arm_/.test(f) || PEQ.includes(obj) ? 512 : 1024, /_nor_/.test(f) ? 4 : 5]); }
  for (const obj of ['painted_wooden_bench', 'barrel_03', 'covered_car', 'wooden_crate_01']) { const p = path.join(PUB, 'modelos/real', obj, 'textures'); if (fs.existsSync(p)) for (const f of fs.readdirSync(p)) if (f.endsWith('.jpg')) alvos.push([`modelos/real/${obj}/textures/${f}`, /arm|rough/.test(f) ? 256 : 512, 5]); }
  for (const [rel, lado, q] of alvos) {
    const o = original(rel), tmp = path.join(os.tmpdir(), 'cerco_tex.jpg');
    imagem(o, tmp, lado, q, false);
    const a = fs.statSync(o).size, b = fs.statSync(tmp).size;
    if (b < a) { fs.copyFileSync(tmp, path.join(PUB, rel)); antes += a; depois += b; } else { fs.copyFileSync(o, path.join(PUB, rel)); antes += a; depois += a; }
  }
  console.log(`texturas: ${alvos.length} arquivos`);
}
// ---------------- GLB: ler, compactar, gravar ----------------
function lerGLB(p) {
  const b = fs.readFileSync(p), lenJ = b.readUInt32LE(12), json = JSON.parse(b.slice(20, 20 + lenJ).toString('utf8'));
  const off = 20 + lenJ, lenB = b.readUInt32LE(off), bin = b.slice(off + 8, off + 8 + lenB);
  return { json, bin };
}
function gravarGLB(p, json, bin) {
  let js = Buffer.from(JSON.stringify(json), 'utf8'); const padJ = (4 - js.length % 4) % 4; js = Buffer.concat([js, Buffer.alloc(padJ, 0x20)]);
  const padB = (4 - bin.length % 4) % 4; const bb = Buffer.concat([bin, Buffer.alloc(padB)]);
  const total = 12 + 8 + js.length + 8 + bb.length, h = Buffer.alloc(12); h.writeUInt32LE(0x46546C67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(total, 8);
  const cj = Buffer.alloc(8); cj.writeUInt32LE(js.length, 0); cj.writeUInt32LE(0x4E4F534A, 4);
  const cb = Buffer.alloc(8); cb.writeUInt32LE(bb.length, 0); cb.writeUInt32LE(0x004E4942, 4);
  fs.writeFileSync(p, Buffer.concat([h, cj, js, cb, bb]));
}
// remove malhas e acessores que ninguém usa e refaz o binário só com o que sobrou
function compactar(json, bin, novasImagens) {
  // malhas usadas pelos nós
  const malhaUsada = new Set(); for (const n of json.nodes || []) if (n.mesh != null) malhaUsada.add(n.mesh);
  const mapaMalha = new Map(), meshes = []; (json.meshes || []).forEach((m, i) => { if (malhaUsada.has(i)) { mapaMalha.set(i, meshes.length); meshes.push(m); } });
  for (const n of json.nodes || []) if (n.mesh != null) n.mesh = mapaMalha.get(n.mesh);
  json.meshes = meshes;
  // acessores usados
  const usa = new Set(), marca = i => { if (i != null) usa.add(i); };
  for (const m of meshes) for (const pr of m.primitives) { for (const v of Object.values(pr.attributes)) marca(v); marca(pr.indices); for (const t of pr.targets || []) for (const v of Object.values(t)) marca(v); }
  for (const s of json.skins || []) marca(s.inverseBindMatrices);
  for (const a of json.animations || []) for (const s of a.samplers) { marca(s.input); marca(s.output); }
  const mapaAc = new Map(), acs = []; (json.accessors || []).forEach((a, i) => { if (usa.has(i)) { mapaAc.set(i, acs.length); acs.push(a); } });
  const ra = i => mapaAc.get(i);
  for (const m of meshes) for (const pr of m.primitives) { for (const k of Object.keys(pr.attributes)) pr.attributes[k] = ra(pr.attributes[k]); if (pr.indices != null) pr.indices = ra(pr.indices); for (const t of pr.targets || []) for (const k of Object.keys(t)) t[k] = ra(t[k]); }
  for (const s of json.skins || []) if (s.inverseBindMatrices != null) s.inverseBindMatrices = ra(s.inverseBindMatrices);
  for (const a of json.animations || []) for (const s of a.samplers) { s.input = ra(s.input); s.output = ra(s.output); }
  json.accessors = acs;
  // bufferViews usados (acessores + imagens) e novo binário
  const bvUsado = new Set(); for (const a of acs) if (a.bufferView != null) bvUsado.add(a.bufferView); for (const im of json.images || []) if (im.bufferView != null) bvUsado.add(im.bufferView);
  const partes = [], mapaBV = new Map(), bvs = []; let pos = 0;
  (json.bufferViews || []).forEach((bv, i) => {
    if (!bvUsado.has(i)) return;
    let dados = bin.slice(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength);
    const img = (json.images || []).findIndex(im => im.bufferView === i); if (img >= 0 && novasImagens && novasImagens.has(img)) dados = novasImagens.get(img).dados;
    const pad = (4 - pos % 4) % 4; if (pad) { partes.push(Buffer.alloc(pad)); pos += pad; }
    const nb = Object.assign({}, bv, { byteOffset: pos, byteLength: dados.length, buffer: 0 }); mapaBV.set(i, bvs.length); bvs.push(nb); partes.push(dados); pos += dados.length;
  });
  for (const a of acs) if (a.bufferView != null) a.bufferView = mapaBV.get(a.bufferView);
  (json.images || []).forEach((im, k) => { if (im.bufferView != null) im.bufferView = mapaBV.get(im.bufferView); if (novasImagens && novasImagens.has(k)) im.mimeType = novasImagens.get(k).mime; });
  json.bufferViews = bvs; const nbin = Buffer.concat(partes); json.buffers = [{ byteLength: nbin.length }];
  return nbin;
}
// ---------------- 2) animações ----------------
function animacoes() {
  const rel = 'modelos/personagens/animacoes.glb', o = original(rel);
  const codigo = fs.readFileSync(path.join(PUB, 'js/personagem.js'), 'utf8') + fs.readFileSync(path.join(PUB, 'js/lobby3d.js'), 'utf8');
  const { json, bin } = lerGLB(o);
  // fica toda animação cujo nome aparece no código (entre aspas)
  const ficam = (json.animations || []).filter(a => codigo.includes(`'${a.name}'`));
  const sai = (json.animations || []).filter(a => !codigo.includes(`'${a.name}'`)).map(a => a.name);
  json.animations = ficam;
  const nbin = compactar(json, bin);
  gravarGLB(path.join(PUB, rel), json, nbin);
  antes += fs.statSync(o).size; depois += fs.statSync(path.join(PUB, rel)).size;
  console.log(`animações: ficaram ${ficam.length} (${ficam.map(a => a.name).join(', ')}) · saíram ${sai.length}`);
}
// ---------------- 3) carro de vitrine ----------------
function carroConceito() {
  const rel = 'modelos/real/carro_conceito/CarConcept.glb', o = original(rel);
  const { json, bin } = lerGLB(o);
  const FORA = /Engine|Pedal|Underside|Cage|Interior|Brake|Disc|License|Wiper|Gasket|Steering|Floormat|Dashboard|Seat/i; // a mesma lista do modelos3d.js
  let tirou = 0;
  for (const n of json.nodes || []) if (n.mesh != null && (FORA.test(n.name || '') || FORA.test((json.meshes[n.mesh] || {}).name || ''))) { delete n.mesh; tirou++; }
  // imagens: encolhe para no máximo 1024 (JPG quando não tem transparência)
  const novas = new Map(), tmpI = path.join(os.tmpdir(), 'cerco_img_in'), tmpO = path.join(os.tmpdir(), 'cerco_img_out');
  (json.images || []).forEach((im, k) => {
    if (im.bufferView == null) return; const bv = json.bufferViews[im.bufferView], dados = bin.slice(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength);
    const png = im.mimeType === 'image/png', alfa = png && dados[25] === 6; // PNG tipo 6 = com transparência
    fs.writeFileSync(tmpI, dados);
    try { const saida = tmpO + (alfa ? '.png' : '.jpg'); imagem(tmpI, saida, 1024, 4, alfa); const nd = fs.readFileSync(saida); if (nd.length < dados.length) novas.set(k, { dados: nd, mime: alfa ? 'image/png' : 'image/jpeg' }); } catch (e) { }
  });
  const nbin = compactar(json, bin, novas);
  gravarGLB(path.join(PUB, rel), json, nbin);
  antes += fs.statSync(o).size; depois += fs.statSync(path.join(PUB, rel)).size;
  console.log(`carro de vitrine: tirou ${tirou} peças escondidas, encolheu ${novas.size} imagens`);
}
// ---------------- 4) hidrante (.gltf + .bin) ----------------
function hidrante() {
  const pasta = 'modelos/real/fire_hydrant/', relJ = pasta + 'fire_hydrant.gltf', relB = pasta + 'fire_hydrant.bin';
  const oJ = original(relJ), oB = original(relB), json = JSON.parse(fs.readFileSync(oJ, 'utf8'));
  let tirou = 0;
  for (const n of json.nodes || []) if (n.mesh != null && /_aged/i.test(n.name || '')) { delete n.mesh; tirou++; }
  const nbin = compactar(json, fs.readFileSync(oB));
  json.buffers = [{ byteLength: nbin.length, uri: 'fire_hydrant.bin' }];
  // materiais, texturas e imagens que ficaram sem uso
  const usaMat = new Set(); for (const m of json.meshes) for (const pr of m.primitives) if (pr.material != null) usaMat.add(pr.material);
  const mapaM = new Map(); json.materials = (json.materials || []).filter((m, i) => usaMat.has(i) && mapaM.set(i, mapaM.size));
  for (const m of json.meshes) for (const pr of m.primitives) if (pr.material != null) pr.material = mapaM.get(pr.material);
  const refs = []; const achar = o => { if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { if (k.endsWith('Texture') && v && v.index != null) refs.push(v); else achar(v); } }; achar(json.materials);
  const usaT = new Set(refs.map(r => r.index)), mapaT = new Map(); json.textures = (json.textures || []).filter((t, i) => usaT.has(i) && mapaT.set(i, mapaT.size)); for (const r of refs) r.index = mapaT.get(r.index);
  const usaI = new Set(json.textures.map(t => t.source)), mapaI = new Map(), sobra = [];
  json.images = (json.images || []).filter((im, i) => { if (usaI.has(i)) { mapaI.set(i, mapaI.size); return true; } sobra.push(im.uri); return false; });
  for (const t of json.textures) t.source = mapaI.get(t.source);
  fs.writeFileSync(path.join(PUB, relJ), JSON.stringify(json, null, 2)); fs.writeFileSync(path.join(PUB, relB), nbin);
  for (const u of sobra) if (u) fs.rmSync(path.join(PUB, pasta, u), { force: true });
  antes += fs.statSync(oB).size; depois += nbin.length;
  console.log(`hidrante: tirou ${tirou} peças "aged" e ${sobra.length} texturas sem uso`);
}
// ---------------- 5) equipamentos (colete, capacete, mochila, roupas) ----------------
function equip() {
  for (const k of ['masculino', 'feminino']) {
    const rel = `modelos/equip/equip_${k}.glb`, o = original(rel), { json, bin } = lerGLB(o);
    for (const m of json.meshes || []) for (const pr of m.primitives) for (const a of Object.keys(pr.attributes)) if (/^(TEXCOORD|COLOR)_[1-9]/.test(a)) delete pr.attributes[a];
    const nbin = compactar(json, bin);
    gravarGLB(path.join(PUB, rel), json, nbin);
    antes += fs.statSync(o).size; depois += fs.statSync(path.join(PUB, rel)).size;
  }
  console.log('equipamentos: sem os canais de UV e cor que o jogo não usa');
}
const ETAPAS = { texturas, animacoes, carro: carroConceito, hidrante, equip }, pedidas = process.argv.slice(2);
for (const e of pedidas.length ? pedidas : Object.keys(ETAPAS)) { if (!ETAPAS[e]) throw new Error('etapa desconhecida: ' + e + ' (use ' + Object.keys(ETAPAS).join(', ') + ')'); ETAPAS[e](); }
console.log(`TOTAL: ${kb(antes)} → ${kb(depois)} (${(100 - depois / antes * 100).toFixed(0)}% menor). Originais em assets-originais/`);
