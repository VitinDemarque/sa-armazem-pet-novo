// S/A Armazém Pet — frontend (JS puro, sem build).
// Consome a API do backend (mesma origem). Carrinho fica no navegador
// (localStorage); pedidos, produtos e contas ficam no banco do servidor.
'use strict';

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const fmt = (v) => BRL.format(Number(v) || 0);


// ---------------------------------------------------------------------------
// Campos de dinheiro do lojista: preço SEMPRE com vírgula, ponto nunca
// entra. Digitar ponto vira vírgula na hora ("89.90" aparece "89,90"),
// letra não entra, e só cabem 2 casas depois da vírgula. Embaixo do
// campo aparece a prévia formatada (R$ 1.234,56) para conferir antes
// de salvar. Colar "1.234,56" também funciona: o ponto de milhar some
// do campo e o valor continua o mesmo. O servidor confere de novo.
// ---------------------------------------------------------------------------
function parseDinheiroCliente(texto) {
  const s = String(texto ?? '').trim().replace(/\s/g, '');
  if (!s) return null;
  let t = null;
  if (/^\d+$/.test(s)) t = s;
  else if (/^\d+,\d{1,2}$/.test(s)) t = s.replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) t = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d+\.\d{1,2}$/.test(s)) t = s;
  if (t == null) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

// Texto do campo a partir de um número: 1234.5 -> "1234,50" (sem ponto).
function textoDinheiro(valor) {
  if (valor == null || valor === '') return '';
  const n = Number(valor);
  return Number.isFinite(n) ? n.toFixed(2).replace('.', ',') : '';
}

function limparCampoDinheiro(campo) {
  let v = campo.value.replace(/[^\d.,]/g, '');
  if (/^\d{1,3}(\.\d{3})+(,\d{0,2})?$/.test(v)) v = v.replace(/\./g, '');
  else v = v.replace(/\./g, ',');
  const partes = v.split(',');
  let inteiro = (partes[0] || '').replace(/^0+(?=\d)/, '');
  if (partes.length > 1) {
    if (!inteiro) inteiro = '0';
    v = `${inteiro},${partes.slice(1).join('').slice(0, 2)}`;
  } else {
    v = inteiro;
  }
  if (v !== campo.value) {
    const pos = campo.selectionStart;
    campo.value = v;
    try { campo.setSelectionRange(Math.min(pos, v.length), Math.min(pos, v.length)); } catch (e) { /* sem cursor */ }
  }
  atualizarPreviaDinheiro(campo);
}

function atualizarPreviaDinheiro(campo) {
  const previa = campo.closest('label, .campo-dinheiro-wrap')?.querySelector('.previa-dinheiro')
    || (campo.id ? document.querySelector(`[data-previa-para="${campo.id}"]`) : null);
  if (!previa) return;
  const texto = campo.value.trim();
  if (!texto) { previa.textContent = ''; return; }
  const valor = parseDinheiroCliente(texto);
  previa.textContent = valor == null
    ? 'Confira o valor: use vírgula, ex.: 89,90'
    : `Valor: ${fmt(valor)}`;
}

function atualizarPreviasDinheiro() {
  document.querySelectorAll('.campo-dinheiro').forEach(atualizarPreviaDinheiro);
}

// Preenche um campo de dinheiro a partir de um número e mostra a prévia.
function definirCampoDinheiro(id, valor) {
  const campo = document.getElementById(id);
  if (!campo) return;
  campo.value = textoDinheiro(valor);
  atualizarPreviaDinheiro(campo);
}

// Um ouvinte só para todos os campos de dinheiro, inclusive os que
// nascem depois (linhas de variação e edição em massa da categoria).
document.addEventListener('input', (e) => {
  if (e.target.classList && e.target.classList.contains('campo-dinheiro')) {
    limparCampoDinheiro(e.target);
  }
});

let config = { taxa_entrega: 7, frete_gratis_acima: 100, formas_pagamento: ['Pix'], whatsapp: '5532988532033' };
let categorias = [];
let produtos = [];
let categoriaFiltro = '';
let somenteOfertas = false; // vitrine filtrada: só os produtos em promoção agora
let carrinho = JSON.parse(localStorage.getItem('carrinho') || '[]');

const tokenCliente = () => localStorage.getItem('token_cliente');
const tokenAdmin = () => localStorage.getItem('token_admin');

// ---------------------------------------------------------------------------
// Tema claro/escuro: o script no <head> já aplicou o tema certo antes de
// desenhar a página (escolha salva ou tema do aparelho). Aqui fica só a
// troca pelo botão sol/lua dos cabeçalhos e a preferência salva.
// ---------------------------------------------------------------------------
function temaAtual() {
  return document.documentElement.dataset.tema === 'escuro' ? 'escuro' : 'claro';
}
function sincronizarBotoesTema() {
  const escuro = temaAtual() === 'escuro';
  document.querySelectorAll('.btn-tema').forEach((btn) => {
    btn.setAttribute('aria-pressed', escuro ? 'true' : 'false');
    btn.setAttribute('aria-label', escuro ? 'Usar tema claro' : 'Usar tema escuro');
    btn.title = escuro ? 'Tema claro' : 'Tema escuro';
  });
}
function aplicarTema(tema, salvar) {
  document.documentElement.dataset.tema = tema === 'escuro' ? 'escuro' : 'claro';
  if (salvar) {
    try { localStorage.setItem('tema', document.documentElement.dataset.tema); } catch (e) { /* segue sem salvar */ }
  }
  sincronizarBotoesTema();
}
function alternarTema() {
  aplicarTema(temaAtual() === 'escuro' ? 'claro' : 'escuro', true);
}
sincronizarBotoesTema();
// Sem escolha salva, acompanha o tema do aparelho se ele mudar com a
// página aberta; com escolha salva, a escolha da pessoa manda.
if (window.matchMedia) {
  const consultaTema = window.matchMedia('(prefers-color-scheme: dark)');
  const aoMudarTemaAparelho = (e) => {
    let salvo = null;
    try { salvo = localStorage.getItem('tema'); } catch (err) { /* sem acesso */ }
    if (salvo !== 'claro' && salvo !== 'escuro') aplicarTema(e.matches ? 'escuro' : 'claro', false);
  };
  if (consultaTema.addEventListener) consultaTema.addEventListener('change', aoMudarTemaAparelho);
  else if (consultaTema.addListener) consultaTema.addListener(aoMudarTemaAparelho);
}
// Trocar o tema numa aba vale nas outras abas abertas da loja.
window.addEventListener('storage', (e) => {
  if (e.key === 'tema' && (e.newValue === 'claro' || e.newValue === 'escuro')) aplicarTema(e.newValue, false);
});

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------
function toast(msg, ok = false) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.toggle('ok', !!ok);
  el.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { el.hidden = true; }, 3500);
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

async function api(caminho, { metodo = 'GET', corpo = null, token = null, form = null } = {}) {
  const headers = {};
  if (corpo) headers['Content-Type'] = 'application/json';
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(caminho, {
    method: metodo,
    headers,
    body: form || (corpo ? JSON.stringify(corpo) : null),
  });
  const dados = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(dados.erro || 'Erro ao falar com o servidor.');
  return dados;
}

function mostrar(idLoja, idConta, idAdmin) {
  fecharMenu();
  document.getElementById('view-loja').hidden = !idLoja;
  document.getElementById('view-conta').hidden = !idConta;
  document.getElementById('view-admin').hidden = !idAdmin;
  document.getElementById('view-detalhe').hidden = true;
  // A faixa de frete grátis é um lembrete para o cliente: aparece nas
  // páginas dele (loja, conta, detalhe) e some na área do lojista.
  document.getElementById('topbar').hidden = idAdmin;
  window.scrollTo(0, 0);
}

// ---------------------------------------------------------------------------
// Menu hambúrguer no topo: atalhos de conta e catálogo por categoria.
// ---------------------------------------------------------------------------
function renderMenuCategorias() {
  const el = document.getElementById('menu-categorias');
  if (!el) return;
  const todas = [{ id: '', nome: 'Todas' }, ...categorias];
  el.innerHTML = todas.map((c) => `
    <button type="button" class="menu-item" onclick="menuCategoria('${c.id}')">${esc(c.nome)}</button>`).join('');
}
function abrirMenu() {
  renderMenuCategorias();
  document.getElementById('menu').hidden = false;
  document.getElementById('btn-menu').setAttribute('aria-expanded', 'true');
}
function fecharMenu() {
  document.getElementById('menu').hidden = true;
  document.getElementById('btn-menu').setAttribute('aria-expanded', 'false');
}
function alternarMenu() {
  if (document.getElementById('menu').hidden) abrirMenu();
  else fecharMenu();
}
function menuConta() { fecharMenu(); abrirConta(); }
function menuAdmin() { fecharMenu(); mostrarAdmin(); }
function menuCategoria(id) {
  fecharMenu();
  mostrarLoja();
  filtrarCategoria(id);
  document.getElementById('titulo-produtos').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
// Fecha o menu clicando fora dele (no botão ☰ ou dentro do menu, não).
document.addEventListener('click', (e) => {
  const menu = document.getElementById('menu');
  if (menu.hidden) return;
  if (e.target.closest('#menu') || e.target.closest('#btn-menu')) return;
  fecharMenu();
});
function mostrarLoja() {
  sairModoOfertas();
  document.getElementById('titulo-produtos').textContent = 'Nossos produtos';
  mostrar(true, false, false);
  carregarProdutos();
}

// Preço que vale agora para o produto: o promocional, quando a promoção
// está vigente (o servidor manda o selo `em_promocao`, que já respeita
// o agendamento); fora da janela, o preço normal.
function precoVigente(p) {
  const emPromo = p.em_promocao ?? (p.preco_promocional != null);
  return emPromo ? p.preco_promocional : p.preco;
}

// Preço vigente de uma variação: o preço da variação, com o mesmo
// desconto da promoção do produto quando ela está valendo (a ração de
// 15kg em promoção sai com o mesmo % de desconto da de 1kg).
function precoVarianteVigente(p, v) {
  if (!v) return precoVigente(p);
  const emPromo = p.em_promocao ?? (p.preco_promocional != null);
  if (emPromo && p.preco > 0) {
    return Math.round(v.preco * (p.preco_promocional / p.preco) * 100) / 100;
  }
  return v.preco;
}

// Nome de um item de pedido com a variação escolhida, quando houver
// (ex.: "Ração X — 15kg"). Pedidos antigos não têm variante_rotulo.
function nomeItemPedido(i) {
  return i.variante_rotulo ? `${i.nome} — ${i.variante_rotulo}` : i.nome;
}

// "2026-12-10T09:00" -> "10/12/2026 09:00" (para mostrar o agendamento).
function fmtDataHora(s) {
  if (!s) return '';
  const [data, hora] = String(s).split('T');
  const partes = data.split('-');
  if (partes.length !== 3) return String(s);
  return `${partes[2]}/${partes[1]}/${partes[0]}${hora ? ' ' + hora : ''}`;
}

// ---------------------------------------------------------------------------
// Ofertas relâmpago: o banner "Ver ofertas" mostra só os produtos em
// promoção neste momento; "Voltar" devolve a vitrine normal. Buscar ou
// escolher uma categoria também sai do modo ofertas.
// ---------------------------------------------------------------------------
function mostrarOfertas() {
  somenteOfertas = true;
  categoriaFiltro = '';
  document.getElementById('busca').value = '';
  document.getElementById('titulo-produtos').textContent = 'Produtos em promoção';
  document.getElementById('btn-voltar-ofertas').hidden = false;
  renderCategorias();
  carregarProdutos();
  document.getElementById('titulo-produtos').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function sairModoOfertas() {
  if (!somenteOfertas) return;
  somenteOfertas = false;
  document.getElementById('btn-voltar-ofertas').hidden = true;
}

function voltarOfertas() {
  sairModoOfertas();
  document.getElementById('titulo-produtos').textContent = 'Nossos produtos';
  carregarProdutos();
}
function abrirConta() { mostrar(false, true, false); atualizarConta(); }
async function mostrarAdmin() {
  mostrar(false, false, true);
  if (tokenAdmin()) { await entrarPainelAdmin(); }
}

// ---------------------------------------------------------------------------
// Carga inicial: configurações, categorias e produtos
// ---------------------------------------------------------------------------
async function carregarTudo() {
  try {
    config = await api('/api/config');
    document.getElementById('topbar').textContent =
      `Entrega grátis em Muriaé para compras acima de ${fmt(config.frete_gratis_acima)}`;
    document.getElementById('info-taxa').textContent = fmt(config.taxa_entrega);
    document.getElementById('info-gratis').textContent = fmt(config.frete_gratis_acima);
    document.getElementById('link-whatsapp').href = `https://wa.me/${config.whatsapp}`;
    const sel = document.getElementById('ck-pagamento');
    sel.innerHTML = config.formas_pagamento.map((f) => `<option>${esc(f)}</option>`).join('');
  } catch (e) { console.error(e); }

  categorias = await api('/api/categorias').catch(() => []);
  renderCategorias();
  await carregarProdutos();
  atualizarCarrinho();
  atualizarBotaoConta();
}

let carregandoProdutos = false;
let seqCarregar = 0;

async function carregarProdutos() {
  const busca = document.getElementById('busca').value.trim();
  const params = new URLSearchParams();
  if (busca) params.set('busca', busca);
  if (categoriaFiltro) params.set('categoria', categoriaFiltro);
  // No modo ofertas, o servidor devolve só quem está em promoção agora.
  if (somenteOfertas) params.set('promocao', '1');
  const seq = ++seqCarregar;
  carregandoProdutos = true;
  renderProdutos();
  const lista = await api('/api/produtos?' + params.toString()).catch(() => []);
  if (seq !== seqCarregar) return; // uma busca mais recente já começou
  produtos = lista;
  carregandoProdutos = false;
  renderProdutos();
}

function buscar() { fecharSugestoes(); sairModoOfertas(); carregarProdutos(); }

// ---------------------------------------------------------------------------
// Busca ao vivo: conforme a pessoa digita, uma lista de sugestões abre
// logo abaixo do campo (foto, nome e preço), sem precisar apertar Enter
// nem botão de lupa. Clicar numa sugestão abre o produto; "Ver todos os
// resultados" (ou o Enter) leva para a grade completa de sempre. A busca
// continua sem depender de acento nem da ordem das palavras — quem
// filtra é o servidor, igual à grade.
// ---------------------------------------------------------------------------
const campoBusca = document.getElementById('busca');
const caixaSugestoes = document.getElementById('sugestoes-busca');
let sugestoesAtuais = [];
let sugestaoSelecionada = -1;
let seqSugestoes = 0;
let timerSugestoes = null;

function fecharSugestoes() {
  caixaSugestoes.hidden = true;
  caixaSugestoes.innerHTML = '';
  sugestoesAtuais = [];
  sugestaoSelecionada = -1;
  campoBusca.setAttribute('aria-expanded', 'false');
  campoBusca.removeAttribute('aria-activedescendant');
}

function precoSugestao(p) {
  const promocao = emPromocao(p);
  if ((p.variantes || []).length) {
    const menor = Math.min(...p.variantes.map((v) => precoVarianteVigente(p, v)));
    const menorBase = Math.min(...p.variantes.map((v) => v.preco));
    return `${promocao ? `<span class="preco-antigo">${fmt(menorBase)}</span> ` : ''}<span class="preco${promocao ? ' promo' : ''}"><small class="muted">A partir de </small>${fmt(menor)}</span>`;
  }
  const preco = promocao ? p.preco_promocional : p.preco;
  return `${promocao ? `<span class="preco-antigo">${fmt(p.preco)}</span> ` : ''}<span class="preco${promocao ? ' promo' : ''}">${fmt(preco)}</span>`;
}

function renderSugestoes(termo) {
  if (!sugestoesAtuais.length) {
    caixaSugestoes.innerHTML = `<p class="sugestao-vazia">Nenhum produto encontrado para “${esc(termo)}”.</p>`;
  } else {
    caixaSugestoes.innerHTML = sugestoesAtuais.map((p, i) => `
      <button type="button" class="sugestao${i === sugestaoSelecionada ? ' ativa' : ''}" id="sugestao-${i}"
              role="option" aria-selected="${i === sugestaoSelecionada}" onclick="abrirSugestao(${p.id})">
        ${p.imagem ? `<img class="sugestao-foto" src="${esc(p.imagem)}" alt="" loading="lazy" decoding="async" onerror="this.outerHTML='<span class=&quot;sugestao-foto sem-foto&quot;>Sem foto</span>'">`
                   : '<span class="sugestao-foto sem-foto">Sem foto</span>'}
        <span class="sugestao-info">
          <span class="sugestao-nome">${esc(p.nome)}</span>
          <span class="sugestao-preco">${precoSugestao(p)}</span>
        </span>
      </button>`).join('')
      + '<button type="button" class="sugestao-ver-todos" onclick="buscar()">Ver todos os resultados</button>';
  }
  caixaSugestoes.hidden = false;
  campoBusca.setAttribute('aria-expanded', 'true');
  if (sugestaoSelecionada >= 0) {
    campoBusca.setAttribute('aria-activedescendant', `sugestao-${sugestaoSelecionada}`);
    const ativa = document.getElementById(`sugestao-${sugestaoSelecionada}`);
    if (ativa) ativa.scrollIntoView({ block: 'nearest' });
  } else {
    campoBusca.removeAttribute('aria-activedescendant');
  }
}

async function atualizarSugestoes() {
  const termo = campoBusca.value.trim();
  if (termo.length < 2) { fecharSugestoes(); return; }
  const seq = ++seqSugestoes;
  const lista = await api('/api/produtos?limite=8&busca=' + encodeURIComponent(termo)).catch(() => null);
  // Uma digitação mais nova já começou, ou o texto mudou: descarta.
  if (seq !== seqSugestoes || campoBusca.value.trim() !== termo) return;
  if (lista === null) { fecharSugestoes(); return; }
  sugestoesAtuais = lista;
  sugestaoSelecionada = -1;
  renderSugestoes(termo);
}

function abrirSugestao(id) {
  fecharSugestoes();
  abrirDetalhe(id);
}

campoBusca.addEventListener('input', () => {
  clearTimeout(timerSugestoes);
  if (campoBusca.value.trim().length < 2) { fecharSugestoes(); return; }
  timerSugestoes = setTimeout(atualizarSugestoes, 250);
});
campoBusca.addEventListener('focus', () => {
  if (campoBusca.value.trim().length >= 2 && caixaSugestoes.hidden) atualizarSugestoes();
});
campoBusca.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (caixaSugestoes.hidden || !sugestoesAtuais.length) return;
    e.preventDefault();
    const passo = e.key === 'ArrowDown' ? 1 : -1;
    sugestaoSelecionada = Math.min(sugestoesAtuais.length - 1, Math.max(-1, sugestaoSelecionada + passo));
    renderSugestoes(campoBusca.value.trim());
  } else if (e.key === 'Enter') {
    e.preventDefault();
    if (!caixaSugestoes.hidden && sugestaoSelecionada >= 0 && sugestoesAtuais[sugestaoSelecionada]) {
      abrirSugestao(sugestoesAtuais[sugestaoSelecionada].id);
    } else {
      buscar();
    }
  } else if (e.key === 'Escape') {
    fecharSugestoes();
  }
});
// Tocar/clicar fora do campo e da lista fecha as sugestões.
document.addEventListener('click', (e) => {
  if (caixaSugestoes.hidden) return;
  if (e.target.closest('.header-search')) return;
  fecharSugestoes();
});

