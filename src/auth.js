// Autenticação simples com token JWT.
// Cliente e lojista (admin) são contas separadas, em tabelas separadas:
// um cliente nunca consegue usar o token dele na área do lojista e
// vice-versa. As senhas são guardadas com hash bcrypt — nunca em texto.
require('./env'); // JWT_SECRET do .env vale também nos scripts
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

// O bcrypt só enxerga os primeiros 72 bytes da senha: sem cuidado,
// duas senhas longas que só diferem depois disso valeriam como a
// mesma. Por isso a senha passa antes por um SHA-256 (base64, 44
// caracteres) e é esse resumo que o bcrypt guarda — senha de qualquer
// tamanho conta inteira, sem corte silencioso.
function resumoSenha(senha) {
  return crypto.createHash('sha256').update(String(senha), 'utf8').digest('base64');
}

function hashSenha(senha) {
  return bcrypt.hashSync(resumoSenha(senha), 10);
}

// Hash falso para e-mail que não existe: o login confere a senha do
// mesmo jeito (mesmo custo) exista ou não a conta, então o TEMPO da
// resposta não entrega quais e-mails estão cadastrados.
const HASH_FALSO = bcrypt.hashSync(resumoSenha(crypto.randomBytes(24).toString('hex')), 10);
function confereSenha(senha, hash) {
  const alvo = hash || HASH_FALSO;
  try {
    if (bcrypt.compareSync(resumoSenha(senha), alvo)) return !!hash;
  } catch { return false; }
  // Conta antiga, de antes do resumo: o hash guardado é da senha
  // direto. Confere do jeito velho para ninguém ficar trancado fora;
  // ao trocar a senha, o hash novo já nasce com o resumo. Senha velha
  // com mais de 72 bytes continua valendo pelo começo até a troca.
  try { const okAntigo = bcrypt.compareSync(String(senha), alvo); return !!hash && okAntigo; } catch { return false; }
}

// Duração da sessão (etapa 4): cliente fica conectado por 30 dias,
// igual ao protótipo — comprar de novo não pede login toda semana.
// O lojista continua com 7 dias de propósito (divergência intencional
// documentada): a conta do painel mexe em preço, pedido e equipe,
// então a sessão dela é mais curta por segurança.
const DURACAO_SESSAO_CLIENTE = '30d';
const DURACAO_SESSAO_LOJISTA = '7d';
function gerarToken(payload) {
  const duracao = payload && payload.tipo === 'cliente'
    ? DURACAO_SESSAO_CLIENTE : DURACAO_SESSAO_LOJISTA;
  // jti único por sessão: o botão Sair revoga ESTA sessão no servidor
  // (sessoes_revogadas), sem derrubar os outros aparelhos da conta.
  return jwt.sign({ ...payload, jti: crypto.randomUUID() }, JWT_SECRET, { expiresIn: duracao });
}

// Sessão revogada pelo Sair? Token antigo sem jti não tem como ser
// revogado sozinho — o logout dele sobe a versão do token (todas as
// sessões caem, caminho antigo) em revogarSessao abaixo.
function sessaoRevogada(dados) {
  if (!dados || !dados.jti) return false;
  try {
    const { db } = require('./db');
    return !!db.prepare('SELECT 1 FROM sessoes_revogadas WHERE jti = ?').get(dados.jti);
  } catch { return false; }
}
function revogarSessao(dados) {
  const { db } = require('./db');
  if (dados && dados.jti) {
    db.prepare(`INSERT INTO sessoes_revogadas (jti, expira_em) VALUES (?, ?)
                ON CONFLICT(jti) DO NOTHING`)
      .run(dados.jti, Number(dados.exp) || 0);
    // Limpeza das revogações já vencidas, para a tabela não crescer.
    db.prepare('DELETE FROM sessoes_revogadas WHERE expira_em > 0 AND expira_em < ?')
      .run(Math.floor(Date.now() / 1000));
    return;
  }
  const tabela = dados && dados.tipo === 'cliente' ? 'clientes' : 'admins';
  if (dados && dados.id) {
    db.prepare(`UPDATE ${tabela} SET token_versao = token_versao + 1 WHERE id = ?`).run(dados.id);
  }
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
    // Conta apagada com token ainda no aparelho (ex.: limpeza de
    // lançamento): sessão expirada, igual a token vencido — nunca
    // seguir com um cliente que não existe mais no banco.
    const { db } = require('./db');
    const cliente = db.prepare('SELECT token_versao FROM clientes WHERE id = ?').get(dados.id);
    if (!cliente) throw new Error('cliente inexistente');
    // Senha trocada depois que este token nasceu: sessão encerrada.
    // Token antigo sem versão conta como 0 (ninguém cai na atualização).
    if ((dados.tv || 0) !== (cliente.token_versao || 0)) throw new Error('sessão encerrada');
    if (sessaoRevogada(dados)) throw new Error('sessão encerrada no servidor');

    req.cliente = dados;
    next();
  } catch {
    return res.status(401).json({ erro: 'Sessão inválida ou expirada. Faça login novamente.' });
  }
}

// Exige login de LOJISTA (admin). Coloca os dados em req.admin.
// O papel é lido do banco a cada requisição (não só do token), para
// que uma mudança de papel valha imediatamente, mesmo com token antigo.
function exigirAdmin(req, res, next) {
  const token = lerToken(req);
  if (!token) return res.status(401).json({ erro: 'Área restrita ao lojista. Faça login.' });
  try {
    const dados = verificarToken(token);
    if (dados.tipo !== 'admin') throw new Error('tipo errado');
    const { db } = require('./db');
    const admin = db.prepare('SELECT id, nome, email, papel, token_versao FROM admins WHERE id = ?').get(dados.id);
    if (!admin) throw new Error('admin inexistente');
    if ((dados.tv || 0) !== (admin.token_versao || 0)) throw new Error('sessão encerrada');
    if (sessaoRevogada(dados)) throw new Error('sessão encerrada no servidor');
    req.admin = { id: admin.id, nome: admin.nome, email: admin.email, papel: admin.papel || 'lojista', tipo: 'admin', jti: dados.jti, exp: dados.exp };
    next();
  } catch {
    return res.status(401).json({ erro: 'Sessão inválida ou expirada. Faça login novamente.' });
  }
}

// Exige login de ADMINISTRADOR TOTAL. Só ele aprova pedidos de acesso,
// adiciona e remove lojistas. Coloca os dados em req.admin.
function exigirAdminTotal(req, res, next) {
  exigirAdmin(req, res, () => {
    if (req.admin.papel !== 'total') {
      return res.status(403).json({ erro: 'Só o administrador total pode fazer isso.' });
    }
    next();
  });
}

module.exports = { hashSenha, confereSenha, gerarToken, verificarToken, exigirCliente, exigirAdmin, exigirAdminTotal, revogarSessao, sessaoRevogada, DURACAO_SESSAO_CLIENTE, DURACAO_SESSAO_LOJISTA };
