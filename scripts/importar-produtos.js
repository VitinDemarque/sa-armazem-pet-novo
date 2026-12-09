#!/usr/bin/env node
// S/A Armazém Pet — importar (ou reimportar) produtos do seed.
// Uso:
//   node scripts/importar-produtos.js [caminho-do-seed]
// Padrão: data/produtos-seed.json (ao lado de data/loja.db).
//
// O que faz: lê o seed (nome, preco, estoque, ativo, imagem,
// categoria) e insere os produtos cujo nome ainda não existe no
// banco, resolvendo a categoria para categoria_id (criada se não
// existir). Produtos que já existem são pulados — rodar de novo não
// duplica nada — mas, se um produto existente estiver sem categoria,
// a categoria dele é atualizada a partir do seed.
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

const { db, categoriaId } = require('../src/db');

const existe = db.prepare('SELECT id, categoria_id, descricao FROM produtos WHERE nome = ?');
const inserir = db.prepare(
  `INSERT INTO produtos (nome, descricao, preco, preco_promocional,
     categoria_id, imagem, estoque, ativo)
   VALUES (?, ?, ?, NULL, ?, ?, ?, ?)`
);
const atualizarCategoria = db.prepare(
  'UPDATE produtos SET categoria_id = ? WHERE id = ?'
);
const atualizarDescricao = db.prepare(
  'UPDATE produtos SET descricao = ? WHERE id = ?'
);

let inseridos = 0;
let pulados = 0;
let categoriasAtualizadas = 0;
let descricoesAtualizadas = 0;
try {
  db.exec('BEGIN');
  for (const p of produtos) {
    if (typeof p.nome !== 'string' || !p.nome.trim()) { pulados++; continue; }
    if (typeof p.preco !== 'number' || !(p.preco > 0)) { pulados++; continue; }
    const atual = existe.get(p.nome);
    if (atual) {
      // Já existe: não duplica, mas completa a categoria e a descrição se faltarem.
      if (atual.categoria_id == null && typeof p.categoria === 'string' && p.categoria.trim()) {
        atualizarCategoria.run(categoriaId(p.categoria), atual.id);
        categoriasAtualizadas++;
      }
      if ((!atual.descricao || !atual.descricao.trim()) && typeof p.descricao === 'string' && p.descricao.trim()) {
        atualizarDescricao.run(p.descricao, atual.id);
        descricoesAtualizadas++;
      }
      pulados++;
      continue;
    }
    const estoque = Number.isFinite(Number(p.estoque)) ? Math.trunc(Number(p.estoque)) : 0;
    inserir.run(
      p.nome.trim(),
      typeof p.descricao === 'string' ? p.descricao : '',
      Number(p.preco),
      categoriaId(p.categoria),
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
console.log(`Categorias completadas em produtos existentes: ${categoriasAtualizadas}.`);
console.log(`Descrições completadas em produtos existentes: ${descricoesAtualizadas}.`);
console.log(`Total de produtos no banco: ${total}.`);