function renderCategorias() {
  const el = document.getElementById('categorias');
  const todas = [{ id: '', nome: 'Todas' }, ...categorias];
  el.innerHTML = todas.map((c) => `
    <button type="button" class="categoria ${String(categoriaFiltro) === String(c.id) ? 'selecionada' : ''}"
            onclick="filtrarCategoria('${c.id}')">
      <span class="circulo">${iconeCategoria(c)}</span>
      <span>${esc(c.nome)}</span>
    </button>`).join('');
  renderMenuCategorias();
}

// Ícones das categorias (mesmos do protótipo): SVG de traço simples.
// Por id; o nome normalizado serve de reserva e a pata é o fallback
// (também vale para "Todas" e para categoria nova sem mapeamento).
const ICONES_CATEGORIA = {
  paw: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><g transform="translate(-0.21 -1.28) scale(1.018)"><ellipse cx="12" cy="16.5" rx="4.5" ry="3.5"/><ellipse cx="6.5" cy="11" rx="1.8" ry="2.4" transform="rotate(-15 6.5 11)"/><ellipse cx="12" cy="8.5" rx="1.8" ry="2.4"/><ellipse cx="17.5" cy="11" rx="1.8" ry="2.4" transform="rotate(15 17.5 11)"/></g></svg>',
  dog: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><g transform="translate(-0.97 0.49) scale(1.081)"><path d="M8.5 4.8C7 4.3 5 5.2 4.8 7.2c-.2 2.1.8 4.6 2 5.8"/><path d="M15.5 4.8c1.5-.5 3.5.4 3.7 2.4.2 2.1-.8 4.6-2 5.8"/><path d="M12 6.5c-3 0-5 2.2-5 5s2 5.5 5 5.5 5-2.7 5-5.5-2-5-5-5Z"/><path d="M9.7 11h.01M14.3 11h.01"/><path d="M10.7 14.2c.4.9 2.2.9 2.6 0"/></g></svg>',
  cat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><g transform="translate(-2.77 -1.23) scale(1.231)"><path d="M7 9.5 5.5 4.8c1.8-.3 3.4.6 4.2 2"/><path d="M17 9.5l1.5-4.7c-1.8-.3-3.4.6-4.2 2"/><path d="M12 6.5c-3 0-5 2.2-5 5s2 5.5 5 5.5 5-2.7 5-5.5-2-5-5-5Z"/><path d="M9.7 11h.01M14.3 11h.01"/><path d="M10.7 14.2c.4.9 2.2.9 2.6 0"/></g></svg>',
  toy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><g transform="translate(0.00 0.00) scale(1.000)"><circle cx="12" cy="12" r="8"/><path d="M4.5 9.5c2.5 1.5 5 1.5 7.5 0s5-1.5 7.5 0"/><path d="M4.5 14.5c2.5-1.5 5-1.5 7.5 0s5 1.5 7.5 0"/></g></svg>',
  bird: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><g transform="translate(0.00 1.00) scale(1.000)"><path d="M4 16c2.5-1 3.5-2.5 4-5 .6-3 2.5-5 5.5-5 2 0 3.5 1 4.5 2.5L20 10.5 17.5 11c-.5 2.8-2.5 5-6 5H4Z"/><path d="M9.5 13.5c1-.6 2.5-.6 3.5.5"/><path d="M15.5 8.5h.01"/></g></svg>',
  pill: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><g transform="translate(0.69 0.69) scale(0.943)"><rect x="3.5" y="8.5" width="17" height="7" rx="3.5" transform="rotate(-45 12 12)"/><path d="M9.5 9.5l5 5"/></g></svg>',
  leaf: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><g transform="translate(-1.33 -0.27) scale(1.067)"><path d="M5 19C5 9 12 4 20 4c0 8-5 15-15 15Z"/><path d="M5 19c3-6 7-9 11-11"/></g></svg>',
  bone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><g transform="translate(-0.80 -0.80) scale(1.067)"><path d="M17 10c.7-.7 1.7 0 2.5 0a2.5 2.5 0 1 0 0-5 .5.5 0 0 1-.5-.5 2.5 2.5 0 1 0-5 0c0 .8.7 1.8 0 2.5l-7 7c-.7.7-1.7 0-2.5 0a2.5 2.5 0 0 0 0 5c.3 0 .5.2.5.5a2.5 2.5 0 1 0 5 0c0-.8-.7-1.8 0-2.5Z"/></g></svg>',
  bath: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><g transform="translate(1.33 0.67) scale(0.889)"><path d="M3 12h18v2a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5v-2Z"/><path d="M6 12V6a2 2 0 0 1 4 0"/><path d="M7 19l-1 2M17 19l1 2"/><path d="M15 4.5h.01M18 6.5h.01"/></g></svg>',
  tag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><g transform="translate(2.34 2.34) scale(0.829)"><path d="M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4Z"/><circle cx="7.5" cy="7.5" r="1.3"/></g></svg>',
  box: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><g transform="translate(2.27 2.16) scale(0.811)"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></g></svg>',
};
function iconeCategoria(c) {
  const porId = { 1: 'dog', 2: 'cat', 3: 'toy', 4: 'bird', 5: 'pill', 6: 'leaf', 7: 'bone', 8: 'bath', 9: 'tag', 10: 'box' };
  let chave = porId[c.id];
  if (!chave) {
    const nome = String(c.nome || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (nome.includes('cao') || nome.includes('cachorro')) chave = 'dog';
    else if (nome.includes('gato')) chave = 'cat';
    else if (nome.includes('brinquedo')) chave = 'toy';
    else if (nome.includes('passaro') || nome.includes('ave') || nome.includes('outros animais')) chave = 'bird';
    else if (nome.includes('saude') || nome.includes('veterinaria') || nome.includes('remedio') || nome.includes('medicamento')) chave = 'pill';
    else if (nome.includes('agropecuaria') || nome.includes('jardim') || nome.includes('planta')) chave = 'leaf';
    else if (nome.includes('petisco') || nome.includes('osso')) chave = 'bone';
    else if (nome.includes('higiene') || nome.includes('beleza') || nome.includes('banho')) chave = 'bath';
    else if (nome.includes('acessorio')) chave = 'tag';
    else chave = 'paw';
  }
  return ICONES_CATEGORIA[chave] || ICONES_CATEGORIA.paw;
}

function filtrarCategoria(id) {
  sairModoOfertas();
  categoriaFiltro = id;
  document.getElementById('titulo-produtos').textContent =
    id ? (categorias.find((c) => String(c.id) === String(id))?.nome || 'Produtos') : 'Nossos produtos';
  renderCategorias();
  carregarProdutos();
  document.getElementById('titulo-produtos').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// Carrossel de categorias: setas para passar para o lado e arrastar com o
// dedo ou o mouse. O clique numa categoria continua funcionando: só vira
// arraste quando o dedo/mouse move mais de 6px.
(function ligarCarrosselCategorias() {
  const trilho = document.getElementById('categorias');
  const anterior = document.getElementById('seta-cat-anterior');
  const proxima = document.getElementById('seta-cat-proxima');
  if (!trilho || !anterior || !proxima) return;

  function atualizarSetas() {
    const cabeTudo = trilho.scrollWidth <= trilho.clientWidth + 2;
    anterior.hidden = cabeTudo;
    proxima.hidden = cabeTudo;
    anterior.disabled = trilho.scrollLeft <= 0;
    proxima.disabled = trilho.scrollLeft >= trilho.scrollWidth - trilho.clientWidth - 2;
  }

  anterior.addEventListener('click', () => trilho.scrollBy({ left: -260, behavior: 'smooth' }));
  proxima.addEventListener('click', () => trilho.scrollBy({ left: 260, behavior: 'smooth' }));
  trilho.addEventListener('scroll', atualizarSetas, { passive: true });
  window.addEventListener('resize', atualizarSetas);

  let arrastando = false;
  let moveu = false;
  let inicioX = 0;
  let inicioScroll = 0;
  trilho.addEventListener('pointerdown', (e) => {
    arrastando = true;
    moveu = false;
    inicioX = e.clientX;
    inicioScroll = trilho.scrollLeft;
  });
  trilho.addEventListener('pointermove', (e) => {
    if (!arrastando) return;
    const dx = e.clientX - inicioX;
    if (Math.abs(dx) > 6) moveu = true;
    if (moveu) trilho.scrollLeft = inicioScroll - dx;
  });
  const parar = () => { arrastando = false; };
  trilho.addEventListener('pointerup', parar);
  trilho.addEventListener('pointercancel', parar);
  trilho.addEventListener('click', (e) => {
    if (moveu) { e.stopPropagation(); e.preventDefault(); moveu = false; }
  }, true);

  // As categorias são desenhadas depois (renderCategorias), então as setas
  // são recalculadas sempre que a lista muda.
  new MutationObserver(atualizarSetas).observe(trilho, { childList: true });
  atualizarSetas();
})();

// O selo e o preço riscado só aparecem para quem está em promoção
// agora; fora da janela agendada, vale o preço normal.
function emPromocao(p) { return p.em_promocao ?? (p.preco_promocional != null); }

// Área de ação do cartão: "Ver opções" (com variações), controle
// − quantidade + (já no carrinho, sem variação) ou "Adicionar".
function acaoCard(p) {
  const temVariantes = (p.variantes || []).length > 0;
  if (temVariantes) {
    return `<button class="btn-primary" type="button" onclick="event.stopPropagation(); abrirDetalhe(${p.id})">Ver opções</button>`;
  }
  const item = carrinho.find((i) => i.produto_id === p.id && !i.variante_id);
  if (item) {
    const noLimite = item.quantidade >= p.estoque;
    return `<span class="qtd" onclick="event.stopPropagation()">
      <button type="button" onclick="event.stopPropagation(); alterarQtdCard(${p.id}, -1)" aria-label="Diminuir">−</button>
      <span>${item.quantidade}</span>
      <button type="button" onclick="event.stopPropagation(); alterarQtdCard(${p.id}, 1)" aria-label="Aumentar" ${noLimite ? 'disabled' : ''}>+</button>
    </span>`;
  }
  const esgotado = p.estoque <= 0;
  return `<button class="btn-primary" type="button" onclick="event.stopPropagation(); adicionarAoCarrinho(${p.id})" ${esgotado ? 'disabled' : ''}>${esgotado ? 'Esgotado' : 'Adicionar ao carrinho'}</button>`;
}

function alterarQtdCard(id, delta) {
  alterarQtd(id, delta, null);
  atualizaAcaoCard(id);
}

// Troca só a área de ação do cartão, sem redesenhar a grade inteira.
function atualizaAcaoCard(id) {
  const p = produtos.find((x) => x.id === id);
  const area = document.querySelector(`article[data-produto-id="${id}"] .produto-acao`);
  if (!p || !area) return;
  area.innerHTML = acaoCard(p);
}

function cartaoProduto(p) {
  const promocao = emPromocao(p);
  const temVariantes = (p.variantes || []).length > 0;
  const esgotado = !temVariantes && p.estoque <= 0;
  let precoHtml;
  if (temVariantes) {
    // Como no protótipo: "A partir de" + o menor preço das opções.
    const menor = Math.min(...p.variantes.map((v) => precoVarianteVigente(p, v)));
    const menorBase = Math.min(...p.variantes.map((v) => v.preco));
    precoHtml = `${promocao ? `<span class="preco-antigo">${fmt(menorBase)}</span>` : ''}
      <span class="preco${promocao ? ' promo' : ''}"><small class="muted">A partir de </small>${fmt(menor)}</span>`;
  } else {
    const preco = promocao ? p.preco_promocional : p.preco;
    precoHtml = `${promocao ? `<span class="preco-antigo">${fmt(p.preco)}</span>` : ''}
      <span class="preco${promocao ? ' promo' : ''}">${fmt(preco)}</span>`;
  }
  const desconto = promocao && p.preco > 0 && p.preco_promocional != null
    ? Math.round((1 - p.preco_promocional / p.preco) * 100) : 0;
  return `
  <article class="produto" data-produto-id="${p.id}" onclick="abrirDetalhe(${p.id})">
    ${desconto > 0 ? `<span class="selo-desconto">-${desconto}%</span>` : ''}
    ${esgotado ? `<span class="selo-esgotado">Esgotado</span>` : ''}
    ${p.imagem ? `<img class="foto-produto" data-src="${esc(p.imagem)}" alt="${esc(p.nome)}" loading="lazy" decoding="async">`
               : `<div class="sem-foto">S/A Armazém Pet</div>`}
    <div class="produto-body">
      <h3>${esc(p.nome)}</h3>
      ${p.descricao ? `<p class="desc">${esc(p.descricao)}</p>` : ''}
      ${precoHtml}
      ${promocao && p.promo_fim ? `<small class="promo-ate">Só até ${fmtDataHora(p.promo_fim)}</small>` : ''}
      ${temVariantes ? `<small class="muted">${p.variantes.length} opções: ${esc(p.variantes.map((v) => v.rotulo).join(', '))}</small>` : ''}
      <div class="produto-acao">${acaoCard(p)}</div>
    </div>
  </article>`;
}

// Página inicial no formato do protótipo: "Melhores Promoções", depois
// uma seção por categoria com até 4 produtos e "Ver mais (N produtos)".
function secoesHome() {
  const partes = [];
  const promos = produtos.filter(emPromocao);
  if (promos.length) {
    partes.push(`
    <section class="secao-categoria">
      <h2 class="section-title">Melhores Promoções</h2>
      <div class="produtos">${promos.slice(0, 4).map(cartaoProduto).join('')}</div>
      <button type="button" class="btn-ver-mais" onclick="mostrarOfertas()">Ver mais (${promos.length} produtos)</button>
    </section>`);
  }
  for (const c of categorias) {
    const itens = produtos.filter((p) => String(p.categoria_id) === String(c.id));
    if (!itens.length) continue;
    partes.push(`
    <section class="secao-categoria">
      <h2 class="section-title">${esc(c.nome)}</h2>
      <div class="produtos">${itens.slice(0, 4).map(cartaoProduto).join('')}</div>
      <button type="button" class="btn-ver-mais" onclick="filtrarCategoria('${c.id}')">Ver mais (${itens.length} produtos)</button>
    </section>`);
  }
  const semCategoria = produtos.filter((p) => p.categoria_id == null);
  if (semCategoria.length) {
    partes.push(`
    <section class="secao-categoria">
      <h2 class="section-title">Outros produtos</h2>
      <div class="produtos">${semCategoria.slice(0, 4).map(cartaoProduto).join('')}</div>
    </section>`);
  }
  return partes.join('');
}

function renderProdutos() {
  const el = document.getElementById('produtos');
  const secoes = document.getElementById('secoes-categorias');
  const tituloLinha = document.getElementById('titulo-produtos').closest('.titulo-linha');
  const vazio = document.getElementById('produtos-vazio');
  const busca = document.getElementById('busca').value.trim();
  // Página inicial sem filtro: seções por categoria. Com busca, filtro
  // de categoria ou modo ofertas: a grade única de antes.
  const modoSecoes = !categoriaFiltro && !somenteOfertas && !busca;

  if (carregandoProdutos) {
    tituloLinha.hidden = true;
    el.hidden = false;
    secoes.hidden = true;
    vazio.hidden = true;
    el.innerHTML = '<p class="carregando">Carregando a loja…</p>';
    return;
  }

  vazio.hidden = produtos.length > 0;
  vazio.textContent = somenteOfertas
    ? 'Nenhum produto em promoção agora. Volte em breve — as ofertas relâmpago mudam sempre!'
    : busca
      ? 'Nenhum produto encontrado para a sua busca. Tente outra palavra.'
      : 'Nenhum produto por aqui ainda. Volte em breve — o lojista está cadastrando o catálogo da loja.';

  if (modoSecoes) {
    tituloLinha.hidden = true;
    el.hidden = true;
    secoes.hidden = produtos.length === 0;
    secoes.innerHTML = secoesHome();
  } else {
    tituloLinha.hidden = false;
    el.hidden = false;
    secoes.hidden = true;
    el.innerHTML = produtos.map(cartaoProduto).join('');
  }
  observarFotos();
}

// ---------------------------------------------------------------------------
// Página de detalhes do produto: foto grande, descrição, variações e
// quantidade. O cliente escolhe a variação (1kg / 15kg, 37 / Amarela...)
// e o preço muda na hora. Sem variação, vale o preço do produto.
// ---------------------------------------------------------------------------
let detalheProduto = null;
let detalheVarianteId = null;
let detalheQtd = 1;

async function abrirDetalhe(id) {
  try {
    const p = await api(`/api/produtos/${id}`);
    detalheProduto = p;
    detalheVarianteId = (p.variantes || []).length ? p.variantes[0].id : null;
    detalheQtd = 1;
    renderDetalhe();
    document.getElementById('view-loja').hidden = true;
    document.getElementById('view-conta').hidden = true;
    document.getElementById('view-admin').hidden = true;
    document.getElementById('view-detalhe').hidden = false;
    window.scrollTo(0, 0);
  } catch (e) { toast(e.message); }
}

function fecharDetalhe() {
  document.getElementById('view-detalhe').hidden = true;
  detalheProduto = null;
  mostrarLoja();
}

function escolherVariante(id) {
  detalheVarianteId = id;
  detalheQtd = 1; // cada opção tem o próprio estoque: recomeça a quantidade
  renderDetalhe();
}

// Quanto ainda dá para pôr no carrinho deste produto/opção: o estoque
// menos o que já está no carrinho. Sem o produto na lista atual (ex.:
// carrinho antigo), devolve null e quem chama não trava nada — o
// servidor continua conferindo o estoque na hora do pedido.
function restanteEstoque(produtoId, varianteId = null) {
  const p = produtos.find((x) => x.id === produtoId)
    || (detalheProduto && detalheProduto.id === produtoId ? detalheProduto : null);
  if (!p) return null;
  const v = varianteId ? (p.variantes || []).find((x) => x.id === varianteId) : null;
  if (varianteId && !v) return null;
  const estoque = v ? v.estoque : p.estoque;
  const noCarrinho = carrinho
    .filter((i) => i.produto_id === produtoId && (i.variante_id || null) === (varianteId || null))
    .reduce((soma, i) => soma + i.quantidade, 0);
  return { estoque, noCarrinho, restante: estoque - noCarrinho };
}

function alterarQtdDetalhe(delta) {
  const p = detalheProduto;
  const r = p ? restanteEstoque(p.id, detalheVarianteId) : null;
  const teto = r ? Math.max(1, r.restante) : Infinity;
  detalheQtd = Math.min(teto, Math.max(1, detalheQtd + delta));
  if (delta > 0 && r && detalheQtd >= teto) {
    toast(r.noCarrinho > 0
      ? `Você já tem ${r.noCarrinho} no carrinho e só temos ${r.estoque} em estoque.`
      : `Só temos ${r.estoque} em estoque.`);
  }
  const el = document.getElementById('detalhe-qtd');
  if (el) el.textContent = detalheQtd;
}

function renderDetalhe() {
  const p = detalheProduto;
  if (!p) return;
  const variantes = p.variantes || [];
  const v = variantes.find((x) => x.id === detalheVarianteId) || null;
  const promocao = p.em_promocao ?? (p.preco_promocional != null);
  const preco = precoVarianteVigente(p, v);
  const precoBase = v ? v.preco : p.preco;
  const estoque = v ? v.estoque : p.estoque;
  document.getElementById('detalhe-conteudo').innerHTML = `
    <div class="detalhe">
      ${p.imagem ? `<img class="detalhe-foto" src="${esc(p.imagem)}" alt="${esc(p.nome)}">`
                 : `<div class="detalhe-foto sem-foto">S/A Armazém Pet</div>`}
      <div class="detalhe-info">
        <p class="detalhe-categoria">${esc(p.categoria_nome || 'Produto da loja')}</p>
        <h2>${esc(p.nome)}</h2>
        ${p.descricao ? `<p class="detalhe-rotulo">Sobre este produto</p><p class="detalhe-desc">${esc(p.descricao)}</p>` : ''}
        ${variantes.length ? `
          <p class="detalhe-rotulo">Escolha uma opção:</p>
          <div class="variantes">
            ${variantes.map((x) => `
              <button type="button" class="variante-btn ${x.id === detalheVarianteId ? 'selecionada' : ''}"
                      onclick="escolherVariante(${x.id})">${esc(x.rotulo)}</button>`).join('')}
          </div>` : ''}
        ${promocao ? `<span class="preco-antigo">${fmt(precoBase)}</span>` : ''}
        <span class="preco detalhe-preco${promocao ? ' promo' : ''}">${fmt(preco)}${promocao ? '<span class="etiqueta">PROMOÇÃO</span>' : ''}</span>
        ${promocao && p.promo_fim ? `<p class="muted small">Só até ${fmtDataHora(p.promo_fim)}</p>` : ''}
        <p class="estoque-info ${estoque > 0 ? 'disponivel' : 'esgotado'}">${estoque > 0 ? `Em estoque: ${estoque}` : 'Produto esgotado no momento'}</p>
        <div class="detalhe-compra">
          <span class="qtd">
            <button type="button" onclick="alterarQtdDetalhe(-1)" aria-label="Diminuir">−</button>
            <span id="detalhe-qtd">${detalheQtd}</span>
            <button type="button" onclick="alterarQtdDetalhe(1)" aria-label="Aumentar">+</button>
          </span>
          <button class="btn-primary btn-block" type="button" onclick="adicionarDetalheAoCarrinho()" ${estoque <= 0 ? 'disabled' : ''}>Adicionar ao carrinho</button>
        </div>
        <button class="btn-ghost btn-block" type="button" onclick="fecharDetalhe()">← Voltar à loja</button>
      </div>
    </div>`;
}

function adicionarDetalheAoCarrinho() {
  const p = detalheProduto;
  if (!p) return;
  const v = (p.variantes || []).find((x) => x.id === detalheVarianteId) || null;
  const estoque = v ? v.estoque : p.estoque;
  if (estoque <= 0) { toast('Produto esgotado no momento.'); return; }
  const existente = carrinho.find(
    (i) => i.produto_id === p.id && (i.variante_id || null) === (v ? v.id : null));
  const jaNoCarrinho = existente ? existente.quantidade : 0;
  if (jaNoCarrinho >= estoque) {
    toast(`Você já tem ${jaNoCarrinho} no carrinho e só temos ${estoque} em estoque.`);
    return;
  }
  // Nunca passa do estoque: se pediu mais do que resta, entra só o resto.
  const quantidade = Math.min(detalheQtd, estoque - jaNoCarrinho);
  if (existente) existente.quantidade += quantidade;
  else {
    carrinho.push({
      produto_id: p.id,
      variante_id: v ? v.id : null,
      variante_rotulo: v ? v.rotulo : '',
      nome: p.nome,
      preco: precoVarianteVigente(p, v),
      quantidade,
    });
  }
  salvarCarrinho();
  toast('Produto adicionado ao carrinho.', true);
}

// ---------------------------------------------------------------------------
// Rolagem leve: as fotos da grade só ficam carregadas perto da tela.
// O IntersectionObserver carrega a foto quando ela se aproxima (margem de
// 800px) e descarrega (tira o src, guardando o endereço em data-src) quando
// ela fica longe — ao rolar de volta, carrega de novo. As fotos já visíveis
// ao abrir a página carregam na hora, porque o observer dispara de imediato
// para os elementos dentro da tela. A foto descarregada mantém o mesmo
// espaço na grade (foto quadrada no CSS), então a página não pula ao rolar.
// ---------------------------------------------------------------------------
let observadorFotos = null;

// Fotos que falharam ao carregar nas listas do lojista: id do produto ->
// endereço que quebrou. O filtro "Sem foto" usa esse registro para incluir
// também quem tem link, mas a foto não carrega. Guardar o endereço junto
// faz o produto sair do filtro sozinho quando a foto é trocada por um
// link válido (o endereço novo não é o que quebrou).
const fotosQuebradasAdmin = new Map();

function observarFotos() {
  if (observadorFotos) observadorFotos.disconnect();
  // Vitrine do cliente e listas do lojista (produtos e categorias): todas
  // usam data-src e o mesmo carregamento preguiçoso, para as listas com
  // milhares de produtos não ficarem pesadas.
  const fotos = document.querySelectorAll('#view-loja img[data-src], #lista-produtos-admin img[data-src], #lista-categorias-admin img[data-src]');
  // Foto que não carrega (link quebrado, por exemplo): na lista do lojista
  // vira o bloco "Sem foto" em vez de mostrar o ícone de imagem quebrada, e
  // o produto fica registrado em fotosQuebradasAdmin para entrar no filtro
  // "Sem foto" e na contagem do botão. A vitrine não entra aqui: lá o
  // cartão já tem o próprio "S/A Armazém Pet".
  fotos.forEach((img) => {
    if (img.classList.contains('mini-foto') && !img.dataset.monitorFoto) {
      img.dataset.monitorFoto = '1';
      const id = Number(img.dataset.produtoId);
      img.addEventListener('error', () => {
        if (id) {
          fotosQuebradasAdmin.set(id, String(img.dataset.src || '').trim());
          atualizarBotaoFiltroSemFotoAdmin(window._produtosAdmin || []);
        }
        const aviso = document.createElement('div');
        aviso.className = 'mini-foto sem-foto';
        aviso.textContent = 'Sem foto';
        img.replaceWith(aviso);
      });
      img.addEventListener('load', () => {
        // Se o mesmo endereço voltar a carregar (falha passageira de rede),
        // o produto sai do registro de fotos quebradas.
        if (id && fotosQuebradasAdmin.get(id) === String(img.dataset.src || '').trim()) {
          fotosQuebradasAdmin.delete(id);
          atualizarBotaoFiltroSemFotoAdmin(window._produtosAdmin || []);
        }
      });
    }
  });
  if (!('IntersectionObserver' in window)) {
    // Navegador antigo: carrega tudo de uma vez.
    fotos.forEach((img) => { img.src = img.dataset.src; });
    return;
  }
  observadorFotos = new IntersectionObserver((entradas) => {
    for (const entrada of entradas) {
      const img = entrada.target;
      if (entrada.isIntersecting) {
        if (!img.getAttribute('src')) img.src = img.dataset.src;
      } else if (img.getAttribute('src')) {
        img.removeAttribute('src');
      }
    }
  }, { rootMargin: '800px 0px 800px 0px' });
  fotos.forEach((img) => observadorFotos.observe(img));
}

// ---------------------------------------------------------------------------
// Carrinho
// ---------------------------------------------------------------------------
function salvarCarrinho() {
  localStorage.setItem('carrinho', JSON.stringify(carrinho));
  atualizarCarrinho();
}

function adicionarAoCarrinho(id) {
  const p = produtos.find((x) => x.id === id);
  // Produto com variações: não dá para adicionar sem escolher — abre
  // a página do produto para o cliente escolher a opção.
  if (p && (p.variantes || []).length) { abrirDetalhe(id); return; }
  const item = carrinho.find((i) => i.produto_id === id && !i.variante_id);
  if (item) item.quantidade += 1;
  else carrinho.push({
    produto_id: id, variante_id: null, variante_rotulo: '',
    nome: p ? p.nome : '', preco: p ? precoVigente(p) : 0, quantidade: 1,
  });
  salvarCarrinho();
  toast('Produto adicionado ao carrinho.', true);
  atualizaAcaoCard(id);
}

function alterarQtd(id, delta, varianteId = null) {
  const item = carrinho.find(
    (i) => i.produto_id === id && (i.variante_id || null) === (varianteId || null));
  if (!item) return;
  if (delta > 0) {
    const r = restanteEstoque(id, varianteId);
    if (r && r.restante <= 0) {
      toast(`Só temos ${r.estoque} em estoque.`);
      return;
    }
  }
  item.quantidade += delta;
  if (item.quantidade <= 0) {
    carrinho = carrinho.filter(
      (i) => !(i.produto_id === id && (i.variante_id || null) === (varianteId || null)));
  }
  salvarCarrinho();
  // Sem variação, o cartão da grade também mostra a quantidade.
  if (!varianteId) atualizaAcaoCard(id);
}

// Preço de um item do carrinho: o da variação escolhida (com o desconto
// da promoção do produto, quando vigente); sem variação, o vigente do
// produto. Se o produto não está na lista atual, usa o preço guardado
// quando o item entrou no carrinho.
function precoItemCarrinho(item) {
  const p = produtos.find((x) => x.id === item.produto_id);
  if (!p) return Number(item.preco) || 0;
  const v = item.variante_id ? (p.variantes || []).find((x) => x.id === item.variante_id) : null;
  if (item.variante_id && !v) return Number(item.preco) || 0;
  return precoVarianteVigente(p, v);
}

function subtotalCarrinho() {
  return carrinho.reduce((soma, item) => soma + precoItemCarrinho(item) * item.quantidade, 0);
}

function taxaEntrega(subtotal, tipo = 'entrega') {
  if (tipo === 'retirada') return 0;
  return subtotal >= config.frete_gratis_acima ? 0 : config.taxa_entrega;
}

function atualizarCarrinho() {
  const qtd = carrinho.reduce((s, i) => s + i.quantidade, 0);
  document.getElementById('cart-count').textContent = qtd;

  const subtotal = subtotalCarrinho();
  const falta = Math.max(0, config.frete_gratis_acima - subtotal);
  document.getElementById('frete-msg').textContent = falta > 0
    ? `Faltam ${fmt(falta)} para o frete grátis em Muriaé.`
    : 'Você ganhou frete grátis em Muriaé!';
  document.getElementById('frete-barra').style.width =
    Math.min(100, (subtotal / config.frete_gratis_acima) * 100) + '%';

  const el = document.getElementById('carrinho-itens');
  el.innerHTML = carrinho.length === 0
    ? '<p class="empty empty-compact">Seu carrinho está vazio.<br><span class="small">Escolha um produto na loja para começar o pedido.</span></p>'
    : carrinho.map((item) => {
      const p = produtos.find((x) => x.id === item.produto_id);
      const preco = precoItemCarrinho(item);
      const nome = p ? p.nome : (item.nome || 'Produto');
      const rotulo = item.variante_rotulo ? ` — ${esc(item.variante_rotulo)}` : '';
      const idVar = item.variante_id || null;
      const r = restanteEstoque(item.produto_id, idVar);
      const noLimite = r ? r.restante <= 0 : false;
      return `
      <div class="carrinho-item">
        ${p && p.imagem ? `<img src="${esc(p.imagem)}" alt="" loading="lazy" decoding="async">` : '<span class="carrinho-sem-foto" aria-hidden="true">S/A</span>'}
        <span class="nome">${esc(nome)}${rotulo}<br><small class="muted">${fmt(preco)} cada</small></span>
        <span class="qtd">
          <button type="button" onclick="alterarQtd(${item.produto_id}, -1, ${idVar})" aria-label="Diminuir">−</button>
          ${item.quantidade}
          <button type="button" onclick="alterarQtd(${item.produto_id}, 1, ${idVar})" aria-label="Aumentar" ${noLimite ? 'disabled' : ''}>+</button>
        </span>
        <strong class="carrinho-item-total">${fmt(preco * item.quantidade)}</strong>
      </div>`;
    }).join('');

  // A entrega já aparece com o valor de verdade no carrinho (pedido do
  // Vitin): abaixo do limite mostra a taxa, a partir do limite mostra
  // "Grátis" — mesma regra do checkout. O total já soma a entrega,
  // menos no carrinho vazio, que continua R$ 0,00.
  const entrega = taxaEntrega(subtotal);
  document.getElementById('carrinho-subtotal').textContent = fmt(subtotal);
  const elFrete = document.getElementById('carrinho-frete');
  elFrete.textContent = entrega === 0 ? 'Grátis' : fmt(entrega);
  elFrete.classList.toggle('frete-gratis', entrega === 0);
  document.getElementById('carrinho-total').textContent =
    fmt(carrinho.length === 0 ? 0 : subtotal + entrega);
}

function abrirCarrinho() {
  fecharMenu();
  atualizarCarrinho();
  document.getElementById('carrinho').hidden = false;
  document.getElementById('drawer-backdrop').hidden = false;
}
function fecharCarrinho() {
  document.getElementById('carrinho').hidden = true;
  document.getElementById('drawer-backdrop').hidden = true;
}

// ---------------------------------------------------------------------------
// Checkout
// ---------------------------------------------------------------------------
function abrirCheckout() {
  if (carrinho.length === 0) { toast('Seu carrinho está vazio.'); return; }
  fecharCarrinho();
  const subtotal = subtotalCarrinho();
  const tipo = document.querySelector('input[name="tipo_entrega"]:checked').value;
  const frete = taxaEntrega(subtotal, tipo);
  document.getElementById('ck-subtotal').textContent = fmt(subtotal);
  document.getElementById('ck-frete').textContent = frete === 0 ? 'Grátis' : fmt(frete);
  document.getElementById('ck-total').textContent = fmt(subtotal + frete);
  document.getElementById('checkout-aviso-conta').hidden = !!tokenCliente();
  alternarEndereco();
  document.getElementById('checkout-backdrop').hidden = false;
  // Pré-preenche com os dados da conta, quando logado.
  if (tokenCliente()) {
    api('/api/auth/eu', { token: tokenCliente() }).then((c) => {
      document.getElementById('ck-nome').value = c.nome || '';
      document.getElementById('ck-telefone').value = c.telefone || '';
      document.getElementById('ck-endereco').value = c.endereco || '';
      document.getElementById('ck-numero').value = c.numero || '';
      document.getElementById('ck-bairro').value = c.bairro || '';
    }).catch(() => {});
  }
}
function fecharCheckout() { document.getElementById('checkout-backdrop').hidden = true; }

function alternarEndereco() {
  const tipo = document.querySelector('input[name="tipo_entrega"]:checked').value;
  const campos = document.getElementById('ck-endereco-campos');
  campos.style.display = tipo === 'retirada' ? 'none' : 'block';
  document.getElementById('ck-endereco').required = tipo === 'entrega';
  document.getElementById('ck-bairro').required = tipo === 'entrega';
  const subtotal = subtotalCarrinho();
  const frete = taxaEntrega(subtotal, tipo);
  document.getElementById('ck-frete').textContent = frete === 0 ? 'Grátis' : fmt(frete);
  document.getElementById('ck-total').textContent = fmt(subtotal + frete);
}

async function finalizarPedido(event) {
  event.preventDefault();
  // Trava o botão enquanto o pedido é enviado: sem isso, um clique
  // duplo (ou a internet lenta) criava dois pedidos iguais e baixava
  // o estoque duas vezes.
  const btn = document.getElementById('btn-confirmar-pedido');
  if (btn.disabled) return;
  btn.disabled = true;
  const textoBtn = btn.textContent;
  btn.textContent = 'Enviando pedido…';
  const tipo = document.querySelector('input[name="tipo_entrega"]:checked').value;
  const corpo = {
    cliente_nome: document.getElementById('ck-nome').value.trim(),
    telefone: document.getElementById('ck-telefone').value.trim(),
    tipo_entrega: tipo,
    endereco: document.getElementById('ck-endereco').value.trim(),
    numero: document.getElementById('ck-numero').value.trim(),
    bairro: document.getElementById('ck-bairro').value.trim(),
    cidade: document.getElementById('ck-cidade').value.trim() || 'Muriaé',
    pagamento: document.getElementById('ck-pagamento').value,
    itens: carrinho.map((i) => ({
      produto_id: i.produto_id,
      variante_id: i.variante_id || undefined,
      quantidade: i.quantidade,
    })),
  };
  try {
    const pedido = await api('/api/pedidos', { metodo: 'POST', corpo, token: tokenCliente() });
    carrinho = [];
    salvarCarrinho();
    fecharCheckout();
    mostrarConfirmacao(pedido);
  } catch (e) { toast(e.message); } finally {
    btn.disabled = false;
    btn.textContent = textoBtn;
  }
}

// ---------------------------------------------------------------------------
// Confirmação + WhatsApp
// ---------------------------------------------------------------------------
function mensagemWhatsApp(pedido) {
  const linhas = [
    'Olá! Quero fazer um pedido na S/A Armazém Pet:',
    '',
    `Pedido nº ${pedido.id}`,
    `Nome: ${pedido.cliente_nome}`,
    `Telefone: ${pedido.telefone}`,
  ];
  if (pedido.tipo_entrega === 'retirada') {
    linhas.push('Forma de recebimento: Retirada na loja');
  } else {
    linhas.push('Forma de recebimento: Entrega');
    linhas.push(`Endereço: ${pedido.endereco}, ${pedido.numero} - ${pedido.bairro}, ${pedido.cidade}`);
  }
  linhas.push(`Pagamento: ${pedido.pagamento}`, '', 'Itens:');
  for (const item of pedido.itens) {
    linhas.push(`- ${item.quantidade}x ${nomeItemPedido(item)} — ${fmt(item.preco * item.quantidade)}`);
  }
  linhas.push(
    '',
    `Subtotal: ${fmt(pedido.subtotal)}`,
    `Taxa de entrega: ${pedido.taxa_entrega === 0 ? 'Grátis' : fmt(pedido.taxa_entrega)}`,
    `Total: ${fmt(pedido.total)}`
  );
  return linhas.join('\n');
}

function mostrarConfirmacao(pedido) {
  document.getElementById('conf-numero').textContent = `#${pedido.id}`;
  document.getElementById('conf-resumo').innerHTML = `
    <div class="linha"><span>Subtotal</span><strong>${fmt(pedido.subtotal)}</strong></div>
    <div class="linha"><span>Entrega</span><strong>${pedido.taxa_entrega === 0 ? 'Grátis' : fmt(pedido.taxa_entrega)}</strong></div>
    <div class="linha total"><span>Total</span><strong>${fmt(pedido.total)}</strong></div>
    <div class="linha"><span>Pagamento</span><strong>${esc(pedido.pagamento)}</strong></div>`;
  const url = `https://wa.me/${config.whatsapp}?text=${encodeURIComponent(mensagemWhatsApp(pedido))}`;
  document.getElementById('btn-whatsapp').href = url;
  document.getElementById('confirmacao-backdrop').hidden = false;
}
function fecharConfirmacao() {
  document.getElementById('confirmacao-backdrop').hidden = true;
  mostrarLoja();
  carregarProdutos();
}

// Tecla Esc fecha o painel que estiver na frente: confirmação,
// checkout ou carrinho, nessa ordem.
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!document.getElementById('confirmacao-backdrop').hidden) fecharConfirmacao();
  else if (!document.getElementById('checkout-backdrop').hidden) fecharCheckout();
  else if (!document.getElementById('carrinho').hidden) fecharCarrinho();
  else if (!document.getElementById('menu').hidden) fecharMenu();
});

