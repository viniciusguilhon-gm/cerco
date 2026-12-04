# CERCO: Guerra de Quadrilhas

Jogo de tiro em 3D, em terceira ou primeira pessoa, com dois times: 🦈 **Tubarões** contra 🦂 **Escorpiões**. Dá para jogar 2x2, 3x3 ou 4x4.
Abre no navegador e só precisa do Node.js, que já está no seu PC.

## Como abrir
1. **Quem hospeda** (uma pessoa só) dá 2 cliques no `JOGAR.bat`. Abre uma janela preta (deixe ela aberta) e o jogo no navegador, sem limite de FPS.
   Se o Windows perguntar sobre o **Firewall**, marque "Redes privadas" e clique em **Permitir**.
2. Em uns 10 segundos aparece na janela preta o **LINK PARA OS AMIGOS** (tipo `https://palavras-palavras.trycloudflare.com`). Ele **já fica copiado**: é só colar no WhatsApp ou no Discord.
   No lobby também aparece o botão verde **🔗 COPIAR LINK PARA AMIGOS**.
3. **Os amigos só clicam no link.** Abre no navegador deles, sem instalar nada, e eles entram no seu jogo.
- O link **muda toda vez** que você abre o `JOGAR.bat`: mande o novo a cada sessão.
- Só funciona enquanto a sua janela preta estiver aberta. Com 8 pessoas, a sua internet precisa de uns **6 Mbps de upload**.
- Se a internet de alguém piscar, o jogo **reconecta sozinho** e volta para o mesmo mundo.
- O link usa o Cloudflare Tunnel (`ferramentas/cloudflared.exe`, grátis, da Cloudflare). Sem internet, ainda dá para jogar pela rede da casa ou pelo Radmin VPN, usando os endereços da janela preta.

## Lobby
Na primeira vez você digita o apelido; depois o jogo **entra direto no lobby**. Para trocar de nome, clique no seu nome no canto de cima.
- **Seu ID** (ex.: `#4821`) fica no alto da tela. Clique nele para copiar e mande para os amigos.
- **JOGAR**: escolha o mundo (criar, entrar com o código de 5 letras ou continuar um salvo) e aperte JOGAR.
- **Grupo**: clique no **+** ao lado do personagem (ou na aba Amigos) e convide um amigo online. O grupo vai junto para o mundo do líder, no mesmo time. Cabem até 4 pessoas.
- **VESTIÁRIO**: corpo, pele, cabelo, barba, roupa, calça, tênis, chapéu, acessório e cores. Arraste o personagem para girar.
- **AMIGOS**: adicione pelo **ID** (`#4821`) ou pelo apelido, aceite pedidos, veja quem está online, convide ou entre no mundo dele.
- **Novidades** (card no alto à esquerda), **🕺 Gesto** (seu boneco dança) e **⚙ Configurações** (também abre com **Esc** no jogo):
  - **Mira e controles**: mira **Padrão** ou **Precisa**, força da mira, sensibilidade, **suavizar câmera**, retículo e inverter mouse.
  - **Câmera**: 1ª ou 3ª pessoa, campo de visão, distância, ombro e tremor.
  - **Áudio**: geral, tiros, passos, carros, ambiente e menus.
  - **Gráficos**: qualidade, resolução, sombras, grama, distância, limite de FPS, brilho e contador de FPS.
  - **Teclas**: troque qualquer tecla.

## Mira Padrão x Mira Precisa
- **Padrão**: perto de um inimigo a mira gruda e acompanha ele. Arrastando o mouse **para cima** enquanto está grudada, ela sobe para a **cabeça**.
- **Precisa**: mira solta, sem ajuda nenhuma.

## Mundos salvos
Cada mundo tem um código. **Tudo fica salvo** em `dados/salas/`: cofres, construções, territórios, melhorias da base, **baús** e a **mochila de cada um**.
Ao criar o mundo você escolhe o tamanho dos times, a meta, o tempo, a hora do dia, os bots e o **tempo na prisão (3, 5 ou 10 min)**.

## Objetivo
🏆 **Vence o time que encher o cofre até a meta** ($5.000, $10.000 ou $20.000). Depois começa uma nova guerra no mesmo mundo; baús e mochilas continuam, as melhorias da base zeram.

