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
// Variações não estão no seed e não são tocadas pelo reimport.
// Respeita DB_PATH do .env como o servidor (ver src/env.js).
//
// Produto excluído no painel NÃO volta no reimport e produto
// renomeado não duplica: o mapa produtos_seed_mapa liga cada item do
// seed ao produto do banco (excluído fica marcado e é pulado, com
// aviso na prévia; renomeado atualiza o mesmo produto mantendo o nome
// do painel). Seed defeituoso é validado item a item: nome repetido,
// preço/estoque tortos e categoria com slug colidindo são relatados
// e pulados, sem derrubar a importação inteira.
//
// O servidor também importa esse seed sozinho na primeira execução,
// em banco novo (ver src/db.js).
const fs = require('node:fs');
const path = require('node:path');

const argumentos = process.argv.slice(2);
const confirmar = argumentos.includes('--confirmar');
const sincronizarEstoque = argumentos.includes('--sincronizar-estoque');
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

const { db, categoriaId, slugCategoria, chaveNomeSeed, DB_PATH } = require('../src/db');
console.log(`Banco: ${DB_PATH}`);
console.log(confirmar
  ? 'Modo: APLICAR (com backup do banco antes).'
  : 'Modo: PRÉVIA — nada será gravado. Para aplicar, rode de novo com --confirmar.');

const categoriaPorNome = db.prepare('SELECT id FROM categorias WHERE nome = ?');
// Produtos do banco por chave de nome normalizada + mapa do seed.
const produtosBanco = db.prepare(
  `SELECT id, nome, categoria_id, descricao, preco, preco_promocional, estoque, ativo, imagem
   FROM produtos`).all();
const bancoPorChave = new Map();
for (const prod of produtosBanco) {
  const chave = chaveNomeSeed(prod.nome);
  if (!bancoPorChave.has(chave)) bancoPorChave.set(chave, prod);
}
const bancoPorId = new Map(produtosBanco.map((prod) => [prod.id, prod]));
const mapaSeed = new Map(db.prepare(
  'SELECT chave, nome_seed, produto_id FROM produtos_seed_mapa').all()
  .map((m) => [m.chave, m]));