// ---------------------------------------------------------------------------
// Conta do cliente
// ---------------------------------------------------------------------------
function atualizarBotaoConta() {
  const logado = !!tokenCliente();
  document.getElementById('btn-conta').textContent = logado ? 'Minha conta' : 'Entrar / Criar conta';
}

// Uma opção por vez: a página abre no login; quem não tem conta
// clica na mensagem embaixo e vai para o criar conta (e volta pelo
// mesmo caminho).
function mostrarCadastroCliente() {
  document.getElementById('card-entrar').hidden = true;
  document.getElementById('card-criar-conta').hidden = false;
}

function mostrarLoginCliente() {
  document.getElementById('card-entrar').hidden = false;
  document.getElementById('card-criar-conta').hidden = true;
}

async function atualizarConta() {
  const logado = !!tokenCliente();
  document.getElementById('conta-login').hidden = logado;
  document.getElementById('conta-logada').hidden = !logado;
  if (!logado) { mostrarLoginCliente(); return; }
  try {
    const c = await api('/api/auth/eu', { token: tokenCliente() });
    document.getElementById('conta-nome').textContent = `Olá, ${c.nome}!`;
    document.getElementById('conta-email').textContent = c.email;
    // Perfil pré-preenchido com os dados atuais da conta.
    document.getElementById('perfil-nome').value = c.nome || '';
    document.getElementById('perfil-telefone').value = c.telefone || '';
    document.getElementById('perfil-endereco').value = c.endereco || '';
    document.getElementById('perfil-numero').value = c.numero || '';
    document.getElementById('perfil-bairro').value = c.bairro || '';
    document.getElementById('perfil-cidade').value = c.cidade || '';
    document.getElementById('perfil-email-atual').textContent = c.email;
    const pedidos = await api('/api/pedidos', { token: tokenCliente() });
    document.getElementById('meus-pedidos').innerHTML = pedidos.length === 0
      ? '<p class="empty empty-compact">Você ainda não fez nenhum pedido.<br><span class="small">Quando comprar na loja, o pedido aparece aqui para você acompanhar.</span></p>'
      : pedidos.map((p) => `
        <div class="item-lista">
          <div class="item-info">
            <strong>Pedido #${p.id}</strong> — <span class="status ${esc(p.status)}">${esc(p.status)}</span><br>
            <small class="muted">${esc(p.criado_em)} · ${esc(p.pagamento)} · ${p.tipo_entrega === 'retirada' ? 'Retirada na loja' : 'Entrega'}</small>
            <ul class="pedido-itens">${p.itens.map((i) => `<li>${i.quantidade}x ${esc(nomeItemPedido(i))}</li>`).join('')}</ul>
          </div>
          <strong class="pedido-total">${fmt(p.total)}</strong>
        </div>`).join('');
  } catch (e) {
    localStorage.removeItem('token_cliente');
    atualizarConta();
    toast(e.message);
  }
}

