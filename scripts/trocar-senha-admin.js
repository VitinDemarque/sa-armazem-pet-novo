#!/usr/bin/env node
// S/A Armazém Pet — trocar a senha de um administrador (lojista) da loja.
// Uso (no terminal do servidor, dentro da pasta do projeto):
//   node scripts/trocar-senha-admin.js --email vitim@exemplo.com --nova-senha "nova-senha-forte"
//
// Só quem tem acesso ao servidor consegue rodar este script — não há
// troca de senha de lojista na página do site. A senha antiga deixa de
// funcionar na hora; entre com a senha nova depois de rodar o script.
const { db, DB_PATH } = require('../src/db');
console.log(`Banco: ${DB_PATH}`);
const { hashSenha } = require('../src/auth');

function arg(nome) {
  const i = process.argv.indexOf(`--${nome}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : null;
}

const email = arg('email');
const novaSenha = arg('nova-senha');

if (!email || !novaSenha) {
  console.error('Uso: node scripts/trocar-senha-admin.js --email ... --nova-senha ...');
  process.exit(1);
}
if (novaSenha.length < 6) {
  console.error('A senha nova precisa ter pelo menos 6 caracteres.');
  process.exit(1);
}

const emailNormalizado = email.trim().toLowerCase();
const admin = db.prepare('SELECT id, nome, papel FROM admins WHERE email = ?').get(emailNormalizado);
if (!admin) {
  console.error(`Não achei nenhum administrador com o e-mail ${emailNormalizado}.`);
  process.exit(1);
}

db.prepare('UPDATE admins SET senha_hash = ?, token_versao = token_versao + 1 WHERE id = ?').run(hashSenha(novaSenha), admin.id);

console.log(`Senha trocada para ${admin.nome} <${emailNormalizado}> (${admin.papel === 'total' ? 'administrador total' : 'lojista'}).`);
console.log('A senha antiga não funciona mais e as sessões abertas foram encerradas. Entre com a senha nova.');