| De onde vem dinheiro | Como |
|---|---|
| 🎒 Loot no chão | Armas, munição, kits, coletes, granadas e mais ficam **espalhados pelo mapa e dentro das casas** (inclusive no 2º andar). Chegue perto e aperte **F** para pegar. O anel embaixo mostra a raridade. O que é pego aparece de novo em outro lugar |
| 🟪🟨 Caixas especiais | Só **épicas (roxas)** e **lendárias (douradas)**: segure **E**. Sempre vem arma da raridade da caixa, munição, proteção nível 2 ou 3, um item tático e dinheiro |
| ⭐ Caixa lendária | Aparece num lugar perigoso (túnel, morros, estrada do lago). Abrir leva 10 s e **todo mundo fica sabendo**. Vem arma épica/lendária, proteção nível 3, adrenalina e $400 |
| 🏪 Assaltos | Mercadinhos e farmácias: segure **Y** 12 s. O **alarme toca para todos**. $450 a $750. O caixa enche de novo em 3 min |
| 📦 Carga | Cai num canto do mapa. Leve até o **seu cofre** (fica mais lento carregando): **+$900 no cofre** e $150 para você. Se cair, a carga fica no chão |
| 🔧 Desmanche | Pare um **carro roubado** (que não é da sua base) dentro do Desmanche e segure **E** 6 s: $500 a $900 |
| ⛽ Posto e 🔧 Desmanche | **Territórios**: fique dentro sem inimigos até dominar. Cada um paga **$60 a cada 30 s** |
| 🏭 Oficina da base | Melhoria comprada na loja: rende dinheiro sozinha no cofre. O inimigo pode **sabotar** (8 s segurando Y) e ela para por 2 min |
| 🎯 Cabeça a prêmio | Quem derruba 3 ou mais seguidos aparece no mapa de todo mundo e vale de $250 a $1000 para quem derrubar ou render |
| 🚚 Carro-forte · 🏦 Banco · 📦 Pacote | Eventos: exploda o carro-forte, segure o banco 20 s ($2000), pegue o pacote (Fuzil Dourado) |
| ⛓️ Prender inimigo | Renda, leve até a cela da sua base: +$250 no cofre |
| 💰 Cofre inimigo | Segure **Y** no cofre deles para roubar |

⚠️ **Dinheiro na mão não conta**: leve até o seu cofre e segure **E**. Se morrer, 70% do dinheiro cai e **sua mochila inteira fica numa bolsa** no chão. Guarde o que é valioso no **baú do time**.

## Armas e raridade
A cor mostra a raridade: ⚪ Comum · 🟢 Incomum · 🔵 Raro · 🟣 Épico · 🟡 Lendário. Quanto mais rara: mais dano, pente maior, menos coice e recarga mais rápida.

| Tipo | Armas | Munição |
|---|---|---|
| Pistolas | Pistola 9mm, Revólver .357, Pistola Automática | Munição de pistola |
| Submetralhadoras | Submetralhadora, Submetralhadora Tática | Munição de submetralhadora |
| Doze | Doze de Bomba, Doze Automática | Cartucho 12 |
| Fuzis | Fuzil de Assalto, Fuzil Tático (rajada de 3), Fuzil Dourado (sempre lendário) | Munição de fuzil |
| Snipers | Sniper de Ferrolho, Sniper Pesada | Munição de sniper |
| Metralhadora | Metralhadora (100 balas, recarga lenta, anda mais devagar) | Munição de metralhadora |

Passe o mouse em cima da arma na mochila para ver dano, pente e alcance.

**Itens**: bandagem, kit médico, **colete, capacete e mochila nível 1, 2 e 3** (a mochila dá +4/+8/+12 espaços), **placa de proteção** (conserta o colete), **adrenalina** (corre 25% mais e cura aos poucos), granada, **granada de fumaça** (ninguém enxerga através, nem a mira gruda), C4, material, kit de reparo e galão.

**Pegar loot**: na bolsa, no baú ou na caixa, é só **clicar no item** que ele vai para a mochila (arrastar continua servindo para organizar).

### Torreta remota
Compra na loja da base ($1.000, nível 3) ou vem às vezes no pacote aéreo. Com ela na mão, o **holograma** mostra onde vai ficar (verde pode, vermelho não); clique monta no chão à sua frente. Não dá para montar em cofre, porta/portão, escada, baú/loja, cela ou em cima de alguém. Limite: 1 por jogador e 2 por time. Ela some em **90 s**, com **150 balas** gastas ou com **250 de vida** perdidos (bala e explosão inimiga).

- **Sozinha (vigia):** cuida de um cone de 110° à frente, até 28 m. Ao ver um inimigo dá um **bip duplo**, trava 0,6 s e começa a atirar. Fumaça e parede escondem você dela.
- **Pelo tablet (T):** a câmera vai para o topo da torreta e você gira 360°, até 48 m, atirando mais rápido e mais preciso (botão direito aproxima). **Seu corpo fica parado e exposto**: se ele levar um tiro, o controle cai na hora e a tela pisca em vermelho.
- **Engenheiro:** segure **E** perto da torreta do seu time para consertá-la.

## Render e prisão
Inimigo com vida zerada fica **caído**. Segure **Y** nele para **render**: você pega metade da mochila e do dinheiro, e ele fica algemado. Leve até a **cela da sua base** (dá para pôr no carro) e ele fica preso pelo tempo escolhido no mundo. Os amigos dele podem tirar as algemas ou invadir e **abrir a grade** (segurando E).

