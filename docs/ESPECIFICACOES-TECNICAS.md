# CERCO — Especificações técnicas

> Versão do documento: 28/11/2026 · Jogo: **CERCO: Guerra de Quadrilhas** (multiplayer 3D no navegador)
> Pasta do projeto: `C:\ESTUDIO-VIDEOS\JOGOS\cerco`

---

## 1. Visão geral da arquitetura

| Camada | Tecnologia | Onde fica |
|---|---|---|
| **Motor gráfico (cliente)** | **three.js r186** (WebGL 2), sem motor comercial | `public/lib/three.min.js` (849 KB, licença MIT) |
| Lógica do jogo (cliente) | JavaScript puro (ES2020), sem framework | `public/js/*.js` |
| Regras compartilhadas | JavaScript UMD (o mesmo arquivo roda no servidor e no navegador) | `public/shared.js` |
| Servidor | **Node.js** puro, **zero dependências** (nada de `npm install`) | `server.js`, `sala.js` |
| Rede | WebSocket escrito à mão (RFC 6455) sobre HTTP do próprio Node | `server.js` |
| Acesso de fora (link para amigos) | Cloudflare Quick Tunnel (`cloudflared.exe`) → link `https://…trycloudflare.com` | `ferramentas/cloudflared.exe` |
| Dados salvos | Arquivos JSON no disco | `dados/jogadores.json`, `dados/salas/<CÓDIGO>.json` |

```
 Navegador (cada jogador)                         PC do anfitrião
 ┌──────────────────────────────┐   wss://   ┌──────────────────────────────┐
 │ three.js r186 (render)       │◄──────────►│ server.js (HTTP + WebSocket) │
 │ jogo3d / mundo3d / personagem│  30 Hz     │ sala.js  (simulação 30 Hz)   │
 │ shared.js (mesmas regras)    │            │ shared.js (mesmas regras)    │
 └──────────────────────────────┘            └──────────────────────────────┘
                                   ▲
                    Cloudflare Tunnel (link público)
```

### Tamanho do código (linhas)
| Arquivo | Linhas | Função |
|---|---|---|
| `sala.js` | 1406 | Simulação autoritativa: tiros, dano, farm, bots, eventos, desmanche |
| `public/js/mundo3d.js` | 1142 | **Motor de cenário**: céu, luz, chão, água, grama, árvores, prédios, pós-processamento |
| `public/js/jogo3d.js` | 865 | Laço do jogo no cliente: câmera, mira, previsão, efeitos, HUD 3D |
| `public/js/ui.js` | 705 | Interface (HUD, inventário, menus, configurações, reconexão) |
| `public/shared.js` | 670 | Mapa, física de movimento, armas, itens, constantes |
| `server.js` | 439 | HTTP, WebSocket, contas, amigos, link público |
| `public/js/modelos3d.js` | 439 | Carros (glTF + LOD), texturas, carros procedurais |
| `public/js/personagem.js` | 371 | Personagens com esqueleto, roupas, animação |
| `public/js/itens3d.js` | 252 | Armas e itens em 3D, ícones renderizados |
| `public/js/lobby.js` / `lobby3d.js` | 222 / 196 | Lobby (hangar 3D, vestiário, amigos) |
| `public/js/audio.js` | 190 | Som 3D (Web Audio) |
| `public/js/boneco3d.js` | 174 | Boneco procedural de reserva |

---

## 2. Motor gráfico (o principal)

O CERCO **não usa Unity, Unreal ou Godot**. O motor é montado em cima do **three.js r186**, uma biblioteca
WebGL aberta (MIT). Todo o "motor de jogo" (cena, câmera, laço, iluminação, LOD, culling, pós-processamento,
animação) foi escrito no próprio projeto em cima dela.

### 2.1 Módulos do three.js usados
`WebGLRenderer` · `EffectComposer` + `RenderPass` + `UnrealBloomPass` + `ShaderPass` + `OutputPass` ·
`GLTFLoader` (+ `DRACOLoader` / `KTX2Loader` disponíveis) · `BufferGeometryUtils` (fusão de malhas) ·
`RoomEnvironment` + `PMREMGenerator` (reflexo de ambiente) · `InstancedMesh` · `AnimationMixer` (esqueleto).

