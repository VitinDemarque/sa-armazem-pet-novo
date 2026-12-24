#!/usr/bin/env node
// S/A Armazém Pet — atualizar SÓ as fotos dos produtos a partir do seed.
// Uso:
//   node scripts/atualizar-fotos.js [caminho-do-seed]
// Padrão: data/produtos-seed.json (ao lado de data/loja.db).
//
// O que faz: para cada produto do banco cuja foto atual está "sem
// foto" na MESMA definição do servidor (vazia, link inválido, link
// temporário de rede social — Facebook/fbcdn/Instagram/cdninstagram,
// que expira e para de carregar — ou arquivo nosso /uploads/ que
// sumiu do servidor), troca a foto pela que está no seed, se o seed
// tiver uma foto válida para esse produto (foto de rede social ou
// arquivo local sumido no seed também não conta como válida). Também troca http:// por
// https:// quando é exatamente o mesmo endereço da foto do seed
// (foto http pode ser bloqueada pelo navegador quando o site
// hospedado abrir em https). É o jeito seguro de receber as
// fotos novas do catálogo sem mexer em mais nada: preço, estoque,
// ativo/inativo, categoria, descrição, promoções e variações ficam
// exatamente como estão, inclusive edições feitas na área do lojista.
// Produto que já tem foto válida no banco não é tocado.
// Pode rodar mais de uma vez: na segunda, nada muda.
// Respeita DB_PATH do .env como o servidor.
const fs = require('node:fs');
const path = require('node:path');

const seedPath = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(__dirname, '..', 'data', 'produtos-seed.json');

if (!fs.existsSync(seedPath)) {
  console.error(`Seed não encontrado: ${seedPath}`);
  process.exit(1);
}

const produtosSeed = JSON.parse(fs.readFileSync(seedPath, 'utf-8'));
if (!Array.isArray(produtosSeed)) {
  console.error('Seed inválido: esperado um array de produtos.');
  process.exit(1);
}

const { db, DB_PATH } = require('../src/db');
const { caminhoDoProjeto } = require('../src/env');
console.log(`Banco: ${DB_PATH}`);

const PASTA_UPLOADS = caminhoDoProjeto(
  process.env.UPLOADS_DIR, path.join(__dirname, '..', 'uploads'));
// Mesma definição de "sem foto" do servidor (imagemEhSemFoto).
function imagemEhSemFoto(imagem) {
  const valor = String(imagem || '').trim();
  if (!valor) return true;
  if (valor.startsWith('/uploads/')) {
    return !fs.existsSync(path.join(PASTA_UPLOADS, path.basename(valor)));
  }
  let url;
  try { url = new URL(valor); } catch { return true; }
  if (!['http:', 'https:'].includes(url.protocol)) return true;
  const host = url.hostname.toLowerCase();
  return /(^|\.)(facebook\.com|fbcdn\.net|instagram\.com|cdninstagram\.com)$/.test(host)
    || host.includes('fbcdn') || host.includes('cdninstagram');
}
const fotoValida = (url) => typeof url === 'string' && !imagemEhSemFoto(url);

// Foto válida do seed por nome do produto.
const fotoDoSeed = new Map();
for (const p of produtosSeed) {
  if (p && typeof p.nome === 'string' && fotoValida(p.imagem)) {
    fotoDoSeed.set(p.nome, p.imagem.trim());
  }
}

const produtosBanco = db.prepare('SELECT id, nome, imagem FROM produtos').all();
// Sobe a versão junto: o índice de busca do servidor e a trava de
// edição do lojista enxergam a foto nova, sem tela velha por cima.
const atualizar = db.prepare('UPDATE produtos SET imagem = ?, versao = versao + 1 WHERE id = ?');

let atualizados = 0;
let aindaSemFoto = 0;
db.exec('BEGIN');
try {
  for (const p of produtosBanco) {
    const atual = typeof p.imagem === 'string' ? p.imagem.trim() : '';
    const nova = fotoDoSeed.get(p.nome);
    // Mesma foto, só que em https: troca para não ser bloqueada
    // quando o site hospedado abrir em https.
    if (atual.startsWith('http://') && nova === `https://${atual.slice(7)}`) {
      atualizar.run(nova, p.id);
      atualizados++;
      continue;
    }
    if (!imagemEhSemFoto(atual)) continue; // já tem foto válida
    if (nova) {
      atualizar.run(nova, p.id);
      atualizados++;
    } else {
      aindaSemFoto++;
    }
  }
  db.exec('COMMIT');
} catch (e) {
  db.exec('ROLLBACK');
  throw e;
}

console.log(`Fotos atualizadas: ${atualizados}`);
console.log(`Produtos ainda sem foto válida: ${aindaSemFoto}`);
console.log('Nada além das fotos foi alterado (preço, estoque e edições continuam iguais).');
