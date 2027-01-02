// Banco de dados SQLite local (arquivo, sem servidor externo).
// Usa o módulo `node:sqlite`, embutido no Node.js 22+ — não precisa
// instalar nenhum pacote de banco. O arquivo fica em ./data/loja.db
// (ou no caminho da variável DB_PATH) e é ignorado pelo Git.
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
// .env carregado aqui dentro: servidor e scripts de terminal abrem
// o MESMO banco (DB_PATH do .env vale para os dois).
const { caminhoDoProjeto } = require('./env');
const { HORARIOS_PADRAO, normalizarHorarios, textoHorario,
  DATAS_FECHADAS_PADRAO, normalizarDatasFechadas,
  HORARIOS_ESPECIAIS_PADRAO, normalizarHorariosEspeciais,
  normalizarPausa, normalizarPausas, pausaAfetaTipo, textoRetornoPausa,
  textoMotivoPausa } = require('./horarios');

const DB_PATH = caminhoDoProjeto(process.env.DB_PATH, path.join(__dirname, '..', 'data', 'loja.db'));
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS clientes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nome TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    senha_hash TEXT NOT NULL,
    telefone TEXT DEFAULT '',
    endereco TEXT DEFAULT '',
    numero TEXT DEFAULT '',
    complemento TEXT DEFAULT '', -- ex.: casa dos fundos, apto 101 (opcional)
    ponto_referencia TEXT DEFAULT '', -- ex.: perto da padaria (opcional)
    bairro TEXT DEFAULT '',
    cidade TEXT DEFAULT 'Muriaé',
    cep TEXT DEFAULT '', -- CEP de onde a pessoa mora (pode ser outra cidade)
    token_versao INTEGER NOT NULL DEFAULT 0, -- sobe ao trocar a senha: sessões antigas caem
    criado_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS admins (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nome TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    senha_hash TEXT NOT NULL,
    telefone TEXT DEFAULT '', -- celular canônico (código do país + número)
    papel TEXT NOT NULL DEFAULT 'lojista', -- 'total' (administrador total) ou 'lojista'
    token_versao INTEGER NOT NULL DEFAULT 0, -- sobe ao trocar a senha: sessões antigas caem
    criado_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  -- Pedidos de acesso de lojista: quem pede NÃO vira lojista sozinho.
  -- O pedido fica 'pendente' até o administrador total aprovar ou recusar.
  CREATE TABLE IF NOT EXISTS solicitacoes_acesso (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nome TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    senha_hash TEXT NOT NULL,
    telefone TEXT DEFAULT '', -- celular canônico (código do país + número)
    status TEXT NOT NULL DEFAULT 'pendente', -- 'pendente', 'aprovado' ou 'recusado'
    criado_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS categorias (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nome TEXT NOT NULL UNIQUE,
    slug TEXT,
    icone TEXT DEFAULT 'paw', -- chave do ícone da vitrine (dog, cat, toy...)
    ordem INTEGER, -- ordem manual da vitrine (menor aparece primeiro)
    criado_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS produtos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nome TEXT NOT NULL,
    descricao TEXT DEFAULT '',
    preco REAL NOT NULL,
    preco_promocional REAL,
    -- Agendamento da promoção relâmpago (formato "AAAA-MM-DDTHH:MM",
    -- hora local da loja, sem fuso horário). Os dois podem ser nulos:
    -- sem datas, a promoção vale na hora; com datas, ela entra no
    -- início e sai sozinha no fim.
    promo_inicio TEXT,
    promo_fim TEXT,
    categoria_id INTEGER REFERENCES categorias(id) ON DELETE SET NULL,
    imagem TEXT DEFAULT '',
    estoque INTEGER NOT NULL DEFAULT 0,
    ativo INTEGER NOT NULL DEFAULT 1,
    -- Versão do produto: sobe a cada edição e a cada baixa/devolução
    -- de estoque. O formulário do lojista manda a versão que viu ao
    -- abrir; se mudou no meio-tempo, o servidor recusa salvar por
    -- cima com dados velhos (estoque/preço restaurados sem querer).
    versao INTEGER NOT NULL DEFAULT 1,
    criado_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  -- Variações de um produto (ex.: a mesma ração em 1kg e 15kg, ou a
  -- mesma bota nas numerações 37, 38, 39 e nas cores amarela e escura).
  -- Cada variação tem o próprio preço e o próprio estoque. Produtos
  -- sem variação usam o preço e o estoque da tabela de produtos.
  -- O CREATE TABLE IF NOT EXISTS roda a cada início do servidor, então
  -- bancos antigos ganham a tabela sozinhos na primeira execução nova.
  CREATE TABLE IF NOT EXISTS variantes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    produto_id INTEGER NOT NULL REFERENCES produtos(id) ON DELETE CASCADE,
    rotulo TEXT NOT NULL,
    preco REAL NOT NULL,
    -- Promoção PRÓPRIA da opção (etapa 4): preço promocional e janela
    -- só desta variação, no mesmo formato do produto. Produto com
    -- opções não usa mais o percentual da promoção do produto.
    preco_promocional REAL,
    promo_inicio TEXT,
    promo_fim TEXT,
    estoque INTEGER NOT NULL DEFAULT 0,
    ordem INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS pedidos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cliente_id INTEGER REFERENCES clientes(id) ON DELETE SET NULL,
    cliente_nome TEXT NOT NULL,
    telefone TEXT NOT NULL,
    tipo_entrega TEXT NOT NULL DEFAULT 'entrega', -- 'entrega' ou 'retirada'
    endereco TEXT DEFAULT '',
    numero TEXT DEFAULT '',
    complemento TEXT DEFAULT '', -- só na entrega; vazio na retirada
    ponto_referencia TEXT DEFAULT '', -- só na entrega; vazio na retirada
    bairro TEXT DEFAULT '',
    cidade TEXT DEFAULT 'Muriaé',
    cep TEXT DEFAULT '', -- CEP do endereço de entrega (Muriaé); vazio na retirada
    observacoes TEXT DEFAULT '',
    pagamento TEXT NOT NULL,
    troco_para REAL, -- pagando em dinheiro: troco para quanto (opcional)
    subtotal REAL NOT NULL,
    taxa_entrega REAL NOT NULL,
    total REAL NOT NULL,
    status TEXT NOT NULL DEFAULT 'pendente',
    -- Chave de idempotência do checkout: repetir o mesmo envio (rede
    -- caiu depois de gravar) devolve este pedido em vez de criar outro
    -- e baixar o estoque de novo. A chave expira depois de 30 minutos.
    chave_idempotencia TEXT,
    chave_resumo TEXT, -- resumo do pedido que gerou a chave: chave reusada com outro corpo não devolve este pedido
    itens TEXT NOT NULL, -- JSON: [{produto_id, nome, preco, quantidade}]
    entregue_em TEXT, -- quando foi marcado entregue (lembrete conta daqui)
    previsao_recebimento TEXT DEFAULT '', -- previsão mostrada ao confirmar (ex.: entrega no próximo dia fora do horário)
    criado_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS configuracoes (
    chave TEXT PRIMARY KEY,
    valor TEXT NOT NULL
  );

  -- Mapa do seed: liga cada produto do arquivo de importação ao produto
  -- do banco. Produto excluído no painel fica com produto_id NULL e o
  -- reimport NÃO o ressuscita; produto renomeado continua sendo o mesmo
  -- (o reimport atualiza pelo mapa, sem duplicar com o nome antigo).
  CREATE TABLE IF NOT EXISTS produtos_seed_mapa (
    chave TEXT PRIMARY KEY, -- nome do seed normalizado (ou id:<n> se o seed trouxer id)
    nome_seed TEXT NOT NULL,
    produto_id INTEGER REFERENCES produtos(id) ON DELETE SET NULL
  );

  -- Sessões encerradas no servidor pelo botão Sair: o token daquela
  -- sessão (jti) para de valer na hora, mesmo copiado. Outras sessões
  -- da mesma conta (outro aparelho) continuam valendo.
  CREATE TABLE IF NOT EXISTS sessoes_revogadas (
    jti TEXT PRIMARY KEY,
    expira_em INTEGER NOT NULL DEFAULT 0
  );

  -- Lembretes de retorno enviados pelo lojista (aba Lembretes): cliente
  -- que comprou e ficou 30+ dias sem voltar recebe uma mensagem no
  -- WhatsApp. Guardar o telefone (só dígitos) e quando foi lembrado
  -- evita lembrar a mesma pessoa de novo: ela só volta para a lista se
  -- comprar outra vez e sumir por mais 30 dias.
  CREATE TABLE IF NOT EXISTS lembretes_enviados (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    telefone TEXT NOT NULL, -- telefone para onde o lembrete foi (canônico)
    nome TEXT DEFAULT '',
    cliente_id INTEGER, -- conta lembrada, quando o pedido era de cliente logado
    criado_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  -- Carrinho esquecido de cliente LOGADO (aba Carrinhos do lojista):
  -- espelho do carrinho do navegador, sincronizado a cada mudança,
  -- para o lojista ver quem montou carrinho e não fechou e lembrar a
  -- pessoa no WhatsApp (nada automático, igual aos Lembretes).
  -- Convidado não entra: sem conta não há telefone garantido.
  -- Uma linha por cliente: esvaziar o carrinho ou fechar pedido
  -- apaga a linha. lembrado_em/lembrado_assinatura guardam o carrinho
  -- já lembrado: ele só volta para a lista se o cliente MUDAR o
  -- carrinho (assinatura = produto/opção/quantidade; preço mudando
  -- sozinho não conta como mudança).
  CREATE TABLE IF NOT EXISTS carrinhos_clientes (
    cliente_id INTEGER PRIMARY KEY REFERENCES clientes(id) ON DELETE CASCADE,
    itens TEXT NOT NULL, -- JSON: [{produto_id, variante_id, variante_rotulo, nome, preco, quantidade}]
    assinatura TEXT NOT NULL, -- resumo da composição (produto/opção/quantidade)
    lembrado_em TEXT, -- quando o lojista confirmou que lembrou ESTE carrinho
    lembrado_assinatura TEXT, -- composição que foi lembrada
    criado_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime')), -- quando o carrinho foi montado
    atualizado_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime')), -- última mudança de composição
    ultima_atividade_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime')) -- última volta/mexida do cliente; aba só depois de 2h sem atividade
  );

  -- Índices das listas paginadas (etapa 3): pedidos por status/cliente
  -- e produtos por categoria/ativo sem varrer a tabela inteira.
  CREATE INDEX IF NOT EXISTS idx_pedidos_status ON pedidos(status, criado_em DESC, id DESC);
  CREATE INDEX IF NOT EXISTS idx_pedidos_cliente ON pedidos(cliente_id, criado_em DESC, id DESC);
  CREATE INDEX IF NOT EXISTS idx_produtos_categoria ON produtos(categoria_id, ativo);
  CREATE INDEX IF NOT EXISTS idx_produtos_ativo ON produtos(ativo, criado_em DESC, id DESC);
  CREATE INDEX IF NOT EXISTS idx_variantes_produto ON variantes(produto_id, ordem, id);
`);

// ---- Migração: identidade estável da categoria (slug) ----
// Banner da home ("Ver rações", "Ver remédios") aponta para a
// categoria pelo slug, não pelo id: excluir e recriar a categoria
// (id novo) ou renomear não quebra o banner em silêncio.
const colunasCategorias = db.prepare('PRAGMA table_info(categorias)').all().map((c) => c.name);
if (!colunasCategorias.includes('slug')) {
  db.exec(`ALTER TABLE categorias ADD COLUMN slug TEXT`);
}
// Chave de identidade do produto do seed: nome sem acento/caixa/espaço
// repetido. "RACAO  X", "Ração x" e "racao x" são o mesmo produto.
// Bidi invisível fora de tudo que o seed grava (nome, descrição,
// categoria): igual ao textoUmaLinha do servidor — ele inverte a
// leitura sem aparecer. Letras de qualquer alfabeto ficam.
function semBidiInvisivelDb(valor) {
  return String(valor || '')
    .replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '');
}
function chaveNomeSeed(nome) {
  return semBidiInvisivelDb(nome).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/\s+/g, ' ').trim();
}
// Chave do PAINEL para nome de produto: letras, números, emoji e
// símbolos contam; pontuação comum/espaço não diferenciam
// ("Produto!" é "Produto", mas "Ração 🐶" não é "Ração 🐱" nem
// "Ração", e "Cães & Gatos" não é "Cães/Gatos"). O seed usa a
// mesma regra para não nascer duplicado que o painel recusaria
// (a chave de identidade do mapa continua a de cima).
function chaveNomePainel(nome) {
  return String(nome || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{S}&%#@*§\u203c\u2049\u3030\u303d]+/gu, '');
}
// Comprimento visível (grafemas), igual ao painel: emoji conta 1.
const SEGMENTADOR_GRAFEMAS_DB = typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter('pt-BR', { granularity: 'grapheme' }) : null;
function comprimentoVisivelDb(valor) {
  const texto = String(valor || '');
  if (!SEGMENTADOR_GRAFEMAS_DB) return [...texto].length;
  let total = 0;
  for (const _parte of SEGMENTADOR_GRAFEMAS_DB.segment(texto)) total++;
  return total;
}
function nomeSeedValido(nome) {
  return typeof nome === 'string' && !!nome.trim()
    && comprimentoVisivelDb(nome.trim()) <= 120
    && !/[\u0000-\u001f\u007f]/.test(nome)
    && /[\p{L}\p{N}]/u.test(nome);
}
function slugCategoria(nome) {
  // Emoji/símbolo entra codificado no slug ("Cães & Gatos" vira
  // caes--26--gatos, diferente de caes-gatos de "Cães/Gatos"): sem
  // isso as duas categorias geravam o mesmo endereço e a segunda
  // era recusada como "parecida demais", mesmo sendo nome
  // diferente na chave do painel. O hífen dobrado não nasce de
  // pontuação digitada (corrida de pontuação vira um hífen só),
  // então "Pet -26- Shop" nunca colide com "Pet & Shop". Nome sem
  // símbolo gera o slug de sempre.
  const limpo = semBidiInvisivelDb(nome).normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const partes = [];
  let palavra = '';
  const fecharPalavra = () => {
    if (palavra) { partes.push(palavra); palavra = ''; }
  };
  for (const ch of limpo) {
    if (/[\p{L}\p{N}]/u.test(ch)) { palavra += ch; continue; }
    fecharPalavra();
    if (/[\p{S}&%#@*§\u203c\u2049\u3030\u303d]/u.test(ch)) {
      partes.push(`-${ch.codePointAt(0).toString(16)}-`);
    }
  }
  fecharPalavra();
  const base = partes.join('-').replace(/^-+|-+$/g, '');
  return base || 'categoria';
}
{
  const semSlug = db.prepare('SELECT id, nome FROM categorias WHERE slug IS NULL OR slug = ?').all('');
  const usados = new Set(db.prepare('SELECT slug FROM categorias WHERE slug IS NOT NULL').all().map((c) => c.slug));
  const gravarSlug = db.prepare('UPDATE categorias SET slug = ? WHERE id = ?');
  for (const c of semSlug) {
    let slug = slugCategoria(c.nome);
    if (usados.has(slug)) slug = `${slug}-${c.id}`;
    usados.add(slug);
    gravarSlug.run(slug, c.id);
  }
}
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_categorias_slug ON categorias (slug)');

// ---- Migração: ícone e ordem manual da categoria (etapa 4) ----
// A vitrine deixa de depender de ordem fixa no código: cada categoria
// guarda o próprio ícone (chave do desenho, ex.: 'dog') e a própria
// posição. Bancos antigos ganham as colunas preenchidas com a ordem
// definida da loja e o ícone padrão de cada categoria conhecida;
// categoria fora da lista entra depois, em ordem alfabética, com a
// pata ('paw') — o lojista ajusta ícone e ordem no painel.
const CATEGORIAS_INICIAIS = [
  'Rações para Cães',
  'Rações para Gatos',
  'Brinquedos',
  'Rações para Outros Animais',
  'Saúde e Veterinária',
  'Agropecuária e Jardim',
  'Petiscos e Ossos',
  'Higiene e Beleza',
  'Acessórios',
  'Outros',
];
const ICONE_POR_SLUG = {
  'racoes-para-caes': 'dog',
  'racoes-para-gatos': 'cat',
  'brinquedos': 'toy',
  'racoes-para-outros-animais': 'bird',
  'saude-e-veterinaria': 'pill',
  'agropecuaria-e-jardim': 'leaf',
  'petiscos-e-ossos': 'bone',
  'higiene-e-beleza': 'bath',
  'acessorios': 'tag',
  'outros': 'box',
};
const ICONES_CATEGORIA_VALIDOS = ['paw', 'dog', 'cat', 'toy', 'bird', 'pill', 'leaf', 'bone', 'bath', 'tag', 'box'];
function iconePadraoCategoria(slug, nome) {
  if (ICONE_POR_SLUG[slug]) return ICONE_POR_SLUG[slug];
  // Por começo de palavra: "seção" não é cão e "categoria" não é gato.
  const texto = ` ${String(nome || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()} `;
  const tem = (...palavras) => palavras.some((palavra) => texto.includes(` ${palavra}`));
  if (tem('cao', 'caes', 'cachorro')) return 'dog';
  if (tem('gato', 'gata')) return 'cat';
  if (tem('brinquedo')) return 'toy';
  if (tem('passaro', 'ave', 'outros animais')) return 'bird';
  if (tem('saude', 'veterinaria', 'remedio')) return 'pill';
  if (tem('agropecuaria', 'jardim', 'planta')) return 'leaf';
  if (tem('petisco', 'osso')) return 'bone';
  if (tem('higiene', 'beleza', 'banho')) return 'bath';
  if (tem('acessorio')) return 'tag';
  return 'paw';
}
if (!colunasCategorias.includes('icone')) {
  // Sem DEFAULT aqui: com DEFAULT 'paw' as categorias antigas nasceriam
  // todas com pata e o preenchimento do ícone padrão nunca rodaria.
  db.exec(`ALTER TABLE categorias ADD COLUMN icone TEXT`);
}
if (!colunasCategorias.includes('ordem')) {
  db.exec(`ALTER TABLE categorias ADD COLUMN ordem INTEGER`);
}
function preencherIconeOrdemCategorias() {
  const posicaoDefinida = new Map(
    CATEGORIAS_INICIAIS.map((nome, i) => [slugCategoria(nome), i]));
  const linhas = db.prepare('SELECT id, nome, slug, icone, ordem FROM categorias').all();
  const gravarIcone = db.prepare('UPDATE categorias SET icone = ? WHERE id = ?');
  for (const c of linhas) {
    if (!c.icone || !ICONES_CATEGORIA_VALIDOS.includes(c.icone)) {
      gravarIcone.run(iconePadraoCategoria(c.slug, c.nome), c.id);
    }
  }
  // Ordem definida para as conhecidas; as demais, depois da maior
  // ordem já gravada (ou depois das dez), em ordem alfabética.
  const semOrdem = linhas.filter((c) => c.ordem == null);
  const maiorOrdem = linhas.reduce(
    (maior, c) => (c.ordem == null ? maior : Math.max(maior, c.ordem)), -1);
  let proxima = Math.max(CATEGORIAS_INICIAIS.length, maiorOrdem + 1);
  const gravarOrdem = db.prepare('UPDATE categorias SET ordem = ? WHERE id = ?');
  const desconhecidas = [];
  for (const c of semOrdem) {
    if (posicaoDefinida.has(c.slug)) gravarOrdem.run(posicaoDefinida.get(c.slug), c.id);
    else desconhecidas.push(c);
  }
  desconhecidas
    .sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR', { sensitivity: 'base' }) || a.id - b.id)
    .forEach((c) => { gravarOrdem.run(proxima, c.id); proxima += 1; });
}
preencherIconeOrdemCategorias();

// ---- Migração: papel do administrador (bancos criados antes dessa regra) ----
// Bancos antigos têm a tabela `admins` sem a coluna `papel`. Nesse caso,
// cria a coluna e promove o administrador mais antigo (a conta do dono
// da loja, criada primeiro) a administrador total.
const colunasAdmins = db.prepare('PRAGMA table_info(admins)').all().map((c) => c.name);
if (!colunasAdmins.includes('papel')) {
  db.exec(`ALTER TABLE admins ADD COLUMN papel TEXT NOT NULL DEFAULT 'lojista'`);
  db.exec(`UPDATE admins SET papel = 'total' WHERE id = (SELECT MIN(id) FROM admins)`);
}

// ---- Migração: agendamento da promoção (bancos criados antes) ----
// Bancos antigos têm a tabela `produtos` sem `promo_inicio`/`promo_fim`.
// As colunas são criadas vazias (NULL = sem agendamento, a promoção
// vale na hora), sem tocar nos produtos que já existem.
const colunasProdutos = db.prepare('PRAGMA table_info(produtos)').all().map((c) => c.name);
if (!colunasProdutos.includes('promo_inicio')) {
  db.exec(`ALTER TABLE produtos ADD COLUMN promo_inicio TEXT`);
}
if (!colunasProdutos.includes('promo_fim')) {
  db.exec(`ALTER TABLE produtos ADD COLUMN promo_fim TEXT`);
}

// ---- Migração: ordem das variações (bancos criados antes) ----
// A ordem em que as opções aparecem (1kg antes de 15kg) fica guardada
// na coluna `ordem`, para editar/reordenar um produto não precisar
// apagar e recriar as variações — o carrinho do cliente guarda o id
// da opção escolhida. Bancos antigos ganham a coluna com 0 e a ordem
// continua sendo a do id até a próxima edição do produto.
const colunasVariantes = db.prepare('PRAGMA table_info(variantes)').all().map((c) => c.name);
if (!colunasVariantes.includes('ordem')) {
  db.exec(`ALTER TABLE variantes ADD COLUMN ordem INTEGER NOT NULL DEFAULT 0`);
}

// ---- Migração: promoção própria da opção (etapa 4) ----
// Antes, a promoção do produto valia como percentual para todas as
// opções. Agora cada opção tem o próprio preço promocional e a
// própria janela. Na migração, o preço que o cliente já via é
// preservado: cada opção de produto em promoção ganha o preço
// promocional equivalente ao percentual antigo (mínimo R$ 0,01) e a
// mesma janela; depois a promoção do produto com opções é limpa,
// porque quem manda passa a ser a opção. Produto sem opções mantém
// a promoção do produto, como sempre.
if (!colunasVariantes.includes('preco_promocional')) {
  db.exec(`ALTER TABLE variantes ADD COLUMN preco_promocional REAL`);
  db.exec(`ALTER TABLE variantes ADD COLUMN promo_inicio TEXT`);
  db.exec(`ALTER TABLE variantes ADD COLUMN promo_fim TEXT`);
  const produtosEmPromo = db.prepare(
    `SELECT id, preco, preco_promocional, promo_inicio, promo_fim FROM produtos
     WHERE preco_promocional IS NOT NULL AND preco > 0
       AND EXISTS (SELECT 1 FROM variantes WHERE produto_id = produtos.id)`
  ).all();
  // Opção cujo preço já é menor/igual ao promocional calculado não
  // ganha promoção (promoção precisa ser menor que o preço dela).
  const variantesDoProduto = db.prepare(
    'SELECT id, preco FROM variantes WHERE produto_id = ? AND preco_promocional IS NULL');
  const gravarUma = db.prepare(
    'UPDATE variantes SET preco_promocional = ?, promo_inicio = ?, promo_fim = ? WHERE id = ?');
  for (const p of produtosEmPromo) {
    for (const v of variantesDoProduto.all(p.id)) {
      const calculado = Math.max(0.01,
        Math.round(v.preco * (p.preco_promocional / p.preco) * 100) / 100);
      if (calculado < v.preco) {
        gravarUma.run(calculado, p.promo_inicio, p.promo_fim, v.id);
      }
    }
  }
  db.exec(
    `UPDATE produtos SET preco_promocional = NULL, promo_inicio = NULL, promo_fim = NULL
     WHERE preco_promocional IS NOT NULL
       AND EXISTS (SELECT 1 FROM variantes WHERE produto_id = produtos.id)`
  );
}

// ---- Migração: conta no lembrete registrado (bancos antigos) ----
// O lembrete agrupa pela CONTA (cliente_id) quando o pedido era de
// cliente logado: trocar de número no cadastro não faz o lembrete
// ir para o número antigo nem ignora compra/pedido novo da conta.
// Lembrete antigo, só com telefone, continua valendo pelo telefone.
const colunasLembretes = db.prepare('PRAGMA table_info(lembretes_enviados)').all().map((c) => c.name);
if (!colunasLembretes.includes('cliente_id')) {
  db.exec(`ALTER TABLE lembretes_enviados ADD COLUMN cliente_id INTEGER`);
}

// ---- Migração: telefone na solicitação de acesso (bancos antigos) ----
const colunasSolicitacoes = db.prepare('PRAGMA table_info(solicitacoes_acesso)').all().map((c) => c.name);
if (!colunasSolicitacoes.includes('telefone')) {
  db.exec(`ALTER TABLE solicitacoes_acesso ADD COLUMN telefone TEXT DEFAULT ''`);
}

// ---- Migração: telefone do lojista (bancos antigos) ----
if (!colunasAdmins.includes('telefone')) {
  db.exec(`ALTER TABLE admins ADD COLUMN telefone TEXT DEFAULT ''`);
}

// ---- Migração: versão do produto (bancos antigos) ----
if (!colunasProdutos.includes('versao')) {
  db.exec(`ALTER TABLE produtos ADD COLUMN versao INTEGER NOT NULL DEFAULT 1`);
}

// ---- Migração: CEP do cliente/pedido e observações (bancos antigos) ----
// O CEP do perfil é o de onde a pessoa mora (qualquer cidade); o CEP do
// pedido é o do endereço de entrega, conferido como sendo de Muriaé.
const colunasClientes = db.prepare('PRAGMA table_info(clientes)').all().map((c) => c.name);
if (!colunasClientes.includes('cep')) {
  db.exec(`ALTER TABLE clientes ADD COLUMN cep TEXT DEFAULT ''`);
}
// ---- Migração: complemento e ponto de referência (etapa 4) ----
// Campos opcionais do endereço, para o motoboy achar a casa. Bancos
// antigos ganham as colunas vazias, sem tocar em quem já existe.
if (!colunasClientes.includes('complemento')) {
  db.exec(`ALTER TABLE clientes ADD COLUMN complemento TEXT DEFAULT ''`);
}
if (!colunasClientes.includes('ponto_referencia')) {
  db.exec(`ALTER TABLE clientes ADD COLUMN ponto_referencia TEXT DEFAULT ''`);
}

// ---- Migração: versão do token (bancos antigos) ----
// Trocar a senha sobe a versão e derruba as sessões dos outros
// aparelhos; token antigo sem versão conta como versão 0, então
// ninguém é deslogado só por atualizar o site.
if (!colunasClientes.includes('token_versao')) {
  db.exec(`ALTER TABLE clientes ADD COLUMN token_versao INTEGER NOT NULL DEFAULT 0`);
}
if (!colunasAdmins.includes('token_versao')) {
  db.exec(`ALTER TABLE admins ADD COLUMN token_versao INTEGER NOT NULL DEFAULT 0`);
}

// ---- Migração: última atividade do carrinho esquecido ----
// A aba Carrinhos só mostra o carrinho depois de 2 horas sem o
// cliente voltar ou mexer nele. Banco antigo não tinha esse marco:
// nasce valendo a última mudança de composição, para carrinho recém-
// mexido não entrar na lista só por atualizar o site — e carrinho
// parado há mais de 2 horas continua elegível.
const colunasCarrinhosClientes = db.prepare(
  'PRAGMA table_info(carrinhos_clientes)').all().map((c) => c.name);
if (!colunasCarrinhosClientes.includes('ultima_atividade_em')) {
  db.exec(`ALTER TABLE carrinhos_clientes
           ADD COLUMN ultima_atividade_em TEXT`);
}
db.exec(`UPDATE carrinhos_clientes
            SET ultima_atividade_em = atualizado_em
          WHERE ultima_atividade_em IS NULL
             OR ultima_atividade_em = ''`);

// ---- Migração: chave de idempotência do pedido (bancos antigos) ----
const colunasPedidos = db.prepare('PRAGMA table_info(pedidos)').all().map((c) => c.name);
if (!colunasPedidos.includes('chave_idempotencia')) {
  db.exec(`ALTER TABLE pedidos ADD COLUMN chave_idempotencia TEXT`);
}
if (!colunasPedidos.includes('chave_resumo')) {
  db.exec(`ALTER TABLE pedidos ADD COLUMN chave_resumo TEXT`);
}
if (!colunasPedidos.includes('cep')) {
  db.exec(`ALTER TABLE pedidos ADD COLUMN cep TEXT DEFAULT ''`);
}
if (!colunasPedidos.includes('observacoes')) {
  db.exec(`ALTER TABLE pedidos ADD COLUMN observacoes TEXT DEFAULT ''`);
}
if (!colunasPedidos.includes('troco_para')) {
  db.exec(`ALTER TABLE pedidos ADD COLUMN troco_para REAL`);
}
if (!colunasPedidos.includes('complemento')) {
  db.exec(`ALTER TABLE pedidos ADD COLUMN complemento TEXT DEFAULT ''`);
}
if (!colunasPedidos.includes('ponto_referencia')) {
  db.exec(`ALTER TABLE pedidos ADD COLUMN ponto_referencia TEXT DEFAULT ''`);
}
if (!colunasPedidos.includes('entregue_em')) {
  db.exec(`ALTER TABLE pedidos ADD COLUMN entregue_em TEXT`);
}
// Previsão de recebimento gravada no pedido (bancos antigos): o que
// o checkout avisou ao confirmar — fora do horário de entrega, o
// pedido sai no próximo dia de entrega, e isso fica registrado.
if (!colunasPedidos.includes('previsao_recebimento')) {
  db.exec(`ALTER TABLE pedidos ADD COLUMN previsao_recebimento TEXT DEFAULT ''`);
}
// Marco do aviso de pedido novo: quando o pedido VOLTA para pendente
// (reaberto ou etapa voltada), ganha um marco novo maior que todos —
// assim apita de novo até em aparelho que já tinha visto esse pedido,
// e sobe para o topo da lista. O marco vem de uma sequência própria
// persistente (configuracoes.pedidos_aviso_seq_contador), nunca do id
// nem de MAX(aviso_seq)+1: voltar a pendente consumia o id do PRÓXIMO
// pedido e sair de pendente rebaixava o marco para o id, então o
// pedido seguinte nascia com marco já visto e nunca apitava. Agora
// cada pedido novo e cada retorno a pendente consome o próximo valor
// do contador (dentro da transação de quem chama: se ela desfizer, o
// consumo desfaz junto e nenhum marco observado é reusado), sair de
// pendente não mexe no marco, e o contador nunca rebaixa — nem se o
// pedido de maior marco for apagado.
if (!colunasPedidos.includes('aviso_seq')) {
  db.exec(`ALTER TABLE pedidos ADD COLUMN aviso_seq INTEGER`);
}
db.exec(`UPDATE pedidos SET aviso_seq = id WHERE aviso_seq IS NULL`);
const CHAVE_CONTADOR_AVISO = 'pedidos_aviso_seq_contador';
// Garante o contador em pelo menos o maior marco/id que já existe
// (banco antigo sem contador, ou pedido gravado por fora do servidor
// com marco maior): o próximo valor consumido nunca colide com um
// marco já usado nem com um id já existente.
function garantirContadorAviso() {
  const maior = db.prepare(
    `SELECT MAX(COALESCE(MAX(aviso_seq), 0), COALESCE(MAX(id), 0)) AS maior
     FROM pedidos`).get().maior;
  db.prepare(
    `INSERT INTO configuracoes (chave, valor) VALUES (?, ?)
     ON CONFLICT(chave) DO UPDATE SET valor =
       CAST(MAX(CAST(valor AS INTEGER), CAST(excluded.valor AS INTEGER)) AS TEXT)`
  ).run(CHAVE_CONTADOR_AVISO, String(maior));
}
function proximoMarcoAvisoPedido() {
  garantirContadorAviso();
  db.prepare(
    `UPDATE configuracoes SET valor = CAST(CAST(valor AS INTEGER) + 1 AS TEXT)
     WHERE chave = ?`).run(CHAVE_CONTADOR_AVISO);
  return Number(db.prepare(
    'SELECT valor FROM configuracoes WHERE chave = ?').get(CHAVE_CONTADOR_AVISO).valor);
}
// Uma chave só pode gerar um pedido, mesmo se dois envios chegarem juntos.
db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_pedidos_chave_idempotencia
         ON pedidos (chave_idempotencia) WHERE chave_idempotencia IS NOT NULL`);

// ---- Configurações da loja (chave/valor) ----

// Pagamentos da loja: três interruptores fixos (etapa 4, igual ao
// protótipo) — Pix, Dinheiro e Cartão, ligados ou desligados pelo
// administrador total. A lista livre antiga ("Cartão de crédito",
// "Cartão de débito", texto digitado) migra para esses três: crédito
// ou débito contam como Cartão ligado; forma desconhecida sai. Se
// nada reconhecível sobrar, os três voltam ligados, para o checkout
// nunca ficar sem forma de pagamento por causa da migração.
const FORMAS_PAGAMENTO_FIXAS = ['Pix', 'Dinheiro', 'Cartão'];
function formaPagamentoCanonica(valor) {
  const texto = String(valor || '').normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
  if (!texto) return null;
  if (texto.includes('pix')) return 'Pix';
  if (texto.includes('dinheiro')) return 'Dinheiro';
  if (texto.includes('cartao')) return 'Cartão';
  return null;
}
function normalizarFormasPagamento(lista) {
  const ligadas = new Set();
  for (const item of Array.isArray(lista) ? lista : []) {
    const canonica = formaPagamentoCanonica(item);
    if (canonica) ligadas.add(canonica);
  }
  const resultado = FORMAS_PAGAMENTO_FIXAS.filter((f) => ligadas.has(f));
  return resultado.length ? resultado : [...FORMAS_PAGAMENTO_FIXAS];
}

const PADROES = {
  nome_loja: 'S/A Armazém Pet',
  // Endereço e horários passados pelo dono (21/12/2026): entrega
  // seg–sex 8h–18h e sáb 8h–12h; retirada seg–sex 8h–18h30 e sáb
  // 8h–13h; domingos e feriados fechado. Editáveis em Configurações
  // (só o administrador total); os textos que o cliente lê são
  // derivados dos horários estruturados, nunca digitados à parte.
  endereco_loja: 'Avenida Constantino Pinto 265, Centro, Muriaé/MG, CEP 36880-003',
  horarios_funcionamento: JSON.stringify(HORARIOS_PADRAO),
  // Feriados/datas fechadas além dos domingos (lista editável em
  // Configurações, só o administrador total): já nasce com o Natal
  // de 2026 e os feriados nacionais de 2027 para a previsão nunca
  // prometer entrega nesses dias. Banco antigo sem a chave ganha o
  // padrão na subida; banco que já tinha a lista curta (só Natal e
  // Ano Novo) ganha os feriados de 2027 uma única vez, pelo
  // marcador abaixo; lista vazia gravada de propósito pelo dono
  // fica vazia, e apagar depois nunca ressuscita.
  datas_fechadas: JSON.stringify(DATAS_FECHADAS_PADRAO),
  // Horário especial por data (lista editável em Configurações, só
  // o administrador total): já nasce com 31/12/2026 das 8h às 14h
  // para entrega e retirada (24/12 é dia normal, sem especial).
  // Banco que já existia sem a chave ganha o padrão na subida (a
  // semeadura dos PADROES abaixo); lista esvaziada de propósito
  // pelo dono fica vazia, sem ressuscitar.
  horarios_especiais: JSON.stringify(HORARIOS_ESPECIAIS_PADRAO),
  // Pausas de atendimento (aba Pausas, modelo do protótipo): lista
  // de pausas agendadas { startsAt, endsAt, fulfillment, reason },
  // nasce vazia; vencida, a pausa some sozinha da leitura.
  pausas_atendimento: '[]',
  // Chave antiga da pausa imediata única: só para migrar o que já
  // estava gravado para a lista (getAllConfig migra e limpa).
  pausa_atendimento: 'null',
  // Texto antigo de horário (campo livre de antes): se o dono tiver
  // preenchido, ele continua valendo como texto da retirada até
  // salvar os horários novos no painel, que limpa este campo.
  horario_loja: '',
  whatsapp: process.env.WHATSAPP_NUMBER || '5532988532033',
  taxa_entrega: '7',
  frete_gratis_acima: '100',
  formas_pagamento: JSON.stringify(FORMAS_PAGAMENTO_FIXAS),
};

function getConfig(chave) {
  const row = db.prepare('SELECT valor FROM configuracoes WHERE chave = ?').get(chave);
  if (row) return row.valor;
  return PADROES[chave] ?? null;
}

function getAllConfig() {
  const out = {};
  for (const chave of Object.keys(PADROES)) out[chave] = getConfig(chave);
  // Dado legado/manual fora da faixa não é cobrado como está:
  // taxa/limite só valem em centavos exatos dentro do teto do
  // painel (taxa até R$ 10.000, limite até R$ 1.000.000, limite
  // maior que zero) — igual ao preço vendável. Fora disso (3 casas
  // decimais, acima do teto, negativo, texto/vazio) a leitura volta
  // ao padrão (R$ 7,00 / R$ 100,00) em TODO caminho que lê daqui:
  // painel, checkout e salvamento de configurações enxergam o
  // mesmo valor, sem o campo mostrar 7,00 cobrando 7,01 nem o
  // salvar travar num valor que o painel recusa gravar. Salvar
  // grava o valor lido assim e o legado some do banco.
  const dinheiroLegado = (bruto, maximo, padrao, minimo) => {
    const texto = typeof bruto === 'string' ? bruto.trim() : bruto;
    const n = texto === '' || texto == null ? NaN : Number(texto);
    if (!Number.isFinite(n) || n < minimo || n > maximo) return padrao;
    const centavos = n * 100;
    return Math.abs(centavos - Math.round(centavos)) < 1e-6
      ? Math.round(centavos) / 100 : padrao;
  };
  out.taxa_entrega = dinheiroLegado(out.taxa_entrega, 10000, 7, 0);
  out.frete_gratis_acima = dinheiroLegado(
    out.frete_gratis_acima, 1000000, 100, Number.MIN_VALUE);
  try { out.formas_pagamento = normalizarFormasPagamento(JSON.parse(out.formas_pagamento)); }
  catch { out.formas_pagamento = [...FORMAS_PAGAMENTO_FIXAS]; }
  // Os três interruptores, para a tela de configurações ligar/desligar
  // sem depender da lista de nomes.
  out.pagamentos = {
    pix: out.formas_pagamento.includes('Pix'),
    dinheiro: out.formas_pagamento.includes('Dinheiro'),
    cartao: out.formas_pagamento.includes('Cartão'),
  };
  // Horários estruturados (a regra do checkout) + textos derivados
  // para a tela: horario_entrega, horario_retirada e o nome antigo
  // horario_loja apontando para o texto da retirada.
  // Endereço da loja na redação final ("..., CEP ...", com vírgula):
  // banco antigo gravou "... - CEP ..." e a tela mostra com vírgula
  // sem o dono precisar redigitar (ao salvar, grava já com vírgula).
  out.endereco_loja = String(out.endereco_loja || '')
    .replace(/\s+-\s+(CEP\s+\d)/i, ', $1');
  // Datas fechadas (feriados/recessos) como lista ISO ordenada: a
  // previsão do checkout pula essas datas igual pula domingo. Lidas
  // ANTES dos textos de horário, porque o trecho "feriados fechado"
  // do texto acompanha a lista (sem data futura, ele some).
  let datasBrutas = null;
  try { datasBrutas = JSON.parse(out.datas_fechadas); } catch { datasBrutas = null; }
  out.datas_fechadas = normalizarDatasFechadas(datasBrutas);
  let horariosBrutos = null;
  try { horariosBrutos = JSON.parse(out.horarios_funcionamento); } catch { horariosBrutos = null; }
  out.horarios = normalizarHorarios(horariosBrutos);
  delete out.horarios_funcionamento;
  // Horários especiais por data (31/12 até as 14h): a previsão usa
  // o período especial naquela data e o texto que o cliente lê
  // anuncia o especial próximo nomeando a data.
  let especiaisBrutos = null;
  try { especiaisBrutos = JSON.parse(out.horarios_especiais); } catch { especiaisBrutos = null; }
  out.horarios_especiais = normalizarHorariosEspeciais(especiaisBrutos);
  // Pausas agendadas (modelo do protótipo): lista lida e normalizada
  // (vencida some sozinha). Banco antigo com a pausa imediata única
  // gravada migra para a lista na primeira leitura e a chave antiga
  // é limpa — o retorno já prometido não se perde nem ressuscita.
  let pausasBrutas = null;
  try { pausasBrutas = JSON.parse(out.pausas_atendimento); } catch { pausasBrutas = null; }
  out.pausas = normalizarPausas(pausasBrutas);
  if (!out.pausas.length) {
    let pausaAntiga = null;
    try { pausaAntiga = JSON.parse(out.pausa_atendimento); } catch { pausaAntiga = null; }
    const migradas = normalizarPausas(pausaAntiga);
    if (migradas.length) {
      out.pausas = migradas;
      setConfig('pausas_atendimento', JSON.stringify(migradas));
      setConfig('pausa_atendimento', 'null');
    }
  }
  out.storePauses = out.pausas;
  // Compatibilidade: `pausa` continua sendo a pausa VIGENTE agora
  // (ou null), no formato antigo + campos novos.
  out.pausa = normalizarPausa(out.pausas);
  delete out.pausas_atendimento;
  delete out.pausa_atendimento;
  out.horario_entrega = textoHorario('entrega', out.horarios,
    out.datas_fechadas, out.horarios_especiais, new Date(), out.pausas);
  const pausaRetirada = pausaAfetaTipo(out.pausas, 'retirada');
  out.horario_retirada = String(out.horario_loja || '').trim()
    ? String(out.horario_loja).trim()
      + (pausaRetirada
        ? `; retirada pausada até ${textoRetornoPausa(pausaRetirada)}${textoMotivoPausa(pausaRetirada)}` : '')
    : textoHorario('retirada', out.horarios, out.datas_fechadas,
      out.horarios_especiais, new Date(), out.pausas);
  out.horario_loja = out.horario_retirada;
  return out;
}

function setConfig(chave, valor) {
  db.prepare(
    `INSERT INTO configuracoes (chave, valor) VALUES (?, ?)
     ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor`
  ).run(chave, String(valor));
}

// ---- Dados iniciais: categorias pedidas e configurações padrão ----

// As 10 categorias da vitrine (definidas na migração de ícone/ordem,
// acima), sempre na mesma ordem inicial. Bancos antigos só tinham as
// duas primeiras: as que faltam são criadas por nome, já com ícone e
// posição, sem tocar no que já existe nem na ordem que o lojista
// tiver ajustado.
const inserirCategoria = db.prepare(
  'INSERT OR IGNORE INTO categorias (nome, slug, icone, ordem) VALUES (?, ?, ?, ?)'
);
// Categorias padrão e catálogo do seed só nascem em banco NOVO (todas as
// tabelas vazias). Antes, categoria padrão excluída pelo lojista voltava
// a cada reinício e catálogo esvaziado de propósito ressuscitava inteiro.
// Banco que já tem qualquer dado ganha os marcadores sem semear nada:
// o que o lojista apagou fica apagado. Os marcadores ficam em
// configuracoes (categorias_semeadas / catalogo_semeado).
const bancoNovo = ['clientes', 'admins', 'solicitacoes_acesso', 'categorias',
  'produtos', 'pedidos', 'configuracoes'].every((tabela) =>
  db.prepare(`SELECT COUNT(*) AS n FROM ${tabela}`).get().n === 0);
function marcadorSemeadura(chave) {
  return db.prepare('SELECT valor FROM configuracoes WHERE chave = ?').get(chave) != null;
}
function gravarMarcadorSemeadura(chave) {
  db.prepare(`INSERT INTO configuracoes (chave, valor) VALUES (?, '1')
              ON CONFLICT(chave) DO UPDATE SET valor = '1'`).run(chave);
}
if (bancoNovo && !marcadorSemeadura('categorias_semeadas')) {
  CATEGORIAS_INICIAIS.forEach((nome, ordem) => {
    const slug = slugCategoria(nome);
    inserirCategoria.run(nome, slug, iconePadraoCategoria(slug, nome), ordem);
  });
}
gravarMarcadorSemeadura('categorias_semeadas');
preencherIconeOrdemCategorias();

// Resolve o nome da categoria para o id, criando-a se não existir
// (por exemplo, uma categoria nova vinda do seed). A resolução é
// pelo slug normalizado: "RACOES PARA CAES", "rações para cães" e
// "Rações para Cães" são a MESMA categoria e devolvem o id dela.
// Antes a busca era só pelo nome exato e a criação caía no
// INSERT OR IGNORE com o slug já usado: nada era inserido e o
// lastInsertRowid velho/zero ia para o produto, derrubando a
// importação inteira com FOREIGN KEY. Quem chama continua
// barrando a colisão de verdade ("Pet-Shop" x "Pet Shop", nomes
// diferentes com o mesmo slug) antes de chegar aqui.
function categoriaId(nome) {
  if (typeof nome !== 'string' || !nome.trim()) return null;
  // Categoria só de símbolos ("!!!") não nasce pelo seed: mesma
  // regra do painel (precisa ter pelo menos uma letra ou número).
  if (!/[\p{L}\p{N}]/u.test(nome)) return null;
  const limpo = semBidiInvisivelDb(nome).trim();
  const slug = slugCategoria(limpo);
  const existente = db.prepare('SELECT id FROM categorias WHERE slug = ?').get(slug)
    || db.prepare('SELECT id FROM categorias WHERE nome = ?').get(limpo);
  if (existente) return existente.id;
  const proximaOrdem = db.prepare(
    'SELECT COALESCE(MAX(ordem), -1) + 1 AS ordem FROM categorias').get().ordem;
  const inserida = inserirCategoria.run(
    limpo, slug, iconePadraoCategoria(slug, limpo), proximaOrdem);
  if (inserida.changes > 0) return inserida.lastInsertRowid;
  // INSERT OR IGNORE não inseriu (slug/nome já existia): devolve a
  // categoria que já está no banco, nunca um id inventado.
  const dona = db.prepare('SELECT id FROM categorias WHERE slug = ?').get(slug)
    || db.prepare('SELECT id FROM categorias WHERE nome = ?').get(limpo);
  return dona ? dona.id : null;
}

for (const [chave, valor] of Object.entries(PADROES)) {
  if (db.prepare('SELECT 1 FROM configuracoes WHERE chave = ?').get(chave) == null) {
    setConfig(chave, valor);
  }
}
// Endereço da loja passado pelo dono: banco que já tinha o campo
// vazio gravado (salvou configurações antes de preencher) ganha o
// endereço uma única vez. O marcador garante que, se o administrador
// total limpar o campo depois de propósito, ele fica limpo.
if (!marcadorSemeadura('endereco_loja_preenchido')) {
  if (!String(getConfig('endereco_loja') || '').trim()) {
    setConfig('endereco_loja', PADROES.endereco_loja);
  }
  gravarMarcadorSemeadura('endereco_loja_preenchido');
}
// Feriados nacionais de 2027 na lista de datas fechadas, uma única
// vez: banco que já existia tinha só 25/12/2026 e 01/01/2027 e a
// previsão prometia entrega em feriado de 2027 (ex.: 07/09). A
// migração completa a lista que estiver gravada (sem tirar nada que
// o dono adicionou) e grava o marcador: apagar feriado depois fica
// apagado. Lista vazia de propósito (dono abre em feriado) NÃO é
// preenchida — só ganha o marcador.
if (!marcadorSemeadura('feriados_2027_preenchidos')) {
  let gravadas = null;
  try { gravadas = JSON.parse(getConfig('datas_fechadas')); } catch { gravadas = null; }
  const atuais = normalizarDatasFechadas(gravadas);
  if (atuais.length) {
    const completas = [...new Set([...atuais, ...DATAS_FECHADAS_PADRAO])].sort();
    if (JSON.stringify(completas) !== JSON.stringify(atuais)) {
      setConfig('datas_fechadas', JSON.stringify(completas));
    }
  }
  gravarMarcadorSemeadura('feriados_2027_preenchidos');
}
// Lista livre antiga de pagamentos vira os três interruptores fixos
// já gravada, para painel e checkout enxergarem a mesma coisa.
{
  let gravadas = null;
  try { gravadas = JSON.parse(getConfig('formas_pagamento')); } catch { gravadas = null; }
  const normalizadas = normalizarFormasPagamento(gravadas);
  if (JSON.stringify(gravadas) !== JSON.stringify(normalizadas)) {
    setConfig('formas_pagamento', JSON.stringify(normalizadas));
  }
}

// ---- Importação automática do catálogo (seed) ----
// Na primeira execução, com a tabela de produtos vazia, o servidor
// importa sozinho o arquivo data/produtos-seed.json (gerado a partir
// da planilha da loja — ver README, seção "Importação dos produtos").
// A categoria de cada produto do seed vira categoria_id (criada se
// não existir). Produtos que já existem (pelo nome) são pulados, então
// rodar de novo não duplica nada. Se o seed não existir ou estiver
// inválido, o servidor segue normalmente com o catálogo vazio.

function importarSeedProdutos() {
  // Só na primeira vez, em banco novo: catálogo esvaziado pelo lojista
  // não ressuscita no reinício (marcador catalogo_semeado).
  if (marcadorSemeadura('catalogo_semeado')) return 0;
  if (!bancoNovo) { gravarMarcadorSemeadura('catalogo_semeado'); return 0; }
  const countProdutos = db.prepare('SELECT COUNT(*) AS n FROM produtos').get().n;
  if (countProdutos > 0) { gravarMarcadorSemeadura('catalogo_semeado'); return 0; }

  const candidatos = [
    path.join(path.dirname(DB_PATH), 'produtos-seed.json'),
    path.join(__dirname, '..', 'data', 'produtos-seed.json'),
  ];
  const seedPath = candidatos.find((p) => fs.existsSync(p));
  if (!seedPath) return 0;

  let produtos;
  try {
    produtos = JSON.parse(fs.readFileSync(seedPath, 'utf-8'));
    if (!Array.isArray(produtos)) throw new Error('seed não é um array');
  } catch (err) {
    console.error(`Seed de produtos inválido (${seedPath}): ${err.message}`);
    return 0;
  }

  const existe = db.prepare('SELECT 1 FROM produtos WHERE nome = ?');
  const gravarMapa = db.prepare(
    `INSERT INTO produtos_seed_mapa (chave, nome_seed, produto_id) VALUES (?, ?, ?)
     ON CONFLICT(chave) DO UPDATE SET nome_seed = excluded.nome_seed,
       produto_id = excluded.produto_id`);
  const inserir = db.prepare(
    `INSERT INTO produtos (nome, descricao, preco, preco_promocional,
       categoria_id, imagem, estoque, ativo)
     VALUES (?, ?, ?, NULL, ?, ?, ?, ?)`
  );
  let inseridos = 0;
  try {
    db.exec('BEGIN');
    const chavesVistas = new Set();
    const slugsCategoria = new Map(
      db.prepare('SELECT nome, slug FROM categorias').all()
        .map((c) => [c.slug, c.nome]));
    for (const p of produtos) {
      // Seed validado item a item: nome/preço/estoque tortos ou nome
      // repetido não entram (nem derrubam a importação inteira).
      if (!p || typeof p !== 'object' || Array.isArray(p)) continue;
      // Nome com a regra do painel: sem quebra de linha/controle,
      // com letra ou número, até 120 — "!!!" não vira produto.
      if (!nomeSeedValido(p.nome)) continue;
      if (typeof p.preco !== 'number' || !Number.isFinite(p.preco)
          || !(p.preco > 0) || p.preco > 1000000) continue;
      // Preço fora dos centavos inteiros (2.675, 0,004) não entra
      // nem arredonda em silêncio: nasceria vendável por outro
      // valor (ou grátis). Igual à reimportação, que relata o
      // item como inválido nomeando o valor.
      const precoCentavos = Number(p.preco) * 100;
      if (Math.abs(precoCentavos - Math.round(precoCentavos)) >= 1e-6
          || Math.round(precoCentavos) < 1) continue;
      const preco = Math.round(precoCentavos) / 100;
      // Ativo precisa vir explícito no seed (true/false ou 1/0):
      // item sem o campo não nasce inativo em silêncio — é pulado,
      // igual à reimportação relata como inválido.
      if (![true, false, 1, 0].includes(p.ativo)) continue;
      // Estoque fracionado (granel em kg da planilha) não trunca em
      // silêncio: item pulado, igual à reimportação, que relata o
      // valor como inválido. Negativo ou absurdo também não entra.
      if (typeof p.estoque !== 'number' || !Number.isFinite(p.estoque)
          || !Number.isInteger(p.estoque)
          || p.estoque < 0 || p.estoque > 1000000) continue;
      const chave = chaveNomeSeed(p.nome);
      // Duplicado só por pontuação/espaço ("Produto!" x "Produto")
      // também é duplicado, igual ao painel.
      const chavePainel = chaveNomePainel(p.nome);
      if (!chave || chavesVistas.has(chave) || chavesVistas.has(`painel:${chavePainel}`)
          || existe.get(semBidiInvisivelDb(p.nome).trim())) continue;
      // Mesmo crivo da reimportação (tarde 25/12): descrição acima
      // do teto não é cortada em silêncio, imagem que não é link
      // http/https nem foto nossa não grava, categoria com quebra
      // de linha/controle ou acima de 80 não é criada — item torto
      // é pulado, igual aos outros campos inválidos acima.
      if (p.descricao != null && (typeof p.descricao !== 'string'
          || p.descricao.length > 2000)) continue;
      if (p.imagem != null && p.imagem !== '') {
        if (typeof p.imagem !== 'string'
            || /[\u0000-\u0020\u007f]/.test(p.imagem)) continue;
        if (!/^\/uploads\/[A-Za-z0-9._-]+$/.test(p.imagem)) {
          let urlImagem = null;
          try { urlImagem = new URL(p.imagem); } catch { urlImagem = null; }
          if (!urlImagem || !['http:', 'https:'].includes(urlImagem.protocol)
              || urlImagem.username || urlImagem.password) continue;
        }
      }
      if (p.categoria != null && p.categoria !== ''
          && (typeof p.categoria !== 'string'
            || /[\u0000-\u001f\u007f]/.test(p.categoria)
            || comprimentoVisivelDb(p.categoria.trim()) > 80
            || !/[\p{L}\p{N}]/u.test(p.categoria))) continue;
      // Foto http vira https (http pode ser bloqueado quando o site
      // hospedado abrir em https) e arquivo /uploads/ que não está
      // no disco não entra como foto — item pulado, igual aos outros
      // campos tortos, em vez de nascer "sem foto" disfarçado.
      let imagemSeed = typeof p.imagem === 'string' ? p.imagem.trim() : '';
      if (/^http:\/\//i.test(imagemSeed)) {
        imagemSeed = `https://${imagemSeed.slice(7)}`;
      }
      if (imagemSeed.startsWith('/uploads/')) {
        const pastaUploads = caminhoDoProjeto(process.env.UPLOADS_DIR,
          path.join(__dirname, '..', 'uploads'));
        if (!fs.existsSync(path.join(
          pastaUploads, path.basename(imagemSeed)))) continue;
      }
      // Categoria do seed cujo slug colide com outra categoria
      // ("Pet-Shop" x "Pet Shop") entra sem categoria, sem derrubar
      // tudo. Só caixa/acento diferente ("RACOES PARA CAES") não é
      // colisão: categoriaId resolve pelo slug para a que já existe.
      let categoria = typeof p.categoria === 'string' ? p.categoria.trim() : '';
      if (categoria) {
        const slug = slugCategoria(categoria);
        const dona = slugsCategoria.get(slug);
        if (dona && chaveNomeSeed(dona) !== chaveNomeSeed(categoria)) categoria = '';
        else slugsCategoria.set(slug, categoria);
      }
      chavesVistas.add(chave);
      chavesVistas.add(`painel:${chavePainel}`);
      const r = inserir.run(
        semBidiInvisivelDb(p.nome).trim(),
        typeof p.descricao === 'string' ? semBidiInvisivelDb(p.descricao) : '',
        preco,
        categoriaId(categoria),
        imagemSeed,
        p.estoque, // já validado inteiro acima
        p.ativo ? 1 : 0,
      );
      gravarMapa.run(chave, semBidiInvisivelDb(p.nome).trim(), r.lastInsertRowid);
      inseridos++;
    }
    gravarMarcadorSemeadura('catalogo_semeado');
    db.exec('COMMIT');
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch { /* já sem transação */ }
    console.error(`Falha ao importar o seed de produtos: ${err.message}`);
    return 0;
  }
  if (inseridos > 0) {
    console.log(`Catálogo importado do seed: ${inseridos} produtos.`);
  }
  return inseridos;
}

// Índices do fim da promoção: a limpeza de promoção vencida roda
// nas leituras públicas e, sem índice, varria produtos/opções a
// cada chamada. Ficam aqui, depois das migrações que criam as
// colunas promo_fim em banco antigo (no CREATE TABLE inicial o
// índice quebraria a subida de banco sem a coluna).
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_produtos_promo_fim ON produtos(promo_fim);
  CREATE INDEX IF NOT EXISTS idx_variantes_promo_fim ON variantes(promo_fim);
`);

// Índices de volume (tarde 31/12): a lista de pedidos ordena por
// COALESCE(aviso_seq, id) e recarrega a cada 10s — sem índice da
// expressão ela ordenava a tabela inteira; o de status+marco serve
// ao filtro por andamento e ao aviso de pedido novo. Lembretes
// ordena por criado_em a cada ciclo do contador. Ficam aqui, depois
// da migração que cria aviso_seq em banco antigo.
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_pedidos_aviso_seq
    ON pedidos(COALESCE(aviso_seq, id) DESC, id DESC);
  CREATE INDEX IF NOT EXISTS idx_pedidos_status_aviso
    ON pedidos(status, COALESCE(aviso_seq, id) DESC, id DESC);
  CREATE INDEX IF NOT EXISTS idx_lembretes_criado
    ON lembretes_enviados(criado_em DESC, id DESC);
  CREATE INDEX IF NOT EXISTS idx_lembretes_cliente
    ON lembretes_enviados(cliente_id, criado_em DESC, id DESC);
  -- Leitura leve dos Lembretes (só estas colunas, nesta ordem) sem
  -- abrir a linha larga do pedido (itens/endereço) a cada ciclo.
  CREATE INDEX IF NOT EXISTS idx_pedidos_lembretes
    ON pedidos(criado_em DESC, id DESC, status, cliente_id, telefone,
               cliente_nome, total, entregue_em);
`);

importarSeedProdutos();

// Contador do marco de aviso já nasce inicializado (>= maior
// aviso_seq/id). Fica DEPOIS da semeadura de propósito: gravar em
// configuracoes antes faria o banco novo deixar de ser "novo" e o
// catálogo/categorias não semearem.
garantirContadorAviso();

// O catálogo começa vazio de propósito quando não há seed: os produtos
// são os da loja e devem ser cadastrados na área do lojista.

module.exports = {
  db, DB_PATH, getConfig, getAllConfig, setConfig, categoriaId, slugCategoria, chaveNomeSeed, chaveNomePainel, nomeSeedValido, comprimentoVisivelDb,
  proximoMarcoAvisoPedido,
  iconePadraoCategoria, ICONES_CATEGORIA_VALIDOS,
  FORMAS_PAGAMENTO_FIXAS, formaPagamentoCanonica, normalizarFormasPagamento,
};
