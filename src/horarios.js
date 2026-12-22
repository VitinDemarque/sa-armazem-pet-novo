// Horários de entrega e retirada da loja (regra do dono, 21/12/2026):
//   Entrega:  seg–sex 8h–18h, sábado 8h–12h.
//   Retirada: seg–sex 8h–18h30, sábado 8h–13h.
//   Domingo e feriados: fechado (sem entrega nem retirada).
// Pedido de entrega feito depois do horário daquele dia NÃO sai no
// mesmo dia: o motoboy já parou, então a previsão é o próximo dia
// com entrega (sexta à noite sai sábado de manhã; sábado à tarde e
// domingo saem segunda). O pedido nunca é bloqueado por horário —
// o checkout avisa antes de confirmar e a previsão fica gravada no
// pedido e na mensagem de WhatsApp. Feriado/data fechada é uma
// lista editável em Configurações (só o administrador total), já
// preenchida com o Natal de 2026 e os feriados nacionais de 2027:
// a previsão pula essas datas igual pula domingo, e o aviso do
// checkout nomeia o fechamento (24/12 à noite sai sábado 26/12,
// nunca no Natal). O texto "feriados fechado" acompanha a lista:
// sem data fechada futura na lista, ele some (feriado fora da
// lista é dia de loja aberta) e Configurações avisa o dono.
//
// Os horários ficam na configuração (Configurações, só o
// administrador total altera) neste formato:
//   { entrega:  { semana: ['08:00','18:00'], sabado: ['08:00','12:00'], domingo: null },
//     retirada: { semana: ['08:00','18:30'], sabado: ['08:00','13:00'], domingo: null } }
// domingo null = fechado; para abrir domingo um dia, basta gravar
// ['08:00','12:00'] aqui (o texto e a previsão acompanham) — a tela
// de Configurações tem os campos de domingo (vazios = fechado),
// para salvar outra coisa nunca fechar um domingo aberto.
//
// A conta é sempre no fuso da loja (America/Sao_Paulo), mesmo se o
// servidor ou o aparelho do cliente estiver em outro fuso: quem
// manda é a hora em Muriaé. A tela (public/app.js) tem a mesma
// lógica copiada entre os marcadores [horarios-loja:...] — mudou
// aqui, muda lá igual (o teste de paridade confere os dois).

const HORARIOS_PADRAO = {
  entrega: { semana: ['08:00', '18:00'], sabado: ['08:00', '12:00'], domingo: null },
  retirada: { semana: ['08:00', '18:30'], sabado: ['08:00', '13:00'], domingo: null },
};

