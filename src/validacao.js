// Validações de pessoa compartilhadas entre o site (server.js) e os
// scripts de terminal (criar-admin-total, trocar-senha-admin): a regra
// é uma só — e-mail que o site recusa não entra pelo terminal, e senha
// com espaço nas pontas não é criada em nenhum dos dois (depois a
// pessoa digita sem o espaço, não entra e não há recuperação).

const LIMITE_EMAIL = 254;
const LIMITE_SENHA_NOVA = 256;

function ehTexto(valor) { return typeof valor === 'string'; }

function emailValidoEntrada(email) {
  // Validação estrita, igual no cadastro e no login: a frouxa aceitava
  // a@exemplo..com, a@.exemplo.com e josé@... no cadastro, mas o campo
  // de login do navegador barrava — conta criada e inacessível, sem
  // recuperação de senha para salvar. Só ASCII, sem ponto dobrado nem
  // ponto/hífen nas pontas de cada parte do domínio. Cada rótulo do
  // domínio tem no máximo 63 caracteres (limite do DNS): rótulo maior
  // não é domínio de verdade e o navegador/servidor de e-mail recusa —
  // conta com ele nasceria inacessível do mesmo jeito. Vale para todo
  // caminho que usa esta função: cadastro, troca de e-mail do cliente
  // e do lojista, solicitar acesso, adicionar à equipe e os scripts
  // de terminal (criar-admin-total/trocar-senha-admin).
  if (!ehTexto(email)) return false;
  const e = email.trim();
  if (e.length > LIMITE_EMAIL || !/^[\x21-\x7e]+$/.test(e)) return false;
  const partes = e.split('@');
  if (partes.length !== 2) return false;
  const [local, dominio] = partes;
  if (!local || local.length > 64 || local.startsWith('.') || local.endsWith('.')
      || local.includes('..') || !/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local)) return false;
  const rotulos = dominio.split('.');
  if (rotulos.length < 2) return false;
  if (!/^[A-Za-z]{2,}$/.test(rotulos[rotulos.length - 1])) return false;
  return rotulos.every((r) => r.length <= 63
    && /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/.test(r));
}

// Forma comparável da senha/palavra: sem acento, caixa nem símbolo
// ("Muriaé123!" e "muriae123" são a mesma senha óbvia).
function formaFracaSenha(valor) {
  return String(valor || '').normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}