async function loginCliente(event) {
  event.preventDefault();
  try {
    const r = await api('/api/auth/login', { metodo: 'POST', corpo: {
      email: document.getElementById('login-email').value,
      senha: document.getElementById('login-senha').value,
    }});
    localStorage.setItem('token_cliente', r.token);
    toast(`Bem-vindo(a), ${r.cliente.nome}!`);
    atualizarBotaoConta();
    atualizarConta();
  } catch (e) { toast(e.message); }
}

async function registrarCliente(event) {
  event.preventDefault();
  try {
    const r = await api('/api/auth/registro', { metodo: 'POST', corpo: {
      nome: document.getElementById('reg-nome').value,
      email: document.getElementById('reg-email').value,
      telefone: document.getElementById('reg-telefone').value,
      senha: document.getElementById('reg-senha').value,
    }});
    localStorage.setItem('token_cliente', r.token);
    toast('Conta criada com sucesso!');
    atualizarBotaoConta();
    atualizarConta();
  } catch (e) { toast(e.message); }
}

function sairCliente() {
  localStorage.removeItem('token_cliente');
  atualizarBotaoConta();
  atualizarConta();
}

// Perfil do cliente: salvar dados, trocar e-mail e trocar senha.
// Trocar e-mail/senha exige a senha atual (o servidor confere); a
// sessão continua valendo depois da troca.
async function salvarDadosCliente(event) {
  event.preventDefault();
  try {
    const c = await api('/api/auth/perfil', { metodo: 'PUT', corpo: {
      nome: document.getElementById('perfil-nome').value,
      telefone: document.getElementById('perfil-telefone').value,
      endereco: document.getElementById('perfil-endereco').value,
      numero: document.getElementById('perfil-numero').value,
      bairro: document.getElementById('perfil-bairro').value,
      cidade: document.getElementById('perfil-cidade').value,
    }, token: tokenCliente() });
    document.getElementById('conta-nome').textContent = `Olá, ${c.nome}!`;
    toast('Dados salvos!', true);
  } catch (e) { toast(e.message); }
}

