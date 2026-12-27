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
// O casamento com o seed é o mesmo do importar-produtos.js: primeiro
// o mapa produtos_seed_mapa (produto renomeado no painel continua
// recebendo a foto do seed), depois o nome exato e o nome
// normalizado (sem acento/caixa/espaço repetido). Quem não casa é
// relatado no fim, dos dois lados: foto do seed sem produto no
// banco e produto sem foto sem casamento no seed, com o motivo —
// "0 atualizadas" nunca vem sem explicação.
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

const { db, DB_PATH, chaveNomeSeed } = require('../src/db');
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
// Foto como ela grava: http vira https (http pode ser bloqueado
// pelo navegador com o site hospedado em https).
const paraHttps = (url) => (/^http:\/\//i.test(url)
  ? `https://${url.slice(7)}` : url);
// Por que a foto atual conta como "sem foto", para o relatório
// dizer a causa em vez de só "sem foto".
function motivoSemFoto(imagem) {
  const valor = String(imagem || '').trim();
  if (!valor) return 'sem foto cadastrada';
  if (valor.startsWith('/uploads/')) {
    return `arquivo ${valor} sumiu do disco`;
  }
  let url;
  try { url = new URL(valor); } catch { return 'link de foto inválido'; }
  if (!['http:', 'https:'].includes(url.protocol)) {
    return 'link de foto inválido';
  }
  return 'link temporário de rede social (expira e para de carregar)';
}

// Fotos válidas do seed, por chave de nome normalizada e por nome
// exato. Nome repetido no seed (mesma chave) com fotos diferentes é
// ambíguo: não casa com ninguém e entra no relatório, em vez de uma
// das fotos vencer calada.
const seedComFoto = []; // { nome, chave, imagem }
const seedPorChave = new Map();
const seedPorNomeExato = new Map();
const chavesAmbiguasSeed = new Set();
const chavesSeedSemFotoValida = new Set();
const motivosSeedSemFoto = new Map();
for (const p of produtosSeed) {
  if (!p || typeof p.nome !== 'string' || !p.nome.trim()) continue;
  const nome = p.nome.trim();
  const chave = chaveNomeSeed(nome);
  if (!fotoValida(p.imagem)) {
    chavesSeedSemFotoValida.add(chave);
    if (typeof p.imagem === 'string'
        && p.imagem.trim().startsWith('/uploads/')) {
      motivosSeedSemFoto.set(chave,
        `foto do seed ${p.imagem.trim()} não está no disco`);
    }
    continue;
  }
  const entrada = { nome, chave, imagem: paraHttps(p.imagem.trim()) };
  const existente = seedPorChave.get(chave);
  if (existente) {
    if (existente.imagem !== entrada.imagem) chavesAmbiguasSeed.add(chave);
    continue;
  }
  seedPorChave.set(chave, entrada);
  seedComFoto.push(entrada);
  if (!seedPorNomeExato.has(nome)) seedPorNomeExato.set(nome, entrada);
}
for (const chave of chavesAmbiguasSeed) seedPorChave.delete(chave);

// Mapa do seed (mesmo do importar-produtos.js): liga o item do seed
// ao produto do banco mesmo renomeado; produto_id null = excluído
// no painel, que não volta nem recebe foto.
const mapaPorChave = new Map();
const chavesMapaPorProduto = new Map();
for (const m of db.prepare(
  'SELECT chave, nome_seed, produto_id FROM produtos_seed_mapa').all()) {
  mapaPorChave.set(m.chave, m);
  if (m.produto_id != null) {
    if (!chavesMapaPorProduto.has(m.produto_id)) {
      chavesMapaPorProduto.set(m.produto_id, []);
    }
    chavesMapaPorProduto.get(m.produto_id).push(m.chave);
  }
}