### 2.2 Renderizador
| Item | Configuração |
|---|---|
| API | WebGL 2 (`WebGLRenderer`) |
| Espaço de cor | sRGB na saída |
| Tone mapping | **ACES Filmic** (aparência de cinema; trocado do Neutral na direção realista) |
| Exposição | por horário: dia 1,12 · tarde 1,05 · noite 1,3 (× "brilho" do jogador) |
| Resolução interna | baixa 0,75× · média 1× · alta até 1,5× da tela (× "escala" das configurações) |
| Antisserrilhado | MSAA 4× no alvo de render do pós-processamento |
| Ambiente (reflexos) | `RoomEnvironment` pré-filtrado por PMREM, intensidade 0,38 (dia) / 0,12 (noite) |

### 2.3 Pipeline de um quadro
```
RenderPass (cena 3D)
  └─► UnrealBloomPass (só na qualidade ALTA; força 0,22, raio 0,45, limiar 0,9)
        └─► ShaderPass "GRADE" (correção de cor própria)
              └─► OutputPass (tone mapping + sRGB)
Braços/arma em 1ª pessoa: cena separada (vmScene) desenhada por cima, sem atravessar parede.
```
**GRADE** (shader próprio): saturação 0,96, contraste 1,10, sombras levemente frias e luzes quentes
(look de filme de ação) e vinheta suave. Na qualidade baixa o pós-processamento é desligado.

### 2.4 Iluminação e céu
- **Sol**: `DirectionalLight` com sombra (mapa 1024² na média, 2048² na alta), caixa de sombra de 76 × 76 m
  que **acompanha o jogador** (o mapa é grande). Sombra refeita a cada 2 quadros (metade do custo).
- **Luz do céu**: `HemisphereLight` (cor do céu em cima, cor da terra embaixo).
- **Céu**: esfera com **shader próprio**: gradiente, disco e brilho do sol, nuvens por ruído fractal
  (fbm de 5 oitavas) que se movem com o tempo, estrelas à noite.
- **3 horários** (presets): `dia`, `tarde`, `noite` — muda cor do sol, céu, névoa, exposição. O mundo pode
  ficar fixo num horário ou ciclar a cada 10 minutos.
- **Névoa** linear (dia: 55 → 360 m) que esconde o fim da distância de visão.
- **Postes à noite**: em vez de ~50 luzes reais, um **pool de 6 `PointLight`** se move para os postes mais
  perto do jogador (a cada 0,4 s).

### 2.5 Terreno e chão
- **Malha única** de 160 × 104 quadrados (`PlaneGeometry` com 16.640 vértices) com altura de cada
  vértice vinda de `S.alturaEm()` (a mesma conta que o servidor usa para física e linha de visão).
- **Relevo**: morros grandes (até ~9,5 m) longe da cidade, morrinhos baixos no centro, leito plano da ferrovia no vale sul
  (−3,5 m), fundo do lago; **ruas alisadas** em 6 passadas (sem "calombo" no asfalto).
- **Textura base**: um canvas pintado com o mapa inteiro (cada quadrado com sua variante: grama, asfalto,
  calçada, terra, piso das bases, posto…), com faixas de rua, meio-fio e sombra de contato nas paredes.
- **Detalhe de foto (PBR)** por cima, via `onBeforeCompile` (shader injetado): o shader descobre pela cor
  do mapa se é grama, asfalto, calçada ou terra e aplica a foto certa (repetida a cada 2,4–4 m), além de
  **manchas grandes de cor** que quebram a repetição. Normal map do asfalto dá o relevo fino.
- Fora do mapa: anel de chão + "moldura" de calçadas; **46 montanhas** no horizonte (cor por vértice:
  mata, capim seco e rocha onde é íngreme).

### 2.6 Água
Shader próprio (`criarMatAgua`): cor turquesa por profundidade, reflexo do céu, brilho do sol e ondas
animadas pelo tempo. Usado no lago.

### 2.7 Vegetação
- **Capim 3D**: tufos de 3 cartões cruzados (textura de canvas com lâminas verde-oliva e ponta seca),
  6 por quadrado de grama (9 na alta), em `InstancedMesh` divididos em **blocos de 12 × 12 quadrados**;
  só os blocos a menos de 50 m (75 m na alta) são desenhados. **Balançam no vento** (shader de vértice).
- **Árvores**: geradas por código, **4 variações**: tronco torto com casca de foto (PBR `bark_willow_02`),
  galhos, e copa de **16 a 26 cachos de folhas** (cartões com textura de folhas desenhada, `alphaTest`,
  normais apontando para fora da copa para a luz contornar como folhagem real). Fazem sombra recortada.
- Posições das árvores: **manchas de mata** (ruído suave) + árvores soltas, nunca a menos de 2 quadrados de
  rua/casa/parede, espelhadas para os dois times (~322 árvores). Só o **tronco** (raio 9 px ≈ 27 cm) é
  sólido: bala, granada e jogador passam pela copa.

