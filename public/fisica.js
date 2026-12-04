'use strict';
// CERCO — física 3D com Rapier (Apache-2.0). Mesmo arquivo no servidor (Node) e no navegador.
// Monta o mundo físico a partir do mapa do shared.js:
//   chão com relevo (heightfield), paredes, janelas (abertas no meio), sacos baixos, grades, portas por time,
//   troncos de árvore (cilindros finos: a copa não segura nada).
// Unidades: o jogo usa px no plano (x, y) e altura z; o Rapier usa METROS com Y para cima:
//   X = x * ESC, Y = altura, Z = y * ESC   (ESC = 0,03 → 1 px = 3 cm)
// Fase R1: só o mundo e as consultas (raio, cápsula livre). O movimento do jogador ainda é o antigo.
(function (raiz) {
const F = {};

// grupos de colisão (bits). Um grupo no Rapier = (quem eu sou << 16) | (com quem eu bato)
// CHAO = o heightfield do relevo, num grupo só dele: o carro filtra o chão pelo grupo (dentro do WASM)
// em vez de uma função JS chamada para cada colisor candidato
const B = { JOG0: 1, JOG1: 2, CENARIO: 4, PORTA0: 8, PORTA1: 16, BAIXO: 32, ARVORE: 64, BALA: 128, CARRO: 256, CHAO: 512 };
F.B = B;
const grupo = (sou, bato) => ((sou & 0xffff) << 16) | (bato & 0xffff);
F.grupo = grupo;
const TUDO = 0xffff;
// jogador do time t não bate na porta do próprio time
F.grupoJogador = t => grupo(t ? B.JOG1 : B.JOG0, TUDO & ~(B.JOG0 | B.JOG1 | (t ? B.PORTA1 : B.PORTA0))); // jogador não bate em jogador
F.grupoBala = grupo(B.BALA, TUDO & ~(B.JOG0 | B.JOG1)); // bala só bate no cenário (gente é conferida à parte, com atraso)
F.grupoVisao = grupo(B.BALA, B.CHAO | B.CENARIO | B.PORTA0 | B.PORTA1 | B.CARRO | B.ARVORE); // linha de visão: tronco tapa, copa e sacos não
F.grupoVisaoBoom = grupo(B.BALA, B.CHAO | B.CENARIO | B.PORTA0 | B.PORTA1); // explosão: só parede, porta, laje e morro seguram

F.criar = function (RAPIER, S, mapa) {
  const W = S.W, H = S.H, T = S.TILE, E = S.ESC;
  const mundo = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  const fis = { RAPIER, S, mapa, mundo, porTile: new Map(), donoDe: new Map(), nColisores: 0 };

  // ---- chão: heightfield com os mesmos vértices de mapa.alt (W+1 × H+1, em metros) ----
  // no Rapier: linhas = eixo Z, colunas = eixo X, guardado por coluna (índice = coluna * nLinhas + linha)
  {
    const nl = H + 1, nc = W + 1, h = new Float32Array(nl * nc), a = mapa.alt;
    for (let cy = 0; cy <= H; cy++) for (let cx = 0; cx <= W; cx++) h[cx * nl + cy] = a ? a[cy * nc + cx] : 0;
    const AX = W * T * E, AZ = H * T * E;
    const d = RAPIER.ColliderDesc.heightfield(H, W, h, { x: AX, y: 1, z: AZ }).setTranslation(AX / 2, 0, AZ / 2)
      .setCollisionGroups(grupo(B.CHAO, TUDO)).setSolverGroups(grupo(B.CHAO, TUDO));
    fis.chao = mundo.createCollider(d);
  }

  // altura do chão (m) no canto mais baixo e mais alto de um quadrado
  const altCanto = (tx, ty) => { const a = mapa.alt; if (!a) return [0, 0]; const k = ty * (W + 1) + tx, v = [a[k], a[k + 1], a[k + W + 1], a[k + W + 2]]; return [Math.min(...v), Math.max(...v)]; };

  // caixa de um quadrado do mapa, do pé (enterrado 0,5 m) até a altura dada
  const caixa = (tx, ty, y0, y1, grp, i) => {
    const hy = (y1 - y0) / 2, c = mundo.createCollider(RAPIER.ColliderDesc.cuboid(T * E / 2, hy, T * E / 2)
      .setTranslation((tx + 0.5) * T * E, y0 + hy, (ty + 0.5) * T * E).setCollisionGroups(grp).setSolverGroups(grp));
    fis.donoDe.set(c.handle, i); return c;
  };

  // cria os colisores de um quadrado conforme o tipo de sólido (chamado no começo e quando o quadrado muda)
  const LAJE = S.LAJE || 120, ESP = 8; // laje do sobrado: piso de cima a 3,6 m, 24 cm de espessura
  fis.montarTile = function (i) {
    const velhos = fis.porTile.get(i);
    if (velhos) { for (const c of velhos) { fis.donoDe.delete(c.handle); mundo.removeCollider(c, false); } fis.porTile.delete(i); fis.nColisores -= velhos.length; }
    const s = mapa.solid[i], an = mapa.andar ? mapa.andar[i] : 0;
    const tx = i % W, ty = (i / W) | 0, [chao, topo] = altCanto(tx, ty), pe = chao - 0.5, A = h => topo + h * E;
    const novos = [];
    // sobrados (2 andares): laje em cima, porta que vira parede no andar de cima, paredes até o teto
    if (an === 1 || an === 6 || (an === 3 && !s)) novos.push(caixa(tx, ty, A(LAJE - ESP), A(LAJE), grupo(B.CENARIO, TUDO), i));
    if (an === 3 && !s) novos.push(caixa(tx, ty, A(LAJE), A(LAJE + S.ALT[1]), grupo(B.CENARIO, TUDO), i));
    if (an === 4 && (s === 1 || s === 5)) {
      if (s === 5) { // janelas nos dois andares
        novos.push(caixa(tx, ty, pe, A(S.JANELA[0]), grupo(B.CENARIO, TUDO), i));
        novos.push(caixa(tx, ty, A(S.JANELA[1]), A(LAJE + S.JANELA[0]), grupo(B.CENARIO, TUDO), i));
        novos.push(caixa(tx, ty, A(LAJE + S.JANELA[1]), A(LAJE + S.ALT[5]), grupo(B.CENARIO, TUDO), i));
      } else novos.push(caixa(tx, ty, pe, A(LAJE + S.ALT[1]), grupo(B.CENARIO, TUDO), i));
      fis.porTile.set(i, novos); fis.nColisores += novos.length; return;
    }
    if (!s || s === 7) { if (novos.length) { fis.porTile.set(i, novos); fis.nColisores += novos.length; } return; }
    if (s === 6) { // árvore: só o tronco
      const alt = S.ALT[6] * E, c = mundo.createCollider(RAPIER.ColliderDesc.cylinder((alt + 0.5) / 2, S.TRONCO * E)
        .setTranslation((tx + 0.5) * T * E, pe + (alt + 0.5) / 2, (ty + 0.5) * T * E).setCollisionGroups(grupo(B.ARVORE, TUDO)).setSolverGroups(grupo(B.ARVORE, TUDO)));
      fis.donoDe.set(c.handle, i); novos.push(c);
    } else if (s === 5) { // janela: parede embaixo e em cima, buraco no meio
      novos.push(caixa(tx, ty, pe, A(S.JANELA[0]), grupo(B.CENARIO, TUDO), i));
      novos.push(caixa(tx, ty, A(S.JANELA[1]), A(S.ALT[5]), grupo(B.CENARIO, TUDO), i));
    } else if (s === 4) { // baixo (sacos, bomba de gasolina, pneus): dá para pular por cima
      novos.push(caixa(tx, ty, pe, A(S.ALT[4]), grupo(B.BAIXO, TUDO), i));
    } else if (s === 3) { // porta: o próprio time passa
      const t = mapa.tTeam ? mapa.tTeam[i] : 0, eu = t ? B.PORTA1 : B.PORTA0;
      novos.push(caixa(tx, ty, pe, A(S.ALT[3]), grupo(eu, TUDO & ~(t ? B.JOG1 : B.JOG0)), i));
    } else { // 1 parede, 2 parede construída, 8 grade da cela
      novos.push(caixa(tx, ty, pe, A(S.ALT[s] || S.ALT[1]), grupo(B.CENARIO, TUDO), i));
    }
    fis.porTile.set(i, novos); fis.nColisores += novos.length;
  };
  for (let i = 0; i < W * H; i++) fis.montarTile(i);
  // escadas dos sobrados: rampa contínua (trimesh). Degraus cheios travavam a cápsula nas
  // escadas curtas; o visual continua em degraus no mundo3d.
  fis.degraus = 0;
  for (const e of (mapa.esc || [])) {
    const horiz = e.dir[0] === 'x', sobe = e.dir[1] === '+';
    const [chao] = altCanto(e.tx0, e.ty0), x0 = e.x0 * E, x1 = e.x1 * E, z0 = e.y0 * E, z1 = e.y1 * E, t = 0.25;
    let verts;
    if (horiz) {
      const yL = sobe ? chao : chao + LAJE * E, yH = sobe ? chao + LAJE * E : chao;
      verts = new Float32Array([x0, yL, z0, x1, yH, z0, x1, yH, z1, x0, yL, z1, x0, yL - t, z0, x1, yH - t, z0, x1, yH - t, z1, x0, yL - t, z1]);
    } else {
      const y0 = sobe ? chao : chao + LAJE * E, y1 = sobe ? chao + LAJE * E : chao;
      verts = new Float32Array([x0, y0, z0, x1, y0, z0, x1, y1, z1, x0, y1, z1, x0, y0 - t, z0, x1, y0 - t, z0, x1, y1 - t, z1, x0, y1 - t, z1]);
    }
    const indices = new Uint32Array([0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 4, 5, 0, 5, 1, 1, 5, 6, 1, 6, 2, 2, 6, 7, 2, 7, 3, 3, 7, 4, 3, 4, 0]);
    const c = mundo.createCollider(RAPIER.ColliderDesc.trimesh(verts, indices)
      .setCollisionGroups(grupo(B.CENARIO, TUDO)).setSolverGroups(grupo(B.CENARIO, TUDO)));
    fis.donoDe.set(c.handle, -2); fis.degraus++;
  }
  // telhados que dá para pisar: prisma de duas águas do tamanho das paredes (o beiral de 30 cm que aparece
  // no desenho fica de fora: senão quem sobe a escada de mão bate a cabeça nele). Banco: laje plana.
  fis.telhados = 0;
  for (const t of (mapa.telh || [])) {
    const x0 = t.x0 * T * E, x1 = (t.x1 + 1) * T * E, z0 = t.y0 * T * E, z1 = (t.y1 + 1) * T * E, base = t.alt * E, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    let d;
    if (t.tipo === 'plano') d = RAPIER.ColliderDesc.cuboid((x1 - x0) / 2 + 0.15, 0.11, (z1 - z0) / 2 + 0.15).setTranslation(cx, base + 0.11, cz);
    else {
      const aoLongoX = t.aoLongoX, L = (aoLongoX ? x1 - x0 : z1 - z0) / 2, V = (aoLongoX ? z1 - z0 : x1 - x0) / 2;
      const k = S.TELHADO.incl, b = S.TELHADO.beiral, yBorda = base + 0.02 + b * k, yTopo = base + 0.02 + (V + b) * k;
      const pts = [], add = (u, y, v) => { if (aoLongoX) pts.push(cx + u, y, cz + v); else pts.push(cx + v, y, cz + u); };
      for (const u of [-L, L]) { for (const v of [-V, V]) { add(u, base, v); add(u, yBorda, v); } add(u, yTopo, 0); }
      d = RAPIER.ColliderDesc.convexHull(new Float32Array(pts));
    }
    if (!d) continue;
    const c = mundo.createCollider(d.setCollisionGroups(grupo(B.CENARIO, TUDO)).setSolverGroups(grupo(B.CENARIO, TUDO)));
    fis.donoDe.set(c.handle, -3); fis.telhados++;
  }
  mundo.step(); // atualiza a árvore de busca (consultas só enxergam colisores depois de um passo)
  fis.sujo = false;
  fis.mudou = function (i) { fis.montarTile(i); fis.sujo = true; };
  fis.atualizar = function () { if (fis.sujo) { mundo.step(); fis.sujo = false; } };

  // ---- consultas em unidades do jogo (px e altura em px) ----
  const raio = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 });
  // raio de (x, y, z) na direção (dx, dy, dz) até "dist" px. Devolve null ou { d (px), tile, chao }
  fis.raio = function (x, y, z, dx, dy, dz, dist, grp) {
    const L = Math.hypot(dx, dy, dz) || 1;
    raio.origin.x = x * E; raio.origin.y = z * E; raio.origin.z = y * E;
    raio.dir.x = dx / L; raio.dir.y = dz / L; raio.dir.z = dy / L;
    const hit = mundo.castRay(raio, dist * E, true, undefined, grp == null ? F.grupoBala : grp);
    if (!hit) return null;
    const c = hit.collider;
    return { d: hit.timeOfImpact / E, tile: fis.donoDe.has(c.handle) ? fis.donoDe.get(c.handle) : -1, chao: c.handle === fis.chao.handle };
  };
  // dá para ver de um ponto ao outro? (altura dos olhos)
  fis.visao = function (x0, y0, z0, x1, y1, z1, semArvore) {
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, d = Math.hypot(dx, dy, dz);
    return !fis.raio(x0, y0, z0, dx, dy, dz, d, semArvore ? F.grupoVisaoBoom : F.grupoVisao);
  };
  // a cápsula de um jogador cabe aqui? (z = altura do pé, em px)
  const capsula = new RAPIER.Capsule(((S.alturaCorpo(false) - 2 * S.R) / 2) * E, S.R * E), rot = { x: 0, y: 0, z: 0, w: 1 }, pos = { x: 0, y: 0, z: 0 };
  fis.livre = function (x, y, z, team) {
    pos.x = x * E; pos.y = z * E + S.alturaCorpo(false) / 2 * E + 0.02; pos.z = y * E;
    return !mundo.intersectionWithShape(pos, rot, capsula, undefined, F.grupoJogador(team));
  };
  // altura do chão físico (px) embaixo de um ponto, procurando de cima
  fis.chaoEm = function (x, y, zTopo) {
    const t = zTopo == null ? 2000 : zTopo;
    const h = fis.raio(x, y, t, 0, 0, -1, t + 600, grupo(B.BALA, B.CHAO | B.CENARIO | B.PORTA0 | B.PORTA1 | B.BAIXO));
    return h ? t - h.d : null;
  };
  fis.remontarTudo = function () { for (let i = 0; i < W * H; i++) fis.montarTile(i); fis.sujo = true; };

  // ================= R2: jogador andando com o controlador de personagem do Rapier =================
  // Mesma aceleração, velocidades, pulo e gravidade do S.passoJogador antigo; o que muda é a colisão:
  // cápsula 3D que sobe degrau (até 35 cm), escorrega em parede e tronco, anda na laje, desce rampa
  // grudada no chão e respeita a porta do próprio time. p.z continua sendo "altura acima do terreno".
  const OFF = 0.02, CAP_R = S.R * E, CAP_H = S.alturaCorpo(false) * E, CAP_MEIO = (CAP_H - 2 * CAP_R) / 2;
  const ctrl = mundo.createCharacterController(OFF);
  ctrl.setUp({ x: 0, y: 1, z: 0 });
  ctrl.setSlideEnabled(true);
  // empurrãozinho na normal do contato: sem isso a cápsula "engancha" na emenda entre triângulos do chão plano
  // (anda 0,7 px num passo em vez de 12 px) e o boneco dá travadas correndo
  ctrl.setNormalNudgeFactor(0.001);
  ctrl.setMaxSlopeClimbAngle(55 * Math.PI / 180); // sobrados curtos ~37–45°
  ctrl.setMinSlopeSlideAngle(60 * Math.PI / 180);
  ctrl.enableAutostep(0.35, 0.12, false);
  ctrl.enableSnapToGround(0.7); // desce morro e rampa da escada grudado
  ctrl.setApplyImpulsesToDynamicBodies(false);
  fis.ctrl = ctrl;
  // cada jogador tem a sua cápsula (só para o controlador; bala, visão e outros jogadores não batem nela)
  const corpos = new Map();
  fis.corpoDe = function (p) {
    let c = corpos.get(p.id);
    if (!c) {
      const grp = grupo(p.team ? B.JOG1 : B.JOG0, TUDO & ~(B.JOG0 | B.JOG1 | (p.team ? B.PORTA1 : B.PORTA0)));
      c = mundo.createCollider(RAPIER.ColliderDesc.capsule(CAP_MEIO, CAP_R).setCollisionGroups(grp).setSolverGroups(grp).setSensor(true));
      c.team = p.team; c.grp = grp; corpos.set(p.id, c);
    }
    if (c.team !== p.team) { c.grp = grupo(p.team ? B.JOG1 : B.JOG0, TUDO & ~(B.JOG0 | B.JOG1 | (p.team ? B.PORTA1 : B.PORTA0))); c.setCollisionGroups(c.grp); c.team = p.team; }
    return c;
  };
  fis.tirarCorpo = function (id) { const c = corpos.get(id); if (c) { mundo.removeCollider(c, false); corpos.delete(id); } };
  // base inimiga fechada na preparação: barreira invisível (mesma regra antiga, conferida no plano)
  const baseFechada = (x, y, team) => {
    if (!mapa.prep) return false; const r = S.R;
    for (let ty = Math.floor((y - r) / T); ty <= Math.floor((y + r) / T); ty++) for (let tx = Math.floor((x - r) / T); tx <= Math.floor((x + r) / T); tx++) {
      if (tx < 0 || ty < 0 || tx >= W || ty >= H) return true;
      const i = ty * W + tx; if (mapa.solid[i] || !S.baseInimiga(mapa, i, team)) continue;
      const cx = Math.max(tx * T, Math.min(x, tx * T + T)), cy = Math.max(ty * T, Math.min(y, ty * T + T));
      if ((x - cx) ** 2 + (y - cy) ** 2 < r * r) return true;
    }
    return false;
  };
  const desejo = { x: 0, y: 0, z: 0 }, posC = { x: 0, y: 0, z: 0 };
  fis.passoJogador = function (p, inp, dt) {
    // ---- velocidade (igual à antiga) ----
    const corre = S.velJogador(mapa, p, inp, dt); p.est = 100; // mesma conta da física antiga (arrancada, freio, ar, deslizar)
    // ---- escada de mão (telhado): andando para a parede sobe sem gravidade; no alto, passa para o telhado ----
    // pulo só ao APERTAR o espaço: segurando, não pula de novo a cada pouso (bots seguem podendo segurar)
    const pulo = !!inp.pula && (p.bot || !p.pulaSegurado); p.pulaSegurado = !!inp.pula;
    const esc = !p.carro && !p.agach ? S.escadaPerto(mapa, p, inp) : null;
    if (esc && pulo && p.naEscada) { p.naEscada = false; p.vz = S.PULO.v * 0.6; p.vx = esc.nx * 220; p.vy = esc.ny * 220; } // pula para trás, larga a escada
    else if (esc) {
      const emp = (inp.mx || 0) * -esc.nx + (inp.my || 0) * -esc.ny, noTopo = (p.z || 0) >= esc.topo - 6;
      p.vz = emp > 0.35 ? (noTopo ? 60 : S.ESCADA_V) : 0;
      const forca = noTopo ? 170 : 40; p.vx = -esc.nx * forca; p.vy = -esc.ny * forca; // encostado na escada; no topo, para cima do telhado
      p.chao = false; p.naEscada = true;
    } else p.naEscada = false;
    // ---- pulo e gravidade ----
    let pousou = 0; const noAr = !p.chao;
    if (p.chao && pulo && (!p.agach || p.desliza > 0) && !p.naAgua && !(p.esperaPulo > 0)) { p.desliza = 0; p.agach = false; p.vz = S.PULO.v; p.chao = false; p.esperaPulo = 0.25; }
    p.esperaPulo = Math.max(0, (p.esperaPulo || 0) - dt);
    if (!p.naEscada) p.vz = (p.vz || 0) - S.PULO.g * dt;
    // ---- move a cápsula ----
    // altura física do pé (zf) separada da altura mostrada (z): em rampa a cápsula redonda fica um pouco acima do chão
    const zf = p.zf != null && Math.abs(p.zf - (p.z || 0)) < 24 ? p.zf : (p.z || 0);
    const c = fis.corpoDe(p), terreno = S.alturaEm(mapa, p.x, p.y), pe = (terreno + zf) * E + OFF;
    posC.x = p.x * E; posC.y = pe + CAP_H / 2; posC.z = p.y * E; c.setTranslation(posC);
    desejo.x = p.vx * dt * E; desejo.y = p.vz * dt * E; desejo.z = p.vy * dt * E;
    ctrl.computeColliderMovement(c, desejo, undefined, c.grp);
    const mv = ctrl.computedMovement(), noChao = ctrl.computedGrounded();
    let nx = (posC.x + mv.x) / E, ny = (posC.z + mv.z) / E;
    // base inimiga fechada (preparação): desfaz o eixo que entrou
    if (baseFechada(nx, ny, p.team)) { if (!baseFechada(nx, p.y, p.team)) ny = p.y; else if (!baseFechada(p.x, ny, p.team)) nx = p.x; else { nx = p.x; ny = p.y; } }
    // velocidade acompanha o que andou de verdade (encostou na parede: para naquele sentido)
    const qx = (nx - p.x) / dt, qy = (ny - p.y) / dt;
    if (Math.abs(qx) < Math.abs(p.vx) - 1) p.vx = qx; if (Math.abs(qy) < Math.abs(p.vy) - 1) p.vy = qy;
    p.x = nx; p.y = ny;
    const peNovo = (posC.y + mv.y - CAP_H / 2 - OFF) / E;
    p.zf = Math.max(0, peNovo - S.alturaEm(mapa, p.x, p.y)); p.z = p.zf;
    if (p.naEscada) { p.chao = false; if (p.vz > 0 && mv.y < desejo.y - 1e-4) p.vz = 0; }
    else if (noChao && p.vz <= 0) { if (noAr) pousou = -p.vz; p.vz = 0; p.chao = true; }
    else { if (p.vz > 0 && mv.y < desejo.y - 1e-4) p.vz = 0; p.chao = false; } // bateu a cabeça: para de subir
    // pisando: o pé que aparece fica exatamente no piso (terreno, degrau da escada ou laje)
    if (p.chao) { const piso = S.pisoEm(mapa, p.x, p.y, p.zf + 16); p.z = Math.abs(p.zf - piso) < 18 ? piso : p.zf; }
    p.correndo = corre;
    return pousou;
  };
  // ================= R3: carros =================
  // O jeito de dirigir é o mesmo de antes (aceleração, curva, derrapagem do S.passoCarro). O que muda:
  // o carro é uma caixa 3D de 4,2 x 1,9 x 1,4 m movida por um controlador próprio: escorrega na parede,
  // passa rente ao tronco, não sobe escada nem saco de areia, sobe morro até 35° e é obstáculo para quem
  // está a pé (o jogador bate nele). Carro contra carro continua na conta antiga (sala.js).
  // Corpo do carro = cápsula deitada no sentido do carro (4,2 m x 1,9 m), 35 cm acima do chão. Ela testa
  // colisão com tudo MENOS o chão (parede, tronco, saco, porta, degrau, laje). As rodas seguem o relevo do
  // mapa (o mesmo do Rapier), então ladeira e lombada nunca enroscam. Movimento contínuo (shape cast):
  // o corpo varre até o contato e desliza ao longo da parede, sem atravessar mesmo em alta velocidade.
  const CAR = { r: 0.95, meio: 1.15, chao: 0.35 };
  // carro do time passa na porta do próprio time; saco/mureta baixa segura o carro; sem motorista bate nas duas portas
  const grpCarroDe = team => grupo(B.CARRO, B.CENARIO | B.BAIXO | B.ARVORE | (team === 0 ? B.PORTA1 : team === 1 ? B.PORTA0 : (B.PORTA0 | B.PORTA1)));
  // o carro como obstáculo: quem está a pé bate nele (e o carro previsto no navegador também, ver carroBateCarro)
  const grpCaixaCarro = grupo(B.CARRO, B.JOG0 | B.JOG1 | B.CENARIO | B.CARRO);
  // no navegador o seu carro previsto para nos outros carros (senão atravessa até o servidor corrigir).
  // No servidor fica desligado: lá a batida carro x carro é a conta do sala.js (empurra e dá dano).
  fis.carroBateCarro = false;
  const grpQueryCarro = c => grpCarroDe(c.motTeam) | (fis.carroBateCarro ? B.CARRO : 0);
  const forma = new RAPIER.Capsule(CAR.meio, CAR.r);
  const carros = new Map(), quat = { x: 0, y: 0, z: 0, w: 1 }, pC = { x: 0, y: 0, z: 0 }, vC = { x: 0, y: 0, z: 0 };
  // rotação que leva o eixo Y da cápsula até a frente do carro d = (cos, 0, sen): q = (Y × d, 1 + Y·d) normalizado
  const rotCarro = ang => { const s = Math.SQRT1_2; quat.x = Math.sin(ang) * s; quat.y = 0; quat.z = -Math.cos(ang) * s; quat.w = s; return quat; };
  const centroY = (x, y, z) => (S.alturaEm(mapa, x, y) + (z || 0)) * E + CAR.chao + CAR.r;
  // o que o corpo do carro tocaria nesta posição (null = livre). O chão fica de fora pelo grupo (B.CHAO).
  const toca = (x, y, ang, exclui, grp, z = 0) => { pC.x = x * E; pC.y = centroY(x, y, z); pC.z = y * E; return mundo.intersectionWithShape(pC, rotCarro(ang), forma, undefined, grp, exclui); };
  // varre o corpo do carro de (x, y) até (x + dx, y + dy). No chão segue o relevo; no ar mantém altura absoluta.
  const varre = (x, y, ang, dx, dy, exclui, grp, z = 0, noAr = false) => {
    if (noAr) {
      const abs = (S.alturaEm(mapa, x, y) + z) * E + CAR.chao + CAR.r;
      pC.x = x * E; pC.y = abs; pC.z = y * E;
      vC.x = dx * E; vC.y = 0; vC.z = dy * E;
    } else {
      pC.x = x * E; pC.y = centroY(x, y, 0); pC.z = y * E;
      vC.x = dx * E; vC.y = centroY(x + dx, y + dy, 0) - pC.y; vC.z = dy * E;
    }
    return mundo.castShape(pC, rotCarro(ang), vC, forma, 0.01, 1, false, undefined, grp, exclui);
  };
  fis.colisorCarro = function (c) {
    let k = carros.get(c.id);
    if (!k) { k = mundo.createCollider(RAPIER.ColliderDesc.capsule(CAR.meio, CAR.r).setCollisionGroups(grpCaixaCarro).setSolverGroups(grpCaixaCarro)); carros.set(c.id, k); fis.donoDe.set(k.handle, -3); k._x = NaN; }
    return k;
  };
  // põe o corpo do carro onde ele está (o servidor chama todo passo; o navegador também, para você esbarrar nele).
  // Carro parado não suja o mundo: sem isso o navegador refazia o mundo.step() (~0,3 ms) todo quadro à toa.
  fis.posCarro = function (c) {
    const k = fis.colisorCarro(c), on = !c.morto, z = c.z || 0;
    if (k._on === on && Math.abs(k._x - c.x) < 0.05 && Math.abs(k._y - c.y) < 0.05 && Math.abs(k._z - z) < 0.05 && Math.abs(k._a - c.ang) < 1e-4) return k;
    k._on = on; k._x = c.x; k._y = c.y; k._z = z; k._a = c.ang;
    k.setEnabled(on);
    pC.x = c.x * E; pC.y = centroY(c.x, c.y, z) - CAR.chao + 0.05; pC.z = c.y * E; // perto do chão: ninguém passa por baixo
    k.setTranslation(pC); k.setRotation(rotCarro(c.ang)); fis.sujo = true; return k;
  };
  fis.tirarCarro = function (id) { const k = carros.get(id); if (k) { fis.donoDe.delete(k.handle); mundo.removeCollider(k, false); carros.delete(id); } };
  // base inimiga fechada na preparação: o carro do time também não entra (mesma regra antiga)
  const carroNaBaseFechada = (c, x, y, ang) => {
    if (!mapa.prep || !(c.motTeam >= 0)) return false;
    for (const o of S.CARRO_C) { if (baseFechada(x + Math.cos(ang) * o, y + Math.sin(ang) * o, c.motTeam)) return true; }
    return false;
  };
  const bate = (c, x, y, ang, k, grp, z = 0) => { const h = toca(x, y, ang, k, grp, z); if (h) return h; return carroNaBaseFechada(c, x, y, ang) ? true : null; };
  const tileDe = col => (col && col !== true && fis.donoDe.has(col.handle)) ? fis.donoDe.get(col.handle) : -1;
  const QUIQUE = 0.2, ATRITO_RASPA = 0.12; // quanto volta da batida de frente; quanto perde raspando na parede
  fis.passoCarro = function (c, inp, dt) {
    const d = S.CARROS[c.tipo] || S.CARROS.sedan;
    const noAr = c.chao === false;
    const fx = Math.cos(c.ang), fy = Math.sin(c.ang);
    let vf = c.vx * fx + c.vy * fy, vl = -c.vx * fy + c.vy * fx;
    let acel = inp.acel || 0, vira = inp.vira || 0;
    if (noAr) { acel *= 0.25; vira *= 0.35; }
    if (acel > 0) { if (vf < -10) vf += 1100 * dt; else vf += d.acel * acel * dt * Math.max(0, 1 - vf / d.vel); }
    else if (acel < 0) { if (vf > 10) vf -= 1100 * dt; else vf -= d.acel * 0.7 * dt * Math.max(0, 1 + vf / 280); }
    else { vf *= Math.pow(noAr ? 0.92 : 0.6, dt); vf -= Math.sign(vf) * Math.min(Math.abs(vf), (noAr ? 10 : 60) * dt); }
    const freio = !!inp.freio && !noAr;
    if (freio) vf *= Math.pow(0.45, dt);
    vl *= Math.exp(-(freio ? 1.6 : noAr ? 1.2 : 8.5) * dt);
    const vel = Math.abs(vf), fator = Math.min(1, vel / 160) * (2.6 - 1.4 * Math.min(1, vel / d.vel)) * (freio ? 1.35 : 1);
    c.w += (vira * fator * (vf >= 0 ? 1 : -1) - c.w) * Math.min(1, dt * 10);
    const k = fis.colisorCarro(c), grp = grpQueryCarro(c);
    const zAr = noAr ? (c.z || 0) : 0;
    // giro: se virar enfiaria o carro em algo, não vira
    const angNovo = c.ang + c.w * dt;
    if (bate(c, c.x, c.y, angNovo, k, grp, zAr)) c.w = 0; else c.ang = angNovo;
    const nfx = Math.cos(c.ang), nfy = Math.sin(c.ang);
    c.vx = nfx * vf - nfy * vl; c.vy = nfy * vf + nfx * vl;
    // movimento contínuo: varre o corpo até o contato e desliza pela parede na direção dela (qualquer ângulo,
    // não só nos eixos). Até 3 contatos por passo (canto). A batida conta só a velocidade CONTRA a parede:
    // raspar de lado em alta velocidade não é mais uma batida de frente (dano, som, tile).
    let dx = c.vx * dt, dy = c.vy * dt, batida = null;
    const x0 = c.x, y0 = c.y;
    for (let it = 0; it < 3 && dx * dx + dy * dy > 1e-6; it++) {
      const h = varre(c.x, c.y, c.ang, dx, dy, k, grp, zAr, noAr);
      if (!h) { c.x += dx; c.y += dy; break; }
      const t = Math.max(0, h.time_of_impact);
      c.x += dx * t; c.y += dy * t;
      // normal da parede apontando para o carro. Na consulta do mundo (Rapier 0.21) normal1 já vem no espaço do
      // mundo e aponta do obstáculo para o carro (conferido: parede em +x devolve (-1, 0, 0))
      let nx = h.normal1.x, ny = h.normal1.z; const nl = Math.hypot(nx, ny);
      if (nl < 0.2) { dx = dy = 0; break; } // contato só por cima/baixo (laje, rampa): para ali
      nx /= nl; ny /= nl;
      const vn = c.vx * nx + c.vy * ny; // < 0 = indo contra a parede
      if (vn < 0) {
        const imp = -vn;
        if (!batida || imp > batida.imp) batida = { i: tileDe(h.collider), imp };
        c.vx -= (1 + QUIQUE) * vn * nx; c.vy -= (1 + QUIQUE) * vn * ny;
        const atr = Math.max(0, 1 - ATRITO_RASPA * Math.min(1, imp / 200)); c.vx *= atr; c.vy *= atr;
        c.w *= Math.max(0.3, 1 - imp / 600);
      }
      // o resto do caminho só na direção da parede (tira o que entraria nela)
      const rx = dx * (1 - t), ry = dy * (1 - t), rn = rx * nx + ry * ny;
      dx = rx - Math.min(0, rn) * nx; dy = ry - Math.min(0, rn) * ny;
    }
    // base inimiga fechada (preparação): não entra, quica para fora
    if (carroNaBaseFechada(c, c.x, c.y, c.ang)) { c.x = x0; c.y = y0; c.vx *= -0.25; c.vy *= -0.25; if (!batida) batida = { i: -1, imp: 0 }; }
    // ficou preso (alguém construiu em volta, nasceu encostado): solta devagar para trás
    if (toca(c.x, c.y, c.ang, k, grp, zAr)) { c.x -= c.vx * dt * 0.5; c.y -= c.vy * dt * 0.5; }
    S.passoCarroAltura(mapa, c, x0, y0, dt);
    c.vf = c.vx * nfx + c.vy * nfy;
    fis.posCarro(c);
    return batida;
  };  return fis;
};

// carrega o Rapier (Node: require; navegador: import do arquivo em lib/) e devolve o módulo pronto
F.carregar = async function () {
  let R;
  if (typeof module === 'object' && module.exports && typeof require === 'function') R = require('@dimforge/rapier3d-compat');
  else R = (await import('./lib/rapier.mjs')).default;
  await R.init();
  return R;
};

if (typeof module === 'object' && module.exports) module.exports = F; else raiz.FIS = F;
})(typeof window !== 'undefined' ? window : globalThis);