async function trocarEmailCliente(event) {
  event.preventDefault();
  try {
    const c = await api('/api/auth/email', { metodo: 'PUT', corpo: {
      novo_email: document.getElementById('perfil-novo-email').value,
      senha_atual: document.getElementById('perfil-email-senha').value,
    }, token: tokenCliente() });
    document.getElementById('conta-email').textContent = c.email;
    document.getElementById('perfil-email-atual').textContent = c.email;
    event.target.reset();
    toast('E-mail trocado! Da próxima vez que entrar, use o e-mail novo.', true);
  } catch (e) { toast(e.message); }
}

async function trocarSenhaCliente(event) {
  event.preventDefault();
  const nova = document.getElementById('perfil-nova-senha').value;
  if (nova !== document.getElementById('perfil-confirmar-senha').value) {
    toast('A nova senha e a confirmação não são iguais.');
    return;
  }
  try {
    const r = await api('/api/auth/senha', { metodo: 'PUT', corpo: {
      senha_atual: document.getElementById('perfil-senha-atual').value,
      nova_senha: nova,
    }, token: tokenCliente() });
    event.target.reset();
    toast(r.mensagem || 'Senha trocada!', true);
  } catch (e) { toast(e.message); }
}

// ---------------------------------------------------------------------------
// Área do lojista
// ---------------------------------------------------------------------------
// Pedido de acesso de lojista: não cria conta nenhuma — só envia o
// pedido para o administrador total aprovar.
async function solicitarAcesso(event) {
  event.preventDefault();
  try {
    await api('/api/admin/solicitar-acesso', { metodo: 'POST', corpo: {
      nome: document.getElementById('sol-nome').value,
      email: document.getElementById('sol-email').value,
      senha: document.getElementById('sol-senha').value,
    }});
    toast('Pedido enviado! O administrador total precisa aprovar seu acesso antes de você entrar.');
    event.target.reset();
  } catch (e) { toast(e.message); }
}

async function loginAdmin(event) {
  event.preventDefault();
  try {
    const r = await api('/api/admin/login', { metodo: 'POST', corpo: {
      email: document.getElementById('admin-email').value,
      senha: document.getElementById('admin-senha').value,
    }});
    localStorage.setItem('token_admin', r.token);
    entrarPainelAdmin();
  } catch (e) { toast(e.message); }
}

function sairAdmin() {
  localStorage.removeItem('token_admin');
  document.getElementById('admin-panel').hidden = true;
  document.getElementById('admin-auth').hidden = false;
  mostrarAdmin();
}

async function entrarPainelAdmin() {
  try {
    const eu = await api('/api/admin/eu', { token: tokenAdmin() });
    window._adminEu = eu;
    document.getElementById('admin-auth').hidden = true;
    document.getElementById('admin-panel').hidden = false;
    document.getElementById('admin-quem').textContent =
      `Olá, ${eu.nome} · ${eu.papel === 'total' ? 'Administrador total' : 'Lojista'}`;
    await abaAdmin('produtos');
    // Contador da aba Lembretes já na entrada do painel, para o
    // lojista ver de cara se tem cliente para lembrar.
    carregarAdminLembretes().catch(() => {});
  } catch (e) {
    localStorage.removeItem('token_admin');
    window._adminEu = null;
    toast(e.message);
    mostrarAdmin();
  }
}

async function abaAdmin(aba) {
  document.querySelectorAll('.tab[data-tab]').forEach((b) =>
    b.classList.toggle('active', b.dataset.tab === aba));
  for (const nome of ['produtos', 'categorias', 'pedidos', 'lembretes', 'config', 'equipe', 'perfil']) {
    document.getElementById(`aba-${nome}`).hidden = nome !== aba;
  }
  if (aba === 'produtos') await carregarAdminProdutos();
  if (aba === 'categorias') await carregarAdminCategorias();
  if (aba === 'pedidos') await carregarAdminPedidos();
  if (aba === 'lembretes') await carregarAdminLembretes();
  if (aba === 'config') await carregarAdminConfig();
  if (aba === 'equipe') await carregarEquipe();
  if (aba === 'perfil') await carregarPerfilAdmin();
}

// Texto do agendamento na lista do lojista: em promoção agora,
// agendada para entrar, ou encerrada.
function textoPromoAdmin(p) {
  if (p.preco_promocional == null) return '';
  if (p.em_promocao) return ' <span class="etiqueta">EM PROMOÇÃO</span>';
  if (p.promo_inicio) {
    return ` <small class="muted">· promoção agendada: ${fmtDataHora(p.promo_inicio)}${p.promo_fim ? ' até ' + fmtDataHora(p.promo_fim) : ''}</small>`;
  }
  if (p.promo_fim) return ` <small class="muted">· promoção encerrada em ${fmtDataHora(p.promo_fim)}</small>`;
  return '';
}

async function carregarAdminProdutos() {
  const [cats, todos] = await Promise.all([
    api('/api/categorias'),
    api('/api/admin/produtos', { token: tokenAdmin() }),
  ]);
  document.getElementById('prod-categoria').innerHTML =
    '<option value="">Sem categoria</option>' +
    cats.map((c) => `<option value="${c.id}">${esc(c.nome)}</option>`).join('');
  document.getElementById('massa-categoria').innerHTML =
    '<option value="">Manter a categoria</option>' +
    cats.map((c) => `<option value="${c.id}">${esc(c.nome)}</option>`).join('');
  // Descarta seleções de produtos que não existem mais.
  selecionadosAdmin = new Set([...selecionadosAdmin].filter((id) => todos.some((p) => p.id === id)));
  window._produtosAdmin = todos;
  const contador = document.getElementById('contador-tab-produtos');
  if (contador) contador.textContent = todos.length ? `(${todos.length})` : '';
  renderAdminProdutos();
}

// Lista do lojista em ordem alfabética (pt-BR, sem diferenciar
// maiúscula/minúscula) com busca por nome e filtro opcional de produtos
// sem foto, sem nova chamada ao servidor. Os dois filtros valem juntos.
// "Sem foto" inclui: quem não tem link de foto, quem está com link
// temporário do Facebook (fbcdn/facebook, já expirado) e quem teve a
// foto quebrada ao carregar na lista (fotosQuebradasAdmin).
let buscaAdmin = '';
let filtroSemFotoAdmin = false;
let selecionadosAdmin = new Set();