### 2.8 Construções
- Paredes por tipo de quadrado do mapa, instanciadas e depois **fundidas por material e região de 40 m**
  (`mesclarNovos`): centenas de peças viram dezenas de chamadas de desenho.
- Materiais PBR de foto (Poly Haven, CC0): tijolo, reboco pintado, concreto, telha, madeira.
- Janelas de vidro (balas passam pela abertura), portas, telhados que **ficam transparentes** quando você
  entra no prédio (`atualizarTelhados`).
- Construções dos jogadores (parede, rampa, saco de areia) criadas/destruídas em tempo real.

### 2.9 Personagens
- Modelos **glTF com esqueleto** (`personagens/*.glb`, texturas JPG 1024²) e **animações compartilhadas**
  (`animacoes.glb`: andar, correr, agachar, pular, dirigir, mirar, atirar, recarregar, morrer, nadar…).
- **Mistura de animações** por pesos (`AnimationMixer`): parte de baixo (locomoção) e parte de cima (arma)
  separadas, para correr e mirar ao mesmo tempo.
- Roupas como **"casca" sobre o corpo** (malha deslocada e suavizada) + detalhes (gola, zíper, bolsos,
  colete tático, capacete, mochila).
- Caído esperando socorro: rasteja de bruços (animação de nado deitada no chão).
- Outros jogadores: **interpolação de 70 ms** entre retratos do servidor.

### 2.10 Carros
- Carro realista glTF (CarConcept, CC BY 4.0) de perto, com peças internas removidas, vidro escuro, rodas
  que giram e viram; **LOD**: a partir de 22 m troca por um modelo leve (Kenney, CC0).
- Física própria no servidor (`S.passoCarro`) com previsão no cliente para o motorista.

### 2.11 Efeitos
Partículas por pool (fumaça, faísca, sangue, poeira), **traçantes** de bala (`InstancedMesh` de 128),
nuvem de granada de fumaça (18 esferas por nuvem), explosões, marcas no chão, **arco de mira da granada**
(36 pontos + círculo do raio de explosão).

### 2.12 Câmera e mira
- 3ª pessoa (padrão) e 1ª pessoa; FOV 72°; distância 3 m; ombro trocável.
- Mouse com filtro de picos e suavização independente do FPS; sensibilidade separada para mira e luneta.
- **Assistência de mira**: com a arma na mão e atirando/mirando, a mira **gruda no corpo** do inimigo
  (todas as armas, **menos a sniper**); puxando o mouse para cima ela sobe para a cabeça.

### 2.13 Desempenho (técnicas)
| Técnica | Onde |
|---|---|
| `InstancedMesh` | capim, caixas de loot, traçantes, sacos de areia |
| Fusão de geometria por material/região | prédios, postes, enfeites, árvores |
| LOD | carros (real ↔ leve) |
| Culling por blocos | capim (blocos de 12 × 12) |
| Sombra a cada 2 quadros + sem sombra em objetos pequenos | sol |
| Pool de luzes | postes (6 luzes reais) |
| Construção do mundo em etapas assíncronas | `W3.construir()` com barra de progresso |
| Pré-compilação de shaders | `compileAsync` antes de entrar |
| **Qualidade automática** | baixa sozinha se o FPS cair (espera 40 s antes de mexer de novo) |
| Limite de FPS | 60 / 120 / 144 (padrão) / 240 / ilimitado |
| HUD com "dirty flags" | só mexe no HTML quando o valor muda |
| Arquivos com brotli/gzip + ETag + cache de 7 dias | `server.js` |
| Peças paradas juntadas (bichos, armas, itens, paredes por textura com cor por instância, morros) | `animais3d.js`, `itens3d.js`, `mundo3d.js` |

Medido (1600 × 900, qualidade média, antes da direção realista): **~10–12,6 ms por quadro** (~80–100 FPS).
A direção realista (mais capim, árvores com folhas) pesa mais; ainda não foi medida.

### 2.14 Níveis de qualidade
| | Baixa | Média | Alta |
|---|---|---|---|
| Resolução | 0,75× | 1× | até 1,5× |
| Sombras | não | 1024² | 2048², todo quadro |
| Pós-processamento | não | GRADE | GRADE + Bloom |
| Capim 3D | não | 6/quadrado, 50 m | 9/quadrado, 75 m |
| Texturas de foto (PBR) | não (canvas) | sim | sim |

---

## 3. Servidor e rede