const DIAS_SEMANA = ['domingo', 'segunda-feira', 'terça-feira',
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
const DATAS_FECHADAS_PADRAO = [
  '2026-12-25',
  '2027-01-01', '2027-03-26', '2027-04-21', '2027-05-01',
  '2027-09-07', '2027-10-12', '2027-11-02', '2027-11-15',
  '2027-11-20', '2027-12-25',
];
const MAX_DATAS_FECHADAS = 100;
const p2 = (n) => String(n).padStart(2, '0');

// Aceita AAAA-MM-DD (tela/API) e DD/MM/AAAA (digitado à mão).
// Devolve a data ISO ou null se não for uma data de verdade
// (31/02 não existe e não entra).
function dataFechadaISO(valor) {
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
  return `${ano}-${p2(mes)}-${p2(dia)}`;
}
// Valida a lista inteira vinda da tela/API: cada data precisa
// existir; repetida conta uma vez; sai ordenada. Lista vazia é
// válida (loja abre em todo feriado, se o dono quiser).
function validarDatasFechadas(valor) {
  if (!Array.isArray(valor)) {
    return { erro: 'Datas fechadas em formato inválido. Informe uma data por linha, no formato DD/MM/AAAA (ex.: 25/12/2026).' };
  }
  if (valor.length > MAX_DATAS_FECHADAS) {
    return { erro: `São no máximo ${MAX_DATAS_FECHADAS} datas fechadas. Apague as que já passaram e tente de novo.` };
  }
  const datas = new Set();
  for (const item of valor) {
    const iso = dataFechadaISO(item);
    if (!iso) {
      return { erro: `"${String(item).trim()}" não é uma data válida. Use DD/MM/AAAA (ex.: 25/12/2026), uma data por linha.` };
    }
    datas.add(iso);
  }
  return { datas_fechadas: [...datas].sort() };
}
// Leitura da configuração gravada: sem lista gravada (null) vale o
// padrão (Natal 2026 + feriados de 2027); lista gravada vale como
// está (vazia fica
// vazia), só descartando item torto para nunca quebrar a previsão.
function normalizarDatasFechadas(valor) {
  if (valor == null) return [...DATAS_FECHADAS_PADRAO];
  if (!Array.isArray(valor)) return [...DATAS_FECHADAS_PADRAO];
  const datas = new Set();
  for (const item of valor) {
    const iso = dataFechadaISO(item);
    if (iso) datas.add(iso);
  }
  return [...datas].sort().slice(0, MAX_DATAS_FECHADAS);
}

function horaValida(valor) {
  return typeof valor === 'string'
    && /^([01]\d|2[0-3]):[0-5]\d$/.test(valor.trim());
}
function minutosDaHora(valor) {
  const [h, m] = String(valor).split(':').map(Number);
  return h * 60 + m;
}
// Um período válido: [início, fim] com início antes do fim, ou null
// (fechado naquele dia). Qualquer outra coisa é inválida.
function periodoValido(valor) {
  if (valor == null) return null;
  if (!Array.isArray(valor) || valor.length !== 2
      || !horaValida(valor[0]) || !horaValida(valor[1])) return undefined;
  const inicio = valor[0].trim();
  const fim = valor[1].trim();
  if (minutosDaHora(inicio) >= minutosDaHora(fim)) return undefined;
  return [inicio, fim];
}
// Valida o objeto inteiro vindo da tela/API. Semana e sábado são
// obrigatórios nos dois tipos (apagar sem querer fecharia a loja);
// domingo pode vir null (fechado) ou um período.
function validarHorarios(valor) {
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) {
    return { erro: 'Horários em formato inválido. Recarregue a página e tente de novo.' };
  }
  const horarios = {};
  for (const tipo of ['entrega', 'retirada']) {
    const bruto = valor[tipo];
    if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) {
      return { erro: `Informe os horários de ${tipo} (segunda a sexta e sábado).` };
    }
    horarios[tipo] = {};
    for (const dia of ['semana', 'sabado', 'domingo']) {
      const periodo = periodoValido(bruto[dia]);
      if (periodo === undefined || (dia !== 'domingo' && periodo === null)) {
        const rotuloDia = dia === 'semana' ? 'de segunda a sexta'
          : dia === 'sabado' ? 'de sábado' : 'de domingo';
        return { erro: `Horário de ${tipo} ${rotuloDia} inválido: informe início e fim (ex.: 08:00 às 18:00), com o início antes do fim.` };
      }
      horarios[tipo][dia] = periodo;
    }
  }
  return { horarios };
}
// Leitura da configuração gravada: o que estiver torto volta ao
// padrão daquele pedaço, nunca quebra a loja nem fecha tudo.
function normalizarHorarios(valor) {
  const resultado = validarHorarios(valor);
  if (resultado.horarios) return resultado.horarios;
  const horarios = JSON.parse(JSON.stringify(HORARIOS_PADRAO));
  if (valor && typeof valor === 'object') {
    for (const tipo of ['entrega', 'retirada']) {
      for (const dia of ['semana', 'sabado', 'domingo']) {
        const periodo = periodoValido(valor[tipo] && valor[tipo][dia]);
        if (periodo !== undefined && (dia === 'domingo' || periodo !== null)) {
          horarios[tipo][dia] = periodo;
        }
      }
    }
  }
  return horarios;
}

function fmtHora(hora) {
  const [h, m] = String(hora).split(':');
  return m === '00' ? `${Number(h)}h` : `${Number(h)}h${m}`;
}
function textoPeriodo(periodo) {
  return `${fmtHora(periodo[0])} às ${fmtHora(periodo[1])}`;
}
// A lista tem alguma data fechada de hoje em diante (hora de
// Muriaé)? É isso que autoriza o texto a dizer "feriados fechado":
// lista vazia ou só com datas passadas = feriado fora da lista é
// dia aberto, e o texto não pode prometer o contrário.
function temDataFechadaFutura(datasFechadas, agora = new Date()) {
  const sp = partesSaoPaulo(agora);
  const hojeISO = `${sp.ano}-${p2(sp.mes)}-${p2(sp.dia)}`;
  return normalizarDatasFechadas(datasFechadas).some((d) => d >= hojeISO);
}
// Texto que o cliente lê, na mesma redação do protótipo: "de
// segunda a sexta das 8h às 18h e sábado das 8h às 12h; domingos e
// feriados fechado". O trecho dos feriados só entra com data
// fechada futura na lista; domingo aberto entra como período e o
// "domingos fechado" some.
function textoHorario(tipo, horarios, datasFechadas) {
  const h = normalizarHorarios(horarios)[tipo];
  let texto = `de segunda a sexta das ${textoPeriodo(h.semana)}`
    + ` e sábado das ${textoPeriodo(h.sabado)}`;
  if (h.domingo) texto += ` e domingo das ${textoPeriodo(h.domingo)}`;
  const feriados = temDataFechadaFutura(datasFechadas);
  if (!h.domingo && feriados) texto += '; domingos e feriados fechado';
  else if (!h.domingo) texto += '; domingos fechado';
  else if (feriados) texto += '; feriados fechado';
  return texto;
}

