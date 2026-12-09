# S/A Armazém Pet — site da loja

Site da **S/A Armazém Pet** — agropecuária e petshop em **Muriaé, MG** — para vender online somente para a região.

- Vitrine com busca, categorias, promoções e carrinho
- Entrega só em Muriaé (taxa de **R$ 7,00**, **grátis acima de R$ 100,00**) ou **retirada na loja** (grátis)
- Cliente compra **sem login** (convidado) ou cria conta e acompanha os pedidos em "Minha conta"
- Pedido finalizado vai para o **WhatsApp da loja (+55 32 98853-2033)** com nome, endereço, pagamento, itens e total
- **Área do lojista** separada, com login próprio: produtos, categorias, pedidos, configurações e equipe da loja
- Produtos salvos em **banco de dados SQLite** com a foto salva junto ao produto

> O site não envia o WhatsApp sozinho: ao finalizar, o cliente toca no botão verde
> "Enviar pedido no WhatsApp da loja" e confirma o envio no próprio WhatsApp.

## Como rodar localmente

Pré-requisitos: **Node.js 22 ou mais novo** (o banco usa o `node:sqlite`, que já vem embutido no Node).

```bash
npm install
npm start
```

Depois abra http://localhost:3000 no navegador.

Para desenvolver (o servidor reinicia sozinho ao salvar arquivos):

```bash
npm run dev
```

Na primeira execução o servidor cria sozinho o banco em `data/loja.db` e já deixa
cadastradas as categorias **Rações para Cães** e **Rações para Gatos**. O catálogo começa
vazio de propósito — os produtos são os da loja e devem ser cadastrados na área do lojista.

### Configuração (opcional)

```bash
cp .env.example .env
```

Edite o `.env` para mudar a porta, o WhatsApp da loja e, principalmente, o `JWT_SECRET`
(segredo dos logins — gere um valor longo e aleatório; sem ele, todo mundo é deslogado
a cada reinício do servidor). O arquivo `.env` nunca vai para o Git.

## Administrador total e acesso de lojista

Ninguém cria conta de lojista sozinho pela página do site — senão
qualquer um poderia entrar dizendo que é lojista. O fluxo é:

1. **O dono da loja cria o administrador total no terminal do servidor**
   (só quem tem acesso ao servidor consegue fazer isso):
   ```bash
   node scripts/criar-admin-total.js --nome "Vitin" --email vitim@exemplo.com --senha "senha-forte"
   ```
   O script recusa se já existir um administrador total. Guarde bem a senha.
2. **Quem quer ser lojista pede acesso** na página: abra o site, clique em
   **"Área do lojista"** no rodapé e preencha **"Solicitar acesso de lojista"**.
   O pedido fica pendente — quem pediu **não consegue entrar** enquanto
   não for aprovado.
3. **O administrador total aprova (ou recusa)** na aba **"Equipe da loja"**,
   na seção "Pedidos de acesso pendentes". Quem foi aprovado vira lojista
   e já pode entrar com e-mail e senha.
4. Só o administrador total pode **adicionar lojistas direto, aprovar ou
   recusar pedidos e remover lojistas**. Lojistas comuns veem a equipe,
   mas não têm esses botões. Não é possível remover o último administrador
   total nem a própria conta.

Se a loja já tinha lojistas antes desta regra, o lojista mais antigo vira
o administrador total automaticamente na primeira vez que o servidor roda.

## Como cadastrar produtos

1. Entre na **Área do lojista**.
2. Na aba **Produtos**, preencha nome, preço e (se houver) o preço promocional.
   O preço promocional precisa ser menor que o preço normal e aparece riscado na vitrine.
3. Escolha a categoria, o estoque e envie a **foto do produto**.
4. Clique em **Salvar produto**.

Para criar uma categoria nova, use a aba **Categorias**. Para remover um produto,
use **Excluir** na lista — a foto dele também é apagada.

## As fotos não somem ao atualizar

As fotos dos produtos ficam guardadas no **servidor**, na pasta `uploads/`, e o
caminho de cada foto fica salvo no banco de dados (`data/loja.db`). Nenhum dos
dois vai para o Git — o `.gitignore` já ignora os dois de propósito. Por isso:

- **A foto aparece para todo mundo que acessa o site**, não só para quem cadastrou.
  O navegador de qualquer visitante baixa a foto do endereço `/uploads/...` do servidor.
- **Atualizar o site não apaga nada.** Atualizar é só baixar o código novo e
  reiniciar — nunca apagar as pastas `data/` e `uploads/`:
  ```bash
  git pull
  npm install --production
  # reinicie o servidor (ex.: pm2 restart armazem-pet)
  ```
  O script `scripts/deploy.sh` faz exatamente isso na VPS, sem tocar nessas pastas.