// Sequência óbvia inteira: cada trecho de letras ou de números anda
// de 1 em 1, para frente ou para trás ("abcd1234", "1234abcd",
// "cba987"). Trecho que não é sequência ("casa1234") não cai aqui.
function ehSequenciaObviaSenha(fraca) {
  if (fraca.length < 6) return false;
  const trechos = fraca.match(/[a-z]+|\d+/g) || [];
  if (trechos.join('') !== fraca) return false;
  return trechos.every((trecho) => {
    if (trecho.length < 3) return false;
    const passos = [...trecho].slice(1)
      .map((c, i) => c.charCodeAt(0) - trecho.charCodeAt(i));
    return passos.every((p) => p === 1) || passos.every((p) => p === -1);
  });
}
// Palavra da loja/cidade, sozinha ou com número no fim, é a primeira
// que quem tenta adivinhar testa nesta loja ("muriae123",
// "armazem123", "petshop1", "saarmazempet2026").
const PALAVRAS_LOJA_SENHA = [
  'muriae', 'armazem', 'petshop', 'loja', 'agropecuaria',
  'saarmazempet', 'armazempet', 'pet',
];
function senhaNovaValida(senha, contexto = {}) {
  // Espaço no começo/fim (ou senha só de espaços) é recusado: a pessoa
  // cadastra " senha1 " sem perceber e depois não entra digitando
  // "senha1" — sem recuperação de senha, a conta ficaria trancada.
  if (!ehTexto(senha) || senha.length < 6 || senha.length > LIMITE_SENHA_NOVA
      || senha !== senha.trim() || senha.trim().length < 6) return false;
  const fraca = formaFracaSenha(senha);
  if (/^(123456|1234567|12345678|123456789|1234567890|123123|654321|111111|000000|senha|senha1|senha123|loja123|loja1234|armazem|pet123|qwerty|qwerty123|abc123|admin|admin123)$/.test(fraca)) return false;
  if (ehSequenciaObviaSenha(fraca)) return false;
  if (PALAVRAS_LOJA_SENHA.some((palavra) =>
    new RegExp(`^${palavra}\\d*$`).test(fraca))) return false;
  // Contexto da conta (quando quem chama sabe): o próprio telefone
  // — com DDD, sem DDD ou com o 55 na frente, formatado ou não — e
  // o começo do e-mail (antes do @, ou a primeira parte dele),
  // sozinhos ou com número no fim, também são senha óbvia. Os
  // scripts de terminal passam o mesmo contexto (e-mail da conta
  // e, na troca, o telefone gravado): a regra é uma só.
  const dados = contexto && typeof contexto === 'object' ? contexto : {};
  const digitosTelefone = String(dados.telefone || '').replace(/\D/g, '');
  if (digitosTelefone.length >= 8) {
    const variantes = new Set([digitosTelefone]);
    if ((digitosTelefone.length === 12 || digitosTelefone.length === 13)
        && digitosTelefone.startsWith('55')) {
      variantes.add(digitosTelefone.slice(2));
    }
    for (const variante of [...variantes]) {
      if (variante.length === 10 || variante.length === 11) {
        variantes.add(variante.slice(2)); // sem o DDD
        variantes.add(`55${variante}`); // com o código do país
      }
    }
    if (variantes.has(fraca)) return false;
  }
  const comecoEmail = formaFracaSenha(
    String(dados.email || '').split('@')[0]);
  const primeiraParteEmail = formaFracaSenha(
    String(dados.email || '').split('@')[0].split(/[._-]/)[0]);
  for (const base of new Set([comecoEmail, primeiraParteEmail])) {
    if (base.length >= 3
        && new RegExp(`^${base}\\d*$`).test(fraca)) return false;
  }
  if (/^(.)\1+$/.test(fraca)) return false;
  // Repetição vale para a senha INTEIRA, não só letras/números:
  // "!!!!!!", "......" e emoji repetido também são senha óbvia.
  const caracteres = [...senha.toLowerCase()];
  if (new Set(caracteres).size <= 2) return false;
  if (/^(.{1,3})\1+$/u.test(senha.toLowerCase())) return false;
  if (fraca && /^(.{1,3})\1+$/.test(fraca)) return false;
  return true;
}
const MENSAGEM_SENHA_NOVA = `A senha precisa ter de 6 a ${LIMITE_SENHA_NOVA} caracteres, sem espaço no começo ou no fim e não pode ser uma senha óbvia (ex.: 123456, loja123, seu telefone ou o começo do seu e-mail).`;

// Nome de verdade para a equipe (solicitar acesso, adicionar lojista,
// perfil do lojista e administrador total no terminal): pelo menos
// duas letras — "A", "1", "!!!" e as palavras "null"/"undefined"
// (valor vazio disfarçado de texto) não são nome de ninguém.
function nomeEquipeValido(nome) {
  if (!ehTexto(nome)) return false;
  // Bidi invisível não conta nem esconde letra: sai antes de
  // conferir (o nome gravado também sai sem ele, pelo
  // textoUmaLinha do servidor).
  const limpo = nome
    .replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ').trim();
  if (/^(null|undefined)$/i.test(limpo)) return false;
  const letras = limpo.match(/\p{L}/gu) || [];
  return letras.length >= 2;
}
const MENSAGEM_NOME_EQUIPE = 'Informe o nome de verdade (pelo menos duas letras).';

module.exports = {
  emailValidoEntrada, senhaNovaValida, MENSAGEM_SENHA_NOVA,
  nomeEquipeValido, MENSAGEM_NOME_EQUIPE,
};
