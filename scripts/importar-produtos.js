#!/usr/bin/env node
// S/A Armazém Pet — importar (ou reimportar) produtos do seed.
// Uso:
//   node scripts/importar-produtos.js [caminho-do-seed]
//       Só mostra a PRÉVIA do que mudaria. Não grava nada.
//   node scripts/importar-produtos.js [caminho-do-seed] --confirmar
//       Faz backup do banco e aplica a importação.
//   ... --confirmar --sincronizar-estoque
//       Também sobrescreve o estoque dos produtos que já existem
//       (sem essa opção, o estoque atual é preservado: reimportar
//       não ressuscita estoque vendido nem apaga ajuste manual).
//   ... --confirmar --confirmar-inativar-com-pedido-aberto
//       Confirmação extra, igual à do painel: só é exigida quando o
//       seed inativa produto que tem pedido em aberto (a prévia
//       nomeia produto e pedido). Sem ela, o --confirmar é recusado
//       e nada é gravado.
// Padrão do seed: data/produtos-seed.json.
//
// O que faz: lê o seed (nome, preco, estoque, ativo, imagem,
// categoria, descricao) e insere os produtos cujo nome ainda não
// existe no banco, resolvendo a categoria para categoria_id (criada
// se não existir). Produtos que já existem NÃO são duplicados: preço,
// ativo/inativo, categoria, descrição e foto são sincronizados com o
// seed, para que uma mudança feita no protótipo e levada ao seed
// chegue ao site com um reimport. A foto só é trocada quando o seed
// traz uma; uma foto que só existe no banco não é apagada.
// Se o preço novo ficar menor ou igual ao preço promocional atual, a
// promoção é encerrada (preço promocional e datas apagados) em vez de
// ficar "promoção" acima do preço — a prévia avisa quantas.
// A prévia lista os novos com preço, estoque, ativo/inativo e
// categoria, e por produto existente cada campo que muda
// (de -> para): preço, ativo/inativo, estoque, categoria,
// descrição, foto e promoção encerrada, com teto de linhas e
// "e mais N". Sem --sincronizar-estoque, o UPDATE nem toca a
// coluna de estoque: venda feita enquanto a importação roda não
// ressuscita, e estoque do seed diferente do atual aparece como
// preservado. Categoria só com caixa/acento diferente da que já
// existe ("RACOES PARA CAES") resolve para ela pelo slug, sem
// criar outra nem derrubar a importação. Prévia e aplicação usam
// o mesmo plano.
// Variações não estão no seed e não são tocadas pelo reimport. Em
// produto com opções, quem vale na venda é o preço/estoque de cada
// opção: preço/estoque (e promoção) do seed gravam só a base, sem
// efeito na venda — a prévia marca isso por produto e separa nos
// contadores quem só muda a base de quem muda o que vale na venda
// (ativo, categoria, descrição, foto; e preço/estoque/promoção de
// produto sem opções).
// Respeita DB_PATH do .env como o servidor (ver src/env.js).
//
// Produto excluído no painel NÃO volta no reimport e produto
// renomeado não duplica: o mapa produtos_seed_mapa liga cada item do
// seed ao produto do banco (excluído fica marcado e é pulado, com
// aviso na prévia; renomeado atualiza o mesmo produto mantendo o nome
// do painel). Seed defeituoso é validado item a item: nome repetido,
// preço/estoque tortos, preço fora dos centavos inteiros (ex.:
// 2.675, 0,004 — não arredonda em silêncio), ativo sem vir explícito (true/false ou 1/0 — sem o campo
// não nasce inativo nem inativa quem existe), categoria com slug
// colidindo, descrição com mais de 2.000 caracteres (não corta
// calado), imagem que não é link http/https nem arquivo /uploads/
// (ex.: javascript:) e categoria com quebra de linha/controle são
// relatados e pulados, sem derrubar a importação inteira.
// Inativar produto com pedido em aberto segue o padrão do painel:
// a prévia nomeia produto e pedido(s) e o --confirmar sozinho é
// recusado; só aplica com --confirmar-inativar-com-pedido-aberto.
//
// O servidor também importa esse seed sozinho na primeira execução,
// em banco novo (ver src/db.js).
const fs = require('node:fs');
const path = require('node:path');

const argumentos = process.argv.slice(2);
const confirmar = argumentos.includes('--confirmar');
const sincronizarEstoque = argumentos.includes('--sincronizar-estoque');
const confirmarInativarComPedidoAberto = argumentos
  .includes('--confirmar-inativar-com-pedido-aberto');
const seedArg = argumentos.find((a) => !a.startsWith('--'));
const seedPath = seedArg
  ? path.resolve(seedArg)
  : path.join(__dirname, '..', 'data', 'produtos-seed.json');

if (!fs.existsSync(seedPath)) {
  console.error(`Seed não encontrado: ${seedPath}`);
  console.error('Gere o seed a partir da planilha da loja antes de importar.');
  process.exit(1);
}

const produtos = JSON.parse(fs.readFileSync(seedPath, 'utf-8'));
if (!Array.isArray(produtos)) {
  console.error('Seed inválido: esperado um array de produtos.');
  process.exit(1);
}

