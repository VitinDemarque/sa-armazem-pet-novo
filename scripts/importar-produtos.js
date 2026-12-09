#!/usr/bin/env node
// S/A Armazém Pet — importar (ou reimportar) produtos do seed.
// Uso:
//   node scripts/importar-produtos.js [caminho-do-seed]
// Padrão: data/produtos-seed.json (ao lado de data/loja.db).
//
// O que faz: lê o seed (nome, preco, estoque, ativo, imagem) e insere
// os produtos cujo nome ainda não existe no banco. Produtos que já
// existem são pulados — rodar de novo não duplica nada.
// Respeita DB_PATH/UPLOADS_DIR do .env como o servidor.
//
// O servidor também importa esse seed sozinho na primeira execução,
// quando a tabela de produtos está vazia (ver src/db.js).
const fs = require('node:fs');
const path = require('node:path');

const seedPath = process.argv[2]
  ? path.resolve(process.argv[2])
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

const { db } = require('../src/db');

const existe = db.prepare('SELECT 1 FROM produtos WHERE nome = ?');
const inserir = db.prepare(
  `INSERT INTO produtos (nome, descricao, preco, preco_promocional,
     categoria_id, imagem, estoque, ativo)
   VALUES (?, '', ?, NULL, NULL, ?, ?, ?)`
);

let inseridos = 0;
let pulados = 0;
try {
  db.exec('BEGIN');
  for (const p of produtos) {
    if (typeof p.nome !== 'string' || !p.nome.trim()) { pulados++; continue; }
    if (typeof p.preco !== 'number' || !(p.preco > 0)) { pulados++; continue; }
    if (existe.get(p.nome)) { pulados++; continue; }
    const estoque = Number.isFinite(Number(p.estoque)) ? Math.trunc(Number(p.estoque)) : 0;
    inserir.run(
      p.nome.trim(),
      Number(p.preco),
      typeof p.imagem === 'string' ? p.imagem : '',
      estoque,
      p.ativo ? 1 : 0,
    );
    inseridos++;
  }
  db.exec('COMMIT');
} catch (err) {
  try { db.exec('ROLLBACK'); } catch { /* já sem transação */ }
  console.error(`Falha na importação: ${err.message}`);
  process.exit(1);
}

const total = db.prepare('SELECT COUNT(*) AS n FROM produtos').get().n;
console.log(`Seed: ${produtos.length} produtos.`);
console.log(`Inseridos: ${inseridos}. Já existiam (pulados): ${pulados}.`);
console.log(`Total de produtos no banco: ${total}.`);