function normalizarBusca(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function produtoSemFotoAdmin(p) {
  const imagem = String(p.imagem || '').trim();
  if (!imagem) return true;
  if (/fbcdn|facebook/i.test(imagem)) return true;
  return fotosQuebradasAdmin.get(p.id) === imagem;
}

function atualizarBotaoFiltroSemFotoAdmin(todos) {
  const botao = document.getElementById('btn-filtro-sem-foto');
  if (!botao) return;
  const quantidade = todos.filter(produtoSemFotoAdmin).length;
  botao.textContent = quantidade > 0 ? `Sem foto (${quantidade})` : 'Sem foto';
  botao.classList.toggle('ativo', filtroSemFotoAdmin);
  botao.setAttribute('aria-pressed', String(filtroSemFotoAdmin));
}

function produtosOrdenadosAdmin() {
  return [...(window._produtosAdmin || [])].sort((a, b) =>
    String(a.nome).localeCompare(String(b.nome), 'pt-BR', { sensitivity: 'base' }));
}

function produtosVisiveisAdmin() {
  const termo = normalizarBusca(buscaAdmin.trim());
  return produtosOrdenadosAdmin().filter((p) =>
    (termo === '' || normalizarBusca(p.nome).includes(termo)) &&
    (!filtroSemFotoAdmin || produtoSemFotoAdmin(p)));
}

function renderAdminProdutos() {
  const todos = window._produtosAdmin || [];
  const visiveis = produtosVisiveisAdmin();
  const el = document.getElementById('lista-produtos-admin');
  atualizarBotaoFiltroSemFotoAdmin(todos);
  document.getElementById('contador-admin-produtos').textContent =
    todos.length === 0 ? '' : (visiveis.length === todos.length
      ? `${todos.length} produto(s)`
      : `${visiveis.length} de ${todos.length} produtos`);
  if (todos.length === 0) {
    el.innerHTML = '<p class="empty empty-compact">Nenhum produto cadastrado ainda.<br><span class="small">Use o formulário acima para adicionar o primeiro produto da loja.</span></p>';
  } else if (visiveis.length === 0) {
    const temBusca = buscaAdmin.trim() !== '';
    if (filtroSemFotoAdmin && temBusca) {
      el.innerHTML = `<p class="empty empty-compact">Nenhum produto sem foto com esse nome.<br><span class="small">Confira a escrita ou limpe a busca e o filtro para ver a lista completa.</span></p>
        <button class="btn-ghost btn-limpar-busca" type="button" onclick="limparBuscaEFiltroAdmin()">Limpar busca e filtro</button>`;
    } else if (filtroSemFotoAdmin) {
      el.innerHTML = `<p class="empty empty-compact">Nenhum produto sem foto.<br><span class="small">Todos os produtos da lista já têm foto.</span></p>
        <button class="btn-ghost btn-limpar-busca" type="button" onclick="limparBuscaEFiltroAdmin()">Mostrar todos os produtos</button>`;
    } else {
      el.innerHTML = `<p class="empty empty-compact">Nenhum produto com esse nome.<br><span class="small">Confira a escrita ou limpe a busca para ver a lista completa.</span></p>
        <button class="btn-ghost btn-limpar-busca" type="button" onclick="limparBuscaAdmin()">Limpar busca</button>`;
    }
  } else {
    el.innerHTML = visiveis.map((p) => `
      <div class="item-lista">
        <input type="checkbox" class="selecao-produto" value="${p.id}" ${selecionadosAdmin.has(p.id) ? 'checked' : ''} onchange="atualizarBarraExclusao()" aria-label="Selecionar ${esc(p.nome)}">
        ${p.imagem
          ? `<img class="mini-foto" data-produto-id="${p.id}" data-src="${esc(p.imagem)}" alt="" loading="lazy" decoding="async">`
          : `<div class="mini-foto sem-foto">Sem foto</div>`}
        <div class="item-info">
          <strong>${esc(p.nome)}</strong>
          ${p.em_promocao ? `<span class="preco-antigo">${fmt(p.preco)}</span> ` : ''}
          <strong>${fmt(precoVigente(p))}</strong>${textoPromoAdmin(p)}
          <small class="muted"> · ${esc(p.categoria_nome || 'sem categoria')} · estoque ${p.estoque} · ${p.ativo ? 'ativo' : 'inativo'}${(p.variantes || []).length ? ` · ${p.variantes.length} variação(ões)` : ''}</small>
        </div>
        <div class="acoes">
          <button class="btn-small" type="button" onclick="editarProduto(${p.id})">Editar</button>
          <button class="btn-small perigo" type="button" onclick="excluirProduto(${p.id})">Excluir</button>
        </div>
      </div>`).join('');
  }
  atualizarBarraExclusao();
  // As miniaturas usam o mesmo carregamento preguiçoso da vitrine.
  observarFotos();
}

function filtrarAdminProdutos() {
  buscaAdmin = document.getElementById('busca-admin').value;
  renderAdminProdutos();
}
function alternarFiltroSemFotoAdmin() {
  filtroSemFotoAdmin = !filtroSemFotoAdmin;
  renderAdminProdutos();
}
function limparBuscaAdmin() {
  document.getElementById('busca-admin').value = '';
  buscaAdmin = '';
  renderAdminProdutos();
}
function limparBuscaEFiltroAdmin() {
  document.getElementById('busca-admin').value = '';
  buscaAdmin = '';
  filtroSemFotoAdmin = false;
  renderAdminProdutos();
}

// ---------------------------------------------------------------------------
// Exclusão em massa (área do lojista): marca vários produtos com o
// checkbox e exclui todos de uma vez, com confirmação. A seleção fica
// guardada em `selecionadosAdmin`, então sobrevive à busca e ao redesenho
// da lista; "Selecionar todos" marca só os produtos visíveis no filtro.
function produtosSelecionados() {
  return [...selecionadosAdmin];
}

function atualizarBarraExclusao() {
  // Sincroniza o conjunto com os checkboxes visíveis; os que estão fora
  // do filtro continuam selecionados.
  document.querySelectorAll('.selecao-produto').forEach((c) => {
    const id = Number(c.value);
    if (c.checked) selecionadosAdmin.add(id);
    else selecionadosAdmin.delete(id);
  });
  const visiveis = document.querySelectorAll('.selecao-produto');
  const selecionadosVisiveis = [...visiveis].filter((c) => c.checked).length;
  const totalSelecionados = selecionadosAdmin.size;
  const barra = document.getElementById('barra-exclusao');
  barra.hidden = (window._produtosAdmin || []).length === 0;
  document.getElementById('contador-selecionados').textContent =
    totalSelecionados === 0 ? '' : `${totalSelecionados} selecionado(s)`;
  document.getElementById('btn-excluir-selecionados').disabled = totalSelecionados === 0;
  document.getElementById('btn-excluir-selecionados').textContent =
    totalSelecionados === 0 ? 'Excluir selecionados' : `Excluir selecionados (${totalSelecionados})`;
  document.getElementById('btn-editar-selecionados').disabled = totalSelecionados === 0;
  document.getElementById('btn-editar-selecionados').textContent =
    totalSelecionados === 0 ? 'Editar selecionados' : `Editar selecionados (${totalSelecionados})`;
  const todos = document.getElementById('selecionar-todos');
  todos.checked = visiveis.length > 0 && selecionadosVisiveis === visiveis.length;
  todos.indeterminate = selecionadosVisiveis > 0 && selecionadosVisiveis < visiveis.length;
}

function alternarSelecionarTodos(marcar) {
  document.querySelectorAll('.selecao-produto').forEach((c) => { c.checked = marcar; });
  atualizarBarraExclusao();
}

async function excluirSelecionados() {
  const ids = produtosSelecionados();
  if (ids.length === 0) return;
  const nomes = (window._produtosAdmin || [])
    .filter((p) => ids.includes(p.id)).map((p) => p.nome);
  const amostra = nomes.slice(0, 5).join(', ') + (nomes.length > 5 ? ` e mais ${nomes.length - 5}` : '');
  if (!confirm(`Excluir ${ids.length} produto(s)?\n${amostra}\nEsta ação não pode ser desfeita.`)) return;
  const botao = document.getElementById('btn-excluir-selecionados');
  botao.disabled = true;
  botao.textContent = 'Excluindo...';
  const falhas = [];
  for (const id of ids) {
    try {
      await api(`/api/admin/produtos/${id}`, { metodo: 'DELETE', token: tokenAdmin() });
    } catch (e) { falhas.push(id); }
  }
  const excluidos = ids.length - falhas.length;
  toast(falhas.length === 0
    ? `${excluidos} produto(s) excluído(s).`
    : `${excluidos} excluído(s), ${falhas.length} falharam. Tente de novo os que ficaram.`);
  await carregarAdminProdutos();
  await carregarProdutos();
}

// ---------------------------------------------------------------------------
// Edição em massa (área do lojista): marca vários produtos com o checkbox
// e muda os mesmos campos em todos de uma vez. Cada campo é opcional —
// vazio significa "manter como está". O nome e a descrição não entram,
// porque não fazem sentido iguais para vários produtos. A atualização usa
// o mesmo endpoint de update do formulário, um produto por vez, com o
// mesmo padrão de relatório de falhas da exclusão em massa.
//
// Detalhe importante: o endpoint de update grava TODOS os campos do
// produto (e troca as variações), então o que não vai mudar é enviado
// com o valor atual do produto — senão a descrição seria apagada, o
// estoque zerado e as variações perdidas.
// ---------------------------------------------------------------------------
// Monta o formulário de atualização de um produto preservando todos os
// campos atuais e trocando só os informados em `mudancas`. Campo ausente
// (undefined) fica como está; em `categoriaId`, '' ou null significa
// "Sem categoria". Sem campo de imagem, o servidor mantém a foto atual.
function formAtualizacaoProduto(p, mudancas = {}) {
  const form = new FormData();
  form.append('nome', p.nome);
  form.append('descricao', p.descricao || '');
  form.append('preco', textoDinheiro(mudancas.preco != null ? mudancas.preco : p.preco));
  form.append('preco_promocional', textoDinheiro(p.preco_promocional));
  form.append('promo_inicio', p.promo_inicio || '');
  form.append('promo_fim', p.promo_fim || '');
  form.append('categoria_id', mudancas.categoriaId !== undefined
    ? (mudancas.categoriaId ?? '')
    : (p.categoria_id ?? ''));
  form.append('estoque', mudancas.estoque != null ? String(mudancas.estoque) : String(p.estoque));
  form.append('ativo', mudancas.ativo !== undefined
    ? (mudancas.ativo === true || mudancas.ativo === 1 || mudancas.ativo === '1' ? '1' : '0')
    : (p.ativo ? '1' : '0'));
  form.append('variantes', JSON.stringify(p.variantes || []));
  return form;
}

function abrirEdicaoMassa() {
  const ids = produtosSelecionados();
  if (ids.length === 0) return;
  document.getElementById('edicao-massa-titulo').textContent =
    `Editar ${ids.length} produto(s) selecionado(s)`;
  document.getElementById('edicao-massa').hidden = false;
  document.getElementById('edicao-massa').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function fecharEdicaoMassa() {
  document.getElementById('edicao-massa').hidden = true;
  document.getElementById('massa-categoria').value = '';
  document.getElementById('massa-ativo').value = '';
  document.getElementById('massa-preco').value = '';
  document.getElementById('massa-estoque').value = '';
  atualizarPreviasDinheiro();
}

async function aplicarEdicaoMassa() {
  const ids = produtosSelecionados();
  if (ids.length === 0) return;
  const categoria = document.getElementById('massa-categoria').value;
  const ativo = document.getElementById('massa-ativo').value;
  const precoTexto = document.getElementById('massa-preco').value.trim();
  const estoqueTexto = document.getElementById('massa-estoque').value.trim();
  if (categoria === '' && ativo === '' && precoTexto === '' && estoqueTexto === '') {
    toast('Escolha pelo menos um campo para mudar.');
    return;
  }
  const preco = precoTexto === '' ? null : parseDinheiroCliente(precoTexto);
  const estoque = estoqueTexto === '' ? null : Math.floor(Number(estoqueTexto));
  if ((preco != null && (Number.isNaN(preco) || preco < 0)) ||
      (estoque != null && (Number.isNaN(estoque) || estoque < 0))) {
    toast('Preço e estoque precisam ser números iguais ou maiores que zero.');
    return;
  }
  const mudancas = [];
  if (categoria !== '') {
    const nomeCat = document.getElementById('massa-categoria').selectedOptions[0]?.textContent || '';
    mudancas.push(`Categoria: ${nomeCat}`);
  }
  if (preco != null) mudancas.push(`Preço: ${fmt(preco)}`);
  if (estoque != null) mudancas.push(`Estoque: ${estoque}`);
  if (ativo !== '') mudancas.push(ativo === '1' ? 'Ativo: sim' : 'Ativo: não');
  if (!confirm(`Aplicar a ${ids.length} produto(s)?\n${mudancas.join('\n')}\nOs campos em branco ficam como estão.`)) return;
  const botao = document.getElementById('btn-aplicar-massa');
  botao.disabled = true;
  botao.textContent = 'Aplicando...';
  const falhas = [];
  for (const id of ids) {
    const p = (window._produtosAdmin || []).find((x) => x.id === id);
    if (!p) { falhas.push(id); continue; }
    const form = formAtualizacaoProduto(p, {
      categoriaId: categoria !== '' ? categoria : undefined,
      preco,
      estoque,
      ativo: ativo !== '' ? ativo === '1' : undefined,
    });
    try {
      await api(`/api/admin/produtos/${id}`, { metodo: 'PUT', form, token: tokenAdmin() });
    } catch (e) { falhas.push(id); }
  }
  const alterados = ids.length - falhas.length;
  toast(falhas.length === 0
    ? `${alterados} produto(s) atualizado(s).`
    : `${alterados} atualizado(s), ${falhas.length} falharam. Tente de novo os que ficaram.`);
  fecharEdicaoMassa();
  selecionadosAdmin.clear();
  botao.disabled = false;
  botao.textContent = 'Aplicar aos produtos';
  await carregarAdminProdutos();
  await carregarProdutos();
}

function limparFormProduto() {
  document.getElementById('form-produto').reset();
  document.getElementById('prod-id').value = '';
  document.getElementById('prod-ativo').checked = true;
  document.getElementById('form-produto-titulo').textContent = 'Adicionar produto';
  document.getElementById('prod-imagem-atual').textContent = '';
  renderEditorVariantes([]);
  atualizarPreviasDinheiro();
}

// ---------------------------------------------------------------------------
// Editor de variações do produto (área do lojista): linhas com rótulo,
// preço e estoque. O lojista adiciona e remove linhas à vontade; ao
// salvar, as linhas viram o array `variantes` do produto.
// ---------------------------------------------------------------------------
function renderEditorVariantes(lista) {
  const el = document.getElementById('variantes-editor');
  el.innerHTML = (lista || []).map((v) => linhaVariante(v)).join('');
  atualizarPreviasDinheiro();
}

function linhaVariante(v = {}) {
  return `
  <div class="variante-linha" data-variante-id="${v.id ?? ''}">
    <input type="text" placeholder="Rótulo (ex.: 1kg)" value="${esc(v.rotulo ?? '')}">
    <span class="campo-dinheiro-wrap"><input type="text" inputmode="decimal" autocomplete="off" class="campo-dinheiro" placeholder="Preço (R$, com vírgula)" value="${textoDinheiro(v.preco)}"><small class="previa-dinheiro"></small></span>
    <input type="number" min="0" placeholder="Estoque" value="${v.estoque ?? ''}">
    <button type="button" class="btn-small perigo" onclick="this.closest('.variante-linha').remove()">Remover</button>
  </div>`;
}

function adicionarLinhaVariante() {
  document.getElementById('variantes-editor')
    .insertAdjacentHTML('beforeend', linhaVariante());
}

function lerVariantesForm() {
  return [...document.querySelectorAll('#variantes-editor .variante-linha')]
    .map((linha) => {
      const [rotulo, preco, estoque] = linha.querySelectorAll('input');
      return {
        id: linha.dataset.varianteId ? Number(linha.dataset.varianteId) : null,
        rotulo: rotulo.value.trim(),
        preco: preco.value === '' ? null : parseDinheiroCliente(preco.value),
        estoque: estoque.value === '' ? 0 : Number(estoque.value),
      };
    })
    .filter((v) => v.rotulo !== '' || v.preco != null);
}

function editarProduto(id) {
  const p = (window._produtosAdmin || []).find((x) => x.id === id);
  if (!p) return;
  document.getElementById('prod-id').value = p.id;
  document.getElementById('prod-nome').value = p.nome;
  document.getElementById('prod-descricao').value = p.descricao || '';
  definirCampoDinheiro('prod-preco', p.preco);
  definirCampoDinheiro('prod-promo', p.preco_promocional);
  document.getElementById('prod-promo-inicio').value = p.promo_inicio || '';
  document.getElementById('prod-promo-fim').value = p.promo_fim || '';
  document.getElementById('prod-categoria').value = p.categoria_id ?? '';
  document.getElementById('prod-estoque').value = p.estoque;
  document.getElementById('prod-ativo').checked = !!p.ativo;
  document.getElementById('prod-imagem-atual').innerHTML = p.imagem
    ? `<img class="mini-foto" src="${esc(p.imagem)}" alt="Foto atual do produto"> Foto atual — envie outra foto para trocar.`
    : 'Sem foto. Envie uma para trocar.';
  renderEditorVariantes(p.variantes || []);
  document.getElementById('form-produto-titulo').textContent = `Editar produto #${p.id}`;
  window.scrollTo(0, 0);
}

async function salvarProduto(event) {
  event.preventDefault();
  const id = document.getElementById('prod-id').value;
  const form = new FormData();
  form.append('nome', document.getElementById('prod-nome').value);
  form.append('descricao', document.getElementById('prod-descricao').value);
  form.append('preco', document.getElementById('prod-preco').value);
  form.append('preco_promocional', document.getElementById('prod-promo').value);
  form.append('promo_inicio', document.getElementById('prod-promo-inicio').value);
  form.append('promo_fim', document.getElementById('prod-promo-fim').value);
  form.append('categoria_id', document.getElementById('prod-categoria').value);
  form.append('estoque', document.getElementById('prod-estoque').value);
  form.append('ativo', document.getElementById('prod-ativo').checked ? '1' : '0');
  form.append('variantes', JSON.stringify(lerVariantesForm()));
  const arquivo = document.getElementById('prod-imagem').files[0];
  if (arquivo) form.append('imagem', await reduzirFoto(arquivo));
  try {
    await api(id ? `/api/admin/produtos/${id}` : '/api/admin/produtos',
      { metodo: id ? 'PUT' : 'POST', form, token: tokenAdmin() });
    toast('Produto salvo!');
    limparFormProduto();
    await carregarAdminProdutos();
    await carregarProdutos();
  } catch (e) { toast(e.message); }
}

// Deixa a foto mais leve antes de enviar: reduz para no máximo 1200px de
// largura e salva como JPEG com qualidade 0.8, para a foto ocupar menos
// espaço no servidor e carregar mais rápido. Se o navegador não conseguir
// reduzir (ou a foto já for pequena), envia o arquivo original — o envio
// nunca falha por causa disso. GIF animado perde a animação ao ser reduzido.
async function reduzirFoto(arquivo) {
  if (!arquivo || !arquivo.type.startsWith('image/')) return arquivo;
  try {
    if (!('createImageBitmap' in window)) return arquivo;
    const bitmap = await createImageBitmap(arquivo);
    const maiorLado = Math.max(bitmap.width, bitmap.height);
    const escala = Math.min(1, 1200 / maiorLado);
    if (escala === 1 && arquivo.type === 'image/jpeg') { bitmap.close(); return arquivo; }
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * escala));
    canvas.height = Math.max(1, Math.round(bitmap.height * escala));
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.8));
    if (!blob) return arquivo;
    return new File([blob], arquivo.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
  } catch {
    return arquivo;
  }
}

async function excluirProduto(id) {
  if (!confirm('Excluir este produto?')) return;
  try {
    await api(`/api/admin/produtos/${id}`, { metodo: 'DELETE', token: tokenAdmin() });
    toast('Produto excluído.');
    await carregarAdminProdutos();
    await carregarProdutos();
  } catch (e) { toast(e.message); }
}

// ---------------------------------------------------------------------------
// Categorias em sanfona (área do lojista): a setinha de cada categoria
// abre os produtos dela ali mesmo, em ordem alfabética e com o mesmo
// visual da aba Produtos. Dá para trocar a categoria de um produto no
// seletor da própria linha e editar vários de uma vez dentro da categoria
// aberta, reaproveitando o mesmo PUT cuidadoso da edição em massa.
// Só uma categoria fica aberta por vez, para a página não ficar pesada.
// ---------------------------------------------------------------------------
let categoriasAdmin = [];
let categoriaAbertaAdmin = null; // id da categoria (texto) ou 'sem'
let selecionadosCategoriaAdmin = new Set();
let edicaoMassaCategoriaAberta = false;
let camposMassaCategoriaAdmin = { categoria: '', ativo: '', preco: '', estoque: '' };

function chaveCategoriaDoProduto(p) {
  return categoriasAdmin.some((c) => String(c.id) === String(p.categoria_id))
    ? String(p.categoria_id)
    : 'sem';
}

function produtosPorCategoriaAdmin() {
  const grupos = new Map();
  for (const p of produtosOrdenadosAdmin()) {
    const chave = chaveCategoriaDoProduto(p);
    if (!grupos.has(chave)) grupos.set(chave, []);
    grupos.get(chave).push(p);
  }
  return grupos;
}

function opcoesCategoriaDoProduto(p) {
  const atual = chaveCategoriaDoProduto(p) === 'sem' ? '' : String(p.categoria_id);
  return `<option value="" ${atual === '' ? 'selected' : ''}>Sem categoria</option>` +
    categoriasAdmin.map((c) =>
      `<option value="${c.id}" ${atual === String(c.id) ? 'selected' : ''}>${esc(c.nome)}</option>`).join('');
}

function linhaProdutoCategoriaAdmin(p) {
  return `
    <div class="item-lista produto-categoria-admin">
      <input type="checkbox" class="selecao-produto-categoria" value="${p.id}" ${selecionadosCategoriaAdmin.has(p.id) ? 'checked' : ''} onchange="atualizarBarraCategoriaAdmin()" aria-label="Selecionar ${esc(p.nome)}">
      ${p.imagem
        ? `<img class="mini-foto" data-produto-id="${p.id}" data-src="${esc(p.imagem)}" alt="" loading="lazy" decoding="async">`
        : `<div class="mini-foto sem-foto">Sem foto</div>`}
      <div class="item-info">
        <strong>${esc(p.nome)}</strong>
        ${p.em_promocao ? `<span class="preco-antigo">${fmt(p.preco)}</span> ` : ''}
        <strong>${fmt(precoVigente(p))}</strong>${textoPromoAdmin(p)}
        <small class="muted"> · estoque ${p.estoque} · ${p.ativo ? 'ativo' : 'inativo'}${(p.variantes || []).length ? ` · ${p.variantes.length} variação(ões)` : ''}</small>
      </div>
      <label class="produto-categoria">Categoria
        <select onchange="alterarCategoriaProdutoAdmin(${p.id}, this)" aria-label="Categoria de ${esc(p.nome)}">${opcoesCategoriaDoProduto(p)}</select>
      </label>
      <div class="acoes">
        <button class="btn-small" type="button" onclick="editarProdutoDaCategoriaAdmin(${p.id})">Editar</button>
        <button class="btn-small perigo" type="button" onclick="excluirProdutoDaCategoriaAdmin(${p.id})">Excluir</button>
      </div>
    </div>`;
}