const { db, categoriaId, slugCategoria, chaveNomeSeed, chaveNomePainel, nomeSeedValido, comprimentoVisivelDb, DB_PATH } = require('../src/db');
const { caminhoDoProjeto } = require('../src/env');
const PASTA_UPLOADS = caminhoDoProjeto(process.env.UPLOADS_DIR,
  path.join(__dirname, '..', 'uploads'));
// Foto do seed como ela grava: http vira https (http pode ser
// bloqueado com o site em https); /uploads/ precisa existir no disco.
function imagemSeedParaGravar(valor) {
  const texto = typeof valor === 'string' ? valor.trim() : '';
  return /^http:\/\//i.test(texto) ? `https://${texto.slice(7)}` : texto;
}
function fotoUploadsExiste(texto) {
  return !texto.startsWith('/uploads/')
    || fs.existsSync(path.join(PASTA_UPLOADS, path.basename(texto)));
}
console.log(`Banco: ${DB_PATH}`);
console.log(confirmar
  ? 'Modo: APLICAR (com backup do banco antes).'
  : 'Modo: PRÉVIA — nada será gravado. Para aplicar, rode de novo com --confirmar.');

// Produtos do banco por chave de nome normalizada + mapa do seed.
const produtosBanco = db.prepare(
  `SELECT id, nome, categoria_id, descricao, preco, preco_promocional, promo_inicio, promo_fim, estoque, ativo, imagem
   FROM produtos`).all();
const bancoPorChave = new Map();
for (const prod of produtosBanco) {
  const chave = chaveNomeSeed(prod.nome);
  if (!bancoPorChave.has(chave)) bancoPorChave.set(chave, prod);
}
const bancoPorId = new Map(produtosBanco.map((prod) => [prod.id, prod]));
const bancoPorChavePainel = new Map();
for (const prod of produtosBanco) {
  const chavePainel = chaveNomePainel(prod.nome);
  if (chavePainel && !bancoPorChavePainel.has(chavePainel)) {
    bancoPorChavePainel.set(chavePainel, prod);
  }
}
const mapaSeed = new Map(db.prepare(
  'SELECT chave, nome_seed, produto_id FROM produtos_seed_mapa').all()
  .map((m) => [m.chave, m]));
const categoriasBanco = db.prepare('SELECT id, nome, slug FROM categorias').all();
// Categoria resolvida pelo slug normalizado: id null = categoria
// nova que o próprio plano ainda vai criar (outro item do seed com
// a mesma categoria, só mudando caixa/acento, aponta para ela).
const slugsCategoria = new Map(categoriasBanco.map((c) => [c.slug, { id: c.id, nome: c.nome }]));
const nomeCategoriaPorId = new Map(categoriasBanco.map((c) => [c.id, c.nome]));
// Quantas opções cada produto tem: produto com opções vende pelo
// preço/estoque das opções, não pelos da base que o seed grava.
const opcoesPorProduto = new Map(db.prepare(
  'SELECT produto_id, COUNT(*) AS n FROM variantes GROUP BY produto_id').all()
  .map((v) => [v.produto_id, v.n]));
// Pedidos em aberto (nem entregue, nem cancelado) por produto, na
// mesma definição do painel: inativar produto com pedido aberto
// pede confirmação extra nomeando o pedido, nunca passa calado.
const pedidosAbertosPorProduto = new Map();
for (const pedido of db.prepare(
  `SELECT id, itens FROM pedidos
    WHERE status NOT IN ('entregue', 'cancelado') ORDER BY id`).all()) {
  let itens = [];
  try { itens = JSON.parse(pedido.itens); } catch { itens = []; }
  if (!Array.isArray(itens)) continue;
  for (const item of itens) {
    const produtoId = Number(item && item.produto_id);
    if (!Number.isInteger(produtoId) || produtoId <= 0) continue;
    if (!pedidosAbertosPorProduto.has(produtoId)) {
      pedidosAbertosPorProduto.set(produtoId, []);
    }
    const lista = pedidosAbertosPorProduto.get(produtoId);
    if (!lista.includes(pedido.id)) lista.push(pedido.id);
  }
}
// Imagem do seed válida: link http/https de verdade ou arquivo
// nosso /uploads/<arquivo>. javascript:, data:, caminho relativo
// ou texto qualquer não grava calado — item é relatado e pulado.
function imagemSeedValida(valor) {
  const texto = valor.trim();
  if (!texto || texto.length > 4000 || /[\s\u0000-\u001f\u007f]/.test(texto)) {
    return false;
  }
  if (texto.startsWith('/uploads/')) {
    return /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(texto.slice('/uploads/'.length));
  }
  let url;
  try { url = new URL(texto); } catch { return false; }
  return ['http:', 'https:'].includes(url.protocol) && !!url.hostname
    && !url.username && !url.password;
}