const slugsCategoria = new Map(db.prepare('SELECT nome, slug FROM categorias').all()
  .map((c) => [c.slug, c.nome]));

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
  if (p.nome.trim().length > 160) { invalido('nome com mais de 160 caracteres'); continue; }
  if (typeof p.preco !== 'number' || !Number.isFinite(p.preco)
      || !(p.preco > 0) || p.preco > 1000000) { invalido(`preço inválido (${p.preco})`); continue; }
  // Fracionado é granel (kg): trunca. Negativo/absurdo não entra.
  if (typeof p.estoque !== 'number' || !Number.isFinite(p.estoque)
      || p.estoque < 0 || p.estoque > 1000000) {
    invalido(`estoque inválido (${p.estoque}) — precisa ser de 0 a 1.000.000`); continue;
  }
  if (p.categoria != null && (typeof p.categoria !== 'string' || p.categoria.trim().length > 80)) {
    invalido('categoria inválida'); continue;
  }
  const chave = chaveNomeSeed(p.nome);
  if (chavesSeedVistas.has(chave)) { invalido('nome repetido no seed (mesmo produto duas vezes)'); continue; }
  chavesSeedVistas.add(chave);
  // Categoria com slug colidindo ("Pet-Shop" x "Pet Shop"): o produto
  // entra sem categoria e a prévia avisa — nada derruba a importação.
  let categoria = typeof p.categoria === 'string' ? p.categoria.trim() : '';
  let categoriaColidiu = null;
  if (categoria) {
    const slug = slugCategoria(categoria);
    const dona = slugsCategoria.get(slug);
    if (dona && chaveNomeSeed(dona) !== chaveNomeSeed(categoria)) {
      categoriaColidiu = dona;
      categoria = '';
    } else {
      slugsCategoria.set(slug, categoria);
    }
  }
  const estoqueSeed = Math.trunc(p.estoque);
  const preco = Math.round(Number(p.preco) * 100) / 100;
  // Identidade: mapa primeiro (excluído/renomeado), depois nome igual.
  const mapa = mapaSeed.get(chave);
  if (mapa && mapa.produto_id == null) {
    plano.push({ tipo: 'excluido', p, chave, categoriaColidiu });
    continue;
  }
  const atual = (mapa && bancoPorId.get(mapa.produto_id)) || bancoPorChave.get(chave) || null;
  if (!atual) {
    plano.push({ tipo: 'inserir', p, chave, categoria, categoriaColidiu, preco, estoque: estoqueSeed });
    continue;
  }
  const ativo = p.ativo ? 1 : 0;
  const catExistente = categoria ? categoriaPorNome.get(categoria) : null;
  const categoriaNova = !!(categoria && !catExistente);
  const catId = categoria ? (catExistente ? catExistente.id : atual.categoria_id)
    : (categoriaColidiu ? null : atual.categoria_id);
  const desc = (typeof p.descricao === 'string' && p.descricao.trim())
    ? p.descricao.slice(0, 2000) : (atual.descricao || '');
  const img = (typeof p.imagem === 'string' && p.imagem.trim())
    ? p.imagem : (atual.imagem || '');
  const estoque = sincronizarEstoque ? estoqueSeed : atual.estoque;
  const encerrarPromocao = atual.preco_promocional != null && atual.preco_promocional >= preco;
  const mudou = atual.preco !== preco || atual.estoque !== estoque || atual.ativo !== ativo
    || atual.categoria_id !== catId || categoriaNova
    || (atual.descricao || '') !== desc || (atual.imagem || '') !== img || encerrarPromocao;
  plano.push({
    tipo: mudou ? 'atualizar' : 'igual', p, chave, atual, preco, ativo, catId,
    categoria, categoriaNova, categoriaColidiu,
    renomeado: chaveNomeSeed(atual.nome) !== chave ? atual.nome : null,
    desc, img, estoque, estoqueSeed, encerrarPromocao,
    precoMudou: atual.preco !== preco,
    estoqueRessuscitaria: !sincronizarEstoque && estoqueSeed > atual.estoque,
  });
}

const inserir = plano.filter((i) => i.tipo === 'inserir');
const excluidos = plano.filter((i) => i.tipo === 'excluido');
const renomeados = plano.filter((i) => i.renomeado);
const colisoes = plano.filter((i) => i.categoriaColidiu);
const atualizar = plano.filter((i) => i.tipo === 'atualizar');
const iguais = plano.filter((i) => i.tipo === 'igual');
const promocoesEncerradas = atualizar.filter((i) => i.encerrarPromocao);
const precosMudando = atualizar.filter((i) => i.precoMudou);
const estoquePreservado = plano.filter((i) => i.estoqueRessuscitaria);

