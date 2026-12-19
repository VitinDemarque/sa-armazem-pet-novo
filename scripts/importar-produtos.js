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
// O servidor também importa esse seed sozinho na primeira execução,
// quando a tabela de produtos está vazia (ver src/db.js).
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

const { db, categoriaId, DB_PATH } = require('../src/db');
console.log(`Banco: ${DB_PATH}`);
console.log(confirmar
  ? 'Modo: APLICAR (com backup do banco antes).'
  : 'Modo: PRÉVIA — nada será gravado. Para aplicar, rode de novo com --confirmar.');

const existe = db.prepare(
  `SELECT id, categoria_id, descricao, preco, preco_promocional, estoque, ativo, imagem
   FROM produtos WHERE nome = ?`
);
const categoriaPorNome = db.prepare('SELECT id FROM categorias WHERE nome = ?');

// Monta o plano inteiro antes de gravar: a prévia e a aplicação usam
// exatamente o mesmo plano, então o que a prévia mostra é o que o
// --confirmar faz.
const plano = [];
let invalidos = 0;
for (const p of produtos) {
  if (typeof p.nome !== 'string' || !p.nome.trim()) { invalidos++; continue; }
  if (typeof p.preco !== 'number' || !(p.preco > 0)) { invalidos++; continue; }
  const atual = existe.get(p.nome);
  const estoqueSeed = Number.isFinite(Number(p.estoque)) ? Math.trunc(Number(p.estoque)) : 0;
  if (!atual) {
    plano.push({ tipo: 'inserir', p, estoque: estoqueSeed });
    continue;
  }
  const preco = Number(p.preco);
  const ativo = p.ativo ? 1 : 0;
  const catExistente = (typeof p.categoria === 'string' && p.categoria.trim())
    ? categoriaPorNome.get(p.categoria.trim()) : null;
  const categoriaNova = !!(typeof p.categoria === 'string' && p.categoria.trim() && !catExistente);
  const catId = catExistente ? catExistente.id : atual.categoria_id;
  const desc = (typeof p.descricao === 'string' && p.descricao.trim())
    ? p.descricao : (atual.descricao || '');
  const img = (typeof p.imagem === 'string' && p.imagem.trim())
    ? p.imagem : (atual.imagem || '');
  // Estoque de quem já existe só muda com --sincronizar-estoque.
  const estoque = sincronizarEstoque ? estoqueSeed : atual.estoque;
  // Promoção acima (ou igual) do preço novo não é promoção: encerra.
  const encerrarPromocao = atual.preco_promocional != null && atual.preco_promocional >= preco;
  const mudou = atual.preco !== preco || atual.estoque !== estoque || atual.ativo !== ativo
    || atual.categoria_id !== catId || categoriaNova
    || (atual.descricao || '') !== desc || (atual.imagem || '') !== img || encerrarPromocao;
  plano.push({
    tipo: mudou ? 'atualizar' : 'igual', p, atual, preco, ativo, catId, categoriaNova,
    desc, img, estoque, estoqueSeed, encerrarPromocao,
    precoMudou: atual.preco !== preco,
    estoqueRessuscitaria: !sincronizarEstoque && estoqueSeed > atual.estoque,
  });
}

const inserir = plano.filter((i) => i.tipo === 'inserir');
const atualizar = plano.filter((i) => i.tipo === 'atualizar');
const iguais = plano.filter((i) => i.tipo === 'igual');
const promocoesEncerradas = atualizar.filter((i) => i.encerrarPromocao);
const precosMudando = atualizar.filter((i) => i.precoMudou);
const estoquePreservado = plano.filter((i) => i.estoqueRessuscitaria);

console.log(`Seed: ${produtos.length} produtos (${invalidos} inválidos ignorados).`);
console.log(`Novos a inserir: ${inserir.length}.`);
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

try {
  db.exec('BEGIN');
  for (const item of plano) {
    if (item.tipo === 'inserir') {
      inserirStmt.run(
        item.p.nome.trim(),
        typeof item.p.descricao === 'string' ? item.p.descricao : '',
        Number(item.p.preco),
        categoriaId(item.p.categoria),
        typeof item.p.imagem === 'string' ? item.p.imagem : '',
        item.estoque,
        item.p.ativo ? 1 : 0,
      );
    } else if (item.tipo === 'atualizar') {
      const catId = item.categoriaNova ? categoriaId(item.p.categoria) : item.catId;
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
console.log(`Inseridos: ${inserir.length}. Atualizados: ${atualizar.length}.`);
console.log(`Promoções encerradas: ${promocoesEncerradas.length}.`);
console.log(`Total de produtos no banco: ${total}.`);