// Formatação da prévia (de -> para), sempre em uma linha por campo.
function fmtReais(valor) {
  return `R$ ${Number(valor).toLocaleString('pt-BR', {
    minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
function trecho(valor, maximo = 60) {
  const texto = String(valor || '').replace(/\s+/g, ' ').trim();
  return texto.length > maximo ? `${texto.slice(0, maximo - 3)}...` : texto;
}
function fmtDataHoraPromo(s) {
  const [data, hora = ''] = String(s || '').split('T');
  const partes = data.split('-');
  if (partes.length !== 3) return String(s || '');
  return `${partes[2]}/${partes[1]}/${partes[0]}${hora ? ` às ${hora.slice(0, 5)}` : ''}`;
}
// Hora da loja (America/Sao_Paulo) no formato das datas de promoção.
function agoraLocalPromo() {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit',
    day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date());
  const pegar = (tipo) => partes.find((parte) => parte.type === tipo).value;
  const hora = String(Number(pegar('hour')) % 24).padStart(2, '0');
  return `${pegar('year')}-${pegar('month')}-${pegar('day')}T${hora}:${pegar('minute')}`;
}
// Promoção mantida ao mudar o preço: a vigente E a agendada para o
// futuro mudam de desconto — as duas são avisadas, com datas
// legíveis; esgotado não está "vendendo".
function avisoPromocaoMantida(atual, precoNovo, estoqueAtual, ativoAtual = 1) {
  if (atual.preco_promocional == null) return null;
  // Promocional legado fora dos centavos/teto ou janela malformada
  // não vende (servidor ignora): nenhum aviso de "mantida".
  const promoCentavos = Number(atual.preco_promocional) * 100;
  const dataOk = (d) => d == null || d === ''
    || /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(d);
  if (typeof atual.preco_promocional !== 'number'
      || Math.abs(promoCentavos - Math.round(promoCentavos)) >= 1e-6
      || Math.round(promoCentavos) < 1
      || atual.preco_promocional > 1000000
      || !dataOk(atual.promo_inicio) || !dataOk(atual.promo_fim)
      || (atual.promo_inicio && atual.promo_fim
        && atual.promo_fim <= atual.promo_inicio)) return null;
  const agora = agoraLocalPromo();
  const desconto = Math.min(99, Math.max(0,
    Math.round((1 - atual.preco_promocional / precoNovo) * 100)));
  const janela = atual.promo_fim ? ` até ${fmtDataHoraPromo(atual.promo_fim)}` : '';
  if (atual.promo_inicio && agora < atual.promo_inicio) {
    return `promoção agendada mantida: ${ativoAtual ? 'vai vender' : 'produto inativo — ao reativar, vai vender'} por ${fmtReais(atual.preco_promocional)} de ${fmtDataHoraPromo(atual.promo_inicio)}${janela} (desconto de ${desconto}% sobre o preço novo)`;
  }
  if (atual.promo_fim && agora > atual.promo_fim) return null;
  if (!ativoAtual) {
    return `promoção mantida, mas o produto está inativo: volta a vender por ${fmtReais(atual.preco_promocional)} ao reativar${janela} (desconto de ${desconto}% sobre o preço novo)`;
  }
  return Number.isInteger(estoqueAtual) && estoqueAtual > 0
    ? `promoção mantida: continua vendendo por ${fmtReais(atual.preco_promocional)}${janela} (desconto de ${desconto}% sobre o preço novo)`
    : `promoção mantida, mas o produto está esgotado: volta a vender por ${fmtReais(atual.preco_promocional)} ao repor o estoque${janela} (desconto de ${desconto}% sobre o preço novo)`;
}
function fmtTexto(valor, vazio) {
  const texto = trecho(valor);
  return texto ? `"${texto}"` : vazio;
}

// Monta o plano inteiro antes de gravar: a prévia e a aplicação usam
// exatamente o mesmo plano, então o que a prévia mostra é o que o
// --confirmar faz.
const plano = [];
const invalidosLista = [];
const chavesSeedVistas = new Set();
for (const p of produtos) {
  const nomeBruto = p && typeof p === 'object' && !Array.isArray(p) ? p.nome : null;
  const rotulo = typeof nomeBruto === 'string' && nomeBruto.trim()
    ? nomeBruto.trim() : '(sem nome)';
  const invalido = (motivo) => invalidosLista.push(`${rotulo}: ${motivo}`);
  if (!p || typeof p !== 'object' || Array.isArray(p)) { invalido('item não é um produto'); continue; }
  if (typeof p.nome !== 'string' || !p.nome.trim()) { invalido('nome vazio'); continue; }
  if (p.nome.trim().length > 120) { invalido('nome com mais de 120 caracteres'); continue; }
  // Mesma regra do painel: quebra de linha/controle ou nome só de
  // símbolos ("!!!") não entra.
  if (!nomeSeedValido(p.nome)) {
    invalido(/[\u0000-\u001f\u007f]/.test(p.nome)
      ? 'nome com quebra de linha ou caractere de controle'
      : 'nome só de símbolos — precisa ter pelo menos uma letra ou número');
    continue;
  }
  if (typeof p.preco !== 'number' || !Number.isFinite(p.preco)
      || !(p.preco > 0) || p.preco > 1000000) { invalido(`preço inválido (${p.preco})`); continue; }
  // Preço fora dos centavos inteiros (2.675, 0.004) NÃO arredonda
  // em silêncio para 2,68/R$ 0,00: é inválido nomeando o valor,
  // igual ao estoque fracionário — quem corrige é o seed. Só
  // ruído binário de valor com 2 casas passa.
  const precoCentavos = Number(p.preco) * 100;
  if (Math.abs(precoCentavos - Math.round(precoCentavos)) >= 1e-6
      || Math.round(precoCentavos) < 1) {
    invalido(`preço ${p.preco} fora dos centavos inteiros — precisa ser valor exato de R$ 0,01 a R$ 1.000.000,00, sem arredondar`); continue;
  }
  const preco = Math.round(precoCentavos) / 100;
  // Ativo precisa vir explícito (true/false ou 1/0): sem o campo,
  // produto novo nascia inativo e existente era inativado em
  // silêncio. Item torto é relatado e pulado, sem tocar no banco.
  if (![true, false, 1, 0].includes(p.ativo)) {
    invalido('ativo não veio explícito no seed (precisa ser true/false ou 1/0)'); continue;
  }
  const ativoSeed = (p.ativo === true || p.ativo === 1) ? 1 : 0;
  // Estoque fracionado (granel em kg na planilha, ex.: 2,9) NÃO
  // trunca em silêncio para 2: é relatado como inválido nomeando o
  // valor, igual a negativo/absurdo — quem corrige é o seed.
  if (typeof p.estoque !== 'number' || !Number.isFinite(p.estoque)
      || !Number.isInteger(p.estoque)
      || p.estoque < 0 || p.estoque > 1000000) {
    invalido(`estoque inválido (${p.estoque}) — precisa ser número inteiro de 0 a 1.000.000`); continue;
  }
  if (p.categoria != null && (typeof p.categoria !== 'string'
      || comprimentoVisivelDb(p.categoria.trim()) > 80
      || /[\u0000-\u001f\u007f]/.test(p.categoria)
      || (p.categoria.trim() && !/[\p{L}\p{N}]/u.test(p.categoria)))) {
    invalido('categoria inválida (precisa ser texto de até 80 caracteres, sem quebra de linha e com pelo menos uma letra ou número — categoria só de símbolos não entra)'); continue;
  }
  // Descrição torta não corta calado nem some: mais de 2.000
  // caracteres (limite do painel) ou não-texto é relatado e pulado.
  if (p.descricao != null && (typeof p.descricao !== 'string'
      || p.descricao.trim().length > 2000)) {
    invalido(typeof p.descricao === 'string'
      ? `descrição com ${p.descricao.trim().length} caracteres (máximo 2.000) — não foi cortada nem gravada`
      : 'descrição inválida (precisa ser texto)'); continue;
  }
  // Imagem torta (javascript:, data:, texto qualquer) não grava:
  // só link http/https ou arquivo /uploads/, igual ao que a loja
  // exibe. Vazia/ausente continua valendo "sem foto nova".
  if (p.imagem != null && (typeof p.imagem !== 'string'
      || (p.imagem.trim() && !imagemSeedValida(p.imagem)))) {
    invalido(`imagem inválida (${trecho(String(p.imagem), 80)}) — precisa ser link http/https ou arquivo /uploads/`); continue;
  }
  if (typeof p.imagem === 'string' && p.imagem.trim()
      && !fotoUploadsExiste(p.imagem.trim())) {
    invalido(`foto ${trecho(p.imagem.trim(), 80)} não está no disco (arquivo /uploads/ sumido) — item pulado para não gravar foto quebrada`); continue;
  }
  const chave = chaveNomeSeed(p.nome);
  if (chavesSeedVistas.has(chave)) { invalido('nome repetido no seed (mesmo produto duas vezes)'); continue; }
  // Duplicado só por pontuação/espaço também é duplicado (painel).
  const chavePainel = chaveNomePainel(p.nome);
  if (chavesSeedVistas.has(`painel:${chavePainel}`)) {
    invalido('nome repetido no seed só mudando pontuação/espaço (o painel considera o mesmo produto)');
    continue;
  }
  chavesSeedVistas.add(chave);
  chavesSeedVistas.add(`painel:${chavePainel}`);
  // Categoria resolvida pelo slug normalizado: só caixa/acento
  // diferente da que já existe ("RACOES PARA CAES" x "Rações para
  // Cães") é a MESMA categoria e aponta para o id dela — antes a
  // busca por nome exato não achava, a criação era ignorada pelo
  // slug repetido e o id inventado derrubava tudo com FOREIGN KEY.
  // Colisão de verdade ("Pet-Shop" x "Pet Shop", nomes diferentes
  // com o mesmo slug): o produto entra sem categoria e a prévia
  // avisa — nada derruba a importação.
  let categoria = typeof p.categoria === 'string' ? p.categoria.trim() : '';
  let categoriaColidiu = null;
  let categoriaResolvida = null; // { id, nome } — id null = ainda vai criar
  if (categoria) {
    const slug = slugCategoria(categoria);
    const dona = slugsCategoria.get(slug);
    if (dona && chaveNomeSeed(dona.nome) !== chaveNomeSeed(categoria)) {
      categoriaColidiu = dona.nome;
      categoria = '';
    } else if (dona) {
      categoriaResolvida = dona;
      categoria = dona.nome;
    } else {
      categoriaResolvida = { id: null, nome: categoria };
      slugsCategoria.set(slug, categoriaResolvida);
    }
  }
  const estoqueSeed = p.estoque; // já validado inteiro acima
  // Identidade: mapa primeiro (excluído/renomeado), depois nome igual.
  const mapa = mapaSeed.get(chave);
  if (mapa && mapa.produto_id == null) {
    plano.push({ tipo: 'excluido', p, chave, categoriaColidiu });
    continue;
  }
  const atual = (mapa && bancoPorId.get(mapa.produto_id)) || bancoPorChave.get(chave) || null;
  if (!atual) {
    const xara = bancoPorChavePainel.get(chavePainel);
    if (xara) {
      invalido(`já existe "${xara.nome}" no banco${xara.ativo ? '' : ' (INATIVO, fora da vitrine — reative esse produto no painel em vez de importar de novo)'} — nome igual só mudando pontuação/espaço é o mesmo produto no painel`);
      continue;
    }
    plano.push({
      tipo: 'inserir', p, chave, categoria, categoriaColidiu, categoriaResolvida,
      preco, estoque: estoqueSeed, ativo: ativoSeed,
    });
    continue;
  }
  const ativo = ativoSeed;
  const categoriaNova = !!(categoriaResolvida && categoriaResolvida.id == null);
  // Categoria/descrição vazias EXPLÍCITAS no seed limpam as do
  // banco (prévia mostra de -> sem categoria/(vazia)); campo
  // ausente ou null mantém o que está. Foto vazia continua
  // mantendo a do banco, como documentado no topo.
  const catId = categoriaResolvida
    ? (categoriaResolvida.id != null ? categoriaResolvida.id : atual.categoria_id)
    : (categoriaColidiu || typeof p.categoria === 'string'
      ? null : atual.categoria_id);
  const desc = typeof p.descricao === 'string'
    ? (p.descricao.trim() ? p.descricao : '')
    : (atual.descricao || '');
  const img = (typeof p.imagem === 'string' && p.imagem.trim())
    ? imagemSeedParaGravar(p.imagem) : (atual.imagem || '');
  // Inativando quem tem pedido em aberto: aviso forte na prévia e
  // confirmação extra para aplicar, igual ao painel (409 nomeando).
  const pedidosAbertosInativar = (atual.ativo && !ativo)
    ? (pedidosAbertosPorProduto.get(atual.id) || []) : [];
  const encerrarPromocao = atual.preco_promocional != null && atual.preco_promocional >= preco;
  const opcoes = opcoesPorProduto.get(atual.id) || 0;
  const temOpcoes = opcoes > 0;
  const precoMudou = atual.preco !== preco;
  const estoqueSeedDifere = estoqueSeed !== atual.estoque;
  const estoqueMudou = sincronizarEstoque && estoqueSeedDifere;
  const ativoMudou = atual.ativo !== ativo;
  const categoriaMudou = categoriaNova || atual.categoria_id !== catId;
  const descricaoMudou = (atual.descricao || '') !== desc;
  const fotoMudou = (atual.imagem || '') !== img;
  const mudou = precoMudou || estoqueMudou || ativoMudou || categoriaMudou
    || descricaoMudou || fotoMudou || encerrarPromocao;
  // O que vale na venda x o que só grava a base: com opções, preço,
  // estoque e promoção da base não mandam na venda (as opções ficam
  // intactas); ativo/categoria/descrição/foto valem sempre.
  const mudaBaseSemEfeito = temOpcoes && (precoMudou || estoqueMudou || encerrarPromocao);
  const mudaQueVale = ativoMudou || categoriaMudou || descricaoMudou || fotoMudou
    || (!temOpcoes && (precoMudou || estoqueMudou || encerrarPromocao));
  // Linhas do detalhe da prévia, montadas do mesmo plano que grava.
  const linhas = [];
  if (temOpcoes && (precoMudou || estoqueSeedDifere || encerrarPromocao)) {
    linhas.push(`tem opções: preço/estoque do seed NÃO valem na venda (opções intactas; ${opcoes} ${opcoes === 1 ? 'opção' : 'opções'})`);
  }
  if (precoMudou) {
    linhas.push(`preço: ${fmtReais(atual.preco)} -> ${fmtReais(preco)}${temOpcoes ? ' (só a base)' : ''}`);
  }
  if (ativoMudou) {
    linhas.push(`ativo: ${atual.ativo ? 'ativo' : 'inativo'} -> ${ativo ? 'ativo' : 'inativo'}`);
  }
  if (pedidosAbertosInativar.length) {
    const nomeados = pedidosAbertosInativar.slice(0, 10)
      .map((id) => `#${id}`).join(', ');
    const resto = pedidosAbertosInativar.length > 10
      ? ` e mais ${pedidosAbertosInativar.length - 10}` : '';
    linhas.push(`ATENÇÃO: inativar com pedido em aberto — ${pedidosAbertosInativar.length === 1 ? 'o pedido' : 'os pedidos'} ${nomeados}${resto} ainda ${pedidosAbertosInativar.length === 1 ? 'está' : 'estão'} em aberto com "${atual.nome}". Inativar tira o produto da vitrine, mas ${pedidosAbertosInativar.length === 1 ? 'esse pedido continua valendo e precisa ser entregue ou cancelado' : 'esses pedidos continuam valendo e precisam ser entregues ou cancelados'}. Para aplicar mesmo assim, rode com --confirmar --confirmar-inativar-com-pedido-aberto.`);
  }
  if (estoqueMudou) {
    linhas.push(`estoque: ${atual.estoque} -> ${estoqueSeed}${temOpcoes ? ' (só a base)' : ''}`);
  } else if (!sincronizarEstoque && estoqueSeedDifere) {
    linhas.push(`estoque: ${atual.estoque} preservado (seed traz ${estoqueSeed}; sem --sincronizar-estoque não sobrescreve)`);
  }
  if (categoriaMudou) {
    const de = atual.categoria_id != null
      ? (nomeCategoriaPorId.get(atual.categoria_id) || `categoria #${atual.categoria_id}`)
      : 'sem categoria';
    const para = categoriaNova ? `${categoria} (nova)`
      : (categoriaColidiu ? `sem categoria (categoria do seed colide com "${categoriaColidiu}")`
        : (categoria || 'sem categoria'));
    linhas.push(`categoria: ${de} -> ${para}`);
  }
  if (descricaoMudou) {
    linhas.push(`descrição: muda (${(atual.descricao || '').length} -> ${desc.length} caracteres): ${fmtTexto(atual.descricao, '(vazia)')} -> ${fmtTexto(desc, '(vazia)')}`);
  }
  if (fotoMudou) {
    linhas.push(`foto: ${fmtTexto(atual.imagem, '(sem foto)')} -> ${fmtTexto(img, '(sem foto)')}`);
  }
  if (!encerrarPromocao && precoMudou && atual.preco_promocional != null && !temOpcoes) {
    const aviso = avisoPromocaoMantida(atual, preco,
      sincronizarEstoque ? estoqueSeed : atual.estoque, ativo);
    if (aviso) linhas.push(aviso);
  }
  if (encerrarPromocao) {
    linhas.push(`promoção encerrada: preço promocional ${fmtReais(atual.preco_promocional)} apagado (fica maior ou igual ao preço novo ${fmtReais(preco)})${temOpcoes ? ' (só a base; opções intactas)' : ''}`);
  }
  plano.push({
    tipo: mudou ? 'atualizar' : 'igual', p, chave, atual, preco, ativo, catId,
    categoria, categoriaNova, categoriaColidiu,
    renomeado: chaveNomeSeed(atual.nome) !== chave ? atual.nome : null,
    desc, img, estoqueSeed, encerrarPromocao, pedidosAbertosInativar,
    precoMudou, estoqueSeedDifere, opcoes, temOpcoes,
    mudaBaseSemEfeito, mudaQueVale, linhas,
  });
}