| Item | Valor |
|---|---|
| Simulação | **autoritativa** no servidor, passo fixo de **30 Hz** (`DT = 1/30 s`) |
| Retrato (snapshot) | JSON a cada passo, só para quem está na sala |
| Previsão do cliente | o seu boneco e o seu carro andam na hora (mesma física do `shared.js`) e são corrigidos suavemente |
| Interpolação | outros jogadores 70 ms no passado |
| **Compensação de atraso** | histórico de 12 posições por jogador; o tiro confere onde o alvo estava na tela de quem atirou (ping + 70 ms, ±1 passo; limite 0,33 s) |
| Ping | servidor mede ida e volta a cada 10 s; derruba conexão parada há 35 s |
| Reconexão | cliente tenta 8 vezes e volta para a mesma sala; mesmo apelido substitui a conexão antiga |
| Custo | ~0,14–0,2 ms por passo com 8 jogadores (folga enorme) |
| Porta | 3000 (jogo real) · 3001 (testes, dados em `dados-teste/`) |

### Contas e progresso
- Conta pelo **apelido** + **ID de 4 dígitos** (para pedir amizade: `#1234` ou `Nick#1234`).
- Salvo no disco do PC do anfitrião: nível, XP, missões do dia, amigos, roupas, classe.
- Mundos persistentes: cofres, construções, territórios, baús, histórico de guerras.
- **Mochila não é salva entre partidas**: toda partida nova e todo fim de guerra começam do zero
  (quem cair da internet volta na mesma partida com o que tinha).

---

## 4. Física 3D — Rapier

| Item | Valor |
|---|---|
| Motor | **Rapier 0.21.0** (`@dimforge/rapier3d-compat`, Apache-2.0), mesmo arquivo `public/fisica.js` no servidor e no navegador |
| Mundo | chão (heightfield com os mesmos triângulos do desenho), ~2.500 colisores: paredes, janelas com vão, sacos, grades, portas por time, troncos, **lajes e escadas dos sobrados** |
| Jogador | cápsula de 1,8 m × 0,42 m com **controlador de personagem**: sobe degrau de até 35 cm, sobe rampa até 52°, gruda no chão descendo, escorrega em parede |
| Grupos de colisão | jogador não bate em jogador; porta construída deixa passar só o time dono; bala e visão ignoram a copa |
| Desligar | variável `CERCO_FISICA=antiga` (volta para a física 2D). Se o Rapier falhar ao carregar, volta sozinho |
| Custo medido | montar o mundo: ~0,08 s · 8 jogadores: ~0,6 ms por passo · partida 4×4 inteira: ~0,84 ms por passo |
| Download no navegador | `lib/rapier.mjs`, 1,6 MB compactado (cache de 7 dias) |
| Tiros | 1 raio 3D por bala por passo contra o cenário (chão, parede, laje, degrau, tronco, saco, porta); jogadores, carros e carro-forte conferidos à parte com compensação de ping. 200 balas ≈ 1,1 ms |
| Linha de visão e explosão | raio 3D com altura dos olhos (laje e parede tapam; a explosão ignora tronco e fumaça) |
| Carros | dirigir igual ao antigo; corpo = cápsula 4,2 × 1,9 m a 35 cm do chão testando tudo menos o chão; rodas seguem o relevo; o carro é obstáculo para quem está a pé. 8 carros ≈ 0,33 ms |
| Testes | `npm run teste-fisica`, `ferramentas/teste-movimento.js`, `teste-tiro3d.js`, `teste-carro.js` |
| Relevo | encostas limitadas a ~40° (sem barrancos), para tudo ser subível a pé |

## 4.1 Física e regras numéricas

| Constante | Valor |
|---|---|
| Mapa | 160 × 104 quadrados de 40 px = **192 × 125 m** (1 px = 3 cm) |
| Raio do jogador | 14 px (42 cm) |
| Velocidade | andar 200 · correr 310 · agachado 105 · mirando 145 (px/s) — **sem fôlego**: corre à vontade |
| Pulo | 158 px/s para cima, gravidade 340 px/s² (~1,1 m de altura) |
| Granada | força 640, gravidade 340, pavio 2,6 s, raio 175 px (5,25 m), dano 115 (alcance ~33 m olhando reto) |
| Raio de acerto da bala | corpo + 8 px (armas) · corpo + 3 px (sniper) |
| Precisão | 1º tiro após pausa ×0,5 · andando até ×1,45 · no ar ×1,6 · "bloom" de até 0,03 que some em 0,12 s |

---

## 5. Recursos (assets) e licenças