function guardarCampoMassaCategoriaAdmin(campo, valor) {
  camposMassaCategoriaAdmin[campo] = valor;
}

function painelEdicaoMassaCategoriaAdmin() {
  const campos = camposMassaCategoriaAdmin;
  const opcoesCategoria = `
    <option value="" ${campos.categoria === '' ? 'selected' : ''}>Manter a categoria</option>
    <option value="__sem__" ${campos.categoria === '__sem__' ? 'selected' : ''}>Sem categoria</option>` +
    categoriasAdmin.map((c) =>
      `<option value="${c.id}" ${campos.categoria === String(c.id) ? 'selected' : ''}>${esc(c.nome)}</option>`).join('');
  return `
    <div class="card edicao-massa-categoria" id="edicao-massa-categoria" ${edicaoMassaCategoriaAberta ? '' : 'hidden'}>
      <h3 id="edicao-massa-categoria-titulo">Editar produtos selecionados</h3>
      <p class="muted small">Só os campos preenchidos mudam nos produtos selecionados. Os em branco ficam como estão. O nome e a descrição não mudam na edição em massa.</p>
      <div class="grid-2">
        <label>Categoria <select id="cat-massa-categoria" onchange="guardarCampoMassaCategoriaAdmin('categoria', this.value)">${opcoesCategoria}</select></label>
        <label>Produto ativo <select id="cat-massa-ativo" onchange="guardarCampoMassaCategoriaAdmin('ativo', this.value)">
          <option value="" ${campos.ativo === '' ? 'selected' : ''}>Manter como está</option>
          <option value="1" ${campos.ativo === '1' ? 'selected' : ''}>Ativo</option>
          <option value="0" ${campos.ativo === '0' ? 'selected' : ''}>Inativo</option>
        </select></label>
      </div>
      <div class="grid-2">
        <label>Preço (R$, com vírgula) <input type="text" inputmode="decimal" autocomplete="off" class="campo-dinheiro" id="cat-massa-preco" placeholder="Manter o preço" value="${esc(campos.preco)}" oninput="limparCampoDinheiro(this); guardarCampoMassaCategoriaAdmin('preco', this.value)"><small class="previa-dinheiro" data-previa-para="cat-massa-preco"></small></label>
        <label>Estoque <input type="number" id="cat-massa-estoque" min="0" step="1" placeholder="Manter o estoque" value="${esc(campos.estoque)}" oninput="guardarCampoMassaCategoriaAdmin('estoque', this.value)"></label>
      </div>
      <div class="form-actions">
        <button class="btn-primary" type="button" id="btn-aplicar-massa-categoria" onclick="aplicarEdicaoMassaCategoriaAdmin()">Aplicar aos produtos</button>
        <button class="btn-ghost" type="button" onclick="fecharEdicaoMassaCategoriaAdmin()">Cancelar</button>
      </div>
    </div>`;
}

function conteudoCategoriaAdmin(produtos) {
  if (produtos.length === 0) {
    return '<p class="empty empty-compact categoria-admin-vazia">Nenhum produto nesta categoria.<br><span class="small">Mova um produto para cá pelo seletor de categoria dele.</span></p>';
  }
  return `
    <div class="barra-exclusao barra-categoria-admin">
      <label class="check"><input type="checkbox" id="selecionar-todos-categoria" onchange="alternarSelecionarTodosCategoriaAdmin(this.checked)"> Selecionar todos</label>
      <span id="contador-selecionados-categoria" class="muted"></span>
      <button class="btn-small" type="button" id="btn-editar-selecionados-categoria" onclick="abrirEdicaoMassaCategoriaAdmin()" disabled>Editar selecionados</button>
    </div>
    ${painelEdicaoMassaCategoriaAdmin()}
    ${produtos.map((p) => linhaProdutoCategoriaAdmin(p)).join('')}`;
}

function blocoCategoriaAdmin({ chave, categoria, nome, produtos }) {
  const aberta = categoriaAbertaAdmin === chave;
  const acoes = categoria
    ? `<button class="btn-small" type="button" onclick="renomearCategoria(${categoria.id}, '${esc(categoria.nome)}')">Renomear</button>
       <button class="btn-small perigo" type="button" onclick="excluirCategoria(${categoria.id})">Excluir</button>`
    : '<small class="muted">Produtos ainda sem categoria</small>';
  return `
    <section class="categoria-admin ${aberta ? 'aberta' : ''}">
      <div class="item-lista categoria-admin-cabecalho">
        <button type="button" class="categoria-admin-toggle" onclick="alternarCategoriaAdmin('${chave}')" aria-expanded="${aberta}" aria-controls="produtos-categoria-admin-${chave}">
          <span class="cat-icone">${iconeCategoria(categoria || { id: null, nome })}</span>
          <span class="categoria-admin-nome"><strong>${esc(nome)}</strong> <span class="cat-contagem">(${produtos.length})</span></span>
          <span class="cat-seta" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></span>
        </button>
        <div class="acoes">${acoes}</div>
      </div>
      <div id="produtos-categoria-admin-${chave}" class="categoria-admin-corpo" ${aberta ? '' : 'hidden'}>
        ${aberta ? conteudoCategoriaAdmin(produtos) : ''}
      </div>
    </section>`;
}

function renderAdminCategorias() {
  const grupos = produtosPorCategoriaAdmin();
  const semCategoria = grupos.get('sem') || [];
  if (categoriaAbertaAdmin === 'sem' && semCategoria.length === 0) categoriaAbertaAdmin = null;
  if (categoriaAbertaAdmin && categoriaAbertaAdmin !== 'sem' &&
      !categoriasAdmin.some((c) => String(c.id) === categoriaAbertaAdmin)) {
    categoriaAbertaAdmin = null;
  }
  const produtosAbertos = categoriaAbertaAdmin ? (grupos.get(categoriaAbertaAdmin) || []) : [];
  const idsAbertos = new Set(produtosAbertos.map((p) => p.id));
  selecionadosCategoriaAdmin = new Set(
    [...selecionadosCategoriaAdmin].filter((id) => idsAbertos.has(id)));

  const blocos = categoriasAdmin.map((c) => blocoCategoriaAdmin({
    chave: String(c.id),
    categoria: c,
    nome: c.nome,
    produtos: grupos.get(String(c.id)) || [],
  }));
  if (semCategoria.length > 0) {
    blocos.push(blocoCategoriaAdmin({
      chave: 'sem', categoria: null, nome: 'Sem categoria', produtos: semCategoria,
    }));
  }
  document.getElementById('lista-categorias-admin').innerHTML = blocos.length
    ? blocos.join('')
    : '<p class="empty empty-compact">Nenhuma categoria cadastrada ainda.<br><span class="small">Crie a primeira categoria no formulário acima.</span></p>';
  const contador = document.getElementById('contador-tab-categorias');
  if (contador) contador.textContent = categoriasAdmin.length ? `(${categoriasAdmin.length})` : '';
  atualizarBarraCategoriaAdmin();
  atualizarPreviasDinheiro();
  observarFotos();
}

async function carregarAdminCategorias() {
  const [cats, todos] = await Promise.all([
    api('/api/categorias'),
    api('/api/admin/produtos', { token: tokenAdmin() }),
  ]);
  categoriasAdmin = cats;
  window._produtosAdmin = todos;
  renderAdminCategorias();
}

function alternarCategoriaAdmin(chave) {
  categoriaAbertaAdmin = categoriaAbertaAdmin === chave ? null : chave;
  selecionadosCategoriaAdmin.clear();
  fecharEdicaoMassaCategoriaAdmin();
  renderAdminCategorias();
}

function atualizarBarraCategoriaAdmin() {
  document.querySelectorAll('.selecao-produto-categoria').forEach((c) => {
    const id = Number(c.value);
    if (c.checked) selecionadosCategoriaAdmin.add(id);
    else selecionadosCategoriaAdmin.delete(id);
  });
  const contador = document.getElementById('contador-selecionados-categoria');
  if (!contador) return;
  const visiveis = [...document.querySelectorAll('.selecao-produto-categoria')];
  const selecionadosVisiveis = visiveis.filter((c) => c.checked).length;
  const totalSelecionados = selecionadosCategoriaAdmin.size;
  contador.textContent = totalSelecionados === 0 ? '' : `${totalSelecionados} selecionado(s)`;
  const botaoEditar = document.getElementById('btn-editar-selecionados-categoria');
  botaoEditar.disabled = totalSelecionados === 0;
  botaoEditar.textContent = totalSelecionados === 0
    ? 'Editar selecionados'
    : `Editar selecionados (${totalSelecionados})`;
  const todos = document.getElementById('selecionar-todos-categoria');
  todos.checked = visiveis.length > 0 && selecionadosVisiveis === visiveis.length;
  todos.indeterminate = selecionadosVisiveis > 0 && selecionadosVisiveis < visiveis.length;
  const titulo = document.getElementById('edicao-massa-categoria-titulo');
  if (titulo) titulo.textContent = `Editar ${totalSelecionados} produto(s) selecionado(s)`;
  const aplicar = document.getElementById('btn-aplicar-massa-categoria');
  if (aplicar) aplicar.disabled = totalSelecionados === 0;
}

function alternarSelecionarTodosCategoriaAdmin(marcar) {
  document.querySelectorAll('.selecao-produto-categoria').forEach((c) => { c.checked = marcar; });
  atualizarBarraCategoriaAdmin();
}