const inserir = plano.filter((i) => i.tipo === 'inserir');
const excluidos = plano.filter((i) => i.tipo === 'excluido');
const renomeados = plano.filter((i) => i.renomeado);
const colisoes = plano.filter((i) => i.categoriaColidiu);
const inativarComPedidoAberto = plano
  .filter((i) => i.pedidosAbertosInativar && i.pedidosAbertosInativar.length);
const atualizar = plano.filter((i) => i.tipo === 'atualizar');
const iguais = plano.filter((i) => i.tipo === 'igual');
const promocoesEncerradas = atualizar.filter((i) => i.encerrarPromocao);
const promocoesBaseSemEfeito = promocoesEncerradas.filter((i) => i.temOpcoes);
const precosMudando = atualizar.filter((i) => i.precoMudou);
const precosBaseSemEfeito = precosMudando.filter((i) => i.temOpcoes);
// Contadores que não enganam: "atualizar" separa quem muda o que vale
// na venda de quem só grava a base de produto com opções.
const atualizarQueVale = atualizar.filter((i) => i.mudaQueVale);
const atualizarSoBase = atualizar.filter((i) => !i.mudaQueVale);
const estoquePreservado = sincronizarEstoque ? []
  : plano.filter((i) => (i.tipo === 'atualizar' || i.tipo === 'igual') && i.estoqueSeedDifere);