console.log(`Seed: ${produtos.length} produtos (${invalidosLista.length} inválidos ignorados).`);
for (const linha of invalidosLista.slice(0, 20)) console.log(`  inválido: ${linha}`);
if (invalidosLista.length > 20) console.log(`  ... e mais ${invalidosLista.length - 20} inválidos.`);
console.log(`Novos a inserir: ${inserir.length}.`);
for (const i of inserir.slice(0, 50)) console.log(`  novo: ${i.p.nome.trim()}`);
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
}
if (colisoes.length) {
  console.log(`Categoria com nome parecido demais (produto entra sem categoria): ${colisoes.length}.`);
  for (const i of colisoes.slice(0, 10)) {
    console.log(`  ${i.p.nome.trim()}: categoria do seed colide com "${i.categoriaColidiu}"`);
  }
}
console.log(`Existentes a atualizar: ${atualizar.length} (preço mudando: ${precosMudando.length}).`);
console.log(`Existentes sem mudança: ${iguais.length}.`);
if (promocoesEncerradas.length) {
  console.log(`Promoções que seriam encerradas por ficar acima do preço novo: ${promocoesEncerradas.length}.`);
  for (const i of promocoesEncerradas.slice(0, 10)) {
    console.log(`  - ${i.p.nome}: promoção R$ ${i.atual.preco_promocional} com preço novo R$ ${i.preco}`);
  }
}
if (estoquePreservado.length) {
  console.log(`Estoque atual preservado em ${estoquePreservado.length} produtos (o seed traria estoque maior).`);
  console.log('Para sobrescrever o estoque também: --confirmar --sincronizar-estoque');
}
for (const i of precosMudando.slice(0, 10)) {
  console.log(`  preço: ${i.p.nome}: R$ ${i.atual.preco} -> R$ ${i.preco}`);
}
if (precosMudando.length > 10) console.log(`  ... e mais ${precosMudando.length - 10} preços.`);

if (!confirmar) {
  console.log('Prévia encerrada: nada foi gravado.');
  process.exit(0);
}

// Backup do banco ANTES de gravar (arquivo ao lado do banco, com
// data/hora): se o reimport sair errado, é só voltar esse arquivo.
const agora = new Date();
const carimbo = `${agora.toISOString().replace(/[:.]/g, '-').slice(0, 23)}-${process.pid}`;
const caminhoBackup = `${DB_PATH}.backup-antes-importar-${carimbo}`;
db.exec(`VACUUM INTO '${caminhoBackup.replace(/'/g, "''")}'`);
console.log(`Backup do banco criado: ${caminhoBackup}`);

const inserirStmt = db.prepare(
  `INSERT INTO produtos (nome, descricao, preco, preco_promocional,
     categoria_id, imagem, estoque, ativo)
   VALUES (?, ?, ?, NULL, ?, ?, ?, ?)`
);
const atualizarStmt = db.prepare(
  `UPDATE produtos SET preco = ?, estoque = ?, ativo = ?, categoria_id = ?,
     descricao = ?, imagem = ?,
     preco_promocional = CASE WHEN ? THEN NULL ELSE preco_promocional END,
     promo_inicio = CASE WHEN ? THEN NULL ELSE promo_inicio END,
     promo_fim = CASE WHEN ? THEN NULL ELSE promo_fim END,
     versao = versao + 1
   WHERE id = ?`
);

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
          typeof item.p.descricao === 'string' ? item.p.descricao.slice(0, 2000) : '',
          item.preco,
          categoriaId(item.categoria),
          typeof item.p.imagem === 'string' ? item.p.imagem : '',
          item.estoque,
          item.p.ativo ? 1 : 0,
        );
        gravarMapa.run(item.chave, item.p.nome.trim(), r.lastInsertRowid);
      } else if (item.tipo === 'atualizar' || item.tipo === 'igual') {
        // Grava o mapa também de quem já existia (banco antigo sem
        // mapa): da próxima vez, excluído/renomeado são reconhecidos.
        gravarMapa.run(item.chave, item.p.nome.trim(), item.atual.id);
        if (item.tipo === 'igual') continue;
        const catId = item.categoriaNova ? categoriaId(item.categoria) : item.catId;
      const enc = item.encerrarPromocao ? 1 : 0;
      atualizarStmt.run(
        item.preco, item.estoque, item.ativo, catId, item.desc, item.img,
        enc, enc, enc, item.atual.id,
      );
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
console.log(`Inseridos: ${inserir.length}. Atualizados: ${atualizar.length}. Excluídos mantidos fora: ${excluidos.length}. Inválidos pulados: ${invalidosLista.length}.`);
console.log(`Promoções encerradas: ${promocoesEncerradas.length}.`);
console.log(`Total de produtos no banco: ${total}.`);
