// R2: jogador andando com o controlador do Rapier. Rodar: node ferramentas/teste-movimento.js
const path = require('path'); process.chdir(path.join(__dirname, '..'));
const S = require('../public/shared.js'), F = require('../public/fisica.js');
const ok = (c, m) => console.log(c ? 'OK  ' : 'ERRO', m);
const DT = 1 / 30;
(async () => {
  const R = await F.carregar();
  const m = S.criarMapa(); m.tTeam = new Int8Array(S.W * S.H).fill(-1); m.prep = false;
  const fis = F.criar(R, S, m);
  let nid = 1;
  const jog = (x, y, team = 0) => ({ id: nid++, x, y, z: 0, vx: 0, vy: 0, vz: 0, chao: true, team, mult: 1, est: 100 });
  const andar = (p, inp, seg) => { let pouso = 0; for (let k = 0; k < Math.round(seg / DT); k++) { pouso = Math.max(pouso, fis.passoJogador(p, inp, DT)); fis.atualizar(); } return pouso; };
  const T = S.TILE, livre = (tx, ty) => !m.solid[S.I(tx, ty)] && !(m.andar && m.andar[S.I(tx, ty)]);
  // acha um corredor livre de n quadrados na horizontal, plano, longe de tudo
  const corredor = (n, plano = true) => { for (let ty = 20; ty < S.H - 20; ty++) for (let tx = 10; tx < S.W - n - 10; tx++) { let bom = true; for (let k = -2; k <= n + 2 && bom; k++) for (let d = -2; d <= 2 && bom; d++) if (!livre(tx + k, ty + d)) bom = false; if (bom && plano) { const h0 = S.alturaEm(m, tx * T, ty * T); for (let k = 0; k <= n * 4 && bom; k++) for (const dy of [0, 20, 40]) if (Math.abs(S.alturaEm(m, tx * T + k * 10, ty * T + dy) - h0) > 2) { bom = false; break; } } /* plano no caminho todo, não só nas pontas */ if (bom) return [tx, ty]; } return null; };

  // 1) correr no plano: mesma velocidade da física antiga
  // corredor de 18 quadros: correndo 1,5 s (372 px/s) passa de 14
  { const [tx, ty] = corredor(18); const p = jog(tx * T + 20, ty * T + 20); const q = Object.assign({}, p);
    andar(p, { mx: 1, corre: true }, 1.5); for (let k = 0; k < 45; k++) S.passoJogador(m, q, { mx: 1, corre: true }, DT);
    ok(Math.abs(p.x - q.x) < 8 && Math.abs(p.z) < 1 && p.chao, `[dif ${(p.x - q.x).toFixed(1)} px, z ${p.z.toFixed(2)}] ` + `correr 1,5 s no plano: nova ${((p.x - tx * T - 20) * S.ESC).toFixed(2)} m · antiga ${((q.x - tx * T - 20) * S.ESC).toFixed(2)} m · no chão ${p.chao}`); }

  // 2) parede: anda contra uma parede do mapa e para encostado, sem atravessar
  { let alvo = null; for (let i = 0; i < m.solid.length && !alvo; i++) { const tx = i % S.W, ty = (i / S.W) | 0; if (tx > 10 && tx < S.W - 10 && ty > 10 && ty < S.H - 10 && m.solid[i] === 1 && livre(tx - 1, ty) && livre(tx - 2, ty) && livre(tx - 3, ty) && livre(tx - 1, ty - 1) && livre(tx - 1, ty + 1)) alvo = [tx, ty]; }
    const p = jog((alvo[0] - 3) * T + 20, alvo[1] * T + 20); andar(p, { mx: 1 }, 2);
    const parede = alvo[0] * T; ok(p.x < parede - S.R + 2 && p.x > parede - S.R - 6, `encostou na parede sem atravessar (folga ${(parede - p.x - S.R).toFixed(1)} px)`); }

  // 3) pulo: altura e pouso
  { const [tx, ty] = corredor(4); const p = jog(tx * T + 20, ty * T + 20); let top = 0, pouso = 0;
    fis.passoJogador(p, { pula: true }, DT); for (let k = 0; k < 40; k++) { pouso = Math.max(pouso, fis.passoJogador(p, {}, DT)); top = Math.max(top, p.z); }
    ok(top > 33 && top < 40 && p.chao && pouso > 100, `pulo sobe ${(top * S.ESC).toFixed(2)} m e pousa (impacto ${pouso.toFixed(0)})`); }

  // 4) sobrado: sobe a escada até a laje e anda lá em cima
  { const e = m.esc[0], horiz = e.dir[0] === 'x', sinal = e.dir[1] === '+' ? 1 : -1;
    const x = horiz ? (sinal > 0 ? e.x0 + 6 : e.x1 - 6) : (e.x0 + e.x1) / 2, y = horiz ? (e.y0 + e.y1) / 2 : (sinal > 0 ? e.y0 + 6 : e.y1 - 6);
    const p = jog(x, y); const inp = horiz ? { mx: sinal } : { my: sinal };
    // começa um pouco antes do pé da escada
    if (horiz) p.x -= sinal * 30; else p.y -= sinal * 30;
    andar(p, inp, 4);
    ok(Math.abs(p.z - S.LAJE) < 3, `subiu a escada: está a ${(p.z * S.ESC).toFixed(2)} m (laje a ${(S.LAJE * S.ESC).toFixed(2)} m)`);
    // desce de volta
    andar(p, horiz ? { mx: -sinal } : { my: -sinal }, 4);
    ok(p.z < 3, `desceu a escada: ${(p.z * S.ESC).toFixed(2)} m`); }

  // 5) sacos de areia (baixo): bloqueia andando, passa pulando
  { let sx = null; for (let i = 0; i < m.solid.length && !sx; i++) { const tx = i % S.W, ty = (i / S.W) | 0; if (tx > 10 && tx < S.W - 10 && ty > 10 && ty < S.H - 10 && m.solid[i] === 4 && livre(tx - 1, ty) && livre(tx - 2, ty) && livre(tx + 1, ty) && livre(tx + 2, ty) && livre(tx - 1, ty - 1) && livre(tx - 1, ty + 1) && livre(tx + 1, ty - 1) && livre(tx + 1, ty + 1) && (() => { const hs = [-2, -1, 0, 1, 2].map(d => S.alturaEm(m, (tx + d) * T + 20, ty * T + 20)); return Math.max(...hs) - Math.min(...hs) < 3; })()) sx = [tx, ty]; } // chão plano de verdade (morro grande perto não serve)
    if (!sx) ok(false, 'sem saco de areia isolado para testar');
    else {
      const p = jog((sx[0] - 2) * T + 20, sx[1] * T + 20); andar(p, { mx: 1 }, 1.2);
      const parou = p.x < sx[0] * T;
      const q = jog((sx[0] - 2) * T + 20, sx[1] * T + 20); andar(q, { mx: 1 }, 0.15); andar(q, { mx: 1, pula: true }, 0.05); andar(q, { mx: 1 }, 1.2);
      ok(parou && q.x > (sx[0] + 1) * T, `saco de areia: andando para (${parou}), pulando passa (${q.x > (sx[0] + 1) * T})`);
    } }

  // 6) porta construída: dono passa, inimigo bate
  { const [tx, ty] = corredor(8); const i = S.I(tx + 4, ty); m.solid[i] = 3; m.tTeam[i] = 1; fis.mudou(i); fis.atualizar();
    const a = jog(tx * T + 20, ty * T + 20, 1), b = jog(tx * T + 20, ty * T + 20, 0); andar(a, { mx: 1 }, 2); andar(b, { mx: 1 }, 2);
    ok(a.x > (tx + 5) * T && b.x < (tx + 4) * T, `porta do time 1: dono passou (${a.x > (tx + 5) * T}), inimigo parou (${b.x < (tx + 4) * T})`);
    m.solid[i] = 0; fis.mudou(i); fis.atualizar(); }

  // 7) tronco: andando reto contra a árvore, contorna e segue (não gruda)
  { let ar = null; for (let i = 0; i < m.solid.length && !ar; i++) { const tx = i % S.W, ty = (i / S.W) | 0; if (tx > 10 && tx < S.W - 10 && m.solid[i] === 6 && livre(tx - 1, ty) && livre(tx - 2, ty) && livre(tx + 1, ty) && livre(tx + 2, ty) && livre(tx, ty - 1) && livre(tx, ty + 1) && livre(tx - 1, ty - 1) && livre(tx + 1, ty + 1) && livre(tx - 1, ty + 1) && livre(tx + 1, ty - 1)) ar = [tx, ty]; }
    const p = jog((ar[0] - 2) * T + 20, ar[1] * T + 20 + 4); andar(p, { mx: 1 }, 1.5);
    ok(p.x > (ar[0] + 1) * T, `tronco: contornou e passou (${((p.x - (ar[0] * T + 20)) * S.ESC).toFixed(2)} m depois da árvore)`); }

  // 8) morro: sobe e desce colado no chão
  { const [mx0, my0, rr] = S.MORROS[0]; const p = jog((mx0 - rr - 2) * T, my0 * T); let maxSolto = 0;
    for (let k = 0; k < 150; k++) { fis.passoJogador(p, { mx: 1 }, DT); maxSolto = Math.max(maxSolto, p.z); }
    ok(maxSolto < 6, `atravessou o morro grudado no chão (maior folga ${(maxSolto * S.ESC * 100).toFixed(0)} cm, andou ${((p.x - (mx0 - rr - 2) * T) * S.ESC).toFixed(1)} m)`); }

  // 9) custo: 8 jogadores andando a 30 passos por segundo
  { const ps = []; for (let k = 0; k < 8; k++) { const [tx, ty] = corredor(6); ps.push(jog(tx * T + 20 + k * 3, ty * T + 20)); }
    const t0 = performance.now(); for (let s = 0; s < 300; s++) for (const p of ps) fis.passoJogador(p, { mx: Math.cos(s * 0.1), my: Math.sin(s * 0.1), corre: true }, DT);
    const ms = (performance.now() - t0) / 300; ok(ms < 2, `8 jogadores: ${ms.toFixed(3)} ms por passo do servidor (limite do passo: 33 ms)`); }
})().catch(e => console.log('ERRO', e.stack));