| Pasta | Tamanho | Origem / licença |
|---|---|---|
| `public/modelos/personagens` | ~96 MB | Quaternius Superhero + animações; extras Kenney/Grab3D |
| `public/modelos/equip` | ~3 MB | Quaternius SWAT, Soldado, Armor Metal/Couro/Ouro (CC0) — colete/capacete/corpos táticos |
| `public/modelos/real` | ~58 MB+ | Poly Haven (CC0) — banco, barril, carro coberto, hidrante, arbustos, caixa, galão, caixa médica, banco modular; CarConcept (CC BY 4.0) |
| `public/texturas` | ~6 MB | Poly Haven (CC0): grama, asfalto, concreto, calçada, metal, telha metálica, tijolo, reboco, telha, madeira, casca, terra/folhas |
| `public/modelos/cars` | ~5 MB | Quaternius Ultimate Cars (padrão) + Kenney (LOD/van) CC0 |
| `public/sons` | passos + UI + tiros | Kenney (passos/UI) + Free Firearm Sound Library (tiros, CC0) |
| `public/lib/three.min.js` | 849 KB | three.js r186 (MIT) |

Créditos completos em `COMO-JOGAR.md`.
Fontes grátis leves para novos assets (CC0, GLB 1K, OGG): [ASSETS-GRATIS.md](ASSETS-GRATIS.md).

**Otimização (28/11/2026)** — `node ferramentas/otimizar-assets.js` (Node + ffmpeg, sem baixar nada; originais em `assets-originais/`):
texturas regravadas (rugosidade e objetos pequenos em 512/256 px), `animacoes.glb` só com as 21 animações usadas,
`CarConcept.glb` sem as 58 peças escondidas (motor, interior, freios) e com imagens encolhidas.
**1ª visita de um jogador: 34,2 MB → 11,7 MB** (comprimido). A física (Rapier) começa a baixar ainda no lobby.

**Otimização (07/12/2026)** — a mesma ferramenta passou a cobrir as texturas e objetos de foto que entraram depois
(concreto, zinco, chapa, hidrante, galão, caixa médica, banco modular, arbustos), tira a versão "aged" do hidrante e os
canais de UV/cor sem uso dos equipamentos (`node ferramentas/otimizar-assets.js hidrante equip` roda só essas etapas,
sem ffmpeg). O servidor manda brotli para quem aceita. **Página até a partida: 42,4 MB → 20,9 MB** (comprimido).

---

## 6. Requisitos (estimados, não medidos em várias máquinas)

| | Mínimo | Recomendado |
|---|---|---|
| Navegador | Chrome/Edge/Firefox com WebGL 2 | Chrome ou Edge atualizado |
| Placa de vídeo | integrada recente (qualidade baixa) | dedicada (GTX 1050 / RX 560 ou melhor) |
| Memória | 4 GB | 8 GB |
| Internet (jogador) | 2 Mbps, ping < 150 ms | ping < 80 ms |
| Anfitrião | Node.js instalado + `JOGAR.bat` | upload de 10 Mbps para 8 jogadores |

---

## 7. Arquivos principais

```
cerco/
├─ JOGAR.bat               liga o servidor e gera o link para os amigos
├─ server.js               HTTP + WebSocket + contas + link (Cloudflare)
├─ sala.js                 simulação da partida (30 Hz)
├─ dados/                  perfis e mundos salvos
├─ ferramentas/cloudflared.exe
└─ public/
   ├─ index.html, estilo.css
   ├─ shared.js            mapa + física + armas (cliente e servidor)
   ├─ lib/three.min.js     motor gráfico base
   ├─ js/mundo3d.js        cenário, luz, céu, água, grama, árvores, pós
   ├─ js/jogo3d.js         laço do jogo, câmera, mira, efeitos
   ├─ js/personagem.js     personagens e animação
   ├─ js/modelos3d.js      carros e modelos
   ├─ js/itens3d.js        armas e itens 3D
   ├─ js/ui.js, lobby.js, lobby3d.js, audio.js
   ├─ modelos/, texturas/, sons/
```

---

## 8. Em andamento (ainda não está no ar)

- Direção de arte **realista** (cores, chão, céu, árvores, capim, morros maiores): feita nos arquivos,
  conferida no servidor de teste, **falta religar o servidor principal**.
- Casas mais altas com telhado e **prédios de dois andares**: pedido, não começado.
- Movimento e animação dos bonecos mais lisos: pedido, não começado.
- Pontes e viadutos; carros realistas de 4 portas: guardados para depois.