const produtosBanco = db.prepare('SELECT id, nome, imagem FROM produtos').all();
const bancoPorId = new Map(produtosBanco.map((p) => [p.id, p]));
const contarPor = (chaveDe) => {
  const contagem = new Map();
  for (const p of produtosBanco) {
    const chave = chaveDe(p);
    contagem.set(chave, (contagem.get(chave) || 0) + 1);
  }
  return contagem;
};
const bancoPorNomeExato = contarPor((p) => p.nome);
const bancoPorChave = contarPor((p) => chaveNomeSeed(p.nome));

// Casa um produto do banco com a foto do seed: mapa primeiro
// (renomeado), depois nome exato, depois nome normalizado. Nome
// normalizado só casa quando é único dos dois lados; ambíguo é
// relatado, nunca chutado.
function casarFotoSeed(p) {
  const viaMapa = (chavesMapaPorProduto.get(p.id) || [])
    .map((chave) => seedPorChave.get(chave)).filter(Boolean);
  const imagensMapa = [...new Set(viaMapa.map((e) => e.imagem))];
  if (imagensMapa.length === 1) return { entrada: viaMapa[0], via: 'mapa do seed' };
  if (imagensMapa.length > 1) {
    return { motivo: 'mapa do seed aponta para fotos diferentes no seed' };
  }
  if ((chavesMapaPorProduto.get(p.id) || [])
    .some((c) => chavesAmbiguasSeed.has(c))) {
    return { motivo: 'nome repetido no seed com fotos diferentes' };
  }
  const exata = seedPorNomeExato.get(p.nome);
  if (exata && !chavesAmbiguasSeed.has(exata.chave)) {
    if (bancoPorNomeExato.get(p.nome) === 1) {
      return { entrada: exata, via: 'nome exato' };
    }
    return { motivo: 'mais de um produto no banco com esse nome exato' };
  }
  const chave = chaveNomeSeed(p.nome);
  if (chavesAmbiguasSeed.has(chave)) {
    return { motivo: 'nome repetido no seed com fotos diferentes' };
  }
  const normalizada = seedPorChave.get(chave);
  if (normalizada) {
    if (bancoPorChave.get(chave) === 1) {
      return { entrada: normalizada, via: 'nome normalizado' };
    }
    return { motivo: 'mais de um produto no banco com esse nome (só mudando caixa/acento)' };
  }
  if (chavesSeedSemFotoValida.has(chave)
      || (chavesMapaPorProduto.get(p.id) || [])
        .some((c) => chavesSeedSemFotoValida.has(c))) {
    const motivoSeed = motivosSeedSemFoto.get(chave)
      || (chavesMapaPorProduto.get(p.id) || [])
        .map((c) => motivosSeedSemFoto.get(c)).find(Boolean);
    return { motivo: motivoSeed
      || 'produto está no seed, mas sem foto válida lá' };
  }
  return { motivo: 'sem produto correspondente no seed (nem pelo mapa, nem pelo nome)' };
}

// Sobe a versão junto: o índice de busca do servidor e a trava de
// edição do lojista enxergam a foto nova, sem tela velha por cima.
const atualizar = db.prepare('UPDATE produtos SET imagem = ?, versao = versao + 1 WHERE id = ?');

