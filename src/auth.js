// Autenticação simples com token JWT.
// Cliente e lojista (admin) são contas separadas, em tabelas separadas:
// um cliente nunca consegue usar o token dele na área do lojista e
// vice-versa. As senhas são guardadas com hash bcrypt — nunca em texto.
const bcrypt = require('bcryptjs');
const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || (() => {
  const gerado = crypto.randomBytes(32).toString('hex');
  console.warn(
    '[aviso] JWT_SECRET não definido: usando um segredo aleatório só para esta execução.\n' +
    '         Defina JWT_SECRET no arquivo .env em produção, senão todo mundo\n' +
    '         é deslogado a cada reinício do servidor.'
  );
  return gerado;
})();

function hashSenha(senha) {
  return bcrypt.hashSync(senha, 10);
}

function confereSenha(senha, hash) {
  return bcrypt.compareSync(senha, hash);
}

function gerarToken(payload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '7d' });
}

function verificarToken(token) {
  return jwt.verify(token, JWT_SECRET);
}

// Lê o token do cabeçalho "Authorization: Bearer <token>".
function lerToken(req) {
  const header = req.headers.authorization || '';
  const partes = header.split(' ');
  return partes.length === 2 && partes[0] === 'Bearer' ? partes[1] : null;
}

// Exige login de CLIENTE. Coloca os dados em req.cliente.
function exigirCliente(req, res, next) {
  const token = lerToken(req);
  if (!token) return res.status(401).json({ erro: 'Faça login para continuar.' });
  try {
    const dados = verificarToken(token);
    if (dados.tipo !== 'cliente') throw new Error('tipo errado');
    req.cliente = dados;
    next();
  } catch {
    return res.status(401).json({ erro: 'Sessão inválida ou expirada. Faça login novamente.' });
  }
}

// Exige login de LOJISTA (admin). Coloca os dados em req.admin.
function exigirAdmin(req, res, next) {
  const token = lerToken(req);
  if (!token) return res.status(401).json({ erro: 'Área restrita ao lojista. Faça login.' });
  try {
    const dados = verificarToken(token);
    if (dados.tipo !== 'admin') throw new Error('tipo errado');
    req.admin = dados;
    next();
  } catch {
    return res.status(401).json({ erro: 'Sessão inválida ou expirada. Faça login novamente.' });
  }
}

module.exports = { hashSenha, confereSenha, gerarToken, verificarToken, exigirCliente, exigirAdmin };
