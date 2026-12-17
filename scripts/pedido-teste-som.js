#!/usr/bin/env node
// S/A Armazém Pet — criar um PEDIDO DE TESTE agora para exercitar o
// aviso sonoro de pedido novo do lojista (pop-up + campainha).
// Uso (no terminal, dentro da pasta do projeto):
//   node scripts/pedido-teste-som.js
//   node scripts/pedido-teste-som.js --nome "Junior" --telefone 32991382020
//
// Cria um pedido pendente neste instante, com um item simples do
// catálogo, SEM baixar estoque e sem mexer em nenhum outro pedido.
// Com o painel do lojista aberto, em até 10 segundos ele mostra o
// pop-up apitando; se o painel estiver fechado, o aviso aparece ao
// abrir a área do lojista, igual a um pedido que chegou de
// madrugada. O som começa no primeiro clique na página, porque o
// navegador só libera áudio depois de um toque. Para apagar o teste
// depois, exclua o pedido pelo painel ou rode de novo com --apagar
// (remove só os pedidos de teste do som).
const { db } = require('../src/db');

const MARCA_TESTE = 'Pedido de teste do som — pode apagar';

function arg(nome) {
  const i = process.argv.indexOf(`--${nome}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : null;
}

const nome = arg('nome') || 'Cliente teste do som';
// Padrão é o número do dono da loja: pedido de teste nunca deve
// gerar WhatsApp para outra pessoa.
const telefoneBruto = (arg('telefone') || '32991382020').replace(/\D/g, '');
const apagar = process.argv.includes('--apagar');
// Forma canônica igual à do site: código do país + DDD + número.
const telefone = telefoneBruto.startsWith('55') && telefoneBruto.length >= 12
  ? telefoneBruto
  : `55${telefoneBruto}`;

if (apagar) {
  // Com --telefone, apaga só os testes daquele número; sem ele,
  // apaga todos os pedidos de teste do som. Pedido de verdade nunca
  // tem esta marca nas observações, então nunca é removido aqui.
  const r = arg('telefone')
    ? db.prepare('DELETE FROM pedidos WHERE telefone = ? AND observacoes = ?')
      .run(telefone, MARCA_TESTE)
    : db.prepare('DELETE FROM pedidos WHERE observacoes = ?').run(MARCA_TESTE);
  console.log(`Pedidos de teste do som removidos: ${r.changes}`);
  process.exit(0);
}

// Item real do catálogo, sem variações, para o pedido de teste se
// comportar igual a um pedido comum na tela de Pedidos.
const produto = db.prepare(`
  SELECT p.id, p.nome, p.preco FROM produtos p
  WHERE p.ativo = 1 AND p.preco >= 10
    AND NOT EXISTS (SELECT 1 FROM variantes v WHERE v.produto_id = p.id)
  ORDER BY p.preco ASC LIMIT 1
`).get();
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
     subtotal, taxa_entrega, total, status, itens)
  VALUES (?, ?, 'retirada', 'Muriaé', ?, 'Pix', ?, 0, ?, 'pendente', ?)
`).run(nome, telefone, MARCA_TESTE, produto.preco, produto.preco, itens);

console.log(`Pedido de teste nº ${info.lastInsertRowid} criado agora: ${nome}, item "${produto.nome}".`);
console.log('Com o painel aberto, o pop-up aparece em até 10 segundos; fechado, ele avisa ao abrir a área do lojista. O som começa no primeiro clique na página.');
console.log('Para apagar o teste depois: node scripts/pedido-teste-som.js --apagar');
