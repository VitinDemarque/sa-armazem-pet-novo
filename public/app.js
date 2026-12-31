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
    if (e.target.id === 'ck-troco') atualizarTrocoCalculado();
  }
});


// ---------------------------------------------------------------------------
// Celular com seletor de país: Brasil (+55) já vem selecionado e a pessoa
// digita só DDD + número, com máscara (32) 98853-2033. Quem é de outro
// país escolhe no seletor. Para o servidor vai sempre a forma canônica
// (código do país + número, só dígitos), então lembretes, agrupamento
// por cliente e links de WhatsApp nunca duplicam por formato.
// ---------------------------------------------------------------------------
const PAISES_TELEFONE = [
  ['55', 'Brasil'], ['54', 'Argentina'], ['591', 'Bolívia'], ['56', 'Chile'],
  ['57', 'Colômbia'], ['595', 'Paraguai'], ['51', 'Peru'], ['598', 'Uruguai'],
  ['1', 'Estados Unidos / Canadá'], ['52', 'México'], ['351', 'Portugal'],
  ['34', 'Espanha'], ['33', 'França'], ['49', 'Alemanha'], ['39', 'Itália'],
  ['44', 'Reino Unido'], ['244', 'Angola'], ['258', 'Moçambique'],
  ['81', 'Japão'], ['86', 'China'], ['91', 'Índia'], ['61', 'Austrália'],
];

const DDDS_BRASIL_CLIENTE = new Set([
  11,12,13,14,15,16,17,18,19,21,22,24,27,28,31,32,33,34,35,37,38,
  41,42,43,44,45,46,47,48,49,51,53,54,55,61,62,63,64,65,66,67,68,
  69,71,73,74,75,77,79,81,82,83,84,85,86,87,88,89,91,92,93,94,95,
  96,97,98,99,
]);
// Celular brasileiro válido: DDD de verdade + 9 dígitos começando
// com 9. Telefone fixo (8 dígitos) não recebe WhatsApp, então a tela
// já barra igual ao servidor. Também é o que separa um número antigo
// sem o 55 de um estrangeiro canônico de 11 dígitos (ex.: Chile 56 +
// 9 dígitos), que nunca pode ganhar um 55 na frente.
function telefoneBrasileiroValidoCliente(nacional) {
  if (!/^\d{11}$/.test(nacional)) return false;
  if (!DDDS_BRASIL_CLIENTE.has(Number(nacional.slice(0, 2)))) return false;
  return nacional.slice(2).startsWith('9');
}
// Telefone guardado -> dígitos do wa.me, sem corromper estrangeiro:
// com "+" (ou 00) já é internacional; antigo brasileiro válido sem o
// 55 ganha o código; o resto já está canônico e vai como está.
function telefoneCanonicoCliente(valor) {
  const texto = String(valor || '').trim();
  const internacional = texto.startsWith('+') || texto.startsWith('00');
  let digitos = texto.replace(/\D/g, '');
  if (digitos.startsWith('00')) digitos = digitos.slice(2);
  // Começando com 0 não é código de país nenhum (o servidor recusa):
  // "+0 32 98853-2033" não vira link de WhatsApp nem passa no
  // WhatsApp da loja.
  if (!digitos || digitos.startsWith('0')
    || digitos.length < 8 || digitos.length > 15) return '';
  if (!internacional && (digitos.length === 10 || digitos.length === 11)
    && telefoneBrasileiroValidoCliente(digitos)) {
    return `55${digitos}`;
  }
  if (digitos.startsWith('55') && (digitos.length === 12 || digitos.length === 13)) {
    return telefoneBrasileiroValidoCliente(digitos.slice(2)) ? digitos : '';
  }
  // 55 com dígito extra/zero de tronco (14/15 dígitos) ou
  // internacional começando com 55 sem ser o brasileiro completo
  // não é estrangeiro: 55 é o Brasil. Sem link, igual ao servidor
  // recusa gravar — wa.me com número torto chamava a pessoa errada.
  if (digitos.startsWith('55')
      && (digitos.length > 13 || internacional)) return '';
  return digitos;
}
function seletorPaisDoCampo(idCampo) {
  return document.querySelector(`.pais-telefone[data-telefone-para="${idCampo}"]`);
}
function mascaraTelefoneBrasil(digitos) {
  const d = String(digitos || '').replace(/\D/g, '').slice(0, 11);
  if (d.length <= 2) return d ? `(${d}` : '';
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}
function aplicarMascaraTelefone(campo) {
  const seletor = seletorPaisDoCampo(campo.id);
  let codigo = seletor ? seletor.value : '55';
  const bruto = campo.value.trim();
  let digitos = campo.value.replace(/\D/g, '');
  // "0055 32..." é +55: o 00 sai antes de qualquer máscara, senão
  // virava DDD (00). Com "+" ou 00, o código do país colado também
  // sai — ele já está no seletor e não pode duplicar (EUA, Espanha,
  // Chile: número completo tem 11 dígitos e escapava do corte antigo).
  const internacionalColado = bruto.startsWith('+') || bruto.startsWith('00');
  if (digitos.startsWith('00')) digitos = digitos.slice(2);
  // Número internacional de país FORA do seletor (ex.: +353 Irlanda)
  // nunca cai na máscara brasileira cortando dígitos: o seletor vai
  // para "Outro país" e o campo guarda o número completo com "+",
  // do jeito que foi colado/digitado/guardado.
  if (internacionalColado && codigo !== 'outro' && digitos
      && !digitos.startsWith(codigo)
      && !codigo.startsWith(digitos)) {
    const pais = [...PAISES_TELEFONE].sort((a, b) => b[0].length - a[0].length)
      .find(([c]) => digitos.startsWith(c) && digitos.length > c.length + 5);
    if (pais && seletor) {
      seletor.value = pais[0];
      codigo = pais[0];
    } else if (seletor) {
      seletor.value = 'outro';
      codigo = 'outro';
    }
  }
  if (codigo === 'outro') {
    campo.value = digitos ? `+${digitos.slice(0, 15)}` : '';
    campo.placeholder = '+353 871234567 (código do país + número)';
    return;
  }
  if (digitos.startsWith(codigo)
      && (internacionalColado || digitos.length > 11)) {
    digitos = digitos.slice(codigo.length);
  }
  if (codigo === '55') {
    // Zero de tronco colado ("+55 0 32 ...", "0 32 ..."): o 0 sai e
    // o número de verdade aparece na máscara, em vez de virar DDD
    // (03) cortando o fim. Só quando o resto é celular válido.
    if (/^0\d{11}$/.test(digitos)
        && telefoneBrasileiroValidoCliente(digitos.slice(1))) {
      digitos = digitos.slice(1);
    }
    // Dígito extra não some cortado pela máscara: fica visível no
    // fim e a validação barra, para a pessoa apagar o que sobrou —
    // cortar em silêncio gravava o número errado parecendo certo.
    campo.value = mascaraTelefoneBrasil(digitos)
      + (digitos.length > 11 ? digitos.slice(11) : '');
    campo.placeholder = '(32) 98853-2033';
  } else {
    campo.value = digitos.slice(0, 15 - codigo.length);
    campo.placeholder = 'Número com código de área';
  }
}
function montarSeletoresTelefone() {
  document.querySelectorAll('.pais-telefone').forEach((seletor) => {
    if (seletor.options.length) return;
    seletor.innerHTML = PAISES_TELEFONE
      .map(([codigo, nome]) => `<option value="${codigo}">${nome} (+${codigo})</option>`).join('')
      // País fora da lista: o número completo vai no campo, com o
      // código do país (+353...), sem truncar nem virar brasileiro.
      + '<option value="outro">Outro país (+código)</option>';
    seletor.value = '55'; // Brasil é o padrão
    const campo = document.getElementById(seletor.dataset.telefonePara);
    if (campo) {
      seletor.addEventListener('change', () => {
        // Trocar o país limpa o número: dígitos do país anterior
        // validados como se fossem do novo gravavam telefone errado.
        campo.value = '';
        aplicarMascaraTelefone(campo);
        campo.focus();
        campo.dispatchEvent(new Event('input', { bubbles: true }));
      });
      campo.addEventListener('input', () => aplicarMascaraTelefone(campo));
      campo.addEventListener('paste', (e) => {
        const colado = (e.clipboardData || window.clipboardData)?.getData('text') || '';
        const texto = colado.trim();
        if (!texto.startsWith('+') && !texto.startsWith('00')) return;
        let digitos = texto.replace(/\D/g, '');
        if (digitos.startsWith('00')) digitos = digitos.slice(2);
        const pais = [...PAISES_TELEFONE].sort((a, b) => b[0].length - a[0].length)
          .find(([codigo]) => digitos.startsWith(codigo) && digitos.length > codigo.length + 5);
        e.preventDefault();
        if (pais) {
          seletor.value = pais[0];
          campo.value = digitos.slice(pais[0].length);
        } else {
          // País fora do seletor: preserva o número completo em
          // "Outro país", em vez de colar na máscara brasileira e
          // cortar o fim do número.
          seletor.value = 'outro';
          campo.value = `+${digitos}`;
        }
        aplicarMascaraTelefone(campo);
        campo.dispatchEvent(new Event('input', { bubbles: true }));
      });
    }
  });
}
montarSeletoresTelefone();

// Lê o campo e devolve a forma canônica (código do país + número, só
// dígitos); campo vazio devolve ''. Número incompleto vai como está e
// o servidor responde com a mensagem clara de celular inválido.
function telefoneDoCampo(idCampo) {
  const campo = document.getElementById(idCampo);
  if (!campo) return '';
  const digitos = campo.value.replace(/\D/g, '');
  if (!digitos) return '';
  const seletor = seletorPaisDoCampo(idCampo);
  const codigo = seletor ? seletor.value : '55';
  // "Outro país": o campo já guarda código + número completos.
  if (codigo === 'outro') return `+${digitos}`;
  // Estrangeiro vai com "+": sem ele, um número como Peru 51 + celular
  // de 9 dígitos parece brasileiro antigo (DDD 51) e o servidor
  // gravaria com 55 na frente, corrompendo o telefone ao salvar.
  return codigo === '55' ? codigo + digitos : `+${codigo}${digitos}`;
}

// Preenche o campo a partir do telefone guardado (canônico, ou antigo
// brasileiro sem o 55): escolhe o país certo no seletor e mostra o
// número com a máscara.
function preencherTelefone(idCampo, valor) {
  montarSeletoresTelefone();
  const campo = document.getElementById(idCampo);
  const seletor = seletorPaisDoCampo(idCampo);
  if (!campo) return;
  const texto = String(valor || '').trim();
  let digitos = texto.replace(/\D/g, '');
  if (digitos.startsWith('00')) digitos = digitos.slice(2);
  if (!digitos) { campo.value = ''; if (seletor) seletor.value = '55'; return; }
  // Só o antigo brasileiro válido ganha o 55; estrangeiro canônico de
  // 10/11 dígitos (Chile, Espanha, EUA...) fica como está, senão o
  // seletor cai no Brasil e salvar regrava o número corrompido.
  const internacional = texto.startsWith('+') || texto.startsWith('00');
  if (!internacional && (digitos.length === 10 || digitos.length === 11)
    && telefoneBrasileiroValidoCliente(digitos)) {
    digitos = `55${digitos}`; // antigo sem código do país = Brasil
  }
  // Registro antigo gravado com zero de tronco ("+55 0 32 ...")
  // mostra o número de verdade: reabrir Meus dados não trava mais
  // na máscara cortada, e salvar grava o canônico certo.
  if (/^550\d{11}$/.test(digitos)
      && telefoneBrasileiroValidoCliente(digitos.slice(3))) {
    digitos = `55${digitos.slice(3)}`;
  } else if (/^0\d{11}$/.test(digitos)
      && telefoneBrasileiroValidoCliente(digitos.slice(1))) {
    digitos = `55${digitos.slice(1)}`;
  }
  // País pelo código mais longo que casar (591 Bolívia antes de 51 Peru).
  const pais = [...PAISES_TELEFONE].sort((a, b) => b[0].length - a[0].length)
    .find(([codigo]) => digitos.startsWith(codigo) && digitos.length > codigo.length + 5);
  if (pais && seletor) {
    seletor.value = pais[0];
    campo.value = digitos.slice(pais[0].length);
  } else if (seletor && (internacional || digitos.length > 11)) {
    // País fora do seletor (ex.: +353 guardado): preserva o número
    // completo em "Outro país". Cair no Brasil cortava o número na
    // máscara e salvar regravava o telefone corrompido.
    seletor.value = 'outro';
    campo.value = `+${digitos}`;
  } else {
    if (seletor) seletor.value = '55';
    campo.value = digitos;
  }
  aplicarMascaraTelefone(campo);
}

// CEP: no cadastro/perfil é o de onde a pessoa mora (qualquer cidade);
// na entrega do pedido tem que ser de Muriaé (36880-000 a 36889-999).
// O servidor confere de novo — aqui é só máscara e aviso rápido.
function cepDigitosCliente(valor) {
  return String(valor || '').replace(/\D/g, '').slice(0, 8);
}
function cepEhMuriaeCliente(valor) {
  const d = cepDigitosCliente(valor);
  if (d.length !== 8) return false;
  const prefixo = Number(d.slice(0, 5));
  return prefixo >= 36880 && prefixo <= 36889;
}
function cidadeEhMuriaeCliente(valor) {
  // Igual ao servidor: "Muriaé - MG"/"Muriaé/MG" é Muriaé (conta
  // antiga gravada assim pré-preenche a entrega); só o sufixo MG
  // sai, "Muriaé - RJ" não vira Muriaé daqui.
  const limpo = String(valor || '').normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').trim().toLowerCase()
    .replace(/[\s]*[-/,()]+[\s]*mg[\s)]*$|[\s]+mg$/, '').trim();
  return limpo === 'muriae';
}
function formatarCepCliente(valor) {
  const d = cepDigitosCliente(valor);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}
document.addEventListener('input', (e) => {
  if (e.target.classList && e.target.classList.contains('campo-cep')) {
    e.target.value = formatarCepCliente(e.target.value);
  }
});
// Colar "CEP: 36880-000" inteiro: extrai o padrão 5+3 do CEP em
// vez de o campo cortar o texto colado e sobrar um CEP incompleto.
// Dígito colado depois não entra: "36880-003 (32) 98853-2033" é o
// CEP 36880-003, não os últimos 8 dígitos do telefone (88532-033).
// O padrão precisa estar isolado (sem dígito grudado antes/depois),
// senão telefone colado sozinho viraria um CEP inventado.
function extrairCepColado(texto) {
  const bruto = String(texto || '');
  const padrao = /(\d{5})[-\s.]?(\d{3})/g;
  let m;
  while ((m = padrao.exec(bruto)) !== null) {
    const antes = bruto[m.index - 1] || '';
    const depois = bruto[m.index + m[0].length] || '';
    if (!/\d/.test(antes) && !/\d/.test(depois)) return m[1] + m[2];
    // Sobreposição: "98853-2033" recusa aqui, mas um CEP de verdade
    // mais adiante no mesmo texto ainda pode ser achado.
    padrao.lastIndex = m.index + 1;
  }
  // Sem padrão 5+3, só os 8 dígitos exatos valem (ex.: "36.880-003"):
  // mais dígitos que isso sem padrão é outra coisa (telefone), e o
  // campo fica como estava em vez de ganhar um CEP corrompido.
  const digitos = bruto.replace(/\D/g, '');
  return digitos.length === 8 ? digitos : '';
}
document.addEventListener('paste', (e) => {
  if (!(e.target.classList && e.target.classList.contains('campo-cep'))) return;
  const colado = (e.clipboardData || window.clipboardData)?.getData('text') || '';
  if (colado.replace(/\D/g, '').length < 8) return;
  e.preventDefault();
  const cep = extrairCepColado(colado);
  if (!cep) return; // sem CEP no texto colado: campo não corrompe
  e.target.value = formatarCepCliente(cep);
  e.target.dispatchEvent(new Event('input', { bubbles: true }));
});

// ---------------------------------------------------------------------------
// Busca de endereço por CEP (ViaCEP, gratuita e sem chave): o CEP é o
// primeiro campo do endereço — a pessoa digita o CEP, rua/bairro/cidade
// preenchem sozinhos e ela só completa o número (ou marca Sem número).
// Vale no cadastro, no perfil e na entrega do checkout. CEP não
// encontrado ou falha de rede não trava nada nem apaga o digitado:
// avisa e a digitação manual continua liberada. Buscar o CEP de novo
// reaplica rua/bairro/cidade da busca por cima do que estiver lá —
// apagou um pedaço da rua sem querer, redigita o CEP e corrige.
// ---------------------------------------------------------------------------
const CEP_PREFIXOS = { 'reg-cep': 'reg', 'perfil-cep': 'perfil', 'ck-cep': 'ck' };
const cepUltimaBusca = {}; // prefixo -> CEP (8 dígitos) já buscado
const cepBuscaEmAndamento = {}; // prefixo -> token da busca atual
const cepBuscasPendentes = {}; // prefixo -> { cep, token, controle, promessa }
const cepCacheViaCep = new Map(); // CEP -> resposta interpretada
// O que a última busca preencheu, por formulário: trocar de CEP limpa
// só esses valores (se ainda estiverem lá).
const cepEnderecoAplicado = {}; // prefixo -> { endereco, bairro, cidade }
// Prefixo -> já houve busca bem-sucedida neste campo: o foco só
// avança para rua/número na PRIMEIRA. Corrigir um dígito do CEP
// depois (a rua muda, o número segue vazio) não rouba o foco de
// quem ainda está editando o CEP.
const cepBuscaBemSucedida = {};
const enviosEnderecoEmAndamento = {}; // prefixo -> cadastro/perfil/pedido enviando

function botaoEnvioEndereco(prefixo) {
  if (prefixo === 'ck') return document.getElementById('btn-confirmar-pedido');
  const form = document.getElementById(
    prefixo === 'reg' ? 'form-criar-conta' : 'form-perfil-cliente');
  return form ? form.querySelector('button[type="submit"]') : null;
}
function tipoEntregaCheckout() {
  return document.querySelector('input[name="tipo_entrega"]:checked')?.value || 'entrega';
}
// Enquanto a ViaCEP não responde, o botão de criar conta/salvar/
// confirmar fica desabilitado. Os envios também aguardam a promessa
// (aguardarBuscaCep), para Enter em outro campo ou clique programático
// nunca validar/salvar com rua, bairro e cidade ainda a caminho.
function atualizarBotaoEnvioCep(prefixo) {
  const botao = botaoEnvioEndereco(prefixo);
  if (!botao) return;
  const bloquear = !!cepBuscasPendentes[prefixo]
    && (prefixo !== 'ck' || tipoEntregaCheckout() === 'entrega');
  if (enviosEnderecoEmAndamento[prefixo]) {
    // Cadastro/perfil/pedido já está enviando: continua desabilitado e
    // quem restaura o texto é o próprio envio, ao terminar.
    botao.disabled = true;
    return;
  }
  if (bloquear) {
    if (!botao.dataset.bloqueadoPorCep) {
      botao.dataset.bloqueadoPorCep = '1';
      botao.dataset.textoAntesCep = botao.textContent;
    }
    botao.disabled = true;
    botao.setAttribute('aria-busy', 'true');
    botao.textContent = 'Buscando CEP…';
  } else if (botao.dataset.bloqueadoPorCep) {
    const texto = botao.dataset.textoAntesCep;
    delete botao.dataset.bloqueadoPorCep;
    delete botao.dataset.textoAntesCep;
    botao.disabled = false;
    botao.removeAttribute('aria-busy');
    if (texto) botao.textContent = texto;
  }
}
function cancelarBuscaCep(prefixo) {
  const pendente = cepBuscasPendentes[prefixo];
  cepBuscaEmAndamento[prefixo] = (cepBuscaEmAndamento[prefixo] || 0) + 1;
  if (pendente) {
    delete cepBuscasPendentes[prefixo];
    if (pendente.controle) pendente.controle.abort();
  }
  atualizarBotaoEnvioCep(prefixo);
}
async function aguardarBuscaCep(prefixo) {
  while (true) {
    if (prefixo === 'ck' && tipoEntregaCheckout() !== 'entrega') return;
    const pendente = cepBuscasPendentes[prefixo];
    if (!pendente) return;
    const campo = document.getElementById(`${prefixo}-cep`);
    if (!campo || cepDigitosCliente(campo.value) !== pendente.cep) {
      // O CEP mudou/apagou depois que a busca começou: a resposta
      // velha não segura o envio nem pode preencher o endereço novo.
      cancelarBuscaCep(prefixo);
      continue;
    }
    await pendente.promessa.catch(() => {});
    // Se a pessoa trocou o CEP durante a espera, o laço aguarda a
    // busca nova também; só libera quando não há busca do CEP atual.
  }
}

function interpretarRespostaViaCep(dados) {
  if (!dados || typeof dados !== 'object' || dados.erro === true || dados.erro === 'true') {
    return { encontrado: false, endereco: '', bairro: '', cidade: '' };
  }
  return {
    encontrado: true,
    endereco: String(dados.logradouro || '').trim(),
    bairro: String(dados.bairro || '').trim(),
    cidade: String(dados.localidade || '').trim(),
  };
}
function mostrarStatusCep(prefixo, texto, buscando) {
  const status = document.getElementById(`${prefixo}-cep-status`);
  if (!status) return;
  status.textContent = texto || '';
  status.hidden = !texto;
  status.classList.toggle('cep-buscando', !!buscando);
  const campo = document.getElementById(`${prefixo}-cep`);
  if (campo) campo.setAttribute('aria-busy', buscando ? 'true' : 'false');
}
// Tira do formulário o endereço que a busca anterior preencheu (só
// os campos que continuam com aquele valor): trocar de CEP não deixa
// rua/bairro da cidade anterior misturados com o CEP novo. A cidade
// da entrega volta para Muriaé, que é onde a loja entrega.
function limparEnderecoAplicadoViaCep(prefixo) {
  const aplicado = cepEnderecoAplicado[prefixo];
  if (!aplicado) return;
  for (const sufixo of ['endereco', 'bairro', 'cidade']) {
    const campo = document.getElementById(`${prefixo}-${sufixo}`);
    if (campo && aplicado[sufixo]
      && campo.value.trim() === aplicado[sufixo]) {
      campo.value = prefixo === 'ck' && sufixo === 'cidade' ? 'Muriaé' : '';
    }
  }
  delete cepEnderecoAplicado[prefixo];
}
// Preenche rua/bairro/cidade com a resposta, por cima do que estiver
// nos campos (redigitar o CEP corrige o que foi apagado/editado à
// mão) e sem deixar resto da busca anterior quando a ViaCEP não traz
// a rua (CEP genérico da cidade). A cidade da entrega é travada para
// digitar, mas a busca escreve nela para a pessoa ver de onde é o
// CEP; trocou para um CEP de Muriaé, volta Muriaé.
// Devolve quantos campos preencheu de verdade.
function aplicarEnderecoViaCep(prefixo, resultado, cep) {
  let preenchidos = 0;
  const aplicadoAnterior = cepEnderecoAplicado[prefixo] || {};
  const aplicadoNovo = {};
  const campos = [
    ['endereco', resultado.endereco],
    ['bairro', resultado.bairro],
    ['cidade', resultado.cidade],
  ];
  for (const [sufixo, valor] of campos) {
    const campo = document.getElementById(`${prefixo}-${sufixo}`);
    if (!campo) continue;
    if (!valor) {
      // Busca nova sem rua/bairro: limpa o que a busca anterior pôs,
      // para não misturar endereço velho com o CEP genérico novo.
      if (aplicadoAnterior[sufixo] && campo.value.trim() === aplicadoAnterior[sufixo]) {
        campo.value = '';
      }
      continue;
    }
    if (campo.value !== valor) { campo.value = valor; preenchidos += 1; }
    aplicadoNovo[sufixo] = valor;
  }
  cepEnderecoAplicado[prefixo] = aplicadoNovo;
  if (prefixo === 'ck') {
    // Preenchimento automático também entra no contador e no
    // rascunho do checkout (F5 não perde a rua que o CEP achou).
    atualizarContadoresCheckout();
    salvarRascunhoCheckoutConvidado();
  }
  if (prefixo === 'reg') salvarRascunhoCadastroCliente();
  if (prefixo === 'perfil') capturarRascunhoPerfilCliente();
  return preenchidos;
}
function buscarEnderecoPorCep(prefixo, cep) {
  const pendente = cepBuscasPendentes[prefixo];
  if (pendente && pendente.cep === cep) return pendente.promessa;
  if (pendente) cancelarBuscaCep(prefixo);

  const token = (cepBuscaEmAndamento[prefixo] || 0) + 1;
  cepBuscaEmAndamento[prefixo] = token;
  cepUltimaBusca[prefixo] = cep;
  const primeiraBuscaBemSucedida = !cepBuscaBemSucedida[prefixo];
  const registro = { cep, token, controle: null, promessa: null };
  cepBuscasPendentes[prefixo] = registro;
  mostrarStatusCep(prefixo, 'Buscando endereço pelo CEP…', true);
  atualizarBotaoEnvioCep(prefixo);

  registro.promessa = (async () => {
    try {
      let resultado = cepCacheViaCep.get(cep);
      if (!resultado) {
        try {
          const controle = typeof AbortController !== 'undefined' ? new AbortController() : null;
          registro.controle = controle;
          const relogio = controle ? setTimeout(() => controle.abort(), 8000) : null;
          try {
            const resposta = await fetch(`https://viacep.com.br/ws/${cep}/json/`,
              controle ? { signal: controle.signal } : undefined);
            if (!resposta.ok) throw new Error(`ViaCEP respondeu ${resposta.status}`);
            resultado = interpretarRespostaViaCep(await resposta.json());
          } finally {
            if (relogio) clearTimeout(relogio);
          }
          cepCacheViaCep.set(cep, resultado);
        } catch (e) {
          if (cepBuscaEmAndamento[prefixo] !== token) return { cancelada: true };
          mostrarStatusCep(prefixo,
            'Não consegui buscar o CEP agora. Pode preencher o endereço na mão, sem problema.', false);
          return { encontrado: false, erroBusca: true, endereco: '', bairro: '', cidade: '' };
        }
      }
      // A pessoa já mudou o CEP enquanto buscava: a resposta velha não vale.
      if (cepBuscaEmAndamento[prefixo] !== token) return { cancelada: true };
      const campoCep = document.getElementById(`${prefixo}-cep`);
      if (!campoCep || cepDigitosCliente(campoCep.value) !== cep) return { cancelada: true };
      if (!resultado.encontrado) {
        // CEP trocado para um não encontrado/genérico: o endereço da
        // busca anterior sai, para não ficar misturado com este CEP.
        limparEnderecoAplicadoViaCep(prefixo);
        // Só o CEP geral conhecido de Muriaé (36880-000) não está na
        // base da ViaCEP sem ser erro de digitação: é só preencher na
        // mão. Outro CEP da faixa de Muriaé não encontrado pode estar
        // errado — não ganha o aviso de "CEP geral" nem a certeza de
        // que está certo.
        mostrarStatusCep(prefixo, cep === '36880000'
          ? 'Esse é o CEP geral de Muriaé, sem rua cadastrada. Preencha a rua e o bairro na mão — ou informe o CEP da sua rua para preencher sozinho.'
          : (cep >= '36880000' && cep <= '36889999'
            ? 'CEP não encontrado. Confira os números — esse CEP pode estar errado — ou preencha o endereço na mão.'
            : 'CEP não encontrado. Confira os números ou preencha o endereço na mão.'), false);
        return resultado;
      }
      cepBuscaBemSucedida[prefixo] = true;
      const preenchidos = aplicarEnderecoViaCep(prefixo, resultado, cep);
      if (prefixo === 'ck' && tipoEntregaCheckout() === 'entrega' && resultado.cidade && !cidadeEhMuriaeCliente(resultado.cidade)) {
        // CEP de outra cidade na entrega: preenche o endereço
        // normalmente para a pessoa ver de onde é, mas avisa com
        // clareza que a loja entrega somente em Muriaé. O pedido
        // continua bloqueado (tela e servidor) até um CEP de Muriaé,
        // e trocar para ele reaplica o endereço novo por cima.
        mostrarStatusCep(prefixo,
          `Esse CEP é de ${resultado.cidade}. Preenchemos o endereço, mas nossa loja entrega somente em Muriaé — informe um CEP de Muriaé para concluir o pedido.`, false);
        // Pop-up na tela, para a pessoa não passar batido pelo aviso.
        toast('Com esse endereço não entregamos: nossa loja entrega somente em Muriaé. Informe um CEP de Muriaé para concluir o pedido.', false, 6000);
      } else if (!resultado.endereco && !resultado.bairro) {
        // CEP genérico da cidade (ex.: 36880-000, de Muriaé): a ViaCEP
        // devolve só a cidade, sem rua/bairro. A cidade já foi preenchida
        // acima; avisa para completar rua e bairro na mão, sem tratar
        // como erro de busca.
        mostrarStatusCep(prefixo,
          resultado.cidade
            ? `CEP de ${resultado.cidade} encontrado. Complete a rua e o bairro na mão.`
            : 'CEP encontrado. Complete a rua e o bairro na mão.', false);
      } else if (preenchidos) {
        // Só anuncia preenchido quando preencheu mesmo: campo já
        // igual ao da busca não conta como preenchimento.
        mostrarStatusCep(prefixo,
          'Endereço preenchido pelo CEP. Confira e complete o número (ou marque Sem número).', false);
      } else {
        mostrarStatusCep(prefixo,
          'CEP encontrado. Confira o endereço e complete o número (ou marque Sem número).', false);
      }
      if (prefixo === 'reg') atualizarFaltandoCliente('reg', true);
      if (prefixo === 'perfil') atualizarFaltandoCliente('perfil', false);
      const numero = document.getElementById(`${prefixo}-numero`);
      const rua = document.getElementById(`${prefixo}-endereco`);
      if (primeiraBuscaBemSucedida
        && document.activeElement === campoCep && !resultado.endereco
        && rua && !rua.value.trim()) {
        // CEP genérico: a rua ainda falta, o foco vai para ela.
        rua.focus();
      } else if (primeiraBuscaBemSucedida && preenchidos && numero && !numero.value.trim() && !semNumeroMarcado(prefixo)
        && document.activeElement === campoCep
        && !(prefixo === 'ck' && resultado.cidade && !cidadeEhMuriaeCliente(resultado.cidade))) {
        numero.focus();
      }
      return resultado;
    } finally {
      if (cepBuscasPendentes[prefixo] === registro) {
        delete cepBuscasPendentes[prefixo];
      }
      atualizarBotaoEnvioCep(prefixo);
    }
  })();
  return registro.promessa;
}
// Depois que a busca volta, o Enter no CEP leva ao próximo campo que
// ainda falta no endereço: rua (CEP genérico/não encontrado), número,
// bairro ou cidade. Se o endereço já está completo, vai para o campo
// seguinte do formulário ou para o botão — mas nunca envia sozinho.
function focarProximoCampoEndereco(prefixo) {
  const campoCep = document.getElementById(`${prefixo}-cep`);
  if (!campoCep || document.activeElement !== campoCep) return;
  const cep = cepDigitosCliente(campoCep.value);
  if (cep.length < 8) return;
  if (prefixo === 'ck' && !cepEhMuriaeCliente(cep)) return; // fica para corrigir
  const rua = document.getElementById(`${prefixo}-endereco`);
  if (rua && !rua.value.trim()) { rua.focus(); return; }
  const numero = document.getElementById(`${prefixo}-numero`);
  if (numero && !semNumeroMarcado(prefixo) && !numero.value.trim()) {
    numero.focus();
    return;
  }
  const bairro = document.getElementById(`${prefixo}-bairro`);
  if (bairro && !bairro.value.trim()) { bairro.focus(); return; }
  const cidade = document.getElementById(`${prefixo}-cidade`);
  if (cidade && !cidade.readOnly && !cidade.value.trim()) { cidade.focus(); return; }
  const proximoId = prefixo === 'reg' ? 'reg-senha'
    : prefixo === 'ck' ? 'ck-observacoes' : null;
  const proximo = proximoId ? document.getElementById(proximoId) : null;
  if (proximo) proximo.focus();
  else botaoEnvioEndereco(prefixo)?.focus();
}
async function tratarEnterNoCep(prefixo) {
  const campoCep = document.getElementById(`${prefixo}-cep`);
  if (!campoCep) return;
  const cep = cepDigitosCliente(campoCep.value);
  if (cep.length < 8) {
    mostrarStatusCep(prefixo, 'Digite os 8 dígitos do CEP para buscar o endereço.', false);
    return;
  }
  // Dispara a busca se ainda não foi feita (ou reaproveita a que já
  // está em andamento) e só depois move o foco — sem enviar o form.
  await buscarEnderecoPorCep(prefixo, cep);
  await aguardarBuscaCep(prefixo);
  focarProximoCampoEndereco(prefixo);
}
// Enter dentro do CEP nunca envia o formulário: sem esta trava, a
// pessoa apertava Enter com o CEP completo e o cadastro/perfil/pedido
// salvava antes de a ViaCEP devolver rua, bairro e cidade.
document.addEventListener('keydown', (e) => {
  const prefixo = e.target && CEP_PREFIXOS[e.target.id];
  if (!prefixo || e.key !== 'Enter' || e.isComposing) return;
  e.preventDefault();
  e.stopPropagation();
  tratarEnterNoCep(prefixo);
}, true);
document.addEventListener('input', (e) => {
  const id = e.target && e.target.id;
  if (!id) return;
  const prefixo = CEP_PREFIXOS[id];
  if (!prefixo) return;
  const cep = cepDigitosCliente(e.target.value);
  if (cep.length < 8) {
    cepUltimaBusca[prefixo] = '';
    cancelarBuscaCep(prefixo);
    mostrarStatusCep(prefixo, '', false);
    return;
  }
  // Mesmo CEP redigitado busca de novo e reaplica o endereço por
  // cima do que foi apagado/editado à mão.
  buscarEnderecoPorCep(prefixo, cep);
});
// Fim da busca de endereço por CEP (ViaCEP).

// Telefone guardado -> texto bonito para mostrar (pedidos, lembretes,
// mensagem do WhatsApp): brasileiro vira (32) 98853-2033; outro país
// vira +código número.
function formatarTelefone(valor) {
  const texto = String(valor || '').trim();
  let digitos = texto.replace(/\D/g, '');
  if (digitos.startsWith('00')) digitos = digitos.slice(2);
  if (!digitos) return String(valor || '');
  // Idem ao preencher: 55 só no antigo brasileiro válido; estrangeiro
  // de 11 dígitos não vira brasileiro na tela.
  const internacional = texto.startsWith('+') || texto.startsWith('00');
  if (!internacional && (digitos.length === 10 || digitos.length === 11)
    && telefoneBrasileiroValidoCliente(digitos)) {
    digitos = `55${digitos}`;
  }
  // Registro antigo com zero de tronco mostra o número de verdade,
  // igual ao preencher o campo.
  if (/^550\d{11}$/.test(digitos)
      && telefoneBrasileiroValidoCliente(digitos.slice(3))) {
    digitos = `55${digitos.slice(3)}`;
  }
  if (digitos.startsWith('55') && (digitos.length === 12 || digitos.length === 13)) {
    return mascaraTelefoneBrasil(digitos.slice(2));
  }
  const pais = [...PAISES_TELEFONE].sort((a, b) => b[0].length - a[0].length)
    .find(([codigo]) => digitos.startsWith(codigo) && digitos.length > codigo.length + 5);
  if (pais) return `+${pais[0]} ${digitos.slice(pais[0].length)}`;
  return `+${digitos}`;
}

let config = { taxa_entrega: 7, frete_gratis_acima: 100, formas_pagamento: ['Pix', 'Dinheiro', 'Cartão'], whatsapp: '5532988532033' };
let categorias = [];
// A faixa só sabe dizer "categoria não encontrada" depois de uma
// carga de categorias que deu certo: falha de rede na abertura não
// pode condenar um link válido nem deixar só "Todas" a sessão toda
// (a recarga silenciosa tenta de novo — ver recarregarCategorias).
let categoriasCarregadas = false;
let produtos = [];
let secoesHomeDados = null; // seções da home prontas do servidor (etapa 3)
let totalGrade = 0; // total do filtro atual da grade (contador)
let paginaGrade = 1;
let categoriaFiltro = '';
let somenteOfertas = false; // vitrine filtrada: só os produtos em promoção agora
// Filtro que produziu a grade que está na tela (busca/categoria/
// ofertas da última carga que valeu). É ele — não o campo de busca
// digitado depois, nem o filtro já trocado para a próxima tela —
// que diz a qual endereço a grade guardada pertence.
let filtroGradeAtual = null;
// Filtro da última tentativa de carga da grade (a que o título e o
// endereço já anunciam). Se a rede falhar, é ELE que o "Tentar de
// novo" repete — antes o botão recarregava a grade anterior
// (manterFiltro) sob o título/endereço da busca nova. Também é ele
// que a faixa de categorias marca: termo digitado e não enviado no
// campo não apaga a marca da categoria aberta ao redesenhar.
let filtroTentativaGrade = null;
function filtrosGradeIguais(a, b) {
  if (!a || !b) return false;
  return String(a.busca || '') === String(b.busca || '')
    && String(a.categoriaFiltro || '') === String(b.categoriaFiltro || '')
    && !!a.somenteOfertas === !!b.somenteOfertas;
}
// Busca sem palavra válida ("para", "!!!"): o servidor devolve
// nenhum resultado com este aviso, para a tela explicar em vez de
// só dizer que não achou nada.
let buscaSemPalavraValida = false;
let voceQuisDizerBusca = '';
// Grade já carregada por endereço: voltar do produto devolve as
// páginas do "Mostrar mais" e a posição, em vez de recarregar só a
// primeira página e perder onde a pessoa estava.
const gradeGuardadaPorRota = new Map();
// Produto cujo cartão deve receber o foco ao voltar do detalhe
// (botão voltar do navegador, Esc ou "Voltar à loja"): a grade é
// redesenhada na volta e o cartão antigo some do DOM, então o foco
// é devolvido ao cartão novo do mesmo produto, depois do desenho.
let focoCartaoPendenteId = null;
let produtoIdAntesDetalhe = null;
function focarCartaoPendente() {
  if (!focoCartaoPendenteId) return;
  const viewLoja = document.getElementById('view-loja');
  if (!viewLoja || viewLoja.hidden) return;
  const cartoes = [...document.querySelectorAll(
    `#produtos [data-produto-id="${focoCartaoPendenteId}"], `
    + `#secoes-categorias [data-produto-id="${focoCartaoPendenteId}"]`)];
  const cartao = cartoes.find((c) => c.offsetParent !== null) || cartoes[0];
  if (cartao) {
    focoCartaoPendenteId = null;
    elementoAntesDetalhe = null;
    produtoIdAntesDetalhe = null;
    cartao.focus({ preventScroll: true });
    return;
  }
  // Grade ainda carregando: espera o desenho de verdade. Carregou e
  // o produto não está mais na lista (saiu do ar, filtro mudou): o
  // foco vai para o título da lista, nunca para o corpo da página.
  if (!carregandoProdutos) {
    focoCartaoPendenteId = null;
    elementoAntesDetalhe = null;
    produtoIdAntesDetalhe = null;
    const titulo = document.getElementById('titulo-produtos');
    if (titulo) {
      if (!titulo.hasAttribute('tabindex')) titulo.setAttribute('tabindex', '-1');
      titulo.focus({ preventScroll: true });
    }
  }
}
// Opções guardadas num item antigo do carrinho (produto que ganhou
// opções depois de entrar no carrinho): só valem se vierem no formato
// que a conferência grava — id inteiro, rótulo texto, preço e estoque
// números sãos. Opção torta sai da lista; se nenhuma sobrar, o item
// volta a ser conferido no servidor em vez de mostrar seletor quebrado.
function interpretarOpcoesCarrinhoSalvo(bruto) {
  if (!Array.isArray(bruto)) return [];
  const porId = new Map();
  for (const opcao of bruto.slice(0, 100)) {
    if (!opcao || typeof opcao !== 'object' || Array.isArray(opcao)) continue;
    const id = Number(opcao.id);
    const preco = Number(opcao.preco);
    const estoque = Math.floor(Number(opcao.estoque));
    if (!Number.isInteger(id) || id < 1 || porId.has(id)) continue;
    if (!Number.isFinite(preco) || preco < 0) continue;
    if (!Number.isFinite(estoque) || estoque < 0) continue;
    const promo = opcao.preco_promocional == null
      ? null : Number(opcao.preco_promocional);
    porId.set(id, {
      id,
      rotulo: typeof opcao.rotulo === 'string' ? opcao.rotulo.slice(0, 120) : '',
      preco,
      estoque,
      preco_promocional: Number.isFinite(promo) && promo >= 0 ? promo : null,
      promo_inicio: typeof opcao.promo_inicio === 'string' ? opcao.promo_inicio : null,
      promo_fim: typeof opcao.promo_fim === 'string' ? opcao.promo_fim : null,
      em_promocao: typeof opcao.em_promocao === 'boolean' ? opcao.em_promocao : null,
    });
  }
  return [...porId.values()];
}
// Carrinho salvo no navegador: conteúdo corrompido ou de formato
// antigo não pode quebrar a loja inteira. Só entra item válido —
// produto com id inteiro, quantidade inteira de 1 em diante (fração
// vira o inteiro de baixo, zero/negativo/texto sai) — e repetidos do
// mesmo produto/opção somam numa linha só. O aviso de que falta
// escolher opção (precisa_opcao/opcoes_disponiveis) e o estoque da
// última conferência SOBREVIVEM à leitura: sem isso, sincronizar com
// outra aba (ou recarregar) apagava as opções do item antigo e ele
// ficava travado no carrinho, sem seletor e sem fechar o pedido.
function interpretarCarrinhoSalvo(brutoTexto) {
  let bruto = null;
  try { bruto = JSON.parse(brutoTexto || '[]'); }
  catch (e) { bruto = null; }
  if (!Array.isArray(bruto)) return [];
  const porChave = new Map();
  for (const item of bruto) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const produtoId = Number(item.produto_id);
    if (!Number.isInteger(produtoId) || produtoId < 1) continue;
    const quantidade = Math.floor(Number(item.quantidade));
    if (!Number.isFinite(quantidade) || quantidade < 1) continue;
    const varianteId = Number(item.variante_id);
    const variante = Number.isInteger(varianteId) && varianteId >= 1 ? varianteId : null;
    const chave = `${produtoId}|${variante || ''}`;
    const preco = Number(item.preco);
    const opcoes = variante ? [] : interpretarOpcoesCarrinhoSalvo(item.opcoes_disponiveis);
    // O aviso fica mesmo se as opções guardadas vierem inválidas:
    // a conferência repõe as opções, e o checkout não fecha sem a
    // escolha enquanto isso.
    const precisaOpcao = !variante && item.precisa_opcao === true;
    const estoqueConhecido = Math.floor(Number(item.estoque_conhecido));
    const existente = porChave.get(chave);
    if (existente) {
      existente.quantidade = Math.min(999, existente.quantidade + quantidade);
      // Repetido somando: as opções/estoque de qualquer uma das
      // cópias valem, para a soma não apagar o seletor do item.
      if (precisaOpcao && !existente.precisa_opcao) {
        existente.precisa_opcao = true;
        existente.opcoes_disponiveis = opcoes;
      }
      if (Number.isFinite(estoqueConhecido) && estoqueConhecido >= 0
        && existente.estoque_conhecido == null) {
        existente.estoque_conhecido = estoqueConhecido;
      }
      if (item.indisponivel === true) existente.indisponivel = true;
    } else {
      const novo = {
        produto_id: produtoId,
        variante_id: variante,
        variante_rotulo: typeof item.variante_rotulo === 'string' ? item.variante_rotulo : '',
        nome: typeof item.nome === 'string' ? item.nome : '',
        preco: Number.isFinite(preco) && preco >= 0 ? preco : 0,
        quantidade: Math.min(999, quantidade),
      };
      if (precisaOpcao) {
        novo.precisa_opcao = true;
        novo.opcoes_disponiveis = opcoes;
      }
      if (Number.isFinite(estoqueConhecido) && estoqueConhecido >= 0) {
        novo.estoque_conhecido = estoqueConhecido;
      }
      // A marca de indisponível (produto fora do ar) sobrevive ao
      // recarregar: sem ela o item voltava somando no total.
      if (item.indisponivel === true) novo.indisponivel = true;
      porChave.set(chave, novo);
    }
  }
  return [...porChave.values()];
}
let carrinho = interpretarCarrinhoSalvo(
  (() => { try { return localStorage.getItem('carrinho'); } catch (e) { return null; } })());
// Última versão do carrinho que ESTA aba conhece (a que ela salvou ou
// a que adotou de outra aba). Se o guardado no navegador for outro, o
// carrinho mudou em outra aba e esta aba adota o novo antes de mexer
// — sem isso, salvar daqui apagava o que a outra aba tinha adicionado.
let carrinhoConhecido = JSON.stringify(carrinho);

// Teto do servidor para o pedido e para o espelho do carrinho:
// 100 itens DIFERENTES (produto+opção). Sem trava na tela, o 101º
// entrava, o pedido era recusado só no fim e o espelho do cliente
// logado ficava com a composição velha em silêncio (o PUT voltava
// 400 e a sincronização engolia). Adicionar item novo com o
// carrinho cheio avisa na hora, nomeando quantos tirar.
const LIMITE_ITENS_DIFERENTES_CARRINHO = 100;
let ultimoAvisoCarrinhoAcimaLimite = '';
function podeAdicionarItemDiferenteCarrinho() {
  if (carrinho.length < LIMITE_ITENS_DIFERENTES_CARRINHO) return true;
  const tirar = carrinho.length - LIMITE_ITENS_DIFERENTES_CARRINHO + 1;
  toast(`Seu carrinho já tem ${carrinho.length} itens diferentes, `
    + `o máximo é ${LIMITE_ITENS_DIFERENTES_CARRINHO}. Tire pelo menos `
    + `${tirar} ${tirar === 1 ? 'item' : 'itens'} do carrinho para adicionar este.`,
  false, 9000, { rotulo: 'Ver carrinho', aoClicar: abrirCarrinho });
  return false;
}
// Carrinho que já passou do teto por outro caminho (mescla de outro
// aparelho, outra aba, carrinho salvo antigo): avisa nomeando o
// excesso, uma vez por composição — nunca em silêncio, nunca em
// enxurrada a cada sincronização.
function avisarCarrinhoAcimaLimite() {
  const excesso = carrinho.length - LIMITE_ITENS_DIFERENTES_CARRINHO;
  if (excesso <= 0) { ultimoAvisoCarrinhoAcimaLimite = ''; return false; }
  const assinatura = `${carrinho.length}|${carrinhoConhecido}`;
  if (assinatura === ultimoAvisoCarrinhoAcimaLimite) return true;
  ultimoAvisoCarrinhoAcimaLimite = assinatura;
  toast(`Seu carrinho tem ${carrinho.length} itens diferentes, `
    + `o máximo é ${LIMITE_ITENS_DIFERENTES_CARRINHO}. Tire pelo menos `
    + `${excesso} ${excesso === 1 ? 'item' : 'itens'} para conseguir fechar o pedido.`,
  false, 10000, { rotulo: 'Ver carrinho', aoClicar: abrirCarrinho });
  return true;
}

const tokenCliente = () => localStorage.getItem('token_cliente');
const tokenAdmin = () => localStorage.getItem('token_admin');

// Nome do cliente guardado só para o menu já nascer mostrando o nome
// da pessoa, sem "Olá", sem esperar uma nova consulta. Ele acompanha a
// sessão: entra/atualiza com o login e o perfil, e sai junto ao
// deslogar ou ao trocar para o login de lojista.
let tokenNomeClienteBuscado = '';
function nomeClienteSalvo() {
  return String(localStorage.getItem('nome_cliente') || '').trim();
}
function guardarNomeCliente(nome) {
  const limpo = String(nome || '').trim();
  if (limpo) localStorage.setItem('nome_cliente', limpo);
  else localStorage.removeItem('nome_cliente');
  atualizarBotaoConta();
}
function limparNomeCliente() {
  localStorage.removeItem('nome_cliente');
  tokenNomeClienteBuscado = '';
}

// ---------------------------------------------------------------------------
// Um login por vez neste navegador: ou cliente ou lojista, nunca os
// dois juntos (pedido do dono — os dois abertos confundiam). Entrar
// de um lado encerra a sessão do outro, com aviso do que aconteceu;
// cadastro de cliente também conta como entrar. Aqui só se mexe na
// sessão guardada neste navegador e na tela — o servidor continua
// conferindo cada token do seu lado.
// ---------------------------------------------------------------------------
// Fecha o olho de mostrar senha de um campo: volta para
// type="password", tira o estado "mostrando" do botão e restaura o
// aria-label. Campo de senha é reconhecido pelo dataset que
// ligarOlhosSenha marca (com o olho aberto o type vira "text", então
// o type sozinho não diz mais que é senha).
function fecharOlhoSenha(campo) {
  if (!campo || campo.dataset.senha !== '1') return;
  campo.type = 'password';
  const botao = campo.closest('.campo-senha')?.querySelector('.btn-olho');
  if (botao) {
    botao.classList.remove('mostrando');
    botao.setAttribute('aria-label', 'Mostrar senha');
    botao.setAttribute('aria-pressed', 'false');
  }
}
function fecharOlhosSenhaDoFormulario(form) {
  if (!form) return;
  form.querySelectorAll('input[data-senha="1"]').forEach(fecharOlhoSenha);
}
// Foto dos campos ao enviar um formulário que limpa no sucesso
// (adicionar lojista, trocar e-mail/senha): o reset inteiro
// apagava o que a pessoa digitou durante o salvamento lento —
// ex.: já preenchendo o próximo lojista. Só limpa o campo que
// continua igual ao enviado; o mexido durante a espera fica.
function fotoFormulario(form) {
  if (!form) return [];
  return [...form.querySelectorAll('input, select, textarea')]
    .map((campo) => ({ campo, valor: campo.value, marcado: campo.checked }));
}
function limparFormularioSeNaoMexeu(form, foto) {
  for (const { campo, valor, marcado } of foto || []) {
    if (campo.value !== valor || campo.checked !== marcado) continue;
    if (campo.classList.contains('pais-telefone')) campo.value = '55';
    else if (campo.type === 'checkbox' || campo.type === 'radio') {
      campo.checked = campo.defaultChecked;
    } else campo.value = '';
    fecharOlhoSenha(campo);
    esconderAvisoSenha(campo);
  }
}
function esconderAvisoSenha(campo) {
  if (!campo || !campo.id) return;
  const aviso = document.getElementById(`${campo.id}-aviso`);
  if (aviso) { aviso.textContent = ''; aviso.hidden = true; }
}
function limparCamposPorId(ids) {
  for (const id of ids) {
    const campo = document.getElementById(id);
    if (!campo) continue;
    if (campo.type === 'checkbox') campo.checked = false;
    else campo.value = '';
    // Senha limpa não fica visível: o olho fecha junto (sair da conta
    // com o olho aberto não deixa o próximo ver o campo em texto) e
    // o aviso de Caps Lock/espaço da senha antiga some junto.
    fecharOlhoSenha(campo);
    esconderAvisoSenha(campo);
    campo.classList.remove('campo-faltando');
    campo.removeAttribute('aria-invalid');
  }
}
function limparConteudoPorId(ids) {
  for (const id of ids) {
    const el = document.getElementById(id);
    if (el) { el.innerHTML = ''; el.textContent = ''; }
  }
}
// Dados da conta anterior não sobrevivem à troca de login neste
// aparelho: pedidos, perfil e checkout saem do DOM ao encerrar a
// sessão, para o próximo cliente não ver (nem reaproveitar) nada do
// anterior. O carrinho fica — é da loja, não da conta.
// Com preservarCheckout (sessão que expirou NO MEIO da compra), o
// que a pessoa já digitou no checkout fica — ela continua como
// convidada ou entra de novo — mas pedidos/perfil/cadastro da conta
// saem do DOM do mesmo jeito: antes esse caminho só removia o token
// e os dados da conta seguiam escondidos na página, neste aparelho
// compartilhado, para quem abrisse a conta depois.
function limparDadosClienteDOM(opcoes = {}) {
  const preservarCheckout = !!opcoes.preservarCheckout;
  // Rascunho de Meus dados NÃO morre nesta limpeza: sessão que
  // expirou no meio da edição (ou troca para o lojista) mantém o
  // rascunho preso ao id da conta, na sessão, para voltar quando a
  // MESMA conta entrar de novo — outra conta nunca o restaura (e o
  // apaga ao tentar). Só o Sair confirmado pela pessoa, que já
  // perguntou sobre as alterações não salvas, descarta de verdade
  // (descartarRascunhoPerfil). Chave literal: esta limpeza roda
  // antes de a constante do rascunho ser definida no arquivo.
  if (opcoes.descartarRascunhoPerfil) {
    rascunhoPerfilCliente = null;
    try {
      sessionStorage.removeItem('rascunho_perfil_cliente');
    } catch (e) { /* segue */ }
  }
  // Rascunho de cadastro (sem senha) também sai com a conta: quem
  // entrou/saiu neste aparelho não deixa nome/endereço digitados
  // para a próxima pessoa abrir o Criar conta e ver.
  try {
    sessionStorage.removeItem('rascunho_cadastro_cliente');
  } catch (e) { /* segue */ }
  tokenPerfilClienteTela = '';
  // Busca de Meus pedidos ainda na esperinha (debounce) morre com a
  // sessão: disparar depois do Sair batia sem token, recebia 401 e
  // mostrava "sessão expirou" para quem acabou de sair de propósito.
  clearTimeout(timerBuscaMeusPedidos);
  timerBuscaMeusPedidos = null;
  listaMeusPedidos = [];
  totalMeusPedidos = 0;
  temMaisMeusPedidos = false;
  erroMeusPedidos = false;
  paginaMeusPedidos = 1;
  seqMeusPedidos++; // página em voo da conta anterior não volta à tela
  limparConteudoPorId(['meus-pedidos', 'contador-meus-pedidos']);
  limparCamposPorId([
    'login-email', 'login-senha',
    'reg-nome', 'reg-email', 'reg-telefone', 'reg-cep', 'reg-endereco',
    'reg-numero', 'reg-sem-numero', 'reg-bairro', 'reg-cidade',
    'reg-complemento', 'reg-referencia', 'reg-senha',
    'reg-confirmar-senha',
    'busca-meus-pedidos', 'status-meus-pedidos',
    'perfil-nome', 'perfil-telefone', 'perfil-cep', 'perfil-endereco',
    'perfil-numero', 'perfil-sem-numero', 'perfil-bairro', 'perfil-cidade',
    'perfil-complemento', 'perfil-referencia',
    'perfil-novo-email', 'perfil-confirmar-novo-email',
    'perfil-email-senha', 'perfil-senha-atual',
    'perfil-nova-senha', 'perfil-confirmar-senha',
    ...(preservarCheckout ? [] : [
      'ck-nome', 'ck-telefone', 'ck-cep', 'ck-endereco', 'ck-numero',
      'ck-sem-numero', 'ck-bairro', 'ck-complemento', 'ck-referencia',
      'ck-observacoes', 'ck-troco',
    ]),
  ]);
  if (!preservarCheckout) {
    const campoTroco = document.getElementById('ck-troco-campo');
    if (campoTroco) campoTroco.hidden = true;
  }
  atualizarPreviasDinheiro();
  for (const id of ['reg-telefone', 'perfil-telefone',
    ...(preservarCheckout ? [] : ['ck-telefone'])]) {
    const seletor = seletorPaisDoCampo(id);
    if (seletor) seletor.value = '55';
  }
  for (const prefixo of ['reg', 'perfil',
    ...(preservarCheckout ? [] : ['ck'])]) {
    cancelarBuscaCep(prefixo);
    cepUltimaBusca[prefixo] = '';
    delete cepBuscaBemSucedida[prefixo];
    delete cepEnderecoAplicado[prefixo];
    mostrarStatusCep(prefixo, '', false);
    const numero = document.getElementById(`${prefixo}-numero`);
    if (numero) numero.disabled = false;
    const faltando = document.getElementById(`${prefixo}-faltando`);
    if (faltando) { faltando.textContent = ''; faltando.hidden = true; }
  }
  const ckCidade = document.getElementById('ck-cidade');
  if (ckCidade && !preservarCheckout) ckCidade.value = 'Muriaé';
  document.getElementById('perfil-email-atual').textContent = '';
  document.getElementById('conta-titulo').textContent = 'Minha conta';
  const avisoEndereco = document.getElementById('ck-aviso-endereco');
  if (avisoEndereco) { avisoEndereco.innerHTML = ''; avisoEndereco.hidden = true; }
  if (!preservarCheckout) {
    checkoutAguardandoLogin = false;
    checkoutAguardandoLoginDesde = 0;
    // Só a memória desta aba: a chave guardada da compra continua
    // valendo para outra aba confirmando a mesma compra.
    chavePedidoAtual = null;
    assinaturaPedidoAtual = '';
  }
  limparConteudoPorId(['conf-numero', 'conf-resumo']);
  const btnWhats = document.getElementById('btn-whatsapp');
  if (btnWhats) btnWhats.removeAttribute('href');
  // Link de WhatsApp pendente é da conta anterior: não recupera
  // para quem entrar depois neste aparelho. Idem o rascunho do
  // checkout do convidado e a forma de pagamento escolhida.
  try { sessionStorage.removeItem('whatsapp_pedido_pendente'); } catch (e) { /* segue */ }
  if (!preservarCheckout) {
    try { sessionStorage.removeItem('rascunho_checkout_convidado'); } catch (e) { /* segue */ }
    const selPagamentoLimpeza = document.getElementById('ck-pagamento');
    if (selPagamentoLimpeza) selPagamentoLimpeza.value = '';
    // Idem ao pós-pedido: a próxima pessoa neste aparelho não herda
    // Retirada escolhida pela conta anterior.
    voltarTipoRecebimentoParaEntrega();
  }
  document.getElementById('confirmacao-backdrop').hidden = true;
  if (!preservarCheckout) {
    document.getElementById('checkout-backdrop').hidden = true;
  }
}
// Idem no lojista: listas com dados de cliente, perfil, configurações
// e o banner de WhatsApp de andamento saem do DOM ao sair — o banner
// com telefone do cliente não fica esperando o próximo login.
// `descartarRascunho` só no Sair confirmado (que avisa a perda):
// sessão expirada/troca de login preserva o rascunho guardado na
// sessão, preso à conta — ele volta ao entrar de novo na mesma
// conta e é apagado se outra conta entrar neste aparelho.
function limparDadosAdminDOM(opcoes = {}) {
  listaPedidosAdmin = [];
  totalPedidosAdmin = 0;
  temMaisPedidosAdmin = false;
  paginaPedidosAdmin = 1;
  seqPedidosAdmin++;
  seqAdminProdutos++;
  seqEditarProdutoAdmin++; // abertura em voo não repovoa após o Sair
  seqCategoriaAberta++;
  categoriasAdmin = [];
  categoriasAdminCarregadas = false;
  produtosAdminCache.clear();
  produtosAdminCarregados = [];
  paginaAdminProdutos = 1;
  cursorAdminProdutos = null;
  cursorAdminProdutosDisponivel = false;
  totalAdminProdutos = 0;
  totalGeralAdmin = 0;
  semFotoTotalAdmin = 0;
  contagensCategoriasAdmin = {};
  semCategoriaTotalAdmin = 0;
  buscaAdmin = '';
  filtroSemFotoAdmin = false;
  selecionadosAdmin.clear();
  categoriaAbertaAdmin = null;
  produtosCategoriaAberta = [];
  totalCategoriaAberta = 0;
  erroCategoriaAberta = false;
  paginaCategoriaAberta = 1;
  cursorCategoriaAberta = null;
  cursorCategoriaAbertaDisponivel = false;
  selecionadosCategoriaAdmin.clear();
  edicaoMassaCategoriaAberta = false;
  camposMassaCategoriaAdmin = { categoria: '', ativo: '', preco: '', estoque: '' };
  equipeAdmin = [];
  // Carga/salvamento em voo de Equipe/Config/Perfil da conta que
  // saiu não repovoa o painel do próximo login neste aparelho.
  seqEquipeAdmin++;
  seqConfigAdmin++;
  seqPerfilAdmin++;
  seqPausasConfig++;
  pausasConfigLidas = null;
  configAdminLida = null;
  rascunhoConfigAdmin = null;
  perfilAdminLido = null;
  rascunhoPerfilAdmin = null;
  rascunhoEquipeAdmin = null;
  if (opcoes.descartarRascunho) {
    try { sessionStorage.removeItem(CHAVE_RASCUNHO_ADMIN); } catch (e) { /* segue */ }
    try { sessionStorage.removeItem(CHAVE_RASCUNHO_PRODUTOS_ADMIN); } catch (e) { /* segue */ }
  }
  rascunhoProdutosAdminMemoria = null;
  iconeNovaCategoriaPendenteAdmin = null;
  // Ícone escolhido para a nova categoria também volta ao padrão:
  // outra conta neste aparelho não herda a escolha de quem saiu.
  const seletorIconeNovaSair = document.getElementById('nova-categoria-icone');
  if (seletorIconeNovaSair && seletorIconeNovaSair.options.length) {
    seletorIconeNovaSair.value = 'paw';
  }
  abaAdminAtual = null;
  // Horário de funcionamento volta ao padrão e as listas somem do
  // DOM: pausa/edição do lojista que saiu não aparece para o próximo.
  horariosConfigEstado = normalizarHorariosCliente(null);
  datasFechadasConfigEstado = normalizarDatasFechadasCliente(null);
  especiaisConfigEstado = normalizarHorariosEspeciaisCliente(null);
  abaHorarioConfigAtual = 'horarios';
  diaHorarioAbertoConfig = null;
  feriadoAbertoConfig = null;
  feriadoEdicaoConfig = null;
  outraDataPendenteConfig = null;
  formularioOutraDataAbertoConfig = false;
  const formOutraData = document.getElementById('form-outra-data-config');
  if (formOutraData) formOutraData.hidden = true;
  const btnOutraData = document.getElementById('btn-outra-data-config');
  if (btnOutraData) btnOutraData.setAttribute('aria-expanded', 'false');
  const badgePausas = document.getElementById('badge-aba-pausas');
  if (badgePausas) badgePausas.hidden = true;
  solicitacoesAdmin = { itens: [], total: 0, temMais: false, cursor: null };
  assinaturaEquipeAdmin = '';
  fotosQuebradasAdmin.clear();
  fotosQuebradasQuando.clear();
  // Verificação de fotos em andamento morre com a sessão: não
  // repovoa as marcas acima nem trava o botão para o próximo login.
  seqVerificandoFotosAdmin++;
  verificandoFotosAdmin = false;
  const btnVerificarFotos = document.getElementById('btn-verificar-fotos');
  if (btnVerificarFotos) btnVerificarFotos.textContent = 'Verificar todas as fotos';
  clearTimeout(timerBuscaAdmin);
  clearTimeout(timerBuscaPedidosAdmin);
  window._produtosAdmin = [];
  window._lembretesAdmin = [];
  window._carrinhosAdmin = [];
  totalLembretesAdmin = 0;
  totalGeralLembretesAdmin = 0;
  temMaisLembretesAdmin = false;
  cursorLembretesAdmin = null;
  clearTimeout(timerBuscaLembretesAdmin);
  totalCarrinhosAdmin = 0;
  totalGeralCarrinhosAdmin = 0;
  temMaisCarrinhosAdmin = false;
  cursorCarrinhosAdmin = null;
  clearTimeout(timerBuscaCarrinhosAdmin);
  listaClientesAdmin = [];
  paginaClientesAdmin = 1;
  totalClientesAdmin = 0;
  temMaisClientesAdmin = false;
  seqClientesAdmin++;
  clienteAbertoAdmin = null;
  detalheClienteAdmin = null;
  seqDetalheClienteAdmin++;
  clearTimeout(timerBuscaClientesAdmin);
  limparConteudoPorId([
    'lista-produtos-admin', 'lista-categorias-admin', 'lista-pedidos-admin',
    'lista-lembretes-admin', 'lista-carrinhos-admin', 'lista-clientes-admin',
    'lista-solicitacoes', 'lista-equipe',
    'lista-dias-horario', 'lista-feriados-config', 'pausa-atual-config',
    'contador-tab-produtos', 'contador-tab-categorias',
    'contador-tab-pedidos', 'contador-tab-lembretes',
    'contador-tab-carrinhos', 'contador-tab-clientes', 'contador-tab-equipe',
    'contador-admin-produtos', 'contador-pedidos-admin', 'contador-clientes-admin',
    'contador-lembretes-admin', 'contador-carrinhos-admin',
    'contador-selecionados',
    'admin-quem', 'perfil-admin-email-atual', 'perfil-admin-papel',
    'aviso-whats-status-detalhe',
  ]);
  limparCamposPorId([
    'admin-email', 'admin-senha',
    'sol-nome', 'sol-email', 'sol-telefone', 'sol-senha', 'sol-confirmar-senha',
    'busca-admin', 'busca-pedidos-admin', 'status-pedidos-admin', 'busca-clientes-admin',
    'busca-lembretes-admin', 'busca-carrinhos-admin',
    'nova-categoria', 'nova-categoria-ordem', 'cfg-taxa', 'cfg-gratis',
    'cfg-pag-pix', 'cfg-pag-dinheiro', 'cfg-pag-cartao',
    'cfg-whatsapp', 'cfg-endereco-loja', 'cfg-senha-atual', 'equipe-senha-atual',
    'pausa-inicio', 'pausa-fim', 'pausa-motivo',
    'outra-data-config',
    'eq-nome', 'eq-email', 'eq-telefone', 'eq-senha', 'eq-confirmar-senha',
    'perfil-admin-nome', 'perfil-admin-telefone', 'perfil-admin-novo-email',
    'perfil-admin-confirmar-novo-email',
    'perfil-admin-email-senha', 'perfil-admin-senha-atual',
    'perfil-admin-nova-senha', 'perfil-admin-confirmar-senha',
  ]);
  for (const id of ['sol-telefone', 'cfg-whatsapp', 'eq-telefone', 'perfil-admin-telefone']) {
    const seletor = seletorPaisDoCampo(id);
    if (seletor) seletor.value = '55';
  }
  // Formulário de produto, edição em massa e barra de seleção voltam
  // ao estado inicial: produto aberto para edição, campos de massa e
  // seleção de um lojista não aparecem para o próximo que entrar.
  limparFormProduto();
  fecharEdicaoMassa();
  const barra = document.getElementById('barra-exclusao');
  if (barra) barra.hidden = true;
  const selecionarTodos = document.getElementById('selecionar-todos');
  if (selecionarTodos) {
    selecionarTodos.checked = false;
    selecionarTodos.indeterminate = false;
  }
  for (const id of ['btn-excluir-selecionados', 'btn-editar-selecionados', 'btn-limpar-selecao']) {
    const botao = document.getElementById(id);
    if (botao) botao.disabled = true;
  }
  const btnExcluir = document.getElementById('btn-excluir-selecionados');
  if (btnExcluir) btnExcluir.textContent = 'Excluir selecionados';
  const btnEditar = document.getElementById('btn-editar-selecionados');
  if (btnEditar) btnEditar.textContent = 'Editar selecionados';
  const btnSemFoto = document.getElementById('btn-filtro-sem-foto');
  if (btnSemFoto) {
    btnSemFoto.textContent = 'Sem foto';
    btnSemFoto.classList.remove('ativo');
    btnSemFoto.setAttribute('aria-pressed', 'false');
  }
  // Aviso das datas fechadas e marca de "já carregou" também saem:
  // o próximo login não herda aviso nem pula o "Carregando…" da
  // primeira abertura de Config/Equipe/Perfil.
  const avisoDatas = document.getElementById('cfg-aviso-datas-fechadas');
  if (avisoDatas) { avisoDatas.textContent = ''; avisoDatas.hidden = true; }
  for (const id of ['lista-equipe', 'lista-solicitacoes', 'aba-config', 'aba-perfil']) {
    const el = document.getElementById(id);
    if (el) {
      delete el.dataset.carregadoUmaVez;
      el.classList.remove('recarregando-lista', 'carregando-primeira');
      el.removeAttribute('aria-busy');
    }
  }
  for (const id of ['cfg-somente-total', 'solicitacoes-card', 'equipe-adicionar-card']) {
    const el = document.getElementById(id);
    if (el) el.hidden = true;
  }
  // Volta para a primeira aba sem carregar nada (sem token aqui).
  document.querySelectorAll('.tab[data-tab]').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === 'produtos');
  });
  for (const nome of ['produtos', 'categorias', 'pedidos', 'lembretes', 'carrinhos', 'clientes', 'config', 'equipe', 'perfil']) {
    const aba = document.getElementById(`aba-${nome}`);
    if (aba) aba.hidden = nome !== 'produtos';
  }
  atualizarPreviasDinheiro();
  ofertasWhatsStatus = [];
  clearTimeout(timerExpirarOfertasWhats);
  timerExpirarOfertasWhats = null;
  assinaturaPedidosAdmin = '';
  assinaturaLembretesAdmin = '';
  assinaturaCarrinhosAdmin = '';
  // Carga em voo de antes do Sair não repovoa o painel oculto.
  seqPedidosAdmin++;
  seqLembretesAdmin++;
  seqCarrinhosAdmin++;
  renderOfertasWhatsStatus();
}
function revogarSessaoNoServidor(caminho, token) {
  if (!token) return;
  // Fire-and-forget com keepalive: a tela sai na hora, o servidor
  // revoga o token desta sessão mesmo se a página fechar.
  try {
    fetch(caminho, {
      method: 'POST', keepalive: true,
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => {});
  } catch { /* sem rede: sessão local já saiu */ }
}
let rascunhoAdminPreservadoNaSaida = false;
function capturarRascunhosAdminAntesDeSair() {
  // Edição ainda na tela vira rascunho preso à conta ANTES de o
  // token sair (igual ao cliente): sessão expirada com o painel
  // aberto não apaga o digitado sem aviso. Só captura o que está
  // sujo na tela — tela limpa não apaga rascunho guardado na
  // sessão ainda não restaurado.
  if (!tokenAdmin()) return false;
  if (abaAdminAtual === 'config') capturarRascunhoConfigAdmin();
  if (abaAdminAtual === 'perfil') capturarRascunhoPerfilAdmin();
  // Só captura com algo digitado: campos vazios com rascunho F5
  // ainda não aplicado (aba Equipe nunca aberta) não apagam o
  // rascunho guardado.
  if (['eq-nome', 'eq-email', 'eq-telefone'].some(
    (id) => (document.getElementById(id)?.value || '').trim())) {
    capturarRascunhoEquipeAdmin();
  }
  const massaSuja = ['massa-categoria', 'massa-ativo', 'massa-preco',
    'massa-estoque'].some(
    (id) => (document.getElementById(id)?.value || '').trim() !== '');
  const novaCategoriaSuja = !!(
    (document.getElementById('nova-categoria')?.value || '').trim()
    || (document.getElementById('nova-categoria-ordem')?.value || '').trim()
    || ((document.getElementById('nova-categoria-icone')?.value
      || iconeNovaCategoriaPendenteAdmin || 'paw') !== 'paw'));
  const massaCategoriaSuja = Object.values(camposMassaCategoriaAdmin || {})
    .some((v) => String(v).trim() !== '');
  if (!document.getElementById('admin-panel')?.hidden
      && (formProdutoSujo() || massaSuja || novaCategoriaSuja
        || massaCategoriaSuja)) {
    capturarRascunhosProdutosAdmin();
  }
  try {
    return !!(sessionStorage.getItem(CHAVE_RASCUNHO_ADMIN)
      || sessionStorage.getItem(CHAVE_RASCUNHO_PRODUTOS_ADMIN));
  } catch (e) {
    return !!(rascunhoConfigAdmin || rascunhoPerfilAdmin
      || rascunhoEquipeAdmin || rascunhoProdutosAdminMemoria);
  }
}
function encerrarSessaoAdmin(revogar = false, opcoes = {}) {
  const tinha = !!tokenAdmin();
  rascunhoAdminPreservadoNaSaida = tinha && !opcoes.descartarRascunho
    ? capturarRascunhosAdminAntesDeSair() : false;
  if (revogar) revogarSessaoNoServidor('/api/admin/logout', tokenAdmin());
  pararAvisoPedidos();
  localStorage.removeItem('token_admin');
  localStorage.removeItem('admin_eu');
  window._adminEu = null;
  limparDadosAdminDOM(opcoes);
  document.getElementById('admin-panel').hidden = true;
  document.getElementById('admin-auth').hidden = false;
  return tinha;
}
function encerrarSessaoCliente(revogar = false, opcoes = {}) {
  const tinha = !!tokenCliente();
  // Edição de Meus dados ainda na tela vira rascunho ANTES de o
  // token sair (a gravação na sessão é presa ao id da conta):
  // sessão expirada detectada pelo aviso de andamento/menu não
  // apaga o digitado sem perguntar.
  if (tinha) capturarRascunhoPerfilCliente();
  // Esvaziar/mexer no carrinho e sair em seguida não deixa
  // carrinho fantasma no espelho: o que estava esperando a
  // esperinha (ou o retry) vai agora, com keepalive, antes de a
  // sessão fechar — cancelar o timer puro perdia a sincronização.
  if (tinha && (timerSyncCarrinhoServidor || timerAtividadeCarrinhoServidor
      || syncCarrinhoPendente || syncCarrinhoPendenteAtividade
      || timerRetrySyncCarrinho
      || (carrinhoMexidoNestaSessao
        && assinaturaComposicaoCarrinhoLocal()
          !== ultimaAssinaturaCarrinhoSincronizada))) {
    enviarCarrinhoKeepalive(tokenCliente());
  }
  clearTimeout(timerSyncCarrinhoServidor);
  timerSyncCarrinhoServidor = null;
  clearTimeout(timerAtividadeCarrinhoServidor);
  timerAtividadeCarrinhoServidor = null;
  clearTimeout(timerRenovacaoAtividadeCarrinho);
  timerRenovacaoAtividadeCarrinho = null;
  clearTimeout(timerRetrySyncCarrinho);
  timerRetrySyncCarrinho = null;
  tentativasSyncCarrinho = 0;
  tentativasAtividadeCarrinho = 0;
  restaurandoCarrinhoToken = '';
  carrinhoMexidoNestaSessao = false;
  ultimaAssinaturaCarrinhoSincronizada = null;
  tokenUltimaSyncCarrinho = '';
  syncCarrinhoPendenteAtividade = false;
  ultimaAtividadeCarrinhoAgendadaEm = 0;
  ultimaPresencaCarrinhoEm = 0;
  ultimaBuscaEspelhoAoVoltarEm = 0;
  if (revogar) revogarSessaoNoServidor('/api/auth/logout', tokenCliente());
  pararAvisoAndamentoCliente();
  localStorage.removeItem('token_cliente');
  limparNomeCliente();
  enderecoPerfilAplicado = null;
  enderecoPerfilPendente = null;
  enderecoPerfilRecusado = null;
  nomePerfilAplicado = '';
  telefonePerfilAplicado = '';
  perfilClienteEsperado = null;
  limparDadosClienteDOM({
    descartarRascunhoPerfil: !!opcoes.descartarRascunhoPerfil,
  });
  atualizarBotaoConta();
  return tinha;
}
// Sessão expirada no meio do checkout (pré-preenchimento ou envio do
// pedido): encerra a sessão e limpa os dados da conta do DOM igual
// aos outros caminhos, mas preserva o checkout digitado e aberto —
// a pessoa entra de novo ou fecha como convidada, sem redigitar.
function encerrarSessaoClientePreservandoCheckout() {
  // Idem: edição de Meus dados aberta atrás do checkout não some
  // com a sessão expirada — fica o rascunho preso à conta.
  if (tokenCliente()) capturarRascunhoPerfilCliente();
  clearTimeout(timerSyncCarrinhoServidor);
  timerSyncCarrinhoServidor = null;
  clearTimeout(timerAtividadeCarrinhoServidor);
  timerAtividadeCarrinhoServidor = null;
  clearTimeout(timerRenovacaoAtividadeCarrinho);
  timerRenovacaoAtividadeCarrinho = null;
  clearTimeout(timerRetrySyncCarrinho);
  timerRetrySyncCarrinho = null;
  tentativasSyncCarrinho = 0;
  tentativasAtividadeCarrinho = 0;
  restaurandoCarrinhoToken = '';
  carrinhoMexidoNestaSessao = false;
  ultimaAssinaturaCarrinhoSincronizada = null;
  tokenUltimaSyncCarrinho = '';
  syncCarrinhoPendenteAtividade = false;
  ultimaAtividadeCarrinhoAgendadaEm = 0;
  ultimaPresencaCarrinhoEm = 0;
  ultimaBuscaEspelhoAoVoltarEm = 0;
  pararAvisoAndamentoCliente();
  localStorage.removeItem('token_cliente');
  limparNomeCliente();
  enderecoPerfilAplicado = null;
  enderecoPerfilPendente = null;
  enderecoPerfilRecusado = null;
  nomePerfilAplicado = '';
  telefonePerfilAplicado = '';
  perfilClienteEsperado = null;
  limparDadosClienteDOM({ preservarCheckout: true });
  atualizarBotaoConta();
  if (!document.getElementById('view-conta').hidden) atualizarConta();
}
// Entrar como cliente (login ou cadastro): se havia lojista logado
// neste navegador, a sessão dele termina aqui. Devolve se ele saiu,
// para a tela avisar.
function entrarComoCliente(token, nome = '') {
  // Entrou (conta nova ou existente): rascunho de cadastro não fica
  // esperando a próxima pessoa neste aparelho.
  limparRascunhoCadastroCliente();
  const saiuLojista = encerrarSessaoAdmin(true);
  perfilClienteEsperado = null; // foto do perfil é da conta anterior
  localStorage.setItem('token_cliente', token);
  // Carrinho já montado neste aparelho entra no espelho da conta que
  // acabou de entrar; carrinho vazio NÃO apaga o espelho de outro
  // aparelho (carrinhoMexidoNestaSessao recomeça nesta conta).
  carrinhoMexidoNestaSessao = false;
  ultimaAssinaturaCarrinhoSincronizada = null;
  tokenUltimaSyncCarrinho = '';
  syncCarrinhoPendenteAtividade = false;
  ultimaAtividadeCarrinhoAgendadaEm = 0;
  ultimaPresencaCarrinhoEm = 0;
  ultimaBuscaEspelhoAoVoltarEm = 0;
  // Entrar é voltar ao site: busca o espelho do servidor e
  // restaura/mescla com o carrinho deste aparelho antes de
  // sincronizar — carrinho montado em outro aparelho volta aqui,
  // em vez de o local (vazio ou parcial) sobrescrever o espelho.
  restaurarCarrinhoDoServidor(token);
  tokenNomeClienteBuscado = '';
  const limpo = String(nome || '').trim();
  if (limpo) localStorage.setItem('nome_cliente', limpo);
  else localStorage.removeItem('nome_cliente');
  atualizarBotaoConta();
  iniciarAvisoAndamentoCliente();
  return saiuLojista;
}
// Entrar como lojista: idem, encerrando a sessão de cliente.
function entrarComoLojista(token) {
  const saiuCliente = encerrarSessaoCliente(true);
  localStorage.setItem('token_admin', token);
  return saiuCliente;
}
// Quem já estava com os dois logins abertos de antes desta regra:
// as duas sessões terminam na abertura e a pessoa entra só em uma,
// em vez de o site adivinhar qual das duas ela queria manter.
function resolverLoginDuplicadoAntigo() {
  if (!tokenCliente() || !tokenAdmin()) return;
  encerrarSessaoCliente(true);
  encerrarSessaoAdmin(true);
  toast('Você estava logado(a) como cliente e lojista ao mesmo tempo. Saí das duas contas: agora é um login por vez — entre só em uma.', false, 7000);
}
// Trocar de login numa aba vale nas outras abas abertas da loja: o
// painel/conta abertos nelas não ficam com a sessão antiga na tela.
// Mesmo id de conta nos dois tokens? Troca de senha/e-mail reemite o
// token da MESMA conta: nas outras abas isso não é troca de pessoa.
function mesmoIdToken(a, b) {
  try {
    const pa = JSON.parse(atob(String(a).split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    const pb = JSON.parse(atob(String(b).split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return pa.id != null && pa.id === pb.id;
  } catch { return false; }
}
window.addEventListener('storage', (e) => {
  if (e.key === 'token_admin' && e.oldValue && e.newValue !== e.oldValue) {
    // Token novo da MESMA conta (troca de senha/e-mail em outra aba)
    // não fecha o painel daqui: esta aba segue com a sessão nova.
    // Só sai/troca de lojista limpa a tela. Mas o e-mail exibido em
    // Meu perfil acompanha a troca (igual ao perfil do cliente):
    // sem isto, esta aba mostrava o e-mail velho como atual.
    if (e.newValue && mesmoIdToken(e.oldValue, e.newValue)) {
      if (!document.getElementById('admin-panel').hidden) {
        const token = e.newValue;
        api('/api/admin/eu', { token }).then((eu) => {
          if (tokenAdmin() !== token) return;
          guardarAdminEu(eu);
          document.getElementById('perfil-admin-email-atual')
            .textContent = eu.email;
          document.getElementById('perfil-admin-papel').textContent =
            eu.papel === 'total' ? 'Administrador total' : 'Lojista';
          document.getElementById('admin-quem').textContent =
            `Olá, ${eu.nome} · ${eu.papel === 'total' ? 'Administrador total' : 'Lojista'}`;
        }).catch(() => { /* mantém o exibido; abrir a aba recarrega */ });
      }
      return;
    }
    // Saiu ou trocou de lojista em outra aba: nada do anterior fica
    // na tela desta aba (listas, perfil, banner de WhatsApp).
    capturarRascunhosAdminAntesDeSair();
    pararAvisoPedidos();
    window._adminEu = null;
    limparDadosAdminDOM();
    document.getElementById('admin-panel').hidden = true;
    document.getElementById('admin-auth').hidden = false;
  }
  if (e.key === 'aviso_pedidos_som') {
    // Silenciar (ou religar) o apito numa aba vale nas outras abas
    // do mesmo navegador: sem isto, a aba vizinha continuava
    // apitando com o som desligado aqui.
    estadoAvisoPedidos.somAtivo = e.newValue !== '0';
    atualizarBotaoSomPedidos();
    if (estadoAvisoPedidos.somAtivo) {
      agendarRepeticaoSomAviso();
    } else {
      tocarSomAoLiberarAudio = false;
      clearInterval(timerRepetirSomAviso);
      timerRepetirSomAviso = null;
    }
  }
  if (e.key === 'aviso_pedidos_visto_ate') {
    // Visto/dispensado numa aba do painel: as outras abas do mesmo
    // navegador param de apitar pelo mesmo pedido.
    const vistoAte = Math.max(0, Math.floor(Number(e.newValue) || 0));
    if (vistoAte > estadoAvisoPedidos.vistoAte) {
      estadoAvisoPedidos.vistoAte = vistoAte;
      estadoAvisoPedidos.ultimoId =
        Math.max(estadoAvisoPedidos.ultimoId, vistoAte);
      estadoAvisoPedidos.pendentesAviso =
        estadoAvisoPedidos.pendentesAviso.filter(
        (p) => (Number(p.aviso_seq ?? p.id) || 0) > vistoAte);
      if (estadoAvisoPedidos.pendentesAviso.length) mostrarAvisoPedidoNovo();
      else fecharAvisoPedidoNovo(false);
    }
  }
  if (e.key === 'token_cliente') {
    if (e.oldValue && e.newValue && e.newValue !== e.oldValue
        && mesmoIdToken(e.oldValue, e.newValue)) {
      // Token novo da MESMA conta (troca de senha/e-mail em outra
      // aba): checkout, confirmação e perfil desta aba ficam como
      // estão — esta aba segue com a sessão nova. A foto do perfil
      // (tokenPerfilClienteTela) acompanha o token novo: sem isso,
      // capturar o rascunho de Meus dados recusava pelo token
      // diferente e a edição não salva desta aba sumia em silêncio
      // ao sair da aba/voltar. O esperado continua o mesmo — salvar
      // por cima de alteração de outro aparelho segue recusado.
      tokenPerfilClienteTela = e.newValue;
      if (rascunhoPerfilCliente
          && mesmoIdToken(rascunhoPerfilCliente.token, e.newValue)) {
        rascunhoPerfilCliente.token = e.newValue;
      }
      // Só o e-mail atual da aba de senha acompanha, sem repovoar
      // campo nenhum.
      if (!document.getElementById('view-conta').hidden) {
        const token = e.newValue;
        api('/api/auth/eu', { token }).then((c) => {
          if (tokenCliente() !== token) return;
          document.getElementById('perfil-email-atual').textContent = c.email;
        }).catch(() => {});
      }
      return;
    }
    if (e.oldValue && e.newValue !== e.oldValue) {
      // Trocou de cliente (ou saiu) em outra aba: pedidos/perfil/
      // checkout da conta anterior saem do DOM e o aviso de andamento
      // recomeça limpo para a conta nova, sem aviso falso.
      pararAvisoAndamentoCliente();
      limparNomeCliente();
      enderecoPerfilAplicado = null;
      enderecoPerfilPendente = null;
      enderecoPerfilRecusado = null;
      nomePerfilAplicado = '';
      telefonePerfilAplicado = '';
      perfilClienteEsperado = null;
      limparDadosClienteDOM();
    }
    if (e.newValue) {
      iniciarAvisoAndamentoCliente();
      // Entrou em outra aba: esta também restaura/mescla o
      // carrinho do servidor, sem sobrescrever o espelho.
      if (e.newValue !== e.oldValue) {
        restaurarCarrinhoDoServidor(e.newValue);
      }
    } else pararAvisoAndamentoCliente();
    atualizarBotaoConta();
    if (!document.getElementById('view-conta').hidden) atualizarConta();
  }
  if (e.key === 'nome_cliente') atualizarBotaoConta();
});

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
// Aviso flutuante. Com `acao` ({ rotulo, aoClicar }), ganha um botão
// tocável — "Ver carrinho" ao adicionar um produto, em vez de um
// aviso que some sem deixar a pessoa ir ao carrinho.
function toast(msg, ok = false, duracao = 3500, acao = null) {
  const el = document.getElementById('toast');
  // Erro é anunciado na hora (role=alert); confirmação espera a vez
  // (role=status). Limpar antes faz o leitor de tela anunciar até
  // mensagem repetida, em vez de engolir por ser igual à anterior.
  el.setAttribute('role', ok ? 'status' : 'alert');
  el.setAttribute('aria-live', ok ? 'polite' : 'assertive');
  el.textContent = '';
  el.classList.toggle('ok', !!ok);
  el.hidden = false;
  clearTimeout(toast._t);
  clearTimeout(toast._anuncio);
  toast._anuncio = setTimeout(() => {
    const texto = document.createElement('span');
    texto.textContent = msg;
    el.replaceChildren(texto);
    // Uma ação ou várias (ex.: enviar no WhatsApp, já enviei,
    // dispensar): cada botão fecha o aviso e faz a sua parte.
    const acoes = (Array.isArray(acao) ? acao : [acao])
      .filter((a) => a && a.rotulo && typeof a.aoClicar === 'function');
    for (const a of acoes) {
      const botao = document.createElement('button');
      botao.type = 'button';
      botao.className = 'toast-acao';
      botao.textContent = a.rotulo;
      botao.addEventListener('click', () => {
        el.hidden = true;
        clearTimeout(toast._t);
        a.aoClicar();
      });
      el.appendChild(botao);
    }
  }, 40);
  toast._t = setTimeout(() => { el.hidden = true; }, duracao);
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

async function api(caminho, { metodo = 'GET', corpo = null, token = null, form = null, prazoMs = null } = {}) {
  const headers = {};
  if (corpo) headers['Content-Type'] = 'application/json';
  if (token) headers['Authorization'] = `Bearer ${token}`;
  // Toda requisição tem prazo: em rede ruim, uma consulta pendurada
  // para sempre travava o apito de pedido novo e o aviso de andamento
  // (a trava "já estou conferindo" nunca soltava) até recarregar a
  // página. Com prazo, ela falha, a trava solta no finally de quem
  // chamou e o próximo ciclo tenta de novo sozinho. Leitura tem prazo
  // menor; envio (pedido, cadastro) e foto têm mais folga.
  const prazo = prazoMs || (form ? 60000 : (metodo === 'GET' ? 15000 : 30000));
  const controle = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const relogio = controle ? setTimeout(() => controle.abort(), prazo) : null;
  let res;
  try {
    res = await fetch(caminho, {
      method: metodo,
      headers,
      body: form || (corpo ? JSON.stringify(corpo) : null),
      ...(controle ? { signal: controle.signal } : {}),
    });
  } catch (e) {
    if (e && e.name === 'AbortError') {
      const erroPrazo = new Error('A conexão demorou demais. Confira sua internet e tente de novo.');
      erroPrazo.codigo = 'timeout';
      throw erroPrazo;
    }
    throw e;
  } finally {
    if (relogio) clearTimeout(relogio);
  }
  const dados = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error(dados.erro || 'Erro ao falar com o servidor.');
    e.status = res.status;
    e.dados = dados;
    throw e;
  }
  return dados;
}

// ---------------------------------------------------------------------------
// Carregamento visível: padrão único para nenhum clique parecer travado.
// Botão de ação fica desabilitado, com spinner e texto de espera, até a
// chamada terminar — clique duplo não duplica cadastro, produto nem pedido.
// Lista mostra "Carregando…" na primeira carga e um indicador discreto
// ("Atualizando…") nas recargas, sem apagar o que já estava na tela.
// ---------------------------------------------------------------------------
function botaoCarregando(botao, texto = 'Carregando…') {
  if (!botao || botao.dataset.carregando) return null;
  const htmlOriginal = botao.innerHTML;
  const estavaDesabilitado = botao.disabled;
  // Desabilitar o botão focado larga o foco do teclado no corpo da
  // página — e o redesenho da lista (Equipe, Mostrar mais) troca o
  // botão, então capturar o foco no render já era tarde. Guarda
  // aqui quem tinha o foco (chave data-foco-admin + posição na
  // lista) para devolver ao terminar, igual ao Mostrar mais de
  // Pedidos: mesmo botão se ele ficou, o equivalente redesenhado
  // se trocou, ou o controle na mesma posição se ele sumiu
  // (aprovou/recusou/removeu). Só refoca se o foco se perdeu de
  // verdade (corpo): quem foi para outro campo na espera fica lá.
  const tinhaFoco = document.activeElement === botao;
  // data-foco-admin (lojista) ou data-foco (cliente, ex.: "Mostrar
  // mais" da grade): a chave identifica o botão redesenhado.
  const chaveFoco = botao.dataset
    ? (botao.dataset.focoAdmin || botao.dataset.foco) : null;
  const atributoFoco = botao.dataset && botao.dataset.focoAdmin
    ? 'data-foco-admin' : 'data-foco';
  const raizFoco = tinhaFoco && botao.closest
    ? botao.closest('[id]') : null;
  const indiceFoco = raizFoco && chaveFoco
    ? [...raizFoco.querySelectorAll(`[${atributoFoco}]`)].indexOf(botao)
    : -1;
  botao.dataset.carregando = '1';
  botao.disabled = true;
  botao.setAttribute('aria-busy', 'true');
  botao.classList.add('btn-carregando');
  botao.innerHTML = `<span class="spinner" aria-hidden="true"></span>${esc(texto)}`;
  return () => {
    delete botao.dataset.carregando;
    botao.disabled = estavaDesabilitado;
    botao.removeAttribute('aria-busy');
    botao.classList.remove('btn-carregando');
    botao.innerHTML = htmlOriginal;
    if (!tinhaFoco || (document.activeElement
        && document.activeElement !== document.body)) return;
    let alvo = botao.isConnected && !botao.disabled ? botao : null;
    if (!alvo && chaveFoco) {
      alvo = [...document.querySelectorAll(`[${atributoFoco}]`)]
        .find((c) => (c.dataset.focoAdmin || c.dataset.foco) === chaveFoco
          && !c.disabled)
        || null;
    }
    if (!alvo && raizFoco && indiceFoco >= 0 && raizFoco.isConnected) {
      const controles = [...raizFoco.querySelectorAll(`[${atributoFoco}]`)];
      if (controles.length) {
        alvo = controles[Math.min(indiceFoco, controles.length - 1)];
        if (alvo.disabled) {
          alvo = controles.find((c) => !c.disabled) || null;
        }
      }
    }
    // "Mostrar mais" que sumiu porque a lista acabou: o foco vai
    // para o título da lista (grade) ou para a busca (Meus
    // pedidos), nunca para o corpo da página.
    if (!alvo && chaveFoco === 'mostrar-mais-grade') {
      alvo = document.getElementById('titulo-produtos');
      if (alvo && !alvo.hasAttribute('tabindex')) {
        alvo.setAttribute('tabindex', '-1');
      }
    }
    if (!alvo && chaveFoco === 'mostrar-mais-meus-pedidos') {
      alvo = document.getElementById('busca-meus-pedidos');
    }
    if (alvo) alvo.focus({ preventScroll: true });
  };
}

async function comBotaoCarregando(botao, texto, acao) {
  const restaurar = botaoCarregando(botao, texto);
  if (!restaurar) return undefined; // já está carregando: ignora o clique repetido
  try {
    return await acao();
  } finally {
    restaurar();
  }
}

// Foco do teclado nas listas do lojista: redesenhar a lista
// (mostrar mais, sanfona, ícone/posição, mover/renomear/excluir,
// recarga de outro aparelho) não pode largar o foco no corpo da
// página. Cada controle da lista tem data-foco-admin estável
// (ação + id); antes de redesenhar captura, depois devolve para o
// controle equivalente — se ele sumiu (excluiu, chegou na ponta),
// vai para o controle na mesma posição da lista.
function capturarFocoAdmin(raizId) {
  const raiz = document.getElementById(raizId);
  const ativo = document.activeElement;
  if (!raiz || !ativo || !raiz.contains(ativo)
      || !ativo.dataset || !ativo.dataset.focoAdmin) return null;
  const controles = [...raiz.querySelectorAll('[data-foco-admin]')];
  return {
    raizId,
    chave: ativo.dataset.focoAdmin,
    indice: controles.indexOf(ativo),
    inicio: typeof ativo.selectionStart === 'number'
      ? ativo.selectionStart : null,
    fim: typeof ativo.selectionEnd === 'number'
      ? ativo.selectionEnd : null,
  };
}
function restaurarFocoAdmin(estado) {
  if (!estado) return;
  const raiz = document.getElementById(estado.raizId);
  if (!raiz) return;
  const controles = [...raiz.querySelectorAll('[data-foco-admin]')];
  let alvo = controles.find((c) => c.dataset.focoAdmin === estado.chave
    && !c.disabled);
  if (!alvo && estado.indice >= 0 && controles.length) {
    // Equivalente sumiu/desabilitou: o controle que ficou no lugar
    // dele (ou o último, se era o fim da lista).
    alvo = controles[Math.min(estado.indice, controles.length - 1)];
    if (alvo.disabled) {
      alvo = controles.find((c) => !c.disabled) || null;
    }
  }
  if (!alvo) return;
  alvo.focus({ preventScroll: true });
  if (estado.inicio != null && alvo.setSelectionRange) {
    try { alvo.setSelectionRange(estado.inicio, estado.fim); } catch { /* campo sem seleção */ }
  }
}
// Gravar e recarregar são coisas separadas: se gravou e só a
// recarga da lista falhou, o aviso diz que SALVOU e que a lista
// pode estar desatualizada — nunca vira "erro ao salvar" convidando
// a repetir a ação (duplicar cadastro, excluir de novo...).
async function recarregarAposGravacaoAdmin(recarregar, avisoFalha) {
  try {
    await recarregar();
    return true;
  } catch (e) {
    toast(avisoFalha, false, 9000);
    return false;
  }
}

function botaoDoFormulario(event) {
  return (event && event.submitter)
    || (event && event.target && event.target.querySelector
      ? event.target.querySelector('button[type="submit"], button:not([type])')
      : null);
}

// Trava de envio duplo por GRUPO de formulários, além do botão
// desabilitado com spinner: Enter repetido, submit disparado fora
// do botão e os dois formulários irmãos ao mesmo tempo (trocar
// e-mail + trocar senha, entrar + criar conta) não mandam duas
// vezes — antes o segundo envio de troca recebia 409 "alterado em
// outro aparelho" e o de login criava uma segunda sessão.
const enviosFormularioEmAndamento = new Set();
async function comFormularioCarregando(event, texto, acao, grupo = null) {
  const chave = grupo || texto;
  if (enviosFormularioEmAndamento.has(chave)) {
    if (event && event.preventDefault) event.preventDefault();
    return undefined;
  }
  enviosFormularioEmAndamento.add(chave);
  try {
    return await comBotaoCarregando(botaoDoFormulario(event), texto, acao);
  } finally {
    enviosFormularioEmAndamento.delete(chave);
  }
}

function mostrarCarregandoLista(id, texto = 'Carregando…') {
  const el = document.getElementById(id);
  if (!el) return;
  el.setAttribute('aria-busy', 'true');
  // Aba com formulário (Configurações, Meu perfil) nunca é apagada
  // pelo indicador: trocar o innerHTML destruía os campos e a aba
  // quebrava ao abrir, sem voltar. Só lista de verdade é substituída.
  const temFormulario = !!el.querySelector('form, input, select, textarea');
  if (!el.dataset.carregadoUmaVez && !temFormulario) {
    el.innerHTML = `<p class="carregando-lista"><span class="spinner" aria-hidden="true"></span>${esc(texto)}</p>`;
  } else {
    el.classList.add('recarregando-lista');
    // Primeira carga de aba com formulário (Config/Perfil): a
    // pílula diz "Carregando…", não "Atualizando…" — ainda não há
    // nada carregado para atualizar.
    el.classList.toggle('carregando-primeira', !el.dataset.carregadoUmaVez);
  }
}

function esconderCarregandoLista(id, sucesso = true) {
  const el = document.getElementById(id);
  if (!el) return;
  // Só marca "já carregou" quando carregou de verdade: falha de rede
  // não pode deixar "Carregando…" preso nem lista vazia fingindo ok.
  if (sucesso) el.dataset.carregadoUmaVez = '1';
  else if (!el.dataset.carregadoUmaVez
      && !el.querySelector('form, input, select, textarea')) {
    el.innerHTML = '<p class="empty empty-compact">Não consegui carregar agora. '
      + 'Confira a internet e toque na aba de novo para tentar outra vez.</p>';
  }
  el.removeAttribute('aria-busy');
  el.classList.remove('recarregando-lista', 'carregando-primeira');
}

async function comCarregandoLista(ids, acao) {
  const lista = Array.isArray(ids) ? ids : [ids];
  lista.forEach((id) => mostrarCarregandoLista(id));
  try {
    const r = await acao();
    lista.forEach((id) => esconderCarregandoLista(id, true));
    return r;
  } catch (e) {
    lista.forEach((id) => esconderCarregandoLista(id, false));
    throw e;
  }
}

function mostrar(idLoja, idConta, idAdmin) {
  // Trocar de tela fecha o menu sem devolver o foco ao ☰: ele fica
  // na tela que saiu (conta/lojista nem têm esse botão visível).
  fecharMenu({ semFoco: true });
  document.getElementById('view-loja').hidden = !idLoja;
  document.getElementById('view-conta').hidden = !idConta;
  document.getElementById('view-admin').hidden = !idAdmin;
  document.getElementById('view-detalhe').hidden = true;
  // A faixa de frete grátis é um lembrete para o cliente: aparece nas
  // páginas dele (loja, conta, detalhe) e some na área do lojista.
  document.getElementById('topbar').hidden = idAdmin;
  // Idem a faixa festiva (regra do dono): saudação é para o cliente;
  // na área do lojista ela não aparece, e volta ao sair para a loja.
  atualizarFaixaFestiva();
  window.scrollTo(0, 0);
}

// ---------------------------------------------------------------------------
// Menu hambúrguer no topo: atalhos de conta e catálogo por categoria.
// ---------------------------------------------------------------------------
// Ordem manual da categoria (campo `ordem` da API): menor primeiro;
// sem ordem (ou empate), vale a ordem que a API mandou. A vitrine,
// o menu e o painel do lojista usam a mesma ordenação.
function ordenarCategorias(lista) {
  return [...(lista || [])]
    .map((c, i) => ({ c, i }))
    .sort((a, b) => {
      const oa = Number(a.c.ordem); const ob = Number(b.c.ordem);
      const va = Number.isFinite(oa) ? oa : null;
      const vb = Number.isFinite(ob) ? ob : null;
      if (va != null && vb != null && va !== vb) return va - vb;
      if (va != null && vb == null) return -1;
      if (va == null && vb != null) return 1;
      return a.i - b.i;
    })
    .map((x) => x.c);
}
// Categoria sem nenhum produto ativo não aparece para o cliente
// (faixa, menu e banner de tema): tocar caía numa grade vazia,
// igual às seções da home, que já escondiam. A lista completa
// continua guardada (título da rota, painel do lojista); sem o
// campo na resposta (servidor antigo), mostra como antes.
function categoriaTemProdutoAtivo(c) {
  return !c || c.produtos_ativos == null || Number(c.produtos_ativos) > 0;
}
function categoriasDoCliente() {
  return ordenarCategorias(categorias.filter(categoriaTemProdutoAtivo));
}
function renderMenuCategorias() {
  const el = document.getElementById('menu-categorias');
  if (!el) return;
  const todas = [{ id: '', nome: 'Todas' }, ...categoriasDoCliente()];
  // Recarga de categorias com o menu aberto e o foco numa categoria
  // dele: redesenhar não larga o foco no corpo — volta para a mesma
  // categoria, ou para "Todas" se ela foi excluída em outro aparelho.
  const ativo = document.activeElement;
  const focoNoMenu = !!(ativo && ativo !== document.body && el.contains(ativo));
  const focoAcao = focoNoMenu ? (ativo.getAttribute('onclick') || '') : '';
  el.innerHTML = todas.map((c) => `
    <button type="button" class="menu-item" onclick="menuCategoria('${c.id}')">${esc(c.nome)}</button>`).join('');
  if (focoNoMenu && focoAcao) {
    const botoes = [...el.querySelectorAll('button')];
    const mesmo = botoes.find((b) => b.getAttribute('onclick') === focoAcao)
      || botoes[0];
    if (mesmo) mesmo.focus({ preventScroll: true });
  }
}
function abrirMenu(focoNoMenu = false) {
  atualizarBotaoConta();
  renderMenuCategorias();
  document.getElementById('menu').hidden = false;
  document.getElementById('btn-menu').setAttribute('aria-expanded', 'true');
  // Aberto pelo teclado (Enter/Espaço no ☰), o foco entra no menu:
  // sem isso ele ficava no ☰ e o Tab passeava por marca, busca e
  // carrinho antes de chegar nos itens do menu aberto. Clique de
  // mouse/toque não move o foco.
  if (focoNoMenu) {
    const primeiro = document.getElementById('menu-conta')
      || document.querySelector('#menu button');
    if (primeiro) primeiro.focus({ preventScroll: true });
  }
}
function fecharMenu(opcoes = {}) {
  const menu = document.getElementById('menu');
  const estavaAberto = !menu.hidden;
  const ativo = document.activeElement;
  const focoDentro = !!(ativo && menu.contains(ativo));
  menu.hidden = true;
  document.getElementById('btn-menu').setAttribute('aria-expanded', 'false');
  // Fechar com o foco dentro do menu (✕, Esc, item do teclado) não
  // larga o foco no corpo da página: ele volta para o botão ☰.
  // Clique fora não rouba o foco de onde a pessoa clicou, e trocar
  // de tela (semFoco) também não — lá o ☰ nem está visível.
  if (estavaAberto && !opcoes.semFoco
      && (focoDentro || opcoes.devolverFoco)) {
    document.getElementById('btn-menu').focus({ preventScroll: true });
  }
}
function alternarMenu(event) {
  // Clique de teclado tem detail 0; mouse/toque têm detail >= 1.
  if (document.getElementById('menu').hidden) {
    abrirMenu(!event || event.detail === 0);
  } else fecharMenu();
}
function menuConta() { fecharMenu({ semFoco: true }); abrirConta(); }
function menuAdmin() { fecharMenu({ semFoco: true }); mostrarAdmin(); }
function menuCategoria(id) {
  fecharMenu();
  mostrarLoja();
  filtrarCategoria(id);
  rolarParaProdutos();
}
// Menu fecha quando o foco sai dele de verdade (Tab até o próximo
// elemento da página, clique num campo): foco no ☰ ou dentro do
// menu mantém aberto. Sem devolver foco — ele já foi para onde a
// pessoa mandou.
document.addEventListener('focusin', (e) => {
  const menu = document.getElementById('menu');
  if (!menu || menu.hidden) return;
  if (e.target.closest && (e.target.closest('#menu')
      || e.target.closest('#btn-menu'))) return;
  fecharMenu({ semFoco: true });
});
// Fecha o menu clicando fora dele (no botão ☰ ou dentro do menu, não).
document.addEventListener('click', (e) => {
  const menu = document.getElementById('menu');
  if (menu.hidden) return;
  if (e.target.closest('#menu') || e.target.closest('#btn-menu')) return;
  fecharMenu();
});
// Desce a tela até o título dos produtos, descontando o cabeçalho fixo,
// para os itens aparecerem de verdade —
// no notebook a tela é menor e banner + categorias ocupam tudo.
function rolarParaProdutos() {
  // Na página inicial em seções por categoria, o título "Nossos produtos"
  // fica escondido — rolar até ele não desce nada (era o erro no notebook).
  // Nesse caso o destino é a primeira seção de produtos.
  const titulo = document.getElementById('titulo-produtos');
  const linha = titulo ? titulo.closest('.titulo-linha') : null;
  const secoes = document.getElementById('secoes-categorias');
  const destino = (linha && !linha.hidden) ? titulo
    : (secoes && !secoes.hidden && secoes.firstElementChild) ? secoes.firstElementChild
    : titulo;
  if (!destino) return;
  requestAnimationFrame(() => {
    const cabecalho = document.querySelector('.header');
    const desconto = (cabecalho ? cabecalho.offsetHeight : 0) + 12;
    const y = destino.getBoundingClientRect().top + window.scrollY - desconto;
    window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
  });
}
function mostrarLoja(opcoes = {}) {
  // Voltar para a loja é desistir do "entrar pelo checkout": quem foi
  // entrar a partir do checkout e voltou para a vitrine sem entrar
  // não é jogado de volta no checkout ao entrar depois pela conta.
  // (voltarAoCheckoutAposLogin limpa a marca antes de chamar aqui.)
  checkoutAguardandoLogin = false;
  checkoutAguardandoLoginDesde = 0;
  // Só volta para a vitrine, sem mexer no filtro atual: quem chamou
  // (voltar do detalhe, menu de categorias) decide o que mostrar.
  // Quem volta da conta/lojista pelo botão pede para registrar a rota
  // da lista atual, para atualizar a página não cair no produto antigo.
  if (opcoes.registrar) registrarRota(rotaDaVitrineAtual());
  mostrar(true, false, false);
  // Voltar para a vitrine recarrega a grade que estava nela: termo
  // digitado e não enviado no campo não vira busca aqui (só Enter
  // ou "Ver todos" enviam). O início limpa tudo antes e pede
  // filtro novo (novoFiltro).
  carregarProdutos({ manterFiltro: !opcoes.novoFiltro });
}

// Logo e "início": vitrine do zero, sem busca, categoria, tema de
// banner nem modo ofertas presos do clique anterior.
function irParaInicio() {
  sairModoOfertas();
  categoriaFiltro = '';
  document.getElementById('busca').value = '';
  document.getElementById('titulo-produtos').textContent = 'Nossos produtos';
  registrarRota('#/');
  renderCategorias();
  mostrarLoja({ novoFiltro: true });
}

// ---------------------------------------------------------------------------
// Histórico do navegador na vitrine: cada lugar da loja tem seu
// endereço com # — #/ (início), #/categoria/3, #/categorias/1,2,4
// (tema de banner), #/ofertas, #/busca/racoes e #/produto/123. Assim o
// botão/gesto voltar do celular volta para a lista de onde a pessoa
// veio em vez de sair da loja, e atualizar a página mantém produto,
// categoria ou busca abertos. A Minha conta também entra no endereço
// (#/conta, #/conta/dados, #/conta/senha): atualizar a página nela
// não cai mais na vitrine. Só o lojista fica fora do endereço.
// ---------------------------------------------------------------------------
let aplicandoRota = false;
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

function rotaDaVitrineAtual() {
  // O endereço é o da grade que está na tela, não o do termo
  // digitado e ainda não enviado no campo de busca.
  const filtro = filtroGradeAtual || {
    busca: document.getElementById('busca').value.trim(),
    categoriaFiltro, somenteOfertas,
  };
  if (filtro.busca) return `#/busca/${encodeURIComponent(filtro.busca)}`;
  if (filtro.somenteOfertas) return '#/ofertas';
  if (filtro.categoriaFiltro === 'sem') return '#/categoria/sem';
  if (filtro.categoriaFiltro) {
    const ids = String(filtro.categoriaFiltro).split(',').filter(Boolean);
    return ids.length > 1 ? `#/categorias/${ids.join(',')}` : `#/categoria/${ids[0]}`;
  }
  return '#/';
}

// A grade guardada só vale para o endereço do filtro que a produziu.
// Sem esta conferência, abrir um produto pela sugestão registrava o
// endereço da busca com a grade da home dentro: voltar mostrava a
// home em lista única, com o termo no campo, e o "Mostrar mais"
// misturava a página 2 da busca nela.
function gradeCorrespondeRota(rota, grade) {
  if (!grade) return false;
  const bruto = String(rota || '#/').replace(/^#\/?/, '');
  const partes = bruto.split('/').filter((p) => p !== '');
  const decodificar = (s) => { try { return decodeURIComponent(s); } catch (e) { return s; } };
  const busca = String(grade.busca || '');
  const categoria = String(grade.categoriaFiltro || '');
  if (!partes.length) return !busca && !categoria && !grade.somenteOfertas;
  if (partes[0] === 'ofertas') return !!grade.somenteOfertas && !busca && !categoria;
  if (partes[0] === 'busca' && partes[1]) {
    return busca === decodificar(partes.slice(1).join('/'))
      && !categoria && !grade.somenteOfertas;
  }
  if (partes[0] === 'categoria' && partes[1] === 'sem') {
    return categoria === 'sem' && !busca && !grade.somenteOfertas;
  }
  if ((partes[0] === 'categoria' || partes[0] === 'categorias') && partes[1]) {
    const idsRota = decodificar(partes[1]).split(',').map((s) => s.trim()).filter(Boolean).sort();
    const idsGrade = categoria.split(',').map((s) => s.trim()).filter(Boolean).sort();
    return idsRota.join(',') === idsGrade.join(',') && !busca && !grade.somenteOfertas;
  }
  return false;
}
function guardarGradeAtual() {
  const rota = location.hash || '#/';
  if (rota.startsWith('#/produto/') || !produtos.length || !filtroGradeAtual) return;
  const grade = {
    produtos: [...produtos], totalGrade, paginaGrade, cursorGrade,
    categoriaFiltro: filtroGradeAtual.categoriaFiltro,
    somenteOfertas: filtroGradeAtual.somenteOfertas,
    secoesHomeDados,
    busca: filtroGradeAtual.busca,
    buscaSemPalavraValida,
    // A sugestão ("você quis dizer") faz parte da grade guardada:
    // voltar do produto devolve o aviso acima dos 1-2 resultados,
    // sem depender de buscar de novo (nem herdar a de outra busca).
    voceQuisDizerBusca,
    titulo: document.getElementById('titulo-produtos')?.textContent || '',
  };
  // Grade que não é deste endereço não é guardada nele: ao voltar,
  // a lista certa carrega na hora em vez de mostrar a errada.
  if (!gradeCorrespondeRota(rota, grade)) return;
  gradeGuardadaPorRota.set(rota, grade);
}
function rotaConta(aba) {
  return aba === 'dados' || aba === 'senha' ? `#/conta/${aba}` : '#/conta';
}
function abaContaDaRota() {
  const m = /^#\/conta(?:\/(pedidos|dados|senha))?$/.exec(location.hash || '');
  return m ? (m[1] || 'pedidos') : null;
}
function registrarRota(rota, substituir = false) {
  if (aplicandoRota || !rota) return;
  const atual = location.hash || '#/';
  if (atual !== rota) guardarGradeAtual();
  if (atual === rota && !substituir) return;
  try {
    // Guarda onde a pessoa estava rolada nesta lista, para o voltar
    // devolver a tela no mesmo ponto, não no topo.
    history.replaceState(
      { ...(history.state || {}), loja: true, scrollY: window.scrollY }, '', atual);
    if (substituir) {
      history.replaceState(
        { loja: true, interno: !!(history.state && history.state.interno), scrollY: 0 }, '', rota);
    } else {
      history.pushState({ loja: true, interno: true, scrollY: 0 }, '', rota);
    }
  } catch (e) { /* navegador sem histórico: a loja segue sem endereço */ }
}

function tituloCategoriasRota(ids) {
  // Tema "Rações" resolvido pelo slug, igual ao banner: categoria
  // excluída e recriada ganha id novo e o título preso aos ids
  // literais 1,2,4 quebrava ao recarregar o endereço do tema.
  const slugs = ids
    .map((id) => categorias.find((c) => String(c.id) === String(id))?.slug)
    .filter(Boolean).sort();
  if (slugs.join(',') === 'racoes-para-caes,racoes-para-gatos,racoes-para-outros-animais') {
    return 'Rações';
  }
  if (ids.length === 1) {
    return categorias.find((c) => String(c.id) === String(ids[0]))?.nome || 'Produtos';
  }
  return ids
    .map((id) => categorias.find((c) => String(c.id) === String(id))?.nome)
    .filter(Boolean)
    .join(' · ') || 'Produtos';
}

// Põe a vitrine no estado que o endereço pede (voltar/avançar do
// navegador e abertura/atualização da página com # no endereço).
async function aplicarRotaAtual(opcoes = {}) {
  const bruto = String(location.hash || '#/').replace(/^#\/?/, '');
  const partes = bruto.split('/').filter((p) => p !== '');
  const decodificar = (s) => { try { return decodeURIComponent(s); } catch (e) { return s; } };
  const rolagemSalva = Number(history.state && history.state.scrollY) || 0;
  // Voltando do detalhe pelo navegador: o cartão do produto recebe
  // o foco de novo depois que a lista redesenhar (focarCartaoPendente,
  // chamado no fim do renderProdutos). Abrir a loja/conta por outro
  // caminho não rouba foco nenhum.
  const voltandoDoDetalhe = !document.getElementById('view-detalhe').hidden
    && !!produtoIdAntesDetalhe
    && !(partes[0] === 'produto' && /^\d+$/.test(partes[1] || ''))
    && partes[0] !== 'conta';
  if (voltandoDoDetalhe) focoCartaoPendenteId = produtoIdAntesDetalhe;
  aplicandoRota = true;
  try {
    if (partes[0] === 'produto'
        && (partes.length !== 2 || !/^\d+$/.test(partes[1] || '')
          || Number(partes[1]) < 1)) {
      // Link de produto inválido (#/produto/abc, endereço velho
      // digitado): avisa igual ao de categoria e limpa o endereço —
      // antes caía na loja toda em silêncio, com o endereço errado
      // preso na barra (atualizar repetia o mesmo nada). Produto
      // numérico que não existe continua na tela de detalhe com o
      // aviso do servidor e o botão de voltar.
      toast('Produto não encontrado. Ele pode ter sido excluído — '
        + 'mostramos a loja toda.', false, 7000);
      gradeGuardadaPorRota.delete(location.hash || '#/');
      try {
        history.replaceState(
          { ...(history.state || {}), loja: true }, '', '#/');
      } catch (e) { /* sem histórico: a tela já está limpa */ }
      // Cai no fluxo da loja toda logo abaixo.
    } else if (partes[0] === 'produto' && /^\d+$/.test(partes[1] || '')) {
      // Link direto/atualizar no produto: a vitrine carrega atrás para
      // carrinho e preços terem a lista, e o detalhe abre por cima.
      if (opcoes.prepararVitrine) {
        sairModoOfertas();
        categoriaFiltro = '';
        document.getElementById('busca').value = '';
        document.getElementById('titulo-produtos').textContent = 'Nossos produtos';
        renderCategorias();
        await carregarProdutos();
      }
      await abrirDetalhe(Number(partes[1]));
      return;
    }
    if (partes[0] === 'conta') {
      // Atualizar/voltar para a Minha conta: abre a conta (na aba do
      // endereço), com a vitrine carregada atrás igual ao produto.
      const aba = ['dados', 'senha'].includes(partes[1]) ? partes[1] : 'pedidos';
      if (opcoes.prepararVitrine) {
        sairModoOfertas();
        categoriaFiltro = '';
        document.getElementById('busca').value = '';
        document.getElementById('titulo-produtos').textContent = 'Nossos produtos';
        renderCategorias();
        await carregarProdutos();
      }
      mostrar(false, true, false);
      await atualizarConta(aba);
      return;
    }

    sairModoOfertas();
    categoriaFiltro = '';
    document.getElementById('busca').value = '';
    let titulo = 'Nossos produtos';
    let mostrarVoltar = false;
    if (partes[0] === 'ofertas') {
      somenteOfertas = true;
      titulo = 'Produtos em promoção';
      mostrarVoltar = true;
    } else if (partes[0] === 'busca' && partes[1]) {
      document.getElementById('busca').value = decodificar(partes.slice(1).join('/'));
      titulo = 'Resultados da busca';
    } else if (partes[0] === 'categoria' && partes[1] === 'sem') {
      categoriaFiltro = 'sem';
      titulo = 'Outros produtos';
      mostrarVoltar = true;
    } else if ((partes[0] === 'categoria' || partes[0] === 'categorias') && partes[1]) {
      const ids = decodificar(partes[1]).split(',').map((s) => s.trim()).filter(Boolean);
      const validos = ids.filter((id) => categorias.some((c) => String(c.id) === String(id)));
      if (!categoriasCarregadas) {
        // Categorias ainda não carregaram (falha de rede na abertura):
        // o link não é condenado — o filtro vai como está e a recarga
        // silenciosa confere quando as categorias chegarem.
        categoriaFiltro = ids.join(',');
        titulo = tituloCategoriasRota(ids);
        mostrarVoltar = ids.length > 1;
      } else if (validos.length < ids.length) {
        // Link de categoria que não existe mais (excluída, endereço
        // velho digitado): avisa igual ao produto não encontrado e
        // limpa o endereço — sobra só o que existe, ou a loja toda.
        toast('Categoria não encontrada. Ela pode ter sido excluída — '
          + (validos.length
            ? 'mostramos as categorias que ainda existem.'
            : 'mostramos a loja toda.'), false, 7000);
        const rotaLimpa = validos.length
          ? (validos.length > 1
            ? `#/categorias/${validos.join(',')}` : `#/categoria/${validos[0]}`)
          : '#/';
        // Grade guardada do endereço inválido não ressuscita a
        // categoria excluída num voltar futuro.
        gradeGuardadaPorRota.delete(location.hash || '#/');
        try {
          history.replaceState(
            { ...(history.state || {}), loja: true }, '', rotaLimpa);
        } catch (e) { /* sem histórico: a tela já está limpa */ }
        if (validos.length) {
          categoriaFiltro = validos.join(',');
          titulo = tituloCategoriasRota(validos);
          mostrarVoltar = validos.length > 1;
        }
      } else if (validos.length) {
        categoriaFiltro = validos.join(',');
        titulo = tituloCategoriasRota(validos);
        mostrarVoltar = validos.length > 1;
      }
    }
    document.getElementById('titulo-produtos').textContent = titulo;
    document.getElementById('btn-voltar-ofertas').hidden = !mostrarVoltar;
    detalheProduto = null;
    mostrar(true, false, false);
    renderCategorias();
    // Voltando para uma lista já carregada (ex.: do produto depois de
    // "Mostrar mais"), restaura páginas e posição em vez de buscar
    // só a primeira página de novo.
    const guardada = !opcoes.prepararVitrine
      ? gradeGuardadaPorRota.get(location.hash || '#/') : null;
    if (guardada && gradeCorrespondeRota(location.hash || '#/', guardada)) {
      produtos = guardada.produtos;
      totalGrade = guardada.totalGrade;
      paginaGrade = guardada.paginaGrade;
      cursorGrade = guardada.cursorGrade || null;
      categoriaFiltro = guardada.categoriaFiltro;
      somenteOfertas = guardada.somenteOfertas;
      secoesHomeDados = guardada.secoesHomeDados;
      buscaSemPalavraValida = !!guardada.buscaSemPalavraValida;
      voceQuisDizerBusca = guardada.voceQuisDizerBusca || '';
      filtroGradeAtual = {
        busca: guardada.busca || '',
        categoriaFiltro: guardada.categoriaFiltro || '',
        somenteOfertas: !!guardada.somenteOfertas,
      };
      filtroTentativaGrade = filtroGradeAtual;
      document.getElementById('busca').value = guardada.busca;
      if (guardada.titulo) {
        document.getElementById('titulo-produtos').textContent = guardada.titulo;
      }
      carregandoProdutos = false;
      erroCarregarProdutos = false;
      renderCategorias();
      renderProdutos();
    } else {
      await carregarProdutos();
    }
    window.scrollTo(0, rolagemSalva);
  } finally {
    aplicandoRota = false;
  }
}
window.addEventListener('hashchange', () => { aplicarRotaAtual(); });

// Promoção própria: produto sem opções usa a promoção do produto;
// produto com opções usa a promoção DE CADA opção (preço promocional
// e janela próprios — só o saco de 15kg em oferta, sem baixar o de
// 1kg junto). Com janela agendada (promo_inicio/promo_fim), quem
// manda é a janela conferida aqui, na hora de desenhar — promoção
// que começa ou termina com a página aberta entra/sai sem depender
// de recarregar; sem datas, vale na hora. Esgotado nunca está em
// promoção para o cliente (igual ao servidor). Preço promocional
// maior ou igual ao normal nunca vira "promoção", e desconto
// arredondado 0% vale como preço sem acender a vitrine de ofertas.
// Data da janela no formato do servidor, "AAAA-MM-DDTHH:MM" (aceita
// espaço no lugar do T e segundos sobrando, que são cortados: a
// comparação é por minuto, igual à do servidor — o minuto do fim
// inteiro ainda vale). Valor fora do formato não é janela válida.
function normalizarDataPromoCliente(valor) {
  const m = String(valor || '').trim()
    .match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/);
  return m ? `${m[1]}T${m[2]}` : null;
}
// "Agora" na hora da LOJA (America/Sao_Paulo, igual aos horários e
// ao servidor), no mesmo formato da janela, para comparar por
// texto: aparelho em outro fuso não adianta nem atrasa a promoção —
// ela entra e sai na hora de Muriaé, que é a hora que o lojista
// preencheu no campo datetime-local.
function agoraLocalCliente(agora = new Date()) {
  if (typeof agora === 'string') return normalizarDataPromoCliente(agora);
  const d = agora instanceof Date ? agora : new Date(agora);
  if (Number.isNaN(d.getTime())) return null;
  const sp = partesSaoPauloCliente(d);
  const p2 = (n) => String(n).padStart(2, '0');
  const hora = Math.floor(sp.minutos / 60);
  const minuto = Math.floor(sp.minutos % 60);
  return `${sp.ano}-${p2(sp.mes)}-${p2(sp.dia)}T${p2(hora)}:${p2(minuto)}`;
}
function janelaPromoAtivaCliente(inicio, fim, agora = new Date()) {
  const a = agoraLocalCliente(agora);
  if (!a) return false;
  const ini = normalizarDataPromoCliente(inicio);
  const f = normalizarDataPromoCliente(fim);
  if (ini && a < ini) return false;
  if (f && a > f) return false;
  return true;
}
function promoDoItemCliente(item, agora = new Date()) {
  // item = produto ou opção, cada um com os próprios campos de promoção.
  if (!item || item.preco_promocional == null) return null;
  const base = Number(item.preco);
  const promo = Number(item.preco_promocional);
  if (!Number.isFinite(base) || !Number.isFinite(promo) || promo <= 0 || promo >= base) return null;
  const temJanela = !!(normalizarDataPromoCliente(item.promo_inicio)
    || normalizarDataPromoCliente(item.promo_fim));
  // Estoque conhecido e zerado: fora da promoção, mesmo dentro da
  // janela. Sem campo de estoque (objeto montado na tela), não trava.
  const estoque = Number(item.estoque);
  const temEstoque = item.estoque == null || !Number.isFinite(estoque) || estoque > 0;
  // `vigente` é só a janela (sem datas, vale na hora); `valePreco` é
  // o preço promocional cobrável agora (janela + estoque) e `ativa`
  // é a vitrine de ofertas (valePreco + desconto arredondado de
  // pelo menos 1%): desconto de 1 centavo em R$ 100,00 cobra
  // R$ 99,99, mas não ganha etiqueta/riscado nem entra nas ofertas,
  // igual ao servidor (em_promocao é a vitrine). Esgotado dentro da
  // janela é "promoção vigente, mas esgotado" no painel — nunca
  // "encerrada".
  const vigente = temJanela
    ? janelaPromoAtivaCliente(item.promo_inicio, item.promo_fim, agora)
    : true;
  const desconto = Math.min(99, Math.round((1 - promo / base) * 100));
  const valePreco = temEstoque && vigente;
  const ativa = valePreco && desconto >= 1;
  return {
    ativa, valePreco, vigente, base, preco: promo,
    desconto,
    inicio: item.promo_inicio || null, fim: item.promo_fim || null,
  };
}
function opcaoEmPromocao(v) {
  const promo = promoDoItemCliente(v);
  return !!(promo && promo.ativa);
}
function produtoEmPromocao(p) {
  if (!p) return false;
  if ((p.variantes || []).length) return p.variantes.some(opcaoEmPromocao);
  const promo = promoDoItemCliente(p);
  return !!(promo && promo.ativa);
}
// Nome antigo mantido para os pontos que só perguntam "tem promoção?".
function emPromocao(p) { return produtoEmPromocao(p); }

// Preço que vale agora para o produto (sem opção escolhida): sem
// opções, o promocional vigente ou o normal; com opções, o menor
// preço vigente entre as opções com estoque (o "a partir de").
function precoVigente(p) {
  if (!p) return 0;
  const variantes = p.variantes || [];
  if (variantes.length) {
    const comEstoque = variantes.filter((v) => v.estoque > 0);
    const lista = comEstoque.length ? comEstoque : variantes;
    return Math.min(...lista.map((v) => precoVarianteVigente(p, v)));
  }
  const promo = promoDoItemCliente(p);
  return promo && promo.valePreco ? promo.preco : p.preco;
}

// Preço vigente de uma opção: o preço dela, ou o promocional DELA
// quando a promoção daquela opção está valendo. A promoção do
// produto não se espalha mais pelas opções.
function precoVarianteVigente(p, v) {
  if (!v) return precoVigente(p);
  const promo = promoDoItemCliente(v);
  return promo && promo.valePreco ? promo.preco : v.preco;
}

function produtoEsgotado(p) {
  if (!p) return true;
  const variantes = p.variantes || [];
  return variantes.length ? !variantes.some((v) => v.estoque > 0) : !(p.estoque > 0);
}
// Seções da home: quem dá para comprar vem primeiro, esgotado vai
// para o fim da seção (ordem estável dentro de cada grupo).
function ordenarSemEsgotadosPrimeiro(lista) {
  return [...(lista || [])].sort((a, b) =>
    Number(produtoEsgotado(a)) - Number(produtoEsgotado(b)));
}

// Resumo de preço para cartão/sugestão: o "a partir de" é o menor
// preço vigente entre as opções COM estoque, e riscado/selo/"Só até"
// são dessa mesma opção. Se a mais barata não está em promoção mas
// outra opção está, `outraPromo` conta isso sem fingir que o preço
// exibido é o promocional.
function resumoPrecoProduto(p) {
  const variantes = p.variantes || [];
  if (!variantes.length) {
    const promo = promoDoItemCliente(p);
    const ativa = !!(promo && promo.ativa) && !produtoEsgotado(p);
    return {
      temVariantes: false, esgotado: produtoEsgotado(p),
      // Preço promocional de desconto 0% continua sendo o preço
      // exibido/cobrado; riscado, etiqueta e "Só até" é que somem.
      preco: promo && promo.valePreco && !produtoEsgotado(p)
        ? promo.preco : p.preco,
      base: ativa ? promo.base : null,
      promocao: ativa,
      desconto: ativa ? promo.desconto : 0,
      fim: ativa ? promo.fim : null,
      outraPromo: null,
    };
  }
  const comEstoque = variantes.filter((v) => v.estoque > 0);
  if (!comEstoque.length) {
    return { temVariantes: true, esgotado: true, preco: null, base: null,
      promocao: false, desconto: 0, fim: null, outraPromo: null };
  }
  const ordenadas = [...comEstoque].sort((a, b) =>
    precoVarianteVigente(p, a) - precoVarianteVigente(p, b)
    || Number(opcaoEmPromocao(b)) - Number(opcaoEmPromocao(a)));
  const escolhida = ordenadas[0];
  const promo = promoDoItemCliente(escolhida);
  const ativa = !!(promo && promo.ativa);
  let outraPromo = null;
  if (!ativa) {
    const promos = comEstoque
      .map((v) => ({ v, promo: promoDoItemCliente(v) }))
      .filter((x) => x.promo && x.promo.ativa)
      .sort((a, b) => b.promo.desconto - a.promo.desconto);
    if (promos.length) {
      outraPromo = { rotulo: promos[0].v.rotulo, desconto: promos[0].promo.desconto,
        fim: promos[0].promo.fim, preco: promos[0].promo.preco };
    }
  }
  return {
    temVariantes: true, esgotado: false,
    preco: precoVarianteVigente(p, escolhida),
    base: ativa ? promo.base : null,
    promocao: ativa,
    desconto: ativa ? promo.desconto : 0,
    fim: ativa ? promo.fim : null,
    outraPromo,
  };
}

// Nome de um item de pedido com a variação escolhida, quando houver
// (ex.: "Ração X — 15kg"). Pedidos antigos não têm variante_rotulo.
function nomeItemPedido(i) {
  return i.variante_rotulo ? `${i.nome} — ${i.variante_rotulo}` : i.nome;
}

// "2026-12-19 13:17:03" (banco) e "2026-12-10T09:00" (promoção)
// viram "19/12/2026 às 13:17": data do pedido nunca aparece crua
// do banco, com segundos, na tela do cliente nem na do lojista.
function fmtDataHora(s) {
  if (!s) return '';
  const texto = String(s).trim();
  const [data, horaBruta = ''] = texto.split(/[T ]/);
  const partes = data.split('-');
  if (partes.length !== 3) return texto;
  const hora = horaBruta.slice(0, 5);
  return `${partes[2]}/${partes[1]}/${partes[0]}${hora ? ` às ${hora}` : ''}`;
}


// ---------------------------------------------------------------------------
// Carrossel de banners da home: passa sozinho (5 segundos por banner;
// o de promoção fica 12 segundos), com
// pontinhos para navegar e pausa ao passar o mouse, tocar ou focar.
// O banner de promoção SÓ existe quando há promoção ativa valendo
// (config.tem_promocao_ativa, calculado no servidor); os banners padrão
// padrão aprovados pelo dono estão sempre lá, então o espaço nunca fica sem
// banner. Para trocar/acrescentar banners depois, é só editar esta
// lista — {freteGratis} e {taxaEntrega} viram os valores da loja.
// ---------------------------------------------------------------------------
const BANNERS_HOME = [
  {
    id: 'promocao',
    somenteComPromocao: true,
    duracao: 12000, // promoção fica mais tempo, para a pessoa perceber
    tema: 'laranja',
    icone: 'etiqueta',
    titulo: 'Produtos em <span>promoção</span>',
    texto: 'Rações, petiscos, brinquedos e tudo para o seu pet, com preço especial.',
    selo: 'Ofertas valendo agora',
    botao: 'Ver ofertas',
    acao: 'ofertas',
  },
  {
    id: 'entrega',
    tema: 'azul',
    icone: 'entrega',
    titulo: 'Entrega em <span>Muriaé</span>',
    texto: 'Peça pelo site e receba em casa: {fraseFrete}.',
    selo: '{seloFrete}',
    botao: 'Ver produtos',
    acao: 'produtos',
  },
  {
    id: 'pet',
    tema: 'verde',
    icone: 'pata',
    titulo: 'Tudo para o <span>seu pet</span>',
    texto: 'Rações, petiscos, brinquedos, higiene e acessórios para o seu melhor amigo.',
    selo: 'S/A Armazém Pet',
    botao: 'Ver produtos',
    acao: 'produtos',
  },
  {
    id: 'racoes',
    tema: 'laranja',
    icone: 'racao',
    titulo: 'Rações das <span>melhores marcas</span>',
    texto: 'Para cães, gatos e outros animais, com opções para todo tamanho e idade.',
    selo: 'Qualidade que seu pet merece',
    botao: 'Ver rações',
    acao: 'categorias',
    categoriasSlug: ['racoes-para-caes', 'racoes-para-gatos', 'racoes-para-outros-animais'],
    tituloProdutos: 'Rações',
  },
  {
    id: 'retirada',
    tema: 'azul',
    icone: 'loja',
    titulo: 'Retire na loja <span>sem custo</span>',
    texto: 'Comprou pelo site? Retire aqui na S/A Armazém Pet e não pague entrega.',
    selo: 'Retirada grátis',
    botao: 'Ver produtos',
    acao: 'produtos',
  },
  {
    id: 'saude',
    tema: 'verde',
    icone: 'saude',
    titulo: 'Saúde e cuidado <span>para o seu animal</span>',
    texto: 'Medicamentos, antipulgas, vermífugos e tudo para manter seu pet saudável.',
    selo: 'Cuidado de verdade',
    botao: 'Ver remédios',
    acao: 'categorias',
    categoriasSlug: ['saude-e-veterinaria'],
    tituloProdutos: 'Saúde e Veterinária',
  },
  {
    id: 'pagamento',
    tema: 'laranja',
    icone: 'pagamento',
    titulo: 'Pague <span>na entrega</span>',
    texto: '{pagamentos}: você só paga quando o pedido chegar ou na retirada.',
    selo: '{pagamentos}',
    botao: 'Ver produtos',
    acao: 'produtos',
  },
];
const ICONES_BANNER = {
  etiqueta: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4Z"/><circle cx="7.5" cy="7.5" r="1.3"/></svg>',
  entrega: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h11v10H3z"/><path d="M14 10h4l3 3v4h-7z"/><circle cx="7" cy="19" r="2"/><circle cx="17" cy="19" r="2"/></svg>',
  racao: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10h16l-1.5 9a2 2 0 0 1-2 1.7h-9A2 2 0 0 1 5.5 19L4 10Z"/><path d="M4 10c2-3 5-4 8-4s6 1 8 4"/><circle cx="9" cy="15" r=".6" fill="currentColor"/><circle cx="13" cy="16.5" r=".6" fill="currentColor"/><circle cx="15.5" cy="14" r=".6" fill="currentColor"/></svg>',
  loja: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7"/><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4"/><path d="M2 7h20"/><path d="M22 7v3a2 2 0 0 1-2 2 2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 16 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 12 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 8 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 4 12a2 2 0 0 1-2-2V7"/></svg>',
  saude: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/><path d="M12 8v6M9 11h6"/></svg>',
  pagamento: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/></svg>',
  pata: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="16.5" rx="4.5" ry="3.5"/><ellipse cx="6.5" cy="11" rx="1.8" ry="2.4" transform="rotate(-15 6.5 11)"/><ellipse cx="12" cy="8.5" rx="1.8" ry="2.4"/><ellipse cx="17.5" cy="11" rx="1.8" ry="2.4" transform="rotate(15 17.5 11)"/></svg>',
};
let bannerAtual = 0;
let bannersVisiveis = [];
let timerBanner = null;
const pausasBanner = new Set();
let bannerArrastou = false;
// Assinatura dos banners como foram desenhados por último: recarregar
// a configuração sem nada mudar não reconstrói os slides (reconstruir
// jogava fora o foco do teclado e prendia a pausa "foco" para sempre).
let assinaturaBannersRenderizados = null;

// Pagamentos fixos da loja (decisão de paridade): três interruptores
// Pix/Dinheiro/Cartão nas configurações; a config continua sendo a
// lista dos nomes habilitados. Nome antigo livre (ex.: "Cartão de
// crédito") é reconhecido e mostrado no nome fixo.
const PAGAMENTOS_FIXOS = [
  { chave: 'pix', nome: 'Pix', campo: 'cfg-pag-pix' },
  { chave: 'dinheiro', nome: 'Dinheiro', campo: 'cfg-pag-dinheiro' },
  { chave: 'cartao', nome: 'Cartão', campo: 'cfg-pag-cartao' },
];
function chavePagamento(nome) {
  const n = normalizarBusca(nome);
  if (n.includes('pix')) return 'pix';
  if (n.includes('dinheiro')) return 'dinheiro';
  if (n.includes('cartao')) return 'cartao';
  return '';
}
function pagamentosHabilitados() {
  const lista = Array.isArray(config.formas_pagamento) ? config.formas_pagamento : [];
  const chaves = new Set(lista.map(chavePagamento).filter(Boolean));
  const nomes = PAGAMENTOS_FIXOS.filter((f) => chaves.has(f.chave)).map((f) => f.nome);
  // Config antiga com nome fora dos três: mostra como está, sem inventar.
  return nomes.length ? nomes : lista.map((f) => String(f).trim()).filter(Boolean);
}
function textoPagamentos() {
  const nomes = pagamentosHabilitados()
    .map((n) => (n === 'Pix' ? 'Pix' : n.toLowerCase()));
  if (!nomes.length) return 'Pagamento na entrega ou na retirada';
  if (nomes.length === 1) return nomes[0];
  return `${nomes.slice(0, -1).join(', ')} ou ${nomes[nomes.length - 1]}`;
}
function limiteFreteGratis() {
  const limite = Number(config.frete_gratis_acima);
  return Number.isFinite(limite) && limite > 0 ? limite : 0;
}
// Entrega sempre grátis: taxa R$ 0,00 (o modo que a própria tela de
// configurações sugere) OU limite R$ 0,00 em config antiga. Nesse
// modo nenhum texto pode dizer "a partir de R$ X" nem "faltam R$ X":
// é só "frete grátis", sem barra de progresso.
function entregaSempreGratis() {
  const taxa = Number(config.taxa_entrega);
  return !(Number.isFinite(taxa) && taxa > 0) || limiteFreteGratis() <= 0;
}
function fraseFreteGratis() {
  return entregaSempreGratis()
    ? 'frete grátis'
    : `frete grátis a partir de ${fmt(limiteFreteGratis())}`;
}
function textoBanner(texto) {
  const frase = fraseFreteGratis();
  return String(texto || '')
    .replaceAll('{freteGratis}', fmt(limiteFreteGratis()))
    .replaceAll('{taxaEntrega}', fmt(config.taxa_entrega))
    .replaceAll('{fraseFrete}', frase)
    .replaceAll('{seloFrete}', frase.charAt(0).toUpperCase() + frase.slice(1))
    .replaceAll('{pagamentos}', textoPagamentos());
}
function bannerAcao(acao, bannerId) {
  if (bannerArrastou) return; // foi arraste para trocar de banner, não clique
  const banner = BANNERS_HOME.find((b) => b.id === bannerId);
  if (acao === 'ofertas') { mostrarOfertas(); return; }
  // Cada banner leva ao seu tema: rações mostra rações de cães, gatos e
  // outros animais; saúde mostra remédios; os demais mostram todos os
  // produtos. Sair do modo ofertas aqui é o que evita "Ver produtos"
  // cair de novo nos produtos em promoção.
  sairModoOfertas();
  document.getElementById('busca').value = '';
  if (acao === 'categorias' && banner && banner.categoriasSlug) {
    // Resolve o slug para o id atual: excluir e recriar a categoria
    // (id novo) ou renomear não quebra o destino do banner.
    const ids = banner.categoriasSlug
      .map((slug) => categorias.find((c) => c.slug === slug)?.id)
      .filter(Boolean);
    const temaTemProduto = banner.categoriasSlug.some((slug) => {
      const c = categorias.find((x) => x.slug === slug);
      return c && categoriaTemProdutoAtivo(c);
    });
    if (!ids.length || (categoriasCarregadas && !temaTemProduto)) {
      toast('Essa categoria não está disponível agora.'); return;
    }
    categoriaFiltro = ids.join(',');
    document.getElementById('titulo-produtos').textContent = banner.tituloProdutos || 'Produtos';
    document.getElementById('btn-voltar-ofertas').hidden = false;
    registrarRota(ids.length > 1
      ? `#/categorias/${ids.join(',')}`
      : `#/categoria/${ids[0]}`);
  } else {
    categoriaFiltro = '';
    document.getElementById('titulo-produtos').textContent = 'Nossos produtos';
    document.getElementById('btn-voltar-ofertas').hidden = true;
    registrarRota('#/');
  }
  renderCategorias();
  carregarProdutos().then(rolarParaProdutos);
}
function mostrarBanner(indice) {
  if (!bannersVisiveis.length) return;
  bannerAtual = ((indice % bannersVisiveis.length) + bannersVisiveis.length) % bannersVisiveis.length;
  const trilho = document.getElementById('banner-trilho');
  if (trilho) trilho.style.transform = `translateX(-${bannerAtual * 100}%)`;
  document.querySelectorAll('.banner-pontinho').forEach((ponto, i) => {
    ponto.classList.toggle('ativo', i === bannerAtual);
    if (i === bannerAtual) ponto.setAttribute('aria-current', 'true');
    else ponto.removeAttribute('aria-current');
  });
  document.querySelectorAll('.banner-slide').forEach((slide, i) => {
    slide.setAttribute('aria-hidden', i === bannerAtual ? 'false' : 'true');
    slide.querySelectorAll('button, a').forEach((el) => { el.tabIndex = i === bannerAtual ? 0 : -1; });
  });
}
function reiniciarTimerBanner() {
  clearTimeout(timerBanner);
  timerBanner = null;
  const semMovimento = window.matchMedia
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (semMovimento || bannersVisiveis.length < 2 || pausasBanner.size) return;
  // Cada banner tem seu tempo: 5 segundos, e o de promoção 12.
  const duracao = (bannersVisiveis[bannerAtual] && bannersVisiveis[bannerAtual].duracao) || 5000;
  timerBanner = setTimeout(() => {
    const carrossel = document.getElementById('banner-carrossel');
    // Não passa sozinho com a aba escondida ou fora da tela da loja:
    // espera o próximo ciclo em vez de trocar escondido.
    if (document.hidden || !carrossel || carrossel.offsetParent === null) {
      reiniciarTimerBanner();
      return;
    }
    mostrarBanner(bannerAtual + 1);
    reiniciarTimerBanner();
  }, duracao);
}
function pausarBanner(motivo, pausar) {
  if (pausar) pausasBanner.add(motivo);
  else pausasBanner.delete(motivo);
  reiniciarTimerBanner();
}
function renderBannersHome() {
  const trilho = document.getElementById('banner-trilho');
  const pontinhos = document.getElementById('banner-pontinhos');
  if (!trilho || !pontinhos) return;
  // Guarda o banner pelo id, não pela posição: a promoção entra
  // no índice 0 e deslocava quem estava lendo outro banner para
  // o vizinho, sem tocar em nada.
  const idBannerAtual = bannersVisiveis[bannerAtual]
    ? bannersVisiveis[bannerAtual].id : null;
  bannersVisiveis = BANNERS_HOME.filter((b) => {
    if (b.somenteComPromocao && !config.tem_promocao_ativa) return false;
    // Banner de tema (rações, saúde) só com produto ativo no tema,
    // igual ao de promoção só com promoção: tema vazio (categoria
    // sem produto ativo ou excluída) não chama para grade vazia.
    // Categorias ainda não carregadas (falha de rede na abertura)
    // não escondem o banner: a recarga confere quando chegarem.
    if (b.categoriasSlug && categoriasCarregadas) {
      return b.categoriasSlug.some((slug) => {
        const c = categorias.find((x) => x.slug === slug);
        return c && categoriaTemProdutoAtivo(c);
      });
    }
    return true;
  });
  const indiceMesmoBanner = idBannerAtual
    ? bannersVisiveis.findIndex((b) => b.id === idBannerAtual) : -1;
  if (indiceMesmoBanner >= 0) bannerAtual = indiceMesmoBanner;
  else if (bannerAtual >= bannersVisiveis.length) bannerAtual = 0;
  // Só reconstrói se algo que aparece mudou (banner de promoção
  // entrou/saiu, taxa/pagamentos mudaram o texto): a recarga de
  // configuração de tempos em tempos redesenhava tudo e derrubava
  // o foco de quem estava no botão/pontinho do banner.
  const assinatura = bannersVisiveis
    .map((b) => [b.id, textoBanner(b.titulo), textoBanner(b.texto),
      textoBanner(b.selo), b.botao].join('|'))
    .join('||');
  if (assinatura === assinaturaBannersRenderizados && trilho.children.length) {
    mostrarBanner(bannerAtual);
    reiniciarTimerBanner();
    return;
  }
  assinaturaBannersRenderizados = assinatura;
  // Foco dentro do carrossel antes de reconstruir: devolve para o
  // mesmo botão (pelo banner) ou pontinho (pela posição) depois.
  const carrossel = document.getElementById('banner-carrossel');
  const ativo = document.activeElement;
  const focoNoCarrossel = !!(carrossel && ativo && ativo !== document.body
    && carrossel.contains(ativo));
  const focoAcao = focoNoCarrossel ? (ativo.getAttribute('onclick') || '') : '';
  const focoRotulo = focoNoCarrossel ? (ativo.getAttribute('aria-label') || '') : '';
  trilho.innerHTML = bannersVisiveis.map((b, i) => `
    <article class="banner-slide banner-tema-${b.tema}" role="group"
             aria-roledescription="banner" aria-label="${i + 1} de ${bannersVisiveis.length}"
             onclick="bannerAcao('${b.acao}', '${b.id}')">
      <div class="banner-inner">
        <div class="banner-texto">
          <span class="banner-icone" aria-hidden="true">${ICONES_BANNER[b.icone] || ''}</span>
          <div>
            <h1>${textoBanner(b.titulo)}</h1>
            <p>${textoBanner(b.texto)}</p>
          </div>
        </div>
        <div class="banner-acoes">
          <img src="/logo.svg" alt="" class="banner-logo">
          <div class="banner-badge">${esc(textoBanner(b.selo))}</div>
          <button type="button" class="banner-btn" onclick="event.stopPropagation(); bannerAcao('${b.acao}', '${b.id}')">${esc(b.botao)}</button>
        </div>
      </div>
    </article>`).join('');
  pontinhos.innerHTML = bannersVisiveis.map((b, i) => `
    <button type="button" class="banner-pontinho" aria-label="Ver banner ${i + 1} de ${bannersVisiveis.length}"
            onclick="mostrarBanner(${i}); reiniciarTimerBanner()"></button>`).join('');
  // Banner focado continua existindo (ex.: o de promoção entrou na
  // frente): o carrossel fica nele, em vez de pular para outro e
  // deixar o foco num slide escondido.
  const idBannerFocado = focoAcao.match(/bannerAcao\('[^']*',\s*'([^']+)'\)/)?.[1];
  const indiceFocado = idBannerFocado
    ? bannersVisiveis.findIndex((b) => b.id === idBannerFocado) : -1;
  if (indiceFocado >= 0) bannerAtual = indiceFocado;
  mostrarBanner(bannerAtual);
  if (focoNoCarrossel) {
    const candidatos = [...carrossel.querySelectorAll('button')];
    const alvo = candidatos.find((el) => focoAcao
        && el.getAttribute('onclick') === focoAcao && el.tabIndex >= 0)
      || candidatos.find((el) => focoRotulo
        && el.getAttribute('aria-label') === focoRotulo)
      || candidatos.find((el) => el.classList.contains('banner-btn')
        && el.tabIndex >= 0);
    if (alvo) alvo.focus({ preventScroll: true });
    // Sem alvo (o banner focado saiu) o foco caiu no corpo e o
    // focusout nunca veio: solta a pausa "foco", senão o carrossel
    // fica parado pelo resto da sessão.
    if (!carrossel.contains(document.activeElement)) {
      pausasBanner.delete('foco');
    }
  }
  reiniciarTimerBanner();
}
(function ligarCarrosselBanners() {
  const carrossel = document.getElementById('banner-carrossel');
  if (!carrossel) return;
  carrossel.addEventListener('mouseenter', () => pausarBanner('mouse', true));
  carrossel.addEventListener('mouseleave', () => pausarBanner('mouse', false));
  carrossel.addEventListener('focusin', () => pausarBanner('foco', true));
  carrossel.addEventListener('focusout', () => pausarBanner('foco', false));
  // Arrastar e soltar FORA do banner não pode travar nada: a captura
  // do ponteiro faz o pointerup chegar aqui mesmo soltando fora
  // (mouse não tem captura automática como o toque), e a janela
  // escuta o fim como reserva. Sem isso, a pausa "toque" ficava
  // presa (carrossel parado na sessão) e o próximo pointerup
  // trocava o slide com a distância antiga do arraste.
  // A captura só entra DEPOIS que o arraste passa do limiar: capturar
  // já no pointerdown faz o navegador entregar o clique ao carrossel
  // em vez do botão/bolinha clicado — era o erro de 25/12/2026, em
  // que "Ver remédios/rações/produtos" e as bolinhas não respondiam.
  let inicioX = null;
  let ponteiroArraste = null;
  let capturouArraste = false;
  const terminarArraste = (e, trocar) => {
    if (ponteiroArraste == null) return;
    if (e && e.pointerId != null && e.pointerId !== ponteiroArraste) return;
    if (trocar && inicioX != null && Math.abs(e.clientX - inicioX) > 40) {
      bannerArrastou = true;
      mostrarBanner(bannerAtual + (e.clientX < inicioX ? 1 : -1));
      setTimeout(() => { bannerArrastou = false; }, 50);
    }
    inicioX = null;
    ponteiroArraste = null;
    capturouArraste = false;
    pausarBanner('toque', false);
  };
  carrossel.addEventListener('pointerdown', (e) => {
    if (ponteiroArraste != null) return; // segundo dedo não rouba o arraste
    inicioX = e.clientX;
    ponteiroArraste = e.pointerId;
    capturouArraste = false;
    bannerArrastou = false;
    pausarBanner('toque', true);
  });
  carrossel.addEventListener('pointermove', (e) => {
    if (ponteiroArraste == null || e.pointerId !== ponteiroArraste) return;
    if (capturouArraste || inicioX == null) return;
    // Passou do limiar de troca (40px, o mesmo do pointerup): é
    // arraste, não clique — captura para o pointerup chegar aqui
    // mesmo soltando fora do banner. Capturar já aos 10px criava
    // uma zona morta (11–40px): soltando sobre o botão/bolinha o
    // clique era entregue ao carrossel e nada acontecia.
    if (Math.abs(e.clientX - inicioX) > 40) {
      capturouArraste = true;
      try { carrossel.setPointerCapture(e.pointerId); } catch (err) { /* reserva na janela */ }
    }
  });
  carrossel.addEventListener('pointerup', (e) => terminarArraste(e, true));
  carrossel.addEventListener('pointercancel', (e) => terminarArraste(e, false));
  window.addEventListener('pointerup', (e) => terminarArraste(e, true));
  window.addEventListener('pointercancel', (e) => terminarArraste(e, false));
  window.addEventListener('blur', () => terminarArraste(null, false));
  document.addEventListener('visibilitychange', reiniciarTimerBanner);
})();
renderBannersHome(); // banners padrão já aparecem, mesmo antes da config chegar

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
  registrarRota('#/ofertas');
  renderCategorias();
  carregarProdutos().then(rolarParaProdutos);
}

function sairModoOfertas() {
  somenteOfertas = false;
  // Esconde sempre: o botão também aparece nos temas de banner
  // (rações/remédios), onde somenteOfertas já é falso.
  document.getElementById('btn-voltar-ofertas').hidden = true;
}

function voltarOfertas() {
  sairModoOfertas();
  categoriaFiltro = '';
  document.getElementById('busca').value = '';
  document.getElementById('btn-voltar-ofertas').hidden = true;
  registrarRota('#/');
  renderCategorias();
  document.getElementById('titulo-produtos').textContent = 'Nossos produtos';
  carregarProdutos();
}
function abrirConta(aba = 'pedidos') {
  registrarRota(rotaConta(aba));
  mostrar(false, true, false);
  atualizarConta(aba);
}
async function mostrarAdmin() {
  mostrar(false, false, true);
  if (tokenAdmin()) { await entrarPainelAdmin(); }
}


// ---------------------------------------------------------------------------
// Horários de entrega/retirada e previsão do pedido — mesma lógica do
// servidor (src/horarios.js), copiada para o aviso do checkout nascer
// sem esperar rede. Regra do dono: entrega seg–sex 8h–18h, sábado
// 8h–12h; retirada seg–sex 8h–18h30, sábado 8h–13h; domingos e
// feriados fechado — cada dia da semana editável na aba Horários,
// feriados na aba Feriados e pausa temporária na aba Pausas
// (redesenho estilo iFood, 26/12/2026). Depois do horário de
// entrega (ou durante a pausa) o motoboy não sai mais: o pedido vai
// no próximo horário de entrega, com aviso claro antes de
// confirmar e sem bloquear a compra. A conta é na hora de Muriaé
// (America/Sao_Paulo), mesmo com o aparelho em outro fuso.
// [horarios-loja:inicio-logica] Lógica pura (testável e conferida
// contra o servidor).
// Cópia da lógica de src/horarios.js com sufixo Cliente nos
// nomes (gerada a partir do servidor; mudou lá, regenera aqui
// igual — o teste de paridade confere os dois).
const HORARIOS_PADRAO_CLIENTE = {
  entrega: { dias: [null,
    ['08:00', '18:00'], ['08:00', '18:00'], ['08:00', '18:00'],
    ['08:00', '18:00'], ['08:00', '18:00'], ['08:00', '12:00']] },
  retirada: { dias: [null,
    ['08:00', '18:30'], ['08:00', '18:30'], ['08:00', '18:30'],
    ['08:00', '18:30'], ['08:00', '18:30'], ['08:00', '13:00']] },
};

const DIAS_SEMANA_CLIENTE = ['domingo', 'segunda-feira', 'terça-feira',
  'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];

// Datas em que a loja fecha além dos domingos (feriados e recessos),
// no formato ISO AAAA-MM-DD. Já nasce com o Natal de 2026 e os
// feriados nacionais de 2027 (Ano Novo, Sexta-feira Santa,
// Tiradentes, Dia do Trabalho, Independência, Nossa Senhora
// Aparecida, Finados, Proclamação da República, Consciência Negra
// e Natal); o administrador total edita a lista em Configurações
// (Carnaval e Corpus Christi são ponto facultativo, não feriado
// nacional: entram só se o dono adicionar). Lista vazia gravada de
// propósito fica vazia — o padrão só vale quando ainda não há lista
// nenhuma gravada, e a migração que completa 2027 roda uma vez só
// (marcador no banco), sem ressuscitar o que o dono apagar depois.
const DATAS_FECHADAS_PADRAO_CLIENTE = [
  '2026-12-25',
  '2027-01-01', '2027-03-26', '2027-04-21', '2027-05-01',
  '2027-09-07', '2027-10-12', '2027-11-02', '2027-11-15',
  '2027-11-20', '2027-12-25',
];
const MAX_DATAS_FECHADAS_CLIENTE = 100;
// Data fechada/especial só entra até 3 anos à frente (hora de
// Muriaé): ano digitado errado (9999-12-25) entrava calado, o aviso
// de "feriados fechado" sumia e a loja abria no feriado de verdade.
// Longe demais é recusado nomeando a data, nas duas listas.
const MAX_ANOS_DATA_FUTURA_CLIENTE = 3;

// Horários especiais por data (ex.: véspera de Ano Novo até as
// 14h), no formato { data: 'AAAA-MM-DD', entrega: ['08:00','14:00'],
// retirada: ['08:00','14:00'] } — abertura e fechamento dos dois
// tipos, porque a previsão usa o período inteiro (antes da abertura
// sai no dia a partir dela; depois do fechamento, no próximo dia).
// Já nasce com 31/12/2026 até as 14h nos dois (24/12 é normal, sem
// especial). Lista vazia gravada de propósito fica vazia: o padrão
// só vale quando ainda não há lista nenhuma gravada.
const HORARIOS_ESPECIAIS_PADRAO_CLIENTE = [
  { data: '2026-12-31', entrega: ['08:00', '14:00'], retirada: ['08:00', '14:00'] },
];
const MAX_HORARIOS_ESPECIAIS_CLIENTE = 100;
const p2HorarioCliente = (n) => String(n).padStart(2, '0');

// Aceita AAAA-MM-DD (tela/API) e DD/MM/AAAA (digitado à mão).
// Devolve a data ISO ou null se não for uma data de verdade
// (31/02 não existe e não entra).
function dataFechadaISOCliente(valor) {
  if (typeof valor !== 'string') return null;
  const texto = valor.trim();
  let ano; let mes; let dia;
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto);
  if (m) { [, ano, mes, dia] = m.map(Number); } else {
    m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto);
    if (!m) return null;
    [, dia, mes, ano] = m.map(Number);
  }
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  if (d.getUTCFullYear() !== ano || d.getUTCMonth() !== mes - 1
      || d.getUTCDate() !== dia) return null;
  return `${ano}-${p2HorarioCliente(mes)}-${p2HorarioCliente(dia)}`;
}
function fmtDataBRCliente(iso) {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}
// Limite de data futura: hoje (Muriaé) + 3 anos, inclusive. 29/02
// em ano sem 29/02 no limite cai para 28/02, nunca 01/03.
function limiteDataFuturaISOCliente(agora = new Date()) {
  const sp = partesSaoPauloCliente(agora);
  const ano = sp.ano + MAX_ANOS_DATA_FUTURA_CLIENTE;
  const ultimoDia = new Date(Date.UTC(ano, sp.mes, 0)).getUTCDate();
  return `${ano}-${p2HorarioCliente(sp.mes)}-${p2HorarioCliente(Math.min(sp.dia, ultimoDia))}`;
}
function erroDataDistanteCliente(iso, rotulo) {
  const limite = limiteDataFuturaISOCliente();
  if (iso <= limite) return null;
  return `${rotulo} ${fmtDataBRCliente(iso)} está longe demais: só dá para cadastrar data até ${MAX_ANOS_DATA_FUTURA_CLIENTE} anos à frente (até ${fmtDataBRCliente(limite)}). Confira se o ano não foi digitado errado e tente de novo.`;
}
// Valida a lista inteira vinda da tela/API: cada data precisa
// existir e estar no máximo 3 anos à frente; repetida conta uma
// vez; sai ordenada. Lista vazia é válida (loja abre em todo
// feriado, se o dono quiser).
function validarDatasFechadasCliente(valor) {
  if (!Array.isArray(valor)) {
    return { erro: 'Datas fechadas em formato inválido. Informe uma data por linha, no formato DD/MM/AAAA (ex.: 25/12/2026).' };
  }
  if (valor.length > MAX_DATAS_FECHADAS_CLIENTE) {
    return { erro: `São no máximo ${MAX_DATAS_FECHADAS_CLIENTE} datas fechadas. Apague as que já passaram e tente de novo.` };
  }
  const datas = new Set();
  for (const item of valor) {
    const iso = dataFechadaISOCliente(item);
    if (!iso) {
      return { erro: `"${String(item).trim()}" não é uma data válida. Use DD/MM/AAAA (ex.: 25/12/2026), uma data por linha.` };
    }
    const distante = erroDataDistanteCliente(iso, 'A data fechada');
    if (distante) return { erro: distante };
    datas.add(iso);
  }
  return { datas_fechadas: [...datas].sort() };
}
// Leitura da configuração gravada: sem lista gravada (null) vale o
// padrão (Natal 2026 + feriados de 2027); lista gravada vale como
// está (vazia fica
// vazia), só descartando item torto para nunca quebrar a previsão.
function normalizarDatasFechadasCliente(valor) {
  if (valor == null) return [...DATAS_FECHADAS_PADRAO_CLIENTE];
  if (!Array.isArray(valor)) return [...DATAS_FECHADAS_PADRAO_CLIENTE];
  const datas = new Set();
  for (const item of valor) {
    const iso = dataFechadaISOCliente(item);
    if (iso) datas.add(iso);
  }
  return [...datas].sort().slice(0, MAX_DATAS_FECHADAS_CLIENTE);
}

function horaValidaCliente(valor) {
  return typeof valor === 'string'
    && /^([01]\d|2[0-3]):[0-5]\d$/.test(valor.trim());
}
function minutosDaHoraCliente(valor) {
  const [h, m] = String(valor).split(':').map(Number);
  return h * 60 + m;
}
// Um período válido: [início, fim] com início antes do fim, ou null
// (fechado naquele dia). Qualquer outra coisa é inválida.
function periodoValidoCliente(valor) {
  if (valor == null) return null;
  if (!Array.isArray(valor) || valor.length !== 2
      || !horaValidaCliente(valor[0]) || !horaValidaCliente(valor[1])) return undefined;
  const inicio = valor[0].trim();
  const fim = valor[1].trim();
  if (minutosDaHoraCliente(inicio) >= minutosDaHoraCliente(fim)) return undefined;
  return [inicio, fim];
}
// Dias de um tipo no formato novo (dias[0]=domingo..dias[6]=
// sábado) a partir do que veio: array `dias` de 7, ou o formato
// antigo agrupado { semana, sabado, domingo } expandido (semana
// vira segunda a sexta iguais). Devolve { dias } ou { erroDia }
// com o índice do dia inválido.
function diasDoTipoBrutoCliente(bruto) {
  if (Array.isArray(bruto.dias)) {
    if (bruto.dias.length !== 7) return { erroDia: -1 };
    const dias = [];
    for (let d = 0; d < 7; d += 1) {
      const periodo = periodoValidoCliente(bruto.dias[d]);
      if (periodo === undefined) return { erroDia: d };
      dias.push(periodo);
    }
    return { dias };
  }
  if ('semana' in bruto || 'sabado' in bruto || 'domingo' in bruto) {
    const semana = periodoValidoCliente(bruto.semana);
    const sabado = periodoValidoCliente(bruto.sabado);
    const domingo = periodoValidoCliente(bruto.domingo);
    if (semana === undefined) return { erroDia: 1 };
    if (sabado === undefined) return { erroDia: 6 };
    if (domingo === undefined) return { erroDia: 0 };
    const copia = (p) => (p ? [...p] : null);
    return { dias: [copia(domingo), copia(semana), copia(semana),
      copia(semana), copia(semana), copia(semana), copia(sabado)] };
  }
  return { erroDia: -1 };
}
// Valida o objeto inteiro vindo da tela/API. Cada dia pode vir
// null (sem atendimento daquele tipo naquele dia — ex.: sábado sem
// entrega, só retirada; a tela confirma antes de salvar), mas cada
// tipo precisa de pelo menos um dia aberto: entrega ou retirada
// fechada a semana inteira deixaria a previsão sem dia para
// prometer. Período pela metade/invertido continua inválido. O
// formato antigo agrupado é aceito e sai expandido por dia.
function validarHorariosCliente(valor) {
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) {
    return { erro: 'Horários em formato inválido. Recarregue a página e tente de novo.' };
  }
  const horarios = {};
  for (const tipo of ['entrega', 'retirada']) {
    const bruto = valor[tipo];
    if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) {
      return { erro: `Informe os horários de ${tipo} de cada dia da semana.` };
    }
    const { dias, erroDia } = diasDoTipoBrutoCliente(bruto);
    if (!dias) {
      const rotuloDia = erroDia >= 0
        ? `de ${DIAS_SEMANA_CLIENTE[erroDia]}` : 'da semana';
      return { erro: `Horário de ${tipo} ${rotuloDia} inválido: informe início e fim (ex.: 08:00 às 18:00), com o início antes do fim — ou feche só ${tipo} nesse dia.` };
    }
    horarios[tipo] = { dias };
    if (!dias.some(Boolean)) {
      return { erro: `A loja ficaria sem ${tipo} em dia nenhum. Deixe pelo menos um dia da semana com horário de ${tipo}.` };
    }
  }
  return { horarios };
}
// Leitura da configuração gravada: o que estiver torto volta ao
// padrão daquele pedaço, nunca quebra a loja nem fecha tudo.
// Formato antigo agrupado expande para os dias (migração na
// leitura; o próximo salvamento grava já no formato novo).
function normalizarHorariosCliente(valor) {
  const resultado = validarHorariosCliente(valor);
  if (resultado.horarios) return resultado.horarios;
  const horarios = JSON.parse(JSON.stringify(HORARIOS_PADRAO_CLIENTE));
  if (valor && typeof valor === 'object') {
    for (const tipo of ['entrega', 'retirada']) {
      const bruto = valor[tipo];
      if (bruto && typeof bruto === 'object' && !Array.isArray(bruto)) {
        if (Array.isArray(bruto.dias)) {
          for (let d = 0; d < Math.min(7, bruto.dias.length); d += 1) {
            const periodo = periodoValidoCliente(bruto.dias[d]);
            if (periodo !== undefined) horarios[tipo].dias[d] = periodo;
          }
        } else {
          const semana = periodoValidoCliente(bruto.semana);
          const sabado = periodoValidoCliente(bruto.sabado);
          const domingo = periodoValidoCliente(bruto.domingo);
          if (semana !== undefined) {
            for (let d = 1; d <= 5; d += 1) {
              horarios[tipo].dias[d] = semana ? [...semana] : null;
            }
          }
          if (sabado !== undefined) horarios[tipo].dias[6] = sabado;
          if (domingo !== undefined) horarios[tipo].dias[0] = domingo;
        }
      }
      // Tipo todo fechado gravado à mão não pode quebrar a
      // previsão: volta ao padrão daquele tipo.
      if (!horarios[tipo].dias.some(Boolean)) {
        horarios[tipo] = JSON.parse(JSON.stringify(HORARIOS_PADRAO_CLIENTE[tipo]));
      }
    }
  }
  return horarios;
}

// Valida a lista de horários especiais vinda da tela/API: cada
// item é { data, entrega: [início, fim], retirada: [início, fim] }
// com data de verdade, no máximo 3 anos à frente, e início antes
// do fim nos dois tipos. Mesma
// data repetida igual conta uma vez; repetida com horários
// diferentes é recusada nomeando a data (nunca um vence em
// silêncio). Sai ordenada por data. Lista vazia é válida (sem
// horário especial nenhum).
function validarHorariosEspeciaisCliente(valor) {
  const formato = 'Informe um horário especial por linha, no formato '
    + '"31/12/2026 entrega 08:00-14:00 retirada 08:00-14:00".';
  if (!Array.isArray(valor)) {
    return { erro: `Horários especiais em formato inválido. ${formato}` };
  }
  if (valor.length > MAX_HORARIOS_ESPECIAIS_CLIENTE) {
    return { erro: `São no máximo ${MAX_HORARIOS_ESPECIAIS_CLIENTE} horários especiais. Apague os que já passaram e tente de novo.` };
  }
  const porData = new Map();
  for (const item of valor) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { erro: `Horário especial em formato inválido. ${formato}` };
    }
    const data = dataFechadaISOCliente(item.data);
    if (!data) {
      return { erro: `"${String(item.data ?? '').trim()}" não é uma data válida para horário especial. ${formato}` };
    }
    const distante = erroDataDistanteCliente(data, 'O horário especial de');
    if (distante) return { erro: distante };
    const especial = { data };
    for (const tipo of ['entrega', 'retirada']) {
      const periodo = periodoValidoCliente(item[tipo]);
      if (periodo === undefined) {
        return { erro: `Horário especial de ${tipo} em ${data.slice(8, 10)}/${data.slice(5, 7)}/${data.slice(0, 4)} inválido: informe início e fim (ex.: 08:00-14:00), com o início antes do fim — ou feche só ${tipo} nessa data ("${tipo} fechado").` };
      }
      especial[tipo] = periodo;
    }
    if (!especial.entrega && !especial.retirada) {
      return { erro: `O horário especial de ${data.slice(8, 10)}/${data.slice(5, 7)}/${data.slice(0, 4)} fecha entrega e retirada: dia todo fechado vai na lista de datas fechadas, não nos horários especiais.` };
    }
    const existente = porData.get(data);
    if (existente && JSON.stringify(existente) !== JSON.stringify(especial)) {
      return { erro: `A data ${data.slice(8, 10)}/${data.slice(5, 7)}/${data.slice(0, 4)} aparece duas vezes nos horários especiais, com horários diferentes. Deixe uma linha só para ela.` };
    }
    porData.set(data, especial);
  }
  return { horarios_especiais: [...porData.values()]
    .sort((a, b) => a.data.localeCompare(b.data)) };
}
// Leitura da configuração gravada: sem lista gravada (null) vale o
// padrão (31/12/2026 até as 14h); lista gravada vale como está
// (vazia fica vazia), só descartando item torto para nunca quebrar
// a previsão.
function normalizarHorariosEspeciaisCliente(valor) {
  if (!Array.isArray(valor)) {
    return HORARIOS_ESPECIAIS_PADRAO_CLIENTE.map((e) => ({
      data: e.data,
      entrega: e.entrega ? [...e.entrega] : null,
      retirada: e.retirada ? [...e.retirada] : null,
    }));
  }
  const porData = new Map();
  for (const item of valor) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const data = dataFechadaISOCliente(item.data);
    const entrega = periodoValidoCliente(item.entrega);
    const retirada = periodoValidoCliente(item.retirada);
    // Um tipo null é fechamento parcial válido; torto (undefined)
    // ou os dois fechados descarta o item, sem quebrar a previsão.
    if (!data || entrega === undefined || retirada === undefined
        || (!entrega && !retirada) || porData.has(data)) continue;
    porData.set(data, { data, entrega, retirada });
  }
  return [...porData.values()]
    .sort((a, b) => a.data.localeCompare(b.data))
    .slice(0, MAX_HORARIOS_ESPECIAIS_CLIENTE);
}

function fmtHoraCliente(hora) {
  const [h, m] = String(hora).split(':');
  return m === '00' ? `${Number(h)}h` : `${Number(h)}h${m}`;
}
// Minutos do dia -> "10h" / "10h37" (janela do prazo de entrega).
// Passando da meia-noite (horário de entrega configurado até tarde),
// volta para a madrugada do dia seguinte.
function fmtMinutosDiaCliente(minutos) {
  const m = ((Math.round(minutos) % 1440) + 1440) % 1440;
  return m % 60 === 0 ? `${Math.floor(m / 60)}h`
    : `${Math.floor(m / 60)}h${p2HorarioCliente(m % 60)}`;
}
function textoPeriodoCliente(periodo) {
  return `${fmtHoraCliente(periodo[0])} às ${fmtHoraCliente(periodo[1])}`;
}
// A lista tem alguma data fechada de hoje em diante (hora de
// Muriaé)? É isso que autoriza o texto a dizer "feriados fechado":
// lista vazia ou só com datas passadas = feriado fora da lista é
// dia aberto, e o texto não pode prometer o contrário.
function temDataFechadaFuturaCliente(datasFechadas, agora = new Date()) {
  const sp = partesSaoPauloCliente(agora);
  const hojeISO = `${sp.ano}-${p2HorarioCliente(sp.mes)}-${p2HorarioCliente(sp.dia)}`;
  return normalizarDatasFechadasCliente(datasFechadas).some((d) => d >= hojeISO);
}
// ---- Pausas de atendimento (modelo do protótipo, decisão do dono
// 26/12/2026): LISTA de pausas agendadas, até 50, cada uma
// { id, startsAt, endsAt, fulfillment, reason } — fulfillment é
// 'entrega' | 'retirada' | 'ambos' (aceita também delivery/pickup/
// both na entrada), reason é o motivo opcional de até 80 caracteres
// mostrado ao cliente. startsAt/endsAt são instantes ISO COM fuso
// explícito (Z ou ±HH:MM): número solto ou ISO sem fuso é recusado,
// nunca lido no fuso do servidor. Pausa vigente empurra a previsão
// para depois do retorno; pausa futura que cobre a abertura/janela
// prevista também empurra, e a próxima pausa futura é anunciada
// quando cabe (texto de horários e aviso do checkout). Vencida, a
// pausa some sozinha da leitura. O modelo antigo (uma pausa
// imediata { escopo, ate, criada_em }) é migrado na leitura para
// uma pausa da lista, sem perder o retorno já prometido.
// Segundos são truncados na gravação/leitura: pausa de 60 minutos
// criada às 15h34:27 volta às 16h34, nunca promete 16h35.
const ESCOPOS_PAUSA_CLIENTE = ['entrega', 'retirada', 'ambos'];
const FULFILLMENT_PAUSA_CLIENTE = {
  entrega: 'entrega', delivery: 'entrega',
  retirada: 'retirada', pickup: 'retirada',
  ambos: 'ambos', both: 'ambos',
};
const MAX_PAUSAS_CLIENTE = 50;
const MAX_MOTIVO_PAUSA_CLIENTE = 80;
const MAX_PAUSA_MINUTOS_CLIENTE = 31 * 24 * 60; // teto de 31 dias por pausa
function truncarMinutoCliente(data) {
  return new Date(Math.floor(data.getTime() / 60000) * 60000);
}
// Instante ISO com fuso explícito, ou null. Sem fuso não vale:
// "2026-12-27T15:00" lido no fuso do servidor (UTC na hospedagem)
// pausaria 3 horas fora do que o lojista pediu.
function instanteComFusoCliente(valor) {
  if (typeof valor !== 'string') return null;
  const texto = valor.trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/i
    .exec(texto);
  if (!m) return null;
  // Data/hora precisa EXISTIR: o Date rola 31/02 para 03/03 e
  // 24:00 para o dia seguinte em silêncio — pausa agendada pela API
  // cairia noutro dia sem ninguém perceber. Confere cada parte
  // (ano bissexto inclusive) antes de aceitar o instante.
  const [ano, mes, dia, hora, minuto, segundo] = m.slice(1, 7)
    .map((parte) => (parte == null ? 0 : Number(parte)));
  if (mes < 1 || mes > 12 || hora > 23 || minuto > 59 || segundo > 59) {
    return null;
  }
  const conferencia = new Date(Date.UTC(ano, mes - 1, dia));
  if (conferencia.getUTCFullYear() !== ano
      || conferencia.getUTCMonth() !== mes - 1
      || conferencia.getUTCDate() !== dia) return null;
  if (m[7].toUpperCase() !== 'Z') {
    const fuso = m[7].replace(':', '');
    const horaFuso = Number(fuso.slice(1, 3));
    const minutoFuso = Number(fuso.slice(3, 5));
    if (horaFuso > 14 || minutoFuso > 59
        || (horaFuso === 14 && minutoFuso > 0)) return null;
  }
  const data = new Date(texto);
  return Number.isNaN(data.getTime()) ? null : data;
}
function motivoPausaValidoCliente(valor) {
  if (valor == null || valor === '') return '';
  if (typeof valor !== 'string') return null;
  // Bidi invisível (U+202A–202E, U+2066–2069, U+200E/U+200F,
  // U+061C) sai do motivo: ele é anunciado ao cliente no checkout
  // e não pode inverter a leitura sem aparecer. Letras de
  // qualquer alfabeto ficam.
  const limpo = valor
    .replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/\s+/g, ' ').trim();
  if (limpo.length > MAX_MOTIVO_PAUSA_CLIENTE
      || /[\u0000-\u001f\u007f]/.test(valor)) return null;
  return limpo;
}
// Uma pausa em forma canônica, ou null se torta/vencida. Aceita o
// formato novo e o antigo { escopo, ate, criada_em } (migração).
function normalizarUmaPausaCliente(item, agora = new Date()) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
  const fulfillment = FULFILLMENT_PAUSA_CLIENTE[
    String(item.fulfillment ?? item.escopo ?? '').trim().toLowerCase()];
  if (!fulfillment) return null;
  const reason = motivoPausaValidoCliente(item.reason ?? item.motivo);
  if (reason == null) return null;
  let inicio = instanteComFusoCliente(item.startsAt ?? item.inicio);
  let fim = instanteComFusoCliente(item.endsAt ?? item.fim ?? item.ate);
  if (!fim) return null;
  fim = truncarMinutoCliente(fim);
  if (!inicio) {
    // Legado sem startsAt: vale a criada_em; sem ela, começa agora
    // (a pausa antiga já estava valendo quando foi gravada).
    inicio = instanteComFusoCliente(item.criada_em) || agora;
  }
  inicio = truncarMinutoCliente(inicio);
  if (fim <= inicio) inicio = new Date(fim.getTime() - 60000);
  if (fim <= agora) return null; // vencida some sozinha
  if (fim.getTime() - inicio.getTime() > MAX_PAUSA_MINUTOS_CLIENTE * 60000) {
    return null;
  }
  const idBruto = item.id == null ? '' : String(item.id);
  const id = /^[A-Za-z0-9_-]{1,64}$/.test(idBruto) ? idBruto
    : `pausa-${inicio.getTime()}-${fim.getTime()}-${fulfillment}`;
  return {
    id,
    startsAt: inicio.toISOString(),
    endsAt: fim.toISOString(),
    fulfillment,
    escopo: fulfillment,
    reason,
    motivo: reason,
    ate: fim.toISOString(),
    criada_em: inicio.toISOString(),
  };
}
function normalizarPausasCliente(valor, agora = new Date()) {
  const lista = Array.isArray(valor) ? valor
    : (valor && typeof valor === 'object' ? [valor] : []);
  const vistas = new Set();
  const pausas = [];
  for (const item of lista) {
    const pausa = normalizarUmaPausaCliente(item, agora);
    if (!pausa) continue;
    // Mesmo período e mesmo escopo é a MESMA pausa, mesmo com
    // motivo diferente: o id nasce de período+escopo, então duas
    // assim teriam o mesmo id e o cliente veria um motivo só.
    // Na leitura (banco antigo/manual) fica a primeira; ao salvar,
    // validarPausasCliente recusa a repetida nomeando a que já existe.
    const chave = `${pausa.startsAt}|${pausa.endsAt}|${pausa.fulfillment}`;
    if (vistas.has(chave)) continue;
    vistas.add(chave);
    pausas.push(pausa);
  }
  return pausas
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt)
      || a.endsAt.localeCompare(b.endsAt))
    .slice(0, MAX_PAUSAS_CLIENTE);
}
// Pausas (vigentes e futuras) que afetam um tipo, em ordem.
function pausasDoTipoCliente(pausas, tipo, agora = new Date()) {
  return normalizarPausasCliente(pausas, agora)
    .filter((p) => p.fulfillment === 'ambos' || p.fulfillment === tipo);
}
// Pausa VIGENTE deste tipo agora (a que volta por último, se houver
// sobrepostas), ou null.
function pausaAfetaTipoCliente(pausas, tipo, agora = new Date()) {
  const vigentes = pausasDoTipoCliente(pausas, tipo, agora)
    .filter((p) => new Date(p.startsAt) <= agora);
  if (!vigentes.length) return null;
  return vigentes.sort((a, b) => b.endsAt.localeCompare(a.endsAt))[0];
}
// Compatibilidade: a pausa vigente (qualquer tipo) no formato
// antigo { escopo, ate, criada_em } + campos novos, ou null.
function normalizarPausaCliente(valor, agora = new Date()) {
  const vigentes = normalizarPausasCliente(valor, agora)
    .filter((p) => new Date(p.startsAt) <= agora);
  if (!vigentes.length) return null;
  return vigentes.sort((a, b) => b.endsAt.localeCompare(a.endsAt))[0];
}
// Instante (Date) de um horário de parede em Muriaé numa data:
// converte pelo fuso de verdade, mesmo com servidor/aparelho em
// outro fuso ("pausar até as 15h" é 15h de Muriaé).
function instanteSaoPauloCliente(ano, mes, dia, hora, minuto) {
  const alvo = Date.UTC(ano, mes - 1, dia, hora, minuto);
  let chute = alvo;
  for (let i = 0; i < 3; i += 1) {
    const sp = partesSaoPauloCliente(new Date(chute));
    const parede = Date.UTC(sp.ano, sp.mes - 1, sp.dia,
      Math.floor(sp.minutos / 60), Math.floor(sp.minutos % 60));
    const diferenca = alvo - parede;
    if (!diferenca) break;
    chute += diferenca;
  }
  return new Date(chute);
}
// Valida a lista de pausas vinda da tela/API (modelo do protótipo).
// Cada pausa: startsAt/endsAt ISO com fuso, fim depois do início,
// no máximo 31 dias, início no máximo 3 anos à frente, fulfillment
// válido e reason de até 80 caracteres. Pausa já vencida é recusada
// nomeando o período (quem salva de novo a lista com uma pausa que
// venceu no meio deve tirá-la — a rota de config já descarta as que
// estavam gravadas e venceram, antes de chamar aqui).
function validarPausasCliente(valor, agora = new Date()) {
  if (!Array.isArray(valor)) {
    return { erro: 'Pausas em formato inválido. Recarregue a página e tente de novo.' };
  }
  if (valor.length > MAX_PAUSAS_CLIENTE) {
    return { erro: `São no máximo ${MAX_PAUSAS_CLIENTE} pausas agendadas. Apague as que já passaram e tente de novo.` };
  }
  const limiteInicio = new Date(agora.getTime()
    + MAX_ANOS_DATA_FUTURA_CLIENTE * 366 * 24 * 60 * 60000);
  const pausas = [];
  for (const item of valor) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { erro: 'Pausa em formato inválido. Recarregue a página e tente de novo.' };
    }
    const fulfillment = FULFILLMENT_PAUSA_CLIENTE[
      String(item.fulfillment ?? item.escopo ?? '').trim().toLowerCase()];
    if (!fulfillment) {
      return { erro: 'Escolha o que pausar: entrega, retirada ou entrega e retirada.' };
    }
    const inicioBruto = instanteComFusoCliente(item.startsAt ?? item.inicio);
    const fimBruto = instanteComFusoCliente(item.endsAt ?? item.fim ?? item.ate);
    if (!inicioBruto || !fimBruto) {
      return { erro: 'Informe o início e o fim da pausa com data que existe, hora e fuso (ex.: 2026-12-27T15:00:00-03:00). Data inexistente (31/02), 24:00 e horário sem fuso não entram, para a pausa não cair no dia ou na hora errada.' };
    }
    const inicio = truncarMinutoCliente(inicioBruto);
    const fim = truncarMinutoCliente(fimBruto);
    if (fim <= inicio) {
      return { erro: 'O fim da pausa precisa ser depois do início. Confira os horários e tente de novo.' };
    }
    if (fim.getTime() - inicio.getTime() > MAX_PAUSA_MINUTOS_CLIENTE * 60000) {
      return { erro: 'Cada pausa pode durar no máximo 31 dias. Para fechar por mais tempo, use as datas fechadas em Feriados.' };
    }
    if (inicio > limiteInicio) {
      return { erro: `A pausa está longe demais: só dá para agendar pausa até ${MAX_ANOS_DATA_FUTURA_CLIENTE} anos à frente. Confira se a data não foi digitada errada.` };
    }
    const reason = motivoPausaValidoCliente(item.reason ?? item.motivo);
    if (reason == null) {
      return { erro: `O motivo da pausa precisa ser um texto de até ${MAX_MOTIVO_PAUSA_CLIENTE} caracteres.` };
    }
    if (fim <= agora) {
      return { erro: `A pausa de ${fulfillment} que terminava ${textoRetornoPausaCliente({ endsAt: fim.toISOString() })} já passou e não vale para nenhum pedido. Tire essa pausa da lista e salve de novo.` };
    }
    const pausa = normalizarUmaPausaCliente(
      { ...item, fulfillment, reason,
        startsAt: inicio.toISOString(), endsAt: fim.toISOString() },
      agora);
    if (!pausa) {
      return { erro: 'Pausa em formato inválido. Recarregue a página e tente de novo.' };
    }
    // Repetida (mesmo período e escopo, motivo igual ou não) não
    // entra: as duas teriam o mesmo id e o cliente veria um motivo
    // só, sem saber qual vale. Recusa nomeando a que já existe —
    // para trocar o motivo, cancela a atual e agenda de novo.
    const repetida = pausas.find((p) => p.startsAt === pausa.startsAt
      && p.endsAt === pausa.endsAt && p.fulfillment === pausa.fulfillment);
    if (repetida) {
      return { erro: `Já existe uma pausa de ${repetida.fulfillment} ${textoPeriodoPausaCliente(repetida)}${textoMotivoPausaCliente(repetida)}: o mesmo período não entra duas vezes. Para mudar o motivo, cancele essa pausa e agende de novo.` };
    }
    pausas.push(pausa);
  }
  return { pausas: normalizarPausasCliente(pausas, agora) };
}
// Valida a pausa ÚNICA antiga (compatibilidade da API): null
// cancela; objeto cria uma pausa começando agora, por
// duracao_minutos, ate_hora "15:00" (hora de Muriaé) ou ate ISO
// COM fuso. Devolve também a lista de uma pausa só, para a rota
// gravar no modelo novo.
function validarPausaCliente(valor, agora = new Date()) {
  if (valor === null) return { pausa: null, pausas: [] };
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) {
    return { erro: 'Pausa em formato inválido. Recarregue a página e tente de novo.' };
  }
  // Já veio no modelo novo (startsAt/endsAt): valida como lista de 1.
  if (valor.startsAt != null || valor.endsAt != null) {
    const r = validarPausasCliente([valor], agora);
    if (r.erro) return r;
    return { pausa: r.pausas[0] || null, pausas: r.pausas };
  }
  const fulfillment = FULFILLMENT_PAUSA_CLIENTE[
    String(valor.fulfillment ?? valor.escopo ?? '').trim().toLowerCase()];
  if (!fulfillment) {
    return { erro: 'Escolha o que pausar: entrega, retirada ou entrega e retirada.' };
  }
  const reason = motivoPausaValidoCliente(valor.reason ?? valor.motivo);
  if (reason == null) {
    return { erro: `O motivo da pausa precisa ser um texto de até ${MAX_MOTIVO_PAUSA_CLIENTE} caracteres.` };
  }
  const jeitos = ['duracao_minutos', 'ate_hora', 'ate']
    .filter((campo) => valor[campo] != null);
  if (jeitos.length !== 1) {
    return { erro: 'Informe o retorno da pausa de um jeito só: por quanto tempo pausar ou até que horário.' };
  }
  let ate;
  if (valor.duracao_minutos != null) {
    const duracao = valor.duracao_minutos;
    if (!Number.isInteger(duracao) || duracao < 5
        || duracao > MAX_PAUSA_MINUTOS_CLIENTE) {
      return { erro: 'A pausa precisa durar de 5 minutos a 31 dias. Escolha uma duração (ex.: 1 hora) ou um horário de retorno.' };
    }
    // Sem +1 minuto: 60 min às 15h34:27 volta às 16h34 (truncado).
    ate = truncarMinutoCliente(new Date(agora.getTime() + duracao * 60000));
  } else if (valor.ate_hora != null) {
    if (!horaValidaCliente(valor.ate_hora)) {
      return { erro: 'Informe o horário de retorno da pausa (ex.: 15:00, hora de Muriaé).' };
    }
    const [hora, minuto] = valor.ate_hora.trim().split(':').map(Number);
    const sp = partesSaoPauloCliente(agora);
    ate = instanteSaoPauloCliente(sp.ano, sp.mes, sp.dia, hora, minuto);
    if (ate <= agora) {
      const amanha = somarDiasCliente(sp.ano, sp.mes, sp.dia, 1);
      ate = instanteSaoPauloCliente(amanha.ano, amanha.mes, amanha.dia, hora, minuto);
    }
  } else {
    ate = instanteComFusoCliente(valor.ate);
    if (!ate) {
      return { erro: 'Horário de retorno da pausa inválido: informe data que existe, hora e fuso (ex.: 2026-12-27T15:00:00-03:00) — 31/02 e 24:00 não valem —, ou escolha uma duração (ex.: 1 hora).' };
    }
    ate = truncarMinutoCliente(ate);
  }
  if (ate <= agora) {
    return { erro: 'O retorno da pausa já passou: escolha um horário daqui para frente.' };
  }
  if (ate.getTime() - agora.getTime() > MAX_PAUSA_MINUTOS_CLIENTE * 60000) {
    return { erro: 'A pausa pode durar no máximo 31 dias. Para fechar por mais tempo, use as datas fechadas em Feriados.' };
  }
  const pausa = normalizarUmaPausaCliente({
    startsAt: truncarMinutoCliente(agora).toISOString(),
    endsAt: ate.toISOString(), fulfillment, reason,
  }, agora);
  return { pausa, pausas: pausa ? [pausa] : [] };
}
// "sábado, 26/12/2026, às 15h" — instante na hora de Muriaé, com
// data absoluta (o texto fica gravado no pedido). Minuto truncado,
// nunca arredondado para cima.
function textoInstantePausaCliente(iso) {
  const sp = partesSaoPauloCliente(new Date(iso));
  return `${DIAS_SEMANA_CLIENTE[sp.diaSemana]}, ${p2HorarioCliente(sp.dia)}/${p2HorarioCliente(sp.mes)}/${sp.ano}, `
    + `às ${fmtMinutosDiaCliente(Math.floor(sp.minutos))}`;
}
function textoRetornoPausaCliente(pausa) {
  return textoInstantePausaCliente(pausa.endsAt || pausa.ate);
}
function textoInicioPausaCliente(pausa) {
  return textoInstantePausaCliente(pausa.startsAt || pausa.criada_em);
}
// Período da pausa para o cliente: "sábado, 26/12/2026, das 15h às
// 16h" no mesmo dia; atravessando o dia, nomeia os dois.
function textoPeriodoPausaCliente(pausa) {
  const ini = partesSaoPauloCliente(new Date(pausa.startsAt));
  const fim = partesSaoPauloCliente(new Date(pausa.endsAt || pausa.ate));
  const mesmoDia = ini.ano === fim.ano && ini.mes === fim.mes
    && ini.dia === fim.dia;
  if (mesmoDia) {
    return `${DIAS_SEMANA_CLIENTE[ini.diaSemana]}, ${p2HorarioCliente(ini.dia)}/${p2HorarioCliente(ini.mes)}/${ini.ano}, `
      + `das ${fmtMinutosDiaCliente(Math.floor(ini.minutos))} às ${fmtMinutosDiaCliente(Math.floor(fim.minutos))}`;
  }
  return `de ${textoInicioPausaCliente(pausa)} até ${textoRetornoPausaCliente(pausa)}`;
}
function textoMotivoPausaCliente(pausa) {
  const reason = pausa && (pausa.reason || pausa.motivo);
  return reason ? ` (motivo: ${reason})` : '';
}
// Cadeia de pausas encadeadas/sobrepostas a partir de uma: quem
// começa antes de a cadeia atual terminar entra junto (9h-10h e
// 10h-11h são um fechamento só, com dois motivos). Anunciar só a
// última escondia a vigente e o motivo dela; anunciar só a
// primeira prometia volta no meio da segunda.
function pausasEncadeadasAPartirCliente(inicial, doTipo) {
  if (!inicial) return [];
  const mesma = (a, b) => a.id === b.id && a.startsAt === b.startsAt
    && a.endsAt === b.endsAt;
  const cadeia = [inicial];
  let fim = new Date(inicial.endsAt).getTime();
  let mudou = true;
  while (mudou) {
    mudou = false;
    for (const pausa of doTipo || []) {
      if (cadeia.some((x) => mesma(x, pausa))) continue;
      if (new Date(pausa.startsAt).getTime() <= fim) {
        cadeia.push(pausa);
        fim = Math.max(fim, new Date(pausa.endsAt).getTime());
        mudou = true;
      }
    }
  }
  return cadeia.sort((a, b) => a.startsAt.localeCompare(b.startsAt)
    || a.endsAt.localeCompare(b.endsAt));
}
// Abertura do aviso nomeando a cadeia inteira, cada pausa com
// período e motivo: a vigente como "pausada agora e volta...", as
// seguintes como pausa programada. Uma só mantém o texto de sempre.
function textoCadeiaPausasCliente(rotulo, cadeia, agora = new Date()) {
  if (!cadeia || !cadeia.length) return '';
  const [primeira, ...extras] = cadeia;
  const vigente = new Date(primeira.startsAt) <= agora;
  let texto = vigente
    ? `A ${rotulo} está pausada agora (pausa da loja) e volta ${textoRetornoPausaCliente(primeira)}${textoMotivoPausaCliente(primeira)}.`
    : `Há uma pausa programada de ${rotulo} ${textoPeriodoPausaCliente(primeira)}${textoMotivoPausaCliente(primeira)}${extras.length ? '.' : ', então o atendimento sai depois dela.'}`;
  for (const extra of extras) {
    texto += ` Também há outra pausa programada de ${rotulo} `
      + `${textoPeriodoPausaCliente(extra)}${textoMotivoPausaCliente(extra)}.`;
  }
  if (extras.length) texto += ' Então o atendimento sai depois delas.';
  return texto;
}
// Pausas que o texto de horários anuncia para um tipo: a vigente, a
// próxima futura em até 60 dias e as encadeadas depois dela (a
// próxima termina e outra começa em seguida: anunciar só a próxima
// prometia volta no meio da seguinte). É a mesma lista que entra na
// chave de conferência da previsão quando o aviso usa esse texto.
function pausasAnunciadasTextoHorarioCliente(tipo, pausas, agora = new Date()) {
  const doTipo = pausasDoTipoCliente(pausas, tipo, agora);
  const vigente = doTipo.filter((p) => new Date(p.startsAt) <= agora)
    .sort((a, b) => b.endsAt.localeCompare(a.endsAt))[0] || null;
  const limite = agora.getTime() + 60 * 24 * 60 * 60000;
  const proxima = doTipo
    .filter((p) => new Date(p.startsAt) > agora
      && new Date(p.startsAt).getTime() <= limite)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0] || null;
  const extras = proxima
    ? pausasEncadeadasAPartirCliente(proxima, doTipo)
      .filter((p) => p !== proxima && new Date(p.startsAt) > agora)
    : [];
  return { vigente, proxima, extras };
}

// ---- Feriados e datas conhecidas (aba Feriados) ----
// A aba lista as datas sem o dono digitar data nenhuma: feriados
// nacionais do ano (com a Sexta-feira Santa calculada pela
// Páscoa), pontos facultativos (Carnaval e Corpus Christi —
// nascem abertos, só fecham se o dono fechar) e as vésperas de
// Natal/Ano Novo (24/12 é dia normal; 31/12 tem o especial até as
// 14h). Fechar/abrir continua sendo as listas de datas fechadas e
// horários especiais de sempre — esta lista só nomeia as datas.
function domingoDePascoaFeriadoCliente(ano) {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return { mes, dia };
}
function feriadosConhecidosCliente(ano) {
  const pascoa = domingoDePascoaFeriadoCliente(ano);
  const deslocada = (dias) => {
    const d = new Date(Date.UTC(ano, pascoa.mes - 1, pascoa.dia + dias));
    return { mes: d.getUTCMonth() + 1, dia: d.getUTCDate() };
  };
  const sextaSanta = deslocada(-2);
  const carnaval = deslocada(-47); // terça-feira de Carnaval
  const corpusChristi = deslocada(60);
  const lista = [
    { mes: 1, dia: 1, nome: 'Confraternização Universal (Ano Novo)', tipo: 'feriado' },
    { ...carnaval, nome: 'Carnaval (terça-feira)', tipo: 'facultativo' },
    { ...sextaSanta, nome: 'Sexta-feira Santa', tipo: 'feriado' },
    { mes: 4, dia: 21, nome: 'Tiradentes', tipo: 'feriado' },
    { mes: 5, dia: 1, nome: 'Dia do Trabalho', tipo: 'feriado' },
    { ...corpusChristi, nome: 'Corpus Christi', tipo: 'facultativo' },
    { mes: 9, dia: 7, nome: 'Independência do Brasil', tipo: 'feriado' },
    { mes: 10, dia: 12, nome: 'Nossa Senhora Aparecida', tipo: 'feriado' },
    { mes: 11, dia: 2, nome: 'Finados', tipo: 'feriado' },
    { mes: 11, dia: 15, nome: 'Proclamação da República', tipo: 'feriado' },
    { mes: 11, dia: 20, nome: 'Consciência Negra', tipo: 'feriado' },
    { mes: 12, dia: 24, nome: 'Véspera de Natal', tipo: 'vespera' },
    { mes: 12, dia: 25, nome: 'Natal', tipo: 'feriado' },
    { mes: 12, dia: 31, nome: 'Véspera de Ano Novo', tipo: 'vespera' },
  ];
  return lista
    .map((item) => ({ data: `${ano}-${p2HorarioCliente(item.mes)}-${p2HorarioCliente(item.dia)}`,
      nome: item.nome, tipo: item.tipo }))
    .sort((a, b) => a.data.localeCompare(b.data));
}

// Texto que o cliente lê, na mesma redação do protótipo: "de
// segunda a sexta das 8h às 18h e sábado das 8h às 12h; domingos e
// feriados fechado". O trecho dos feriados só entra com data
// fechada futura na lista; domingo aberto entra como período e o
// "domingos fechado" some. Horário especial próximo (de hoje até
// 60 dias, hora de Muriaé) entra nomeando a data — "horário
// especial em quinta-feira, 31/12/2026, das 8h às 14h" — para o
// cliente saber antes do dia; especial que já passou some do
// texto, e data ao mesmo tempo fechada não anuncia especial
// (fechada vence). A previsão, essa sim, vale para qualquer data
// da lista, perto ou longe.
function textoHorarioCliente(tipo, horarios, datasFechadas, horariosEspeciais,
  agora = new Date(), pausa) {
  const h = normalizarHorariosCliente(horarios)[tipo];
  // Dias na ordem que a pessoa lê (segunda a domingo), agrupando
  // vizinhos com o mesmo período: o padrão continua o texto de
  // sempre — "de segunda a sexta das 8h às 18h e sábado das 8h às
  // 12h; domingos e feriados fechado". Dia fechado só para este
  // tipo entra nomeado ("quarta-feira sem entrega", "sábado sem
  // entrega") em vez de sumir do texto.
  const ordem = [1, 2, 3, 4, 5, 6, 0];
  const grupos = [];
  for (const dia of ordem) {
    const periodo = h.dias[dia];
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && JSON.stringify(ultimo.periodo) === JSON.stringify(periodo)) {
      ultimo.fim = dia;
      ultimo.dias.push(dia);
    } else {
      grupos.push({ inicio: dia, fim: dia, dias: [dia], periodo });
    }
  }
  const rotuloGrupo = (g) => {
    if (g.dias.length === 1) return DIAS_SEMANA_CLIENTE[g.inicio];
    if (g.inicio === 1 && g.fim === 5) return 'de segunda a sexta';
    if (g.dias.length === 2) {
      return `${DIAS_SEMANA_CLIENTE[g.inicio]} e ${DIAS_SEMANA_CLIENTE[g.fim]}`;
    }
    return `de ${DIAS_SEMANA_CLIENTE[g.inicio]} a ${DIAS_SEMANA_CLIENTE[g.fim]}`;
  };
  const abertos = grupos.filter((g) => g.periodo)
    .map((g) => `${rotuloGrupo(g)} das ${textoPeriodoCliente(g.periodo)}`);
  let texto = abertos.length <= 2 ? abertos.join(' e ')
    : `${abertos.slice(0, -1).join(', ')} e ${abertos[abertos.length - 1]}`;
  const feriados = temDataFechadaFuturaCliente(datasFechadas, agora);
  const fechados = [];
  const gruposFechados = grupos.filter((g) => !g.periodo);
  const soDomingoFechado = gruposFechados.length === 1
    && gruposFechados[0].inicio === 0;
  if (soDomingoFechado && feriados) {
    fechados.push('domingos e feriados fechado');
  } else {
    for (const g of gruposFechados) {
      if (g.inicio === 0 && g.dias.length === 1) {
        fechados.push('domingos fechado');
      } else {
        fechados.push(`${rotuloGrupo(g)} sem ${tipo}`);
      }
    }
    if (feriados) fechados.push('feriados fechado');
  }
  if (fechados.length) texto += `; ${fechados.join('; ')}`;
  const sp = partesSaoPauloCliente(agora);
  const hojeISO = `${sp.ano}-${p2HorarioCliente(sp.mes)}-${p2HorarioCliente(sp.dia)}`;
  const limite = somarDiasCliente(sp.ano, sp.mes, sp.dia, 60);
  const limiteISO = `${limite.ano}-${p2HorarioCliente(limite.mes)}-${p2HorarioCliente(limite.dia)}`;
  const fechadas = new Set(normalizarDatasFechadasCliente(datasFechadas));
  for (const especial of normalizarHorariosEspeciaisCliente(horariosEspeciais)) {
    if (especial.data < hojeISO || especial.data > limiteISO
        || fechadas.has(especial.data)) continue;
    const [ano, mes, dia] = especial.data.split('-').map(Number);
    const diaSemana = new Date(Date.UTC(ano, mes - 1, dia)).getUTCDay();
    texto += `; horário especial em ${DIAS_SEMANA_CLIENTE[diaSemana]}, `
      + `${p2HorarioCliente(dia)}/${p2HorarioCliente(mes)}/${ano}, `
      + (especial[tipo]
        ? `das ${textoPeriodoCliente(especial[tipo])}` : `sem ${tipo}`);
  }
  // Pausa vigente deste tipo entra no texto que o cliente lê
  // (home, rodapé), com o motivo; a próxima pausa futura em até
  // 60 dias também é anunciada, para ninguém ser pego de surpresa.
  const { vigente, proxima, extras } = pausasAnunciadasTextoHorarioCliente(
    tipo, pausa, agora);
  if (vigente) {
    texto += `; ${tipo} pausada até ${textoRetornoPausaCliente(vigente)}`
      + textoMotivoPausaCliente(vigente);
  }
  if (proxima) {
    texto += `; pausa programada de ${tipo} ${textoPeriodoPausaCliente(proxima)}`
      + textoMotivoPausaCliente(proxima);
  }
  for (const extra of extras || []) {
    texto += `; pausa programada de ${tipo} ${textoPeriodoPausaCliente(extra)}`
      + textoMotivoPausaCliente(extra);
  }
  return texto;
}

// Data/hora de agora em Muriaé, em pedaços (ano, mês, dia, dia da
// semana 0=domingo, minutos do dia com segundos para a fronteira do
// fechamento ser exata: 17:59:59 ainda entrega, 18:00:00 já não).
function partesSaoPauloCliente(agora = new Date()) {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hourCycle: 'h23', weekday: 'short',
  }).formatToParts(agora);
  const pegar = (tipo) => partes.find((p) => p.type === tipo).value;
  const dias = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    ano: Number(pegar('year')),
    mes: Number(pegar('month')),
    dia: Number(pegar('day')),
    diaSemana: dias[pegar('weekday')],
    minutos: Number(pegar('hour')) * 60 + Number(pegar('minute'))
      + Number(pegar('second')) / 60,
  };
}
function periodoDoDiaCliente(horariosTipo, diaSemana) {
  return horariosTipo.dias[diaSemana];
}
function somarDiasCliente(ano, mes, dia, dias) {
  const d = new Date(Date.UTC(ano, mes - 1, dia + dias));
  return {
    ano: d.getUTCFullYear(), mes: d.getUTCMonth() + 1, dia: d.getUTCDate(),
    diaSemana: d.getUTCDay(),
  };
}
// Previsão de recebimento de um pedido feito agora: dentro do
// horário sai hoje; antes da abertura, hoje a partir da abertura;
// depois do fechamento (ou domingo fechado), no próximo dia com
// atendimento daquele tipo, a partir da abertura. Devolve também o
// aviso pronto para o checkout mostrar ANTES de confirmar.
function previsaoRecebimentoCliente(tipo, horarios, agora = new Date(), datasFechadas,
  horariosEspeciais, pausa) {
  const horariosNorm = normalizarHorariosCliente(horarios);
  const h = horariosNorm[tipo === 'retirada' ? 'retirada' : 'entrega'];
  // O outro tipo no mesmo dia: sábado sem entrega mas com retirada
  // NÃO é "loja fechada, sem entrega nem retirada" no aviso.
  const hOutro = horariosNorm[tipo === 'retirada' ? 'entrega' : 'retirada'];
  const rotulo = tipo === 'retirada' ? 'retirada' : 'entrega';
  const fechadas = new Set(normalizarDatasFechadasCliente(datasFechadas));
  const especiais = new Map(normalizarHorariosEspeciaisCliente(horariosEspeciais)
    .map((e) => [e.data, e]));
  const agoraSP = partesSaoPauloCliente(agora);
  const dataDe = (deslocamento) => {
    const d = somarDiasCliente(agoraSP.ano, agoraSP.mes, agoraSP.dia, deslocamento);
    return { ...d, iso: `${d.ano}-${p2HorarioCliente(d.mes)}-${p2HorarioCliente(d.dia)}` };
  };
  // Período de atendimento numa data: data fechada (feriado/recesso)
  // não atende, igual domingo fechado, mesmo caindo em dia de
  // semana; horário especial manda no lugar do horário da semana
  // naquela data (31/12 até as 14h). Data fechada e especial ao
  // mesmo tempo não salva pela tela; se o banco tiver os dois, a
  // fechada vence — nunca prometer entrega em dia fechado.
  const periodoNaData = (data) => {
    if (fechadas.has(data.iso)) return null;
    const especial = especiais.get(data.iso);
    return especial ? especial[rotulo] : periodoDoDiaCliente(h, data.diaSemana);
  };
  const hoje = dataDe(0);
  const periodoHoje = periodoNaData(hoje);
  let deslocamento = 0;
  let situacao;
  if (periodoHoje && agoraSP.minutos < minutosDaHoraCliente(periodoHoje[0])) {
    situacao = 'antes_abertura';
  } else if (periodoHoje && agoraSP.minutos < minutosDaHoraCliente(periodoHoje[1])) {
    situacao = 'dentro_horario';
  } else {
    situacao = periodoHoje ? 'depois_fechamento' : 'fechado_hoje';
    // Teto folgado: entrega só no domingo + 100 domingos em datas
    // fechadas + 100 domingos em horários especiais sem entrega
    // empurram o próximo dia para ~1.400 dias — o teto antigo de
    // 400 parava num dia fechado e a previsão quebrava (TypeError).
    do {
      deslocamento += 1;
    } while (!periodoNaData(dataDe(deslocamento)) && deslocamento < 1600);
  }
  // Pausas deste tipo (vigente e futuras agendadas): o recebimento
  // nunca cai dentro de uma pausa. Pausa vigente empurra para
  // depois do retorno; pausa futura que cobre a abertura prevista
  // ou a janela de entrega (1 a 2 horas) também empurra — prometer
  // janela atravessando a pausa seria promessa falsa. Se o retorno
  // cai depois do fechamento/domingo/feriado, sai na abertura do
  // próximo dia de atendimento. Pausa que volta antes da abertura
  // não atrasa nada — mas o aviso nomeia a pausa igual.
  const pausasTipo = pausasDoTipoCliente(pausa, rotulo, agora);
  const pausaAtiva = pausaAfetaTipoCliente(pausa, rotulo, agora);
  let inicioServicoMinutos = null; // começo do atendimento (pausa)
  let inicioEhRetornoPausa = false;
  let pausaQueAtrasou = null;
  let pausasQueAtrasaram = [];
  const absolutoPausa = (iso) => {
    const sp = partesSaoPauloCliente(new Date(iso));
    const dias = Math.round(
      (Date.UTC(sp.ano, sp.mes - 1, sp.dia)
        - Date.UTC(agoraSP.ano, agoraSP.mes - 1, agoraSP.dia)) / 86400000);
    return dias * 1440 + Math.floor(sp.minutos);
  };
  const intervalosPausa = pausasTipo.map((p) => ({
    pausa: p,
    inicio: absolutoPausa(p.startsAt),
    fim: absolutoPausa(p.endsAt),
  }));
  const periodoNormal = periodoNaData(dataDe(deslocamento));
  const momentoNormal = periodoNormal
    ? deslocamento * 1440 + (situacao === 'dentro_horario'
      ? Math.floor(agoraSP.minutos) : minutosDaHoraCliente(periodoNormal[0]))
    : Infinity;
  let candidatoAbs = momentoNormal;
  if (intervalosPausa.length && Number.isFinite(momentoNormal)) {
    let abs = momentoNormal;
    let ehRetorno = false;
    let atrasou = null;
    const atrasaram = [];
    for (let volta = 0; volta < 500; volta += 1) {
      const dia = Math.floor(abs / 1440);
      if (dia >= 1600) { abs = 1600 * 1440; break; }
      const periodoDia = periodoNaData(dataDe(dia));
      if (!periodoDia) {
        // Próximo dia com atendimento, na abertura dele.
        let d = dia + 1;
        while (d < 1600 && !periodoNaData(dataDe(d))) d += 1;
        if (d >= 1600) { abs = 1600 * 1440; break; }
        abs = d * 1440 + minutosDaHoraCliente(periodoNaData(dataDe(d))[0]);
        ehRetorno = false;
        continue;
      }
      const abertura = dia * 1440 + minutosDaHoraCliente(periodoDia[0]);
      const fechamento = dia * 1440 + minutosDaHoraCliente(periodoDia[1]);
      if (abs < abertura) { abs = abertura; ehRetorno = false; continue; }
      if (abs >= fechamento) {
        abs = (dia + 1) * 1440;
        ehRetorno = false;
        continue;
      }
      // Conflito: o começo do atendimento dentro da pausa, ou (na
      // entrega) a janela de 1 a 2 horas atravessando a pausa.
      const janelaInicio = rotulo === 'entrega' ? abs + 60 : abs;
      const janelaFim = rotulo === 'entrega' ? abs + 120 : abs;
      const conflito = intervalosPausa.find((iv) =>
        (abs >= iv.inicio && abs < iv.fim)
        || (rotulo === 'entrega'
          && iv.inicio < janelaFim && iv.fim > janelaInicio));
      if (!conflito) break;
      abs = conflito.fim;
      ehRetorno = true;
      atrasou = conflito.pausa;
      // Cadeia inteira que empurrou o atendimento (9h-10h vigente
      // e 10h-11h em seguida): o aviso nomeia todas, não só a
      // última — senão a vigente e o motivo dela somem do aviso.
      if (!atrasaram.some((x) => x.id === conflito.pausa.id
          && x.startsAt === conflito.pausa.startsAt
          && x.endsAt === conflito.pausa.endsAt)) {
        atrasaram.push(conflito.pausa);
      }
    }
    candidatoAbs = abs;
    pausasQueAtrasaram = atrasaram;
    if (abs >= 1600 * 1440) {
      deslocamento = 1600; // cai no "a combinar" abaixo
      situacao = 'pausa';
      pausaQueAtrasou = atrasou || pausaAtiva;
    } else if (abs > momentoNormal) {
      deslocamento = Math.floor(abs / 1440);
      situacao = 'pausa';
      inicioServicoMinutos = abs % 1440;
      inicioEhRetornoPausa = ehRetorno;
      pausaQueAtrasou = atrasou;
    }
  }
  const data = dataDe(deslocamento);
  const periodo = periodoNaData(data);
  if (!periodo) {
    // Configuração extrema além do teto (só editando o banco à
    // mão): previsão "a combinar", nunca erro no checkout.
    return {
      tipo: rotulo,
      situacao: 'sem_previsao',
      prazo_entrega: null,
      dentro_horario: false,
      data: null,
      chave: `${rotulo}:sem-previsao`,
      texto: 'a combinar com a loja',
      aviso: ((pausasQueAtrasaram.length || pausaAtiva)
        ? `${textoCadeiaPausasCliente(rotulo, pausasQueAtrasaram.length
            ? pausasQueAtrasaram
            : pausasEncadeadasAPartirCliente(pausaAtiva, pausasTipo), agora)} `
        : '')
        + `Não consegui calcular o próximo dia de ${rotulo} com os horários e datas fechadas atuais da loja. Você pode confirmar o pedido agora e a loja combina o dia com você pelo WhatsApp.`,
      especial_hoje: false,
      fechamentos: [],
      pausa: pausaAtiva
        ? { ...pausaAtiva, retorno: textoRetornoPausaCliente(pausaAtiva) } : null,
    };
  }
  const dataISO = data.iso;
  // Data ABSOLUTA com ano, nunca "hoje/amanhã": este texto fica
  // gravado no pedido e é relido dias depois (Meus pedidos, painel,
  // WhatsApp reenviado) — "amanhã" gravado envelhecia mentindo.
  const diaTexto = `${DIAS_SEMANA_CLIENTE[data.diaSemana]}, ${p2HorarioCliente(data.dia)}/${p2HorarioCliente(data.mes)}/${data.ano}`;
  // Hoje / dia da previsão são data de horário especial? (Data
  // fechada vence o especial, então fechada não conta.)
  const especialHoje = !!periodoHoje && especiais.has(hoje.iso)
    && !fechadas.has(hoje.iso);
  // Hoje é especial fechando só este tipo (ex.: sem entrega, só
  // retirada): o aviso nomeia o fechamento parcial, sem dizer que
  // a loja inteira fechou.
  const especialHojeSemTipo = !periodoHoje && especiais.has(hoje.iso)
    && !fechadas.has(hoje.iso);
  const especialPrevisao = especiais.has(dataISO) && !fechadas.has(dataISO);
  // Prazo de entrega de 1 a 2 horas (só entrega): dentro do
  // horário conta do pedido (9h -> entre 10h e 11h); antes da
  // abertura ou fora do horário, conta da abertura do dia da
  // previsão (próximo dia de entrega, 8h -> entre 9h e 10h).
  const prazoEntrega = rotulo === 'entrega' ? (() => {
    // Minuto cheio do pedido (9h07:45 conta 9h07, janela entre
    // 10h07 e 11h07): arredondar para cima empurrava a janela um
    // minuto a cada segundo passado do minuto.
    const base = situacao === 'dentro_horario'
      ? Math.floor(agoraSP.minutos)
      : situacao === 'pausa' && inicioServicoMinutos != null
        ? inicioServicoMinutos : minutosDaHoraCliente(periodo[0]);
    const inicio = base + 60;
    const fim = base + 120;
    return {
      inicio_minutos: inicio,
      fim_minutos: fim,
      janela: `entre ${fmtMinutosDiaCliente(inicio)} e ${fmtMinutosDiaCliente(fim)}`
        + (fim >= 1440 ? ' do dia seguinte' : ''),
      a_partir_da_abertura: situacao !== 'dentro_horario'
        && !(situacao === 'pausa' && inicioEhRetornoPausa),
    };
  })() : null;
  const textoPrazo = prazoEntrega
    ? `, entrega ${prazoEntrega.janela} (prazo de 1 a 2 horas`
      + `${situacao === 'pausa' && inicioEhRetornoPausa
          ? ' após o retorno da pausa'
        : prazoEntrega.a_partir_da_abertura
          ? ' a partir da abertura' : ' após o pedido'})`
    : '';
  const texto = (situacao === 'dentro_horario'
    ? `${diaTexto}, dentro do horário ${especialPrevisao ? 'especial ' : ''}de ${rotulo} (${textoPeriodoCliente(periodo)})`
    : situacao === 'pausa'
      ? `${diaTexto}, a partir das ${fmtMinutosDiaCliente(inicioServicoMinutos)}`
        + (inicioEhRetornoPausa ? ` (retorno da pausa de ${rotulo})` : '')
        + (especialPrevisao
          ? ` (horário especial, das ${textoPeriodoCliente(periodo)})` : '')
      : `${diaTexto}, a partir das ${fmtHoraCliente(periodo[0])}`
        + (especialPrevisao
          ? ` (horário especial, das ${textoPeriodoCliente(periodo)})` : '')) + textoPrazo;
  // Dias fechados entre hoje e a previsão (hoje incluído quando a
  // loja já está fechada): o aviso nomeia o feriado em vez de só
  // dizer "próximo dia", para ninguém esperar entrega no Natal.
  const fechamentos = [];
  for (let d = situacao === 'fechado_hoje' ? 0 : 1; d < deslocamento; d += 1) {
    const dia = dataDe(d);
    if (fechadas.has(dia.iso)) {
      fechamentos.push({ ...dia, motivo: 'data_fechada', deslocamento: d });
    } else if (!periodoNaData(dia)) {
      // Sem este tipo no dia: loja toda fechada (os dois tipos sem
      // período, ex.: domingo padrão) ou só este tipo (sábado sem
      // entrega, especial sem entrega) — o aviso não mistura.
      const especialDia = especiais.get(dia.iso);
      const periodoOutro = especialDia
        ? especialDia[tipo === 'retirada' ? 'entrega' : 'retirada']
        : periodoDoDiaCliente(hOutro, dia.diaSemana);
      fechamentos.push({
        ...dia,
        motivo: periodoOutro ? 'sem_tipo' : 'loja_fechada',
        deslocamento: d,
      });
    }
  }
  const rotuloFechamento = (f) => (f.motivo === 'data_fechada'
    ? `${DIAS_SEMANA_CLIENTE[f.diaSemana]}, ${p2HorarioCliente(f.dia)}/${p2HorarioCliente(f.mes)}/${f.ano} (feriado/loja fechada)`
    : f.motivo === 'sem_tipo'
      ? `${DIAS_SEMANA_CLIENTE[f.diaSemana]}, ${p2HorarioCliente(f.dia)}/${p2HorarioCliente(f.mes)}/${f.ano} (sem ${rotulo})`
      : `${DIAS_SEMANA_CLIENTE[f.diaSemana]}, ${p2HorarioCliente(f.dia)}/${p2HorarioCliente(f.mes)}/${f.ano} (${DIAS_SEMANA_CLIENTE[f.diaSemana]}, loja fechada)`);
  const fechamentosFuturos = fechamentos.filter((f) => f.deslocamento > 0);
  const fechamentosLoja = fechamentosFuturos
    .filter((f) => f.motivo !== 'sem_tipo');
  const fechamentosSemTipo = fechamentosFuturos
    .filter((f) => f.motivo === 'sem_tipo');
  // Misturou loja fechada com dia sem este tipo: lista em ordem
  // de data (sábado sem entrega antes do domingo fechado), cada
  // dia com o seu motivo — nunca fora de ordem nem misturando.
  // Lista de fechamentos nomeia só os primeiros dias: previsão a
  // meses de distância listava centenas de dias no aviso.
  const listarFechamentos = (lista) => (lista.length <= 6
    ? lista.map(rotuloFechamento).join(' e ')
    : `${lista.slice(0, 6).map(rotuloFechamento).join(', ')} e mais ${lista.length - 6} dia(s) sem ${rotulo} no caminho`);
  const textoFechamentos = fechamentosLoja.length && fechamentosSemTipo.length
    ? ` No caminho, sem ${rotulo}: ${listarFechamentos(fechamentosFuturos)}.`
    : (fechamentosLoja.length
      ? ` A loja estará fechada em ${listarFechamentos(fechamentosLoja)}, sem entrega nem retirada.`
      : '') + (fechamentosSemTipo.length
      ? ` Sem ${rotulo} em ${listarFechamentos(fechamentosSemTipo)}.`
      : '');
  // Previsão caindo numa data de horário especial (ex.: pedido
  // 30/12 à noite sai 31/12): o aviso diz a janela daquele dia,
  // para ninguém contar com a entrega até as 18h de sempre.
  const textoEspecialPrevisao = deslocamento > 0 && especialPrevisao
    ? ` Nesse dia vale horário especial de ${rotulo}, das ${textoPeriodoCliente(periodo)}.`
    : '';
  let aviso;
  const pausaAviso = pausaQueAtrasou || pausaAtiva;
  const cadeiaPausaAviso = pausasQueAtrasaram.length
    ? pausasQueAtrasaram : (pausaAviso ? [pausaAviso] : []);
  if (situacao === 'pausa' && pausaAviso) {
    const aberturaAviso = textoCadeiaPausasCliente(rotulo, cadeiaPausaAviso, agora);
    aviso = tipo === 'retirada'
      ? `${aberturaAviso}${textoFechamentos}${textoEspecialPrevisao} Você pode confirmar agora e retirar ${texto}.`
      : `${aberturaAviso}${textoFechamentos}${textoEspecialPrevisao} Você pode confirmar agora: seu pedido sai ${texto}.`;
  } else if (situacao === 'dentro_horario' && especialHoje) {
    aviso = tipo === 'retirada'
      ? `Hoje é horário especial de retirada: das ${textoPeriodoCliente(periodoHoje)}. Pedindo agora, você retira hoje na loja.`
      : `Hoje é horário especial de entrega: das ${textoPeriodoCliente(periodoHoje)}. Pedindo agora, a entrega é hoje.`;
  } else if (situacao === 'dentro_horario') {
    aviso = tipo === 'retirada'
      ? `Horário de retirada: ${textoHorarioCliente(tipo, horarios, [...fechadas], [...especiais.values()], agora, pausa)}. Pedindo agora, você retira hoje na loja.`
      : `Horário de entrega: ${textoHorarioCliente(tipo, horarios, [...fechadas], [...especiais.values()], agora, pausa)}. Pedindo agora, a entrega é hoje.`;
  } else if (situacao === 'antes_abertura' && especialHoje) {
    aviso = tipo === 'retirada'
      ? `Hoje é horário especial de retirada (das ${textoPeriodoCliente(periodo)}): a loja ainda não abriu. Você pode confirmar agora e retirar ${texto}.`
      : `Hoje é horário especial de entrega (das ${textoPeriodoCliente(periodo)}): as entregas começam às ${fmtHoraCliente(periodo[0])}. Você pode confirmar agora: seu pedido sai ${texto}.`;
  } else if (situacao === 'antes_abertura') {
    aviso = tipo === 'retirada'
      ? `A loja ainda não abriu para retirada (hoje, ${textoPeriodoCliente(periodo)}). Você pode confirmar agora e retirar ${texto}.`
      : `As entregas de hoje começam às ${fmtHoraCliente(periodo[0])} (${textoPeriodoCliente(periodo)}). Você pode confirmar agora: seu pedido sai ${texto}.`;
  } else if (situacao === 'fechado_hoje' && fechadas.has(hoje.iso)) {
    aviso = tipo === 'retirada'
      ? `Hoje (${DIAS_SEMANA_CLIENTE[hoje.diaSemana]}, ${p2HorarioCliente(hoje.dia)}/${p2HorarioCliente(hoje.mes)}/${hoje.ano}) a loja está fechada por feriado/data fechada, sem retirada.${textoFechamentos}${textoEspecialPrevisao} Você pode confirmar agora e retirar ${texto}.`
      : `Hoje (${DIAS_SEMANA_CLIENTE[hoje.diaSemana]}, ${p2HorarioCliente(hoje.dia)}/${p2HorarioCliente(hoje.mes)}/${hoje.ano}) a loja está fechada por feriado/data fechada, sem entrega nem retirada.${textoFechamentos}${textoEspecialPrevisao} Você pode confirmar agora: seu pedido sai ${texto}.`;
  } else if (especialHojeSemTipo) {
    aviso = tipo === 'retirada'
      ? `Hoje (${DIAS_SEMANA_CLIENTE[hoje.diaSemana]}, ${p2HorarioCliente(hoje.dia)}/${p2HorarioCliente(hoje.mes)}/${hoje.ano}) é horário especial sem retirada (só entrega).${textoFechamentos}${textoEspecialPrevisao} Você pode confirmar agora e retirar ${texto}.`
      : `Hoje (${DIAS_SEMANA_CLIENTE[hoje.diaSemana]}, ${p2HorarioCliente(hoje.dia)}/${p2HorarioCliente(hoje.mes)}/${hoje.ano}) é horário especial sem entrega (só retirada na loja).${textoFechamentos}${textoEspecialPrevisao} Você pode confirmar agora: seu pedido sai ${texto}.`;
  } else if (!periodoHoje && (agoraSP.diaSemana !== 0
      || periodoDoDiaCliente(hOutro, 0))) {
    // Dia sem este tipo (ex.: sábado sem entrega, só retirada) ou
    // com os dois fechados: nomeia o dia e o que falta, sem dizer
    // que a loja fechou inteira quando o outro tipo atende.
    const outroAbertoHoje = !!periodoDoDiaCliente(hOutro, agoraSP.diaSemana);
    const diaHoje = `${DIAS_SEMANA_CLIENTE[hoje.diaSemana]}, ${p2HorarioCliente(hoje.dia)}/${p2HorarioCliente(hoje.mes)}/${hoje.ano}`;
    if (tipo === 'retirada') {
      aviso = outroAbertoHoje
        ? `Hoje (${diaHoje}) não tem retirada (só entrega).${textoFechamentos}${textoEspecialPrevisao} Você pode confirmar agora e retirar ${texto}.`
        : `Hoje (${diaHoje}) a loja está fechada, sem retirada nem entrega.${textoFechamentos}${textoEspecialPrevisao} Você pode confirmar agora e retirar ${texto}.`;
    } else {
      aviso = outroAbertoHoje
        ? `Hoje (${diaHoje}) não tem entrega (só retirada na loja).${textoFechamentos}${textoEspecialPrevisao} Você pode confirmar agora: seu pedido sai ${texto}.`
        : `Hoje (${diaHoje}) a loja está fechada, sem entrega nem retirada.${textoFechamentos}${textoEspecialPrevisao} Você pode confirmar agora: seu pedido sai ${texto}.`;
    }
  } else if (agoraSP.diaSemana === 0 && !periodoHoje
      && !periodoDoDiaCliente(hOutro, 0)) {
    // "e feriados" só com data fechada futura na lista, igual ao
    // texto dos horários — lista vazia não promete feriado fechado.
    const fechamentoDomingo = temDataFechadaFuturaCliente([...fechadas], agora)
      ? 'domingos e feriados fechado' : 'domingos fechado';
    aviso = tipo === 'retirada'
      ? `Domingo a loja é fechada, sem retirada (${fechamentoDomingo}).${textoFechamentos}${textoEspecialPrevisao} Você pode confirmar agora e retirar ${texto}.`
      : `Domingo a loja é fechada, sem entrega nem retirada (${fechamentoDomingo}).${textoFechamentos}${textoEspecialPrevisao} Você pode confirmar agora: seu pedido sai ${texto}.`;
  } else if (especialHoje) {
    // Depois do fechamento especial (31/12 depois das 14h): nomeia
    // o horário especial e os fechamentos no caminho (01/01), e a
    // previsão é o próximo dia de atendimento (sábado 02/01/2027).
    aviso = tipo === 'retirada'
      ? `Fora do horário especial de retirada de hoje (das ${textoPeriodoCliente(periodoHoje)}): a loja já fechou para retirada.${textoFechamentos}${textoEspecialPrevisao} Você pode confirmar agora e retirar ${texto}.`
      : `Fora do horário especial de entrega de hoje (das ${textoPeriodoCliente(periodoHoje)}): o motoboy não faz mais entregas hoje.${textoFechamentos}${textoEspecialPrevisao} Você pode confirmar agora: seu pedido sai ${texto}.`;
  } else {
    aviso = tipo === 'retirada'
      ? `Fora do horário de retirada de hoje (${textoPeriodoCliente(periodoHoje)}): a loja já fechou para retirada.${textoFechamentos}${textoEspecialPrevisao} Você pode confirmar agora e retirar ${texto}.`
      : `Fora do horário de entrega de hoje (${textoPeriodoCliente(periodoHoje)}): o motoboy não faz mais entregas hoje.${textoFechamentos}${textoEspecialPrevisao} Você pode confirmar agora: seu pedido sai ${texto}.`;
  }
  // Dentro do horário o aviso não traz o texto da previsão, então a
  // janela entra como frase própria; fora dele ela já vai dentro do
  // texto ("sai quarta-feira, ..., entrega entre 9h e 10h ...").
  if (prazoEntrega && situacao === 'dentro_horario') {
    aviso += ` Prazo de entrega: ${prazoEntrega.janela} (1 a 2 horas após o pedido).`;
  }
  // Pausas anunciadas neste aviso (entram na chave de conferência:
  // mudou o anúncio entre o pop-up e o OK, reconfirma).
  const pausasAnunciadas = [];
  const anunciarPausa = (p) => {
    if (p && !pausasAnunciadas.some((x) => x.id === p.id
        && x.startsAt === p.startsAt && x.endsAt === p.endsAt)) {
      pausasAnunciadas.push(p);
    }
  };
  if (situacao === 'pausa') cadeiaPausaAviso.forEach(anunciarPausa);
  // Dentro do horário, o aviso traz o texto de horários, que anuncia
  // a pausa vigente e a próxima futura em até 60 dias — e também os
  // horários especiais próximos. Tudo isso entra na chave.
  const avisoUsaTextoHorario = situacao === 'dentro_horario'
    && !especialHoje;
  let especiaisAnunciados = [];
  if (avisoUsaTextoHorario) {
    const { vigente, proxima, extras } = pausasAnunciadasTextoHorarioCliente(
      rotulo, pausa, agora);
    anunciarPausa(vigente);
    anunciarPausa(proxima);
    (extras || []).forEach(anunciarPausa);
    const limiteEsp = somarDiasCliente(agoraSP.ano, agoraSP.mes, agoraSP.dia, 60);
    const limiteEspISO = `${limiteEsp.ano}-${p2HorarioCliente(limiteEsp.mes)}-${p2HorarioCliente(limiteEsp.dia)}`;
    especiaisAnunciados = [...especiais.values()]
      .filter((e) => e.data >= hoje.iso && e.data <= limiteEspISO
        && !fechadas.has(e.data))
      .map((e) => `${e.data}:${e[rotulo] ? e[rotulo].join('-') : 'sem-tipo'}`);
  }
  // Pausa vigente que volta antes da abertura: não atrasa a
  // previsão, mas a pessoa fica sabendo da pausa e da volta igual.
  if (pausaAtiva && situacao !== 'pausa' && !avisoUsaTextoHorario) {
    const cadeiaAtiva = pausasEncadeadasAPartirCliente(pausaAtiva, pausasTipo);
    cadeiaAtiva.forEach(anunciarPausa);
    aviso = cadeiaAtiva.length > 1
      ? `${textoCadeiaPausasCliente(rotulo, cadeiaAtiva, agora)} `
        + `Tudo isso é antes do próximo horário de ${rotulo}. ${aviso}`
      : `A ${rotulo} está pausada agora (pausa da loja) `
        + `e volta ${textoRetornoPausaCliente(pausaAtiva)}${textoMotivoPausaCliente(pausaAtiva)}, antes do próximo `
        + `horário de ${rotulo}. ${aviso}`;
  }
  // Pausa futura ainda hoje/no dia da previsão, depois do momento
  // previsto (retirada antes dela é possível; entrega sai antes):
  // anuncia para a pessoa não chegar no meio da pausa. Dentro do
  // horário o texto de horários já anunciou a próxima.
  if (situacao !== 'pausa' && !avisoUsaTextoHorario) {
    const fechamentoDia = deslocamento * 1440
      + minutosDaHoraCliente(periodo[1]);
    const futura = intervalosPausa
      .filter((iv) => iv.inicio > candidatoAbs
        && iv.inicio < fechamentoDia)
      .sort((a, b) => a.inicio - b.inicio)[0];
    if (futura) {
      const cadeiaFutura = pausasEncadeadasAPartirCliente(futura.pausa, pausasTipo)
        .filter((p) => new Date(p.startsAt) > agora);
      cadeiaFutura.forEach(anunciarPausa);
      aviso += ` Atenção: pausa programada de ${rotulo} `
        + `${textoPeriodoPausaCliente(futura.pausa)}${textoMotivoPausaCliente(futura.pausa)}.`;
      for (const extra of cadeiaFutura) {
        if (extra === futura.pausa) continue;
        aviso += ` Também há outra pausa programada de ${rotulo} `
          + `${textoPeriodoPausaCliente(extra)}${textoMotivoPausaCliente(extra)}.`;
      }
    }
  }
  return {
    tipo: rotulo,
    situacao,
    prazo_entrega: prazoEntrega,
    dentro_horario: situacao === 'dentro_horario',
    data: dataISO,
    // Chave de conferência da previsão exibida: cobre tipo, data,
    // situação, período do dia da previsão, período de hoje, se
    // hoje/o dia da previsão são horário especial, os fechamentos
    // no caminho COM O MOTIVO de cada um, os horários especiais
    // futuros anunciados no aviso, as pausas anunciadas (vigente,
    // que atrasou e futura, com motivo) E a janela de 1 a 2 horas
    // da entrega. Sem isso, o aviso mudava entre o pop-up e o OK
    // (motivo do fechamento, especial novo, pausa nova) sem o
    // servidor pedir reconfirmação. Quem compara (tela e servidor)
    // tolera a janela andar poucos minutos — ver
    // previsaoEsperadaConfere no servidor.
    chave: [rotulo, dataISO, situacao,
      periodo ? periodo.join('-') : 'fechado',
      periodoHoje ? periodoHoje.join('-') : 'fechado-hoje',
      especialHoje ? 'especial-hoje' : 'normal-hoje',
      especialPrevisao ? 'especial-previsao' : 'normal-previsao',
      fechamentos.map((f) => `${f.iso}:${f.motivo}`).join(','),
      especiaisAnunciados.join(','),
      pausasAnunciadas.length
        ? pausasAnunciadas.map((p) =>
          `pausa-${p.startsAt}-${p.endsAt}-${p.fulfillment}-${p.reason}`).join(',')
        : 'sem-pausa',
      prazoEntrega
        ? `janela-${prazoEntrega.inicio_minutos}-${prazoEntrega.fim_minutos}`
        : 'sem-janela'].join(':'),
    texto,
    aviso,
    especial_hoje: especialHoje,
    fechamentos: fechamentos.map((f) => f.iso),
    pausa: pausaAviso
      ? { ...pausaAviso, retorno: textoRetornoPausaCliente(pausaAviso) } : null,
    pausas_anunciadas: pausasAnunciadas.map((p) => ({
      ...p, retorno: textoRetornoPausaCliente(p),
    })),
  };
}
// [horarios-loja:fim-logica]

// ---------------------------------------------------------------------------
// Mensagens de datas festivas (pedido do dono, 22/12/2026): uma faixa
// fininha no topo das páginas do cliente — meio-termo, nem invisível nem
// chamativa demais — e, ao finalizar a compra perto da data, a
// saudação maior na tela de confirmação, depois que a venda fechou.
// Ajuste do dono em 25/12/2026: na PRIMEIRA entrada no site dentro
// do período festivo, um pop-up grande de boas-vindas recebe a
// pessoa (a faixa fininha pode passar despercebida); ao fechar,
// fica só a faixa. O navegador lembra o período já visto
// (localStorage), então não repete a cada visita — véspera e dia
// são o mesmo período (24 e 25/12 veem uma vez só), e a Sexta-feira
// Santa entra no período da Páscoa.
// Janelas: Natal, Ano Novo e Páscoa na véspera e no dia (a véspera
// dessas é festa); feriados nacionais só no dia (véspera de feriado
// comum não é festa e a faixa não pode virar paisagem). Sexta-feira
// Santa entra só no dia, com texto respeitoso na faixa e a saudação
// de Páscoa na confirmação. Finados é só faixa respeitosa, sem
// saudação maior na confirmação: dia de luto não combina com
// "feliz". Carnaval e Corpus Christi ficam fora — são ponto
// facultativo, não feriado nacional, mesmo critério da lista de
// datas fechadas. A faixa é só texto, sem botão, fica
// atrás do carrinho e do checkout (não atrapalha a compra), some
// sozinha no dia seguinte e NÃO aparece na área do lojista (ajuste
// do dono no mesmo dia: saudação é só para o cliente). A conta é na
// data de Muriaé
// (America/Sao_Paulo), igual aos horários, mesmo com o aparelho em
// outro fuso. A Páscoa é calculada (computus gregoriano), então
// vale para qualquer ano, sem lista para atualizar.
// [datas-festivas:inicio-logica] Lógica pura (testável com data
// simulada: véspera, dia e dia seguinte de cada data).
function domingoDePascoaCliente(ano) {
  // Algoritmo gregoriano anônimo (computus): devolve mês e dia do
  // domingo de Páscoa daquele ano.
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return { mes, dia };
}
// Todas as datas festivas de um ano. `vespera` marca as que também
// aparecem no dia anterior; `prioridade` resolve o dia em que duas
// caem juntas (Páscoa no dia de Tiradentes, por exemplo: vale a
// Páscoa). Sem `confTitulo`, a confirmação não mostra saudação
// maior (Finados). `confTextoVespera`/`confTituloVespera`, quando
// existem, valem só na véspera; sem eles, vale o texto do dia.
function eventosFestivosDoAnoCliente(ano) {
  const pascoa = domingoDePascoaCliente(ano);
  const sextaSanta = new Date(Date.UTC(ano, pascoa.mes - 1, pascoa.dia - 2));
  return [
    {
      chave: 'ano-novo', tema: 'ano-novo', mes: 1, dia: 1,
      vespera: true, prioridade: 30,
      faixaVespera: 'Véspera de Ano Novo — Feliz Ano Novo! Que o ano que chega traga saúde e alegria para você e seu pet.',
      faixaDia: 'Feliz Ano Novo! A S/A Armazém Pet deseja um ano de saúde e alegria para você, sua família e seu pet.',
      popupTitulo: 'Feliz Ano Novo!',
      popupTextoVespera: 'Que o ano que chega traga saúde e alegria para você, sua família e seu pet.',
      popupTexto: 'A S/A Armazém Pet deseja um ano de saúde e alegria para você, sua família e seu pet.',
      confTitulo: 'Feliz Ano Novo!',
      confTextoVespera: 'Obrigado pela compra! Que o ano que chega traga saúde e alegria para você, sua família e seu pet.',
      confTexto: 'Obrigado pela compra! Que este ano traga saúde e alegria para você, sua família e seu pet.',
    },
    {
      chave: 'sexta-feira-santa', tema: 'pascoa',
      mes: sextaSanta.getUTCMonth() + 1, dia: sextaSanta.getUTCDate(),
      vespera: false, prioridade: 20,
      faixaDia: 'Sexta-feira Santa — desejamos um fim de semana de Páscoa de paz para você e sua família.',
      popupTitulo: 'Sexta-feira Santa',
      popupTexto: 'Desejamos um fim de semana de Páscoa de paz para você e sua família.',
      confTitulo: 'Feliz Páscoa!',
      confTexto: 'Obrigado pela compra! Que seu fim de semana de Páscoa seja de paz e alegria, para você, sua família e seu pet.',
    },
    {
      chave: 'pascoa', tema: 'pascoa', mes: pascoa.mes, dia: pascoa.dia,
      vespera: true, prioridade: 30,
      faixaVespera: 'Véspera de Páscoa — Feliz Páscoa! Que seu fim de semana seja de paz e alegria, para você e seu pet.',
      faixaDia: 'Feliz Páscoa! A S/A Armazém Pet deseja um domingo de paz e alegria para você, sua família e seu pet.',
      popupTitulo: 'Feliz Páscoa!',
      popupTextoVespera: 'Que seu fim de semana de Páscoa seja de paz e alegria, para você, sua família e seu pet.',
      popupTexto: 'A S/A Armazém Pet deseja um domingo de paz e alegria para você, sua família e seu pet.',
      confTitulo: 'Feliz Páscoa!',
      confTextoVespera: 'Obrigado pela compra! Que seu fim de semana de Páscoa seja de paz e alegria, para você, sua família e seu pet.',
      confTexto: 'Obrigado pela compra! Que seu domingo de Páscoa seja de paz e alegria, para você, sua família e seu pet.',
    },
    {
      chave: 'tiradentes', tema: 'feriado', mes: 4, dia: 21,
      vespera: false, prioridade: 10,
      faixaDia: '21 de abril — Dia de Tiradentes. A S/A Armazém Pet deseja um bom feriado para você e seu pet.',
      popupTitulo: 'Dia de Tiradentes',
      confTitulo: 'Bom feriado!',
      confTexto: 'Obrigado pela compra! Hoje é o Dia de Tiradentes — aproveite o feriado com quem você gosta (e com seu pet).',
    },
    {
      chave: 'dia-do-trabalho', tema: 'feriado', mes: 5, dia: 1,
      vespera: false, prioridade: 10,
      faixaDia: '1º de maio — Dia do Trabalho. Parabéns a quem trabalha todos os dias, inclusive cuidando dos animais!',
      popupTitulo: 'Feliz Dia do Trabalho!',
      confTitulo: 'Feliz Dia do Trabalho!',
      confTexto: 'Obrigado pela compra! Parabéns a quem trabalha todos os dias, inclusive cuidando dos animais.',
    },
    {
      chave: 'independencia', tema: 'brasil', mes: 9, dia: 7,
      vespera: false, prioridade: 10,
      faixaDia: '7 de setembro — Dia da Independência do Brasil. A S/A Armazém Pet celebra com você: viva o Brasil!',
      popupTitulo: 'Viva o Brasil!',
      confTitulo: 'Viva o Brasil!',
      confTexto: 'Obrigado pela compra! Hoje celebramos a Independência do Brasil. Bom feriado para você, sua família e seu pet.',
    },
    {
      chave: 'aparecida', tema: 'feriado', mes: 10, dia: 12,
      vespera: false, prioridade: 10,
      faixaDia: '12 de outubro — Dia de Nossa Senhora Aparecida, padroeira do Brasil, e Dia das Crianças. Bom feriado para toda a família!',
      popupTitulo: 'Bom feriado!',
      confTitulo: 'Bom feriado!',
      confTexto: 'Obrigado pela compra! Hoje é o Dia de Nossa Senhora Aparecida e o Dia das Crianças — bom feriado para toda a família.',
    },
    {
      chave: 'finados', tema: 'finados', mes: 11, dia: 2,
      vespera: false, prioridade: 10,
      faixaDia: '2 de novembro — Dia de Finados. Nosso respeito e carinho a quem guarda saudade de alguém querido.',
      // Sem saudação maior na confirmação: dia de luto. O pop-up de
      // boas-vindas também é respeitoso, sem "feliz".
      popupTitulo: 'Dia de Finados',
      popupTexto: 'Nosso respeito e carinho a quem guarda saudade de alguém querido.',
      confTitulo: null, confTexto: null,
    },
    {
      chave: 'proclamacao-da-republica', tema: 'brasil', mes: 11, dia: 15,
      vespera: false, prioridade: 10,
      faixaDia: '15 de novembro — Dia da Proclamação da República. A S/A Armazém Pet deseja um bom feriado para você e seu pet.',
      popupTitulo: 'Bom feriado!',
      confTitulo: 'Bom feriado!',
      confTexto: 'Obrigado pela compra! Hoje é o Dia da Proclamação da República — aproveite o feriado com quem você gosta (e com seu pet).',
    },
    {
      chave: 'consciencia-negra', tema: 'consciencia', mes: 11, dia: 20,
      vespera: false, prioridade: 10,
      faixaDia: '20 de novembro — Dia da Consciência Negra. Respeito e igualdade todos os dias.',
      popupTitulo: 'Dia da Consciência Negra',
      confTitulo: 'Dia da Consciência Negra',
      confTexto: 'Obrigado pela compra! Hoje é o Dia da Consciência Negra: respeito e igualdade todos os dias.',
    },
    {
      chave: 'natal', tema: 'natal', mes: 12, dia: 25,
      vespera: true, prioridade: 30,
      faixaVespera: 'Véspera de Natal — a S/A Armazém Pet deseja um Feliz Natal para você, sua família e seu pet!',
      faixaDia: 'Feliz Natal! A S/A Armazém Pet deseja um Natal de paz e alegria para você, sua família e seu pet.',
      popupTitulo: 'Feliz Natal!',
      popupTextoVespera: 'A S/A Armazém Pet deseja um Feliz Natal para você, sua família e seu pet!',
      popupTexto: 'A S/A Armazém Pet deseja um Natal de paz e alegria para você, sua família e seu pet.',
      confTitulo: 'Feliz Natal!',
      confTexto: 'Obrigado pela compra! Que seu Natal seja de paz e alegria, para você, sua família e seu pet.',
    },
  ];
}
// A mensagem festiva de uma data (ano/mês/dia em Muriaé), ou null
// fora das janelas. Olha também o ano seguinte para a véspera do
// Ano Novo (31/12) enxergar o 1º de janeiro que vem aí.
function mensagemFestivaCliente(ano, mes, dia) {
  if (![ano, mes, dia].every(Number.isFinite)) return null;
  const hoje = Date.UTC(ano, mes - 1, dia);
  let melhor = null;
  for (const anoEvento of [ano, ano + 1]) {
    for (const evento of eventosFestivosDoAnoCliente(anoEvento)) {
      const diferenca = Math.round(
        (Date.UTC(anoEvento, evento.mes - 1, evento.dia) - hoje) / 86400000);
      const momento = diferenca === 0 ? 'dia'
        : (diferenca === 1 && evento.vespera ? 'vespera' : null);
      if (!momento) continue;
      const candidato = { evento, momento, diferenca, anoEvento };
      if (!melhor
          || evento.prioridade > melhor.evento.prioridade
          || (evento.prioridade === melhor.evento.prioridade
            && diferenca < melhor.diferenca)) {
        melhor = candidato;
      }
    }
  }
  if (!melhor) return null;
  const { evento, momento, anoEvento } = melhor;
  const naVespera = momento === 'vespera';
  const faixa = naVespera ? evento.faixaVespera : evento.faixaDia;
  // Período do pop-up de boas-vindas (uma vez só): véspera e dia
  // são o mesmo período, com o ano DO EVENTO (31/12 e 01/01 caem
  // no mesmo Ano Novo); a Sexta-feira Santa faz parte do período
  // da Páscoa, para não receber a pessoa duas vezes no mesmo fim
  // de semana.
  const chavePeriodo = evento.chave === 'sexta-feira-santa'
    ? 'pascoa' : evento.chave;
  return {
    chave: evento.chave,
    tema: evento.tema,
    momento,
    periodo: `${chavePeriodo}-${anoEvento}`,
    faixa,
    boasVindas: {
      titulo: evento.popupTitulo || evento.confTitulo || faixa,
      texto: (naVespera && evento.popupTextoVespera)
        || evento.popupTexto || faixa,
    },
    confirmacao: evento.confTitulo ? {
      titulo: (naVespera && evento.confTituloVespera) || evento.confTitulo,
      texto: (naVespera && evento.confTextoVespera) || evento.confTexto,
    } : null,
  };
}
function mensagemFestivaAgoraCliente(agora = new Date()) {
  const sp = partesSaoPauloCliente(agora);
  return mensagemFestivaCliente(sp.ano, sp.mes, sp.dia);
}
// [datas-festivas:fim-logica]
// Faixa do topo: nasce certa já na abertura (sem esperar a API) e
// continua certa com a página aberta virando a meia-noite — confere
// de minuto em minuto e ao voltar para a aba. Só mexe na própria
// faixa: carrinho, checkout e o resto da tela não são tocados.
function atualizarFaixaFestiva() {
  const faixa = document.getElementById('faixa-festiva');
  if (!faixa) return;
  const areaLojista = document.getElementById('view-admin');
  // Área do lojista aberta (login ou painel): sem faixa festiva,
  // mesmo com a conferência de minuto em minuto rodando. Ao voltar
  // para loja/conta/detalhe, mostrar()/abrirDetalhe() chamam daqui
  // e a faixa do cliente reaparece na hora, se for data festiva.
  const mensagem = areaLojista && !areaLojista.hidden
    ? null : mensagemFestivaAgoraCliente();
  if (!mensagem) {
    faixa.hidden = true;
    faixa.textContent = '';
    faixa.className = 'faixa-festiva';
    return;
  }
  faixa.className = `faixa-festiva festa-${mensagem.tema}`;
  if (faixa.textContent !== mensagem.faixa) {
    faixa.textContent = mensagem.faixa;
  }
  faixa.hidden = false;
}
atualizarFaixaFestiva();
setInterval(atualizarFaixaFestiva, 60 * 1000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) atualizarFaixaFestiva();
});
// Pop-up grande de boas-vindas da data festiva (pedido do dono,
// 25/12/2026): só na primeira entrada do período festivo, só para
// o cliente (nunca na área do lojista). O período visto fica
// gravado neste navegador; fechar (botão, ✕, clique fora ou Esc)
// deixa só a faixa fininha no topo. Marca como visto ANTES de
// abrir: se o navegador não deixar gravar, não abre — melhor não
// mostrar do que repetir a cada visita. Entrada é a abertura da
// página: virar a meia-noite com a página aberta só troca a faixa,
// sem interromper quem já está comprando com um pop-up.
const CHAVE_POPUP_FESTIVO_VISTO = 'popup_festivo_visto';
let popupFestivoAberto = false;
let focoAntesPopupFestivo = null;
function periodosFestivosVistos() {
  try {
    const lista = JSON.parse(
      localStorage.getItem(CHAVE_POPUP_FESTIVO_VISTO) || '[]');
    return Array.isArray(lista)
      ? lista.filter((item) => typeof item === 'string') : [];
  } catch (e) {
    return null; // sem acesso ao armazenamento: não dá para lembrar
  }
}
function marcarPeriodoFestivoVisto(periodo) {
  const vistos = periodosFestivosVistos();
  if (vistos === null) return false;
  if (vistos.includes(periodo)) return false;
  try {
    // Guarda só os períodos recentes (a lista não cresce para sempre).
    localStorage.setItem(CHAVE_POPUP_FESTIVO_VISTO,
      JSON.stringify([...vistos, periodo].slice(-12)));
    return true;
  } catch (e) {
    return false;
  }
}
async function mostrarPopupFestivoBoasVindas() {
  const fundo = document.getElementById('popup-festivo-backdrop');
  if (!fundo || popupFestivoAberto) return;
  // Só na vitrine, e só depois que a rota inicial já abriu (quem
  // chama é o fim da carga inicial): link direto para produto ou
  // conta não marca o período como visto nem rouba o foco do
  // detalhe — a boas-vindas fica para a primeira entrada na
  // vitrine. Na área do lojista, nunca.
  const naVitrine = () => {
    const loja = document.getElementById('view-loja');
    const detalhe = document.getElementById('view-detalhe');
    const conta = document.getElementById('view-conta');
    const admin = document.getElementById('view-admin');
    return !!loja && !loja.hidden
      && (!detalhe || detalhe.hidden)
      && (!conta || conta.hidden)
      && (!admin || admin.hidden);
  };
  if (!naVitrine()) return;
  // Outro painel aberto na entrada (não é o caminho normal): não
  // empilha pop-up por cima nem marca como visto.
  const outroAberto = ['carrinho', 'checkout-backdrop',
    'confirmacao-backdrop'].some((id) => {
    const el = document.getElementById(id);
    return el && !el.hidden;
  });
  if (outroAberto) return;
  const mensagem = mensagemFestivaAgoraCliente();
  if (!mensagem || !mensagem.boasVindas) return;
  const abrir = () => {
    // Reivindicar o período e abrir é uma coisa só: duas abas
    // abrindo juntas, só a primeira marca e mostra — a outra
    // encontra o período já visto e não empilha outro pop-up.
    if (popupFestivoAberto || !naVitrine()) return;
    if (!marcarPeriodoFestivoVisto(mensagem.periodo)) return;
    const cartao = document.getElementById('popup-festivo');
    cartao.className = `modal modal-festivo festa-${mensagem.tema}`;
    document.getElementById('popup-festivo-titulo').textContent =
      mensagem.boasVindas.titulo;
    document.getElementById('popup-festivo-texto').textContent =
      mensagem.boasVindas.texto;
    focoAntesPopupFestivo = document.activeElement;
    fundo.hidden = false;
    popupFestivoAberto = true;
    document.body.style.overflow = 'hidden';
    document.getElementById('btn-fechar-popup-festivo').focus();
  };
  // A trava do navegador serializa a reivindicação entre as abas
  // (ler-marcar no localStorage, sozinho, deixava as duas lerem
  // "não visto" ao mesmo tempo). Sem a trava, vale o caminho
  // direto, como antes.
  if (navigator.locks && navigator.locks.request) {
    try {
      await navigator.locks.request('popup-festivo-boas-vindas', abrir);
      return;
    } catch (e) { /* trava indisponível: segue sem ela */ }
  }
  abrir();
}
function fecharPopupFestivo() {
  const fundo = document.getElementById('popup-festivo-backdrop');
  if (!fundo || !popupFestivoAberto) return;
  fundo.hidden = true;
  popupFestivoAberto = false;
  document.body.style.overflow = '';
  // Fechou o pop-up, fica a faixa minimalista no topo.
  atualizarFaixaFestiva();
  if (focoAntesPopupFestivo
      && typeof focoAntesPopupFestivo.focus === 'function'
      && document.contains(focoAntesPopupFestivo)) {
    focoAntesPopupFestivo.focus();
  }
  focoAntesPopupFestivo = null;
}
document.addEventListener('keydown', (e) => {
  if (!popupFestivoAberto) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    fecharPopupFestivo();
    return;
  }
  // Tab preso dentro do pop-up (✕ e Fechar) enquanto ele está aberto.
  if (e.key !== 'Tab') return;
  const botoes = ['btn-fechar-popup-festivo-x', 'btn-fechar-popup-festivo']
    .map((id) => document.getElementById(id)).filter(Boolean);
  if (!botoes.length) return;
  const indice = botoes.indexOf(document.activeElement);
  e.preventDefault();
  const proximo = e.shiftKey
    ? botoes[(indice <= 0 ? botoes.length : indice) - 1]
    : botoes[(indice + 1) % botoes.length];
  proximo.focus();
});
// A abertura do pop-up festivo NÃO é aqui: ela espera a rota
// inicial abrir (fim de carregarTudo) e só acontece na vitrine.
// Saudação maior da confirmação: preenchida a cada pedido fechado
// (mostrarConfirmacao), escondida fora das janelas e no Finados.
function preencherSaudacaoFestivaConfirmacao() {
  const bloco = document.getElementById('conf-festiva');
  if (!bloco) return;
  const mensagem = mensagemFestivaAgoraCliente();
  if (!mensagem || !mensagem.confirmacao) {
    bloco.hidden = true;
    bloco.className = 'conf-festiva';
    document.getElementById('conf-festiva-titulo').textContent = '';
    document.getElementById('conf-festiva-texto').textContent = '';
    return;
  }
  bloco.className = `conf-festiva festa-${mensagem.tema}`;
  document.getElementById('conf-festiva-titulo').textContent =
    mensagem.confirmacao.titulo;
  document.getElementById('conf-festiva-texto').textContent =
    mensagem.confirmacao.texto;
  bloco.hidden = false;
}
function horariosDaConfig() {
  return normalizarHorariosCliente(config && config.horarios);
}
function datasFechadasDaConfig() {
  return normalizarDatasFechadasCliente(config && config.datas_fechadas);
}
function horariosEspeciaisDaConfig() {
  return normalizarHorariosEspeciaisCliente(config && config.horarios_especiais);
}
function pausasDaConfig() {
  return normalizarPausasCliente(
    config && (config.pausas || config.storePauses || config.pausa));
}
function pausaDaConfig() {
  return normalizarPausaCliente(pausasDaConfig());
}
// Endereço da loja na redação do protótipo ("..., CEP ..."), mesmo
// se o gravado ainda estiver com " - CEP" de antes.
function enderecoLojaCliente() {
  return String((config && (config.endereco_loja || config.endereco)) || '')
    .trim().replace(/\s+-\s+(CEP\s+\d)/i, ', $1');
}
function textoHorarioEntregaCliente() {
  return String((config && config.horario_entrega) || '').trim()
    || textoHorarioCliente('entrega', horariosDaConfig(),
      datasFechadasDaConfig(), horariosEspeciaisDaConfig(),
      new Date(), pausasDaConfig());
}
function textoHorarioRetiradaCliente() {
  return String((config && (config.horario_retirada || config.horario_loja)) || '').trim()
    || textoHorarioCliente('retirada', horariosDaConfig(),
      datasFechadasDaConfig(), horariosEspeciaisDaConfig(),
      new Date(), pausasDaConfig());
}

// ---------------------------------------------------------------------------
// Carga inicial: configurações, categorias e produtos
// ---------------------------------------------------------------------------
// Aplica a configuração da loja na tela (taxa, frete grátis,
// pagamentos, WhatsApp). Usada na carga inicial e ao abrir o
// checkout: taxa/pagamento mudando com a página aberta não pode fazer
// o cliente confirmar vendo um total e o pedido sair com outro.
function aplicarConfig(cfg) {
  config = cfg || config;
  // Número torto da config nunca vira NaN na tela: taxa/limite são
  // números finitos (limite 0 = frete grátis sempre, sem barra quebrada).
  const taxa = Number(config.taxa_entrega);
  config.taxa_entrega = Number.isFinite(taxa) && taxa >= 0 ? taxa : 0;
  const limite = Number(config.frete_gratis_acima);
  config.frete_gratis_acima = Number.isFinite(limite) && limite >= 0 ? limite : 0;
  if (!Array.isArray(config.formas_pagamento)) {
    config.formas_pagamento = String(config.formas_pagamento || '')
      .split(',').map((f) => f.trim()).filter(Boolean);
  }
  // Taxa R$ 0,00 (ou limite R$ 0,00): a faixa só diz que é grátis,
  // sem "a partir de" — não há valor mínimo para ganhar o frete.
  document.getElementById('topbar').textContent = entregaSempreGratis()
    ? 'Entrega grátis em Muriaé'
    : `Entrega grátis em Muriaé para compras a partir de ${fmt(limiteFreteGratis())}`;
  const infoEntrega = document.getElementById('info-entrega');
  if (infoEntrega) {
    infoEntrega.innerHTML = (entregaSempreGratis()
      ? 'Entrega <strong>grátis</strong> em Muriaé/MG.'
      : `Taxa de <strong>${fmt(config.taxa_entrega)}</strong> — <strong>grátis a partir de ${fmt(limiteFreteGratis())}</strong> em Muriaé/MG.`)
      + `<br>Horário de entrega: ${esc(textoHorarioEntregaCliente())}.`
      + ' Pedido depois do horário sai no próximo dia de entrega.';
  }
  const infoPagamentos = document.getElementById('info-pagamentos');
  if (infoPagamentos) {
    infoPagamentos.innerHTML =
      `Você paga na entrega ou na retirada: <strong>${esc(textoPagamentos())}</strong>.`;
  }
  // Endereço/horário só aparecem se a configuração da loja tiver —
  // sem inventar endereço nem horário: o texto genérico de Muriaé/MG
  // é o que vale enquanto a config não trouxer esses campos.
  const enderecoLoja = enderecoLojaCliente();
  const textoLocal = enderecoLoja
    ? `Retirada na loja: ${enderecoLoja}`
    : 'Retirada na loja em Muriaé/MG';
  const footerLocal = document.getElementById('footer-local');
  if (footerLocal) footerLocal.textContent = textoLocal;
  const footerHorarios = document.getElementById('footer-horarios');
  if (footerHorarios) {
    footerHorarios.textContent = `Entrega: ${textoHorarioEntregaCliente()} · `
      + `Retirada: ${textoHorarioRetiradaCliente()}`;
  }
  const infoRetirada = document.getElementById('info-retirada');
  if (infoRetirada) {
    infoRetirada.innerHTML = `${esc(textoLocal)}: escolha <strong>retirada na loja</strong> no checkout, sem taxa de entrega.`
      + `<br>Horário de retirada: ${esc(textoHorarioRetiradaCliente())}.`;
  }
  const linkWhats = document.getElementById('link-whatsapp');
  // wa.me só aceita dígitos: estrangeiro guardado com "+" não pode
  // virar wa.me/+... (link quebrado).
  const digitosWhats = config.whatsapp_digitos || telefoneCanonicoCliente(config.whatsapp);
  linkWhats.href = `https://wa.me/${digitosWhats}`;
  linkWhats.textContent = `WhatsApp da loja: ${formatarTelefone(config.whatsapp)}`;
  renderBannersHome();
  const sel = document.getElementById('ck-pagamento');
  const escolhido = sel.value;
  const habilitados = pagamentosHabilitados();
  // Pagamento não nasce escolhido: sem escolha da pessoa fica o
  // "Escolha a forma de pagamento" — antes nascia Pix (ou Dinheiro
  // com o campo de troco aberto, se o Pix estivesse desligado) e
  // quem não reparava fechava pagando de um jeito que não escolheu.
  // Escolha já feita continua valendo enquanto estiver habilitada;
  // se o lojista desligar a escolhida, volta para o "Escolha…".
  sel.innerHTML = habilitados.length
    ? '<option value="">Escolha a forma de pagamento</option>'
      + habilitados.map((f) => `<option>${esc(f)}</option>`).join('')
    : '<option value="">Nenhuma forma de pagamento disponível</option>';
  sel.value = habilitados.includes(escolhido) ? escolhido : '';
  if (!sel.value) {
    // F5 com a config ainda sem as opções na hora de restaurar o
    // rascunho do checkout: quando as formas chegam, a escolhida
    // volta (só da mesma conta/convidado, dentro da validade).
    try {
      const dados = JSON.parse(
        sessionStorage.getItem('rascunho_checkout_convidado') || 'null');
      const contaAtual = idContaClienteAtual();
      if (dados && typeof dados['ck-pagamento'] === 'string'
          && habilitados.includes(dados['ck-pagamento'])
          && (dados.conta_id == null || dados.conta_id === contaAtual)
          && Number.isFinite(Number(dados.quando))
          && Date.now() - Number(dados.quando) <= 24 * 60 * 60 * 1000) {
        sel.value = dados['ck-pagamento'];
      }
    } catch (e) { /* sem rascunho: pagamento nasce sem escolha */ }
  }
  atualizarCampoTroco();
  atualizarInfoHorarioCheckout();
  atualizarCarrinho();
}
// Devolve se a configuração fresca chegou: quem confirma pedido
// precisa saber — sem rede, a config velha pode ter até o WhatsApp
// da loja desatualizado, e o link sairia para o número antigo.
let ultimaConferenciaConfigMs = 0;
async function recarregarConfig() {
  try {
    aplicarConfig(await api('/api/config'));
    ultimaConferenciaConfigMs = Date.now();
    return true;
  } catch (e) { console.error(e); return false; }
}

// Faixa de categorias acompanha a loja sem F5: categoria criada,
// renomeada, reordenada ou excluída em outro aparelho entra na
// recarga silenciosa da vitrine (e na conferência de minuto em
// minuto), preservando o foco de quem está na faixa/menu — sem
// mudança, nem redesenha. Falha de rede mantém as categorias
// atuais (nunca volta para só "Todas") e a próxima recarga tenta
// de novo: a sessão não fica condenada por uma falha na abertura.
let recarregandoCategorias = false;
async function recarregarCategorias() {
  if (recarregandoCategorias) return false;
  recarregandoCategorias = true;
  try {
    const novas = await api('/api/categorias');
    if (!Array.isArray(novas)) return false;
    const primeiraCarga = !categoriasCarregadas;
    categoriasCarregadas = true;
    // Assinatura só do que a faixa/banner usam: contagem de produtos
    // mudando em outro aparelho não redesenha a faixa à toa — mas
    // zerar (ou voltar a ter) produto ativo muda quem aparece na
    // faixa/menu/banner, então esse sim/não entra na assinatura.
    const assinatura = (lista) => JSON.stringify((lista || []).map(
      (c) => [c.id, c.nome, c.ordem ?? null, c.icone || '', c.slug || '',
        categoriaTemProdutoAtivo(c)]));
    if (!primeiraCarga && assinatura(novas) === assinatura(categorias)) {
      return true; // igual: faixa, foco e rolagem ficam como estão
    }
    categorias = novas;
    // Filtro preso numa categoria que sumiu (excluída em outro
    // aparelho, ou link inválido que entrou sem as categorias
    // terem carregado): tira o id morto do filtro e limpa o
    // endereço, em vez de a grade ficar vazia sem explicação.
    let filtroMudou = false;
    if (categoriaFiltro && categoriaFiltro !== 'sem') {
      const ids = String(categoriaFiltro).split(',')
        .map((x) => x.trim()).filter(Boolean);
      const validos = ids.filter(
        (id) => categorias.some((c) => String(c.id) === String(id)));
      if (validos.length < ids.length) {
        filtroMudou = true;
        categoriaFiltro = validos.join(',');
        if (filtroGradeAtual
            && String(filtroGradeAtual.categoriaFiltro || '')
              === ids.join(',')) {
          filtroGradeAtual = { ...filtroGradeAtual, categoriaFiltro };
        }
        if (filtroTentativaGrade
            && String(filtroTentativaGrade.categoriaFiltro || '')
              === ids.join(',')) {
          filtroTentativaGrade = { ...filtroTentativaGrade, categoriaFiltro };
        }
        const bruto = String(location.hash || '')
          .replace(/^#\/?/, '').split('/').filter(Boolean);
        if ((bruto[0] === 'categoria' || bruto[0] === 'categorias')
            && bruto[1] && bruto[1] !== 'sem') {
          gradeGuardadaPorRota.delete(location.hash || '#/');
          try {
            history.replaceState({ ...(history.state || {}), loja: true }, '',
              validos.length
                ? (validos.length > 1
                  ? `#/categorias/${validos.join(',')}`
                  : `#/categoria/${validos[0]}`)
                : '#/');
          } catch (e) { /* sem histórico: a tela já está limpa */ }
        }
        toast('Categoria não encontrada. Ela pode ter sido excluída — '
          + (validos.length
            ? 'mostramos as categorias que ainda existem.'
            : 'mostramos a loja toda.'), false, 7000);
      }
    }
    // Título da grade acompanha nome novo da categoria filtrada
    // (renomeada em outro aparelho), sem tocar em busca/ofertas.
    if (categoriaFiltro && categoriaFiltro !== 'sem'
        && filtroGradeAtual && !filtroGradeAtual.busca
        && !filtroGradeAtual.somenteOfertas) {
      document.getElementById('titulo-produtos').textContent =
        tituloCategoriasRota(
          String(categoriaFiltro).split(',').filter(Boolean));
    } else if (filtroMudou && !categoriaFiltro
        && filtroGradeAtual && !filtroGradeAtual.busca
        && !filtroGradeAtual.somenteOfertas) {
      document.getElementById('titulo-produtos').textContent =
        'Nossos produtos';
    }
    renderCategorias(); // preserva o foco na faixa e no menu
    renderBannersHome(); // banner de tema vazio some/volta junto
    return filtroMudou ? 'filtro-mudou' : true;
  } catch (e) {
    return false; // mantém as atuais; a próxima recarga tenta de novo
  } finally {
    recarregandoCategorias = false;
  }
}

async function carregarTudo() {
  await recarregarConfig();

  // Falha aqui não deixa só "Todas" pela sessão toda: a recarga
  // silenciosa (voltar à aba, conferência periódica) busca de novo.
  await recarregarCategorias();
  renderCategorias();
  // Endereço com # manda no que abre: atualizar no produto, numa
  // categoria ou numa busca volta para o mesmo lugar.
  if (!location.hash) registrarRota('#/', true);
  else if (!(history.state && history.state.loja)) {
    try {
      history.replaceState({ loja: true, interno: false, scrollY: 0 }, '', location.hash);
    } catch (e) { /* segue sem estado de histórico */ }
  }
  await aplicarRotaAtual({ prepararVitrine: true });
  // Rota inicial já aberta: se é a vitrine, a boas-vindas festiva
  // da primeira entrada do período aparece agora (produto/conta
  // diretos não marcam o período como visto).
  await mostrarPopupFestivoBoasVindas();
  atualizarCarrinho();
  // Já logado e com carrinho montado (de antes desta aba existir, ou
  // sincronização que falhou): o espelho acompanha. Abrir a loja
  // logado também é voltar: sem carrinho local, registra só a
  // atividade — aparelho novo não apaga o carrinho do outro, mas a
  // contagem das 2 horas do carrinho esquecido recomeça.
  if (tokenCliente()) restaurarCarrinhoDoServidor(tokenCliente());
  conferirCarrinho();
  atualizarBotaoConta();
}

let carregandoProdutos = false;
let erroCarregarProdutos = false;
let seqCarregar = 0;
// Assinatura das promoções como foram desenhadas por último: o
// relógio local confere de tempos em tempos se alguma janela virou
// (começou/terminou) com a página aberta.
let assinaturaPromoConhecida = null;
// Grade grande (categoria/busca/ofertas): desenha em lotes para o
// celular não travar com centenas de cartões de uma vez. A busca
// continua valendo para o conjunto inteiro — o lote é só desenho.
const LOTE_GRADE = 48;
let carregandoMaisGrade = false;
let cursorGrade = null; // posição do último mostrado (servidor)
async function mostrarMaisGrade(botao) {
  if (carregandoMaisGrade || carregandoProdutos
      || produtos.length >= totalGrade) return;
  carregandoMaisGrade = true;
  // Filtro/busca que vale agora: se a pessoa trocar enquanto a página
  // carrega, a resposta velha é descartada — nunca mistura produto do
  // filtro anterior na lista nova nem sobrescreve total/página dela.
  const seqDoFiltro = seqCarregar;
  const restaurar = botao ? botaoCarregando(botao, 'Carregando…') : null;
  try {
    // A página seguinte é da grade que está na tela: termo
    // digitado e não enviado no campo não mistura busca nova na
    // lista antiga (só Enter ou "Ver todos" enviam a busca).
    const filtro = filtroGradeAtual || {
      busca: '', categoriaFiltro, somenteOfertas,
    };
    const busca = filtro.busca || '';
    const params = new URLSearchParams({ pagina: String(paginaGrade + 1), por_pagina: String(LOTE_GRADE) });
    // Cursor: continua depois do último mostrado (inativar item da
    // página anterior não pula produto, como o deslocamento fazia).
    if (cursorGrade) params.set('depois_de', cursorGrade);
    else if (produtos.length) params.set('depois_de', String(produtos[produtos.length - 1].id));
    if (busca) params.set('busca', busca);
    if (filtro.categoriaFiltro) params.set('categoria', filtro.categoriaFiltro);
    if (filtro.somenteOfertas) params.set('promocao', '1');
    const r = await api('/api/produtos?' + params.toString());
    if (seqDoFiltro !== seqCarregar) return;
    const recebidos = r.produtos || [];
    const novos = recebidos.filter((p) => !produtos.some((x) => x.id === p.id));
    const totalNovo = r.total ?? totalGrade;
    if (!novos.length && produtos.length < totalNovo) {
      // Página vazia ou só com duplicados, mas o total diz que há
      // mais: um produto mudou de estoque/preço e trocou de lugar
      // na ordenação entre uma página e outra — pelo cursor ele foi
      // pulado e clicar de novo repetia a mesma página vazia em
      // loop. Recarrega a grade do começo preservando quantas
      // páginas já estavam abertas (mais esta), na ordem fresca do
      // servidor: o pulado entra e o cursor volta a andar.
      const paginaAntes = paginaGrade;
      paginaGrade = paginaAntes + 1;
      const seqAntesRecarga = seqCarregar;
      const recarregou = await carregarProdutos(
        { silencioso: true, preservarPaginas: true });
      if (seqCarregar !== seqAntesRecarga + 1) return; // filtro trocou no meio
      if (!recarregou) {
        // Recarga falhou: a lista atual fica e a página não avança,
        // para o próximo clique tentar a mesma página de novo.
        paginaGrade = paginaAntes;
        toast('Não consegui carregar mais produtos agora. Confira sua internet e tente de novo.');
        renderProdutos();
      }
      return;
    }
    produtos = produtos.concat(novos);
    if (r.cursor_proxima) cursorGrade = r.cursor_proxima;
    totalGrade = totalNovo;
    paginaGrade = r.pagina ?? (paginaGrade + 1);
    renderProdutos();
  } catch (e) {
    if (seqDoFiltro !== seqCarregar) return;
    // Cursor recusado (400: último mostrado saiu da lista ou cursor
    // de outro filtro): recarrega a grade preservando as páginas
    // abertas + esta, igual à página vazia acima — clicar de novo
    // com o mesmo cursor repetiria o erro em loop.
    if (e && e.status === 400) {
      const paginaAntes = paginaGrade;
      paginaGrade = paginaAntes + 1;
      const seqAntesRecarga = seqCarregar;
      const recarregou = await carregarProdutos(
        { silencioso: true, preservarPaginas: true });
      if (seqCarregar !== seqAntesRecarga + 1) return;
      if (!recarregou) {
        paginaGrade = paginaAntes;
        toast('Não consegui carregar mais produtos agora. Confira sua internet e tente de novo.');
        renderProdutos();
      }
      return;
    }
    toast('Não consegui carregar mais produtos agora. Confira sua internet e tente de novo.');
  } finally {
    carregandoMaisGrade = false;
    if (restaurar) restaurar();
  }
}

// Recarga comum mostra "Carregando a loja…" e volta para a página 1.
// A recarga silenciosa (voltar à aba, virada de promoção) NÃO apaga a
// vitrine nem recolhe a altura da página: mantém o que está na tela
// até a resposta chegar, busca de novo todas as páginas do "Mostrar
// mais" já abertas e, se a rede falhar, fica com a lista atual (a
// janela local da promoção continua valendo no desenho).
async function carregarProdutos(opcoes = {}) {
  const silencioso = !!opcoes.silencioso;
  // Recarga silenciosa (voltar à aba, virada de promoção) e volta
  // para a vitrine recarregam a grade que está na tela: termo
  // digitado e não enviado no campo não troca as seções pela
  // busca sob o título/endereço antigos. Navegação de verdade
  // (Enter, "Ver todos", categoria, banner, rota) lê o campo e os
  // filtros que ela acabou de pôr.
  // "Manter filtro" mantém o da TENTATIVA (título/endereço atuais),
  // não o da última grade que deu certo: depois de uma busca que
  // falhou na rede, a recarga silenciosa e o "Tentar de novo"
  // recarregavam a grade anterior sob o título da busca.
  const filtroMantido = filtroTentativaGrade || filtroGradeAtual;
  const filtroExplicito = opcoes.filtro || null;
  const manterFiltro = !filtroExplicito
    && (silencioso || opcoes.manterFiltro) && !!filtroMantido;
  const busca = filtroExplicito
    ? (filtroExplicito.busca || '')
    : manterFiltro
      ? (filtroMantido.busca || '')
      : document.getElementById('busca').value.trim();
  const categoriaDaCarga = filtroExplicito
    ? (filtroExplicito.categoriaFiltro || '')
    : manterFiltro
      ? (filtroMantido.categoriaFiltro || '') : categoriaFiltro;
  const ofertasDaCarga = filtroExplicito
    ? !!filtroExplicito.somenteOfertas
    : manterFiltro
      ? !!filtroMantido.somenteOfertas : somenteOfertas;
  if (manterFiltro || filtroExplicito) {
    categoriaFiltro = categoriaDaCarga;
    somenteOfertas = ofertasDaCarga;
  }
  // Filtro desta carga, guardado junto com a grade quando ela vale:
  // é ele que diz a qual endereço a grade pertence ao voltar. Como
  // tentativa, ele já vale para a marca da faixa e para o retry,
  // mesmo se a rede falhar.
  const filtroDestaCarga = {
    busca, categoriaFiltro: categoriaDaCarga, somenteOfertas: ofertasDaCarga,
  };
  filtroTentativaGrade = filtroDestaCarga;
  const modoSecoes = !categoriaDaCarga && !ofertasDaCarga && !busca;
  const paginasPreservar = silencioso && opcoes.preservarPaginas && !modoSecoes
    ? Math.max(1, paginaGrade || 1) : 1;
  const paramsDaPagina = (pagina) => {
    const params = new URLSearchParams();
    if (modoSecoes) {
      // Home: seções prontas do servidor (4 por categoria + totais),
      // sem baixar o catálogo inteiro.
      params.set('secoes', '1');
    } else {
      params.set('pagina', String(pagina));
      params.set('por_pagina', String(LOTE_GRADE));
      if (busca) params.set('busca', busca);
      if (categoriaDaCarga) params.set('categoria', categoriaDaCarga);
      // No modo ofertas, o servidor devolve só quem está em promoção agora.
      if (ofertasDaCarga) params.set('promocao', '1');
    }
    return params;
  };
  const seq = ++seqCarregar;
  if (!silencioso) {
    carregandoProdutos = true;
    erroCarregarProdutos = false;
    renderCategorias(); // marca da faixa segue a tentativa, não o campo
    renderProdutos();
  }
  let resposta;
  try {
    if (paginasPreservar > 1) {
      const paginas = await Promise.all(
        Array.from({ length: paginasPreservar }, (_, i) =>
          api('/api/produtos?' + paramsDaPagina(i + 1).toString())));
      const vistos = new Set();
      const juntos = [];
      for (const pagina of paginas) {
        for (const p of pagina.produtos || []) {
          if (vistos.has(p.id)) continue;
          vistos.add(p.id);
          juntos.push(p);
        }
      }
      resposta = {
        produtos: juntos,
        cursor_proxima: paginas[paginas.length - 1].cursor_proxima || null,
        total: paginas[0].total ?? juntos.length,
        pagina: Math.min(paginasPreservar,
          paginas[0].total_paginas || paginasPreservar),
        busca_sem_palavra_valida: !!paginas[0].busca_sem_palavra_valida,
        voce_quis_dizer: paginas[0].voce_quis_dizer || '',
      };
    } else {
      resposta = await api('/api/produtos?' + paramsDaPagina(1).toString());
    }
  } catch (e) {
    if (seq !== seqCarregar) return false;
    carregandoProdutos = false;
    if (silencioso && (produtos.length || secoesHomeDados)) {
      // Recarga de fundo falhou: a vitrine atual fica, sem caixa de
      // erro por cima de uma lista que estava boa.
      erroCarregarProdutos = false;
      renderProdutos();
      assinaturaPromoConhecida = assinaturaPromoLocal();
      return false;
    }
    // Falha de rede/servidor não é "nenhum produto": mostra o erro
    // com botão de tentar de novo. A grade anterior só continua na
    // tela se ela for da mesma tentativa (renderProdutos confere);
    // grade de outro filtro sob este título/endereço, nunca.
    erroCarregarProdutos = true;
    renderCategorias();
    renderProdutos();
    return false;
  }
  if (seq !== seqCarregar) return false; // uma busca mais recente já começou
  if (modoSecoes) {
    cursorGrade = null;
    secoesHomeDados = resposta;
    produtos = [
      ...(resposta.promocoes?.produtos || []),
      ...(resposta.categorias || []).flatMap((c) => c.produtos || []),
      ...(resposta.sem_categoria?.produtos || []),
    ];
    totalGrade = resposta.total ?? produtos.length;
    paginaGrade = 1;
  } else {
    secoesHomeDados = null;
    cursorGrade = resposta.cursor_proxima || null;
    produtos = resposta.produtos || [];
    totalGrade = resposta.total ?? produtos.length;
    paginaGrade = resposta.pagina ?? 1;
  }
  filtroGradeAtual = filtroDestaCarga;
  buscaSemPalavraValida = !!resposta.busca_sem_palavra_valida;
  voceQuisDizerBusca = resposta.voce_quis_dizer || '';
  carregandoProdutos = false;
  erroCarregarProdutos = false;
  if (!silencioso) renderCategorias();
  renderProdutos();
  assinaturaPromoConhecida = assinaturaPromoLocal();
  return true;
}
// "Tentar de novo" da grade repete a tentativa que falhou (a do
// título/endereço), nunca a grade anterior nem o termo digitado e
// não enviado no campo depois do erro.
function tentarDeNovoGrade() {
  const filtro = filtroTentativaGrade || filtroGradeAtual;
  return filtro ? carregarProdutos({ filtro }) : carregarProdutos();
}

// ---------------------------------------------------------------------------
// Promoção que começa/termina com a página aberta. A janela local
// (promoDoItemCliente) faz sair/entrar no desenho quando os dados já
// trazem a janela; mas a API pública só manda preço promocional
// dentro da janela, então promoção futura é invisível para esta
// página até buscar de novo. Por isso, ao voltar à aba (ou a janela
// ganhar foco), a vitrine e a configuração recarregam de leve — com
// trava de tempo para não martelar o servidor a cada alt-tab, sem
// recarregar com checkout/modal aberto nem no painel do lojista, e
// preservando carrinho, filtro/busca, páginas do "Mostrar mais",
// rolagem e foco. Um relógio local também confere a virada da janela
// conhecida (terminar sai na hora, mesmo sem sair da aba).
// ---------------------------------------------------------------------------
const INTERVALO_RECARGA_VITRINE_MS = 15000;
let ultimaRecargaVitrineMs = Date.now(); // a carga inicial acabou de buscar
let recarregandoVitrine = false;

function assinaturaPromoLocal() {
  const vistos = new Set();
  const partes = [];
  for (const p of [...produtos, detalheProduto]) {
    if (!p || vistos.has(p.id)) continue;
    vistos.add(p.id);
    const opcoes = (p.variantes || []).map((v) => (opcaoEmPromocao(v) ? '1' : '0')).join('');
    partes.push(`${p.id}:${produtoEmPromocao(p) ? '1' : '0'}:${opcoes}`);
  }
  return partes.join('|');
}
// Checkout, confirmação, carrinho aberto, menu, sugestões ou painel
// do lojista na tela: a recarga de fundo espera — nada pode trocar
// preço/total debaixo de uma compra em andamento nem do lojista.
function telaOcupadaParaRecarga() {
  return ['checkout-backdrop', 'confirmacao-backdrop', 'carrinho',
    'drawer-backdrop', 'menu', 'sugestoes-busca', 'view-admin']
    .some((id) => {
      const el = document.getElementById(id);
      return !!el && !el.hidden;
    });
}
function capturarFocoVitrine() {
  const ativo = document.activeElement;
  if (!ativo || ativo === document.body || !ativo.getAttribute) return null;
  const cartao = ativo.closest ? ativo.closest('[data-produto-id]') : null;
  return {
    // Título do detalhe focado: a recarga de fundo redesenha o
    // detalhe e o foco voltava para o corpo da página.
    detalheTitulo: ativo.tagName === 'H2'
      && !!ativo.closest('#detalhe-conteudo'),
    produtoId: cartao ? cartao.dataset.produtoId : '',
    rotulo: ativo.getAttribute('aria-label') || '',
    // O onclick identifica o botão mesmo se o texto/preço mudou com
    // a promoção (opção do detalhe, banner, adicionar do cartão).
    acao: ativo.getAttribute('onclick') || '',
    texto: String(ativo.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 80),
  };
}
function restaurarFocoVitrine(foco) {
  if (!foco) return;
  const atual = document.activeElement;
  if (atual && atual !== document.body && atual.isConnected) return; // foco não se perdeu
  if (foco.detalheTitulo) {
    const titulo = document.querySelector('#detalhe-conteudo h2');
    if (titulo) {
      titulo.tabIndex = -1;
      titulo.focus({ preventScroll: true });
      return;
    }
  }
  const candidatos = [...document.querySelectorAll(
    '#produtos article, #produtos button, #secoes-categorias article, '
    + '#secoes-categorias button, #produtos-mais button, '
    + '#banner-carrossel button, #detalhe-conteudo button')]
    .filter((el) => el.offsetParent !== null);
  const textoDe = (el) => String(el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 80);
  const doProduto = (el) => {
    const cartao = el.closest ? el.closest('[data-produto-id]') : null;
    return foco.produtoId && cartao && cartao.dataset.produtoId === foco.produtoId;
  };
  const alvo = candidatos.find((el) => foco.acao
      && el.getAttribute('onclick') === foco.acao
      && (!foco.produtoId || doProduto(el)))
    || candidatos.find((el) => doProduto(el)
      && foco.rotulo && el.getAttribute('aria-label') === foco.rotulo)
    || candidatos.find((el) => foco.rotulo
      && el.getAttribute('aria-label') === foco.rotulo)
    || candidatos.find((el) => doProduto(el) && foco.texto && textoDe(el) === foco.texto)
    || candidatos.find((el) => doProduto(el))
    || candidatos.find((el) => foco.texto && textoDe(el) === foco.texto);
  if (alvo) alvo.focus({ preventScroll: true });
}
// Detalhe aberto acompanha a recarga: produto fresco da lista nova
// ou busca só dele (promoção que começou entra; a que terminou sai),
// mantendo opção escolhida e quantidade.
async function atualizarDetalheAposRecarga() {
  const view = document.getElementById('view-detalhe');
  if (!view || view.hidden || !detalheProduto) return;
  const seq = seqDetalhe;
  const id = detalheProduto.id;
  let fresco = produtos.find((p) => p.id === id) || null;
  if (!fresco) {
    fresco = await api(`/api/produtos/${id}`).catch(() => null);
    if (seq !== seqDetalhe || view.hidden || !detalheProduto
        || detalheProduto.id !== id) return;
  }
  if (fresco) {
    detalheProduto = fresco;
    const variantes = fresco.variantes || [];
    if (variantes.length
        && !variantes.some((v) => v.id === detalheVarianteId)) {
      detalheVarianteId = (variantes.find((v) => v.estoque > 0) || variantes[0]).id;
    }
    if (!variantes.length) detalheVarianteId = null;
  }
  renderDetalhe(); // mesmo sem rede, a janela local já corrige o preço
}
// Grades guardadas para o "voltar" recebem os produtos frescos, para
// a promoção encerrada não reaparecer ao voltar do detalhe.
function atualizarGradesGuardadas() {
  const frescos = new Map(produtos.map((p) => [p.id, p]));
  if (detalheProduto) frescos.set(detalheProduto.id, detalheProduto);
  if (!frescos.size) return;
  const trocar = (lista) => (lista || []).map((p) => frescos.get(p.id) || p);
  for (const guardada of gradeGuardadaPorRota.values()) {
    guardada.produtos = trocar(guardada.produtos);
    // Lista de ofertas guardada: quem saiu da promoção sai da lista,
    // não só perde o selo. (Quem entrou só aparece na recarga da
    // própria lista — aqui não dá para saber a ordem do servidor.)
    if (guardada.somenteOfertas) {
      guardada.produtos = guardada.produtos.filter(produtoEmPromocao);
    }
    const secoes = guardada.secoesHomeDados;
    if (secoes) {
      if (secoes.promocoes) {
        secoes.promocoes.produtos = trocar(secoes.promocoes.produtos)
          .filter(produtoEmPromocao);
      }
      for (const c of secoes.categorias || []) c.produtos = trocar(c.produtos);
      if (secoes.sem_categoria) {
        secoes.sem_categoria.produtos = trocar(secoes.sem_categoria.produtos);
      }
    }
  }
}
async function recarregarVitrinePreservandoEstado(opcoes = {}) {
  if (recarregandoVitrine || document.hidden || carregandoProdutos
      || carregandoMaisGrade || telaOcupadaParaRecarga()) return false;
  const agoraMs = Date.now();
  if (!opcoes.forcar && !erroCarregarProdutos
      && agoraMs - ultimaRecargaVitrineMs < INTERVALO_RECARGA_VITRINE_MS) {
    return false;
  }
  recarregandoVitrine = true;
  ultimaRecargaVitrineMs = agoraMs;
  const rolagem = window.scrollY;
  const foco = capturarFocoVitrine();
  const seqAntes = seqCarregar;
  try {
    // Configuração (banner de promoção, taxa, pagamentos), faixa de
    // categorias e vitrine juntas; o carrinho não é tocado além de
    // redesenhar os preços. Categorias antes dos produtos: filtro
    // de categoria excluída em outro aparelho é limpo antes de a
    // grade recarregar, não depois.
    await Promise.all([recarregarConfig(), recarregarCategorias()]);
    await carregarProdutos({ silencioso: true, preservarPaginas: true });
    // A pessoa trocou de filtro/busca no meio: a carga dela manda,
    // esta recarga não restaura rolagem/foco por cima.
    if (seqCarregar !== seqAntes + 1) return true;
    if (!telaOcupadaParaRecarga()) {
      await atualizarDetalheAposRecarga();
      // Abriu checkout/carrinho enquanto o detalhe buscava: para aqui.
      if (telaOcupadaParaRecarga()) return true;
      atualizarGradesGuardadas();
      atualizarCarrinho();
      assinaturaPromoConhecida = assinaturaPromoLocal();
      restaurarFocoVitrine(foco);
      const naLoja = !document.getElementById('view-loja').hidden
        || !document.getElementById('view-detalhe').hidden;
      if (naLoja && window.scrollY !== rolagem) window.scrollTo(0, rolagem);
    }
    return true;
  } finally {
    recarregandoVitrine = false;
  }
}
// Janela conhecida virou com a página aberta e visível (promoção
// terminou, ou começou com os dados já na página): recarrega na hora
// para seção/banner/ofertas acompanharem, sem esperar sair da aba.
// Com modal/painel aberto, a assinatura velha fica e a conferência
// tenta de novo no próximo ciclo, depois que fechar.
let conferindoConfigPeriodica = false;
async function conferirConfigPeriodica() {
  // Promoção agendada CRIADA depois que a página abriu: a virada
  // conhecida não a conhece. Conferência leve da config a cada
  // minuto (só o instante/tem-promoção): mudou, recarrega a vitrine.
  if (conferindoConfigPeriodica || document.hidden
      || telaOcupadaParaRecarga()
      || Date.now() - ultimaConferenciaConfigMs < 60000) return;
  conferindoConfigPeriodica = true;
  const viradaAntes = config && config.proxima_virada_promocao;
  const temAntes = !!(config && config.tem_promocao_ativa);
  try {
    // Categoria criada/renomeada/excluída em outro aparelho aparece
    // sem F5 e sem sair da aba (mesmo ritmo leve da config). Se o
    // filtro caiu porque a categoria sumiu, a grade recarrega junto.
    const categoriasRecarregadas = await recarregarCategorias();
    if (categoriasRecarregadas === 'filtro-mudou') {
      recarregarVitrinePreservandoEstado({ forcar: true });
    }
    if (!await recarregarConfig()) return;
    const viradaAgora = config && config.proxima_virada_promocao;
    if (viradaAgora !== viradaAntes
        || !!(config && config.tem_promocao_ativa) !== temAntes) {
      if (viradaAgora && agoraLocalCliente() >= viradaAgora) {
        recarregarVitrinePreservandoEstado({ forcar: true });
      } else if (!!(config && config.tem_promocao_ativa) !== temAntes) {
        recarregarVitrinePreservandoEstado({ forcar: true });
      }
      // Virada futura nova: o relógio de 15s acende na hora certa.
    }
  } finally { conferindoConfigPeriodica = false; }
}
function conferirViradaPromocaoLocal() {
  if (document.hidden || assinaturaPromoConhecida == null) return;
  conferirConfigPeriodica();
  // Promoção agendada que começa com a página aberta: os dados na
  // página não trazem a janela futura, então a assinatura local não
  // muda — quem avisa é o instante da próxima virada da config.
  const virada = config && config.proxima_virada_promocao;
  if (virada) {
    if (agoraLocalCliente() >= virada) {
      recarregarVitrinePreservandoEstado({ forcar: true });
      return;
    }
  }
  if (assinaturaPromoLocal() === assinaturaPromoConhecida) return;
  recarregarVitrinePreservandoEstado({ forcar: true });
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) recarregarVitrinePreservandoEstado();
});
window.addEventListener('focus', () => {
  recarregarVitrinePreservandoEstado();
});
setInterval(conferirViradaPromocaoLocal, INTERVALO_RECARGA_VITRINE_MS);

function buscarSugerido() {
  if (!voceQuisDizerBusca) return;
  document.getElementById('busca').value = voceQuisDizerBusca;
  buscar();
}
function buscar() {
  fecharSugestoes();
  sairModoOfertas();
  // A busca vale para a loja inteira, igual às sugestões: sem isso,
  // depois de "Ver rações"/"Ver remédios" ela só achava dentro do tema.
  categoriaFiltro = '';
  const termo = document.getElementById('busca').value.trim();
  document.getElementById('titulo-produtos').textContent = 'Resultados da busca';
  registrarRota(termo ? `#/busca/${encodeURIComponent(termo)}` : '#/');
  renderCategorias();
  carregarProdutos();
}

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
  // Cancela a busca agendada e invalida a que já saiu: sem isso, Esc,
  // clique fora ou Enter antes dos 250ms fechavam e a lista reabria
  // sozinha logo depois.
  clearTimeout(timerSugestoes);
  seqSugestoes++;
  caixaSugestoes.hidden = true;
  caixaSugestoes.innerHTML = '';
  sugestoesAtuais = [];
  sugestaoSelecionada = -1;
  campoBusca.setAttribute('aria-expanded', 'false');
  campoBusca.removeAttribute('aria-activedescendant');
}

// Opções que dá para comprar agora. Preço "a partir de" e selo de
// desconto nunca vêm de opção esgotada: anunciar o preço da que acabou
// é chamar o cliente para um valor que ele não consegue pagar.
function opcoesComEstoque(p) {
  return (p.variantes || []).filter((v) => v.estoque > 0);
}
function menorPrecoOpcoes(p) {
  const disponiveis = opcoesComEstoque(p);
  if (!disponiveis.length) return null;
  const ordenadas = [...disponiveis].sort((a, b) =>
    precoVarianteVigente(p, a) - precoVarianteVigente(p, b));
  return {
    menor: precoVarianteVigente(p, ordenadas[0]),
    menorBase: ordenadas[0].preco,
  };
}

function precoSugestao(p) {
  const resumo = resumoPrecoProduto(p);
  if (resumo.esgotado) return '<span class="preco">Esgotado</span>';
  const prefixo = resumo.temVariantes ? '<small class="muted">A partir de </small>' : '';
  const outra = resumo.outraPromo
    ? `<small class="promo-ate">Opção ${esc(resumo.outraPromo.rotulo)} em promoção${resumo.outraPromo.desconto > 0 ? ` (-${resumo.outraPromo.desconto}%)` : ''}${resumo.outraPromo.fim ? ` · só até ${fmtDataHora(resumo.outraPromo.fim)}` : ''}</small>`
    : (resumo.promocao && resumo.fim
      ? `<small class="promo-ate">Só até ${fmtDataHora(resumo.fim)}</small>` : '');
  return `${resumo.base != null ? `<span class="preco-antigo">${fmt(resumo.base)}</span> ` : ''}<span class="preco${resumo.promocao ? ' promo' : ''}">${prefixo}${fmt(resumo.preco)}</span>${outra ? `<br>${outra}` : ''}`;
}

function renderSugestoes(termo) {
  if (!sugestoesAtuais.length) {
    caixaSugestoes.innerHTML = `<p class="sugestao-vazia">Nenhum produto encontrado para “${esc(termo)}”.`
      + (voceQuisDizerBusca
        ? ` Você quis dizer <button type="button" class="btn-ver-mais" onclick="buscarSugerido()">${esc(voceQuisDizerBusca)}</button>?`
        : '')
      + '</p>';
  } else {
    caixaSugestoes.innerHTML = sugestoesAtuais.map((p, i) => `
      <button type="button" class="sugestao${i === sugestaoSelecionada ? ' ativa' : ''}" id="sugestao-${i}"
              role="option" aria-selected="${i === sugestaoSelecionada}" onclick="abrirSugestao(${p.id}, this)">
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
  // O campo tem maxlength de 200; termo maior (endereço colado,
  // por exemplo) avisa na caixa em vez de fechar em silêncio.
  if (termo.length > 200) {
    seqSugestoes++;
    sugestoesAtuais = [];
    sugestaoSelecionada = -1;
    caixaSugestoes.innerHTML = '<p class="sugestao-vazia">A busca é longa demais: use até 200 caracteres, com o nome do produto.</p>';
    caixaSugestoes.hidden = false;
    campoBusca.setAttribute('aria-expanded', 'true');
    campoBusca.removeAttribute('aria-activedescendant');
    return;
  }
  const seq = ++seqSugestoes;
  // Se a resposta demorar, a lista avisa "Buscando…" em vez de parecer
  // travada ou continuar mostrando a sugestão do termo anterior.
  const timerBuscando = setTimeout(() => {
    if (seq !== seqSugestoes || campoBusca.value.trim() !== termo) return;
    caixaSugestoes.innerHTML = '<p class="sugestao-vazia sugestao-buscando"><span class="spinner" aria-hidden="true"></span>Buscando…</p>';
    caixaSugestoes.hidden = false;
    campoBusca.setAttribute('aria-expanded', 'true');
  }, 300);
  const lista = await api('/api/produtos?limite=8&busca=' + encodeURIComponent(termo)).catch(() => null);
  clearTimeout(timerBuscando);
  // Uma digitação mais nova já começou, ou o texto mudou: descarta.
  if (seq !== seqSugestoes || campoBusca.value.trim() !== termo) return;
  if (lista === null) {
    // Erro de rede não é "não achou": a caixa diz o que houve e dá
    // para tentar de novo sem redigitar (antes fechava em silêncio,
    // igual a busca sem resultado).
    sugestoesAtuais = [];
    sugestaoSelecionada = -1;
    caixaSugestoes.innerHTML = '<p class="sugestao-vazia">Não consegui buscar agora. Confira sua internet e '
      + '<button type="button" class="btn-ver-mais" onclick="atualizarSugestoes()">tente de novo</button>.</p>';
    caixaSugestoes.hidden = false;
    campoBusca.setAttribute('aria-expanded', 'true');
    campoBusca.removeAttribute('aria-activedescendant');
    return;
  }
  if (!lista.length) {
    // Sem sugestão: pode ser erro de digitação — pergunta ao
    // servidor a correção ("você quis dizer?") uma vez.
    try {
      const r = await api('/api/produtos?pagina=1&por_pagina=1&busca=' + encodeURIComponent(termo));
      if (seq !== seqSugestoes || campoBusca.value.trim() !== termo) return;
      voceQuisDizerBusca = (r && r.voce_quis_dizer) || '';
    } catch (e) {
      // A correção falhou na rede: não fingir "nenhum produto" —
      // mesmo aviso com retry da busca de sugestões.
      if (seq !== seqSugestoes || campoBusca.value.trim() !== termo) return;
      sugestoesAtuais = [];
      sugestaoSelecionada = -1;
      caixaSugestoes.innerHTML = '<p class="sugestao-vazia">Não consegui buscar agora. Confira sua internet e '
        + '<button type="button" class="btn-ver-mais" onclick="atualizarSugestoes()">tente de novo</button>.</p>';
      caixaSugestoes.hidden = false;
      campoBusca.setAttribute('aria-expanded', 'true');
      campoBusca.removeAttribute('aria-activedescendant');
      return;
    }
  }
  sugestoesAtuais = lista;
  sugestaoSelecionada = -1;
  renderSugestoes(termo);
}

// Grade da busca preparada em segundo plano para o "voltar" do
// produto aberto pela sugestão: o endereço da busca entra no
// histórico antes do produto, mas a grade dela nunca foi carregada
// na tela — sem preparar aqui, voltar mostrava a grade anterior
// (a home) sob o endereço da busca. Se a preparação falhar ou não
// terminar a tempo, voltar carrega a busca na hora (a grade errada
// não é guardada nem restaurada).
async function prepararGradeBuscaGuardada(termo, rota) {
  try {
    const params = new URLSearchParams({
      pagina: '1', por_pagina: String(LOTE_GRADE), busca: termo,
    });
    const r = await api('/api/produtos?' + params.toString());
    // Já há grade desta busca guardada (ex.: a pessoa já tinha
    // aberto "Mostrar mais" nela): a preparada não apaga as páginas.
    const existente = gradeGuardadaPorRota.get(rota);
    if (existente && gradeCorrespondeRota(rota, existente)) return;
    gradeGuardadaPorRota.set(rota, {
      produtos: r.produtos || [],
      totalGrade: r.total ?? (r.produtos || []).length,
      paginaGrade: r.pagina ?? 1,
      cursorGrade: r.cursor_proxima || null,
      categoriaFiltro: '',
      somenteOfertas: false,
      secoesHomeDados: null,
      busca: termo,
      buscaSemPalavraValida: !!r.busca_sem_palavra_valida,
      titulo: 'Resultados da busca',
    });
  } catch (e) { /* sem grade preparada: voltar busca na hora */ }
}
function abrirSugestao(id, elemento) {
  fecharSugestoes();
  // A busca digitada entra no histórico antes do produto: voltar do
  // detalhe devolve os resultados dessa busca, não a home.
  const termo = campoBusca.value.trim();
  if (termo) {
    const rota = `#/busca/${encodeURIComponent(termo)}`;
    registrarRota(rota);
    prepararGradeBuscaGuardada(termo, rota);
  }
  abrirDetalhe(id, elemento);
}

// Apagar o texto da busca (selecionar tudo e apagar, ou o × do
// campo) volta para a vitrine: antes, a grade continuava mostrando
// os resultados antigos com o campo vazio, como se aquela fosse a
// loja inteira. Só vale quando a grade na tela É a da busca —
// apagar um termo ainda não enviado não sai da categoria/ofertas
// aberta, e apagar com o detalhe/conta aberto não arranca a pessoa
// de lá. O endereço da busca é substituído pelo da vitrine, para o
// voltar do navegador não ressuscitar a busca apagada.
let limpandoBuscaGrade = false;
function voltarVitrineAoLimparBusca() {
  if (limpandoBuscaGrade || campoBusca.value.trim()) return;
  const gradeEhBusca = !!(filtroGradeAtual && filtroGradeAtual.busca)
    || (location.hash || '').startsWith('#/busca/');
  if (!gradeEhBusca) return;
  const viewLoja = document.getElementById('view-loja');
  if (!viewLoja || viewLoja.hidden) return;
  limpandoBuscaGrade = true;
  fecharSugestoes();
  sairModoOfertas();
  categoriaFiltro = '';
  document.getElementById('titulo-produtos').textContent = 'Nossos produtos';
  document.getElementById('btn-voltar-ofertas').hidden = true;
  registrarRota('#/', true);
  renderCategorias();
  carregarProdutos().finally(() => { limpandoBuscaGrade = false; });
}
campoBusca.addEventListener('input', () => {
  clearTimeout(timerSugestoes);
  if (!campoBusca.value.trim()) voltarVitrineAoLimparBusca();
  if (campoBusca.value.trim().length < 2) { fecharSugestoes(); return; }
  timerSugestoes = setTimeout(atualizarSugestoes, 250);
});
// O × do campo de busca dispara "search" em alguns navegadores
// (nem sempre junto do "input"): o mesmo caminho, sem duplicar.
campoBusca.addEventListener('search', voltarVitrineAoLimparBusca);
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
      abrirSugestao(sugestoesAtuais[sugestaoSelecionada].id, document.getElementById(`sugestao-${sugestaoSelecionada}`));
    } else {
      buscar();
    }
  } else if (e.key === 'Escape') {
    fecharSugestoes();
  } else if (e.key === 'Tab') {
    // Tab sai do campo: a lista fecha (sem segurar o foco — ele
    // segue para o próximo elemento, como a pessoa espera). Caixa
    // sem sugestões mas com botão ("tente de novo" do erro de rede,
    // "você quis dizer"): o Tab vai para o botão, e o focusout
    // fecha quando o foco sair da área de busca de verdade.
    if (!sugestoesAtuais.length && !caixaSugestoes.hidden
        && caixaSugestoes.querySelector('button')) return;
    fecharSugestoes();
  }
});
// Foco saindo da área de busca (campo + lista) fecha as sugestões:
// vale para Tab, Shift+Tab e clique que move o foco para fora.
// Foco indo para dentro da lista (botão de sugestão) não fecha.
document.querySelector('.header-search')?.addEventListener('focusout', (e) => {
  if (caixaSugestoes.hidden) return;
  const destino = e.relatedTarget;
  if (destino && e.currentTarget.contains(destino)) return;
  fecharSugestoes();
});
// Tocar/clicar fora do campo e da lista fecha as sugestões.
document.addEventListener('click', (e) => {
  if (caixaSugestoes.hidden) return;
  if (e.target.closest('.header-search')) return;
  fecharSugestoes();
});

function renderCategorias() {
  const el = document.getElementById('categorias');
  const todas = [{ id: '', nome: 'Todas' }, ...categoriasDoCliente()];
  // A faixa marca o estado real da vitrine: busca e ofertas não são
  // "Todas" (nenhuma categoria marcada), tema de banner marca as
  // categorias do tema (rações marca cães, gatos e outros animais
  // juntos) e "Outros produtos" (sem categoria) não marca nenhuma.
  // "Todas" só na vitrine limpa, sem busca, filtro nem ofertas.
  // A marca é do filtro da grade (tentativa atual), não do campo:
  // termo digitado e não enviado apagava a marca da categoria
  // aberta em qualquer redesenho da faixa (recarga de categorias,
  // voltar à aba). Sem grade/tentativa ainda (abertura), vale o
  // que a rota pôs no campo/filtro.
  const filtroMarca = filtroTentativaGrade || filtroGradeAtual;
  const buscaAtual = filtroMarca
    ? (filtroMarca.busca || '')
    : (document.getElementById('busca')?.value.trim() || '');
  const idsFiltro = String(filtroMarca
    ? (filtroMarca.categoriaFiltro || '') : (categoriaFiltro || ''))
    .split(',').map((s) => s.trim()).filter(Boolean);
  const ofertasMarca = filtroMarca ? !!filtroMarca.somenteOfertas : somenteOfertas;
  const estaSelecionada = (c) => {
    if (buscaAtual || ofertasMarca) return false;
    if (c.id === '') return idsFiltro.length === 0;
    return idsFiltro.includes(String(c.id));
  };
  // Só na faixa da home o nome longo encurta para caber em 2 linhas,
  // igual às outras categorias; no banco e no resto do site o nome
  // continua "Rações para Outros Animais".
  const nomeNaFaixa = (nome) =>
    nome === 'Rações para Outros Animais' ? 'Rações Outros Animais' : nome;
  // Ativar uma categoria pelo teclado redesenha a faixa e derrubava
  // o foco no corpo da página: guarda qual botão estava focado e
  // devolve o foco para a mesma categoria depois do desenho.
  const ativo = document.activeElement;
  const focoNaFaixa = !!(ativo && ativo !== document.body && el.contains(ativo));
  const focoAcao = focoNaFaixa ? (ativo.getAttribute('onclick') || '') : '';
  el.innerHTML = todas.map((c) => `
    <button type="button" class="categoria ${estaSelecionada(c) ? 'selecionada' : ''}"
            aria-label="${esc(c.nome)}" aria-pressed="${estaSelecionada(c)}"
            onclick="filtrarCategoria('${c.id}')">
      <span class="circulo">${iconeCategoria(c)}</span>
      <span>${esc(nomeNaFaixa(c.nome))}</span>
    </button>`).join('');
  if (focoNaFaixa && focoAcao) {
    const botoes = [...el.querySelectorAll('button')];
    // Mesma categoria; se ela foi excluída em outro aparelho, o
    // foco vai para "Todas" em vez de cair no corpo da página.
    const mesmo = botoes.find((b) => b.getAttribute('onclick') === focoAcao)
      || botoes[0];
    if (mesmo) mesmo.focus({ preventScroll: true });
  }
  renderMenuCategorias();
  // No celular a categoria selecionada pode nascer fora da tela
  // (faixa rolável): rola a faixa — só a faixa, nunca a página —
  // até ela aparecer. Quem já está visível não se mexe.
  const selecionada = el.querySelector('.categoria.selecionada');
  if (selecionada && el.clientWidth > 0) {
    requestAnimationFrame(() => {
      if (!selecionada.isConnected || el.clientWidth === 0) return;
      const faixa = el.getBoundingClientRect();
      const botao = selecionada.getBoundingClientRect();
      if (botao.left >= faixa.left && botao.right <= faixa.right) return;
      const esquerda = botao.left - faixa.left + el.scrollLeft;
      const destino = Math.max(0, Math.min(
        el.scrollWidth - el.clientWidth,
        esquerda - (el.clientWidth - selecionada.offsetWidth) / 2));
      const semMovimento = window.matchMedia
        && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollTo({ left: destino, behavior: semMovimento ? 'auto' : 'smooth' });
    });
  }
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
const ROTULOS_ICONE_CATEGORIA = {
  paw: 'Pata (geral)', dog: 'Cachorro', cat: 'Gato', toy: 'Brinquedo',
  bird: 'Ave e outros animais', pill: 'Saúde e remédios',
  leaf: 'Agropecuária e jardim', bone: 'Petiscos', bath: 'Higiene e banho',
  tag: 'Acessórios', box: 'Caixa (outros)',
};
function opcoesIconeCategoria(selecionado) {
  return Object.entries(ROTULOS_ICONE_CATEGORIA).map(([chave, rotulo]) =>
    `<option value="${chave}" ${chave === selecionado ? 'selected' : ''}>${rotulo}</option>`).join('');
}
function chaveIconeCategoria(c) {
  // Ícone salvo na categoria manda; sem ele, o desenho atual por
  // id/nome continua valendo (fallback), e a pata é o último recurso.
  if (c && c.icone && ICONES_CATEGORIA[c.icone]) return c.icone;
  // Slug antes do id: categoria excluída e recriada ganha id novo
  // (ou reaproveita id de outra) e o desenho não pode trocar junto.
  const porSlug = {
    'racoes-para-caes': 'dog', 'racoes-para-gatos': 'cat',
    brinquedos: 'toy', 'racoes-para-outros-animais': 'bird',
    'saude-e-veterinaria': 'pill', 'agropecuaria-e-jardim': 'leaf',
    'petiscos-e-ossos': 'bone', 'higiene-e-beleza': 'bath',
    acessorios: 'tag', outros: 'box',
  };
  const porId = { 1: 'dog', 2: 'cat', 3: 'toy', 4: 'bird', 5: 'pill', 6: 'leaf', 7: 'bone', 8: 'bath', 9: 'tag', 10: 'box' };
  let chave = c ? (porSlug[c.slug] || porId[c.id]) : null;
  if (!chave) {
    const nome = String((c && c.nome) || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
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
  return chave || 'paw';
}
function iconeCategoria(c) {
  return ICONES_CATEGORIA[chaveIconeCategoria(c)] || ICONES_CATEGORIA.paw;
}

function filtrarCategoria(id) {
  sairModoOfertas();
  // Categoria mostra a categoria inteira, sem a busca anterior presa.
  document.getElementById('busca').value = '';
  categoriaFiltro = id;
  document.getElementById('titulo-produtos').textContent =
    id ? (categorias.find((c) => String(c.id) === String(id))?.nome || 'Produtos') : 'Nossos produtos';
  registrarRota(id ? `#/categoria/${id}` : '#/');
  renderCategorias();
  carregarProdutos();
  rolarParaProdutos();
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
    // aria-disabled, não disabled: desabilitar a seta focada ao
    // chegar na ponta jogava o foco do teclado no corpo da
    // página. Ela continua focável e o clique na ponta não faz
    // nada (a faixa já está no fim).
    anterior.setAttribute('aria-disabled',
      trilho.scrollLeft <= 0 ? 'true' : 'false');
    proxima.setAttribute('aria-disabled',
      trilho.scrollLeft >= trilho.scrollWidth - trilho.clientWidth - 2
        ? 'true' : 'false');
  }

  anterior.addEventListener('click', () => {
    if (anterior.getAttribute('aria-disabled') === 'true') return;
    trilho.scrollBy({ left: -260, behavior: 'smooth' });
  });
  proxima.addEventListener('click', () => {
    if (proxima.getAttribute('aria-disabled') === 'true') return;
    trilho.scrollBy({ left: 260, behavior: 'smooth' });
  });
  trilho.addEventListener('scroll', atualizarSetas, { passive: true });
  window.addEventListener('resize', atualizarSetas);

  let arrastando = false;
  let moveu = false;
  let inicioX = 0;
  let inicioScroll = 0;
  let ponteiroArraste = null;
  // Arrastar e soltar FORA da faixa não pode travar nada: a captura
  // do ponteiro faz o pointerup chegar aqui mesmo soltando fora
  // (mouse não tem captura automática como o toque), e a janela
  // escuta o fim como reserva. Sem isso, a faixa continuava
  // seguindo o mouse depois de soltar e engolia o próximo clique.
  // A captura só entra depois que moveu (arraste de verdade):
  // capturar já no pointerdown entrega o clique ao trilho em vez
  // do botão da categoria — mesmo erro dos banners em 25/12/2026.
  // O "moveu" fica só até o clique que vem logo depois do arraste
  // (para ele não ativar a categoria); se esse clique não vier —
  // soltou fora da janela —, o temporizador limpa e o próximo
  // clique de verdade não é engolido.
  let timerLimparMoveu = null;
  const parar = (e) => {
    if (ponteiroArraste == null) return;
    if (e && e.pointerId != null && e.pointerId !== ponteiroArraste) return;
    arrastando = false;
    ponteiroArraste = null;
    if (moveu) {
      clearTimeout(timerLimparMoveu);
      timerLimparMoveu = setTimeout(() => { moveu = false; }, 100);
    }
  };
  trilho.addEventListener('pointerdown', (e) => {
    if (ponteiroArraste != null) return; // segundo dedo não rouba o arraste
    arrastando = true;
    moveu = false;
    clearTimeout(timerLimparMoveu);
    ponteiroArraste = e.pointerId;
    inicioX = e.clientX;
    inicioScroll = trilho.scrollLeft;
  });
  trilho.addEventListener('pointermove', (e) => {
    if (!arrastando || e.pointerId !== ponteiroArraste) return;
    const dx = e.clientX - inicioX;
    if (!moveu && Math.abs(dx) > 6) {
      moveu = true;
      try { trilho.setPointerCapture(e.pointerId); } catch (err) { /* reserva na janela */ }
    }
    if (moveu) trilho.scrollLeft = inicioScroll - dx;
  });
  trilho.addEventListener('pointerup', parar);
  trilho.addEventListener('pointercancel', parar);
  window.addEventListener('pointerup', parar);
  window.addEventListener('pointercancel', parar);
  window.addEventListener('blur', () => parar(null));
  trilho.addEventListener('click', (e) => {
    if (moveu) {
      e.stopPropagation(); e.preventDefault(); moveu = false;
      clearTimeout(timerLimparMoveu);
    }
  }, true);

  // As categorias são desenhadas depois (renderCategorias), então as setas
  // são recalculadas sempre que a lista muda.
  new MutationObserver(atualizarSetas).observe(trilho, { childList: true });
  atualizarSetas();
})();

// Área de ação do cartão: "Ver opções" (com variações), controle
// − quantidade + (já no carrinho, sem variação) ou "Adicionar".
function acaoCard(p) {
  const temVariantes = (p.variantes || []).length > 0;
  if (temVariantes) {
    // Todas as opções esgotadas: o botão diz "Esgotado" desligado,
    // igual ao produto sem opções — "Ver opções" chamava para
    // comprar o que não dá. O cartão continua abrindo o detalhe.
    if (!opcoesComEstoque(p).length) {
      return '<button class="btn-primary" type="button" disabled>Esgotado</button>';
    }
    return `<button class="btn-primary" type="button" onclick="event.stopPropagation(); abrirDetalhe(${p.id}, this)">Ver opções</button>`;
  }
  const item = carrinho.find((i) => i.produto_id === p.id && !i.variante_id);
  if (item) {
    const noLimite = item.quantidade >= p.estoque;
    return `<span class="qtd" onclick="event.stopPropagation()">
      <button type="button" onclick="event.stopPropagation(); alterarQtdCard(${p.id}, -1)" aria-label="Diminuir a quantidade de ${esc(p.nome)}">−</button>
      <span aria-live="polite" aria-label="Quantidade de ${esc(p.nome)} no carrinho">${item.quantidade}</span>
      <button type="button" onclick="event.stopPropagation(); alterarQtdCard(${p.id}, 1)" aria-label="Aumentar a quantidade de ${esc(p.nome)}" ${noLimite ? 'disabled' : ''}>+</button>
    </span>`;
  }
  const esgotado = p.estoque <= 0;
  return `<button class="btn-primary" type="button" onclick="event.stopPropagation(); adicionarAoCarrinho(${p.id})" ${esgotado ? 'disabled' : ''}>${esgotado ? 'Esgotado' : 'Adicionar ao carrinho'}</button>`;
}

function alterarQtdCard(id, delta) {
  alterarQtd(id, delta, null);
  atualizaAcaoCard(id);
}

// Troca só a área de ação dos cartões, sem redesenhar a grade inteira.
// O mesmo produto pode estar duas vezes na home (promoção + seção da
// categoria): TODOS os cartões dele atualizam juntos, senão um fica
// com a quantidade e o outro continua "Adicionar ao carrinho".
function atualizaAcaoCard(id) {
  const p = produtos.find((x) => x.id === id);
  if (!p) return;
  const areas = [...document.querySelectorAll(
    `article[data-produto-id="${id}"] .produto-acao`)];
  // Foco do teclado no Adicionar/−/+ deste cartão: redesenhar a
  // área derrubava o foco no corpo da página. Guarda em qual dos
  // cartões (o produto pode estar duas vezes na home) e em qual
  // botão, e devolve para o mesmo botão do mesmo cartão — ou, se
  // ele sumiu/desabilitou (chegou no estoque, tirou o item), para
  // o outro botão da área.
  const ativo = document.activeElement;
  const indiceFoco = ativo && ativo !== document.body
    ? areas.findIndex((area) => area.contains(ativo)) : -1;
  const rotuloFoco = indiceFoco >= 0
    ? (ativo.getAttribute('aria-label') || '') : '';
  const textoFoco = indiceFoco >= 0
    ? String(ativo.textContent || '').trim() : '';
  areas.forEach((area) => { area.innerHTML = acaoCard(p); });
  if (indiceFoco >= 0 && areas[indiceFoco]) {
    const botoes = [...areas[indiceFoco].querySelectorAll('button')]
      .filter((b) => !b.disabled);
    const alvo = botoes.find((b) => rotuloFoco
        && b.getAttribute('aria-label') === rotuloFoco)
      // Adicionar virou − quantidade +: o foco vai para o "+"
      // (continuar adicionando), não para o "−".
      || botoes.find((b) => b.textContent.trim() === '+')
      || botoes.find((b) => textoFoco
        && b.textContent.trim() === textoFoco)
      || botoes[0];
    if (alvo) alvo.focus({ preventScroll: true });
  }
}

// Cartão de produto pelo teclado: Tab chega no cartão e Enter ou
// Espaço abre o detalhe, igual ao clique. Tecla dentro dos botões
// do cartão (Adicionar, −/+) continua sendo deles, sem abrir junto.
function teclaCartaoProduto(event, id, cartao) {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  if (event.target !== cartao) return;
  event.preventDefault();
  abrirDetalhe(id, cartao);
}

function cartaoProduto(p) {
  const temVariantes = (p.variantes || []).length > 0;
  const resumo = resumoPrecoProduto(p);
  const esgotado = resumo.esgotado;
  let precoHtml;
  if (esgotado) {
    precoHtml = '<span class="preco">Esgotado</span>';
  } else {
    precoHtml = `${resumo.base != null ? `<span class="preco-antigo">${fmt(resumo.base)}</span>` : ''}
      <span class="preco${resumo.promocao ? ' promo' : ''}">${temVariantes ? '<small class="muted">A partir de </small>' : ''}${fmt(resumo.preco)}</span>`;
  }
  // Selo/riscado/"Só até" são da opção do preço exibido; promoção de
  // outra opção aparece escrita, sem selo fingindo desconto no
  // preço "a partir de". Esgotado não anuncia desconto nenhum.
  const desconto = !esgotado && resumo.promocao ? resumo.desconto : 0;
  const linhaPromo = esgotado ? ''
    : resumo.promocao && resumo.fim
      ? `<small class="promo-ate">Só até ${fmtDataHora(resumo.fim)}</small>`
      : resumo.outraPromo
        ? `<small class="promo-ate">Opção ${esc(resumo.outraPromo.rotulo)} em promoção${resumo.outraPromo.desconto > 0 ? ` (-${resumo.outraPromo.desconto}%)` : ''}${resumo.outraPromo.fim ? ` · só até ${fmtDataHora(resumo.outraPromo.fim)}` : ''}</small>`
        : '';
  return `
  <article class="produto" data-produto-id="${p.id}" tabindex="0"
           aria-label="Ver detalhes de ${esc(p.nome)}"
           onclick="abrirDetalhe(${p.id}, this)"
           onkeydown="teclaCartaoProduto(event, ${p.id}, this)">
    ${desconto > 0 ? `<span class="selo-desconto">-${desconto}%</span>` : ''}
    ${esgotado ? `<span class="selo-esgotado">Esgotado</span>` : ''}
    ${p.imagem ? `<img class="foto-produto" data-src="${esc(p.imagem)}" alt="${esc(p.nome)}" loading="lazy" decoding="async" onerror="if (this.getAttribute('src')) this.outerHTML='<div class=&quot;sem-foto&quot;>Sem foto</div>'">`
               : `<div class="sem-foto">S/A Armazém Pet</div>`}
    <div class="produto-body">
      <h3>${esc(p.nome)}</h3>
      ${p.descricao ? `<p class="desc">${esc(p.descricao)}</p>` : ''}
      ${precoHtml}
      ${linhaPromo}
      ${temVariantes ? `<small class="muted produto-opcoes">${p.variantes.length} opções: ${esc(p.variantes.map((v) => (v.estoque > 0 ? v.rotulo : `${v.rotulo} (esgotada)`)).join(', '))}</small>` : ''}
      <div class="produto-acao">${acaoCard(p)}</div>
    </div>
  </article>`;
}

// Página inicial no formato do protótipo: "Melhores Promoções", depois
// uma seção por categoria com até 4 produtos (promoções: prévia de 8)
// e "Ver mais (N produtos)", sempre com os disponíveis primeiro.
function secoesHome() {
  const dados = secoesHomeDados;
  if (!dados) return '';
  const partes = [];
  if (dados.promocoes && dados.promocoes.total > 0) {
    // Prévia de promoções da home: 8 produtos (decisão de paridade),
    // com quem dá para comprar primeiro.
    const previa = ordenarSemEsgotadosPrimeiro(dados.promocoes.produtos).slice(0, 8);
    partes.push(`
    <section class="secao-categoria">
      <h2 class="section-title">Melhores Promoções</h2>
      <div class="produtos">${previa.map(cartaoProduto).join('')}</div>
      ${dados.promocoes.total > previa.length
        ? `<button type="button" class="btn-ver-mais" onclick="mostrarOfertas()">Ver mais (${dados.promocoes.total} produtos)</button>` : ''}
    </section>`);
  }
  const ordemPorId = new Map(categorias.map((c) => [String(c.id), c.ordem]));
  const secoesCategorias = ordenarCategorias((dados.categorias || []).map((c) => ({
    ...c, ordem: c.ordem ?? ordemPorId.get(String(c.id)),
  })));
  for (const c of secoesCategorias) {
    partes.push(`
    <section class="secao-categoria">
      <h2 class="section-title">${esc(c.nome)}</h2>
      <div class="produtos">${ordenarSemEsgotadosPrimeiro(c.produtos).map(cartaoProduto).join('')}</div>
      ${c.total > c.produtos.length
        ? `<button type="button" class="btn-ver-mais" onclick="filtrarCategoria('${c.id}')">Ver mais (${c.total} produtos)</button>` : ''}
    </section>`);
  }
  if (dados.sem_categoria && dados.sem_categoria.total > 0) {
    partes.push(`
    <section class="secao-categoria">
      <h2 class="section-title">Outros produtos</h2>
      <div class="produtos">${ordenarSemEsgotadosPrimeiro(dados.sem_categoria.produtos).map(cartaoProduto).join('')}</div>
      ${dados.sem_categoria.total > dados.sem_categoria.produtos.length
        ? `<button type="button" class="btn-ver-mais" onclick="verSemCategoria()">Ver mais (${dados.sem_categoria.total} produtos)</button>` : ''}
    </section>`);
  }
  return partes.join('');
}

// "Outros produtos" (sem categoria) na grade completa paginada.
function verSemCategoria() {
  sairModoOfertas();
  categoriaFiltro = 'sem';
  document.getElementById('busca').value = '';
  document.getElementById('titulo-produtos').textContent = 'Outros produtos';
  document.getElementById('btn-voltar-ofertas').hidden = false;
  registrarRota('#/categoria/sem');
  renderCategorias();
  carregarProdutos().then(rolarParaProdutos);
}
function renderProdutos() {
  const el = document.getElementById('produtos');
  const secoes = document.getElementById('secoes-categorias');
  const tituloLinha = document.getElementById('titulo-produtos').closest('.titulo-linha');
  const vazio = document.getElementById('produtos-vazio');
  // O desenho é o da grade que está na tela: termo digitado e não
  // enviado não troca seções por grade (nem o texto de vazio).
  const filtro = filtroGradeAtual || {
    busca: document.getElementById('busca').value.trim(),
    categoriaFiltro, somenteOfertas,
  };
  const busca = filtro.busca || '';
  // Página inicial sem filtro: seções por categoria. Com busca, filtro
  // de categoria ou modo ofertas: a grade única de antes.
  const modoSecoes = !filtro.categoriaFiltro && !filtro.somenteOfertas && !busca;

  const mais = document.getElementById('produtos-mais');
  // "Você quis dizer" com 1-2 resultados: o aviso vai ACIMA da
  // grade (o servidor já manda a sugestão com até 2; antes ela só
  // aparecia com zero, no texto de vazio). Com mais resultados, ou
  // fora da busca, o aviso some.
  const sugerida = document.getElementById('busca-sugerida');
  const mostrarSugerida = !carregandoProdutos && !erroCarregarProdutos
    && !!busca && !!voceQuisDizerBusca && !modoSecoes
    && produtos.length > 0 && totalGrade <= 2;
  if (sugerida) {
    sugerida.hidden = !mostrarSugerida;
    sugerida.innerHTML = mostrarSugerida
      ? 'Você quis dizer '
        + `<button type="button" class="btn-ver-mais" onclick="buscarSugerido()">${esc(voceQuisDizerBusca)}</button>?`
      : '';
  }
  if (carregandoProdutos) {
    tituloLinha.hidden = true;
    el.hidden = false;
    secoes.hidden = true;
    vazio.hidden = true;
    if (mais) mais.innerHTML = '';
    el.innerHTML = '<p class="carregando">Carregando a loja…</p>';
    return;
  }

  if (erroCarregarProdutos) {
    // O erro é da tentativa (título/endereço atuais). A grade que
    // estava na tela só continua se for da MESMA tentativa; grade
    // anterior de outro filtro sob este título era o erro — some,
    // e o "Carregando a loja…" da tentativa não fica preso atrás.
    const tentativa = filtroTentativaGrade || filtro;
    const mesmaGrade = filtrosGradeIguais(tentativa, filtroGradeAtual);
    const tentativaSecoes = !tentativa.categoriaFiltro
      && !tentativa.somenteOfertas && !tentativa.busca;
    tituloLinha.hidden = tentativaSecoes;
    if (mesmaGrade && produtos.length) {
      el.hidden = modoSecoes;
      secoes.hidden = !modoSecoes;
      if (modoSecoes) secoes.innerHTML = secoesHome();
    } else {
      el.hidden = true;
      el.innerHTML = '';
      secoes.hidden = true;
      secoes.innerHTML = '';
    }
    if (mais) mais.innerHTML = '';
    vazio.hidden = false;
    vazio.innerHTML = 'Não consegui carregar os produtos agora. Confira sua internet e tente de novo.<br>'
      + '<button type="button" class="btn-ver-mais" onclick="tentarDeNovoGrade()">Tentar de novo</button>';
    observarFotos();
    focarCartaoPendente();
    return;
  }

  vazio.hidden = (modoSecoes ? totalGrade : produtos.length) > 0;
  if (filtro.somenteOfertas) {
    vazio.textContent = 'Nenhum produto em promoção agora. Volte em breve — as ofertas relâmpago mudam sempre!';
  } else if (busca && buscaSemPalavraValida) {
    // Só ligação/símbolo ("para", "!!!"): explica o que digitar, em
    // vez de fingir que procurou e não achou.
    vazio.textContent = 'Digite o nome de um produto para buscar — palavras como "para" ou "de" sozinhas não encontram nada.';
  } else if (busca && voceQuisDizerBusca) {
    vazio.innerHTML = 'Nenhum produto encontrado para a sua busca. Você quis dizer '
      + `<button type="button" class="btn-ver-mais" onclick="buscarSugerido()">${esc(voceQuisDizerBusca)}</button>?`;
  } else if (busca) {
    vazio.textContent = 'Nenhum produto encontrado para a sua busca. Tente outra palavra.';
  } else if (filtro.categoriaFiltro) {
    // Categoria (ou "Outros produtos") ainda sem produto: diz isso
    // e dá saída para a loja toda — antes caía na mensagem genérica
    // de catálogo sendo cadastrado, sem botão nenhum para o cliente.
    const nomeCategoria = filtro.categoriaFiltro === 'sem'
      ? 'Outros produtos'
      : (categorias.find(
        (c) => String(c.id) === String(filtro.categoriaFiltro))?.nome
        || 'esta categoria');
    vazio.innerHTML = esc(filtro.categoriaFiltro === 'sem'
      ? 'Nenhum produto sem categoria por aqui agora.'
      : `Nenhum produto em ${nomeCategoria} por aqui ainda.`)
      + '<br><button type="button" class="btn-ver-mais" onclick="filtrarCategoria(\'\')">Ver todos os produtos</button>'
      + (tokenAdmin()
        ? ' <button type="button" class="btn-ver-mais" onclick="mostrarAdmin()">Cadastrar produtos</button>'
        : '');
  } else if (tokenAdmin()) {
    // Catálogo vazio: o convite para cadastrar é só do lojista logado;
    // visitante nunca vê botão de área administrativa na vitrine.
    vazio.innerHTML = 'Nenhum produto por aqui ainda.<br>'
      + '<button type="button" class="btn-ver-mais" onclick="mostrarAdmin()">Cadastrar produtos</button>';
  } else {
    vazio.textContent = 'Nenhum produto por aqui ainda. Volte em breve — o lojista está cadastrando o catálogo da loja.';
  }

  if (modoSecoes) {
    tituloLinha.hidden = true;
    el.hidden = true;
    secoes.hidden = totalGrade === 0;
    secoes.innerHTML = secoesHome();
    if (mais) mais.innerHTML = '';
  } else {
    tituloLinha.hidden = false;
    el.hidden = false;
    secoes.hidden = true;
    el.innerHTML = produtos.map(cartaoProduto).join('');
    if (mais) {
      mais.innerHTML = produtos.length < totalGrade
        ? `<div class="mostrar-mais"><p class="muted small">Mostrando ${produtos.length} de ${totalGrade} produtos</p>
           <button type="button" class="btn-ver-mais" data-foco="mostrar-mais-grade" onclick="mostrarMaisGrade(this)">Mostrar mais produtos</button></div>`
        : (totalGrade > LOTE_GRADE
          ? `<div class="mostrar-mais"><p class="muted small">Mostrando todos os ${totalGrade} produtos</p></div>` : '');
    }
  }
  observarFotos();
  focarCartaoPendente();
}

// ---------------------------------------------------------------------------
// Página de detalhes do produto: foto grande, descrição, variações e
// quantidade. O cliente escolhe a variação (1kg / 15kg, 37 / Amarela...)
// e o preço muda na hora. Sem variação, vale o preço do produto.
// ---------------------------------------------------------------------------
let detalheProduto = null;
let detalheVarianteId = null;
let detalheQtd = 1;

let seqDetalhe = 0;
let elementoAntesDetalhe = null;
async function abrirDetalhe(id, elemento) {
  if (elemento) elementoAntesDetalhe = elemento;
  produtoIdAntesDetalhe = id;
  registrarRota(`#/produto/${id}`);
  const seq = ++seqDetalhe;
  // Feedback imediato do clique: o cartão/sugestão marca que está
  // abrindo e a tela de detalhe já aparece com "Carregando…", em vez
  // de a loja ficar parada até a resposta chegar.
  if (elemento) {
    elemento.classList.add('abrindo-produto');
    elemento.setAttribute('aria-busy', 'true');
  }
  document.getElementById('detalhe-conteudo').innerHTML =
    '<p class="carregando"><span class="spinner" aria-hidden="true"></span>Carregando produto…</p>';
  document.getElementById('view-loja').hidden = true;
  document.getElementById('view-conta').hidden = true;
  document.getElementById('view-admin').hidden = true;
  document.getElementById('view-detalhe').hidden = false;
  atualizarFaixaFestiva();
  window.scrollTo(0, 0);
  try {
    const p = await api(`/api/produtos/${id}`);
    if (seq !== seqDetalhe) return;
    detalheProduto = p;
    detalheVarianteId = (p.variantes || []).length
      ? ((p.variantes.find((v) => v.estoque > 0) || p.variantes[0]).id) : null;
    detalheQtd = 1;
    renderDetalhe();
    // Teclado/leitor de tela: o foco entra no detalhe (título),
    // não fica perdido no cartão que sumiu da tela.
    const tituloDetalhe = document.querySelector('#detalhe-conteudo h2');
    if (tituloDetalhe) { tituloDetalhe.tabIndex = -1; tituloDetalhe.focus({ preventScroll: true }); }
  } catch (e) {
    if (seq !== seqDetalhe) return;
    // Erro de rede/servidor tem "Tentar de novo" aqui mesmo, sem
    // voltar à loja e caçar o cartão; produto que não existe
    // (404) só oferece voltar — repetir não o faz nascer.
    const podeRepetir = !e.status || e.status >= 500;
    document.getElementById('detalhe-conteudo').innerHTML =
      `<p class="empty">${esc(e.message)}<br>`
      + (podeRepetir
        ? `<button type="button" class="btn-ver-mais" onclick="abrirDetalhe(${id})">Tentar de novo</button> `
        : '')
      + '<button type="button" class="btn-ver-mais" onclick="fecharDetalhe()">Voltar à loja</button></p>';
    const botaoErro = document.querySelector('#detalhe-conteudo .empty button');
    if (botaoErro) botaoErro.focus({ preventScroll: true });
    toast(e.message);
  } finally {
    if (elemento) {
      elemento.classList.remove('abrindo-produto');
      elemento.removeAttribute('aria-busy');
    }
  }
}

function fecharDetalhe() {
  // O foco volta para o cartão do produto na lista redesenhada
  // (focarCartaoPendente no renderProdutos): o cartão antigo pode
  // ter saído do DOM na volta, e focar o elemento velho perdia o
  // foco no corpo da página.
  focoCartaoPendenteId = produtoIdAntesDetalhe
    || (detalheProduto && detalheProduto.id) || null;
  // Veio de uma lista da própria loja: voltar do navegador e este
  // botão fazem a mesma coisa, devolvendo a lista de origem.
  if (/^#\/produto\/\d+$/.test(location.hash) && history.state && history.state.interno) {
    history.back();
    return;
  }
  // Link direto para o produto (sem lista atrás): vai para a vitrine.
  document.getElementById('view-detalhe').hidden = true;
  detalheProduto = null;
  registrarRota('#/');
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
  if (!p) {
    // Produto fora da grade carregada: vale o estoque que a última
    // conferência do carrinho viu, para o "+" não subir sem teto.
    const item = carrinho.find((i) => i.produto_id === produtoId
      && (i.variante_id || null) === (varianteId || null));
    if (item && Number.isFinite(Number(item.estoque_conhecido))) {
      const estoque = Number(item.estoque_conhecido);
      return { estoque, noCarrinho: item.quantidade, restante: estoque - item.quantidade };
    }
    return null;
  }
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
  // Opção/produto esgotado: −/+ nascem desligados no desenho; se a
  // função for chamada mesmo assim, avisa esgotado em vez do
  // confuso "Só temos 0 em estoque".
  if (r && r.estoque <= 0) { toast('Produto esgotado no momento.'); return; }
  // Teto de 999 por item igual ao servidor, além do estoque.
  const tetoEstoque = r ? Math.max(1, r.restante) : Infinity;
  const teto = Math.min(999 - (r ? r.noCarrinho : 0), tetoEstoque);
  detalheQtd = Math.min(Math.max(1, teto), Math.max(1, detalheQtd + delta));
  if (delta > 0 && detalheQtd >= Math.max(1, teto)) {
    toast(teto < tetoEstoque
      ? 'O máximo por item no carrinho é 999.'
      : (r && r.noCarrinho > 0
        ? `Você já tem ${r.noCarrinho} no carrinho e só temos ${r.estoque} em estoque.`
        : `Só temos ${r ? r.estoque : detalheQtd} em estoque.`));
  }
  const el = document.getElementById('detalhe-qtd');
  if (el) el.textContent = detalheQtd;
}

function renderDetalhe() {
  const p = detalheProduto;
  if (!p) return;
  const variantes = p.variantes || [];
  const v = variantes.find((x) => x.id === detalheVarianteId) || null;
  // Promoção do que está escolhido: da opção, quando há opções; do
  // produto, quando não há. Riscado, selo e "Só até" seguem a escolha.
  const promo = promoDoItemCliente(v || p);
  const promocao = !!(promo && promo.ativa);
  const preco = precoVarianteVigente(p, v);
  const precoBase = v ? v.preco : p.preco;
  const estoque = v ? v.estoque : p.estoque;
  const estoqueTotal = variantes.length
    ? variantes.reduce((soma, x) => soma + Math.max(0, Number(x.estoque) || 0), 0)
    : estoque;
  const opcoesDisponiveis = variantes.filter((x) => x.estoque > 0).length;
  const resumoEstoque = variantes.length
    ? (estoque > 0
      ? `Em estoque nesta opção: ${estoque} · ${opcoesDisponiveis} de ${variantes.length} opções disponíveis (${estoqueTotal} no total)`
      : `Opção esgotada no momento${opcoesDisponiveis ? ` · ${opcoesDisponiveis} outra(s) opção(ões) disponível(is)` : ''}`)
    : (estoque > 0 ? `Em estoque: ${estoque}` : 'Produto esgotado no momento');
  // Escolher uma opção pelo teclado redesenha o detalhe e derrubava
  // o foco no corpo da página: guarda o botão focado (opção, −/+,
  // adicionar, voltar) e devolve para o mesmo depois do desenho.
  const conteudoDetalhe = document.getElementById('detalhe-conteudo');
  const ativoDetalhe = document.activeElement;
  const focoNoDetalhe = !!(ativoDetalhe && ativoDetalhe !== document.body
    && conteudoDetalhe.contains(ativoDetalhe));
  const focoAcaoDetalhe = focoNoDetalhe
    ? (ativoDetalhe.getAttribute('onclick') || '') : '';
  // O título do detalhe também recebe foco (abertura pelo teclado):
  // redesenho da recarga de fundo derrubava esse foco no corpo,
  // porque título não tem onclick para casar depois.
  const focoTituloDetalhe = focoNoDetalhe && ativoDetalhe.tagName === 'H2';
  conteudoDetalhe.innerHTML = `
    <div class="detalhe">
      ${p.imagem ? `<img class="detalhe-foto" src="${esc(p.imagem)}" alt="${esc(p.nome)}" onerror="this.outerHTML='<div class=&quot;detalhe-foto sem-foto&quot;>Sem foto</div>'">`
                 : `<div class="detalhe-foto sem-foto">Sem foto</div>`}
      <div class="detalhe-info">
        <p class="detalhe-categoria">${esc(p.categoria_nome || 'Produto da loja')}</p>
        <h2>${esc(p.nome)}</h2>
        ${p.descricao ? `<p class="detalhe-rotulo">Sobre este produto</p><p class="detalhe-desc">${esc(p.descricao)}</p>` : ''}
        ${variantes.length ? `
          <p class="detalhe-rotulo" id="detalhe-opcoes-rotulo">Escolha uma opção:</p>
          <div class="variantes" role="group" aria-labelledby="detalhe-opcoes-rotulo">
            ${variantes.map((x) => {
              const promoX = promoDoItemCliente(x);
              const emPromoX = !!(promoX && promoX.ativa) && x.estoque > 0;
              const precoX = precoVarianteVigente(p, x);
              return `
              <button type="button" class="variante-btn ${x.id === detalheVarianteId ? 'selecionada' : ''}${x.estoque <= 0 ? ' esgotada' : ''}"
                      aria-pressed="${x.id === detalheVarianteId}"
                      aria-label="${esc(x.rotulo)}, ${fmt(precoX)}${emPromoX ? `, em promoção, de ${fmt(x.preco)}` : ''}${x.estoque <= 0 ? ', esgotado' : `, ${x.estoque} em estoque`}"
                      onclick="escolherVariante(${x.id})">
                <span class="variante-rotulo">${esc(x.rotulo)}</span>
                <span class="variante-preco">${emPromoX ? `<span class="preco-antigo">${fmt(x.preco)}</span> ` : ''}${fmt(precoX)}${emPromoX && promoX.desconto > 0 ? ` <span class="variante-selo">-${promoX.desconto}%</span>` : ''}</span>
                <span class="variante-estoque">${x.estoque <= 0 ? 'Esgotado' : `${x.estoque} em estoque`}</span>
              </button>`;
            }).join('')}
          </div>` : ''}
        ${promocao ? `<span class="preco-antigo">${fmt(precoBase)}</span>` : ''}
        <span class="preco detalhe-preco${promocao ? ' promo' : ''}">${fmt(preco)}${promocao ? `<span class="etiqueta">PROMOÇÃO${promo.desconto ? ` -${promo.desconto}%` : ''}</span>` : ''}</span>
        ${promocao && promo.fim ? `<p class="muted small promo-ate">Só até ${fmtDataHora(promo.fim)}</p>` : ''}
        <p class="estoque-info ${estoque > 0 ? 'disponivel' : 'esgotado'}">${resumoEstoque}</p>
        <div class="detalhe-compra">
          <span class="qtd">
            <button type="button" onclick="alterarQtdDetalhe(-1)" aria-label="Diminuir a quantidade" ${estoque <= 0 ? 'disabled' : ''}>−</button>
            <span id="detalhe-qtd" aria-live="polite" aria-label="Quantidade escolhida">${detalheQtd}</span>
            <button type="button" onclick="alterarQtdDetalhe(1)" aria-label="Aumentar a quantidade" ${estoque <= 0 ? 'disabled' : ''}>+</button>
          </span>
          <button class="btn-primary btn-block" type="button" onclick="adicionarDetalheAoCarrinho()" ${estoque <= 0 ? 'disabled' : ''}>${estoque <= 0 ? 'Esgotado' : 'Adicionar ao carrinho'}</button>
        </div>
        <button class="btn-ghost btn-block" type="button" onclick="fecharDetalhe()">← Voltar à loja</button>
      </div>
    </div>`;
  if (focoTituloDetalhe) {
    const titulo = conteudoDetalhe.querySelector('h2');
    if (titulo) { titulo.tabIndex = -1; titulo.focus({ preventScroll: true }); }
  } else if (focoNoDetalhe && focoAcaoDetalhe) {
    const botoes = [...conteudoDetalhe.querySelectorAll('button')]
      .filter((b) => !b.disabled);
    const alvo = botoes.find((b) => b.getAttribute('onclick') === focoAcaoDetalhe)
      // O botão focado desabilitou (ex.: −/+ da opção que esgotou):
      // o foco vai para a opção escolhida, não some da página.
      || botoes.find((b) => b.classList.contains('variante-btn')
        && b.classList.contains('selecionada'))
      || botoes[0];
    if (alvo) alvo.focus({ preventScroll: true });
  }
}

function adicionarDetalheAoCarrinho() {
  sincronizarCarrinhoOutraAba();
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
  // Item diferente novo com 100 já no carrinho não entra (teto do
  // pedido/espelho): avisa quantos tirar, em vez de recusar só no fim.
  if (!existente && !podeAdicionarItemDiferenteCarrinho()) return;
  // Nunca passa do estoque: se pediu mais do que resta, entra só o resto.
  const quantidade = Math.min(detalheQtd, estoque - jaNoCarrinho, 999 - jaNoCarrinho);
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
  // Entrou menos do que a pessoa pediu (parte já estava no
  // carrinho): avisa quanto entrou e por quê, em vez de fingir que
  // entrou tudo.
  if (quantidade < detalheQtd) {
    toast(`Só ${quantidade === 1 ? 'entrou 1' : `entraram ${quantidade}`} de ${detalheQtd}: `
      + `você já tinha ${jaNoCarrinho} no carrinho e só temos ${estoque} em estoque.`,
    true, 8000, { rotulo: 'Ver carrinho', aoClicar: abrirCarrinho });
    return;
  }
  toast('Produto adicionado ao carrinho.', true, 5000,
    { rotulo: 'Ver carrinho', aoClicar: abrirCarrinho });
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
// Quando cada foto foi marcada quebrada: a marca vale por 10 minutos e
// depois a foto é conferida de novo ao aparecer — foto lenta ou falha
// passageira de rede não fica "sem foto" pela sessão inteira. Só as
// miniaturas desenhadas na tela são conferidas (carregamento preguiçoso
// por proximidade), nunca o catálogo inteiro de uma vez.
const fotosQuebradasQuando = new Map();
const VALIDADE_FOTO_QUEBRADA_MS = 10 * 60 * 1000;
function fotoQuebradaValida(id, imagem) {
  if (fotosQuebradasAdmin.get(id) !== imagem) return false;
  if (Date.now() - (fotosQuebradasQuando.get(id) || 0) > VALIDADE_FOTO_QUEBRADA_MS) {
    fotosQuebradasAdmin.delete(id);
    fotosQuebradasQuando.delete(id);
    return false;
  }
  return true;
}

function observarFotos() {
  if (observadorFotos) observadorFotos.disconnect();
  // Vitrine do cliente e listas do lojista (produtos e categorias): todas
  // usam data-src e o mesmo carregamento preguiçoso, para as listas com
  // milhares de produtos não ficarem pesadas.
  const fotos = document.querySelectorAll('#view-loja img[data-src], #lista-produtos-admin img[data-src], #lista-categorias-admin img[data-src]');
  // Foto que não carrega (link quebrado, por exemplo): na lista do lojista
  // vira o bloco "Sem foto" em vez de mostrar o ícone de imagem quebrada, e
  // o produto fica registrado em fotosQuebradasAdmin para entrar no filtro
  // "Sem foto" e na contagem do botão. Na vitrine, o cartão troca a
  // foto quebrada pelo bloco "Sem foto" no próprio onerror da imagem.
  fotos.forEach((img) => {
    if (img.classList.contains('mini-foto') && !img.dataset.monitorFoto) {
      img.dataset.monitorFoto = '1';
      const id = Number(img.dataset.produtoId);
      img.addEventListener('error', () => {
        const endereco = String(img.dataset.src || '').trim();
        // Erro por descarregar a foto ao rolar para longe, ou sem
        // internet, não é foto quebrada: não marca nada.
        if (!endereco || img.dataset.descarregando || navigator.onLine === false) return;
        // Uma nova tentativa antes de marcar: foto lenta/falha
        // passageira carrega na segunda e nunca entra no "Sem foto".
        if (!img.dataset.tentouFoto) {
          img.dataset.tentouFoto = '1';
          setTimeout(() => {
            if (img.isConnected && !img.getAttribute('src')) img.src = endereco;
            else if (img.isConnected) { img.removeAttribute('src'); img.src = endereco; }
          }, 1200);
          return;
        }
        if (id) {
          const jaContava = fotoQuebradaValida(id, endereco)
            || /fbcdn|facebook|instagram|cdninstagram/i.test(endereco);
          fotosQuebradasAdmin.set(id, endereco);
          fotosQuebradasQuando.set(id, Date.now());
          if (!jaContava) semFotoTotalAdmin++;
          atualizarBotaoFiltroSemFotoAdmin();
        }
        const aviso = document.createElement('div');
        aviso.className = 'mini-foto sem-foto';
        aviso.textContent = 'Sem foto';
        img.replaceWith(aviso);
      });
      img.addEventListener('load', () => {
        // Se o mesmo endereço voltar a carregar (falha passageira de rede),
        // o produto sai do registro de fotos quebradas. O contador só
        // baixa se a marca ainda valia: marca vencida já saiu da
        // contagem do servidor no ciclo, e baixar de novo aqui
        // subcontava 1 até o próximo ciclo. Link de rede social
        // expirado conta no servidor mesmo carregando: também não baixa.
        const endereco = String(img.dataset.src || '').trim();
        if (id && fotosQuebradasAdmin.get(id) === endereco) {
          const aindaContava = fotoQuebradaValida(id, endereco)
            && !/fbcdn|facebook|instagram|cdninstagram/i.test(endereco);
          fotosQuebradasAdmin.delete(id);
          fotosQuebradasQuando.delete(id);
          if (aindaContava) {
            semFotoTotalAdmin = Math.max(0, semFotoTotalAdmin - 1);
          }
          atualizarBotaoFiltroSemFotoAdmin();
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
        img.dataset.descarregando = '1';
        img.removeAttribute('src');
        delete img.dataset.descarregando;
        delete img.dataset.tentouFoto;
      }
    }
  }, { rootMargin: '800px 0px 800px 0px' });
  fotos.forEach((img) => observadorFotos.observe(img));
}

// ---------------------------------------------------------------------------
// Carrinho
// ---------------------------------------------------------------------------
// Carrinho igual nas abas abertas da loja: o que uma aba adiciona,
// tira ou limpa (pedido fechado) aparece nas outras, e nenhuma aba
// salva por cima apagando item que a outra acabou de pôr. A adoção
// acontece pelo aviso de mudança do navegador (storage) e, por
// segurança, relendo o guardado antes de cada mexida no carrinho.
function adotarCarrinhoGuardado(textoGuardado) {
  const idsAntes = new Set(carrinho.map((i) => i.produto_id));
  carrinho = interpretarCarrinhoSalvo(textoGuardado);
  carrinhoConhecido = JSON.stringify(carrinho);
  atualizarCarrinho();
  carrinhoMexidoNestaSessao = true;
  agendarSincronizacaoCarrinhoServidor();
  const ids = new Set([...idsAntes, ...carrinho.map((i) => i.produto_id)]);
  for (const id of ids) atualizaAcaoCard(id);
  return true;
}
function sincronizarCarrinhoOutraAba() {
  let guardado = null;
  try { guardado = localStorage.getItem('carrinho'); } catch (e) { return false; }
  if (guardado == null) {
    if (carrinhoConhecido === '[]') return false;
    return adotarCarrinhoGuardado('[]');
  }
  // Comparar já interpretado: formato antigo/corrompido não conta
  // como mudança a cada leitura.
  if (JSON.stringify(interpretarCarrinhoSalvo(guardado)) === carrinhoConhecido) return false;
  return adotarCarrinhoGuardado(guardado);
}
window.addEventListener('storage', (e) => {
  if (e.key === 'carrinho') sincronizarCarrinhoOutraAba();
});

function salvarCarrinho() {
  carrinhoConhecido = JSON.stringify(carrinho);
  try { localStorage.setItem('carrinho', carrinhoConhecido); }
  catch (e) { /* sem espaço/permissão: o carrinho segue nesta aba */ }
  atualizarCarrinho();
  // Espelho no servidor (aba Carrinhos do lojista): só cliente
  // logado sincroniza, e só a composição — o carrinho local continua
  // mandando aqui no navegador, igual a sempre.
  carrinhoMexidoNestaSessao = true;
  agendarSincronizacaoCarrinhoServidor();
}

// ---------------------------------------------------------------------------
// Espelho do carrinho no servidor (carrinho esquecido): cliente
// logado sincroniza produto/opção/quantidade a cada mudança, com uma
// esperinha para juntar cliques seguidos (+ + +) numa chamada só.
// Convidado não sincroniza (sem telefone garantido para lembrar).
// Falha de rede aqui é silenciosa de propósito: não pode travar nem
// avisar erro em cima da compra — a próxima mudança (ou a próxima
// abertura da loja logado, com carrinho montado) sincroniza de novo.
// Carrinho VAZIO só sincroniza como vazio se foi mexido nesta
// sessão: abrir a loja logado num aparelho novo, com o carrinho
// local vazio, não apaga o carrinho montado no outro aparelho —
// manda só o sinal de atividade (atividade: true), que reinicia a
// contagem das 2 horas sem tocar na composição guardada. Idem com
// carrinho montado: sinal de atividade/retorno NUNCA manda a
// composição local (que pode ser velha, de aparelho/aba antiga) por
// cima do espelho novo de outro aparelho — composição só sincroniza
// quando o cliente mexeu de verdade no carrinho nesta sessão (ou na
// restauração/mescla ao entrar/voltar, que busca o espelho antes).
// ---------------------------------------------------------------------------
let carrinhoMexidoNestaSessao = false;
let timerSyncCarrinhoServidor = null;
let timerAtividadeCarrinhoServidor = null;
let timerRenovacaoAtividadeCarrinho = null;
let ultimaPresencaCarrinhoEm = 0;
let ultimaRolagemPresencaEm = 0;
let ultimaBuscaEspelhoAoVoltarEm = 0;
let syncCarrinhoEmAndamento = false;
let syncCarrinhoPendente = false;
let syncCarrinhoPendenteAtividade = false;
let ultimaAssinaturaCarrinhoSincronizada = null;
let tokenUltimaSyncCarrinho = '';
let ultimaAtividadeCarrinhoAgendadaEm = 0;
let tentativasSyncCarrinho = 0;
let tentativasAtividadeCarrinho = 0;
let timerRetrySyncCarrinho = null;
let retrySyncCarrinhoAtividade = false;
let restaurandoCarrinhoToken = '';
function itensCarrinhoParaServidor() {
  return carrinho.map((i) => ({
    produto_id: i.produto_id,
    variante_id: i.variante_id || null,
    // Rótulo junto: se a opção foi removida e recriada com o mesmo
    // rótulo (id novo), o servidor remapeia pelo rótulo em vez de o
    // item do carrinho esquecido morrer como indisponível.
    variante_rotulo: i.variante_rotulo || '',
    quantidade: i.quantidade,
  }));
}
function assinaturaComposicaoCarrinhoLocal() {
  return JSON.stringify(itensCarrinhoParaServidor()
    .map((i) => [i.produto_id, i.variante_id, i.quantidade, i.variante_rotulo])
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))));
}
// Mudança real desta sessão ainda não confirmada no espelho:
// esvaziar de propósito, compra fechada, item adicionado/tirado.
// Só ela autoriza mandar composição fora da restauração/mescla.
function mudancaCarrinhoNaoSincronizada(token = tokenCliente()) {
  return carrinhoMexidoNestaSessao
    && (assinaturaComposicaoCarrinhoLocal()
        !== ultimaAssinaturaCarrinhoSincronizada
      || token !== tokenUltimaSyncCarrinho);
}
function agendarSincronizacaoCarrinhoServidor(opcoes = {}) {
  if (!tokenCliente()) return;
  const forcarAtividade = !!opcoes.forcarAtividade;
  // Restauração do espelho em andamento: sincronizar agora
  // sobrescreveria o carrinho do outro aparelho antes de mesclar.
  // Composição e atividade têm esperinha própria: uma não cancela
  // a outra (atividade agendada não pode apagar a sincronização de
  // uma mudança real esperando, e vice-versa).
  if ((restaurandoCarrinhoToken
        && restaurandoCarrinhoToken === tokenCliente())
      || syncCarrinhoEmAndamento) {
    if (forcarAtividade) syncCarrinhoPendenteAtividade = true;
    else syncCarrinhoPendente = true;
    return;
  }
  if (forcarAtividade) {
    clearTimeout(timerAtividadeCarrinhoServidor);
    timerAtividadeCarrinhoServidor = setTimeout(() => {
      timerAtividadeCarrinhoServidor = null;
      sincronizarCarrinhoServidor({ forcarAtividade: true });
    }, 800);
  } else {
    clearTimeout(timerSyncCarrinhoServidor);
    timerSyncCarrinhoServidor = setTimeout(() => {
      timerSyncCarrinhoServidor = null;
      sincronizarCarrinhoServidor();
    }, 800);
  }
}
// Voltar ao site (abrir, entrar, voltar para a aba) conta como
// atividade mesmo sem mexer no carrinho: a aba Carrinhos só recebe
// quem ficou 2 horas sem voltar nem mexer.
function registrarAtividadeCarrinhoServidor() {
  if (!tokenCliente()) return;
  ultimaAtividadeCarrinhoAgendadaEm = Date.now();
  ultimaPresencaCarrinhoEm = Date.now();
  clearTimeout(timerRenovacaoAtividadeCarrinho);
  timerRenovacaoAtividadeCarrinho = null;
  agendarSincronizacaoCarrinhoServidor({ forcarAtividade: true });
}
async function sincronizarCarrinhoServidor(opcoes = {}) {
  const token = tokenCliente();
  if (!token) return;
  const forcarAtividade = !!opcoes.forcarAtividade;
  // Sinal de atividade/retorno é PURO: nunca manda a composição
  // local, que pode ser velha (aparelho/aba antiga) e sobrescreveria
  // o carrinho novo montado em outro aparelho. Só vira composição
  // quando há mudança real desta sessão ainda não sincronizada
  // (esvaziar de propósito, compra, item mexido) — aí quem manda é
  // a mudança, e ela também conta como atividade no servidor.
  const somenteAtividade = forcarAtividade
    && !mudancaCarrinhoNaoSincronizada(token);
  if ((restaurandoCarrinhoToken && restaurandoCarrinhoToken === token)
      || syncCarrinhoEmAndamento) {
    if (somenteAtividade) syncCarrinhoPendenteAtividade = true;
    else syncCarrinhoPendente = true;
    return;
  }
  const itens = itensCarrinhoParaServidor();
  if (!somenteAtividade && itens.length > LIMITE_ITENS_DIFERENTES_CARRINHO) {
    // Acima do teto o servidor recusa o espelho inteiro: mandar
    // assim deixava a composição velha no lojista em silêncio.
    // Avisa nomeando o excesso e não marca nada como sincronizado;
    // tirar o excesso sincroniza a composição atual de novo.
    avisarCarrinhoAcimaLimite();
    return;
  }
  if (!somenteAtividade && !itens.length
      && !carrinhoMexidoNestaSessao && !forcarAtividade) return;
  const assinatura = assinaturaComposicaoCarrinhoLocal();
  if (!somenteAtividade
      && assinatura === ultimaAssinaturaCarrinhoSincronizada
      && token === tokenUltimaSyncCarrinho) return;
  const corpo = somenteAtividade
    ? { itens: [], atividade: true }
    : { itens };
  syncCarrinhoEmAndamento = true;
  try {
    await api('/api/carrinho', { metodo: 'PUT', corpo, token });
    // Só marca como sincronizado se a conta não trocou no caminho:
    // resposta da conta anterior não vale para a nova. Atividade
    // pura não marca composição nenhuma como sincronizada.
    if (tokenCliente() === token) {
      if (!somenteAtividade) {
        ultimaAssinaturaCarrinhoSincronizada = assinatura;
        tokenUltimaSyncCarrinho = token;
        tentativasSyncCarrinho = 0;
      } else {
        tentativasAtividadeCarrinho = 0;
      }
      ultimaAtividadeCarrinhoAgendadaEm = Date.now();
      // Composição confirmada também é atividade: cancela retry de
      // atividade. Atividade pura NÃO cancela retry de composição
      // esperando — o espelho ainda precisa da mudança real.
      if (!somenteAtividade || retrySyncCarrinhoAtividade) {
        clearTimeout(timerRetrySyncCarrinho);
        timerRetrySyncCarrinho = null;
      }
    }
  } catch (e) {
    // Silencioso (ver comentário acima), inclusive sessão vencida:
    // quem avisa de sessão é o fluxo da conta/checkout, não o
    // espelho. Mas falha passageira não se perde: reagenda com
    // espera crescente (429 espera o minuto do limite), para o
    // espelho não ficar com a composição velha até a próxima
    // mudança — esvaziar o carrinho com a rede falhando não pode
    // deixar carrinho fantasma na aba do lojista. Retry de atividade
    // continua puro (se no caminho houver mudança real, ele vira
    // composição pela regra do topo desta função).
    const tentativas = somenteAtividade
      ? tentativasAtividadeCarrinho : tentativasSyncCarrinho;
    if (tokenCliente() === token && !(e && (e.status === 400
        || e.status === 401 || e.status === 403))
        && tentativas < 5) {
      if (somenteAtividade) tentativasAtividadeCarrinho += 1;
      else tentativasSyncCarrinho += 1;
      const espera = e && e.status === 429 ? 65000
        : [5000, 15000, 45000, 120000, 120000][tentativas];
      // Retry de composição esperando não é substituído por retry de
      // atividade: a mudança real continua devendo sincronização.
      if (somenteAtividade && timerRetrySyncCarrinho
          && !retrySyncCarrinhoAtividade) {
        // mantém o retry de composição já agendado
      } else {
        clearTimeout(timerRetrySyncCarrinho);
        retrySyncCarrinhoAtividade = somenteAtividade;
        timerRetrySyncCarrinho = setTimeout(() => {
          timerRetrySyncCarrinho = null;
          if (tokenCliente() === token) {
            sincronizarCarrinhoServidor(
              { forcarAtividade: somenteAtividade });
          }
        }, espera);
      }
    }
  } finally {
    syncCarrinhoEmAndamento = false;
    // Mudou durante o envio (ex.: fechou o pedido e o carrinho
    // esvaziou): sincroniza a composição atual, para o espelho não
    // ficar com o carrinho de antes da compra. Composição pendente
    // vai primeiro; atividade pendente vai depois dela.
    if (syncCarrinhoPendente) {
      syncCarrinhoPendente = false;
      sincronizarCarrinhoServidor();
    } else if (syncCarrinhoPendenteAtividade) {
      syncCarrinhoPendenteAtividade = false;
      sincronizarCarrinhoServidor({ forcarAtividade: true });
    }
  }
}
// Página aberta e pessoa usando a loja sem mexer no carrinho também
// é presença: interação de verdade (toque/clique/tecla/rolagem)
// renova a atividade no máximo a cada 30 minutos. Página esquecida
// aberta, sem ninguém tocar, não renova sozinha — depois de 2 horas
// o carrinho entra na aba do lojista, como o dono pediu. Voltar para
// a aba/janela busca o espelho do servidor e mescla/adota o mais
// novo (sem mandar a composição velha por cima), e renova a
// atividade se a trava de 30 minutos já venceu.
const INTERVALO_ATIVIDADE_CARRINHO_MS = 30 * 60 * 1000;
// Presença durante a trava não é ignorada: agenda a renovação para
// quando a trava vencer. Sem isso, tocar/rolar aos 29 minutos não
// contava e o carrinho entrava na aba do lojista até ~29 minutos
// antes das 2 horas de ausência de verdade. A renovação agendada só
// vale com presença recente (últimos 15 minutos) e página visível:
// página esquecida aberta não renova sozinha.
function agendarRenovacaoAtividadeCarrinho(restanteMs) {
  if (timerRenovacaoAtividadeCarrinho || !tokenCliente()) return;
  timerRenovacaoAtividadeCarrinho = setTimeout(() => {
    timerRenovacaoAtividadeCarrinho = null;
    if (!tokenCliente() || document.hidden) return;
    if (Date.now() - ultimaPresencaCarrinhoEm > 15 * 60 * 1000) return;
    const restante = INTERVALO_ATIVIDADE_CARRINHO_MS
      - (Date.now() - ultimaAtividadeCarrinhoAgendadaEm);
    if (restante <= 0) registrarAtividadeCarrinhoServidor();
    else agendarRenovacaoAtividadeCarrinho(restante);
  }, Math.max(0, restanteMs) + 50);
}
function renovarAtividadeCarrinhoSePreciso() {
  if (!tokenCliente()) return;
  ultimaPresencaCarrinhoEm = Date.now();
  const restante = INTERVALO_ATIVIDADE_CARRINHO_MS
    - (Date.now() - ultimaAtividadeCarrinhoAgendadaEm);
  if (restante > 0) {
    agendarRenovacaoAtividadeCarrinho(restante);
    return;
  }
  // Trava vencida e pessoa presente/tocando de novo: igual a voltar
  // para a loja — busca o espelho e mescla antes de qualquer sinal,
  // para a composição velha desta aba/aparelho não passar por cima
  // do carrinho novo de outro aparelho.
  aoVoltarParaLojaCarrinho();
}
document.addEventListener('pointerdown', renovarAtividadeCarrinhoSePreciso,
  { passive: true });
document.addEventListener('keydown', renovarAtividadeCarrinhoSePreciso);
// Rolar a loja lendo também é presença (com trava de 5 segundos
// entre conferências, para a rolagem não virar enxurrada).
document.addEventListener('scroll', () => {
  const agora = Date.now();
  if (agora - ultimaRolagemPresencaEm < 5000) return;
  ultimaRolagemPresencaEm = agora;
  renovarAtividadeCarrinhoSePreciso();
}, { passive: true, capture: true });
// Voltar para a aba/janela: adota primeiro o carrinho mais novo do
// mesmo navegador (outra aba), depois busca o espelho do servidor
// e mescla/adota o mais novo — no máximo uma busca por minuto, para
// alternar de aba sem parar não virar enxurrada. O sinal de
// atividade continua passando pela trava de 30 minutos (com
// renovação agendada ao vencer). Mudança real ainda não
// sincronizada manda: ela sincroniza a composição em vez de a
// mescla ressuscitar item que a pessoa acabou de tirar/esvaziar.
// Checkout/confirmação abertos não mesclam por baixo da compra: só
// o sinal de atividade puro.
function aoVoltarParaLojaCarrinho() {
  const token = tokenCliente();
  if (!token) return;
  sincronizarCarrinhoOutraAba();
  ultimaPresencaCarrinhoEm = Date.now();
  if (mudancaCarrinhoNaoSincronizada(token)) {
    agendarSincronizacaoCarrinhoServidor();
    return;
  }
  const restante = INTERVALO_ATIVIDADE_CARRINHO_MS
    - (Date.now() - ultimaAtividadeCarrinhoAgendadaEm);
  const compraAberta = !document.getElementById('checkout-backdrop')?.hidden
    || !document.getElementById('confirmacao-backdrop')?.hidden;
  if (compraAberta
      || Date.now() - ultimaBuscaEspelhoAoVoltarEm < 60 * 1000) {
    if (restante <= 0) registrarAtividadeCarrinhoServidor();
    else agendarRenovacaoAtividadeCarrinho(restante);
    return;
  }
  ultimaBuscaEspelhoAoVoltarEm = Date.now();
  restaurarCarrinhoDoServidor(token, 0, null,
    { aoVoltar: true, renovarAtividade: restante <= 0 });
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) aoVoltarParaLojaCarrinho();
});
window.addEventListener('focus', aoVoltarParaLojaCarrinho);
// Restaurar/mesclar o espelho ao entrar, abrir já logado ou voltar
// para a loja: item que só existe no servidor (montado em outro
// aparelho) entra neste carrinho; item nos dois fica com a maior
// quantidade — mesclar somando dobraria o carrinho a cada novo
// login no mesmo aparelho, e mesclar nunca apaga item do outro
// aparelho. Ao VOLTAR, se o carrinho local é exatamente o último
// sincronizado nesta sessão, ele está provadamente velho: o
// espelho do servidor é o mais novo e é adotado como está (item
// tirado/esvaziado/comprado no outro aparelho não ressuscita aqui).
// Se a pessoa mexer no carrinho durante a busca, a ação dela manda
// e a restauração desiste (esvaziar não pode ressuscitar item).
// Falha de rede tenta de novo antes de desistir; ao voltar, desistir
// manda só atividade pura, nunca a composição velha por cima.
async function restaurarCarrinhoDoServidor(token, tentativa = 0,
  assinaturaLocalInicio = null, opcoes = {}) {
  if (!token || tokenCliente() !== token) return;
  restaurandoCarrinhoToken = token;
  ultimaBuscaEspelhoAoVoltarEm = Date.now();
  const assinaturaInicio = assinaturaLocalInicio
    ?? assinaturaComposicaoCarrinhoLocal();
  try {
    const r = await api('/api/carrinho', { token });
    if (tokenCliente() !== token) return;
    restaurandoCarrinhoToken = '';
    if (assinaturaComposicaoCarrinhoLocal() !== assinaturaInicio) {
      syncCarrinhoPendente = false;
      syncCarrinhoPendenteAtividade = false;
      agendarSincronizacaoCarrinhoServidor();
      return;
    }
    const itensServidor = (r && r.itens) || [];
    const assinaturaServidor = JSON.stringify(itensServidor
      .map((i) => [i.produto_id, i.variante_id || null,
        Math.min(999, i.quantidade || 1), i.variante_rotulo || ''])
      .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))));
    syncCarrinhoPendente = false;
    syncCarrinhoPendenteAtividade = false;
    if (opcoes.aoVoltar
        && assinaturaInicio === ultimaAssinaturaCarrinhoSincronizada
        && token === tokenUltimaSyncCarrinho
        && assinaturaServidor !== assinaturaInicio) {
      // Local velho provado, servidor mais novo: adota o espelho.
      const idsAntes = new Set(carrinho.map((i) => i.produto_id));
      carrinho = itensServidor.map((itemServidor) => ({
        produto_id: itemServidor.produto_id,
        variante_id: itemServidor.variante_id || null,
        variante_rotulo: itemServidor.variante_rotulo || '',
        nome: itemServidor.nome || '',
        preco: Number(itemServidor.preco) || 0,
        quantidade: Math.min(999, itemServidor.quantidade || 1),
      }));
      carrinhoConhecido = JSON.stringify(carrinho);
      try { localStorage.setItem('carrinho', carrinhoConhecido); }
      catch (e) { /* sem espaço/permissão: segue nesta aba */ }
      atualizarCarrinho();
      carrinhoMexidoNestaSessao = false;
      ultimaAssinaturaCarrinhoSincronizada =
        assinaturaComposicaoCarrinhoLocal();
      tokenUltimaSyncCarrinho = token;
      const ids = new Set([...idsAntes, ...carrinho.map((i) => i.produto_id)]);
      for (const id of ids) atualizaAcaoCard(id);
      conferirCarrinho().then((avisos) => {
        if (avisos && avisos.length) toast(avisos.join(' '), false, 7000);
      }).catch(() => {});
      if (opcoes.renovarAtividade) registrarAtividadeCarrinhoServidor();
      else {
        const restante = INTERVALO_ATIVIDADE_CARRINHO_MS
          - (Date.now() - ultimaAtividadeCarrinhoAgendadaEm);
        if (restante > 0) agendarRenovacaoAtividadeCarrinho(restante);
      }
      return;
    }
    let mudou = false;
    for (const itemServidor of itensServidor) {
      // Casa pelo id da opção ou, se a opção foi recriada com o
      // mesmo rótulo (id novo), pelo rótulo — sem duplicar a linha.
      const existente = carrinho.find(
        (i) => i.produto_id === itemServidor.produto_id
          && ((i.variante_id || null) === (itemServidor.variante_id || null)
            || (i.variante_id && itemServidor.variante_id
              && i.variante_rotulo && itemServidor.variante_rotulo
              && i.variante_rotulo === itemServidor.variante_rotulo)));
      if (existente) {
        const maior = Math.min(999, Math.max(
          existente.quantidade, itemServidor.quantidade || 0));
        if (maior !== existente.quantidade) {
          existente.quantidade = maior;
          mudou = true;
        }
        if ((existente.variante_id || null)
            !== (itemServidor.variante_id || null)) {
          existente.variante_id = itemServidor.variante_id || null;
          mudou = true;
        }
        if (itemServidor.variante_rotulo
            && existente.variante_rotulo !== itemServidor.variante_rotulo) {
          existente.variante_rotulo = itemServidor.variante_rotulo;
          mudou = true;
        }
      } else {
        carrinho.push({
          produto_id: itemServidor.produto_id,
          variante_id: itemServidor.variante_id || null,
          variante_rotulo: itemServidor.variante_rotulo || '',
          nome: itemServidor.nome || '',
          preco: Number(itemServidor.preco) || 0,
          quantidade: Math.min(999, itemServidor.quantidade || 1),
        });
        mudou = true;
      }
    }
    if (mudou) {
      salvarCarrinho();
      // Preço/estoque do item restaurado conferem na hora: item
      // que esgotou ou saiu do ar não fica prometido no carrinho.
      conferirCarrinho().then((avisos) => {
        if (avisos && avisos.length) toast(avisos.join(' '), false, 7000);
      }).catch(() => {});
    } else if (opcoes.aoVoltar) {
      // Voltou e nada mudou no espelho: só atividade pura (se a
      // trava venceu) — composição local velha não vai por cima.
      if (opcoes.renovarAtividade) registrarAtividadeCarrinhoServidor();
      else {
        const restante = INTERVALO_ATIVIDADE_CARRINHO_MS
          - (Date.now() - ultimaAtividadeCarrinhoAgendadaEm);
        if (restante > 0) agendarRenovacaoAtividadeCarrinho(restante);
        else registrarAtividadeCarrinhoServidor();
      }
    } else if (carrinho.length) {
      agendarSincronizacaoCarrinhoServidor();
    } else {
      registrarAtividadeCarrinhoServidor();
    }
  } catch (e) {
    if (tokenCliente() !== token) return;
    if (e && e.status === 401) { restaurandoCarrinhoToken = ''; return; }
    if (tentativa < 2) {
      setTimeout(() => restaurarCarrinhoDoServidor(
        token, tentativa + 1, assinaturaInicio, opcoes), 3000 * (tentativa + 1));
      return;
    }
    restaurandoCarrinhoToken = '';
    syncCarrinhoPendente = false;
    syncCarrinhoPendenteAtividade = false;
    if (opcoes.aoVoltar) {
      // Sem conseguir buscar o espelho ao voltar: atividade pura,
      // nunca a composição velha por cima do outro aparelho.
      if (opcoes.renovarAtividade) registrarAtividadeCarrinhoServidor();
    } else if (carrinho.length) agendarSincronizacaoCarrinhoServidor();
    else registrarAtividadeCarrinhoServidor();
  }
}
// Envio imediato com keepalive (sair da conta, fechar a página):
// mudança real ainda não sincronizada vai como composição mesmo com
// a tela fechando; sem mudança real, vai só o sinal de atividade
// puro — fechar a aba velha não manda a composição velha por cima
// do carrinho novo de outro aparelho.
function enviarCarrinhoKeepalive(token) {
  if (!token) return;
  const itensKeepalive = itensCarrinhoParaServidor();
  const corpo = mudancaCarrinhoNaoSincronizada(token)
      && itensKeepalive.length <= LIMITE_ITENS_DIFERENTES_CARRINHO
    ? { itens: itensKeepalive }
    : { itens: [], atividade: true };
  try {
    fetch('/api/carrinho', {
      method: 'PUT', keepalive: true,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(corpo),
    }).catch(() => {});
  } catch { /* página fechando: nada a fazer */ }
}
// Fechar/sair da página com sincronização esperando a esperinha
// (ou o retry): manda na hora com keepalive, para esvaziar o
// carrinho e fechar a aba não deixar carrinho fantasma.
window.addEventListener('pagehide', () => {
  if (!timerSyncCarrinhoServidor && !timerAtividadeCarrinhoServidor
      && !timerRetrySyncCarrinho
      && !syncCarrinhoPendente && !syncCarrinhoPendenteAtividade) return;
  clearTimeout(timerSyncCarrinhoServidor);
  timerSyncCarrinhoServidor = null;
  clearTimeout(timerAtividadeCarrinhoServidor);
  timerAtividadeCarrinhoServidor = null;
  clearTimeout(timerRenovacaoAtividadeCarrinho);
  timerRenovacaoAtividadeCarrinho = null;
  clearTimeout(timerRetrySyncCarrinho);
  timerRetrySyncCarrinho = null;
  enviarCarrinhoKeepalive(tokenCliente());
});

function adicionarAoCarrinho(id) {
  sincronizarCarrinhoOutraAba();
  const p = produtos.find((x) => x.id === id);
  // Produto com variações: não dá para adicionar sem escolher — abre
  // a página do produto para o cliente escolher a opção.
  if (p && (p.variantes || []).length) { abrirDetalhe(id); return; }
  const item = carrinho.find((i) => i.produto_id === id && !i.variante_id);
  // Nunca passa do estoque, nem clicando no cartão repetido da home:
  // o servidor conferiria no pedido, mas o carrinho não pode prometer
  // o que a loja não tem.
  if (p && p.estoque <= 0) { toast('Produto esgotado no momento.'); atualizaAcaoCard(id); return; }
  if (p && item && item.quantidade >= p.estoque) {
    toast(`Você já tem ${item.quantidade} no carrinho e só temos ${p.estoque} em estoque.`);
    atualizaAcaoCard(id);
    return;
  }
  if (item && item.quantidade >= 999) { toast('Quantidade máxima por item: 999.'); return; }
  if (!item && !podeAdicionarItemDiferenteCarrinho()) return;
  if (item) item.quantidade += 1;
  else carrinho.push({
    produto_id: id, variante_id: null, variante_rotulo: '',
    nome: p ? p.nome : '', preco: p ? precoVigente(p) : 0, quantidade: 1,
  });
  salvarCarrinho();
  toast('Produto adicionado ao carrinho.', true, 5000,
    { rotulo: 'Ver carrinho', aoClicar: abrirCarrinho });
  atualizaAcaoCard(id);
}

function alterarQtd(id, delta, varianteId = null) {
  sincronizarCarrinhoOutraAba();
  const item = carrinho.find(
    (i) => i.produto_id === id && (i.variante_id || null) === (varianteId || null));
  if (!item) return;
  // Foco do +/- não se perde no redesenho do carrinho: guarda qual
  // botão estava focado e devolve o foco para o mesmo depois — só
  // quando o foco estava DENTRO do carrinho. Vindo do cartão da
  // grade, quem devolve é o atualizaAcaoCard; procurar o mesmo
  // rótulo aqui mandava o foco para dentro do carrinho fechado.
  const ativoFoco = document.activeElement;
  const focoNoCarrinho = !!(ativoFoco && ativoFoco.closest
    && ativoFoco.closest('#carrinho-itens'));
  const rotuloFoco = focoNoCarrinho
    ? ativoFoco.getAttribute('aria-label') : null;
  if (delta > 0) {
    if (item.quantidade >= 999) { toast('Quantidade máxima por item: 999.'); return; }
    const r = restanteEstoque(id, varianteId);
    if (r && r.restante <= 0) {
      toast(`Só temos ${r.estoque} em estoque.`);
      return;
    }
  }
  const indiceAntes = carrinho.indexOf(item);
  item.quantidade += delta;
  let removido = null;
  if (item.quantidade <= 0) {
    removido = { ...item, quantidade: 1 };
    carrinho = carrinho.filter(
      (i) => !(i.produto_id === id && (i.variante_id || null) === (varianteId || null)));
  }
  salvarCarrinho();
  if (removido) {
    // "−" na quantidade 1 tira o item: toque sem querer não pode
    // custar procurar o produto de novo — o aviso oferece desfazer
    // e o item volta no mesmo lugar do carrinho.
    toast(`"${removido.nome || 'Produto'}" saiu do carrinho.`, false, 8000, {
      rotulo: 'Desfazer',
      aoClicar: () => {
        sincronizarCarrinhoOutraAba();
        const jaVoltou = carrinho.find((i) => i.produto_id === id
          && (i.variante_id || null) === (varianteId || null));
        // Desfazer respeita o estoque de agora: outra aba pode ter
        // posto o item de volta (ou o estoque ter caído) enquanto o
        // aviso estava na tela — voltar por cima prometia o que a
        // loja não tem, igual ao "+" que já trava.
        const r = restanteEstoque(id, varianteId);
        const estoqueConhecido = r ? r.estoque
          : (Number.isFinite(Number(removido.estoque_conhecido))
            ? Number(removido.estoque_conhecido) : null);
        const noCarrinho = jaVoltou ? jaVoltou.quantidade : 0;
        if (estoqueConhecido != null && noCarrinho >= estoqueConhecido) {
          toast(estoqueConhecido <= 0
            ? `"${removido.nome || 'Produto'}" esgotou e não voltou ao carrinho.`
            : `Só temos ${estoqueConhecido} em estoque, então o item não voltou ao carrinho.`);
          return;
        }
        // Item que precisa de opção: sem nenhuma opção com estoque,
        // desfazer não ressuscita item incomprável.
        const opcoesRemovido = removido.opcoes_disponiveis || [];
        if (!varianteId && removido.precisa_opcao && opcoesRemovido.length
            && !opcoesRemovido.some((v) => v.estoque > 0)) {
          toast(`"${removido.nome || 'Produto'}" esgotou e não voltou ao carrinho.`);
          return;
        }
        if (jaVoltou) jaVoltou.quantidade = Math.min(999, jaVoltou.quantidade + 1);
        else if (!podeAdicionarItemDiferenteCarrinho()) return;
        else carrinho.splice(Math.min(indiceAntes, carrinho.length), 0, removido);
        salvarCarrinho();
        if (!varianteId) atualizaAcaoCard(id);
        toast('Item de volta ao carrinho.', true);
      },
    });
  }
  // Sem variação, o cartão da grade também mostra a quantidade.
  if (!varianteId) atualizaAcaoCard(id);
  if (rotuloFoco) {
    const botoes = document.querySelectorAll('#carrinho-itens button[aria-label]');
    const mesmo = [...botoes].find((b) => b.getAttribute('aria-label') === rotuloFoco && !b.disabled);
    if (mesmo) mesmo.focus({ preventScroll: true });
    else if (!document.getElementById('carrinho').hidden) {
      document.getElementById('btn-fechar-carrinho')?.focus({ preventScroll: true });
    }
  }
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

// Dinheiro na tela sempre em CENTAVOS inteiros: somar 61,90+37,80+0,30
// em decimal dá 99,999... e o checkout travava em loop no subtotal de
// exatamente R$ 100,00 (tela cobrava entrega, servidor dava grátis).
function centavosDe(valor) { return Math.round((Number(valor) || 0) * 100); }
function subtotalCarrinhoCentavos() {
  // Item indisponível (fora do ar) fica guardado, mas fora do
  // subtotal e do frete grátis: ele não entra no pedido.
  const pendentes = typeof itensTentativaPendente === 'function'
    ? itensTentativaPendente() : new Map();
  return carrinho.reduce((soma, item) => (item.indisponivel
    && !quantidadePendenteDoItem(item, pendentes) ? soma
    : soma + centavosDe(precoItemCarrinho(item)) * item.quantidade), 0);
}
// Item coberto pela tentativa pendente (resposta perdida): a
// quantidade dele já estava no envio que pode ter virado pedido.
// Esse item não barra o reenvio da mesma chave — inativar o
// produto ou ele ganhar opções depois da resposta perdida não
// pode impedir a pessoa de recuperar a confirmação (o servidor,
// com a mesma chave, devolve o pedido original). Quantidade
// maior que a da tentativa não está coberta: é compra nova.
function itemCobertoPorTentativaPendente(item, pendentes) {
  const qtdPendente = quantidadePendenteDoItem(
    item, pendentes || itensTentativaPendente());
  return qtdPendente > 0 && qtdPendente >= item.quantidade;
}
// Indisponível que de fato barra abrir/confirmar: o da tentativa
// pendente daquele item passa, para reenviar a chave.
function itemCarrinhoIndisponivel() {
  const pendentes = itensTentativaPendente();
  return carrinho.find((item) => item.indisponivel
    && !itemCobertoPorTentativaPendente(item, pendentes)) || null;
}
function removerItemCarrinho(id, varianteId = null) {
  sincronizarCarrinhoOutraAba();
  carrinho = carrinho.filter(
    (i) => !(i.produto_id === id && (i.variante_id || null) === (varianteId || null)));
  salvarCarrinho();
  if (!varianteId) atualizaAcaoCard(id);
  toast('Item removido do carrinho.', true);
}
function subtotalCarrinho() {
  return subtotalCarrinhoCentavos() / 100;
}

function taxaEntrega(subtotal, tipo = 'entrega') {
  if (tipo === 'retirada') return 0;
  if (entregaSempreGratis()) return 0; // taxa R$ 0 ou limite R$ 0
  const limite = limiteFreteGratis();
  return centavosDe(subtotal) >= centavosDe(limite) ? 0 : config.taxa_entrega;
}
function totalComEntrega(subtotal, tipo = 'entrega') {
  return (centavosDe(subtotal) + centavosDe(taxaEntrega(subtotal, tipo))) / 100;
}

// Item que ainda precisa escolher opção entra no subtotal pelo
// menor preço das opções: subtotal/total (e a linha do item) são
// "a partir de", nunca valor fechado. Indisponível fora do total
// não conta para o aviso.
function itemPrecisaOpcaoCarrinho(item) {
  if (!item || item.variante_id) return false;
  if (item.precisa_opcao || (item.opcoes_disponiveis || []).length) return true;
  const p = produtos.find((x) => x.id === item.produto_id);
  return !!(p && (p.variantes || []).length);
}
function carrinhoTemPrecoAPartirDe() {
  const pendentes = itensTentativaPendente();
  return carrinho.some((item) => itemPrecisaOpcaoCarrinho(item)
    && !(item.indisponivel && !itemCobertoPorTentativaPendente(item, pendentes)));
}
// Quantidade comprável agora, para o contador do carrinho:
// indisponível guardado (fora do total), esgotado conhecido e item
// sem opção com todas as opções esgotadas contam zero; quantidade
// acima do estoque conhecido conta só até o estoque. Item da
// tentativa pendente conta inteiro: ele é o reenvio do pedido que
// pode já existir.
function quantidadeCompravelCarrinho(item) {
  if (itemCobertoPorTentativaPendente(item)) return item.quantidade;
  if (item.indisponivel) return 0;
  const p = produtos.find((x) => x.id === item.produto_id);
  if (itemPrecisaOpcaoCarrinho(item)) {
    const opcoes = (p && (p.variantes || []).length)
      ? p.variantes : (item.opcoes_disponiveis || []);
    if (!opcoes.length) return item.quantidade;
    const estoqueOpcoes = opcoes.reduce(
      (s, v) => s + Math.max(0, Number(v.estoque) || 0), 0);
    return Math.min(item.quantidade, estoqueOpcoes);
  }
  if (p) {
    const v = item.variante_id
      ? (p.variantes || []).find((x) => x.id === item.variante_id) : null;
    if (item.variante_id && !v) return 0; // opção removida
    return Math.min(item.quantidade,
      Math.max(0, Number(v ? v.estoque : p.estoque) || 0));
  }
  return item.quantidade;
}
function atualizarCarrinho() {
  const qtd = carrinho.reduce(
    (s, i) => s + quantidadeCompravelCarrinho(i), 0);
  // Contador da vitrine e do detalhe do produto, sempre juntos.
  document.querySelectorAll('.cart-count').forEach((el) => { el.textContent = qtd; });

  const subtotal = subtotalCarrinho();
  const vazio = carrinho.length === 0;
  // Carrinho vazio não mostra entrega nem barra de frete grátis nem
  // botão de finalizar ativo: não há o que entregar nem finalizar.
  const progresso = document.getElementById('frete-progresso');
  if (progresso) progresso.hidden = vazio;
  const btnFinalizar = document.getElementById('btn-finalizar-pedido');
  // Conferindo para abrir o checkout, o botão continua travado
  // mesmo se a configuração recarregar e redesenhar o carrinho.
  if (btnFinalizar) {
    btnFinalizar.disabled = vazio || btnFinalizar.dataset.conferindo === '1';
  }
  const limiteFrete = limiteFreteGratis();
  const subtotalSeguro = Number.isFinite(Number(subtotal)) ? Math.max(0, Number(subtotal)) : 0;
  // Taxa R$ 0,00 (ou limite R$ 0,00): entrega sempre grátis — nada de
  // "Faltam R$ X" nem barra de progresso, só o aviso de frete grátis.
  const sempreGratis = entregaSempreGratis();
  const falta = !sempreGratis && limiteFrete > 0
    ? Math.max(0, centavosDe(limiteFrete) - centavosDe(subtotalSeguro)) / 100 : 0;
  document.getElementById('frete-msg').textContent = falta > 0
    ? `Faltam ${fmt(falta)} para o frete grátis em Muriaé.`
    : 'Você ganhou frete grátis em Muriaé!';
  const progressoFrete = limiteFrete > 0
    ? Math.min(100, Math.max(0, (subtotalSeguro / limiteFrete) * 100))
    : 100;
  document.getElementById('frete-barra').style.width = `${progressoFrete}%`;
  const fundoBarra = document.getElementById('frete-barra-fundo');
  if (fundoBarra) {
    fundoBarra.hidden = sempreGratis;
    fundoBarra.setAttribute('aria-valuenow', String(Math.round(progressoFrete)));
  }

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
      // Item antigo, de antes de o produto ganhar opções: em vez de
      // travar no checkout, o cliente escolhe a opção aqui no carrinho.
      const opcoes = (p && (p.variantes || []).length) ? p.variantes
        : (item.opcoes_disponiveis || []);
      const precisaOpcao = !idVar && opcoes.length > 0;
      const seletorOpcao = precisaOpcao ? `
        <span class="carrinho-opcao">
          <label>Escolha uma opção para continuar:
            <select onchange="selecionarOpcaoCarrinho(${item.produto_id}, this.value)" aria-label="Opção de ${esc(nome)}">
              <option value="">Selecione…</option>
              ${opcoes.map((v) => `<option value="${v.id}" ${v.estoque <= 0 ? 'disabled' : ''}>${esc(v.rotulo)} — ${fmt(precoVarianteVigente(p || item, v))}${v.estoque <= 0 ? ' (esgotado)' : ''}</option>`).join('')}
            </select>
          </label>
        </span>` : '';
      // Indisponível da tentativa pendente continua no total (é o
      // reenvio da chave): só o indisponível comum fica fora.
      const indisponivel = !!item.indisponivel
        && !itemCobertoPorTentativaPendente(item);
      const aPartirDe = !indisponivel && itemPrecisaOpcaoCarrinho(item);
      return `
      <div class="carrinho-item">
        ${p && p.imagem ? `<img src="${esc(p.imagem)}" alt="" loading="lazy" decoding="async" onerror="this.outerHTML='<span class=&quot;carrinho-sem-foto&quot;>Sem foto</span>'">` : '<span class="carrinho-sem-foto">Sem foto</span>'}
        <span class="nome">${esc(nome)}${rotulo}<br><small class="muted">${indisponivel ? 'Indisponível no momento — fora do total. Remova para continuar.' : `${aPartirDe ? 'a partir de ' : ''}${fmt(preco)} cada`}</small>${indisponivel ? `<br><button type="button" class="link-remover-item" onclick="removerItemCarrinho(${item.produto_id}, ${idVar})">Remover</button>` : seletorOpcao}</span>
        <span class="qtd">
          <button type="button" onclick="alterarQtd(${item.produto_id}, -1, ${idVar})" aria-label="Diminuir a quantidade de ${esc(nome)}">−</button>
          <span aria-live="polite" aria-label="Quantidade de ${esc(nome)}">${item.quantidade}</span>
          <button type="button" onclick="alterarQtd(${item.produto_id}, 1, ${idVar})" aria-label="Aumentar a quantidade de ${esc(nome)}" ${noLimite || indisponivel ? 'disabled' : ''}>+</button>
        </span>
        <strong class="carrinho-item-total">${indisponivel ? '—' : `${aPartirDe ? 'a partir de ' : ''}${fmt(preco * item.quantidade)}`}</strong>
      </div>`;
    }).join('');

  // A entrega já aparece com o valor de verdade no carrinho (pedido do
  // Vitin): abaixo do limite mostra a taxa, a partir do limite mostra
  // "Grátis" — mesma regra do checkout. O total já soma a entrega,
  // menos no carrinho vazio, que continua R$ 0,00.
  const entrega = taxaEntrega(subtotal);
  const prefixoAPartirDe = carrinhoTemPrecoAPartirDe() ? 'a partir de ' : '';
  document.getElementById('carrinho-subtotal').textContent =
    `${prefixoAPartirDe}${fmt(subtotal)}`;
  const elFrete = document.getElementById('carrinho-frete');
  elFrete.textContent = vazio ? '—' : (entrega === 0 ? 'Grátis' : fmt(entrega));
  elFrete.classList.toggle('frete-gratis', !vazio && entrega === 0);
  document.getElementById('carrinho-total').textContent =
    `${vazio ? '' : prefixoAPartirDe}${fmt(vazio ? 0 : totalComEntrega(subtotal))}`;
}


// O carrinho fica salvo no navegador e não some ao recarregar a
// página. Ao voltar (e ao abrir o carrinho), confere preço, estoque
// e disponibilidade atuais de cada item: o que saiu do ar é retirado,
// quantidade acima do estoque é ajustada e preço novo entra valendo —
// sempre avisando o cliente do que mudou.
// Escolher a opção de um item antigo direto no carrinho. Se a mesma
// opção já estiver no carrinho, as quantidades somam numa linha só.
function selecionarOpcaoCarrinho(produtoId, varianteId) {
  sincronizarCarrinhoOutraAba();
  const vid = Number(varianteId);
  if (!Number.isInteger(vid) || vid < 1) return;
  const item = carrinho.find((i) => i.produto_id === produtoId && !i.variante_id);
  if (!item) return;
  const p = produtos.find((x) => x.id === produtoId);
  const opcoes = (p && (p.variantes || []).length) ? p.variantes : (item.opcoes_disponiveis || []);
  const v = opcoes.find((x) => x.id === vid);
  if (!v || v.estoque <= 0) { toast('Essa opção está esgotada. Escolha outra.'); atualizarCarrinho(); return; }
  const existente = carrinho.find((i) => i.produto_id === produtoId && i.variante_id === vid);
  const quantidadeAntes = item.quantidade + (existente ? existente.quantidade : 0);
  if (existente) {
    existente.quantidade = Math.min(v.estoque, 999, existente.quantidade + item.quantidade);
    existente.estoque_conhecido = v.estoque;
    carrinho = carrinho.filter((i) => i !== item);
  } else {
    item.variante_id = vid;
    item.variante_rotulo = v.rotulo;
    item.preco = precoVarianteVigente(p || item, v);
    item.quantidade = Math.min(v.estoque, 999, item.quantidade);
    item.estoque_conhecido = v.estoque;
    delete item.opcoes_disponiveis;
    delete item.precisa_opcao;
  }
  const quantidadeDepois = existente ? existente.quantidade : item.quantidade;
  salvarCarrinho();
  // Cortou pelo estoque da opção: avisa na hora, em vez de só
  // "Opção escolhida!" com a quantidade menor em silêncio.
  if (quantidadeDepois < quantidadeAntes) {
    toast(quantidadeDepois >= 999
      ? `Opção escolhida! O máximo por item é 999, então a quantidade ficou em ${quantidadeDepois}.`
      : `Opção escolhida! Só temos ${v.estoque} dessa opção em estoque, `
        + `então a quantidade ficou em ${quantidadeDepois}.`, true, 6000);
  } else {
    toast('Opção escolhida!', true);
  }
  conferirCarrinho(true);
}

// Ainda falta escolher opção em algum item? (conferido ou já
// conhecido). Item da tentativa pendente não barra: ele foi
// enviado sem opção (o produto ganhou opções depois da resposta
// perdida) e escolher opção agora mudaria a assinatura — chave
// nova, pedido duplicado. O reenvio é com a mesma chave.
function itemCarrinhoSemOpcao() {
  const pendentes = itensTentativaPendente();
  return carrinho.find((item) => {
    if (item.variante_id) return false;
    if (itemCobertoPorTentativaPendente(item, pendentes)) return false;
    if (item.precisa_opcao) return true;
    const p = produtos.find((x) => x.id === item.produto_id);
    return !!(p && (p.variantes || []).length);
  }) || null;
}

// Conferência do carrinho em LOTE (uma requisição para todos os
// produtos, igual ao protótipo), com a promessa compartilhada entre
// quem pede ao mesmo tempo (abrir o carrinho, abrir o checkout e
// confirmar não disparam conferências separadas nem leem resultado
// vazio de uma conferência ainda andando) e reaproveitada por
// alguns segundos quando o carrinho não mudou — abrir e logo
// finalizar não repete a mesma consulta. Passado esse tempinho, ou
// mudando qualquer item/quantidade, confere de novo no servidor.
let conferenciaCarrinhoEmAndamento = null; // { promessa, avisado }
let ultimaConferenciaCarrinho = null; // { assinatura, quando }
const REAPROVEITAR_CONFERENCIA_MS = 10000;
function assinaturaConferenciaCarrinho() {
  return JSON.stringify(carrinho.map((i) => [
    i.produto_id, i.variante_id || null, i.quantidade, !!i.precisa_opcao,
  ]));
}
async function conferirCarrinho(avisar = true) {
  sincronizarCarrinhoOutraAba();
  if (!carrinho.length) return [];
  if (!conferenciaCarrinhoEmAndamento && ultimaConferenciaCarrinho
    && ultimaConferenciaCarrinho.assinatura === assinaturaConferenciaCarrinho()
    && Date.now() - ultimaConferenciaCarrinho.quando < REAPROVEITAR_CONFERENCIA_MS) {
    return []; // conferido agora há pouco, carrinho igual: vale o que já foi aplicado/avisado
  }
  if (!conferenciaCarrinhoEmAndamento) {
    const andamento = { promessa: null, avisado: false };
    andamento.promessa = executarConferenciaCarrinho()
      .finally(() => {
        if (conferenciaCarrinhoEmAndamento === andamento) {
          conferenciaCarrinhoEmAndamento = null;
        }
      });
    conferenciaCarrinhoEmAndamento = andamento;
  }
  const andamento = conferenciaCarrinhoEmAndamento;
  const avisos = await andamento.promessa;
  // Quem pediu aviso mostra uma vez só, mesmo com vários esperando a
  // mesma conferência; quem chamou com avisar=false (abrir checkout,
  // confirmar) recebe os avisos para tratar do seu jeito, e a marca
  // jaAvisado diz se o aviso genérico já apareceu na tela.
  if (avisar && avisos.length && !andamento.avisado) {
    andamento.avisado = true;
    toast(avisos.length === 1 ? avisos[0]
      : `Seu carrinho foi atualizado: ${avisos.join(' ')}`);
  }
  avisos.jaAvisado = andamento.avisado;
  return avisos;
}
async function executarConferenciaCarrinho() {
  const conhecidoAoConferir = carrinhoConhecido;
  try {
    const ids = [...new Set(carrinho.map((i) => i.produto_id))];
    const atuais = new Map();
    // Lote de até 100 produtos por requisição: carrinho grande vira
    // poucas chamadas, nunca uma por produto. Só produto que o lote
    // confirma não existir/estar fora do ar é "saiu do ar"; falha de
    // rede/servidor é passageira: o item FICA no carrinho e o
    // servidor confere de novo na hora de fechar o pedido.
    for (let inicio = 0; inicio < ids.length; inicio += 100) {
      const lote = ids.slice(inicio, inicio + 100);
      try {
        const resposta = await api('/api/produtos/lote', {
          metodo: 'POST', corpo: { ids: lote },
        });
        const encontrados = new Map(
          (resposta && Array.isArray(resposta.produtos) ? resposta.produtos : [])
            .map((p) => [p.id, p]));
        for (const id of lote) {
          const produto = encontrados.get(id) || null;
          atuais.set(id, { produto, saiuDoAr: !produto });
        }
      } catch (e) {
        for (const id of lote) atuais.set(id, { produto: null, saiuDoAr: false });
      }
    }
    const avisos = [];
    const novoCarrinho = [];
    let teveFalhaPassageira = false;
    let marcaIndisponivelMudou = false;
    const pendentes = itensTentativaPendente();
    for (const item of carrinho) {
      const qtdPendente = quantidadePendenteDoItem(item, pendentes);
      const resultado = atuais.get(item.produto_id) || {};
      const p = resultado.produto;
      const nome = (p && p.nome) || item.nome || 'Um produto';
      if (p && p.ativo === 0) {
        // Inativo fica no carrinho como indisponível (espelho
        // preservado): se reativar, reaparece; checkout bloqueia
        // pelo servidor enquanto estiver fora do ar.
        if (!item.indisponivel) {
          item.indisponivel = true;
          marcaIndisponivelMudou = true;
          if (!qtdPendente) {
            avisos.push(`"${nome}" está fora do ar no momento e ficou guardado no carrinho.`);
          }
        }
        novoCarrinho.push(item);
        continue;
      }
      if (!p) {
        if (resultado.saiuDoAr && !qtdPendente) {
          avisos.push(`"${nome}" não está mais disponível e saiu do carrinho.`);
          continue;
        }
        if (resultado.saiuDoAr && qtdPendente) {
          novoCarrinho.push(item); // tentativa pendente: reenvia a chave antes
          continue;
        }
        teveFalhaPassageira = true;
        // Falha passageira mantém como está — inclusive a marca de
        // indisponível: apagar a marca aqui fazia o item voltar a
        // somar no total exibido até a rede voltar, como se tivesse
        // reativado. Só produto conferido e ativo tira a marca.
        novoCarrinho.push(item);
        continue;
      }
      if (item.indisponivel) {
        delete item.indisponivel; // reativou: volta a somar e a fechar
        marcaIndisponivelMudou = true;
      }
      // O produto conferido substitui o da lista carregada na página
      // (ou entra no cache, se estava fora da grade): preço, opções
      // e teto de estoque passam a ser os atuais em toda a tela,
      // inclusive para o item antigo que ainda precisa de opção.
      const idxCache = produtos.findIndex((x) => x.id === p.id);
      if (idxCache >= 0) produtos[idxCache] = p;
      else produtos.push(p);
      let v = item.variante_id
        ? (p.variantes || []).find((x) => x.id === item.variante_id) : null;
      if (!v && item.variante_rotulo) {
        // Mesma chave do servidor (só letras/números): "15kg"
        // recriada como "15 kg" remapeia aqui igual ao espelho.
        const chave = normalizarBusca(item.variante_rotulo)
          .replace(/[^\p{L}\p{N}]+/gu, '');
        v = (p.variantes || []).find((x) => normalizarBusca(x.rotulo)
          .replace(/[^\p{L}\p{N}]+/gu, '') === chave) || null;
        if (v) item.variante_id = v.id; // opção recriada: remapeia
      }
      // Opção escolhida que sumiu sai avisando — inclusive quando
      // removeram TODAS as opções: item de "15kg" não vira produto
      // base em silêncio (tentativa pendente fica, para reenviar).
      if ((item.variante_id || item.variante_rotulo) && !v) {
        if (qtdPendente) { novoCarrinho.push(item); continue; }
        avisos.push(`A opção escolhida de "${nome}" não existe mais e saiu do carrinho.`);
        continue;
      }
      if (!v) { item.variante_id = null; item.variante_rotulo = ''; }
      // Item antigo sem opção, de produto que ganhou opções depois:
      // fica no carrinho com seletor de opção (ver atualizarCarrinho),
      // em vez de só falhar no checkout sem caminho de correção.
      if (!item.variante_id && (p.variantes || []).length && qtdPendente) {
        novoCarrinho.push(item); continue;
      }
      if (!item.variante_id && (p.variantes || []).length) {
        const jaSabia = !!item.precisa_opcao;
        item.precisa_opcao = true;
        item.opcoes_disponiveis = p.variantes.map((x) => ({
          id: x.id, rotulo: x.rotulo, preco: x.preco, estoque: x.estoque,
          preco_promocional: x.preco_promocional ?? null,
          promo_inicio: x.promo_inicio ?? null, promo_fim: x.promo_fim ?? null,
          em_promocao: x.em_promocao ?? null,
        }));
        item.nome = p.nome;
        if (!jaSabia) {
          avisos.push(`"${nome}" agora tem opções: escolha uma no carrinho para continuar.`);
        }
        novoCarrinho.push(item);
        continue;
      }
      delete item.precisa_opcao;
      delete item.opcoes_disponiveis;
      const estoque = v ? v.estoque : p.estoque;
      if (estoque <= 0 && !qtdPendente) {
        avisos.push(`"${nome}" esgotou e saiu do carrinho.`);
        continue;
      }
      if (item.quantidade > 999) {
        avisos.push(`O máximo de "${nome}" por item é 999; ajustei a quantidade.`);
        item.quantidade = 999;
      }
      if (item.quantidade > estoque) {
        // Nunca abaixo da quantidade da tentativa pendente: ela pode
        // ser o pedido já criado que baixou esse estoque.
        const alvo = Math.max(estoque, Math.min(item.quantidade, qtdPendente));
        if (alvo < item.quantidade) {
          avisos.push(`Só temos ${estoque} de "${nome}" em estoque; ajustei a quantidade.`);
          item.quantidade = alvo;
        }
      }
      item.estoque_conhecido = estoque;
      const precoAtual = precoVarianteVigente(p, v);
      if (Math.abs(precoAtual - (Number(item.preco) || 0)) > 0.004) {
        if (!qtdPendente) {
          avisos.push(`O preço de "${nome}" mudou para ${fmt(precoAtual)}.`);
        }
        item.preco = precoAtual;
      }
      item.nome = p.nome;
      if (v) {
        // Opção renomeada na loja não troca o item em silêncio:
        // avisa a troca de nome para o cliente conferir.
        if (item.variante_rotulo && !qtdPendente
            && normalizarBusca(item.variante_rotulo).replace(/[^\p{L}\p{N}]+/gu, '')
              !== normalizarBusca(v.rotulo).replace(/[^\p{L}\p{N}]+/gu, '')) {
          avisos.push(`"${nome}": a opção mudou de nome na loja, de "${item.variante_rotulo}" para "${v.rotulo}". Confira o item no carrinho antes de confirmar.`);
        }
        item.variante_rotulo = v.rotulo;
      }
      novoCarrinho.push(item);
    }
    // Outra aba mexeu no carrinho durante a conferência: o dela vale,
    // esta conferência velha não salva por cima apagando item novo.
    if (carrinhoConhecido !== conhecidoAoConferir || sincronizarCarrinhoOutraAba()) return [];
    const mudou = avisos.length > 0 || marcaIndisponivelMudou
      || novoCarrinho.length !== carrinho.length;
    carrinho = novoCarrinho;
    if (mudou) salvarCarrinho();
    else atualizarCarrinho();
    // Checkout já aberto: o resumo acompanha a conferência assim que
    // ela termina, em vez de ficar com itens/total de antes.
    const checkoutAberto = document.getElementById('checkout-backdrop');
    if (checkoutAberto && !checkoutAberto.hidden) {
      atualizarResumoCheckout(tipoEntregaCheckout());
    }
    // Falha passageira não entra no reaproveitamento: a próxima
    // abertura tenta conferir de novo. E quem chamou fica sabendo
    // (falhaPassageira): confirmar pedido sem ter conferido preço/
    // estoque não pode passar em silêncio.
    ultimaConferenciaCarrinho = teveFalhaPassageira ? null : {
      assinatura: assinaturaConferenciaCarrinho(),
      quando: Date.now(),
    };
    avisos.falhaPassageira = teveFalhaPassageira;
    return avisos;
  } catch (e) {
    // Sem rede, mantém o carrinho como está e avisa quem chamou.
    console.error(e);
    const avisos = [];
    avisos.falhaPassageira = true;
    return avisos;
  }
}

// Foco dos painéis (carrinho, checkout, confirmação): ao abrir, o
// foco entra no painel; Tab fica preso dentro dele; ao fechar, o
// foco volta para onde estava. O checkout continua fechando só pelo
// botão Fechar (regra do dono) — Esc e clique fora não fecham.
let elementoFocoAnterior = null;
function guardarFocoAnterior() {
  if (document.activeElement && document.activeElement !== document.body) {
    elementoFocoAnterior = document.activeElement;
  }
}
function restaurarFocoAnterior() {
  if (elementoFocoAnterior && elementoFocoAnterior.isConnected
      && elementoFocoAnterior.offsetParent !== null) {
    elementoFocoAnterior.focus({ preventScroll: true });
  }
  elementoFocoAnterior = null;
}
function focaveisDoPainel(painel) {
  return [...painel.querySelectorAll(
    'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), '
    + 'select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
    .filter((el) => el.offsetParent !== null || el === document.activeElement);
}
function focarPainel(painel, seletorPreferido) {
  if (!painel) return;
  const alvo = (seletorPreferido && painel.querySelector(seletorPreferido))
    || focaveisDoPainel(painel)[0];
  if (alvo) alvo.focus({ preventScroll: true });
}
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Tab') return;
  const painel = !document.getElementById('confirmacao-backdrop').hidden
    ? document.querySelector('.modal-confirmacao')
    : !document.getElementById('checkout-backdrop').hidden
      ? document.querySelector('.modal-checkout')
      : !document.getElementById('carrinho').hidden
        ? document.getElementById('carrinho')
        : null;
  if (!painel) return;
  const focaveis = focaveisDoPainel(painel);
  if (!focaveis.length) { e.preventDefault(); return; }
  const primeiro = focaveis[0];
  const ultimo = focaveis[focaveis.length - 1];
  if (!painel.contains(document.activeElement)) {
    e.preventDefault();
    (e.shiftKey ? ultimo : primeiro).focus();
  } else if (e.shiftKey && document.activeElement === primeiro) {
    e.preventDefault();
    ultimo.focus();
  } else if (!e.shiftKey && document.activeElement === ultimo) {
    e.preventDefault();
    primeiro.focus();
  }
});

function abrirCarrinho() {
  sincronizarCarrinhoOutraAba();
  fecharMenu();
  atualizarCarrinho();
  conferirCarrinho();
  guardarFocoAnterior();
  document.getElementById('carrinho').hidden = false;
  document.getElementById('drawer-backdrop').hidden = false;
  focarPainel(document.getElementById('carrinho'), '#btn-fechar-carrinho');
}
function fecharCarrinho() {
  const estavaAberto = !document.getElementById('carrinho').hidden;
  document.getElementById('carrinho').hidden = true;
  document.getElementById('drawer-backdrop').hidden = true;
  if (estavaAberto) restaurarFocoAnterior();
}

// ---------------------------------------------------------------------------
// Checkout
// ---------------------------------------------------------------------------
// Quem foi entrar/criar conta a partir do checkout volta para ele
// depois do login, com tudo o que já tinha digitado no lugar.
let checkoutAguardandoLogin = false;
let checkoutAguardandoLoginDesde = 0;
// O "entrar pelo checkout" vale só para aquela ida à conta: desiste
// quem volta para a loja (mostrarLoja limpa) e expira sozinho depois
// de alguns minutos — entrar bem depois, pela conta, abre a conta,
// não joga a pessoa de volta num checkout esquecido.
const VALIDADE_ENTRAR_DO_CHECKOUT_MS = 10 * 60 * 1000;
function irEntrarDoCheckout() {
  if (checkoutTravado) return; // conferindo/enviando: não sai no meio
  checkoutAguardandoLogin = true;
  checkoutAguardandoLoginDesde = Date.now();
  fecharCheckout();
  abrirConta();
}
function voltarAoCheckoutAposLogin() {
  if (!checkoutAguardandoLogin) return false;
  const dentroDoPrazo = Date.now() - checkoutAguardandoLoginDesde
    <= VALIDADE_ENTRAR_DO_CHECKOUT_MS;
  checkoutAguardandoLogin = false;
  checkoutAguardandoLoginDesde = 0;
  if (!dentroDoPrazo) return false;
  mostrarLoja({ registrar: true });
  abrirCheckout();
  return true;
}

// Endereço de entrega x endereço do perfil: guardamos qual endereço
// do perfil foi aplicado no checkout. Ao voltar ao checkout depois de
// alterar o endereço em Minha conta, o que veio do perfil (sem edição
// manual) é atualizado sozinho; o que a pessoa digitou por conta
// própria nunca é sobrescrito em silêncio — aparece um aviso com
// botão para usar o endereço atualizado do perfil ou manter o digitado.
let enderecoPerfilAplicado = null; // último endereço do perfil posto no checkout
let enderecoPerfilPendente = null; // endereço novo do perfil aguardando escolha
let enderecoPerfilRecusado = null; // endereço do perfil que a pessoa já recusou
let nomePerfilAplicado = '';
let telefonePerfilAplicado = '';

function enderecoDoPerfil(c) {
  const semNumero = /^s\/?n$/i.test(String(c.numero || '').trim());
  return {
    endereco: String(c.endereco || '').trim(),
    numero: semNumero ? '' : String(c.numero || '').trim(),
    semNumero,
    bairro: String(c.bairro || '').trim(),
    cep: c.cep ? formatarCepCliente(c.cep) : '',
    complemento: String(c.complemento || '').trim(),
    referencia: String(c.ponto_referencia || c.referencia || '').trim(),
  };
}
function enderecoCheckoutAtual() {
  return {
    endereco: document.getElementById('ck-endereco').value.trim(),
    numero: semNumeroMarcado('ck') ? '' : document.getElementById('ck-numero').value.trim(),
    semNumero: semNumeroMarcado('ck'),
    bairro: document.getElementById('ck-bairro').value.trim(),
    cep: document.getElementById('ck-cep').value.trim(),
    complemento: document.getElementById('ck-complemento')?.value.trim() || '',
    referencia: document.getElementById('ck-referencia')?.value.trim() || '',
  };
}
function enderecosIguais(a, b) {
  if (!a || !b) return false;
  return a.endereco === b.endereco && a.numero === b.numero
    && !!a.semNumero === !!b.semNumero && a.bairro === b.bairro
    && cepDigitosCliente(a.cep) === cepDigitosCliente(b.cep)
    && String(a.complemento || '') === String(b.complemento || '')
    && String(a.referencia || '') === String(b.referencia || '');
}
function enderecoVazio(e) {
  return !e.endereco && !e.numero && !e.semNumero && !e.bairro && !cepDigitosCliente(e.cep)
    && !e.complemento && !e.referencia;
}
function aplicarEnderecoPerfil(end) {
  cancelarBuscaCep('ck');
  cepUltimaBusca.ck = cepDigitosCliente(end.cep);
  cepBuscaBemSucedida.ck = cepUltimaBusca.ck.length === 8;
  document.getElementById('ck-endereco').value = end.endereco;
  document.getElementById('ck-sem-numero').checked = !!end.semNumero;
  document.getElementById('ck-numero').value = end.semNumero ? '' : end.numero;
  alternarSemNumero('ck');
  document.getElementById('ck-bairro').value = end.bairro;
  document.getElementById('ck-cep').value = end.cep;
  const ckComplemento = document.getElementById('ck-complemento');
  if (ckComplemento) ckComplemento.value = end.complemento || '';
  const ckReferencia = document.getElementById('ck-referencia');
  if (ckReferencia) ckReferencia.value = end.referencia || '';
  // Cidade do checkout é sempre Muriaé (entrega só aqui): aplicar
  // o perfil limpa cidade/status velhos de um CEP de outra cidade.
  const ckCidade = document.getElementById('ck-cidade');
  if (ckCidade) ckCidade.value = 'Muriaé';
  mostrarStatusCep('ck', '', false);
  enderecoPerfilAplicado = { ...end };
  enderecoPerfilPendente = null;
  const aviso = document.getElementById('ck-aviso-endereco');
  if (aviso) aviso.hidden = true;
  atualizarContadoresCheckout();
}
function usarEnderecoPerfilAtualizado() {
  if (enderecoPerfilPendente) aplicarEnderecoPerfil(enderecoPerfilPendente);
  toast('Endereço de entrega atualizado com o do seu perfil.', true);
}
function manterEnderecoDigitado() {
  enderecoPerfilRecusado = enderecoPerfilPendente ? { ...enderecoPerfilPendente } : null;
  enderecoPerfilPendente = null;
  const aviso = document.getElementById('ck-aviso-endereco');
  if (aviso) aviso.hidden = true;
}

// Contador dos campos com limite de tamanho (checkout e Minha
// conta): sem ele, o maxlength cortava o texto colado em silêncio
// (observação de 500 letras parava de aceitar sem dizer por quê;
// nome/e-mail/endereço da conta idem). Cada campo mostra
// "usado/limite" e, no limite, avisa que não cabe mais.
function atualizarContadoresCampos(seletor) {
  document.querySelectorAll(seletor).forEach((campo) => {
    const contador = document.getElementById(`contador-${campo.id}`);
    if (!contador) return;
    const limite = Number(campo.getAttribute('maxlength'));
    const usados = campo.value.length;
    contador.textContent = usados >= limite
      ? `${usados}/${limite} — limite atingido`
      : `${usados}/${limite}`;
    contador.classList.toggle('no-limite', usados >= limite);
  });
}
function atualizarContadoresCheckout() {
  atualizarContadoresCampos('#checkout-backdrop [maxlength]');
}
// Na conta ficam fora: CEP (maxlength 24 é folga para colar, o
// valor formatado tem 9 — "9/24" confundia), busca de Meus pedidos
// (campo de busca, não de cadastro) e senha atual/login (teto de
// 1024, contador só expunha o tamanho da senha). Senha nova e
// confirmação (256) têm contador igual aos outros campos.
const CAMPOS_CONTA_SEM_CONTADOR = new Set([
  'reg-cep', 'perfil-cep', 'busca-meus-pedidos',
  'login-senha', 'perfil-email-senha', 'perfil-senha-atual',
]);
function atualizarContadoresConta() {
  atualizarContadoresCampos('#view-conta [maxlength]');
}
function iniciarContadoresCampos(seletor, semContador, atualizar) {
  document.querySelectorAll(seletor).forEach((campo) => {
    if (!campo.id || (semContador && semContador.has(campo.id))
        || document.getElementById(`contador-${campo.id}`)) return;
    const contador = document.createElement('small');
    contador.id = `contador-${campo.id}`;
    contador.className = 'contador-campo';
    // Campo de senha mora dentro do envoltório do olho: o contador
    // entra depois do envoltório, não entre o campo e o olho.
    const referencia = campo.closest('.campo-senha') || campo;
    referencia.insertAdjacentElement('afterend', contador);
    campo.addEventListener('input', atualizar);
  });
  atualizar();
}
function iniciarContadoresCheckout() {
  iniciarContadoresCampos('#checkout-backdrop [maxlength]', null,
    atualizarContadoresCheckout);
}
function iniciarContadoresConta() {
  iniciarContadoresCampos('#view-conta [maxlength]',
    CAMPOS_CONTA_SEM_CONTADOR, atualizarContadoresConta);
}

// Rascunho do checkout na sessão do navegador, para convidado E
// para cliente logado: atualizar a página (F5) no meio da compra
// não apaga nome, telefone, endereço, observações, pagamento,
// troco e entrega/retirada já escolhidos — antes o logado perdia
// observação/pagamento/troco/retirada no F5 (o perfil só repõe
// nome/telefone/endereço). É sessionStorage (some ao fechar a
// aba), válido por 24h e preso à conta que digitou (conta_id;
// convidado é null): outra conta neste aparelho nunca restaura o
// rascunho alheio. Pedido fechado limpa o rascunho e sair/trocar
// de conta também (limparDadosClienteDOM); sessão expirada com o
// checkout aberto preserva, para a mesma conta voltar e continuar.
const CHAVE_RASCUNHO_CHECKOUT = 'rascunho_checkout_convidado';
const CAMPOS_RASCUNHO_CHECKOUT = [
  'ck-nome', 'ck-telefone', 'ck-cep', 'ck-endereco', 'ck-numero',
  'ck-bairro', 'ck-complemento', 'ck-referencia', 'ck-observacoes',
  'ck-pagamento', 'ck-troco',
];
// Para qual conta o rascunho já foi restaurado nesta página
// ('convidado' ou o id): entrar de novo na mesma conta depois da
// sessão expirar restaura de novo; abrir o checkout repetido na
// mesma conta não sobrescreve o que está na tela.
let rascunhoCheckoutRestauradoPara = null;
function salvarRascunhoCheckoutConvidado() {
  try {
    const dados = { quando: Date.now(), conta_id: idContaClienteAtual() };
    for (const id of CAMPOS_RASCUNHO_CHECKOUT) {
      const campo = document.getElementById(id);
      if (campo) dados[id] = campo.value;
    }
    const seletor = seletorPaisDoCampo('ck-telefone');
    dados.pais_telefone = seletor ? seletor.value : '55';
    dados.sem_numero = semNumeroMarcado('ck');
    const tipo = document.querySelector('input[name="tipo_entrega"]:checked');
    dados.tipo_entrega = tipo ? tipo.value : 'entrega';
    sessionStorage.setItem(CHAVE_RASCUNHO_CHECKOUT, JSON.stringify(dados));
  } catch (e) { /* sem sessionStorage: vale o que está na tela */ }
}
function limparRascunhoCheckoutConvidado() {
  rascunhoCheckoutRestauradoPara = null;
  try { sessionStorage.removeItem(CHAVE_RASCUNHO_CHECKOUT); } catch (e) { /* segue */ }
}
function restaurarRascunhoCheckoutConvidado() {
  const contaAtual = idContaClienteAtual();
  const chaveConta = contaAtual == null ? 'convidado' : String(contaAtual);
  if (rascunhoCheckoutRestauradoPara === chaveConta) return;
  let dados = null;
  try { dados = JSON.parse(sessionStorage.getItem(CHAVE_RASCUNHO_CHECKOUT) || 'null'); }
  catch (e) { dados = null; }
  if (!dados || typeof dados !== 'object' || Array.isArray(dados)
      || !Number.isFinite(Number(dados.quando))
      || Date.now() - Number(dados.quando) > 24 * 60 * 60 * 1000) {
    if (dados) limparRascunhoCheckoutConvidado();
    rascunhoCheckoutRestauradoPara = chaveConta;
    return;
  }
  // Rascunho de outra conta não volta: logado em outra conta, ele é
  // apagado; como convidado (sessão expirou), ele espera a mesma
  // conta entrar de novo, sem preencher nada agora.
  const contaRascunho = dados.conta_id == null ? null : dados.conta_id;
  // Rascunho de convidado é adotado pela conta que acabou de entrar
  // pelo checkout (mesma pessoa, mesma compra) e passa a ser dela.
  const adotarDeConvidado = contaRascunho == null && contaAtual != null;
  if (contaRascunho !== contaAtual && !adotarDeConvidado) {
    if (contaAtual != null) limparRascunhoCheckoutConvidado();
    rascunhoCheckoutRestauradoPara = chaveConta;
    return;
  }
  rascunhoCheckoutRestauradoPara = chaveConta;
  for (const id of CAMPOS_RASCUNHO_CHECKOUT) {
    const campo = document.getElementById(id);
    if (!campo || typeof dados[id] !== 'string' || !dados[id]) continue;
    if (id === 'ck-pagamento') {
      // Pagamento só volta se ainda estiver habilitado na loja.
      if (!campo.value
          && [...campo.options].some((o) => o.value === dados[id])) {
        campo.value = dados[id];
      }
    } else if (!campo.value) {
      campo.value = dados[id].slice(0, 1000);
    }
  }
  const seletor = seletorPaisDoCampo('ck-telefone');
  if (seletor && typeof dados.pais_telefone === 'string'
      && [...seletor.options].some((o) => o.value === dados.pais_telefone)
      && document.getElementById('ck-telefone').value) {
    seletor.value = dados.pais_telefone;
  }
  const semNumero = document.getElementById('ck-sem-numero');
  if (semNumero && dados.sem_numero === true && !semNumero.checked) {
    semNumero.checked = true;
    alternarSemNumero('ck');
  }
  if (dados.tipo_entrega === 'retirada' || dados.tipo_entrega === 'entrega') {
    const radio = document.querySelector(
      `input[name="tipo_entrega"][value="${dados.tipo_entrega}"]`);
    if (radio) radio.checked = true;
  }
  // CEP restaurado já conta como buscado: reabrir não dispara busca
  // nova por cima do endereço que a pessoa já tinha conferido.
  cepUltimaBusca.ck = cepDigitosCliente(document.getElementById('ck-cep').value);
  cepBuscaBemSucedida.ck = cepUltimaBusca.ck.length === 8;
  atualizarCampoTroco();
  atualizarContadoresCheckout();
  if (adotarDeConvidado) salvarRascunhoCheckoutConvidado();
}
function iniciarRascunhoCheckoutConvidado() {
  const modal = document.querySelector('.modal-checkout');
  if (!modal) return;
  modal.addEventListener('input', salvarRascunhoCheckoutConvidado);
  modal.addEventListener('change', salvarRascunhoCheckoutConvidado);
  // F5/fechar a aba com o checkout aberto captura também o que foi
  // preenchido sem digitação (perfil, CEP). Checkout fechado não
  // salva por cima do rascunho guardado.
  window.addEventListener('pagehide', () => {
    const backdrop = document.getElementById('checkout-backdrop');
    if (backdrop && !backdrop.hidden) salvarRascunhoCheckoutConvidado();
  });
}

// Validação do nome/endereço do pedido igual à do servidor (a tela
// avisa no campo certo; o servidor confere de novo): nome com pelo
// menos duas letras e nada de "null"/"12345", rua e bairro de
// verdade, número maior que zero sem símbolo solto.
function nomePedidoValidoCliente(valor) {
  const t = String(valor || '').replace(/\s+/g, ' ').trim();
  if (/^(null|undefined)$/i.test(t)) return false;
  return ((t.match(/\p{L}/gu) || []).length) >= 2;
}
function ruaPedidoValidaCliente(valor) {
  const t = String(valor || '').replace(/\s+/g, ' ').trim();
  if (/^(null|undefined)$/i.test(t)) return false;
  return t.length >= 3 && ((t.match(/\p{L}/gu) || []).length) >= 2;
}
function bairroPedidoValidoCliente(valor) {
  const t = String(valor || '').replace(/\s+/g, ' ').trim();
  if (/^(null|undefined)$/i.test(t)) return false;
  return t.length >= 2 && ((t.match(/\p{L}/gu) || []).length) >= 2;
}
function numeroPedidoValidoCliente(valor) {
  // Igual ao servidor: começa maior que zero (sem zero à esquerda,
  // "0123" não é número de casa) e termina em dígito ou letra
  // ("1 - - -" com separador sobrando não passa).
  const t = String(valor || '').replace(/\s+/g, ' ').trim();
  return /^[1-9]$/.test(t)
    || /^[1-9][0-9A-Za-zÀ-ÿ ./-]*[0-9A-Za-zÀ-ÿ]$/.test(t);
}

// Composição do pedido exibida no checkout: itens, opções,
// quantidades e preços. Se qualquer coisa mudar com o checkout
// aberto (outra aba, preço, estoque), a pessoa reconfirma vendo a
// lista nova — mesmo quando o total por acaso fica igual.
let composicaoExibidaCheckout = '';
let totalExibidoCheckoutCentavos = null;
function composicaoCarrinho() {
  return JSON.stringify(carrinho.map((i) => [
    i.produto_id, i.variante_id || null, i.quantidade, centavosDe(precoItemCarrinho(i)),
  ]));
}
function atualizarResumoCheckout(tipo) {
  const subtotal = subtotalCarrinho();
  const frete = taxaEntrega(subtotal, tipo);
  const elItens = document.getElementById('ck-itens');
  if (elItens) {
    elItens.innerHTML = carrinho.map((item) => {
      const p = produtos.find((x) => x.id === item.produto_id);
      const nome = p ? p.nome : (item.nome || 'Produto');
      const rotulo = item.variante_rotulo ? ` — ${esc(item.variante_rotulo)}` : '';
      const indisponivelFora = item.indisponivel
        && !itemCobertoPorTentativaPendente(item);
      const aPartirDe = !indisponivelFora && itemPrecisaOpcaoCarrinho(item);
      return `<div class="linha"><span>${item.quantidade}x ${esc(nome)}${rotulo}${indisponivelFora ? ' (indisponível — fora do total)' : aPartirDe ? ' (opção a escolher)' : ''}</span>`
        + `<strong>${indisponivelFora ? '—' : `${aPartirDe ? 'a partir de ' : ''}${fmt(precoItemCarrinho(item) * item.quantidade)}`}</strong></div>`;
    }).join('');
  }
  const prefixoAPartirDe = carrinhoTemPrecoAPartirDe() ? 'a partir de ' : '';
  document.getElementById('ck-subtotal').textContent =
    `${prefixoAPartirDe}${fmt(subtotal)}`;
  // Rótulo pelo tipo escolhido: retirada é "Retirada: Grátis",
  // nunca "Entrega: Grátis" no resumo de quem vai buscar na loja.
  const rotuloFrete = document.getElementById('ck-frete-rotulo');
  if (rotuloFrete) rotuloFrete.textContent = tipo === 'retirada' ? 'Retirada' : 'Entrega';
  document.getElementById('ck-frete').textContent = frete === 0 ? 'Grátis' : fmt(frete);
  const total = totalComEntrega(subtotal, tipo);
  // O prefixo não quebra a leitura do total escrito na tela na
  // confirmação (ela extrai só dígitos e vírgula).
  document.getElementById('ck-total').textContent =
    `${prefixoAPartirDe}${fmt(total)}`;
  totalExibidoCheckoutCentavos = centavosDe(total);
  composicaoExibidaCheckout = composicaoCarrinho();
  atualizarTrocoCalculado();
}

// Endereço da loja na retirada + horário de retirada: o que a
// configuração trouxer (endereço e horários editáveis no painel).
function textoLocalLojaCliente() {
  const endereco = enderecoLojaCliente();
  return [endereco, textoHorarioRetiradaCliente()].filter(Boolean).join(' · ');
}
// Previsão de horário do checkout: NÃO fica como frase longa na
// tela (pedido do dono, 25/12/2026 — a pessoa não para para ler).
// Ela aparece em pop-up quando a pessoa clica para confirmar, para
// ela ver de verdade o dia/horário antes de fechar. O pop-up
// mostra a previsão calculada NA HORA do clique — não há trava
// antes dele comparando com uma previsão que a pessoa nunca viu
// (demorar preenchendo ou cruzar o fechamento só faz o pop-up
// mostrar o dia/janela novos, que é o que ela confirma).
let previsaoExibidaCheckout = null;
// Depois do OK do pop-up a previsão é recalculada: quem lê devagar
// não pode cair em 409 porque a janela andou enquanto lia. Só a
// janela andando no mesmo dia/situação, até 15 minutos, envia sem
// parar (com a previsão fresca no corpo — ela não entra na
// assinatura da chave, então a chave continua a mesma, inclusive
// no reenvio de tentativa pendente). Mudou o dia, a situação, o
// período ou a janela andou mais que isso: o pop-up aparece de
// novo com a previsão nova, e só o OK dele envia.
const TOLERANCIA_JANELA_POS_POPUP_MIN = 15;
function previsaoAceitavelAposPopup(mostrada, depois) {
  if (!mostrada || !depois) return true;
  if (mostrada.chave === depois.chave) return true;
  const semJanela = (chave) => String(chave).replace(/:janela-\d+-\d+$|:sem-janela$/, '');
  if (semJanela(mostrada.chave) !== semJanela(depois.chave)) return false;
  const inicioMostrada = mostrada.prazo_entrega
    && mostrada.prazo_entrega.inicio_minutos;
  const inicioDepois = depois.prazo_entrega
    && depois.prazo_entrega.inicio_minutos;
  if (inicioMostrada == null || inicioDepois == null) return false;
  return Math.abs(inicioDepois - inicioMostrada)
    <= TOLERANCIA_JANELA_POS_POPUP_MIN;
}
function atualizarInfoHorarioCheckout() {
  const tipo = tipoEntregaCheckout();
  const previsao = previsaoRecebimentoCliente(tipo, horariosDaConfig(), new Date(), datasFechadasDaConfig(), horariosEspeciaisDaConfig(), pausasDaConfig());
  previsaoExibidaCheckout = previsao;
  return previsao;
}
// Pop-up de confirmação com a previsão: é aqui que a pessoa lê o
// que está acontecendo (loja fechada hoje, dia previsto, janela de
// 1 a 2 horas, endereço da retirada) — não numa frase perdida no
// meio do formulário. Cancelar volta ao checkout com tudo digitado.
function confirmarPrevisaoNoPopup(tipo, previsao, total) {
  const linhas = [
    tipo === 'retirada' ? 'Confira a retirada:' : 'Confira a entrega:',
    '',
    previsao ? previsao.aviso : '',
  ];
  if (tipo === 'retirada') {
    linhas.push('', `Retirada na loja: ${textoLocalLojaCliente() || 'Muriaé/MG'} — sem taxa de entrega.`);
  }
  linhas.push('', `Total do pedido: ${fmt(total)}`, '', 'Confirmar o pedido?');
  return confirm(linhas.filter((l, i) => l !== '' || linhas[i - 1] !== '').join('\n'));
}
// Checkout aberto atravessando o fechamento: o aviso acompanha o
// relógio (a cada 30s), para ninguém confirmar vendo previsão velha.
setInterval(() => {
  const backdrop = document.getElementById('checkout-backdrop');
  if (backdrop && !backdrop.hidden && !checkoutTravado) {
    atualizarInfoHorarioCheckout();
  }
}, 30000);

// Trava do checkout durante a conferência e o envio do pedido: o
// formulário inteiro e o botão Fechar desabilitam, para trocar
// Entrega/Retirada, editar campo, entrar na conta ou fechar no meio
// da conferência não vazar para o pedido que está sendo fechado
// (antes, trocar o tipo nessa janela fechava no tipo antigo com o
// endereço lido depois da troca). Ao destravar, cada controle volta
// ao estado em que estava (ex.: número desabilitado pelo Sem número).
let checkoutTravado = false;
let estadosAntesTravaCheckout = null;
let campoFocoAposTravaCheckout = null;
function travarCheckout(travado) {
  const modal = document.querySelector('.modal-checkout');
  if (!modal || travado === checkoutTravado) return;
  checkoutTravado = travado;
  const controles = [...modal.querySelectorAll('input, select, textarea, button')];
  if (travado) {
    estadosAntesTravaCheckout = new Map(controles.map((el) => [el, el.disabled]));
    controles.forEach((el) => { el.disabled = true; });
    modal.setAttribute('aria-busy', 'true');
    return;
  }
  controles.forEach((el) => {
    if (estadosAntesTravaCheckout && estadosAntesTravaCheckout.has(el)) {
      el.disabled = estadosAntesTravaCheckout.get(el);
    }
  });
  estadosAntesTravaCheckout = null;
  modal.removeAttribute('aria-busy');
  // Foco volta para o checkout aberto: no campo que a validação
  // apontou, ou no botão de confirmar.
  const backdrop = document.getElementById('checkout-backdrop');
  if (backdrop && !backdrop.hidden) {
    const alvo = (campoFocoAposTravaCheckout
      && document.getElementById(campoFocoAposTravaCheckout))
      || document.getElementById('btn-confirmar-pedido');
    if (alvo && !alvo.disabled) alvo.focus({ preventScroll: true });
  }
  campoFocoAposTravaCheckout = null;
}
function focarCampoCheckout(id) {
  // Durante a trava o campo está desabilitado e o foco não pega:
  // guarda para focar assim que destravar.
  if (checkoutTravado) campoFocoAposTravaCheckout = id;
  else document.getElementById(id)?.focus();
}
// Abrir o checkout confere o carrinho antes de mostrar o resumo:
// enquanto confere, o botão Finalizar desabilita mostrando
// "Conferindo…" (antes ele ficava clicável, sem retorno, e o
// checkout podia abrir com o resumo de antes da conferência). Se já
// há uma conferência andando (abertura do carrinho), espera a mesma
// promessa — o resumo só nasce depois dela, já atualizado. Clique
// repetido durante a abertura não abre duas vezes.
let abrindoCheckout = false;
async function abrirCheckout() {
  if (abrindoCheckout) return;
  abrindoCheckout = true;
  const btnFinalizar = document.getElementById('btn-finalizar-pedido');
  const textoFinalizar = btnFinalizar ? btnFinalizar.textContent : '';
  if (btnFinalizar) {
    btnFinalizar.dataset.conferindo = '1';
    btnFinalizar.disabled = true;
    btnFinalizar.setAttribute('aria-busy', 'true');
    btnFinalizar.textContent = 'Conferindo…';
  }
  try {
    await abrirCheckoutConferido();
  } finally {
    abrindoCheckout = false;
    if (btnFinalizar) {
      delete btnFinalizar.dataset.conferindo;
      btnFinalizar.removeAttribute('aria-busy');
      btnFinalizar.textContent = textoFinalizar || 'Finalizar pedido';
      btnFinalizar.disabled = carrinho.length === 0;
    }
  }
}
async function abrirCheckoutConferido() {
  sincronizarCarrinhoOutraAba();
  if (carrinho.length === 0) { toast('Seu carrinho está vazio.'); return; }
  if (carrinho.length > LIMITE_ITENS_DIFERENTES_CARRINHO) {
    ultimoAvisoCarrinhoAcimaLimite = ''; // aqui avisa sempre, é o portão
    avisarCarrinhoAcimaLimite();
    abrirCarrinho();
    return;
  }
  // Quem atualizou a página (convidado ou logado): o que já tinha
  // digitado/escolhido volta antes de o checkout aparecer.
  restaurarRascunhoCheckoutConvidado();
  // Preços conferidos e configuração fresca ao abrir: o total que o
  // cliente vê é o que o servidor vai cobrar.
  const [avisosAbertura, configAberturaOk] = await Promise.all(
    [conferirCarrinho(false), recarregarConfig()]);
  if (avisosAbertura && avisosAbertura.length && !avisosAbertura.jaAvisado) {
    toast(avisosAbertura.length === 1 ? avisosAbertura[0]
      : `Seu carrinho foi atualizado: ${avisosAbertura.join(' ')}`, false, 7000);
  } else if (!configAberturaOk || (avisosAbertura && avisosAbertura.falhaPassageira)) {
    // Falha de rede não passa em silêncio: abre para preencher, mas
    // avisa que não conferiu — confirmar só fecha depois de conferir.
    toast('Não consegui conferir preços e dados da loja agora (falha de conexão). '
      + 'Você pode preencher, mas o pedido só fecha quando a conferência voltar.',
    false, 9000);
  }
  if (carrinho.length === 0) { toast('Seu carrinho está vazio.'); abrirCarrinho(); return; }
  // Os dois portões respeitam a tentativa pendente daquele item
  // (ver itemCobertoPorTentativaPendente): reenviar a chave não
  // pode ser barrado porque o produto inativou/ganhou opções
  // depois da resposta perdida.
  const indisponivelAbertura = itemCarrinhoIndisponivel();
  if (indisponivelAbertura) {
    abrirCarrinho();
    toast(`"${indisponivelAbertura.nome || 'Um produto'}" está indisponível no momento e não entra no pedido. Remova esse item do carrinho para continuar.`, false, 8000);
    return;
  }
  const semOpcao = itemCarrinhoSemOpcao();
  if (semOpcao) {
    abrirCarrinho();
    toast(`Escolha uma opção de "${semOpcao.nome || 'um produto'}" no carrinho para continuar.`);
    return;
  }
  fecharCarrinho();
  const tipo = document.querySelector('input[name="tipo_entrega"]:checked').value;
  atualizarResumoCheckout(tipo);
  document.getElementById('checkout-aviso-conta').hidden = !!tokenCliente();
  alternarEndereco();
  guardarFocoAnterior();
  document.getElementById('checkout-backdrop').hidden = false;
  focarPainel(document.querySelector('.modal-checkout'), '#btn-fechar-checkout');
  // Pré-preenche com os dados da conta, quando logado. O que veio do
  // perfil e não foi editado à mão acompanha o perfil: alterou o
  // endereço em Minha conta e voltou ao checkout, a entrega atualiza
  // sozinha, sem perder itens, pagamento nem observações. O que a
  // pessoa digitou por conta própria nunca é apagado por cima — se o
  // perfil mudou, aparece um aviso para ela escolher.
  const tokenPrefill = tokenCliente();
  if (tokenPrefill) {
    api('/api/auth/eu', { token: tokenPrefill }).then((c) => {
      // Conta trocou em outra aba enquanto a resposta vinha: dado da
      // conta anterior não repovoa o checkout da conta nova.
      if (tokenCliente() !== tokenPrefill) return;
      const campoNome = document.getElementById('ck-nome');
      if (c.nome && (!campoNome.value.trim() || campoNome.value.trim() === nomePerfilAplicado)) {
        campoNome.value = c.nome;
        nomePerfilAplicado = c.nome;
      }
      const campoTelefone = document.getElementById('ck-telefone');
      const telefoneAtual = telefoneDoCampo('ck-telefone');
      if (c.telefone && (!campoTelefone.value.trim() || telefoneAtual === telefonePerfilAplicado)) {
        preencherTelefone('ck-telefone', c.telefone);
        telefonePerfilAplicado = telefoneDoCampo('ck-telefone');
      }
      // Endereço salvo é o de onde a pessoa mora. Só preenche a
      // ENTREGA se for de Muriaé; se for de outra cidade (ex.: mora
      // em Belo Horizonte e está de passagem), a entrega fica em
      // branco para ela informar o endereço daqui — sem apagar o perfil.
      const perfilEhMuriae = (cidadeEhMuriaeCliente(c.cidade) && (!c.cep || cepEhMuriaeCliente(c.cep)))
        || (!String(c.cidade || '').trim() && cepEhMuriaeCliente(c.cep));
      const avisoEndereco = document.getElementById('ck-aviso-endereco');
      const atual = enderecoCheckoutAtual();
      if (perfilEhMuriae) {
        const novo = enderecoDoPerfil(c);
        if (enderecoVazio(atual) || enderecosIguais(atual, enderecoPerfilAplicado)
          || enderecosIguais(atual, novo)) {
          const mudou = enderecoPerfilAplicado && !enderecosIguais(novo, enderecoPerfilAplicado)
            && !enderecoVazio(atual);
          aplicarEnderecoPerfil(novo);
          if (mudou) toast('Endereço de entrega atualizado com o do seu perfil.', true);
        } else if ((!enderecoPerfilAplicado || !enderecosIguais(novo, enderecoPerfilAplicado))
          && !enderecosIguais(novo, enderecoPerfilRecusado)) {
          // A pessoa digitou outro endereço aqui e o perfil mudou:
          // não sobrescreve — oferece a troca de forma clara.
          enderecoPerfilPendente = novo;
          if (avisoEndereco) {
            avisoEndereco.innerHTML = 'Você atualizou o endereço no seu perfil. '
              + '<button type="button" class="btn-secondary" onclick="usarEnderecoPerfilAtualizado()">Usar o endereço do perfil</button> '
              + '<button type="button" class="btn-secondary" onclick="manterEnderecoDigitado()">Manter o que digitei</button>';
            avisoEndereco.hidden = false;
          }
        } else if (avisoEndereco) {
          avisoEndereco.hidden = true;
        }
      } else {
        enderecoPerfilPendente = null;
        if (enderecoPerfilAplicado && enderecosIguais(atual, enderecoPerfilAplicado)) {
          // O perfil saiu de Muriaé: tira da entrega o endereço que
          // tinha vindo dele, sem tocar no que foi digitado à mão.
          aplicarEnderecoPerfil({ endereco: '', numero: '', semNumero: false, bairro: '', cep: '', complemento: '', referencia: '' });
          enderecoPerfilAplicado = null;
        }
        if (avisoEndereco) {
          if ((c.endereco || c.cidade || c.cep) && enderecoVazio(enderecoCheckoutAtual())) {
            avisoEndereco.textContent = 'Seu endereço salvo é de outra cidade, então não preenchi a entrega com ele. Informe o endereço de Muriaé onde o pedido vai ser entregue.';
            avisoEndereco.hidden = false;
          } else {
            avisoEndereco.hidden = true;
          }
        }
      }
    }).catch((e) => {
      // 401 da conta anterior não derruba a sessão da conta nova.
      if (e && e.status === 401 && tokenCliente() === tokenPrefill) {
        encerrarSessaoClientePreservandoCheckout();
        document.getElementById('checkout-aviso-conta').hidden = false;
        toast('Sua sessão expirou. Entre de novo para o pedido ficar salvo na sua conta — o que você digitou continua aqui.');
      }
      // Falha de rede: mantém tudo como está, sem deslogar ninguém.
    });
  }
}

function fecharCheckout(forcar = false) {
  // Conferindo/enviando o pedido, o checkout não fecha pelo botão:
  // fechar no meio não cancela a conferência e o pedido fecharia
  // "sozinho". Só o próprio envio força o fechamento (pedido feito,
  // ou carrinho que mudou e precisa voltar para o carrinho).
  if (checkoutTravado && !forcar) return;
  const backdrop = document.getElementById('checkout-backdrop');
  const estavaAberto = !backdrop.hidden;
  backdrop.hidden = true;
  if (estavaAberto) restaurarFocoAnterior();
}

// Troco só para pagamento em dinheiro: o campo aparece quando a
// forma escolhida contém "dinheiro" e some (limpo) nas outras, para
// troco digitado não ir parar num pedido pago no Pix/cartão.
function pagamentoEhDinheiroCliente(pagamento) {
  return normalizarBusca(pagamento).includes('dinheiro');
}
// Troco calculado em centavos, sem erro de arredondamento: total
// R$ 135,00 e troco para R$ 200,00 => troco de R$ 65,00. A mesma
// conta vale na tela ao digitar, na confirmação, em Meus pedidos,
// no painel do lojista e na mensagem de WhatsApp.
function trocoCalculadoCentavos(trocoPara, total) {
  if (trocoPara == null || total == null) return null;
  const para = Number(trocoPara);
  const tot = Number(total);
  if (!Number.isFinite(para) || !Number.isFinite(tot)) return null;
  return centavosDe(para) - centavosDe(tot);
}
function textoTrocoPedido(pedido) {
  if (!pedido || pedido.troco_para == null) return '';
  const trocoCentavos = trocoCalculadoCentavos(
    pedido.troco_para, pedido.total);
  if (trocoCentavos == null) return `troco para ${fmt(pedido.troco_para)}`;
  if (trocoCentavos > 0) {
    return `troco para ${fmt(pedido.troco_para)} (troco de ${fmt(trocoCentavos / 100)})`;
  }
  if (trocoCentavos === 0) {
    return `troco para ${fmt(pedido.troco_para)} (sem troco)`;
  }
  return `troco para ${fmt(pedido.troco_para)}`;
}
// Linha viva embaixo do campo: aparece na hora em que a pessoa
// informa o troco para quanto e acompanha o total exibido — trocar
// Entrega/Retirada, mudar item/preço ou o servidor corrigir o total
// recalcula sem a pessoa redigitar.
function atualizarTrocoCalculado() {
  const linha = document.getElementById('ck-troco-calculado');
  const campo = document.getElementById('ck-troco');
  const select = document.getElementById('ck-pagamento');
  if (!linha || !campo || !select) return;
  const esconder = () => { linha.hidden = true; linha.textContent = ''; };
  if (!pagamentoEhDinheiroCliente(select.value)) { esconder(); return; }
  const texto = campo.value.trim();
  if (!texto) { esconder(); return; }
  const trocoPara = parseDinheiroCliente(texto);
  if (trocoPara == null) { esconder(); return; }
  const totalCentavos = totalExibidoCheckoutCentavos != null
    ? totalExibidoCheckoutCentavos
    : centavosDe(totalComEntrega(subtotalCarrinho(), tipoEntregaCheckout()));
  const trocoCentavos = centavosDe(trocoPara) - totalCentavos;
  if (trocoCentavos < 0) {
    linha.textContent = `Faltam ${fmt(Math.abs(trocoCentavos) / 100)} para cobrir o total de ${fmt(totalCentavos / 100)}.`;
  } else if (trocoCentavos === 0) {
    linha.textContent = 'Sem troco: o valor cobre exatamente o total.';
  } else if (trocoCentavos > 50000) {
    linha.textContent = `Troco calculado: ${fmt(trocoCentavos / 100)}. O valor para o troco pode ser no máximo ${fmt((totalCentavos + 50000) / 100)}.`;
  } else {
    linha.textContent = `Troco calculado: ${fmt(trocoCentavos / 100)}`;
  }
  linha.hidden = false;
}
function atualizarCampoTroco() {
  const campo = document.getElementById('ck-troco-campo');
  const select = document.getElementById('ck-pagamento');
  if (!campo || !select) return;
  const emDinheiro = pagamentoEhDinheiroCliente(select.value);
  campo.hidden = !emDinheiro;
  if (!emDinheiro) {
    const troco = document.getElementById('ck-troco');
    if (troco) troco.value = '';
    atualizarPreviasDinheiro();
  }
  atualizarTrocoCalculado();
}

function alternarEndereco() {
  const tipo = document.querySelector('input[name="tipo_entrega"]:checked').value;
  const campos = document.getElementById('ck-endereco-campos');
  campos.style.display = tipo === 'retirada' ? 'none' : 'block';
  document.getElementById('ck-endereco').required = tipo === 'entrega';
  document.getElementById('ck-numero').required = tipo === 'entrega' && !semNumeroMarcado('ck');
  if (!checkoutTravado) {
    document.getElementById('ck-numero').disabled = semNumeroMarcado('ck');
  }
  document.getElementById('ck-bairro').required = tipo === 'entrega';
  document.getElementById('ck-cep').required = tipo === 'entrega';
  // Exemplo da observação acompanha o tipo: "entregar depois das
  // 18h" na retirada confundia (ninguém entrega nada, a pessoa vem
  // buscar) — retirada sugere horário de passar na loja.
  document.getElementById('ck-observacoes').placeholder = tipo === 'retirada'
    ? 'Ex.: passo aí depois das 18h' : 'Ex.: entregar depois das 18h';
  atualizarInfoHorarioCheckout();
  atualizarResumoCheckout(tipo);
  atualizarBotaoEnvioCep('ck');
  atualizarContadoresCheckout();
}

// Chave única da tentativa de compra: se a resposta se perder e a
// pessoa tentar de novo com os mesmos dados, o servidor reconhece a
// chave e devolve o pedido já criado, sem duplicar. Mudou item ou
// dado do pedido, nasce uma chave nova (é outra compra). O
// total_esperado e a previsao_esperada NÃO entram na assinatura:
// são só a conferência do que a tela mostrou — se preço/taxa mudou
// ou o horário virou (passou das 18h) entre a resposta perdida e a
// nova tentativa, eles diferem, mas a compra é a mesma e a chave
// precisa ser a mesma (senão nasce um 2º pedido com 2ª baixa de
// estoque). Os dois continuam indo no corpo enviado, para o
// servidor recusar divergência (preco_mudou/previsao_mudou) quando o
// pedido ainda não existe; se já existe, a mesma chave devolve ele.
let chavePedidoAtual = null;
let assinaturaPedidoAtual = '';
// A chave também mora no localStorage, compartilhada entre as abas
// do mesmo navegador: duas abas confirmando a MESMA compra ao mesmo
// tempo usam a MESMA chave (o servidor devolve o mesmo pedido, sem
// duplicar nem baixar estoque duas vezes). Compra diferente tem
// registro próprio e não bloqueia nem é bloqueada. Guardamos só o
// resumo (hash) da assinatura — nome/telefone/endereço da compra
// nunca vão para o localStorage. Registro velho (mais de 24h) ou
// além dos 5 mais recentes sai: repetir a mesma compra no dia
// seguinte é compra nova, com chave nova.
const CHAVE_IDEMPOTENCIA_PEDIDO = 'pedido_idempotencia';
function assinaturaPedido(corpo) {
  // Observação/complemento/referência/troco fora da assinatura e opção
  // pelo rótulo (não pelo id): editar a observação ou a opção ser
  // remapeada entre resposta perdida e nova tentativa é a MESMA
  // compra — chave nova duplicaria pedido e baixa de estoque.
  const { total_esperado, previsao_esperada, chave_idempotencia,
    observacoes, complemento, ponto_referencia, troco_para, itens, ...dadosDaCompra } = corpo || {};
  dadosDaCompra.itens = (itens || []).map((i) => ({
    produto_id: i.produto_id,
    variante_rotulo: String(i.variante_rotulo || '').trim().toLowerCase(),
    quantidade: i.quantidade,
  }));
  // Identidade entra: convidado x conta são envios diferentes para o
  // servidor; mesma chave nos dois travava em loop de 409.
  let identidade = 'convidado';
  try {
    const t = tokenCliente();
    if (t) identidade = 'cliente:' + (JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).id || 'logado');
  } catch (e) { identidade = tokenCliente() ? 'cliente:logado' : 'convidado'; }
  return JSON.stringify({ identidade, ...dadosDaCompra });
}
function resumoAssinaturaPedido(assinatura) {
  // Dois hashes independentes + tamanho: colisão entre compras
  // diferentes é desprezível e nenhuma compra bloqueia a outra.
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < assinatura.length; i++) {
    const ch = assinatura.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(36)}-${(h1 >>> 0).toString(36)}-${assinatura.length}`;
}
function lerChavesPedidoGuardadas() {
  try {
    const bruto = JSON.parse(localStorage.getItem(CHAVE_IDEMPOTENCIA_PEDIDO) || 'null');
    if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return {};
    const limite = Date.now() - 24 * 60 * 60 * 1000;
    const validas = {};
    for (const [resumo, registro] of Object.entries(bruto)) {
      if (registro && typeof registro.chave === 'string' && registro.chave
          && Number(registro.quando) >= limite) {
        validas[resumo] = {
          chave: registro.chave, quando: Number(registro.quando),
          pendente: registro.pendente === true,
          itens: Array.isArray(registro.itens) ? registro.itens.filter((i) => i
            && Number.isInteger(Number(i.produto_id))
            && Number.isInteger(Number(i.quantidade))).slice(0, 100).map((i) => ({
            produto_id: Number(i.produto_id),
            variante_rotulo: String(i.variante_rotulo || '').trim().toLowerCase(),
            quantidade: Number(i.quantidade),
          })) : [],
        };
      }
    }
    return validas;
  } catch (e) { return {}; }
}
function guardarChavesPedido(registros) {
  try {
    const recentes = Object.fromEntries(Object.entries(registros)
      .sort((a, b) => b[1].quando - a[1].quando).slice(0, 5));
    if (Object.keys(recentes).length) {
      localStorage.setItem(CHAVE_IDEMPOTENCIA_PEDIDO, JSON.stringify(recentes));
    } else {
      localStorage.removeItem(CHAVE_IDEMPOTENCIA_PEDIDO);
    }
  } catch (e) { /* sem armazenamento: vale a chave desta aba */ }
}
function itensDaTentativa(corpo) {
  return ((corpo && corpo.itens) || []).map((i) => ({
    produto_id: i.produto_id,
    variante_rotulo: String(i.variante_rotulo || '').trim().toLowerCase(),
    quantidade: i.quantidade,
  }));
}
// Tentativa enviada cuja resposta se perdeu (sem resposta do
// servidor): o pedido pode já existir. A conferência do carrinho
// não pode cortar/ajustar os itens dela — a última unidade zerou o
// estoque justamente porque o pedido foi criado, e cortar o item
// antes de reenviar a chave deixava o cliente sem confirmação.
function itensTentativaPendente() {
  const porChave = new Map();
  for (const registro of Object.values(lerChavesPedidoGuardadas())) {
    if (!registro.pendente) continue;
    for (const item of registro.itens || []) {
      const chave = `${item.produto_id}|${item.variante_rotulo || ''}`;
      porChave.set(chave, Math.max(porChave.get(chave) || 0, item.quantidade));
    }
  }
  return porChave;
}
function quantidadePendenteDoItem(item, pendentes) {
  const rotulo = String(item.variante_rotulo || '').trim().toLowerCase();
  return pendentes.get(`${item.produto_id}|${rotulo}`)
    || pendentes.get(`${item.produto_id}|`) || 0;
}
function marcarTentativaPedido(corpo, chaveUsada, pendente) {
  const resumo = resumoAssinaturaPedido(assinaturaPedido(corpo));
  const guardadas = lerChavesPedidoGuardadas();
  if (guardadas[resumo] && guardadas[resumo].chave === chaveUsada) {
    guardadas[resumo].pendente = !!pendente;
    guardadas[resumo].itens = itensDaTentativa(corpo);
    guardarChavesPedido(guardadas);
  }
}
function chaveParaPedido(corpo) {
  const assinatura = assinaturaPedido(corpo);
  const resumo = resumoAssinaturaPedido(assinatura);
  // Outra aba já criou a chave desta mesma compra: é ela que vale.
  const guardadas = lerChavesPedidoGuardadas();
  if (guardadas[resumo]) {
    chavePedidoAtual = guardadas[resumo].chave;
    assinaturaPedidoAtual = assinatura;
    if (!guardadas[resumo].itens || !guardadas[resumo].itens.length) {
      guardadas[resumo].itens = itensDaTentativa(corpo);
      guardarChavesPedido(guardadas);
    }
    return chavePedidoAtual;
  }
  if (chavePedidoAtual && assinatura === assinaturaPedidoAtual) {
    guardadas[resumo] = {
      chave: chavePedidoAtual, quando: Date.now(), itens: itensDaTentativa(corpo),
    };
    guardarChavesPedido(guardadas);
    return chavePedidoAtual;
  }
  chavePedidoAtual = (window.crypto && crypto.randomUUID)
    ? crypto.randomUUID()
    : `pedido-${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
  assinaturaPedidoAtual = assinatura;
  guardadas[resumo] = {
    chave: chavePedidoAtual, quando: Date.now(), itens: itensDaTentativa(corpo),
  };
  guardarChavesPedido(guardadas);
  return chavePedidoAtual;
}
// Duas abas confirmando no mesmo instante: a trava do navegador
// (Web Locks, quando existe) serializa a criação/leitura da chave
// entre as abas, para nenhuma criar uma segunda chave da mesma
// compra antes de a primeira guardar a dela. Sem a trava, a leitura
// do localStorage logo antes de enviar já resolve o caso comum.
async function obterChavePedido(corpo) {
  if (navigator.locks && navigator.locks.request) {
    try {
      return await navigator.locks.request('pedido-idempotencia',
        () => chaveParaPedido(corpo));
    } catch (e) { /* trava indisponível: segue sem ela */ }
  }
  return chaveParaPedido(corpo);
}
// Pedido fechado (ou cancelado já conhecido): a chave DESTA compra
// sai da memória e do armazenamento — sem apagar a chave de outra
// compra que esteja em andamento em outra aba.
function limparChavePedido(corpo, chaveUsada) {
  const resumo = resumoAssinaturaPedido(assinaturaPedido(corpo));
  const guardadas = lerChavesPedidoGuardadas();
  if (guardadas[resumo] && guardadas[resumo].chave === chaveUsada) {
    delete guardadas[resumo];
    guardarChavesPedido(guardadas);
  }
  if (chavePedidoAtual === chaveUsada) {
    chavePedidoAtual = null;
    assinaturaPedidoAtual = '';
  }
}

// Pedido fechado: observação e troco nunca repetem na próxima
// compra. Quem comprou como convidado também não deixa nome,
// telefone e endereço preenchidos no aparelho para a próxima pessoa
// ver — limpa tudo do checkout. Quem está logado mantém os dados
// (vêm do perfil e preenchem de novo na próxima compra).
// Tipo de recebimento volta para Entrega (igual ao pagamento, que
// volta a não nascer escolhido): quem retirou na loja não abre a
// próxima compra em Retirada sem taxa, achando que é entrega.
function voltarTipoRecebimentoParaEntrega() {
  const radioEntrega = document.querySelector(
    'input[name="tipo_entrega"][value="entrega"]');
  if (!radioEntrega || radioEntrega.checked) return;
  radioEntrega.checked = true;
  alternarEndereco();
}
function limparCheckoutAposPedido() {
  voltarTipoRecebimentoParaEntrega();
  limparCamposPorId(['ck-observacoes', 'ck-troco']);
  atualizarPreviasDinheiro();
  // Pagamento volta a não nascer escolhido na próxima compra e o
  // rascunho do convidado morre com o pedido fechado.
  const selPagamento = document.getElementById('ck-pagamento');
  if (selPagamento) selPagamento.value = '';
  atualizarCampoTroco();
  limparRascunhoCheckoutConvidado();
  atualizarContadoresCheckout();
  if (tokenCliente()) return;
  limparCamposPorId([
    'ck-nome', 'ck-telefone', 'ck-cep', 'ck-endereco', 'ck-numero',
    'ck-sem-numero', 'ck-bairro', 'ck-complemento', 'ck-referencia',
  ]);
  const seletor = seletorPaisDoCampo('ck-telefone');
  if (seletor) seletor.value = '55';
  cancelarBuscaCep('ck');
  cepUltimaBusca.ck = '';
  delete cepBuscaBemSucedida.ck;
  delete cepEnderecoAplicado.ck;
  mostrarStatusCep('ck', '', false);
  const numero = document.getElementById('ck-numero');
  if (numero) numero.disabled = false;
  const ckCidade = document.getElementById('ck-cidade');
  if (ckCidade) ckCidade.value = 'Muriaé';
  const avisoEndereco = document.getElementById('ck-aviso-endereco');
  if (avisoEndereco) { avisoEndereco.innerHTML = ''; avisoEndereco.hidden = true; }
  enderecoPerfilAplicado = null;
  enderecoPerfilPendente = null;
  enderecoPerfilRecusado = null;
  nomePerfilAplicado = '';
  telefonePerfilAplicado = '';
  atualizarContadoresCheckout();
}

async function finalizarPedido(event) {
  event.preventDefault();
  if (enviosEnderecoEmAndamento.ck) return;
  enviosEnderecoEmAndamento.ck = true;
  const btn = document.getElementById('btn-confirmar-pedido');
  const textoBtn = btn.dataset.bloqueadoPorCep
    ? (btn.dataset.textoAntesCep || 'Confirmar pedido') : btn.textContent;
  try {
  // Trava o checkout inteiro (formulário + Fechar) desde já: trocar
  // Entrega/Retirada, editar campo, entrar na conta ou fechar
  // durante a espera do CEP, a conferência ou o envio não pode
  // vazar para o pedido — ele fecha exatamente com o que estava na
  // tela ao confirmar, ou para e pede confirmação de novo.
  travarCheckout(true);
  btn.textContent = 'Conferindo…';
  // Identidade de quem confirmou, presa no começo: trocar de conta
  // (ou sair/entrar) em outra aba durante a conferência ou o pop-up
  // de previsão não pode gravar o pedido na conta nova com os dados
  // da anterior — nem fechar como convidado depois do Sair. Token
  // novo da MESMA conta (troca de senha/e-mail em outra aba) não
  // para nada: a comparação é pelo id da conta, não pelo token.
  const contaInicioPedido = idContaClienteAtual();
  const identidadeTrocouPedido = () =>
    idContaClienteAtual() !== contaInicioPedido;
  const pararSeIdentidadeTrocou = () => {
    if (!identidadeTrocouPedido()) return false;
    toast('A conta mudou em outra aba durante a confirmação, então '
      + 'este pedido não foi enviado. Confira os dados do checkout '
      + 'e confirme de novo.', false, 9000);
    return true;
  };
  // Se a ViaCEP ainda está buscando o endereço de entrega, espera ela
  // voltar antes de validar/montar o pedido. Na retirada, não espera.
  await aguardarBuscaCep('ck');
  if (pararSeIdentidadeTrocou()) return;
  btn.textContent = 'Enviando pedido…';
  const tipo = document.querySelector('input[name="tipo_entrega"]:checked').value;
  if (!telefoneClienteValido('ck-telefone')) {
    toast('Informe um celular válido: escolha o país e digite o número completo, com DDD e 9 dígitos (ex.: (32) 98853-2033). Telefone fixo não recebe WhatsApp.');
    focarCampoCheckout('ck-telefone');
    return;
  }
  // Nome/endereço de verdade, igual ao servidor: "null", "12345",
  // rua "undefined", bairro "x" e número "0"/"abc!!!" param aqui,
  // com o foco no campo que precisa corrigir.
  if (!nomePedidoValidoCliente(document.getElementById('ck-nome').value)) {
    toast('Informe o nome de verdade (pelo menos duas letras).');
    focarCampoCheckout('ck-nome');
    return;
  }
  if (!document.getElementById('ck-pagamento').value) {
    toast('Escolha a forma de pagamento para confirmar o pedido.');
    focarCampoCheckout('ck-pagamento');
    return;
  }
  if (tipo === 'entrega'
      && !ruaPedidoValidaCliente(document.getElementById('ck-endereco').value)) {
    toast('Informe a rua/avenida de verdade para a entrega (ex.: Rua das Flores).');
    focarCampoCheckout('ck-endereco');
    return;
  }
  if (tipo === 'entrega'
      && !bairroPedidoValidoCliente(document.getElementById('ck-bairro').value)) {
    toast('Informe o bairro de verdade para a entrega.');
    focarCampoCheckout('ck-bairro');
    return;
  }
  if (tipo === 'entrega' && !semNumeroMarcado('ck')
      && document.getElementById('ck-numero').value.trim()
      && !numeroPedidoValidoCliente(document.getElementById('ck-numero').value)) {
    toast('Informe o número da casa de verdade (ex.: 123 ou 123A) ou marque Sem número.');
    focarCampoCheckout('ck-numero');
    return;
  }
  const semOpcao = itemCarrinhoSemOpcao();
  if (semOpcao) {
    fecharCheckout(true);
    abrirCarrinho();
    toast(`Escolha uma opção de "${semOpcao.nome || 'um produto'}" no carrinho para continuar.`);
    return;
  }
  if (tipo === 'entrega' && !semNumeroMarcado('ck')
    && !document.getElementById('ck-numero').value.trim()) {
    toast('Informe o número do endereço de entrega ou marque Sem número.');
    focarCampoCheckout('ck-numero');
    return;
  }
  if (tipo === 'entrega' && !cepEhMuriaeCliente(document.getElementById('ck-cep').value)) {
    toast('O CEP da entrega precisa ser de Muriaé (36880-000 a 36889-999). O endereço de entrega tem que ser aqui em Muriaé; para outro endereço, escolha a retirada na loja.');
    focarCampoCheckout('ck-cep');
    return;
  }
  sincronizarCarrinhoOutraAba();
  if (carrinho.length > LIMITE_ITENS_DIFERENTES_CARRINHO) {
    fecharCheckout(true);
    ultimoAvisoCarrinhoAcimaLimite = '';
    avisarCarrinhoAcimaLimite();
    abrirCarrinho();
    return;
  }
  const indisponivelEnvio = itemCarrinhoIndisponivel();
  if (indisponivelEnvio) {
    fecharCheckout(true);
    abrirCarrinho();
    toast(`"${indisponivelEnvio.nome || 'Um produto'}" está indisponível no momento e não entra no pedido. Remova esse item do carrinho para continuar.`, false, 8000);
    return;
  }
  // Reconferência na confirmação (não só ao abrir): preço ou taxa
  // que mudou com o checkout aberto atualiza a tela e PARA aqui,
  // para a pessoa confirmar de novo vendo o total certo — nunca
  // cobra diferente do exibido em silêncio. O total exibido é o que
  // está escrito na tela: se outra aba mexeu no carrinho com o
  // checkout aberto, ele também difere e a pessoa confirma de novo.
  const totalEscritoNaTela = Number(
    document.getElementById('ck-total').textContent.replace(/[^\d,]/g, '').replace(',', '.'));
  const subtotalExibido = subtotalCarrinho();
  const totalExibido = Number.isFinite(totalEscritoNaTela) && totalEscritoNaTela > 0
    ? centavosDe(totalEscritoNaTela) / 100
    : totalComEntrega(subtotalExibido, tipo);
  const pagamentoExibido = document.getElementById('ck-pagamento').value;
  const composicaoExibida = composicaoExibidaCheckout;
  btn.textContent = 'Conferindo preços…';
  const [avisosConferencia, configOk] = await Promise.all(
    [conferirCarrinho(false), recarregarConfig()]);
  if (pararSeIdentidadeTrocou()) return;
  btn.textContent = 'Enviando pedido…';
  if (!configOk || (avisosConferencia && avisosConferencia.falhaPassageira)) {
    // Sem conferir, não fecha: preço/estoque podem ter mudado e até
    // o WhatsApp da loja pode ser outro — o link sairia para o
    // número velho em silêncio. Checkout fica aberto com tudo
    // digitado; confirmar de novo tenta conferir outra vez.
    atualizarInfoHorarioCheckout();
    toast('Não consegui conferir preços e dados da loja agora (falha de conexão), '
      + 'então o pedido não foi fechado. Confira sua internet e confirme de novo.',
    false, 9000);
    return;
  }
  if (carrinho.length === 0 || itemCarrinhoSemOpcao()) {
    fecharCheckout(true);
    abrirCarrinho();
    toast('Seu carrinho mudou na conferência. Confira e tente de novo.');
    return;
  }
  const subtotalNovo = subtotalCarrinho();
  const totalNovo = totalComEntrega(subtotalNovo, tipo);
  const tipoAgora = tipoEntregaCheckout();
  if (tipoAgora !== tipo) {
    // Não deveria acontecer com o formulário travado, mas se o tipo
    // mudou de qualquer jeito, para e reconfirma vendo o resumo do
    // tipo novo — nunca fecha no tipo antigo com dados do novo.
    alternarEndereco();
    toast('A forma de recebimento mudou durante a conferência. Confira o resumo e confirme de novo.', false, 7000);
    return;
  }
  // Previsão calculada agora, para o pop-up: se o horário virou
  // durante o preenchimento/conferência (ex.: passou das 18h), o
  // pop-up já mostra o próximo dia — sem trava antes dele pedindo
  // um segundo confirmar para só então mostrar a previsão.
  const previsaoAgora = atualizarInfoHorarioCheckout();
  const pagamentoAgora = document.getElementById('ck-pagamento').value;
  const composicaoMudou = composicaoCarrinho() !== composicaoExibida;
  atualizarResumoCheckout(tipo);
  if (pagamentoAgora !== pagamentoExibido) {
    // Lojista desligou a forma escolhida com o checkout aberto: aviso
    // próprio (não "total mudou" com o mesmo valor) e foco na escolha.
    atualizarCampoTroco();
    toast(`A forma de pagamento ${pagamentoExibido} não está mais disponível. Escolha outra forma de pagamento e confirme de novo.`, false, 7000);
    focarCampoCheckout('ck-pagamento');
    return;
  }
  if (composicaoMudou || (avisosConferencia && avisosConferencia.length)) {
    toast(avisosConferencia && avisosConferencia.length
      ? `${avisosConferencia.join(' ')} Confira os itens e o total ${fmt(totalNovo)} e confirme de novo.`
      : `Os itens do pedido mudaram (carrinho alterado em outra aba). Confira a lista e o total ${fmt(totalNovo)} e confirme de novo.`,
    false, 8000);
    return;
  }
  if (centavosDe(totalNovo) !== centavosDe(totalExibido)) {
    toast(`O total mudou para ${fmt(totalNovo)} (preço ou taxa alterados). Confira e confirme de novo.`);
    return;
  }
  // Troco (só em dinheiro, opcional): se a pessoa preencheu, precisa
  // cobrir o total — troco para menos que o total não existe.
  const pagamentoEscolhido = document.getElementById('ck-pagamento').value;
  const trocoTexto = pagamentoEhDinheiroCliente(pagamentoEscolhido)
    ? document.getElementById('ck-troco').value.trim() : '';
  const trocoPara = trocoTexto ? parseDinheiroCliente(trocoTexto) : null;
  if (trocoTexto && (trocoPara == null || centavosDe(trocoPara) < centavosDe(totalNovo))) {
    toast(`Informe um valor de troco de pelo menos ${fmt(totalNovo)} (o total do pedido), com vírgula — ou deixe o campo vazio.`);
    focarCampoCheckout('ck-troco');
    return;
  }
  // Teto igual ao do servidor: até R$ 500 acima do total. Troco
  // para R$ 100 mil num pedido pequeno é erro de digitação.
  if (trocoPara != null && centavosDe(trocoPara) > centavosDe(totalNovo + 500)) {
    toast(`O valor para o troco está alto demais para este pedido (no máximo ${fmt(totalNovo + 500)}). Confira o valor ou deixe o campo vazio.`);
    focarCampoCheckout('ck-troco');
    return;
  }
  // Pop-up com a previsão (loja fechada, dia previsto, janela,
  // endereço da retirada): a pessoa confirma vendo, ou volta ao
  // checkout com tudo digitado. Só depois do OK o pedido é enviado.
  // Depois de CADA OK, antes de enviar:
  // - outra aba pode ter fechado/mexido no carrinho enquanto o
  //   pop-up estava aberto (o confirm nativo segura o aviso de
  //   mudança): sincroniza e compara composição/total com o que
  //   foi confirmado — mudou ou esvaziou, para com aviso em vez
  //   de gerar um 2º pedido com a composição velha;
  // - a previsão é recalculada: só a janela andando no mesmo
  //   dia/situação até 15 min envia sem parar; mudou dia/situação
  //   (ou a janela andou mais), o pop-up volta com a previsão
  //   nova. A previsão fresca vai no corpo e não entra na
  //   assinatura, então a chave de idempotência é a mesma de
  //   sempre — tentativa pendente reenvia a mesma chave e o
  //   servidor devolve o pedido original, sem duplicar.
  let previsaoMostrada = previsaoAgora;
  let previsaoParaEnvio = null;
  while (!previsaoParaEnvio) {
    if (!confirmarPrevisaoNoPopup(tipo, previsaoMostrada, totalNovo)) {
      return;
    }
    // O pop-up nativo segura esta aba, mas a outra pode ter trocado
    // de conta com ele aberto: o corpo ainda é o da conta anterior
    // e o token lido no envio já seria o da nova. Para aqui.
    if (pararSeIdentidadeTrocou()) return;
    sincronizarCarrinhoOutraAba();
    const semOpcaoDepois = itemCarrinhoSemOpcao();
    const indisponivelDepois = itemCarrinhoIndisponivel();
    if (carrinho.length === 0 || semOpcaoDepois || indisponivelDepois) {
      fecharCheckout(true);
      abrirCarrinho();
      toast(carrinho.length === 0
        ? 'Seu carrinho mudou em outra aba e ficou vazio, então este pedido não foi enviado. Confira o carrinho para continuar.'
        : semOpcaoDepois
          ? `Escolha uma opção de "${semOpcaoDepois.nome || 'um produto'}" no carrinho para continuar.`
          : `"${indisponivelDepois.nome || 'Um produto'}" está indisponível no momento e não entra no pedido. Remova esse item do carrinho para continuar.`,
      false, 8000);
      return;
    }
    const totalDepois = totalComEntrega(subtotalCarrinho(), tipo);
    if (composicaoCarrinho() !== composicaoExibida
        || centavosDe(totalDepois) !== centavosDe(totalNovo)) {
      atualizarResumoCheckout(tipo);
      toast(`Os itens do pedido mudaram (carrinho alterado em outra aba). Confira a lista e o total ${fmt(totalDepois)} e confirme de novo.`,
        false, 8000);
      return;
    }
    const previsaoDepois = atualizarInfoHorarioCheckout();
    if (previsaoAceitavelAposPopup(previsaoMostrada, previsaoDepois)) {
      previsaoParaEnvio = previsaoDepois;
    } else {
      previsaoMostrada = previsaoDepois;
    }
  }
  const corpo = {
    total_esperado: centavosDe(totalNovo) / 100,
    // Previsão recalculada depois do OK: se o horário virar entre
    // daqui e o envio, o servidor recusa (409) em vez de gravar
    // outra previsão em silêncio. Não entra na chave de
    // idempotência.
    previsao_esperada: previsaoParaEnvio ? previsaoParaEnvio.chave : undefined,
    cliente_nome: document.getElementById('ck-nome').value.trim(),
    telefone: telefoneDoCampo('ck-telefone'),
    tipo_entrega: tipo,
    endereco: tipo === 'entrega' ? document.getElementById('ck-endereco').value.trim() : '',
    numero: tipo === 'entrega' && !semNumeroMarcado('ck') ? document.getElementById('ck-numero').value.trim() : '',
    sem_numero: tipo === 'entrega' && semNumeroMarcado('ck'),
    bairro: tipo === 'entrega' ? document.getElementById('ck-bairro').value.trim() : '',
    // Complemento/referência são do endereço de entrega: na retirada
    // vão vazios, mesmo se a pessoa tiver digitado antes de trocar.
    complemento: tipo === 'entrega' ? document.getElementById('ck-complemento').value.trim() : '',
    ponto_referencia: tipo === 'entrega' ? document.getElementById('ck-referencia').value.trim() : '',
    cidade: 'Muriaé',
    cep: tipo === 'entrega' ? cepDigitosCliente(document.getElementById('ck-cep').value) : '',
    observacoes: document.getElementById('ck-observacoes').value.trim(),
    pagamento: pagamentoEscolhido,
    troco_para: trocoPara,
    itens: carrinho.map((i) => ({
      produto_id: i.produto_id,
      variante_id: i.variante_id || undefined,
      variante_rotulo: i.variante_rotulo || undefined,
      quantidade: i.quantidade,
    })),
  };
  corpo.chave_idempotencia = await obterChavePedido(corpo);
  if (identidadeTrocouPedido()) {
    // Trocou durante a espera da chave: nada de tentativa pendente
    // nem pedido na conta nova com dados da anterior.
    limparChavePedido(corpo, corpo.chave_idempotencia);
    pararSeIdentidadeTrocou();
    return;
  }
  marcarTentativaPedido(corpo, corpo.chave_idempotencia, true);
  const tokenPedido = tokenCliente();
  try {
    const pedido = await api('/api/pedidos', { metodo: 'POST', corpo, token: tokenPedido });
    limparChavePedido(corpo, corpo.chave_idempotencia);
    // Tira do carrinho só o que entrou neste pedido: item que outra
    // aba adicionou durante o envio continua no carrinho.
    sincronizarCarrinhoOutraAba();
    for (const pedidoItem of corpo.itens) {
      const item = carrinho.find((i) => i.produto_id === pedidoItem.produto_id
        && (i.variante_id || null) === (pedidoItem.variante_id || null));
      if (item) item.quantidade -= pedidoItem.quantidade;
    }
    carrinho = carrinho.filter((i) => i.quantidade > 0);
    salvarCarrinho();
    limparCheckoutAposPedido();
    fecharCheckout(true);
    mostrarConfirmacao(pedido);
  } catch (e) {
    // Resposta definitiva do servidor (4xx): o pedido não nasceu
    // nesta tentativa, a conferência volta a poder ajustar o
    // carrinho. Sem resposta ou 5xx: continua pendente, porque o
    // pedido pode ter sido criado e a resposta se perdido.
    if (e && e.status && e.status < 500) {
      marcarTentativaPedido(corpo, corpo.chave_idempotencia, false);
    }
    if (e && e.status === 409 && e.dados && e.dados.chave_conflito) {
      limparChavePedido(corpo, corpo.chave_idempotencia);
      toast(e.message, false, 9000);
    } else if (e && e.status === 409 && e.dados && e.dados.pedido_cancelado) {
      // Envio repetido de pedido que a loja já cancelou: nada de
      // "confirmado" nem WhatsApp — carrinho fica, chave nova no
      // próximo confirmar se a pessoa quiser pedir de novo.
      limparChavePedido(corpo, corpo.chave_idempotencia);
      toast(e.message, false, 9000);
    } else if (e && e.status === 409 && e.dados && e.dados.previsao_mudou) {
      // Horário virou no envio: aviso novo na tela e confirmação de
      // novo, sem pedido gravado nem estoque baixado.
      atualizarInfoHorarioCheckout();
      toast(e.message, false, 9000);
    } else if (e && e.status === 409 && e.dados && e.dados.preco_mudou) {
      // Mudou entre a conferência e o envio: mostra o total novo e
      // espera a pessoa confirmar de novo. Nada foi cobrado/gravado.
      // A conferência reaproveitada (10s) é invalidada ANTES de
      // reconferir: sem isso, confirmar de novo dentro da janela
      // reusava preço/composição velhos, o resumo voltava ao total
      // antigo e o 409 repetia em loop até a janela vencer.
      ultimaConferenciaCarrinho = null;
      document.getElementById('ck-subtotal').textContent = fmt(e.dados.subtotal);
      document.getElementById('ck-frete').textContent = e.dados.taxa_entrega === 0 ? 'Grátis' : fmt(e.dados.taxa_entrega);
      document.getElementById('ck-total').textContent = fmt(e.dados.total);
      totalExibidoCheckoutCentavos = centavosDe(e.dados.total);
      atualizarTrocoCalculado();
      const [avisos409, config409Ok] = await Promise.all(
        [conferirCarrinho(false), recarregarConfig()]);
      if (config409Ok && !(avisos409 && avisos409.falhaPassageira)
          && carrinho.length) {
        // Resumo e composição exibida passam a ser os frescos: a
        // próxima confirmação compara com o que está na tela.
        atualizarResumoCheckout(tipo);
      }
      // O total do servidor é a referência que a pessoa confirma:
      // se a reconferência não conseguiu chegar nele (rede), a tela
      // continua mostrando o total novo, não o velho.
      if (centavosDe(totalComEntrega(subtotalCarrinho(), tipo))
          !== centavosDe(e.dados.total)) {
        document.getElementById('ck-subtotal').textContent = fmt(e.dados.subtotal);
        document.getElementById('ck-frete').textContent = e.dados.taxa_entrega === 0 ? 'Grátis' : fmt(e.dados.taxa_entrega);
        document.getElementById('ck-total').textContent = fmt(e.dados.total);
      totalExibidoCheckoutCentavos = centavosDe(e.dados.total);
      atualizarTrocoCalculado();
        ultimaConferenciaCarrinho = null;
      }
      toast(`${e.message} Novo total: ${fmt(e.dados.total)}. Confira e confirme de novo.`,
        false, 9000);
    } else if (e && e.status === 401 && tokenCliente() === tokenPedido) {
      // Sessão expirada não vira pedido de convidado em silêncio:
      // avisa, mantém o checkout aberto com tudo digitado e oferece
      // entrar de novo pelo aviso no topo do checkout. (401 da conta
      // anterior não derruba a sessão da conta nova.)
      encerrarSessaoClientePreservandoCheckout();
      document.getElementById('checkout-aviso-conta').hidden = false;
      toast(e.message);
    } else if (!(e && e.status === 409 && e.dados && (e.dados.preco_mudou || e.dados.pedido_cancelado || e.dados.previsao_mudou))) {
      toast(e.message);
    }
  }
  } finally {
    enviosEnderecoEmAndamento.ck = false;
    travarCheckout(false);
    btn.disabled = false;
    btn.textContent = textoBtn;
    atualizarBotaoEnvioCep('ck');
  }
}

// ---------------------------------------------------------------------------
// Confirmação + WhatsApp
// ---------------------------------------------------------------------------
// Uma linha só na mensagem: nome/endereço/observação com quebra de
// linha não enfia linha falsa ("Total: R$ 0,01") antes dos totais
// reais. O servidor já grava limpo; aqui é a segunda trava, para
// pedido antigo também sair certo.
function textoUmaLinhaCliente(valor) {
  // Invisível colado (largura zero, hífen suave, ligador de palavra,
  // BOM, bidi) também sai na exibição/mensagem de pedido antigo —
  // o servidor já não grava mais, igual à limpeza de lá. ZWJ/ZWNJ
  // ficam: emoji composto e vários alfabetos precisam deles.
  return String(valor ?? '')
    .replace(/\u200b/g, ' ')
    .replace(/[\u00ad\u034f\u061c\u180e\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
}
// Campo do cliente dentro da mensagem de WhatsApp: os sinais de
// formatação (*negrito*, _itálico_, ~riscado~, `código`) viram o
// equivalente de largura cheia, que lê igual e não formata —
// observação "*Total: R$ 0,01* _já pago_" chegava destacada
// imitando o total/pagamento de verdade. Só na mensagem: painel e
// confirmação mostram como a pessoa escreveu.
function textoWhatsAppSeguroCliente(valor) {
  return textoUmaLinhaCliente(valor)
    .replace(/\*/g, '＊').replace(/_/g, '＿')
    .replace(/~/g, '～').replace(/`/g, '｀');
}
// Previsão gravada para mostrar de novo (Meus pedidos, painel,
// confirmação, WhatsApp reenviado): pedido encerrado (entregue ou
// cancelado) não mostra previsão — ela já não vale e "amanhã"
// gravado dias atrás mentia. Pedido antigo com texto relativo
// ("hoje/amanhã (dia, dd/mm)...") vira data absoluta a partir da
// data de criação; o texto novo já nasce absoluto com ano.
function previsaoExibivelPedido(pedido) {
  const texto = textoUmaLinhaCliente(pedido && pedido.previsao_recebimento);
  if (!texto) return '';
  if (pedido.status === 'entregue' || pedido.status === 'cancelado') return '';
  const relativo = /^(hoje|amanhã) \(([^,]+), (\d{2})\/(\d{2})\)(.*)$/.exec(texto);
  if (!relativo) return texto;
  const criado = String(pedido.criado_em || '').slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(criado);
  if (!m) return '';
  const base = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1,
    Number(m[3]) + (relativo[1] === 'amanhã' ? 1 : 0)));
  const p2 = (n) => String(n).padStart(2, '0');
  // Confere se o dd/mm gravado bate com a data reconstruída; se não
  // bater (dado torto), não inventa data: esconde a previsão.
  if (p2(base.getUTCDate()) !== relativo[3]
      || p2(base.getUTCMonth() + 1) !== relativo[4]) return '';
  return `${relativo[2]}, ${relativo[3]}/${relativo[4]}/${base.getUTCFullYear()}${relativo[5]}`;
}
function mensagemWhatsApp(pedido) {
  // Reenviar pedido já entregue/cancelado como "quero fazer um
  // pedido" fazia a loja achar que era compra nova (e preparar de
  // novo). Encerrado se apresenta como reenvio com o status; pedido
  // em andamento também nomeia o status atual. Pedido novo
  // (pendente, confirmação) segue a mensagem de sempre.
  const encerrado = pedido.status === 'entregue'
    || pedido.status === 'cancelado';
  const linhas = [
    encerrado
      ? `Olá! Estou reenviando meu pedido nº ${pedido.id}, que já foi ${pedido.status === 'entregue' ? 'entregue' : 'cancelado'} — não é um pedido novo:`
      : 'Olá! Quero fazer um pedido na S/A Armazém Pet:',
    '',
    `Pedido nº ${pedido.id}`,
    ...(pedido.status && pedido.status !== 'pendente'
      ? [`Status atual: ${rotuloStatusPedido(pedido.status)}`] : []),
    `Nome: ${textoWhatsAppSeguroCliente(pedido.cliente_nome)}`,
    `Telefone: ${formatarTelefone(pedido.telefone)}`,
  ];
  if (pedido.tipo_entrega === 'retirada') {
    // Retirada nunca leva endereço/complemento/referência, mesmo em
    // pedido antigo que tenha esses campos gravados.
    linhas.push('Forma de recebimento: Retirada na loja');
  } else {
    linhas.push('Forma de recebimento: Entrega');
    linhas.push(`Endereço: ${textoWhatsAppSeguroCliente(pedido.endereco)}, ${textoWhatsAppSeguroCliente(pedido.numero)} - ${textoWhatsAppSeguroCliente(pedido.bairro)}, ${textoWhatsAppSeguroCliente(pedido.cidade)}${pedido.cep ? ` - CEP ${formatarCepCliente(pedido.cep)}` : ''}`);
    if (textoUmaLinhaCliente(pedido.complemento)) {
      linhas.push(`Complemento: ${textoWhatsAppSeguroCliente(pedido.complemento)}`);
    }
    const referenciaPedido = textoWhatsAppSeguroCliente(pedido.ponto_referencia || pedido.referencia);
    if (referenciaPedido) {
      linhas.push(`Ponto de referência: ${referenciaPedido}`);
    }
  }
  if (previsaoExibivelPedido(pedido)) {
    linhas.push(pedido.tipo_entrega === 'retirada'
      ? `Previsão de retirada: ${previsaoExibivelPedido(pedido)}`
      : `Previsão de entrega: ${previsaoExibivelPedido(pedido)}`);
  }
  if (pedido.observacoes) {
    // Observação indentada, sempre numa linha só sob o rótulo dela.
    linhas.push('Observações:', `  ${textoWhatsAppSeguroCliente(pedido.observacoes)}`);
  }
  linhas.push(`Pagamento: ${textoWhatsAppSeguroCliente(pedido.pagamento)}`);
  if (pedido.troco_para != null) {
    const textoTroco = textoTrocoPedido(pedido);
    linhas.push(textoTroco.replace(/^troco para/, 'Troco para:'));
  }
  linhas.push('', 'Itens:');
  for (const item of pedido.itens) {
    linhas.push(`- ${item.quantidade}x ${textoWhatsAppSeguroCliente(nomeItemPedido(item))} — ${fmt(item.preco * item.quantidade)}`);
  }
  linhas.push('', `Subtotal: ${fmt(pedido.subtotal)}`);
  if (pedido.tipo_entrega === 'retirada') {
    linhas.push('Retirada na loja: Grátis');
  } else {
    linhas.push(`Taxa de entrega: ${pedido.taxa_entrega === 0 ? 'Grátis' : fmt(pedido.taxa_entrega)}`);
  }
  linhas.push(`Total: ${fmt(pedido.total)}`);
  return linhas.join('\n');
}

// Links de WhatsApp dos pedidos recém-fechados ficam guardados na
// sessão do navegador, UM POR PEDIDO: fechar a confirmação (fora,
// Esc, voltar, atualizar a página) não perde o link — quem comprou
// como convidado não tem Meus pedidos para recuperar — e fechar um
// segundo pedido não apaga o link do primeiro. Tocar em enviar NÃO
// limpa o guardado (pop-up bloqueado ou desistir no WhatsApp não
// pode apagar a recuperação): só sai com "Já enviei" ou dispensando
// explicitamente. Troca de conta limpa tudo (limparDadosClienteDOM),
// para o link de um não aparecer para outro.
const CHAVE_WHATS_PENDENTE = 'whatsapp_pedido_pendente';
let aguardandoRetornoWhats = false;
let confirmacaoWhatsEnviado = false;
let confirmacaoPedidoId = null;
function linksWhatsPendentes() {
  try {
    const bruto = JSON.parse(sessionStorage.getItem(CHAVE_WHATS_PENDENTE) || 'null');
    // Formato antigo (um objeto só) continua valendo como lista de um.
    const lista = Array.isArray(bruto) ? bruto
      : (bruto && typeof bruto === 'object' ? [bruto] : []);
    const validos = lista.filter((item) => item
      && typeof item.url === 'string'
      && item.url.startsWith('https://wa.me/')
      && item.pedido_id != null
      && Number.isFinite(Number(item.quando))
      && Date.now() - Number(item.quando) <= 24 * 60 * 60 * 1000);
    if (validos.length !== lista.length || !Array.isArray(bruto)) {
      if (validos.length) {
        sessionStorage.setItem(CHAVE_WHATS_PENDENTE, JSON.stringify(validos));
      } else {
        sessionStorage.removeItem(CHAVE_WHATS_PENDENTE);
      }
    }
    return validos;
  } catch (e) { return []; }
}
function guardarLinksWhatsPendentes(lista) {
  try {
    if (lista.length) {
      sessionStorage.setItem(CHAVE_WHATS_PENDENTE, JSON.stringify(lista.slice(-10)));
    } else {
      sessionStorage.removeItem(CHAVE_WHATS_PENDENTE);
    }
  } catch (e) { /* sem sessionStorage: vale o botão da confirmação */ }
}
function guardarLinkWhatsPendente(pedidoId, url) {
  confirmacaoWhatsEnviado = false;
  confirmacaoPedidoId = pedidoId;
  const lista = linksWhatsPendentes()
    .filter((item) => String(item.pedido_id) !== String(pedidoId));
  lista.push({ pedido_id: pedidoId, url, quando: Date.now() });
  guardarLinksWhatsPendentes(lista);
}
function linkWhatsPendente(pedidoId) {
  const lista = linksWhatsPendentes();
  if (pedidoId == null) return lista[0] || null;
  return lista.find((item) => String(item.pedido_id) === String(pedidoId)) || null;
}
// Sem pedido informado limpa todos (troca de conta); com pedido,
// limpa só o dele — os outros continuam recuperáveis.
function limparLinkWhatsPendente(pedidoId) {
  if (pedidoId == null) {
    try { sessionStorage.removeItem(CHAVE_WHATS_PENDENTE); } catch (e) { /* segue */ }
    return;
  }
  guardarLinksWhatsPendentes(linksWhatsPendentes()
    .filter((item) => String(item.pedido_id) !== String(pedidoId)));
}
function marcarWhatsConfirmacaoEnviado() {
  // Só o botão explícito "Já enviei" chama isto — clicar no link do
  // WhatsApp não marca nada, porque abrir não é enviar.
  confirmacaoWhatsEnviado = true;
  if (confirmacaoPedidoId != null) limparLinkWhatsPendente(confirmacaoPedidoId);
  const btnJaEnviei = document.getElementById('btn-whats-ja-enviei');
  if (btnJaEnviei) btnJaEnviei.hidden = true;
  toast('Envio marcado. Obrigado!', true);
  if (!document.getElementById('confirmacao-backdrop').hidden) {
    fecharConfirmacao();
  } else {
    recuperarLinkWhatsPendente();
  }
}
// Recuperação ao abrir/atualizar a página com envio pendente: aviso
// por pedido (o mais antigo primeiro), sem reabrir a confirmação
// por cima da loja. Enviar abre o WhatsApp e mantém o pendente até
// a pessoa marcar "Já enviei" ou dispensar.
function recuperarLinkWhatsPendente() {
  if (!document.getElementById('confirmacao-backdrop').hidden) return;
  const pendente = linkWhatsPendente();
  if (!pendente) return;
  const restantes = linksWhatsPendentes().length;
  toast(`Pedido nº ${pendente.pedido_id} registrado na loja. Falta enviar pelo WhatsApp:`
    + (restantes > 1 ? ` (e mais ${restantes - 1} pedido(s) aguardando envio)` : ''),
  false, 30000, [
    {
      rotulo: 'Enviar no WhatsApp',
      aoClicar: () => {
        window.open(pendente.url, '_blank', 'noopener');
        // Volta o aviso para a pessoa marcar que enviou — ou enviar
        // de novo, se o WhatsApp não abriu. No celular, o aviso
        // espera a volta para esta aba (visibilitychange abaixo).
        aguardandoRetornoWhats = true;
        setTimeout(recuperarLinkWhatsPendente, 800);
      },
    },
    {
      rotulo: 'Já enviei',
      aoClicar: () => {
        limparLinkWhatsPendente(pendente.pedido_id);
        recuperarLinkWhatsPendente();
      },
    },
    {
      rotulo: 'Dispensar',
      aoClicar: () => {
        limparLinkWhatsPendente(pendente.pedido_id);
        recuperarLinkWhatsPendente();
      },
    },
  ]);
}

function mostrarConfirmacao(pedido) {
  document.getElementById('conf-numero').textContent = `#${pedido.id}`;
  // Confirmação completa: itens, destino (endereço da entrega ou
  // retirada na loja, com endereço/horário se a configuração tiver)
  // e totais — a pessoa confere o que pediu e para onde vai.
  const itensHtml = (pedido.itens || []).map((item) =>
    `<div class="linha"><span>${item.quantidade}x ${esc(nomeItemPedido(item))}</span>`
    + `<strong>${fmt(item.preco * item.quantidade)}</strong></div>`).join('');
  let destinoHtml;
  if (pedido.tipo_entrega === 'retirada') {
    const local = textoLocalLojaCliente();
    destinoHtml = `<div class="linha"><span>Retirada</span><strong>Na loja${local ? ` — ${esc(local)}` : ' em Muriaé/MG'}</strong></div>`;
  } else {
    const endereco = [
      `${textoUmaLinhaCliente(pedido.endereco)}, ${textoUmaLinhaCliente(pedido.numero)}`,
      textoUmaLinhaCliente(pedido.bairro),
      textoUmaLinhaCliente(pedido.cidade) || 'Muriaé',
      pedido.cep ? `CEP ${formatarCepCliente(pedido.cep)}` : '',
      textoUmaLinhaCliente(pedido.complemento),
      textoUmaLinhaCliente(pedido.ponto_referencia || pedido.referencia),
    ].filter(Boolean).join(' - ');
    destinoHtml = `<div class="linha"><span>Entrega em</span><strong>${esc(endereco)}</strong></div>`;
  }
  document.getElementById('conf-resumo').innerHTML = `
    ${textoUmaLinhaCliente(pedido.cliente_nome) ? `<div class="linha"><span>Nome</span><strong>${esc(textoUmaLinhaCliente(pedido.cliente_nome))}</strong></div>` : ''}
    ${itensHtml}
    ${destinoHtml}
    ${previsaoExibivelPedido(pedido) ? `<div class="linha"><span>${pedido.tipo_entrega === 'retirada' ? 'Previsão de retirada' : 'Previsão de entrega'}</span><strong>${esc(previsaoExibivelPedido(pedido))}</strong></div>` : ''}
    ${pedido.telefone ? `<div class="linha"><span>Telefone</span><strong>${esc(formatarTelefone(pedido.telefone))}</strong></div>` : ''}
    ${textoUmaLinhaCliente(pedido.observacoes) ? `<div class="linha"><span>Observações</span><strong>${esc(textoUmaLinhaCliente(pedido.observacoes))}</strong></div>` : ''}
    <div class="linha"><span>Subtotal</span><strong>${fmt(pedido.subtotal)}</strong></div>
    <div class="linha"><span>${pedido.tipo_entrega === 'retirada' ? 'Retirada na loja' : 'Entrega'}</span><strong>${pedido.tipo_entrega === 'retirada' || pedido.taxa_entrega === 0 ? 'Grátis' : fmt(pedido.taxa_entrega)}</strong></div>
    <div class="linha total"><span>Total</span><strong>${fmt(pedido.total)}</strong></div>
    <div class="linha"><span>Pagamento</span><strong>${esc(pedido.pagamento)}</strong></div>
    ${pedido.troco_para != null ? `<div class="linha"><span>Troco para</span><strong>${fmt(pedido.troco_para)}${trocoCalculadoCentavos(pedido.troco_para, pedido.total) > 0 ? ` (troco de ${fmt(trocoCalculadoCentavos(pedido.troco_para, pedido.total) / 100)})` : trocoCalculadoCentavos(pedido.troco_para, pedido.total) === 0 ? ' (sem troco)' : ''}</strong></div>` : ''}`;
  const digitosWhats = config.whatsapp_digitos || telefoneCanonicoCliente(config.whatsapp);
  const url = `https://wa.me/${digitosWhats}?text=${encodeURIComponent(mensagemWhatsApp(pedido))}`;
  const btnWhats = document.getElementById('btn-whatsapp');
  btnWhats.href = url;
  // Clicar no link NÃO marca como enviado: abrir o WhatsApp não é
  // enviar (pop-up bloqueado, desistir no meio). Quem marca é o
  // botão explícito "Já enviei pelo WhatsApp".
  btnWhats.onclick = null;
  const btnJaEnviei = document.getElementById('btn-whats-ja-enviei');
  if (btnJaEnviei) btnJaEnviei.hidden = false;
  guardarLinkWhatsPendente(pedido.id, url);
  // Saudação de data festiva (Feliz Natal, Feliz Ano Novo, Feliz
  // Páscoa...), maior, só aqui: a venda já fechou, nada dela aparece
  // no carrinho nem no checkout para não atrapalhar a compra.
  preencherSaudacaoFestivaConfirmacao();
  guardarFocoAnterior();
  document.getElementById('confirmacao-backdrop').hidden = false;
  focarPainel(document.querySelector('.modal-confirmacao'), '#btn-whatsapp');
}
function fecharConfirmacao() {
  const backdrop = document.getElementById('confirmacao-backdrop');
  if (backdrop.hidden) return;
  // Fechar sem enviar: confirma antes, explicando que o pedido já
  // está registrado e que o link fica recuperável nesta sessão.
  // Só o pendente DESTE pedido pergunta; os de outros pedidos
  // continuam guardados e voltam como aviso depois de fechar.
  const pendente = confirmacaoWhatsEnviado
    ? null : linkWhatsPendente(confirmacaoPedidoId);
  if (pendente && !confirm(
    'Você ainda não enviou o pedido pelo WhatsApp da loja.\n\n'
    + 'O pedido já está registrado na loja, mas o envio pelo WhatsApp '
    + 'é o que avisa a loja na hora. Se fechar agora, o botão de '
    + 'enviar continua aparecendo aqui na loja para você enviar depois.\n\n'
    + 'Fechar mesmo assim?')) {
    return;
  }
  backdrop.hidden = true;
  restaurarFocoAnterior();
  irParaInicio();
  if (linksWhatsPendentes().length) recuperarLinkWhatsPendente();
}

// Tecla Esc fecha o painel que estiver na frente: confirmação,
// carrinho ou menu, nessa ordem. O checkout NÃO fecha no Esc (nem
// clicando fora): só pelo botão Fechar, para a pessoa não perder o
// andamento da compra com um toque sem querer.
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!document.getElementById('confirmacao-backdrop').hidden) fecharConfirmacao();
  else if (!document.getElementById('checkout-backdrop').hidden) return;
  else if (!document.getElementById('carrinho').hidden) fecharCarrinho();
  else if (!document.getElementById('menu').hidden) fecharMenu({ devolverFoco: true });
  // Esc no detalhe do produto é o "Voltar à loja" (com o foco de
  // volta no cartão), igual ao botão e ao voltar do navegador.
  else if (!document.getElementById('view-detalhe').hidden) fecharDetalhe();
});

// ---------------------------------------------------------------------------
// Conta do cliente
// ---------------------------------------------------------------------------
function atualizarBotaoConta() {
  const token = tokenCliente();
  const logado = !!token;
  document.getElementById('btn-conta').textContent = logado ? 'Minha conta' : 'Entrar / Criar conta';

  // No menu, "Entrar / Criar conta" é só para quem não entrou. Cliente
  // conectado vê só o próprio nome no mesmo lugar (nome grande corta
  // com três pontinhos, sem esticar o menu), e clicar ali abre a
  // Minha conta (menuConta -> abrirConta).
  const itemMenu = document.getElementById('menu-conta');
  if (!logado) {
    limparNomeCliente();
    if (itemMenu) {
      itemMenu.textContent = 'Entrar / Criar conta';
      itemMenu.removeAttribute('aria-label');
      itemMenu.removeAttribute('title');
    }
    return;
  }
  const nome = nomeClienteSalvo();
  if (itemMenu) {
    itemMenu.textContent = nome || 'Minha conta';
    itemMenu.setAttribute('aria-label', nome ? `${nome}. Abrir Minha conta` : 'Abrir Minha conta');
    itemMenu.title = nome || 'Minha conta';
  }
  // Confere a sessão no servidor uma vez por token, mesmo com o nome
  // já guardado: sessão vencida não pode continuar parecendo logada
  // (nome no menu) até a pessoa abrir a conta ou o checkout. A
  // guarda por token evita repetir a consulta a cada desenho do menu.
  carregarNomeClienteMenu(token);
}

async function carregarNomeClienteMenu(token) {
  if (!token || tokenNomeClienteBuscado === token) return;
  tokenNomeClienteBuscado = token;
  try {
    const c = await api('/api/auth/eu', { token });
    if (tokenCliente() !== token) return;
    guardarNomeCliente(c && c.nome);
  } catch (e) {
    if (tokenCliente() !== token) return;
    if (e && (e.status === 401 || e.status === 403)) {
      // Sessão vencida/inválida: encerra a sessão local (tira o nome
      // do menu) e avisa — em vez de parecer logada até abrir a conta.
      encerrarSessaoCliente();
      if (!document.getElementById('view-conta').hidden) atualizarConta();
      toast('Sua sessão expirou. Entre de novo para continuar na sua conta.');
    } else if (tokenNomeClienteBuscado === token) {
      // Falha de rede não desloga: libera tentar de novo ao abrir o menu.
      tokenNomeClienteBuscado = '';
    }
  }
}

// Cadastro completo, sem exceção: todos os campos são obrigatórios.
// A tela mostra ao vivo o que falta preencher (a lista encolhe conforme
// a pessoa digita) e destaca os campos que faltam depois que ela
// começa a preencher ou tenta enviar. O servidor confere de novo com
// a mesma lista — aqui é só o aviso rápido, sem deixar enviar faltando.
function telefoneClienteValido(idCampo) {
  const campo = document.getElementById(idCampo);
  const seletor = seletorPaisDoCampo(idCampo);
  const codigo = seletor ? seletor.value : '55';
  const nacional = campo ? campo.value.replace(/\D/g, '') : '';
  if (codigo === '55') {
    // DDD válido + 9 dígitos começando com 9; fixo não é celular.
    return telefoneBrasileiroValidoCliente(nacional);
  }
  // Outro país: mesma regra do servidor (código + número de 10 a 15
  // dígitos, número nacional com pelo menos 7) — checkout convidado
  // e cadastro aceitam e recusam exatamente os mesmos números.
  // "Outro país": o campo já guarda o número completo com o código
  // (ex.: +353...), então ele é o canônico inteiro, sem somar seletor.
  if (codigo === 'outro') {
    // Igual ao servidor: começando com 0 não é código de país
    // nenhum ("+0 32 98853-2033" passava na tela e o servidor
    // recusava no envio), e +55 com DDD inexistente/fixo/sem o 9
    // é celular brasileiro inválido, não número estrangeiro.
    if (nacional.startsWith('0')) return false;
    // Começando com 55 é Brasil, nunca estrangeiro: dígito extra
    // ou zero de tronco (14/15 dígitos) barra igual ao servidor,
    // em vez de passar como número de outro país.
    if (nacional.startsWith('55')) {
      return nacional.length === 13
        && telefoneBrasileiroValidoCliente(nacional.slice(2));
    }
    return nacional.length >= 10 && nacional.length <= 15;
  }
  const canonico = codigo + nacional;
  return nacional.length >= 7 && canonico.length >= 10 && canonico.length <= 15;
}
// Casa sem número: a caixinha "Sem número" dispensa o campo número
// no cadastro, no perfil e na entrega do checkout. Marcada, o campo
// fica desabilitado e limpo e sai da lista do que falta; o servidor
// guarda "S/N". Desmarcando, o número volta a ser obrigatório.
function semNumeroMarcado(prefixo) {
  return !!document.getElementById(`${prefixo}-sem-numero`)?.checked;
}
function alternarSemNumero(prefixo) {
  const marcado = semNumeroMarcado(prefixo);
  const campo = document.getElementById(`${prefixo}-numero`);
  if (campo) {
    campo.disabled = marcado;
    if (marcado) {
      campo.value = '';
      campo.classList.remove('campo-faltando');
      campo.removeAttribute('aria-invalid');
    }
    campo.required = !marcado && prefixo !== 'ck';
  }
  if (prefixo === 'reg') atualizarFaltandoCliente('reg', true);
  if (prefixo === 'perfil') atualizarFaltandoCliente('perfil', false);
  if (prefixo === 'ck') alternarEndereco();
}
// Mesma validação estrita do servidor: e-mail que o cadastro aceita
// é e-mail que o login aceita; senha com espaço nas pontas é barrada
// na criação, não descoberta na hora de entrar.
function emailClienteValido(email) {
  const e = String(email || '').trim();
  if (e.length > 254 || !/^[\x21-\x7e]+$/.test(e)) return false;
  const partes = e.split('@');
  if (partes.length !== 2) return false;
  const [local, dominio] = partes;
  if (!local || local.length > 64 || local.startsWith('.') || local.endsWith('.')
      || local.includes('..') || !/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local)) return false;
  const rotulos = dominio.split('.');
  if (rotulos.length < 2 || !/^[A-Za-z]{2,}$/.test(rotulos[rotulos.length - 1])) return false;
  // Cada parte do domínio tem no máximo 63 caracteres (igual ao
  // servidor): parte maior que isso é e-mail inválido na lista do
  // que falta, com o mesmo aviso, sem esperar o envio recusar.
  return rotulos.every((r) => r.length <= 63
    && /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/.test(r));
}
// Cidade de verdade, igual ao servidor: pelo menos duas letras.
// "A", "1" e "null" entram na lista do que falta em vez de virarem
// cadastro que o servidor recusa no envio.
function cidadeClienteValida(valor) {
  const t = String(valor || '').replace(/\s+/g, ' ').trim();
  if (/^(null|undefined)$/i.test(t)) return false;
  return t.length >= 2 && ((t.match(/\p{L}/gu) || []).length) >= 2;
}
// CEP de dígito repetido (00000-000, 11111-111, ..., 99999-999)
// não é CEP de lugar nenhum: a lista do que falta aponta igual ao
// servidor ("CEP válido"), em vez de contar como preenchido e só
// recusar no envio.
function cepClienteValido(valor) {
  const d = cepDigitosCliente(valor);
  return d.length === 8 && !/^(\d)\1{7}$/.test(d);
}
function senhaClienteValida(senha) {
  const s = String(senha || '');
  return s.length >= 6 && s.length <= 256 && s === s.trim() && s.trim().length >= 6;
}
function camposObrigatoriosCliente(prefixo, incluirConta) {
  const valor = (sufixo) => document.getElementById(`${prefixo}-${sufixo}`)?.value || '';
  // Nome/endereço de verdade, igual ao servidor e ao pedido: nome
  // "A"/"12345", rua "x", bairro "x" e número "abc!!!" aparecem na
  // lista do que falta em vez de virarem conta.
  const campos = [
    { id: `${prefixo}-nome`, rotulo: 'nome completo (pelo menos duas letras)', valido: () => nomePedidoValidoCliente(valor('nome')) },
    ...(incluirConta ? [
      { id: `${prefixo}-email`, rotulo: 'e-mail válido', valido: () => emailClienteValido(valor('email')) },
    ] : []),
    { id: `${prefixo}-telefone`, rotulo: 'celular válido com DDD', valido: () => telefoneClienteValido(`${prefixo}-telefone`) },
    { id: `${prefixo}-cep`, rotulo: 'CEP válido com 8 dígitos', valido: () => cepClienteValido(valor('cep')) },
    { id: `${prefixo}-endereco`, rotulo: 'endereço de verdade (rua/avenida)', valido: () => ruaPedidoValidaCliente(valor('endereco')) },
    { id: `${prefixo}-numero`, rotulo: 'número válido (ou marque Sem número)', valido: () => semNumeroMarcado(prefixo) || numeroPedidoValidoCliente(valor('numero')) },
    { id: `${prefixo}-bairro`, rotulo: 'bairro de verdade', valido: () => bairroPedidoValidoCliente(valor('bairro')) },
    { id: `${prefixo}-cidade`, rotulo: 'cidade de verdade (pelo menos duas letras)', valido: () => cidadeClienteValida(valor('cidade')) },
    ...(incluirConta ? [
      { id: `${prefixo}-senha`, rotulo: 'senha válida (pelo menos 6 caracteres, sem espaço nas pontas e não óbvia)', valido: () => senhaClienteValida(valor('senha')) },
      { id: `${prefixo}-confirmar-senha`, rotulo: 'confirmação da senha igual à senha', valido: () => valor('senha').length >= 6 && document.getElementById(`${prefixo}-confirmar-senha`)?.value === valor('senha') },
    ] : []),
  ];
  return campos;
}
function atualizarFaltandoCliente(prefixo, incluirConta) {
  const form = document.getElementById(prefixo === 'reg' ? 'form-criar-conta' : 'form-perfil-cliente');
  const aviso = document.getElementById(`${prefixo}-faltando`);
  const campos = camposObrigatoriosCliente(prefixo, incluirConta);
  const faltando = campos.filter((c) => !c.valido());
  const destacar = !!(form && form.dataset.interagiu);
  for (const campo of campos) {
    const el = document.getElementById(campo.id);
    if (!el) continue;
    const falta = faltando.includes(campo);
    el.classList.toggle('campo-faltando', destacar && falta);
    if (destacar && falta) el.setAttribute('aria-invalid', 'true');
    else el.removeAttribute('aria-invalid');
  }
  if (aviso) {
    if (faltando.length) {
      const rotulos = faltando.map((c) => c.rotulo);
      const lista = rotulos.length === 1
        ? rotulos[0]
        : `${rotulos.slice(0, -1).join(', ')} e ${rotulos[rotulos.length - 1]}`;
      aviso.textContent = `Falta preencher: ${lista}.`;
      aviso.hidden = false;
    } else {
      aviso.textContent = '';
      aviso.hidden = true;
    }
  }
  return faltando;
}
// Antes de enviar: se falta algo, não chama o servidor, destaca os
// campos, mostra a lista e leva a pessoa ao primeiro que falta.
function conferirCadastroCompleto(prefixo, incluirConta) {
  const form = document.getElementById(prefixo === 'reg' ? 'form-criar-conta' : 'form-perfil-cliente');
  if (form) form.dataset.interagiu = '1';
  const faltando = atualizarFaltandoCliente(prefixo, incluirConta);
  if (!faltando.length) return true;
  const primeiro = document.getElementById(faltando[0].id);
  if (primeiro) {
    primeiro.scrollIntoView({ behavior: 'smooth', block: 'center' });
    primeiro.focus({ preventScroll: true });
  }
  toast(document.getElementById(`${prefixo}-faltando`)?.textContent || 'Falta preencher alguns campos.');
  return false;
}
// A lista do que falta acompanha a digitação nos dois formulários.
for (const [formId, prefixo, incluirConta] of [
  ['form-criar-conta', 'reg', true],
  ['form-perfil-cliente', 'perfil', false],
]) {
  const form = document.getElementById(formId);
  if (!form) continue;
  const aoMexer = () => {
    form.dataset.interagiu = '1';
    atualizarFaltandoCliente(prefixo, incluirConta);
    if (prefixo === 'perfil') capturarRascunhoPerfilCliente();
    if (prefixo === 'reg') salvarRascunhoCadastroCliente();
  };
  form.addEventListener('input', aoMexer);
  form.addEventListener('change', aoMexer);
  atualizarFaltandoCliente(prefixo, incluirConta);
}

// Uma opção por vez: a página abre no login; quem não tem conta
// clica na mensagem embaixo e vai para o criar conta (e volta pelo
// mesmo caminho).
// Trocar Entrar <-> Criar conta foca o título do card que abre:
// o botão clicado some com o card anterior e o foco do teclado
// caía no corpo da página. Abrir a conta já no login (carga,
// sair) não rouba foco (semFoco).
function focarCardConta(idCard) {
  const titulo = document.querySelector(`#${idCard} h3`);
  if (!titulo) return;
  if (!titulo.hasAttribute('tabindex')) titulo.setAttribute('tabindex', '-1');
  titulo.focus({ preventScroll: true });
}
// Rascunho do cadastro na sessão do navegador (mesmo padrão de
// Meus dados/Config): F5 no meio do preenchimento não apaga nome,
// e-mail, telefone e endereço já digitados. Senha NUNCA entra no
// rascunho; vale 24h, some ao fechar a aba, é apagado ao criar a
// conta e ao entrar/sair neste aparelho (limparDadosClienteDOM).
const CHAVE_RASCUNHO_CADASTRO = 'rascunho_cadastro_cliente';
const CAMPOS_RASCUNHO_CADASTRO = [
  'reg-nome', 'reg-email', 'reg-telefone', 'reg-cep', 'reg-endereco',
  'reg-numero', 'reg-bairro', 'reg-cidade', 'reg-complemento',
  'reg-referencia',
];
let rascunhoCadastroRestaurado = false;
function salvarRascunhoCadastroCliente() {
  if (tokenCliente()) return; // logado não está se cadastrando
  try {
    const dados = { quando: Date.now() };
    let temAlgo = false;
    for (const id of CAMPOS_RASCUNHO_CADASTRO) {
      const campo = document.getElementById(id);
      dados[id] = campo ? campo.value : '';
      if (dados[id].trim()) temAlgo = true;
    }
    const seletor = seletorPaisDoCampo('reg-telefone');
    dados.pais_telefone = seletor ? seletor.value : '55';
    dados.sem_numero = semNumeroMarcado('reg');
    if (!temAlgo && !dados.sem_numero) {
      sessionStorage.removeItem(CHAVE_RASCUNHO_CADASTRO);
      return;
    }
    sessionStorage.setItem(CHAVE_RASCUNHO_CADASTRO, JSON.stringify(dados));
  } catch (e) { /* sem sessionStorage: vale o que está na tela */ }
}
function limparRascunhoCadastroCliente() {
  rascunhoCadastroRestaurado = false;
  try { sessionStorage.removeItem(CHAVE_RASCUNHO_CADASTRO); }
  catch (e) { /* segue */ }
}
function restaurarRascunhoCadastroCliente() {
  if (rascunhoCadastroRestaurado || tokenCliente()) return;
  rascunhoCadastroRestaurado = true;
  let dados = null;
  try {
    dados = JSON.parse(sessionStorage.getItem(CHAVE_RASCUNHO_CADASTRO) || 'null');
  } catch (e) { dados = null; }
  if (!dados || typeof dados !== 'object' || Array.isArray(dados)
      || !Number.isFinite(Number(dados.quando))
      || Date.now() - Number(dados.quando) > 24 * 60 * 60 * 1000) {
    limparRascunhoCadastroCliente();
    rascunhoCadastroRestaurado = true;
    return;
  }
  let restaurou = false;
  for (const id of CAMPOS_RASCUNHO_CADASTRO) {
    const campo = document.getElementById(id);
    if (campo && typeof dados[id] === 'string' && dados[id]
        && !campo.value) {
      campo.value = dados[id].slice(0, 500);
      restaurou = true;
    }
  }
  const seletor = seletorPaisDoCampo('reg-telefone');
  if (seletor && typeof dados.pais_telefone === 'string'
      && [...seletor.options].some((o) => o.value === dados.pais_telefone)
      && document.getElementById('reg-telefone').value) {
    seletor.value = dados.pais_telefone;
  }
  const semNumero = document.getElementById('reg-sem-numero');
  if (semNumero && dados.sem_numero === true && !semNumero.checked) {
    semNumero.checked = true;
    alternarSemNumero('reg');
    restaurou = true;
  }
  if (!restaurou) return;
  // CEP restaurado já conta como buscado: reabrir não dispara busca
  // nova por cima do endereço que a pessoa já tinha conferido.
  cepUltimaBusca.reg = cepDigitosCliente(
    document.getElementById('reg-cep').value);
  cepBuscaBemSucedida.reg = cepUltimaBusca.reg.length === 8;
  const form = document.getElementById('form-criar-conta');
  if (form) form.dataset.interagiu = '1';
  atualizarFaltandoCliente('reg', true);
}
// F5/fechar a aba com o cadastro aberto (inclusive endereço que o
// CEP preencheu): captura antes de sair.
window.addEventListener('pagehide', () => {
  const card = document.getElementById('card-criar-conta');
  if (card && !card.hidden) salvarRascunhoCadastroCliente();
});

function mostrarCadastroCliente() {
  document.getElementById('card-entrar').hidden = true;
  document.getElementById('card-criar-conta').hidden = false;
  restaurarRascunhoCadastroCliente();
  atualizarContadoresConta();
  atualizarFaltandoCliente('reg', true);
  focarCardConta('card-criar-conta');
}

function mostrarLoginCliente(opcoes = {}) {
  document.getElementById('card-entrar').hidden = false;
  document.getElementById('card-criar-conta').hidden = true;
  if (!opcoes.semFoco) focarCardConta('card-entrar');
}

// Abas da Minha conta: "Meus pedidos" logo de cara, "Meus dados"
// só com dados pessoais/endereço e "Troca de senha" com e-mail e
// senha, para o pedido não ficar escondido lá embaixo.
function abaConta(aba, opcoes = {}) {
  // Sair de Meus dados com edição não salva guarda o rascunho
  // (igual ao lojista): voltar restaura o digitado, sem sumir em
  // silêncio por cima dos dados do servidor.
  capturarRascunhoPerfilCliente();
  document.querySelectorAll('[data-aba-conta]').forEach((b) => {
    const ativa = b.dataset.abaConta === aba;
    b.classList.toggle('active', ativa);
    b.setAttribute('aria-selected', ativa ? 'true' : 'false');
    // Roving tabindex: Tab chega só na aba ativa; setas andam entre elas.
    b.tabIndex = ativa ? 0 : -1;
  });
  document.getElementById('aba-conta-pedidos').hidden = aba !== 'pedidos';
  document.getElementById('aba-conta-dados').hidden = aba !== 'dados';
  document.getElementById('aba-conta-senha').hidden = aba !== 'senha';
  // A aba entra no endereço (#/conta/dados) substituindo a entrada
  // atual: atualizar a página volta para a mesma aba, sem cada troca
  // de aba virar um passo do botão voltar.
  if (!opcoes.semRota && !document.getElementById('view-conta').hidden) {
    registrarRota(rotaConta(aba), true);
  }
}
// Teclado nas abas da conta (padrão tablist): ←/→ andam entre as
// abas (com volta nas pontas), Home/End vão para a primeira/última,
// ativando e focando a aba escolhida.
document.querySelector('.tabs-conta')?.addEventListener('keydown', (e) => {
  if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) return;
  const abas = [...document.querySelectorAll('[data-aba-conta]')];
  const atual = abas.indexOf(document.activeElement);
  if (atual < 0) return;
  e.preventDefault();
  const destino = e.key === 'Home' ? 0
    : e.key === 'End' ? abas.length - 1
      : (atual + (e.key === 'ArrowRight' ? 1 : -1) + abas.length) % abas.length;
  abaConta(abas[destino].dataset.abaConta);
  abas[destino].focus();
});
// Teclado nas abas do painel do lojista (mesmo padrão tablist):
// ←/→ andam entre as abas (com volta nas pontas), Home/End vão
// para a primeira/última, ativando e focando a aba escolhida. O
// Sair fica fora do tablist: é ação, não aba.
document.querySelector('.tabs-admin-lista')?.addEventListener('keydown', (e) => {
  if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) return;
  const abas = [...document.querySelectorAll('.tab[data-tab]')];
  const atual = abas.indexOf(document.activeElement);
  if (atual < 0) return;
  e.preventDefault();
  const destino = e.key === 'Home' ? 0
    : e.key === 'End' ? abas.length - 1
      : (atual + (e.key === 'ArrowRight' ? 1 : -1) + abas.length) % abas.length;
  abaAdmin(abas[destino].dataset.tab).catch(() => {});
  abas[destino].focus();
});

// Foto dos dados do perfil como esta tela os viu ao abrir Meus
// dados: vai junto ao salvar (`esperado`) para o servidor recusar
// salvar por cima de alteração feita em outro aparelho, em vez de
// desfazer o endereço novo em silêncio.
let perfilClienteEsperado = null;
let tokenPerfilClienteTela = '';
// Edição de Meus dados ainda não salva, guardada igual ao perfil do
// lojista: sair da conta/aba e voltar restaura o digitado (com o
// `esperado` original, para o servidor recusar se outro aparelho
// salvou no meio), em vez de a tela repovoar do servidor e a edição
// sumir em silêncio. Senha nunca entra no rascunho.
let rascunhoPerfilCliente = null;
let avisoRascunhoPerfilClientePara = '';
// O rascunho também mora na sessão do navegador (igual ao do
// lojista): F5 no meio da edição não apaga o digitado em
// silêncio. Preso ao id da conta que digitou, sem senha e sem
// token guardado, válido por 24h. Sessão expirada NÃO apaga:
// entrar de novo na mesma conta restaura; outra conta nunca
// restaura (e apaga ao tentar). Só o Sair confirmado pela pessoa,
// depois do aviso de alterações não salvas, descarta de verdade.
const CHAVE_RASCUNHO_PERFIL_CLIENTE = 'rascunho_perfil_cliente';
function idContaClienteAtual() {
  try {
    const t = tokenCliente();
    if (!t) return null;
    const id = JSON.parse(atob(
      t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).id;
    return id == null ? null : id;
  } catch (e) { return null; }
}
function gravarRascunhoPerfilClienteSessao() {
  try {
    if (!rascunhoPerfilCliente) {
      sessionStorage.removeItem(CHAVE_RASCUNHO_PERFIL_CLIENTE);
      return;
    }
    const contaId = idContaClienteAtual();
    if (contaId == null) return;
    sessionStorage.setItem(CHAVE_RASCUNHO_PERFIL_CLIENTE, JSON.stringify({
      conta_id: contaId,
      quando: Date.now(),
      valores: rascunhoPerfilCliente.valores,
      esperado: rascunhoPerfilCliente.esperado,
    }));
  } catch (e) { /* sem sessionStorage: vale o rascunho em memória */ }
}
function restaurarRascunhoPerfilClienteSessao() {
  if (rascunhoPerfilCliente) return;
  let dados = null;
  try {
    dados = JSON.parse(
      sessionStorage.getItem(CHAVE_RASCUNHO_PERFIL_CLIENTE) || 'null');
  } catch (e) { dados = null; }
  if (!dados || typeof dados !== 'object') return;
  const contaId = idContaClienteAtual();
  const vale = (r) => r && typeof r === 'object' && !Array.isArray(r);
  if (!Number.isFinite(Number(dados.quando))
      || Date.now() - Number(dados.quando) > 24 * 60 * 60 * 1000
      || !vale(dados.valores) || !vale(dados.esperado)) {
    // Rascunho velho demais ou torto não volta: apaga.
    try {
      sessionStorage.removeItem(CHAVE_RASCUNHO_PERFIL_CLIENTE);
    } catch (e) { /* segue */ }
    return;
  }
  // Sem login agora (sessão expirou): o rascunho espera a mesma
  // conta entrar de novo — não apaga sem perguntar. Logado em
  // OUTRA conta, ele não volta e é apagado.
  if (contaId == null) return;
  if (dados.conta_id !== contaId) {
    try {
      sessionStorage.removeItem(CHAVE_RASCUNHO_PERFIL_CLIENTE);
    } catch (e) { /* segue */ }
    return;
  }
  const texto = (v) => String(v || '').slice(0, 500);
  const campos = ['nome', 'telefone', 'cep', 'endereco', 'numero',
    'bairro', 'cidade', 'complemento', 'ponto_referencia'];
  const valores = {};
  const esperado = {};
  for (const campo of campos) {
    valores[campo] = texto(dados.valores[campo]);
    esperado[campo] = texto(dados.esperado[campo]);
  }
  valores.sem_numero = dados.valores.sem_numero === true;
  rascunhoPerfilCliente = { valores, esperado, token: tokenCliente() };
}
function valoresPerfilClienteDaTela() {
  return {
    nome: document.getElementById('perfil-nome').value,
    telefone: telefoneDoCampo('perfil-telefone'),
    cep: cepDigitosCliente(document.getElementById('perfil-cep').value),
    endereco: document.getElementById('perfil-endereco').value,
    numero: semNumeroMarcado('perfil') ? '' : document.getElementById('perfil-numero').value,
    sem_numero: semNumeroMarcado('perfil'),
    bairro: document.getElementById('perfil-bairro').value,
    cidade: document.getElementById('perfil-cidade').value,
    complemento: document.getElementById('perfil-complemento').value,
    ponto_referencia: document.getElementById('perfil-referencia').value,
  };
}
function capturarRascunhoPerfilCliente() {
  if (!perfilClienteEsperado || !tokenCliente()
      || tokenCliente() !== tokenPerfilClienteTela) return;
  const valores = valoresPerfilClienteDaTela();
  const esperado = perfilClienteEsperado;
  const texto = (v) => String(v || '').trim();
  const digitos = (v) => String(v || '').replace(/\D/g, '');
  const semNumeroEsperado = /^s\/?n$/i.test(texto(esperado.numero));
  const sujo = texto(valores.nome) !== texto(esperado.nome)
    || digitos(valores.telefone) !== digitos(esperado.telefone)
    || valores.cep !== cepDigitosCliente(esperado.cep)
    || texto(valores.endereco) !== texto(esperado.endereco)
    || valores.sem_numero !== semNumeroEsperado
    || (!valores.sem_numero && texto(valores.numero) !== texto(esperado.numero))
    || texto(valores.bairro) !== texto(esperado.bairro)
    || texto(valores.cidade) !== texto(esperado.cidade)
    || texto(valores.complemento) !== texto(esperado.complemento)
    || texto(valores.ponto_referencia) !== texto(esperado.ponto_referencia);
  rascunhoPerfilCliente = sujo
    ? { valores, esperado, token: tokenCliente() } : null;
  gravarRascunhoPerfilClienteSessao();
}
// F5/fechar a aba no meio da edição (inclusive endereço que a
// busca de CEP preencheu sem digitação): captura antes de sair.
window.addEventListener('pagehide', () => {
  capturarRascunhoPerfilCliente();
});
function restaurarRascunhoPerfilCliente() {
  // Depois do F5 o rascunho só existe na sessão: traz para a
  // memória (conferindo a conta) antes de restaurar na tela.
  restaurarRascunhoPerfilClienteSessao();
  if (!rascunhoPerfilCliente) return false;
  // Rascunho de outra conta (troca de login neste aparelho) nunca
  // volta por cima dos dados de quem entrou depois. Token reemitido
  // da mesma conta (troca de e-mail/senha) continua valendo.
  if (!tokenCliente()
      || (rascunhoPerfilCliente.token !== tokenCliente()
        && !mesmoIdToken(rascunhoPerfilCliente.token, tokenCliente()))) {
    rascunhoPerfilCliente = null;
    // Logado em outra conta: o rascunho guardado também sai, para
    // não ficar esperando nesta sessão. Como convidado (sessão
    // expirou), ele fica para a mesma conta voltar.
    if (tokenCliente()) {
      try {
        sessionStorage.removeItem(CHAVE_RASCUNHO_PERFIL_CLIENTE);
      } catch (e) { /* segue */ }
    }
    return false;
  }
  const valores = rascunhoPerfilCliente.valores;
  cancelarBuscaCep('perfil');
  cepUltimaBusca.perfil = valores.cep;
  cepBuscaBemSucedida.perfil = valores.cep.length === 8;
  document.getElementById('perfil-nome').value = valores.nome;
  preencherTelefone('perfil-telefone', valores.telefone);
  document.getElementById('perfil-endereco').value = valores.endereco;
  document.getElementById('perfil-sem-numero').checked = valores.sem_numero;
  document.getElementById('perfil-numero').value = valores.sem_numero ? '' : valores.numero;
  alternarSemNumero('perfil');
  document.getElementById('perfil-bairro').value = valores.bairro;
  document.getElementById('perfil-cidade').value = valores.cidade;
  document.getElementById('perfil-cep').value = valores.cep
    ? formatarCepCliente(valores.cep) : '';
  document.getElementById('perfil-complemento').value = valores.complemento;
  document.getElementById('perfil-referencia').value = valores.ponto_referencia;
  perfilClienteEsperado = rascunhoPerfilCliente.esperado;
  tokenPerfilClienteTela = tokenCliente();
  atualizarFaltandoCliente('perfil', false);
  return true;
}
function fotoPerfilClienteTela(c) {
  return {
    nome: c.nome || '', telefone: c.telefone || '',
    endereco: c.endereco || '', numero: c.numero || '',
    complemento: c.complemento || '',
    ponto_referencia: c.ponto_referencia || c.referencia || '',
    bairro: c.bairro || '', cidade: c.cidade || '', cep: c.cep || '',
  };
}
function preencherPerfilCliente(c) {
  cancelarBuscaCep('perfil');
  cepUltimaBusca.perfil = cepDigitosCliente(c.cep);
  cepBuscaBemSucedida.perfil = cepUltimaBusca.perfil.length === 8;
  document.getElementById('perfil-nome').value = c.nome || '';
  preencherTelefone('perfil-telefone', c.telefone || '');
  document.getElementById('perfil-endereco').value = c.endereco || '';
  document.getElementById('perfil-sem-numero').checked = /^s\/?n$/i.test(String(c.numero || '').trim());
  document.getElementById('perfil-numero').value = document.getElementById('perfil-sem-numero').checked ? '' : (c.numero || '');
  alternarSemNumero('perfil');
  document.getElementById('perfil-bairro').value = c.bairro || '';
  document.getElementById('perfil-cidade').value = c.cidade || '';
  document.getElementById('perfil-cep').value = c.cep ? formatarCepCliente(c.cep) : '';
  document.getElementById('perfil-complemento').value = c.complemento || '';
  document.getElementById('perfil-referencia').value = c.ponto_referencia || c.referencia || '';
  document.getElementById('perfil-email-atual').textContent = c.email || '';
  perfilClienteEsperado = fotoPerfilClienteTela(c);
  tokenPerfilClienteTela = tokenCliente();
  // Conta antiga incompleta: a lista já mostra o que falta completar
  // para conseguir salvar o perfil (entrar e ver pedidos segue normal).
  atualizarFaltandoCliente('perfil', false);
}

async function atualizarConta(abaDesejada = null) {
  // Antes de repovoar do servidor, o que estiver digitado e não
  // salvo em Meus dados vira rascunho (inclusive endereço que a
  // busca de CEP preencheu sem evento de digitação).
  capturarRascunhoPerfilCliente();
  const token = tokenCliente();
  const logado = !!token;
  document.getElementById('conta-login').hidden = logado;
  document.getElementById('conta-logada').hidden = !logado;
  document.getElementById('btn-sair-conta').hidden = !logado;
  // Logado, o título vira a saudação com o nome (preenchida abaixo,
  // ao buscar os dados) e some a mensagem de "entre ou crie sua
  // conta", que só faz sentido para quem ainda não entrou.
  document.getElementById('conta-subtitulo').hidden = logado;
  if (!logado) {
    document.getElementById('conta-titulo').textContent = 'Minha conta';
    document.getElementById('conta-erro-carregar').hidden = true;
    mostrarLoginCliente({ semFoco: true });
    atualizarContadoresConta();
    return;
  }
  // Saudação já nasce com o nome guardado do login, sem esperar o
  // /eu: se a busca falhar, a conta não abre em branco nem perde o
  // nome que o login acabou de trazer.
  const nomeSalvo = nomeClienteSalvo();
  if (nomeSalvo) {
    document.getElementById('conta-titulo').textContent = `Olá, ${nomeSalvo}!`;
  }
  // Aba do endereço manda (atualizar em #/conta/dados volta para Meus
  // dados); sem aba no endereço, abre em Meus pedidos como sempre.
  abaConta(abaDesejada || abaContaDaRota() || 'pedidos', { semRota: true });
  try {
    const c = await api('/api/auth/eu', { token });
    // Conta trocou em outra aba enquanto a resposta vinha: dado da
    // conta anterior não repovoa perfil/pedidos da conta nova.
    if (tokenCliente() !== token) return;
    document.getElementById('conta-erro-carregar').hidden = true;
    document.getElementById('conta-titulo').textContent = `Olá, ${c.nome}!`;
    guardarNomeCliente(c.nome);
    // Perfil pré-preenchido com os dados atuais da conta — e, se
    // havia edição não salva desta conta, ela volta por cima (com
    // aviso), em vez de sumir em silêncio ao sair e voltar.
    preencherPerfilCliente(c);
    if (restaurarRascunhoPerfilCliente()) {
      // Avisa uma vez por sessão da conta (entrar de novo depois da
      // expiração avisa; reabrir a conta com o mesmo rascunho, não).
      if (avisoRascunhoPerfilClientePara !== token) {
        avisoRascunhoPerfilClientePara = token;
        toast('Você tinha alterações não salvas em Meus dados. Restauramos o que você digitou — confira em Meus dados e toque em Salvar dados.', false, 7000);
      }
    } else {
      avisoRascunhoPerfilClientePara = '';
    }
    atualizarContadoresConta();
    await carregarMeusPedidos(true);
  } catch (e) {
    if (tokenCliente() !== token) return; // resposta da conta anterior
    if (e && (e.status === 401 || e.status === 403)) {
      // Sessão de verdade inválida/expirada: aí sim volta para o
      // login, limpando pedidos/perfil/checkout da conta anterior.
      encerrarSessaoCliente();
      atualizarConta();
      toast('Sua sessão expirou. Entre de novo para ver sua conta.');
    } else {
      // Falha de rede/servidor não desloga ninguém: mantém a conta
      // aberta, com aviso fixo e botão Tentar de novo na tela (toast
      // some e a conta ficava em branco, sem caminho de volta senão
      // sair e voltar). O que já estava carregado continua valendo.
      document.getElementById('conta-erro-carregar').hidden = false;
      atualizarContadoresConta();
      toast('Não consegui carregar sua conta agora. Confira sua internet e toque em Tentar de novo.');
    }
  }
}

// Meus pedidos paginados no servidor (etapa 3): busca, filtro por
// status e "mostrar mais" — pedido antigo nunca some da vista.
const LOTE_PEDIDOS_CLIENTE = 20;
let paginaMeusPedidos = 1;
let totalMeusPedidos = 0;
// Quem manda no botão "Mostrar mais" é o tem_mais do servidor, não
// lista < total: pedido novo entrando no topo entre páginas faz o
// total crescer e a lista (por cursor) nunca alcança esse total —
// o botão chamaria página vazia para sempre.
let temMaisMeusPedidos = false;
let listaMeusPedidos = [];
let erroMeusPedidos = false; // última busca falhou: lista antiga fica, com aviso
let seqMeusPedidos = 0; // troca de busca/filtro invalida página em voo
let timerBuscaMeusPedidos = null;
function filtrarMeusPedidos() {
  clearTimeout(timerBuscaMeusPedidos);
  // Sem sessão não agenda busca: sair da conta com a esperinha
  // pendente gerava 401 e toast falso de "sessão expirou".
  if (!tokenCliente()) { timerBuscaMeusPedidos = null; return; }
  timerBuscaMeusPedidos = setTimeout(() => { carregarMeusPedidos(true); }, 300);
}
// A lista só troca com resposta na mão: falha de rede buscando ou
// filtrando mantém os pedidos que já estavam na tela (Reenviar
// continua funcionando), avisa que não atualizou e oferece tentar
// de novo — antes a lista era esvaziada antes da busca, a tela
// ficava com a lista velha sem aviso e os botões dela mortos até
// recarregar a página. Devolve se carregou; erro não vaza para
// quem chamou (cada caminho já é avisado aqui, uma vez só).
async function carregarMeusPedidos(reiniciar = false, botao = null) {
  const token = tokenCliente();
  // Sem token (saiu da conta com busca agendada/em voo) não chama o
  // servidor: o 401 daí virava toast falso de sessão expirada.
  if (!token) return false;
  if (reiniciar) seqMeusPedidos++;
  const seq = seqMeusPedidos;
  const paginaPedida = reiniciar ? 1 : paginaMeusPedidos;
  const params = new URLSearchParams({
    pagina: String(paginaPedida), por_pagina: String(LOTE_PEDIDOS_CLIENTE),
  });
  // Página seguinte pelo cursor "marco:id" do último pedido mostrado,
  // não pelo deslocamento: pedido novo no topo entre uma página e
  // outra não repete o último da página anterior nem esconde o novo
  // para sempre (ele aparece ao recarregar a lista do começo).
  if (!reiniciar && listaMeusPedidos.length) {
    const cursor = cursorAntesDePedidos(listaMeusPedidos);
    if (cursor) params.set('antes_de', cursor);
  }
  const busca = document.getElementById('busca-meus-pedidos')?.value.trim();
  const status = document.getElementById('status-meus-pedidos')?.value;
  if (busca) params.set('busca', busca);
  if (status) params.set('status', status);
  const restaurar = botao ? botaoCarregando(botao, 'Carregando…') : null;
  try {
    const r = await api('/api/pedidos?' + params.toString(), { token });
    if (seq !== seqMeusPedidos) return false; // filtro trocou no meio: página velha fora
    if (tokenCliente() !== token) return false; // conta trocou no meio
    const base = reiniciar ? [] : listaMeusPedidos;
    const novos = (r.pedidos || []).filter((p) => !base.some((x) => x.id === p.id));
    listaMeusPedidos = base.concat(novos);
    paginaMeusPedidos = paginaPedida;
    totalMeusPedidos = r.total ?? listaMeusPedidos.length;
    erroMeusPedidos = false;
    // Sem tem_mais (servidor antigo), página vazia também encerra:
    // botão nenhum fica chamando página que não traz nada.
    temMaisMeusPedidos = typeof r.tem_mais === 'boolean'
      ? r.tem_mais && novos.length > 0
      : novos.length > 0 && listaMeusPedidos.length < totalMeusPedidos;
    renderMeusPedidos();
    return true;
  } catch (e) {
    if (seq !== seqMeusPedidos || tokenCliente() !== token) return false;
    if (e && (e.status === 401 || e.status === 403)) {
      encerrarSessaoCliente();
      if (!document.getElementById('view-conta').hidden) atualizarConta();
      toast('Sua sessão expirou. Entre de novo para ver sua conta.');
      return false;
    }
    // Rede/servidor: a lista que estava na tela continua valendo.
    // Filtrando, o "Mostrar mais" some (a página seguinte seria do
    // filtro novo misturada na lista antiga); o aviso com "Tentar de
    // novo" recarrega do começo quando a rede voltar.
    erroMeusPedidos = true;
    if (reiniciar) temMaisMeusPedidos = false;
    renderMeusPedidos();
    // Recusa do servidor (ex.: busca longa demais) mostra o
    // motivo dele, não um aviso de internet com a lista velha.
    toast(e && e.status && e.status < 500 && e.message
      ? e.message
      : reiniciar
        ? 'Não consegui atualizar seus pedidos agora. Confira sua internet e tente de novo.'
        : 'Não consegui carregar mais pedidos agora. Confira sua internet e tente de novo.');
    return false;
  } finally {
    if (restaurar) restaurar();
  }
}
async function mostrarMaisMeusPedidos(botao) {
  if (!temMaisMeusPedidos) return;
  const seq = seqMeusPedidos;
  paginaMeusPedidos++;
  const ok = await carregarMeusPedidos(false, botao);
  if (!ok && seq === seqMeusPedidos) paginaMeusPedidos--;
}
function renderMeusPedidos() {
  const contador = document.getElementById('contador-meus-pedidos');
  if (contador) {
    contador.textContent = totalMeusPedidos
      ? `${listaMeusPedidos.length} de ${totalMeusPedidos}` : '';
  }
  const filtrando = document.getElementById('busca-meus-pedidos')?.value.trim()
    || document.getElementById('status-meus-pedidos')?.value;
  const avisoErro = erroMeusPedidos
    ? '<p class="empty empty-compact">Não consegui atualizar seus pedidos agora.'
      + (listaMeusPedidos.length
        ? '<br><span class="small">A lista abaixo é a última que carregou.</span>'
        : '')
      + '<br><button type="button" class="btn-ver-mais" onclick="carregarMeusPedidos(true)">Tentar de novo</button></p>'
    : '';
  document.getElementById('meus-pedidos').innerHTML = avisoErro
    + (listaMeusPedidos.length === 0
    ? (erroMeusPedidos
      ? ''
      : filtrando
        ? '<p class="empty empty-compact">Nenhum pedido com essa busca ou status.<br><span class="small">Limpe a busca e o filtro para ver todos os seus pedidos.</span></p>'
        : '<p class="empty empty-compact">Você ainda não fez nenhum pedido.<br><span class="small">Quando comprar na loja, o pedido aparece aqui para você acompanhar.</span></p>')
    : listaMeusPedidos.map((p) => `
        <div class="item-lista">
          <div class="item-info">
            <strong>Pedido #${p.id}</strong> — <span class="status ${esc(p.status)}">${esc(rotuloStatusPedido(p.status))}</span><br>
            <small class="muted">${esc(fmtDataHora(p.criado_em))} · ${esc(p.pagamento)}${p.troco_para != null ? ` · ${esc(textoTrocoPedido(p))}` : ''} · ${p.tipo_entrega === 'retirada' ? 'Retirada na loja' : 'Entrega'}</small><br>
            <small>${p.tipo_entrega === 'retirada' ? 'Retirada na loja' : `Entrega: ${esc(p.endereco)}, ${esc(p.numero)} - ${esc(p.bairro)}, ${esc(p.cidade || 'Muriaé')}${p.cep ? ` - CEP ${esc(formatarCepCliente(p.cep))}` : ''}`}</small>
            ${p.tipo_entrega !== 'retirada' && p.complemento ? `<br><small>Complemento: ${esc(p.complemento)}</small>` : ''}
            ${p.tipo_entrega !== 'retirada' && (p.ponto_referencia || p.referencia) ? `<br><small>Ponto de referência: ${esc(p.ponto_referencia || p.referencia)}</small>` : ''}
            ${p.telefone ? `<br><small>Telefone: ${esc(formatarTelefone(p.telefone))}</small>` : ''}
            ${previsaoExibivelPedido(p) ? `<br><small>${p.tipo_entrega === 'retirada' ? 'Previsão de retirada' : 'Previsão de entrega'}: ${esc(previsaoExibivelPedido(p))}</small>` : ''}
            ${p.observacoes ? `<br><small>Observações: ${esc(p.observacoes)}</small>` : ''}
            <ul class="pedido-itens">${(p.itens || []).map((i) => `<li>${i.quantidade}x ${esc(nomeItemPedido(i))} — <strong>${fmt((Number(i.preco) || 0) * i.quantidade)}</strong>${i.quantidade > 1 && i.preco != null ? ` <small class="muted">(${fmt(i.preco)} cada)</small>` : ''}</li>`).join('')}</ul>
            <small class="muted">Subtotal: ${fmt(p.subtotal)} · ${p.tipo_entrega === 'retirada' ? 'Retirada na loja: Grátis' : `Taxa de entrega: ${p.taxa_entrega === 0 ? 'Grátis' : fmt(p.taxa_entrega)}`}</small><br>
            <button type="button" class="btn-small btn-reenviar-pedido" onclick="reenviarPedidoWhatsApp(${p.id})">Reenviar pedido no WhatsApp</button>
          </div>
          <strong class="pedido-total">${fmt(p.total)}</strong>
        </div>`).join('')
      + (temMaisMeusPedidos
        ? `<div class="mostrar-mais"><p class="muted small">Mostrando ${listaMeusPedidos.length} de ${totalMeusPedidos} pedidos</p>
           <button type="button" class="btn-ver-mais" data-foco="mostrar-mais-meus-pedidos" onclick="mostrarMaisMeusPedidos(this)">Mostrar mais pedidos</button></div>`
        : ''));
}


// Reenviar o pedido para o WhatsApp da loja (igual ao protótipo):
// mesma mensagem da confirmação, montada dos dados gravados do
// pedido — retirada sem endereço e sem linha de taxa de entrega.
function reenviarPedidoWhatsApp(id) {
  const pedido = listaMeusPedidos.find((p) => p.id === id);
  if (!pedido) return;
  const digitosWhats = config.whatsapp_digitos || telefoneCanonicoCliente(config.whatsapp);
  const url = `https://wa.me/${digitosWhats}?text=${encodeURIComponent(mensagemWhatsApp(pedido))}`;
  window.open(url, '_blank', 'noopener');
}

// Aviso de andamento para o cliente logado com o site aberto: confere
// de tempos em tempos só id/status dos pedidos dele e avisa na tela
// quando o lojista mudar o andamento (além de atualizar Meus pedidos
// se a lista estiver carregada). A primeira conferência só marca o
// ponto de partida — andamento antigo, de antes de abrir, não avisa;
// e cada andamento avisa uma vez só, porque o mapa guarda o último
// status conhecido de cada pedido. Pedido novo que aparece no meio
// (a própria pessoa acabou de comprar) também entra sem avisar.
// [andamento-cliente:inicio-logica] Lógica pura da detecção (testável).
function novoEstadoAndamentoCliente() {
  return { conhecidos: {}, primeiraVerificacao: true };
}
function processarAndamentosCliente(estado, pedidos) {
  const mudancas = [];
  const presentes = new Set();
  for (const p of pedidos || []) {
    if (!p || !Number.isFinite(Number(p.id)) || !p.status) continue;
    presentes.add(String(p.id));
    const anterior = estado.conhecidos[p.id];
    if (anterior === undefined) {
      estado.conhecidos[p.id] = p.status; // ponto de partida, sem avisar
    } else if (anterior !== p.status) {
      estado.conhecidos[p.id] = p.status;
      if (!estado.primeiraVerificacao) {
        mudancas.push({ id: p.id, status: p.status, anterior,
          tipo_entrega: p.tipo_entrega || '' });
      }
    }
  }
  // Pedido que estava em aberto e sumiu da consulta fechou
  // (entregue ou cancelado): o servidor manda todos os abertos sem
  // teto + os 30 mais recentes, então aberto antigo que fecha sai
  // da lista em vez de voltar com o andamento final. Avisa que
  // mudou e manda conferir em Meus pedidos, em vez de fechar em
  // silêncio. Já fechado que sai dos 30 recentes não avisa de novo.
  if (!estado.primeiraVerificacao) {
    for (const [id, anterior] of Object.entries(estado.conhecidos)) {
      if (presentes.has(id)) continue;
      delete estado.conhecidos[id];
      if (anterior !== 'entregue' && anterior !== 'cancelado') {
        mudancas.push({ id: Number(id), status: 'encerrado', anterior,
          tipo_entrega: '' });
      }
    }
  }
  estado.primeiraVerificacao = false;
  return mudancas;
}
function textoAvisoAndamentoCliente(mudanca, contexto = {}) {
  // "Pronto" fora do horário (domingo, depois do fechamento, pausa)
  // não promete "já já": nomeia a previsão calculada na hora, igual
  // à mensagem de WhatsApp do lojista. contexto vem de
  // verificarAndamentoCliente: { dentroHorario, previsaoTexto }.
  const foraHorario = contexto.dentroHorario === false;
  const frasePrevisao = foraHorario && contexto.previsaoTexto
    ? ` Previsão de ${mudanca.tipo_entrega === 'retirada' ? 'retirada' : 'entrega'}: ${contexto.previsaoTexto}.`
    : '';
  const textos = {
    confirmado: `Seu pedido #${mudanca.id} foi confirmado ✅`,
    preparando: `Seu pedido #${mudanca.id} está sendo preparado 🐾`,
    pronto: mudanca.tipo_entrega === 'retirada'
      ? `Seu pedido #${mudanca.id} está pronto para retirada na loja!`
        + (foraHorario
          ? frasePrevisao
            || ' Confira o horário de retirada da loja antes de vir.'
          : '')
      : foraHorario
        ? `Seu pedido #${mudanca.id} está pronto e sai para entrega na previsão abaixo.${frasePrevisao || ' Assim que a loja abrir para entrega, ele sai.'}`
        : `Seu pedido #${mudanca.id} está pronto e já já sai para entrega 🐾`,
    a_caminho: `Seu pedido #${mudanca.id} saiu para entrega e está a caminho 🛵`,
    entregue: `Seu pedido #${mudanca.id} foi entregue. Obrigado pela preferência!`,
    cancelado: `Seu pedido #${mudanca.id} foi cancelado. Qualquer dúvida, fale com a loja.`,
    pendente: `Seu pedido #${mudanca.id} voltou para pendente.`,
    encerrado: `Seu pedido #${mudanca.id} mudou de andamento. Veja o andamento atual em Minha conta, em Meus pedidos.`,
  };
  return textos[mudanca.status] || `Seu pedido #${mudanca.id} agora está ${rotuloStatusPedido(mudanca.status).toLowerCase()}.`;
}
// [andamento-cliente:fim-logica]

const INTERVALO_ANDAMENTO_CLIENTE_MS = 15000;
let estadoAndamentoCliente = novoEstadoAndamentoCliente();
let timerAndamentoCliente = null;
let verificandoAndamentoCliente = false;
let tokenAvisoAndamentoCliente = '';
function iniciarAvisoAndamentoCliente() {
  const token = tokenCliente();
  if (!token) return;
  if (timerAndamentoCliente && tokenAvisoAndamentoCliente === token) return;
  // Trocou de conta (nesta aba ou em outra): o mapa de andamentos da
  // conta anterior não pode gerar aviso falso para a nova — recomeça
  // do ponto de partida, sem avisar andamento antigo ao abrir.
  clearInterval(timerAndamentoCliente);
  tokenAvisoAndamentoCliente = token;
  estadoAndamentoCliente = novoEstadoAndamentoCliente();
  verificarAndamentoCliente();
  timerAndamentoCliente = setInterval(verificarAndamentoCliente,
    INTERVALO_ANDAMENTO_CLIENTE_MS);
}
function pararAvisoAndamentoCliente() {
  clearInterval(timerAndamentoCliente);
  timerAndamentoCliente = null;
  tokenAvisoAndamentoCliente = '';
  estadoAndamentoCliente = novoEstadoAndamentoCliente();
}
async function verificarAndamentoCliente() {
  if (!tokenCliente() || verificandoAndamentoCliente) return;
  verificandoAndamentoCliente = true;
  const token = tokenCliente();
  try {
    const r = await api('/api/pedidos/andamento', { token, prazoMs: 8000 });
    if (tokenCliente() !== token) return; // trocou de conta no meio
    const mudancas = processarAndamentosCliente(estadoAndamentoCliente, r.pedidos);
    if (!mudancas.length) return;
    // Meus pedidos já carregado acompanha na hora, sem recarregar.
    let mexeuNaLista = false;
    for (const m of mudancas) {
      const naLista = listaMeusPedidos.find((p) => p.id === m.id);
      if (naLista && naLista.status !== m.status) {
        naLista.status = m.status;
        mexeuNaLista = true;
      }
    }
    if (mexeuNaLista) renderMeusPedidos();
    // Fechamento sem andamento final na consulta: a lista carregada
    // recarrega para mostrar entregue/cancelado de verdade.
    if (mudancas.some((m) => m.status === 'encerrado'
        && listaMeusPedidos.some((p) => p.id === m.id))) {
      carregarMeusPedidos(true);
    }
    const ultima = mudancas[mudancas.length - 1];
    // Pronto fora do horário não promete "já já" (ver
    // textoAvisoAndamentoCliente): config fresca + previsão de
    // agora decidem a frase. Falha ao recarregar usa a config que
    // já está na página.
    let contextoPronto = {};
    if (ultima.status === 'pronto') {
      await recarregarConfig();
      if (tokenCliente() !== token) return;
      try {
        const tipo = ultima.tipo_entrega === 'retirada'
          ? 'retirada' : 'entrega';
        const previsao = previsaoRecebimentoCliente(tipo,
          horariosDaConfig(), new Date(), datasFechadasDaConfig(),
          horariosEspeciaisDaConfig(), pausasDaConfig());
        contextoPronto = {
          dentroHorario: !!previsao.dentro_horario,
          previsaoTexto: previsao.texto || '',
        };
      } catch (e) { /* sem previsão calculável: frase de sempre */ }
    }
    toast(mudancas.length === 1
      ? textoAvisoAndamentoCliente(ultima, contextoPronto)
      : `${mudancas.length} pedidos seus mudaram de andamento. Último: ${textoAvisoAndamentoCliente(ultima, contextoPronto)}`,
      ultima.status !== 'cancelado', 8000);
  } catch (e) {
    // Sessão vencida: encerra a sessão local (nome sai do menu) e
    // avisa que expirou, em vez de parecer logada em silêncio. Só se
    // o token ainda for o mesmo — 401 da conta anterior não derruba
    // a conta nova. Falha de rede: tenta no próximo ciclo.
    if (e && e.status === 401 && tokenCliente() === token) {
      encerrarSessaoCliente();
      if (!document.getElementById('view-conta').hidden) atualizarConta();
      toast('Sua sessão expirou. Entre de novo para continuar na sua conta.');
    }
  } finally {
    verificandoAndamentoCliente = false;
  }
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) verificarAndamentoCliente();
});

// Aviso ao digitar QUALQUER senha da loja (login, cadastro, troca
// de e-mail/senha, senha atual das ações sensíveis, solicitar
// acesso, adicionar lojista — cliente e lojista): Caps Lock ligado
// e espaço no começo/fim são os motivos clássicos de "minha senha
// não entra"/"senha atual incorreta" — a senha cadastrada não tem
// espaço nas pontas (o servidor recusa criar assim), então espaço
// ali é quase sempre sem querer. Antes só o login avisava; no
// cadastro/troca a pessoa só ouvia a recusa depois de enviar. O
// aviso aparece embaixo do campo, sem travar nada. Campo de senha
// novo no index.html já ganha o aviso sozinho (igual ao olho).
function ligarAvisosSenha() {
  document.querySelectorAll('input[data-senha="1"], input[type="password"]')
    .forEach((campo) => {
      if (!campo.id || campo.dataset.avisoSenha) return;
      campo.dataset.avisoSenha = '1';
      let aviso = document.getElementById(`${campo.id}-aviso`);
      if (!aviso) {
        aviso = document.createElement('p');
        aviso.id = `${campo.id}-aviso`;
        aviso.className = 'muted small';
        aviso.setAttribute('role', 'status');
        aviso.setAttribute('aria-live', 'polite');
        aviso.hidden = true;
        const rotulo = campo.closest('label');
        if (rotulo) rotulo.insertAdjacentElement('afterend', aviso);
        else campo.insertAdjacentElement('afterend', aviso);
      }
      const ehNova = campo.getAttribute('autocomplete') === 'new-password';
      let capsLigado = false;
      const atualizar = () => {
        const partes = [];
        if (capsLigado) partes.push('Caps Lock está ligado.');
        const valor = campo.value;
        if (valor && valor !== valor.trim()) {
          partes.push(ehNova
            ? 'A senha começa ou termina com espaço — senha assim é '
              + 'recusada. Tire o espaço das pontas.'
            : 'Sua senha começa ou termina com espaço — '
              + 'confira se não foi sem querer.');
        }
        aviso.textContent = partes.join(' ');
        aviso.hidden = !partes.length;
      };
      const lerCaps = (e) => {
        if (e && typeof e.getModifierState === 'function') {
          capsLigado = !!e.getModifierState('CapsLock');
        }
        atualizar();
      };
      campo.addEventListener('keydown', lerCaps);
      campo.addEventListener('keyup', lerCaps);
      campo.addEventListener('input', atualizar);
      campo.addEventListener('change', atualizar);
      campo.addEventListener('focus', atualizar);
    });
}

async function loginCliente(event) {
  event.preventDefault();
  try {
    const r = await api('/api/auth/login', { metodo: 'POST', corpo: {
      email: document.getElementById('login-email').value,
      senha: document.getElementById('login-senha').value,
    }});
    const saiuLojista = entrarComoCliente(r.token, r.cliente && r.cliente.nome);
    // Senha não fica no campo depois de entrar (e o olho fecha).
    limparCamposPorId(['login-senha']);
    toast(saiuLojista
      ? 'Você saiu da conta de lojista para entrar como cliente.'
      : `Bem-vindo(a), ${r.cliente.nome}!`, false, saiuLojista ? 6000 : 3500);
    atualizarBotaoConta();
    if (!voltarAoCheckoutAposLogin()) atualizarConta();
  } catch (e) { toast(e.message); }
}

async function registrarCliente(event) {
  event.preventDefault();
  if (enviosEnderecoEmAndamento.reg) return;
  enviosEnderecoEmAndamento.reg = true;
  try {
    // Enter/clique durante a busca do CEP espera rua, bairro e cidade
    // voltarem antes de conferir o que falta e criar a conta.
    await aguardarBuscaCep('reg');
    if (!conferirCadastroCompleto('reg', true)) return;
    const r = await api('/api/auth/registro', { metodo: 'POST', corpo: {
      nome: document.getElementById('reg-nome').value,
      email: document.getElementById('reg-email').value,
      telefone: telefoneDoCampo('reg-telefone'),
      // Endereço de onde a pessoa mora (obrigatório, qualquer cidade;
      // a entrega do pedido é que precisa ser em Muriaé).
      endereco: document.getElementById('reg-endereco').value,
      numero: semNumeroMarcado('reg') ? '' : document.getElementById('reg-numero').value,
      sem_numero: semNumeroMarcado('reg'),
      bairro: document.getElementById('reg-bairro').value,
      cidade: document.getElementById('reg-cidade').value,
      complemento: document.getElementById('reg-complemento').value.trim(),
      ponto_referencia: document.getElementById('reg-referencia').value.trim(),
      cep: cepDigitosCliente(document.getElementById('reg-cep').value),
      senha: document.getElementById('reg-senha').value,
    }});
    // Conta criada: o rascunho do cadastro morre aqui.
    limparRascunhoCadastroCliente();
    const saiuLojista = entrarComoCliente(r.token, r.cliente && r.cliente.nome);
    limparCamposPorId(['reg-senha', 'reg-confirmar-senha']);
    toast(saiuLojista
      ? 'Você saiu da conta de lojista para entrar como cliente. Conta criada com sucesso!'
      : 'Conta criada com sucesso!', false, saiuLojista ? 6000 : 3500);
    atualizarBotaoConta();
    if (!voltarAoCheckoutAposLogin()) atualizarConta();
  } catch (e) { toast(e.message); }
  finally {
    enviosEnderecoEmAndamento.reg = false;
    atualizarBotaoEnvioCep('reg');
  }
}

function sairCliente() {
  // Edição não salva em Meus dados não some em silêncio ao sair:
  // captura o que está na tela (ou o rascunho da sessão, depois
  // do F5) e pergunta antes de descartar.
  restaurarRascunhoPerfilClienteSessao();
  capturarRascunhoPerfilCliente();
  if (rascunhoPerfilCliente && !confirm(
    'Você tem alterações não salvas em Meus dados. '
    + 'Sair mesmo assim? As alterações serão descartadas.')) {
    return;
  }
  // Confirmou sair sabendo das alterações: aí sim descarta.
  encerrarSessaoCliente(true, { descartarRascunhoPerfil: true });
  atualizarConta();
  // O botão Sair some com a sessão: foco no card Entrar que abre.
  focarCardConta('card-entrar');
}

// Perfil do cliente: salvar dados, trocar e-mail e trocar senha.
// Trocar e-mail/senha exige a senha atual (o servidor confere); trocar
// a senha encerra as sessões dos outros aparelhos e esta continua com
// o token novo reemitido pelo servidor.
async function salvarDadosCliente(event) {
  event.preventDefault();
  if (enviosEnderecoEmAndamento.perfil) return;
  enviosEnderecoEmAndamento.perfil = true;
  // Token capturado no clique: salvar usa ESTA conta do começo ao
  // fim. Se a conta trocar em outra aba no meio, o salvamento para
  // — dado velho nunca é gravado na conta nova.
  const token = tokenCliente();
  try {
    // Idem ao cadastro: salvar durante a busca do CEP espera o
    // endereço voltar antes de conferir e gravar o perfil.
    await aguardarBuscaCep('perfil');
    if (tokenCliente() !== token) return;
    if (!conferirCadastroCompleto('perfil', false)) return;
    const c = await api('/api/auth/perfil', { metodo: 'PUT', corpo: {
      nome: document.getElementById('perfil-nome').value,
      telefone: telefoneDoCampo('perfil-telefone'),
      endereco: document.getElementById('perfil-endereco').value,
      numero: semNumeroMarcado('perfil') ? '' : document.getElementById('perfil-numero').value,
      sem_numero: semNumeroMarcado('perfil'),
      bairro: document.getElementById('perfil-bairro').value,
      cidade: document.getElementById('perfil-cidade').value,
      complemento: document.getElementById('perfil-complemento').value.trim(),
      ponto_referencia: document.getElementById('perfil-referencia').value.trim(),
      cep: cepDigitosCliente(document.getElementById('perfil-cep').value),
      // Dados que esta tela estava vendo: se outro aparelho salvou
      // no meio, o servidor recusa (409) em vez de esta tela velha
      // desfazer a alteração nova.
      ...(perfilClienteEsperado ? { esperado: perfilClienteEsperado } : {}),
    }, token });
    if (tokenCliente() !== token) return; // conta trocou: tela é da nova
    perfilClienteEsperado = fotoPerfilClienteTela(c);
    tokenPerfilClienteTela = token;
    capturarRascunhoPerfilCliente(); // salvou: rascunho some (ou guarda o que digitou durante)
    document.getElementById('conta-titulo').textContent = `Olá, ${c.nome}!`;
    guardarNomeCliente(c.nome);
    toast('Dados salvos!', true);
  } catch (e) {
    if (tokenCliente() !== token) return;
    if (e && (e.status === 401 || e.status === 403)) {
      // Sessão expirou no meio da edição/salvamento: encerra sem
      // descartar o digitado — o rascunho fica preso à conta e
      // volta quando ela entrar de novo.
      encerrarSessaoCliente();
      atualizarConta();
      toast('Sua sessão expirou. Entre de novo: suas alterações não salvas em Meus dados ficaram guardadas e voltam para você conferir.', false, 9000);
    } else if (e && e.status === 409 && e.dados && e.dados.perfil_atual) {
      // Outro aparelho alterou: formulário recarrega com os dados
      // atuais (nada foi gravado por cima) e a pessoa decide de novo.
      rascunhoPerfilCliente = null;
      gravarRascunhoPerfilClienteSessao();
      preencherPerfilCliente(e.dados.perfil_atual);
      document.getElementById('conta-titulo').textContent =
        `Olá, ${e.dados.perfil_atual.nome}!`;
      guardarNomeCliente(e.dados.perfil_atual.nome);
      toast(e.message, false, 9000);
    } else {
      toast(e.message);
    }
  }
  finally {
    enviosEnderecoEmAndamento.perfil = false;
    atualizarBotaoEnvioCep('perfil');
  }
}

// Falha ao trocar e-mail/senha (cliente e lojista, irmãos): erro
// definitivo do servidor (senha atual errada 400, e-mail em uso,
// limite 429) só mostra o motivo e mantém o digitado. Já 401/409
// (sessão morta — inclusive o segundo envio depois de uma resposta
// perdida que VALEU) e resposta perdida (rede, prazo, 5xx) não
// podem deixar a tela "logada" com as senhas nos campos e a pessoa
// sem saber se trocou: as senhas saem da tela e, na resposta
// perdida, a tela confere a sessão com o token antigo — se ele
// ainda vale, a troca ainda não valeu e dá para tentar de novo; se
// caiu (401), a sessão encerra aqui e o aviso diz para entrar com
// o dado novo e, se não entrar, com o antigo. Devolve true se
// tratou (quem chamou não mostra outro toast).
async function tratarFalhaTrocaCredencial({
  erro, token, tipo, ehAdmin, form, novoEmail = '',
}) {
  const tokenAtual = ehAdmin ? tokenAdmin() : tokenCliente();
  if (tokenAtual !== token) return true; // conta trocou no meio
  const status = erro && erro.status;
  const limparSenhas = () => {
    if (!form) return;
    form.querySelectorAll('input[data-senha="1"]').forEach((campo) => {
      campo.value = '';
      fecharOlhoSenha(campo);
      esconderAvisoSenha(campo);
    });
  };
  const encerrar = () => {
    if (ehAdmin) {
      encerrarSessaoAdmin();
      document.getElementById('admin-email')?.focus({ preventScroll: true });
    } else {
      encerrarSessaoCliente();
      atualizarConta();
      focarCardConta('card-entrar');
    }
  };
  const entrarComNovo = tipo === 'email'
    ? `Entre com o e-mail novo${novoEmail ? ` (${novoEmail})` : ''}; se não entrar, use o e-mail antigo.`
    : 'Entre com a senha nova; se não entrar, use a senha antiga.';
  if (status === 401 || status === 403) {
    encerrar();
    toast('Sua sessão encerrou e não deu para confirmar se a troca '
      + `valeu. ${entrarComNovo}`, false, 12000);
    return true;
  }
  if (status === 409 && /alterado em outro aparelho/.test(erro.message || '')) {
    // Alterado em outro aparelho: o token desta tela já não vale —
    // encerrar em vez de seguir "logado" com sessão morta. (409 de
    // e-mail já em uso é recusa definitiva e cai no caminho abaixo.)
    encerrar();
    toast(erro.message, false, 12000);
    return true;
  }
  if (status && status < 500) return false; // recusa definitiva
  // Resposta perdida: pode ter valido no servidor.
  limparSenhas();
  try {
    const eu = await api(ehAdmin ? '/api/admin/eu' : '/api/auth/eu',
      { token, prazoMs: 8000 });
    if ((ehAdmin ? tokenAdmin() : tokenCliente()) !== token) return true;
    // Token antigo ainda vale: a troca ainda não valeu.
    if (tipo === 'email' && eu && eu.email) {
      const atual = document.getElementById(
        ehAdmin ? 'perfil-admin-email-atual' : 'perfil-email-atual');
      if (atual) atual.textContent = eu.email;
    }
    toast('A resposta se perdeu, mas conferi agora: a troca ainda '
      + 'não valeu. Confira sua internet, digite a senha de novo e '
      + 'tente outra vez.', false, 12000);
  } catch (e2) {
    if ((ehAdmin ? tokenAdmin() : tokenCliente()) !== token) return true;
    if (e2 && (e2.status === 401 || e2.status === 403)) {
      encerrar();
      toast('A resposta se perdeu e a sessão encerrou: a troca pode '
        + `ter valido. ${entrarComNovo}`, false, 12000);
    } else {
      toast('Não consegui confirmar se a troca valeu: a resposta se '
        + 'perdeu e ela pode ter valido. As senhas foram limpas da '
        + `tela. Saia da conta e ${entrarComNovo.charAt(0).toLowerCase()}${entrarComNovo.slice(1)}`,
      false, 12000);
    }
  }
  return true;
}

async function trocarEmailCliente(event) {
  event.preventDefault();
  const novoEmail = document.getElementById('perfil-novo-email').value.trim();
  const confirmarEmail = document.getElementById('perfil-confirmar-novo-email').value.trim();
  if (novoEmail.toLowerCase() !== confirmarEmail.toLowerCase()) {
    toast('O novo e-mail e a confirmação não são iguais. Confira os dois — sem recuperação de senha, e-mail errado perde a conta.');
    document.getElementById('perfil-confirmar-novo-email').focus();
    return;
  }
  const token = tokenCliente();
  const foto = fotoFormulario(event.target);
  try {
    const c = await api('/api/auth/email', { metodo: 'PUT', corpo: {
      novo_email: novoEmail,
      confirmar_novo_email: confirmarEmail,
      senha_atual: document.getElementById('perfil-email-senha').value,
    }, token });
    // Conta trocou em outra aba no meio: o token reemitido NÃO é
    // gravado por cima, senão desfaria a troca de conta da outra aba.
    if (tokenCliente() !== token) return;
    document.getElementById('perfil-email-atual').textContent = c.email;
    // Trocar o e-mail encerra as sessões dos outros aparelhos; esta
    // continua com o token novo que o servidor reemitiu.
    if (c.token) {
      localStorage.setItem('token_cliente', c.token);
      // Mesma conta, token novo: rascunho de Meus dados continua valendo.
      tokenPerfilClienteTela = c.token;
      if (rascunhoPerfilCliente) rascunhoPerfilCliente.token = c.token;
    }
    limparFormularioSeNaoMexeu(event.target, foto);
    toast(c.mensagem || 'E-mail trocado! Da próxima vez que entrar, use o e-mail novo.', true);
  } catch (e) {
    if (!await tratarFalhaTrocaCredencial({
      erro: e, token, tipo: 'email', ehAdmin: false,
      form: event.target, novoEmail,
    }) && tokenCliente() === token) toast(e.message);
  }
}

async function trocarSenhaCliente(event) {
  event.preventDefault();
  const nova = document.getElementById('perfil-nova-senha').value;
  if (nova !== document.getElementById('perfil-confirmar-senha').value) {
    toast('A nova senha e a confirmação não são iguais.');
    return;
  }
  if (nova && nova === document.getElementById('perfil-senha-atual').value) {
    toast('A nova senha precisa ser diferente da senha atual.');
    return;
  }
  const token = tokenCliente();
  const foto = fotoFormulario(event.target);
  try {
    const r = await api('/api/auth/senha', { metodo: 'PUT', corpo: {
      senha_atual: document.getElementById('perfil-senha-atual').value,
      nova_senha: nova,
    }, token });
    // Idem troca de e-mail: token reemitido não desfaz troca de
    // conta feita em outra aba enquanto a resposta vinha.
    if (tokenCliente() !== token) return;
    // A troca encerra as sessões dos outros aparelhos; esta continua
    // com o token novo que o servidor reemitiu.
    if (r.token) {
      localStorage.setItem('token_cliente', r.token);
      tokenPerfilClienteTela = r.token;
      if (rascunhoPerfilCliente) rascunhoPerfilCliente.token = r.token;
    }
    limparFormularioSeNaoMexeu(event.target, foto);
    toast(r.mensagem || 'Senha trocada!', true);
  } catch (e) {
    if (!await tratarFalhaTrocaCredencial({
      erro: e, token, tipo: 'senha', ehAdmin: false, form: event.target,
    }) && tokenCliente() === token) toast(e.message);
  }
}

// ---------------------------------------------------------------------------
// Área do lojista
// ---------------------------------------------------------------------------
// Pedido de acesso de lojista: não cria conta nenhuma — só envia o
// pedido para o administrador total aprovar.
async function solicitarAcesso(event) {
  event.preventDefault();
  if (document.getElementById('sol-senha').value
      !== document.getElementById('sol-confirmar-senha').value) {
    toast('A senha e a confirmação não são iguais.');
    document.getElementById('sol-confirmar-senha').focus();
    return;
  }
  const foto = fotoFormulario(event.target);
  try {
    await api('/api/admin/solicitar-acesso', { metodo: 'POST', corpo: {
      nome: document.getElementById('sol-nome').value,
      email: document.getElementById('sol-email').value,
      telefone: telefoneDoCampo('sol-telefone'),
      senha: document.getElementById('sol-senha').value,
      confirmar_senha: document.getElementById('sol-confirmar-senha').value,
    }});
    toast('Pedido enviado! O administrador total precisa aprovar seu acesso antes de você entrar.');
    limparFormularioSeNaoMexeu(event.target, foto);
  } catch (e) { toast(e.message); }
}

async function loginAdmin(event) {
  event.preventDefault();
  try {
    const r = await api('/api/admin/login', { metodo: 'POST', corpo: {
      email: document.getElementById('admin-email').value,
      senha: document.getElementById('admin-senha').value,
    }});
    if (r.admin) guardarAdminEu(r.admin);
    const saiuCliente = entrarComoLojista(r.token);
    limparCamposPorId(['admin-senha']);
    if (saiuCliente) toast('Você saiu da conta de cliente para entrar como lojista.', false, 6000);
    entrarPainelAdmin();
  } catch (e) { toast(e.message); }
}

function sairAdmin() {
  // Edição não salva de Configurações/Meu perfil/Produtos/
  // Categorias (a da aba aberta captura agora; a de outra aba já
  // está no rascunho) é perdida ao sair: a confirmação avisa
  // nomeando cada aba, em vez de apagar o digitado em silêncio.
  // Senha digitada no perfil também conta.
  if (abaAdminAtual === 'config') capturarRascunhoConfigAdmin();
  if (abaAdminAtual === 'perfil') capturarRascunhoPerfilAdmin();
  if (['eq-nome', 'eq-email', 'eq-telefone'].some(
    (id) => (document.getElementById(id)?.value || '').trim())) {
    capturarRascunhoEquipeAdmin();
  }
  const rascunhosProdutos = capturarRascunhosProdutosAdmin();
  const senhaEquipeDigitada = ['eq-senha', 'eq-confirmar-senha',
    'equipe-senha-atual']
    .some((id) => (document.getElementById(id)?.value || '') !== '');
  const senhaPerfilDigitada = ['perfil-admin-email-senha',
    'perfil-admin-senha-atual', 'perfil-admin-nova-senha',
    'perfil-admin-confirmar-senha']
    .some((id) => (document.getElementById(id)?.value || '') !== '');
  const edicoes = [
    ...(rascunhosProdutos
      && (rascunhosProdutos.produto || rascunhosProdutos.massa)
      ? ['Produtos'] : []),
    ...(rascunhosProdutos
      && (rascunhosProdutos.nova_categoria || rascunhosProdutos.massa_categoria)
      ? ['Categorias'] : []),
    ...(rascunhoConfigAdmin ? ['Configurações'] : []),
    ...(rascunhoEquipeAdmin || senhaEquipeDigitada ? ['Equipe'] : []),
    ...(rascunhoPerfilAdmin || senhaPerfilDigitada ? ['Meu perfil'] : []),
  ];
  const listaEdicoes = edicoes.length > 1
    ? `${edicoes.slice(0, -1).join(', ')} e ${edicoes[edicoes.length - 1]}`
    : edicoes[0];
  const aviso = edicoes.length
    ? ` Você tem edição não salva em ${listaEdicoes}: ao sair, ela é perdida.`
    : '';
  if (!confirm(`Sair da área do lojista? A sessão deste aparelho é encerrada.${aviso}`)) return;
  encerrarSessaoAdmin(true, { descartarRascunho: true });
  mostrarAdmin();
}

// Quem é o lojista logado fica guardado do login: se a consulta
// /api/admin/eu falhar na abertura (rede), o administrador total não
// vira "lojista comum" na tela — e abrir Config/Equipe/Perfil tenta
// buscar de novo antes de desenhar.
function guardarAdminEu(eu) {
  window._adminEu = eu;
  try { localStorage.setItem('admin_eu', JSON.stringify(eu)); } catch { /* sem storage */ }
}
function adminEuGuardado() {
  if (window._adminEu) return window._adminEu;
  try { return JSON.parse(localStorage.getItem('admin_eu') || 'null'); }
  catch { return null; }
}
async function refrescarAdminEu() {
  const token = tokenAdmin();
  try {
    const eu = await api('/api/admin/eu', { token });
    // Resposta atrasada depois do Sair (ou de trocar de conta) não
    // repovoa quem está logado nem o nome no painel.
    if (tokenAdmin() !== token) return adminEuGuardado();
    guardarAdminEu(eu);
    document.getElementById('admin-quem').textContent =
      `Olá, ${eu.nome} · ${eu.papel === 'total' ? 'Administrador total' : 'Lojista'}`;
    return eu;
  } catch (e) {
    if (e && e.status === 401) throw e;
    return adminEuGuardado();
  }
}
async function entrarPainelAdmin() {
  let eu = null;
  try {
    eu = await api('/api/admin/eu', { token: tokenAdmin() });
  } catch (e) {
    // Só sessão vencida/recusada (401) desloga. Falha de rede ou
    // erro passageiro do servidor não pode derrubar o lojista nem
    // impedir o aviso de pedido novo de ligar: o painel abre, o
    // aviso liga e a conferência tenta de novo no próximo ciclo.
    if (e && e.status === 401) {
      encerrarSessaoAdmin();
      toast(e.message);
      mostrarAdmin();
      return;
    }
    toast('Sem conexão agora: o painel abriu, mas pode não carregar. '
      + 'O aviso de pedido novo continua tentando.');
  }
  if (eu) guardarAdminEu(eu);
  else eu = adminEuGuardado();
  if (eu) {
    window._adminEu = eu;
    document.getElementById('admin-quem').textContent =
      `Olá, ${eu.nome} · ${eu.papel === 'total' ? 'Administrador total' : 'Lojista'}`;
  }
  // Rascunho de Config/Perfil guardado na sessão só volta para a
  // mesma conta; de outra conta, é apagado aqui na entrada.
  restaurarRascunhosAdminSessao();
  document.getElementById('admin-auth').hidden = true;
  document.getElementById('admin-panel').hidden = false;
  // Aviso de pedido novo liga antes (e independente) da lista:
  // pendente ainda não visto neste navegador apita já ao abrir o
  // painel (ex.: pedido da madrugada) e pedido que fechar com o
  // painel aberto também avisa na hora, mesmo se a lista falhar.
  iniciarAvisoPedidos();
  try { await abaAdmin('produtos'); } catch (e) { /* lista tenta de novo ao trocar de aba */ }
  // Rascunho de produto/categoria/massa da sessão (F5 no meio da
  // digitação) volta para a mesma conta, com os seletores já
  // carregados; foto escolhida não volta e a tela avisa.
  restaurarRascunhosProdutosAdmin();
  // Contadores das abas Lembretes/Carrinhos já na entrada do
  // painel, para o lojista ver de cara se tem quem lembrar — só o
  // número, sem baixar as listas (elas carregam ao abrir a aba).
  atualizarContadorLembretesAdmin().catch(() => {});
  atualizarContadorCarrinhosAdmin().catch(() => {});
  atualizarContadorClientesAdmin().catch(() => {});
  atualizarContadorEquipe().catch(() => {});
}

async function abaAdmin(aba) {
  // Edição não salva de Configurações/Meu perfil não some ao trocar
  // de aba: captura o rascunho antes de sair (a volta restaura o
  // digitado em vez de recarregar por cima). Senha do Adicionar
  // lojista (e as do perfil) não fica preenchida esperando na aba.
  if (abaAdminAtual === 'config') capturarRascunhoConfigAdmin();
  if (abaAdminAtual === 'perfil') capturarRascunhoPerfilAdmin();
  if (abaAdminAtual === 'equipe') capturarRascunhoEquipeAdmin();
  if (abaAdminAtual && abaAdminAtual !== aba) {
    if (abaAdminAtual === 'config') {
      limparCamposPorId(['cfg-senha-atual']);
    }
    if (abaAdminAtual === 'equipe') {
      limparCamposPorId(['eq-senha', 'eq-confirmar-senha', 'equipe-senha-atual']);
    }
    if (abaAdminAtual === 'perfil') {
      limparCamposPorId(['perfil-admin-email-senha', 'perfil-admin-senha-atual',
        'perfil-admin-nova-senha', 'perfil-admin-confirmar-senha']);
    }
  }
  abaAdminAtual = aba;
  document.querySelectorAll('.tab[data-tab]').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === aba);
    b.setAttribute('aria-selected', b.dataset.tab === aba ? 'true' : 'false');
    // Tabindex itinerante do tablist: Tab entra na aba ativa e as
    // setas andam entre as abas (ver ouvinte abaixo).
    b.tabIndex = b.dataset.tab === aba ? 0 : -1;
  });
  // No celular as abas rolam de lado: a ativa entra na vista sozinha
  // (Equipe/Perfil/Sair nasciam fora da tela sem pista nenhuma).
  document.querySelector(`.tab[data-tab="${aba}"]`)
    ?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
  // A aba troca NA HORA, com indicador: esperar a rede (quem está
  // logado + a lista) com a aba velha na tela parecia clique morto.
  for (const nome of ['produtos', 'categorias', 'pedidos', 'lembretes', 'carrinhos', 'clientes', 'config', 'equipe', 'perfil']) {
    document.getElementById(`aba-${nome}`).hidden = nome !== aba;
  }
  if (['config', 'equipe', 'perfil'].includes(aba)) {
    const idsCarregando = aba === 'config' ? ['aba-config']
      : aba === 'equipe' ? ['lista-equipe', 'lista-solicitacoes']
        : ['aba-perfil'];
    idsCarregando.forEach((id) => mostrarCarregandoLista(id));
    try {
      await refrescarAdminEu();
    } catch (e) {
      idsCarregando.forEach((id) => esconderCarregandoLista(id, false));
      // Sessão vencida não é "confira a internet": encerra e pede
      // login de novo. Falha de rede segue com quem está guardado
      // (a lista abaixo tenta e avisa se não der).
      if (e && e.status === 401) {
        encerrarSessaoAdmin();
        toast('Sua sessão de lojista expirou. Entre de novo para continuar.'
        + (rascunhoAdminPreservadoNaSaida
          ? ' Seu rascunho não salvo ficou guardado e volta ao entrar de novo na mesma conta.' : ''), false, 9000);
        mostrarAdmin();
        throw e;
      }
    }
  }
  try {
  if (aba === 'produtos') {
    if (produtosAdminCarregados.length) await recarregarAdminProdutosAbertos();
    else await carregarAdminProdutos();
  }
  if (aba === 'categorias') await carregarAdminCategorias();
  // Abrir a aba Pedidos é "ver" o aviso — mas só marca como visto
  // DEPOIS que a lista carrega: se a rede falhar, o pop-up e o
  // apito continuam, em vez de parar por pedido que ninguém viu.
  if (aba === 'pedidos') {
    try {
      // Voltar à aba preserva páginas/busca/filtro já abertos,
      // igual a Produtos: recarrega o que estava aberto em vez de
      // reiniciar na primeira página.
      const desenhou = listaPedidosAdmin.length
        ? await recarregarAdminPedidosAbertos()
        : await carregarAdminPedidos(true);
      // Só marca como visto com lista válida DESENHADA e a aba
      // ainda na frente, sem busca/filtro (filtrada, o pedido novo
      // pode nem estar na lista): tocar Pedidos e ir para outra aba
      // na rede lenta, ou carga velha descartada por um 2º toque
      // (cuja falha avisa que o aviso continua), não para o apito
      // por pedido que ninguém viu.
      if (desenhou && vendoPedidosSemFiltro()) fecharAvisoPedidoNovo();
    } catch (e) {
      toast('Não consegui carregar os pedidos agora. O aviso continua até a lista abrir.');
      throw e;
    }
  }
  // Voltar à aba preserva busca e páginas já abertas (recarrega o
  // que estava aberto); primeira abertura busca a primeira página.
  if (aba === 'lembretes') {
    if ((window._lembretesAdmin || []).length) {
      await recarregarAdminLembretesAbertos();
    } else await carregarAdminLembretes(true);
  }
  if (aba === 'carrinhos') {
    if ((window._carrinhosAdmin || []).length) {
      await recarregarAdminCarrinhosAbertos();
    } else await carregarAdminCarrinhos(true);
  }
  if (aba === 'clientes') {
    // Idem Pedidos: voltar preserva páginas e o detalhe aberto.
    if (listaClientesAdmin.length) await recarregarAdminClientesAbertos();
    else await carregarAdminClientes(true);
  }
  if (aba === 'config') await carregarAdminConfig();
  if (aba === 'equipe') await carregarEquipe();
  if (aba === 'perfil') await carregarPerfilAdmin();
  } catch (e) {
    // Sessão vencida ao abrir a aba: encerra e pede login, em vez
    // de mandar conferir a internet com a sessão morta.
    if (e && e.status === 401 && tokenAdmin()) {
      encerrarSessaoAdmin();
      toast('Sua sessão de lojista expirou. Entre de novo para continuar.'
        + (rascunhoAdminPreservadoNaSaida
          ? ' Seu rascunho não salvo ficou guardado e volta ao entrar de novo na mesma conta.' : ''), false, 9000);
      mostrarAdmin();
      throw e;
    }
    // Falha de rede ao abrir aba não é silenciosa: avisa e a aba
    // tenta de novo na próxima abertura (nada fica "Carregando…").
    if (aba !== 'pedidos') {
      toast('Não consegui carregar esta aba agora. Confira a internet e toque nela de novo.');
    }
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Aviso de pedido novo para o lojista (estilo iFood, com som próprio):
// ao abrir o painel, pedido pendente ainda não visto neste navegador
// já mostra pop-up e apita (ex.: cliente pediu de madrugada, com a
// loja fechada); com o painel aberto, o navegador também confere de
// 10 em 10 segundos se fechou pedido novo. O toque é gerado no
// próprio navegador (sem arquivo de som) e repete até o lojista ver
// os pedidos ou fechar o aviso. Se o pedido for atendido em outro
// aparelho (sair de pendente), a conferência tira ele do aviso e o
// apito para sozinho aqui. Ver/fechar guarda neste navegador
// até qual pedido já foi visto, então o mesmo pedido não apita de
// novo a cada abertura. O botão no topo do painel silencia/ativa o
// som e a escolha também fica guardada neste navegador.
// ---------------------------------------------------------------------------
// [aviso-pedidos:inicio-logica] Lógica pura da detecção (testável).
function novoEstadoAvisoPedidos(somAtivo, vistoAte = 0) {
  const visto = Math.max(0, Math.floor(Number(vistoAte) || 0));
  return {
    ultimoId: visto,
    vistoAte: visto,
    pendentesAviso: [],
    somAtivo: !!somAtivo,
    primeiraVerificacao: true,
    suprimirPrimeiroAviso: false,
  };
}
// A consulta pede só pedidos pendentes com id maior que o último
// conhecido (na abertura, maior que o último visto guardado no
// navegador) e manda os ids que estão apitando neste aparelho
// ("avisando"): a resposta diz quais deles continuam pendentes, e
// os que já saíram de pendente (atendidos em outro aparelho) saem
// do aviso — sem nenhum sobrando, o pop-up fecha e o apito para
// sozinho aqui. Se a resposta vier cortada no limite, o último
// conhecido avança só até o último pedido devolvido: o restante
// entra na conferência seguinte, sem pular nenhum. O som só toca se
// estiver ativado (silenciado mostra o pop-up sem apitar).
function processarRespostaAvisoPedidos(estado, resposta, avisandoEnviados = null) {
  const ultimoServidor = Number(resposta && resposta.ultimo_id) || 0;
  const novos = ((resposta && resposta.novos) || []).filter((p) =>
    p && Number.isFinite(Number(p.id)));
  // Pedidos do aviso que já não estão pendentes no servidor foram
  // atendidos (confirmados/cancelados) em outro aparelho: saem do
  // aviso para o apito não continuar por pedido já resolvido. Sem
  // a lista na resposta (servidor antigo), mantém o aviso como está.
  let removidos = [];
  if (resposta && Array.isArray(resposta.avisando_pendentes)) {
    const aindaPendentes = new Set(
      resposta.avisando_pendentes.map((id) => Number(id)));
    // Só julga quem foi mandado na consulta: com mais pedidos
    // apitando que o teto da consulta, o excedente não pode ser
    // interpretado como "atendido em outro aparelho" e parar de
    // apitar sozinho — ele entra numa conferência seguinte.
    const julgados = avisandoEnviados
      ? new Set([...avisandoEnviados].map((id) => Number(id))) : null;
    removidos = estado.pendentesAviso.filter((p) =>
      !aindaPendentes.has(Number(p.id))
      && (!julgados || julgados.has(Number(p.id))));
    if (removidos.length) {
      const removidosIds = new Set(removidos.map((p) => Number(p.id)));
      estado.pendentesAviso = estado.pendentesAviso.filter(
        (p) => !removidosIds.has(Number(p.id)));
    }
  }
  // Marco do aviso (aviso_seq): pedido reaberto/voltado a pendente
  // ganha marco novo e apita de novo, mesmo já tendo sido visto.
  const marco = (p) => Number(p.aviso_seq ?? p.id) || 0;
  const alertar = novos.filter((p) =>
    marco(p) > estado.ultimoId
    && !estado.pendentesAviso.some((x) => x.id === p.id && marco(x) >= marco(p)));
  for (const p of alertar) {
    estado.pendentesAviso = estado.pendentesAviso.filter((x) => x.id !== p.id);
    estado.pendentesAviso.push(p);
  }
  const maiorRetornado = novos.reduce(
    (maior, p) => Math.max(maior, marco(p)), estado.ultimoId);
  const totalNovos = Number(resposta && resposta.novos_total);
  const buscouTodos = !Number.isFinite(totalNovos) || novos.length >= totalNovos;
  estado.ultimoId = buscouTodos
    ? Math.max(estado.ultimoId, ultimoServidor, maiorRetornado)
    : Math.max(estado.ultimoId, maiorRetornado);
  const primeiraVerificacao = !!estado.primeiraVerificacao;
  estado.primeiraVerificacao = false;
  return {
    alertar,
    removidos,
    restantes: estado.pendentesAviso.length,
    tocarSom: alertar.length > 0 && estado.somAtivo,
    primeiraVerificacao,
  };
}
function deveRepetirSomAviso(estado) {
  return estado.pendentesAviso.length > 0 && estado.somAtivo;
}
// Ver os pedidos ou fechar o pop-up marca como visto tudo que já
// chegou até aqui. Devolve o novo marco para guardar no navegador.
function marcarAvisosPedidosVistos(estado) {
  estado.vistoAte = Math.max(
    estado.vistoAte || 0,
    estado.ultimoId || 0,
    ...estado.pendentesAviso.map((p) => Number(p.aviso_seq ?? p.id) || 0));
  estado.pendentesAviso = [];
  return estado.vistoAte;
}
// [aviso-pedidos:fim-logica]

const INTERVALO_VERIFICAR_PEDIDOS_MS = 10000;
const INTERVALO_REPETIR_SOM_MS = 5000;
const CHAVE_AVISO_PEDIDOS_VISTO_ATE = 'aviso_pedidos_visto_ate';
function avisoPedidosVistoAteGuardado() {
  return Math.max(0,
    Math.floor(Number(localStorage.getItem(CHAVE_AVISO_PEDIDOS_VISTO_ATE)) || 0));
}
let estadoAvisoPedidos = novoEstadoAvisoPedidos(
  localStorage.getItem('aviso_pedidos_som') !== '0',
  avisoPedidosVistoAteGuardado());
let avisoPedidosAtivo = false;
let verificandoPedidosNovos = false;
let repetirVerificacaoPedidos = false;
let timerVerificarPedidos = null;
let timerRepetirSomAviso = null;
let contextoAudioAviso = null;
let tocarSomAoLiberarAudio = false;
let tituloOriginalPagina = null;

function iniciarAvisoPedidos() {
  atualizarBotaoSomPedidos();
  if (avisoPedidosAtivo) { verificarPedidosNovos(); return; }
  avisoPedidosAtivo = true;
  // Se o lojista já abriu a aba Pedidos enquanto o painel carregava,
  // ele já viu a lista: a primeira conferência não apita por ela.
  const suprimirPrimeiroAviso = estadoAvisoPedidos.suprimirPrimeiroAviso;
  estadoAvisoPedidos = novoEstadoAvisoPedidos(
    estadoAvisoPedidos.somAtivo, avisoPedidosVistoAteGuardado());
  estadoAvisoPedidos.suprimirPrimeiroAviso = suprimirPrimeiroAviso;
  // Já na abertura: pendente ainda não visto neste navegador avisa.
  verificarPedidosNovos();
  timerVerificarPedidos = setInterval(verificarPedidosNovos,
    INTERVALO_VERIFICAR_PEDIDOS_MS);
}
function pararAvisoPedidos() {
  avisoPedidosAtivo = false;
  clearInterval(timerVerificarPedidos);
  timerVerificarPedidos = null;
  // Sair da conta/sessão vencida não é "ver" o pedido: esconde o
  // pop-up sem marcar como visto, para avisar de novo ao voltar.
  fecharAvisoPedidoNovo(false);
}
async function verificarPedidosNovos() {
  if (!avisoPedidosAtivo || !tokenAdmin()) return;
  if (verificandoPedidosNovos) {
    // Voltar para a aba durante uma conferência em voo não se
    // perde: ela se repete assim que a atual terminar.
    repetirVerificacaoPedidos = true;
    return;
  }
  verificandoPedidosNovos = true;
  try {
    // Manda também os ids que estão apitando aqui, para o servidor
    // dizer quais continuam pendentes (atendido em outro aparelho
    // sai do aviso e o apito para sozinho neste).
    const avisandoIds = estadoAvisoPedidos.pendentesAviso
      .map((p) => Number(p.id)).filter((id) => id > 0).slice(0, 500);
    const avisando = avisandoIds.join(',');
    const consultaNovos = (desdeId) => api(
      `/api/admin/pedidos/novos?desde_id=${desdeId}`
      + (avisando ? `&avisando=${avisando}` : ''),
      { token: tokenAdmin(), prazoMs: 8000 });
    let r = await consultaNovos(estadoAvisoPedidos.ultimoId);
    // Marco guardado maior que qualquer pedido do servidor só pode
    // ser de outro banco (ex.: banco local refeito): recomeça do
    // zero para pendente de verdade não ficar sem aviso.
    if (estadoAvisoPedidos.ultimoId > 0
      && (Number(r.ultimo_id) || 0) < estadoAvisoPedidos.ultimoId) {
      estadoAvisoPedidos.ultimoId = 0;
      estadoAvisoPedidos.vistoAte = 0;
      r = await consultaNovos(0);
    }
    if (!avisoPedidosAtivo) return; // saiu da conta durante a consulta
    const contador = document.getElementById('contador-tab-pedidos');
    if (contador) {
      contador.textContent = r.pendentes_total ? `(${r.pendentes_total} pendentes)` : '';
    }
    const { alertar, removidos, restantes, tocarSom, primeiraVerificacao } =
      processarRespostaAvisoPedidos(estadoAvisoPedidos, r, avisandoIds);
    // Contadores da Equipe, dos Lembretes e dos Carrinhos
    // acompanham com o painel aberto (a cada ~1min): dois aparelhos
    // não mandam o mesmo lembrete porque a lista/contador de um
    // ficou velho. Aba aberta recarrega as páginas já abertas (só
    // redesenha se mudou, sem engolir clique); aba fechada só pede
    // o contador leve, sem baixar a lista inteira.
    verificarPedidosNovos._ciclos = (verificarPedidosNovos._ciclos || 0) + 1;
    if (verificarPedidosNovos._ciclos % 6 === 0) {
      // Equipe aberta acompanha o outro aparelho: solicitação nova
      // (ou decisão de lá) aparece na lista em ~1min, não só no
      // contador. Sem mudança, a assinatura evita redesenhar.
      if (abaAdminAtual === 'equipe'
          && !document.getElementById('admin-panel').hidden) {
        carregarEquipe().catch(() => {});
      } else {
        atualizarContadorEquipe().catch(() => {});
      }
      if (abaAdminAtual === 'lembretes'
          && !document.getElementById('admin-panel').hidden) {
        recarregarAdminLembretesAbertos().catch(() => {});
      } else {
        atualizarContadorLembretesAdmin().catch(() => {});
      }
      if (abaAdminAtual === 'carrinhos'
          && !document.getElementById('admin-panel').hidden) {
        recarregarAdminCarrinhosAbertos().catch(() => {});
      } else {
        atualizarContadorCarrinhosAdmin().catch(() => {});
      }
      // Produtos/Categorias abertos acompanham o outro aparelho
      // (contadores inclusive), só redesenhando se algo mudou e
      // preservando busca/seleção/foco/rolagem/formulário.
      if (abaAdminAtual === 'produtos'
          && !document.getElementById('admin-panel').hidden) {
        recarregarAdminProdutosCiclo().catch(() => {});
      }
      if (abaAdminAtual === 'categorias'
          && !document.getElementById('admin-panel').hidden) {
        recarregarAdminCategoriasCiclo().catch(() => {});
      }
      // Configurações aberta acompanha o outro aparelho quando a
      // tela está limpa; com edição suja/rascunho, só as pausas
      // acompanham, sem descartar o digitado. Meu perfil aberto
      // idem: limpo recarrega, sujo preserva a edição.
      if (abaAdminAtual === 'config'
          && !document.getElementById('admin-panel').hidden) {
        recarregarAdminConfigCiclo().catch(() => {});
      }
      if (abaAdminAtual === 'perfil'
          && !document.getElementById('admin-panel').hidden) {
        recarregarPerfilAdminCiclo().catch(() => {});
      }
      // Pedidos filtrada/buscada aberta também acompanha o outro
      // aparelho (sem marcar aviso como visto: filtrada, o pedido
      // novo pode nem estar na lista). A recarga preserva
      // busca/filtro/foco e só redesenha se algo mudou.
      if (abaAdminAtual === 'pedidos'
          && !document.getElementById('admin-panel').hidden
          && pedidosAdminFiltrados()) {
        recarregarAdminPedidosAbertos().catch(() => {});
      }
      // Clientes aberta acompanha lista/detalhe; fechada, só o
      // contador.
      if (abaAdminAtual === 'clientes'
          && !document.getElementById('admin-panel').hidden) {
        recarregarAdminClientesAbertos().catch(() => {});
      } else {
        atualizarContadorClientesAdmin().catch(() => {});
      }
    }
    // Lista de Pedidos aberta acompanha o que outro aparelho faz:
    // sem isso o notebook mostrava Pendente com o contador em zero.
    // A recarga só redesenha se algo mudou (assinatura dentro de
    // recarregarAdminPedidosAbertos): sem mudança, foco, seleção e
    // rolagem ficam intactos e nenhum clique é engolido a cada 10s.
    const vendoPedidos = vendoPedidosSemFiltro();
    if (!alertar.length && vendoPedidos) {
      const recarregou = await recarregarAdminPedidosAbertos()
        .then(() => true).catch(() => false);
      // Voltar para a aba do navegador com Pedidos aberta e sem
      // filtro/busca é estar olhando: fecha o pop-up e marca como
      // visto, igual a quem já estava na tela. Com filtro/busca o
      // pedido novo pode nem aparecer na lista, então o apito
      // continua como antes (vendoPedidos é falso nesse caso).
      if (recarregou && vendoPedidosSemFiltro()
          && estadoAvisoPedidos.pendentesAviso.length) {
        fecharAvisoPedidoNovo();
      }
    }
    if (!alertar.length) {
      if (removidos.length && !restantes) {
        // Todos os pedidos do aviso já foram atendidos (em outro
        // aparelho): fecha o pop-up, para o apito e marca como
        // visto para não reapitar por eles ao reabrir.
        fecharAvisoPedidoNovo();
      } else if (removidos.length) {
        // Um saiu, outro continua pendente: atualiza o pop-up e
        // segue apitando só pelo que restou.
        mostrarAvisoPedidoNovo();
        agendarRepeticaoSomAviso();
      }
      return;
    }
    if (vendoPedidos
      && (primeiraVerificacao
        ? estadoAvisoPedidos.suprimirPrimeiroAviso : true)) {
      // Lojista já vendo a aba Pedidos sem filtro: a lista se atualiza
      // (preservando as páginas abertas) e conta como visto, sem
      // pop-up. Filtrada/buscada ou página em segundo plano NÃO
      // engole o apito: o pedido novo pode nem aparecer na lista.
      try {
        const desenhou = await recarregarAdminPedidosAbertos();
        // Recarga descartada (busca/filtro novo) ou aba trocada
        // durante a rede não é "ver": segue para o aviso abaixo.
        if (desenhou && vendoPedidosSemFiltro()) {
          fecharAvisoPedidoNovo();
          return;
        }
      } catch (e) { /* segue para o aviso abaixo */ }
    }
    if (primeiraVerificacao && estadoAvisoPedidos.suprimirPrimeiroAviso) {
      fecharAvisoPedidoNovo();
      return;
    }
    mostrarAvisoPedidoNovo();
    if (tocarSom) tocarSomPedidoNovo();
    agendarRepeticaoSomAviso();
  } catch (e) {
    // Sessão vencida NÃO mata o apito em silêncio: avisa e encerra a
    // sessão do painel, para o lojista entrar de novo e voltar a
    // ouvir pedido novo. Falha de rede: tenta no próximo ciclo.
    if (e && e.status === 401 && tokenAdmin()) {
      encerrarSessaoAdmin();
      toast('Sua sessão de lojista expirou e o aviso de pedido novo parou. Entre de novo para voltar a receber os pedidos.'
        + (rascunhoAdminPreservadoNaSaida
          ? ' Seu rascunho não salvo ficou guardado e volta ao entrar de novo na mesma conta.' : ''), false, 9000);
      mostrarAdmin();
    }
  } finally {
    verificandoPedidosNovos = false;
    if (repetirVerificacaoPedidos) {
      repetirVerificacaoPedidos = false;
      verificarPedidosNovos();
    }
  }
}
function mostrarAvisoPedidoNovo() {
  const pendentes = estadoAvisoPedidos.pendentesAviso;
  if (!pendentes.length) return;
  const ultimo = pendentes[pendentes.length - 1];
  document.getElementById('aviso-pedido-titulo').textContent =
    pendentes.length === 1 ? 'Pedido novo!' : `${pendentes.length} pedidos novos!`;
  document.getElementById('aviso-pedido-detalhe').textContent =
    `Pedido #${ultimo.id} · ${ultimo.cliente_nome} · ${fmt(ultimo.total)}`
    + ` · ${ultimo.tipo_entrega === 'retirada' ? 'retirada na loja' : 'entrega'}`;
  document.querySelector('.aviso-pedido-acao').textContent =
    estadoAvisoPedidos.somAtivo && !audioAvisoLiberado()
      ? 'Toque na tela para liberar o som ou aqui para ver os pedidos'
      : 'Toque para ver os pedidos';
  document.getElementById('aviso-pedido-novo').hidden = false;
  if (tituloOriginalPagina === null) tituloOriginalPagina = document.title;
  document.title = '🔔 Pedido novo! — S/A Armazém Pet';
}
function fecharAvisoPedidoNovo(marcarVisto = true) {
  if (marcarVisto) {
    // Abrir a aba Pedidos antes da primeira conferência também é
    // ver: guarda a intenção para a resposta que ainda vai chegar.
    if (estadoAvisoPedidos.primeiraVerificacao) {
      estadoAvisoPedidos.suprimirPrimeiroAviso = true;
    }
    localStorage.setItem(CHAVE_AVISO_PEDIDOS_VISTO_ATE,
      String(marcarAvisosPedidosVistos(estadoAvisoPedidos)));
  }
  tocarSomAoLiberarAudio = false;
  clearInterval(timerRepetirSomAviso);
  timerRepetirSomAviso = null;
  const aviso = document.getElementById('aviso-pedido-novo');
  if (aviso) aviso.hidden = true;
  if (tituloOriginalPagina !== null) {
    document.title = tituloOriginalPagina;
    tituloOriginalPagina = null;
  }
}
function pedidosAdminFiltrados() {
  return !!(document.getElementById('busca-pedidos-admin')?.value.trim()
    || document.getElementById('status-pedidos-admin')?.value);
}
// Está de fato olhando a lista de Pedidos? Painel aberto, aba
// Pedidos na frente, página visível e sem busca/filtro (filtrada, o
// pedido novo pode nem estar na lista — aí o apito não é engolido).
function vendoPedidosSemFiltro() {
  const painel = document.getElementById('admin-panel');
  const aba = document.getElementById('aba-pedidos');
  return !!(painel && !painel.hidden && aba && !aba.hidden
    && document.visibilityState === 'visible'
    && !pedidosAdminFiltrados());
}
async function verPedidosNovos() {
  // Não marca como visto aqui: quem marca é a aba Pedidos, depois
  // que a lista carrega (se falhar, o aviso continua apitando).
  // Limpa busca/filtro para o pedido novo aparecer de verdade —
  // mas guarda o que estava e oferece voltar: apagar a busca que
  // o lojista estava usando, sem avisar, fazia ele perder o fio.
  const busca = document.getElementById('busca-pedidos-admin');
  const status = document.getElementById('status-pedidos-admin');
  const buscaAnterior = busca ? busca.value : '';
  const statusAnterior = status ? status.value : '';
  const rotuloStatusAnterior = status && statusAnterior
    ? (status.options[status.selectedIndex]?.textContent || statusAnterior)
    : '';
  if (busca) busca.value = '';
  if (status) status.value = '';
  try {
    if (document.getElementById('admin-panel').hidden) await mostrarAdmin();
    await abaAdmin('pedidos');
  } catch (e) {
    // Não abriu: devolve busca/filtro como estavam (a lista velha
    // continua combinando com eles) e o aviso segue apitando.
    if (busca) busca.value = buscaAnterior;
    if (status) status.value = statusAnterior;
    return;
  }
  document.getElementById('aba-pedidos')
    .scrollIntoView({ behavior: 'smooth', block: 'start' });
  if (buscaAnterior.trim() || statusAnterior) {
    const partes = [
      buscaAnterior.trim() ? `a busca “${buscaAnterior.trim()}”` : '',
      statusAnterior ? `o filtro ${rotuloStatusAnterior}` : '',
    ].filter(Boolean).join(' e ');
    toast(`Limpei ${partes} para mostrar o pedido novo.`, true, 12000, {
      rotulo: buscaAnterior.trim() && statusAnterior
        ? 'Voltar à busca e ao filtro'
        : buscaAnterior.trim() ? 'Voltar à busca anterior'
          : 'Voltar ao filtro anterior',
      aoClicar: () => {
        const buscaAtual = document.getElementById('busca-pedidos-admin');
        const statusAtual = document.getElementById('status-pedidos-admin');
        if (buscaAtual) buscaAtual.value = buscaAnterior;
        if (statusAtual) statusAtual.value = statusAnterior;
        carregarAdminPedidos(true).catch((e) => {
          toast(`Não consegui voltar à busca anterior agora: ${e.message} `
            + 'A lista mostrada pode estar desatualizada.', false, 8000);
        });
      },
    });
  }
}
function agendarRepeticaoSomAviso() {
  clearInterval(timerRepetirSomAviso);
  timerRepetirSomAviso = setInterval(() => {
    if (deveRepetirSomAviso(estadoAvisoPedidos)) tocarSomPedidoNovo();
    else { clearInterval(timerRepetirSomAviso); timerRepetirSomAviso = null; }
  }, INTERVALO_REPETIR_SOM_MS);
}
// O navegador só libera som depois de um toque/clique da pessoa na
// página. O primeiro toque no painel libera discretamente; se um
// pedido já estiver esperando aviso, o toque apita na hora.
function audioAvisoLiberado() {
  return !!contextoAudioAviso && contextoAudioAviso.state === 'running';
}
function liberarAudioAviso() {
  if (!avisoPedidosAtivo || !tokenAdmin()) return;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;
  if (!contextoAudioAviso) contextoAudioAviso = new AudioCtx();
  // iPhone interrompe o áudio (ligação, outro aplicativo) e o
  // estado vira "interrupted", não "suspended": trata igual, para
  // o apito voltar no próximo toque ou ao voltar para a aba.
  if (contextoAudioAviso.state === 'suspended'
      || contextoAudioAviso.state === 'interrupted') {
    contextoAudioAviso.resume().then(() => {
      if (tocarSomAoLiberarAudio || deveRepetirSomAviso(estadoAvisoPedidos)) {
        tocarSomAoLiberarAudio = false;
        // Atualiza o texto do pop-up (não precisa mais pedir o toque
        // para liberar o som) e apita já neste primeiro clique.
        mostrarAvisoPedidoNovo();
        tocarSomPedidoNovo();
      }
    }).catch(() => {});
  }
}
document.addEventListener('pointerdown', liberarAudioAviso);
document.addEventListener('keydown', liberarAudioAviso);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    // Voltar para a aba: retoma o áudio interrompido/suspenso e
    // confere na hora — com Pedidos aberta sem filtro, isso fecha
    // o pop-up e para o apito (ver verificarPedidosNovos).
    liberarAudioAviso();
    verificarPedidosNovos();
  }
});
// Toque próprio, gerado no navegador: três notas subindo e uma de
// fechamento, como uma campainha de balcão — audível da outra sala,
// sem copiar o som de nenhum aplicativo.
function tocarSomPedidoNovo() {
  if (!estadoAvisoPedidos.somAtivo) return;
  liberarAudioAviso();
  if (!audioAvisoLiberado()) { tocarSomAoLiberarAudio = true; return; }
  const ctx = contextoAudioAviso;
  const inicio = ctx.currentTime + 0.02;
  const notas = [[880, 0], [1174.66, 0.16], [1567.98, 0.32], [1174.66, 0.54]];
  for (const [frequencia, atraso] of notas) {
    const oscilador = ctx.createOscillator();
    const ganho = ctx.createGain();
    oscilador.type = 'sine';
    oscilador.frequency.value = frequencia;
    const t = inicio + atraso;
    ganho.gain.setValueAtTime(0.0001, t);
    ganho.gain.exponentialRampToValueAtTime(0.28, t + 0.02);
    ganho.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
    oscilador.connect(ganho).connect(ctx.destination);
    oscilador.start(t);
    oscilador.stop(t + 0.45);
  }
}
function atualizarBotaoSomPedidos() {
  const botao = document.getElementById('btn-som-pedidos');
  if (!botao) return;
  const ligado = estadoAvisoPedidos.somAtivo;
  botao.setAttribute('aria-pressed', String(ligado));
  botao.classList.toggle('desligado', !ligado);
  botao.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>'
    + (ligado ? '' : '<path d="m3 3 18 18"/>') + '</svg>'
    + `<span>Som de pedido novo: ${ligado ? 'ligado' : 'desligado'}</span>`;
}
function alternarSomPedidos() {
  estadoAvisoPedidos.somAtivo = !estadoAvisoPedidos.somAtivo;
  localStorage.setItem('aviso_pedidos_som', estadoAvisoPedidos.somAtivo ? '1' : '0');
  atualizarBotaoSomPedidos();
  if (estadoAvisoPedidos.somAtivo) {
    liberarAudioAviso();
    tocarSomPedidoNovo(); // toque de teste: já confirma que apita
    agendarRepeticaoSomAviso();
    toast('Som de pedido novo ligado!', true);
  } else {
    clearInterval(timerRepetirSomAviso);
    timerRepetirSomAviso = null;
    toast('Som de pedido novo desligado. O pop-up continua aparecendo.');
  }
}

// Texto do agendamento na lista do lojista: em promoção agora,
// agendada para entrar, ou encerrada.
function textoPromoAdmin(p) {
  const variantes = p.variantes || [];
  // Inativo não está vendendo: sem etiqueta EM PROMOÇÃO, o texto diz
  // que a promoção volta ao reativar.
  const inativo = p.ativo === 0 || p.ativo === false;
  if (variantes.length) {
    // Todas as promoções aparecem: a vigente de uma opção não
    // esconde a agendada de outra, e agendada lista TODAS (antes
    // só a primeira aparecia e o resto sumia da lista do lojista).
    const partes = [];
    const ativas = variantes.filter(opcaoEmPromocao);
    if (ativas.length) {
      partes.push(inativo
        ? `<small class="muted">· promoção vigente, mas produto inativo (opção(ões): ${esc(ativas.map((v) => v.rotulo).join(', '))}) — volta ao reativar</small>`
        : `<span class="etiqueta">EM PROMOÇÃO</span> <small class="muted">opção(ões): ${esc(ativas.map((v) => v.rotulo).join(', '))}</small>`);
    }
    // Preço promocional vigente com desconto arredondado 0%: vale
    // como preço, mas não acende a vitrine de ofertas — o lojista
    // precisa saber por que não há etiqueta EM PROMOÇÃO.
    const vigentesSemVitrine = variantes.filter((v) => {
      const pr = promoDoItemCliente(v);
      return pr && pr.valePreco && !pr.ativa;
    });
    if (vigentesSemVitrine.length) {
      partes.push(inativo
        ? `<small class="muted">· promoção vigente, mas produto inativo (opção(ões): ${esc(vigentesSemVitrine.map((v) => v.rotulo).join(', '))}) — volta ao reativar</small>`
        : `<small class="muted">· preço promocional vigente com desconto menor que 1% (opção(ões): ${esc(vigentesSemVitrine.map((v) => v.rotulo).join(', '))}) — vale o preço, fora das ofertas</small>`);
    }
    const vigentesEsgotadas = variantes.filter((v) => {
      const pr = promoDoItemCliente(v); return pr && pr.vigente && !(v.estoque > 0);
    });
    if (vigentesEsgotadas.length) {
      partes.push(`<small class="muted">· promoção vigente, mas esgotado (opção ${esc(vigentesEsgotadas.map((v) => v.rotulo).join(', '))}) — volta ao repor estoque</small>`);
    }
    const agendadas = variantes
      .map((v) => ({ v, promo: promoDoItemCliente(v) }))
      .filter((x) => x.promo && !x.promo.vigente && x.promo.inicio
        && normalizarDataPromoCliente(x.promo.inicio) > agoraLocalCliente());
    if (agendadas.length) {
      partes.push(`<small class="muted">· promoção agendada: ${agendadas.map((x) => `opção ${esc(x.v.rotulo)} em ${fmtDataHora(x.promo.inicio)}${x.promo.fim ? ' até ' + fmtDataHora(x.promo.fim) : ''}`).join('; ')}</small>`);
    }
    return partes.length ? ` ${partes.join(' ')}` : '';
  }
  if (p.preco_promocional == null) return '';
  const promo = promoDoItemCliente(p);
  if (promo && promo.vigente) return inativo
    ? ' <small class="muted">· promoção vigente, mas produto inativo — volta ao reativar</small>'
    : !(p.estoque > 0)
      ? ' <small class="muted">· promoção vigente, mas esgotado — volta ao repor estoque</small>'
      : promo.ativa
        ? ' <span class="etiqueta">EM PROMOÇÃO</span>'
        : ' <small class="muted">· preço promocional vigente com desconto menor que 1% — vale o preço, fora das ofertas</small>';
  if (p.promo_inicio && normalizarDataPromoCliente(p.promo_inicio) > agoraLocalCliente()) {
    return ` <small class="muted">· promoção agendada: ${fmtDataHora(p.promo_inicio)}${p.promo_fim ? ' até ' + fmtDataHora(p.promo_fim) : ''}</small>`;
  }
  if (p.promo_fim) return ` <small class="muted">· promoção encerrada em ${fmtDataHora(p.promo_fim)}</small>`;
  return '';
}

// Linha do lojista para produto com opções: preço "a partir de" (o
// menor vigente com estoque), estoque total somado e cada opção com
// preço/estoque — sem esconder opção esgotada nem promoção da opção.
function resumoOpcoesAdmin(p) {
  const variantes = p.variantes || [];
  if (!variantes.length) return '';
  const estoqueTotal = variantes.reduce(
    (soma, v) => soma + Math.max(0, Number(v.estoque) || 0), 0);
  const opcoes = variantes.map((v) => {
    const promo = promoDoItemCliente(v);
    const emPromo = !!(promo && promo.ativa);
    const promoVigente = !!(promo && promo.vigente);
    return `${esc(v.rotulo)}: ${promoVigente ? `<span class="preco-antigo">${fmt(v.preco)}</span> ${fmt(v.preco_promocional)}` : fmt(precoVarianteVigente(p, v))} · estoque ${v.estoque}${emPromo && !(p.ativo === 0 || p.ativo === false) ? ' · em promoção' : promoVigente ? (p.ativo === 0 || p.ativo === false) ? ' · promoção vigente, produto inativo' : !(v.estoque > 0) ? ' · promoção vigente, esgotado' : ' · preço promocional vigente, desconto menor que 1% (fora das ofertas)' : ''}`;
  }).join(' · ');
  return `<br><small class="muted opcoes-admin">${variantes.length} opção(ões) · estoque total ${estoqueTotal} — ${opcoes}</small>`;
}
// Preço na lista do lojista (NÃO é o cartão do cliente — esse usa
// resumoPrecoProduto direto e não muda aqui): promoção VIGENTE
// aparece com preço antigo riscado + promocional mesmo esgotada ou
// inativa, igual à linha de cada opção em resumoOpcoesAdmin; o
// textoPromoAdmin ao lado é quem nomeia "esgotado"/"inativo".
// Agendada ou encerrada (fora da janela) não mostra promocional.
function precoAdminHtml(p) {
  const variantes = p.variantes || [];
  if (!variantes.length) {
    const promo = promoDoItemCliente(p);
    if (promo && promo.vigente) {
      return `<span class="preco-antigo">${fmt(promo.base)}</span> <strong>${fmt(promo.preco)}</strong>`;
    }
    return `<strong>${fmt(precoVigente(p))}</strong>`;
  }
  const resumo = resumoPrecoProduto(p);
  if (!resumo.esgotado) {
    return `${resumo.base != null ? `<span class="preco-antigo">${fmt(resumo.base)}</span> ` : ''}<strong><small class="muted">a partir de </small>${fmt(resumo.preco)}</strong>`;
  }
  // Todas as opções esgotadas: "Esgotado" sem esconder o preço —
  // "a partir de" o menor entre as opções, contando a promoção
  // vigente de cada uma (igual à linha da opção), com a base
  // riscada quando a mais barata é a que está em promoção vigente.
  const opcoes = variantes.map((v) => {
    const promo = promoDoItemCliente(v);
    const vigente = !!(promo && promo.vigente);
    return {
      preco: vigente ? promo.preco : Number(v.preco),
      base: vigente ? promo.base : null,
    };
  }).sort((a, b) => a.preco - b.preco
    || Number(b.base != null) - Number(a.base != null));
  const menor = opcoes[0];
  return `<strong>Esgotado</strong> · ${menor.base != null ? `<span class="preco-antigo">${fmt(menor.base)}</span> ` : ''}<strong><small class="muted">a partir de </small>${fmt(menor.preco)}</strong>`;
}

// Lista do lojista paginada no servidor (etapa 3): busca, filtro
// "sem foto" e contadores valem para o catálogo inteiro, mas a tela
// só baixa uma página de cada vez. window._produtosAdmin vira um
// cache dos produtos já baixados (edição/massa), não o catálogo todo.
let paginaAdminProdutos = 1;
// Cursor da próxima página que o servidor devolve (cursor_proxima,
// igual à vitrine): o "Mostrar mais" manda esse cursor no corpo da
// consulta em vez do deslocamento, para excluir produto da página
// anterior em outro aparelho não pular o próximo da lista.
// Servidor antigo, sem cursor_proxima na resposta, cai no
// deslocamento de sempre (pagina) — daí o "disponível" separado
// do valor: cursor nulo COM campo na resposta é fim da lista.
let cursorAdminProdutos = null;
let cursorAdminProdutosDisponivel = false;
let totalAdminProdutos = 0;
let totalGeralAdmin = 0;
let semFotoTotalAdmin = 0;
let contagensCategoriasAdmin = {};
let semCategoriaTotalAdmin = 0;
let produtosAdminCarregados = [];
let seqAdminProdutos = 0; // troca de busca/filtro invalida página em voo
const produtosAdminCache = new Map();
function guardarProdutosAdminCache(lista) {
  for (const p of lista || []) produtosAdminCache.set(p.id, p);
  window._produtosAdmin = [...produtosAdminCache.values()];
}
// Ids das fotos que a tela viu quebradas e cuja marca ainda vale
// (10 minutos). Vão no CORPO da consulta, nunca na URL: com
// milhares de quebradas, os ids na URL passavam de 10.000
// caracteres, o servidor recusava e a lista velha ficava sem aviso.
// Mesmo hash curto do servidor (FNV-1a 64 do endereço): a marca vai
// compacta [id, hash], não com o endereço inteiro — milhares de
// fotos quebradas estouravam os 100kb do corpo e a lista inteira
// caía no erro genérico. O servidor confere o hash contra o
// endereço atual: foto trocada sai do "Sem foto" na hora.
function hashEnderecoFotoCliente(imagem) {
  let h = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(String(imagem || '').trim())) {
    h ^= BigInt(byte);
    h = (h * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return h.toString(16).padStart(16, '0');
}
function fotosQuebradasAdminConsulta() {
  const agora = Date.now();
  const validas = [...fotosQuebradasAdmin.entries()]
    .filter(([id]) => agora - (fotosQuebradasQuando.get(id) || 0) <= VALIDADE_FOTO_QUEBRADA_MS)
    // Mais recentes primeiro: se um dia passar do orçamento, quem
    // fica de fora é a marca mais velha, perto de vencer.
    .sort((a, b) => (fotosQuebradasQuando.get(b[0]) || 0)
      - (fotosQuebradasQuando.get(a[0]) || 0));
  const entradas = [];
  let tamanho = 2;
  for (const [id, imagem] of validas) {
    const entrada = [id, hashEnderecoFotoCliente(imagem)];
    tamanho += JSON.stringify(entrada).length + 1;
    if (tamanho > 450000) break;
    entradas.push(entrada);
  }
  return entradas;
}
// Filtros da lista do lojista para o POST /consulta: busca (colada
// longa inclusive, sem estourar URL nem teto de 200), "sem foto" e
// TODAS as quebradas conhecidas — também fora do filtro, para o
// contador do botão enxergar as mesmas que o filtro mostraria.
function corpoAdminProdutos(extra = {}) {
  const corpo = { ...extra, quebradas: fotosQuebradasAdminConsulta() };
  if (buscaAdmin.trim()) corpo.busca = buscaAdmin.trim().slice(0, 120);
  if (filtroSemFotoAdmin) corpo.sem_foto = true;
  return corpo;
}
async function consultarAdminProdutos(corpo) {
  return api('/api/admin/produtos/consulta', {
    metodo: 'POST', corpo, token: tokenAdmin(),
  });
}
// Reconstrói os seletores de categoria do formulário e da edição
// em massa de Produtos com a lista nova, preservando a escolha.
// Categoria escolhida que foi EXCLUÍDA em outro aparelho não vira
// "Sem categoria"/"Manter a categoria" em silêncio: devolve o aviso
// nomeando a categoria (igual ao rascunho F5) para quem chamou
// mostrar, e a escolha volta para o padrão dito no aviso.
function atualizarSeletoresCategoriaAdmin(cats) {
  const avisos = [];
  const seletores = [
    { id: 'prod-categoria', vazio: 'Sem categoria', onde: 'no formulário de produto',
      opcoes: '<option value="">Sem categoria</option>' },
    { id: 'massa-categoria', vazio: 'Manter a categoria', onde: 'na edição em massa de Produtos',
      opcoes: '<option value="">Manter a categoria</option>'
        + '<option value="__sem__">Sem categoria</option>' },
  ];
  for (const seletor of seletores) {
    const sel = document.getElementById(seletor.id);
    if (!sel) continue;
    const valor = sel.value;
    const nome = sel.selectedOptions[0]?.textContent || '';
    sel.innerHTML = seletor.opcoes
      + cats.map((c) => `<option value="${c.id}">${esc(c.nome)}</option>`).join('');
    if ([...sel.options].some((o) => o.value === valor)) {
      sel.value = valor;
    } else {
      sel.value = '';
      if (valor && valor !== '__sem__') {
        avisos.push(`a categoria "${nome}" que estava escolhida ${seletor.onde} `
          + `não existe mais (foi excluída em outro aparelho) e a escolha voltou `
          + `para "${seletor.vazio}" — confira antes de salvar`);
      }
    }
  }
  // Massa da aba Categorias guarda a escolha fora do seletor (o
  // painel é redesenhado): categoria excluída limpa o campo com o
  // mesmo aviso nomeando, em vez de virar "Manter" calado.
  const campoMassa = camposMassaCategoriaAdmin.categoria;
  if (campoMassa && campoMassa !== '__sem__'
      && !cats.some((c) => String(c.id) === campoMassa)) {
    const nome = categoriasAdmin.find(
      (c) => String(c.id) === campoMassa)?.nome
      || [...(document.getElementById('cat-massa-categoria')?.options || [])]
        .find((o) => o.value === campoMassa)?.textContent
      || 'escolhida';
    camposMassaCategoriaAdmin.categoria = '';
    avisos.push(`a categoria "${nome}" que estava escolhida na edição em massa `
      + 'de Categorias não existe mais (foi excluída em outro aparelho) e a '
      + 'escolha voltou para "Manter a categoria" — confira antes de aplicar');
  }
  if (avisos.length) capturarRascunhosProdutosAdmin();
  return avisos;
}
async function carregarAdminProdutos(reiniciar = true, botao = null, paginaAlvo = null) {
  if (reiniciar) {
    paginaAdminProdutos = 1; produtosAdminCarregados = [];
    cursorAdminProdutos = null; cursorAdminProdutosDisponivel = false;
    seqAdminProdutos++;
  }
  const seq = seqAdminProdutos;
  const [cats, r] = await Promise.all([
    api('/api/categorias'),
    consultarAdminProdutos(corpoAdminProdutos(
      !reiniciar && cursorAdminProdutosDisponivel && cursorAdminProdutos != null
        ? { cursor: cursorAdminProdutos, por_pagina: LOTE_ADMIN }
        : { pagina: paginaAlvo || paginaAdminProdutos, por_pagina: LOTE_ADMIN })),
  ]);
  if (seq !== seqAdminProdutos) return false; // filtro trocou no meio: página velha fora
  // Página só avança com a resposta aceita: clique descartado pelo
  // ciclo de ~1min não faz a lista crescer sozinha no ciclo seguinte.
  if (paginaAlvo) paginaAdminProdutos = paginaAlvo;
  // Recarregar a lista reconstrói os selects, mas NÃO reseta a
  // categoria escolhida no formulário/edição em massa em silêncio
  // (salvar tirava o produto da categoria sem o lojista ver):
  // categoria excluída em outro aparelho avisa nomeando.
  const avisosCategoria = atualizarSeletoresCategoriaAdmin(cats);
  categoriasAdmin = cats;
  categoriasAdminCarregadas = true;
  if (avisosCategoria.length) {
    toast(`Atenção: ${avisosCategoria.join('; ')}.`, false, 12000);
  }
  const novos = (r.produtos || []).filter((p) => !produtosAdminCarregados.some((x) => x.id === p.id));
  produtosAdminCarregados = produtosAdminCarregados.concat(novos);
  guardarProdutosAdminCache(r.produtos || []);
  if ('cursor_proxima' in r) {
    cursorAdminProdutosDisponivel = true;
    cursorAdminProdutos = r.cursor_proxima || null;
  } else {
    cursorAdminProdutosDisponivel = false;
    cursorAdminProdutos = null;
  }
  totalAdminProdutos = r.total ?? produtosAdminCarregados.length;
  totalGeralAdmin = r.total_geral ?? totalAdminProdutos;
  semFotoTotalAdmin = r.sem_foto_total ?? semFotoTotalAdmin;
  contagensCategoriasAdmin = r.contagens_categorias || {};
  semCategoriaTotalAdmin = r.sem_categoria_total ?? 0;
  const contador = document.getElementById('contador-tab-produtos');
  if (contador) contador.textContent = totalGeralAdmin ? `(${totalGeralAdmin})` : '';
  renderAdminProdutos();
  return true;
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
// A lista de categorias já carregou nesta sessão do painel? Sem
// isto, rascunho restaurado com a rede caída declarava a categoria
// "não existe mais" só porque o seletor ainda estava vazio.
let categoriasAdminCarregadas = false;
// Lista pesada no celular: desenha em lotes de 60 linhas. Busca,
// filtro e seleção em massa continuam valendo para o conjunto
// filtrado inteiro — o lote é só o desenho na tela.
const LOTE_ADMIN = 60;
// Recarrega até a página já aberta, sem perder o lugar: salvar,
// excluir, editar em massa e voltar à aba não jogam a lista para o
// começo nem perdem as páginas do "Mostrar mais".
async function recarregarAdminProdutosAbertos() {
  const paginasAbertas = paginaAdminProdutos;
  const rolagem = window.scrollY;
  await carregarAdminProdutos(true);
  while (paginaAdminProdutos < paginasAbertas
      && produtosAdminCarregados.length < totalAdminProdutos
      && (!cursorAdminProdutosDisponivel || cursorAdminProdutos != null)) {
    await carregarAdminProdutos(false, null, paginaAdminProdutos + 1);
  }
  window.scrollTo(0, rolagem);
}

let mostrandoMaisProdutosAdmin = false;
async function mostrarMaisAdminProdutos(botao) {
  if (mostrandoMaisProdutosAdmin) return;
  mostrandoMaisProdutosAdmin = true;
  const restaurar = botao ? botaoCarregando(botao, 'Carregando…') : null;
  try {
    const desenhou = await carregarAdminProdutos(
      false, null, paginaAdminProdutos + 1);
    if (desenhou === false) {
      toast('A busca/filtro mudou enquanto carregava. Toque em "Mostrar mais produtos" de novo.');
    }
  } catch (e) {
    toast('Não consegui carregar mais produtos agora. Tente de novo.');
  } finally {
    mostrandoMaisProdutosAdmin = false;
    if (restaurar) restaurar();
  }
}
// Aba Produtos aberta acompanha o outro aparelho no ciclo de
// ~1min: busca as páginas já abertas para uma lista temporária e
// SÓ redesenha se algo mudou — busca, seleção, foco, rolagem e o
// formulário (inclusive opções digitadas) ficam intactos.
async function recarregarAdminProdutosCiclo() {
  if (mostrandoMaisProdutosAdmin || salvandoProdutoAdmin
      || verificandoFotosAdmin) return false;
  const token = tokenAdmin();
  const seq = seqAdminProdutos;
  const busca = buscaAdmin;
  const filtro = filtroSemFotoAdmin;
  const paginasAbertas = Math.max(1, paginaAdminProdutos);
  const aindaVale = () => tokenAdmin() === token
    && seqAdminProdutos === seq && buscaAdmin === busca
    && filtroSemFotoAdmin === filtro && abaAdminAtual === 'produtos';
  const [cats, primeira] = await Promise.all([
    api('/api/categorias'),
    consultarAdminProdutos(corpoAdminProdutos(
      { pagina: 1, por_pagina: LOTE_ADMIN })),
  ]);
  if (!aindaVale()) return false;
  let novaLista = [...(primeira.produtos || [])];
  let cursor = 'cursor_proxima' in primeira
    ? (primeira.cursor_proxima || null) : null;
  let cursorDisponivel = 'cursor_proxima' in primeira;
  let pagina = 1;
  let ultimo = primeira;
  while (pagina < paginasAbertas
      && novaLista.length < (ultimo.total ?? novaLista.length)
      && (!cursorDisponivel || cursor != null)) {
    pagina++;
    ultimo = await consultarAdminProdutos(corpoAdminProdutos(
      cursorDisponivel && cursor != null
        ? { cursor, por_pagina: LOTE_ADMIN }
        : { pagina, por_pagina: LOTE_ADMIN }));
    if (!aindaVale()) return false;
    const conhecidos = new Set(novaLista.map((x) => x.id));
    novaLista = novaLista.concat(
      (ultimo.produtos || []).filter((x) => !conhecidos.has(x.id)));
    if ('cursor_proxima' in ultimo) {
      cursorDisponivel = true;
      cursor = ultimo.cursor_proxima || null;
    } else {
      cursorDisponivel = false;
      cursor = null;
    }
  }
  const assinaturaNova = JSON.stringify([
    cats, novaLista, ultimo.total, ultimo.total_geral,
    ultimo.sem_foto_total, ultimo.contagens_categorias,
    ultimo.sem_categoria_total]);
  const assinaturaAtual = JSON.stringify([
    categoriasAdmin, produtosAdminCarregados, totalAdminProdutos,
    totalGeralAdmin, semFotoTotalAdmin, contagensCategoriasAdmin,
    semCategoriaTotalAdmin]);
  // Categorias do seletor podem ter mudado mesmo com a lista igual.
  const selProd = document.getElementById('prod-categoria');
  const opcoesAtuais = selProd
    ? [...selProd.options].map((o) => `${o.value}:${o.textContent}`).join('|')
    : '';
  const opcoesNovas = ['', ...cats.map((c) => `${c.id}:${c.nome}`)].join('|')
    .replace(/^\|/, ':Sem categoria|');
  if (assinaturaNova === assinaturaAtual && opcoesAtuais === opcoesNovas) {
    return true; // nada mudou: nenhum clique é engolido
  }
  const rolagem = window.scrollY;
  categoriasAdmin = cats;
  categoriasAdminCarregadas = true;
  produtosAdminCarregados = novaLista;
  guardarProdutosAdminCache(novaLista);
  paginaAdminProdutos = pagina;
  cursorAdminProdutos = cursor;
  cursorAdminProdutosDisponivel = cursorDisponivel;
  totalAdminProdutos = ultimo.total ?? novaLista.length;
  totalGeralAdmin = ultimo.total_geral ?? totalAdminProdutos;
  semFotoTotalAdmin = ultimo.sem_foto_total ?? semFotoTotalAdmin;
  contagensCategoriasAdmin = ultimo.contagens_categorias || {};
  semCategoriaTotalAdmin = ultimo.sem_categoria_total ?? 0;
  const contador = document.getElementById('contador-tab-produtos');
  if (contador) contador.textContent = totalGeralAdmin ? `(${totalGeralAdmin})` : '';
  // Seletores de categoria acompanham, preservando a escolha do
  // formulário/massa (o resto do formulário não é tocado);
  // categoria excluída em outro aparelho avisa nomeando.
  const avisosCategoria = atualizarSeletoresCategoriaAdmin(cats);
  renderAdminProdutos();
  if (avisosCategoria.length) {
    toast(`Atenção: ${avisosCategoria.join('; ')}.`, false, 12000);
  }
  window.scrollTo(0, rolagem);
  return true;
}

function normalizarBusca(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function produtoSemFotoAdmin(p) {
  const imagem = String(p.imagem || '').trim();
  if (!imagem) return true;
  if (/fbcdn|facebook|instagram|cdninstagram/i.test(imagem)) return true;
  return fotoQuebradaValida(p.id, imagem);
}

// Contador do servidor: sem link + link do Facebook expirado + fotos
// que a tela viu quebradas (mandadas na consulta). Coerente com a
// lista filtrada, sem baixar o catálogo para contar.
function atualizarBotaoFiltroSemFotoAdmin() {
  const botao = document.getElementById('btn-filtro-sem-foto');
  if (!botao) return;
  botao.textContent = semFotoTotalAdmin > 0 ? `Sem foto (${semFotoTotalAdmin})` : 'Sem foto';
  botao.classList.toggle('ativo', filtroSemFotoAdmin);
  botao.setAttribute('aria-pressed', String(filtroSemFotoAdmin));
}

function produtosVisiveisAdmin() {
  return produtosAdminCarregados;
}

function renderAdminProdutos() {
  const focoAdmin = capturarFocoAdmin('lista-produtos-admin');
  const visiveis = produtosAdminCarregados;
  const el = document.getElementById('lista-produtos-admin');
  atualizarBotaoFiltroSemFotoAdmin();
  document.getElementById('contador-admin-produtos').textContent =
    totalGeralAdmin === 0 ? '' : (totalAdminProdutos === totalGeralAdmin
      ? `${totalGeralAdmin} produto(s)`
      : `${totalAdminProdutos} de ${totalGeralAdmin} produtos`);
  if (totalGeralAdmin === 0) {
    el.innerHTML = '<p class="empty empty-compact">Nenhum produto cadastrado ainda.<br><span class="small">Use o formulário acima para adicionar o primeiro produto da loja.</span></p>';
  } else if (totalAdminProdutos === 0) {
    const temBusca = buscaAdmin.trim() !== '';
    if (filtroSemFotoAdmin && temBusca) {
      el.innerHTML = `<p class="empty empty-compact">Nenhum produto sem foto com essa busca.<br><span class="small">Confira a escrita ou limpe a busca e o filtro para ver a lista completa.</span></p>
        <button class="btn-ghost btn-limpar-busca" type="button" onclick="limparBuscaEFiltroAdmin()">Limpar busca e filtro</button>`;
    } else if (filtroSemFotoAdmin) {
      el.innerHTML = `<p class="empty empty-compact">Nenhum produto sem foto.<br><span class="small">Todos os produtos da lista já têm foto.</span></p>
        <button class="btn-ghost btn-limpar-busca" type="button" onclick="limparBuscaEFiltroAdmin()">Mostrar todos os produtos</button>`;
    } else {
      el.innerHTML = `<p class="empty empty-compact">Nenhum produto com essa busca.<br><span class="small">Confira a escrita ou limpe a busca para ver a lista completa.</span></p>
        <button class="btn-ghost btn-limpar-busca" type="button" onclick="limparBuscaAdmin()">Limpar busca</button>`;
    }
  } else {
    el.innerHTML = visiveis.map((p) => `
      <div class="item-lista">
        <input type="checkbox" class="selecao-produto" value="${p.id}" data-foco-admin="selecionar-produto-${p.id}" ${selecionadosAdmin.has(p.id) ? 'checked' : ''} onchange="atualizarBarraExclusao()" aria-label="Selecionar ${esc(p.nome)}">
        ${p.imagem
          ? `<img class="mini-foto" data-produto-id="${p.id}" data-src="${esc(p.imagem)}" alt="" loading="lazy" decoding="async">`
          : `<div class="mini-foto sem-foto">Sem foto</div>`}
        <div class="item-info">
          <strong>${esc(p.nome)}</strong>
          ${precoAdminHtml(p)}${textoPromoAdmin(p)}
          <small class="muted"> · ${esc(p.categoria_nome || 'Sem categoria')} · estoque ${(p.variantes || []).length ? (p.variantes.reduce((soma, v) => soma + Math.max(0, Number(v.estoque) || 0), 0)) : p.estoque} · ${p.ativo ? 'Ativo' : 'Inativo'}</small>${resumoOpcoesAdmin(p)}
        </div>
        <div class="acoes">
          <button class="btn-small" type="button" data-foco-admin="editar-produto-${p.id}" onclick="editarProduto(${p.id})">Editar</button>
          <button class="btn-small perigo" type="button" data-foco-admin="excluir-produto-${p.id}" onclick="excluirProduto(${p.id}, this)">Excluir</button>
        </div>
      </div>`).join('')
      + (visiveis.length < totalAdminProdutos
          && (!cursorAdminProdutosDisponivel || cursorAdminProdutos != null)
        ? `<div class="mostrar-mais"><p class="muted small">Mostrando ${visiveis.length} de ${totalAdminProdutos} produtos</p>
           <button type="button" class="btn-ver-mais" data-foco-admin="mostrar-mais-produtos" onclick="mostrarMaisAdminProdutos(this)">Mostrar mais produtos</button></div>`
        : (totalAdminProdutos > LOTE_ADMIN
          ? `<div class="mostrar-mais"><p class="muted small">Mostrando todos os ${totalAdminProdutos} produtos</p></div>` : ''));
  }
  atualizarBarraExclusao();
  restaurarFocoAdmin(focoAdmin);
  // As miniaturas usam o mesmo carregamento preguiçoso da vitrine:
  // só as desenhadas (e perto da tela) são conferidas.
  observarFotos();
}

let timerBuscaAdmin = null;
// Atualizar a lista falhando NUNCA é silencioso: a lista velha na
// tela sem aviso faz o lojista achar que o filtro/busca não achou
// nada (era o "Sem foto" com muitas quebradas). Avisa e mantém a
// lista anterior visível, dizendo que ela pode estar desatualizada.
async function carregarAdminProdutosComAviso() {
  try {
    await carregarAdminProdutos(true);
  } catch (e) {
    toast('Não consegui atualizar a lista de produtos agora. A lista mostrada pode estar desatualizada — confira a internet e tente de novo.', false, 8000);
  }
}
function filtrarAdminProdutos() {
  buscaAdmin = document.getElementById('busca-admin').value;
  clearTimeout(timerBuscaAdmin);
  timerBuscaAdmin = setTimeout(carregarAdminProdutosComAviso, 300);
}
let verificandoFotosAdmin = false;
let seqVerificandoFotosAdmin = 0;
async function verificarTodasFotosAdmin(botao) {
  if (verificandoFotosAdmin) return;
  verificandoFotosAdmin = true;
  const seqVerificacao = ++seqVerificandoFotosAdmin;
  const textoOriginal = botao ? botao.textContent : '';
  // Amarrada à conta/token de quem clicou: sair (ou entrar em outra
  // conta) no meio para a verificação — ela não continua marcando
  // foto quebrada nem repovoa as marcas que o Sair acabou de limpar.
  const token = tokenAdmin();
  const contaId = (adminEuGuardado() || {}).id ?? null;
  const aindaVale = () => !!token && tokenAdmin() === token
    && seqVerificandoFotosAdmin === seqVerificacao
    && ((adminEuGuardado() || {}).id ?? null) === contaId;
  try {
    const r = await api('/api/admin/produtos/fotos-externas', { token });
    if (!aindaVale()) return;
    const fotos = r.fotos || [];
    let conferidas = 0;
    let quebradas = 0;
    const fila = [...fotos];
    const conferirUma = (foto) => new Promise((resolve) => {
      const img = new Image();
      const timer = setTimeout(() => { img.src = ''; resolve(false); }, 10000);
      img.onload = () => { clearTimeout(timer); resolve(true); };
      img.onerror = () => { clearTimeout(timer); resolve(false); };
      img.src = foto.imagem;
    });
    const trabalhador = async () => {
      while (fila.length && aindaVale()) {
        const foto = fila.shift();
        // Foto lenta (passou de 10s) ou falha passageira ganha UMA
        // segunda tentativa antes de entrar como quebrada — igual
        // à miniatura da lista, que já tentava de novo.
        let ok = await conferirUma(foto);
        if (!ok && aindaVale()) ok = await conferirUma(foto);
        if (!aindaVale()) return;
        conferidas++;
        if (!ok) {
          quebradas++;
          fotosQuebradasAdmin.set(foto.id, foto.imagem);
          fotosQuebradasQuando.set(foto.id, Date.now());
        } else if (fotosQuebradasAdmin.get(foto.id) === foto.imagem) {
          fotosQuebradasAdmin.delete(foto.id);
          fotosQuebradasQuando.delete(foto.id);
        }
        if (botao) botao.textContent = `Verificando fotos… ${conferidas}/${fotos.length}`;
      }
    };
    await Promise.all(Array.from({ length: 8 }, trabalhador));
    if (!aindaVale()) return;
    // O que ficou FORA desta verificação é dito, não some calado:
    // link de Facebook/Instagram (já conta como "Sem foto") e foto
    // nossa com o arquivo sumido do servidor (idem).
    const fora = r.fora_da_verificacao || {};
    const partesFora = [];
    if (fora.redes_sociais) {
      partesFora.push(`${fora.redes_sociais} link(s) de Facebook/Instagram`);
    }
    if (fora.uploads_sumidos) {
      partesFora.push(`${fora.uploads_sumidos} foto(s) nossa(s) com o arquivo sumido`);
    }
    const textoFora = partesFora.length
      ? ` Fora desta verificação: ${partesFora.join(' e ')} — essas já contam como "Sem foto".`
      : '';
    toast((quebradas
      ? `${quebradas} foto(s) quebrada(s) encontrada(s) em ${fotos.length} links. Elas entram no filtro "Sem foto".`
      : fotos.length
        ? `Todas as ${fotos.length} fotos externas estão abrindo.`
        : 'Nenhum link externo de foto para verificar.') + textoFora,
    !quebradas, partesFora.length ? 10000 : 7000);
    try {
      await recarregarAdminProdutosAbertos();
    } catch (e) {
      if (aindaVale()) {
        toast('As fotos foram verificadas, mas não consegui atualizar a lista agora. A lista mostrada pode estar desatualizada — tente de novo em instantes.', false, 8000);
      }
    }
  } catch (e) {
    if (aindaVale()) {
      toast('Não consegui verificar as fotos agora. Confira a internet e tente de novo.');
    }
  } finally {
    // Só a verificação mais recente desliga a trava e restaura o
    // botão: a antiga, interrompida pelo Sair, não mexe na nova.
    if (seqVerificandoFotosAdmin === seqVerificacao) {
      verificandoFotosAdmin = false;
      if (botao) botao.textContent = textoOriginal || 'Verificar todas as fotos';
    }
  }
}

function alternarFiltroSemFotoAdmin() {
  filtroSemFotoAdmin = !filtroSemFotoAdmin;
  carregarAdminProdutosComAviso();
}
function limparBuscaAdmin() {
  document.getElementById('busca-admin').value = '';
  buscaAdmin = '';
  carregarAdminProdutosComAviso();
}
function limparBuscaEFiltroAdmin() {
  document.getElementById('busca-admin').value = '';
  buscaAdmin = '';
  filtroSemFotoAdmin = false;
  carregarAdminProdutosComAviso();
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
  const selecionadosVisiveis = produtosAdminCarregados
    .filter((p) => selecionadosAdmin.has(p.id)).length;
  const totalSelecionados = selecionadosAdmin.size;
  const barra = document.getElementById('barra-exclusao');
  barra.hidden = totalGeralAdmin === 0;
  document.getElementById('contador-selecionados').textContent =
    totalSelecionados === 0 ? '' : `${totalSelecionados} selecionado(s)`;
  document.getElementById('btn-excluir-selecionados').disabled = totalSelecionados === 0;
  document.getElementById('btn-excluir-selecionados').textContent =
    totalSelecionados === 0 ? 'Excluir selecionados' : `Excluir selecionados (${totalSelecionados})`;
  document.getElementById('btn-editar-selecionados').disabled = totalSelecionados === 0;
  document.getElementById('btn-editar-selecionados').textContent =
    totalSelecionados === 0 ? 'Editar selecionados' : `Editar selecionados (${totalSelecionados})`;
  const btnLimparSelecao = document.getElementById('btn-limpar-selecao');
  if (btnLimparSelecao) btnLimparSelecao.disabled = totalSelecionados === 0;
  // Título do painel aberto acompanha marcar/desmarcar (igual à
  // massa de Categorias): contagem velha fazia aplicar achando que
  // eram outros produtos.
  const tituloMassa = document.getElementById('edicao-massa-titulo');
  if (tituloMassa) {
    tituloMassa.textContent =
      `Editar ${totalSelecionados} produto(s) selecionado(s)`;
  }
  const todos = document.getElementById('selecionar-todos');
  todos.checked = totalAdminProdutos > 0 && totalSelecionados >= totalAdminProdutos
    && selecionadosVisiveis === produtosAdminCarregados.length;
  todos.indeterminate = !todos.checked && selecionadosVisiveis > 0;
}

async function alternarSelecionarTodos(marcar, checkbox = null) {
  // Vale para o filtro inteiro no servidor (ids leves), mesmo o que
  // ainda não foi baixado pelo "mostrar mais". Se a busca/filtro
  // trocar antes da resposta, a resposta velha é descartada:
  // selecionar invisíveis do filtro anterior fazia a massa atingir
  // produto que o lojista nem está vendo.
  const filtroDaConsulta = JSON.stringify(corpoAdminProdutos({ ids: true }));
  if (checkbox) checkbox.disabled = true;
  try {
    const r = await consultarAdminProdutos(corpoAdminProdutos({ ids: true }));
    if (JSON.stringify(corpoAdminProdutos({ ids: true })) !== filtroDaConsulta) {
      atualizarBarraExclusao();
      return;
    }
    for (const id of r.ids || []) {
      if (marcar) selecionadosAdmin.add(id);
      else selecionadosAdmin.delete(id);
    }
    document.querySelectorAll('.selecao-produto').forEach((c) => { c.checked = marcar; });
    atualizarBarraExclusao();
  } catch (e) {
    atualizarBarraExclusao();
    toast('Não consegui selecionar todos agora. Tente de novo.');
  } finally {
    if (checkbox) checkbox.disabled = false;
  }
}

// Limpar a seleção inteira de uma vez (inclusive o que está fora do
// filtro/busca atual): desmarcar "Selecionar todos" só desmarca o
// filtro, e seleção fantasma de produto excluído em outro aparelho
// não tinha como sair da tela.
function limparSelecaoAdmin() {
  selecionadosAdmin.clear();
  document.querySelectorAll('.selecao-produto').forEach((c) => { c.checked = false; });
  fecharEdicaoMassa();
  atualizarBarraExclusao();
  toast('Seleção limpa.', true);
}
function limparSelecaoCategoriaAdmin() {
  selecionadosCategoriaAdmin.clear();
  document.querySelectorAll('.selecao-produto-categoria').forEach((c) => { c.checked = false; });
  fecharEdicaoMassaCategoriaAdmin();
  atualizarBarraCategoriaAdmin();
  toast('Seleção limpa.', true);
}
// Confere os selecionados no servidor (resumos id+nome): quem não
// existe mais (excluído em outro aparelho) SAI da seleção na hora,
// com aviso, em vez de ficar fantasma contando para sempre e
// falhando 404 em toda massa. Devolve o mapa id -> nome do servidor
// (nome de quem está fora da página carregada também), para a
// confirmação e o relatório nomearem todo mundo.
async function conferirSelecionadosAdmin(ids, conjunto) {
  const nomes = new Map(ids.map((id) => [id, produtosAdminCache.get(id)?.nome || null]));
  // Resumos (nome/versão/categoria/ativo/preço/estoque) para montar
  // o `esperado` de quem está fora da página carregada.
  nomes.resumos = new Map();
  try {
    const r = await api('/api/admin/produtos/resumos', {
      metodo: 'POST', corpo: { ids }, token: tokenAdmin(),
    });
    for (const resumo of r.resumos || []) {
      nomes.set(resumo.id, resumo.nome);
      nomes.resumos.set(resumo.id, resumo);
      // O cache acompanha o conferido (nome/versão/categoria/ativo/
      // preço/estoque): excluir um a um depois não trava no valor
      // velho que outro aparelho já mudou.
      const emCache = produtosAdminCache.get(resumo.id);
      if (emCache) produtosAdminCache.set(resumo.id, { ...emCache, ...resumo });
    }
    const fantasmas = r.nao_encontrados || [];
    for (const id of fantasmas) {
      conjunto.delete(id);
      produtosAdminCache.delete(id);
    }
    if (fantasmas.length) {
      toast(`${fantasmas.length} produto(s) selecionado(s) não existem mais (foram excluídos em outro aparelho) e saíram da seleção.`, false, 8000);
    }
  } catch (e) {
    // Sem a conferência, a operação em lote ainda relata id+nome e
    // tira os 404 da seleção: não trava o lojista por isso.
  }
  return nomes;
}
// Envia a operação em massa em lotes de 500 (uma requisição por
// lote, transação no servidor), mostrando o progresso no botão:
// o catálogo inteiro não é mais uma requisição sequencial por
// produto sem progresso nem relatório se a aba fechar no meio —
// cada lote concluído já está gravado e relatado.
async function enviarMassaEmLotes(ids, enviarLote, botao, textoProgresso) {
  const agregado = {
    resultados: [], falhas: [], nao_encontrados: [],
    alterados: 0, excluidos: 0, pulados_opcoes: 0, sem_mudanca: 0,
    carrinhos_afetados_total: 0,
  };
  const TAMANHO_LOTE = 500;
  let concluidos = 0;
  try {
  for (let i = 0; i < ids.length; i += TAMANHO_LOTE) {
    const lote = ids.slice(i, i + TAMANHO_LOTE);
    const r = await enviarLote(lote);
    concluidos += lote.length;
    agregado.resultados.push(...(r.resultados || []));
    agregado.falhas.push(...(r.falhas || []));
    agregado.nao_encontrados.push(...(r.nao_encontrados || []));
    agregado.alterados += r.alterados || 0;
    agregado.excluidos += r.excluidos || 0;
    agregado.pulados_opcoes += r.pulados_opcoes || 0;
    agregado.sem_mudanca += r.sem_mudanca || 0;
    agregado.carrinhos_afetados_total += r.carrinhos_afetados_total || 0;
    if (botao && ids.length > TAMANHO_LOTE) {
      botao.innerHTML = `<span class="spinner" aria-hidden="true"></span>`
        + `${esc(textoProgresso)} ${Math.min(i + TAMANHO_LOTE, ids.length)}/${ids.length}`;
    }
  }
  } catch (e) {
    // Falha no meio (lote 500+): o já aplicado não some do
    // relatório — quem chamou relata o parcial, recarrega a lista
    // e mantém selecionado só o que falta/falhou, em vez de dizer
    // "tente de novo" com a lista velha e a seleção inteira.
    if (e && typeof e === 'object') {
      e.parcialMassa = agregado;
      e.idsConcluidosMassa = ids.slice(0, concluidos);
    }
    throw e;
  }
  return agregado;
}
// Quem falhou continua selecionado para tentar de novo — menos quem
// não existe mais (404): esse sai da seleção, senão vira fantasma.
function manterSelecionadosAposMassa(ids, falhas, conjunto) {
  const idsFalha = new Set(falhas.filter((f) => f.status !== 404).map((f) => f.id));
  for (const id of ids) if (!idsFalha.has(id)) conjunto.delete(id);
  return falhas.filter((f) => f.status !== 404);
}
function nomeFalhaMassa(falha, nomes) {
  return falha.nome || nomes?.get(falha.id) || produtosAdminCache.get(falha.id)?.nome || `#${falha.id}`;
}

// `esperado` por campo a partir do resumo RECÉM-conferido no
// servidor (conferirSelecionadosAdmin, antes de confirmar); o cache
// da lista só entra sem resumo. Usar o cache velho travava a massa
// para sempre em "alterado em outro aparelho": a tela confirmava de
// novo e o esperado continuava sendo o valor de antes da mudança
// do outro aparelho. Outro aparelho mudando o campo DEPOIS da
// conferência continua sem ser sobrescrito: o servidor recusa
// aquele campo nomeando o produto.
function esperadoProdutoAdmin(id, campos, resumos = null) {
  const lido = (resumos && resumos.get(id)) || produtosAdminCache.get(id);
  if (!lido) return null;
  const esperado = {};
  for (const campo of campos) {
    if (campo === 'categoria_id') esperado.categoria_id = lido.categoria_id ?? null;
    else if (campo === 'ativo') esperado.ativo = !!(lido.ativo === 1 || lido.ativo === true);
    else if (campo === 'preco') esperado.preco = Number(lido.preco);
    else if (campo === 'estoque') esperado.estoque = Number(lido.estoque);
  }
  return esperado;
}
function esperadosProdutosAdmin(ids, campos, resumos = null) {
  const esperados = {};
  for (const id of ids) {
    const esperado = esperadoProdutoAdmin(id, campos, resumos);
    if (esperado) esperados[id] = esperado;
  }
  return esperados;
}
// Esperado da exclusão (nome/versão do resumo recém-conferido, ou
// do cache sem resumo — mesma regra da massa acima): produto
// renomeado/alterado em outro aparelho não some pela confirmação
// genérica desta tela velha, mas confirmar de novo depois de ver o
// nome atual não trava para sempre no cache antigo.
function esperadoExclusaoProdutoAdmin(id, resumos = null) {
  const lido = (resumos && resumos.get(id)) || produtosAdminCache.get(id);
  if (!lido || !lido.nome) return null;
  return { nome: lido.nome, ...(lido.versao != null ? { versao: lido.versao } : {}) };
}
// Esperados SÓ do lote que vai na requisição: mandar o mapa do
// catálogo inteiro em cada lote de 500 estourava os 100kb do corpo
// e excluir/editar em massa nunca acontecia, com aviso genérico.
function esperadosDoLoteAdmin(esperados, lote) {
  const doLote = {};
  for (const id of lote) {
    if (esperados[id]) doLote[id] = esperados[id];
  }
  return doLote;
}
function esperadosExclusaoAdmin(ids, resumos = null) {
  const esperados = {};
  for (const id of ids) {
    const esperado = esperadoExclusaoProdutoAdmin(id, resumos);
    if (esperado) esperados[id] = esperado;
  }
  return esperados;
}
// Quantos SELECIONADOS têm opções, contando os ids selecionados —
// não só os do filtro/busca atual (seleção de outra busca era
// subcontada e o aviso da massa mentia). A consulta sem filtro
// devolve os ids com opções do catálogo inteiro (leves).
async function contarSelecionadosComOpcoesAdmin(ids) {
  try {
    const r = await consultarAdminProdutos({ ids: true, quebradas: [] });
    const comOpcoesIds = new Set(r.ids_com_opcoes || []);
    return ids.filter((id) => comOpcoesIds.has(id)).length;
  } catch (e) {
    return ids.filter((id) => produtoTemOpcoes(produtosAdminCache.get(id))).length;
  }
}
// Excluir um produto (um a um) com esperado nome/versão e, se ele
// está em carrinho guardado de cliente, confirmação nomeando
// quantos carrinhos perdem o item antes de gravar.
async function excluirUmProdutoAdmin(id) {
  const esperado = esperadoExclusaoProdutoAdmin(id);
  const params = new URLSearchParams();
  if (esperado) {
    params.set('esperado_nome', esperado.nome);
    if (esperado.versao != null) params.set('esperado_versao', String(esperado.versao));
  }
  const caminho = `/api/admin/produtos/${id}`
    + (params.toString() ? `?${params.toString()}` : '');
  try {
    return await api(caminho, { metodo: 'DELETE', token: tokenAdmin() });
  } catch (e) {
    // Alterado em outro aparelho: o cache aprende nome/versão
    // atuais, senão tentar de novo trava no esperado velho para
    // sempre (mesma trava da massa).
    if (e && e.dados && e.dados.produto) {
      const emCache = produtosAdminCache.get(id);
      if (emCache) {
        produtosAdminCache.set(id, { ...emCache, ...e.dados.produto });
      }
    }
    if (!(e && e.dados && e.dados.aviso_confirmar && confirm(e.message))) throw e;
    params.set('confirmar_aviso', '1');
    return api(`/api/admin/produtos/${id}?${params.toString()}`,
      { metodo: 'DELETE', token: tokenAdmin() });
  }
}

async function excluirSelecionados() {
  const token = tokenAdmin(); // sair/trocar em voo descarta a resposta
  let ids = produtosSelecionados();
  if (ids.length === 0) return;
  const nomes = await conferirSelecionadosAdmin(ids, selecionadosAdmin);
  if (tokenAdmin() !== token) return;
  ids = produtosSelecionados();
  atualizarBarraExclusao();
  if (ids.length === 0) { await carregarAdminProdutosComAviso(); return; }
  const amostra = ids.slice(0, 5).map((id) => nomes.get(id)).filter(Boolean).join(', ')
    + (ids.length > 5 ? ` e mais ${ids.length - 5}` : '');
  if (!confirm(`Excluir ${ids.length} produto(s)?\n${amostra}\nEsta ação não pode ser desfeita.`)) return;
  const botao = document.getElementById('btn-excluir-selecionados');
  const restaurarBotao = botaoCarregando(botao, `Excluindo ${ids.length} produto(s)…`);
  if (!restaurarBotao) return;
  const esperados = esperadosExclusaoAdmin(ids, nomes.resumos);
  let agregado;
  try {
    agregado = await enviarMassaEmLotes(ids, (lote) => api('/api/admin/produtos/excluir-massa', {
      metodo: 'POST',
      corpo: { ids: lote, esperados: esperadosDoLoteAdmin(esperados, lote) },
      token: tokenAdmin(), prazoMs: 60000,
    }), botao, 'Excluindo…');
    // Produto em carrinho guardado de cliente não some calado:
    // confirma nomeando os carrinhos e só então exclui esses.
    const comCarrinhos = (agregado.falhas || [])
      .filter((f) => f.codigo === 'carrinhos_afetados');
    if (comCarrinhos.length) {
      // Total ÚNICO de carrinhos: somar por produto contava o mesmo
      // cliente duas vezes (1 cliente com 2 produtos selecionados
      // virava "2 carrinhos"). O servidor confere o conjunto todo
      // de uma vez (também entre lotes de 500); sem a conferência,
      // vale o total único de cada lote que ele já devolveu.
      let totalCarrinhos = agregado.carrinhos_afetados_total || 0;
      try {
        const conferencia = await api('/api/admin/produtos/excluir-massa', {
          metodo: 'POST',
          corpo: {
            ids: comCarrinhos.map((f) => f.id),
            apenas_conferir_carrinhos: true,
          },
          token: tokenAdmin(), prazoMs: 60000,
        });
        if (Number.isFinite(Number(conferencia.carrinhos_afetados_total))) {
          totalCarrinhos = Number(conferencia.carrinhos_afetados_total);
        }
      } catch (e) { /* vale o total único por lote, acima */ }
      if (!totalCarrinhos) {
        totalCarrinhos = Math.max(...comCarrinhos.map(
          (f) => Number(f.carrinhos_afetados) || 0));
      }
      const texto = `${comCarrinhos.length} produto(s) selecionado(s) estão em `
        + `${totalCarrinhos} carrinho(s) guardado(s) de cliente(s) e o item sai `
        + `desses carrinhos ao excluir: `
        + comCarrinhos.slice(0, 5).map((f) => f.motivo).join(' · ')
        + (comCarrinhos.length > 5 ? ` e mais ${comCarrinhos.length - 5}` : '')
        + '. Excluir mesmo assim?';
      if (tokenAdmin() !== token) { restaurarBotao(); return; }
      if (confirm(texto)) {
        const idsCarrinhos = comCarrinhos.map((f) => f.id);
        const segundo = await enviarMassaEmLotes(idsCarrinhos,
          (lote) => api('/api/admin/produtos/excluir-massa', {
            metodo: 'POST',
            corpo: { ids: lote, esperados: esperadosDoLoteAdmin(esperados, lote), confirmar_aviso: true },
            token: tokenAdmin(), prazoMs: 60000,
          }), botao, 'Excluindo…');
        agregado.resultados.push(...segundo.resultados);
        agregado.excluidos += segundo.excluidos;
        agregado.nao_encontrados.push(...segundo.nao_encontrados);
        agregado.falhas = agregado.falhas
          .filter((f) => f.codigo !== 'carrinhos_afetados')
          .concat(segundo.falhas);
      }
    }
  } catch (e) {
    restaurarBotao();
    if (tokenAdmin() !== token) return;
    toast('Não consegui excluir os selecionados agora. Confira a internet e tente de novo — quem já foi excluído saiu da lista ao recarregar.', false, 9000);
    await recarregarAdminProdutosAbertos().catch(() => {});
    return;
  }
  if (tokenAdmin() !== token) { restaurarBotao(); return; }
  const falhas = manterSelecionadosAposMassa(ids, agregado.falhas, selecionadosAdmin);
  restaurarBotao();
  toast(falhas.length === 0
    ? `${agregado.excluidos} produto(s) excluído(s).`
    : `${agregado.excluidos} excluído(s). Não excluído em: `
      + falhas.slice(0, 5).map((f) => `${nomeFalhaMassa(f, nomes)} (${f.motivo})`).join(' · ')
      + (falhas.length > 5 ? ` e mais ${falhas.length - 5}` : '')
      + '. Continuam selecionados para tentar de novo.',
  false, falhas.length ? 12000 : 3500);
  tratarProdutoEditandoExcluido(agregado.resultados.map((r) => r.id));
  await recarregarAposGravacaoAdmin(async () => {
    await recarregarAdminProdutosAbertos();
    await carregarProdutos({ manterFiltro: true });
  }, 'A alteração foi salva! Só a lista não atualizou agora — ela pode estar desatualizada; toque na aba de novo para conferir. Não precisa repetir a ação.');
}

// ---------------------------------------------------------------------------
// Edição em massa (área do lojista): marca vários produtos com o checkbox
// e muda os mesmos campos em todos de uma vez. Cada campo é opcional —
// vazio significa "manter como está". O nome e a descrição não entram,
// porque não fazem sentido iguais para vários produtos. A atualização usa
// o mesmo endpoint de update do formulário, um produto por vez, com o
// mesmo padrão de relatório de falhas da exclusão em massa.
//
// A atualização é parcial (só os campos escolhidos): o servidor lê o
// produto atual, então uma tela aberta há muito tempo não restaura
// estoque/preço antigos. Produto com opções tem preço/estoque pulados
// com aviso, porque quem vale na venda é cada opção.
// ---------------------------------------------------------------------------
// Monta o formulário de atualização de um produto preservando todos os
// campos atuais e trocando só os informados em `mudancas`. Campo ausente
// (undefined) fica como está; em `categoriaId`, '' ou null significa
// "Sem categoria". Sem campo de imagem, o servidor mantém a foto atual.
// Atualização parcial: manda só os campos que vão mudar e o servidor
// lê o produto atual. Assim, edição em massa e mover de categoria
// nunca reenviam preço/estoque velhos da tela (que restaurariam
// estoque já baixado por um pedido). Produto com opções: o servidor
// pula preço/estoque e avisa em `ignorados`.
async function aplicarCamposProduto(id, campos) {
  // Esperado por campo do que esta tela leu: outro aparelho
  // mudando categoria/preço/estoque/ativo no meio não é desfeito.
  const corpo = { ...campos };
  if (!corpo.esperado) {
    const esperado = esperadoProdutoAdmin(id,
      ['categoria_id', 'ativo', 'preco', 'estoque']
        .filter((c) => Object.prototype.hasOwnProperty.call(campos, c)));
    if (esperado) corpo.esperado = esperado;
  }
  try {
    return await api(`/api/admin/produtos/${id}/campos`, {
      metodo: 'PATCH', corpo, token: tokenAdmin(),
    });
  } catch (e) {
    if (e && e.dados && e.dados.produto) {
      guardarProdutosAdminCache([e.dados.produto]);
    }
    // Aviso que pede confirmação (inativar produto com pedido em
    // aberto): o servidor não gravou nada; pergunta nomeando o
    // pedido e só reenvia, com confirmar_aviso, se confirmar.
    if (e && e.dados && e.dados.aviso_confirmar && confirm(e.message)) {
      return api(`/api/admin/produtos/${id}/campos`, {
        metodo: 'PATCH', corpo: { ...corpo, confirmar_aviso: true },
        token: tokenAdmin(),
      });
    }
    throw e;
  }
}

function produtoTemOpcoes(p) {
  return !!(p && Array.isArray(p.variantes) && p.variantes.length > 0);
}

function abrirEdicaoMassa() {
  const ids = produtosSelecionados();
  if (ids.length === 0) {
    toast('Selecione os produtos de novo para editar em massa — a seleção não volta sozinha depois de recarregar a página.');
    return;
  }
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
  capturarRascunhosProdutosAdmin();
}

// Valida preço/estoque da edição em massa ANTES de confirmar: preço
// zero é barrado aqui na tela (não falha produto por produto depois)
// e estoque fracionado é recusado com aviso, nunca arredondado calado.
function validarMassaPrecoEstoque(precoTexto, estoqueTexto) {
  const preco = precoTexto === '' ? null : parseDinheiroCliente(precoTexto);
  if (precoTexto !== '' && (preco == null || !(preco > 0) || preco > 1000000)) {
    return { erro: 'O preço em massa precisa ser maior que zero e de no máximo R$ 1.000.000,00, com vírgula (ex.: 89,90). Para não mudar o preço, deixe o campo vazio.' };
  }
  let estoque = null;
  if (estoqueTexto !== '') {
    if (!/^\d+$/.test(estoqueTexto) || Number(estoqueTexto) > 1000000) {
      return { erro: 'O estoque em massa precisa ser um número inteiro de 0 a 1.000.000 (sem fração). Nada foi arredondado.' };
    }
    estoque = Number(estoqueTexto);
  }
  return { preco, estoque };
}

// Executa a edição em massa no endpoint em lote, em partes de 500
// com progresso no botão. Inativar com pedido em aberto: confere
// os avisos de TODOS antes (apenas_conferir, sem gravar), pergunta
// uma vez só nomeando os pedidos e só então aplica confirmando —
// recusar não grava nada. Devolve o agregado ou null se o lojista
// não confirmou o aviso.
async function executarEdicaoMassa(ids, campos, botao, resumos = null) {
  const esperados = esperadosProdutosAdmin(ids, Object.keys(campos), resumos);
  let confirmarAviso = false;
  // Confere antes de gravar (sem gravar nada): avisos de inativar
  // com pedido aberto e conflitos de tela velha por campo. Campo
  // que outro aparelho já mudou NÃO é sobrescrito — pergunta
  // nomeando e aplica o resto, ou cancela tudo.
  try {
    // Conferência também em lotes de 500 com esperados do lote:
    // ids + esperados do catálogo inteiro numa requisição só
    // estourava o corpo e a edição em massa morria no genérico.
    const conferencia = { avisos: [], conflitos: [] };
    for (let i = 0; i < ids.length; i += 500) {
      const lote = ids.slice(i, i + 500);
      const parte = await api('/api/admin/produtos/massa', {
        metodo: 'POST',
        corpo: { ids: lote, campos,
          esperados: esperadosDoLoteAdmin(esperados, lote),
          apenas_conferir: true },
        token: tokenAdmin(),
      });
      conferencia.avisos.push(...(parte.avisos || []));
      conferencia.conflitos.push(...(parte.conflitos || []));
    }
    const avisos = conferencia.avisos || [];
    if (avisos.length) {
      const texto = avisos.length === 1
        ? avisos[0].motivo
        : `${avisos.length} produtos selecionados têm pedido em aberto (${avisos.slice(0, 5).map((a) => `"${a.nome}" — pedido #${a.pedido_aberto}`).join('; ')}${avisos.length > 5 ? ` e mais ${avisos.length - 5}` : ''}). Inativar tira esses produtos da vitrine, mas os pedidos continuam valendo e precisam ser entregues ou cancelados. Inativar mesmo assim?`;
      if (!confirm(texto)) return null;
      confirmarAviso = true;
    }
    const conflitos = conferencia.conflitos || [];
    if (conflitos.length) {
      const texto = `${conflitos.length} campo(s) foram alterados em outro aparelho `
        + 'depois que esta tela abriu e NÃO serão sobrescritos: '
        + conflitos.slice(0, 5)
          .map((c) => `"${c.nome}" (${c.motivo})`).join(' · ')
        + (conflitos.length > 5 ? ` e mais ${conflitos.length - 5}` : '')
        + '. Aplicar o resto mesmo assim?';
      if (!confirm(texto)) return null;
    }
  } catch (e) {
    // Conferência falhou: o lote abaixo ainda recusa com 409 sem
    // gravar se houver aviso, e aí a pergunta acontece uma vez.
  }
  const enviar = (confirmar) => enviarMassaEmLotes(ids,
    (lote) => api('/api/admin/produtos/massa', {
      metodo: 'POST',
      corpo: { ids: lote, campos,
        esperados: esperadosDoLoteAdmin(esperados, lote),
        ...(confirmar ? { confirmar_aviso: true } : {}) },
      token: tokenAdmin(), prazoMs: 60000,
    }), botao, 'Aplicando…');
  try {
    return await enviar(confirmarAviso);
  } catch (e) {
    if (e && e.dados && e.dados.aviso_confirmar && confirm(e.message)) {
      return enviar(true);
    }
    throw e;
  }
}
function relatorioMassa(agregado, falhas, nomes) {
  const avisosMassa = (agregado.resultados || [])
    .flatMap((r) => (r.avisos || []).map((av) => `${r.nome}: ${av}`));
  return `${agregado.alterados} produto(s) atualizado(s).`
    + (agregado.sem_mudanca ? ` ${agregado.sem_mudanca} já estava(m) assim, sem mudança.` : '')
    + (agregado.pulados_opcoes ? ` ${agregado.pulados_opcoes} com opções: preço/estoque em massa pulados (vale cada opção).` : '')
    + (avisosMassa.length
      ? ` Atenção: ${avisosMassa.slice(0, 3).join(' · ')}`
        + (avisosMassa.length > 3 ? ` e mais ${avisosMassa.length - 3}` : '')
        + '.' : '')
    + (falhas.length
      ? ` Não aplicado em: ${falhas.slice(0, 5).map((f) => `${nomeFalhaMassa(f, nomes)} (${f.motivo})`).join(' · ')}`
        + (falhas.length > 5 ? ` e mais ${falhas.length - 5}` : '')
        + '. Continuam selecionados para tentar de novo.'
      : '');
}
// Texto da falha da edição em massa (Produtos e Categorias):
// relata o lote já aplicado, tira da seleção quem já entrou
// (falha nomeada e o restante não confirmado continuam
// selecionados) e quem chamou recarrega a lista — nada de
// "tente de novo" genérico com lista velha e seleção inteira,
// que fazia reaplicar em quem já tinha entrado.
function textoFalhaEdicaoMassa(e, ids, conjunto, nomes) {
  const parcial = e && e.parcialMassa;
  const concluidos = (e && e.idsConcluidosMassa) || [];
  if (parcial && concluidos.length) {
    const falhas = manterSelecionadosAposMassa(
      concluidos, parcial.falhas, conjunto);
    const restantes = ids.length - concluidos.length;
    return `A edição em massa parou no meio: `
      + `${relatorioMassa(parcial, falhas, nomes)} `
      + `${restantes} produto(s) não foram confirmados (o lote que `
      + 'falhou pode ter entrado se a resposta se perdeu) e '
      + 'continuam selecionados. A lista foi recarregada — confira '
      + 'antes de tentar de novo.';
  }
  return 'Não consegui aplicar a edição em massa agora e nenhum '
    + 'lote foi confirmado (ele pode ter entrado se a resposta se '
    + 'perdeu). A seleção foi mantida e a lista recarregada — '
    + 'confira a internet e a lista antes de tentar de novo.';
}

// Devolve o foco do teclado depois de aplicar a massa: confirmar,
// desabilitar o botão e fechar/redesenhar o painel derrubavam o
// foco no corpo da página. Só refoca se ele se perdeu de verdade e
// estava no painel — quem foi para outro campo fica onde está.
function devolverFocoAdminSePerdido(tinhaFoco, alvos) {
  if (!tinhaFoco || (document.activeElement
      && document.activeElement !== document.body)) return;
  for (const alvo of alvos) {
    const el = typeof alvo === 'string'
      ? document.getElementById(alvo) : alvo;
    if (el && !el.disabled && el.offsetParent !== null) {
      el.focus({ preventScroll: true });
      return;
    }
  }
}
async function aplicarEdicaoMassa() {
  // Conta capturada no começo: sair/trocar com a massa em voo
  // descarta a resposta — sem confirmação, toast nem recarga
  // repovoando o painel da próxima conta.
  const token = tokenAdmin();
  const tinhaFoco = document.getElementById('edicao-massa')
    ?.contains(document.activeElement);
  let ids = produtosSelecionados();
  if (ids.length === 0) {
    // Painel restaurado do rascunho (F5) sem seleção: Aplicar não
    // pode ser clique morto — os campos voltam, a seleção não.
    toast('Selecione os produtos de novo para aplicar — os campos da edição em massa voltaram do rascunho, mas a seleção não volta sozinha.', false, 9000);
    return;
  }
  const categoria = document.getElementById('massa-categoria').value;
  const ativo = document.getElementById('massa-ativo').value;
  const precoTexto = document.getElementById('massa-preco').value.trim();
  const estoqueTexto = document.getElementById('massa-estoque').value.trim();
  if (categoria === '' && ativo === '' && precoTexto === '' && estoqueTexto === '') {
    toast('Escolha pelo menos um campo para mudar.');
    return;
  }
  const validacao = validarMassaPrecoEstoque(precoTexto, estoqueTexto);
  if (validacao.erro) { toast(validacao.erro); return; }
  const { preco, estoque } = validacao;
  const nomes = await conferirSelecionadosAdmin(ids, selecionadosAdmin);
  if (tokenAdmin() !== token) return;
  ids = produtosSelecionados();
  atualizarBarraExclusao();
  if (ids.length === 0) {
    // Todos os selecionados sumiram em outro aparelho: os campos
    // ficam (não limpa o digitado) e a tela manda selecionar de novo.
    toast('Selecione os produtos de novo para aplicar — os campos da edição em massa foram mantidos.', false, 9000);
    await carregarAdminProdutosComAviso();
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
  const comOpcoes = (preco != null || estoque != null)
    ? await contarSelecionadosComOpcoesAdmin(ids) : 0;
  if (tokenAdmin() !== token) return;
  const avisoOpcoes = comOpcoes > 0
    ? `\nAtenção: ${comOpcoes} selecionado(s) têm opções — preço e estoque em massa NÃO serão aplicados neles (vale o preço/estoque de cada opção). Categoria e ativo valem normalmente.`
    : '';
  if (!confirm(`Aplicar a ${ids.length} produto(s)?\n${mudancas.join('\n')}\nOs campos em branco ficam como estão.${avisoOpcoes}`)) return;
  const campos = {};
  if (categoria !== '') campos.categoria_id = categoria === '__sem__' ? '' : categoria;
  if (preco != null) campos.preco = preco;
  if (estoque != null) campos.estoque = estoque;
  if (ativo !== '') campos.ativo = ativo === '1';
  const botao = document.getElementById('btn-aplicar-massa');
  const restaurarBotao = botaoCarregando(botao, `Aplicando em ${ids.length} produto(s)…`);
  if (!restaurarBotao) return;
  let agregado;
  try {
    agregado = await executarEdicaoMassa(ids, campos, botao, nomes.resumos);
  } catch (e) {
    restaurarBotao();
    if (tokenAdmin() !== token) return;
    toast(textoFalhaEdicaoMassa(e, ids, selecionadosAdmin, nomes),
      false, 14000);
    document.getElementById('edicao-massa-titulo').textContent =
      `Editar ${selecionadosAdmin.size} produto(s) selecionado(s)`;
    await recarregarAdminProdutosAbertos().catch(() => {});
    await carregarProdutos({ manterFiltro: true }).catch(() => {});
    devolverFocoAdminSePerdido(tinhaFoco, ['btn-aplicar-massa']);
    return;
  }
  restaurarBotao();
  if (tokenAdmin() !== token) return;
  if (!agregado) { // não confirmou inativar com pedido aberto
    devolverFocoAdminSePerdido(tinhaFoco, ['btn-aplicar-massa']);
    return;
  }
  const falhas = manterSelecionadosAposMassa(ids, agregado.falhas, selecionadosAdmin);
  toast(relatorioMassa(agregado, falhas, nomes), false, falhas.length ? 12000 : 3500);
  // Quem falhou continua selecionado (e o painel aberto com os
  // campos) para tentar de novo sem remarcar tudo; quem deu certo sai.
  if (falhas.length) {
    document.getElementById('edicao-massa-titulo').textContent =
      `Editar ${falhas.length} produto(s) selecionado(s)`;
  } else {
    fecharEdicaoMassa();
  }
  await recarregarAposGravacaoAdmin(async () => {
    await recarregarAdminProdutosAbertos();
    await carregarProdutos({ manterFiltro: true });
  }, 'A alteração foi salva! Só a lista não atualizou agora — ela pode estar desatualizada; toque na aba de novo para conferir. Não precisa repetir a ação.');
  devolverFocoAdminSePerdido(tinhaFoco, falhas.length
    ? ['btn-aplicar-massa']
    : ['selecionar-todos', 'busca-admin']);
}

let versaoProdutoEditando = null;
let removerFotoProduto = false;
// Foto atual do produto aberto (endereço) e rótulos das opções que
// ele tinha ao abrir: a foto volta no rascunho F5 com miniatura e
// botão Remover/Manter, e remover TODAS as opções pergunta antes
// de o preço/estoque base esquecido voltar a valer.
let fotoAtualProdutoAdmin = '';
let opcoesOriginaisProdutoAdmin = [];
function mostrarFotoAtualProdutoAdmin() {
  const el = document.getElementById('prod-imagem-atual');
  if (!el) return;
  if (removerFotoProduto) {
    el.innerHTML = 'Foto será removida ao salvar. Envie outra foto se quiser trocar em vez de remover. '
      + '<button type="button" class="btn-small" onclick="manterFotoProduto()">Manter a foto</button>';
  } else if (fotoAtualProdutoAdmin) {
    el.innerHTML = `<img class="mini-foto" src="${esc(fotoAtualProdutoAdmin)}" alt="Foto atual do produto"> Foto atual — envie outra foto para trocar. <button type="button" class="btn-small perigo" onclick="marcarRemoverFotoProduto()">Remover foto</button>`;
  } else {
    el.textContent = 'Sem foto. Envie uma para trocar.';
  }
}
// Assinatura do formulário do jeito que ele foi aberto (produto
// carregado ou formulário limpo): se a assinatura atual difere, há
// rascunho não salvo — abrir outro produto ou cancelar pergunta
// antes de descartar, em vez de apagar o que foi digitado calado.
let assinaturaBaseFormProduto = null;
function formProdutoSujo() {
  if (assinaturaBaseFormProduto != null) {
    return assinaturaFormProduto() !== assinaturaBaseFormProduto;
  }
  // Antes da primeira abertura/limpeza: sujo é ter algo digitado.
  return !!(
    document.getElementById('prod-id').value
    || document.getElementById('prod-nome').value.trim()
    || document.getElementById('prod-descricao').value.trim()
    || document.getElementById('prod-preco').value.trim()
    || document.getElementById('prod-promo').value.trim()
    || document.getElementById('prod-promo-inicio').value
    || document.getElementById('prod-promo-fim').value
    || document.getElementById('prod-imagem').files[0]
    || removerFotoProduto
    || lerVariantesForm().length);
}
// Pergunta antes de descartar rascunho; true = pode seguir.
function confirmarDescarteFormProduto(acao) {
  if (!formProdutoSujo()) return true;
  return confirm(`O formulário de produto tem alterações não salvas.\n\n${acao} descarta essas alterações. Continuar mesmo assim?`);
}
// Cancelar edição com rascunho pergunta; sem rascunho, limpa direto.
function cancelarEdicaoProduto() {
  if (!confirmarDescarteFormProduto('Cancelar a edição')) return;
  // Abertura de produto ainda em voo morre aqui: a resposta
  // atrasada não reabre a edição que acabou de ser cancelada.
  seqEditarProdutoAdmin++;
  limparFormProduto();
}
// Produto que estava aberto no formulário foi excluído (aqui, em
// massa ou salvando depois de outro aparelho excluir): o formulário
// não fica travado salvando num id que não existe mais. Oferece
// manter os dados como produto NOVO ou limpar tudo.
function tratarProdutoEditandoExcluido(idsExcluidos) {
  const idEditando = document.getElementById('prod-id').value;
  if (!idEditando || !idsExcluidos.map(String).includes(String(idEditando))) return false;
  const nome = document.getElementById('prod-nome').value.trim();
  const manter = confirm(
    `O produto "${nome || `#${idEditando}`}" que estava aberto no formulário foi excluído.\n\n`
    + 'OK: manter os dados do formulário como um produto NOVO (confira e clique em Salvar produto para cadastrar de novo).\n'
    + 'Cancelar: limpar o formulário e descartar os dados.');
  if (!manter) {
    limparFormProduto();
    return true;
  }
  document.getElementById('prod-id').value = '';
  versaoProdutoEditando = null;
  removerFotoProduto = false;
  fotoAtualProdutoAdmin = '';
  opcoesOriginaisProdutoAdmin = [];
  // Opções viram opções novas (ids do produto excluído não valem) e
  // a foto antiga não existe mais: sem enviar foto nova, nasce sem foto.
  document.querySelectorAll('#variantes-editor .variante-linha')
    .forEach((linha) => { linha.dataset.varianteId = ''; });
  document.getElementById('prod-imagem-atual').textContent =
    'O produto original foi excluído. Estes dados serão salvos como um produto novo; envie uma foto se quiser que ele tenha foto.';
  document.getElementById('form-produto-titulo').textContent = 'Adicionar produto (dados do excluído)';
  assinaturaBaseFormProduto = '__rascunho_produto_novo__';
  toast('Dados mantidos como produto novo. Confira e clique em Salvar produto.', true, 8000);
  return true;
}
function limparFormProduto() {
  removerFotoProduto = false;
  fotoAtualProdutoAdmin = '';
  opcoesOriginaisProdutoAdmin = [];
  document.getElementById('form-produto').reset();
  document.getElementById('prod-id').value = '';
  versaoProdutoEditando = null;
  document.getElementById('prod-estoque').max = '1000000';
  document.getElementById('prod-ativo').checked = true;
  document.getElementById('form-produto-titulo').textContent = 'Adicionar produto';
  document.getElementById('prod-imagem-atual').textContent = '';
  renderEditorVariantes([]);
  atualizarPreviasDinheiro();
  assinaturaBaseFormProduto = assinaturaFormProduto();
  capturarRascunhosProdutosAdmin();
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
  const valorData = (valor) => esc(String(valor || '').replace(' ', 'T').slice(0, 16));
  return `
  <div class="variante-linha" data-variante-id="${v.id ?? ''}">
    <label class="variante-campo">Opção <input type="text" class="var-rotulo" placeholder="Rótulo (ex.: 15kg)" maxlength="60" value="${esc(v.rotulo ?? '')}"></label>
    <label class="variante-campo">Preço (R$) <span class="campo-dinheiro-wrap"><input type="text" inputmode="decimal" autocomplete="off" class="campo-dinheiro var-preco" placeholder="0,00" value="${textoDinheiro(v.preco)}"><small class="previa-dinheiro"></small></span></label>
    <label class="variante-campo">Preço promocional da opção (R$, opcional) <span class="campo-dinheiro-wrap"><input type="text" inputmode="decimal" autocomplete="off" class="campo-dinheiro var-promo" placeholder="0,00" value="${textoDinheiro(v.preco_promocional)}"><small class="previa-dinheiro"></small></span></label>
    <label class="variante-campo">Estoque <input type="number" class="var-estoque" min="0" max="${Math.max(1000000, Number(v.estoque) || 0)}" step="1" placeholder="0" value="${v.estoque ?? ''}"></label>
    <label class="variante-campo">Início da promoção da opção <input type="datetime-local" class="var-promo-inicio" value="${valorData(v.promo_inicio)}"></label>
    <label class="variante-campo">Fim da promoção da opção <input type="datetime-local" class="var-promo-fim" value="${valorData(v.promo_fim)}"></label>
    <button type="button" class="btn-small perigo" onclick="removerLinhaVariante(this)">Remover opção</button>
  </div>`;
}

// Remover pelo teclado não larga o foco no corpo da página: ele vai
// para a linha seguinte (ou a anterior, se era a última; ou o botão
// de adicionar, se não sobrou linha nenhuma).
function removerLinhaVariante(botao) {
  const linha = botao.closest('.variante-linha');
  if (!linha) return;
  const linhas = [...document.querySelectorAll('#variantes-editor .variante-linha')];
  const indice = linhas.indexOf(linha);
  linha.remove();
  capturarRascunhosProdutosAdmin();
  const restantes = [...document.querySelectorAll('#variantes-editor .variante-linha')];
  const alvo = restantes[Math.min(indice, restantes.length - 1)];
  if (alvo) alvo.querySelector('.var-rotulo')?.focus();
  else document.getElementById('btn-adicionar-variante')?.focus();
}

function adicionarLinhaVariante() {
  if (document.querySelectorAll('#variantes-editor .variante-linha').length >= 50) {
    toast('Um produto pode ter no máximo 50 opções.');
    return;
  }
  document.getElementById('variantes-editor')
    .insertAdjacentHTML('beforeend', linhaVariante());
  atualizarPreviasDinheiro();
  capturarRascunhosProdutosAdmin();
  // Teclado acompanha: o foco entra no rótulo da linha nova, sem
  // precisar caçar o campo depois de clicar em adicionar.
  const linhas = document.querySelectorAll('#variantes-editor .variante-linha');
  linhas[linhas.length - 1]?.querySelector('.var-rotulo')?.focus();
}

function lerVariantesForm() {
  return [...document.querySelectorAll('#variantes-editor .variante-linha')]
    .map((linha) => {
      const rotulo = linha.querySelector('.var-rotulo');
      const preco = linha.querySelector('.var-preco');
      const promo = linha.querySelector('.var-promo');
      const estoque = linha.querySelector('.var-estoque');
      const inicio = linha.querySelector('.var-promo-inicio');
      const fim = linha.querySelector('.var-promo-fim');
      return {
        id: linha.dataset.varianteId ? Number(linha.dataset.varianteId) : null,
        rotulo: rotulo.value.trim(),
        preco: preco.value === '' ? null : parseDinheiroCliente(preco.value),
        preco_promocional: promo.value.trim() === '' ? null : parseDinheiroCliente(promo.value),
        promo_inicio: inicio.value || null,
        promo_fim: fim.value || null,
        estoque: estoque.value === '' ? 0 : Number(estoque.value),
      };
    })
    .filter((v) => v.rotulo !== '' || v.preco != null || v.preco_promocional != null
      || v.estoque > 0 || v.promo_inicio || v.promo_fim);
}

let seqEditarProdutoAdmin = 0;
async function editarProduto(id, opcoes = {}) {
  // Rascunho não salvo não some calado ao abrir outro produto (nem
  // ao reabrir o mesmo): pergunta antes de descartar.
  if (!opcoes.descarteConfirmado
      && !confirmarDescarteFormProduto('Abrir outro produto')) return;
  // Abrir dois produtos em seguida: a resposta atrasada do primeiro
  // não sobrescreve o formulário do segundo (salvaria o produto
  // errado por cima). Só a abertura mais recente vale.
  const seq = ++seqEditarProdutoAdmin;
  // Conta e formulário capturados no começo: rede lenta não pode
  // sobrescrever o que foi digitado enquanto carregava, reabrir
  // edição cancelada nem repovoar o formulário depois do Sair
  // (o próximo login encontrava o produto aberto).
  const token = tokenAdmin();
  const assinaturaAoAbrir = assinaturaFormProduto();
  const aberturaDescartada = () => seq !== seqEditarProdutoAdmin
    || tokenAdmin() !== token;
  const formularioMexeu = () => assinaturaFormProduto() !== assinaturaAoAbrir;
  // Busca a versão atual no servidor: a lista paginada pode não ter
  // este produto baixado, e a versão precisa ser a de agora.
  let p = produtosAdminCache.get(id);
  try {
    p = await api(`/api/admin/produtos/${id}`, { token });
    if (aberturaDescartada()) return;
    if (formularioMexeu()) {
      toast('A abertura do produto foi cancelada porque o formulário mudou enquanto ele carregava — o que você digitou foi mantido. Toque em Editar de novo para abrir o produto.', false, 9000);
      return;
    }
    guardarProdutosAdminCache([p]);
  } catch (e) {
    if (aberturaDescartada()) return;
    if (formularioMexeu()) {
      toast(e && e.status === 404
        ? 'Este produto não existe mais (foi excluído em outro aparelho). O formulário foi mantido como está.'
        : 'Não consegui abrir o produto agora. O formulário foi mantido como está — toque em Editar de novo para tentar.',
      false, 9000);
      return;
    }
    if (e && e.status === 404) {
      // Excluído em outro aparelho: não abre a cópia velha do cache
      // (salvar nela só daria 404) e sai da seleção fantasma.
      selecionadosAdmin.delete(id);
      selecionadosCategoriaAdmin.delete(id);
      produtosAdminCache.delete(id);
      toast('Este produto não existe mais (foi excluído em outro aparelho). A lista foi atualizada.', false, 8000);
      await recarregarAdminProdutosAbertos().catch(() => {});
      return;
    }
    if (!p) { toast(e.message); return; }
  }
  document.getElementById('prod-id').value = p.id;
  versaoProdutoEditando = p.versao ?? null;
  document.getElementById('prod-nome').value = p.nome;
  document.getElementById('prod-descricao').value = p.descricao || '';
  definirCampoDinheiro('prod-preco', p.preco);
  definirCampoDinheiro('prod-promo', p.preco_promocional);
  document.getElementById('prod-promo-inicio').value = p.promo_inicio || '';
  document.getElementById('prod-promo-fim').value = p.promo_fim || '';
  document.getElementById('prod-categoria').value = p.categoria_id ?? '';
  // Estoque atual acima do teto (devolução de cancelamento) não
  // trava o formulário: o max do campo acompanha o valor atual
  // para salvar só o preço com o estoque inalterado; o servidor
  // continua recusando outro valor acima de 1.000.000.
  document.getElementById('prod-estoque').max =
    String(Math.max(1000000, Number(p.estoque) || 0));
  document.getElementById('prod-estoque').value = p.estoque;
  document.getElementById('prod-ativo').checked = !!p.ativo;
  // Foto escolhida para outro produto não vaza para este: o campo de
  // arquivo nasce limpo a cada edição aberta.
  document.getElementById('prod-imagem').value = '';
  removerFotoProduto = false;
  fotoAtualProdutoAdmin = p.imagem || '';
  opcoesOriginaisProdutoAdmin = (p.variantes || []).map((v) => v.rotulo);
  mostrarFotoAtualProdutoAdmin();
  renderEditorVariantes(p.variantes || []);
  document.getElementById('form-produto-titulo').textContent = `Editar produto #${p.id}`;
  assinaturaBaseFormProduto = assinaturaFormProduto();
  capturarRascunhosProdutosAdmin();
  window.scrollTo(0, 0);
  // Teclado acompanha: Editar leva o foco para o formulário (nome),
  // não só rola a página largando o foco na lista.
  document.getElementById('prod-nome').focus({ preventScroll: true });
}

function marcarRemoverFotoProduto() {
  if (!confirm('Remover a foto deste produto ao salvar? O produto fica sem foto na loja.')) return;
  removerFotoProduto = true;
  document.getElementById('prod-imagem').value = '';
  // Remover tem volta: "Manter a foto" desfaz a marcação e a
  // miniatura/botão Remover voltam, sem precisar reabrir o produto.
  mostrarFotoAtualProdutoAdmin();
  capturarRascunhosProdutosAdmin();
}
function manterFotoProduto() {
  removerFotoProduto = false;
  mostrarFotoAtualProdutoAdmin();
  capturarRascunhosProdutosAdmin();
}

let salvandoProdutoAdmin = false;
// Assinatura do que está no formulário agora: ao terminar um
// salvamento lento, só limpa se o formulário ainda for o mesmo que
// foi salvo — cadastro novo começado no meio (ex.: abrir outro
// produto da lista) nunca é apagado pela resposta atrasada.
function assinaturaFormProduto() {
  const arquivo = document.getElementById('prod-imagem').files[0];
  return JSON.stringify({
    id: document.getElementById('prod-id').value,
    versao: versaoProdutoEditando,
    nome: document.getElementById('prod-nome').value,
    descricao: document.getElementById('prod-descricao').value,
    preco: document.getElementById('prod-preco').value,
    promo: document.getElementById('prod-promo').value,
    promoInicio: document.getElementById('prod-promo-inicio').value,
    promoFim: document.getElementById('prod-promo-fim').value,
    categoria: document.getElementById('prod-categoria').value,
    estoque: document.getElementById('prod-estoque').value,
    ativo: document.getElementById('prod-ativo').checked,
    removerFoto: removerFotoProduto,
    arquivo: arquivo ? `${arquivo.name}:${arquivo.size}:${arquivo.lastModified}` : '',
    variantes: lerVariantesForm(),
  });
}
// Enter no formulário de produto NÃO salva: só avança para o campo
// seguinte (no último campo, vai para o botão Salvar, e aí o Enter
// é no botão). Salvar é só clicando/tocando em "Salvar produto" —
// Enter no meio do cadastro salvava incompleto sem querer. Na
// descrição (textarea) o Enter continua quebrando linha.
document.getElementById('form-produto')?.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.isComposing) return;
  const alvo = e.target;
  if (!alvo || alvo.tagName === 'TEXTAREA' || alvo.closest('button')) return;
  if (alvo.tagName !== 'INPUT' && alvo.tagName !== 'SELECT') return;
  e.preventDefault();
  const campos = [...e.currentTarget.querySelectorAll(
    'input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled])')]
    .filter((c) => c.offsetParent !== null);
  const proximo = campos[campos.indexOf(alvo) + 1];
  if (proximo) { proximo.focus(); if (proximo.select) proximo.select(); return; }
  e.currentTarget.querySelector('button[type="submit"]')?.focus();
});
// Enter nos painéis de edição em massa (Produtos e Categorias)
// idem: os painéis não são form e o Enter não fazia nada — avança
// para o campo seguinte e, no último, para o botão Aplicar (aí o
// Enter é no botão). Delegado no documento porque o painel de
// Categorias é redesenhado a cada render da lista.
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.isComposing) return;
  const alvo = e.target;
  if (!alvo || !alvo.closest
      || (alvo.tagName !== 'INPUT' && alvo.tagName !== 'SELECT')
      || alvo.closest('button')) return;
  const painel = alvo.closest('#edicao-massa, #edicao-massa-categoria');
  if (!painel || painel.hidden) return;
  e.preventDefault();
  const campos = [...painel.querySelectorAll(
    'input:not([type="hidden"]):not([disabled]), select:not([disabled])')]
    .filter((c) => c.offsetParent !== null);
  const proximo = campos[campos.indexOf(alvo) + 1];
  if (proximo) { proximo.focus(); if (proximo.select) proximo.select(); return; }
  painel.querySelector(
    '#btn-aplicar-massa, #btn-aplicar-massa-categoria')?.focus();
});
async function salvarProduto(event) {
  event.preventDefault();
  if (salvandoProdutoAdmin) return; // duplo clique não duplica
  salvandoProdutoAdmin = true;
  const assinatura = assinaturaFormProduto();
  // Durante o salvamento o formulário inteiro fica desabilitado
  // (botão Salvar inclusive, com "Salvando…"): nada muda no meio do
  // envio nem começa outro cadastro por cima deste.
  const form = document.getElementById('form-produto');
  const botaoSalvar = form.querySelector('button[type="submit"]');
  // Foco do teclado: desabilitar o formulário derruba o foco no
  // corpo da página. Guarda se ele estava aqui para devolver no
  // fim (nome, se salvou e limpou para o próximo cadastro; botão
  // Salvar, se ficou algo para conferir/corrigir).
  const tinhaFoco = form.contains(document.activeElement);
  const controles = [...form.querySelectorAll('input, select, textarea, button')]
    .filter((c) => !c.disabled);
  controles.forEach((c) => { c.disabled = true; });
  const restaurarBotao = botaoSalvar ? botaoCarregando(botaoSalvar, 'Salvando…') : null;
  try {
    await salvarProdutoInterno(event, assinatura);
  } finally {
    if (restaurarBotao) restaurarBotao();
    controles.forEach((c) => { c.disabled = false; });
    salvandoProdutoAdmin = false;
    if (tinhaFoco && (!document.activeElement
        || document.activeElement === document.body)) {
      const formLimpo = !document.getElementById('prod-id').value
        && !document.getElementById('prod-nome').value.trim();
      (formLimpo ? document.getElementById('prod-nome') : botaoSalvar)
        ?.focus({ preventScroll: true });
    }
  }
}
async function salvarProdutoInterno(event, assinaturaSalva) {
  // Conta capturada no começo: sair/trocar com o salvamento em
  // voo descarta a resposta — sem toast, confirmação, limpeza de
  // formulário nem recarga no painel da próxima conta.
  const token = tokenAdmin();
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
  const variantesForm = lerVariantesForm();
  const promoProduto = document.getElementById('prod-promo').value.trim();
  const inicioProduto = document.getElementById('prod-promo-inicio').value;
  const fimProduto = document.getElementById('prod-promo-fim').value;
  if (!promoProduto && (inicioProduto || fimProduto)) {
    toast('Você preencheu data de promoção sem preço promocional. Preencha o preço promocional ou apague as datas.');
    return;
  }
  if (variantesForm.length && (promoProduto || inicioProduto || fimProduto)) {
    toast('Produto com opções tem a promoção em cada opção, não no produto. Apague o preço promocional e as datas do produto e ponha a promoção na opção que você quer em oferta.', false, 9000);
    return;
  }
  for (const v of variantesForm) {
    if (!v.rotulo) {
      toast('Uma opção está sem rótulo (ex.: 1kg, 15kg). Preencha o rótulo ou remova a linha da opção — nada foi descartado em silêncio.');
      return;
    }
    if (v.preco == null) {
      toast(`A opção "${v.rotulo}" está sem preço. Preencha o preço dela ou remova a linha.`);
      return;
    }
    if (v.preco_promocional != null
        && (!(v.preco_promocional > 0) || (v.preco != null && v.preco_promocional >= v.preco))) {
      toast(`A promoção da opção "${v.rotulo || 'sem rótulo'}" precisa ser menor que o preço dela. Confira e salve de novo.`);
      return;
    }
    if ((v.promo_inicio || v.promo_fim) && v.preco_promocional == null) {
      toast(`A opção "${v.rotulo || 'sem rótulo'}" tem data de promoção sem preço promocional. Preencha o preço promocional da opção ou apague as datas.`);
      return;
    }
    if (v.promo_inicio && v.promo_fim && v.promo_fim <= v.promo_inicio) {
      toast(`O fim da promoção da opção "${v.rotulo || 'sem rótulo'}" precisa ser depois do início.`);
      return;
    }
  }
  // Remover TODAS as opções ressuscita o preço/estoque base, que
  // ficou esquecido enquanto quem valia era cada opção: confirma
  // nomeando as opções que saem e o que passa a valer.
  if (id && opcoesOriginaisProdutoAdmin.length && !variantesForm.length) {
    const precoBase = parseDinheiroCliente(
      document.getElementById('prod-preco').value);
    const estoqueBase = document.getElementById('prod-estoque').value;
    const nomesOpcoes = opcoesOriginaisProdutoAdmin.slice(0, 5)
      .map((r) => `"${r}"`).join(', ')
      + (opcoesOriginaisProdutoAdmin.length > 5
        ? ` e mais ${opcoesOriginaisProdutoAdmin.length - 5}` : '');
    if (!confirm(
      `Você removeu todas as opções deste produto (${nomesOpcoes}).\n\n`
      + `Ao salvar, ele volta a vender pelo preço base `
      + `${precoBase != null ? fmt(precoBase) : document.getElementById('prod-preco').value} `
      + `e estoque base ${estoqueBase === '' ? 0 : estoqueBase}, que estão no formulário `
      + `(antes quem valia era o preço/estoque de cada opção).\n\nSalvar assim mesmo?`)) {
      return;
    }
  }
  form.append('variantes', JSON.stringify(variantesForm));
  if (id && versaoProdutoEditando != null) {
    form.append('versao_esperada', String(versaoProdutoEditando));
  }
  const arquivo = document.getElementById('prod-imagem').files[0];
  if (removerFotoProduto && !arquivo) form.append('remover_imagem', '1');
  if (arquivo) {
    try {
      form.append('imagem', await reduzirFoto(arquivo));
    } catch (e) {
      if (tokenAdmin() === token) toast(e.message, false, 9000);
      return;
    }
    if (tokenAdmin() !== token) return; // saiu reduzindo a foto: não envia
  }
  const escopoTentativa = id ? `produto-editar:${id}` : 'produto-criar';
  form.append('chave_idempotencia', chaveTentativaSalvamentoAdmin(
    escopoTentativa, assinaturaSalva));
  try {
    let resultado;
    try {
      resultado = await api(id ? `/api/admin/produtos/${id}` : '/api/admin/produtos',
        { metodo: id ? 'PUT' : 'POST', form, token });
    } catch (e) {
      // Aviso que pede confirmação (inativar com pedido em aberto;
      // remover/renomear opção ou produto, ou ganhar opções, com o
      // item em carrinho guardado de cliente): nada foi gravado;
      // pergunta nomeando o pedido/os carrinhos e só reenvia, com
      // confirmar_aviso, se o lojista confirmar.
      if (!(e && e.dados && e.dados.aviso_confirmar
          && tokenAdmin() === token && confirm(e.message))) throw e;
      form.append('confirmar_aviso', '1');
      resultado = await api(id ? `/api/admin/produtos/${id}` : '/api/admin/produtos',
        { metodo: id ? 'PUT' : 'POST', form, token });
    }
    esquecerTentativaSalvamentoAdmin(escopoTentativa);
    if (tokenAdmin() !== token) return;
    // Só limpa se o formulário ainda for o mesmo que foi salvo:
    // salvamento lento não apaga o próximo cadastro já começado.
    if (assinaturaFormProduto() === assinaturaSalva) {
      toast(resultado && resultado.ja_salvo
        ? 'A resposta da tentativa anterior se perdeu, mas o produto já estava salvo. Não precisa salvar de novo.'
        : 'Produto salvo!', true, resultado && resultado.ja_salvo ? 9000 : 3500);
      limparFormProduto();
    } else {
      toast('Produto salvo! O formulário já tinha outro cadastro começado, então ele foi mantido como está.', true, 9000);
    }
    await recarregarAposGravacaoAdmin(async () => {
      await recarregarAdminProdutosAbertos();
      await carregarProdutos({ manterFiltro: true });
    }, 'Produto salvo! Só a lista não atualizou agora — ela pode estar desatualizada; toque na aba Produtos de novo para conferir. Não precisa salvar de novo.');
  } catch (e) {
    if (tokenAdmin() !== token) return;
    if (id && e && e.status === 404) {
      // Excluído em outro aparelho com o formulário aberto: em vez
      // de travar salvando num id morto (e o Cancelar apagar tudo),
      // oferece manter como produto novo ou limpar.
      esquecerTentativaSalvamentoAdmin(escopoTentativa);
      selecionadosAdmin.delete(Number(id));
      selecionadosCategoriaAdmin.delete(Number(id));
      tratarProdutoEditandoExcluido([id]);
      await recarregarAdminProdutosAbertos().catch(() => {});
      return;
    }
    if (e && e.status) {
      esquecerTentativaSalvamentoAdmin(escopoTentativa);
      toast(e.message);
      return;
    }
    // Resposta perdida (sem status): confere antes de dizer que
    // deu erro — o produto pode ter salvado mesmo assim. Edição:
    // a versão subiu. Criação: o nome já está na lista.
    const nomeForm = document.getElementById('prod-nome').value.trim();
    let salvou = false;
    try {
      if (id) {
        const atual = await api(`/api/admin/produtos/${id}`,
          { token });
        salvou = versaoProdutoEditando != null
          ? atual.versao > versaoProdutoEditando
          : normalizarBusca(atual.nome) === normalizarBusca(nomeForm);
      } else {
        const r = await consultarAdminProdutos(
          { busca: nomeForm, pagina: 1, por_pagina: LOTE_ADMIN });
        salvou = (r.produtos || []).some(
          (p) => normalizarBusca(p.nome) === normalizarBusca(nomeForm));
      }
    } catch (e2) { salvou = false; }
    if (tokenAdmin() !== token) return;
    if (salvou) {
      esquecerTentativaSalvamentoAdmin(escopoTentativa);
      if (assinaturaFormProduto() === assinaturaSalva) limparFormProduto();
      await recarregarAposGravacaoAdmin(async () => {
        await recarregarAdminProdutosAbertos();
        await carregarProdutos({ manterFiltro: true });
      }, 'Produto salvo! Só a lista não atualizou agora — ela pode estar desatualizada; toque na aba Produtos de novo para conferir. Não precisa salvar de novo.');
      toast(`A resposta se perdeu, mas o produto "${nomeForm}" FOI salvo. Não precisa salvar de novo.`, true, 12000);
      return;
    }
    await recarregarAdminProdutosAbertos().catch(() => {});
    toast(`A conexão caiu e não consegui confirmar se o produto "${nomeForm}" foi salvo — ele PODE ter salvado. Confira a lista antes de salvar de novo; salvar de novo com os mesmos dados não duplica. O formulário foi mantido como está.`, false, 12000);
  }
}

// Deixa a foto mais leve antes de enviar: reduz para no máximo 1200px
// e salva como JPEG, para ocupar menos espaço no servidor e carregar
// mais rápido. Foto do iPhone em HEIC/HEIF também passa por aqui: o
// Safari do iPhone sabe abrir e o canvas converte para JPEG, que todo
// aparelho mostra. JPEG pequeno em pixels mas pesado em MB (foto de
// celular sem compressão) é recomprimido até caber no limite do
// servidor, em vez de estourar no envio. Se o navegador não conseguir
// abrir a foto de jeito nenhum, nada é enviado e a mensagem explica
// o caminho — nunca sobe arquivo que a loja não consegue mostrar.
const LIMITE_FOTO_BYTES = 2 * 1024 * 1024;
const MENSAGEM_FOTO_HEIC = 'Não consegui converter esta foto do iPhone (HEIC) neste navegador. '
  + 'No iPhone, abra Ajustes > Câmera > Formatos e escolha "Mais compatível", tire a foto de novo '
  + '— ou compartilhe a foto como JPG — e envie outra vez.';
function ehFotoHeic(arquivo) {
  return /image\/hei[cf]/i.test(arquivo.type || '') || /\.hei[cf]$/i.test(arquivo.name || '');
}
async function abrirFotoParaReduzir(arquivo) {
  if ('createImageBitmap' in window) {
    try { return await window.createImageBitmap(arquivo); } catch (e) { /* tenta pelo <img> */ }
  }
  const url = URL.createObjectURL(arquivo);
  try {
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
      img.src = url;
    });
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}
// Foto animada além do GIF: PNG animado (APNG, pedaço acTL antes do
// IDAT) e WebP animado (pedaço ANIM no RIFF) também viravam foto
// parada no canvas, sem aviso. A detecção lê os pedaços do arquivo
// (não o nome/tipo, que podem mentir) e só olha os cabeçalhos.
async function fotoAnimadaAdmin(arquivo) {
  // Arquivo absurdo não é lido inteiro só para conferir o cabeçalho:
  // segue o caminho normal (o canvas/servidor recusam com aviso).
  if (!arquivo || arquivo.size > 64 * 1024 * 1024) return null;
  let bytes;
  try {
    bytes = new Uint8Array(await arquivo.arrayBuffer());
  } catch (e) {
    return null; // sem ler: quem chama segue o caminho normal
  }
  const texto = (inicio, fim) => String.fromCharCode(...bytes.subarray(inicio, fim));
  if (bytes.length >= 13 && ['GIF87a', 'GIF89a'].includes(texto(0, 6))) {
    // GIF de verdade pelo CONTEÚDO, contando os quadros: GIF de um
    // quadro só é foto parada — reduzir pelo canvas não mata
    // animação nenhuma, e ele não pode ser recusado por passar de
    // 2 MB. Foto parada renomeada para .gif nem entra aqui (o
    // conteúdo dela é JPEG/PNG/WebP) e reduz normal.
    let pos = 13;
    if (bytes[10] & 0x80) pos += 3 * 2 ** ((bytes[10] & 0x07) + 1);
    let quadros = 0;
    const pularSubBlocos = () => {
      while (pos < bytes.length) {
        const tamanho = bytes[pos];
        pos += 1 + tamanho;
        if (tamanho === 0) return pos <= bytes.length;
      }
      return false;
    };
    while (pos < bytes.length) {
      const bloco = bytes[pos];
      if (bloco === 0x3b) break; // fim do GIF
      if (bloco === 0x21) { // extensão: rótulo + sub-blocos
        pos += 2;
        if (!pularSubBlocos()) return 'GIF';
        continue;
      }
      if (bloco === 0x2c) { // quadro (imagem)
        if (pos + 10 > bytes.length) return 'GIF';
        quadros++;
        if (quadros >= 2) return 'GIF'; // animado de verdade
        const campos = bytes[pos + 9];
        pos += 10;
        if (campos & 0x80) pos += 3 * 2 ** ((campos & 0x07) + 1);
        pos += 1; // tamanho mínimo do código LZW
        if (!pularSubBlocos()) return 'GIF';
        continue;
      }
      return 'GIF'; // bloco estranho: trata como GIF (servidor confere)
    }
    return quadros === 1 ? null : 'GIF';
  }
  // PNG: assinatura + pedaços (tamanho BE + tipo). acTL antes do
  // primeiro IDAT é o que faz o PNG ser animado (APNG).
  if (bytes.length >= 8 && bytes[0] === 0x89 && texto(1, 4) === 'PNG') {
    let pos = 8;
    while (pos + 8 <= bytes.length) {
      const tamanho = (bytes[pos] * 0x1000000)
        + (bytes[pos + 1] << 16) + (bytes[pos + 2] << 8) + bytes[pos + 3];
      const tipo = texto(pos + 4, pos + 8);
      // acTL com 1 quadro só é foto parada, igual ao GIF de 1 quadro.
      if (tipo === 'acTL') {
        const quadros = tamanho >= 4
          ? (bytes[pos + 8] * 0x1000000) + (bytes[pos + 9] << 16)
            + (bytes[pos + 10] << 8) + bytes[pos + 11] : 0;
        return quadros > 1 ? 'PNG animado' : null;
      }
      if (tipo === 'IDAT' || tipo === 'IEND') return null;
      if (tamanho < 0 || pos + 12 + tamanho > bytes.length) return null;
      pos += 12 + tamanho;
    }
    return null;
  }
  // WebP: RIFF/WEBP + pedaços (tipo + tamanho LE, alinhado par).
  // Pedaço ANIM é a animação (VP8X com a marca também, mas o ANIM
  // sempre acompanha — é ele que guarda os quadros).
  if (bytes.length >= 12 && texto(0, 4) === 'RIFF' && texto(8, 12) === 'WEBP') {
    let pos = 12;
    let temAnim = false;
    let quadros = 0;
    while (pos + 8 <= bytes.length) {
      const tipo = texto(pos, pos + 4);
      const tamanho = bytes[pos + 4] + (bytes[pos + 5] << 8)
        + (bytes[pos + 6] << 16) + (bytes[pos + 7] * 0x1000000);
      if (tipo === 'ANIM') temAnim = true;
      if (tipo === 'ANMF') quadros++;
      if (tamanho < 0 || pos + 8 + tamanho > bytes.length) {
        return temAnim && quadros !== 1 ? 'WebP animado' : null;
      }
      pos += 8 + tamanho + (tamanho % 2);
    }
    // ANIM com 1 quadro só é foto parada, igual ao GIF de 1 quadro.
    return temAnim && quadros > 1 ? 'WebP animado' : null;
  }
  return null;
}
async function reduzirFoto(arquivo) {
  if (!arquivo) return arquivo;
  const pareceImagem = (arquivo.type || '').startsWith('image/') || ehFotoHeic(arquivo)
    || /\.(jpe?g|png|webp|gif)$/i.test(arquivo.name || '');
  if (!pareceImagem) return arquivo; // o servidor recusa com mensagem clara
  // Foto animada (GIF, PNG animado e WebP animado) vai ORIGINAL,
  // igual ao protótipo: reduzir pelo canvas viraria JPEG parado sem
  // aviso. Até 2 MB sobe como está; acima disso recusa avisando,
  // em vez de matar a animação calado.
  // Quem decide é o CONTEÚDO, nunca o nome/tipo: foto parada
  // renomeada para .gif reduz como foto, e GIF de 1 quadro também.
  const animada = await fotoAnimadaAdmin(arquivo);
  if (animada) {
    if (arquivo.size > LIMITE_FOTO_BYTES) {
      throw new Error(`Este ${animada} passa de 2 MB e não foi enviado: converter `
        + `para foto parada mataria a animação. Envie um ${animada} de até 2 MB `
        + '(mais curto ou menor) para ele continuar animado na loja.');
    }
    try {
      const bitmapAnimada = await abrirFotoParaReduzir(arquivo);
      if (bitmapAnimada && bitmapAnimada.close) bitmapAnimada.close();
    } catch (e) {
      throw new Error(`Não consegui abrir este ${animada} — ele pode estar corrompido `
        + `ou cortado, e assim ele não apareceria na loja. Envie o ${animada} de novo.`);
    }
    return arquivo;
  }
  let bitmap;
  try {
    bitmap = await abrirFotoParaReduzir(arquivo);
  } catch (e) {
    if (ehFotoHeic(arquivo)) throw new Error(MENSAGEM_FOTO_HEIC);
    // Foto que o navegador não consegue abrir (corrompida/cortada)
    // NÃO sobe como está: ela viraria "sem foto" na vitrine. O
    // servidor confere a estrutura de novo, mas aqui já recusa com
    // o caminho para resolver.
    throw new Error('Não consegui abrir esta foto — ela pode estar corrompida ou cortada, e assim ela não apareceria na loja. '
      + 'Envie a foto de novo (se ela veio de outro aplicativo, abra a foto nele, compartilhe/salve uma cópia e envie a cópia).');
  }
  try {
    const largura = bitmap.width || bitmap.naturalWidth;
    const altura = bitmap.height || bitmap.naturalHeight;
    const maiorLado = Math.max(largura, altura);
    const escala = Math.min(1, 1200 / maiorLado);
    // Já é JPEG, já cabe no limite e não precisa reduzir: vai como está.
    if (escala === 1 && arquivo.type === 'image/jpeg'
        && arquivo.size <= LIMITE_FOTO_BYTES) return arquivo;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(largura * escala));
    canvas.height = Math.max(1, Math.round(altura * escala));
    const ctxFoto = canvas.getContext('2d');
    // Fundo branco antes de desenhar: PNG transparente virando JPEG
    // sem fundo ficava com fundo preto.
    ctxFoto.fillStyle = '#ffffff';
    ctxFoto.fillRect(0, 0, canvas.width, canvas.height);
    ctxFoto.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    // Qualidade descendo até caber: foto pesada em MB vira JPEG leve
    // sem o lojista precisar de outro aplicativo para comprimir.
    for (const qualidade of [0.8, 0.65, 0.5, 0.35]) {
      const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', qualidade));
      if (blob && blob.size <= LIMITE_FOTO_BYTES) {
        return new File([blob], arquivo.name.replace(/\.[^.]+$/, '') + '.jpg',
          { type: 'image/jpeg' });
      }
    }
    throw new Error('Não consegui deixar esta foto leve o bastante (máximo 2 MB). '
      + 'Envie uma versão menor da foto e tente de novo.');
  } finally {
    if (bitmap && bitmap.close) bitmap.close();
  }
}

async function excluirProduto(id, botao) {
  if (!confirm('Excluir este produto?')) return;
  await comBotaoCarregando(botao, 'Excluindo…', async () => {
    try {
      await excluirUmProdutoAdmin(id);
      selecionadosAdmin.delete(id);
      selecionadosCategoriaAdmin.delete(id);
      toast('Produto excluído.');
      tratarProdutoEditandoExcluido([id]);
      await recarregarAposGravacaoAdmin(async () => {
        await recarregarAdminProdutosAbertos();
        await carregarProdutos({ manterFiltro: true });
      }, 'Produto excluído! Só a lista não atualizou agora — ela pode estar desatualizada; toque na aba Produtos de novo para conferir. Não precisa excluir de novo.');
    } catch (e) {
      if (e && e.status === 404) {
        selecionadosAdmin.delete(id);
        selecionadosCategoriaAdmin.delete(id);
        toast('Este produto já não existia (foi excluído em outro aparelho). A lista foi atualizada.', false, 8000);
        tratarProdutoEditandoExcluido([id]);
        await recarregarAdminProdutosAbertos().catch(() => {});
        return;
      }
      toast(e.message);
    }
  });
}

// ---------------------------------------------------------------------------
// Categorias em sanfona (área do lojista): a setinha de cada categoria
// abre os produtos dela ali mesmo, em ordem alfabética e com o mesmo
// visual da aba Produtos. Dá para trocar a categoria de um produto no
// seletor da própria linha e editar vários de uma vez dentro da categoria
// aberta, reaproveitando a mesma atualização parcial da edição em massa.
// Só uma categoria fica aberta por vez, para a página não ficar pesada.
// ---------------------------------------------------------------------------
let categoriasAdmin = [];
let categoriaAbertaAdmin = null; // id da categoria (texto) ou 'sem'
let produtosCategoriaAberta = [];
let totalCategoriaAberta = 0;
// Abrir a categoria falhando na rede: total zerado e erro na tela
// com "Tentar de novo" — antes o total da categoria anterior
// ficava, a sanfona mostrava "Mostrar mais" sobre lista vazia e o
// clique pulava direto para a 2ª página, escondendo a 1ª.
let erroCategoriaAberta = false;
let paginaCategoriaAberta = 1;
// Mesmo cursor do "Mostrar mais" de Produtos (cursor_proxima da
// consulta admin), com o mesmo fallback para pagina.
let cursorCategoriaAberta = null;
let cursorCategoriaAbertaDisponivel = false;
let seqCategoriaAberta = 0; // trocar/fechar categoria invalida página em voo
let selecionadosCategoriaAdmin = new Set();
let edicaoMassaCategoriaAberta = false;
let camposMassaCategoriaAdmin = { categoria: '', ativo: '', preco: '', estoque: '' };

function chaveCategoriaDoProduto(p) {
  return categoriasAdmin.some((c) => String(c.id) === String(p.categoria_id))
    ? String(p.categoria_id)
    : 'sem';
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
      <input type="checkbox" class="selecao-produto-categoria" value="${p.id}" data-foco-admin="selecionar-produto-categoria-${p.id}" ${selecionadosCategoriaAdmin.has(p.id) ? 'checked' : ''} onchange="atualizarBarraCategoriaAdmin()" aria-label="Selecionar ${esc(p.nome)}">
      ${p.imagem
        ? `<img class="mini-foto" data-produto-id="${p.id}" data-src="${esc(p.imagem)}" alt="" loading="lazy" decoding="async">`
        : `<div class="mini-foto sem-foto">Sem foto</div>`}
      <div class="item-info">
        <strong>${esc(p.nome)}</strong>
        ${precoAdminHtml(p)}${textoPromoAdmin(p)}
        <small class="muted"> · estoque ${(p.variantes || []).length ? (p.variantes.reduce((soma, v) => soma + Math.max(0, Number(v.estoque) || 0), 0)) : p.estoque} · ${p.ativo ? 'Ativo' : 'Inativo'}</small>${resumoOpcoesAdmin(p)}
      </div>
      <label class="produto-categoria">Categoria
        <select data-foco-admin="categoria-produto-${p.id}" onchange="alterarCategoriaProdutoAdmin(${p.id}, this)" aria-label="Categoria de ${esc(p.nome)}">${opcoesCategoriaDoProduto(p)}</select>
      </label>
      <div class="acoes">
        <button class="btn-small" type="button" data-foco-admin="editar-produto-categoria-${p.id}" onclick="editarProdutoDaCategoriaAdmin(${p.id})">Editar</button>
        <button class="btn-small perigo" type="button" data-foco-admin="excluir-produto-categoria-${p.id}" onclick="excluirProdutoDaCategoriaAdmin(${p.id}, this)">Excluir</button>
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
        <label>Categoria <select id="cat-massa-categoria" data-foco-admin="massa-categoria-categoria" onchange="guardarCampoMassaCategoriaAdmin('categoria', this.value)">${opcoesCategoria}</select></label>
        <label>Produto ativo <select id="cat-massa-ativo" data-foco-admin="massa-categoria-ativo" onchange="guardarCampoMassaCategoriaAdmin('ativo', this.value)">
          <option value="" ${campos.ativo === '' ? 'selected' : ''}>Manter como está</option>
          <option value="1" ${campos.ativo === '1' ? 'selected' : ''}>Ativo</option>
          <option value="0" ${campos.ativo === '0' ? 'selected' : ''}>Inativo</option>
        </select></label>
      </div>
      <div class="grid-2">
        <label>Preço (R$, com vírgula) <input type="text" inputmode="decimal" autocomplete="off" class="campo-dinheiro" id="cat-massa-preco" data-foco-admin="massa-categoria-preco" placeholder="Manter o preço" value="${esc(campos.preco)}" oninput="limparCampoDinheiro(this); guardarCampoMassaCategoriaAdmin('preco', this.value)"><small class="previa-dinheiro" data-previa-para="cat-massa-preco"></small></label>
        <label>Estoque <input type="number" id="cat-massa-estoque" data-foco-admin="massa-categoria-estoque" min="0" max="1000000" step="1" placeholder="Manter o estoque" value="${esc(campos.estoque)}" oninput="guardarCampoMassaCategoriaAdmin('estoque', this.value)"></label>
      </div>
      <div class="form-actions">
        <button class="btn-primary" type="button" id="btn-aplicar-massa-categoria" data-foco-admin="massa-categoria-aplicar" onclick="aplicarEdicaoMassaCategoriaAdmin()">Aplicar aos produtos</button>
        <button class="btn-ghost" type="button" data-foco-admin="massa-categoria-cancelar" onclick="fecharEdicaoMassaCategoriaAdmin()">Cancelar</button>
      </div>
    </div>`;
}

function conteudoCategoriaAdmin(produtos) {
  if (erroCategoriaAberta) {
    return '<p class="empty empty-compact categoria-admin-vazia">Não consegui carregar os produtos desta categoria agora.<br><span class="small">Confira a internet e tente de novo.</span></p>'
      + '<button class="btn-ghost btn-limpar-busca" type="button" data-foco-admin="tentar-categoria" onclick="tentarDeNovoCategoriaAdmin(this)">Tentar de novo</button>';
  }
  if (totalCategoriaAberta === 0) {
    return '<p class="empty empty-compact categoria-admin-vazia">Nenhum produto nesta categoria.<br><span class="small">Mova um produto para cá pelo seletor de categoria dele.</span></p>';
  }
  return `
    <div class="barra-exclusao barra-categoria-admin">
      <label class="check"><input type="checkbox" id="selecionar-todos-categoria" data-foco-admin="selecionar-todos-categoria" onchange="alternarSelecionarTodosCategoriaAdmin(this.checked, this)"> Selecionar todos</label>
      <span id="contador-selecionados-categoria" class="muted"></span>
      <button class="btn-small" type="button" id="btn-editar-selecionados-categoria" data-foco-admin="editar-selecionados-categoria" onclick="abrirEdicaoMassaCategoriaAdmin()" disabled>Editar selecionados</button>
      <button class="btn-small" type="button" id="btn-limpar-selecao-categoria" data-foco-admin="limpar-selecao-categoria" onclick="limparSelecaoCategoriaAdmin()" disabled>Limpar seleção</button>
    </div>
    ${painelEdicaoMassaCategoriaAdmin()}
    ${produtos.map((p) => linhaProdutoCategoriaAdmin(p)).join('')}
    ${produtos.length < totalCategoriaAberta
        && (!cursorCategoriaAbertaDisponivel || cursorCategoriaAberta != null)
      ? `<div class="mostrar-mais"><p class="muted small">Mostrando ${produtos.length} de ${totalCategoriaAberta} produtos</p>
         <button type="button" class="btn-ver-mais" data-foco-admin="mostrar-mais-categoria" onclick="mostrarMaisCategoriaAdmin(this)">Mostrar mais produtos</button></div>`
      : ''}`;
}

function blocoCategoriaAdmin({ chave, categoria, nome, produtos, total }) {
  const aberta = categoriaAbertaAdmin === chave;
  const ordenadas = ordenarCategorias(categoriasAdmin);
  const posicao = categoria
    ? ordenadas.findIndex((c) => String(c.id) === String(categoria.id)) : -1;
  const acoes = categoria
    ? `<span class="categoria-admin-controles">
         <label>Ícone <select data-foco-admin="icone-categoria-${categoria.id}" aria-label="Ícone da categoria ${esc(nome)}" onchange="alterarIconeCategoria(${categoria.id}, this)">${opcoesIconeCategoria(chaveIconeCategoria(categoria))}</select></label>
         <label>Posição <input type="number" min="1" max="${ordenadas.length}" step="1" value="${posicao + 1}" data-posicao-atual="${posicao + 1}" data-foco-admin="posicao-categoria-${categoria.id}" aria-label="Posição da categoria ${esc(nome)} na vitrine (1 é a primeira)" onchange="alterarPosicaoCategoria(${categoria.id}, this)"></label>
         <button class="btn-small" type="button" data-foco-admin="subir-categoria-${categoria.id}" aria-label="Subir a categoria ${esc(nome)}" title="Subir na vitrine" ${posicao <= 0 ? 'disabled' : ''} onclick="moverCategoriaAdmin(${categoria.id}, -1, this)">↑ Subir</button>
         <button class="btn-small" type="button" data-foco-admin="descer-categoria-${categoria.id}" aria-label="Descer a categoria ${esc(nome)}" title="Descer na vitrine" ${posicao < 0 || posicao >= ordenadas.length - 1 ? 'disabled' : ''} onclick="moverCategoriaAdmin(${categoria.id}, 1, this)">↓ Descer</button>
         <button class="btn-small" type="button" data-foco-admin="renomear-categoria-${categoria.id}" onclick="renomearCategoria(${categoria.id})">Renomear</button>
         <button class="btn-small perigo" type="button" data-foco-admin="excluir-categoria-${categoria.id}" onclick="excluirCategoria(${categoria.id}, this)">Excluir</button>
       </span>`
    : '<small class="muted">Produtos ainda sem categoria</small>';
  return `
    <section class="categoria-admin ${aberta ? 'aberta' : ''}">
      <div class="item-lista categoria-admin-cabecalho">
        <button type="button" class="categoria-admin-toggle" data-foco-admin="alternar-categoria-${chave}" onclick="alternarCategoriaAdmin('${chave}')" aria-expanded="${aberta}" aria-controls="produtos-categoria-admin-${chave}">
          <span class="cat-icone">${iconeCategoria(categoria || { id: null, nome })}</span>
          <span class="categoria-admin-nome"><strong>${esc(nome)}</strong> <span class="cat-contagem">(${total})</span></span>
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
  const focoAdmin = capturarFocoAdmin('lista-categorias-admin');
  // Posição digitada e ainda não confirmada (sem sair do campo) não
  // é apagada pelo redesenho do ciclo de ~1min: valor diferente da
  // posição atual volta para o campo novo, com o foco (acima).
  const posicoesDigitadas = new Map();
  document.querySelectorAll(
    '#lista-categorias-admin input[data-foco-admin^="posicao-categoria-"]')
    .forEach((campo) => {
      if (campo.value !== campo.dataset.posicaoAtual) {
        posicoesDigitadas.set(campo.dataset.focoAdmin, campo.value);
      }
    });
  const semCategoriaTotal = semCategoriaTotalAdmin;
  if ((categoriaAbertaAdmin === 'sem' && semCategoriaTotal === 0)
      || (categoriaAbertaAdmin && categoriaAbertaAdmin !== 'sem' &&
        !categoriasAdmin.some((c) => String(c.id) === categoriaAbertaAdmin))) {
    // Categoria aberta sumiu (excluída/esvaziada): fecha E limpa
    // lista/total/erro — lista velha guardada fazia a assinatura
    // do ciclo divergir para sempre e redesenhar a cada minuto.
    categoriaAbertaAdmin = null;
    produtosCategoriaAberta = [];
    totalCategoriaAberta = 0;
    erroCategoriaAberta = false;
    paginaCategoriaAberta = 1;
    cursorCategoriaAberta = null;
    cursorCategoriaAbertaDisponivel = false;
  }
  const blocos = ordenarCategorias(categoriasAdmin).map((c) => blocoCategoriaAdmin({
    chave: String(c.id),
    categoria: c,
    nome: c.nome,
    total: contagensCategoriasAdmin[c.id] || 0,
    produtos: categoriaAbertaAdmin === String(c.id) ? produtosCategoriaAberta : [],
  }));
  if (semCategoriaTotal > 0) {
    blocos.push(blocoCategoriaAdmin({
      chave: 'sem', categoria: null, nome: 'Sem categoria',
      total: semCategoriaTotal,
      produtos: categoriaAbertaAdmin === 'sem' ? produtosCategoriaAberta : [],
    }));
  }
  document.getElementById('lista-categorias-admin').innerHTML = blocos.length
    ? blocos.join('')
    : '<p class="empty empty-compact">Nenhuma categoria cadastrada ainda.<br><span class="small">Crie a primeira categoria no formulário acima.</span></p>';
  for (const [chave, valor] of posicoesDigitadas) {
    const campo = document.querySelector(
      `#lista-categorias-admin input[data-foco-admin="${chave}"]`);
    if (campo) campo.value = valor;
  }
  const contador = document.getElementById('contador-tab-categorias');
  if (contador) contador.textContent = categoriasAdmin.length ? `(${categoriasAdmin.length})` : '';
  atualizarBarraCategoriaAdmin();
  atualizarPreviasDinheiro();
  restaurarFocoAdmin(focoAdmin);
  observarFotos();
}

// Só a categoria aberta baixa produtos (uma página); as contagens de
// todas vêm no envelope, sem baixar o catálogo inteiro.
async function carregarProdutosCategoriaAberta(reiniciar = true, botao = null, paginaAlvo = null) {
  if (!categoriaAbertaAdmin) {
    produtosCategoriaAberta = []; totalCategoriaAberta = 0;
    erroCategoriaAberta = false; return;
  }
  if (reiniciar) {
    paginaCategoriaAberta = 1; produtosCategoriaAberta = [];
    // Total da categoria anterior não sobrevive à abertura da nova:
    // se a rede falhar, a sanfona mostra o erro, não um total velho
    // com "Mostrar mais" pulando a 1ª página.
    totalCategoriaAberta = 0; erroCategoriaAberta = false;
    cursorCategoriaAberta = null; cursorCategoriaAbertaDisponivel = false;
    seqCategoriaAberta++;
  }
  const seq = seqCategoriaAberta;
  const categoriaDaConsulta = categoriaAbertaAdmin;
  const restaurar = botao ? botaoCarregando(botao, 'Carregando…') : null;
  try {
    const r = await consultarAdminProdutos({
      categoria: categoriaAbertaAdmin,
      ...(!reiniciar && cursorCategoriaAbertaDisponivel
          && cursorCategoriaAberta != null
        ? { cursor: cursorCategoriaAberta }
        : { pagina: paginaAlvo || paginaCategoriaAberta }),
      por_pagina: LOTE_ADMIN,
      quebradas: fotosQuebradasAdminConsulta(),
    });
    if (seq !== seqCategoriaAberta || categoriaDaConsulta !== categoriaAbertaAdmin) return false;
    if (paginaAlvo) paginaCategoriaAberta = paginaAlvo;
    const novos = (r.produtos || [])
      .filter((p) => !produtosCategoriaAberta.some((x) => x.id === p.id));
    produtosCategoriaAberta = produtosCategoriaAberta.concat(novos);
    guardarProdutosAdminCache(r.produtos || []);
    if ('cursor_proxima' in r) {
      cursorCategoriaAbertaDisponivel = true;
      cursorCategoriaAberta = r.cursor_proxima || null;
    } else {
      cursorCategoriaAbertaDisponivel = false;
      cursorCategoriaAberta = null;
    }
    totalCategoriaAberta = r.total ?? produtosCategoriaAberta.length;
    erroCategoriaAberta = false;
    contagensCategoriasAdmin = r.contagens_categorias || contagensCategoriasAdmin;
    semCategoriaTotalAdmin = r.sem_categoria_total ?? semCategoriaTotalAdmin;
    totalGeralAdmin = r.total_geral ?? totalGeralAdmin;
    semFotoTotalAdmin = r.sem_foto_total ?? semFotoTotalAdmin;
    return true;
  } catch (e) {
    if (reiniciar && seq === seqCategoriaAberta
        && categoriaDaConsulta === categoriaAbertaAdmin) {
      totalCategoriaAberta = 0;
      erroCategoriaAberta = true;
    }
    throw e;
  } finally { if (restaurar) restaurar(); }
}
async function tentarDeNovoCategoriaAdmin(botao) {
  try {
    await carregarProdutosCategoriaAberta(true, botao);
  } catch (e) {
    toast('Não consegui carregar os produtos da categoria. Tente de novo.');
  }
  renderAdminCategorias();
}
async function mostrarMaisCategoriaAdmin(botao) {
  // Sem a 1ª página na tela (abertura falhou), "Mostrar mais" não
  // avança página nenhuma: recarrega do começo.
  if (erroCategoriaAberta || produtosCategoriaAberta.length === 0) {
    await tentarDeNovoCategoriaAdmin(botao);
    return;
  }
  if (mostrandoMaisCategoriaAdmin) return;
  mostrandoMaisCategoriaAdmin = true;
  try {
    const desenhou = await carregarProdutosCategoriaAberta(
      false, botao, paginaCategoriaAberta + 1);
    if (desenhou) renderAdminCategorias();
    else toast('A categoria mudou enquanto carregava. Toque em "Mostrar mais produtos" de novo.');
  } catch (e) {
    toast('Não consegui carregar mais produtos agora. Tente de novo.');
  } finally {
    mostrandoMaisCategoriaAdmin = false;
  }
}
let mostrandoMaisCategoriaAdmin = false;
// Aba Categorias aberta acompanha o outro aparelho no ciclo de
// ~1min, igual a Produtos: só redesenha se algo mudou, preservando
// categoria aberta, páginas, seleção, campos da massa, foco,
// rolagem e o formulário de nova categoria.
async function recarregarAdminCategoriasCiclo() {
  if (mostrandoMaisCategoriaAdmin) return false;
  const token = tokenAdmin();
  const aberta = categoriaAbertaAdmin;
  const seq = seqCategoriaAberta;
  const paginasAbertas = Math.max(1, paginaCategoriaAberta);
  const aindaVale = () => tokenAdmin() === token
    && categoriaAbertaAdmin === aberta
    && seqCategoriaAberta === seq && abaAdminAtual === 'categorias';
  const [cats, contagens] = await Promise.all([
    api('/api/categorias'),
    consultarAdminProdutos({ pagina: 1, por_pagina: 1,
      quebradas: fotosQuebradasAdminConsulta() }),
  ]);
  if (!aindaVale()) return false;
  let novaLista = [];
  let novoTotal = 0;
  let cursor = null;
  let cursorDisponivel = false;
  let pagina = 1;
  let ultimo = contagens;
  if (aberta) {
    ultimo = await consultarAdminProdutos({
      categoria: aberta, pagina: 1, por_pagina: LOTE_ADMIN,
      quebradas: fotosQuebradasAdminConsulta(),
    });
    if (!aindaVale()) return false;
    novaLista = [...(ultimo.produtos || [])];
    novoTotal = ultimo.total ?? novaLista.length;
    cursorDisponivel = 'cursor_proxima' in ultimo;
    cursor = cursorDisponivel ? (ultimo.cursor_proxima || null) : null;
    while (pagina < paginasAbertas && novaLista.length < novoTotal
        && (!cursorDisponivel || cursor != null)) {
      pagina++;
      ultimo = await consultarAdminProdutos({
        categoria: aberta,
        ...(cursorDisponivel && cursor != null
          ? { cursor } : { pagina }),
        por_pagina: LOTE_ADMIN,
        quebradas: fotosQuebradasAdminConsulta(),
      });
      if (!aindaVale()) return false;
      const conhecidos = new Set(novaLista.map((x) => x.id));
      novaLista = novaLista.concat(
        (ultimo.produtos || []).filter((x) => !conhecidos.has(x.id)));
      novoTotal = ultimo.total ?? novaLista.length;
      cursorDisponivel = 'cursor_proxima' in ultimo;
      cursor = cursorDisponivel ? (ultimo.cursor_proxima || null) : null;
    }
  }
  // Assinatura do que está NA TELA: categoria fechada não tem
  // lista/total (os valores guardados da última abertura não
  // contam, senão o ciclo redesenhava para sempre depois de
  // fechar, engolindo clique e fechando seletor aberto), e o
  // erro da categoria aberta entra na conta — ciclo que volta a
  // carregar limpa o erro mesmo se a lista continuar vazia.
  const assinaturaNova = JSON.stringify([
    cats, ultimo.contagens_categorias, ultimo.sem_categoria_total,
    ultimo.total_geral, ultimo.sem_foto_total, novaLista, novoTotal, false]);
  const assinaturaAtual = JSON.stringify([
    categoriasAdmin, contagensCategoriasAdmin, semCategoriaTotalAdmin,
    totalGeralAdmin, semFotoTotalAdmin,
    aberta ? produtosCategoriaAberta : [],
    aberta ? totalCategoriaAberta : 0,
    aberta ? erroCategoriaAberta : false]);
  if (assinaturaNova === assinaturaAtual) return true;
  const rolagem = window.scrollY;
  const avisosCategoria = atualizarSeletoresCategoriaAdmin(cats);
  categoriasAdmin = cats;
  categoriasAdminCarregadas = true;
  contagensCategoriasAdmin = ultimo.contagens_categorias || contagensCategoriasAdmin;
  semCategoriaTotalAdmin = ultimo.sem_categoria_total ?? semCategoriaTotalAdmin;
  totalGeralAdmin = ultimo.total_geral ?? totalGeralAdmin;
  semFotoTotalAdmin = ultimo.sem_foto_total ?? semFotoTotalAdmin;
  if (aberta) {
    produtosCategoriaAberta = novaLista;
    totalCategoriaAberta = novoTotal;
    paginaCategoriaAberta = pagina;
    cursorCategoriaAberta = cursor;
    cursorCategoriaAbertaDisponivel = cursorDisponivel;
    erroCategoriaAberta = false;
    guardarProdutosAdminCache(novaLista);
  } else {
    produtosCategoriaAberta = [];
    totalCategoriaAberta = 0;
    erroCategoriaAberta = false;
    paginaCategoriaAberta = 1;
    cursorCategoriaAberta = null;
    cursorCategoriaAbertaDisponivel = false;
  }
  renderAdminCategorias();
  window.scrollTo(0, rolagem);
  if (avisosCategoria.length) {
    toast(`Atenção: ${avisosCategoria.join('; ')}.`, false, 12000);
  }
  return true;
}

async function carregarAdminCategorias() {
  const [cats, r] = await Promise.all([
    api('/api/categorias'),
    // Uma página mínima só para trazer contagens e totais.
    consultarAdminProdutos({ pagina: 1, por_pagina: 1, quebradas: fotosQuebradasAdminConsulta() }),
  ]);
  // Seletores do formulário/massas acompanham já aqui, com aviso
  // nomeando categoria escolhida que foi excluída.
  const avisosCategoria = atualizarSeletoresCategoriaAdmin(cats);
  categoriasAdmin = cats;
  categoriasAdminCarregadas = true;
  const seletorNova = document.getElementById('nova-categoria-icone');
  if (seletorNova && !seletorNova.options.length) {
    seletorNova.innerHTML = opcoesIconeCategoria('paw');
  }
  if (seletorNova && iconeNovaCategoriaPendenteAdmin
      && [...seletorNova.options]
        .some((o) => o.value === iconeNovaCategoriaPendenteAdmin)) {
    seletorNova.value = iconeNovaCategoriaPendenteAdmin;
    iconeNovaCategoriaPendenteAdmin = null;
  }
  contagensCategoriasAdmin = r.contagens_categorias || {};
  semCategoriaTotalAdmin = r.sem_categoria_total ?? 0;
  totalGeralAdmin = r.total_geral ?? totalGeralAdmin;
  semFotoTotalAdmin = r.sem_foto_total ?? semFotoTotalAdmin;
  if (categoriaAbertaAdmin) {
    const paginasAbertas = paginaCategoriaAberta;
    const rolagem = window.scrollY;
    try {
      await carregarProdutosCategoriaAberta(true);
      while (paginaCategoriaAberta < paginasAbertas
          && produtosCategoriaAberta.length < totalCategoriaAberta
          && (!cursorCategoriaAbertaDisponivel
            || cursorCategoriaAberta != null)) {
        await carregarProdutosCategoriaAberta(
          false, null, paginaCategoriaAberta + 1);
      }
    } catch (e) {
      // Desenha o erro com "Tentar de novo" na sanfona antes de
      // avisar quem chamou: lista velha sem aviso, nunca.
      renderAdminCategorias();
      throw e;
    }
    renderAdminCategorias();
    window.scrollTo(0, rolagem);
    if (avisosCategoria.length) {
      toast(`Atenção: ${avisosCategoria.join('; ')}.`, false, 12000);
    }
    return;
  }
  renderAdminCategorias();
  if (avisosCategoria.length) {
    toast(`Atenção: ${avisosCategoria.join('; ')}.`, false, 12000);
  }
}

async function alternarCategoriaAdmin(chave) {
  categoriaAbertaAdmin = categoriaAbertaAdmin === chave ? null : chave;
  selecionadosCategoriaAdmin.clear();
  // Campos da massa preenchidos (digitados ou restaurados do
  // rascunho F5) NÃO somem ao clicar numa categoria: fechar aqui
  // limpava tudo e ainda apagava o rascunho guardado, sem aviso.
  // O painel continua aberto na categoria aberta com os campos; só
  // a seleção recomeça (é de outra categoria) — e a tela avisa.
  const massaPreenchida = Object.values(camposMassaCategoriaAdmin)
    .some((v) => String(v).trim() !== '');
  if (massaPreenchida) {
    edicaoMassaCategoriaAberta = true;
    capturarRascunhosProdutosAdmin();
    toast(categoriaAbertaAdmin
      ? 'Os campos da edição em massa foram mantidos — selecione os produtos de novo nesta categoria para aplicar.'
      : 'Os campos da edição em massa foram mantidos — abra uma categoria e selecione os produtos de novo para aplicar.',
    false, 8000);
  } else {
    edicaoMassaCategoriaAberta = false;
  }
  if (categoriaAbertaAdmin) {
    try { await carregarProdutosCategoriaAberta(true); }
    catch (e) { toast('Não consegui carregar os produtos da categoria. Tente de novo.'); }
  } else {
    // Fechar limpa lista/total/erro guardados: eles faziam a
    // assinatura do ciclo divergir para sempre (redesenho a cada
    // minuto, clique engolido, seletor de ícone fechando sozinho).
    seqCategoriaAberta++;
    produtosCategoriaAberta = [];
    totalCategoriaAberta = 0;
    erroCategoriaAberta = false;
    paginaCategoriaAberta = 1;
    cursorCategoriaAberta = null;
    cursorCategoriaAbertaDisponivel = false;
  }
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
  todos.checked = totalCategoriaAberta > 0 && totalSelecionados >= totalCategoriaAberta
    && selecionadosVisiveis === visiveis.length;
  todos.indeterminate = !todos.checked && selecionadosVisiveis > 0;
  const btnLimpar = document.getElementById('btn-limpar-selecao-categoria');
  if (btnLimpar) btnLimpar.disabled = totalSelecionados === 0;
  const titulo = document.getElementById('edicao-massa-categoria-titulo');
  if (titulo) titulo.textContent = `Editar ${totalSelecionados} produto(s) selecionado(s)`;
  // Aplicar NÃO desabilita com 0 selecionados: painel restaurado do
  // rascunho (F5) sem seleção precisa avisar "selecione de novo",
  // não ser um botão morto sem explicação (igual a Produtos).
}

async function alternarSelecionarTodosCategoriaAdmin(marcar, checkbox = null) {
  if (!categoriaAbertaAdmin) return;
  // Trocar de categoria antes da resposta descarta a resposta:
  // selecionar invisíveis da categoria anterior fazia a massa
  // atingir outra categoria.
  const categoriaDaConsulta = categoriaAbertaAdmin;
  if (checkbox) checkbox.disabled = true;
  try {
    const r = await consultarAdminProdutos({ ids: true, categoria: categoriaDaConsulta });
    if (categoriaAbertaAdmin !== categoriaDaConsulta) {
      atualizarBarraCategoriaAdmin();
      return;
    }
    for (const id of r.ids || []) {
      if (marcar) selecionadosCategoriaAdmin.add(id);
      else selecionadosCategoriaAdmin.delete(id);
    }
    document.querySelectorAll('.selecao-produto-categoria')
      .forEach((c) => { c.checked = marcar; });
    atualizarBarraCategoriaAdmin();
  } catch (e) {
    atualizarBarraCategoriaAdmin();
    toast('Não consegui selecionar todos agora. Tente de novo.');
  } finally {
    if (checkbox && checkbox.isConnected) checkbox.disabled = false;
  }
}

function abrirEdicaoMassaCategoriaAdmin() {
  if (selecionadosCategoriaAdmin.size === 0) {
    toast('Selecione os produtos de novo para editar em massa — a seleção não volta sozinha depois de recarregar a página ou trocar de categoria.');
    return;
  }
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
  capturarRascunhosProdutosAdmin();
}

async function aplicarEdicaoMassaCategoriaAdmin() {
  const token = tokenAdmin(); // sair/trocar em voo descarta a resposta
  const tinhaFoco = document.getElementById('edicao-massa-categoria')
    ?.contains(document.activeElement);
  let ids = [...selecionadosCategoriaAdmin];
  if (ids.length === 0) {
    toast('Selecione os produtos de novo para aplicar — os campos da edição em massa foram mantidos, mas a seleção não volta sozinha.', false, 9000);
    return;
  }
  const categoria = document.getElementById('cat-massa-categoria').value;
  const ativo = document.getElementById('cat-massa-ativo').value;
  const precoTexto = document.getElementById('cat-massa-preco').value.trim();
  const estoqueTexto = document.getElementById('cat-massa-estoque').value.trim();
  if (categoria === '' && ativo === '' && precoTexto === '' && estoqueTexto === '') {
    toast('Escolha pelo menos um campo para mudar.');
    return;
  }
  const validacao = validarMassaPrecoEstoque(precoTexto, estoqueTexto);
  if (validacao.erro) { toast(validacao.erro); return; }
  const { preco, estoque } = validacao;
  const nomes = await conferirSelecionadosAdmin(ids, selecionadosCategoriaAdmin);
  if (tokenAdmin() !== token) return;
  ids = [...selecionadosCategoriaAdmin];
  atualizarBarraCategoriaAdmin();
  if (ids.length === 0) {
    toast('Selecione os produtos de novo para aplicar — os campos da edição em massa foram mantidos.', false, 9000);
    await carregarAdminCategorias().catch(() => {});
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
  const comOpcoes = (preco != null || estoque != null)
    ? await contarSelecionadosComOpcoesAdmin(ids) : 0;
  if (tokenAdmin() !== token) return;
  const avisoOpcoes = comOpcoes > 0
    ? `\nAtenção: ${comOpcoes} selecionado(s) têm opções — preço e estoque em massa NÃO serão aplicados neles (vale o preço/estoque de cada opção). Categoria e ativo valem normalmente.`
    : '';
  if (!confirm(`Aplicar a ${ids.length} produto(s)?\n${mudancas.join('\n')}\nOs campos em branco ficam como estão.${avisoOpcoes}`)) return;
  const campos = {};
  if (categoria !== '') campos.categoria_id = categoria === '__sem__' ? '' : categoria;
  if (preco != null) campos.preco = preco;
  if (estoque != null) campos.estoque = estoque;
  if (ativo !== '') campos.ativo = ativo === '1';
  const botao = document.getElementById('btn-aplicar-massa-categoria');
  const restaurarBotao = botaoCarregando(botao, `Aplicando em ${ids.length} produto(s)…`);
  if (!restaurarBotao) return;
  let agregado;
  try {
    agregado = await executarEdicaoMassa(ids, campos, botao, nomes.resumos);
  } catch (e) {
    restaurarBotao();
    if (tokenAdmin() !== token) return;
    toast(textoFalhaEdicaoMassa(e, ids, selecionadosCategoriaAdmin, nomes),
      false, 14000);
    atualizarBarraCategoriaAdmin();
    await carregarAdminCategorias().catch(() => {});
    await carregarProdutos({ manterFiltro: true }).catch(() => {});
    devolverFocoAdminSePerdido(tinhaFoco, ['btn-aplicar-massa-categoria']);
    return;
  }
  restaurarBotao();
  if (tokenAdmin() !== token) return;
  if (!agregado) {
    devolverFocoAdminSePerdido(tinhaFoco, ['btn-aplicar-massa-categoria']);
    return;
  }
  const falhas = manterSelecionadosAposMassa(ids, agregado.falhas, selecionadosCategoriaAdmin);
  toast(relatorioMassa(agregado, falhas, nomes), false, falhas.length ? 12000 : 3500);
  if (!falhas.length) fecharEdicaoMassaCategoriaAdmin();
  await recarregarAposGravacaoAdmin(async () => {
    await carregarAdminCategorias();
    await carregarProdutos({ manterFiltro: true });
  }, 'A alteração foi salva! Só a lista não atualizou agora — ela pode estar desatualizada; toque na aba de novo para conferir. Não precisa repetir a ação.');
  devolverFocoAdminSePerdido(tinhaFoco, falhas.length
    ? ['btn-aplicar-massa-categoria']
    : ['selecionar-todos-categoria',
      document.querySelector(
        '#lista-categorias-admin [data-foco-admin^="alternar-categoria-"]')]);
}

async function alterarCategoriaProdutoAdmin(id, select) {
  const p = produtosAdminCache.get(id);
  if (!p) return;
  const categoriaAtual = chaveCategoriaDoProduto(p) === 'sem' ? '' : String(p.categoria_id);
  const novaCategoria = select.value;
  if (novaCategoria === categoriaAtual) return;
  const nomeNova = novaCategoria === ''
    ? 'Sem categoria'
    : (categoriasAdmin.find((c) => String(c.id) === novaCategoria)?.nome || 'nova categoria');
  select.disabled = true;
  try {
    await aplicarCamposProduto(id, { categoria_id: novaCategoria });
  } catch (e) {
    select.disabled = false;
    select.value = categoriaAtual;
    if (e && e.dados && e.dados.codigo === 'alterado_outro_aparelho') {
      toast(e.message, false, 9000);
      await carregarAdminCategorias().catch(() => {});
      return;
    }
    if (e && e.status === 404) {
      selecionadosCategoriaAdmin.delete(id);
      selecionadosAdmin.delete(id);
      toast('Este produto não existe mais (foi excluído em outro aparelho). A lista foi atualizada.', false, 8000);
      await carregarAdminCategorias().catch(() => {});
      return;
    }
    toast(e.message);
    return;
  }
  selecionadosCategoriaAdmin.delete(id);
  toast(`Produto movido para ${nomeNova}.`, true);
  const recarregou = await recarregarAposGravacaoAdmin(async () => {
    await carregarAdminCategorias();
    await carregarProdutos({ manterFiltro: true });
  }, 'Produto movido! Só a lista não atualizou agora — ela pode estar desatualizada; toque na aba Categorias de novo para conferir. Não precisa mover de novo.');
  // Recarga falhou: o seletor antigo continua na tela e não pode
  // ficar desabilitado para sempre.
  if (!recarregou && select.isConnected) select.disabled = false;
}

async function editarProdutoDaCategoriaAdmin(id) {
  // Pergunta do rascunho ANTES de trocar de aba: cancelar mantém o
  // lojista onde ele estava, com o formulário intacto.
  if (!confirmarDescarteFormProduto('Abrir outro produto')) return;
  const token = tokenAdmin();
  await abaAdmin('produtos');
  if (tokenAdmin() !== token) return; // saiu/trocou no meio
  editarProduto(id, { descarteConfirmado: true });
}

async function excluirProdutoDaCategoriaAdmin(id, botao) {
  if (!confirm('Excluir este produto?')) return;
  await comBotaoCarregando(botao, 'Excluindo…', async () => {
    try {
      await excluirUmProdutoAdmin(id);
      selecionadosCategoriaAdmin.delete(id);
      selecionadosAdmin.delete(id);
      toast('Produto excluído.');
      tratarProdutoEditandoExcluido([id]);
      await recarregarAposGravacaoAdmin(async () => {
        await carregarAdminCategorias();
        await carregarProdutos({ manterFiltro: true });
      }, 'Produto excluído! Só a lista não atualizou agora — ela pode estar desatualizada; toque na aba Categorias de novo para conferir. Não precisa excluir de novo.');
    } catch (e) {
      if (e && e.status === 404) {
        selecionadosCategoriaAdmin.delete(id);
        selecionadosAdmin.delete(id);
        toast('Este produto já não existia (foi excluído em outro aparelho). A lista foi atualizada.', false, 8000);
        tratarProdutoEditandoExcluido([id]);
        await carregarAdminCategorias().catch(() => {});
        return;
      }
      toast(e.message);
    }
  });
}

async function recarregarCategoriasTela() {
  await carregarAdminCategorias();
  categorias = await api('/api/categorias');
  categoriasCarregadas = true;
  renderCategorias();
  renderBannersHome();
  await carregarProdutos({ manterFiltro: true });
}

// Chave de idempotência por tentativa de salvamento (produto/
// categoria): mesma assinatura de conteúdo reusa a chave, então
// reenviar depois de a resposta se perder não duplica o cadastro
// nem cai na trava de tela velha — o servidor reconhece a tentativa
// já salva. Mudou o conteúdo, nasce chave nova. Erro definitivo do
// servidor (com status) esquece a tentativa; erro de rede mantém.
const tentativasSalvamentoAdmin = new Map();
function chaveTentativaSalvamentoAdmin(escopo, assinatura) {
  const atual = tentativasSalvamentoAdmin.get(escopo);
  if (atual && atual.assinatura === assinatura) return atual.chave;
  const chave = (window.crypto && crypto.randomUUID)
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
  tentativasSalvamentoAdmin.set(escopo, { assinatura, chave });
  return chave;
}
function esquecerTentativaSalvamentoAdmin(escopo) {
  tentativasSalvamentoAdmin.delete(escopo);
}
let criandoCategoriaAdmin = false;
async function criarCategoria(event) {
  event.preventDefault();
  if (criandoCategoriaAdmin) return;
  criandoCategoriaAdmin = true;
  try {
    await criarCategoriaInterno(event);
  } finally {
    criandoCategoriaAdmin = false;
  }
}
async function criarCategoriaInterno(event) {
  const token = tokenAdmin(); // sair/trocar em voo descarta a resposta
  const nome = document.getElementById('nova-categoria').value;
  const icone = document.getElementById('nova-categoria-icone')?.value
    || iconeNovaCategoriaPendenteAdmin || 'paw';
  const posicaoTexto = document.getElementById('nova-categoria-ordem')?.value.trim();
  const corpo = { nome, icone };
  if (posicaoTexto) corpo.posicao = Number(posicaoTexto);
  corpo.chave_idempotencia = chaveTentativaSalvamentoAdmin(
    'categoria-criar', JSON.stringify({ nome, icone, posicao: corpo.posicao ?? null }));
  let criada;
  let respostaPerdida = false;
  try {
    criada = await api('/api/admin/categorias', { metodo: 'POST', corpo, token });
  } catch (e) {
    if (tokenAdmin() !== token) return;
    if (e && e.status) {
      esquecerTentativaSalvamentoAdmin('categoria-criar');
      toast(e.message);
      return;
    }
    // Resposta perdida: confere na lista antes de dizer que deu
    // erro — a categoria pode ter sido criada mesmo assim.
    try {
      const cats = await api('/api/categorias');
      criada = cats.find((c) => normalizarBusca(c.nome) === normalizarBusca(nome.trim()));
    } catch (e2) { criada = null; }
    if (tokenAdmin() !== token) return;
    if (!criada) {
      toast(`A conexão caiu e não consegui confirmar se a categoria "${nome.trim()}" foi criada — ela PODE ter sido criada. Confira a lista antes de criar de novo; criar de novo com os mesmos dados não duplica.`, false, 12000);
      await carregarAdminCategorias().catch(() => {});
      return;
    }
    respostaPerdida = true;
  }
  esquecerTentativaSalvamentoAdmin('categoria-criar');
  if (tokenAdmin() !== token) return;
  // Limpa só o que foi enviado: a próxima categoria já digitada
  // durante o salvamento não some.
  const campoNome = document.getElementById('nova-categoria');
  if (campoNome.value === nome) campoNome.value = '';
  const campoOrdem = document.getElementById('nova-categoria-ordem');
  if (campoOrdem && campoOrdem.value.trim() === (posicaoTexto || '')) {
    campoOrdem.value = '';
  }
  capturarRascunhosProdutosAdmin();
  // Recriar o nome antigo de categoria de tema renomeada entra
  // como categoria separada, fora do banner: o servidor avisa.
  toast(criada && criada.aviso ? criada.aviso
    : respostaPerdida
      ? `A resposta se perdeu, mas a categoria "${criada.nome}" FOI criada. Não precisa criar de novo.`
      : 'Categoria criada!',
  !(criada && criada.aviso), criada && (criada.aviso || respostaPerdida) ? 12000 : 3500);
  await recarregarAposGravacaoAdmin(recarregarCategoriasTela,
    'Categoria criada! Só a lista não atualizou agora — ela pode estar desatualizada; toque na aba Categorias de novo para conferir. Não precisa criar de novo.');
}

// Manda SÓ o campo mudado, junto do `esperado` SÓ desse campo (o
// valor que esta tela leu dele): conferir nome/ícone/posição todos
// barraria trocar só o ícone porque outro aparelho mexeu na
// posição — campo que esta gravação nem toca. Se outro aparelho
// mudou o MESMO campo no meio, o servidor recusa com 409 e a tela
// recarrega a lista de verdade.
async function salvarCategoriaAdmin(id, mudancas) {
  const categoria = categoriasAdmin.find((c) => String(c.id) === String(id));
  const ordenadas = ordenarCategorias(categoriasAdmin);
  const posicao = ordenadas.findIndex((c) => String(c.id) === String(id));
  const esperado = categoria ? {
    ...(Object.prototype.hasOwnProperty.call(mudancas, 'nome')
      ? { nome: categoria.nome } : {}),
    ...(Object.prototype.hasOwnProperty.call(mudancas, 'icone')
      ? { icone: chaveIconeCategoria(categoria) } : {}),
    ...((Object.prototype.hasOwnProperty.call(mudancas, 'posicao')
        || Object.prototype.hasOwnProperty.call(mudancas, 'ordem'))
        && posicao >= 0 ? { posicao: posicao + 1 } : {}),
  } : undefined;
  const escopo = `categoria-editar:${id}`;
  const corpo = {
    ...mudancas,
    ...(esperado ? { esperado } : {}),
    chave_idempotencia: chaveTentativaSalvamentoAdmin(
      escopo, JSON.stringify(mudancas)),
  };
  try {
    const salva = await api(`/api/admin/categorias/${id}`,
      { metodo: 'PUT', corpo, token: tokenAdmin() });
    esquecerTentativaSalvamentoAdmin(escopo);
    return salva;
  } catch (e) {
    if (e && e.status) {
      esquecerTentativaSalvamentoAdmin(escopo);
      throw e;
    }
    // Resposta perdida: confere a categoria na lista antes de
    // dizer que deu erro — a alteração pode ter entrado.
    let conferida = null;
    try {
      const cats = await api('/api/categorias');
      const cat = cats.find((c) => String(c.id) === String(id));
      if (cat) {
        const posicaoAtual = ordenarCategorias(cats)
          .findIndex((c) => String(c.id) === String(id)) + 1;
        const bate = (mudancas.nome == null
            || cat.nome === String(mudancas.nome).trim())
          && (mudancas.icone == null
            || chaveIconeCategoria(cat) === mudancas.icone)
          && (mudancas.posicao == null || posicaoAtual === mudancas.posicao);
        if (bate) conferida = { ...cat, posicao: posicaoAtual, ja_salvo: true };
      }
    } catch (e2) { /* sem conferir: aviso abaixo */ }
    if (conferida) {
      esquecerTentativaSalvamentoAdmin(escopo);
      return conferida;
    }
    throw new Error('A conexão caiu e não consegui confirmar se a alteração da categoria foi salva — ela PODE ter salvado. Confira a lista antes de tentar de novo; tentar de novo do mesmo jeito não duplica nem desfaz.');
  }
}

async function alterarIconeCategoria(id, select) {
  select.disabled = true;
  try {
    await salvarCategoriaAdmin(id, { icone: select.value });
  } catch (e) {
    toast(e.message);
    await carregarAdminCategorias().catch(() => {});
    if (select.isConnected) select.disabled = false;
    return;
  }
  toast('Ícone da categoria atualizado!', true);
  const recarregou = await recarregarAposGravacaoAdmin(recarregarCategoriasTela,
    'Ícone atualizado! Só a lista não atualizou agora — ela pode estar desatualizada; toque na aba Categorias de novo para conferir.');
  if (!recarregou && select.isConnected) select.disabled = false;
}

async function alterarPosicaoCategoria(id, campo) {
  const posicao = Number(campo.value);
  const total = categoriasAdmin.length;
  if (!Number.isInteger(posicao) || posicao < 1 || posicao > total) {
    toast(`A posição da categoria precisa ser um número inteiro de 1 a ${total} (1 é a primeira da vitrine).`);
    await carregarAdminCategorias().catch(() => {});
    return;
  }
  campo.disabled = true;
  try {
    await salvarCategoriaAdmin(id, { posicao });
  } catch (e) {
    toast(e.message);
    await carregarAdminCategorias().catch(() => {});
    if (campo.isConnected) campo.disabled = false;
    return;
  }
  toast('Posição da categoria atualizada!', true);
  const recarregou = await recarregarAposGravacaoAdmin(recarregarCategoriasTela,
    'Posição atualizada! Só a lista não atualizou agora — ela pode estar desatualizada; toque na aba Categorias de novo para conferir.');
  if (!recarregou && campo.isConnected) campo.disabled = false;
}

// Subir/descer manda SÓ "subir/descer esta categoria": o servidor
// troca com a vizinha na ordem atual do banco. Gravar a sequência
// inteira do cache desfazia a ordem que outro lojista acabou de
// salvar com esta tela desatualizada.
async function moverCategoriaAdmin(id, direcao, botao) {
  const restaurar = botao ? botaoCarregando(botao, 'Movendo…') : null;
  if (botao && !restaurar) return;
  try {
    const ordenadas = ordenarCategorias(categoriasAdmin);
    const posicaoLida = ordenadas.findIndex((c) => String(c.id) === String(id));
    const r = await api(`/api/admin/categorias/${id}/mover`, {
      metodo: 'PUT',
      corpo: { direcao, ...(posicaoLida >= 0 ? { esperado_posicao: posicaoLida + 1 } : {}) },
      token: tokenAdmin(),
    });
    toast(r && r.movida === false
      ? 'A categoria já está na ponta da lista. A ordem foi recarregada.'
      : 'Ordem das categorias atualizada!', true);
    await recarregarAposGravacaoAdmin(recarregarCategoriasTela,
      'Ordem atualizada! Só a lista não atualizou agora — ela pode estar desatualizada; toque na aba Categorias de novo para conferir. Não precisa mover de novo.');
  } catch (e) {
    toast(e.message);
    await carregarAdminCategorias().catch(() => {});
  } finally {
    if (restaurar) restaurar();
  }
}

// Categorias dos temas dos banners da home: renomear uma delas faz
// o botão do banner passar a abrir o nome novo (o destino segue a
// categoria, não o nome). O nome antigo fica livre para recriar
// como categoria separada, fora do banner.
const BANNER_DA_CATEGORIA_TEMA = {
  'racoes-para-caes': 'Ver rações',
  'racoes-para-gatos': 'Ver rações',
  'racoes-para-outros-animais': 'Ver rações',
  'saude-e-veterinaria': 'Ver remédios',
};
async function renomearCategoria(id) {
  // Só o id vai no onclick: nome dentro do atributo era XSS
  // armazenado (nome com aspas/código executava no clique). O nome
  // atual vem da lista já carregada.
  const categoria = categoriasAdmin.find((c) => String(c.id) === String(id));
  const nomeAtual = categoria?.nome || '';
  const nome = prompt('Novo nome da categoria:', nomeAtual);
  if (!nome || nome === nomeAtual) return;
  const botaoBanner = categoria ? BANNER_DA_CATEGORIA_TEMA[categoria.slug] : null;
  if (botaoBanner && !confirm(
    `"${nomeAtual}" é uma categoria do banner da página inicial.\n\n`
    + `Ao renomear para "${nome}", o botão "${botaoBanner}" do banner passa a abrir "${nome}" `
    + `(os produtos desta categoria, com o nome novo).\n\n`
    + `O nome "${nomeAtual}" fica livre: se você recriar uma categoria com esse nome, `
    + `ela será uma categoria separada e NÃO entra no banner.\n\nRenomear mesmo assim?`)) return;
  let salva;
  try {
    salva = await salvarCategoriaAdmin(id, { nome });
  } catch (e) {
    toast(e.message);
    await carregarAdminCategorias().catch(() => {});
    return;
  }
  toast(salva && salva.aviso ? salva.aviso : 'Categoria atualizada!',
    !(salva && salva.aviso), salva && salva.aviso ? 12000 : 3500);
  await recarregarAposGravacaoAdmin(recarregarCategoriasTela,
    'Categoria atualizada! Só a lista não atualizou agora — ela pode estar desatualizada; toque na aba Categorias de novo para conferir. Não precisa renomear de novo.');
}

async function excluirCategoria(id, botao) {
  const categoria = categoriasAdmin.find((c) => String(c.id) === String(id));
  const nome = categoria?.nome || 'esta categoria';
  const total = contagensCategoriasAdmin[id] || 0;
  const botaoBanner = categoria ? BANNER_DA_CATEGORIA_TEMA[categoria.slug] : null;
  const outrasDoTema = botaoBanner
    ? categoriasAdmin.filter((c) => String(c.id) !== String(id)
      && BANNER_DA_CATEGORIA_TEMA[c.slug] === botaoBanner).length
    : 0;
  const avisoBanner = botaoBanner
    ? `\n\n"${nome}" é uma categoria do banner da página inicial: ao excluir, o botão "${botaoBanner}" `
      + (outrasDoTema
        ? 'continua abrindo as outras categorias do tema, mas sem os produtos desta.'
        : 'passa a abrir um tema vazio, sem produtos.')
    : '';
  if (!confirm(
    `Excluir a categoria "${nome}"?\n\n`
    + (total
      ? `${total} ${total === 1 ? 'produto dela fica' : 'produtos dela ficam'} sem categoria (nenhum produto é excluído).`
      : 'Ela não tem produtos.')
    + avisoBanner)) return;
  await comBotaoCarregando(botao, 'Excluindo…', async () => {
    try {
      const params = new URLSearchParams();
      if (categoria && categoria.nome) params.set('esperado_nome', categoria.nome);
      // Contagem que a confirmação mostrou: se outro aparelho moveu
      // produtos para cá depois, o servidor recusa nomeando a
      // contagem atual — ninguém fica sem categoria sem pergunta.
      params.set('esperado_total', String(total));
      await api(`/api/admin/categorias/${id}`
        + (params.toString() ? `?${params.toString()}` : ''),
        { metodo: 'DELETE', token: tokenAdmin() });
    } catch (e) {
      if (e && e.status === 404) {
        // Já excluída em outro aparelho: avisa e recarrega, igual
        // ao produto — a categoria fantasma não fica na lista.
        toast(`A categoria "${nome}" já não existia (foi excluída em outro aparelho). A lista foi atualizada.`, false, 8000);
        await recarregarCategoriasTela().catch(() => {});
        return;
      }
      toast(e.message, false, 9000);
      if (e && e.dados && e.dados.codigo === 'categoria_alterada') {
        await carregarAdminCategorias().catch(() => {});
      }
      return;
    }
    toast('Categoria excluída.');
    await recarregarAposGravacaoAdmin(recarregarCategoriasTela,
      'Categoria excluída! Só a lista não atualizou agora — ela pode estar desatualizada; toque na aba Categorias de novo para conferir. Não precisa excluir de novo.');
  });
}

// Pedidos do lojista paginados no servidor (etapa 3): busca, filtro
// por status e "mostrar mais". O contador de pendentes vem do
// servidor enxergando todos os pedidos, não só a página aberta.
const LOTE_PEDIDOS_ADMIN = 30;
let paginaPedidosAdmin = 1;
let totalPedidosAdmin = 0;
// Idem Meus pedidos: o tem_mais do servidor manda no "Mostrar mais".
let temMaisPedidosAdmin = false;
let listaPedidosAdmin = [];
let seqPedidosAdmin = 0; // troca de busca/filtro invalida página em voo
let assinaturaPedidosAdmin = ''; // última lista desenhada (ver recarga)
let timerBuscaPedidosAdmin = null;
function filtrarAdminPedidos() {
  clearTimeout(timerBuscaPedidosAdmin);
  // Busca recusada (ex.: texto longo demais) ou rede falhando nunca
  // é silêncio com a lista velha na tela fingindo resultado: avisa
  // o motivo. O campo já limita em 200 (maxlength no HTML).
  timerBuscaPedidosAdmin = setTimeout(() => {
    carregarAdminPedidos(true).catch((e) => {
      toast(`Não consegui buscar os pedidos agora: ${e.message} `
        + 'A lista mostrada pode estar desatualizada.', false, 8000);
    });
  }, 300);
}
// Cursor da página seguinte no formato "marco:id" (o servidor aceita
// esse formato e também o legado só com o marco). Marco é o
// aviso_seq; pedido antigo sem aviso_seq usa o próprio id.
function cursorAntesDePedidos(lista) {
  let ultimo = null;
  for (const p of lista || []) {
    const marco = Number(p && (p.aviso_seq ?? p.id));
    const id = Number(p && p.id);
    if (!Number.isFinite(marco) || !Number.isFinite(id) || marco <= 0 || id <= 0) continue;
    if (!ultimo || marco < ultimo.marco
        || (marco === ultimo.marco && id < ultimo.id)) {
      ultimo = { marco, id };
    }
  }
  return ultimo ? `${ultimo.marco}:${ultimo.id}` : '';
}
// Assinatura do que está desenhado na lista: busca/filtro, total,
// "tem mais" e os pedidos com todos os campos. A recarga periódica
// compara a assinatura nova com esta e SÓ redesenha se algo mudou —
// redesenhar igual a cada 10s perdia foco/seleção, engolia clique
// no meio e segurava o apito atrás da recarga.
function assinaturaListaPedidosAdmin(lista, total, temMais) {
  return JSON.stringify([
    document.getElementById('busca-pedidos-admin')?.value.trim() || '',
    document.getElementById('status-pedidos-admin')?.value || '',
    total, !!temMais, lista,
    // O relógio também muda o desenho: previsão que vence com a
    // aba aberta ganha o destaque de atraso no ciclo seguinte,
    // mesmo sem nenhum campo do pedido mudar.
    (lista || []).map((p) =>
      previsaoGravadaVencidaCliente(previsaoExibivelPedido(p)) ? 1 : 0),
  ]);
}
// Uma página da lista, sem tocar na tela: página seguinte pelo
// cursor "marco:id" do último pedido da lista-base (o menor marco;
// no empate, o menor id), não pelo deslocamento — andamento mudado
// em outro aparelho não pula pedido, e dois pedidos com o mesmo
// marco não se escondem um atrás do outro na virada.
async function buscarPaginaPedidosAdmin(pagina, listaBase) {
  const params = new URLSearchParams({
    pagina: String(pagina), por_pagina: String(LOTE_PEDIDOS_ADMIN),
  });
  if (pagina > 1 && listaBase.length) {
    const cursor = cursorAntesDePedidos(listaBase);
    if (cursor) params.set('antes_de', cursor);
  }
  const busca = document.getElementById('busca-pedidos-admin')?.value.trim();
  const status = document.getElementById('status-pedidos-admin')?.value;
  if (busca) params.set('busca', busca);
  if (status) params.set('status', status);
  return api('/api/admin/pedidos?' + params.toString(), { token: tokenAdmin() });
}
function atualizarContadorPedidosAdmin(pendentesTotal) {
  const contador = document.getElementById('contador-tab-pedidos');
  if (contador) {
    contador.textContent = pendentesTotal ? `(${pendentesTotal} pendentes)` : '';
  }
}
async function carregarAdminPedidos(reiniciar = false, botao = null, paginaAlvo = null) {
  // Reiniciar NÃO apaga a lista/página atuais antes da resposta:
  // se a rede falhar, a tela velha continua clicável e o estado
  // interno precisa continuar combinando com ela (apagar antes
  // deixava botão de andamento sem o pedido na memória — sem
  // nome/telefone para a oferta de WhatsApp). Só troca tudo com
  // resposta válida na mão; o seq novo já invalida voo antigo.
  if (reiniciar) seqPedidosAdmin++;
  const seq = seqPedidosAdmin;
  const token = tokenAdmin();
  const restaurar = botao ? botaoCarregando(botao, 'Carregando…') : null;
  try {
    const r = await buscarPaginaPedidosAdmin(
      reiniciar ? 1 : (paginaAlvo || paginaPedidosAdmin),
      reiniciar ? [] : listaPedidosAdmin);
    // Filtro trocou (ou saiu da conta) no meio: página velha fora.
    // Devolve false para quem chamou não tratar como lista vista.
    if (seq !== seqPedidosAdmin || tokenAdmin() !== token) return false;
    if (!r || !Array.isArray(r.pedidos)) {
      throw new Error('resposta inválida do servidor');
    }
    if (reiniciar) paginaPedidosAdmin = 1;
    else if (paginaAlvo) paginaPedidosAdmin = paginaAlvo;
    const base = reiniciar ? [] : listaPedidosAdmin;
    const novos = r.pedidos.filter((p) => !base.some((x) => x.id === p.id));
    listaPedidosAdmin = base.concat(novos);
    totalPedidosAdmin = r.total ?? listaPedidosAdmin.length;
    temMaisPedidosAdmin = typeof r.tem_mais === 'boolean'
      ? r.tem_mais && novos.length > 0
      : novos.length > 0 && listaPedidosAdmin.length < totalPedidosAdmin;
    atualizarContadorPedidosAdmin(r.pendentes_total);
    renderAdminPedidos();
    return true;
  } finally {
    if (restaurar) restaurar();
  }
}
let mostrandoMaisPedidosAdmin = false;
async function mostrarMaisAdminPedidos(botao) {
  if (!temMaisPedidosAdmin || mostrandoMaisPedidosAdmin) return;
  mostrandoMaisPedidosAdmin = true;
  // Desabilitar o botão focado larga o foco no corpo: guarda se o
  // teclado estava nele para devolver ao novo "Mostrar mais".
  const tinhaFoco = !!botao && document.activeElement === botao;
  try {
    // Página só avança com a resposta aceita: se o ciclo de ~1min
    // ou uma busca nova descartar esta página, o clique não faz a
    // lista crescer sozinha no ciclo seguinte.
    const desenhou = await carregarAdminPedidos(
      false, botao, paginaPedidosAdmin + 1);
    if (desenhou === false) {
      toast('A lista mudou enquanto carregava. Toque em "Mostrar mais pedidos" de novo.');
    }
  } catch (e) {
    toast('Não consegui carregar mais pedidos agora. Tente de novo.');
  } finally {
    mostrandoMaisPedidosAdmin = false;
    // Sem roubar foco de quem já foi para outro lugar na espera.
    if (tinhaFoco && (!document.activeElement
        || document.activeElement === document.body)) {
      const alvo = document.querySelector('#lista-pedidos-admin .btn-ver-mais')
        || document.querySelector(
          '#lista-pedidos-admin .btn-status-pedido:not([disabled])')
        || document.getElementById('busca-pedidos-admin');
      if (alvo) alvo.focus({ preventScroll: true });
    }
  }
}
// Linha da previsão no cartão do pedido: vencida (janela encerrada,
// data passada, período de hoje já fechado) ganha destaque de
// atraso nomeando o que era — "previsão vencida — era entre X e Y
// de dd/mm/aaaa" — em vez da frase de sempre, que parecia promessa
// ainda valendo. Entregue/cancelado não mostra previsão (como antes).
function linhaPrevisaoPedidoAdmin(p) {
  const texto = previsaoExibivelPedido(p);
  if (!texto) return '';
  const rotulo = p.tipo_entrega === 'retirada'
    ? 'Previsão de retirada' : 'Previsão de entrega';
  if (!previsaoGravadaVencidaCliente(texto)) {
    return `<br><small>${rotulo}: ${esc(texto)}</small>`;
  }
  const data = (/(\d{2}\/\d{2}\/\d{4})/.exec(texto) || [])[1] || '';
  const janela = (/entre \d{1,2}h(?:\d{2})? e \d{1,2}h(?:\d{2})?(?: do dia seguinte)?/
    .exec(texto) || [])[0];
  const aPartir = (/a partir das \d{1,2}h(?:\d{2})?/.exec(texto) || [])[0];
  const periodo = (/(?:das |\()(\d{1,2}h(?:\d{2})? às \d{1,2}h(?:\d{2})?)/
    .exec(texto) || [])[1];
  const era = janela || aPartir || (periodo ? `das ${periodo}` : '');
  const quando = era
    ? `era ${era}${data ? ` de ${data}` : ''}` : `era ${texto}`;
  return `<br><small class="previsao-vencida">⚠ ${rotulo} vencida — ${esc(quando)}</small>`;
}
function renderAdminPedidos() {
  const pedidos = listaPedidosAdmin;
  const contador = document.getElementById('contador-pedidos-admin');
  if (contador) {
    contador.textContent = totalPedidosAdmin
      ? `${pedidos.length} de ${totalPedidosAdmin}` : '';
  }
  const filtrando = document.getElementById('busca-pedidos-admin')?.value.trim()
    || document.getElementById('status-pedidos-admin')?.value;
  document.getElementById('lista-pedidos-admin').innerHTML = pedidos.length === 0
    ? (filtrando
      ? '<p class="empty empty-compact">Nenhum pedido com essa busca ou status.<br><span class="small">Limpe a busca e o filtro para ver todos os pedidos.</span></p>'
      : '<p class="empty empty-compact">Nenhum pedido ainda.<br><span class="small">Quando um cliente finalizar uma compra, o pedido aparece aqui.</span></p>')
    : pedidos.map((p) => `
      <div class="item-lista">
        <div class="item-info">
          <strong>Pedido #${p.id}</strong> — <span class="status ${esc(p.status)}">${esc(rotuloStatusPedido(p.status))}</span><br>
          <small class="muted">${esc(fmtDataHora(p.criado_em))} · ${esc(p.cliente_nome)} · ${esc(formatarTelefone(p.telefone))} · ${esc(p.pagamento)}${p.troco_para != null ? ` · ${esc(textoTrocoPedido(p))}` : ''}</small><br>
          <small>${p.tipo_entrega === 'retirada' ? 'Retirada na loja' : `Entrega: ${esc(p.endereco)}, ${esc(p.numero)} - ${esc(p.bairro)}, ${esc(p.cidade)}${p.cep ? ` - CEP ${esc(formatarCepCliente(p.cep))}` : ''}`}</small>
          ${p.tipo_entrega !== 'retirada' && p.complemento ? `<br><small>Complemento: ${esc(p.complemento)}</small>` : ''}
          ${p.tipo_entrega !== 'retirada' && (p.ponto_referencia || p.referencia) ? `<br><small>Ponto de referência: ${esc(p.ponto_referencia || p.referencia)}</small>` : ''}
          ${linhaPrevisaoPedidoAdmin(p)}
          ${p.observacoes ? `<br><small>Observações: ${esc(p.observacoes)}</small>` : ''}
          <ul class="pedido-itens">${p.itens.map((i) => `<li>${i.quantidade}x ${esc(nomeItemPedido(i))} — ${fmt(i.preco * i.quantidade)}</li>`).join('')}</ul>
          <small>${p.tipo_entrega === 'retirada' ? 'Retirada na loja: Grátis' : `Taxa de entrega: ${p.taxa_entrega === 0 ? 'Grátis' : fmt(p.taxa_entrega)}`}</small>
        </div>
        <div class="acoes pedido-acoes">
          ${botoesStatusPedido(p)}
          ${telefoneCanonicoCliente(p.telefone).length >= 8
            ? `<a class="btn-small btn-whats-cliente" data-foco-admin="whats-pedido-${p.id}" href="https://wa.me/${telefoneCanonicoCliente(p.telefone)}" target="_blank" rel="noopener">WhatsApp do cliente</a>`
            : ''}
          <strong class="pedido-total">${fmt(p.total)}</strong>
        </div>
      </div>`).join('')
      + (temMaisPedidosAdmin
        ? `<div class="mostrar-mais"><p class="muted small">Mostrando ${pedidos.length} de ${totalPedidosAdmin} pedidos</p>
           <button type="button" class="btn-ver-mais" data-foco-admin="mostrar-mais-pedidos" onclick="mostrarMaisAdminPedidos(this)">Mostrar mais pedidos</button></div>`
        : '');
  assinaturaPedidosAdmin = assinaturaListaPedidosAdmin(
    listaPedidosAdmin, totalPedidosAdmin, temMaisPedidosAdmin);
}
// Foco, rolagem e seleção de texto dentro da lista, para a recarga
// que MUDA algo não jogar o lojista para o topo nem perder o lugar
// (a que não muda nada nem redesenha, então nem precisa disto).
function capturarEstadoListaPedidos() {
  const lista = document.getElementById('lista-pedidos-admin');
  const foco = document.activeElement;
  const estado = {
    rolagem: window.scrollY,
    focoPedido: foco && lista && lista.contains(foco) && foco.dataset
      ? foco.dataset.pedidoId : null,
    focoStatus: foco && lista && lista.contains(foco) && foco.dataset
      ? foco.dataset.novoStatus : null,
    focoMostrarMais: !!(foco && lista && lista.contains(foco)
      && foco.classList && foco.classList.contains('btn-ver-mais')),
    focoWhats: foco && lista && lista.contains(foco) && foco.dataset
      && foco.dataset.focoAdmin
      && foco.dataset.focoAdmin.startsWith('whats-pedido-')
      ? foco.dataset.focoAdmin : null,
    selecao: null,
  };
  try {
    const selecao = window.getSelection && window.getSelection();
    if (lista && selecao && selecao.rangeCount && !selecao.isCollapsed
        && lista.contains(selecao.anchorNode)
        && lista.contains(selecao.focusNode)) {
      const deslocamento = (no, posicao) => {
        const trecho = document.createRange();
        trecho.selectNodeContents(lista);
        trecho.setEnd(no, posicao);
        return trecho.toString().length;
      };
      const a = deslocamento(selecao.anchorNode, selecao.anchorOffset);
      const b = deslocamento(selecao.focusNode, selecao.focusOffset);
      estado.selecao = { inicio: Math.min(a, b), fim: Math.max(a, b) };
    }
  } catch { /* seleção é conforto: sem ela, a lista segue */ }
  return estado;
}
function restaurarEstadoListaPedidos(estado) {
  if (!estado) return;
  window.scrollTo(0, estado.rolagem);
  if (estado.focoPedido && estado.focoStatus) {
    // O botão focado pode ter virado o andamento atual (desabilitado)
    // no redesenho: focar desabilitado larga o teclado no corpo.
    // Vai para o próximo habilitado do mesmo cartão (ou o anterior).
    const botoes = [...document.querySelectorAll(
      `.btn-status-pedido[data-pedido-id="${estado.focoPedido}"]`)];
    const indice = botoes.findIndex(
      (b) => b.dataset.novoStatus === estado.focoStatus);
    const alvo = botoes.slice(Math.max(0, indice)).find((b) => !b.disabled)
      || [...botoes].reverse().find((b) => !b.disabled)
      || document.querySelector('#lista-pedidos-admin .btn-ver-mais');
    if (alvo) alvo.focus({ preventScroll: true });
  } else if (estado.focoMostrarMais) {
    document.querySelector('#lista-pedidos-admin .btn-ver-mais')
      ?.focus({ preventScroll: true });
  } else if (estado.focoWhats) {
    document.querySelector(
      `#lista-pedidos-admin [data-foco-admin="${estado.focoWhats}"]`)
      ?.focus({ preventScroll: true });
  }
  if (estado.selecao) {
    try {
      const lista = document.getElementById('lista-pedidos-admin');
      const nos = [];
      const andar = (no) => {
        if (no.nodeType === 3) nos.push(no);
        else for (const filho of no.childNodes) andar(filho);
      };
      if (lista) andar(lista);
      const posicao = (deslocamento) => {
        let restante = deslocamento;
        for (const no of nos) {
          if (restante <= no.textContent.length) return [no, restante];
          restante -= no.textContent.length;
        }
        const ultimo = nos[nos.length - 1];
        return ultimo ? [ultimo, ultimo.textContent.length] : null;
      };
      const inicio = posicao(estado.selecao.inicio);
      const fim = posicao(estado.selecao.fim);
      if (inicio && fim) {
        const trecho = document.createRange();
        trecho.setStart(inicio[0], inicio[1]);
        trecho.setEnd(fim[0], fim[1]);
        const selecao = window.getSelection();
        selecao.removeAllRanges();
        selecao.addRange(trecho);
      }
    } catch { /* idem: seleção não pode quebrar a recarga */ }
  }
  window.scrollTo(0, estado.rolagem);
}
// Depois de mudar um status, recarrega desde a primeira página até
// onde o lojista já tinha aberto, sem perder o lugar na lista.
async function recarregarAdminPedidosAbertos() {
  // "Mostrar mais" em voo manda: o ciclo espera o próximo (a
  // página nova entra e o ciclo seguinte confere tudo junto),
  // em vez de descartar o clique do lojista.
  if (mostrandoMaisPedidosAdmin) return false;
  const paginasAbertas = Math.max(1, paginaPedidosAdmin);
  const seq = ++seqPedidosAdmin;
  const token = tokenAdmin();
  // Busca as páginas abertas para uma lista temporária, sem tocar
  // na tela: redesenhar página a página a cada 10s era o que
  // perdia foco/seleção e engolia clique mesmo sem nada mudar.
  let novaLista = [];
  let novoTotal = totalPedidosAdmin;
  let novoTemMais = false;
  let pendentesTotal = null;
  let paginasBuscadas = 0;
  for (let pagina = 1; pagina <= paginasAbertas; pagina++) {
    const r = await buscarPaginaPedidosAdmin(pagina, novaLista);
    // Busca/filtro novo (ou Sair) manda na tela: recarga velha fora.
    if (seq !== seqPedidosAdmin || tokenAdmin() !== token) return false;
    const novos = (r.pedidos || [])
      .filter((p) => !novaLista.some((x) => x.id === p.id));
    novaLista = novaLista.concat(novos);
    novoTotal = r.total ?? novaLista.length;
    novoTemMais = typeof r.tem_mais === 'boolean'
      ? r.tem_mais && novos.length > 0
      : novos.length > 0 && novaLista.length < novoTotal;
    pendentesTotal = r.pendentes_total;
    paginasBuscadas = pagina;
    if (!novoTemMais) break;
  }
  atualizarContadorPedidosAdmin(pendentesTotal);
  const novaAssinatura = assinaturaListaPedidosAdmin(
    novaLista, novoTotal, novoTemMais);
  if (novaAssinatura === assinaturaPedidosAdmin) {
    // Lista igual, mas a oferta de WhatsApp envelhece com o relógio
    // (fechamento da loja): confere/regenera o link mesmo assim.
    conferirOfertasWhatsStatus();
    return true; // nada mudou: foco, seleção e rolagem intactos
  }
  const estadoTela = capturarEstadoListaPedidos();
  listaPedidosAdmin = novaLista;
  totalPedidosAdmin = novoTotal;
  temMaisPedidosAdmin = novoTemMais;
  paginaPedidosAdmin = paginasBuscadas;
  renderAdminPedidos();
  restaurarEstadoListaPedidos(estadoTela);
  // Oferta de WhatsApp de andamento que já não vale (outro aparelho
  // mudou o status) sai da tela junto com a lista nova.
  conferirOfertasWhatsStatus();
  return true;
}

// Andamento do pedido em botõezinhos clicáveis, um embaixo do outro,
// cada status com sua cor: o atual fica preenchido e os outros é só
// clicar, sem abrir lista suspensa. As transições espelham as do
// servidor (transicoesPedido): o que não vale na sequência aparece
// apagado e não clica — entregue não cancela nem volta, cancelado só
// reabre para pendente, e voltar é só uma etapa para corrigir clique.
// "A caminho" (saiu com o motoboy) fica entre pronto e entregue e só
// aparece em pedido de entrega: retirada vai de pronto para entregue.
const STATUS_PEDIDO = ['pendente', 'confirmado', 'preparando', 'pronto', 'a_caminho', 'entregue', 'cancelado'];
const TRANSICOES_PEDIDO_ENTREGA = {
  pendente: ['pendente', 'confirmado', 'preparando', 'pronto', 'a_caminho', 'entregue', 'cancelado'],
  confirmado: ['confirmado', 'pendente', 'preparando', 'pronto', 'a_caminho', 'entregue', 'cancelado'],
  preparando: ['preparando', 'confirmado', 'pronto', 'a_caminho', 'entregue', 'cancelado'],
  pronto: ['pronto', 'preparando', 'a_caminho', 'entregue', 'cancelado'],
  a_caminho: ['a_caminho', 'pronto', 'entregue', 'cancelado'],
  entregue: ['entregue'],
  cancelado: ['cancelado', 'pendente'],
};
const TRANSICOES_PEDIDO_RETIRADA = {
  pendente: ['pendente', 'confirmado', 'preparando', 'pronto', 'entregue', 'cancelado'],
  confirmado: ['confirmado', 'pendente', 'preparando', 'pronto', 'entregue', 'cancelado'],
  preparando: ['preparando', 'confirmado', 'pronto', 'entregue', 'cancelado'],
  pronto: ['pronto', 'preparando', 'entregue', 'cancelado'],
  a_caminho: ['a_caminho', 'pronto', 'entregue', 'cancelado'],
  entregue: ['entregue'],
  cancelado: ['cancelado', 'pendente'],
};
function transicoesPedido(status, tipoEntrega) {
  const mapa = tipoEntrega === 'retirada'
    ? TRANSICOES_PEDIDO_RETIRADA : TRANSICOES_PEDIDO_ENTREGA;
  return mapa[status] || [];
}
function rotuloStatusPedido(status) {
  if (status === 'a_caminho') return 'A caminho';
  return status ? status.charAt(0).toUpperCase() + status.slice(1) : '';
}
function botoesStatusPedido(pedido) {
  const permitidos = transicoesPedido(pedido.status, pedido.tipo_entrega);
  // Retirada não tem motoboy: o botão A caminho nem aparece (só se um
  // dado antigo tiver deixado o pedido nesse status, para poder sair).
  const statusVisiveis = STATUS_PEDIDO.filter((st) =>
    st !== 'a_caminho' || pedido.tipo_entrega !== 'retirada'
    || pedido.status === 'a_caminho');
  const botoes = statusVisiveis.map((st) => {
    const atual = st === pedido.status;
    const permitido = permitidos.includes(st);
    const titulo = atual
      ? `Pedido ${pedido.id} está ${rotuloStatusPedido(st).toLowerCase()}`
      : permitido
        ? `Mudar o pedido ${pedido.id} para ${rotuloStatusPedido(st).toLowerCase()}`
        : pedido.status === 'entregue'
          ? 'Pedido entregue não pode ser cancelado nem voltar de etapa'
          : `Não dá para mudar um pedido ${rotuloStatusPedido(pedido.status).toLowerCase()} direto para ${rotuloStatusPedido(st).toLowerCase()}`;
    return `<button type="button" class="btn-status-pedido ${st}${atual ? ' atual' : ''}"
      data-foco-admin="status-pedido-${pedido.id}-${st}"
      data-pedido-id="${pedido.id}"
      data-status-atual="${esc(pedido.status)}" data-novo-status="${st}"
      data-tipo-entrega="${esc(pedido.tipo_entrega || 'entrega')}"
      ${atual ? 'aria-current="true"' : ''}
      ${permitido && !atual ? '' : 'disabled'} title="${esc(titulo)}"
      onclick="mudarStatusPedido(${pedido.id}, '${st}', this)">${atual ? '✓ ' : ''}${rotuloStatusPedido(st)}</button>`;
  }).join('');
  return `<div class="status-pedido" role="group" aria-label="Andamento do pedido ${pedido.id}">
    <span class="status-pedido-rotulo">Andamento</span>${botoes}</div>`;
}


// Mensagem prontinha de WhatsApp para avisar o cliente do andamento:
// o lojista só confere e aperta enviar — nada sai automático e não
// precisa de API paga. "Pronto" é pronto para retirada ou pronto para
// sair; quem avisa que saiu com o motoboy é o "A caminho". Reabrir
// para pendente não oferece.
// Previsão gravada já vencida? Data passada, janela "entre X e Y"
// já encerrada, "a partir das X" de hoje já passado ou período de
// hoje já fechado. Mensagem de andamento não cita previsão vencida
// (prometia entrega/retirada num dia/hora que já passou): vencida,
// vale a previsão calculada na hora do envio.
function previsaoGravadaVencidaCliente(texto, agora = new Date()) {
  const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(String(texto || ''));
  if (!m) return false;
  const sp = partesSaoPauloCliente(agora);
  const diasDiff = Math.round(
    (Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1]))
      - Date.UTC(sp.ano, sp.mes - 1, sp.dia)) / 86400000);
  const janela = /entre (\d{1,2})h(\d{2})? e (\d{1,2})h(\d{2})?( do dia seguinte)?/
    .exec(texto);
  if (janela) {
    const inicio = Number(janela[1]) * 60 + Number(janela[2] || 0);
    let fim = Number(janela[3]) * 60 + Number(janela[4] || 0);
    if (janela[5] || fim <= inicio) fim += 1440;
    return sp.minutos > diasDiff * 1440 + fim;
  }
  if (diasDiff < 0) return true;
  if (diasDiff > 0) return false;
  const aPartir = /a partir das (\d{1,2})h(\d{2})?/.exec(texto);
  if (aPartir) {
    return sp.minutos > Number(aPartir[1]) * 60 + Number(aPartir[2] || 0);
  }
  const periodo = /(?:das |\()(\d{1,2})h(\d{2})? às (\d{1,2})h(\d{2})?/
    .exec(texto);
  if (periodo) {
    return sp.minutos > Number(periodo[3]) * 60 + Number(periodo[4] || 0);
  }
  return false;
}
function mensagemWhatsAppStatus(pedido, status, agora = new Date()) {
  const nome = textoWhatsAppSeguroCliente(
    String((pedido && pedido.cliente_nome) || '').trim().split(/\s+/)[0] || '');
  const ola = nome ? `Olá, ${nome}!` : 'Olá!';
  const id = pedido && pedido.id;
  const tipo = pedido && pedido.tipo_entrega === 'retirada'
    ? 'retirada' : 'entrega';
  // Fora do horário (loja fechada, pausa, previsão para outro dia)
  // a mensagem não promete "já já": inclui a previsão gravada do
  // pedido (ou a calculada agora) em vez de fazer o cliente esperar
  // entrega/retirada hoje, domingo inclusive.
  let dentroHorario = true;
  let previsaoTexto = '';
  try {
    const previsao = previsaoRecebimentoCliente(tipo, horariosDaConfig(),
      agora, datasFechadasDaConfig(), horariosEspeciaisDaConfig(),
      pausasDaConfig());
    dentroHorario = !!previsao.dentro_horario;
    let gravada = '';
    try { gravada = previsaoExibivelPedido(pedido); } catch (e) { /* usa a calculada */ }
    // Gravada vencida (ou anterior ao próximo dia calculável, ex.:
    // pausa/feriado entrou depois do pedido) não é citada: vale a
    // calculada agora. Gravada futura alcançável continua valendo.
    const dataGravada = /(\d{2})\/(\d{2})\/(\d{4})/.exec(gravada);
    const isoGravada = dataGravada
      ? `${dataGravada[3]}-${dataGravada[2]}-${dataGravada[1]}` : '';
    const gravadaInalcancavel = !!isoGravada && !!previsao.data
      && isoGravada < previsao.data;
    previsaoTexto = (gravada && !gravadaInalcancavel
      && !previsaoGravadaVencidaCliente(gravada, agora))
      ? gravada : (previsao.texto || '');
  } catch (e) { /* sem previsão calculável: texto neutro abaixo */ }
  const frasePrevisao = !dentroHorario && previsaoTexto
    ? ` Previsão de ${tipo}: ${previsaoTexto}.` : '';
  const textos = {
    confirmado: dentroHorario
      ? `${ola} Aqui é da S/A Armazém Pet 🐾 Seu pedido #${id} foi confirmado ✅ Já já começamos a preparar.`
      : `${ola} Aqui é da S/A Armazém Pet 🐾 Seu pedido #${id} foi confirmado ✅${frasePrevisao || ' Assim que a loja abrir, começamos a preparar.'}`,
    preparando: `${ola} Aqui é da S/A Armazém Pet 🐾 Seu pedido #${id} está sendo preparado.${frasePrevisao}`,
    pronto: tipo === 'retirada'
      ? `${ola} Aqui é da S/A Armazém Pet 🐾 Seu pedido #${id} está pronto para retirada na loja!`
        + (dentroHorario ? '' : frasePrevisao
          || ' Confira o horário de retirada da loja antes de vir.')
        + (enderecoLojaCliente()
          ? ` Endereço da loja: ${enderecoLojaCliente()}.` : '')
      : dentroHorario
        ? `${ola} Aqui é da S/A Armazém Pet 🐾 Seu pedido #${id} está pronto e já já sai para entrega.`
        : `${ola} Aqui é da S/A Armazém Pet 🐾 Seu pedido #${id} está pronto e sai para entrega na previsão abaixo.${frasePrevisao || ' Assim que a loja abrir para entrega, ele sai.'}`,
    a_caminho: `${ola} Aqui é da S/A Armazém Pet 🐾 Seu pedido #${id} saiu para entrega e está a caminho 🛵`,
    entregue: `${ola} Aqui é da S/A Armazém Pet 🐾 Seu pedido #${id} foi entregue. Obrigado pela preferência!`,
    cancelado: `${ola} Aqui é da S/A Armazém Pet. Seu pedido #${id} foi cancelado. Qualquer dúvida, é só chamar por aqui.`,
  };
  return textos[status] || '';
}
function linkWhatsAppStatus(pedido, status) {
  const mensagem = mensagemWhatsAppStatus(pedido, status);
  // Canônico sem corromper estrangeiro (55 só no antigo brasileiro).
  const digitos = telefoneCanonicoCliente(pedido && pedido.telefone);
  if (!mensagem || digitos.length < 8) return ''; // estrangeiro pode ter 11 dígitos no total
  return `https://wa.me/${digitos}?text=${encodeURIComponent(mensagem)}`;
}
// Ofertas de WhatsApp de andamento EMPILHAM: mudar o andamento de
// dois pedidos seguidos não apaga a oferta anterior sem o lojista ver.
// Mas oferta não vale para sempre: expira em 30 minutos, sai da tela
// se o pedido mudar de andamento (aqui ou em outro aparelho) e, ao
// tocar, confere o status atual no servidor antes de abrir — avisar
// "saiu para entrega" de pedido já entregue/cancelado confunde o
// cliente. Só fecha depois que a janela abriu de verdade; janela
// bloqueada avisa e mantém a oferta.
const VALIDADE_OFERTA_WHATS_MS = 30 * 60 * 1000;
let ofertasWhatsStatus = [];
let timerExpirarOfertasWhats = null;
function agendarExpiracaoOfertasWhats() {
  clearTimeout(timerExpirarOfertasWhats);
  timerExpirarOfertasWhats = null;
  if (!ofertasWhatsStatus.length) return;
  const proxima = Math.min(...ofertasWhatsStatus.map((o) => o.expiraEm || 0));
  timerExpirarOfertasWhats = setTimeout(
    () => conferirOfertasWhatsStatus(),
    Math.max(1000, proxima - Date.now()));
}
// Tira da pilha oferta expirada ou cujo pedido já está em outro
// andamento na lista carregada. Devolve quantas saíram.
function conferirOfertasWhatsStatus() {
  const agora = Date.now();
  const antes = ofertasWhatsStatus.length;
  let linkMudou = false;
  ofertasWhatsStatus = ofertasWhatsStatus.filter((oferta) => {
    if (oferta.expiraEm && oferta.expiraEm <= agora) return false;
    const atual = listaPedidosAdmin.find((p) => p.id === oferta.pedidoId);
    if (atual && atual.status !== oferta.status) return false;
    // Link da oferta acompanha a hora: abrir em nova aba pelo
    // navegador (Ctrl+clique) usa o href, sem passar pela
    // regeneração do clique normal — href velho mandaria "já já"
    // depois do fechamento igual.
    if (atual && !oferta.abrindo) {
      const linkNovo = linkWhatsAppStatus(atual, oferta.status);
      if (linkNovo && linkNovo !== oferta.link) {
        oferta.link = linkNovo;
        linkMudou = true;
      }
    }
    return true;
  });
  if (ofertasWhatsStatus.length !== antes || linkMudou) {
    renderOfertasWhatsStatus();
  }
  // Reagenda SEMPRE: quando a 1ª oferta expira e sai, a 2ª ainda
  // precisa do timer dela — sem reagendar, ela ficava na tela
  // vencida até alguma outra coisa conferir.
  agendarExpiracaoOfertasWhats();
  return antes - ofertasWhatsStatus.length;
}
function invalidarOfertaWhatsStatus(pedidoId) {
  const antes = ofertasWhatsStatus.length;
  ofertasWhatsStatus = ofertasWhatsStatus.filter((o) => o.pedidoId !== pedidoId);
  if (ofertasWhatsStatus.length !== antes) renderOfertasWhatsStatus();
}
// Pedido direto pelo número, sem depender da lista aberta: com o
// filtro Pendente (ou busca) na tela, o pedido que acabou de mudar
// de andamento SAI da lista — conferir só na lista dizia "continua
// como estava" e não oferecia o WhatsApp de mudança já gravada.
async function buscarPedidoAdminDireto(pedidoId) {
  const r = await api(
    `/api/admin/pedidos?busca=${encodeURIComponent(`pedido ${pedidoId}`)}&pagina=1&por_pagina=1`,
    { token: tokenAdmin() });
  return (r.pedidos || []).find((p) => p.id === pedidoId) || null;
}
// Toque na oferta: abre a janela já no clique (para o navegador não
// bloquear), confere o status atual no servidor e só então manda a
// janela para o WhatsApp e fecha a oferta. Se não vale mais, fecha
// a janela em branco, tira a oferta e avisa; se a janela foi
// bloqueada ou a conferência falhou, avisa e MANTÉM a oferta.
async function abrirOfertaWhatsStatus(pedidoId, evento) {
  if (evento && (evento.metaKey || evento.ctrlKey || evento.shiftKey
      || evento.altKey || evento.button === 1)) {
    return true; // abrir em nova aba do jeito do navegador
  }
  if (evento) evento.preventDefault();
  const oferta = ofertasWhatsStatus.find((o) => o.pedidoId === pedidoId);
  if (!oferta) return false;
  // Duplo clique não abre dois WhatsApp: a primeira abertura trava
  // a oferta até conferir e mandar a janela.
  if (oferta.abrindo) return false;
  oferta.abrindo = true;
  if (oferta.expiraEm && oferta.expiraEm <= Date.now()) {
    invalidarOfertaWhatsStatus(pedidoId);
    toast(`O aviso do pedido #${pedidoId} expirou e não foi aberto. Confira o andamento atual na lista antes de avisar o cliente.`, false, 9000);
    return false;
  }
  const conhecido = listaPedidosAdmin.find((p) => p.id === pedidoId);
  if (conhecido && conhecido.status !== oferta.status) {
    invalidarOfertaWhatsStatus(pedidoId);
    toast(`O aviso do pedido #${pedidoId} não vale mais: ele agora está ${rotuloStatusPedido(conhecido.status).toLowerCase()}. Nada foi aberto.`, false, 9000);
    oferta.abrindo = false;
    return false;
  }
  const janela = window.open('', '_blank');
  if (!janela) {
    oferta.abrindo = false;
    toast('O navegador bloqueou a janela do WhatsApp. Libere pop-ups para este site e toque no aviso de novo — ele continua aqui.', false, 9000);
    return false;
  }
  try { janela.opener = null; } catch { /* segue sem */ }
  let atual = null;
  try {
    atual = await buscarPedidoAdminDireto(pedidoId);
  } catch (e) {
    try { janela.close(); } catch { /* já fechou */ }
    oferta.abrindo = false;
    toast(`Não consegui conferir o andamento atual do pedido #${pedidoId}, então não abri o WhatsApp. O aviso continua aqui; tente de novo.`, false, 9000);
    return false;
  }
  if (!atual || atual.status !== oferta.status) {
    try { janela.close(); } catch { /* já fechou */ }
    invalidarOfertaWhatsStatus(pedidoId);
    toast(atual
      ? `O aviso do pedido #${pedidoId} não vale mais: ele agora está ${rotuloStatusPedido(atual.status).toLowerCase()}. Nada foi aberto.`
      : `O pedido #${pedidoId} não foi encontrado para conferir o aviso. Nada foi aberto.`,
    false, 9000);
    return false;
  }
  // Mensagem REGENERADA no clique, com o pedido atual e a hora de
  // agora: oferta aberta dentro do horário ("já já sai") e clicada
  // depois do fechamento (vale até 30 min) não pode mandar o texto
  // velho — fora do horário ela cita a previsão, sem "já já".
  const linkNovo = linkWhatsAppStatus(atual, oferta.status);
  if (!linkNovo) {
    try { janela.close(); } catch { /* já fechou */ }
    oferta.abrindo = false;
    toast(`Não consegui montar o aviso do pedido #${pedidoId} agora (telefone do cliente inválido?). Nada foi aberto e o aviso continua aqui.`, false, 9000);
    return false;
  }
  oferta.link = linkNovo;
  janela.location.href = linkNovo;
  fecharAvisoWhatsStatus(pedidoId);
  return false;
}
function renderOfertasWhatsStatus() {
  const caixa = document.getElementById('aviso-whats-status');
  if (!caixa) return;
  // Fechar/expirar uma oferta redesenha a pilha: o foco do teclado
  // que estava em OUTRA oferta volta para ela (ou para a seguinte),
  // nunca cai no corpo da página.
  const ativo = document.activeElement;
  const focoOferta = ativo && caixa.contains(ativo) && ativo.dataset
    ? ativo.dataset.focoOferta : null;
  caixa.hidden = ofertasWhatsStatus.length === 0;
  // Pilha com teto: no máximo 3 ofertas na tela (as mais recentes);
  // as anteriores continuam guardadas e voltam ao fechar uma.
  const visiveis = ofertasWhatsStatus.slice(-3);
  const escondidas = ofertasWhatsStatus.length - visiveis.length;
  caixa.innerHTML = (escondidas > 0
    ? `<div class="aviso-pedido aviso-whats-status" role="status"><span class="aviso-pedido-texto"><small>+${escondidas} aviso(s) de WhatsApp aguardando abaixo</small></span></div>`
    : '') + visiveis.map((oferta) => `
    <div class="aviso-pedido aviso-whats-status" role="alert">
      <a class="aviso-pedido-corpo" data-foco-oferta="abrir-${oferta.pedidoId}" href="${esc(oferta.link)}" target="_blank" rel="noopener"
         onclick="return abrirOfertaWhatsStatus(${oferta.pedidoId}, event)">
        <span class="aviso-pedido-texto">
          <strong>Avisar o cliente?</strong>
          <small>${esc(oferta.detalhe)}</small>
          <small class="aviso-pedido-acao">Toque para abrir o WhatsApp com a mensagem pronta</small>
        </span>
      </a>
      <button type="button" class="aviso-pedido-fechar" data-foco-oferta="fechar-${oferta.pedidoId}" onclick="fecharAvisoWhatsStatus(${oferta.pedidoId})" aria-label="Não avisar agora">✕</button>
    </div>`).join('');
  if (focoOferta && (!document.activeElement
      || document.activeElement === document.body)) {
    const alvo = caixa.querySelector(`[data-foco-oferta="${focoOferta}"]`)
      || caixa.querySelector('[data-foco-oferta^="abrir-"]')
      || document.getElementById('busca-pedidos-admin');
    if (alvo) alvo.focus({ preventScroll: true });
  }
}
function oferecerWhatsAppStatus(pedido, status) {
  const link = linkWhatsAppStatus(pedido, status);
  if (!link) return false;
  ofertasWhatsStatus = ofertasWhatsStatus.filter((o) => o.pedidoId !== pedido.id);
  ofertasWhatsStatus.push({
    pedidoId: pedido.id,
    status,
    link,
    detalhe: `Pedido #${pedido.id} · ${pedido.cliente_nome} · agora está ${rotuloStatusPedido(status).toLowerCase()}`,
    expiraEm: Date.now() + VALIDADE_OFERTA_WHATS_MS,
  });
  renderOfertasWhatsStatus();
  agendarExpiracaoOfertasWhats();
  return true;
}
function fecharAvisoWhatsStatus(pedidoId) {
  ofertasWhatsStatus = pedidoId == null
    ? [] : ofertasWhatsStatus.filter((o) => o.pedidoId !== pedidoId);
  renderOfertasWhatsStatus();
  agendarExpiracaoOfertasWhats();
}

async function mudarStatusPedido(id, status, botao) {
  const anterior = botao?.dataset.statusAtual || '';
  if (!status || status === anterior) return;
  if (!transicoesPedido(anterior, botao?.dataset.tipoEntrega).includes(status)) {
    toast(anterior === 'entregue'
      ? 'Este pedido já foi entregue e não pode ser cancelado nem voltar de etapa.'
      : status === 'a_caminho' && botao?.dataset.tipoEntrega === 'retirada'
        ? 'Pedido de retirada não passa por A caminho: de pronto ele vai direto para entregue.'
        : `Não dá para mudar um pedido ${rotuloStatusPedido(anterior).toLowerCase()} direto para ${rotuloStatusPedido(status).toLowerCase()}.`);
    return;
  }
  // Cancelar devolve o estoque: pede confirmação para um toque errado
  // no botão não cancelar o pedido do cliente sem querer.
  if (status === 'cancelado'
      && !confirm(`Cancelar o pedido #${id}? O estoque dos itens volta para a loja.`)) {
    return;
  }
  // Reabrir cancelado baixa o estoque de novo e apita como pedido
  // novo: confirma nomeando o pedido, para toque errado não
  // ressuscitar compra que a loja já tinha cancelado.
  if (anterior === 'cancelado' && status === 'pendente') {
    const nomeCliente = (listaPedidosAdmin.find((p) => p.id === id) || {}).cliente_nome;
    if (!confirm(`Reabrir o pedido #${id}${nomeCliente ? ` de ${nomeCliente}` : ''}? Ele volta para pendente, o estoque dos itens é baixado de novo e o aviso de pedido novo apita.`)) {
      return;
    }
  }
  // Entregue é irreversível (não cancela nem volta): confirma sempre,
  // ainda mais pulando etapas direto de pendente/confirmado.
  if (status === 'entregue') {
    const pulando = !['pronto', 'a_caminho'].includes(anterior);
    if (!confirm(`Marcar o pedido #${id} como ENTREGUE?${pulando ? ` Ele ainda está ${rotuloStatusPedido(anterior).toLowerCase()} e vai pular as etapas do meio.` : ''} Depois de entregue não dá para cancelar nem voltar de etapa.`)) {
      return;
    }
  }
  // Enquanto salva, nenhum botão do andamento aceita outro clique.
  const pedido = listaPedidosAdmin.find((p) => p.id === id) || { id };
  const grupo = botao.closest('.status-pedido');
  const botoes = grupo ? [...grupo.querySelectorAll('.btn-status-pedido')] : [botao];
  const estavamDesabilitados = botoes.map((b) => b.disabled);
  // Desabilitar o botão focado larga o foco no corpo (teclado):
  // guarda para devolver ao mesmo cartão quando terminar.
  const tinhaFoco = !!botao && document.activeElement === botao;
  botoes.forEach((b) => { b.disabled = true; });
  const restaurar = botaoCarregando(botao, 'Salvando…');
  try {
    // Salvar e recarregar são coisas separadas: se salvou e só a
    // recarga falhou, o aviso diz que SALVOU (sem convidar a clicar
    // de novo, o que daria conflito com o andamento já gravado).
    let salvou = false;
    let respostaPerdida = false;
    let pedidoAtual = pedido;
    try {
      // Manda o andamento que esta tela estava vendo: se outro
      // aparelho já mudou, o servidor recusa com conflito em vez de
      // ressuscitar pedido cancelado, e a lista recarrega abaixo.
      try {
        const resposta = await api(`/api/admin/pedidos/${id}`, {
          metodo: 'PATCH', corpo: { status, status_esperado: anterior }, token: tokenAdmin(),
        });
        // Pedido como gravou (previsão recalculada ao reabrir, por
        // exemplo): a oferta de WhatsApp usa ele, não a tela velha.
        if (resposta && resposta.id === id) pedidoAtual = resposta;
      } catch (e) {
        // Aviso que pede confirmação (reabrir cancelado de produto
        // inativo): nada foi gravado nem baixado; pergunta nomeando
        // o produto e só reenvia, com confirmar_aviso, se confirmar.
        if (!(e && e.dados && e.dados.aviso_confirmar && confirm(e.message))) throw e;
        const resposta = await api(`/api/admin/pedidos/${id}`, {
          metodo: 'PATCH',
          corpo: { status, status_esperado: anterior, confirmar_aviso: true },
          token: tokenAdmin(),
        });
        if (resposta && resposta.id === id) pedidoAtual = resposta;
      }
      salvou = true;
    } catch (e) {
      if (e && e.status) {
        toast(e.message);
        // Recarrega para os botões voltarem ao status que vale.
        await recarregarAdminPedidosAbertos().catch(() => {});
      } else {
        // Resposta perdida (rede caiu depois de o servidor gravar):
        // recarrega e confere — se o andamento atual já é o
        // desejado, trata como sucesso e oferece o WhatsApp, em
        // vez de erro seco sem oferta.
        let conferiu = false;
        try {
          conferiu = await recarregarAdminPedidosAbertos();
        } catch (e2) { conferiu = false; }
        let atual = listaPedidosAdmin.find((p) => p.id === id);
        // Com filtro/busca na tela (ex.: Pendente), o pedido que
        // mudou SAI da lista recarregada: sumir da lista não é
        // "continua como estava". Consulta o pedido direto pelo
        // número — é ele que diz se gravou e alimenta a oferta.
        if (!atual || atual.status !== status) {
          try {
            const direto = await buscarPedidoAdminDireto(id);
            if (direto) { atual = direto; conferiu = true; }
          } catch (e2) { /* mantém o que a lista disse */ }
        }
        if (conferiu && atual && atual.status === status) {
          salvou = true;
          respostaPerdida = true;
          pedidoAtual = atual;
        } else if (conferiu && atual) {
          toast(`Não consegui mudar o andamento agora: o pedido continua ${rotuloStatusPedido(atual.status).toLowerCase()}. Confira a internet e tente de novo.`, false, 9000);
        } else if (conferiu) {
          toast(`Não consegui mudar o andamento agora: o pedido #${id} não foi encontrado para conferir. Confira a internet e tente de novo.`, false, 9000);
        } else {
          toast('A conexão caiu e não consegui conferir se o andamento gravou. A lista se atualiza sozinha em instantes — confira o andamento antes de clicar de novo.', false, 9000);
        }
      }
    }
    if (salvou) {
      // Oferta antiga deste pedido não vale mais depois da mudança.
      invalidarOfertaWhatsStatus(id);
      // Só oferece a mensagem ao AVANÇAR (ou cancelar): voltar uma
      // etapa é correção de clique, não notícia para o cliente.
      const ordemEtapas = ['pendente', 'confirmado', 'preparando', 'pronto', 'a_caminho', 'entregue'];
      if (status === 'cancelado'
          || ordemEtapas.indexOf(status) > ordemEtapas.indexOf(anterior)) {
        oferecerWhatsAppStatus(pedidoAtual, status);
      }
      const sucesso = (status === 'cancelado'
        ? 'Pedido cancelado e estoque devolvido!' : 'Status atualizado!')
        + (respostaPerdida
          ? ' A resposta se perdeu no caminho, mas conferi: já estava gravado.'
          : '');
      try {
        await recarregarAdminPedidosAbertos();
        toast(sucesso, true);
      } catch (e) {
        toast(`${sucesso} Só a lista não atualizou agora — não precisa clicar de novo; ela se atualiza sozinha em instantes.`, true, 9000);
      }
    }
  } finally {
    if (restaurar) restaurar();
    botoes.forEach((b, i) => { b.disabled = estavamDesabilitados[i]; });
    // Devolve o foco sem roubar de quem já foi para outro lugar:
    // sem redesenho, o próprio botão; com redesenho, o próximo
    // habilitado do mesmo cartão (o novo andamento fica
    // desabilitado), senão o anterior, o WhatsApp do cartão ou o
    // "Mostrar mais".
    if (tinhaFoco && (!document.activeElement
        || document.activeElement === document.body)) {
      let alvo = botao && botao.isConnected && !botao.disabled ? botao : null;
      if (!alvo) {
        const novos = [...document.querySelectorAll(
          `.btn-status-pedido[data-pedido-id="${id}"]`)];
        const indice = novos.findIndex((b) => b.dataset.novoStatus === status);
        alvo = novos.slice(Math.max(0, indice)).find((b) => !b.disabled)
          || [...novos].reverse().find((b) => !b.disabled)
          || novos[0]?.closest('.item-lista')
            ?.querySelector('a.btn-whats-cliente')
          || document.querySelector('#lista-pedidos-admin .btn-ver-mais')
          || document.getElementById('busca-pedidos-admin');
      }
      if (alvo) alvo.focus({ preventScroll: true });
    }
  }
}

// Lembretes de retorno: clientes que compraram e ficaram 30+ dias
// sem voltar. O botão abre o WhatsApp do cliente com a mensagem
// pronta, com os dias reais sem comprar; o lojista envia por lá e
// confirma aqui, e só então o lembrete é registrado e a pessoa sai
// da lista até comprar de novo e sumir por mais 30 dias.
const LOTE_LEMBRETES_ADMIN = 30;
let totalLembretesAdmin = 0; // total do filtro/busca atual
let totalGeralLembretesAdmin = 0; // total sem busca (contador da aba)
let temMaisLembretesAdmin = false;
let cursorLembretesAdmin = null; // cursor do "Mostrar mais"
let timerBuscaLembretesAdmin = null;
let assinaturaLembretesAdmin = '';
let seqLembretesAdmin = 0; // resposta velha não ressuscita lembrado

function atualizarContadorTabLembretes(totalGeral) {
  totalGeralLembretesAdmin = Number(totalGeral) || 0;
  const contador = document.getElementById('contador-tab-lembretes');
  if (contador) {
    contador.textContent = totalGeralLembretesAdmin
      ? `(${totalGeralLembretesAdmin})` : '';
  }
}
// Contador da aba sem baixar a lista: o ciclo de ~1min com a aba
// fechada (e a entrada do painel) só pede o número ao servidor —
// antes baixava a lista inteira (megabytes com milhares de
// elegíveis) só para contar.
async function atualizarContadorLembretesAdmin() {
  const token = tokenAdmin();
  const r = await api('/api/admin/lembretes?somente_total=1', { token });
  if (tokenAdmin() !== token) return; // resposta de antes do Sair
  atualizarContadorTabLembretes(r.total);
}
function filtrarAdminLembretes() {
  clearTimeout(timerBuscaLembretesAdmin);
  timerBuscaLembretesAdmin = setTimeout(() => {
    carregarAdminLembretes(true).catch((e) => {
      toast(`Não consegui buscar os lembretes agora: ${e.message} `
        + 'A lista mostrada pode estar desatualizada.', false, 8000);
    });
  }, 300);
}
function assinaturaListaLembretesAdmin() {
  return JSON.stringify([
    document.getElementById('busca-lembretes-admin')?.value.trim() || '',
    totalLembretesAdmin, totalGeralLembretesAdmin, temMaisLembretesAdmin,
    window._lembretesAdmin || [],
  ]);
}
async function buscarPaginaLembretesAdmin(cursor, busca, token) {
  const params = new URLSearchParams({
    por_pagina: String(LOTE_LEMBRETES_ADMIN),
  });
  if (cursor) params.set('depois_de', cursor);
  else params.set('pagina', '1');
  if (busca) params.set('busca', busca);
  const r = await api('/api/admin/lembretes?' + params.toString(), { token });
  if (!r || !Array.isArray(r.lembretes)) {
    throw new Error('resposta inválida do servidor');
  }
  return r;
}
// Primeira página (reiniciar, ex.: busca nova) ou página seguinte
// do "Mostrar mais" pelo cursor. Reiniciar não apaga a lista velha
// antes da resposta: rede falhando mantém a tela clicável e o
// estado combinando com ela, igual a Pedidos/Clientes.
async function carregarAdminLembretes(reiniciar = false, botao = null) {
  if (reiniciar) seqLembretesAdmin++;
  const seq = seqLembretesAdmin;
  const token = tokenAdmin();
  const restaurar = botao ? botaoCarregando(botao, 'Carregando…') : null;
  try {
    const busca = document.getElementById('busca-lembretes-admin')
      ?.value.trim() || '';
    const r = await buscarPaginaLembretesAdmin(
      reiniciar ? null : cursorLembretesAdmin, busca, token);
    // Busca trocou (ou saiu da conta) no meio: página velha fora,
    // sem ressuscitar lembrado nem repovoar o painel oculto.
    if (seq !== seqLembretesAdmin || tokenAdmin() !== token) {
      return window._lembretesAdmin || [];
    }
    const base = reiniciar ? [] : (window._lembretesAdmin || []);
    const novos = r.lembretes.filter(
      (c) => !base.some((x) => x.chave === c.chave));
    window._lembretesAdmin = base.concat(novos);
    totalLembretesAdmin = r.total ?? window._lembretesAdmin.length;
    cursorLembretesAdmin = r.proximo_cursor || null;
    temMaisLembretesAdmin = !!r.tem_mais && novos.length > 0
      && !!cursorLembretesAdmin;
    atualizarContadorTabLembretes(r.total_geral ?? r.total);
    renderAdminLembretes();
    return window._lembretesAdmin;
  } finally {
    if (restaurar) restaurar();
  }
}
// Aba aberta no ciclo de ~1min (e ao voltar para ela): recarrega as
// páginas já abertas preservando busca, rolagem e foco; sem mudança
// (assinatura), não redesenha nem engole clique.
async function recarregarAdminLembretesAbertos() {
  const token = tokenAdmin();
  const busca = document.getElementById('busca-lembretes-admin')
    ?.value.trim() || '';
  const seq = seqLembretesAdmin;
  const cursorCapturado = cursorLembretesAdmin;
  const tamanhoCapturado = (window._lembretesAdmin || []).length;
  const aindaVale = () => tokenAdmin() === token
    && seqLembretesAdmin === seq
    && cursorLembretesAdmin === cursorCapturado
    && (window._lembretesAdmin || []).length === tamanhoCapturado
    && (document.getElementById('busca-lembretes-admin')
      ?.value.trim() || '') === busca;
  const alvo = Math.max(LOTE_LEMBRETES_ADMIN, tamanhoCapturado);
  const novaLista = [];
  let cursor = null;
  let total = 0;
  let totalGeral = null;
  let temMais = false;
  do {
    const r = await buscarPaginaLembretesAdmin(cursor, busca, token);
    if (!aindaVale()) return false;
    const conhecidos = new Set(novaLista.map((c) => c.chave));
    novaLista.push(...r.lembretes.filter((c) => !conhecidos.has(c.chave)));
    total = r.total ?? novaLista.length;
    totalGeral = r.total_geral ?? totalGeral;
    cursor = r.proximo_cursor || null;
    temMais = !!r.tem_mais && !!cursor;
  } while (temMais && novaLista.length < alvo);
  atualizarContadorTabLembretes(totalGeral ?? total);
  const assinatura = JSON.stringify(
    [busca, total, totalGeralLembretesAdmin, temMais, novaLista]);
  if (assinatura === assinaturaLembretesAdmin) return true;
  const rolagem = window.scrollY;
  window._lembretesAdmin = novaLista;
  totalLembretesAdmin = total;
  cursorLembretesAdmin = cursor;
  temMaisLembretesAdmin = temMais;
  renderAdminLembretes();
  window.scrollTo(0, rolagem);
  return true;
}
async function mostrarMaisAdminLembretes(botao) {
  if (!temMaisLembretesAdmin || !cursorLembretesAdmin) return;
  const seq = seqLembretesAdmin;
  const cursorAntes = cursorLembretesAdmin;
  try { await carregarAdminLembretes(false, botao); } catch (e) {
    if (seq === seqLembretesAdmin) {
      cursorLembretesAdmin = cursorAntes;
      toast('Não consegui carregar mais lembretes agora. Tente de novo.');
    }
  }
}
// Um elegível só, fresco do servidor: reconferência antes de abrir
// o WhatsApp sem depender de ele caber na página/busca mostrada.
async function buscarLembreteAdmin(chave) {
  const params = new URLSearchParams({
    pagina: '1', por_pagina: '1', chave: String(chave),
  });
  const r = await api('/api/admin/lembretes?' + params.toString(),
    { token: tokenAdmin() });
  if (!r || !Array.isArray(r.lembretes)) {
    throw new Error('resposta inválida do servidor');
  }
  atualizarContadorTabLembretes(r.total_geral ?? totalGeralLembretesAdmin);
  return r.lembretes[0] || null;
}
function renderAdminLembretes() {
  const lista = window._lembretesAdmin || [];
  const contador = document.getElementById('contador-lembretes-admin');
  if (contador) {
    contador.textContent = totalLembretesAdmin
      ? `${lista.length} de ${totalLembretesAdmin}` : '';
  }
  const buscando = document.getElementById('busca-lembretes-admin')
    ?.value.trim();
  const focoAdmin = capturarFocoAdmin('lista-lembretes-admin');
  document.getElementById('lista-lembretes-admin').innerHTML = lista.length === 0
    ? (buscando
      ? '<p class="empty empty-compact">Nenhum cliente para lembrar com essa busca.<br><span class="small">Limpe a busca para ver todos os lembretes.</span></p>'
      : '<p class="empty empty-compact">Nenhum cliente para lembrar agora.<br><span class="small">Quem comprar e ficar 30 dias sem voltar aparece aqui.</span></p>')
    : lista.map((c) => `
      <div class="item-lista">
        <div class="item-info">
          <strong>${esc(c.nome)}</strong> · ${esc(formatarTelefone(c.telefone))}<br>
          <small class="muted">Última compra há ${c.dias_sem_comprar} dias (${fmtData(c.ultima_compra)}) · Pedido #${c.pedido_id} · ${fmt(c.total)}</small>
          ${c.itens && c.itens.length ? `<br><small>Comprou: ${c.itens.map((item) => `${item.quantidade}x ${esc(item.nome)}`).join(' · ')}</small>` : ''}
        </div>
        <div class="acoes">
          <button class="btn-lembrete-whats" type="button" data-foco-admin="lembrar-cliente-${esc(c.chave || c.telefone_digitos || c.telefone)}" onclick="lembrarCliente('${esc(c.chave || c.telefone_digitos || c.telefone)}', this)">Lembrar no WhatsApp</button>
        </div>
      </div>`).join('')
      + (temMaisLembretesAdmin
        ? `<div class="mostrar-mais"><p class="muted small">Mostrando ${lista.length} de ${totalLembretesAdmin} lembretes</p>
           <button type="button" class="btn-ver-mais" data-foco-admin="mostrar-mais-lembretes" onclick="mostrarMaisAdminLembretes(this)">Mostrar mais lembretes</button></div>`
        : '');
  assinaturaLembretesAdmin = assinaturaListaLembretesAdmin();
  restaurarFocoAdmin(focoAdmin);
}

// "2026-11-03 10:00:00" -> "03/11/2026".
function fmtData(s) {
  if (!s) return '';
  const partes = String(s).split(' ')[0].split('-');
  if (partes.length !== 3) return String(s);
  return `${partes[2]}/${partes[1]}/${partes[0]}`;
}

function mensagemLembreteCliente(c) {
  const primeiroNome = textoWhatsAppSeguroCliente(
    String((c && c.nome) || '').trim().split(/\s+/)[0] || '');
  const dias = Math.floor(Number(c && c.dias_sem_comprar));
  const tempo = Number.isFinite(dias) && dias > 0
    ? `Faz ${dias} dias da sua última compra com a gente.`
    : 'Faz um tempo da sua última compra com a gente.';
  // Texto neutro: quem comprou retirando ou mora fora de Muriaé
  // não ouve promessa de entrega na casa dele.
  return `Olá, ${primeiroNome}! Aqui é da S/A Armazém Pet 🐾 ${tempo} Está precisando de ração ou de alguma coisa para o seu pet? É só chamar por aqui!`;
}

// Desabilitar o botão Lembrar focado larga o foco no corpo:
// guarda e devolve ao botão equivalente ao terminar.
function guardarFocoBotaoLembrar(botao) {
  const tinhaFoco = !!botao && document.activeElement === botao;
  const chave = botao && botao.dataset ? botao.dataset.focoAdmin : null;
  return () => {
    if (!tinhaFoco || (document.activeElement
        && document.activeElement !== document.body)) return;
    const alvo = botao && botao.isConnected && !botao.disabled ? botao
      : chave ? document.querySelector(`[data-foco-admin="${chave}"]`) : null;
    if (alvo && !alvo.disabled) alvo.focus({ preventScroll: true });
  };
}
const lembrandoClienteAdmin = new Set();
async function lembrarCliente(chave, botao) {
  // Duplo clique não abre dois WhatsApp nem registra duas vezes.
  if (lembrandoClienteAdmin.has(String(chave))) return;
  lembrandoClienteAdmin.add(String(chave));
  const restaurarFoco = guardarFocoBotaoLembrar(botao);
  if (botao) botao.disabled = true;
  try {
    await lembrarClienteInterno(chave, botao);
  } finally {
    lembrandoClienteAdmin.delete(String(chave));
    if (botao && botao.isConnected) botao.disabled = false;
    restaurarFoco();
  }
}
async function lembrarClienteInterno(chave, botao) {
  // Pela chave da conta/telefone, não pela posição: a lista se
  // atualiza sozinha (~1x/min) e posição velha lembraria o errado.
  const lista = window._lembretesAdmin || [];
  const c = lista.find((x) => String(x.chave || x.telefone_digitos || x.telefone) === String(chave))
    || lista.find((x) => String(x.telefone_digitos || x.telefone) === String(chave))
    || lista[chave];
  if (!c) {
    toast('Este cliente não está mais na lista de lembretes. A lista foi recarregada.');
    await recarregarAdminLembretesAbertos().catch(() => {});
    return;
  }
  // Reconferir ANTES de abrir o WhatsApp: nome/telefone/dias que a
  // lista velha mostra podem ter mudado — mensagem velha para
  // número antigo não sai. Abre a janela em branco ainda no clique
  // (para o navegador não bloquear), busca a lista fresca e só
  // manda a janela para o WhatsApp se a conferência bater. A
  // reconferência busca este cliente só no servidor: com a lista
  // paginada/buscável ele pode não caber na página mostrada.
  const janela = window.open('', '_blank');
  if (!janela) {
    toast('O navegador bloqueou a janela do WhatsApp. Libere pop-ups para este site e toque em Lembrar de novo — o cliente continua na lista.', false, 9000);
    return;
  }
  try { janela.opener = null; } catch { /* segue sem */ }
  let fresco = null;
  try {
    fresco = await buscarLembreteAdmin(c.chave || chave);
  } catch (e) {
    try { janela.close(); } catch { /* já fechou */ }
    toast('Não consegui reconferir os dados deste cliente agora, então não abri o WhatsApp. Confira a internet e toque em Lembrar de novo.', false, 9000);
    return;
  }
  if (!fresco) {
    try { janela.close(); } catch { /* já fechou */ }
    await recarregarAdminLembretesAbertos().catch(() => {});
    toast('Este cliente não está mais na lista de lembretes (comprou de novo, tem pedido aberto ou já foi lembrado). Nada foi aberto e a lista foi recarregada.', false, 9000);
    return;
  }
  if (fresco.conferencia !== c.conferencia
      || telefoneCanonicoCliente(fresco.telefone_digitos || fresco.telefone)
        !== telefoneCanonicoCliente(c.telefone_digitos || c.telefone)
      || String(fresco.nome || '') !== String(c.nome || '')) {
    try { janela.close(); } catch { /* já fechou */ }
    await recarregarAdminLembretesAbertos().catch(() => {});
    toast('Os dados deste cliente mudaram depois que a lista carregou (nome, telefone ou dias da última compra). Nada foi aberto: a lista foi recarregada — confira a mensagem nova e toque em Lembrar de novo.', false, 10000);
    return;
  }
  const primeiroNome = String(fresco.nome || '').trim().split(/\s+/)[0] || '';
  const mensagem = mensagemLembreteCliente(fresco);
  const digitos = telefoneCanonicoCliente(
    fresco.telefone_digitos || fresco.telefone);
  janela.location.href =
    `https://wa.me/${digitos}?text=${encodeURIComponent(mensagem)}`;
  const enviou = confirm(
    `O WhatsApp abriu com a mensagem pronta para ${primeiroNome || 'o cliente'}.\n\n`
    + 'Envie a mensagem por lá e depois confirme aqui: você enviou o lembrete?\n'
    + 'OK = enviei, pode registrar e tirar da lista.\n'
    + 'Cancelar = não enviei, manter na lista.');
  if (!enviou) {
    toast('Lembrete não registrado: o cliente continua na lista.');
    return;
  }
  const restaurarBotao = botaoCarregando(botao, 'Registrando…');
  try {
    // Registrar e recarregar são coisas separadas: se registrou e
    // só a recarga falhou, o aviso diz que REGISTROU (sem convidar
    // a registrar de novo).
    let registrou = false;
    let registrouAposMudanca = false;
    try {
      const resposta = await api('/api/admin/lembretes', {
        metodo: 'POST',
        corpo: {
          cliente_id: fresco.cliente_id || null,
          telefone: fresco.telefone_digitos || fresco.telefone,
          nome: fresco.nome, confirmado: true,
          conferencia: fresco.conferencia,
        },
        token: tokenAdmin(),
      });
      registrou = true;
      // Mudança DEPOIS do envio (dia virou, telefone/nome trocou,
      // comprou/abriu pedido) não impede registrar o já enviado da
      // mesma pessoa: registrar é o que evita lembrar de novo.
      registrouAposMudanca = !!(resposta && resposta.registrado_apos_mudanca);
    } catch (e) {
      if (e && e.dados && e.dados.lembrete_nao_elegivel) {
        toast(e.message, false, 9000);
      } else {
        toast(`Você confirmou o envio, mas não consegui registrar o lembrete: ${e.message} Não envie de novo sem conferir a lista recarregada.`, false, 9000);
      }
      await recarregarAdminLembretesAbertos().catch(() => {});
    }
    if (registrou) {
      const avisoMudanca = registrouAposMudanca
        ? ' Os dados mudaram depois do envio, mas registrei o lembrete já enviado para não duplicar.'
        : '';
      try {
        await recarregarAdminLembretesAbertos();
        toast(`Lembrete registrado para ${primeiroNome}!${avisoMudanca}`, true, avisoMudanca ? 9000 : undefined);
      } catch (e) {
        toast(`Lembrete registrado para ${primeiroNome}!${avisoMudanca} Só a lista não atualizou agora — não precisa registrar de novo.`, true, 9000);
      }
    }
  } finally {
    if (restaurarBotao) restaurarBotao();
  }
}

// Carrinhos esquecidos: cliente logado que montou carrinho e não
// fechou. Igual aos Lembretes: o botão abre o WhatsApp com a
// mensagem pronta (itens e total dos itens), o lojista envia por lá
// e confirma aqui — só então o carrinho sai da lista, e só volta se
// o cliente mudar o carrinho. Comprou ou esvaziou, some sozinho.
// Só entra depois de 2 horas sem o cliente voltar ao site ou mexer
// no carrinho (regra do dono): carrinho recém-montado não aparece, e
// voltar/mexer tira da lista e reinicia a contagem.
const LOTE_CARRINHOS_ADMIN = 30;
let totalCarrinhosAdmin = 0; // total do filtro/busca atual
let totalGeralCarrinhosAdmin = 0; // total sem busca (contador da aba)
let temMaisCarrinhosAdmin = false;
let cursorCarrinhosAdmin = null; // cursor do "Mostrar mais"
let timerBuscaCarrinhosAdmin = null;
let assinaturaCarrinhosAdmin = '';
let seqCarrinhosAdmin = 0; // resposta velha não ressuscita lembrado
// "há 5 minutos", "há 3 horas", "há 2 dias" a partir do ISO do servidor.
function tempoDesdeTexto(iso) {
  const quando = new Date(iso || '');
  if (Number.isNaN(quando.getTime())) return '';
  const minutos = Math.floor((Date.now() - quando.getTime()) / 60000);
  if (minutos < 1) return 'agora há pouco';
  if (minutos < 60) return `há ${minutos} ${minutos === 1 ? 'minuto' : 'minutos'}`;
  const horas = Math.floor(minutos / 60);
  if (horas < 24) return `há ${horas} ${horas === 1 ? 'hora' : 'horas'}`;
  const dias = Math.floor(horas / 24);
  if (dias < 30) return `há ${dias} ${dias === 1 ? 'dia' : 'dias'}`;
  const meses = Math.floor(dias / 30);
  return `há ${meses} ${meses === 1 ? 'mês' : 'meses'}`;
}
function textoTemposCarrinhoAdmin(c) {
  const montado = tempoDesdeTexto(c.criado_em_iso);
  const semAtividade = tempoDesdeTexto(
    c.ultima_atividade_em_iso || c.atualizado_em_iso);
  return montado && semAtividade && montado !== semAtividade
    ? `Montado ${montado} · sem voltar/mexer ${semAtividade}`
    : `Sem voltar/mexer ${semAtividade || montado}`;
}
// O "há quanto tempo" anda com o relógio mesmo quando a lista não
// muda: atualiza só o texto de cada cartão no lugar, sem redesenhar
// (redesenhar todo minuto perdia foco e engolia clique no Lembrar;
// não atualizar congelava o tempo com o painel aberto/reabrindo).
function atualizarTemposCarrinhosAdmin() {
  for (const c of window._carrinhosAdmin || []) {
    const el = document.querySelector(
      `[data-tempos-carrinho="${Number(c.cliente_id)}"]`);
    if (el) el.textContent = textoTemposCarrinhoAdmin(c);
  }
}
function atualizarContadorTabCarrinhos(totalGeral) {
  totalGeralCarrinhosAdmin = Number(totalGeral) || 0;
  const contador = document.getElementById('contador-tab-carrinhos');
  if (contador) {
    contador.textContent = totalGeralCarrinhosAdmin
      ? `(${totalGeralCarrinhosAdmin})` : '';
  }
}
// Contador da aba sem baixar a lista, igual aos Lembretes: ciclo
// de ~1min com a aba fechada e entrada do painel só pedem o número.
async function atualizarContadorCarrinhosAdmin() {
  const token = tokenAdmin();
  const r = await api('/api/admin/carrinhos-esquecidos?somente_total=1',
    { token });
  if (tokenAdmin() !== token) return; // resposta de antes do Sair
  atualizarContadorTabCarrinhos(r.total);
}
function filtrarAdminCarrinhos() {
  clearTimeout(timerBuscaCarrinhosAdmin);
  timerBuscaCarrinhosAdmin = setTimeout(() => {
    carregarAdminCarrinhos(true).catch((e) => {
      toast(`Não consegui buscar os carrinhos agora: ${e.message} `
        + 'A lista mostrada pode estar desatualizada.', false, 8000);
    });
  }, 300);
}
function assinaturaListaCarrinhosAdmin() {
  return JSON.stringify([
    document.getElementById('busca-carrinhos-admin')?.value.trim() || '',
    totalCarrinhosAdmin, totalGeralCarrinhosAdmin, temMaisCarrinhosAdmin,
    window._carrinhosAdmin || [],
  ]);
}
async function buscarPaginaCarrinhosAdmin(cursor, busca, token) {
  const params = new URLSearchParams({
    por_pagina: String(LOTE_CARRINHOS_ADMIN),
  });
  if (cursor) params.set('depois_de', cursor);
  else params.set('pagina', '1');
  if (busca) params.set('busca', busca);
  const r = await api('/api/admin/carrinhos-esquecidos?' + params.toString(),
    { token });
  if (!r || !Array.isArray(r.carrinhos)) {
    throw new Error('resposta inválida do servidor');
  }
  return r;
}
// Primeira página (reiniciar) ou página seguinte do "Mostrar mais"
// pelo cursor, igual aos Lembretes (lista velha fica até a resposta).
async function carregarAdminCarrinhos(reiniciar = false, botao = null) {
  if (reiniciar) seqCarrinhosAdmin++;
  const seq = seqCarrinhosAdmin;
  const token = tokenAdmin();
  const restaurar = botao ? botaoCarregando(botao, 'Carregando…') : null;
  try {
    const busca = document.getElementById('busca-carrinhos-admin')
      ?.value.trim() || '';
    const r = await buscarPaginaCarrinhosAdmin(
      reiniciar ? null : cursorCarrinhosAdmin, busca, token);
    if (seq !== seqCarrinhosAdmin || tokenAdmin() !== token) {
      return window._carrinhosAdmin || [];
    }
    const base = reiniciar ? [] : (window._carrinhosAdmin || []);
    const novos = r.carrinhos.filter(
      (c) => !base.some((x) => Number(x.cliente_id) === Number(c.cliente_id)));
    window._carrinhosAdmin = base.concat(novos);
    totalCarrinhosAdmin = r.total ?? window._carrinhosAdmin.length;
    cursorCarrinhosAdmin = r.proximo_cursor || null;
    temMaisCarrinhosAdmin = !!r.tem_mais && novos.length > 0
      && !!cursorCarrinhosAdmin;
    atualizarContadorTabCarrinhos(r.total_geral ?? r.total);
    renderAdminCarrinhos();
    return window._carrinhosAdmin;
  } finally {
    if (restaurar) restaurar();
  }
}
// Aba aberta no ciclo de ~1min (e ao voltar para ela): recarrega as
// páginas já abertas preservando busca/rolagem/foco; sem mudança,
// só o "há quanto tempo" anda, sem redesenhar.
async function recarregarAdminCarrinhosAbertos() {
  const token = tokenAdmin();
  const busca = document.getElementById('busca-carrinhos-admin')
    ?.value.trim() || '';
  const seq = seqCarrinhosAdmin;
  const cursorCapturado = cursorCarrinhosAdmin;
  const tamanhoCapturado = (window._carrinhosAdmin || []).length;
  const aindaVale = () => tokenAdmin() === token
    && seqCarrinhosAdmin === seq
    && cursorCarrinhosAdmin === cursorCapturado
    && (window._carrinhosAdmin || []).length === tamanhoCapturado
    && (document.getElementById('busca-carrinhos-admin')
      ?.value.trim() || '') === busca;
  const alvo = Math.max(LOTE_CARRINHOS_ADMIN, tamanhoCapturado);
  const novaLista = [];
  let cursor = null;
  let total = 0;
  let totalGeral = null;
  let temMais = false;
  do {
    const r = await buscarPaginaCarrinhosAdmin(cursor, busca, token);
    if (!aindaVale()) return false;
    const conhecidos = new Set(novaLista.map((c) => Number(c.cliente_id)));
    novaLista.push(...r.carrinhos.filter(
      (c) => !conhecidos.has(Number(c.cliente_id))));
    total = r.total ?? novaLista.length;
    totalGeral = r.total_geral ?? totalGeral;
    cursor = r.proximo_cursor || null;
    temMais = !!r.tem_mais && !!cursor;
  } while (temMais && novaLista.length < alvo);
  atualizarContadorTabCarrinhos(totalGeral ?? total);
  const assinatura = JSON.stringify(
    [busca, total, totalGeralCarrinhosAdmin, temMais, novaLista]);
  if (assinatura === assinaturaCarrinhosAdmin) {
    atualizarTemposCarrinhosAdmin();
    return true;
  }
  const rolagem = window.scrollY;
  window._carrinhosAdmin = novaLista;
  totalCarrinhosAdmin = total;
  cursorCarrinhosAdmin = cursor;
  temMaisCarrinhosAdmin = temMais;
  renderAdminCarrinhos();
  window.scrollTo(0, rolagem);
  return true;
}
async function mostrarMaisAdminCarrinhos(botao) {
  if (!temMaisCarrinhosAdmin || !cursorCarrinhosAdmin) return;
  const seq = seqCarrinhosAdmin;
  const cursorAntes = cursorCarrinhosAdmin;
  try { await carregarAdminCarrinhos(false, botao); } catch (e) {
    if (seq === seqCarrinhosAdmin) {
      cursorCarrinhosAdmin = cursorAntes;
      toast('Não consegui carregar mais carrinhos agora. Tente de novo.');
    }
  }
}
// Um carrinho só, fresco do servidor: reconferência antes de abrir
// o WhatsApp sem depender de ele caber na página/busca mostrada.
async function buscarCarrinhoAdmin(clienteId) {
  const params = new URLSearchParams({
    pagina: '1', por_pagina: '1', cliente_id: String(Number(clienteId)),
  });
  const r = await api('/api/admin/carrinhos-esquecidos?' + params.toString(),
    { token: tokenAdmin() });
  if (!r || !Array.isArray(r.carrinhos)) {
    throw new Error('resposta inválida do servidor');
  }
  atualizarContadorTabCarrinhos(r.total_geral ?? totalGeralCarrinhosAdmin);
  return r.carrinhos[0] || null;
}
function renderAdminCarrinhos() {
  const lista = window._carrinhosAdmin || [];
  const contador = document.getElementById('contador-carrinhos-admin');
  if (contador) {
    contador.textContent = totalCarrinhosAdmin
      ? `${lista.length} de ${totalCarrinhosAdmin}` : '';
  }
  const buscando = document.getElementById('busca-carrinhos-admin')
    ?.value.trim();
  const focoAdmin = capturarFocoAdmin('lista-carrinhos-admin');
  document.getElementById('lista-carrinhos-admin').innerHTML = lista.length === 0
    ? (buscando
      ? '<p class="empty empty-compact">Nenhum carrinho esquecido com essa busca.<br><span class="small">Limpe a busca para ver todos os carrinhos.</span></p>'
      : '<p class="empty empty-compact">Nenhum carrinho esquecido agora.<br><span class="small">Cliente logado que montar carrinho, não fechar e ficar 2 horas sem voltar aparece aqui.</span></p>')
    : lista.map((c) => {
      const temDisponivel = (c.itens || []).some((i) => i.disponivel);
      return `
      <div class="item-lista">
        <div class="item-info">
          <strong>${esc(c.nome)}</strong> · ${esc(formatarTelefone(c.telefone))}<br>
          <small class="muted"><span data-tempos-carrinho="${Number(c.cliente_id)}">${esc(textoTemposCarrinhoAdmin(c))}</span> (${fmtData(c.ultima_atividade_em || c.atualizado_em)}) · Total dos itens: ${c.total_a_partir_de ? 'a partir de ' : ''}${fmt(c.total)} <span class="small">(sem a entrega)</span></small>
          ${c.itens && c.itens.length ? `<br><small>${c.itens.map((item) => `${item.disponivel ? (item.quantidade_disponivel ?? item.quantidade) : item.quantidade}x ${esc(item.nome)}${item.variante_rotulo ? ` — ${esc(item.variante_rotulo)}` : ''}${item.precisa_opcao ? ' (opção a escolher; preço a partir de)' : ''}${item.limitado_ao_estoque ? ` (só ${item.estoque} em estoque — no carrinho estavam ${item.quantidade})` : ''}${item.disponivel ? '' : item.opcao_removida ? ' (opção removida — indisponível agora, nomeado na mensagem e fora do total)' : ' (indisponível agora, nomeado na mensagem e fora do total)'}`).join(' · ')}</small>` : ''}
        </div>
        <div class="acoes">
          <button class="btn-lembrete-whats" type="button" data-foco-admin="lembrar-carrinho-${Number(c.cliente_id)}" ${temDisponivel ? '' : 'disabled title="Nenhum item deste carrinho está disponível agora"'} onclick="lembrarCarrinho(${Number(c.cliente_id)}, this)">Lembrar no WhatsApp</button>
        </div>
      </div>`;
    }).join('')
      + (temMaisCarrinhosAdmin
        ? `<div class="mostrar-mais"><p class="muted small">Mostrando ${lista.length} de ${totalCarrinhosAdmin} carrinhos</p>
           <button type="button" class="btn-ver-mais" data-foco-admin="mostrar-mais-carrinhos" onclick="mostrarMaisAdminCarrinhos(this)">Mostrar mais carrinhos</button></div>`
        : '');
  assinaturaCarrinhosAdmin = assinaturaListaCarrinhosAdmin();
  restaurarFocoAdmin(focoAdmin);
}

const lembrandoCarrinhoAdmin = new Set();
async function lembrarCarrinho(clienteId, botao) {
  // Duplo clique não abre dois WhatsApp nem registra duas vezes.
  if (lembrandoCarrinhoAdmin.has(Number(clienteId))) return;
  lembrandoCarrinhoAdmin.add(Number(clienteId));
  const restaurarFoco = guardarFocoBotaoLembrar(botao);
  if (botao) botao.disabled = true;
  try {
    await lembrarCarrinhoInterno(clienteId, botao);
  } finally {
    lembrandoCarrinhoAdmin.delete(Number(clienteId));
    if (botao && botao.isConnected) botao.disabled = false;
    restaurarFoco();
  }
}
async function lembrarCarrinhoInterno(clienteId, botao) {
  // Pelo cliente, não pela posição: a lista se atualiza sozinha
  // (~1x/min) e posição velha lembraria a pessoa errada.
  const lista = window._carrinhosAdmin || [];
  const c = lista.find((x) => Number(x.cliente_id) === Number(clienteId));
  if (!c) {
    toast('Este carrinho não está mais na lista. A lista foi recarregada.');
    await recarregarAdminCarrinhosAbertos().catch(() => {});
    return;
  }
  // Reconferir ANTES de abrir o WhatsApp, igual aos Lembretes:
  // preço/estoque/telefone da lista velha não viram mensagem
  // prometendo o que mudou. Janela em branco no clique, carrinho
  // fresco buscado sozinho no servidor (lista paginada/buscável:
  // ele pode não caber na página mostrada), e só manda para o
  // WhatsApp se a conferência bater.
  const janela = window.open('', '_blank');
  if (!janela) {
    toast('O navegador bloqueou a janela do WhatsApp. Libere pop-ups para este site e toque em Lembrar de novo — o carrinho continua na lista.', false, 9000);
    return;
  }
  try { janela.opener = null; } catch { /* segue sem */ }
  let fresco = null;
  try {
    fresco = await buscarCarrinhoAdmin(clienteId);
  } catch (e) {
    try { janela.close(); } catch { /* já fechou */ }
    toast('Não consegui reconferir este carrinho agora, então não abri o WhatsApp. Confira a internet e toque em Lembrar de novo.', false, 9000);
    return;
  }
  if (!fresco) {
    try { janela.close(); } catch { /* já fechou */ }
    await recarregarAdminCarrinhosAbertos().catch(() => {});
    toast('Este carrinho não está mais na lista (o cliente comprou, esvaziou ou voltou ao site). Nada foi aberto e a lista foi recarregada.', false, 9000);
    return;
  }
  if (fresco.conferencia !== c.conferencia
      || fresco.assinatura !== c.assinatura
      || telefoneCanonicoCliente(fresco.telefone_digitos || fresco.telefone)
        !== telefoneCanonicoCliente(c.telefone_digitos || c.telefone)) {
    try { janela.close(); } catch { /* já fechou */ }
    await recarregarAdminCarrinhosAbertos().catch(() => {});
    toast('Preço, estoque, telefone ou os itens deste carrinho mudaram depois que a lista carregou. Nada foi aberto: a lista foi recarregada — confira a mensagem nova e toque em Lembrar de novo.', false, 10000);
    return;
  }
  const primeiroNome = String(fresco.nome || '').trim().split(/\s+/)[0] || '';
  const mensagem = fresco.mensagem_sugerida || '';
  const digitos = telefoneCanonicoCliente(
    fresco.telefone_digitos || fresco.telefone);
  janela.location.href =
    `https://wa.me/${digitos}?text=${encodeURIComponent(mensagem)}`;
  const enviou = confirm(
    `O WhatsApp abriu com a mensagem pronta para ${primeiroNome || 'o cliente'}.\n\n`
    + 'Envie a mensagem por lá e depois confirme aqui: você enviou o lembrete do carrinho?\n'
    + 'OK = enviei, pode registrar e tirar da lista.\n'
    + 'Cancelar = não enviei, manter na lista.');
  if (!enviou) {
    toast('Lembrete não registrado: o carrinho continua na lista.');
    return;
  }
  const restaurarBotao = botaoCarregando(botao, 'Registrando…');
  try {
    let registrou = false;
    let registrouAposMudanca = false;
    try {
      const resposta = await api('/api/admin/carrinhos-esquecidos/lembrar', {
        metodo: 'POST',
        corpo: {
          cliente_id: fresco.cliente_id,
          assinatura: fresco.assinatura,
          telefone: fresco.telefone_digitos || fresco.telefone,
          conferencia: fresco.conferencia,
          confirmado: true,
        },
        token: tokenAdmin(),
      });
      registrou = true;
      // Preço/estoque/telefone mudou DEPOIS do envio, mas é o mesmo
      // carrinho (mesma assinatura): registra o já enviado para
      // não lembrar de novo. Carrinho com outra assinatura, não.
      registrouAposMudanca = !!(resposta && resposta.registrado_apos_mudanca);
    } catch (e) {
      if (e && e.dados && e.dados.carrinho_nao_elegivel) {
        toast(e.message, false, 9000);
      } else {
        toast(`Você confirmou o envio, mas não consegui registrar o lembrete: ${e.message} Não envie de novo sem conferir a lista recarregada.`, false, 9000);
      }
      await recarregarAdminCarrinhosAbertos().catch(() => {});
    }
    if (registrou) {
      const avisoMudanca = registrouAposMudanca
        ? ' Preço, estoque ou telefone mudou depois do envio, mas registrei o lembrete já enviado deste carrinho para não duplicar.'
        : '';
      try {
        await recarregarAdminCarrinhosAbertos();
        toast(`Lembrete do carrinho registrado para ${primeiroNome}!${avisoMudanca}`, true, avisoMudanca ? 9000 : undefined);
      } catch (e) {
        toast(`Lembrete do carrinho registrado para ${primeiroNome}!${avisoMudanca} Só a lista não atualizou agora — não precisa registrar de novo.`, true, 9000);
      }
    }
  } finally {
    if (restaurarBotao) restaurarBotao();
  }
}

// Clientes cadastrados: lista paginada com busca por nome,
// telefone ou e-mail; clicar num cliente abre o detalhe (endereço
// completo + pedidos da conta, com itens e variantes) na própria
// lista, para o lojista achar o que a pessoa costuma levar sem
// sair da aba. Só leitura: nada aqui altera cadastro nem pedido,
// e senha nunca vem do servidor.
const LOTE_CLIENTES_ADMIN = 30;
let listaClientesAdmin = [];
let paginaClientesAdmin = 1;
let cursorClientesAdmin = null; // nome+id do último cliente mostrado
let totalClientesAdmin = 0;
let temMaisClientesAdmin = false;
let seqClientesAdmin = 0; // busca nova invalida página em voo
let timerBuscaClientesAdmin = null;
let clienteAbertoAdmin = null; // id do detalhe aberto (um por vez)
let detalheClienteAdmin = null; // resposta do detalhe aberto
let seqDetalheClienteAdmin = 0;
let assinaturaClientesAdmin = ''; // última lista/detalhe desenhados (ciclo)

function filtrarAdminClientes() {
  clearTimeout(timerBuscaClientesAdmin);
  // Idem Pedidos: busca recusada/rede falhando avisa o motivo, sem
  // lista velha silenciosa. Campo limitado em 200 (maxlength).
  timerBuscaClientesAdmin = setTimeout(() => {
    carregarAdminClientes(true).catch((e) => {
      toast(`Não consegui buscar os clientes agora: ${e.message} `
        + 'A lista mostrada pode estar desatualizada.', false, 8000);
    });
  }, 300);
}

function atualizarContadorTabClientes(totalGeral) {
  const contador = document.getElementById('contador-tab-clientes');
  if (contador) {
    contador.textContent = totalGeral ? `(${totalGeral})` : '';
  }
}

// Contador da aba na entrada do painel, sem baixar a lista toda:
// uma página de 1 já traz o total geral de cadastrados.
async function atualizarContadorClientesAdmin() {
  const token = tokenAdmin();
  const r = await api('/api/admin/clientes?pagina=1&por_pagina=1', { token });
  if (tokenAdmin() !== token) return; // resposta de antes do Sair
  atualizarContadorTabClientes(r.total_geral ?? r.total);
}

async function carregarAdminClientes(reiniciar = false, botao = null) {
  // Idem Pedidos: reiniciar não apaga lista/cursor/detalhe antes
  // da resposta — rede falhando mantém a tela velha clicável E o
  // estado interno combinando com ela. Só troca com resposta
  // válida; o seq novo já invalida página em voo.
  if (reiniciar) seqClientesAdmin++;
  const seq = seqClientesAdmin;
  const token = tokenAdmin();
  const restaurar = botao ? botaoCarregando(botao, 'Carregando…') : null;
  try {
    // "Mostrar mais" vai pelo cursor (nome+id do último mostrado):
    // cadastro novo entre páginas não repete nem esconde ninguém.
    // Reiniciar busca a primeira página sem usar o cursor velho.
    const params = new URLSearchParams({
      por_pagina: String(LOTE_CLIENTES_ADMIN),
    });
    if (!reiniciar && cursorClientesAdmin) {
      params.set('depois_de', cursorClientesAdmin);
    } else params.set('pagina', '1');
    const busca = document.getElementById('busca-clientes-admin')?.value.trim();
    if (busca) params.set('busca', busca);
    const r = await api('/api/admin/clientes?' + params.toString(), { token });
    if (seq !== seqClientesAdmin || tokenAdmin() !== token) return; // busca trocou/Sair
    if (!r || !Array.isArray(r.clientes)) {
      throw new Error('resposta inválida do servidor');
    }
    const base = reiniciar ? [] : listaClientesAdmin;
    const novos = r.clientes
      .filter((c) => !base.some((x) => x.id === c.id));
    if (reiniciar) {
      paginaClientesAdmin = 1;
      clienteAbertoAdmin = null;
      detalheClienteAdmin = null;
      seqDetalheClienteAdmin++;
    }
    listaClientesAdmin = base.concat(novos);
    totalClientesAdmin = r.total ?? listaClientesAdmin.length;
    cursorClientesAdmin = r.proximo_cursor || null;
    temMaisClientesAdmin = typeof r.tem_mais === 'boolean'
      ? r.tem_mais && novos.length > 0 && !!cursorClientesAdmin
      : listaClientesAdmin.length < totalClientesAdmin;
    atualizarContadorTabClientes(r.total_geral ?? r.total);
    renderAdminClientes();
    assinaturaClientesAdmin = JSON.stringify([
      document.getElementById('busca-clientes-admin')?.value.trim() || '',
      totalClientesAdmin, r.total_geral ?? null, temMaisClientesAdmin,
      listaClientesAdmin, clienteAbertoAdmin, detalheClienteAdmin]);
  } finally {
    if (restaurar) restaurar();
  }
}

// Aba Clientes aberta acompanha o outro aparelho no ciclo de
// ~1min: recarrega as páginas já abertas e o detalhe aberto (com
// as páginas de pedidos dele), preservando busca, rolagem e foco.
// Sem mudança (assinatura), não redesenha nem engole clique.
async function recarregarAdminClientesAbertos() {
  // Captura o estado que esta recarga representa: se no meio da rede
  // o lojista abrir/fechar outro cliente, mudar a busca, abrir mais
  // páginas/pedidos ou sair da conta, a resposta velha é descartada
  // — sem isso o detalhe de um cliente aparecia embaixo do nome de
  // outro (e lista/contador voltavam) até o próximo ciclo.
  const token = tokenAdmin();
  const busca = document.getElementById('busca-clientes-admin')?.value.trim() || '';
  const abertoId = clienteAbertoAdmin;
  const detalheCapturado = detalheClienteAdmin;
  const seqLista = seqClientesAdmin;
  const seqDetalhe = seqDetalheClienteAdmin;
  const cursorCapturado = cursorClientesAdmin;
  const tamanhoCapturado = listaClientesAdmin.length;
  const aindaVale = () => tokenAdmin() === token
    && seqClientesAdmin === seqLista
    && seqDetalheClienteAdmin === seqDetalhe
    && clienteAbertoAdmin === abertoId
    && detalheClienteAdmin === detalheCapturado
    && cursorClientesAdmin === cursorCapturado
    && listaClientesAdmin.length === tamanhoCapturado
    && (document.getElementById('busca-clientes-admin')?.value.trim() || '') === busca;
  const alvo = Math.max(LOTE_CLIENTES_ADMIN, listaClientesAdmin.length);
  const novaLista = [];
  let cursor = null;
  let total = 0;
  let totalGeral = null;
  let temMais = false;
  do {
    const params = new URLSearchParams({ por_pagina: String(LOTE_CLIENTES_ADMIN) });
    if (cursor) params.set('depois_de', cursor);
    else params.set('pagina', '1');
    if (busca) params.set('busca', busca);
    const r = await api('/api/admin/clientes?' + params.toString(), { token });
    if (!aindaVale()) return false;
    const conhecidos = new Set(novaLista.map((c) => c.id));
    novaLista.push(...(r.clientes || []).filter((c) => !conhecidos.has(c.id)));
    total = r.total ?? novaLista.length;
    totalGeral = r.total_geral ?? totalGeral;
    cursor = r.proximo_cursor || null;
    temMais = !!r.tem_mais && !!cursor;
  } while (temMais && novaLista.length < alvo);
  // Detalhe aberto não some porque um cadastro novo empurrou o
  // cliente para fora das páginas já abertas: continua buscando
  // páginas até achar quem está aberto (teto folgado de páginas
  // extras; se não achar, fecha avisando abaixo).
  let paginasExtras = 0;
  while (temMais && (novaLista.length < alvo
      || (abertoId != null && paginasExtras < 20
        && !novaLista.some((c) => c.id === abertoId)))) {
    if (novaLista.length >= alvo) paginasExtras++;
    const params = new URLSearchParams({ por_pagina: String(LOTE_CLIENTES_ADMIN) });
    if (cursor) params.set('depois_de', cursor);
    else params.set('pagina', '1');
    if (busca) params.set('busca', busca);
    const r = await api('/api/admin/clientes?' + params.toString(), { token });
    if (!aindaVale()) return false;
    const conhecidos = new Set(novaLista.map((c) => c.id));
    novaLista.push(...(r.clientes || []).filter((c) => !conhecidos.has(c.id)));
    total = r.total ?? novaLista.length;
    totalGeral = r.total_geral ?? totalGeral;
    cursor = r.proximo_cursor || null;
    temMais = !!r.tem_mais && !!cursor;
  }
  let novoDetalhe = detalheCapturado;
  if (abertoId != null) {
    const alvoPedidos = Math.max(1,
      (detalheCapturado?.pedidos || []).length);
    try {
      let detalhe = await api(`/api/admin/clientes/${abertoId}`, { token });
      if (!aindaVale()) return false;
      while (detalhe.pedidos_tem_mais
          && (detalhe.pedidos || []).length < alvoPedidos
          && detalhe.pedidos_proximo_cursor != null) {
        const mais = await api(
          `/api/admin/clientes/${abertoId}?pedidos_antes_de=${detalhe.pedidos_proximo_cursor}`,
          { token });
        if (!aindaVale()) return false;
        const conhecidos = new Set((detalhe.pedidos || []).map((p) => p.id));
        detalhe = {
          ...mais,
          pedidos: (detalhe.pedidos || [])
            .concat((mais.pedidos || []).filter((p) => !conhecidos.has(p.id))),
        };
      }
      novoDetalhe = detalhe;
    } catch (e) {
      if (!aindaVale()) return false;
      if (e && e.status === 404) {
        // Cliente sumiu do cadastro: fecha o detalhe.
        clienteAbertoAdmin = null;
        novoDetalhe = null;
        seqDetalheClienteAdmin++;
      } else throw e;
    }
  }
  if (!aindaVale() && clienteAbertoAdmin !== null) return false;
  if (abertoId != null && clienteAbertoAdmin === abertoId
      && !novaLista.some((c) => c.id === abertoId)) {
    // Não coube nem buscando páginas extras (ou saiu do filtro):
    // fecha o detalhe AVISANDO, nunca aberto invisível sem Fechar.
    clienteAbertoAdmin = null;
    novoDetalhe = null;
    seqDetalheClienteAdmin++;
    toast('O cliente que estava aberto saiu desta lista (cadastro novo ou busca). O detalhe foi fechado; busque pelo nome para abrir de novo.', false, 9000);
  }
  const assinatura = JSON.stringify(
    [busca, total, totalGeral, temMais, novaLista, clienteAbertoAdmin, novoDetalhe]);
  atualizarContadorTabClientes(totalGeral ?? total);
  if (assinatura === assinaturaClientesAdmin) return true;
  assinaturaClientesAdmin = assinatura;
  const rolagem = window.scrollY;
  listaClientesAdmin = novaLista;
  totalClientesAdmin = total;
  cursorClientesAdmin = cursor;
  temMaisClientesAdmin = temMais;
  detalheClienteAdmin = novoDetalhe;
  renderAdminClientes();
  window.scrollTo(0, rolagem);
  return true;
}

async function mostrarMaisAdminClientes(botao) {
  if (!temMaisClientesAdmin || !cursorClientesAdmin) return;
  const seq = seqClientesAdmin;
  const cursorAntes = cursorClientesAdmin;
  try { await carregarAdminClientes(false, botao); } catch (e) {
    if (seq === seqClientesAdmin) {
      cursorClientesAdmin = cursorAntes;
      toast('Não consegui carregar mais clientes agora. Tente de novo.');
    }
  }
}

// Endereço do cadastro numa linha só, só com o que foi preenchido.
function enderecoClienteAdmin(c) {
  const rua = [c.endereco, c.numero].filter(Boolean).join(', ');
  const partes = [rua, c.complemento, c.bairro, c.cidade,
    c.cep ? `CEP ${formatarCepCliente(c.cep)}` : '']
    .filter((parte) => parte && String(parte).trim());
  return partes.join(' - ');
}

function renderDetalheClienteAdmin() {
  const detalhe = detalheClienteAdmin;
  if (!detalhe) {
    return '<p class="muted small cliente-admin-carregando">'
      + '<span class="spinner" aria-hidden="true"></span>Carregando os pedidos…</p>';
  }
  const c = detalhe.cliente || {};
  const endereco = enderecoClienteAdmin(c);
  const pedidos = detalhe.pedidos || [];
  const cabecalho = `
    <p class="cliente-admin-dados">
      <strong>${esc(c.nome)}</strong><br>
      <small>${esc(formatarTelefone(c.telefone))} · ${esc(c.email)}</small><br>
      <small>${endereco ? esc(endereco) : 'Endereço não informado no cadastro.'}</small>
      ${c.ponto_referencia ? `<br><small>Ponto de referência: ${esc(c.ponto_referencia)}</small>` : ''}
      <br><small class="muted">Cliente desde ${esc(fmtData(c.criado_em))} · ${c.total_pedidos} ${c.total_pedidos === 1 ? 'pedido' : 'pedidos'} · ${fmt(c.total_gasto)} no total (sem cancelados)</small>
    </p>`;
  if (!pedidos.length) {
    return cabecalho
      + '<p class="muted small">Este cliente ainda não fez nenhum pedido com a conta.</p>';
  }
  const listaPedidos = pedidos.map((p) => `
    <div class="pedido-cliente-admin">
      <strong>Pedido #${p.id}</strong> — <span class="status ${esc(p.status)}">${esc(rotuloStatusPedido(p.status))}</span>
      <small class="muted"> · ${esc(fmtDataHora(p.criado_em))} · ${p.tipo_entrega === 'retirada' ? 'Retirada na loja' : 'Entrega'} · ${esc(p.pagamento)}${p.troco_para != null ? ` · ${esc(textoTrocoPedido(p))}` : ''}</small>
      <ul class="pedido-itens">${(p.itens || []).map((i) => `<li>${i.quantidade}x ${esc(nomeItemPedido(i))} — ${fmt(i.preco * i.quantidade)}</li>`).join('')}</ul>
      <small>Total do pedido: <strong>${fmt(p.total)}</strong></small>
    </div>`).join('');
  const mostrarMais = detalhe.pedidos_tem_mais
    ? `<div class="mostrar-mais"><p class="muted small">Mostrando ${pedidos.length} de ${detalhe.pedidos_total} pedidos</p>
       <button type="button" class="btn-ver-mais" data-mostrar-mais-pedidos-cliente data-foco-admin="mostrar-mais-pedidos-cliente" onclick="mostrarMaisPedidosClienteAdmin(this)">Mostrar mais pedidos</button></div>`
    : '';
  return cabecalho + listaPedidos + mostrarMais;
}

function renderAdminClientes() {
  const focoAdmin = capturarFocoAdmin('lista-clientes-admin');
  const contador = document.getElementById('contador-clientes-admin');
  if (contador) {
    contador.textContent = totalClientesAdmin
      ? `${listaClientesAdmin.length} de ${totalClientesAdmin}` : '';
  }
  const buscando = document.getElementById('busca-clientes-admin')?.value.trim();
  document.getElementById('lista-clientes-admin').innerHTML =
    listaClientesAdmin.length === 0
      ? (buscando
        ? '<p class="empty empty-compact">Nenhum cliente com essa busca.<br><span class="small">Confira o nome, telefone ou e-mail, ou limpe a busca para ver todos.</span></p>'
        : '<p class="empty empty-compact">Nenhum cliente cadastrado ainda.<br><span class="small">Quando alguém criar conta na loja, aparece aqui.</span></p>')
      : listaClientesAdmin.map((c) => {
        const aberto = clienteAbertoAdmin === c.id;
        return `
      <div class="item-lista cliente-admin-item">
        <div class="item-info">
          <button type="button" class="cliente-admin-cabecalho"
            data-foco-admin="cliente-${c.id}"
            data-cliente-admin-id="${c.id}"
            aria-expanded="${aberto ? 'true' : 'false'}"
            aria-controls="detalhe-cliente-admin-${c.id}"
            onclick="abrirClienteAdmin(${Number(c.id)})">
            <strong>${esc(c.nome)}</strong><br>
            <small class="muted">${esc(formatarTelefone(c.telefone))} · ${esc(c.email)}${c.cidade ? ` · ${esc(c.cidade)}` : ''}</small><br>
            <small class="muted">Cliente desde ${esc(fmtData(c.criado_em))} · ${c.total_pedidos} ${c.total_pedidos === 1 ? 'pedido' : 'pedidos'}${c.total_pedidos ? ` · ${fmt(c.total_gasto)} no total` : ''}${c.ultimo_pedido_em ? ` · último pedido em ${esc(fmtData(c.ultimo_pedido_em))}` : ''}</small>
          </button>
          <div class="cliente-admin-detalhe" id="detalhe-cliente-admin-${c.id}"${aberto ? '' : ' hidden'}>${aberto ? renderDetalheClienteAdmin() : ''}</div>
        </div>
        <div class="acoes">
          <button type="button" class="btn-small" data-foco-admin="ver-cliente-${c.id}" aria-expanded="${aberto ? 'true' : 'false'}"
            aria-controls="detalhe-cliente-admin-${c.id}"
            onclick="abrirClienteAdmin(${Number(c.id)})">${aberto ? 'Fechar' : 'Ver pedidos'}</button>
        </div>
      </div>`;
      }).join('')
      + (temMaisClientesAdmin
        ? `<div class="mostrar-mais"><p class="muted small">Mostrando ${listaClientesAdmin.length} de ${totalClientesAdmin} clientes</p>
           <button type="button" class="btn-ver-mais" data-foco-admin="mostrar-mais-clientes" onclick="mostrarMaisAdminClientes(this)">Mostrar mais clientes</button></div>`
        : '');
  restaurarFocoAdmin(focoAdmin);
}

function focarCabecalhoClienteAdmin(id) {
  document.querySelector(`.cliente-admin-cabecalho[data-cliente-admin-id="${id}"]`)
    ?.focus({ preventScroll: true });
}

// Clicar abre o detalhe; clicar de novo (ou em outro cliente)
// fecha/troca. Resposta de clique antigo não desenha por cima do
// cliente aberto agora (seq), igual às outras listas do painel.
async function abrirClienteAdmin(id) {
  if (clienteAbertoAdmin === id) {
    clienteAbertoAdmin = null;
    detalheClienteAdmin = null;
    seqDetalheClienteAdmin++;
    renderAdminClientes();
    focarCabecalhoClienteAdmin(id);
    return;
  }
  clienteAbertoAdmin = id;
  detalheClienteAdmin = null;
  const seq = ++seqDetalheClienteAdmin;
  renderAdminClientes();
  focarCabecalhoClienteAdmin(id);
  try {
    const detalhe = await api(`/api/admin/clientes/${id}`,
      { token: tokenAdmin() });
    if (seq !== seqDetalheClienteAdmin || clienteAbertoAdmin !== id) return;
    detalheClienteAdmin = detalhe;
    renderAdminClientes();
    focarCabecalhoClienteAdmin(id);
  } catch (e) {
    if (seq !== seqDetalheClienteAdmin || clienteAbertoAdmin !== id) return;
    clienteAbertoAdmin = null;
    detalheClienteAdmin = null;
    renderAdminClientes();
    focarCabecalhoClienteAdmin(id);
    toast(e.status === 404
      ? 'Este cliente não está mais no cadastro. A lista foi mantida como estava.'
      : 'Não consegui carregar os pedidos deste cliente agora. Toque nele de novo para tentar outra vez.');
  }
}

async function mostrarMaisPedidosClienteAdmin(botao) {
  const detalhe = detalheClienteAdmin;
  if (!detalhe || !detalhe.pedidos_tem_mais || clienteAbertoAdmin == null) return;
  const id = clienteAbertoAdmin;
  const seq = seqDetalheClienteAdmin;
  // Cursor pelo id do último pedido mostrado: pedido novo entre
  // páginas não repete nem esconde nenhum.
  const cursor = detalhe.pedidos_proximo_cursor
    ?? ((detalhe.pedidos || []).length
      ? detalhe.pedidos[detalhe.pedidos.length - 1].id : null);
  if (cursor == null) return;
  const tinhaFoco = !!botao && document.activeElement === botao;
  const restaurar = botao ? botaoCarregando(botao, 'Carregando…') : null;
  try {
    const r = await api(
      `/api/admin/clientes/${id}?pedidos_antes_de=${cursor}`,
      { token: tokenAdmin() });
    if (seq !== seqDetalheClienteAdmin || clienteAbertoAdmin !== id) return;
    const conhecidos = new Set((detalhe.pedidos || []).map((p) => p.id));
    detalheClienteAdmin = {
      ...r,
      pedidos: (detalhe.pedidos || [])
        .concat((r.pedidos || []).filter((p) => !conhecidos.has(p.id))),
    };
    renderAdminClientes();
    // O redesenho troca o botão: devolve o foco (só se o teclado
    // estava nele) para o novo "Mostrar mais pedidos" (ou para o
    // cabeçalho do cliente, quando os pedidos acabaram).
    if (tinhaFoco && (!document.activeElement
        || document.activeElement === document.body)) {
      const novoBotao = document.querySelector(
        '[data-mostrar-mais-pedidos-cliente]');
      if (novoBotao) novoBotao.focus({ preventScroll: true });
      else focarCabecalhoClienteAdmin(id);
    }
  } catch (e) {
    if (seq === seqDetalheClienteAdmin) {
      toast('Não consegui carregar mais pedidos agora. Tente de novo.');
    }
  } finally {
    if (restaurar) restaurar();
  }
}

// ---------------------------------------------------------------------------
// Configurações e Meu perfil sem perder edição nem desfazer outro
// aparelho: ao abrir, a tela guarda os valores lidos (`...Lida`); ao
// salvar, manda esses valores como `esperado` e o servidor recusa
// (409) se o banco já mudou — a tela avisa e recarrega com o atual.
// Trocar de aba com edição não salva guarda o rascunho (com o
// esperado original) e a volta restaura o digitado.
// ---------------------------------------------------------------------------
let configAdminLida = null;
let rascunhoConfigAdmin = null;
let perfilAdminLido = null;
let rascunhoPerfilAdmin = null;
// Rascunho do Adicionar lojista (nome/e-mail/celular; senha nunca):
// F5 e Sair não apagam o formulário em silêncio, igual às outras abas.
let rascunhoEquipeAdmin = null;
let abaAdminAtual = null;
// Trava de sequência de Equipe/Configurações/Meu perfil, igual às
// outras abas: abrir a aba duas vezes (ou o ciclo de 1min junto)
// não deixa a resposta velha, que chegou depois, sobrescrever a
// nova nem o campo que o lojista digitou enquanto esperava.
// Salvar também avança a sequência: carga em voo de antes do
// salvamento não desfaz o que acabou de salvar.
let seqEquipeAdmin = 0;
let seqConfigAdmin = 0;
let seqPerfilAdmin = 0;
// Sequência própria das pausas: o ciclo de ~1min que busca as
// pausas não pode reaplicar lista velha por cima de criar/cancelar
// que terminou enquanto ele estava em voo (desfazia na tela).
// Criar/cancelar/salvar/carregar avançam a sequência; só a busca
// mais nova aplica o que trouxe.
let seqPausasConfig = 0;
// Pausas lidas mesmo sem a leitura inicial de Configurações ter
// dado certo: sem isto, criar pausa mandava esperado vazio,
// levava 409, a recuperação buscava a lista mas não guardava em
// lugar nenhum e o próximo criar repetia o 409 para sempre.
let pausasConfigLidas = null;
// Como a tela de Configurações/Meu perfil nasce (antes de qualquer
// leitura): é contra isto que se sabe o que foi digitado quando a
// abertura da aba falhou e ainda não há esperado nenhum.
let valoresIniciaisConfigAdmin = null;
let valoresIniciaisPerfilAdmin = null;
// Rascunho de Configurações/Meu perfil na sessão do navegador,
// igual ao do checkout: F5 ou fechar e reabrir a aba na mesma
// sessão não apaga a edição não salva em silêncio. Sem senha
// nenhuma (os valores guardados nunca incluem senha), preso à
// conta que digitou e apagado ao sair — outro lojista neste
// aparelho não herda o rascunho do anterior.
const CHAVE_RASCUNHO_ADMIN = 'rascunho_config_perfil_admin';
// `autoritativo` diz qual rascunho a memória conhece de verdade
// agora ('config' ou 'perfil'): o outro, se só existe na sessão
// (F5 e o lojista abriu a outra aba primeiro), é preservado em
// vez de apagado pela gravação. Sem autoritativo, a memória manda
// nos dois (limpeza depois de salvar/recusar).
function gravarRascunhosAdminSessao(autoritativo = null) {
  try {
    let config = rascunhoConfigAdmin;
    let perfil = rascunhoPerfilAdmin;
    let equipe = rascunhoEquipeAdmin;
    if (autoritativo) {
      let dados = null;
      try {
        dados = JSON.parse(sessionStorage.getItem(CHAVE_RASCUNHO_ADMIN) || 'null');
      } catch (e) { dados = null; }
      const contaId = (adminEuGuardado() || {}).id ?? null;
      if (dados && dados.conta_id === contaId && contaId != null
          && Date.now() - Number(dados.quando) <= 24 * 60 * 60 * 1000) {
        if (autoritativo === 'perfil' && !config) config = dados.config || null;
        if (autoritativo === 'config' && !perfil) perfil = dados.perfil || null;
        if (autoritativo !== 'equipe' && !equipe) equipe = dados.equipe || null;
        if (autoritativo === 'equipe') {
          if (!config) config = dados.config || null;
          if (!perfil) perfil = dados.perfil || null;
        }
      }
    }
    if (!config && !perfil && !equipe) {
      sessionStorage.removeItem(CHAVE_RASCUNHO_ADMIN);
      return;
    }
    sessionStorage.setItem(CHAVE_RASCUNHO_ADMIN, JSON.stringify({
      conta_id: (adminEuGuardado() || {}).id ?? null,
      quando: Date.now(),
      config,
      perfil,
      equipe,
    }));
  } catch (e) { /* sem sessionStorage: vale o rascunho em memória */ }
}
function restaurarRascunhosAdminSessao() {
  let dados = null;
  try {
    dados = JSON.parse(sessionStorage.getItem(CHAVE_RASCUNHO_ADMIN) || 'null');
  } catch (e) { dados = null; }
  if (!dados || typeof dados !== 'object') return;
  const contaId = (adminEuGuardado() || {}).id ?? null;
  // Rascunho digitado sem leitura inicial (aba falhou ao abrir)
  // também vale: esperado null + sem_leitura + campos alterados.
  const vale = (r) => r && typeof r === 'object'
    && r.valores && typeof r.valores === 'object'
    && ((r.esperado && typeof r.esperado === 'object')
      || (r.sem_leitura && Array.isArray(r.alterados)));
  if (contaId == null || dados.conta_id !== contaId
      || !Number.isFinite(Number(dados.quando))
      || Date.now() - Number(dados.quando) > 24 * 60 * 60 * 1000) {
    // Rascunho de outra conta (ou velho demais) não volta: apaga.
    try { sessionStorage.removeItem(CHAVE_RASCUNHO_ADMIN); } catch (e) { /* segue */ }
    return;
  }
  if (!rascunhoConfigAdmin && vale(dados.config)) {
    rascunhoConfigAdmin = dados.config;
  }
  if (!rascunhoPerfilAdmin && vale(dados.perfil)) {
    rascunhoPerfilAdmin = dados.perfil;
  }
  if (!rascunhoEquipeAdmin && dados.equipe
      && typeof dados.equipe === 'object'
      && ['nome', 'email', 'telefone'].every(
        (campo) => typeof (dados.equipe[campo] ?? '') === 'string')) {
    rascunhoEquipeAdmin = dados.equipe;
  }
}
// Captura o Adicionar lojista digitado (sem senha nenhuma) e
// devolve o rascunho à tela quando os campos estão vazios: F5 no
// meio, sessão expirada e voltar à aba não perdem o digitado.
function capturarRascunhoEquipeAdmin() {
  if (!tokenAdmin()) return rascunhoEquipeAdmin;
  const valores = {
    nome: document.getElementById('eq-nome')?.value || '',
    email: document.getElementById('eq-email')?.value || '',
    telefone: telefoneDoCampo('eq-telefone'),
  };
  rascunhoEquipeAdmin = (valores.nome.trim() || valores.email.trim()
    || valores.telefone) ? valores : null;
  gravarRascunhosAdminSessao('equipe');
  return rascunhoEquipeAdmin;
}
function aplicarRascunhoEquipeAdmin() {
  if (!rascunhoEquipeAdmin) return;
  const campoNome = document.getElementById('eq-nome');
  const campoEmail = document.getElementById('eq-email');
  const campoTelefone = document.getElementById('eq-telefone');
  if (!campoNome || !campoEmail || !campoTelefone) return;
  if (campoNome.value.trim() || campoEmail.value.trim()
      || campoTelefone.value.trim()) return; // digitado manda
  campoNome.value = rascunhoEquipeAdmin.nome || '';
  campoEmail.value = rascunhoEquipeAdmin.email || '';
  preencherTelefone('eq-telefone', rascunhoEquipeAdmin.telefone || '');
}
// Digitar em Configurações/Meu perfil já guarda o rascunho (em
// memória + sessão), sem esperar trocar de aba: é o F5 no meio da
// edição que não pode perder o digitado.
// Rascunho do formulário de produto, da nova categoria e das
// edições em massa (Produtos e Categorias) na sessão, igual ao de
// Configurações/Perfil: F5 no meio da maior digitação do painel
// (produto com opções) não apaga tudo calado. Preso à conta,
// apagado ao sair; a FOTO escolhida não pode voltar (o navegador
// não guarda arquivo) e a restauração avisa para escolher de novo.
const CHAVE_RASCUNHO_PRODUTOS_ADMIN = 'rascunho_produtos_admin';
let rascunhoProdutosAdminMemoria = null;
let iconeNovaCategoriaPendenteAdmin = null;
function valoresFormProdutoAdmin() {
  const arquivo = document.getElementById('prod-imagem')?.files[0];
  return {
    id: document.getElementById('prod-id').value,
    versao: versaoProdutoEditando,
    titulo: document.getElementById('form-produto-titulo').textContent,
    nome: document.getElementById('prod-nome').value,
    descricao: document.getElementById('prod-descricao').value,
    preco_texto: document.getElementById('prod-preco').value,
    promo_texto: document.getElementById('prod-promo').value,
    promo_inicio: document.getElementById('prod-promo-inicio').value,
    promo_fim: document.getElementById('prod-promo-fim').value,
    categoria: document.getElementById('prod-categoria').value,
    categoria_nome: document.getElementById('prod-categoria')
      .selectedOptions[0]?.textContent || '',
    estoque: document.getElementById('prod-estoque').value,
    ativo: document.getElementById('prod-ativo').checked,
    remover_foto: removerFotoProduto,
    foto_nome: arquivo ? arquivo.name : '',
    // Endereço da foto atual (não o arquivo escolhido): no F5 a
    // miniatura e o botão Remover/Manter voltam junto do rascunho.
    imagem_atual: fotoAtualProdutoAdmin,
    imagem_atual_texto: document.getElementById('prod-imagem-atual').textContent,
    opcoes_originais: [...opcoesOriginaisProdutoAdmin],
    base_assinatura: assinaturaBaseFormProduto,
    variantes: [...document.querySelectorAll('#variantes-editor .variante-linha')]
      .map((linha) => ({
        id: linha.dataset.varianteId || '',
        rotulo: linha.querySelector('.var-rotulo').value,
        preco_texto: linha.querySelector('.var-preco').value,
        promo_texto: linha.querySelector('.var-promo').value,
        estoque: linha.querySelector('.var-estoque').value,
        promo_inicio: linha.querySelector('.var-promo-inicio').value,
        promo_fim: linha.querySelector('.var-promo-fim').value,
      })),
  };
}
function capturarRascunhosProdutosAdmin() {
  if (!tokenAdmin()) return rascunhoProdutosAdminMemoria;
  const contaId = (adminEuGuardado() || {}).id ?? null;
  if (contaId == null) return rascunhoProdutosAdminMemoria;
  const produto = formProdutoSujo() ? valoresFormProdutoAdmin() : null;
  const massaCampos = {
    categoria: document.getElementById('massa-categoria')?.value || '',
    ativo: document.getElementById('massa-ativo')?.value || '',
    preco: document.getElementById('massa-preco')?.value || '',
    estoque: document.getElementById('massa-estoque')?.value || '',
  };
  const massa = Object.values(massaCampos).some((v) => String(v).trim() !== '')
    ? { aberto: !document.getElementById('edicao-massa')?.hidden,
        campos: massaCampos,
        categoria_nome: document.getElementById('massa-categoria')
          ?.selectedOptions[0]?.textContent || '' }
    : null;
  const novaCategoria = {
    nome: document.getElementById('nova-categoria')?.value || '',
    icone: document.getElementById('nova-categoria-icone')?.value
      || iconeNovaCategoriaPendenteAdmin || 'paw',
    posicao: document.getElementById('nova-categoria-ordem')?.value || '',
  };
  const nova = novaCategoria.nome.trim() || novaCategoria.posicao.trim()
    || (novaCategoria.icone && novaCategoria.icone !== 'paw')
    ? novaCategoria : null;
  const massaCategoriaCampos = { ...camposMassaCategoriaAdmin };
  const massaCategoria = Object.values(massaCategoriaCampos)
    .some((v) => String(v).trim() !== '')
    ? { aberto: edicaoMassaCategoriaAberta, campos: massaCategoriaCampos,
        categoria_nome: categoriasAdmin.find(
          (c) => String(c.id) === massaCategoriaCampos.categoria)?.nome || '' }
    : null;
  const dados = (produto || massa || nova || massaCategoria)
    ? { conta_id: contaId, quando: Date.now(),
        produto, massa, nova_categoria: nova,
        massa_categoria: massaCategoria }
    : null;
  rascunhoProdutosAdminMemoria = dados;
  try {
    if (dados) {
      sessionStorage.setItem(
        CHAVE_RASCUNHO_PRODUTOS_ADMIN, JSON.stringify(dados));
    } else {
      sessionStorage.removeItem(CHAVE_RASCUNHO_PRODUTOS_ADMIN);
    }
  } catch (e) { /* sem sessionStorage: vale o rascunho em memória */ }
  return dados;
}
function restaurarRascunhosProdutosAdmin() {
  let dados = rascunhoProdutosAdminMemoria;
  if (!dados) {
    try {
      dados = JSON.parse(
        sessionStorage.getItem(CHAVE_RASCUNHO_PRODUTOS_ADMIN) || 'null');
    } catch (e) { dados = null; }
  }
  if (!dados || typeof dados !== 'object') return;
  const contaId = (adminEuGuardado() || {}).id ?? null;
  if (contaId == null || dados.conta_id !== contaId
      || !Number.isFinite(Number(dados.quando))
      || Date.now() - Number(dados.quando) > 24 * 60 * 60 * 1000) {
    try {
      sessionStorage.removeItem(CHAVE_RASCUNHO_PRODUTOS_ADMIN);
    } catch (e) { /* segue */ }
    rascunhoProdutosAdminMemoria = null;
    return;
  }
  rascunhoProdutosAdminMemoria = dados;
  const avisos = [];
  if (dados.produto && !formProdutoSujo()) {
    const v = dados.produto;
    document.getElementById('prod-id').value = v.id || '';
    versaoProdutoEditando = v.versao ?? null;
    document.getElementById('form-produto-titulo').textContent =
      v.titulo || 'Adicionar produto';
    document.getElementById('prod-nome').value = v.nome || '';
    document.getElementById('prod-descricao').value = v.descricao || '';
    document.getElementById('prod-preco').value = v.preco_texto || '';
    document.getElementById('prod-promo').value = v.promo_texto || '';
    document.getElementById('prod-promo-inicio').value = v.promo_inicio || '';
    document.getElementById('prod-promo-fim').value = v.promo_fim || '';
    const selCategoria = document.getElementById('prod-categoria');
    if (v.categoria
        && ![...selCategoria.options].some((o) => o.value === v.categoria)) {
      if (categoriasAdminCarregadas) {
        avisos.push(`a categoria "${v.categoria_nome || 'do rascunho'}" não existe mais e o produto ficou sem categoria — confira antes de salvar`);
        selCategoria.value = '';
      } else {
        // Lista de categorias ainda não carregou (rede caída): não
        // declara excluída nem perde a escolha — a categoria do
        // rascunho fica como opção escolhida e a conferência
        // acontece quando a lista carregar (se sumiu de verdade,
        // o aviso de excluída aparece aí).
        const opcao = document.createElement('option');
        opcao.value = v.categoria;
        opcao.textContent = v.categoria_nome || 'Categoria do rascunho';
        selCategoria.appendChild(opcao);
        selCategoria.value = v.categoria;
        avisos.push(`não deu para conferir a categoria "${v.categoria_nome || 'do rascunho'}" agora porque a lista de categorias não carregou — ela ficou escolhida, confira antes de salvar`);
      }
    } else {
      selCategoria.value = v.categoria || '';
    }
    document.getElementById('prod-estoque').value = v.estoque ?? '0';
    document.getElementById('prod-ativo').checked = v.ativo !== false;
    removerFotoProduto = !!v.remover_foto;
    document.getElementById('prod-imagem').value = '';
    fotoAtualProdutoAdmin = typeof v.imagem_atual === 'string'
      ? v.imagem_atual : '';
    opcoesOriginaisProdutoAdmin = Array.isArray(v.opcoes_originais)
      ? v.opcoes_originais.filter((r) => typeof r === 'string') : [];
    if (typeof v.imagem_atual === 'string') {
      // Miniatura + Remover/Manter voltam junto (antes só o texto
      // voltava e não havia como remover nem desfazer a remoção).
      mostrarFotoAtualProdutoAdmin();
    } else {
      document.getElementById('prod-imagem-atual').textContent =
        v.imagem_atual_texto || '';
    }
    renderEditorVariantes((v.variantes || []).map((opcao) => ({
      id: opcao.id || null,
      rotulo: opcao.rotulo,
      preco: parseDinheiroCliente(opcao.preco_texto),
      preco_promocional: parseDinheiroCliente(opcao.promo_texto),
      estoque: opcao.estoque === '' ? '' : Number(opcao.estoque),
      promo_inicio: opcao.promo_inicio,
      promo_fim: opcao.promo_fim,
    })));
    // Texto exato digitado nas opções (vírgula e tudo) de volta.
    document.querySelectorAll('#variantes-editor .variante-linha')
      .forEach((linha, i) => {
        const opcao = (v.variantes || [])[i];
        if (!opcao) return;
        linha.querySelector('.var-preco').value = opcao.preco_texto || '';
        linha.querySelector('.var-promo').value = opcao.promo_texto || '';
        linha.querySelector('.var-estoque').value = opcao.estoque ?? '';
      });
    assinaturaBaseFormProduto = v.base_assinatura ?? null;
    atualizarPreviasDinheiro();
    if (v.foto_nome) {
      avisos.push(`a foto "${v.foto_nome}" que você tinha escolhido não volta sozinha — escolha a foto de novo antes de salvar`);
    }
  }
  if (dados.massa) {
    const campos = dados.massa.campos || {};
    const massaVazia = ['massa-categoria', 'massa-ativo', 'massa-preco',
      'massa-estoque'].every(
      (id) => !(document.getElementById(id)?.value || '').trim());
    if (massaVazia) {
      const sel = document.getElementById('massa-categoria');
      if (campos.categoria
          && ![...sel.options].some((o) => o.value === campos.categoria)) {
        if (categoriasAdminCarregadas) {
          avisos.push(`a categoria "${dados.massa.categoria_nome || 'da edição em massa'}" não existe mais e ela ficou em "Manter a categoria"`);
          sel.value = '';
        } else {
          const opcao = document.createElement('option');
          opcao.value = campos.categoria;
          opcao.textContent = dados.massa.categoria_nome
            || 'Categoria do rascunho';
          sel.appendChild(opcao);
          sel.value = campos.categoria;
          avisos.push(`não deu para conferir a categoria "${dados.massa.categoria_nome || 'da edição em massa'}" agora porque a lista de categorias não carregou — ela ficou escolhida, confira antes de aplicar`);
        }
      } else {
        sel.value = campos.categoria || '';
      }
      document.getElementById('massa-ativo').value = campos.ativo || '';
      document.getElementById('massa-preco').value = campos.preco || '';
      document.getElementById('massa-estoque').value = campos.estoque || '';
      if (dados.massa.aberto) {
        document.getElementById('edicao-massa').hidden = false;
      }
      atualizarPreviasDinheiro();
      avisos.push('os campos da edição em massa de Produtos voltaram, mas a seleção de produtos não — selecione de novo para aplicar');
    }
  }
  if (dados.nova_categoria) {
    const campoNome = document.getElementById('nova-categoria');
    if (campoNome && !campoNome.value.trim()) {
      campoNome.value = dados.nova_categoria.nome || '';
      document.getElementById('nova-categoria-ordem').value =
        dados.nova_categoria.posicao || '';
      const seletor = document.getElementById('nova-categoria-icone');
      if (seletor && seletor.options.length
          && [...seletor.options]
            .some((o) => o.value === dados.nova_categoria.icone)) {
        seletor.value = dados.nova_categoria.icone;
      } else {
        iconeNovaCategoriaPendenteAdmin = dados.nova_categoria.icone || null;
      }
    }
  }
  if (dados.massa_categoria) {
    const campos = dados.massa_categoria.campos || {};
    if (!Object.values(camposMassaCategoriaAdmin)
      .some((v) => String(v).trim() !== '')) {
      camposMassaCategoriaAdmin = {
        categoria: campos.categoria || '', ativo: campos.ativo || '',
        preco: campos.preco || '', estoque: campos.estoque || '',
      };
      if (camposMassaCategoriaAdmin.categoria
          && camposMassaCategoriaAdmin.categoria !== '__sem__'
          && categoriasAdminCarregadas
          && !categoriasAdmin.some(
            (c) => String(c.id) === camposMassaCategoriaAdmin.categoria)) {
        avisos.push(`a categoria "${dados.massa_categoria.categoria_nome || 'da edição em massa de Categorias'}" não existe mais e ela ficou em "Manter a categoria"`);
        camposMassaCategoriaAdmin.categoria = '';
      }
      edicaoMassaCategoriaAberta = !!dados.massa_categoria.aberto;
      avisos.push('os campos da edição em massa de Categorias voltaram, mas a seleção de produtos não — abra uma categoria e selecione de novo para aplicar');
    }
  }
  if (avisos.length) {
    toast(`Rascunho restaurado, mas ${avisos.join('; ')}.`, false, 12000);
  }
}
function iniciarRascunhoAdminSessao() {
  // Seletor de ícone da nova categoria nasce preenchido, sem
  // esperar a aba Categorias carregar: com a rede caída ele ficava
  // vazio, criar categoria usava 'paw' calado e o ícone do
  // rascunho F5 se perdia.
  const seletorIconeNova = document.getElementById('nova-categoria-icone');
  if (seletorIconeNova && !seletorIconeNova.options.length) {
    seletorIconeNova.innerHTML = opcoesIconeCategoria('paw');
  }
  valoresIniciaisConfigAdmin = valoresConfigAdminDaTela();
  valoresIniciaisPerfilAdmin = valoresPerfilAdminDaTela();
  renderHorarioFuncionamentoConfig();
  const abaConfig = document.getElementById('aba-config');
  if (abaConfig) {
    const guardar = () => capturarRascunhoConfigAdmin();
    abaConfig.addEventListener('input', guardar);
    abaConfig.addEventListener('change', guardar);
    // Enter num liga/desliga ou opção (pagamento, dia, feriado)
    // não salva as configurações inteiras: quem liga/desliga pelo
    // teclado usa Espaço; Enter aqui era salvamento sem querer.
    abaConfig.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing) return;
      const alvo = e.target;
      if (alvo && (alvo.type === 'checkbox' || alvo.type === 'radio')
          && !alvo.closest('#painel-horario-pausas')) {
        e.preventDefault();
      }
    });
  }
  const abaPerfil = document.getElementById('aba-perfil');
  if (abaPerfil) {
    const guardar = () => capturarRascunhoPerfilAdmin();
    abaPerfil.addEventListener('input', guardar);
    abaPerfil.addEventListener('change', guardar);
  }
  const abaProdutos = document.getElementById('aba-produtos');
  if (abaProdutos) {
    const guardar = (e) => {
      if (e.target.closest('#form-produto, #edicao-massa')) {
        capturarRascunhosProdutosAdmin();
      }
    };
    abaProdutos.addEventListener('input', guardar);
    abaProdutos.addEventListener('change', guardar);
  }
  // Enter dentro da aba Pausas (rádio, data/hora, motivo) NÃO
  // salva as configurações: leva o foco ao botão de agendar.
  const painelPausas = document.getElementById('painel-horario-pausas');
  if (painelPausas) {
    painelPausas.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing) return;
      const alvo = e.target;
      if (!alvo || alvo.closest('button')) return;
      if (alvo.tagName !== 'INPUT' && alvo.tagName !== 'SELECT'
          && alvo.tagName !== 'TEXTAREA') return;
      e.preventDefault();
      document.getElementById('btn-criar-pausa')?.focus();
    });
  }
  const abaEquipe = document.getElementById('aba-equipe');
  if (abaEquipe) {
    const guardar = (e) => {
      if (['eq-nome', 'eq-email', 'eq-telefone'].includes(e.target.id)
          || e.target.dataset?.telefonePara === 'eq-telefone') {
        capturarRascunhoEquipeAdmin();
      }
    };
    abaEquipe.addEventListener('input', guardar);
    abaEquipe.addEventListener('change', guardar);
  }
  const abaCategorias = document.getElementById('aba-categorias');
  if (abaCategorias) {
    const guardar = (e) => {
      if (e.target.closest('.form-nova-categoria, #edicao-massa-categoria')) {
        capturarRascunhosProdutosAdmin();
      }
    };
    abaCategorias.addEventListener('input', guardar);
    abaCategorias.addEventListener('change', guardar);
  }
}
let solicitacoesAdmin = { itens: [], total: 0, temMais: false, cursor: null };
let assinaturaEquipeAdmin = ''; // lista igual não redesenha no ciclo

// ---------------------------------------------------------------------------
// Horário de funcionamento interativo (redesenho estilo iFood,
// 26/12/2026): abas Horários / Pausas / Feriados dentro de
// Configurações. Horários é a lista dos dias da semana
// (Aberta/Fechada), cada dia clicável com liga/desliga e seletores
// de horário de entrega e retirada separados. Feriados lista as
// datas conhecidas (feriados nacionais, pontos facultativos e
// vésperas deste ano e do próximo, mais as já cadastradas) para
// fechar, abrir no horário normal ou abrir algumas horas, sem
// digitar data — o botão discreto "Outra data" no fim da lista
// abre o mesmo editor para uma data avulsa fora da lista (ex.:
// reforma numa terça), decisão do dono em 26/12/2026. Pausas
// cria/cancela a pausa temporária na hora
// (não espera o "Salvar configurações"). O estado editado vive
// aqui e entra no rascunho/salvamento de Configurações igual aos
// outros campos; só o administrador total altera (lojista comum
// vê, com os controles desligados).
// ---------------------------------------------------------------------------
let horariosConfigEstado = normalizarHorariosCliente(null);
let datasFechadasConfigEstado = normalizarDatasFechadasCliente(null);
let especiaisConfigEstado = normalizarHorariosEspeciaisCliente(null);
let abaHorarioConfigAtual = 'horarios';
let diaHorarioAbertoConfig = null;
let feriadoAbertoConfig = null;
let feriadoEdicaoConfig = null;
// Data avulsa escolhida no botão "Outra data" e ainda não aplicada:
// entra na lista só para abrir o editor de sempre; aplicar
// fechada/algumas horas cadastra de verdade, cancelar ou aplicar
// "horário normal" tira a linha (nada fica gravado).
let outraDataPendenteConfig = null;
let formularioOutraDataAbertoConfig = false;
const ultimosPeriodosConfig = { entrega: {}, retirada: {} };
const ORDEM_DIAS_CONFIG = [1, 2, 3, 4, 5, 6, 0]; // segunda a domingo
function ehTotalConfig() {
  return (adminEuGuardado() || {}).papel === 'total';
}
function nomeDiaConfig(dia) {
  const nome = DIAS_SEMANA_CLIENTE[dia];
  return nome.charAt(0).toUpperCase() + nome.slice(1);
}
function copiaProfundaConfig(valor) {
  return JSON.parse(JSON.stringify(valor));
}
function abaHorarioConfig(aba, focar = false) {
  if (!['horarios', 'pausas', 'feriados'].includes(aba)) return;
  abaHorarioConfigAtual = aba;
  for (const nome of ['horarios', 'pausas', 'feriados']) {
    const botao = document.getElementById(`tab-horario-${nome}`);
    const painel = document.getElementById(`painel-horario-${nome}`);
    if (!botao || !painel) continue;
    const ativa = nome === aba;
    botao.classList.toggle('ativa', ativa);
    botao.setAttribute('aria-selected', String(ativa));
    botao.tabIndex = ativa ? 0 : -1;
    painel.hidden = !ativa;
    if (ativa && focar) botao.focus();
  }
  if (aba === 'pausas') renderPausaConfig();
  // Resumo de feriado "horário normal" acompanha a hora do dia:
  // entrar na aba redesenha com os horários atuais, preservando a
  // edição de feriado aberta (estado, não DOM).
  if (aba === 'feriados') renderFeriadosConfig();
  capturarRascunhoConfigAdmin();
}
// Setas/Home/End entre as abas, igual às abas do lojista.
function teclasAbaHorarioConfig(event) {
  const abas = ['horarios', 'pausas', 'feriados'];
  const atual = abas.indexOf(abaHorarioConfigAtual);
  let destino = null;
  if (event.key === 'ArrowRight') destino = abas[(atual + 1) % abas.length];
  else if (event.key === 'ArrowLeft') {
    destino = abas[(atual - 1 + abas.length) % abas.length];
  } else if (event.key === 'Home') destino = abas[0];
  else if (event.key === 'End') destino = abas[abas.length - 1];
  if (!destino) return;
  event.preventDefault();
  abaHorarioConfig(destino, true);
}
function periodoPadraoConfig(tipo, dia) {
  if (dia === 6) return tipo === 'entrega' ? ['08:00', '12:00'] : ['08:00', '13:00'];
  if (dia === 0) return ['08:00', '12:00'];
  return tipo === 'entrega' ? ['08:00', '18:00'] : ['08:00', '18:30'];
}
function resumoTipoConfig(tipo, periodo) {
  const rotulo = tipo === 'entrega' ? 'Entrega' : 'Retirada';
  if (!periodo) return `${rotulo} fechada`;
  if (!periodo[0] || !periodo[1]) return `${rotulo} com horário incompleto`;
  return `${rotulo} ${textoPeriodoCliente(periodo)}`;
}
function chipDiaConfig(dia) {
  const entrega = horariosConfigEstado.entrega.dias[dia];
  const retirada = horariosConfigEstado.retirada.dias[dia];
  if (entrega && retirada) return { texto: 'Aberta', classe: 'aberta' };
  if (entrega) return { texto: 'Só entrega', classe: 'parcial' };
  if (retirada) return { texto: 'Só retirada', classe: 'parcial' };
  return { texto: 'Fechada', classe: 'fechada' };
}
function editorTipoDiaConfig(tipo, dia) {
  const periodo = horariosConfigEstado[tipo].dias[dia];
  const lembrado = ultimosPeriodosConfig[tipo][dia]
    || periodoPadraoConfig(tipo, dia);
  const inicio = periodo ? periodo[0] : lembrado[0];
  const fim = periodo ? periodo[1] : lembrado[1];
  const rotulo = tipo === 'entrega' ? 'Entrega' : 'Retirada';
  const desligado = !ehTotalConfig();
  return `<div class="editor-tipo-horario">
      <label class="check interruptor"><input type="checkbox" id="hor-${tipo}-${dia}-ligado" ${periodo ? 'checked' : ''} ${desligado ? 'disabled' : ''} onchange="alternarTipoDiaConfig('${tipo}', ${dia}, this.checked)"> ${rotulo} ${periodo ? 'aberta' : 'fechada'}</label>
      <label class="campo-hora">Das <input type="time" id="hor-${tipo}-${dia}-inicio" value="${esc(inicio || '')}" ${!periodo || desligado ? 'disabled' : ''} oninput="atualizarPeriodoDiaConfig('${tipo}', ${dia})" onkeydown="confirmarHorarioDiaConfig(event, '${tipo}', ${dia})" aria-label="${rotulo} de ${esc(nomeDiaConfig(dia))}, início"></label>
      <label class="campo-hora">Até <input type="time" id="hor-${tipo}-${dia}-fim" value="${esc(fim || '')}" ${!periodo || desligado ? 'disabled' : ''} oninput="atualizarPeriodoDiaConfig('${tipo}', ${dia})" onkeydown="confirmarHorarioDiaConfig(event, '${tipo}', ${dia})" aria-label="${rotulo} de ${esc(nomeDiaConfig(dia))}, fim"></label>
    </div>`;
}
function renderDiasHorarioConfig(focoId = null) {
  const lista = document.getElementById('lista-dias-horario');
  if (!lista) return;
  lista.innerHTML = ORDEM_DIAS_CONFIG.map((dia) => {
    const chip = chipDiaConfig(dia);
    const aberto = diaHorarioAbertoConfig === dia;
    const resumo = `${resumoTipoConfig('entrega', horariosConfigEstado.entrega.dias[dia])} · ${resumoTipoConfig('retirada', horariosConfigEstado.retirada.dias[dia])}`;
    return `<div class="linha-horario">
      <button type="button" class="linha-horario-botao" id="linha-dia-${dia}" data-foco-admin="dia-horario-${dia}" aria-expanded="${aberto}" aria-controls="editor-dia-${dia}" onclick="alternarEditorDiaConfig(${dia})">
        <span class="linha-horario-texto">
          <span class="linha-horario-nome">${esc(nomeDiaConfig(dia))}</span>
          <span class="linha-horario-resumo" id="resumo-dia-${dia}">${esc(resumo)}</span>
        </span>
        <span class="chip-horario ${chip.classe}" id="chip-dia-${dia}">${esc(chip.texto)}</span>
        <span class="linha-horario-seta" aria-hidden="true">${aberto ? '▾' : '›'}</span>
      </button>
      ${aberto ? `<div class="editor-horario" id="editor-dia-${dia}">
        <h4>${esc(nomeDiaConfig(dia))}</h4>
        ${editorTipoDiaConfig('entrega', dia)}
        ${editorTipoDiaConfig('retirada', dia)}
        <div class="editor-horario-acoes">
          ${dia >= 1 && dia <= 5 && ehTotalConfig()
            ? `<button type="button" class="btn-small" id="aplicar-semana-${dia}" onclick="aplicarDiaParaSemanaConfig(${dia})">Aplicar este horário de segunda a sexta</button>` : ''}
          <button type="button" class="btn-small" id="fechar-dia-${dia}" onclick="alternarEditorDiaConfig(${dia})">Fechar</button>
        </div>
      </div>` : ''}
    </div>`;
  }).join('');
  if (focoId) document.getElementById(focoId)?.focus();
}
function alternarEditorDiaConfig(dia) {
  diaHorarioAbertoConfig = diaHorarioAbertoConfig === dia ? null : dia;
  renderDiasHorarioConfig(`linha-dia-${dia}`);
  capturarRascunhoConfigAdmin();
}
function alternarTipoDiaConfig(tipo, dia, ligado) {
  if (!ehTotalConfig()) return;
  if (ligado) {
    horariosConfigEstado[tipo].dias[dia] = copiaProfundaConfig(
      ultimosPeriodosConfig[tipo][dia] || periodoPadraoConfig(tipo, dia));
  } else {
    const atual = horariosConfigEstado[tipo].dias[dia];
    if (atual && atual[0] && atual[1]) {
      ultimosPeriodosConfig[tipo][dia] = [...atual];
    }
    horariosConfigEstado[tipo].dias[dia] = null;
  }
  renderDiasHorarioConfig(`hor-${tipo}-${dia}-ligado`);
  renderFeriadosConfig();
  capturarRascunhoConfigAdmin();
}
function atualizarPeriodoDiaConfig(tipo, dia) {
  if (!ehTotalConfig()) return;
  const inicio = document.getElementById(`hor-${tipo}-${dia}-inicio`).value;
  const fim = document.getElementById(`hor-${tipo}-${dia}-fim`).value;
  horariosConfigEstado[tipo].dias[dia] = [inicio, fim];
  if (inicio && fim) ultimosPeriodosConfig[tipo][dia] = [inicio, fim];
  // Sem redesenhar a lista: o foco continua no seletor de horário.
  const resumo = document.getElementById(`resumo-dia-${dia}`);
  if (resumo) {
    resumo.textContent = `${resumoTipoConfig('entrega', horariosConfigEstado.entrega.dias[dia])} · ${resumoTipoConfig('retirada', horariosConfigEstado.retirada.dias[dia])}`;
  }
  const chip = chipDiaConfig(dia);
  const chipEl = document.getElementById(`chip-dia-${dia}`);
  if (chipEl) {
    chipEl.textContent = chip.texto;
    chipEl.className = `chip-horario ${chip.classe}`;
  }
  // Feriado em "horário normal" mostra a hora deste dia: o resumo
  // acompanha na hora, sem esperar trocar de aba.
  renderFeriadosConfig();
  capturarRascunhoConfigAdmin();
}
// Enter no seletor de horário do dia só confirma o horário
// digitado (o estado já acompanhou no oninput) e leva o foco ao
// Fechar do editor — nunca salva as configurações inteiras, igual
// ao Enter do feriado (foco no Aplicar) e ao da pausa.
function confirmarHorarioDiaConfig(event, tipo, dia) {
  if (event.key !== 'Enter' || event.isComposing) return;
  event.preventDefault();
  atualizarPeriodoDiaConfig(tipo, dia);
  document.getElementById(`fechar-dia-${dia}`)?.focus();
}
function aplicarDiaParaSemanaConfig(dia) {
  if (!ehTotalConfig()) return;
  for (const tipo of ['entrega', 'retirada']) {
    const periodo = horariosConfigEstado[tipo].dias[dia];
    for (let d = 1; d <= 5; d += 1) {
      horariosConfigEstado[tipo].dias[d] = periodo ? [...periodo] : null;
    }
  }
  renderDiasHorarioConfig(`aplicar-semana-${dia}`);
  renderFeriadosConfig();
  capturarRascunhoConfigAdmin();
  toast('Horário aplicado de segunda a sexta. Toque em "Salvar configurações" para valer.', true);
}
// Fechamentos parciais em texto para a confirmação ("sábado sem
// entrega"): dia sem um tipo, exceto domingo com os dois fechados
// (o normal), e especial sem um tipo.
function fechamentosParciaisConfig(horarios, especiais) {
  const h = normalizarHorariosCliente(horarios);
  const lista = [];
  for (const tipo of ['entrega', 'retirada']) {
    const outro = tipo === 'entrega' ? 'retirada' : 'entrega';
    for (let dia = 0; dia < 7; dia += 1) {
      if (!h[tipo].dias[dia] && (dia !== 0 || h[outro].dias[dia])) {
        lista.push(`${DIAS_SEMANA_CLIENTE[dia]} sem ${tipo}`);
      }
    }
  }
  for (const e of especiais || []) {
    for (const tipo of ['entrega', 'retirada']) {
      if (!e[tipo]) {
        lista.push(`${e.data.slice(8, 10)}/${e.data.slice(5, 7)}/${e.data.slice(0, 4)} sem ${tipo} (horário especial)`);
      }
    }
  }
  return lista;
}

// ---- Feriados ----
function hojeISOConfig() {
  const sp = partesSaoPauloCliente();
  const p2 = (n) => String(n).padStart(2, '0');
  return `${sp.ano}-${p2(sp.mes)}-${p2(sp.dia)}`;
}
function listaFeriadosConfig() {
  const sp = partesSaoPauloCliente();
  const hoje = hojeISOConfig();
  const porData = new Map();
  for (const ano of [sp.ano, sp.ano + 1]) {
    for (const item of feriadosConhecidosCliente(ano)) {
      if (item.data >= hoje) porData.set(item.data, { ...item });
    }
  }
  for (const data of datasFechadasConfigEstado) {
    if (!porData.has(data)) {
      porData.set(data, { data, nome: 'Data fechada da loja', tipo: 'cadastrada' });
    }
  }
  for (const especial of especiaisConfigEstado) {
    if (!porData.has(especial.data)) {
      porData.set(especial.data, {
        data: especial.data, nome: 'Horário especial da loja', tipo: 'cadastrada',
      });
    }
  }
  if (outraDataPendenteConfig && !porData.has(outraDataPendenteConfig)) {
    porData.set(outraDataPendenteConfig, {
      data: outraDataPendenteConfig, nome: 'Outra data da loja', tipo: 'avulsa',
    });
  }
  return [...porData.values()].sort((a, b) => a.data.localeCompare(b.data));
}
function statusFeriadoConfig(data) {
  if (datasFechadasConfigEstado.includes(data)) return 'fechada';
  if (especiaisConfigEstado.some((e) => e.data === data)) return 'especial';
  return 'normal';
}
function rotuloTipoFeriadoConfig(tipo) {
  return { feriado: 'feriado nacional', facultativo: 'ponto facultativo',
    vespera: 'véspera', cadastrada: 'data cadastrada',
    avulsa: 'data avulsa' }[tipo] || tipo;
}
function resumoFeriadoConfig(item) {
  const [ano, mes, dia] = item.data.split('-').map(Number);
  const diaSemana = new Date(Date.UTC(ano, mes - 1, dia)).getUTCDay();
  const status = statusFeriadoConfig(item.data);
  const base = `${nomeDiaConfig(diaSemana)}, ${item.data.slice(8, 10)}/${item.data.slice(5, 7)}/${ano} · ${rotuloTipoFeriadoConfig(item.tipo)}`;
  if (status === 'fechada') return `${base} — sem entrega nem retirada`;
  if (status === 'especial') {
    const especial = especiaisConfigEstado.find((e) => e.data === item.data);
    return `${base} — ${resumoTipoConfig('entrega', especial.entrega)} · ${resumoTipoConfig('retirada', especial.retirada)}`;
  }
  return `${base} — vale o horário de ${DIAS_SEMANA_CLIENTE[diaSemana]}: ${resumoTipoConfig('entrega', horariosConfigEstado.entrega.dias[diaSemana])} · ${resumoTipoConfig('retirada', horariosConfigEstado.retirada.dias[diaSemana])}`;
}
function chipFeriadoConfig(item) {
  if (item.data < hojeISOConfig()) return { texto: 'Já passou', classe: 'fechada' };
  const status = statusFeriadoConfig(item.data);
  if (status === 'fechada') return { texto: 'Fechada', classe: 'fechada' };
  if (status === 'especial') {
    const especial = especiaisConfigEstado.find((e) => e.data === item.data);
    if (especial.entrega && especial.retirada) {
      return { texto: 'Algumas horas', classe: 'parcial' };
    }
    return especial.entrega
      ? { texto: 'Só entrega', classe: 'parcial' }
      : { texto: 'Só retirada', classe: 'parcial' };
  }
  const [ano, mes, dia] = item.data.split('-').map(Number);
  const diaSemana = new Date(Date.UTC(ano, mes - 1, dia)).getUTCDay();
  const entrega = horariosConfigEstado.entrega.dias[diaSemana];
  const retirada = horariosConfigEstado.retirada.dias[diaSemana];
  if (!entrega && !retirada) {
    return { texto: `Fechada (${DIAS_SEMANA_CLIENTE[diaSemana]})`, classe: 'fechada' };
  }
  if (entrega && !retirada) return { texto: 'Só entrega', classe: 'parcial' };
  if (retirada && !entrega) return { texto: 'Só retirada', classe: 'parcial' };
  return { texto: 'Aberta (normal)', classe: 'aberta' };
}
function editorFeriadoConfig(item) {
  const edicao = feriadoEdicaoConfig;
  if (!edicao || edicao.data !== item.data) return '';
  const desligado = !ehTotalConfig();
  if (item.data < hojeISOConfig()) {
    return `<div class="editor-horario" id="editor-feriado-${item.data}">
      <h4>${esc(item.nome)}</h4>
      <p class="muted small">Esta data já passou e não afeta mais a previsão. Remover tira ela da lista ao salvar.</p>
      <div class="editor-horario-acoes">
        ${ehTotalConfig() ? `<button type="button" class="btn-small perigo" onclick="aplicarFeriadoConfig('${item.data}', 'normal')">Remover esta data da lista</button>` : ''}
        <button type="button" class="btn-small" onclick="alternarEditorFeriadoConfig('${item.data}', true)">Fechar</button>
      </div>
    </div>`;
  }
  const opcao = (valor, rotulo) => `<label class="opcao-horario"><input type="radio" name="feriado-modo-${item.data}" id="feriado-modo-${item.data}-${valor}" value="${valor}" ${edicao.modo === valor ? 'checked' : ''} ${desligado ? 'disabled' : ''} onchange="mudarModoFeriadoConfig('${item.data}', '${valor}')"> ${rotulo}</label>`;
  const campoTipo = (tipo) => {
    const periodo = edicao[tipo];
    const lembrado = edicao[`ultimo_${tipo}`] || ['08:00', '14:00'];
    const rotulo = tipo === 'entrega' ? 'Entrega' : 'Retirada';
    return `<div class="editor-tipo-horario">
      <label class="check interruptor"><input type="checkbox" id="feriado-${tipo}-${item.data}-ligado" ${periodo ? 'checked' : ''} ${desligado ? 'disabled' : ''} onchange="alternarTipoFeriadoConfig('${item.data}', '${tipo}', this.checked)"> ${rotulo} ${periodo ? 'aberta' : 'fechada'}</label>
      <label class="campo-hora">Das <input type="time" id="feriado-${tipo}-${item.data}-inicio" value="${esc((periodo || lembrado)[0] || '')}" ${!periodo || desligado ? 'disabled' : ''} oninput="atualizarPeriodoFeriadoConfig('${item.data}', '${tipo}')" onkeydown="if (event.key === 'Enter') { event.preventDefault(); document.getElementById('aplicar-feriado-${item.data}')?.focus(); }" aria-label="${rotulo} em ${esc(item.nome)}, início"></label>
      <label class="campo-hora">Até <input type="time" id="feriado-${tipo}-${item.data}-fim" value="${esc((periodo || lembrado)[1] || '')}" ${!periodo || desligado ? 'disabled' : ''} oninput="atualizarPeriodoFeriadoConfig('${item.data}', '${tipo}')" onkeydown="if (event.key === 'Enter') { event.preventDefault(); document.getElementById('aplicar-feriado-${item.data}')?.focus(); }" aria-label="${rotulo} em ${esc(item.nome)}, fim"></label>
    </div>`;
  };
  return `<div class="editor-horario" id="editor-feriado-${item.data}">
    <h4>${esc(item.nome)} — ${esc(item.data.slice(8, 10))}/${esc(item.data.slice(5, 7))}/${esc(item.data.slice(0, 4))}</h4>
    <div class="opcoes-horario" role="radiogroup" aria-label="Como a loja funciona nesta data">
      ${opcao('fechada', 'Fechada o dia todo')}
      ${opcao('normal', 'Aberta no horário normal')}
      ${opcao('especial', 'Aberta algumas horas')}
    </div>
    ${edicao.modo === 'especial' ? campoTipo('entrega') + campoTipo('retirada') : ''}
    <div class="editor-horario-acoes">
      ${ehTotalConfig() ? `<button type="button" class="btn-small" id="aplicar-feriado-${item.data}" onclick="aplicarFeriadoConfig('${item.data}')">Aplicar</button>` : ''}
      <button type="button" class="btn-small" onclick="alternarEditorFeriadoConfig('${item.data}', true)">Cancelar</button>
    </div>
  </div>`;
}
function renderFeriadosConfig(focoId = null) {
  const lista = document.getElementById('lista-feriados-config');
  if (!lista) return;
  lista.innerHTML = listaFeriadosConfig().map((item) => {
    const chip = chipFeriadoConfig(item);
    const aberto = feriadoAbertoConfig === item.data;
    return `<div class="linha-horario">
      <button type="button" class="linha-horario-botao" id="linha-feriado-${item.data}" data-foco-admin="feriado-${item.data}" aria-expanded="${aberto}" aria-controls="editor-feriado-${item.data}" onclick="alternarEditorFeriadoConfig('${item.data}')">
        <span class="linha-horario-texto">
          <span class="linha-horario-nome">${esc(item.nome)}</span>
          <span class="linha-horario-resumo">${esc(resumoFeriadoConfig(item))}</span>
        </span>
        <span class="chip-horario ${chip.classe}">${esc(chip.texto)}</span>
        <span class="linha-horario-seta" aria-hidden="true">${aberto ? '▾' : '›'}</span>
      </button>
      ${aberto ? editorFeriadoConfig(item) : ''}
    </div>`;
  }).join('');
  atualizarAvisoDatasFechadasConfig();
  renderFormularioOutraDataConfig();
  if (focoId) document.getElementById(focoId)?.focus();
}
// Botão discreto "Outra data": só revela o seletor de data; quem
// edita é o editor de feriado de sempre, na linha da data.
function renderFormularioOutraDataConfig() {
  const botao = document.getElementById('btn-outra-data-config');
  const form = document.getElementById('form-outra-data-config');
  const campo = document.getElementById('outra-data-config');
  if (!botao || !form || !campo) return;
  const desligado = !ehTotalConfig();
  botao.disabled = desligado;
  botao.setAttribute('aria-expanded',
    String(formularioOutraDataAbertoConfig && !desligado));
  form.hidden = !formularioOutraDataAbertoConfig || desligado;
  campo.disabled = desligado;
  campo.min = hojeISOConfig();
  campo.max = limiteDataFuturaISOCliente();
  for (const id of ['btn-abrir-outra-data-config']) {
    const el = document.getElementById(id);
    if (el) el.disabled = desligado;
  }
}
function alternarFormularioOutraDataConfig(abrir = null) {
  if (!ehTotalConfig()) return;
  formularioOutraDataAbertoConfig = abrir == null
    ? !formularioOutraDataAbertoConfig : !!abrir;
  renderFormularioOutraDataConfig();
  if (formularioOutraDataAbertoConfig) {
    document.getElementById('outra-data-config')?.focus();
  } else {
    document.getElementById('btn-outra-data-config')?.focus();
  }
  capturarRascunhoConfigAdmin();
}
function abrirOutraDataConfig() {
  if (!ehTotalConfig()) return;
  const campo = document.getElementById('outra-data-config');
  const data = dataFechadaISOCliente(campo ? campo.value : '');
  if (!data) {
    toast('Escolha uma data válida para cadastrar fora da lista de feriados.', false, 9000);
    campo?.focus();
    return;
  }
  if (data < hojeISOConfig()) {
    toast(`A data ${fmtDataBRCliente(data)} já passou: escolha hoje ou uma data futura para fechar ou abrir algumas horas.`, false, 9000);
    campo?.focus();
    return;
  }
  const distante = erroDataDistanteCliente(data, 'A data');
  if (distante) {
    toast(distante, false, 9000);
    campo?.focus();
    return;
  }
  // Edição aberta e mudada em outra data não some em silêncio ao
  // pular para a data avulsa: aplica ou cancela primeiro.
  if (feriadoEdicaoSujaConfig() && feriadoEdicaoConfig.data !== data) {
    const aberta = feriadoEdicaoConfig.data;
    toast(`Você mudou a data ${fmtDataBRCliente(aberta)} e ainda não tocou em Aplicar. Aplique (ou cancele) antes de abrir outra data — nada foi perdido.`, false, 9000);
    document.getElementById(`aplicar-feriado-${aberta}`)?.focus();
    return;
  }
  const jaNaLista = listaFeriadosConfig().some((item) => item.data === data);
  if (!jaNaLista) outraDataPendenteConfig = data;
  formularioOutraDataAbertoConfig = false;
  if (feriadoAbertoConfig !== data) {
    alternarEditorFeriadoConfig(data);
  } else {
    renderFeriadosConfig();
    capturarRascunhoConfigAdmin();
  }
  // Foco no editor que abriu (a linha pode estar longe na lista).
  const modo = feriadoEdicaoConfig ? feriadoEdicaoConfig.modo : 'normal';
  document.getElementById(`feriado-modo-${data}-${modo}`)?.focus();
}
function alternarEditorFeriadoConfig(data, fecharDeProposito = false) {
  // Edição não aplicada não some clicando em outra data NEM na
  // própria data aberta: aplica ou cancela primeiro, igual ao
  // "Outra data" e ao salvar. Só o botão Cancelar/Fechar do
  // editor fecha descartando de propósito.
  if (!fecharDeProposito && feriadoAbertoConfig
      && feriadoEdicaoSujaConfig()) {
    const aberta = feriadoEdicaoConfig.data;
    toast(`Você mudou a data ${fmtDataBRCliente(aberta)} e ainda não tocou em Aplicar. Aplique (ou cancele) antes de ${aberta === data ? 'fechar esta data' : 'abrir outra data'} — nada foi perdido.`, false, 9000);
    document.getElementById(`aplicar-feriado-${aberta}`)?.focus();
    return;
  }
  if (feriadoAbertoConfig === data) {
    feriadoAbertoConfig = null;
    feriadoEdicaoConfig = null;
    // Cancelar/fechar a data avulsa ainda não aplicada tira a
    // linha provisória: nada foi cadastrado.
    if (outraDataPendenteConfig === data) {
      outraDataPendenteConfig = null;
      renderFeriadosConfig('btn-outra-data-config');
      capturarRascunhoConfigAdmin();
      return;
    }
  } else {
    feriadoAbertoConfig = data;
    const especial = especiaisConfigEstado.find((e) => e.data === data);
    const [ano, mes, dia] = data.split('-').map(Number);
    const diaSemana = new Date(Date.UTC(ano, mes - 1, dia)).getUTCDay();
    const padraoTipo = (tipo) => (especial && especial[tipo])
      || horariosConfigEstado[tipo].dias[diaSemana] || ['08:00', '14:00'];
    feriadoEdicaoConfig = {
      data,
      modo: statusFeriadoConfig(data),
      entrega: especial ? copiaProfundaConfig(especial.entrega)
        : copiaProfundaConfig(padraoTipo('entrega')),
      retirada: especial ? copiaProfundaConfig(especial.retirada)
        : copiaProfundaConfig(padraoTipo('retirada')),
      ultimo_entrega: copiaProfundaConfig(padraoTipo('entrega')),
      ultimo_retirada: copiaProfundaConfig(padraoTipo('retirada')),
    };
  }
  renderFeriadosConfig(`linha-feriado-${data}`);
  capturarRascunhoConfigAdmin();
}
function mudarModoFeriadoConfig(data, modo) {
  if (!feriadoEdicaoConfig || feriadoEdicaoConfig.data !== data) return;
  feriadoEdicaoConfig.modo = modo;
  renderFeriadosConfig(`feriado-modo-${data}-${modo}`);
  capturarRascunhoConfigAdmin();
}
function alternarTipoFeriadoConfig(data, tipo, ligado) {
  const edicao = feriadoEdicaoConfig;
  if (!edicao || edicao.data !== data || !ehTotalConfig()) return;
  if (ligado) {
    edicao[tipo] = copiaProfundaConfig(edicao[`ultimo_${tipo}`] || ['08:00', '14:00']);
  } else {
    if (edicao[tipo] && edicao[tipo][0] && edicao[tipo][1]) {
      edicao[`ultimo_${tipo}`] = [...edicao[tipo]];
    }
    edicao[tipo] = null;
  }
  renderFeriadosConfig(`feriado-${tipo}-${data}-ligado`);
  capturarRascunhoConfigAdmin();
}
function atualizarPeriodoFeriadoConfig(data, tipo) {
  const edicao = feriadoEdicaoConfig;
  if (!edicao || edicao.data !== data || !ehTotalConfig()) return;
  const inicio = document.getElementById(`feriado-${tipo}-${data}-inicio`).value;
  const fim = document.getElementById(`feriado-${tipo}-${data}-fim`).value;
  edicao[tipo] = [inicio, fim];
  if (inicio && fim) edicao[`ultimo_${tipo}`] = [inicio, fim];
  capturarRascunhoConfigAdmin();
}
function feriadoEdicaoSujaConfig() {
  const edicao = feriadoEdicaoConfig;
  if (!edicao) return false;
  if (edicao.modo !== statusFeriadoConfig(edicao.data)) return true;
  if (edicao.modo !== 'especial') return false;
  const atual = especiaisConfigEstado.find((e) => e.data === edicao.data);
  return !atual
    || JSON.stringify(edicao.entrega) !== JSON.stringify(atual.entrega)
    || JSON.stringify(edicao.retirada) !== JSON.stringify(atual.retirada);
}
function aplicarFeriadoConfig(data, modoForcado = null) {
  if (!ehTotalConfig()) return;
  const edicao = feriadoEdicaoConfig;
  const modo = modoForcado || (edicao && edicao.data === data ? edicao.modo : null);
  if (!modo) return;
  if (modo === 'especial') {
    for (const tipo of ['entrega', 'retirada']) {
      const periodo = edicao[tipo];
      if (!periodo) continue;
      if (!periodo[0] || !periodo[1]
          || minutosDaHoraCliente(periodo[0]) >= minutosDaHoraCliente(periodo[1])) {
        toast(`Horário de ${tipo} nesta data inválido: informe início e fim, com o início antes do fim — ou desligue ${tipo} nesta data.`, false, 9000);
        document.getElementById(`feriado-${tipo}-${data}-${periodo[0] ? 'fim' : 'inicio'}`)?.focus();
        return;
      }
    }
    if (!edicao.entrega && !edicao.retirada) {
      toast('Entrega e retirada desligadas é dia todo fechado: escolha "Fechada o dia todo".', false, 9000);
      return;
    }
  }
  // Teto das listas conferido já no Aplicar (não só ao salvar):
  // data nova além de 100 não entra fingindo que cadastrou.
  if (modo === 'fechada' && !datasFechadasConfigEstado.includes(data)
      && datasFechadasConfigEstado.length >= MAX_DATAS_FECHADAS_CLIENTE) {
    toast(`São no máximo ${MAX_DATAS_FECHADAS_CLIENTE} datas fechadas. Remova datas que já passaram na aba Feriados e tente de novo.`, false, 9000);
    return;
  }
  if (modo === 'especial'
      && !especiaisConfigEstado.some((e) => e.data === data)
      && especiaisConfigEstado.length >= MAX_HORARIOS_ESPECIAIS_CLIENTE) {
    toast(`São no máximo ${MAX_HORARIOS_ESPECIAIS_CLIENTE} horários especiais. Remova datas que já passaram na aba Feriados e tente de novo.`, false, 9000);
    return;
  }
  const eraAvulsaPendente = outraDataPendenteConfig === data;
  const estavaCadastrada = datasFechadasConfigEstado.includes(data)
    || especiaisConfigEstado.some((e) => e.data === data);
  datasFechadasConfigEstado = datasFechadasConfigEstado
    .filter((d) => d !== data);
  especiaisConfigEstado = especiaisConfigEstado
    .filter((e) => e.data !== data);
  if (modo === 'fechada') {
    datasFechadasConfigEstado.push(data);
    datasFechadasConfigEstado.sort();
  } else if (modo === 'especial') {
    especiaisConfigEstado.push({
      data,
      entrega: copiaProfundaConfig(edicao.entrega),
      retirada: copiaProfundaConfig(edicao.retirada),
    });
    especiaisConfigEstado.sort((a, b) => a.data.localeCompare(b.data));
  }
  if (eraAvulsaPendente) outraDataPendenteConfig = null;
  feriadoAbertoConfig = null;
  feriadoEdicaoConfig = null;
  // Data fora da lista conhecida aplicada em "horário normal"
  // (avulsa nova ou cadastrada removida) perde a linha: o foco
  // volta para o botão "Outra data" em vez de cair no vazio.
  const linhaSome = modo === 'normal'
    && !listaFeriadosConfig().some((item) => item.data === data);
  renderFeriadosConfig(linhaSome ? 'btn-outra-data-config' : `linha-feriado-${data}`);
  capturarRascunhoConfigAdmin();
  if (linhaSome && !estavaCadastrada) {
    toast(`A data ${fmtDataBRCliente(data)} fica no horário normal: nada foi cadastrado.`, true);
  } else {
    toast('Data atualizada. Toque em "Salvar configurações" para valer.', true);
  }
}
// Aviso das datas fechadas: nenhuma futura = feriado é dia aberto
// e o texto do cliente perde o "feriados fechado"; sem fechamento
// no ano que vem, lembra de conferir a lista do ano seguinte.
function atualizarAvisoDatasFechadasConfig() {
  const aviso = document.getElementById('cfg-aviso-datas-fechadas');
  if (!aviso) return;
  const hoje = hojeISOConfig();
  const futuras = datasFechadasConfigEstado.filter((d) => d >= hoje);
  const sp = partesSaoPauloCliente();
  let texto = '';
  if (!futuras.length) {
    texto = 'Atenção: nenhuma data está fechada daqui para frente — a loja abre em todo feriado e o texto para o cliente não diz mais "feriados fechado". Toque num feriado abaixo e escolha "Fechada o dia todo" para fechar.';
  } else if (!futuras.some((d) => Number(d.slice(0, 4)) > sp.ano)) {
    texto = `Lembrete: confira também os feriados de ${sp.ano + 1} na lista abaixo antes da virada do ano — feriado em "Aberta (normal)" é dia de loja aberta na previsão.`;
  }
  aviso.textContent = texto;
  aviso.hidden = !texto;
}

// ---- Pausas ----
// Lista de pausas agendadas (modelo do protótipo): até 50, cada
// uma com início/fim (data e hora de Muriaé), escopo e motivo de
// até 80 caracteres. Agendar/cancelar vale na hora (não espera o
// "Salvar configurações"), com confirmação e esperado da lista
// inteira — outro aparelho mexendo no meio não é sobrescrito.
function rotuloEscopoPausaConfig(escopo) {
  return { entrega: 'a entrega', retirada: 'a retirada',
    ambos: 'a entrega e a retirada' }[escopo] || escopo;
}
function pausasAtualConfig() {
  return normalizarPausasCliente(configAdminLida
    ? (configAdminLida.pausas || configAdminLida.pausa)
    : pausasConfigLidas);
}
function pausaAtualConfig() {
  return normalizarPausaCliente(pausasAtualConfig());
}
function textoFaltaPausaConfig(pausa) {
  const agora = Date.now();
  const inicio = new Date(pausa.startsAt).getTime();
  const fim = new Date(pausa.endsAt).getTime();
  const falta = (ms) => {
    const minutos = Math.max(1, Math.ceil(ms / 60000));
    if (minutos >= 2880) return `cerca de ${Math.round(minutos / 1440)} dias`;
    if (minutos >= 120) return `cerca de ${Math.round(minutos / 60)} horas`;
    if (minutos >= 60) {
      const resto = minutos - 60;
      return `cerca de 1 hora${resto ? ` e ${resto} minuto${resto === 1 ? '' : 's'}` : ''}`;
    }
    return `cerca de ${minutos} minuto${minutos === 1 ? '' : 's'}`;

  };
  return inicio > agora
    ? `começa em ${falta(inicio - agora)}`
    : `faltam ${falta(fim - agora)} para voltar`;
}
function renderPausaConfig() {
  const caixa = document.getElementById('pausa-atual-config');
  const badge = document.getElementById('badge-aba-pausas');
  const pausas = pausasAtualConfig();
  const vigente = pausaAtualConfig();
  if (badge) {
    badge.hidden = pausas.length === 0;
    badge.textContent = vigente ? 'ativa'
      : pausas.length === 1 ? '1 agendada' : `${pausas.length} agendadas`;
  }
  if (caixa) {
    // Redesenhar a lista não larga o foco do teclado (cancelar uma
    // pausa com outra focada, ciclo de outro aparelho...).
    const ativo = document.activeElement;
    const focoPausa = ativo && caixa.contains(ativo) && ativo.dataset
      ? ativo.dataset.focoAdmin : null;
    caixa.innerHTML = pausas.length
      ? pausas.map((pausa, indice) => {
        const ativa = new Date(pausa.startsAt) <= new Date();
        return `<div class="pausa-ativa-config">
        <p><strong>${ativa ? 'Pausa ativa' : 'Pausa agendada'}:</strong> ${esc(rotuloEscopoPausaConfig(pausa.escopo))} pausada ${esc(textoPeriodoPausaCliente(pausa))}${esc(textoMotivoPausaCliente(pausa))} (${esc(textoFaltaPausaConfig(pausa))}). O cliente pode pedir mesmo assim: o pop-up avisa a pausa e a previsão sai para depois do retorno.</p>
        <button type="button" class="btn-small perigo" data-foco-admin="cancelar-pausa-${esc(pausa.id)}" ${ehTotalConfig() ? '' : 'disabled'} onclick="cancelarPausaConfig(this, ${indice})">Cancelar esta pausa</button>
      </div>`;
      }).join('')
      : '<p class="muted small">Nenhuma pausa ativa nem agendada: entrega e retirada funcionam no horário normal.</p>';
    if (focoPausa && (!document.activeElement
        || document.activeElement === document.body)) {
      const alvo = caixa.querySelector(`[data-foco-admin="${focoPausa}"]`)
        || caixa.querySelector('[data-foco-admin^="cancelar-pausa-"]')
        || document.getElementById('btn-criar-pausa');
      if (alvo && !alvo.disabled) alvo.focus({ preventScroll: true });
    }
  }
  const desligado = !ehTotalConfig();
  document.querySelectorAll('input[name="pausa-escopo"]')
    .forEach((campo) => { campo.disabled = desligado; });
  for (const id of ['pausa-inicio', 'pausa-fim', 'pausa-motivo',
    'btn-criar-pausa']) {
    const campo = document.getElementById(id);
    if (campo) campo.disabled = desligado;
  }
  document.querySelectorAll('.pausa-rapida-config')
    .forEach((campo) => { campo.disabled = desligado; });
}
const FORMULARIO_PAUSA_PADRAO = { escopo: 'entrega', inicio: '', fim: '', motivo: '' };
function formularioPausaConfig() {
  const escopo = document.querySelector('input[name="pausa-escopo"]:checked')?.value || 'entrega';
  return {
    escopo,
    inicio: document.getElementById('pausa-inicio')?.value || '',
    fim: document.getElementById('pausa-fim')?.value || '',
    motivo: document.getElementById('pausa-motivo')?.value || '',
  };
}
// Valor de datetime-local na hora de parede de Muriaé.
function valorDataHoraMuriaeConfig(data) {
  const sp = partesSaoPauloCliente(data);
  const p2 = (n) => String(n).padStart(2, '0');
  return `${sp.ano}-${p2(sp.mes)}-${p2(sp.dia)}T${p2(Math.floor(sp.minutos / 60))}:${p2(Math.floor(sp.minutos % 60))}`;
}
function aplicarFormularioPausaConfig(formulario) {
  let f = formulario || {};
  // Rascunho antigo (duração/até horário): vira início agora + fim.
  if (f.duracao && !f.inicio && !f.fim) {
    const agora = truncarMinutoCliente(new Date());
    if (f.duracao === 'ate' && f.ate_hora) {
      const [hora, minuto] = f.ate_hora.split(':').map(Number);
      const sp = partesSaoPauloCliente(agora);
      let fim = instanteSaoPauloCliente(sp.ano, sp.mes, sp.dia, hora, minuto);
      if (fim <= agora) {
        const amanha = somarDiasCliente(sp.ano, sp.mes, sp.dia, 1);
        fim = instanteSaoPauloCliente(
          amanha.ano, amanha.mes, amanha.dia, hora, minuto);
      }
      f = { escopo: f.escopo, inicio: valorDataHoraMuriaeConfig(agora),
        fim: valorDataHoraMuriaeConfig(fim), motivo: '' };
    } else if (Number(f.duracao) > 0) {
      f = { escopo: f.escopo, inicio: valorDataHoraMuriaeConfig(agora),
        fim: valorDataHoraMuriaeConfig(
          new Date(agora.getTime() + Number(f.duracao) * 60000)),
        motivo: '' };
    }
  }
  for (const campo of document.querySelectorAll('input[name="pausa-escopo"]')) {
    campo.checked = campo.value === (f.escopo || 'entrega');
  }
  const inicio = document.getElementById('pausa-inicio');
  if (inicio) inicio.value = f.inicio || '';
  const fim = document.getElementById('pausa-fim');
  if (fim) fim.value = f.fim || '';
  const motivo = document.getElementById('pausa-motivo');
  if (motivo) motivo.value = f.motivo || '';
}
// Atalho do uso de sempre: começar agora por 30 min/1h/2h só
// preenche início/fim — agendar continua sendo o botão abaixo.
function preencherPausaRapidaConfig(minutos) {
  if (!ehTotalConfig()) return;
  const agora = truncarMinutoCliente(new Date());
  const inicio = document.getElementById('pausa-inicio');
  const fim = document.getElementById('pausa-fim');
  if (inicio) inicio.value = valorDataHoraMuriaeConfig(agora);
  if (fim) {
    fim.value = valorDataHoraMuriaeConfig(
      new Date(agora.getTime() + minutos * 60000));
  }
  capturarRascunhoConfigAdmin();
  document.getElementById('btn-criar-pausa')?.focus();
}
// datetime-local digitado é hora de Muriaé, mesmo com o aparelho
// em outro fuso: converte pelo fuso de verdade.
function instanteDoFormularioPausaConfig(valor) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(valor || '');
  if (!m) return null;
  return instanteSaoPauloCliente(
    Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5]));
}
function pausasParaServidorConfig(pausas) {
  return pausas.map((p) => ({
    id: p.id, startsAt: p.startsAt, endsAt: p.endsAt,
    fulfillment: p.fulfillment, reason: p.reason,
  }));
}
// Pausas mudaram em outro aparelho: busca só as pausas frescas
// (sem descartar o rascunho das outras configurações nem o
// formulário de pausa digitado) e mostra a lista atual. Sem
// mudança, não redesenha nem engole clique.
async function atualizarPausasDoServidorConfig(token) {
  const seq = ++seqPausasConfig;
  try {
    const cfg = await api('/api/admin/config', { token });
    // Criar/cancelar/salvar/carregar mais novo já aconteceu com
    // esta busca em voo: a lista velha não volta por cima.
    if (tokenAdmin() !== token || seq !== seqPausasConfig) return;
    const novas = normalizarPausasCliente(cfg.pausas || cfg.storePauses || cfg.pausa);
    const atuais = pausasAtualConfig();
    aplicarConfig(cfg);
    // Sem leitura inicial de Configurações, as pausas lidas ficam
    // guardadas aqui: a lista aparece e o próximo criar/cancelar
    // manda o esperado certo, sem loop de 409.
    pausasConfigLidas = novas;
    if (configAdminLida) {
      configAdminLida.pausas = novas;
      configAdminLida.pausa = normalizarPausaCliente(novas);
      if (rascunhoConfigAdmin && rascunhoConfigAdmin.esperado) {
        rascunhoConfigAdmin.esperado.pausas = novas;
        rascunhoConfigAdmin.esperado.pausa = configAdminLida.pausa;
      }
    }
    if (JSON.stringify(novas) !== JSON.stringify(atuais)) {
      renderPausaConfig();
    }
  } catch (e) { /* mantém a tela; salvar de novo confere igual */ }
}
async function atualizarPausaDoServidorConfig(token) {
  return atualizarPausasDoServidorConfig(token);
}
async function enviarPausasConfig(novaLista, confirmacao) {
  const token = tokenAdmin();
  // O formulário como estava ao enviar: o que for digitado durante
  // o salvamento lento (outra pausa, motivo corrigido) não some
  // no reset do sucesso.
  const formularioEnviado = JSON.stringify(formularioPausaConfig());
  seqPausasConfig++; // busca do ciclo em voo não desfaz este envio
  const cfg = await api('/api/admin/config', { metodo: 'PUT', corpo: {
    pausas: pausasParaServidorConfig(novaLista),
    ...confirmacao,
    esperado: { pausas: pausasParaServidorConfig(pausasAtualConfig()) },
  }, token });
  if (tokenAdmin() !== token) return null;
  seqConfigAdmin++;
  seqPausasConfig++; // idem busca que começou durante o envio
  aplicarConfig(cfg);
  const novas = normalizarPausasCliente(cfg.pausas || cfg.storePauses || cfg.pausa);
  pausasConfigLidas = novas;
  if (configAdminLida) {
    configAdminLida.pausas = novas;
    configAdminLida.pausa = normalizarPausaCliente(novas);
  }
  // Formulário volta ao padrão depois de agendar/cancelar — só se
  // ninguém mexeu nele durante o envio: pausa já criada não fica
  // contando como edição não salva no Sair, mas o digitado durante
  // a espera fica, como rascunho.
  if (JSON.stringify(formularioPausaConfig()) === formularioEnviado) {
    aplicarFormularioPausaConfig(null);
  }
  renderPausaConfig();
  capturarRascunhoConfigAdmin();
  return novas;
}
async function criarPausaConfig(botao) {
  if (!ehTotalConfig()) {
    toast('Só o administrador total pode pausar o atendimento.');
    return;
  }
  const formulario = formularioPausaConfig();
  const inicio = instanteDoFormularioPausaConfig(formulario.inicio);
  const fim = instanteDoFormularioPausaConfig(formulario.fim);
  if (!inicio || !fim) {
    toast('Informe o início e o fim da pausa (data e hora de Muriaé) — ou toque num atalho "começar agora".', false, 9000);
    document.getElementById(inicio ? 'pausa-fim' : 'pausa-inicio')?.focus();
    return;
  }
  const atuais = pausasAtualConfig();
  const nova = {
    startsAt: truncarMinutoCliente(inicio).toISOString(),
    endsAt: truncarMinutoCliente(fim).toISOString(),
    fulfillment: formulario.escopo,
    reason: formulario.motivo.replace(/\s+/g, ' ').trim(),
  };
  // Resposta perdida do agendamento anterior (ou o ciclo já
  // trouxe a lista nova): esta pausa exata já está agendada —
  // sucesso, não recusa de repetida nem 409.
  if (atuais.some((p) => p.startsAt === nova.startsAt
      && p.endsAt === nova.endsAt && p.fulfillment === nova.fulfillment
      && p.reason === nova.reason)) {
    aplicarFormularioPausaConfig(null);
    renderPausaConfig();
    capturarRascunhoConfigAdmin();
    toast('Esta pausa já estava agendada — nada foi duplicado.', true, 7000);
    return;
  }
  if (atuais.length >= MAX_PAUSAS_CLIENTE) {
    toast(`São no máximo ${MAX_PAUSAS_CLIENTE} pausas agendadas. Cancele alguma para agendar outra.`, false, 9000);
    return;
  }
  const validacao = validarPausasCliente([...atuais, nova]);
  if (validacao.erro) {
    toast(validacao.erro, false, 9000);
    return;
  }
  const pausaNova = normalizarUmaPausaCliente(nova);
  const ativaAgora = new Date(pausaNova.startsAt) <= new Date();
  if (!confirm(`${ativaAgora ? 'Pausar' : 'Agendar pausa de'} ${rotuloEscopoPausaConfig(formulario.escopo)} ${textoPeriodoPausaCliente(pausaNova)}${textoMotivoPausaCliente(pausaNova)}? `
    + 'Durante a pausa o cliente pode pedir, mas o pop-up avisa a pausa '
    + 'e a previsão sai para depois do retorno.'
    + (atuais.length
      ? ` As outras ${atuais.length} pausa(s) agendada(s) continuam valendo.`
      : ''))) {
    return;
  }
  const token = tokenAdmin();
  await comBotaoCarregando(botao, 'Agendando…', async () => {
    seqConfigAdmin++; // carga em voo de antes não desfaz a pausa
    try {
      const novas = await enviarPausasConfig(
        validacao.pausas, { confirmar_pausa: true });
      if (!novas) return;
      toast(ativaAgora
        ? `Pausa ativa: ${rotuloEscopoPausaConfig(formulario.escopo)} volta ${textoRetornoPausaCliente(pausaNova)}.`
        : `Pausa agendada: ${rotuloEscopoPausaConfig(formulario.escopo)} ${textoPeriodoPausaCliente(pausaNova)}.`,
      true, 7000);
    } catch (e) {
      if (tokenAdmin() !== token) return;
      if (e && e.dados && e.dados.config_alterada) {
        toast('As pausas foram alteradas em outro aparelho depois que esta tela abriu. Nada foi agendado por cima: confira a lista atual e agende de novo se ainda quiser.', false, 9000);
        await atualizarPausasDoServidorConfig(token);
      } else {
        toast(e.message, false, 9000);
      }
    }
  });
}
// Pausa ativa que continua valendo depois de cancelar outra
// (sobreposta): nomeia escopo, período, motivo e retorno de cada
// uma, para a confirmação não prometer "volta agora" com outra
// pausa ativa segurando o atendimento. Fragmento sem ponto final.
function textoPausasQueContinuamConfig(restantes, agora = new Date()) {
  const vigentes = restantes
    .filter((p) => new Date(p.startsAt) <= agora);
  if (!vigentes.length) return '';
  const lista = vigentes.map((p) => `a pausa de ${rotuloEscopoPausaConfig(p.escopo)} ${textoPeriodoPausaCliente(p)}${textoMotivoPausaCliente(p)} (volta ${textoRetornoPausaCliente(p)})`)
    .join('; ');
  return `continua valendo ${lista}`;
}
async function cancelarPausaConfig(botao, indice) {
  if (!ehTotalConfig()) {
    toast('Só o administrador total pode cancelar a pausa.');
    return;
  }
  const atuais = pausasAtualConfig();
  const atual = atuais[indice];
  if (!atual) { renderPausaConfig(); return; }
  const agora = new Date();
  const ativa = new Date(atual.startsAt) <= agora;
  const restantes = atuais.filter((p) => p !== atual);
  const continuam = textoPausasQueContinuamConfig(restantes, agora);
  const tiposCancelados = atual.escopo === 'ambos'
    ? ['entrega', 'retirada'] : [atual.escopo];
  const tiposAindaPausados = new Set(restantes
    .filter((p) => new Date(p.startsAt) <= agora)
    .flatMap((p) => (p.escopo === 'ambos'
      ? ['entrega', 'retirada'] : [p.escopo])));
  const voltam = tiposCancelados
    .filter((tipo) => !tiposAindaPausados.has(tipo));
  let efeito;
  if (!continuam) {
    efeito = ativa
      ? 'O atendimento volta agora.'
      : 'Ela não vai mais acontecer.';
  } else if (!ativa) {
    efeito = `Ela não vai mais acontecer. Atenção: ${continuam}.`;
  } else if (!voltam.length) {
    efeito = `O atendimento NÃO volta agora: ${continuam}.`;
  } else {
    const rotuloVolta = voltam[0] === 'entrega'
      ? 'A entrega' : 'A retirada';
    efeito = `${rotuloVolta} volta agora, mas ${continuam}.`;
  }
  if (!confirm(`Cancelar a pausa de ${rotuloEscopoPausaConfig(atual.escopo)} ${textoPeriodoPausaCliente(atual)}${textoMotivoPausaCliente(atual)}? ${efeito}`)) {
    return;
  }
  const token = tokenAdmin();
  await comBotaoCarregando(botao, 'Cancelando…', async () => {
    seqConfigAdmin++;
    try {
      const novas = await enviarPausasConfig(
        restantes,
        { confirmar_cancelar_pausa: true });
      if (!novas) return;
      const continuamDepois = textoPausasQueContinuamConfig(novas);
      toast(continuamDepois
        ? `Pausa cancelada. Atenção: ${continuamDepois}.`
        : 'Pausa cancelada.', true, continuamDepois ? 9000 : 3500);
      document.getElementById('btn-criar-pausa')?.focus();
    } catch (e) {
      if (tokenAdmin() !== token) return;
      if (e && e.dados && e.dados.config_alterada) {
        toast('As pausas foram alteradas em outro aparelho depois que esta tela abriu. Confira a lista atual antes de cancelar.', false, 9000);
        await atualizarPausasDoServidorConfig(token);
      } else {
        toast(e.message, false, 9000);
      }
    }
  });
}
// Pausa que começa/termina sozinha com o painel aberto: confere de
// 30 em 30 segundos e redesenha só a lista de pausas quando o
// conjunto vigente muda (sem tocar no formulário digitado).
let assinaturaPausasVigentesConfig = '';
setInterval(() => {
  const painel = document.getElementById('painel-horario-pausas');
  if (!painel || !tokenAdmin()) return;
  const agora = new Date();
  const assinatura = pausasAtualConfig()
    .filter((p) => new Date(p.startsAt) <= agora)
    .map((p) => p.id).join('|');
  if (assinatura !== assinaturaPausasVigentesConfig) {
    assinaturaPausasVigentesConfig = assinatura;
    renderPausaConfig();
  }
}, 30000);
function renderHorarioFuncionamentoConfig() {
  renderDiasHorarioConfig();
  renderFeriadosConfig();
  renderPausaConfig();
  abaHorarioConfig(abaHorarioConfigAtual);
}
function preencherHorariosConfig(horarios, datasFechadas, especiais) {
  horariosConfigEstado = normalizarHorariosCliente(horarios);
  datasFechadasConfigEstado = normalizarDatasFechadasCliente(datasFechadas);
  especiaisConfigEstado = normalizarHorariosEspeciaisCliente(especiais);
  diaHorarioAbertoConfig = null;
  feriadoAbertoConfig = null;
  feriadoEdicaoConfig = null;
  outraDataPendenteConfig = null;
  formularioOutraDataAbertoConfig = false;
  const campoOutraData = document.getElementById('outra-data-config');
  if (campoOutraData) campoOutraData.value = '';
  renderHorarioFuncionamentoConfig();
}
// Rascunho antigo (antes do redesenho) guardava datas/especiais
// como texto de textarea: lê esse formato para não perder a
// edição não salva de quem atualizar a página no meio.
function datasFechadasDeTextoAntigoConfig(texto) {
  const datas = new Set();
  for (const linha of String(texto || '').split(/[\n,;]+/)) {
    const iso = dataFechadaISOCliente(linha.trim());
    if (iso) datas.add(iso);
  }
  return [...datas].sort();
}
function especiaisDeTextoAntigoConfig(texto) {
  const lista = [];
  for (const linha of String(texto || '').split('\n')) {
    const m = /^(\d{2}\/\d{2}\/\d{4}|\d{4}-\d{2}-\d{2})\s+entrega\s+(?:(\d{2}:\d{2})\s*-\s*(\d{2}:\d{2})|fechad[oa])\s+retirada\s+(?:(\d{2}:\d{2})\s*-\s*(\d{2}:\d{2})|fechad[oa])$/i
      .exec(linha.trim());
    if (!m) continue;
    const data = dataFechadaISOCliente(m[1]);
    if (!data) continue;
    lista.push({
      data,
      entrega: m[2] ? [m[2], m[3]] : null,
      retirada: m[4] ? [m[4], m[5]] : null,
    });
  }
  return normalizarHorariosEspeciaisCliente(lista);
}
function snapshotConfigAdmin(cfg) {
  const habilitadas = new Set(((cfg && cfg.formas_pagamento) || []).map(chavePagamento));
  return {
    taxa_entrega: Number(cfg && cfg.taxa_entrega) || 0,
    frete_gratis_acima: Number(cfg && cfg.frete_gratis_acima) || 0,
    pagamentos: Object.fromEntries(PAGAMENTOS_FIXOS.map((f) => [
      f.chave,
      cfg && cfg.pagamentos ? !!cfg.pagamentos[f.chave] : habilitadas.has(f.chave),
    ])),
    whatsapp: String((cfg && cfg.whatsapp) || ''),
    endereco_loja: String((cfg && cfg.endereco_loja) || ''),
    horarios: normalizarHorariosCliente(cfg && cfg.horarios),
    datas_fechadas: normalizarDatasFechadasCliente(cfg && cfg.datas_fechadas),
    horarios_especiais: normalizarHorariosEspeciaisCliente(
      cfg && cfg.horarios_especiais),
    pausas: normalizarPausasCliente(
      cfg && (cfg.pausas || cfg.storePauses || cfg.pausa)),
    pausa: normalizarPausaCliente(
      cfg && (cfg.pausas || cfg.storePauses || cfg.pausa)),
  };
}
// Esperado vindo de rascunho antigo pode ter horários agrupados e
// não ter pausa: normaliza para o formato de hoje antes de usar.
function normalizarSnapshotConfigAdmin(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return snapshot;
  return {
    ...snapshot,
    horarios: normalizarHorariosCliente(snapshot.horarios),
    datas_fechadas: normalizarDatasFechadasCliente(snapshot.datas_fechadas),
    horarios_especiais: normalizarHorariosEspeciaisCliente(
      snapshot.horarios_especiais),
    pausas: normalizarPausasCliente(snapshot.pausas || snapshot.pausa),
    pausa: normalizarPausaCliente(snapshot.pausas || snapshot.pausa),
  };
}
function valoresConfigAdminDaTela() {
  return {
    taxa_texto: document.getElementById('cfg-taxa').value,
    gratis_texto: document.getElementById('cfg-gratis').value,
    pagamentos: Object.fromEntries(PAGAMENTOS_FIXOS.map((f) => [
      f.chave, document.getElementById(f.campo).checked,
    ])),
    whatsapp: telefoneDoCampo('cfg-whatsapp'),
    endereco_loja: document.getElementById('cfg-endereco-loja').value,
    horarios: copiaProfundaConfig(horariosConfigEstado),
    datas_fechadas: [...datasFechadasConfigEstado],
    horarios_especiais: copiaProfundaConfig(especiaisConfigEstado),
    pausa_formulario: formularioPausaConfig(),
    aba_horario: abaHorarioConfigAtual,
    dia_aberto: diaHorarioAbertoConfig,
    feriado_aberto: feriadoAbertoConfig,
    feriado_edicao: feriadoEdicaoConfig
      ? copiaProfundaConfig(feriadoEdicaoConfig) : null,
    outra_data_pendente: outraDataPendenteConfig,
    outra_data_formulario: {
      aberto: formularioOutraDataAbertoConfig,
      valor: document.getElementById('outra-data-config')?.value || '',
    },
  };
}
function aplicarValoresConfigAdmin(valores) {
  for (const [id, texto] of [['cfg-taxa', valores.taxa_texto],
    ['cfg-gratis', valores.gratis_texto]]) {
    const campo = document.getElementById(id);
    campo.value = texto;
    atualizarPreviaDinheiro(campo);
  }
  for (const forma of PAGAMENTOS_FIXOS) {
    document.getElementById(forma.campo).checked = !!valores.pagamentos[forma.chave];
  }
  preencherTelefone('cfg-whatsapp', valores.whatsapp);
  document.getElementById('cfg-endereco-loja').value = valores.endereco_loja || '';
  horariosConfigEstado = valores.horarios
      && Array.isArray(valores.horarios.entrega?.dias)
      && Array.isArray(valores.horarios.retirada?.dias)
    ? copiaProfundaConfig(valores.horarios)
    : normalizarHorariosCliente(valores.horarios);
  datasFechadasConfigEstado = Array.isArray(valores.datas_fechadas)
    ? normalizarDatasFechadasCliente(valores.datas_fechadas)
    : datasFechadasDeTextoAntigoConfig(valores.datas_fechadas_texto);
  especiaisConfigEstado = Array.isArray(valores.horarios_especiais)
    ? normalizarHorariosEspeciaisCliente(valores.horarios_especiais)
    : especiaisDeTextoAntigoConfig(valores.horarios_especiais_texto);
  diaHorarioAbertoConfig = Number.isInteger(valores.dia_aberto)
    ? valores.dia_aberto : null;
  feriadoAbertoConfig = null;
  feriadoEdicaoConfig = null;
  outraDataPendenteConfig = dataFechadaISOCliente(
    valores.outra_data_pendente || '');
  formularioOutraDataAbertoConfig = !!(
    valores.outra_data_formulario && valores.outra_data_formulario.aberto);
  const campoOutraData = document.getElementById('outra-data-config');
  if (campoOutraData) {
    campoOutraData.value = (valores.outra_data_formulario
      && valores.outra_data_formulario.valor) || '';
  }
  aplicarFormularioPausaConfig(valores.pausa_formulario);
  renderHorarioFuncionamentoConfig();
  if (valores.feriado_aberto) {
    alternarEditorFeriadoConfig(valores.feriado_aberto);
    if (valores.feriado_edicao
        && valores.feriado_edicao.data === valores.feriado_aberto) {
      feriadoEdicaoConfig = copiaProfundaConfig(valores.feriado_edicao);
      renderFeriadosConfig();
    }
  }
  abaHorarioConfig(valores.aba_horario || 'horarios');
}
// Campos que mudaram em relação a como a tela nasceu: é o que foi
// digitado sem leitura inicial (abertura da aba falhou). Na
// primeira leitura que der certo, só esses campos entram por cima
// dos valores frescos — campo não tocado não volta em branco.
function camposAlteradosSemLeitura(valores, iniciais) {
  if (!iniciais) return Object.keys(valores);
  return Object.keys(valores).filter(
    (campo) => JSON.stringify(valores[campo])
      !== JSON.stringify(iniciais[campo]));
}
function capturarRascunhoConfigAdmin() {
  const valores = valoresConfigAdminDaTela();
  if (!configAdminLida) {
    // Só com a aba aberta de verdade: na abertura da página a tela
    // em branco não apaga o rascunho guardado na sessão.
    if (!tokenAdmin() || abaAdminAtual !== 'config') return;
    // Aba falhou ao abrir e ainda não há esperado: o digitado
    // vira rascunho mesmo assim (memória + sessão), em vez de
    // sumir no F5/troca de aba. Rascunho sem leitura anterior
    // (F5 com a aba ainda falhando) entra junto, campo a campo.
    const alteradosTela = camposAlteradosSemLeitura(
      valores, valoresIniciaisConfigAdmin);
    const anterior = rascunhoConfigAdmin
      && rascunhoConfigAdmin.sem_leitura ? rascunhoConfigAdmin : null;
    const valoresJuntos = anterior
      ? { ...anterior.valores } : { ...valores };
    for (const campo of alteradosTela) valoresJuntos[campo] = valores[campo];
    const alterados = [...new Set([
      ...(anterior ? anterior.alterados : []), ...alteradosTela,
    ])];
    rascunhoConfigAdmin = alterados.length
      ? { valores: valoresJuntos, esperado: null,
          sem_leitura: true, alterados }
      : null;
    gravarRascunhosAdminSessao('config');
    return;
  }
  const centavos = (v) => (v == null ? null : Math.round(v * 100));
  const formularioPadrao = JSON.stringify(FORMULARIO_PAUSA_PADRAO);
  const sujo = centavos(parseDinheiroCliente(valores.taxa_texto))
      !== centavos(configAdminLida.taxa_entrega)
    || centavos(parseDinheiroCliente(valores.gratis_texto))
      !== centavos(configAdminLida.frete_gratis_acima)
    || PAGAMENTOS_FIXOS.some((f) =>
      valores.pagamentos[f.chave] !== configAdminLida.pagamentos[f.chave])
    || valores.whatsapp.replace(/\D/g, '')
      !== configAdminLida.whatsapp.replace(/\D/g, '')
    || valores.endereco_loja.trim() !== (configAdminLida.endereco_loja || '').trim()
    || JSON.stringify(valores.horarios)
      !== JSON.stringify(normalizarHorariosCliente(configAdminLida.horarios))
    || JSON.stringify(valores.datas_fechadas)
      !== JSON.stringify(normalizarDatasFechadasCliente(configAdminLida.datas_fechadas))
    || JSON.stringify(valores.horarios_especiais)
      !== JSON.stringify(normalizarHorariosEspeciaisCliente(configAdminLida.horarios_especiais))
    || JSON.stringify(valores.pausa_formulario) !== formularioPadrao
    || !!valores.outra_data_pendente
    || !!(valores.outra_data_formulario
      && valores.outra_data_formulario.aberto
      && valores.outra_data_formulario.valor)
    || feriadoEdicaoSujaConfig();
  rascunhoConfigAdmin = sujo
    ? { valores, esperado: configAdminLida } : null;
  gravarRascunhosAdminSessao('config');
}
function snapshotPerfilAdmin(eu) {
  return {
    nome: String((eu && eu.nome) || ''),
    telefone: String((eu && eu.telefone) || ''),
  };
}
function valoresPerfilAdminDaTela() {
  return {
    nome: document.getElementById('perfil-admin-nome').value,
    telefone: telefoneDoCampo('perfil-admin-telefone'),
    novo_email: document.getElementById('perfil-admin-novo-email').value,
    confirmar_email: document.getElementById('perfil-admin-confirmar-novo-email').value,
  };
}
function capturarRascunhoPerfilAdmin() {
  const valores = valoresPerfilAdminDaTela();
  if (!perfilAdminLido) {
    if (!tokenAdmin() || abaAdminAtual !== 'perfil') return;
    const alteradosTela = camposAlteradosSemLeitura(
      valores, valoresIniciaisPerfilAdmin);
    const anterior = rascunhoPerfilAdmin
      && rascunhoPerfilAdmin.sem_leitura ? rascunhoPerfilAdmin : null;
    const valoresJuntos = anterior
      ? { ...anterior.valores } : { ...valores };
    for (const campo of alteradosTela) valoresJuntos[campo] = valores[campo];
    const alterados = [...new Set([
      ...(anterior ? anterior.alterados : []), ...alteradosTela,
    ])];
    rascunhoPerfilAdmin = alterados.length
      ? { valores: valoresJuntos, esperado: null,
          sem_leitura: true, alterados }
      : null;
    gravarRascunhosAdminSessao('perfil');
    return;
  }
  const sujo = valores.nome.trim() !== perfilAdminLido.nome.trim()
    || valores.telefone.replace(/\D/g, '')
      !== perfilAdminLido.telefone.replace(/\D/g, '')
    || !!valores.novo_email.trim() || !!valores.confirmar_email.trim();
  rascunhoPerfilAdmin = sujo
    ? { valores, esperado: perfilAdminLido } : null;
  gravarRascunhosAdminSessao('perfil');
}

// Configuração recém-lida na tela inteira (sem rascunho por cima).
function aplicarConfigAdminFresca(cfg) {
  configAdminLida = snapshotConfigAdmin(cfg);
  pausasConfigLidas = configAdminLida.pausas;
  definirCampoDinheiro('cfg-taxa', cfg.taxa_entrega);
  definirCampoDinheiro('cfg-gratis', cfg.frete_gratis_acima);
  const habilitadas = new Set((cfg.formas_pagamento || []).map(chavePagamento));
  for (const forma of PAGAMENTOS_FIXOS) {
    document.getElementById(forma.campo).checked = cfg.pagamentos
      ? !!cfg.pagamentos[forma.chave]
      : habilitadas.has(forma.chave);
  }
  preencherTelefone('cfg-whatsapp', cfg.whatsapp);
  document.getElementById('cfg-endereco-loja').value = cfg.endereco_loja || '';
  aplicarFormularioPausaConfig(null);
  preencherHorariosConfig(cfg.horarios, cfg.datas_fechadas,
    cfg.horarios_especiais);
}
// Primeira leitura que deu certo depois de digitar sem leitura:
// valores frescos por baixo e só os campos digitados por cima —
// campo não tocado não volta em branco nem apaga o atual. O
// esperado passa a ser o recém-lido e o digitado vira rascunho
// comum (some se já era igual ao gravado).
function aplicarDigitadoSemLeituraConfig(cfg, digitado) {
  aplicarConfigAdminFresca(cfg);
  const valores = valoresConfigAdminDaTela();
  for (const campo of digitado.alterados) {
    if (campo in digitado.valores) valores[campo] = digitado.valores[campo];
  }
  aplicarValoresConfigAdmin(valores);
  renderPausaConfig();
  capturarRascunhoConfigAdmin();
}
async function carregarAdminConfig(forcar = false) {
  const token = tokenAdmin();
  const seq = ++seqConfigAdmin;
  // O que está na tela ao começar: se o lojista digitar enquanto a
  // resposta vem, o digitado manda — a resposta não cobre o campo.
  const valoresAoComecar = JSON.stringify(valoresConfigAdminDaTela());
  const cfg = await api('/api/admin/config', { token });
  // Saiu/trocou de conta, ou uma carga/salvamento mais novo já
  // começou: resposta velha fora, sem repovoar campo nem rascunho.
  if (tokenAdmin() !== token || seq !== seqConfigAdmin) return;
  seqPausasConfig++; // busca de pausas em voo não reaplica lista velha
  if (!forcar) restaurarRascunhosAdminSessao();
  const ehTotal = (adminEuGuardado() || {}).papel === 'total';
  document.getElementById('cfg-somente-total').hidden = ehTotal;
  // Lojista comum nem vê o campo de senha atual: tudo o resto já
  // está desabilitado e o campo convidava a digitar senha à toa.
  const rotuloSenhaCfg = document.getElementById('cfg-senha-atual-rotulo');
  if (rotuloSenhaCfg) rotuloSenhaCfg.hidden = !ehTotal;
  for (const id of ['cfg-taxa', 'cfg-gratis', 'cfg-whatsapp',
    'cfg-endereco-loja', 'cfg-senha-atual', 'btn-salvar-config',
    ...PAGAMENTOS_FIXOS.map((f) => f.campo)]) {
    document.getElementById(id).disabled = !ehTotal;
  }
  // Horários/Feriados/Pausas: lojista comum vê as listas, mas os
  // controles nascem desligados (render usa ehTotalConfig).
  document.querySelectorAll('.pais-telefone[data-telefone-para="cfg-whatsapp"]')
    .forEach((sel) => { sel.disabled = !ehTotal; });
  const valoresAgora = valoresConfigAdminDaTela();
  if (JSON.stringify(valoresAgora) !== valoresAoComecar) {
    if (!forcar && !configAdminLida
        && !(rascunhoConfigAdmin && rascunhoConfigAdmin.esperado)) {
      // Digitou durante a PRIMEIRA leitura (ou com a aba falhando
      // antes): só o digitado entra por cima do recém-lido.
      const anterior = rascunhoConfigAdmin
        && rascunhoConfigAdmin.sem_leitura ? rascunhoConfigAdmin : null;
      const alteradosTela = camposAlteradosSemLeitura(
        valoresAgora, valoresIniciaisConfigAdmin);
      const valoresJuntos = anterior
        ? { ...anterior.valores } : { ...valoresAgora };
      for (const campo of alteradosTela) {
        valoresJuntos[campo] = valoresAgora[campo];
      }
      aplicarDigitadoSemLeituraConfig(cfg, {
        valores: valoresJuntos,
        alterados: [...new Set([
          ...(anterior ? anterior.alterados : []), ...alteradosTela,
        ])],
      });
      return;
    }
    // Digitou enquanto carregava: fica o digitado, como rascunho
    // sobre o esperado de antes (ou o recém-lido, na recarga
    // forçada) — salvar confere o esperado no servidor igual.
    const esperado = forcar
      ? snapshotConfigAdmin(cfg)
      : normalizarSnapshotConfigAdmin(
        (rascunhoConfigAdmin && rascunhoConfigAdmin.esperado)
        || configAdminLida || snapshotConfigAdmin(cfg));
    // Pausas sempre frescas do servidor, mesmo com rascunho: o
    // esperado velho da pausa não volta ao reabrir a aba.
    esperado.pausas = normalizarPausasCliente(
      cfg.pausas || cfg.storePauses || cfg.pausa);
    esperado.pausa = normalizarPausaCliente(esperado.pausas);
    configAdminLida = esperado;
    pausasConfigLidas = esperado.pausas;
    rascunhoConfigAdmin = { valores: valoresAgora, esperado };
    gravarRascunhosAdminSessao('config');
    renderHorarioFuncionamentoConfig();
    return;
  }
  if (rascunhoConfigAdmin && !forcar) {
    if (rascunhoConfigAdmin.sem_leitura) {
      aplicarDigitadoSemLeituraConfig(cfg, rascunhoConfigAdmin);
      return;
    }
    // Volta para a aba com edição não salva: restaura o digitado e
    // mantém o esperado de quando a tela abriu (se outro aparelho
    // salvou no meio, o servidor recusa e a tela recarrega).
    configAdminLida = normalizarSnapshotConfigAdmin(
      rascunhoConfigAdmin.esperado);
    configAdminLida.pausas = normalizarPausasCliente(
      cfg.pausas || cfg.storePauses || cfg.pausa);
    configAdminLida.pausa = normalizarPausaCliente(configAdminLida.pausas);
    rascunhoConfigAdmin.esperado.pausas = configAdminLida.pausas;
    rascunhoConfigAdmin.esperado.pausa = configAdminLida.pausa;
    pausasConfigLidas = configAdminLida.pausas;
    aplicarValoresConfigAdmin(rascunhoConfigAdmin.valores);
    renderPausaConfig();
    return;
  }
  rascunhoConfigAdmin = null;
  gravarRascunhosAdminSessao('config');
  aplicarConfigAdminFresca(cfg);
}
// Ciclo de ~1min com Configurações aberta: acompanha o outro
// aparelho (taxa, WhatsApp, horários, feriados, pausas) quando a
// tela está limpa. Com edição suja/rascunho (inclusive formulário
// de pausa, "Outra data" ou feriado não aplicado), preserva o
// digitado e só as pausas acompanham, como antes — salvar continua
// conferindo o esperado e recusando por cima do outro aparelho.
// Sem mudança no servidor, não redesenha nem mexe no foco.
async function recarregarAdminConfigCiclo() {
  const token = tokenAdmin();
  if (!token) return;
  if (!configAdminLida) {
    // Aba ainda sem leitura (abertura falhou): o carregamento de
    // sempre preserva o digitado sem leitura por cima do fresco.
    await carregarAdminConfig().catch(() => {});
    return;
  }
  capturarRascunhoConfigAdmin();
  if (rascunhoConfigAdmin) {
    await atualizarPausasDoServidorConfig(token).catch(() => {});
    return;
  }
  const valoresAoComecar = JSON.stringify(valoresConfigAdminDaTela());
  const seq = ++seqConfigAdmin;
  const seqPausas = ++seqPausasConfig;
  let cfg;
  try {
    cfg = await api('/api/admin/config', { token });
  } catch (e) { return; /* mantém a tela; próximo ciclo tenta */ }
  if (tokenAdmin() !== token || seq !== seqConfigAdmin
      || seqPausas !== seqPausasConfig) return;
  capturarRascunhoConfigAdmin();
  if (rascunhoConfigAdmin
      || JSON.stringify(valoresConfigAdminDaTela()) !== valoresAoComecar) {
    // Digitou durante a busca: o digitado manda. Só as pausas
    // acompanham, com o esperado das outras configurações intacto.
    const novas = normalizarPausasCliente(
      cfg.pausas || cfg.storePauses || cfg.pausa);
    const atuais = pausasAtualConfig();
    aplicarConfig(cfg);
    pausasConfigLidas = novas;
    configAdminLida.pausas = novas;
    configAdminLida.pausa = normalizarPausaCliente(novas);
    if (rascunhoConfigAdmin && rascunhoConfigAdmin.esperado) {
      rascunhoConfigAdmin.esperado.pausas = novas;
      rascunhoConfigAdmin.esperado.pausa = configAdminLida.pausa;
    }
    if (JSON.stringify(novas) !== JSON.stringify(atuais)) {
      renderPausaConfig();
    }
    return;
  }
  const snapshotNovo = snapshotConfigAdmin(cfg);
  if (JSON.stringify(snapshotNovo)
      === JSON.stringify(normalizarSnapshotConfigAdmin(configAdminLida))) {
    return; // outro aparelho não mexeu: tela e foco intactos
  }
  // Mudou lá e aqui está limpo: aplica o fresco preservando onde
  // o lojista está (sub-aba, editor de dia/feriado limpo aberto,
  // formulário "Outra data" aberto vazio e o foco do teclado).
  const abaHorario = abaHorarioConfigAtual;
  const diaAberto = diaHorarioAbertoConfig;
  const feriadoAberto = feriadoAbertoConfig;
  const outraDataAberta = formularioOutraDataAbertoConfig;
  const ativo = document.activeElement;
  const focoId = ativo && ativo.id
    && document.getElementById('aba-config')?.contains(ativo)
    ? ativo.id : null;
  const selecaoInicio = focoId && typeof ativo.selectionStart === 'number'
    ? ativo.selectionStart : null;
  const selecaoFim = focoId && typeof ativo.selectionEnd === 'number'
    ? ativo.selectionEnd : null;
  aplicarConfig(cfg);
  rascunhoConfigAdmin = null;
  gravarRascunhosAdminSessao('config');
  aplicarConfigAdminFresca(cfg);
  renderPausaConfig();
  diaHorarioAbertoConfig = diaAberto;
  renderDiasHorarioConfig();
  formularioOutraDataAbertoConfig = outraDataAberta;
  renderFormularioOutraDataConfig();
  if (feriadoAberto
      && listaFeriadosConfig().some((item) => item.data === feriadoAberto)) {
    alternarEditorFeriadoConfig(feriadoAberto);
  }
  abaHorarioConfig(abaHorario);
  if (focoId) {
    const alvo = document.getElementById(focoId);
    if (alvo && !alvo.disabled) {
      alvo.focus({ preventScroll: true });
      if (selecaoInicio != null && alvo.setSelectionRange) {
        try {
          alvo.setSelectionRange(selecaoInicio, selecaoFim);
        } catch { /* campo sem seleção */ }
      }
    }
  }
}

async function salvarConfig(event) {
  event.preventDefault();
  // Conta capturada no começo: se sair/trocar de conta com o
  // salvamento em voo, a resposta é descartada — nada de repovoar
  // o painel oculto nem mostrar "salvo" para outra conta.
  const token = tokenAdmin();
  const taxa = parseDinheiroCliente(document.getElementById('cfg-taxa').value);
  const gratis = parseDinheiroCliente(document.getElementById('cfg-gratis').value);
  // Valida TUDO antes de qualquer confirmação (WhatsApp/taxa/
  // fechamento parcial): confirmar a troca e só depois ouvir que
  // uma data está inválida fazia confirmar tudo de novo ao corrigir.
  if (taxa == null || taxa > 10000) {
    toast('Taxa de entrega inválida. Use um valor de R$ 0,00 a R$ 10.000, com vírgula (ex.: 7,00).', false, 9000);
    document.getElementById('cfg-taxa').focus();
    return;
  }
  if (gratis == null || gratis > 1000000) {
    toast('Valor do frete grátis inválido. Confira o valor, com vírgula (ex.: 100,00).', false, 9000);
    document.getElementById('cfg-gratis').focus();
    return;
  }
  if (!(gratis > 0)) {
    toast('Frete grátis a partir de R$ 0,00 deixaria TODA entrega grátis. Informe um valor maior que zero (ex.: 100,00) — para entrega sempre grátis, deixe a taxa de entrega em R$ 0,00.', false, 9000);
    document.getElementById('cfg-gratis').focus();
    return;
  }
  const habilitados = PAGAMENTOS_FIXOS
    .filter((f) => document.getElementById(f.campo).checked)
    .map((f) => f.nome);
  if (!habilitados.length) {
    toast('Ligue pelo menos uma forma de pagamento (Pix, Dinheiro ou Cartão).');
    return;
  }
  const whatsappLoja = telefoneDoCampo('cfg-whatsapp');
  const digitosWhats = String(whatsappLoja || '').replace(/\D/g, '');
  const estrangeiro = !digitosWhats.startsWith('55');
  if (!telefoneCanonicoCliente(whatsappLoja)
      || (estrangeiro && digitosWhats.length < 10)) {
    toast('Informe um celular válido para o WhatsApp da loja, com DDD e 9 dígitos (ex.: (32) 98853-2033). Telefone fixo não recebe WhatsApp.', false, 9000);
    document.getElementById('cfg-whatsapp').focus();
    return;
  }
  const whatsappAntigo = configAdminLida ? configAdminLida.whatsapp : '';
  const trocouWhatsapp = digitosWhats !== whatsappAntigo.replace(/\D/g, '');
  // Taxa maior que o limite do frete grátis pede confirmação com o
  // efeito explicado (só quando a taxa ou o limite estão mudando).
  const mexeuTaxaOuLimite = !configAdminLida
    || Math.round(taxa * 100)
      !== Math.round(configAdminLida.taxa_entrega * 100)
    || Math.round(gratis * 100)
      !== Math.round(configAdminLida.frete_gratis_acima * 100);
  const confirmarTaxaMaior = taxa > gratis && mexeuTaxaOuLimite;
  // Endereço da loja de verdade: "null" e só símbolos não vão para
  // o cliente na retirada (o servidor recusa igual). Vazio pode.
  const enderecoLoja = document.getElementById('cfg-endereco-loja').value.trim();
  if (enderecoLoja.length > 200) {
    toast('O endereço da loja precisa ter no máximo 200 caracteres.', false, 9000);
    document.getElementById('cfg-endereco-loja').focus();
    return;
  }
  if (enderecoLoja && (/^(null|undefined)$/i.test(enderecoLoja)
      || !/[\p{L}\p{N}]/u.test(enderecoLoja))) {
    toast('Informe o endereço da loja de verdade (ex.: Avenida Constantino Pinto 265, Centro, Muriaé/MG) — ou deixe vazio para não mostrar endereço.', false, 9000);
    document.getElementById('cfg-endereco-loja').focus();
    return;
  }
  if (feriadoEdicaoSujaConfig()) {
    const data = feriadoEdicaoConfig.data;
    toast(`Você mudou a data ${data.slice(8, 10)}/${data.slice(5, 7)}/${data.slice(0, 4)} na aba Feriados e ainda não tocou em Aplicar. Aplique (ou cancele) antes de salvar as configurações — nada foi salvo.`, false, 9000);
    abaHorarioConfig('feriados');
    document.getElementById(`aplicar-feriado-${data}`)?.focus();
    return;
  }
  // Formulário de pausa e "Outra data" digitados e ainda não
  // aplicados/agendados também não somem no salvar, igual ao
  // feriado sujo acima: salvar limpa os dois formulários, então
  // bloqueia nomeando o que está pendente — aplica/agenda ou
  // apaga/cancela antes, sem perder o digitado em silêncio.
  const pendenciasNaoAplicadas = [];
  const campoOutraDataSalvar = document.getElementById('outra-data-config');
  if (formularioOutraDataAbertoConfig && campoOutraDataSalvar?.value) {
    pendenciasNaoAplicadas.push({
      aba: 'feriados',
      foco: 'btn-abrir-outra-data-config',
      texto: `a data ${fmtDataBRCliente(campoOutraDataSalvar.value)} digitada em "+ Outra data" na aba Feriados (ainda não aberta)`,
    });
  }
  if (outraDataPendenteConfig) {
    pendenciasNaoAplicadas.push({
      aba: 'feriados',
      foco: `aplicar-feriado-${outraDataPendenteConfig}`,
      texto: `a data ${fmtDataBRCliente(outraDataPendenteConfig)} aberta na aba Feriados e ainda não aplicada`,
    });
  }
  if (JSON.stringify(formularioPausaConfig())
      !== JSON.stringify(FORMULARIO_PAUSA_PADRAO)) {
    pendenciasNaoAplicadas.push({
      aba: 'pausas',
      foco: 'btn-criar-pausa',
      texto: 'o formulário de pausa preenchido na aba Pausas (a pausa ainda não foi agendada)',
    });
  }
  if (pendenciasNaoAplicadas.length) {
    toast(`Você tem ${pendenciasNaoAplicadas.map((p) => p.texto).join(' e ')}. Aplique/agende (ou apague/cancele) antes de salvar as configurações — nada foi salvo e nada foi descartado.`, false, 9000);
    abaHorarioConfig(pendenciasNaoAplicadas[0].aba);
    document.getElementById(pendenciasNaoAplicadas[0].foco)?.focus();
    return;
  }
  // Horários por dia: período ligado precisa de início antes do
  // fim, nomeando o dia e abrindo o editor dele; cada tipo precisa
  // de pelo menos um dia aberto na semana.
  const horariosTela = copiaProfundaConfig(horariosConfigEstado);
  for (const tipo of ['entrega', 'retirada']) {
    for (let dia = 0; dia < 7; dia += 1) {
      const periodo = horariosTela[tipo].dias[dia];
      if (!periodo) continue;
      if (!periodo[0] || !periodo[1]
          || minutosDaHoraCliente(periodo[0])
            >= minutosDaHoraCliente(periodo[1])) {
        const rotulo = tipo === 'entrega' ? 'Entrega' : 'Retirada';
        toast(`${rotulo} de ${DIAS_SEMANA_CLIENTE[dia]}: informe o início e o fim, com o início antes do fim — ou desligue ${tipo} nesse dia.`, false, 9000);
        abaHorarioConfig('horarios');
        diaHorarioAbertoConfig = dia;
        renderDiasHorarioConfig(
          `hor-${tipo}-${dia}-${periodo[0] ? 'fim' : 'inicio'}`);
        return;
      }
    }
    if (!horariosTela[tipo].dias.some(Boolean)) {
      toast(`A loja ficaria sem ${tipo} em dia nenhum. Deixe pelo menos um dia da semana com horário de ${tipo}.`, false, 9000);
      abaHorarioConfig('horarios');
      diaHorarioAbertoConfig = 1;
      renderDiasHorarioConfig(`hor-${tipo}-1-ligado`);
      return;
    }
  }
  // Datas fechadas/especiais vêm da aba Feriados (lista conhecida
  // ou botão "Outra data" para data avulsa):
  // o estado já está no formato do servidor; confere os tetos e a
  // contradição fechada x especial nomeando a data, igual servidor.
  const datasFechadas = { datas_fechadas: [...datasFechadasConfigEstado] };
  const horariosEspeciais = {
    horarios_especiais: copiaProfundaConfig(especiaisConfigEstado),
  };
  if (datasFechadas.datas_fechadas.length > 100
      || horariosEspeciais.horarios_especiais.length > 100) {
    toast('São no máximo 100 datas fechadas e 100 horários especiais. Remova datas que já passaram na aba Feriados e tente de novo.', false, 9000);
    abaHorarioConfig('feriados', true);
    return;
  }
  const conflitoEspecial = horariosEspeciais.horarios_especiais
    .find((e) => datasFechadas.datas_fechadas.includes(e.data));
  if (conflitoEspecial) {
    const dataBR = `${conflitoEspecial.data.slice(8, 10)}/${conflitoEspecial.data.slice(5, 7)}/${conflitoEspecial.data.slice(0, 4)}`;
    toast(`A data ${dataBR} está ao mesmo tempo fechada e com horário especial: ou a loja fecha o dia todo, ou abre em horário especial. Confira na aba Feriados e salve de novo — nada foi salvo.`, false, 9000);
    abaHorarioConfig('feriados');
    feriadoAbertoConfig = conflitoEspecial.data;
    renderFeriadosConfig(`linha-feriado-${conflitoEspecial.data}`);
    return;
  }
  // Só agora, com tudo validado, as confirmações — uma vez cada:
  // trocar o WhatsApp (antigo → novo, brasileiro ou não: um dígito
  // errado manda todos os pedidos para outra pessoa) e taxa maior
  // que o limite do frete grátis, com o efeito explicado.
  if (trocouWhatsapp && !confirm(
    `Trocar o WhatsApp da loja de ${formatarTelefone(whatsappAntigo) || whatsappAntigo} `
    + `para ${formatarTelefone(whatsappLoja) || whatsappLoja}? `
    + 'Todos os pedidos vão para o número novo.'
    + (estrangeiro ? ' Atenção: o número novo não é brasileiro.' : ''))) {
    document.getElementById('cfg-whatsapp').focus();
    return;
  }
  if (confirmarTaxaMaior && !confirm(
    `A taxa de entrega (${fmt(taxa)}) ficou maior que o limite do frete grátis (${fmt(gratis)}). `
    + `Na prática: compra abaixo de ${fmt(gratis)} paga ${fmt(taxa)} de entrega `
    + `e, a partir de ${fmt(gratis)}, a entrega sai grátis de uma vez. É isso mesmo?`)) {
    document.getElementById('cfg-taxa').focus();
    return;
  }
  // Fechar só um tipo num dia (sábado sem entrega, especial sem
  // entrega) confirma nomeando cada fechamento novo: apagar os
  // campos sem querer não fecha a entrega de sábado em silêncio.
  const jaExistiam = new Set(configAdminLida
    ? fechamentosParciaisConfig(configAdminLida.horarios,
      configAdminLida.horarios_especiais)
    : []);
  const novosFechamentos = fechamentosParciaisConfig(
    horariosTela, horariosEspeciais.horarios_especiais)
    .filter((f) => !jaExistiam.has(f));
  if (novosFechamentos.length && !confirm(
    `Fechar só um tipo de atendimento: ${novosFechamentos.join('; ')}? `
    + 'Nesse(s) dia(s) o cliente só tem o outro tipo de atendimento '
    + 'e a previsão pula o dia para esse tipo. É isso mesmo?')) {
    return;
  }
  seqConfigAdmin++; // carga em voo de antes não desfaz o salvamento
  seqPausasConfig++; // idem busca de pausas do ciclo
  // A tela como foi enviada: o que mudar durante o salvamento
  // lento (taxa, horário, feriado, formulário de pausa) não some
  // quando a resposta chegar — fica como rascunho não salvo.
  const valoresEnviadosConfig = JSON.stringify(valoresConfigAdminDaTela());
  const corpoSalvarConfig = {
      taxa_entrega: document.getElementById('cfg-taxa').value,
      frete_gratis_acima: document.getElementById('cfg-gratis').value,
      // Interruptores fixos; a config continua a lista dos nomes
      // habilitados (formas_pagamento) no servidor.
      pagamentos: Object.fromEntries(PAGAMENTOS_FIXOS.map((f) => [
        f.chave, document.getElementById(f.campo).checked,
      ])),
      formas_pagamento: habilitados,
      whatsapp: whatsappLoja,
      endereco_loja: document.getElementById('cfg-endereco-loja').value,
      horarios: horariosTela,
      datas_fechadas: datasFechadas.datas_fechadas,
      horarios_especiais: horariosEspeciais.horarios_especiais,
      esperado: configAdminLida,
      confirmar_troca_whatsapp: trocouWhatsapp,
      confirmar_whatsapp_estrangeiro: estrangeiro,
      confirmar_taxa_maior_que_frete_gratis: confirmarTaxaMaior,
      confirmar_fechamento_parcial: novosFechamentos.length > 0,
      senha_atual: document.getElementById('cfg-senha-atual')?.value || '',
  };
  const senhaAtualEnviadaConfig = corpoSalvarConfig.senha_atual;
  // Senha atual enviada não fica digitada depois de salvar, em
  // nenhum ramo; senha diferente digitada durante o envio fica.
  const limparSenhaAtualConfigSeEnviada = () => {
    const campo = document.getElementById('cfg-senha-atual');
    if (campo && campo.value === senhaAtualEnviadaConfig) campo.value = '';
  };
  try {
    let cfg;
    // Horário de hoje já encerrado — especial ou semanal (aplicar
    // seg–sex encurtando hoje fecha o resto do dia): confirma
    // nomeando o efeito e só então reenvia com a flag; nada foi
    // salvo antes. Os dois podem vir um depois do outro.
    const confirmacoesHojeEncerrado = {
      especial_hoje_encerrado: ['confirmar_especial_hoje_encerrado', 'feriados'],
      horario_hoje_encerrado: ['confirmar_horario_hoje_encerrado', 'horarios'],
    };
    for (;;) {
      try {
        cfg = await api('/api/admin/config',
          { metodo: 'PUT', corpo: corpoSalvarConfig, token });
        break;
      } catch (e) {
        const confirmacao = e && e.dados
          && confirmacoesHojeEncerrado[e.dados.codigo];
        if (!confirmacao || corpoSalvarConfig[confirmacao[0]]) throw e;
        if (tokenAdmin() !== token) return;
        const texto = String(e.message || '')
          .replace(new RegExp(`\\s*\\(${confirmacao[0]}\\)`), '')
          .replace(/confirme na tela e salve de novo/i, 'confirme para salvar assim mesmo');
        if (!confirm(`${texto}\n\nSalvar mesmo assim?`)) {
          abaHorarioConfig(confirmacao[1]);
          return;
        }
        corpoSalvarConfig[confirmacao[0]] = true;
      }
    }
    if (tokenAdmin() !== token) return;
    seqConfigAdmin++; // idem carga que começou durante o salvamento
    seqPausasConfig++;
    aplicarConfig(cfg);
    configAdminLida = snapshotConfigAdmin(cfg);
    pausasConfigLidas = configAdminLida.pausas;
    if (JSON.stringify(valoresConfigAdminDaTela())
        !== valoresEnviadosConfig) {
      // Mexeu na tela durante o envio: o salvo vale, e o mexido
      // continua na tela como rascunho sobre o novo esperado —
      // sem resetar horário/feriado/formulário de pausa.
      renderPausaConfig();
      limparSenhaAtualConfigSeEnviada();
      capturarRascunhoConfigAdmin();
      toast('Configurações salvas! O que você mudou durante o salvamento continua na tela, ainda não salvo.', true, 9000);
      return;
    }
    rascunhoConfigAdmin = null;
    gravarRascunhosAdminSessao('config');
    // Formulário de pausa volta ao padrão (digitado antes de
    // salvar foi bloqueado acima; digitado durante o envio ficou
    // como rascunho no ramo anterior).
    aplicarFormularioPausaConfig(null);
    preencherHorariosConfig(cfg.horarios, cfg.datas_fechadas,
      cfg.horarios_especiais);
    limparSenhaAtualConfigSeEnviada();
    toast('Configurações salvas!', true);
    // Fica no painel: recarregar tudo reaplicava a rota e jogava o
    // lojista para a vitrine ao salvar as configurações.
  } catch (e) {
    if (tokenAdmin() !== token) return;
    if (e && e.dados && e.dados.config_alterada) {
      rascunhoConfigAdmin = null;
      gravarRascunhosAdminSessao('config');
      toast(e.message, false, 9000);
      await carregarAdminConfig(true).catch(() => {});
    } else {
      toast(e.message);
    }
  }
}

function atualizarContadorSolicitacoes(total) {
  const contador = document.getElementById('contador-tab-equipe');
  if (contador) contador.textContent = total ? `(${total})` : '';
}
async function atualizarContadorEquipe() {
  const contador = document.getElementById('contador-tab-equipe');
  if (!contador) return;
  if ((adminEuGuardado() || {}).papel !== 'total' || !tokenAdmin()) {
    contador.textContent = '';
    return;
  }
  // Total real do servidor (limite=1: só o contador, sem baixar a
  // lista) — com mais de 100 pendentes o número não mente.
  const token = tokenAdmin();
  const dados = await api('/api/admin/solicitacoes?limite=1', { token });
  if (tokenAdmin() !== token) return;
  atualizarContadorSolicitacoes(dados.total ?? (dados.solicitacoes || []).length);
}
function renderSolicitacoesAdmin() {
  const focoAdmin = capturarFocoAdmin('lista-solicitacoes');
  const { itens, total, temMais } = solicitacoesAdmin;
  atualizarContadorSolicitacoes(total);
  document.getElementById('lista-solicitacoes').innerHTML = (total > 1
    ? `<div class="item-lista"><div class="item-info"><strong>${total} pedidos pendentes</strong></div>`
      + '<div class="acoes"><button class="btn-small perigo" type="button" '
      + 'data-foco-admin="recusar-todas-solicitacoes" '
      + `onclick="recusarTodasSolicitacoes(this)">${itens.length < total ? `Recusar os ${itens.length} mostrados` : 'Recusar todos'}</button></div></div>`
    : '') + (total === 0
    ? '<p class="empty empty-compact">Nenhum pedido de acesso pendente.<br><span class="small">Novos pedidos aparecem aqui para o administrador total aprovar ou recusar.</span></p>'
    : itens.map((s) => `
        <div class="item-lista">
          <div class="item-info"><strong>${esc(s.nome)}</strong><br><small class="muted">${esc(s.email)}${s.telefone ? ` · ${esc(formatarTelefone(s.telefone))}` : ''}<br>Pedido em ${esc(fmtDataHora(s.criado_em))}</small></div>
          <div class="acoes">
            <button class="btn-small" type="button" data-foco-admin="aprovar-solicitacao-${s.id}" data-nome="${esc(s.nome)}" onclick="aprovarSolicitacao(${s.id}, this)">Aprovar</button>
            <button class="btn-small perigo" type="button" data-foco-admin="recusar-solicitacao-${s.id}" data-nome="${esc(s.nome)}" onclick="recusarSolicitacao(${s.id}, this)">Recusar</button>
          </div>
        </div>`).join('')
      + (temMais
        ? `<div class="item-lista"><div class="item-info"><small class="muted">Mostrando ${itens.length} de ${total} pedidos (os mais antigos primeiro).</small></div>`
          + '<div class="acoes"><button class="btn-small" type="button" '
          + 'data-foco-admin="mostrar-mais-solicitacoes" '
          + 'onclick="mostrarMaisSolicitacoes(this)">Mostrar mais</button></div></div>'
        : ''));
  restaurarFocoAdmin(focoAdmin);
}
async function mostrarMaisSolicitacoes(botao) {
  await comBotaoCarregando(botao, 'Carregando…', async () => {
    const token = tokenAdmin();
    // Avança a sequência: recarga da Equipe em voo de antes não
    // encolhe a lista que este "Mostrar mais" está abrindo, e se
    // uma recarga mais nova começar, esta página velha é fora.
    const seq = ++seqEquipeAdmin;
    try {
      // Cursor (criado_em+id do último mostrado), não deslocamento:
      // aprovar um pedido em outro aparelho entre páginas não pula
      // o próximo pendente.
      const params = new URLSearchParams({ limite: '100' });
      if (solicitacoesAdmin.cursor) {
        params.set('depois_de', solicitacoesAdmin.cursor);
      } else {
        params.set('deslocamento', String(solicitacoesAdmin.itens.length));
      }
      const dados = await api('/api/admin/solicitacoes?' + params.toString(),
        { token });
      if (tokenAdmin() !== token || seq !== seqEquipeAdmin) return;
      const conhecidos = new Set(solicitacoesAdmin.itens.map((s) => s.id));
      solicitacoesAdmin.itens.push(
        ...(dados.solicitacoes || []).filter((s) => !conhecidos.has(s.id)));
      solicitacoesAdmin.total = dados.total ?? solicitacoesAdmin.total;
      solicitacoesAdmin.temMais = !!dados.tem_mais;
      solicitacoesAdmin.cursor = dados.proximo_cursor || null;
      renderSolicitacoesAdmin();
      // A assinatura acompanha o que está na tela: o ciclo de 1min
      // não redesenha (nem engole clique) sem mudança de verdade.
      const eu = adminEuGuardado() || {};
      assinaturaEquipeAdmin = JSON.stringify(
        [eu.papel === 'total', eu.id, equipeAdmin, solicitacoesAdmin]);
    } catch (e) {
      if (tokenAdmin() === token && seq === seqEquipeAdmin) toast(e.message);
    }
  });
}
async function carregarEquipe() {
  const token = tokenAdmin();
  if (!token) return;
  const seq = ++seqEquipeAdmin;
  const eu = adminEuGuardado() || {};
  const ehTotal = eu.papel === 'total';
  document.getElementById('equipe-senha-card').hidden = !ehTotal;
  document.getElementById('solicitacoes-card').hidden = !ehTotal;
  document.getElementById('equipe-adicionar-card').hidden = !ehTotal;
  aplicarRascunhoEquipeAdmin();

  const equipe = await api('/api/admin/equipe', { token });
  // Saiu/trocou de conta, ou carga/ação mais nova já começou: a
  // lista velha não volta para o DOM por cima da nova.
  if (tokenAdmin() !== token || seq !== seqEquipeAdmin) return;

  let solicitacoes = null;
  if (ehTotal) {
    // Recarregar (ciclo de 1min, depois de aprovar/recusar) mantém
    // quantos pedidos já estavam abertos no "Mostrar mais": busca
    // por cursor até alcançar esse tanto, sem encolher a lista.
    const alvo = Math.max(100, solicitacoesAdmin.itens.length);
    const itens = [];
    let cursor = null;
    let total = 0;
    let temMais = false;
    do {
      const params = new URLSearchParams({ limite: '100' });
      if (cursor) params.set('depois_de', cursor);
      const dados = await api(
        '/api/admin/solicitacoes?' + params.toString(), { token });
      if (tokenAdmin() !== token || seq !== seqEquipeAdmin) return;
      const conhecidos = new Set(itens.map((x) => x.id));
      itens.push(...(dados.solicitacoes || [])
        .filter((x) => !conhecidos.has(x.id)));
      total = dados.total ?? itens.length;
      temMais = !!dados.tem_mais;
      cursor = dados.proximo_cursor || null;
    } while (temMais && cursor && itens.length < alvo);
    solicitacoes = { itens, total, temMais, cursor };
  }

  // Sem mudança, não redesenha: o ciclo de 1min não perde foco nem
  // engole o clique de quem está aprovando/recusando na lista.
  const assinatura = JSON.stringify([ehTotal, eu.id, equipe, solicitacoes]);
  if (assinatura === assinaturaEquipeAdmin
      && document.getElementById('lista-equipe').innerHTML) return;
  assinaturaEquipeAdmin = assinatura;
  const focoEquipeAdmin = capturarFocoAdmin('lista-equipe');
  equipeAdmin = equipe;
  document.getElementById('lista-equipe').innerHTML = equipe.map((a) => `
    <div class="item-lista">
      <div class="item-info">
        <strong>${esc(a.nome)}</strong>
        <span class="etiqueta">${a.papel === 'total' ? 'Administrador total' : 'Lojista'}</span>
        ${a.email ? `<br><small class="muted">${esc(a.email)}${a.telefone ? ` · ${esc(formatarTelefone(a.telefone))}` : ''}</small>` : ''}
      </div>
      <div class="acoes">
        ${ehTotal && a.id !== eu.id
          ? `<button class="btn-small perigo" type="button" data-foco-admin="remover-lojista-${a.id}" onclick="removerLojista(${a.id}, this)">Remover</button>`
          : ''}
      </div>
    </div>`).join('');

  restaurarFocoAdmin(focoEquipeAdmin);
  if (ehTotal) {
    solicitacoesAdmin = solicitacoes;
    renderSolicitacoesAdmin();
  }
}

// Ação na Equipe (aprovar/recusar/remover/adicionar) com a lista
// acompanhando: erro pode ser tela velha (já decidido/removido em
// outro aparelho), então recarrega para mostrar o atual antes de
// avisar; sucesso com recarga falhando avisa que SALVOU, em vez de
// virar erro e a pessoa repetir a ação.
async function acaoEquipeComRecarga(acao, mensagemSucesso, aoSucesso = null) {
  // Conta capturada no começo: sair/trocar de conta com a ação em
  // voo descarta a resposta — sem recarregar a lista da conta nova
  // no painel oculto, sem limpar formulário que ela digitou e sem
  // mostrar "salvo" para quem não fez a ação.
  const token = tokenAdmin();
  let resultado;
  try {
    resultado = await acao();
  } catch (e) {
    if (tokenAdmin() !== token) return null;
    await carregarEquipe().catch(() => {});
    if (tokenAdmin() !== token) return null;
    toast(e.message);
    return null;
  }
  if (tokenAdmin() !== token) return null;
  // Senha atual não fica digitada na tela depois da ação.
  const campoSenhaEquipe = document.getElementById('equipe-senha-atual');
  if (campoSenhaEquipe) campoSenhaEquipe.value = '';
  if (aoSucesso) aoSucesso(resultado);
  const mensagem = typeof mensagemSucesso === 'function'
    ? mensagemSucesso(resultado) : mensagemSucesso;
  try {
    await carregarEquipe();
    if (tokenAdmin() === token) toast(mensagem, true);
  } catch (e) {
    if (tokenAdmin() === token) {
      toast(`${mensagem} Só não consegui atualizar a lista agora — `
        + 'toque na aba Equipe de novo para conferir.', true, 9000);
    }
  }
  return resultado;
}

function senhaAtualEquipeAdmin() {
  const campo = document.getElementById('equipe-senha-atual');
  return campo ? campo.value : '';
}
function exigirSenhaAtualEquipeAdmin() {
  if (senhaAtualEquipeAdmin()) return true;
  toast('Informe a sua senha atual no campo da aba Equipe para confirmar esta alteração.');
  document.getElementById('equipe-senha-atual')?.focus();
  return false;
}
async function recusarTodasSolicitacoes(botao) {
  // Só os pedidos que estão na tela, com a quantidade na confirmação:
  // pedido que chegou depois da lista aberta (ou além do "Mostrar
  // mais") não é recusado sem o total ter visto.
  const ids = solicitacoesAdmin.itens.map((s) => s.id);
  if (!ids.length) {
    toast('Nenhum pedido na tela para recusar. Recarregue a lista e tente de novo.');
    return;
  }
  const naoMostrados = Math.max(0,
    (solicitacoesAdmin.total || ids.length) - ids.length);
  if (!confirm(`Recusar os ${ids.length} pedido(s) de acesso pendentes que estão na tela? Quem quiser entrar precisa pedir de novo.`
    + (naoMostrados
      ? ` Pedido que não está na tela (${naoMostrados} além destes, ou que chegar agora) NÃO é recusado.`
      : ' Pedido que chegar depois desta confirmação não é recusado.'))) return;
  if (!exigirSenhaAtualEquipeAdmin()) return;
  await comBotaoCarregando(botao, 'Recusando…', async () => {
    await acaoEquipeComRecarga(
      () => api('/api/admin/solicitacoes/recusar-pendentes',
        { metodo: 'POST', corpo: { ids, senha_atual: senhaAtualEquipeAdmin() }, token: tokenAdmin() }),
      (r) => (r.recusados + (r.expirados || 0) === 0
        ? 'Esses pedidos já estavam decididos — nada foi recusado de novo.'
        : `${r.recusados} pedido(s) recusado(s).`
          + (r.expirados
            ? ` ${r.expirados} já tinha(m) expirado (mais de 90 dias aguardando).`
            : '')
          + (r.recusados + (r.expirados || 0) < ids.length
            ? ' Algum já tinha sido decidido em outro aparelho.'
            : '')));
  });
}

function identificacaoEquipeAdmin(pessoa) {
  if (!pessoa) return '';
  const partes = [pessoa.email,
    pessoa.telefone ? formatarTelefone(pessoa.telefone) : '',
    pessoa.papel ? (pessoa.papel === 'total'
      ? 'Administrador total' : 'Lojista') : '']
    .filter(Boolean);
  return partes.length ? ` (${partes.join(' · ')})` : '';
}
async function aprovarSolicitacao(id, botao) {
  const solicitacao = solicitacoesAdmin.itens
    .find((s) => String(s.id) === String(id));
  const nome = (solicitacao && solicitacao.nome)
    || (botao && botao.dataset.nome) || 'esta pessoa';
  if (!confirm(`Aprovar o acesso de ${nome}${identificacaoEquipeAdmin(solicitacao)}? A pessoa passa a entrar como lojista.`)) return;
  if (!exigirSenhaAtualEquipeAdmin()) return;
  await comBotaoCarregando(botao, 'Aprovando…', async () => {
    await acaoEquipeComRecarga(
      () => api(`/api/admin/solicitacoes/${id}/aprovar`,
        { metodo: 'POST', corpo: { senha_atual: senhaAtualEquipeAdmin() }, token: tokenAdmin() }),
      (r) => (r && r.ja_estava
        ? 'Este acesso já estava aprovado — o lojista já pode entrar.'
        : 'Acesso aprovado! O novo lojista já pode entrar.'));
  });
}

async function recusarSolicitacao(id, botao) {
  const solicitacao = solicitacoesAdmin.itens
    .find((s) => String(s.id) === String(id));
  const nome = (solicitacao && solicitacao.nome)
    || (botao && botao.dataset.nome) || 'esta pessoa';
  if (!confirm(`Recusar o pedido de acesso de ${nome}${identificacaoEquipeAdmin(solicitacao)}?`)) return;
  if (!exigirSenhaAtualEquipeAdmin()) return;
  await comBotaoCarregando(botao, 'Recusando…', async () => {
    await acaoEquipeComRecarga(
      () => api(`/api/admin/solicitacoes/${id}/recusar`,
        { metodo: 'POST', corpo: { senha_atual: senhaAtualEquipeAdmin() }, token: tokenAdmin() }),
      (r) => (r && r.ja_estava
        ? 'Este pedido já estava recusado.'
        : 'Pedido recusado.'));
  });
}

let equipeAdmin = [];
async function removerLojista(id, botao) {
  // Só o id no onclick (nome ali era XSS armazenado); o nome para a
  // confirmação vem da lista da equipe já carregada.
  const pessoa = equipeAdmin.find((a) => String(a.id) === String(id));
  const nome = pessoa?.nome || '';
  if (!confirm(`Remover ${nome}${identificacaoEquipeAdmin(pessoa)} da equipe? Ele não vai mais conseguir entrar.`)) return;
  if (!exigirSenhaAtualEquipeAdmin()) return;
  await comBotaoCarregando(botao, 'Removendo…', async () => {
    await acaoEquipeComRecarga(
      () => api(`/api/admin/equipe/${id}`,
        { metodo: 'DELETE', corpo: { senha_atual: senhaAtualEquipeAdmin() }, token: tokenAdmin() }),
      (r) => (r && r.ja_estava
        ? 'Este lojista já tinha sido removido da equipe.'
        : 'Lojista removido.'));
  });
}

async function adicionarLojista(event) {
  event.preventDefault();
  if (document.getElementById('eq-senha').value
      !== document.getElementById('eq-confirmar-senha').value) {
    toast('A senha e a confirmação não são iguais.');
    document.getElementById('eq-confirmar-senha').focus();
    return;
  }
  if (!exigirSenhaAtualEquipeAdmin()) return;
  const foto = fotoFormulario(event.target);
  await acaoEquipeComRecarga(
    () => api('/api/admin/equipe', { metodo: 'POST', corpo: {
      nome: document.getElementById('eq-nome').value,
      email: document.getElementById('eq-email').value,
      telefone: telefoneDoCampo('eq-telefone'),
      senha: document.getElementById('eq-senha').value,
      confirmar_senha: document.getElementById('eq-confirmar-senha').value,
      senha_atual: senhaAtualEquipeAdmin(),
    }, token: tokenAdmin() }),
    (r) => (r && r.ja_estava
      ? 'Este lojista já estava na equipe com esses dados — nada foi duplicado.'
      : 'Lojista adicionado!'),
    () => {
      limparFormularioSeNaoMexeu(event.target, foto);
      capturarRascunhoEquipeAdmin();
    });
}

// Perfil do lojista (aba Meu perfil): nome, e-mail e senha da própria
// conta. O papel é só mostrado — nunca muda pelo perfil. Trocar
// e-mail/senha exige a senha atual (o servidor confere); trocar a senha
// encerra as sessões dos outros aparelhos e esta continua com o token
// novo reemitido pelo servidor.
// Primeira leitura que deu certo depois de digitar sem leitura:
// dados frescos por baixo e só os campos digitados por cima.
function aplicarDigitadoSemLeituraPerfil(eu, digitado) {
  perfilAdminLido = snapshotPerfilAdmin(eu);
  document.getElementById('perfil-admin-nome').value = eu.nome || '';
  preencherTelefone('perfil-admin-telefone', eu.telefone || '');
  const valores = digitado.valores;
  for (const campo of digitado.alterados) {
    if (campo === 'nome') {
      document.getElementById('perfil-admin-nome').value = valores.nome || '';
    } else if (campo === 'telefone') {
      preencherTelefone('perfil-admin-telefone', valores.telefone || '');
    } else if (campo === 'novo_email') {
      document.getElementById('perfil-admin-novo-email').value =
        valores.novo_email || '';
    } else if (campo === 'confirmar_email') {
      document.getElementById('perfil-admin-confirmar-novo-email').value =
        valores.confirmar_email || '';
    }
  }
  capturarRascunhoPerfilAdmin();
}
async function carregarPerfilAdmin(forcar = false) {
  const token = tokenAdmin();
  const seq = ++seqPerfilAdmin;
  const valoresAoComecar = JSON.stringify(valoresPerfilAdminDaTela());
  const eu = await api('/api/admin/eu', { token });
  // Resposta da conta anterior, ou de carga/salvamento mais novo
  // que já começou: fora, sem cobrir o que está na tela.
  if (tokenAdmin() !== token || seq !== seqPerfilAdmin) return;
  guardarAdminEu(eu);
  if (!forcar) restaurarRascunhosAdminSessao();
  document.getElementById('perfil-admin-email-atual').textContent = eu.email;
  document.getElementById('perfil-admin-papel').textContent =
    eu.papel === 'total' ? 'Administrador total' : 'Lojista';
  const valoresAgora = valoresPerfilAdminDaTela();
  if (JSON.stringify(valoresAgora) !== valoresAoComecar) {
    if (!forcar && !perfilAdminLido
        && !(rascunhoPerfilAdmin && rascunhoPerfilAdmin.esperado)) {
      const anterior = rascunhoPerfilAdmin
        && rascunhoPerfilAdmin.sem_leitura ? rascunhoPerfilAdmin : null;
      const alteradosTela = camposAlteradosSemLeitura(
        valoresAgora, valoresIniciaisPerfilAdmin);
      const valoresJuntos = anterior
        ? { ...anterior.valores } : { ...valoresAgora };
      for (const campo of alteradosTela) {
        valoresJuntos[campo] = valoresAgora[campo];
      }
      aplicarDigitadoSemLeituraPerfil(eu, {
        valores: valoresJuntos,
        alterados: [...new Set([
          ...(anterior ? anterior.alterados : []), ...alteradosTela,
        ])],
      });
      return;
    }
    // Digitou enquanto carregava: fica o digitado, como rascunho
    // (senha nunca entra) — a resposta não cobre o campo.
    const esperado = forcar
      ? snapshotPerfilAdmin(eu)
      : ((rascunhoPerfilAdmin && rascunhoPerfilAdmin.esperado)
        || perfilAdminLido || snapshotPerfilAdmin(eu));
    perfilAdminLido = esperado;
    rascunhoPerfilAdmin = { valores: valoresAgora, esperado };
    gravarRascunhosAdminSessao('perfil');
    return;
  }
  if (rascunhoPerfilAdmin && !forcar) {
    if (rascunhoPerfilAdmin.sem_leitura) {
      aplicarDigitadoSemLeituraPerfil(eu, rascunhoPerfilAdmin);
      return;
    }
    // Volta para a aba com edição não salva: restaura o digitado
    // (nome, celular e novo e-mail; senha nunca fica guardada) e
    // mantém o esperado de quando a tela abriu.
    perfilAdminLido = rascunhoPerfilAdmin.esperado;
    const valores = rascunhoPerfilAdmin.valores;
    document.getElementById('perfil-admin-nome').value = valores.nome;
    preencherTelefone('perfil-admin-telefone', valores.telefone);
    document.getElementById('perfil-admin-novo-email').value = valores.novo_email;
    document.getElementById('perfil-admin-confirmar-novo-email').value =
      valores.confirmar_email;
    return;
  }
  rascunhoPerfilAdmin = null;
  gravarRascunhosAdminSessao('perfil');
  perfilAdminLido = snapshotPerfilAdmin(eu);
  document.getElementById('perfil-admin-nome').value = eu.nome || '';
  preencherTelefone('perfil-admin-telefone', eu.telefone || '');
}
// Ciclo de ~1min com Meu perfil aberto: nome/celular/e-mail atual
// acompanham o outro aparelho quando a tela está limpa. Com edição
// suja/rascunho (nome, celular ou novo e-mail digitado), preserva
// o digitado — salvar continua conferindo o esperado. Os campos
// de senha nunca são tocados pela recarga.
async function recarregarPerfilAdminCiclo() {
  const token = tokenAdmin();
  if (!token) return;
  if (!perfilAdminLido) {
    await carregarPerfilAdmin().catch(() => {});
    return;
  }
  capturarRascunhoPerfilAdmin();
  if (rascunhoPerfilAdmin) return;
  const valoresAoComecar = JSON.stringify(valoresPerfilAdminDaTela());
  const seq = ++seqPerfilAdmin;
  let eu;
  try {
    eu = await api('/api/admin/eu', { token });
  } catch (e) { return; /* mantém a tela; próximo ciclo tenta */ }
  if (tokenAdmin() !== token || seq !== seqPerfilAdmin) return;
  capturarRascunhoPerfilAdmin();
  if (rascunhoPerfilAdmin
      || JSON.stringify(valoresPerfilAdminDaTela()) !== valoresAoComecar) {
    return; // digitou durante a busca: o digitado manda
  }
  const ativo = document.activeElement;
  const focoId = ativo && ativo.id
    && document.getElementById('aba-perfil')?.contains(ativo)
    ? ativo.id : null;
  const selecaoInicio = focoId && typeof ativo.selectionStart === 'number'
    ? ativo.selectionStart : null;
  const selecaoFim = focoId && typeof ativo.selectionEnd === 'number'
    ? ativo.selectionEnd : null;
  guardarAdminEu(eu);
  document.getElementById('perfil-admin-email-atual').textContent = eu.email;
  document.getElementById('perfil-admin-papel').textContent =
    eu.papel === 'total' ? 'Administrador total' : 'Lojista';
  rascunhoPerfilAdmin = null;
  gravarRascunhosAdminSessao('perfil');
  perfilAdminLido = snapshotPerfilAdmin(eu);
  document.getElementById('perfil-admin-nome').value = eu.nome || '';
  preencherTelefone('perfil-admin-telefone', eu.telefone || '');
  document.getElementById('admin-quem').textContent =
    `Olá, ${eu.nome} · ${eu.papel === 'total' ? 'Administrador total' : 'Lojista'}`;
  if (focoId) {
    const alvo = document.getElementById(focoId);
    if (alvo && document.activeElement === alvo
        && selecaoInicio != null && alvo.setSelectionRange) {
      try {
        alvo.setSelectionRange(selecaoInicio, selecaoFim);
      } catch { /* campo sem seleção */ }
    }
  }
}

async function salvarNomeAdmin(event) {
  event.preventDefault();
  // Conta capturada no começo: sair/trocar com o salvamento em voo
  // descarta a resposta (sem repovoar painel nem mostrar salvo).
  const token = tokenAdmin();
  seqPerfilAdmin++; // carga em voo de antes não desfaz o salvamento
  try {
    const eu = await api('/api/admin/perfil', { metodo: 'PUT', corpo: {
      nome: document.getElementById('perfil-admin-nome').value,
      telefone: telefoneDoCampo('perfil-admin-telefone'),
      esperado: perfilAdminLido,
    }, token });
    if (tokenAdmin() !== token) return;
    seqPerfilAdmin++;
    guardarAdminEu(eu);
    perfilAdminLido = snapshotPerfilAdmin(eu);
    capturarRascunhoPerfilAdmin(); // novo e-mail digitado continua guardado
    document.getElementById('admin-quem').textContent =
      `Olá, ${eu.nome} · ${eu.papel === 'total' ? 'Administrador total' : 'Lojista'}`;
    toast('Dados salvos!', true);
  } catch (e) {
    if (tokenAdmin() !== token) return;
    if (e && e.dados && e.dados.perfil_alterado) {
      rascunhoPerfilAdmin = null;
      gravarRascunhosAdminSessao('perfil');
      toast(e.message, false, 9000);
      await carregarPerfilAdmin(true).catch(() => {});
    } else {
      toast(e.message);
    }
  }
}

async function trocarEmailAdmin(event) {
  event.preventDefault();
  const novoEmail = document.getElementById('perfil-admin-novo-email').value.trim();
  const confirmarEmail = document.getElementById('perfil-admin-confirmar-novo-email').value.trim();
  if (novoEmail.toLowerCase() !== confirmarEmail.toLowerCase()) {
    toast('O novo e-mail e a confirmação não são iguais. Confira os dois — sem recuperação de senha, e-mail errado perde a conta.');
    document.getElementById('perfil-admin-confirmar-novo-email').focus();
    return;
  }
  const token = tokenAdmin();
  const foto = fotoFormulario(event.target);
  seqPerfilAdmin++; // carga em voo não cobre a troca de e-mail
  try {
    const eu = await api('/api/admin/email', { metodo: 'PUT', corpo: {
      novo_email: novoEmail,
      confirmar_novo_email: confirmarEmail,
      senha_atual: document.getElementById('perfil-admin-email-senha').value,
    }, token });
    if (tokenAdmin() !== token) return; // conta trocou em outra aba
    guardarAdminEu(eu);
    document.getElementById('perfil-admin-email-atual').textContent = eu.email;
    // Idem ao cliente: outros aparelhos caem, este continua logado.
    if (eu.token) localStorage.setItem('token_admin', eu.token);
    limparFormularioSeNaoMexeu(event.target, foto);
    capturarRascunhoPerfilAdmin();
    toast(eu.mensagem || 'E-mail trocado! Da próxima vez que entrar, use o e-mail novo.', true);
  } catch (e) {
    if (!await tratarFalhaTrocaCredencial({
      erro: e, token, tipo: 'email', ehAdmin: true,
      form: event.target, novoEmail,
    }) && tokenAdmin() === token) toast(e.message);
  }
}

async function trocarSenhaAdmin(event) {
  event.preventDefault();
  const nova = document.getElementById('perfil-admin-nova-senha').value;
  if (nova !== document.getElementById('perfil-admin-confirmar-senha').value) {
    toast('A nova senha e a confirmação não são iguais.');
    return;
  }
  if (nova && nova === document.getElementById('perfil-admin-senha-atual').value) {
    toast('A nova senha precisa ser diferente da senha atual.');
    return;
  }
  const token = tokenAdmin();
  const foto = fotoFormulario(event.target);
  seqPerfilAdmin++; // idem troca de senha
  try {
    const r = await api('/api/admin/senha', { metodo: 'PUT', corpo: {
      senha_atual: document.getElementById('perfil-admin-senha-atual').value,
      nova_senha: nova,
    }, token });
    if (tokenAdmin() !== token) return; // conta trocou em outra aba
    if (r.token) localStorage.setItem('token_admin', r.token);
    limparFormularioSeNaoMexeu(event.target, foto);
    toast(r.mensagem || 'Senha trocada!', true);
  } catch (e) {
    if (!await tratarFalhaTrocaCredencial({
      erro: e, token, tipo: 'senha', ehAdmin: true, form: event.target,
    }) && tokenAdmin() === token) toast(e.message);
  }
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
  botao.setAttribute('aria-pressed', mostrando ? 'true' : 'false');
}

function ligarOlhosSenha() {
  document.querySelectorAll('input[type="password"]').forEach((campo) => {
    if (!campo.id || campo.closest('.campo-senha')) return;
    campo.dataset.senha = '1'; // limpar/sair reconhece e fecha o olho
    const envoltorio = document.createElement('span');
    envoltorio.className = 'campo-senha';
    campo.parentNode.insertBefore(envoltorio, campo);
    envoltorio.appendChild(campo);
    const botao = document.createElement('button');
    botao.type = 'button';
    botao.className = 'btn-olho';
    botao.setAttribute('aria-label', 'Mostrar senha');
    botao.setAttribute('aria-pressed', 'false');
    botao.innerHTML = OLHO_ABERTO + OLHO_FECHADO;
    botao.addEventListener('click', () => alternarSenha(campo.id, botao));
    envoltorio.appendChild(botao);
  });
}

// ---------------------------------------------------------------------------
// Liga o carregamento visível nos formulários e nas listas: um padrão
// só, sem repetir a trava em cada função. Formulário: o botão de enviar
// mostra spinner + texto de espera e não aceita clique duplo. Lista:
// "Carregando…" na primeira carga e "Atualizando…" discreto depois.
// ---------------------------------------------------------------------------
// [texto de espera, grupo da trava de envio duplo] — irmãos que
// mexem na mesma conta compartilham o grupo e não enviam juntos.
const FORMULARIOS_COM_CARREGAMENTO = {
  loginCliente: ['Entrando…', 'entrar-cliente'],
  registrarCliente: ['Criando conta…', 'entrar-cliente'],
  salvarDadosCliente: ['Salvando…', 'conta-cliente'],
  trocarEmailCliente: ['Trocando e-mail…', 'conta-cliente'],
  trocarSenhaCliente: ['Trocando senha…', 'conta-cliente'],
  solicitarAcesso: ['Enviando pedido…', 'entrar-admin'],
  loginAdmin: ['Entrando…', 'entrar-admin'],
  salvarProduto: ['Salvando produto…', 'produto-admin'],
  criarCategoria: ['Adicionando…', 'categoria-admin'],
  salvarConfig: ['Salvando…', 'config-admin'],
  adicionarLojista: ['Adicionando…', 'equipe-admin'],
  salvarNomeAdmin: ['Salvando…', 'perfil-admin'],
  trocarEmailAdmin: ['Trocando e-mail…', 'perfil-admin'],
  trocarSenhaAdmin: ['Trocando senha…', 'perfil-admin'],
};
for (const [nome, [texto, grupo]] of Object.entries(FORMULARIOS_COM_CARREGAMENTO)) {
  const original = window[nome];
  if (typeof original !== 'function') continue;
  window[nome] = (event) => comFormularioCarregando(
    event, texto, () => original(event), grupo);
}

const LISTAS_COM_CARREGAMENTO = {
  carregarAdminProdutos: ['lista-produtos-admin'],
  carregarAdminCategorias: ['lista-categorias-admin'],
  carregarAdminPedidos: ['lista-pedidos-admin'],
  carregarAdminLembretes: ['lista-lembretes-admin'],
  carregarAdminCarrinhos: ['lista-carrinhos-admin'],
  carregarAdminClientes: ['lista-clientes-admin'],
  carregarEquipe: ['lista-equipe', 'lista-solicitacoes'],
  carregarAdminConfig: ['aba-config'],
  carregarPerfilAdmin: ['aba-perfil'],
  atualizarConta: ['meus-pedidos'],
};
for (const [nome, ids] of Object.entries(LISTAS_COM_CARREGAMENTO)) {
  const original = window[nome];
  if (typeof original !== 'function') continue;
  window[nome] = (...args) => comCarregandoLista(ids, () => original(...args));
}

// ---------------------------------------------------------------------------
ligarOlhosSenha();
ligarAvisosSenha();
iniciarContadoresCheckout();
iniciarContadoresConta();
iniciarRascunhoCheckoutConvidado();
iniciarRascunhoAdminSessao();
resolverLoginDuplicadoAntigo();
atualizarBotaoConta(); // já nasce certo, sem piscar o rótulo errado
iniciarAvisoAndamentoCliente(); // cliente já logado: andamento avisa na tela
carregarTudo();
// Pedido fechado sem enviar no WhatsApp (fechou a confirmação ou
// atualizou a página): o botão de enviar volta como aviso.
setTimeout(recuperarLinkWhatsPendente, 1200);
// Voltou do WhatsApp para a loja: o aviso de pendente reaparece
// para marcar "Já enviei" (clicar no link, sozinho, não marca).
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && aguardandoRetornoWhats) {
    aguardandoRetornoWhats = false;
    recuperarLinkWhatsPendente();
  }
});
