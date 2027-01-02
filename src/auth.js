// Autenticação simples com token JWT.
// Cliente e lojista (admin) são contas separadas, em tabelas separadas:
// um cliente nunca consegue usar o token dele na área do lojista e
// vice-versa. As senhas são guardadas com hash bcrypt — nunca em texto.
require('./env'); // JWT_SECRET do .env vale também nos scripts
const bcrypt = require('bcryptjs');
const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');

const JWT_SECRET = (() => {
  const definido = process.env.JWT_SECRET;
  if (definido) {
    const fraco = definido.length < 32 || new Set(definido).size < 10
      || /^(segredo|secret|senha|password|loja|armazem|123456)/i.test(definido);
    if (fraco) {
      const msg = 'JWT_SECRET fraco demais: use pelo menos 32 caracteres aleatórios (ex.: openssl rand -hex 32). Segredo curto pode ser quebrado e virar acesso de administrador total.';
      if (process.env.NODE_ENV === 'production') throw new Error(msg);
      console.warn('[aviso] ' + msg + ' Em produção (NODE_ENV=production) o servidor não sobe assim.');
    }
    return definido;
  }
  const gerado = crypto.randomBytes(32).toString('hex');
  console.warn('[aviso] JWT_SECRET não definido: usando segredo aleatório só desta execução; defina no .env em produção.');
  return gerado;
})();

// O bcrypt só enxerga os primeiros 72 bytes da senha: sem cuidado,
// duas senhas longas que só diferem depois disso valeriam como a
// mesma. Por isso a senha passa antes por um SHA-256 (base64, 44
// caracteres) e é esse resumo que o bcrypt guarda — senha de qualquer
// tamanho conta inteira, sem corte silencioso.
// Antes do resumo a senha é normalizada em NFC: "Café" digitado com
// o acento composto (teclado comum) e o mesmo "Café" decomposto
// (colar de outro aparelho/app, que separa letra e acento) são a
// MESMA senha para a pessoa, mas bytes diferentes — sem normalizar,
// quem cadastrou de um jeito não entrava do outro (401 com a senha
// "certa"). Vale para todo caminho, porque cadastro, login, troca e
// os scripts de admin passam por hashSenha/confereSenha daqui.
function resumoSenha(senha) {
  return crypto.createHash('sha256')
    .update(String(senha).normalize('NFC'), 'utf8').digest('base64');
}

// Bcrypt assíncrono com fila curta: login errado não congela a
// vitrine/checkout (compareSync travava o processo inteiro). No
// máximo 2 conferências ao mesmo tempo; o resto espera na fila —
// quem pode conferir a senha entra, só não tudo de uma vez.
let bcryptAtivos = 0; const bcryptFila = [];
const bcryptPorRede = new Map();
const MAX_BCRYPT_POR_REDE = 6;
// Teto da fila: sem ele, 40 senhas erradas simultâneas faziam a
// senha certa esperar 11s atrás delas (e ~120 passavam do prazo da
// tela). Excedente recebe 429 genérico na hora, sem pagar bcrypt.
const MAX_FILA_BCRYPT = 20;
function comFilaBcrypt(fn, rede) {
  // Justiça por rede: uma rede só mandando login errado não ocupa a
  // fila inteira nem atrasa o login certo de outra rede (lojista).
  const chaveRede = rede ? String(rede) : null;
  if (chaveRede && (bcryptPorRede.get(chaveRede) || 0) >= MAX_BCRYPT_POR_REDE) {
    const e = new Error('Muitas tentativas ao mesmo tempo. Tente de novo em instantes.');
    e.status = 429; e.filaCheia = true;
    return Promise.reject(e);
  }
  if (bcryptAtivos >= 2 && bcryptFila.length >= MAX_FILA_BCRYPT) {
    const e = new Error('Muitas tentativas ao mesmo tempo. Tente de novo em instantes.');
    e.status = 429; e.filaCheia = true;
    return Promise.reject(e);
  }
  if (chaveRede) bcryptPorRede.set(chaveRede, (bcryptPorRede.get(chaveRede) || 0) + 1);
  return new Promise((resolve, reject) => {
    const rodar = () => { bcryptAtivos++;
      Promise.resolve().then(fn).then(resolve, reject).finally(() => {
        bcryptAtivos--;
        if (chaveRede) {
          const restantes = (bcryptPorRede.get(chaveRede) || 1) - 1;
          if (restantes > 0) bcryptPorRede.set(chaveRede, restantes);
          else bcryptPorRede.delete(chaveRede);
        }
        const prox = bcryptFila.shift(); if (prox) prox();
      }); };
    if (bcryptAtivos < 2) rodar(); else bcryptFila.push(rodar);
  });
}
const bcryptHash = (v) => new Promise((res, rej) =>
  bcrypt.hash(v, 10, (e, h) => e ? rej(e) : res(h)));
const bcryptCompare = (v, h) => new Promise((res) =>
  bcrypt.compare(v, h, (e, ok) => res(!e && !!ok)));
function hashSenha(senha, rede) { return comFilaBcrypt(() => bcryptHash(resumoSenha(senha)), rede); }
const HASH_FALSO = bcrypt.hashSync(resumoSenha(crypto.randomBytes(24).toString('hex')), 10);
async function confereSenha(senha, hash, rede) {
  const alvo = hash || HASH_FALSO;
  return comFilaBcrypt(async () => {
    if (await bcryptCompare(resumoSenha(senha), alvo)) return !!hash;
    // Senha errada de conta existente paga a 2ª conferência (legado
    // sem resumo); e-mail inexistente paga a MESMA 2ª contra o hash
    // falso — senão o tempo de resposta revelava se a conta existe
    // (~250ms com conta, ~128ms sem, cliente e lojista).
    // Conta antiga sem resumo guardou o hash dos bytes como foram
    // digitados na criação — compostos ou decompostos. Conferir as
    // duas formas (NFC e NFD) entra dos dois jeitos sem trancar
    // quem criou de um e digita do outro. A segunda conferência só
    // acontece quando as formas diferem (senha com acento que
    // decompõe): senha comum não paga nada a mais, e o tempo
    // continua igual com ou sem conta, porque o hash falso passa
    // pelo mesmo caminho.
    const bruta = String(senha);
    const formas = [...new Set(
      [bruta.normalize('NFC'), bruta.normalize('NFD')])];
    for (const forma of formas) {
      if (await bcryptCompare(forma, alvo)) return !!hash;
    }
    return false;
  }, rede);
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
    // tv guardado: ação sensível reconfere a versão DEPOIS de
    // conferir a senha atual (o bcrypt demora e a senha pode ser
    // trocada/revogada no meio) — sem o tv da sessão não havia
    // com o que comparar.
    req.admin = { id: admin.id, nome: admin.nome, email: admin.email, papel: admin.papel || 'lojista', tipo: 'admin', jti: dados.jti, exp: dados.exp, tv: dados.tv || 0 };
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