- **Em hospedagem gerenciada (Railway/Render), é preciso um volume persistente.**
  O disco dessas plataformas é apagado a cada novo deploy, então monte um volume
  (ex.: em `/dados`) e aponte as duas pastas para ele no `.env`:
  ```bash
  DB_PATH=/dados/loja.db
  UPLOADS_DIR=/dados/uploads
  ```
  Sem o volume, o banco e as fotos somem no próximo deploy.
- **Em VPS, basta não apagar as pastas.** O `UPLOADS_DIR` pode ficar no padrão
  (`./uploads`) e o backup é copiar `data/` e `uploads/` juntos — o script
  `scripts/backup.sh` faz isso e guarda o arquivo em `backups/` com a data no nome.

Resumindo: código vai para o GitHub; **dados e fotos ficam no servidor** e só
saem de lá se alguém apagar as pastas ou se a hospedagem não tiver volume persistente.

## Como funciona um pedido

1. O cliente monta o carrinho (a barra mostra quanto falta para o frete grátis).
2. No checkout, escolhe **entrega em Muriaé** ou **retirada na loja**, preenche nome,
   telefone, endereço (só para entrega) e a forma de pagamento.
   Quem tem conta tem os dados pré-preenchidos; quem não tem, compra como convidado.
3. Ao confirmar, o pedido fica registrado e aparece na aba **Pedidos** da área do lojista,
   com o status `pendente`. O lojista muda o status (confirmado → preparando → pronto → entregue).
4. Na tela de confirmação aparece o botão verde **"Enviar pedido no WhatsApp da loja"**,
   que abre o WhatsApp com a mensagem pronta (nome, telefone, endereço ou retirada,
   pagamento, itens, taxa e total). O cliente toca em enviar.

Os valores do pedido (subtotal, frete e total) são calculados no servidor a partir dos
preços do banco — o navegador nunca define o valor.

## Estrutura do projeto

```
.
├── server.js          # Servidor Express + todas as rotas da API
├── src/
│   ├── db.js          # Banco SQLite (tabelas, configurações e dados iniciais)
│   └── auth.js        # Senhas com hash, tokens JWT e proteção das rotas
├── public/
│   ├── index.html     # O site (vitrine, checkout, conta e área do lojista)
│   ├── styles.css     # Visual laranja e azul da loja
│   ├── app.js         # Lógica do site (carrinho, pedidos, painel do lojista)
│   └── logo.jpg       # Logo da loja
├── uploads/           # Fotos dos produtos (ignorada pelo Git)
├── data/
│   └── loja.db        # Banco de dados SQLite (ignorado pelo Git)
├── scripts/
│   ├── deploy.sh      # Atualizar o site na VPS sem apagar dados e fotos
│   ├── backup.sh      # Backup de data/ e uploads/ com a data no nome
│   ├── criar-admin-total.js  # Criar o administrador total (terminal do servidor)
│   └── importar-produtos.js  # Importar/reimportar o catálogo do seed
├── .env.example       # Modelo de configuração (PORT, JWT_SECRET, DB_PATH, UPLOADS_DIR)
└── package.json
```

### API (resumo)

| Rota | O que faz |
| --- | --- |
| `GET /api/config` | Configurações públicas da loja (frete, pagamentos, WhatsApp) |
| `GET /api/categorias` e `GET /api/produtos` | Vitrine (com `?busca=` e `?categoria=`) |
| `POST /api/auth/registro` e `/api/auth/login` | Conta do cliente |
| `GET /api/auth/eu` e `GET /api/pedidos` | Dados e pedidos do cliente logado |
| `POST /api/pedidos` | Criar pedido (convidado ou cliente logado) |
| `POST /api/admin/solicitar-acesso` | Pedir acesso de lojista (fica pendente até o administrador total aprovar) |
| `POST /api/admin/login` | Login do lojista |
| `POST/PUT/DELETE /api/admin/produtos` | Produtos (com foto) — só lojista (`GET /api/admin/produtos` lista todos, inclusive inativos) |
| `POST/PUT/DELETE /api/admin/categorias` | Categorias — só lojista |
| `GET /api/admin/pedidos` e `PATCH /api/admin/pedidos/:id` | Pedidos e mudança de status — só lojista |
| `GET/PUT /api/admin/config` | Taxa de entrega, frete grátis, pagamentos e WhatsApp — só lojista |
| `GET/POST /api/admin/equipe` | Lojistas da equipe — listar (lojista), adicionar (só administrador total) |
| `DELETE /api/admin/equipe/:id` | Remover lojista — só administrador total (não remove a si mesmo nem o último total) |
| `GET /api/admin/solicitacoes` | Pedidos de acesso — só administrador total |
| `POST /api/admin/solicitacoes/:id/aprovar` | Aprovar pedido e criar a conta de lojista — só administrador total |
| `POST /api/admin/solicitacoes/:id/recusar` | Recusar pedido — só administrador total |

