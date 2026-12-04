# Login com a conta Google no CERCO

Com o login Google, a conta de cada jogador fica salva para sempre: nível, skins do Cofre, amigos e estatísticas.
E ninguém mais consegue entrar usando o apelido de outra pessoa.

Enquanto você não fizer os passos abaixo, **nada muda**: todo mundo continua entrando só com o apelido.

---

## Parte 1: criar o "Client ID" no Google (uma vez só, uns 10 minutos)

O Client ID é um código que diz ao Google "este jogo pode mostrar o botão Entrar com Google". É grátis.

1. Abra **https://console.cloud.google.com** e entre com a sua conta Google.
2. No alto da página, clique na caixinha de projeto e depois em **Novo projeto**.
   Dê o nome `CERCO` e clique em **Criar**. Espere uns segundos e selecione esse projeto.
3. No menu da esquerda (☰), vá em **APIs e serviços** → **Tela de consentimento OAuth**
   (em algumas contas o nome é **Google Auth Platform**). Clique em **Começar**:
   - **Nome do app:** `CERCO`
   - **E-mail de suporte:** o seu e-mail
   - **Público-alvo:** **Externo**
   - **Dados de contato:** o seu e-mail
   - Aceite e clique em **Criar**.
4. Ainda ali, abra **Público-alvo** e clique em **Publicar aplicativo** → **Confirmar**.
   > Se você pular isso, só os e-mails da lista "Usuários de teste" conseguem entrar.
   > Os seus amigos veriam a mensagem "Acesso bloqueado". O jogo só pede nome e e-mail,
   > então o Google não pede revisão nenhuma para publicar.
5. Vá em **Clientes** (ou **Credenciais** → **Criar credenciais** → **ID do cliente OAuth**):
   - **Tipo de aplicativo:** **Aplicativo da Web**
   - **Nome:** `CERCO navegador`
   - Em **Origens JavaScript autorizadas**, clique em **Adicionar URI** e coloque:
     - `http://localhost:3000`
     - o link dos amigos que aparece na janela preta, por exemplo `https://palavras-aleatorias.trycloudflare.com`
       (veja a Parte 3: esse link muda)
   - **URIs de redirecionamento autorizados:** deixe vazio. Não precisa.
   - Clique em **Criar**.
6. Vai aparecer o **ID do cliente**, um texto comprido que termina em
   `.apps.googleusercontent.com`. Copie esse texto.

## Parte 2: colar o Client ID no jogo

1. Abra a pasta do jogo: `C:\ESTUDIO-VIDEOS\JOGOS\cerco`
2. Abra o arquivo **`google-client-id.txt`** no Bloco de Notas.
3. Cole o ID numa linha sozinha embaixo dos comentários (as linhas com `#` são ignoradas) e salve.
4. Recarregue a página do jogo (F5). O botão **Fazer login com o Google** aparece na tela de entrada.
   Não precisa reiniciar o servidor.

Esse arquivo fica **fora do código** e não vai para o GitHub (está no `.gitignore`).
Quem prefere variável de ambiente pode usar `GOOGLE_CLIENT_ID` no lugar do arquivo.

## Parte 3: o link do trycloudflare muda toda vez

O Google só mostra o botão nos endereços que você autorizou no passo 5.
O link `https://....trycloudflare.com` é **diferente cada vez que o servidor liga**.
Então, com o link novo, o botão do Google dá erro para os amigos (`origin_mismatch` ou "origem não permitida").

Você tem 3 saídas:

| Jeito | Como | Bom para |
|---|---|---|
| **A. Atualizar o link** | Cada vez que ligar o servidor, vá no Console → **Clientes** → **CERCO navegador** → **Origens JavaScript autorizadas** → adicione o link novo → **Salvar**. O Google pode levar de 5 minutos a algumas horas para aceitar. | Testar agora, sem gastar nada. |
| **B. Domínio fixo (recomendado)** | Compre um domínio barato (uns R$ 40 por ano) e crie um **túnel nomeado** grátis da Cloudflare (Cloudflare Zero Trust → Networks → Tunnels), apontando `jogo.seudominio.com.br` para `http://localhost:3000`. Autorize esse endereço no Console **uma vez só**. | Jogar sempre, sem mexer mais em nada. |
| **C. Google só no seu PC** | Autorize só `http://localhost:3000`. Você usa o Google; os amigos continuam entrando pelo apelido. | Quando ninguém mais precisa do Google. |

> Endereços com número (o IP do Radmin VPN, tipo `http://26.12.34.56:3000`) **não funcionam** com o Google:
> o Google só aceita `localhost` ou um endereço com nome (domínio). Pelo Radmin, use o apelido.

## Como cada jogador usa

- **Conta nova:** na tela de entrada, clique em **Fazer login com o Google** e escolha um apelido.
- **Já tinha apelido:** clique em **Fazer login com o Google** e digite **o mesmo apelido de antes**.
  O nível, as skins e os amigos vão junto. Outra forma: dentro do jogo, **⚙ Ajustes → Conta → Continuar com o Google**.
- Depois de ligado ao Google, aquele apelido **só entra pelo Google**. No mesmo PC o jogo lembra sozinho.
- Entrou num PC que não é seu? **⚙ Ajustes → Conta → Sair de todos os PCs**.

## Se der problema

| O que aparece | O que fazer |
|---|---|
| O botão do Google não aparece | Confira se o ID no `google-client-id.txt` termina em `.apps.googleusercontent.com` e se não tem espaço nem aspas. Recarregue a página. |
| "origin_mismatch" ou "origem não permitida" na janelinha do Google | O endereço que está na barra do navegador não está nas **Origens JavaScript autorizadas** (Parte 3). |
| "Acesso bloqueado: o app está em teste" | Faltou o passo 4 da Parte 1 (**Publicar aplicativo**). |
| "Token feito para outro Client ID" | O ID colado no arquivo é de outro cliente. Copie de novo o ID do **CERCO navegador**. |
| "O apelido já está ligado a outra conta Google" | Esse nome já é de outra pessoa. Escolha outro apelido. |
| Alguém perdeu o acesso à própria conta Google | No arquivo `dados\jogadores.json`, apague os campos `google`, `googleEmail` e `sessoes` daquele jogador **com o servidor desligado**. Faça uma cópia do arquivo antes. |