let atualizados = 0;
let httpParaHttps = 0;
const atualizadosPorVia = new Map();
const aindaSemFoto = []; // { nome, motivo }
const externaDiferente = []; // { nome, atual, seed }
const chavesSeedCasadas = new Set();
db.exec('BEGIN');
try {
  for (const p of produtosBanco) {
    const atual = typeof p.imagem === 'string' ? p.imagem.trim() : '';
    const casamento = casarFotoSeed(p);
    const nova = casamento.entrada ? casamento.entrada.imagem : null;
    if (casamento.entrada) chavesSeedCasadas.add(casamento.entrada.chave);
    if (!imagemEhSemFoto(atual)) {
      // Já tem foto válida: http vira https mesmo sem casamento no
      // seed (http pode ser bloqueado com o site em https).
      let atualFinal = atual;
      if (/^http:\/\//i.test(atual)) {
        atualFinal = paraHttps(atual);
        atualizar.run(atualFinal, p.id);
        httpParaHttps++;
      }
      // Foto externa válida no formato, mas DIFERENTE da do seed:
      // este script não confere o link na rede, então ela pode
      // estar quebrada sem o "Sem foto" saber — relata em vez de
      // dizer que está tudo certo, e não troca sem o dono conferir.
      if (nova && nova !== atualFinal
          && /^https?:\/\//i.test(atualFinal)) {
        externaDiferente.push(
          { nome: p.nome, atual: atualFinal, seed: nova });
      }
      continue;
    }
    if (nova) {
      atualizar.run(nova, p.id);
      atualizados++;
      atualizadosPorVia.set(casamento.via,
        (atualizadosPorVia.get(casamento.via) || 0) + 1);
    } else {
      aindaSemFoto.push({ nome: p.nome,
        motivo: `${motivoSemFoto(atual)}; ${casamento.motivo}` });
    }
  }
  db.exec('COMMIT');
} catch (e) {
  db.exec('ROLLBACK');
  throw e;
}

// Foto do seed que não casou com produto nenhum do banco, com o
// motivo: excluído no painel, ambíguo ou nome que não existe lá.
const seedSemCasamento = [];
for (const entrada of seedComFoto) {
  if (chavesSeedCasadas.has(entrada.chave)) continue;
  let motivo;
  if (chavesAmbiguasSeed.has(entrada.chave)) {
    motivo = 'nome repetido no seed com fotos diferentes';
  } else {
    const mapa = mapaPorChave.get(entrada.chave);
    if (mapa && mapa.produto_id == null) {
      motivo = 'produto excluído no painel (não volta)';
    } else if (mapa && !bancoPorId.has(mapa.produto_id)) {
      motivo = 'mapa do seed aponta para produto que não existe mais no banco';
    } else if ((bancoPorChave.get(entrada.chave) || 0) > 1) {
      motivo = 'mais de um produto no banco com esse nome (só mudando caixa/acento)';
    } else {
      motivo = 'nenhum produto no banco com esse nome (nem pelo mapa, nem pelo nome)';
    }
  }
  seedSemCasamento.push({ nome: entrada.nome, motivo });
}

const detalheVia = [...atualizadosPorVia.entries()]
  .map(([via, n]) => `${n} por ${via}`).join(', ');
console.log(`Fotos atualizadas: ${atualizados}${detalheVia ? ` (${detalheVia})` : ''}`);
console.log(`Fotos http trocadas para https: ${httpParaHttps}`);
console.log(`Fotos externas diferentes da do seed (não conferidas na rede — podem estar quebradas; não troquei): ${externaDiferente.length}`);
for (const item of externaDiferente.slice(0, 20)) {
  console.log(`  externa diferente: ${item.nome} — atual: ${item.atual} | seed: ${item.seed}`);
}
if (externaDiferente.length > 20) {
  console.log(`  ... e mais ${externaDiferente.length - 20} fotos externas diferentes da do seed.`);
}
console.log(`Produtos ainda sem foto válida: ${aindaSemFoto.length}`);
for (const item of aindaSemFoto.slice(0, 20)) {
  console.log(`  sem foto: ${item.nome} — ${item.motivo}`);
}
if (aindaSemFoto.length > 20) {
  console.log(`  ... e mais ${aindaSemFoto.length - 20} produtos sem foto válida.`);
}
console.log(`Fotos do seed sem casamento no banco: ${seedSemCasamento.length}`);
for (const item of seedSemCasamento.slice(0, 20)) {
  console.log(`  sem casamento: ${item.nome} — ${item.motivo}`);
}
if (seedSemCasamento.length > 20) {
  console.log(`  ... e mais ${seedSemCasamento.length - 20} fotos do seed sem casamento.`);
}
console.log('Nada além das fotos foi alterado (preço, estoque e edições continuam iguais).');