function abrirEdicaoMassaCategoriaAdmin() {
  if (selecionadosCategoriaAdmin.size === 0) return;
  edicaoMassaCategoriaAberta = true;
  const painel = document.getElementById('edicao-massa-categoria');
  painel.hidden = false;
  atualizarBarraCategoriaAdmin();
  painel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function fecharEdicaoMassaCategoriaAdmin() {
  edicaoMassaCategoriaAberta = false;
  camposMassaCategoriaAdmin = { categoria: '', ativo: '', preco: '', estoque: '' };
  const painel = document.getElementById('edicao-massa-categoria');
  if (!painel) return;
  painel.hidden = true;
  document.getElementById('cat-massa-categoria').value = '';
  document.getElementById('cat-massa-ativo').value = '';
  document.getElementById('cat-massa-preco').value = '';
  document.getElementById('cat-massa-estoque').value = '';
  atualizarPreviasDinheiro();
}

async function aplicarEdicaoMassaCategoriaAdmin() {
  const ids = [...selecionadosCategoriaAdmin];
  if (ids.length === 0) return;
  const categoria = document.getElementById('cat-massa-categoria').value;
  const ativo = document.getElementById('cat-massa-ativo').value;
  const precoTexto = document.getElementById('cat-massa-preco').value.trim();
  const estoqueTexto = document.getElementById('cat-massa-estoque').value.trim();
  if (categoria === '' && ativo === '' && precoTexto === '' && estoqueTexto === '') {
    toast('Escolha pelo menos um campo para mudar.');
    return;
  }
  const preco = precoTexto === '' ? null : parseDinheiroCliente(precoTexto);
  const estoque = estoqueTexto === '' ? null : Math.floor(Number(estoqueTexto));
  if ((preco != null && (Number.isNaN(preco) || preco < 0)) ||
      (estoque != null && (Number.isNaN(estoque) || estoque < 0))) {
    toast('Preço e estoque precisam ser números iguais ou maiores que zero.');
    return;
  }
  const mudancas = [];
  if (categoria !== '') {
    const nomeCat = categoria === '__sem__'
      ? 'Sem categoria'
      : (categoriasAdmin.find((c) => String(c.id) === categoria)?.nome || '');
    mudancas.push(`Categoria: ${nomeCat}`);
  }
  if (preco != null) mudancas.push(`Preço: ${fmt(preco)}`);
  if (estoque != null) mudancas.push(`Estoque: ${estoque}`);
  if (ativo !== '') mudancas.push(ativo === '1' ? 'Ativo: sim' : 'Ativo: não');
  if (!confirm(`Aplicar a ${ids.length} produto(s)?\n${mudancas.join('\n')}\nOs campos em branco ficam como estão.`)) return;
  const botao = document.getElementById('btn-aplicar-massa-categoria');
  botao.disabled = true;
  botao.textContent = 'Aplicando...';
  const falhas = [];
  for (const id of ids) {
    const p = (window._produtosAdmin || []).find((x) => x.id === id);
    if (!p) { falhas.push(id); continue; }
    const form = formAtualizacaoProduto(p, {
      categoriaId: categoria === '' ? undefined : (categoria === '__sem__' ? '' : categoria),
      preco,
      estoque,
      ativo: ativo !== '' ? ativo === '1' : undefined,
    });
    try {
      await api(`/api/admin/produtos/${id}`, { metodo: 'PUT', form, token: tokenAdmin() });
    } catch (e) { falhas.push(id); }
  }
  const alterados = ids.length - falhas.length;
  toast(falhas.length === 0
    ? `${alterados} produto(s) atualizado(s).`
    : `${alterados} atualizado(s), ${falhas.length} falharam. Tente de novo os que ficaram.`);
  fecharEdicaoMassaCategoriaAdmin();
  selecionadosCategoriaAdmin.clear();
  botao.disabled = false;
  botao.textContent = 'Aplicar aos produtos';
  await carregarAdminCategorias();
  await carregarProdutos();
}

async function alterarCategoriaProdutoAdmin(id, select) {
  const p = (window._produtosAdmin || []).find((x) => x.id === id);
  if (!p) return;
  const categoriaAtual = chaveCategoriaDoProduto(p) === 'sem' ? '' : String(p.categoria_id);
  const novaCategoria = select.value;
  if (novaCategoria === categoriaAtual) return;
  const nomeNova = novaCategoria === ''
    ? 'Sem categoria'
    : (categoriasAdmin.find((c) => String(c.id) === novaCategoria)?.nome || 'nova categoria');
  select.disabled = true;
  try {
    await api(`/api/admin/produtos/${id}`, {
      metodo: 'PUT',
      form: formAtualizacaoProduto(p, { categoriaId: novaCategoria }),
      token: tokenAdmin(),
    });
  } catch (e) {
    select.disabled = false;
    select.value = categoriaAtual;
    toast(e.message);
    return;
  }
  selecionadosCategoriaAdmin.delete(id);
  toast(`Produto movido para ${nomeNova}.`, true);
  await carregarAdminCategorias();
  await carregarProdutos();
}

async function editarProdutoDaCategoriaAdmin(id) {
  await abaAdmin('produtos');
  editarProduto(id);
}

async function excluirProdutoDaCategoriaAdmin(id) {
  if (!confirm('Excluir este produto?')) return;
  try {
    await api(`/api/admin/produtos/${id}`, { metodo: 'DELETE', token: tokenAdmin() });
    selecionadosCategoriaAdmin.delete(id);
    toast('Produto excluído.');
    await carregarAdminCategorias();
    await carregarProdutos();
  } catch (e) { toast(e.message); }
}

async function criarCategoria(event) {
  event.preventDefault();
  const nome = document.getElementById('nova-categoria').value;
  try {
    await api('/api/admin/categorias', { metodo: 'POST', corpo: { nome }, token: tokenAdmin() });
    document.getElementById('nova-categoria').value = '';
    toast('Categoria criada!');
    await carregarAdminCategorias();
    categorias = await api('/api/categorias');
    renderCategorias();
  } catch (e) { toast(e.message); }
}

async function renomearCategoria(id, nomeAtual) {
  const nome = prompt('Novo nome da categoria:', nomeAtual);
  if (!nome || nome === nomeAtual) return;
  try {
    await api(`/api/admin/categorias/${id}`, { metodo: 'PUT', corpo: { nome }, token: tokenAdmin() });
    toast('Categoria atualizada!');
    await carregarAdminCategorias();
    categorias = await api('/api/categorias');
    renderCategorias();
  } catch (e) { toast(e.message); }
}

async function excluirCategoria(id) {
  if (!confirm('Excluir esta categoria? Os produtos dela ficam sem categoria.')) return;
  try {
    await api(`/api/admin/categorias/${id}`, { metodo: 'DELETE', token: tokenAdmin() });
    toast('Categoria excluída.');
    await carregarAdminCategorias();
    categorias = await api('/api/categorias');
    renderCategorias();
    await carregarProdutos();
  } catch (e) { toast(e.message); }
}

async function carregarAdminPedidos() {
  const pedidos = await api('/api/admin/pedidos', { token: tokenAdmin() });
  const pendentes = pedidos.filter((p) => p.status === 'pendente').length;
  const contador = document.getElementById('contador-tab-pedidos');
  if (contador) contador.textContent = pendentes ? `(${pendentes} pendentes)` : '';
  document.getElementById('lista-pedidos-admin').innerHTML = pedidos.length === 0
    ? '<p class="empty empty-compact">Nenhum pedido ainda.<br><span class="small">Quando um cliente finalizar uma compra, o pedido aparece aqui.</span></p>'
    : pedidos.map((p) => `
      <div class="item-lista">
        <div class="item-info">
          <strong>Pedido #${p.id}</strong> — <span class="status ${esc(p.status)}">${esc(p.status)}</span><br>
          <small class="muted">${esc(p.criado_em)} · ${esc(p.cliente_nome)} · ${esc(p.telefone)} · ${esc(p.pagamento)}</small><br>
          <small>${p.tipo_entrega === 'retirada' ? 'Retirada na loja' : `Entrega: ${esc(p.endereco)}, ${esc(p.numero)} - ${esc(p.bairro)}, ${esc(p.cidade)}`}</small>
          <ul class="pedido-itens">${p.itens.map((i) => `<li>${i.quantidade}x ${esc(nomeItemPedido(i))} — ${fmt(i.preco * i.quantidade)}</li>`).join('')}</ul>
          <small>Taxa: ${p.taxa_entrega === 0 ? 'Grátis' : fmt(p.taxa_entrega)}</small>
        </div>
        <div class="acoes pedido-acoes">
          <label class="status-pedido">Status
          <select onchange="mudarStatusPedido(${p.id}, this.value)" aria-label="Status do pedido ${p.id}">
            ${['pendente', 'confirmado', 'preparando', 'pronto', 'entregue', 'cancelado']
              .map((s) => `<option value="${s}" ${s === p.status ? 'selected' : ''}>${s}</option>`).join('')}
          </select></label>
          <strong class="pedido-total">${fmt(p.total)}</strong>
        </div>
      </div>`).join('');
}

async function mudarStatusPedido(id, status) {
  try {
    await api(`/api/admin/pedidos/${id}`, { metodo: 'PATCH', corpo: { status }, token: tokenAdmin() });
    toast(status === 'cancelado' ? 'Pedido cancelado e estoque devolvido!' : 'Status atualizado!');
    await carregarAdminPedidos();
  } catch (e) {
    toast(e.message);
    // Recarrega para o seletor voltar ao status que vale de verdade.
    await carregarAdminPedidos().catch(() => {});
  }
}

// Lembretes de retorno: clientes que compraram e ficaram 30+ dias
// sem voltar. O botão abre o WhatsApp do cliente com a mensagem
// pronta (o lojista só aperta enviar) e registra o lembrete, para a
// pessoa sair da lista até comprar de novo e sumir por mais 30 dias.
async function carregarAdminLembretes() {
  const lista = await api('/api/admin/lembretes', { token: tokenAdmin() });
  window._lembretesAdmin = lista;
  const contador = document.getElementById('contador-tab-lembretes');
  if (contador) contador.textContent = lista.length ? `(${lista.length})` : '';
  document.getElementById('lista-lembretes-admin').innerHTML = lista.length === 0
    ? '<p class="empty empty-compact">Nenhum cliente para lembrar agora.<br><span class="small">Quem comprar e ficar 30 dias sem voltar aparece aqui.</span></p>'
    : lista.map((c, i) => `
      <div class="item-lista">
        <div class="item-info">
          <strong>${esc(c.nome)}</strong> · ${esc(c.telefone)}<br>
          <small class="muted">Última compra há ${c.dias_sem_comprar} dias (${fmtData(c.ultima_compra)}) · Pedido #${c.pedido_id} · ${fmt(c.total)}</small>
          ${c.itens && c.itens.length ? `<br><small>Comprou: ${c.itens.map((item) => `${item.quantidade}x ${esc(item.nome)}`).join(' · ')}</small>` : ''}
        </div>
        <div class="acoes">
          <button class="btn-lembrete-whats" type="button" onclick="lembrarCliente(${i})">Lembrar no WhatsApp</button>
        </div>
      </div>`).join('');
}

// "2026-11-03 10:00:00" -> "03/11/2026".
function fmtData(s) {
  if (!s) return '';
  const partes = String(s).split(' ')[0].split('-');
  if (partes.length !== 3) return String(s);
  return `${partes[2]}/${partes[1]}/${partes[0]}`;
}

async function lembrarCliente(indice) {
  const c = (window._lembretesAdmin || [])[indice];
  if (!c) return;
  const primeiroNome = String(c.nome || '').trim().split(/\s+/)[0] || '';
  const mensagem = `Olá, ${primeiroNome}! Aqui é da S/A Armazém Pet 🐾 Faz um mês da sua última compra com a gente. Está precisando de ração ou de alguma coisa para o seu pet? É só chamar por aqui que a gente entrega aí!`;
  // Telefone com DDD (10-11 dígitos) ganha o 55 do Brasil na frente;
  // se já vier com 55, não duplica.
  let digitos = String(c.telefone_digitos || c.telefone || '').replace(/\D/g, '');
  if (digitos.length === 10 || digitos.length === 11) digitos = `55${digitos}`;
  // Abre o WhatsApp primeiro (ainda no clique, para o navegador não
  // bloquear a aba nova) e só depois registra o lembrete.
  window.open(`https://wa.me/${digitos}?text=${encodeURIComponent(mensagem)}`, '_blank', 'noopener');
  try {
    await api('/api/admin/lembretes', {
      metodo: 'POST',
      corpo: { telefone: c.telefone_digitos || c.telefone, nome: c.nome },
      token: tokenAdmin(),
    });
    toast(`Lembrete registrado para ${primeiroNome}!`, true);
    await carregarAdminLembretes();
  } catch (e) {
    toast(`O WhatsApp abriu, mas não consegui registrar o lembrete: ${e.message}`);
    await carregarAdminLembretes().catch(() => {});
  }
}

async function carregarAdminConfig() {
  const cfg = await api('/api/admin/config', { token: tokenAdmin() });
  definirCampoDinheiro('cfg-taxa', cfg.taxa_entrega);
  definirCampoDinheiro('cfg-gratis', cfg.frete_gratis_acima);
  document.getElementById('cfg-pagamentos').value = cfg.formas_pagamento.join(', ');
  document.getElementById('cfg-whatsapp').value = cfg.whatsapp;
}

async function salvarConfig(event) {
  event.preventDefault();
  try {
    const cfg = await api('/api/admin/config', { metodo: 'PUT', corpo: {
      taxa_entrega: document.getElementById('cfg-taxa').value,
      frete_gratis_acima: document.getElementById('cfg-gratis').value,
      formas_pagamento: document.getElementById('cfg-pagamentos').value,
      whatsapp: document.getElementById('cfg-whatsapp').value,
    }, token: tokenAdmin() });
    config = cfg;
    toast('Configurações salvas!');
    await carregarTudo();
  } catch (e) { toast(e.message); }
}

async function carregarEquipe() {
  const eu = window._adminEu || {};
  const ehTotal = eu.papel === 'total';
  document.getElementById('solicitacoes-card').hidden = !ehTotal;
  document.getElementById('equipe-adicionar-card').hidden = !ehTotal;

  const equipe = await api('/api/admin/equipe', { token: tokenAdmin() });
  document.getElementById('lista-equipe').innerHTML = equipe.map((a) => `
    <div class="item-lista">
      <div class="item-info">
        <strong>${esc(a.nome)}</strong>
        <span class="etiqueta">${a.papel === 'total' ? 'Administrador total' : 'Lojista'}</span>
        <br><small class="muted">${esc(a.email)}</small>
      </div>
      <div class="acoes">
        ${ehTotal && a.id !== eu.id
          ? `<button class="btn-small perigo" type="button" onclick="removerLojista(${a.id}, '${esc(a.nome)}')">Remover</button>`
          : ''}
      </div>
    </div>`).join('');

  if (ehTotal) {
    const solicitacoes = await api('/api/admin/solicitacoes', { token: tokenAdmin() });
    const pendentes = solicitacoes.filter((s) => s.status === 'pendente');
    document.getElementById('lista-solicitacoes').innerHTML = pendentes.length === 0
      ? '<p class="empty empty-compact">Nenhum pedido de acesso pendente.<br><span class="small">Novos pedidos aparecem aqui para o administrador total aprovar ou recusar.</span></p>'
      : pendentes.map((s) => `
        <div class="item-lista">
          <div class="item-info"><strong>${esc(s.nome)}</strong><br><small class="muted">${esc(s.email)}</small></div>
          <div class="acoes">
            <button class="btn-small" type="button" onclick="aprovarSolicitacao(${s.id})">Aprovar</button>
            <button class="btn-small perigo" type="button" onclick="recusarSolicitacao(${s.id})">Recusar</button>
          </div>
        </div>`).join('');
  }
}

async function aprovarSolicitacao(id) {
  try {
    await api(`/api/admin/solicitacoes/${id}/aprovar`, { metodo: 'POST', token: tokenAdmin() });
    toast('Acesso aprovado! O novo lojista já pode entrar.');
    await carregarEquipe();
  } catch (e) { toast(e.message); }
}

async function recusarSolicitacao(id) {
  if (!confirm('Recusar este pedido de acesso?')) return;
  try {
    await api(`/api/admin/solicitacoes/${id}/recusar`, { metodo: 'POST', token: tokenAdmin() });
    toast('Pedido recusado.');
    await carregarEquipe();
  } catch (e) { toast(e.message); }
}

async function removerLojista(id, nome) {
  if (!confirm(`Remover o lojista ${nome}? Ele não vai mais conseguir entrar.`)) return;
  try {
    await api(`/api/admin/equipe/${id}`, { metodo: 'DELETE', token: tokenAdmin() });
    toast('Lojista removido.');
    await carregarEquipe();
  } catch (e) { toast(e.message); }
}

async function adicionarLojista(event) {
  event.preventDefault();
  try {
    await api('/api/admin/equipe', { metodo: 'POST', corpo: {
      nome: document.getElementById('eq-nome').value,
      email: document.getElementById('eq-email').value,
      senha: document.getElementById('eq-senha').value,
    }, token: tokenAdmin() });
    toast('Lojista adicionado!');
    event.target.reset();
    await carregarEquipe();
  } catch (e) { toast(e.message); }
}

// Perfil do lojista (aba Meu perfil): nome, e-mail e senha da própria
// conta. O papel é só mostrado — nunca muda pelo perfil. Trocar
// e-mail/senha exige a senha atual (o servidor confere) e a sessão
// continua valendo depois da troca.
async function carregarPerfilAdmin() {
  const eu = await api('/api/admin/eu', { token: tokenAdmin() });
  window._adminEu = eu;
  document.getElementById('perfil-admin-nome').value = eu.nome || '';
  document.getElementById('perfil-admin-email-atual').textContent = eu.email;
  document.getElementById('perfil-admin-papel').textContent =
    eu.papel === 'total' ? 'Administrador total' : 'Lojista';
}

async function salvarNomeAdmin(event) {
  event.preventDefault();
  try {
    const eu = await api('/api/admin/perfil', { metodo: 'PUT', corpo: {
      nome: document.getElementById('perfil-admin-nome').value,
    }, token: tokenAdmin() });
    window._adminEu = eu;
    document.getElementById('admin-quem').textContent =
      `Olá, ${eu.nome} · ${eu.papel === 'total' ? 'Administrador total' : 'Lojista'}`;
    toast('Nome salvo!', true);
  } catch (e) { toast(e.message); }
}

async function trocarEmailAdmin(event) {
  event.preventDefault();
  try {
    const eu = await api('/api/admin/email', { metodo: 'PUT', corpo: {
      novo_email: document.getElementById('perfil-admin-novo-email').value,
      senha_atual: document.getElementById('perfil-admin-email-senha').value,
    }, token: tokenAdmin() });
    window._adminEu = eu;
    document.getElementById('perfil-admin-email-atual').textContent = eu.email;
    event.target.reset();
    toast('E-mail trocado! Da próxima vez que entrar, use o e-mail novo.', true);
  } catch (e) { toast(e.message); }
}

async function trocarSenhaAdmin(event) {
  event.preventDefault();
  const nova = document.getElementById('perfil-admin-nova-senha').value;
  if (nova !== document.getElementById('perfil-admin-confirmar-senha').value) {
    toast('A nova senha e a confirmação não são iguais.');
    return;
  }
  try {
    const r = await api('/api/admin/senha', { metodo: 'PUT', corpo: {
      senha_atual: document.getElementById('perfil-admin-senha-atual').value,
      nova_senha: nova,
    }, token: tokenAdmin() });
    event.target.reset();
    toast(r.mensagem || 'Senha trocada!', true);
  } catch (e) { toast(e.message); }
}

// ---------------------------------------------------------------------------
// Mostrar/ocultar senha: um botão de olho em cada campo de senha do site
// (login e cadastro do cliente, login e pedido de acesso do lojista,
// adição de lojista e os campos de senha dos perfis do cliente e do
// lojista). Só muda a visualização — o envio e as validações dos
// formulários não mudam. Como a varredura é nos campos do HTML, campo
// de senha novo no index.html já ganha o olho sozinho.
// ---------------------------------------------------------------------------
const OLHO_ABERTO = '<svg class="olho-aberto" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
const OLHO_FECHADO = '<svg class="olho-fechado" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';

function alternarSenha(id, botao) {
  const campo = document.getElementById(id);
  if (!campo) return;
  const mostrando = campo.type === 'password';
  campo.type = mostrando ? 'text' : 'password';
  botao.classList.toggle('mostrando', mostrando);
  botao.setAttribute('aria-label', mostrando ? 'Ocultar senha' : 'Mostrar senha');
}

function ligarOlhosSenha() {
  document.querySelectorAll('input[type="password"]').forEach((campo) => {
    if (!campo.id || campo.closest('.campo-senha')) return;
    const envoltorio = document.createElement('span');
    envoltorio.className = 'campo-senha';
    campo.parentNode.insertBefore(envoltorio, campo);
    envoltorio.appendChild(campo);
    const botao = document.createElement('button');
    botao.type = 'button';
    botao.className = 'btn-olho';
    botao.setAttribute('aria-label', 'Mostrar senha');
    botao.innerHTML = OLHO_ABERTO + OLHO_FECHADO;
    botao.addEventListener('click', () => alternarSenha(campo.id, botao));
    envoltorio.appendChild(botao);
  });
}

// ---------------------------------------------------------------------------
ligarOlhosSenha();
carregarTudo();