// Data/hora de agora em Muriaé, em pedaços (ano, mês, dia, dia da
// semana 0=domingo, minutos do dia com segundos para a fronteira do
// fechamento ser exata: 17:59:59 ainda entrega, 18:00:00 já não).
function partesSaoPaulo(agora = new Date()) {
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
function periodoDoDia(horariosTipo, diaSemana) {
  if (diaSemana === 0) return horariosTipo.domingo;
  if (diaSemana === 6) return horariosTipo.sabado;
  return horariosTipo.semana;
}
function somarDias(ano, mes, dia, dias) {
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
function previsaoRecebimento(tipo, horarios, agora = new Date(), datasFechadas) {
  const h = normalizarHorarios(horarios)[tipo === 'retirada' ? 'retirada' : 'entrega'];
  const rotulo = tipo === 'retirada' ? 'retirada' : 'entrega';
  const fechadas = new Set(normalizarDatasFechadas(datasFechadas));
  const agoraSP = partesSaoPaulo(agora);
  const dataDe = (deslocamento) => {
    const d = somarDias(agoraSP.ano, agoraSP.mes, agoraSP.dia, deslocamento);
    return { ...d, iso: `${d.ano}-${p2(d.mes)}-${p2(d.dia)}` };
  };
  // Período de atendimento numa data: data fechada (feriado/recesso)
  // não atende, igual domingo fechado, mesmo caindo em dia de semana.
  const periodoNaData = (data) => (fechadas.has(data.iso)
    ? null : periodoDoDia(h, data.diaSemana));
  const hoje = dataDe(0);
  const periodoHoje = periodoNaData(hoje);
  let deslocamento = 0;
  let situacao;
  if (periodoHoje && agoraSP.minutos < minutosDaHora(periodoHoje[0])) {
    situacao = 'antes_abertura';
  } else if (periodoHoje && agoraSP.minutos < minutosDaHora(periodoHoje[1])) {
    situacao = 'dentro_horario';
  } else {
    situacao = periodoHoje ? 'depois_fechamento' : 'fechado_hoje';
    do {
      deslocamento += 1;
    } while (!periodoNaData(dataDe(deslocamento)) && deslocamento < 400);
  }
  const data = dataDe(deslocamento);
  const periodo = periodoNaData(data);
  const dataISO = data.iso;
  // Data ABSOLUTA com ano, nunca "hoje/amanhã": este texto fica
  // gravado no pedido e é relido dias depois (Meus pedidos, painel,
  // WhatsApp reenviado) — "amanhã" gravado envelhecia mentindo.
  const diaTexto = `${DIAS_SEMANA[data.diaSemana]}, ${p2(data.dia)}/${p2(data.mes)}/${data.ano}`;
  const texto = situacao === 'dentro_horario'
    ? `${diaTexto}, dentro do horário de ${rotulo} (${textoPeriodo(periodo)})`
    : `${diaTexto}, a partir das ${fmtHora(periodo[0])}`;
  // Dias fechados entre hoje e a previsão (hoje incluído quando a
  // loja já está fechada): o aviso nomeia o feriado em vez de só
  // dizer "próximo dia", para ninguém esperar entrega no Natal.
  const fechamentos = [];
  for (let d = situacao === 'fechado_hoje' ? 0 : 1; d < deslocamento; d += 1) {
    const dia = dataDe(d);
    if (fechadas.has(dia.iso)) {
      fechamentos.push({ ...dia, motivo: 'data_fechada', deslocamento: d });
    } else if (!periodoDoDia(h, dia.diaSemana)) {
      fechamentos.push({ ...dia, motivo: 'domingo', deslocamento: d });
    }
  }
  const rotuloFechamento = (f) => (f.motivo === 'data_fechada'
    ? `${DIAS_SEMANA[f.diaSemana]}, ${p2(f.dia)}/${p2(f.mes)}/${f.ano} (feriado/loja fechada)`
    : `${DIAS_SEMANA[f.diaSemana]}, ${p2(f.dia)}/${p2(f.mes)}/${f.ano} (domingo, loja fechada)`);
  const fechamentosFuturos = fechamentos.filter((f) => f.deslocamento > 0);
  const textoFechamentos = fechamentosFuturos.length
    ? ` A loja estará fechada em ${fechamentosFuturos.map(rotuloFechamento).join(' e ')}, sem entrega nem retirada.`
    : '';
  let aviso;
  if (situacao === 'dentro_horario') {
    aviso = tipo === 'retirada'
      ? `Horário de retirada: ${textoHorario(tipo, horarios, [...fechadas])}. Pedindo agora, você retira hoje na loja.`
      : `Horário de entrega: ${textoHorario(tipo, horarios, [...fechadas])}. Pedindo agora, a entrega é hoje.`;
  } else if (situacao === 'antes_abertura') {
    aviso = tipo === 'retirada'
      ? `A loja ainda não abriu para retirada (hoje, ${textoPeriodo(periodo)}). Você pode confirmar agora e retirar ${texto}.`
      : `As entregas de hoje começam às ${fmtHora(periodo[0])} (${textoPeriodo(periodo)}). Você pode confirmar agora: seu pedido sai ${texto}.`;
  } else if (situacao === 'fechado_hoje' && fechadas.has(hoje.iso)) {
    aviso = tipo === 'retirada'
      ? `Hoje (${DIAS_SEMANA[hoje.diaSemana]}, ${p2(hoje.dia)}/${p2(hoje.mes)}/${hoje.ano}) a loja está fechada por feriado/data fechada, sem retirada.${textoFechamentos} Você pode confirmar agora e retirar ${texto}.`
      : `Hoje (${DIAS_SEMANA[hoje.diaSemana]}, ${p2(hoje.dia)}/${p2(hoje.mes)}/${hoje.ano}) a loja está fechada por feriado/data fechada, sem entrega nem retirada.${textoFechamentos} Você pode confirmar agora: seu pedido sai ${texto}.`;
  } else if (agoraSP.diaSemana === 0 && !periodoHoje) {
    // "e feriados" só com data fechada futura na lista, igual ao
    // texto dos horários — lista vazia não promete feriado fechado.
    const fechamentoDomingo = temDataFechadaFutura([...fechadas], agora)
      ? 'domingos e feriados fechado' : 'domingos fechado';
    aviso = tipo === 'retirada'
      ? `Domingo a loja é fechada, sem retirada (${fechamentoDomingo}).${textoFechamentos} Você pode confirmar agora e retirar ${texto}.`
      : `Domingo a loja é fechada, sem entrega nem retirada (${fechamentoDomingo}).${textoFechamentos} Você pode confirmar agora: seu pedido sai ${texto}.`;
  } else {
    aviso = tipo === 'retirada'
      ? `Fora do horário de retirada de hoje (${textoPeriodo(periodoHoje)}): a loja já fechou para retirada.${textoFechamentos} Você pode confirmar agora e retirar ${texto}.`
      : `Fora do horário de entrega de hoje (${textoPeriodo(periodoHoje)}): o motoboy não faz mais entregas hoje.${textoFechamentos} Você pode confirmar agora: seu pedido sai ${texto}.`;
  }
  return {
    tipo: rotulo,
    situacao,
    dentro_horario: situacao === 'dentro_horario',
    data: dataISO,
    // Chave de conferência da previsão exibida: cobre tipo, data,
    // situação, período do dia da previsão, período de hoje e os
    // fechamentos no caminho. Só tipo:data deixava a abertura mudar
    // de 8h para 10h com o checkout aberto e o pedido gravava a
    // previsão nova sem a pessoa reconfirmar vendo o aviso novo.
    chave: [rotulo, dataISO, situacao,
      periodo ? periodo.join('-') : 'fechado',
      periodoHoje ? periodoHoje.join('-') : 'fechado-hoje',
      fechamentos.map((f) => f.iso).join(',')].join(':'),
    texto,
    aviso,
    fechamentos: fechamentos.map((f) => f.iso),
  };
}

module.exports = {
  HORARIOS_PADRAO, validarHorarios, normalizarHorarios,
  DATAS_FECHADAS_PADRAO, validarDatasFechadas, normalizarDatasFechadas,
  textoHorario, previsaoRecebimento, partesSaoPaulo, temDataFechadaFutura,
};
