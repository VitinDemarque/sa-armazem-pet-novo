#!/usr/bin/env node
// S/A Armazém Pet — criar um PEDIDO DE TESTE antigo para exercitar a
// aba Lembretes (cliente que comprou há 30 dias ou mais e não voltou).
// Uso (no terminal, dentro da pasta do projeto):
//   node scripts/pedido-teste-lembrete.js --telefone 32991382020
//   node scripts/pedido-teste-lembrete.js --telefone 32991382020 --nome "Vitin" --dias 35
//
// Cria um pedido entregue, datado de --dias dias atrás (padrão 35),
// com um item simples do catálogo, SEM baixar estoque e sem mexer em
// nenhum outro pedido. Depois é só abrir Área do lojista > Lembretes:
// o cliente aparece na lista para clicar em "Lembrar no WhatsApp".
// Para apagar o teste depois, exclua o pedido pelo painel ou rode de
// novo com --apagar (remove só os pedidos de teste deste telefone).
const { db, DB_PATH } = require('../src/db');
console.log(`Banco: ${DB_PATH}`);

function arg(nome) {
  const i = process.argv.indexOf(`--${nome}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : null;
}

const telefoneBruto = (arg('telefone') || '').replace(/\D/g, '');
const nome = arg('nome') || 'Vitin';
const dias = Math.max(31, parseInt(arg('dias') || '35', 10) || 35);
const apagar = process.argv.includes('--apagar');

if (!telefoneBruto) {
  console.error('Uso: node scripts/pedido-teste-lembrete.js --telefone 32991382020 [--nome "Vitin"] [--dias 35] [--apagar]');
  process.exit(1);
}
// Forma canônica igual à do site: código do país + DDD + número.
const telefone = telefoneBruto.startsWith('55') && telefoneBruto.length >= 12
  ? telefoneBruto
  : `55${telefoneBruto}`;

if (apagar) {
  const r = db.prepare(
    "DELETE FROM pedidos WHERE telefone = ? AND observacoes = 'Pedido de teste do lembrete'"
  ).run(telefone);
  console.log(`Pedidos de teste removidos: ${r.changes}`);
  process.exit(0);
}

const produto = db.prepare(
  'SELECT id, nome, preco FROM produtos WHERE ativo = 1 AND preco >= 10 ORDER BY preco ASC LIMIT 1'
).get();
if (!produto) {
  console.error('Nenhum produto ativo no catálogo para montar o pedido de teste.');
  process.exit(1);
}

const itens = JSON.stringify([
  { produto_id: produto.id, nome: produto.nome, preco: produto.preco, quantidade: 1 },
]);
const info = db.prepare(`
  INSERT INTO pedidos
    (cliente_nome, telefone, tipo_entrega, cidade, observacoes, pagamento,
     subtotal, taxa_entrega, total, status, itens, criado_em)
  VALUES (?, ?, 'retirada', 'Muriaé', 'Pedido de teste do lembrete', 'Pix',
          ?, 0, ?, 'entregue', ?, datetime('now', 'localtime', ?))
`).run(nome, telefone, produto.preco, produto.preco, itens, `-${dias} days`);

console.log(`Pedido de teste nº ${info.lastInsertRowid} criado: ${nome}, ${telefone}, entregue há ${dias} dias, item "${produto.nome}".`);
console.log('Abra Área do lojista > Lembretes: o cliente já aparece na lista.');
console.log('Para apagar o teste depois: node scripts/pedido-teste-lembrete.js --telefone ' + telefoneBruto + ' --apagar');
