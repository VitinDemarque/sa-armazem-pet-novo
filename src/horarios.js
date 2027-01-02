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
// Horário especial por data (regra do dono, 22/12/2026): 24/12 é
// dia normal (entrega até 18h, sem especial nenhum) e 31/12 a loja
// só atende até as 14h, entrega e retirada. É uma lista editável em
// Configurações (só o administrador total), já preenchida com
// 31/12/2026 das 8h às 14h nos dois tipos: naquela data o período
// especial manda no lugar do horário da semana (pedido 31/12 antes
// das 14h sai no dia; depois das 14h sai no próximo dia de
// atendimento, pulando 01/01 fechado — sábado 02/01/2027). Data
// especial não pode estar também nas datas fechadas: salvar assim é
// recusado nomeando a data, nunca um dos dois vence em silêncio
// (se o banco tiver os dois por edição manual, a data fechada vence
// na previsão — nunca prometer entrega em dia fechado).
//
// Os horários ficam na configuração (Configurações, só o
// administrador total altera) dia a dia da semana, neste formato
// (redesenho estilo iFood, 26/12/2026 — cada dia abre/fecha e tem
// seu horário, entrega e retirada distintos):
//   { entrega:  { dias: [null, ['08:00','18:00'], ..., ['08:00','12:00']] },
//     retirada: { dias: [null, ['08:00','18:30'], ..., ['08:00','13:00']] } }
// dias[0] é domingo, dias[1] segunda ... dias[6] sábado; null =
// fechado naquele dia/tipo. O formato antigo agrupado
// ({ semana, sabado, domingo } por tipo) continua aceito na
// leitura e no salvamento e é expandido para os dias (semana vira
// segunda a sexta iguais) — banco gravado antes do redesenho não
// perde nada, e o próximo salvamento já grava no formato novo.
// Qualquer dia pode fechar só um tipo (ex.: sábado sem entrega, só
// retirada), com confirmação na tela ao salvar — mas cada tipo
// precisa de pelo menos um dia aberto, senão a previsão não teria
// dia nenhum para prometer. No horário especial idem: um tipo pode
// vir null, os dois null não — dia todo fechado é data fechada.
//
// Pausas de atendimento (modelo do protótipo, decisão do dono
// 26/12/2026): lista de até 50 pausas AGENDADAS
// { startsAt, endsAt, fulfillment, reason }, substituindo a pausa
// imediata única do web (migrada na leitura). Pedido nunca é
// bloqueado: a previsão empurra o recebimento para depois do
// retorno da pausa vigente — e da futura que cobre a abertura ou
// a janela prevista — respeitando fechamento, domingo, feriado e
// horário especial; o pop-up do checkout avisa a pausa (com o
// motivo) e a hora da volta, e o servidor confere igual pela
// chave da previsão.
//
// A conta é sempre no fuso da loja (America/Sao_Paulo), mesmo se o
// servidor ou o aparelho do cliente estiver em outro fuso: quem
// manda é a hora em Muriaé. A tela (public/app.js) tem a mesma
// lógica copiada entre os marcadores [horarios-loja:...] — mudou
// aqui, muda lá igual (o teste de paridade confere os dois).

