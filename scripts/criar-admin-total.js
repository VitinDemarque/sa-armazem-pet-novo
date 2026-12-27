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
// Mesma validação do site (src/validacao.js): e-mail inválido, nome
// que não é nome e senha com espaço nas pontas não entram pelo
// terminal — conta criada assim não conseguiria entrar na página.
const { emailValidoEntrada, senhaNovaValida, MENSAGEM_SENHA_NOVA, nomeEquipeValido, MENSAGEM_NOME_EQUIPE } = require('../src/validacao');

function arg(nome) {
  const i = process.argv.indexOf(`--${nome}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : null;
}

// Nome normalizado numa linha só, igual ao site: quebra de linha,
// tab e espaços repetidos viram um espaço — nome gravado com
// "\n" no meio quebrava lista, saudação e mensagem.
const nomeBruto = arg('nome');
const nome = nomeBruto == null ? null
  : nomeBruto.replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ').trim();
const email = arg('email');
const senha = arg('senha');

if (!nome || !email || !senha) {
  console.error('Uso: node scripts/criar-admin-total.js --nome "..." --email ... --senha ...');
  process.exit(1);
}
if (!nomeEquipeValido(nome)) {
  console.error(MENSAGEM_NOME_EQUIPE);
  process.exit(1);
}
if (nome.length > 120) {
  console.error('O nome precisa ter no máximo 120 caracteres.');
  process.exit(1);
}
if (!emailValidoEntrada(email)) {
  console.error('Informe um e-mail válido (o mesmo que a pessoa vai usar para entrar na página).');
  process.exit(1);
}
// Com o contexto da conta, igual à página: senha que é o começo do
// próprio e-mail (sozinha ou com número no fim) também é recusada
// pelo terminal — a página recusaria essa senha na troca.
if (!senhaNovaValida(senha, { email })) {
  console.error(MENSAGEM_SENHA_NOVA);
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

(async () => {
  const hash = await hashSenha(senha);
  const r = db.prepare(
    `INSERT INTO admins (nome, email, senha_hash, papel) VALUES (?, ?, ?, 'total')`
  ).run(nome, emailNormalizado, hash);
  console.log(`Administrador total criado: ${nome} <${emailNormalizado}> (id ${r.lastInsertRowid}).`);
  console.log('Guarde bem a senha. Novos lojistas só entram após a sua aprovação na aba "Equipe da loja".');
})();