// Detalhe: quem atualiza + quem está igual mas tem aviso (estoque do
// seed diferente, preservado sem --sincronizar-estoque).
const detalhe = plano.filter((i) => i.linhas && i.linhas.length > 0);

console.log(`Seed: ${produtos.length} produtos (${invalidosLista.length} inválidos ignorados).`);
for (const linha of invalidosLista.slice(0, 20)) console.log(`  inválido: ${linha}`);
if (invalidosLista.length > 20) console.log(`  ... e mais ${invalidosLista.length - 20} inválidos.`);
console.log(`Novos a inserir: ${inserir.length}.`);
for (const i of inserir.slice(0, 50)) {
  // Novo não é só o nome: preço, estoque, ativo/inativo e categoria
  // que vão nascer aparecem na prévia, para conferir antes de gravar.
  const categoriaNovo = i.categoriaColidiu
    ? `sem categoria (categoria do seed colide com "${i.categoriaColidiu}")`
    : (i.categoria
      ? `${i.categoria}${i.categoriaResolvida && i.categoriaResolvida.id == null ? ' (nova)' : ''}`
      : 'sem categoria');
  console.log(`  novo: ${i.p.nome.trim()} — ${fmtReais(i.preco)}, estoque ${i.estoque}, ${i.ativo ? 'ativo' : 'inativo'}, categoria: ${categoriaNovo}`);
}
if (inserir.length > 50) console.log(`  ... e mais ${inserir.length - 50} novos (confira a lista antes de confirmar).`);
if (excluidos.length) {
  console.log(`Excluídos no painel que NÃO voltam: ${excluidos.length}.`);
  for (const i of excluidos.slice(0, 20)) console.log(`  excluído (fica fora): ${i.p.nome.trim()}`);
  if (excluidos.length > 20) console.log(`  ... e mais ${excluidos.length - 20} excluídos.`);
}
if (renomeados.length) {
  console.log(`Renomeados no painel (atualiza o mesmo, sem duplicar): ${renomeados.length}.`);
  for (const i of renomeados.slice(0, 20)) {
    console.log(`  seed "${i.p.nome.trim()}" = painel "${i.renomeado}" (nome do painel fica)`);
  }
  if (renomeados.length > 20) console.log(`  ... e mais ${renomeados.length - 20} renomeados.`);
}
if (colisoes.length) {
  console.log(`Categoria com nome parecido demais (produto entra sem categoria): ${colisoes.length}.`);
  for (const i of colisoes.slice(0, 10)) {
    console.log(`  ${i.p.nome.trim()}: categoria do seed colide com "${i.categoriaColidiu}"`);
  }
  if (colisoes.length > 10) console.log(`  ... e mais ${colisoes.length - 10} colisões de categoria.`);
}
if (inativarComPedidoAberto.length) {
  console.log(`ATENÇÃO — inativar produto com pedido em aberto: ${inativarComPedidoAberto.length}.`);
  for (const i of inativarComPedidoAberto.slice(0, 20)) {
    console.log(`  "${i.atual.nome}" seria inativado com pedido(s) em aberto: ${i.pedidosAbertosInativar.map((id) => `#${id}`).join(', ')}.`);
  }
  if (inativarComPedidoAberto.length > 20) {
    console.log(`  ... e mais ${inativarComPedidoAberto.length - 20} produtos nessa situação.`);
  }
  console.log('  Igual ao painel, isso pede confirmação extra: sem --confirmar-inativar-com-pedido-aberto o --confirmar é recusado e nada é gravado.');
}
console.log(`Existentes a atualizar: ${atualizar.length} (${atualizarQueVale.length} com mudança que vale na venda; ${atualizarSoBase.length} só ${atualizarSoBase.length === 1 ? 'muda' : 'mudam'} a base de produto com opções, sem efeito na venda).`);
console.log(`Preço mudando: ${precosMudando.length}${precosBaseSemEfeito.length ? ` (${precosBaseSemEfeito.length} só na base de produto com opções, sem efeito na venda)` : ''}.`);
console.log(`Existentes sem mudança: ${iguais.length}.`);
if (promocoesEncerradas.length) {
  console.log(`Promoções que seriam encerradas por ficar maior ou igual ao preço novo: ${promocoesEncerradas.length}${promocoesBaseSemEfeito.length ? ` (${promocoesBaseSemEfeito.length} só na base de produto com opções, sem efeito na venda)` : ''}.`);
}
if (estoquePreservado.length) {
  console.log(`Estoque atual preservado em ${estoquePreservado.length} produtos (estoque do seed difere do atual).`);
  console.log('Para sobrescrever o estoque também: --confirmar --sincronizar-estoque');
}
if (detalhe.length) {
  // Teto de linhas do detalhe (cabeçalho do produto + cada campo):
  // catálogo grande não despeja milhares de linhas no terminal.
  const TETO_LINHAS_DETALHE = 100;
  const totalCampos = detalhe.reduce((soma, i) => soma + i.linhas.length, 0);
  console.log(`Detalhe por produto (de -> para), ${detalhe.length} produtos, ${totalCampos} campos/avisos:`);
  let linhasImpressas = 0;
  let camposImpressos = 0;
  let produtosCompletos = 0;
  for (const i of detalhe) {
    if (linhasImpressas >= TETO_LINHAS_DETALHE) break;
    const nomePainel = i.atual.nome;
    const nomeSeed = i.p.nome.trim();
    const rotulo = nomePainel === nomeSeed ? nomePainel : `${nomePainel} (seed: "${nomeSeed}")`;
    const sufixo = i.tipo === 'igual' ? ' (sem gravação; só aviso)'
      : (!i.mudaQueVale ? ' (só base, sem efeito na venda)' : '');
    console.log(`  ${rotulo}:${sufixo}`);
    linhasImpressas += 1;
    let completo = true;
    for (const linha of i.linhas) {
      if (linhasImpressas >= TETO_LINHAS_DETALHE) { completo = false; break; }
      console.log(`    ${linha}`);
      linhasImpressas += 1;
      camposImpressos += 1;
    }
    if (completo) produtosCompletos += 1;
    else break;
  }
  const produtosRestantes = detalhe.length - produtosCompletos;
  const camposRestantes = totalCampos - camposImpressos;
  if (produtosRestantes > 0 || camposRestantes > 0) {
    console.log(`  ... e mais ${produtosRestantes} produtos / ${camposRestantes} campos (teto de ${TETO_LINHAS_DETALHE} linhas do detalhe; confira o seed antes de confirmar).`);
  }
}

if (!confirmar) {
  console.log('Prévia encerrada: nada foi gravado.');
  process.exit(0);
}

// Confirmação extra igual à do painel: inativar com pedido em
// aberto sem a flag própria recusa a importação inteira, nomeando
// produto e pedido — nada é gravado (nem backup é feito).
if (inativarComPedidoAberto.length && !confirmarInativarComPedidoAberto) {
  console.error('Importação recusada: o seed inativa produto(s) com pedido em aberto.');
  for (const i of inativarComPedidoAberto.slice(0, 20)) {
    console.error(`  "${i.atual.nome}" — pedido(s) em aberto: ${i.pedidosAbertosInativar.map((id) => `#${id}`).join(', ')}.`);
  }
  if (inativarComPedidoAberto.length > 20) {
    console.error(`  ... e mais ${inativarComPedidoAberto.length - 20} produtos nessa situação.`);
  }
  console.error('Inativar tira o produto da vitrine, mas o pedido continua valendo e precisa ser entregue ou cancelado.');
  console.error('Nada foi gravado. Se é isso mesmo, rode de novo com --confirmar --confirmar-inativar-com-pedido-aberto.');
  process.exit(1);
}

// Backup do banco ANTES de gravar (arquivo ao lado do banco, com
// data/hora): se o reimport sair errado, é só voltar esse arquivo.
const agora = new Date();
const carimbo = `${agora.toISOString().replace(/[:.]/g, '-').slice(0, 23)}-${process.pid}`;
const caminhoBackup = `${DB_PATH}.backup-antes-importar-${carimbo}`;
db.exec(`VACUUM INTO '${caminhoBackup.replace(/'/g, "''")}'`);
try { require('node:fs').chmodSync(caminhoBackup, 0o600); } catch { /* sem chmod */ }
console.log(`Backup do banco criado: ${caminhoBackup}`);

const inserirStmt = db.prepare(
  `INSERT INTO produtos (nome, descricao, preco, preco_promocional,
     categoria_id, imagem, estoque, ativo)
   VALUES (?, ?, ?, NULL, ?, ?, ?, ?)`
);
// Sem --sincronizar-estoque o UPDATE nem menciona a coluna de
// estoque: gravar de volta o estoque lido no plano ressuscitava o
// que foi vendido enquanto a importação rodava (plano lê 10, venda
// baixa para 7, importação voltava para 10). Só sincronizando o
// estoque do seed sobrescreve o atual, como a prévia promete.
const atualizarStmt = sincronizarEstoque
  ? db.prepare(
    `UPDATE produtos SET preco = ?, estoque = ?, ativo = ?, categoria_id = ?,
       descricao = ?, imagem = ?,
       preco_promocional = CASE WHEN ? THEN NULL ELSE preco_promocional END,
       promo_inicio = CASE WHEN ? THEN NULL ELSE promo_inicio END,
       promo_fim = CASE WHEN ? THEN NULL ELSE promo_fim END,
       versao = versao + 1
     WHERE id = ?`)
  : db.prepare(
    `UPDATE produtos SET preco = ?, ativo = ?, categoria_id = ?,
       descricao = ?, imagem = ?,
       preco_promocional = CASE WHEN ? THEN NULL ELSE preco_promocional END,
       promo_inicio = CASE WHEN ? THEN NULL ELSE promo_inicio END,
       promo_fim = CASE WHEN ? THEN NULL ELSE promo_fim END,
       versao = versao + 1
     WHERE id = ?`);

  const gravarMapa = db.prepare(
    `INSERT INTO produtos_seed_mapa (chave, nome_seed, produto_id) VALUES (?, ?, ?)
     ON CONFLICT(chave) DO UPDATE SET nome_seed = excluded.nome_seed,
       produto_id = excluded.produto_id`);
  try {
    db.exec('BEGIN');
    for (const item of plano) {
      if (item.tipo === 'inserir') {
        const r = inserirStmt.run(
          item.p.nome.trim(),
          typeof item.p.descricao === 'string' && item.p.descricao.trim()
            ? item.p.descricao : '',
          item.preco,
          categoriaId(item.categoria),
          imagemSeedParaGravar(item.p.imagem),
          item.estoque,
          item.ativo,
        );
        gravarMapa.run(item.chave, item.p.nome.trim(), r.lastInsertRowid);
      } else if (item.tipo === 'atualizar' || item.tipo === 'igual') {
        // Grava o mapa também de quem já existia (banco antigo sem
        // mapa): da próxima vez, excluído/renomeado são reconhecidos.
        gravarMapa.run(item.chave, item.p.nome.trim(), item.atual.id);
        if (item.tipo === 'igual') continue;
        const catId = item.categoriaNova ? categoriaId(item.categoria) : item.catId;
      const enc = item.encerrarPromocao ? 1 : 0;
      if (sincronizarEstoque) {
        atualizarStmt.run(
          item.preco, item.estoqueSeed, item.ativo, catId, item.desc, item.img,
          enc, enc, enc, item.atual.id,
        );
      } else {
        atualizarStmt.run(
          item.preco, item.ativo, catId, item.desc, item.img,
          enc, enc, enc, item.atual.id,
        );
      }
    }
  }
  db.exec('COMMIT');
} catch (err) {
  try { db.exec('ROLLBACK'); } catch { /* já sem transação */ }
  console.error(`Falha na importação: ${err.message}`);
  console.error(`Nada foi aplicado. Backup em: ${caminhoBackup}`);
  process.exit(1);
}

const total = db.prepare('SELECT COUNT(*) AS n FROM produtos').get().n;
console.log(`Inseridos: ${inserir.length}. Atualizados: ${atualizar.length} (${atualizarQueVale.length} com mudança que vale na venda; ${atualizarSoBase.length} só base de produto com opções, sem efeito na venda). Excluídos mantidos fora: ${excluidos.length}. Inválidos pulados: ${invalidosLista.length}.`);
console.log(`Promoções encerradas: ${promocoesEncerradas.length}${promocoesBaseSemEfeito.length ? ` (${promocoesBaseSemEfeito.length} só na base de produto com opções, sem efeito na venda)` : ''}.`);
console.log(`Total de produtos no banco: ${total}.`);
