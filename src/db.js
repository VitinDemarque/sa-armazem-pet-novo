// Banco de dados SQLite local (arquivo, sem servidor externo).
// Usa o módulo `node:sqlite`, embutido no Node.js 22+ — não precisa
// instalar nenhum pacote de banco. O arquivo fica em ./data/loja.db
// (ou no caminho da variável DB_PATH) e é ignorado pelo Git.
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'loja.db');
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
    bairro TEXT DEFAULT '',
    cidade TEXT DEFAULT 'Muriaé',
    criado_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS admins (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nome TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    senha_hash TEXT NOT NULL,
    criado_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS categorias (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nome TEXT NOT NULL UNIQUE,
    criado_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS produtos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nome TEXT NOT NULL,
    descricao TEXT DEFAULT '',
    preco REAL NOT NULL,
    preco_promocional REAL,
    categoria_id INTEGER REFERENCES categorias(id) ON DELETE SET NULL,
    imagem TEXT DEFAULT '',
    estoque INTEGER NOT NULL DEFAULT 0,
    ativo INTEGER NOT NULL DEFAULT 1,
    criado_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS pedidos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cliente_id INTEGER REFERENCES clientes(id) ON DELETE SET NULL,
    cliente_nome TEXT NOT NULL,
    telefone TEXT NOT NULL,
    tipo_entrega TEXT NOT NULL DEFAULT 'entrega', -- 'entrega' ou 'retirada'
    endereco TEXT DEFAULT '',
    numero TEXT DEFAULT '',
    bairro TEXT DEFAULT '',
    cidade TEXT DEFAULT 'Muriaé',
    pagamento TEXT NOT NULL,
    subtotal REAL NOT NULL,
    taxa_entrega REAL NOT NULL,
    total REAL NOT NULL,
    status TEXT NOT NULL DEFAULT 'pendente',
    itens TEXT NOT NULL, -- JSON: [{produto_id, nome, preco, quantidade}]
    criado_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS configuracoes (
    chave TEXT PRIMARY KEY,
    valor TEXT NOT NULL
  );
`);

// ---- Configurações da loja (chave/valor) ----

const PADROES = {
  nome_loja: 'S/A Armazém Pet',
  whatsapp: process.env.WHATSAPP_NUMBER || '5532988532033',
  taxa_entrega: '7',
  frete_gratis_acima: '100',
  formas_pagamento: JSON.stringify(['Pix', 'Dinheiro', 'Cartão de crédito', 'Cartão de débito']),
};

function getConfig(chave) {
  const row = db.prepare('SELECT valor FROM configuracoes WHERE chave = ?').get(chave);
  if (row) return row.valor;
  return PADROES[chave] ?? null;
}

function getAllConfig() {
  const out = {};
  for (const chave of Object.keys(PADROES)) out[chave] = getConfig(chave);
  out.taxa_entrega = Number(out.taxa_entrega);
  out.frete_gratis_acima = Number(out.frete_gratis_acima);
  try { out.formas_pagamento = JSON.parse(out.formas_pagamento); }
  catch { out.formas_pagamento = ['Pix', 'Dinheiro']; }
  return out;
}

function setConfig(chave, valor) {
  db.prepare(
    `INSERT INTO configuracoes (chave, valor) VALUES (?, ?)
     ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor`
  ).run(chave, String(valor));
}

// ---- Dados iniciais: categorias pedidas e configurações padrão ----

const countCategorias = db.prepare('SELECT COUNT(*) AS n FROM categorias').get().n;
if (countCategorias === 0) {
  const inserir = db.prepare('INSERT INTO categorias (nome) VALUES (?)');
  inserir.run('Rações para Cães');
  inserir.run('Rações para Gatos');
}

for (const [chave, valor] of Object.entries(PADROES)) {
  if (db.prepare('SELECT 1 FROM configuracoes WHERE chave = ?').get(chave) == null) {
    setConfig(chave, valor);
  }
}

// O catálogo começa vazio de propósito: os produtos são os da loja
// e devem ser cadastrados na área do lojista.

module.exports = { db, getConfig, getAllConfig, setConfig };