## Como colocar online

O projeto é um único servidor Node.js com banco em arquivo — qualquer hospedagem que
rode Node.js serve. Algumas opções:

**Opção 1 — VPS (ex.: Hostinger, DigitalOcean, Contabo)**
1. Instale o Node.js 22+ no servidor.
2. Copie o projeto, rode `npm install` e crie o `.env` com `PORT` e `JWT_SECRET`.
   Para atualizar depois, rode `bash scripts/deploy.sh` — ele baixa o código novo
   e reinicia sem tocar em `data/` e `uploads/`.
3. Rode com um gerenciador de processos: `npm install -g pm2 && pm2 start server.js --name armazem-pet`
   (ou `systemd`, se preferir).
4. Aponte o domínio **saarmazempet.com.br** para o IP do servidor (registro A no painel
   do domínio) e coloque um proxy reverso (Nginx) com HTTPS (Let's Encrypt / certbot).
5. Faça backup regular de `data/loja.db` e da pasta `uploads/` — ali estão os produtos,
   os pedidos e as fotos.

**Opção 2 — Plataforma gerenciada (ex.: Railway, Render, Fly.io)**
1. Conecte o repositório do GitHub na plataforma e configure o serviço Node.js
   (`npm install` + `npm start`).
2. Defina as variáveis de ambiente `JWT_SECRET` e `WHATSAPP_NUMBER`.
3. **Atenção:** nessas plataformas o disco é apagado a cada novo deploy, então use um
   **volume persistente** para as pastas `data/` e `uploads/`, ou o banco e as fotos
   somem. Monte o volume (ex.: em `/dados`) e aponte as variáveis para ele:
   `DB_PATH=/dados/loja.db` e `UPLOADS_DIR=/dados/uploads`. É o ponto mais importante
   ao usar este tipo de hospedagem. Veja também a seção
   **"As fotos não somem ao atualizar"** acima.
4. Aponte o domínio **saarmazempet.com.br** para o endereço que a plataforma fornecer
   (registro CNAME ou A, conforme a plataforma).

Depois de online, teste o fluxo completo: crie o lojista, cadastre um produto,
faça um pedido como convidado e confira se a mensagem chega no WhatsApp da loja.

## Backup

O que não pode ser perdido: **`data/loja.db`** (produtos, clientes, pedidos e
configurações) e a pasta **`uploads/`** (fotos dos produtos). Copie os dois juntos
e com frequência. O código, por outro lado, está todo neste repositório.

## Importação dos produtos (planilha da loja)

O catálogo inicial veio da planilha da loja (`PRODUTOS_-ARMAZEM_PET.xls`,
3.895 linhas) e está no arquivo **`data/produtos-seed.json`** — ele vai para
o Git, diferente do banco, para o site já nascer com os produtos.

Regras aplicadas na importação:

- Só foram usados **nome, preço e quantidade em estoque**. Código de
  barras, código interno, categoria, descrição e as outras colunas da
  planilha foram ignoradas.
- **Estoque mínimo de 10:** todo produto com estoque zerado, negativo ou
  abaixo de 10 ficou com 10 no estoque.
- **126 linhas ficaram fora** por estarem sem preço (preço zerado),
  incluindo as linhas de "EXCLUIR", que são marcação interna da planilha.
- **68 produtos** estavam marcados como inativos na planilha e entraram
  como inativos: não aparecem na vitrine até o lojista ativá-los.
- Resultado: **3.769 produtos**, sendo **2.853 com foto** e **916 sem foto**.

As fotos foram buscadas na internet, uma por produto, e o endereço da
foto fica salvo no campo `imagem` de cada produto. As fotos são
carregadas do site de origem; produtos sem foto continuam sem foto e
podem receber uma foto depois, na área do lojista. Fotos com menos de
800px no lado maior tiveram uma versão maior procurada quando existia.

**Na VPS (ou em qualquer instalação nova), o seed é importado sozinho
na primeira execução**, quando a tabela de produtos ainda está vazia
(ver `src/db.js`). Depois disso o banco é a fonte da verdade: apagar
produtos no site não apaga o seed, e o seed não reimporta sozinho.

Para importar ou reimportar manualmente (só entra o que ainda não
existe no banco, pelo nome — rodar de novo não duplica nada):

```bash
node scripts/importar-produtos.js
# ou, com outro arquivo de seed:
node scripts/importar-produtos.js caminho/para/outro-seed.json
```
