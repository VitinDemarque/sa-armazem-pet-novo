#!/usr/bin/env node
// S/A Armazém Pet — criar o ADMINISTRADOR TOTAL da loja.
// Uso (no terminal do servidor, dentro da pasta do projeto):
//   node scripts/criar-admin-total.js --nome "Vitin" --email vitim@exemplo.com --senha "senha-forte"
//
// Só quem tem acesso ao servidor consegue rodar este script — nenhuma
// rota pública do site cria conta de administrador. Quem quiser ser
// lojista pede acesso na página (Área do lojista > Solicitar acesso)
// e só entra depois que o administrador total aprovar.
// O script recusa se já existir um administrador total.
const { db, DB_PATH } = require('../src/db');
console.log(`Banco: ${DB_PATH}`);
const { hashSenha } = require('../src/auth');

function arg(nome) {
  const i = process.argv.indexOf(`--${nome}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : null;
}

const nome = arg('nome');
const email = arg('email');
const senha = arg('senha');

if (!nome || !email || !senha) {
  console.error('Uso: node scripts/criar-admin-total.js --nome "..." --email ... --senha ...');
  process.exit(1);
}
if (senha.length < 6) {
  console.error('A senha precisa ter pelo menos 6 caracteres.');
  process.exit(1);
}

const emailNormalizado = email.trim().toLowerCase();

const totalExistente = db.prepare(`SELECT 1 FROM admins WHERE papel = 'total'`).get();
if (totalExistente) {
  console.error('Já existe um administrador total. Para adicionar lojistas, entre com a conta');
  console.error('do administrador total e aprove o pedido na aba "Equipe da loja".');
  process.exit(1);
}
if (db.prepare('SELECT 1 FROM admins WHERE email = ?').get(emailNormalizado)) {
  console.error('Já existe um lojista com este e-mail.');
  process.exit(1);
}

const r = db.prepare(
  `INSERT INTO admins (nome, email, senha_hash, papel) VALUES (?, ?, ?, 'total')`
).run(nome.trim(), emailNormalizado, hashSenha(senha));

console.log(`Administrador total criado: ${nome.trim()} <${emailNormalizado}> (id ${r.lastInsertRowid}).`);
console.log('Guarde bem a senha. Novos lojistas só entram após a sua aprovação na aba "Equipe da loja".');