const HORARIOS_PADRAO = {
  entrega: { dias: [null,
    ['08:00', '18:00'], ['08:00', '18:00'], ['08:00', '18:00'],
    ['08:00', '18:00'], ['08:00', '18:00'], ['08:00', '12:00']] },
  retirada: { dias: [null,
    ['08:00', '18:30'], ['08:00', '18:30'], ['08:00', '18:30'],
    ['08:00', '18:30'], ['08:00', '18:30'], ['08:00', '13:00']] },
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
// Data fechada/especial só entra até 3 anos à frente (hora de
// Muriaé): ano digitado errado (9999-12-25) entrava calado, o aviso
// de "feriados fechado" sumia e a loja abria no feriado de verdade.
// Longe demais é recusado nomeando a data, nas duas listas.
const MAX_ANOS_DATA_FUTURA = 3;

// Horários especiais por data (ex.: véspera de Ano Novo até as
// 14h), no formato { data: 'AAAA-MM-DD', entrega: ['08:00','14:00'],
// retirada: ['08:00','14:00'] } — abertura e fechamento dos dois
// tipos, porque a previsão usa o período inteiro (antes da abertura
// sai no dia a partir dela; depois do fechamento, no próximo dia).
// Já nasce com 31/12/2026 até as 14h nos dois (24/12 é normal, sem
// especial). Lista vazia gravada de propósito fica vazia: o padrão
// só vale quando ainda não há lista nenhuma gravada.
const HORARIOS_ESPECIAIS_PADRAO = [
  { data: '2026-12-31', entrega: ['08:00', '14:00'], retirada: ['08:00', '14:00'] },
];
const MAX_HORARIOS_ESPECIAIS = 100;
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
function fmtDataBR(iso) {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}
// Limite de data futura: hoje (Muriaé) + 3 anos, inclusive. 29/02
// em ano sem 29/02 no limite cai para 28/02, nunca 01/03.
function limiteDataFuturaISO(agora = new Date()) {
  const sp = partesSaoPaulo(agora);
  const ano = sp.ano + MAX_ANOS_DATA_FUTURA;
  const ultimoDia = new Date(Date.UTC(ano, sp.mes, 0)).getUTCDate();
  return `${ano}-${p2(sp.mes)}-${p2(Math.min(sp.dia, ultimoDia))}`;
}
function erroDataDistante(iso, rotulo) {
  const limite = limiteDataFuturaISO();
  if (iso <= limite) return null;
  return `${rotulo} ${fmtDataBR(iso)} está longe demais: só dá para cadastrar data até ${MAX_ANOS_DATA_FUTURA} anos à frente (até ${fmtDataBR(limite)}). Confira se o ano não foi digitado errado e tente de novo.`;
}
// Valida a lista inteira vinda da tela/API: cada data precisa
// existir e estar no máximo 3 anos à frente; repetida conta uma
// vez; sai ordenada. Lista vazia é válida (loja abre em todo
// feriado, se o dono quiser).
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
    const distante = erroDataDistante(iso, 'A data fechada');
    if (distante) return { erro: distante };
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
// Dias de um tipo no formato novo (dias[0]=domingo..dias[6]=
// sábado) a partir do que veio: array `dias` de 7, ou o formato
// antigo agrupado { semana, sabado, domingo } expandido (semana
// vira segunda a sexta iguais). Devolve { dias } ou { erroDia }
// com o índice do dia inválido.
function diasDoTipoBruto(bruto) {
  if (Array.isArray(bruto.dias)) {
    if (bruto.dias.length !== 7) return { erroDia: -1 };
    const dias = [];
    for (let d = 0; d < 7; d += 1) {
      const periodo = periodoValido(bruto.dias[d]);
      if (periodo === undefined) return { erroDia: d };
      dias.push(periodo);
    }
    return { dias };
  }
  if ('semana' in bruto || 'sabado' in bruto || 'domingo' in bruto) {
    const semana = periodoValido(bruto.semana);
    const sabado = periodoValido(bruto.sabado);
    const domingo = periodoValido(bruto.domingo);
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
function validarHorarios(valor) {
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) {
    return { erro: 'Horários em formato inválido. Recarregue a página e tente de novo.' };
  }
  const horarios = {};
  for (const tipo of ['entrega', 'retirada']) {
    const bruto = valor[tipo];
    if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) {
      return { erro: `Informe os horários de ${tipo} de cada dia da semana.` };
    }
    const { dias, erroDia } = diasDoTipoBruto(bruto);
    if (!dias) {
      const rotuloDia = erroDia >= 0
        ? `de ${DIAS_SEMANA[erroDia]}` : 'da semana';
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
function normalizarHorarios(valor) {
  const resultado = validarHorarios(valor);
  if (resultado.horarios) return resultado.horarios;
  const horarios = JSON.parse(JSON.stringify(HORARIOS_PADRAO));
  if (valor && typeof valor === 'object') {
    for (const tipo of ['entrega', 'retirada']) {
      const bruto = valor[tipo];
      if (bruto && typeof bruto === 'object' && !Array.isArray(bruto)) {
        if (Array.isArray(bruto.dias)) {
          for (let d = 0; d < Math.min(7, bruto.dias.length); d += 1) {
            const periodo = periodoValido(bruto.dias[d]);
            if (periodo !== undefined) horarios[tipo].dias[d] = periodo;
          }
        } else {
          const semana = periodoValido(bruto.semana);
          const sabado = periodoValido(bruto.sabado);
          const domingo = periodoValido(bruto.domingo);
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
        horarios[tipo] = JSON.parse(JSON.stringify(HORARIOS_PADRAO[tipo]));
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
function validarHorariosEspeciais(valor) {
  const formato = 'Informe um horário especial por linha, no formato '
    + '"31/12/2026 entrega 08:00-14:00 retirada 08:00-14:00".';
  if (!Array.isArray(valor)) {
    return { erro: `Horários especiais em formato inválido. ${formato}` };
  }
  if (valor.length > MAX_HORARIOS_ESPECIAIS) {
    return { erro: `São no máximo ${MAX_HORARIOS_ESPECIAIS} horários especiais. Apague os que já passaram e tente de novo.` };
  }
  const porData = new Map();
  for (const item of valor) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { erro: `Horário especial em formato inválido. ${formato}` };
    }
    const data = dataFechadaISO(item.data);
    if (!data) {
      return { erro: `"${String(item.data ?? '').trim()}" não é uma data válida para horário especial. ${formato}` };
    }
    const distante = erroDataDistante(data, 'O horário especial de');
    if (distante) return { erro: distante };
    const especial = { data };
    for (const tipo of ['entrega', 'retirada']) {
      const periodo = periodoValido(item[tipo]);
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
// a previsão. Especial cuja data já passou (hora de Muriaé) some
// da leitura — painel, config pública e previsão — igual ao
// protótipo: não acumula vencido na lista nem volta ao salvar
// (a tela manda a lista já sem ele). Hoje e futuro ficam; data
// fechada passada continua na lista dela, como nos dois sites.
function normalizarHorariosEspeciais(valor, agora = new Date()) {
  const sp = partesSaoPaulo(agora);
  const hojeISO = `${sp.ano}-${p2(sp.mes)}-${p2(sp.dia)}`;
  if (!Array.isArray(valor)) {
    return HORARIOS_ESPECIAIS_PADRAO
      .filter((e) => e.data >= hojeISO)
      .map((e) => ({
        data: e.data,
        entrega: e.entrega ? [...e.entrega] : null,
        retirada: e.retirada ? [...e.retirada] : null,
      }));
  }
  const porData = new Map();
  for (const item of valor) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const data = dataFechadaISO(item.data);
    if (data && data < hojeISO) continue;
    const entrega = periodoValido(item.entrega);
    const retirada = periodoValido(item.retirada);
    // Um tipo null é fechamento parcial válido; torto (undefined)
    // ou os dois fechados descarta o item, sem quebrar a previsão.
    if (!data || entrega === undefined || retirada === undefined
        || (!entrega && !retirada) || porData.has(data)) continue;
    porData.set(data, { data, entrega, retirada });
  }
  return [...porData.values()]
    .sort((a, b) => a.data.localeCompare(b.data))
    .slice(0, MAX_HORARIOS_ESPECIAIS);
}

function fmtHora(hora) {
  const [h, m] = String(hora).split(':');
  return m === '00' ? `${Number(h)}h` : `${Number(h)}h${m}`;
}
// Minutos do dia -> "10h" / "10h37" (janela do prazo de entrega).
// Passando da meia-noite (horário de entrega configurado até tarde),
// volta para a madrugada do dia seguinte.
function fmtMinutosDia(minutos) {
  const m = ((Math.round(minutos) % 1440) + 1440) % 1440;
  return m % 60 === 0 ? `${Math.floor(m / 60)}h`
    : `${Math.floor(m / 60)}h${p2(m % 60)}`;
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
const ESCOPOS_PAUSA = ['entrega', 'retirada', 'ambos'];
const FULFILLMENT_PAUSA = {
  entrega: 'entrega', delivery: 'entrega',
  retirada: 'retirada', pickup: 'retirada',
  ambos: 'ambos', both: 'ambos',
};
const MAX_PAUSAS = 50;
const MAX_MOTIVO_PAUSA = 80;
const MAX_PAUSA_MINUTOS = 31 * 24 * 60; // teto de 31 dias por pausa (igual ao protótipo)
function truncarMinuto(data) {
  return new Date(Math.floor(data.getTime() / 60000) * 60000);
}
// Instante ISO com fuso explícito, ou null. Sem fuso não vale:
// "2026-12-27T15:00" lido no fuso do servidor (UTC na hospedagem)
// pausaria 3 horas fora do que o lojista pediu.
function instanteComFuso(valor) {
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
// Comprimento visível (grafemas): emoji conta 1, não 2 — motivo
// com 41 emojis cabe no teto de 80, igual aos outros tetos de
// texto do servidor/tela.
const SEGMENTADOR_GRAFEMAS_HORARIOS = typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter('pt-BR', { granularity: 'grapheme' }) : null;
function comprimentoVisivelHorarios(valor) {
  const texto = String(valor || '');
  if (!SEGMENTADOR_GRAFEMAS_HORARIOS) return [...texto].length;
  let total = 0;
  for (const _parte of SEGMENTADOR_GRAFEMAS_HORARIOS.segment(texto)) total++;
  return total;
}
function motivoPausaValido(valor) {
  if (valor == null || valor === '') return '';
  if (typeof valor !== 'string') return null;
  // Bidi invisível (U+202A–202E, U+2066–2069, U+200E/U+200F,
  // U+061C) sai do motivo: ele é anunciado ao cliente no checkout
  // e não pode inverter a leitura sem aparecer. Letras de
  // qualquer alfabeto ficam.
  const limpo = valor
    .replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/\s+/g, ' ').trim();
  if (comprimentoVisivelHorarios(limpo) > MAX_MOTIVO_PAUSA
      || /[\u0000-\u001f\u007f]/.test(valor)) return null;
  return limpo;
}
// Uma pausa em forma canônica, ou null se torta/vencida. Aceita o
// formato novo e o antigo { escopo, ate, criada_em } (migração).
function normalizarUmaPausa(item, agora = new Date()) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
  const fulfillment = FULFILLMENT_PAUSA[
    String(item.fulfillment ?? item.escopo ?? '').trim().toLowerCase()];
  if (!fulfillment) return null;
  const reason = motivoPausaValido(item.reason ?? item.motivo);
  if (reason == null) return null;
  let inicio = instanteComFuso(item.startsAt ?? item.inicio);
  let fim = instanteComFuso(item.endsAt ?? item.fim ?? item.ate);
  if (!fim) return null;
  fim = truncarMinuto(fim);
  if (!inicio) {
    // Legado sem startsAt: vale a criada_em; sem ela, começa agora
    // (a pausa antiga já estava valendo quando foi gravada).
    inicio = instanteComFuso(item.criada_em) || agora;
  }
  inicio = truncarMinuto(inicio);
  if (fim <= inicio) inicio = new Date(fim.getTime() - 60000);
  if (fim <= agora) return null; // vencida some sozinha
  if (fim.getTime() - inicio.getTime() > MAX_PAUSA_MINUTOS * 60000) {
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
function normalizarPausas(valor, agora = new Date()) {
  const lista = Array.isArray(valor) ? valor
    : (valor && typeof valor === 'object' ? [valor] : []);
  const vistas = new Set();
  const pausas = [];
  for (const item of lista) {
    const pausa = normalizarUmaPausa(item, agora);
    if (!pausa) continue;
    // Mesmo período e mesmo escopo é a MESMA pausa, mesmo com
    // motivo diferente: o id nasce de período+escopo, então duas
    // assim teriam o mesmo id e o cliente veria um motivo só.
    // Na leitura (banco antigo/manual) fica a primeira; ao salvar,
    // validarPausas recusa a repetida nomeando a que já existe.
    const chave = `${pausa.startsAt}|${pausa.endsAt}|${pausa.fulfillment}`;
    if (vistas.has(chave)) continue;
    vistas.add(chave);
    pausas.push(pausa);
  }
  return pausas
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt)
      || a.endsAt.localeCompare(b.endsAt))
    .slice(0, MAX_PAUSAS);
}
// Pausas (vigentes e futuras) que afetam um tipo, em ordem.
function pausasDoTipo(pausas, tipo, agora = new Date()) {
  return normalizarPausas(pausas, agora)
    .filter((p) => p.fulfillment === 'ambos' || p.fulfillment === tipo);
}
// Pausa VIGENTE deste tipo agora (a que volta por último, se houver
// sobrepostas), ou null.
function pausaAfetaTipo(pausas, tipo, agora = new Date()) {
  const vigentes = pausasDoTipo(pausas, tipo, agora)
    .filter((p) => new Date(p.startsAt) <= agora);
  if (!vigentes.length) return null;
  return vigentes.sort((a, b) => b.endsAt.localeCompare(a.endsAt))[0];
}
// Compatibilidade: a pausa vigente (qualquer tipo) no formato
// antigo { escopo, ate, criada_em } + campos novos, ou null.
function normalizarPausa(valor, agora = new Date()) {
  const vigentes = normalizarPausas(valor, agora)
    .filter((p) => new Date(p.startsAt) <= agora);
  if (!vigentes.length) return null;
  return vigentes.sort((a, b) => b.endsAt.localeCompare(a.endsAt))[0];
}
// Instante (Date) de um horário de parede em Muriaé numa data:
// converte pelo fuso de verdade, mesmo com servidor/aparelho em
// outro fuso ("pausar até as 15h" é 15h de Muriaé).
function instanteSaoPaulo(ano, mes, dia, hora, minuto) {
  const alvo = Date.UTC(ano, mes - 1, dia, hora, minuto);
  let chute = alvo;
  for (let i = 0; i < 3; i += 1) {
    const sp = partesSaoPaulo(new Date(chute));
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
function validarPausas(valor, agora = new Date()) {
  if (!Array.isArray(valor)) {
    return { erro: 'Pausas em formato inválido. Recarregue a página e tente de novo.' };
  }
  if (valor.length > MAX_PAUSAS) {
    return { erro: `São no máximo ${MAX_PAUSAS} pausas agendadas. Apague as que já passaram e tente de novo.` };
  }
  const limiteInicio = new Date(agora.getTime()
    + MAX_ANOS_DATA_FUTURA * 366 * 24 * 60 * 60000);
  const pausas = [];
  for (const item of valor) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { erro: 'Pausa em formato inválido. Recarregue a página e tente de novo.' };
    }
    const fulfillment = FULFILLMENT_PAUSA[
      String(item.fulfillment ?? item.escopo ?? '').trim().toLowerCase()];
    if (!fulfillment) {
      return { erro: 'Escolha o que pausar: entrega, retirada ou entrega e retirada.' };
    }
    const inicioBruto = instanteComFuso(item.startsAt ?? item.inicio);
    const fimBruto = instanteComFuso(item.endsAt ?? item.fim ?? item.ate);
    if (!inicioBruto || !fimBruto) {
      return { erro: 'Informe o início e o fim da pausa com data que existe, hora e fuso (ex.: 2026-12-27T15:00:00-03:00). Data inexistente (31/02), 24:00 e horário sem fuso não entram, para a pausa não cair no dia ou na hora errada.' };
    }
    const inicio = truncarMinuto(inicioBruto);
    const fim = truncarMinuto(fimBruto);
    if (fim <= inicio) {
      return { erro: 'O fim da pausa precisa ser depois do início. Confira os horários e tente de novo.' };
    }
    if (fim.getTime() - inicio.getTime() > MAX_PAUSA_MINUTOS * 60000) {
      return { erro: 'Cada pausa pode durar no máximo 31 dias. Para fechar por mais tempo, use as datas fechadas em Feriados.' };
    }
    if (inicio > limiteInicio) {
      return { erro: `A pausa está longe demais: só dá para agendar pausa até ${MAX_ANOS_DATA_FUTURA} anos à frente. Confira se a data não foi digitada errada.` };
    }
    const reason = motivoPausaValido(item.reason ?? item.motivo);
    if (reason == null) {
      return { erro: `O motivo da pausa precisa ser um texto de até ${MAX_MOTIVO_PAUSA} caracteres.` };
    }
    if (fim <= agora) {
      return { erro: `A pausa de ${fulfillment} que terminava ${textoRetornoPausa({ endsAt: fim.toISOString() })} já passou e não vale para nenhum pedido. Tire essa pausa da lista e salve de novo.` };
    }
    const pausa = normalizarUmaPausa(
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
      return { erro: `Já existe uma pausa de ${repetida.fulfillment} ${textoPeriodoPausa(repetida)}${textoMotivoPausa(repetida)}: o mesmo período não entra duas vezes. Para mudar o motivo, cancele essa pausa e agende de novo.` };
    }
    pausas.push(pausa);
  }
  return { pausas: normalizarPausas(pausas, agora) };
}
// Valida a pausa ÚNICA antiga (compatibilidade da API): null
// cancela; objeto cria uma pausa começando agora, por
// duracao_minutos, ate_hora "15:00" (hora de Muriaé) ou ate ISO
// COM fuso. Devolve também a lista de uma pausa só, para a rota
// gravar no modelo novo.
function validarPausa(valor, agora = new Date()) {
  if (valor === null) return { pausa: null, pausas: [] };
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) {
    return { erro: 'Pausa em formato inválido. Recarregue a página e tente de novo.' };
  }
  // Já veio no modelo novo (startsAt/endsAt): valida como lista de 1.
  if (valor.startsAt != null || valor.endsAt != null) {
    const r = validarPausas([valor], agora);
    if (r.erro) return r;
    return { pausa: r.pausas[0] || null, pausas: r.pausas };
  }
  const fulfillment = FULFILLMENT_PAUSA[
    String(valor.fulfillment ?? valor.escopo ?? '').trim().toLowerCase()];
  if (!fulfillment) {
    return { erro: 'Escolha o que pausar: entrega, retirada ou entrega e retirada.' };
  }
  const reason = motivoPausaValido(valor.reason ?? valor.motivo);
  if (reason == null) {
    return { erro: `O motivo da pausa precisa ser um texto de até ${MAX_MOTIVO_PAUSA} caracteres.` };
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
        || duracao > MAX_PAUSA_MINUTOS) {
      return { erro: 'A pausa precisa durar de 5 minutos a 31 dias. Escolha uma duração (ex.: 1 hora) ou um horário de retorno.' };
    }
    // Sem +1 minuto: 60 min às 15h34:27 volta às 16h34 (truncado).
    ate = truncarMinuto(new Date(agora.getTime() + duracao * 60000));
  } else if (valor.ate_hora != null) {
    if (!horaValida(valor.ate_hora)) {
      return { erro: 'Informe o horário de retorno da pausa (ex.: 15:00, hora de Muriaé).' };
    }
    const [hora, minuto] = valor.ate_hora.trim().split(':').map(Number);
    const sp = partesSaoPaulo(agora);
    ate = instanteSaoPaulo(sp.ano, sp.mes, sp.dia, hora, minuto);
    if (ate <= agora) {
      const amanha = somarDias(sp.ano, sp.mes, sp.dia, 1);
      ate = instanteSaoPaulo(amanha.ano, amanha.mes, amanha.dia, hora, minuto);
    }
  } else {
    ate = instanteComFuso(valor.ate);
    if (!ate) {
      return { erro: 'Horário de retorno da pausa inválido: informe data que existe, hora e fuso (ex.: 2026-12-27T15:00:00-03:00) — 31/02 e 24:00 não valem —, ou escolha uma duração (ex.: 1 hora).' };
    }
    ate = truncarMinuto(ate);
  }
  if (ate <= agora) {
    return { erro: 'O retorno da pausa já passou: escolha um horário daqui para frente.' };
  }
  if (ate.getTime() - agora.getTime() > MAX_PAUSA_MINUTOS * 60000) {
    return { erro: 'A pausa pode durar no máximo 31 dias. Para fechar por mais tempo, use as datas fechadas em Feriados.' };
  }
  const pausa = normalizarUmaPausa({
    startsAt: truncarMinuto(agora).toISOString(),
    endsAt: ate.toISOString(), fulfillment, reason,
  }, agora);
  return { pausa, pausas: pausa ? [pausa] : [] };
}
// "sábado, 26/12/2026, às 15h" — instante na hora de Muriaé, com
// data absoluta (o texto fica gravado no pedido). Minuto truncado,
// nunca arredondado para cima.
function textoInstantePausa(iso) {
  const sp = partesSaoPaulo(new Date(iso));
  return `${DIAS_SEMANA[sp.diaSemana]}, ${p2(sp.dia)}/${p2(sp.mes)}/${sp.ano}, `
    + `às ${fmtMinutosDia(Math.floor(sp.minutos))}`;
}
function textoRetornoPausa(pausa) {
  return textoInstantePausa(pausa.endsAt || pausa.ate);
}
function textoInicioPausa(pausa) {
  return textoInstantePausa(pausa.startsAt || pausa.criada_em);
}
// Período da pausa para o cliente: "sábado, 26/12/2026, das 15h às
// 16h" no mesmo dia; atravessando o dia, nomeia os dois.
function textoPeriodoPausa(pausa) {
  const ini = partesSaoPaulo(new Date(pausa.startsAt));
  const fim = partesSaoPaulo(new Date(pausa.endsAt || pausa.ate));
  const mesmoDia = ini.ano === fim.ano && ini.mes === fim.mes
    && ini.dia === fim.dia;
  if (mesmoDia) {
    return `${DIAS_SEMANA[ini.diaSemana]}, ${p2(ini.dia)}/${p2(ini.mes)}/${ini.ano}, `
      + `das ${fmtMinutosDia(Math.floor(ini.minutos))} às ${fmtMinutosDia(Math.floor(fim.minutos))}`;
  }
  return `de ${textoInicioPausa(pausa)} até ${textoRetornoPausa(pausa)}`;
}
function textoMotivoPausa(pausa) {
  const reason = pausa && (pausa.reason || pausa.motivo);
  return reason ? ` (motivo: ${reason})` : '';
}
// Cadeia de pausas encadeadas/sobrepostas a partir de uma: quem
// começa antes de a cadeia atual terminar entra junto (9h-10h e
// 10h-11h são um fechamento só, com dois motivos). Anunciar só a
// última escondia a vigente e o motivo dela; anunciar só a
// primeira prometia volta no meio da segunda.
function pausasEncadeadasAPartir(inicial, doTipo) {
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
function textoCadeiaPausas(rotulo, cadeia, agora = new Date()) {
  if (!cadeia || !cadeia.length) return '';
  const [primeira, ...extras] = cadeia;
  const vigente = new Date(primeira.startsAt) <= agora;
  let texto = vigente
    ? `A ${rotulo} está pausada agora (pausa da loja) e volta ${textoRetornoPausa(primeira)}${textoMotivoPausa(primeira)}.`
    : `Há uma pausa programada de ${rotulo} ${textoPeriodoPausa(primeira)}${textoMotivoPausa(primeira)}${extras.length ? '.' : ', então o atendimento sai depois dela.'}`;
  for (const extra of extras) {
    texto += ` Também há outra pausa programada de ${rotulo} `
      + `${textoPeriodoPausa(extra)}${textoMotivoPausa(extra)}.`;
  }
  if (extras.length) texto += ' Então o atendimento sai depois delas.';
  return texto;
}
// Pausas que o texto de horários anuncia para um tipo: a vigente, a
// próxima futura em até 60 dias e as encadeadas depois dela (a
// próxima termina e outra começa em seguida: anunciar só a próxima
// prometia volta no meio da seguinte). É a mesma lista que entra na
// chave de conferência da previsão quando o aviso usa esse texto.
function pausasAnunciadasTextoHorario(tipo, pausas, agora = new Date()) {
  const doTipo = pausasDoTipo(pausas, tipo, agora);
  const vigente = doTipo.filter((p) => new Date(p.startsAt) <= agora)
    .sort((a, b) => b.endsAt.localeCompare(a.endsAt))[0] || null;
  const limite = agora.getTime() + 60 * 24 * 60 * 60000;
  const proxima = doTipo
    .filter((p) => new Date(p.startsAt) > agora
      && new Date(p.startsAt).getTime() <= limite)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0] || null;
  const extras = proxima
    ? pausasEncadeadasAPartir(proxima, doTipo)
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
function domingoDePascoa(ano) {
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
function feriadosConhecidos(ano) {
  const pascoa = domingoDePascoa(ano);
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
    .map((item) => ({ data: `${ano}-${p2(item.mes)}-${p2(item.dia)}`,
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
function textoHorario(tipo, horarios, datasFechadas, horariosEspeciais,
  agora = new Date(), pausa) {
  const h = normalizarHorarios(horarios)[tipo];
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
    if (g.dias.length === 1) return DIAS_SEMANA[g.inicio];
    if (g.inicio === 1 && g.fim === 5) return 'de segunda a sexta';
    if (g.dias.length === 2) {
      return `${DIAS_SEMANA[g.inicio]} e ${DIAS_SEMANA[g.fim]}`;
    }
    return `de ${DIAS_SEMANA[g.inicio]} a ${DIAS_SEMANA[g.fim]}`;
  };
  const abertos = grupos.filter((g) => g.periodo)
    .map((g) => `${rotuloGrupo(g)} das ${textoPeriodo(g.periodo)}`);
  let texto = abertos.length <= 2 ? abertos.join(' e ')
    : `${abertos.slice(0, -1).join(', ')} e ${abertos[abertos.length - 1]}`;
  const feriados = temDataFechadaFutura(datasFechadas, agora);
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
  const sp = partesSaoPaulo(agora);
  const hojeISO = `${sp.ano}-${p2(sp.mes)}-${p2(sp.dia)}`;
  const limite = somarDias(sp.ano, sp.mes, sp.dia, 60);
  const limiteISO = `${limite.ano}-${p2(limite.mes)}-${p2(limite.dia)}`;
  const fechadas = new Set(normalizarDatasFechadas(datasFechadas));
  for (const especial of normalizarHorariosEspeciais(horariosEspeciais, agora)) {
    if (especial.data < hojeISO || especial.data > limiteISO
        || fechadas.has(especial.data)) continue;
    const [ano, mes, dia] = especial.data.split('-').map(Number);
    const diaSemana = new Date(Date.UTC(ano, mes - 1, dia)).getUTCDay();
    texto += `; horário especial em ${DIAS_SEMANA[diaSemana]}, `
      + `${p2(dia)}/${p2(mes)}/${ano}, `
      + (especial[tipo]
        ? `das ${textoPeriodo(especial[tipo])}` : `sem ${tipo}`);
  }
  // Pausa vigente deste tipo entra no texto que o cliente lê
  // (home, rodapé), com o motivo; a próxima pausa futura em até
  // 60 dias também é anunciada, para ninguém ser pego de surpresa.
  const { vigente, proxima, extras } = pausasAnunciadasTextoHorario(
    tipo, pausa, agora);
  if (vigente) {
    texto += `; ${tipo} pausada até ${textoRetornoPausa(vigente)}`
      + textoMotivoPausa(vigente);
  }
  if (proxima) {
    texto += `; pausa programada de ${tipo} ${textoPeriodoPausa(proxima)}`
      + textoMotivoPausa(proxima);
  }
  for (const extra of extras || []) {
    texto += `; pausa programada de ${tipo} ${textoPeriodoPausa(extra)}`
      + textoMotivoPausa(extra);
  }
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
  return horariosTipo.dias[diaSemana];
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
function previsaoRecebimento(tipo, horarios, agora = new Date(), datasFechadas,
  horariosEspeciais, pausa) {
  const horariosNorm = normalizarHorarios(horarios);
  const h = horariosNorm[tipo === 'retirada' ? 'retirada' : 'entrega'];
  // O outro tipo no mesmo dia: sábado sem entrega mas com retirada
  // NÃO é "loja fechada, sem entrega nem retirada" no aviso.
  const hOutro = horariosNorm[tipo === 'retirada' ? 'entrega' : 'retirada'];
  const rotulo = tipo === 'retirada' ? 'retirada' : 'entrega';
  const fechadas = new Set(normalizarDatasFechadas(datasFechadas));
  const especiais = new Map(normalizarHorariosEspeciais(horariosEspeciais, agora)
    .map((e) => [e.data, e]));
  const agoraSP = partesSaoPaulo(agora);
  const dataDe = (deslocamento) => {
    const d = somarDias(agoraSP.ano, agoraSP.mes, agoraSP.dia, deslocamento);
    return { ...d, iso: `${d.ano}-${p2(d.mes)}-${p2(d.dia)}` };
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
    return especial ? especial[rotulo] : periodoDoDia(h, data.diaSemana);
  };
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
  const pausasTipo = pausasDoTipo(pausa, rotulo, agora);
  const pausaAtiva = pausaAfetaTipo(pausa, rotulo, agora);
  let inicioServicoMinutos = null; // começo do atendimento (pausa)
  let inicioEhRetornoPausa = false;
  let pausaQueAtrasou = null;
  let pausasQueAtrasaram = [];
  const absolutoPausa = (iso) => {
    const sp = partesSaoPaulo(new Date(iso));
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
      ? Math.floor(agoraSP.minutos) : minutosDaHora(periodoNormal[0]))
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
        abs = d * 1440 + minutosDaHora(periodoNaData(dataDe(d))[0]);
        ehRetorno = false;
        continue;
      }
      const abertura = dia * 1440 + minutosDaHora(periodoDia[0]);
      const fechamento = dia * 1440 + minutosDaHora(periodoDia[1]);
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
        ? `${textoCadeiaPausas(rotulo, pausasQueAtrasaram.length
            ? pausasQueAtrasaram
            : pausasEncadeadasAPartir(pausaAtiva, pausasTipo), agora)} `
        : '')
        + `Não consegui calcular o próximo dia de ${rotulo} com os horários e datas fechadas atuais da loja. Você pode confirmar o pedido agora e a loja combina o dia com você pelo WhatsApp.`,
      especial_hoje: false,
      fechamentos: [],
      pausa: pausaAtiva
        ? { ...pausaAtiva, retorno: textoRetornoPausa(pausaAtiva) } : null,
    };
  }
  const dataISO = data.iso;
  // Data ABSOLUTA com ano, nunca "hoje/amanhã": este texto fica
  // gravado no pedido e é relido dias depois (Meus pedidos, painel,
  // WhatsApp reenviado) — "amanhã" gravado envelhecia mentindo.
  const diaTexto = `${DIAS_SEMANA[data.diaSemana]}, ${p2(data.dia)}/${p2(data.mes)}/${data.ano}`;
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
        ? inicioServicoMinutos : minutosDaHora(periodo[0]);
    const inicio = base + 60;
    const fim = base + 120;
    return {
      inicio_minutos: inicio,
      fim_minutos: fim,
      janela: `entre ${fmtMinutosDia(inicio)} e ${fmtMinutosDia(fim)}`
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
    ? `${diaTexto}, dentro do horário ${especialPrevisao ? 'especial ' : ''}de ${rotulo} (${textoPeriodo(periodo)})`
    : situacao === 'pausa'
      ? `${diaTexto}, a partir das ${fmtMinutosDia(inicioServicoMinutos)}`
        + (inicioEhRetornoPausa ? ` (retorno da pausa de ${rotulo})` : '')
        + (especialPrevisao
          ? ` (horário especial, das ${textoPeriodo(periodo)})` : '')
      : `${diaTexto}, a partir das ${fmtHora(periodo[0])}`
        + (especialPrevisao
          ? ` (horário especial, das ${textoPeriodo(periodo)})` : '')) + textoPrazo;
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
        : periodoDoDia(hOutro, dia.diaSemana);
      fechamentos.push({
        ...dia,
        motivo: periodoOutro ? 'sem_tipo' : 'loja_fechada',
        deslocamento: d,
      });
    }
  }
  const rotuloFechamento = (f) => (f.motivo === 'data_fechada'
    ? `${DIAS_SEMANA[f.diaSemana]}, ${p2(f.dia)}/${p2(f.mes)}/${f.ano} (feriado/loja fechada)`
    : f.motivo === 'sem_tipo'
      ? `${DIAS_SEMANA[f.diaSemana]}, ${p2(f.dia)}/${p2(f.mes)}/${f.ano} (sem ${rotulo})`
      : `${DIAS_SEMANA[f.diaSemana]}, ${p2(f.dia)}/${p2(f.mes)}/${f.ano} (${DIAS_SEMANA[f.diaSemana]}, loja fechada)`);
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
    ? ` Nesse dia vale horário especial de ${rotulo}, das ${textoPeriodo(periodo)}.`
    : '';
  let aviso;
  const pausaAviso = pausaQueAtrasou || pausaAtiva;
  const cadeiaPausaAviso = pausasQueAtrasaram.length
    ? pausasQueAtrasaram : (pausaAviso ? [pausaAviso] : []);
  if (situacao === 'pausa' && pausaAviso) {
    const aberturaAviso = textoCadeiaPausas(rotulo, cadeiaPausaAviso, agora);
    aviso = tipo === 'retirada'
      ? `${aberturaAviso}${textoFechamentos}${textoEspecialPrevisao} Você pode confirmar agora e retirar ${texto}.`
      : `${aberturaAviso}${textoFechamentos}${textoEspecialPrevisao} Você pode confirmar agora: seu pedido sai ${texto}.`;
  } else if (situacao === 'dentro_horario' && especialHoje) {
    aviso = tipo === 'retirada'
      ? `Hoje é horário especial de retirada: das ${textoPeriodo(periodoHoje)}. Pedindo agora, você retira hoje na loja.`
      : `Hoje é horário especial de entrega: das ${textoPeriodo(periodoHoje)}. Pedindo agora, a entrega é hoje.`;
  } else if (situacao === 'dentro_horario') {
    aviso = tipo === 'retirada'
      ? `Horário de retirada: ${textoHorario(tipo, horarios, [...fechadas], [...especiais.values()], agora, pausa)}. Pedindo agora, você retira hoje na loja.`
      : `Horário de entrega: ${textoHorario(tipo, horarios, [...fechadas], [...especiais.values()], agora, pausa)}. Pedindo agora, a entrega é hoje.`;
  } else if (situacao === 'antes_abertura' && especialHoje) {
    aviso = tipo === 'retirada'
      ? `Hoje é horário especial de retirada (das ${textoPeriodo(periodo)}): a loja ainda não abriu. Você pode confirmar agora e retirar ${texto}.`
      : `Hoje é horário especial de entrega (das ${textoPeriodo(periodo)}): as entregas começam às ${fmtHora(periodo[0])}. Você pode confirmar agora: seu pedido sai ${texto}.`;
  } else if (situacao === 'antes_abertura') {
    aviso = tipo === 'retirada'
      ? `A loja ainda não abriu para retirada (hoje, ${textoPeriodo(periodo)}). Você pode confirmar agora e retirar ${texto}.`
      : `As entregas de hoje começam às ${fmtHora(periodo[0])} (${textoPeriodo(periodo)}). Você pode confirmar agora: seu pedido sai ${texto}.`;
  } else if (situacao === 'fechado_hoje' && fechadas.has(hoje.iso)) {
    aviso = tipo === 'retirada'
      ? `Hoje (${DIAS_SEMANA[hoje.diaSemana]}, ${p2(hoje.dia)}/${p2(hoje.mes)}/${hoje.ano}) a loja está fechada por feriado/data fechada, sem retirada.${textoFechamentos}${textoEspecialPrevisao} Você pode confirmar agora e retirar ${texto}.`
      : `Hoje (${DIAS_SEMANA[hoje.diaSemana]}, ${p2(hoje.dia)}/${p2(hoje.mes)}/${hoje.ano}) a loja está fechada por feriado/data fechada, sem entrega nem retirada.${textoFechamentos}${textoEspecialPrevisao} Você pode confirmar agora: seu pedido sai ${texto}.`;
  } else if (especialHojeSemTipo) {
    aviso = tipo === 'retirada'
      ? `Hoje (${DIAS_SEMANA[hoje.diaSemana]}, ${p2(hoje.dia)}/${p2(hoje.mes)}/${hoje.ano}) é horário especial sem retirada (só entrega).${textoFechamentos}${textoEspecialPrevisao} Você pode confirmar agora e retirar ${texto}.`
      : `Hoje (${DIAS_SEMANA[hoje.diaSemana]}, ${p2(hoje.dia)}/${p2(hoje.mes)}/${hoje.ano}) é horário especial sem entrega (só retirada na loja).${textoFechamentos}${textoEspecialPrevisao} Você pode confirmar agora: seu pedido sai ${texto}.`;
  } else if (!periodoHoje && (agoraSP.diaSemana !== 0
      || periodoDoDia(hOutro, 0))) {
    // Dia sem este tipo (ex.: sábado sem entrega, só retirada) ou
    // com os dois fechados: nomeia o dia e o que falta, sem dizer
    // que a loja fechou inteira quando o outro tipo atende.
    const outroAbertoHoje = !!periodoDoDia(hOutro, agoraSP.diaSemana);
    const diaHoje = `${DIAS_SEMANA[hoje.diaSemana]}, ${p2(hoje.dia)}/${p2(hoje.mes)}/${hoje.ano}`;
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
      && !periodoDoDia(hOutro, 0)) {
    // "e feriados" só com data fechada futura na lista, igual ao
    // texto dos horários — lista vazia não promete feriado fechado.
    const fechamentoDomingo = temDataFechadaFutura([...fechadas], agora)
      ? 'domingos e feriados fechado' : 'domingos fechado';
    aviso = tipo === 'retirada'
      ? `Domingo a loja é fechada, sem retirada (${fechamentoDomingo}).${textoFechamentos}${textoEspecialPrevisao} Você pode confirmar agora e retirar ${texto}.`
      : `Domingo a loja é fechada, sem entrega nem retirada (${fechamentoDomingo}).${textoFechamentos}${textoEspecialPrevisao} Você pode confirmar agora: seu pedido sai ${texto}.`;
  } else if (especialHoje) {
    // Depois do fechamento especial (31/12 depois das 14h): nomeia
    // o horário especial e os fechamentos no caminho (01/01), e a
    // previsão é o próximo dia de atendimento (sábado 02/01/2027).
    aviso = tipo === 'retirada'
      ? `Fora do horário especial de retirada de hoje (das ${textoPeriodo(periodoHoje)}): a loja já fechou para retirada.${textoFechamentos}${textoEspecialPrevisao} Você pode confirmar agora e retirar ${texto}.`
      : `Fora do horário especial de entrega de hoje (das ${textoPeriodo(periodoHoje)}): o motoboy não faz mais entregas hoje.${textoFechamentos}${textoEspecialPrevisao} Você pode confirmar agora: seu pedido sai ${texto}.`;
  } else {
    aviso = tipo === 'retirada'
      ? `Fora do horário de retirada de hoje (${textoPeriodo(periodoHoje)}): a loja já fechou para retirada.${textoFechamentos}${textoEspecialPrevisao} Você pode confirmar agora e retirar ${texto}.`
      : `Fora do horário de entrega de hoje (${textoPeriodo(periodoHoje)}): o motoboy não faz mais entregas hoje.${textoFechamentos}${textoEspecialPrevisao} Você pode confirmar agora: seu pedido sai ${texto}.`;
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
    const { vigente, proxima, extras } = pausasAnunciadasTextoHorario(
      rotulo, pausa, agora);
    anunciarPausa(vigente);
    anunciarPausa(proxima);
    (extras || []).forEach(anunciarPausa);
    const limiteEsp = somarDias(agoraSP.ano, agoraSP.mes, agoraSP.dia, 60);
    const limiteEspISO = `${limiteEsp.ano}-${p2(limiteEsp.mes)}-${p2(limiteEsp.dia)}`;
    especiaisAnunciados = [...especiais.values()]
      .filter((e) => e.data >= hoje.iso && e.data <= limiteEspISO
        && !fechadas.has(e.data))
      .map((e) => `${e.data}:${e[rotulo] ? e[rotulo].join('-') : 'sem-tipo'}`);
  }
  // Pausa vigente que volta antes da abertura: não atrasa a
  // previsão, mas a pessoa fica sabendo da pausa e da volta igual.
  if (pausaAtiva && situacao !== 'pausa' && !avisoUsaTextoHorario) {
    const cadeiaAtiva = pausasEncadeadasAPartir(pausaAtiva, pausasTipo);
    cadeiaAtiva.forEach(anunciarPausa);
    aviso = cadeiaAtiva.length > 1
      ? `${textoCadeiaPausas(rotulo, cadeiaAtiva, agora)} `
        + `Tudo isso é antes do próximo horário de ${rotulo}. ${aviso}`
      : `A ${rotulo} está pausada agora (pausa da loja) `
        + `e volta ${textoRetornoPausa(pausaAtiva)}${textoMotivoPausa(pausaAtiva)}, antes do próximo `
        + `horário de ${rotulo}. ${aviso}`;
  }
  // Pausa futura ainda hoje/no dia da previsão, depois do momento
  // previsto (retirada antes dela é possível; entrega sai antes):
  // anuncia para a pessoa não chegar no meio da pausa. Dentro do
  // horário o texto de horários já anunciou a próxima.
  if (situacao !== 'pausa' && !avisoUsaTextoHorario) {
    const fechamentoDia = deslocamento * 1440
      + minutosDaHora(periodo[1]);
    const futura = intervalosPausa
      .filter((iv) => iv.inicio > candidatoAbs
        && iv.inicio < fechamentoDia)
      .sort((a, b) => a.inicio - b.inicio)[0];
    if (futura) {
      const cadeiaFutura = pausasEncadeadasAPartir(futura.pausa, pausasTipo)
        .filter((p) => new Date(p.startsAt) > agora);
      cadeiaFutura.forEach(anunciarPausa);
      aviso += ` Atenção: pausa programada de ${rotulo} `
        + `${textoPeriodoPausa(futura.pausa)}${textoMotivoPausa(futura.pausa)}.`;
      for (const extra of cadeiaFutura) {
        if (extra === futura.pausa) continue;
        aviso += ` Também há outra pausa programada de ${rotulo} `
          + `${textoPeriodoPausa(extra)}${textoMotivoPausa(extra)}.`;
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
      ? { ...pausaAviso, retorno: textoRetornoPausa(pausaAviso) } : null,
    pausas_anunciadas: pausasAnunciadas.map((p) => ({
      ...p, retorno: textoRetornoPausa(p),
    })),
  };
}

module.exports = {
  HORARIOS_PADRAO, validarHorarios, normalizarHorarios,
  DATAS_FECHADAS_PADRAO, validarDatasFechadas, normalizarDatasFechadas,
  HORARIOS_ESPECIAIS_PADRAO, validarHorariosEspeciais,
  normalizarHorariosEspeciais,
  validarPausa, normalizarPausa, pausaAfetaTipo, textoRetornoPausa,
  validarPausas, normalizarPausas, pausasDoTipo, textoPeriodoPausa,
  textoMotivoPausa, pausasAnunciadasTextoHorario, MAX_PAUSAS,
  pausasEncadeadasAPartir, textoCadeiaPausas,
  feriadosConhecidos,
  textoHorario, previsaoRecebimento, partesSaoPaulo, temDataFechadaFutura,
};