## O mapa
- **Bases nas pontas do mapa**, bem longe uma da outra, encostadas no anel de estradas (portão dos fundos sai direto nele).
- **Cidade no meio**, com o banco no centro, **2 armazéns** (norte e sul) e **2 galpões** cheios de caixas.
- **Posto a noroeste e desmanche a sudeste**: cada time tem um mais perto de casa; para pegar o outro, tem que atravessar o mapa.
- **Casebres no campo** com caixas de loot mais raro.
- **Campos, morros e estradas curvas** em volta, com ladeiras suaves. Do alto do morro você vê mais longe.
- **Lago ao norte**: quem cai na água **perde tudo da mochila**.
- **Túnel ao sul, no fundo de um vale**, com ladeiras nas duas pontas: rota escondida.
- **Portão nos fundos de cada base** para flanquear de carro.

## Teclas padrão (dá para trocar em Configurações > Teclas)
| Tecla | O que faz |
|---|---|
| W A S D | andar |
| Shift | liga a corrida (aperte de novo para voltar a andar) |
| C (segurar; ou liga/desliga nas configurações) | agachar (correndo: **desliza**, e dá para pular do carrinho) |
| Espaço | pular (no carro: freio de mão) |
| Clique / botão direito | atirar ou usar o item / mirar |
| 1 a 6 ou rodinha | trocar item |
| R · H | recarregar · curar |
| F | pegar loot do chão · entrar e sair do carro |
| E | ajudar e abrir: abrir baú/bolsa/loja, trancar portão (segurando: caixa, depositar no seu cofre, pacote, carga, levantar amigo, tirar algemas, abrir a cela, vender carro) |
| Y | atacar (segurando): roubar o cofre inimigo, arrombar o baú inimigo, render inimigo caído, assaltar loja, sabotar oficina |
| F · G | entrar/sair do carro · buzina |
| B · Q | construir · trocar parede/porta/mureta |
| V | 1ª / 3ª pessoa |
| T | controlar a sua torreta pelo tablet (T de novo sai) |
| Tab · L · M · X | mochila · loja (e melhorias da base) · mapa · placar |
| P | qualidade dos gráficos |

## Carros e gasolina
Carros de **4 portas levam 4 pessoas**; o **esportivo de 2 portas leva 2**. O motorista não atira, os passageiros atiram.
Cada carro tem tanque e gasta andando. Quando zera, o motor morre. Abasteça no **Posto ⛽**, na **garagem da base** ou com um **galão**.

## Classes
| Classe | Nível | Vantagem |
|---|---|---|
| 🎯 Atirador | 1 | +12% de dano e começa com mais munição |
| 🔧 Engenheiro | 1 | constrói pela metade do preço, paredes mais fortes, conserta mais o carro |
| ➕ Médico | 2 | cura mais rápido, regenera e cura aliados por perto |
| 💰 Assaltante | 4 | rouba 2x mais rápido, carrega mais dinheiro, corre mais |

## Se travar
O contador de FPS fica no canto da tela. Se estiver baixo, aperte **P** (alta, média, baixa). Na **baixa** o jogo tira as texturas de foto e fica bem mais leve. Também dá para baixar a **resolução**, desligar **sombras** e **grama** em Configurações > Gráficos. O jogo baixa a qualidade sozinho quando o PC sofre.

## Créditos
- Motor 3D: three.js (licença MIT).
- Bonecos e animações: Quaternius (Universal Base Characters, Universal Animation Library, SWAT, Soldado, Armor), CC0. Extras: Kenney Blocky Characters (CC0).
- Colete 3D (Armor Metal) e corpos SWAT/Soldado: Quaternius (CC0).
- Carros, prédios, postes e placas: Kenney (CC0). Sons de passos: Kenney Impact Sounds (CC0). Sons de interface: Kenney Interface Sounds (CC0).
- Sons de tiro: Free Firearm Sound Library (Ben Jaszczak et al.), CC0 — OGG curtos em `public/sons/tiros/`.
- Texturas de foto (tijolo, reboco, telha, asfalto, grama, terra/folhas, concreto, calçada, metal, telha metálica, casca) e props (bancos, barris, carros cobertos, hidrantes, arbustos, caixas, galões, caixa médica, bancos modulares): Poly Haven (CC0).
- Carro esportivo: "Car Concept" (Khronos glTF Sample Assets), CC BY 4.0, © 2024 Darmstadt Graphics Group GmbH; modelo e texturas de Eric Chadwick, a partir de um modelo de domínio público de Unity Fan.
- Lista de fontes grátis: `docs/ASSETS-GRATIS.md`. O resto é feito por código: armas, itens, casas, mapa, árvores e alguns sons sintéticos.
