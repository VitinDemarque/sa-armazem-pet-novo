// S/A Armazém Pet — backend (Node.js + Express + SQLite local)
// Vitrine, carrinho, checkout, conta do cliente e área do lojista.
// O frontend estático fica em ./public e consome esta API.
// Banco: ./data/loja.db (arquivo SQLite, criado sozinho na 1ª execução).
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const zlib = require('node:zlib');

// Lê o arquivo .env (se existir) ANTES de carregar o banco e a
// autenticação, para JWT_SECRET, PORT, DB_PATH e UPLOADS_DIR dele
// valerem de verdade. Variável já definida no ambiente tem prioridade
// sobre a do .env. Sem .env, segue só com o ambiente, como antes.
const { caminhoDoProjeto } = require('./src/env');

const express = require('express');
const multer = require('multer');
const {
  db, DB_PATH, getAllConfig, setConfig, slugCategoria, proximoMarcoAvisoPedido,
  iconePadraoCategoria, ICONES_CATEGORIA_VALIDOS,
  FORMAS_PAGAMENTO_FIXAS, formaPagamentoCanonica,
} = require('./src/db');
const { hashSenha, confereSenha, gerarToken, exigirCliente, exigirAdmin, exigirAdminTotal, revogarSessao, sessaoRevogada } = require('./src/auth');
// E-mail/senha/nome da equipe: mesma validação no site e nos scripts
// de terminal (src/validacao.js), para nenhum dos dois aceitar o que
// o outro recusa.
const { emailValidoEntrada, senhaNovaValida, MENSAGEM_SENHA_NOVA, nomeEquipeValido, MENSAGEM_NOME_EQUIPE } = require('./src/validacao');
// Horários de entrega/retirada e previsão do pedido (regra do dono:
// depois do horário de entrega, o motoboy só sai no próximo dia de
// entrega; domingo e feriado a loja é fechada).
const { validarHorarios, normalizarHorarios, previsaoRecebimento,
  validarDatasFechadas, normalizarDatasFechadas,
  validarHorariosEspeciais, normalizarHorariosEspeciais,
  validarPausa, normalizarPausa, validarPausas, normalizarPausas,
  partesSaoPaulo } = require('./src/horarios');

const app = express();
// Rede de segurança das rotas async (Express 4 não encaminha
// rejeição de rota async para o tratamento de erros): dois
// cadastros simultâneos com o mesmo e-mail estouravam o UNIQUE e
// derrubavam o processo inteiro — loja fora do ar até religar.
// Toda rota passa a encaminhar erro para o handler final, que
// responde 409/429/500 sem o servidor cair.
for (const metodo of ['get', 'post', 'put', 'delete', 'patch']) {
  const original = app[metodo].bind(app);
  app[metodo] = (...args) => original(...args.map((a) => (
    typeof a === 'function' && a.length < 4
      ? (req, res, next) => Promise.resolve(a(req, res, next)).catch(next)
      : a)));
}
const PORT = process.env.PORT || 3000;
app.disable('x-powered-by');
app.disable('etag'); // resposta autenticada não ganha ETag para cache reaproveitar
// Atrás de um proxy reverso (Nginx na VPS), TRUST_PROXY=1 faz o
// limite de tentativas enxergar o IP real de cada visitante. Sem
// proxy, deixe desligado: senão dá para falsificar o IP no cabeçalho.
if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);

// Cabeçalhos de segurança em toda resposta. A CSP mantém
// 'unsafe-inline' em script-src/style-src porque o site usa onclick
// inline e um script de tema no <head> — sem isso a loja quebraria.
// Mesmo assim ela bloqueia script de fora, objeto embutido, formulário
// para outro site e a loja dentro de iframe de terceiros. As fotos de
// produto podem vir de sites externos (http/https), por isso img-src
// é aberto; foto enviada pelo lojista é validada pelo conteúdo real.
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
    'Content-Security-Policy': [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data: blob: http: https:",
      // 'self' para a API da loja e só a ViaCEP para a busca de
      // endereço por CEP (fetch do navegador); nada mais é liberado.
      "connect-src 'self' https://viacep.com.br",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join('; '),
  });
  // HSTS só faz sentido com HTTPS (direto ou atrás do proxy).
  if (req.secure) { // req.secure já considera X-Forwarded-Proto só com TRUST_PROXY
    res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

// Compressão gzip com o zlib nativo do Node, sem dependência nova:
// o app.js sozinho passa de 900 KB de texto e a página de produtos
// é JSON de dezenas de KB — comprimidos, os dois caem para uma
// fração disso no celular do cliente. Só GET de texto/JSON/SVG com
// 1 KB ou mais e só para quem declarou Accept-Encoding: gzip.
// Foto não recomprime (JPEG/PNG já são comprimidos e /uploads nem
// entra aqui), Range passa direto sem compressão (o 206 precisa
// ser fatia do arquivo original, não do gzip), HEAD responde os
// cabeçalhos do arquivo como antes e POST/PUT nunca comprimem
// (resposta de login/pedido não ganha codificação nenhuma).
// Cache: a resposta comprimida leva Vary: Accept-Encoding (cache
// compartilhado nunca entrega gzip para quem não aceita) e sai SEM
// o ETag do arquivo — o ETag fraco do express.static identifica a
// versão sem compressão, e o mesmo ETag nas duas versões faria o
// navegador reaproveitar a errada num 304. O Last-Modified fica, e
// a revalidação continua funcionando por ele; quem já tem a versão
// sem compressão em cache e manda If-None-Match continua recebendo
// 304 e usando a cópia dele, que é o mesmo conteúdo. O JSON da API
// já não tinha ETag (app.disable('etag') acima). Arquivo estático
// comprimido fica em memória (chave: caminho + ETag, que muda com
// tamanho/data do arquivo) para o app.js não ser recomprimido a
// cada visita; JSON dinâmico comprime na hora, é pequeno.
const TAMANHO_MINIMO_GZIP = 1024;
const TAMANHO_MAXIMO_BUFFER_GZIP = 8 * 1024 * 1024;
const cacheGzipEstatico = new Map(); // "caminho|etag" -> Buffer comprimido
function aceitaGzip(req) {
  const cabecalho = String(req.headers['accept-encoding'] || '').toLowerCase();
  if (!cabecalho) return false;
  let curingaAceita = false;
  for (const parte of cabecalho.split(',')) {
    const [nome, ...parametros] = parte.trim().split(';');
    const parametroQ = parametros.map((p) => p.trim())
      .find((p) => p.startsWith('q='));
    const qualidade = parametroQ ? parseFloat(parametroQ.slice(2)) : 1;
    if (nome === 'gzip') return qualidade > 0; // gzip;q=0 é recusa expressa
    if (nome === '*') curingaAceita = qualidade > 0;
  }
  return curingaAceita;
}
app.use((req, res, next) => {
  if (req.method !== 'GET' || req.headers.range || !aceitaGzip(req)
      || String(req.path || '').startsWith('/uploads/')) {
    return next();
  }
  const writeOriginal = res.write.bind(res);
  const endOriginal = res.end.bind(res);
  let pedacos = [];
  let total = 0;
  let desistiu = false; // resposta gigante: entrega sem comprimir, em fluxo
  const guardar = (pedaco, codificacao) => {
    if (pedaco == null || pedaco === '') return;
    const buffer = Buffer.isBuffer(pedaco) ? pedaco
      : Buffer.from(pedaco, typeof codificacao === 'string' ? codificacao : 'utf8');
    pedacos.push(buffer);
    total += buffer.length;
  };
  const descarregarSemComprimir = () => {
    desistiu = true;
    const junto = Buffer.concat(pedacos, total);
    pedacos = [];
    if (junto.length) writeOriginal(junto);
  };
  res.write = (pedaco, codificacao, callback) => {
    const cb = typeof codificacao === 'function' ? codificacao : callback;
    if (desistiu) return writeOriginal(pedaco, codificacao, callback);
    guardar(pedaco, codificacao);
    if (total > TAMANHO_MAXIMO_BUFFER_GZIP) descarregarSemComprimir();
    if (cb) process.nextTick(cb);
    return true;
  };
  res.end = (pedaco, codificacao, callback) => {
    const cb = typeof pedaco === 'function' ? pedaco
      : (typeof codificacao === 'function' ? codificacao : callback);
    if (desistiu) {
      return endOriginal(
        typeof pedaco === 'function' ? undefined : pedaco,
        typeof codificacao === 'function' ? undefined : codificacao, cb);
    }
    if (typeof pedaco !== 'function') guardar(pedaco, codificacao);
    const corpo = Buffer.concat(pedacos, total);
    pedacos = [];
    const tipo = String(res.getHeader('Content-Type') || '').toLowerCase();
    const cacheControl = String(res.getHeader('Cache-Control') || '').toLowerCase();
    const podeComprimir = (res.statusCode === 200 || res.statusCode === 404)
      && corpo.length >= TAMANHO_MINIMO_GZIP
      && /^(text\/|application\/(json|javascript|xml)\b|image\/svg\+xml\b)/.test(tipo)
      && !res.getHeader('Content-Encoding')
      && !res.getHeader('Content-Range')
      && !cacheControl.includes('no-transform');
    if (!podeComprimir) return endOriginal(corpo.length ? corpo : undefined, cb);
    const etag = res.getHeader('ETag');
    const chaveCache = etag ? `${req.path}|${etag}` : null;
    let comprimido = chaveCache ? cacheGzipEstatico.get(chaveCache) : null;
    if (comprimido) {
      cacheGzipEstatico.delete(chaveCache); // renova a posição no cache
      cacheGzipEstatico.set(chaveCache, comprimido);
    } else {
      comprimido = zlib.gzipSync(corpo, { level: 6 });
      if (chaveCache && comprimido.length < corpo.length) {
        cacheGzipEstatico.set(chaveCache, comprimido);
        while (cacheGzipEstatico.size > 64) {
          cacheGzipEstatico.delete(cacheGzipEstatico.keys().next().value);
        }
      }
    }
    if (comprimido.length >= corpo.length) return endOriginal(corpo, cb);
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Content-Length', String(comprimido.length));
    res.removeHeader('ETag'); // ETag do arquivo é da versão sem compressão
    res.removeHeader('Accept-Ranges'); // faixa é do arquivo, não do gzip
    if (typeof res.vary === 'function') res.vary('Accept-Encoding');
    return endOriginal(comprimido, cb);
  };
  next();
});

// Pasta das fotos dos produtos: configurável por UPLOADS_DIR (padrão ./uploads),
// igual ao DB_PATH do banco. Assim as fotos podem ficar num volume persistente
// em hospedagem gerenciada, e nunca somem quando o código é atualizado.
const PASTA_UPLOADS = caminhoDoProjeto(process.env.UPLOADS_DIR, path.join(__dirname, 'uploads'));
fs.mkdirSync(PASTA_UPLOADS, { recursive: true });

// Resposta de área logada (ou com token) nunca fica em cache do
// navegador/proxy: dado de cliente/lojista não reaparece depois do Sair.
app.use('/api', (req, res, next) => {
  if (req.headers.authorization
      || /^\/(auth|admin|pedidos)(\/|$)/.test(req.path || '')) {
    res.set({ 'Cache-Control': 'no-store', Pragma: 'no-cache' });
  }
  next();
});
// Consulta da lista do lojista leva as marcas de foto quebrada do
// catálogo inteiro (compactas, id + hash do endereço): teto próprio
// maior que o geral, ainda limitado, para milhares de marcas não
// caírem no 413 genérico. O resto da API segue em 100kb.
app.use('/api/admin/produtos/consulta', express.json({ limit: '512kb' }));
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));
// Corpo JSON precisa ser um objeto: lista, texto ou número solto é
// erro de quem chamou (400), nunca erro interno (500) mais adiante.
app.use((req, res, next) => {
  const tipo = String(req.headers['content-type'] || '');
  if (tipo.includes('application/json') && req.body != null
      && (typeof req.body !== 'object' || Array.isArray(req.body))) {
    return erro(res, 400, 'Os dados enviados vieram em formato inválido. Recarregue a página e tente de novo.');
  }
  if (req.body == null) req.body = {};
  next();
});
// Fotos enviadas pelo lojista: nosniff + CSP sandbox garantem que,
// mesmo se algum arquivo estranho parar aqui, o navegador nunca o
// execute como página/script no endereço da loja.
app.use('/uploads', express.static(PASTA_UPLOADS, {
  index: false,
  dotfiles: 'deny',
  setHeaders: (res) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': 'sandbox',
    });
  },
}));
app.use(express.static(path.join(__dirname, 'public'), { index: false, dotfiles: 'deny' }));

// ---------------------------------------------------------------------------
// Upload de foto do produto
// ---------------------------------------------------------------------------
// O arquivo chega em memória e só é gravado depois de conferir o
// CONTEÚDO real (magic bytes): nome e mimetype enviados pelo navegador
// não valem nada — HTML/SVG disfarçado de foto é recusado, e a extensão
// gravada vem do tipo detectado, nunca do nome que a pessoa mandou.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 1, fields: 30, fieldSize: 64 * 1024, parts: 32, headerPairs: 100 },
});

// Dimensões sãs para foto de produto: arquivo com cabeçalho dizendo
// 60000x60000 é bomba de descompressão no aparelho do cliente, não
// foto da loja. O site reduz para 1200px antes de enviar; o teto
// aqui é folgado para envio direto pela API.
// Animação (GIF/APNG/WebP) tem teto de quadros e de pixels somados:
// GIF de 300 KB com 20.000 quadros passava e quem abre a vitrine no
// celular pagava a decodificação de todos eles. Produto animado de
// verdade tem dezenas de quadros; 240 e 120 milhões de pixels
// somados é folga de sobra sem virar bomba de decodificação.
const MAX_QUADROS_ANIMACAO = 240;
const MAX_PIXELS_ANIMACAO = 120 * 1000 * 1000;
const ANIMACAO_GRANDE = { animacaoGrande: true };
function animacaoDentroDoTeto(quadros, pixels) {
  return quadros <= MAX_QUADROS_ANIMACAO && pixels <= MAX_PIXELS_ANIMACAO;
}
function dimensoesFotoValidas(largura, altura) {
  return Number.isInteger(largura) && Number.isInteger(altura)
    && largura > 0 && altura > 0
    && largura <= 20000 && altura <= 20000
    && largura * altura <= 100 * 1000 * 1000;
}
// JPEG de verdade: segmentos íntegros, tabelas de Huffman e de
// quantização declaradas, quadro (SOF) com dimensões e a varredura
// (SOS) DECODIFICADA símbolo a símbolo — cabeçalho válido com lixo
// depois do SOS (foto que nenhum navegador abre) não passa mais,
// em vez de virar "sem foto" disfarçado na vitrine. Só os tipos que
// o navegador mostra: sequencial (SOF0/SOF1, decodificação completa
// dos blocos) e progressivo (SOF2, estrutura das varreduras e
// cobertura dos coeficientes conferidas). Aritmético/sem perdas
// (SOF3, SOF9...) o navegador não abre: recusado.
function tabelaHuffmanJpeg(contagens, simbolos) {
  const mapa = new Map();
  let codigo = 0;
  let indice = 0;
  for (let comprimento = 1; comprimento <= 16; comprimento++) {
    for (let i = 0; i < contagens[comprimento - 1]; i++) {
      if (codigo >= (1 << comprimento)) return null; // tabela estourada
      mapa.set((comprimento << 16) | codigo, simbolos[indice]);
      indice++;
      codigo++;
    }
    codigo <<= 1;
  }
  return mapa;
}
function validarJpeg(buffer) {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) return null;
  let pos = 2;
  let quadro = null; // { largura, altura, progressivo, componentes: Map }
  const tabelasHuffman = new Map(); // "classe:id" -> mapa de códigos
  const tabelasQuantizacao = new Set();
  let intervaloReinicio = 0;
  let componentesVarridos = new Set(); // sequencial: quem já teve varredura
  let progressivoTemDc = false;
  let progressivoMaiorSe = -1;
  let totalBlocos = 0;
  // Teto de trabalho da decodificação: foto reduzida pelo site tem
  // ~1200px (dezenas de milhares de blocos); 3 milhões de blocos já
  // é foto de dezenas de megapixels enviada direto pela API.
  const MAX_BLOCOS_JPEG = 3000000;

  // Decodifica uma varredura sequencial a partir de `inicio` (logo
  // depois do cabeçalho do SOS): consome exatamente os blocos que
  // as dimensões/amostragem mandam, com os marcadores de reinício
  // nos lugares certos, e devolve onde o próximo marcador começa.
  // Qualquer símbolo impossível, bloco faltando/sobrando ou lixo no
  // meio devolve -1.
  function decodificarVarreduraSequencial(inicio, componentesScan) {
    let bytePos = inicio;
    let bits = 0;
    let nBits = 0;
    const lerByte = () => {
      if (bytePos >= buffer.length) return -1;
      const b = buffer[bytePos];
      if (b === 0xff) {
        // 0xFF dentro do dado vem recheado como FF00; FF seguido de
        // outra coisa é marcador: o dado acabou aqui.
        if (buffer[bytePos + 1] !== 0x00) return -1;
        bytePos += 2;
        return 0xff;
      }
      bytePos++;
      return b;
    };
    const lerBit = () => {
      if (nBits === 0) {
        bits = lerByte();
        if (bits < 0) return -1;
        nBits = 8;
      }
      nBits--;
      return (bits >> nBits) & 1;
    };
    const lerBits = (n) => {
      let valor = 0;
      for (let i = 0; i < n; i++) {
        const bit = lerBit();
        if (bit < 0) return -1;
        valor = (valor << 1) | bit;
      }
      return valor;
    };
    const decodificarSimbolo = (tabela) => {
      let codigo = 0;
      for (let comprimento = 1; comprimento <= 16; comprimento++) {
        const bit = lerBit();
        if (bit < 0) return -1;
        codigo = (codigo << 1) | bit;
        const simbolo = tabela.get((comprimento << 16) | codigo);
        if (simbolo !== undefined) return simbolo;
      }
      return -1;
    };
    const decodificarBloco = (comp) => {
      const categoriaDc = decodificarSimbolo(comp.tabelaDc);
      if (categoriaDc < 0 || categoriaDc > 11) return false;
      if (categoriaDc > 0 && lerBits(categoriaDc) < 0) return false;
      let k = 1;
      while (k < 64) {
        const rs = decodificarSimbolo(comp.tabelaAc);
        if (rs < 0) return false;
        const corrida = rs >> 4;
        const tamanho = rs & 0x0f;
        if (tamanho === 0) {
          if (corrida !== 15) return true; // EOB: bloco acabou
          k += 16; // ZRL: 16 zeros
          continue;
        }
        if (tamanho > 10) return false;
        k += corrida;
        if (k >= 64) return false;
        if (lerBits(tamanho) < 0) return false;
        k++;
      }
      return k === 64;
    };
    // Geometria: varredura entrelaçada (vários componentes) anda em
    // MCUs com HxV blocos de cada componente; componente sozinho
    // anda bloco a bloco nas dimensões dele.
    const hMax = Math.max(...[...quadro.componentes.values()].map((c) => c.h));
    const vMax = Math.max(...[...quadro.componentes.values()].map((c) => c.v));
    let mcusX;
    let mcusY;
    let blocosPorMcu;
    if (componentesScan.length === 1) {
      const comp = componentesScan[0];
      const larguraComp = Math.ceil(quadro.largura * comp.h / hMax);
      const alturaComp = Math.ceil(quadro.altura * comp.v / vMax);
      mcusX = Math.ceil(larguraComp / 8);
      mcusY = Math.ceil(alturaComp / 8);
      blocosPorMcu = [{ comp, blocos: 1 }];
    } else {
      mcusX = Math.ceil(quadro.largura / (8 * hMax));
      mcusY = Math.ceil(quadro.altura / (8 * vMax));
      blocosPorMcu = componentesScan.map(
        (comp) => ({ comp, blocos: comp.h * comp.v }));
    }
    const totalMcus = mcusX * mcusY;
    totalBlocos += totalMcus
      * blocosPorMcu.reduce((soma, b) => soma + b.blocos, 0);
    if (totalBlocos > MAX_BLOCOS_JPEG) return -1;
    let reinicioEsperado = 0xd0;
    for (let mcu = 0; mcu < totalMcus; mcu++) {
      if (mcu > 0 && intervaloReinicio > 0 && mcu % intervaloReinicio === 0) {
        // Alinha no byte e exige o marcador de reinício da vez.
        nBits = 0;
        while (buffer[bytePos] === 0xff && buffer[bytePos + 1] === 0xff) bytePos++;
        if (buffer[bytePos] !== 0xff || buffer[bytePos + 1] !== reinicioEsperado) {
          return -1;
        }
        bytePos += 2;
        reinicioEsperado = reinicioEsperado === 0xd7 ? 0xd0 : reinicioEsperado + 1;
      }
      for (const { comp, blocos } of blocosPorMcu) {
        for (let b = 0; b < blocos; b++) {
          if (!decodificarBloco(comp)) return -1;
        }
      }
    }
    // Sobrou bit de enchimento no último byte; o próximo byte já é
    // marcador (FF de verdade, não dado recheado).
    nBits = 0;
    if (buffer[bytePos] !== 0xff || buffer[bytePos + 1] === 0x00
        || buffer[bytePos + 1] === undefined) return -1;
    return bytePos;
  }
  // Varredura progressiva: pula o dado entrópico até o próximo
  // marcador de verdade (FF00 é dado, FFD0-D7 é reinício).
  function pularVarreduraProgressiva(inicio) {
    let p = inicio;
    while (p + 1 < buffer.length) {
      if (buffer[p] !== 0xff) { p++; continue; }
      const marcador = buffer[p + 1];
      if (marcador === 0x00 || (marcador >= 0xd0 && marcador <= 0xd7)) {
        p += 2;
        continue;
      }
      if (marcador === 0xff) { p++; continue; } // enchimento
      return p;
    }
    return -1;
  }

  while (pos + 1 < buffer.length) {
    if (buffer[pos] !== 0xff) return null;
    let marcador = buffer[pos + 1];
    while (marcador === 0xff && pos + 2 < buffer.length) {
      pos++;
      marcador = buffer[pos + 1];
    }
    if (marcador === 0xd9) { // EOI: só vale no fim, com imagem varrida
      if (!quadro || pos + 2 !== buffer.length) return null;
      if (quadro.progressivo) {
        return progressivoTemDc && progressivoMaiorSe === 63
          ? { ext: '.jpg', largura: quadro.largura, altura: quadro.altura }
          : null;
      }
      return componentesVarridos.size === quadro.componentes.size
        ? { ext: '.jpg', largura: quadro.largura, altura: quadro.altura }
        : null;
    }
    if (marcador === 0x01) { pos += 2; continue; } // TEM, sem segmento
    if (marcador === 0xd8 || (marcador >= 0xd0 && marcador <= 0xd7)) return null;
    if (pos + 4 > buffer.length) return null;
    const tamanho = buffer.readUInt16BE(pos + 2);
    if (tamanho < 2 || pos + 2 + tamanho > buffer.length) return null;
    const dados = pos + 4;
    const fimSegmento = pos + 2 + tamanho;
    if (marcador === 0xc0 || marcador === 0xc1 || marcador === 0xc2) {
      if (quadro) return null; // dois quadros: não é foto simples
      if (tamanho < 6) return null;
      const precisao = buffer[dados];
      const altura = buffer.readUInt16BE(dados + 1);
      const largura = buffer.readUInt16BE(dados + 3);
      const nComponentes = buffer[dados + 5];
      if (precisao !== 8 || nComponentes < 1 || nComponentes > 4
          || tamanho !== 8 + 3 * nComponentes
          || !dimensoesFotoValidas(largura, altura)) return null;
      const componentes = new Map();
      let somaAmostragem = 0;
      for (let i = 0; i < nComponentes; i++) {
        const id = buffer[dados + 6 + 3 * i];
        const amostragem = buffer[dados + 7 + 3 * i];
        const h = amostragem >> 4;
        const v = amostragem & 0x0f;
        const quantizacao = buffer[dados + 8 + 3 * i];
        if (componentes.has(id) || h < 1 || h > 4 || v < 1 || v > 4
            || quantizacao > 3) return null;
        somaAmostragem += h * v;
        componentes.set(id, { id, h, v, quantizacao });
      }
      if (somaAmostragem > 10) return null;
      quadro = { largura, altura, progressivo: marcador === 0xc2, componentes };
      pos = fimSegmento;
      continue;
    }
    if ([0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]
      .includes(marcador)) return null; // tipo que o navegador não abre
    if (marcador === 0xc4) { // DHT: tabelas de Huffman
      let p = dados;
      while (p < fimSegmento) {
        if (p + 17 > fimSegmento) return null;
        const classe = buffer[p] >> 4;
        const id = buffer[p] & 0x0f;
        if (classe > 1 || id > 3) return null;
        const contagens = [...buffer.subarray(p + 1, p + 17)];
        const nSimbolos = contagens.reduce((soma, n) => soma + n, 0);
        if (nSimbolos === 0 || nSimbolos > 256
            || p + 17 + nSimbolos > fimSegmento) return null;
        const tabela = tabelaHuffmanJpeg(
          contagens, buffer.subarray(p + 17, p + 17 + nSimbolos));
        if (!tabela) return null;
        tabelasHuffman.set(`${classe}:${id}`, tabela);
        p += 17 + nSimbolos;
      }
      if (p !== fimSegmento) return null;
      pos = fimSegmento;
      continue;
    }
    if (marcador === 0xdb) { // DQT: tabelas de quantização
      let p = dados;
      while (p < fimSegmento) {
        const precisao = buffer[p] >> 4;
        const id = buffer[p] & 0x0f;
        if (precisao > 1 || id > 3) return null;
        const bytes = precisao === 0 ? 64 : 128;
        if (p + 1 + bytes > fimSegmento) return null;
        tabelasQuantizacao.add(id);
        p += 1 + bytes;
      }
      if (p !== fimSegmento) return null;
      pos = fimSegmento;
      continue;
    }
    if (marcador === 0xdd) { // DRI: intervalo de reinício
      if (tamanho !== 4) return null;
      intervaloReinicio = buffer.readUInt16BE(dados);
      pos = fimSegmento;
      continue;
    }
    if (marcador === 0xda) { // SOS: varredura (o dado da imagem)
      if (!quadro || tamanho < 6) return null;
      const nScan = buffer[dados];
      if (nScan < 1 || nScan > 4 || tamanho !== 6 + 2 * nScan) return null;
      const ss = buffer[dados + 1 + 2 * nScan];
      const se = buffer[dados + 2 + 2 * nScan];
      const ah = buffer[dados + 3 + 2 * nScan] >> 4;
      const al = buffer[dados + 3 + 2 * nScan] & 0x0f;
      const componentesScan = [];
      for (let i = 0; i < nScan; i++) {
        const id = buffer[dados + 1 + 2 * i];
        const tabelas = buffer[dados + 2 + 2 * i];
        const comp = quadro.componentes.get(id);
        if (!comp || componentesScan.some((c) => c.id === id)
            || !tabelasQuantizacao.has(comp.quantizacao)) return null;
        const tabelaDc = tabelasHuffman.get(`0:${tabelas >> 4}`);
        const tabelaAc = tabelasHuffman.get(`1:${tabelas & 0x0f}`);
        // Progressivo: varredura DC só usa a tabela DC e varredura
        // AC só a AC (o outro nibble vem zerado e a tabela pode nem
        // existir ainda). Sequencial usa as duas.
        const precisaDc = !quadro.progressivo || ss === 0;
        const precisaAc = !quadro.progressivo || ss > 0;
        if ((precisaDc && !tabelaDc) || (precisaAc && !tabelaAc)) return null;
        componentesScan.push({ ...comp, tabelaDc, tabelaAc });
      }
      if (quadro.progressivo) {
        // DC: Ss=Se=0 (vários componentes); AC: um componente só,
        // faixa de coeficientes dentro de 1..63.
        if (ss === 0) {
          if (se !== 0 || ah > 13 || al > 13) return null;
          progressivoTemDc = true;
        } else {
          if (nScan !== 1 || se < ss || se > 63 || ah > 13 || al > 13) {
            return null;
          }
          progressivoMaiorSe = Math.max(progressivoMaiorSe, se);
        }
        const proximo = pularVarreduraProgressiva(fimSegmento);
        if (proximo < 0 || proximo === fimSegmento) return null;
        pos = proximo;
        continue;
      }
      if (ss !== 0 || se !== 63 || ah !== 0 || al !== 0) return null;
      if (componentesScan.some((c) => componentesVarridos.has(c.id))) {
        return null; // componente varrido duas vezes
      }
      const proximo = decodificarVarreduraSequencial(fimSegmento, componentesScan);
      if (proximo < 0) return null;
      for (const c of componentesScan) componentesVarridos.add(c.id);
      pos = proximo;
      continue;
    }
    pos = fimSegmento; // APPn/COM/etc.: segmento pulado inteiro
  }
  return null;
}
const TABELA_CRC32 = (() => {
  const tabela = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    tabela[n] = c;
  }
  return tabela;
})();
function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) {
    c = TABELA_CRC32[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}
// PNG de verdade: pedaços (chunks) íntegros com CRC conferido,
// IHDR válido (dimensões, profundidade/tipo de cor que combinam) e
// o dado da imagem DESCOMPRIMIDO e conferido linha a linha: IDAT
// (e fdAT, no APNG) precisa ser zlib de verdade, do tamanho exato
// que as dimensões mandam, com byte de filtro válido em cada linha
// — IDAT de lixo com CRC certo não passa mais. IEND no fim exato.
function validarPng(buffer) {
  const assinatura = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (buffer.length < 8 || !buffer.subarray(0, 8).equals(assinatura)) return null;
  const CANAIS_PNG = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
  const PROFUNDIDADES_PNG = {
    0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16],
  };
  let pos = 8;
  let cabecalho = null; // { largura, altura, bitsPorPixel, entrelacado }
  let temPlte = false;
  let viuIdat = false;
  let idatEncerrado = false;
  const partesIdat = [];
  let quadrosApng = 0;
  let viuAcTl = false;
  let fcTlsApng = 0;
  let pixelsApng = 0;
  const quadros = []; // { largura, altura, partes } por fcTL
  let quadroAtual = null;
  let sequenciaApng = 0; // fcTL/fdAT numerados em sequência desde 0
  // Descomprime e confere: tamanho exato esperado (com as passadas
  // do entrelaçado Adam7), filtro 0-4 em cada linha e nenhum byte
  // sobrando depois do fim do fluxo zlib.
  const dadoImagemValido = (partes, largura, altura) => {
    if (!partes.length) return false;
    const passadas = cabecalho.entrelacado
      ? [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4],
        [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]]
      : [[0, 0, 1, 1]];
    const linhas = []; // bytes de cada linha, sem o byte de filtro
    let totalEsperado = 0;
    for (const [x0, y0, dx, dy] of passadas) {
      if (largura <= x0 || altura <= y0) continue;
      const larguraPassada = Math.ceil((largura - x0) / dx);
      const alturaPassada = Math.ceil((altura - y0) / dy);
      const bytesLinha = Math.ceil(larguraPassada * cabecalho.bitsPorPixel / 8);
      for (let i = 0; i < alturaPassada; i++) linhas.push(bytesLinha);
      totalEsperado += alturaPassada * (1 + bytesLinha);
    }
    // Teto de descompressão: foto reduzida pelo site tem ~1200px;
    // 128 MB de dado cru já é imagem de dezenas de megapixels
    // enviada direto pela API — acima disso é bomba, não foto.
    if (totalEsperado > 128 * 1024 * 1024) return false;
    const comprimido = Buffer.concat(partes);
    let resultado;
    try {
      resultado = require('node:zlib').inflateSync(comprimido, {
        info: true, maxOutputLength: totalEsperado + 1,
      });
    } catch {
      return false; // não é zlib íntegro (ou estourou o esperado)
    }
    if (resultado.buffer.length !== totalEsperado
        || resultado.engine.bytesWritten !== comprimido.length) return false;
    let deslocamento = 0;
    for (const bytesLinha of linhas) {
      if (resultado.buffer[deslocamento] > 4) return false;
      deslocamento += 1 + bytesLinha;
    }
    return true;
  };
  while (pos + 12 <= buffer.length) {
    const tamanho = buffer.readUInt32BE(pos);
    const tipo = buffer.subarray(pos + 4, pos + 8).toString('ascii');
    if (!/^[A-Za-z]{4}$/.test(tipo)) return null;
    if (tamanho > buffer.length || pos + 12 + tamanho > buffer.length) return null;
    const crcLido = buffer.readUInt32BE(pos + 8 + tamanho);
    if (crc32(buffer.subarray(pos + 4, pos + 8 + tamanho)) !== crcLido) return null;
    const dados = pos + 8;
    if (!cabecalho && tipo !== 'IHDR') return null;
    if (tipo === 'IHDR') {
      if (cabecalho || tamanho !== 13) return null;
      const largura = buffer.readUInt32BE(dados);
      const altura = buffer.readUInt32BE(dados + 4);
      const profundidade = buffer[dados + 8];
      const tipoCor = buffer[dados + 9];
      if (!dimensoesFotoValidas(largura, altura)
          || !(PROFUNDIDADES_PNG[tipoCor] || []).includes(profundidade)
          || buffer[dados + 10] !== 0 || buffer[dados + 11] !== 0
          || buffer[dados + 12] > 1) return null;
      cabecalho = {
        largura, altura,
        bitsPorPixel: CANAIS_PNG[tipoCor] * profundidade,
        tipoCor,
        entrelacado: buffer[dados + 12] === 1,
      };
    } else if (tipo === 'PLTE') {
      if (viuIdat || tamanho === 0 || tamanho % 3 !== 0 || tamanho > 768) {
        return null;
      }
      temPlte = true;
    } else if (tipo === 'IDAT') {
      if (idatEncerrado) return null; // IDATs vêm todos juntos
      if (cabecalho.tipoCor === 3 && !temPlte) return null;
      viuIdat = true;
      if (tamanho > 0) partesIdat.push(buffer.subarray(dados, dados + tamanho));
    } else if (tipo === 'acTL') {
      if (viuAcTl || viuIdat || tamanho !== 8) return null;
      viuAcTl = true;
      quadrosApng = buffer.readUInt32BE(dados);
      if (quadrosApng === 0
          || !animacaoDentroDoTeto(quadrosApng,
            quadrosApng * cabecalho.largura * cabecalho.altura)) {
        return ANIMACAO_GRANDE;
      }
    } else if (tipo === 'fcTL') {
      if (!viuAcTl || tamanho !== 26) return null;
      if (buffer.readUInt32BE(dados) !== sequenciaApng) return null;
      sequenciaApng++;
      const larguraQuadro = buffer.readUInt32BE(dados + 4);
      const alturaQuadro = buffer.readUInt32BE(dados + 8);
      const xQuadro = buffer.readUInt32BE(dados + 12);
      const yQuadro = buffer.readUInt32BE(dados + 16);
      if (!dimensoesFotoValidas(larguraQuadro, alturaQuadro)
          || xQuadro + larguraQuadro > cabecalho.largura
          || yQuadro + alturaQuadro > cabecalho.altura
          || buffer[dados + 24] > 2 || buffer[dados + 25] > 1) return null;
      fcTlsApng += 1;
      pixelsApng += larguraQuadro * alturaQuadro;
      if (!animacaoDentroDoTeto(fcTlsApng, pixelsApng)) {
        return ANIMACAO_GRANDE;
      }
      // fcTL antes do IDAT: o quadro é a imagem padrão (IDAT).
      // Depois: o dado dele vem nos fdAT seguintes.
      quadroAtual = { largura: larguraQuadro, altura: alturaQuadro,
        partes: viuIdat ? [] : partesIdat, viaFdat: viuIdat };
      quadros.push(quadroAtual);
    } else if (tipo === 'fdAT') {
      if (!quadroAtual || !quadroAtual.viaFdat || tamanho < 4) return null;
      if (buffer.readUInt32BE(dados) !== sequenciaApng) return null;
      sequenciaApng++;
      if (tamanho > 4) {
        quadroAtual.partes.push(buffer.subarray(dados + 4, dados + tamanho));
      }
    }
    if (tipo !== 'IDAT' && viuIdat) idatEncerrado = true;
    pos += 12 + tamanho;
    if (tipo === 'IEND') {
      if (tamanho !== 0 || pos !== buffer.length || !viuIdat) return null;
      if (!dadoImagemValido(partesIdat, cabecalho.largura, cabecalho.altura)) {
        return null;
      }
      if (viuAcTl) {
        if (fcTlsApng !== quadrosApng) return null;
        for (const quadro of quadros) {
          // Quadro via IDAT já foi conferido acima (mesmas partes,
          // mas nas dimensões do quadro, que podem ser menores).
          if (quadro.viaFdat
              && !dadoImagemValido(quadro.partes, quadro.largura, quadro.altura)) {
            return null;
          }
          if (!quadro.viaFdat
              && (quadro.largura !== cabecalho.largura
                || quadro.altura !== cabecalho.altura)) return null;
        }
      } else if (fcTlsApng > 0) return null;
      return { ext: '.png', largura: cabecalho.largura, altura: cabecalho.altura };
    }
  }
  return null;
}
// GIF de verdade: cabeçalho, tela lógica com dimensões, pelo menos
// um bloco de imagem (0x2C) e o terminador 0x3B no fim.
function validarGif(buffer) {
  const inicio = buffer.subarray(0, 6).toString('ascii');
  if (inicio !== 'GIF87a' && inicio !== 'GIF89a') return null;
  if (buffer.length < 14 || buffer[buffer.length - 1] !== 0x3b) return null;
  const largura = buffer.readUInt16LE(6);
  const altura = buffer.readUInt16LE(8);
  if (!dimensoesFotoValidas(largura, altura)) return null;
  let pos = 13;
  if (buffer[10] & 0x80) pos += 3 * 2 ** ((buffer[10] & 0x07) + 1);
  let temImagem = false;
  let quadrosGif = 0;
  let pixelsGif = 0;
  const pularSubBlocos = () => {
    while (pos < buffer.length) {
      const tamanho = buffer[pos];
      pos += 1 + tamanho;
      if (tamanho === 0) return pos <= buffer.length;
    }
    return false;
  };
  while (pos < buffer.length) {
    const bloco = buffer[pos];
    if (bloco === 0x3b) {
      return temImagem && pos === buffer.length - 1
        ? { ext: '.gif', largura, altura } : null;
    }
    if (bloco === 0x21) { // extensão: rótulo + sub-blocos
      pos += 2;
      if (!pularSubBlocos()) return null;
      continue;
    }
    if (bloco === 0x2c) { // imagem
      if (pos + 10 > buffer.length) return null;
      const larguraImagem = buffer.readUInt16LE(pos + 5);
      const alturaImagem = buffer.readUInt16LE(pos + 7);
      if (!dimensoesFotoValidas(larguraImagem, alturaImagem)) return null;
      quadrosGif += 1;
      pixelsGif += larguraImagem * alturaImagem;
      if (!animacaoDentroDoTeto(quadrosGif, pixelsGif)) {
        return ANIMACAO_GRANDE;
      }
      const campos = buffer[pos + 9];
      pos += 10;
      if (campos & 0x80) pos += 3 * 2 ** ((campos & 0x07) + 1);
      pos += 1; // tamanho mínimo do código LZW
      if (!pularSubBlocos()) return null;
      temImagem = true;
      continue;
    }
    return null;
  }
  return null;
}
// WebP de verdade: RIFF com tamanho batendo EXATO com o arquivo
// (lixo depois do RIFF não passa), pedaços caminhados um a um até
// o fim e imagem de verdade dentro: VP8X sozinho, sem pedaço de
// imagem (VP8/VP8L) nem quadros (ANIM/ANMF com imagem dentro), é
// só cabeçalho — recusado. Cabeçalho do VP8/VP8L conferido nos
// campos que o formato manda (quadro-chave, marca de sincronia,
// tamanho da partição, versão do VP8L).
function validarWebp(buffer) {
  if (buffer.length < 21
      || buffer.subarray(0, 4).toString('ascii') !== 'RIFF'
      || buffer.subarray(8, 12).toString('ascii') !== 'WEBP') return null;
  if (buffer.readUInt32LE(4) + 8 !== buffer.length) return null;
  // Caminha os pedaços de um trecho [inicio, fim): devolve a lista
  // { nome, dados, tamanho } ou null se algum estourar o trecho ou
  // sobrar byte no fim.
  const caminharPedacos = (inicio, fim) => {
    const pedacos = [];
    let pos = inicio;
    while (pos < fim) {
      if (pos + 8 > fim) return null;
      const nome = buffer.subarray(pos, pos + 4).toString('ascii');
      const tamanho = buffer.readUInt32LE(pos + 4);
      const proximo = pos + 8 + tamanho + (tamanho % 2);
      if (proximo > fim) return null;
      pedacos.push({ nome, dados: pos + 8, tamanho });
      pos = proximo;
    }
    return pos === fim ? pedacos : null;
  };
  // Cabeçalho VP8 (com perdas): quadro-chave com marca de sincronia
  // e a primeira partição cabendo no pedaço. Devolve as dimensões.
  const dimensoesVp8 = (dados, tamanho) => {
    if (tamanho < 10) return null;
    const marcaQuadro = buffer.readUIntLE(dados, 3);
    if ((marcaQuadro & 1) !== 0) return null; // não é quadro-chave
    const tamanhoParticao = marcaQuadro >> 5;
    if (10 + tamanhoParticao > tamanho) return null;
    if (buffer[dados + 3] !== 0x9d || buffer[dados + 4] !== 0x01
        || buffer[dados + 5] !== 0x2a) return null;
    const largura = buffer.readUInt16LE(dados + 6) & 0x3fff;
    const altura = buffer.readUInt16LE(dados + 8) & 0x3fff;
    return dimensoesFotoValidas(largura, altura) ? { largura, altura } : null;
  };
  // Cabeçalho VP8L (sem perdas): assinatura 0x2F, dimensões, bit de
  // alfa e versão 0 (única definida).
  const dimensoesVp8l = (dados, tamanho) => {
    if (tamanho < 5 || buffer[dados] !== 0x2f) return null;
    const bits = buffer.readUInt32LE(dados + 1);
    if ((bits >>> 29) !== 0) return null;
    const largura = (bits & 0x3fff) + 1;
    const altura = ((bits >> 14) & 0x3fff) + 1;
    return dimensoesFotoValidas(largura, altura) ? { largura, altura } : null;
  };
  const dimensoesImagem = (pedaco) => (pedaco.nome === 'VP8 '
    ? dimensoesVp8(pedaco.dados, pedaco.tamanho)
    : pedaco.nome === 'VP8L'
      ? dimensoesVp8l(pedaco.dados, pedaco.tamanho) : null);

  const pedacos = caminharPedacos(12, buffer.length);
  if (!pedacos || !pedacos.length) return null;
  const primeiro = pedacos[0];
  if (primeiro.nome === 'VP8 ' || primeiro.nome === 'VP8L') {
    // Arquivo simples: um pedaço só, a imagem inteira.
    if (pedacos.length !== 1) return null;
    const dimensoes = dimensoesImagem(primeiro);
    return dimensoes ? { ext: '.webp', ...dimensoes } : null;
  }
  if (primeiro.nome !== 'VP8X' || primeiro.tamanho !== 10) return null;
  const flags = buffer[primeiro.dados];
  // Bits reservados do VP8X precisam ser zero (os 2 de cima e o de
  // baixo), e os 3 bytes reservados seguintes também.
  if ((flags & 0xc1) !== 0
      || buffer[primeiro.dados + 1] !== 0
      || buffer[primeiro.dados + 2] !== 0
      || buffer[primeiro.dados + 3] !== 0) return null;
  const largura = buffer.readUIntLE(primeiro.dados + 4, 3) + 1;
  const altura = buffer.readUIntLE(primeiro.dados + 7, 3) + 1;
  if (!dimensoesFotoValidas(largura, altura)) return null;
  const animado = (flags & 0x02) !== 0;
  const resto = pedacos.slice(1);
  if (!animado) {
    // Foto parada estendida: exatamente uma imagem (VP8/VP8L, com
    // ALPH opcional antes do VP8) do tamanho da tela declarada;
    // ANIM/ANMF aqui seria animação sem a marca — inválido.
    const imagens = resto.filter(
      (p) => p.nome === 'VP8 ' || p.nome === 'VP8L');
    if (imagens.length !== 1
        || resto.some((p) => p.nome === 'ANIM' || p.nome === 'ANMF'
          || p.nome === 'VP8X')) return null;
    const dimensoes = dimensoesImagem(imagens[0]);
    if (!dimensoes || dimensoes.largura !== largura
        || dimensoes.altura !== altura) return null;
    return { ext: '.webp', largura, altura };
  }
  // Animado: um ANIM e pelo menos um ANMF, cada quadro com imagem
  // de verdade dentro (subpedaços ALPH? + VP8/VP8L) do tamanho do
  // quadro e dentro da tela. Conta quadros/pixels igual GIF/APNG.
  const anims = resto.filter((p) => p.nome === 'ANIM');
  const quadros = resto.filter((p) => p.nome === 'ANMF');
  if (anims.length !== 1 || anims[0].tamanho !== 6 || !quadros.length
      || resto.some((p) => p.nome === 'VP8 ' || p.nome === 'VP8L'
        || p.nome === 'VP8X')) return null;
  let pixels = 0;
  for (const quadro of quadros) {
    if (quadro.tamanho < 16) return null;
    const x = buffer.readUIntLE(quadro.dados, 3) * 2;
    const y = buffer.readUIntLE(quadro.dados + 3, 3) * 2;
    const larguraQuadro = buffer.readUIntLE(quadro.dados + 6, 3) + 1;
    const alturaQuadro = buffer.readUIntLE(quadro.dados + 9, 3) + 1;
    if (!dimensoesFotoValidas(larguraQuadro, alturaQuadro)
        || x + larguraQuadro > largura || y + alturaQuadro > altura) {
      return null;
    }
    pixels += larguraQuadro * alturaQuadro;
    if (!animacaoDentroDoTeto(quadros.length, pixels)) {
      return ANIMACAO_GRANDE;
    }
    const subpedacos = caminharPedacos(
      quadro.dados + 16, quadro.dados + quadro.tamanho);
    if (!subpedacos) return null;
    const imagens = subpedacos.filter(
      (p) => p.nome === 'VP8 ' || p.nome === 'VP8L');
    if (imagens.length !== 1) return null;
    const dimensoes = dimensoesImagem(imagens[0]);
    if (!dimensoes || dimensoes.largura !== larguraQuadro
        || dimensoes.altura !== alturaQuadro) return null;
  }
  return { ext: '.webp', largura, altura };
}
function detectarTipoImagem(buffer) {
  if (!buffer || buffer.length < 12) return null;
  return validarJpeg(buffer) || validarPng(buffer)
    || validarGif(buffer) || validarWebp(buffer);
}

// ---------------------------------------------------------------------------
// Foto sem metadados: o que sobe para /uploads é público, então EXIF
// (GPS, câmera, data), XMP, comentário e texto embutido NÃO vão para
// o disco — nem na foto pequena que o site manda original, nem na
// animada. A limpeza é estrutural (tira segmentos/pedaços de
// metadado, sem recomprimir): a imagem e a animação ficam idênticas
// e só a ORIENTAÇÃO do EXIF é preservada, num EXIF mínimo só com
// ela — sem isso a foto de celular deitada viraria de lado na
// vitrine. Perfil de cor (ICC) e o transform do Adobe ficam: são
// da cor da foto, não dado pessoal. Depois de limpar, o arquivo é
// revalidado inteiro; se algo não conferir, nada é gravado.
function orientacaoDoExif(tiff) {
  // TIFF do EXIF: "II"/"MM", 42, deslocamento do IFD0 e as entradas
  // dele; a orientação é a tag 0x0112 (SHORT, 1 valor).
  try {
    if (!tiff || tiff.length < 8) return null;
    const ordem = tiff.subarray(0, 2).toString('ascii');
    if (ordem !== 'II' && ordem !== 'MM') return null;
    const le = ordem === 'II';
    const u16 = (p) => (le ? tiff.readUInt16LE(p) : tiff.readUInt16BE(p));
    const u32 = (p) => (le ? tiff.readUInt32LE(p) : tiff.readUInt32BE(p));
    if (u16(2) !== 42) return null;
    const ifd = u32(4);
    if (ifd + 2 > tiff.length) return null;
    const total = u16(ifd);
    for (let i = 0; i < total; i++) {
      const entrada = ifd + 2 + i * 12;
      if (entrada + 12 > tiff.length) return null;
      if (u16(entrada) === 0x0112 && u16(entrada + 2) === 3
          && u32(entrada + 4) === 1) {
        const valor = u16(entrada + 8);
        return valor >= 1 && valor <= 8 ? valor : null;
      }
    }
  } catch { /* EXIF torto: sem orientação para preservar */ }
  return null;
}
function tiffMinimoOrientacao(orientacao) {
  // TIFF mínimo (little-endian) com uma entrada só: a orientação.
  const tiff = Buffer.alloc(26);
  tiff.write('II', 0, 'ascii');
  tiff.writeUInt16LE(42, 2);
  tiff.writeUInt32LE(8, 4); // IFD0 logo depois do cabeçalho
  tiff.writeUInt16LE(1, 8); // uma entrada
  tiff.writeUInt16LE(0x0112, 10); // tag da orientação
  tiff.writeUInt16LE(3, 12); // tipo SHORT
  tiff.writeUInt32LE(1, 14); // um valor
  tiff.writeUInt16LE(orientacao, 18);
  tiff.writeUInt32LE(0, 22); // sem próximo IFD
  return tiff;
}
function limparMetadadosJpeg(buffer) {
  const partes = [buffer.subarray(0, 2)]; // SOI
  let orientacao = null;
  let pos = 2;
  while (pos + 1 < buffer.length) {
    if (buffer[pos] !== 0xff) return null;
    let marcador = buffer[pos + 1];
    while (marcador === 0xff && pos + 2 < buffer.length) {
      pos++;
      marcador = buffer[pos + 1];
    }
    if (marcador === 0xd9) { // EOI
      partes.push(buffer.subarray(pos, pos + 2));
      pos += 2;
      break;
    }
    if (marcador === 0x01) { // TEM, sem segmento
      partes.push(buffer.subarray(pos, pos + 2));
      pos += 2;
      continue;
    }
    if (pos + 4 > buffer.length) return null;
    const tamanho = buffer.readUInt16BE(pos + 2);
    if (tamanho < 2 || pos + 2 + tamanho > buffer.length) return null;
    const fimSegmento = pos + 2 + tamanho;
    const dados = buffer.subarray(pos + 4, fimSegmento);
    if (marcador >= 0xe0 && marcador <= 0xef) { // APPn
      const ehIcc = marcador === 0xe2
        && dados.subarray(0, 12).toString('ascii') === 'ICC_PROFILE\0';
      const ehAdobe = marcador === 0xee
        && dados.subarray(0, 5).toString('ascii') === 'Adobe';
      if (marcador === 0xe1
          && dados.subarray(0, 6).toString('ascii') === 'Exif\0\0') {
        orientacao = orientacaoDoExif(dados.subarray(6)) ?? orientacao;
      }
      // JFIF/EXIF/XMP/Photoshop e afins saem; ICC e Adobe (cor) ficam.
      if (ehIcc || ehAdobe) partes.push(buffer.subarray(pos, fimSegmento));
      pos = fimSegmento;
      continue;
    }
    // Lista branca, igual ao PNG: só os segmentos da imagem que o
    // validador conferiu (quadro, tabelas, reinício e varredura).
    // COM e qualquer outro marcador (JPGn, DNL, extensão
    // desconhecida) saem — segmento desconhecido guardava texto
    // arbitrário público em /uploads.
    if (![0xc0, 0xc1, 0xc2, 0xc4, 0xdb, 0xdd, 0xda].includes(marcador)) {
      pos = fimSegmento;
      continue;
    }
    partes.push(buffer.subarray(pos, fimSegmento));
    pos = fimSegmento;
    if (marcador === 0xda) { // SOS: o dado da imagem vai como está
      let p = pos;
      while (p + 1 < buffer.length) {
        if (buffer[p] !== 0xff) { p++; continue; }
        const seguinte = buffer[p + 1];
        if (seguinte === 0x00 || (seguinte >= 0xd0 && seguinte <= 0xd7)) {
          p += 2;
          continue;
        }
        if (seguinte === 0xff) { p++; continue; } // enchimento
        break; // marcador de verdade: o dado acabou aqui
      }
      partes.push(buffer.subarray(pos, p));
      pos = p;
    }
  }
  if (pos !== buffer.length) return null;
  if (orientacao && orientacao !== 1) {
    const exif = Buffer.concat([
      Buffer.from('Exif\0\0', 'ascii'), tiffMinimoOrientacao(orientacao)]);
    const segmento = Buffer.alloc(4 + exif.length);
    segmento[0] = 0xff;
    segmento[1] = 0xe1;
    segmento.writeUInt16BE(exif.length + 2, 2);
    exif.copy(segmento, 4);
    partes.splice(1, 0, segmento); // logo depois do SOI
  }
  return Buffer.concat(partes);
}
function limparMetadadosPng(buffer) {
  // Lista branca: ficam os pedaços da imagem/animação e os
  // ancilares padrão de cor/transparência (tRNS é a transparência
  // de paleta/cinza/RGB — sem ele a foto mudava; acTL/fcTL/fdAT
  // são a animação APNG; gAMA/cHRM/sRGB/iCCP/sBIT/bKGD/pHYs são
  // cor/fundo/resolução). Texto, hora, EXIF (a orientação volta
  // mínima), ancilar desconhecido/privado E crítico desconhecido
  // saem: crítico que o navegador não conhece ele já recusaria a
  // imagem inteira pela regra do PNG, e guardá-lo era guardar
  // texto arbitrário público em /uploads (pedaço ABCD com texto
  // passava e ficava). Ancilar padrão com tamanho fora do padrão
  // também sai, para o pedaço "de cor" não virar mala de texto.
  const MANTER = new Set(['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND',
    'acTL', 'fcTL', 'fdAT', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'sBIT',
    'bKGD', 'pHYs']);
  const TAMANHO_PADRAO = {
    IHDR: [13], IEND: [0], acTL: [8], fcTL: [26], gAMA: [4],
    cHRM: [32], sRGB: [1], sBIT: [1, 2, 3, 4], bKGD: [1, 2, 6],
    pHYs: [9],
  };
  const tamanhoAceito = (tipo, tamanho) => {
    if (TAMANHO_PADRAO[tipo]) return TAMANHO_PADRAO[tipo].includes(tamanho);
    if (tipo === 'PLTE') return tamanho > 0 && tamanho <= 768 && tamanho % 3 === 0;
    if (tipo === 'tRNS') return tamanho >= 1 && tamanho <= 256;
    return true; // IDAT/fdAT (dado da imagem) e iCCP (perfil de cor)
  };
  const partes = [buffer.subarray(0, 8)];
  let pos = 8;
  while (pos + 12 <= buffer.length) {
    const tamanho = buffer.readUInt32BE(pos);
    const tipo = buffer.subarray(pos + 4, pos + 8).toString('ascii');
    const fim = pos + 12 + tamanho;
    if (fim > buffer.length) return null;
    if (tipo === 'eXIf') {
      const orientacao = orientacaoDoExif(
        buffer.subarray(pos + 8, pos + 8 + tamanho));
      if (orientacao && orientacao !== 1) {
        const tiff = tiffMinimoOrientacao(orientacao);
        const pedaco = Buffer.alloc(12 + tiff.length);
        pedaco.writeUInt32BE(tiff.length, 0);
        pedaco.write('eXIf', 4, 'ascii');
        tiff.copy(pedaco, 8);
        pedaco.writeUInt32BE(
          crc32(pedaco.subarray(4, 8 + tiff.length)), 8 + tiff.length);
        partes.push(pedaco);
      }
    } else if (MANTER.has(tipo) && tamanhoAceito(tipo, tamanho)) {
      partes.push(buffer.subarray(pos, fim));
    }
    pos = fim;
    if (tipo === 'IEND') break;
  }
  if (pos !== buffer.length) return null;
  return Buffer.concat(partes);
}
function limparMetadadosGif(buffer) {
  let pos = 13;
  if (buffer[10] & 0x80) pos += 3 * 2 ** ((buffer[10] & 0x07) + 1);
  if (pos > buffer.length) return null;
  const partes = [buffer.subarray(0, pos)]; // cabeçalho + tabela global
  const fimSubBlocos = (inicio) => {
    let p = inicio;
    while (p < buffer.length) {
      const tamanho = buffer[p];
      p += 1 + tamanho;
      if (tamanho === 0) return p <= buffer.length ? p : -1;
    }
    return -1;
  };
  while (pos < buffer.length) {
    const bloco = buffer[pos];
    if (bloco === 0x3b) { // terminador
      partes.push(buffer.subarray(pos, pos + 1));
      pos += 1;
      break;
    }
    if (bloco === 0x21) { // extensão
      const fim = fimSubBlocos(pos + 2);
      if (fim < 0) return null;
      const rotulo = buffer[pos + 1];
      // Fica o controle gráfico (tempo/transparência do quadro) e o
      // laço da animação, RECONSTRUÍDOS no tamanho padrão;
      // comentário, texto, aplicativo e sub-bloco extra colado na
      // extensão padrão saem (texto arbitrário público, igual ao
      // pedaço desconhecido do PNG).
      const identificador = rotulo === 0xff && buffer[pos + 2] === 11
        ? buffer.subarray(pos + 3, pos + 14).toString('ascii') : '';
      if (rotulo === 0xf9 && buffer[pos + 2] === 4 && pos + 8 <= fim) {
        partes.push(Buffer.from([
          0x21, 0xf9, 4, buffer[pos + 3], buffer[pos + 4],
          buffer[pos + 5], buffer[pos + 6], 0]));
      } else if ((identificador === 'NETSCAPE2.0'
          || identificador === 'ANIMEXTS1.0')
          && buffer[pos + 14] === 3 && buffer[pos + 15] === 1
          && pos + 19 <= fim) {
        partes.push(Buffer.concat([
          buffer.subarray(pos, pos + 14),
          Buffer.from([3, 1, buffer[pos + 16], buffer[pos + 17], 0])]));
      }
      pos = fim;
      continue;
    }
    if (bloco === 0x2c) { // imagem (quadro)
      if (pos + 10 > buffer.length) return null;
      let p = pos + 10;
      if (buffer[pos + 9] & 0x80) p += 3 * 2 ** ((buffer[pos + 9] & 0x07) + 1);
      p += 1; // tamanho mínimo do código LZW
      const fim = fimSubBlocos(p);
      if (fim < 0) return null;
      partes.push(buffer.subarray(pos, fim));
      pos = fim;
      continue;
    }
    return null;
  }
  if (pos !== buffer.length) return null;
  return Buffer.concat(partes);
}
function limparMetadadosWebp(buffer) {
  // EXIF/XMP saem (a orientação volta num EXIF mínimo, com a marca
  // do VP8X ajustada); imagem, animação, alfa e ICC ficam. Dentro
  // do quadro (ANMF) vale o mesmo filtro nos subpedaços.
  const pedacoWebp = (nome, dados) => {
    const pedaco = Buffer.alloc(8 + dados.length + (dados.length % 2));
    pedaco.write(nome, 0, 'ascii');
    pedaco.writeUInt32LE(dados.length, 4);
    dados.copy(pedaco, 8);
    return pedaco;
  };
  const filtrar = (inicio, fim, dentroDeQuadro) => {
    const partes = [];
    let orientacao = null;
    let pos = inicio;
    while (pos < fim) {
      if (pos + 8 > fim) return null;
      const nome = buffer.subarray(pos, pos + 4).toString('ascii');
      const tamanho = buffer.readUInt32LE(pos + 4);
      const proximo = pos + 8 + tamanho + (tamanho % 2);
      if (proximo > fim) return null;
      const dados = buffer.subarray(pos + 8, pos + 8 + tamanho);
      if (nome === 'EXIF') {
        const tiff = dados.subarray(0, 6).toString('ascii') === 'Exif\0\0'
          ? dados.subarray(6) : dados;
        orientacao = orientacaoDoExif(tiff) ?? orientacao;
      } else if (nome === 'XMP ') {
        // metadado: sai
      } else if (nome === 'ANMF' && !dentroDeQuadro) {
        const dentro = filtrar(pos + 8 + 16, pos + 8 + tamanho, true);
        if (!dentro) return null;
        partes.push(pedacoWebp('ANMF', Buffer.concat([
          Buffer.from(dados.subarray(0, 16)), ...dentro.partes])));
      } else if (['VP8X', 'VP8 ', 'VP8L', 'ALPH', 'ANIM', 'ICCP']
          .includes(nome)
          && !(dentroDeQuadro
            && !['VP8 ', 'VP8L', 'ALPH'].includes(nome))) {
        // Lista branca, igual ao PNG: imagem, alfa, animação e
        // perfil de cor ficam; pedaço desconhecido (texto
        // arbitrário público) sai. Dentro do quadro só imagem/alfa.
        partes.push(buffer.subarray(pos, proximo));
      }
      pos = proximo;
    }
    return pos === fim ? { partes, orientacao } : null;
  };
  const filtrado = filtrar(12, buffer.length, false);
  if (!filtrado) return null;
  const partes = filtrado.partes.map((p) => Buffer.from(p));
  // VP8X: apaga as marcas de EXIF/XMP do que saiu; se a orientação
  // volta, o EXIF mínimo entra no fim e a marca acende de novo.
  const vp8x = partes.find(
    (p) => p.subarray(0, 4).toString('ascii') === 'VP8X');
  if (vp8x) vp8x[8] &= ~0x0c;
  if (filtrado.orientacao && filtrado.orientacao !== 1) {
    partes.push(pedacoWebp(
      'EXIF', tiffMinimoOrientacao(filtrado.orientacao)));
    if (vp8x) vp8x[8] |= 0x08;
  }
  const corpo = Buffer.concat(partes);
  const cabecalho = Buffer.alloc(12);
  cabecalho.write('RIFF', 0, 'ascii');
  cabecalho.writeUInt32LE(4 + corpo.length, 4);
  cabecalho.write('WEBP', 8, 'ascii');
  return Buffer.concat([cabecalho, corpo]);
}
function removerMetadadosFoto(buffer, ext) {
  try {
    if (ext === '.jpg') return limparMetadadosJpeg(buffer);
    if (ext === '.png') return limparMetadadosPng(buffer);
    if (ext === '.gif') return limparMetadadosGif(buffer);
    if (ext === '.webp') return limparMetadadosWebp(buffer);
  } catch { /* limpeza falhou: quem chama recusa, não grava o original */ }
  return null;
}

const MENSAGEM_FOTO_ANIMACAO_GRANDE = 'Esta imagem animada tem quadros demais e pesaria no celular do cliente. Envie uma animação mais curta (até 240 quadros) ou uma foto parada.';
const MENSAGEM_FOTO_INVALIDA = 'A foto do produto precisa ser uma imagem de verdade e íntegra (JPG, PNG, WebP ou GIF) — arquivo corrompido ou cortado, que o navegador não abre, é recusado. Envie a foto de novo.';
// Foto do iPhone em HEIC/HEIF: o navegador do lojista converte para
// JPEG antes de enviar; se ela chegar assim mesmo (navegador que não
// converteu), a recusa explica o caminho em vez de só dizer inválida
// — HEIC guardado no servidor não abre na maioria dos aparelhos.
function ehFotoHeic(buffer) {
  if (!buffer || buffer.length < 12) return false;
  if (buffer.subarray(4, 8).toString('ascii') !== 'ftyp') return false;
  const marca = buffer.subarray(8, 12).toString('ascii').toLowerCase();
  return ['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'hevm', 'hevs',
    'mif1', 'mif2', 'msf1', 'heif'].includes(marca);
}
const MENSAGEM_FOTO_HEIC = 'Esta foto está em HEIC, o formato do iPhone, e não abre na maioria dos aparelhos. '
  + 'Envie pelo Safari do iPhone (o site converte para JPG sozinho) ou, no iPhone, abra Ajustes > Câmera > '
  + 'Formatos, escolha "Mais compatível", tire a foto de novo e envie outra vez.';

// Middleware do campo "imagem": recebe, valida o conteúdo e grava com
// nome novo e extensão do tipo detectado. Arquivo inválido nem chega
// ao disco. req.file.filename é o nome gravado, como antes.
function uploadFotoProduto(req, res, next) {
  upload.single('imagem')(req, res, (err) => {
    if (err) {
      const mensagem = err.code === 'LIMIT_FILE_SIZE'
        ? 'A foto do produto é grande demais (máximo 2 MB). Envie pelo site, que reduz a foto antes de enviar, ou mande uma versão menor.'
        : MENSAGEM_FOTO_INVALIDA;
      return erro(res, 400, mensagem);
    }
    if (!req.file) return next();
    const tipo = detectarTipoImagem(req.file.buffer);
    if (tipo && tipo.animacaoGrande) {
      return erro(res, 400, MENSAGEM_FOTO_ANIMACAO_GRANDE);
    }
    if (!tipo) {
      return erro(res, 400, ehFotoHeic(req.file.buffer) ? MENSAGEM_FOTO_HEIC : MENSAGEM_FOTO_INVALIDA);
    }
    // Metadado (EXIF com GPS, XMP, comentário) não vai para o disco:
    // /uploads é público. Limpa preservando orientação/animação e
    // revalida o resultado inteiro — se a limpeza não conferir, a
    // foto é recusada em vez de gravar o original com metadado.
    const bufferLimpo = removerMetadadosFoto(req.file.buffer, tipo.ext);
    const tipoLimpo = bufferLimpo ? detectarTipoImagem(bufferLimpo) : null;
    if (!tipoLimpo || tipoLimpo.animacaoGrande
        || tipoLimpo.ext !== tipo.ext
        || tipoLimpo.largura !== tipo.largura
        || tipoLimpo.altura !== tipo.altura) {
      return erro(res, 400, MENSAGEM_FOTO_INVALIDA);
    }
    const nomeArquivo = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${tipo.ext}`;
    try {
      fs.writeFileSync(path.join(PASTA_UPLOADS, nomeArquivo), bufferLimpo);
    } catch (errEscrita) {
      console.error(errEscrita);
      return erro(res, 500, 'Não foi possível salvar a foto do produto.');
    }
    req.file.filename = nomeArquivo;
    next();
  });
}

// Apaga uma foto local (/uploads/...). URL externa de foto antiga não
// apaga nada no disco — só arquivo nosso sai daqui.
function apagarArquivo(caminho) {
  if (!caminho || !String(caminho).startsWith('/uploads/')) return;
  // Foto compartilhada (dois produtos apontando para o mesmo
  // arquivo, ex.: vinda do seed): só apaga se nenhum produto ainda
  // aponta para ela — excluir/trocar um não deixa o outro sem foto.
  // Quem chama já gravou a troca/exclusão, então o próprio produto
  // não conta mais aqui.
  const aindaUsada = db.prepare(
    'SELECT 1 FROM produtos WHERE TRIM(imagem) = ? LIMIT 1').get(String(caminho).trim());
  if (aindaUsada) return;
  const absoluto = path.join(PASTA_UPLOADS, path.basename(caminho));
  fs.unlink(absoluto, () => {});
}

// Apaga a foto recém-enviada quando o salvamento do produto falha,
// para não deixar arquivo órfão ocupando o servidor.
function apagarUploadNovo(req) {
  if (req.file && req.file.filename) apagarArquivo(`/uploads/${req.file.filename}`);
}

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------
function erro(res, status, mensagem, extras = null) {
  // `extras` carrega dado estruturado do erro (ex.: `campos`, os
  // campos do formulário de conta que a tela deve destacar/focar)
  // sem mudar a mensagem que a pessoa lê.
  return res.status(status).json({ erro: mensagem, ...(extras || {}) });
}

function numero(valor, padrao = null) {
  const n = Number(valor);
  return Number.isFinite(n) ? n : padrao;
}

// Tetos únicos dos campos que a pessoa digita (etapa 3): altos o
// bastante para nunca apertar o uso real da loja — o maior nome do
// catálogo tem 85 letras, a maior descrição 205 e o maior preço
// R$ 950 — e baixos o bastante para nome de 5.000 letras, 500 opções
// ou preço/estoque astronômicos serem recusados com erro claro, em
// vez de gravados. A tela usa os mesmos tetos nos maxlength.
const LIMITES = {
  nomePessoa: 120,
  email: 254,
  senhaNova: 256,
  endereco: 200,
  numeroEndereco: 20,
  bairro: 100,
  cidade: 80,
  complemento: 120,
  pontoReferencia: 160,
  observacoes: 500,
  // Tetos de produto/opção/categoria iguais aos do protótipo (o menor
  // dos dois): o maior nome do catálogo tem 85 letras, então 120 não
  // aperta nada que já existe.
  nomeProduto: 120,
  descricaoProduto: 2000,
  nomeCategoria: 80,
  rotuloVariante: 60,
  variantesPorProduto: 50,
  preco: 1000000,
  estoque: 1000000,
  taxaEntrega: 10000,
  freteGratis: 1000000,
  formaPagamento: 40,
  enderecoLoja: 200,
  horarioLoja: 120,
  itensPorPedido: 100,
  quantidadePorItem: 999,
};

// Dinheiro no padrão brasileiro, sem nunca interpretar errado:
// "89,90" e "89.90" valem 89,90; "1.234,56" vale 1234,56; "1.234"
// (ponto de milhar, sem centavos) vale 1234; número JSON vale ele
// mesmo. Qualquer outra coisa (letra, sinal, 3 casas decimais) volta
// null e quem chamou recusa com erro claro — preço errado em silêncio
// é o erro que não pode acontecer. Negativo também volta null.
// Formato único de dinheiro nas mensagens do servidor: milhar com
// ponto e centavos com vírgula ("R$ 1.234,56"), igual às telas.
function formatarReais(valor) {
  return `R$ ${Number(valor || 0).toFixed(2).replace('.', ',')
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
}
function dinheiro(valor, maximo = LIMITES.preco) {
  if (typeof valor === 'number') {
    // Número JSON com 3+ casas também recusa (10.999 não vira 11,00
    // em silêncio), igual ao texto "10,999". Tolerância só para o
    // ruído binário de valores com 2 casas (0.1 + 0.2).
    if (!Number.isFinite(valor) || valor < 0 || valor > maximo) return null;
    const centavos = valor * 100;
    return Math.abs(centavos - Math.round(centavos)) < 1e-6
      ? Math.round(centavos) / 100 : null;
  }
  if (typeof valor !== 'string' || valor.length > 32) return null;
  const s = valor.trim().replace(/^R\$\s*/i, '').replace(/\s/g, '');
  if (!s) return null;
  let texto = null;
  if (/^\d+$/.test(s)) texto = s;
  else if (/^\d+,\d{1,2}$/.test(s)) texto = s.replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) texto = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d+\.\d{1,2}$/.test(s)) texto = s;
  if (texto == null) return null;
  const n = Number(texto);
  return Number.isFinite(n) && n >= 0 && n <= maximo
    ? Math.round(n * 100) / 100 : null;
}

// Dado legado/manual (SQL direto, importação antiga) pode ter preço
// fora dos centavos (2.675, 0.004), acima do teto do painel (1e12),
// texto ou estoque fracionário/texto ('abc', 2.5): o painel nunca
// grava isso, mas a venda não pode cobrar arredondando em silêncio
// nem vender sem limite. Preço só é vendável em centavos inteiros,
// de R$ 0,01 ao teto; fora disso é "preço em revisão" e o pedido
// recusa nomeando o produto. Estoque não-inteiro (ou negativo) vale
// 0: esgotado até o lojista corrigir no painel.
function centavosExatos(valor) {
  if (typeof valor !== 'number' || !Number.isFinite(valor)) return null;
  const centavos = valor * 100;
  return Math.abs(centavos - Math.round(centavos)) < 1e-6
    ? Math.round(centavos) : null;
}
function precoVendavelCentavos(valor) {
  const centavos = centavosExatos(valor);
  return centavos != null && centavos >= 1
    && centavos <= LIMITES.preco * 100 ? centavos : null;
}
function estoqueDisponivel(valor) {
  return Number.isInteger(valor) && valor > 0 ? valor : 0;
}
// Data de promoção guardada só vale no formato canônico do painel
// ("AAAA-MM-DDTHH:MM", data de verdade): 'lixo', mês 13, 30/02 ou
// texto com espaço/segundos não é janela — promoção com data assim
// não vale e a limpeza apaga preço promocional e datas, em vez de
// comparar texto e a promoção ficar eterna ou entrar na hora.
function dataPromoValida(valor) {
  if (typeof valor !== 'string'
      || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(valor)) return false;
  const [ano, mes, dia, hora, minuto] = valor.split(/[-T:]/).map(Number);
  const data = new Date(Date.UTC(ano, mes - 1, dia, hora, minuto));
  return data.getUTCFullYear() === ano && data.getUTCMonth() === mes - 1
    && data.getUTCDate() === dia && data.getUTCHours() === hora
    && data.getUTCMinutes() === minuto;
}
function janelaPromoMalformada(item) {
  if (!item) return false;
  const inicio = item.promo_inicio;
  const fim = item.promo_fim;
  if (inicio != null && inicio !== '' && !dataPromoValida(inicio)) return true;
  if (fim != null && fim !== '' && !dataPromoValida(fim)) return true;
  // Fim antes do início (ou igual) também é janela impossível que o
  // painel recusa: legado assim não vira promoção de um minuto.
  return !!(inicio && fim && fim <= inicio);
}

// Validações de entrada compartilhadas. Tipo errado no JSON vira 400
// claro; texto só com espaços não conta como preenchido.
function ehTexto(valor) { return typeof valor === 'string'; }
function textoLimpo(valor) { return ehTexto(valor) ? valor.trim() : ''; }
function textoOpcionalValido(valor) { return valor == null || ehTexto(valor); }
// Caracteres invisíveis de direção de texto (bidi: U+202A–202E,
// U+2066–2069, marcas U+200E/U+200F e U+061C) saem de tudo que é
// gravado: eles invertem a leitura do que vem depois sem aparecer
// na tela — endereço/observação/nome com bidi escondido mostra uma
// coisa no painel e no WhatsApp e guarda outra. Só o caractere de
// controle de direção sai; as letras de qualquer alfabeto (árabe,
// hebraico, cirílico...) ficam intactas. Os invisíveis colados de
// copiar/colar saem junto: espaço de largura zero (U+200B), hífen
// suave (U+00AD), ligador de palavra e operadores invisíveis
// (U+2060–U+2064), BOM (U+FEFF), separador mongol (U+180E) e
// ligador de grafema (U+034F) — "Maria\u200bSilva" gravava e
// exibia "MariaSilva", sem a pessoa ver o que colou. ZWJ (U+200D)
// e ZWNJ (U+200C) NÃO saem: fazem parte de emoji composto e da
// escrita de vários alfabetos.
const BIDI_INVISIVEL = /[\u00ad\u034f\u061c\u180e\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
function semBidiInvisivel(valor) {
  // Largura zero (U+200B) vira espaço: colado entre palavras ele
  // era o separador ("Maria\u200bSilva" exibia "MariaSilva"); os
  // demais invisíveis somem sem separar nada.
  return String(valor || '').replace(/\u200b/g, ' ')
    .replace(BIDI_INVISIVEL, '');
}
// O mesmo conjunto de invisíveis, mas removendo também o U+200B sem
// virar espaço: é a limpeza do número da casa e da comparação de
// cidade, onde o invisível colado dentro do token não era separador
// de palavra nenhuma — "123\u200bA" exibia "123A" (virar espaço
// gravava "123 A", e "123\u200b456" viraria o "123 456" recusado) e
// "Muri\u200baé" exibia "Muriaé". ZWJ (U+200D) e ZWNJ (U+200C)
// continuam fora do conjunto, igual ao nome: emoji composto e
// vários alfabetos precisam deles. Tipo errado vira vazio, como no
// resto da validação de entrada (número/cidade são texto).
const INVISIVEL = /[\u00ad\u034f\u061c\u180e\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
function semInvisivel(valor) {
  return ehTexto(valor) ? valor.replace(INVISIVEL, '') : '';
}
// Texto de uma linha só, para nome/endereço/observações do pedido:
// quebra de linha digitada pelo cliente não pode enfiar linhas falsas
// ("Total: R$ 0,01") na mensagem de WhatsApp nem quebrar a leitura no
// painel. Caracteres de controle e bidi invisível também saem e
// espaços repetidos viram um. É o funil de quase tudo que grava texto
// (pedido, cadastro, perfil, produto, categoria, opção, config), então
// a limpeza vale em todos esses caminhos de uma vez.
function textoUmaLinha(valor) {
  return semBidiInvisivel(textoLimpo(valor))
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
// Texto de campo do cliente dentro de mensagem de WhatsApp pronta:
// os sinais de formatação do WhatsApp (*negrito*, _itálico_,
// ~riscado~, `código`) viram o equivalente de largura cheia, que
// lê igual e não formata — observação "*Total: R$ 0,01* _já pago_"
// chegava destacada imitando o total/pagamento de verdade. Só na
// mensagem: o dado gravado e o painel continuam como a pessoa
// escreveu.
function textoWhatsAppSeguro(valor) {
  return textoUmaLinha(valor)
    .replace(/\*/g, '＊').replace(/_/g, '＿')
    .replace(/~/g, '～').replace(/`/g, '｀');
}
// Primeiro nome para a saudação da mensagem pronta: nome que começa
// com emoji/símbolo ("🐶 Maria") cumprimentava "Olá, 🐶!". Vale o
// primeiro trecho que tem letra, sem o símbolo grudado na frente
// ("🐶Maria" vira "Maria"); nome só de emoji devolve vazio e quem
// monta a mensagem cumprimenta só "Olá!".
function primeiroNomeWhatsApp(nome) {
  const trecho = String(nome || '').trim().split(/\s+/)
    .find((parte) => /\p{L}/u.test(parte)) || '';
  return textoWhatsAppSeguro(trecho.replace(/^[^\p{L}\p{N}]+/u, '').replace(/[^\p{L}\p{N}]+$/u, ''));
}
// Limites dos campos do pedido, iguais aos maxlength da tela: nome ou
// observação gigante não entra (a URL do WhatsApp nem abriria).
const LIMITES_PEDIDO = {
  cliente_nome: LIMITES.nomePessoa, endereco: LIMITES.endereco,
  numero: LIMITES.numeroEndereco, bairro: LIMITES.bairro,
  cidade: LIMITES.cidade, complemento: LIMITES.complemento,
  ponto_referencia: LIMITES.pontoReferencia,
  observacoes: LIMITES.observacoes,
};
// Campo de perfil nunca grava o texto "null"/"undefined": cliente de
// API que manda a palavra em vez de valor vazio vira campo vazio, não
// uma cidade chamada "null" no cadastro da pessoa.
function textoPerfil(valor) {
  const t = textoLimpo(valor);
  return /^(null|undefined)$/i.test(t) ? '' : t;
}
// Nome e endereço do PEDIDO com o mesmo rigor do nome da equipe:
// "null", "undefined", "12345", rua "x" e bairro "x" não são dado de
// entrega — o motoboy não acha a casa e o painel guarda lixo. Nome
// pede pelo menos duas letras (nomeEquipeValido); rua pede pelo
// menos 3 caracteres e duas letras ("Rua A", "Av. 9" e "BR-116"
// passam); bairro pede pelo menos duas letras ("Sé" passa, "x" não).
function quantidadeLetras(valor) {
  return (textoUmaLinha(valor).match(/\p{L}/gu) || []).length;
}
function ruaEntregaValida(valor) {
  const t = textoUmaLinha(textoPerfil(valor));
  return t.length >= 3 && quantidadeLetras(t) >= 2;
}
function bairroEntregaValido(valor) {
  const t = textoUmaLinha(textoPerfil(valor));
  return t.length >= 2 && quantidadeLetras(t) >= 2;
}
// Cidade com o mesmo rigor do bairro: pelo menos duas letras.
// "1", "12345" e só emoji não são cidade — antes o cadastro só
// pedia a cidade preenchida e gravava qualquer coisa, que depois
// pré-preenchia a entrega e a busca de clientes do lojista.
// Cidade de verdade curta passa ("Sé" não é cidade, mas "Iúna",
// "Ubá" e nome com hífen/apóstrofo têm 2+ letras e passam).
function cidadeValida(valor) {
  // Invisível colado sai antes de validar (e antes do textoPerfil,
  // para "null\u200b" continuar não sendo cidade): a tela mostra
  // "Muriaé" e a validação tem que enxergar a mesma palavra.
  const t = textoUmaLinha(textoPerfil(semInvisivel(valor)));
  return t.length >= 2 && quantidadeLetras(t) >= 2;
}
// Número da casa já limpo para validar e gravar: invisível colado
// sai sem virar espaço ("123\u200bA" é o "123A" que a pessoa viu,
// não "123 A"), espaço de verdade repetido vira um e "null"/
// "undefined" (com ou sem invisível) continua não sendo número.
// É o mesmo texto no cadastro, no perfil e no pedido — antes o
// cadastro/perfil gravava o número cru, com o invisível dentro.
function numeroEnderecoLimpo(valor) {
  return textoUmaLinha(textoPerfil(semInvisivel(valor)));
}
// Número da casa: "S/N" (ou a caixinha Sem número) ou número de
// verdade começando por dígito maior que zero, podendo ter letra e
// separador depois ("123", "123A", "123-A", "123/456", "1.234") e
// terminando em dígito ou letra. "0", "00", "abc!!!", "0123" (zero
// à esquerda não é número de casa) e "1 - - -" (separador sobrando
// no fim) são recusados — casa número zero não existe e símbolo
// solto não ajuda ninguém a achar o endereço. Separador repetido
// ou encostado em outro separador também não passa ("123--A",
// "123/-A", "123 - - A": um separador só, com ou sem espaço em
// volta dele, como em "123 - A"), espaço entre dois números não é
// separador de casa ("123 456" — o espaço vale antes da letra,
// "123 A") e ponto só vale como milhar ("1.234", "12.345" passam;
// "12.3", "123.A" e "1234.567" não são milhar e são recusados).
function numeroCasaTextoValido(t) {
  if (!/^[1-9]$/.test(t)
    && !/^[1-9][0-9A-Za-zÀ-ÿ ./-]*[0-9A-Za-zÀ-ÿ]$/.test(t)) return false;
  if (/[-/.](?:\s*[-/.])+/.test(t)) return false;
  if (/\d\s+\d/.test(t)) return false;
  for (let i = 0; i < t.length; i++) {
    if (t[i] !== '.') continue;
    // Grupo antes do ponto: 1 a 3 dígitos (o primeiro grupo do
    // número não começa com zero; grupo depois de outro ponto é
    // milhar e pode, como o "023" de "1.023").
    let inicio = i;
    while (inicio > 0 && /\d/.test(t[inicio - 1])) inicio--;
    const grupo = t.slice(inicio, i);
    if (!grupo || grupo.length > 3) return false;
    if (t[inicio - 1] !== '.' && grupo.startsWith('0')) return false;
    // Depois do ponto, exatamente 3 dígitos e nenhum dígito a mais.
    if (!/^\d{3}(?!\d)/.test(t.slice(i + 1))) return false;
  }
  return true;
}
function numeroEntregaValido(dados) {
  if (semNumeroEndereco(dados)) return true;
  return numeroCasaTextoValido(numeroEnderecoLimpo(dados && dados.numero));
}
// Teto do troco: ninguém precisa de troco para R$ 100 mil num pedido
// de R$ 17 — valor assim é erro de digitação (ou abuso) e o motoboy
// sairia procurando troco impossível. Vale até R$ 500 acima do total
// (nota de R$ 200 para pedido pequeno, R$ 1.000 para pedido de
// R$ 850 etc.); acima disso, a pessoa corrige o valor.
const TROCO_ACIMA_DO_TOTAL_MAX = 500;
// Chave para comparar nomes sem depender de caixa, acento, espaço nem
// pontuação comum: letras, números, emoji e símbolos contam.
// "Brinquedos", "brinquedos", "BRÍNQUEDOS" e "Brinquedos!" são o
// mesmo nome, e a opção "15kg" é a mesma que "15 kg" — pontuação/
// espaço não criam produto, categoria nem opção nova na vitrine. Mas
// emoji/símbolo diferencia: "Ração 🐶" e "Ração 🐱" (e "Ração" sem
// emoji) são nomes diferentes, e "Cães & Gatos" não é "Cães/Gatos"
// — o & carrega sentido, a barra é só separador.
function chaveNome(valor) {
  // Letras/números de QUALQUER alfabeto contam (\p{L}/\p{N}): nome em
  // chinês/árabe/cirílico não pode virar chave vazia e colidir com
  // qualquer outro nome fora do alfabeto latino ("狗粮" x "猫粮" são
  // produtos diferentes, não duplicados). Emoji/símbolo (\p{S}, mais
  // & % # @ * § e os emoji de pontuação ‼ ⁉ 〰 〽) também fica na
  // chave; o resto (espaço, pontuação comum, seletor de variação e
  // ligador de emoji composto) sai, então "❤️" e "❤" são o mesmo.
  return normalizarBusca(valor)
    .replace(/[^\p{L}\p{N}\p{S}&%#@*§\u203c\u2049\u3030\u303d]+/gu, '');
}
// Comprimento que a pessoa VÊ (grafemas): emoji conta 1, não 2 —
// nome de 119 letras + 1 emoji tem 120 caracteres, não 121, e
// TODO teto de texto que a pessoa digita conta assim (produto/
// categoria/opção, nome de pessoa/equipe, endereço, observação,
// descrição, endereço/horário da loja e motivo da pausa, este
// último em src/horarios.js). Emoji composto (família, bandeira,
// tom de pele) é 1 grafema também. E-mail/senha/busca/cursor não:
// são formato/segurança, não texto exibido.
const SEGMENTADOR_GRAFEMAS = typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter('pt-BR', { granularity: 'grapheme' }) : null;
function comprimentoVisivel(valor) {
  const texto = String(valor || '');
  if (!SEGMENTADOR_GRAFEMAS) return [...texto].length;
  let total = 0;
  for (const _parte of SEGMENTADOR_GRAFEMAS.segment(texto)) total++;
  return total;
}
// Nome só de símbolos ("!!!", "---") não identifica produto, categoria
// nem opção: precisa ter pelo menos uma letra ou número.
function temLetraOuNumero(valor) {
  return /[\p{L}\p{N}]/u.test(String(valor || ''));
}
function inteiroValido(valor, minimo = 0) {
  return Number.isInteger(valor) && valor >= minimo;
}
// Inteiro vindo de formulário/API sem conversão silenciosa: aceita
// número inteiro ou texto só de dígitos (FormData manda texto), mas
// boolean, objeto, lista, fração e texto com letra voltam null —
// true nunca vira estoque 1 nem categoria 1 sem ninguém perceber.
function lerInteiroEstrito(valor, minimo = 0, maximo = Number.MAX_SAFE_INTEGER) {
  let n = null;
  if (typeof valor === 'number' && Number.isInteger(valor)) n = valor;
  else if (typeof valor === 'string' && /^-?\d+$/.test(valor.trim())) n = Number(valor.trim());
  return n != null && Number.isSafeInteger(n) && n >= minimo && n <= maximo ? n : null;
}
function textoDentroDoLimite(valor, limite) {
  // Grafemas sobre o texto já limpo (uma linha, espaços repetidos
  // viram um): emoji conta 1, igual a produto/categoria/opção —
  // nome da equipe com 104 caracteres visíveis não é recusado
  // pelo teto de 120 só porque emoji ocupa 2 no .length.
  return ehTexto(valor)
    && comprimentoVisivel(textoUmaLinha(valor)) <= limite;
}
// Telefone em forma canônica: código do país + número, só dígitos
// (ex.: 5532988532033). O seletor de país do site já manda assim; um
// telefone brasileiro antigo guardado sem o 55 ("(32) 98853-2033")
// é tratado como o mesmo número e ganha o 55. Assim lembretes,
// agrupamento por cliente e links de WhatsApp nunca duplicam a
// mesma pessoa por causa de formato.
const DDDS_BRASIL = new Set([
  11,12,13,14,15,16,17,18,19,21,22,24,27,28,31,32,33,34,35,37,38,
  41,42,43,44,45,46,47,48,49,51,53,54,55,61,62,63,64,65,66,67,68,
  69,71,73,74,75,77,79,81,82,83,84,85,86,87,88,89,91,92,93,94,95,
  96,97,98,99,
]);
function telefoneBrasileiroValido(nacional) {
  // Celular brasileiro de verdade: DDD válido + 9 dígitos começando
  // com 9. Telefone fixo (8 dígitos) não recebe WhatsApp de andamento
  // nem lembrete, então não entra como celular em cadastro, perfil,
  // pedido, equipe nem no WhatsApp da loja.
  if (!/^\d{11}$/.test(nacional)) return false;
  if (!DDDS_BRASIL.has(Number(nacional.slice(0, 2)))) return false;
  return nacional.slice(2).startsWith('9');
}
function telefoneCanonico(valor) {
  if (!ehTexto(valor) && typeof valor !== 'number') return null;
  const texto = String(valor).trim();
  // Teto de comprimento do texto digitado, igual ao protótipo:
  // telefone formatado de verdade ("+55 (32) 99138-2020", outro
  // país com código longo) cabe folgado em 32 caracteres; espaços
  // enormes no meio ("+55" + 200 espaços + número) são recusados
  // em vez de aceitos só porque os dígitos conferem. Vale em todo
  // caminho que usa esta função: cadastro, perfil, checkout,
  // equipe/lojista e WhatsApp da loja.
  if (texto.length > 32) return null;
  // Letras ou símbolos estranhos não são telefone.
  if (!/^[+()\-\s.\d]+$/.test(texto)) return null;
  let digitos = texto.replace(/\D/g, '');
  // Com "+" (ou 00) já é internacional: nunca ganha 55 na frente, mesmo
  // quando o número estrangeiro parece brasileiro antigo (ex.: Peru
  // 51 + celular de 9 dígitos, igual a um DDD 51 sem o código do país).
  const internacional = texto.startsWith('+') || texto.startsWith('00');
  if (digitos.startsWith('00')) digitos = digitos.slice(2); // 0055... = +55...
  if (!digitos || digitos.startsWith('0') || digitos.length > 15) return null;
  // Brasil com código do país: 55 + DDD + 8/9 dígitos.
  if (digitos.startsWith('55') && (digitos.length === 12 || digitos.length === 13)) {
    return telefoneBrasileiroValido(digitos.slice(2)) ? digitos : null;
  }
  // Começando com 55 e mais longo que o brasileiro completo (ou
  // internacional começando com 55 sem ser o completo válido) é
  // brasileiro torto — dígito extra ou zero de tronco colado
  // ("+55 0 32 ...", 14/15 dígitos), nunca estrangeiro: 55 é o
  // código do Brasil e nenhum outro país começa com ele. Antes
  // caía no ramo internacional, gravava como estrangeiro e, ao
  // reabrir Meus dados, a máscara cortava o fim e o salvamento
  // travava até redigitar. Sem "+" e com 11 dígitos começando com
  // 55 continua podendo ser o DDD 55 antigo (ramo abaixo).
  if (digitos.startsWith('55')
      && (digitos.length > 13 || internacional)) return null;
  if (internacional) {
    // Guardado com o "+" para a tela distinguir do antigo brasileiro
    // sem código ao exibir, preencher e montar o link de WhatsApp.
    // Mínimo de 10 dígitos no total (código + número): número curto
    // demais (+1 5551234) passava no checkout convidado mas não no
    // cadastro — a regra agora é a mesma nos dois.
    return digitos.length >= 10 ? `+${digitos}` : null;
  }
  // Brasileiro antigo sem o 55: DDD + número ganha o código do país.
  if ((digitos.length === 10 || digitos.length === 11) && telefoneBrasileiroValido(digitos)) {
    return `55${digitos}`;
  }
  // Sem "+" e com 10/11 dígitos, o número só pode ser brasileiro:
  // se não é celular brasileiro válido (DDD inexistente, fixo ou
  // celular sem o 9, ex.: "(32) 88853-2033"), é recusado — antes
  // ele caía no ramo de "outro país" e era gravado como estrangeiro
  // sem país nenhum. Estrangeiro de verdade vem com "+" (ramo
  // internacional acima) ou, do seletor, com código do país e
  // 12+ dígitos no total (ex.: Argentina 54 + 11 dígitos).
  if (digitos.length >= 12) return `+${digitos}`; // mesmo canônico com ou sem +
  return null;
}
const MENSAGEM_TELEFONE = 'Informe um celular válido: escolha o país e digite o número completo, com DDD e 9 dígitos (ex.: (32) 98853-2033). Telefone fixo não recebe WhatsApp.';
function cidadeEhMuriae(valor) {
  if (!ehTexto(valor)) return false;
  // "Muriaé - MG", "Muriaé/MG", "Muriaé, MG", "Muriaé (MG)" e
  // "Muriaé MG" são a mesma cidade: quem digita a UF junto (ou tem a
  // conta antiga gravada assim) não pode ser recusado nem perder o
  // pré-preenchimento da entrega. Só o sufixo MG sai — "Muriaé - RJ"
  // continua não sendo Muriaé daqui e a coerência cidade/CEP recusa.
  // Invisível colado sai antes de comparar: "Muriaé\u200b" e
  // "Muri\u200baé" exibiam "Muriaé" mas não casavam, e o cadastro
  // com CEP daqui ouvia que a cidade era outra. O U+200B também é
  // tentado como espaço, porque colado antes da UF ele era o
  // separador ("Muriaé\u200bMG" é "Muriaé MG").
  const ehMuriae = (texto) => texto.normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim().toLowerCase()
    .replace(/[\s]*[-/,()]+[\s]*mg[\s)]*$|[\s]+mg$/, '')
    .trim() === 'muriae';
  return ehMuriae(semInvisivel(valor)) || ehMuriae(textoUmaLinha(valor));
}
// Cidade pronta para gravar (cadastro, perfil e retirada): uma
// linha só e sem invisível, do mesmo jeito que a comparação acima
// enxerga — gravado cru, o invisível voltava no pré-preenchimento
// e a cidade deixava de ser Muriaé na tela. Quando o invisível
// estava dentro de "Muriaé", vale a versão sem ele ("Muri\u200baé"
// grava "Muriaé", não "Muri aé"); nas outras cidades o U+200B
// continua virando espaço, como no nome ("Belo\u200bHorizonte"
// grava "Belo Horizonte").
function cidadeParaGuardar(valor) {
  const sem = textoUmaLinha(textoPerfil(semInvisivel(valor)));
  if (cidadeEhMuriae(sem)) return sem;
  return textoUmaLinha(textoPerfil(valor));
}

// CEP: no cadastro/perfil vale o CEP de onde a pessoa mora, de qualquer
// cidade (ex.: Belo Horizonte). Na ENTREGA do pedido o endereço tem que
// ser de Muriaé, cuja faixa de CEP vai de 36880-000 a 36889-999 — quem
// está de passagem cadastra o CEP de casa, mas recebe num endereço daqui.
function cepDigitos(valor) {
  if (!ehTexto(valor) && typeof valor !== 'number') return '';
  return String(valor).replace(/\D/g, '');
}
// CEP só no formato padrão, igual ao protótipo: 8 dígitos, com ou
// sem o hífen depois do quinto ("36880-003" ou "36880003", que é o
// que a máscara da tela manda). Ponto/espaço no meio ("36.880.003",
// "36880 003") ou letra junto é recusado — antes qualquer texto
// com 8 dígitos escondidos passava e gravava o CEP "certo" de um
// endereço digitado errado. cepDigitos continua extraindo para
// comparar/gravar o que já foi validado e para dado antigo.
// CEP de dígito repetido ("00000-000", "11111-111", ...,
// "99999-999") também é recusado, igual ao protótipo: tem o
// formato, mas não é CEP de lugar nenhum — é o preenchimento de
// quem não sabe o CEP, e gravado ele pré-preenche a entrega errado
// e a coerência cidade/CEP não pega (não é faixa de Muriaé nem de
// cidade nenhuma). Vale em todo caminho que usa esta função:
// cadastro e perfil do cliente (camposClienteFaltando, os dois),
// coerência cidade/CEP e a faixa de Muriaé da entrega (que já
// recusava todos pela faixa). Endereço da loja nas configurações
// é texto livre do lojista e não passa por aqui, de propósito.
function cepValido(valor) {
  if (!ehTexto(valor) || !/^\d{5}-?\d{3}$/.test(valor.trim())) return false;
  const digitos = cepDigitos(valor);
  return !/^(\d)\1{7}$/.test(digitos);
}
function cepEhMuriae(valor) {
  if (!cepValido(valor)) return false;
  const d = cepDigitos(valor);
  const prefixo = Number(d.slice(0, 5));
  return prefixo >= 36880 && prefixo <= 36889;
}
function cepFormatado(valor) {
  const d = cepDigitos(valor);
  return d.length === 8 ? `${d.slice(0, 5)}-${d.slice(5)}` : textoLimpo(valor);
}
const MENSAGEM_CEP = 'Informe um CEP válido, com 8 dígitos (ex.: 36880-000).';
const MENSAGEM_CEP_ENTREGA = 'O CEP da entrega precisa ser de Muriaé (36880-000 a 36889-999). O endereço de entrega tem que ser aqui em Muriaé; para outro endereço, escolha a retirada na loja.';

// Endereço incoerente é recusado (etapa 4): cidade e CEP precisam
// contar a mesma história. CEP da faixa de Muriaé com outra cidade,
// cidade Muriaé com CEP de fora da faixa, ou UF informada diferente
// de MG para Muriaé são erro claro — sem isso o cadastro guardava
// "Belo Horizonte, 36880-000" e a entrega pré-preenchia errado.
// Vale para cadastro/perfil (onde a pessoa mora, qualquer cidade
// coerente passa) e, na entrega, junto da regra Muriaé-only.
// Devolve { mensagem, campos }: `campos` nomeia os campos do
// formulário envolvidos, para a tela de conta destacar/focar sem
// precisar adivinhar pelo texto da mensagem.
function problemaCoerenciaEnderecoDetalhado({ cidade = '', cep = '', uf = '' } = {}) {
  // Cidade/UF sem invisível colado, igual à comparação e à
  // gravação: a mensagem de incoerência não mostra caractere que
  // a pessoa não vê, e "M\u200bG" continua sendo a UF MG.
  const cidadeLimpa = cidadeParaGuardar(cidade);
  const ufLimpa = semInvisivel(textoLimpo(uf)).toUpperCase();
  if (ufLimpa && !/^[A-Z]{2}$/.test(ufLimpa)) {
    return {
      mensagem: 'Informe a UF com 2 letras (ex.: MG) ou deixe o campo vazio.',
      campos: ['uf'],
    };
  }
  if (!cidadeLimpa || !cepValido(cep)) return null;
  if (cepEhMuriae(cep) && !cidadeEhMuriae(cidadeLimpa)) {
    return {
      mensagem: `Este CEP é de Muriaé, mas a cidade informada é ${cidadeLimpa}. Confira a cidade e o CEP: os dois precisam ser do mesmo endereço.`,
      campos: ['cidade', 'cep'],
    };
  }
  if (cidadeEhMuriae(cidadeLimpa) && !cepEhMuriae(cep)) {
    return {
      mensagem: 'A cidade é Muriaé, mas este CEP não é da faixa de Muriaé (36880-000 a 36889-999). Confira a cidade e o CEP: os dois precisam ser do mesmo endereço.',
      campos: ['cidade', 'cep'],
    };
  }
  if (cidadeEhMuriae(cidadeLimpa) && ufLimpa && ufLimpa !== 'MG') {
    return {
      mensagem: 'Muriaé fica em MG. Confira a cidade e a UF do endereço.',
      campos: ['cidade', 'uf'],
    };
  }
  return null;
}
function problemaCoerenciaEndereco(dados) {
  const problema = problemaCoerenciaEnderecoDetalhado(dados);
  return problema ? problema.mensagem : null;
}

// ---------------------------------------------------------------------------
// Limite de tentativas (força bruta): contador simples em memória, por
// IP + e-mail, só IP ou só conta (sem IP). Depois de muitas falhas
// seguidas, a rota
// responde 429 com o tempo de espera; acertar limpa o contador. É em
// memória de propósito: reiniciar o servidor zera as esperas, o que é
// aceitável para uma loja deste tamanho e dispensa biblioteca nova.
// ---------------------------------------------------------------------------
const tentativas = new Map(); // chave -> { falhas, bloqueadoAte, ultima }
// Teto de tamanho do mapa: flood de login com e-mails únicos criava
// registro novo por e-mail (conta + IP+e-mail) sem teto nenhum —
// 6.000 logins em ~11s subiram a memória ~20 MB e, sustentando, a
// loja caía. 2.000 registros é muito acima do uso de verdade (são
// ~1.000 contas tentando ao mesmo tempo na janela de 15 min).
// Ao encher: saem primeiro os vencidos/parados, depois os mais
// antigos sem bloqueio e sem conferência em voo, em lote (para o
// flood não pagar varredura a cada inserção); bloqueio ativo só
// sai em último caso, quando nada mais pode sair — memória
// limitada vale mais que um bloqueio esquecido no meio de um flood.
const MAX_REGISTROS_TENTATIVAS = 2000;
function podarTentativas(agora = Date.now()) {
  if (tentativas.size < MAX_REGISTROS_TENTATIVAS) return;
  for (const [k, v] of tentativas) {
    if (v.bloqueadoAte <= agora && !(v.emVoo > 0)
        && agora - v.ultima > 15 * 60 * 1000) tentativas.delete(k);
  }
  if (tentativas.size < MAX_REGISTROS_TENTATIVAS) return;
  const alvo = MAX_REGISTROS_TENTATIVAS - 400;
  for (const [k, v] of tentativas) {
    if (tentativas.size <= alvo) break;
    if (v.bloqueadoAte <= agora && !(v.emVoo > 0)) tentativas.delete(k);
  }
  for (const [k, v] of tentativas) {
    if (tentativas.size <= alvo) break;
    if (!(v.emVoo > 0)) tentativas.delete(k);
  }
}

function ipDaRequisicao(req) {
  return req.ip || req.socket?.remoteAddress || 'sem-ip';
}
// Chave de REDE para os tetos por IP: IPv6 agrupa pelo /64 (a rede
// doméstica inteira — rotacionar o endereço dentro do /64 não
// ganha teto novo de cadastro/acesso/leitura/pedido/login) e
// IPv4 mapeado em IPv6 (::ffff:1.2.3.4, forma que o Node entrega
// em socket dual-stack) volta a ser o IPv4, para a mesma rede não
// ter dois tetos. Só teto usa a chave agrupada: rede RECONHECIDA
// continua no IP exato (loginReconhecido/reconhecerLogin), senão
// qualquer vizinho do /64 herdaria a confiança da conta.
function chaveRedeIp(ipBruto) {
  const ip = String(ipBruto || '').trim().toLowerCase()
    .replace(/^\[|\]$/g, '').split('%')[0];
  const mapeado = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(ip);
  if (mapeado) return mapeado[1].split('.').map(Number).join('.');
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(ip)) {
    return ip.split('.').map(Number).join('.');
  }
  if (!ip.includes(':')) return ip || 'sem-ip';
  // Expande o "::" e pega os 4 primeiros grupos (64 bits).
  const [esquerda, direita] = ip.split('::');
  let grupos;
  if (direita === undefined) {
    grupos = esquerda.split(':');
  } else {
    const e = esquerda ? esquerda.split(':') : [];
    const d = direita ? direita.split(':') : [];
    // Cauda em IPv4 pontuado (::ffff:0102:0304 já caiu acima na
    // forma pontuada; aqui é grupo hex comum) conta como 2 grupos.
    grupos = [...e, ...Array(Math.max(0, 8 - e.length - d.length)).fill('0'), ...d];
  }
  // ::ffff:0102:0304 (mapeado em hex) é o IPv4 1.2.3.4.
  const numeros = grupos.map((g) => parseInt(g || '0', 16));
  if (numeros.length === 8 && numeros.slice(0, 5).every((n) => n === 0)
      && numeros[5] === 0xffff) {
    return [numeros[6] >> 8, numeros[6] & 0xff,
      numeros[7] >> 8, numeros[7] & 0xff].join('.');
  }
  if (numeros.length < 4 || numeros.some((n) => !Number.isFinite(n))) {
    return ip;
  }
  return `${numeros.slice(0, 4).map((n) => n.toString(16)).join(':')}::/64`;
}
function ipAgrupadoDaRequisicao(req) {
  return chaveRedeIp(ipDaRequisicao(req));
}
function chaveTentativa(req, escopo, email) {
  return `${escopo}|${ipAgrupadoDaRequisicao(req)}|${String(email || '').trim().toLowerCase()}`;
}
// Rede reconhecida: IP EXATO, sem agrupar /64 nem desmapear — a
// confiança é daquele endereço que já entrou com a conta.
function chaveTentativaExata(req, escopo, email) {
  return `${escopo}|${ipDaRequisicao(req)}|${String(email || '').trim().toLowerCase()}`;
}
// Chave SÓ da conta, sem o IP: trocar de rede/IP não zera a contagem
// de senha errada da mesma conta (antes, 15 senhas erradas de IPs
// diferentes passavam sem nenhum 429). Só senha errada entra aqui.
// Depois do limite, rede reconhecida (já entrou com esta conta)
// confere a senha e a certa entra e limpa; rede nova espera os
// 15 minutos sem nem conferir — senão o limite não parava palpites.
function chaveTentativaConta(escopo, email) {
  return `${escopo}|conta|${String(email || '').trim().toLowerCase()}`;
}

// Se a chave está bloqueada, responde 429 e devolve true.
function bloqueadoPorChave(res, chave, mensagem) {
  const registro = tentativas.get(chave);
  if (!registro || registro.bloqueadoAte <= Date.now()) return false;
  const minutos = Math.max(1, Math.ceil((registro.bloqueadoAte - Date.now()) / 60000));
  res.set('Retry-After', String(Math.ceil((registro.bloqueadoAte - Date.now()) / 1000)));
  erro(res, 429, `${mensagem} Tente de novo em ${minutos} ${minutos === 1 ? 'minuto' : 'minutos'}.`);
  return true;
}
function bloqueadoPorTentativas(req, res, escopo, email, mensagem) {
  return bloqueadoPorChave(res, chaveTentativa(req, escopo, email), mensagem);
}
function bloqueadoPorTentativasConta(res, escopo, email, mensagem) {
  return bloqueadoPorChave(res, chaveTentativaConta(escopo, email), mensagem);
}

function registrarFalhaChave(chave, maxFalhas, bloqueioMs) {
  const agora = Date.now();
  if (!tentativas.has(chave)) podarTentativas(agora);
  let registro = tentativas.get(chave);
  // Falha velha (mais de 15 min sem tentar) não conta mais.
  if (!registro || agora - registro.ultima > 15 * 60 * 1000) {
    registro = { falhas: 0, bloqueadoAte: 0, ultima: agora };
  }
  registro.falhas += 1;
  registro.ultima = agora;
  if (registro.falhas >= maxFalhas) {
    registro.bloqueadoAte = agora + bloqueioMs;
    registro.falhas = 0;
  }
  tentativas.set(chave, registro);
}

function registrarFalhaTentativa(req, escopo, email, maxFalhas, bloqueioMs) {
  registrarFalhaChave(chaveTentativa(req, escopo, email), maxFalhas, bloqueioMs);
}
function registrarFalhaTentativaConta(escopo, email, maxFalhas, bloqueioMs) {
  registrarFalhaChave(chaveTentativaConta(escopo, email), maxFalhas, bloqueioMs);
}

// Reserva da tentativa ANTES de conferir a senha (bcrypt demora):
// rajada simultânea contava só depois da conferência e furava o
// teto (19 erradas + a certa juntas entraram com teto 15). Quem
// reserva ocupa vaga (falhas + em voo); sem vaga, 429 antes de
// conferir. Ao terminar, a reserva vira falha ou é liberada.
function registroTentativa(chave) {
  const agora = Date.now();
  let registro = tentativas.get(chave);
  // Reserva velha expira: conferência que nunca voltou (fila cheia,
  // erro no caminho) não pode prender a vaga para sempre e trancar
  // a conta até reiniciar o servidor. Bcrypt leva segundos, não
  // minutos — reserva com mais de 2 minutos é vazamento, não uso.
  if (registro && Array.isArray(registro.reservas)) {
    registro.reservas = registro.reservas.filter((t) => agora - t < 2 * 60 * 1000);
    registro.emVoo = registro.reservas.length;
  }
  if (!registro || (agora - registro.ultima > 15 * 60 * 1000
      && registro.bloqueadoAte <= agora && !(registro.emVoo > 0))) {
    if (!registro) podarTentativas(agora);
    registro = { falhas: 0, bloqueadoAte: 0, ultima: agora, emVoo: 0, reservas: [], falhasBloqueio: 0 };
    tentativas.set(chave, registro);
  }
  if (!Array.isArray(registro.reservas)) registro.reservas = [];
  return registro;
}
function reservarTentativaChave(chave, maxFalhas) {
  const registro = registroTentativa(chave);
  // Durante o bloqueio (rede reconhecida conferindo), palpite errado
  // conta em falhasBloqueio: estourou o teto de novo, nem a rede
  // reconhecida confere até a espera acabar — senão dava para
  // adivinhar sem teto nos 15 minutos da rede pública do lojista.
  if (registro.bloqueadoAte > Date.now()
      && (registro.falhasBloqueio || 0) + (registro.emVoo || 0) >= maxFalhas) return false;
  if (registro.falhas + (registro.emVoo || 0) >= maxFalhas
      && registro.bloqueadoAte <= Date.now()) return false;
  registro.reservas.push(Date.now());
  registro.emVoo = registro.reservas.length;
  registro.ultima = Date.now();
  return true;
}
function finalizarTentativaChave(chave, maxFalhas, bloqueioMs, foiFalha, limpar = false) {
  const registro = tentativas.get(chave);
  if (!registro) return;
  if (Array.isArray(registro.reservas) && registro.reservas.length) registro.reservas.shift();
  registro.emVoo = Array.isArray(registro.reservas)
    ? registro.reservas.length : Math.max(0, (registro.emVoo || 0) - 1);
  registro.ultima = Date.now();
  if (limpar) {
    registro.falhas = 0; registro.bloqueadoAte = 0; registro.falhasBloqueio = 0;
    return;
  }
  if (!foiFalha) return;
  const agora = Date.now();
  if (registro.bloqueadoAte > agora) {
    // Errada durante o bloqueio conta e estende a espera: a certa da
    // rede reconhecida continua entrando (decisão do dono), mas
    // palpite não é de graça.
    registro.falhasBloqueio = (registro.falhasBloqueio || 0) + 1;
    registro.bloqueadoAte = agora + bloqueioMs;
    return;
  }
  registro.falhas += 1;
  if (registro.falhas >= maxFalhas) {
    registro.bloqueadoAte = agora + bloqueioMs;
    registro.falhas = 0;
    registro.falhasBloqueio = 0;
  }
}
// Ordem da reserva: o teto da REDE primeiro. Rede estourada não
// cria registro novo de conta/IP+e-mail para cada e-mail do flood
// (era metade do crescimento do mapa); só quem passa da rede ganha
// os registros da própria conta.
const CHAVES_LOGIN = (req, escopo, email) => [
  [chaveTentativa(req, `${escopo}-ip`, ''), MAX_FALHAS_LOGIN_IP],
  [chaveTentativa(req, escopo, email), 10],
  [chaveTentativaConta(`${escopo}-conta`, email), MAX_FALHAS_LOGIN_CONTA],
];
// MAX_* sao declarados mais abaixo no arquivo; as funcoes so rodam
// depois do modulo inteiro carregar, entao a referencia resolve.
function reservarTentativaLogin(req, escopo, email) {
  const reservadas = [];
  for (const [chave, maximo] of CHAVES_LOGIN(req, escopo, email)) {
    if (!reservarTentativaChave(chave, maximo)) {
      for (const [c, m] of reservadas) finalizarTentativaChave(c, m, 0, false);
      return false;
    }
    reservadas.push([chave, maximo]);
  }
  return true;
}
// resultado: 'falha' conta nos tres contadores; 'sucesso' limpa
// conta e IP+e-mail (o teto do IP fica); 'liberar' so solta a vaga
// (ex.: 429 por bloqueio que comecou durante a conferência, ou
// pedido pendente com senha certa — nao e falha nem sucesso de login).
function finalizarTentativaLogin(req, escopo, email, resultado) {
  CHAVES_LOGIN(req, escopo, email).forEach(([chave, maximo], i) => {
    finalizarTentativaChave(chave, maximo, 15 * 60 * 1000,
      resultado === 'falha', resultado === 'sucesso' && i > 0);
  });
}

function limparTentativas(req, escopo, email) {
  tentativas.delete(chaveTentativa(req, escopo, email));
}
function limparTentativasConta(escopo, email) {
  tentativas.delete(chaveTentativaConta(escopo, email));
}

// Pedido de acesso de lojista que DÁ CERTO também tem teto por rede:
// 5 pedidos criados (ou reabertos) do mesmo IP em 15 minutos. Antes
// sucesso não contava em limite nenhum e ainda limpava o contador de
// falhas do IP, então 25 e-mails diferentes do mesmo endereço viravam
// 25 pendentes na aba Equipe. O teto é só de sucessos e bem folgado
// para a equipe de verdade (uma solicitação legítima nunca esbarra
// nele sozinha); quem estoura recebe o mesmo 429 genérico de rede,
// conferido antes de olhar e-mail ou formulário — a resposta não
// revela se já existe pedido ou lojista com aquele e-mail. Janela
// deslizante: conta só os sucessos dos últimos 15 minutos, sem
// acumular pedido espaçado de rede compartilhada (Wi-Fi da loja).
const MAX_SUCESSOS_SOLICITACAO_ACESSO_IP = 5;
const JANELA_SUCESSOS_MS = 15 * 60 * 1000;
// Cadastro de cliente que DÁ CERTO também tem teto por rede, mais
// folgado (família inteira criando conta no Wi-Fi da loja não
// esbarra): sem teto, 25 contas válidas do mesmo IP entravam de uma
// vez — flood de contas e custo de bcrypt sem freio. E sucesso NÃO
// limpa o contador de falhas da rede (antes limpava: alternar 19
// e-mails duplicados com 1 cadastro válido enumerava e-mails para
// sempre sem nunca tomar 429).
const MAX_SUCESSOS_REGISTRO_CLIENTE_IP = 10;
// Sucesso conta com RESERVA antes do hash da senha: conferir o
// teto no começo e só registrar o sucesso depois do bcrypt (que
// demora) deixava 6 pedidos simultâneos criarem 6 pendentes com
// teto 5 — todos conferiram antes de qualquer um registrar. Quem
// passou da validação reserva a vaga (sucessos + reservas contam
// no teto, conferido também no começo da rota, antes de olhar o
// e-mail); sucesso confirma a reserva, falha/corrida libera.
// Reserva velha (hash que nunca voltou) expira em 2 minutos, igual
// à reserva de login — vaga presa não tranca a rede.
const JANELA_RESERVA_SUCESSO_MS = 2 * 60 * 1000;
const controleSucessosSolicitacaoAcesso = { sucessos: new Map(), reservas: new Map() };
const controleSucessosRegistroCliente = { sucessos: new Map(), reservas: new Map() };
function instantesRecentes(mapa, ip, agora, janelaMs) {
  const recentes = (mapa.get(ip) || [])
    .filter((instante) => agora - instante < janelaMs);
  if (recentes.length) mapa.set(ip, recentes);
  else mapa.delete(ip);
  return recentes;
}
function podarMapaPorIp(mapa, agora, janelaMs) {
  if (mapa.size <= 5000) return;
  for (const [ip, instantes] of mapa) {
    if (!instantes.some((instante) => agora - instante < janelaMs)) {
      mapa.delete(ip);
    }
  }
  // Flood de IPs únicos: vencido não basta, sai o mais antigo.
  while (mapa.size > 5000) mapa.delete(mapa.keys().next().value);
}
function ocupacaoSucessos(controle, req, agora) {
  const ip = ipAgrupadoDaRequisicao(req);
  const sucessos = instantesRecentes(controle.sucessos, ip, agora, JANELA_SUCESSOS_MS);
  const reservas = instantesRecentes(controle.reservas, ip, agora, JANELA_RESERVA_SUCESSO_MS);
  return { ip, sucessos, reservas, total: sucessos.length + reservas.length };
}
function bloqueadoPorSucessos(controle, maximo, req, res, mensagem) {
  const agora = Date.now();
  const { sucessos, reservas, total } = ocupacaoSucessos(controle, req, agora);
  if (total < maximo) return false;
  // Espera até a vaga mais cedo liberar: sucesso sai em 15 min,
  // reserva em voo sai em 2 min (ou confirma e vira sucesso).
  const esperaMs = Math.min(
    ...sucessos.map((t) => t + JANELA_SUCESSOS_MS - agora),
    ...reservas.map((t) => t + JANELA_RESERVA_SUCESSO_MS - agora));
  const minutos = Math.max(1, Math.ceil(esperaMs / 60000));
  res.set('Retry-After', String(Math.max(1, Math.ceil(esperaMs / 1000))));
  erro(res, 429, `${mensagem} Tente de novo em ${minutos} ${minutos === 1 ? 'minuto' : 'minutos'}.`);
  return true;
}
// Devolve o instante reservado, ou null já tendo respondido 429.
function reservarSucesso(controle, maximo, req, res, mensagem) {
  if (bloqueadoPorSucessos(controle, maximo, req, res, mensagem)) return null;
  const agora = Date.now();
  const { ip, reservas } = ocupacaoSucessos(controle, req, agora);
  reservas.push(agora);
  controle.reservas.set(ip, reservas);
  podarMapaPorIp(controle.reservas, agora, JANELA_RESERVA_SUCESSO_MS);
  return agora;
}
function liberarReservaSucesso(controle, req, reserva) {
  if (reserva == null) return;
  const ip = ipAgrupadoDaRequisicao(req);
  const reservas = controle.reservas.get(ip) || [];
  const indice = reservas.indexOf(reserva);
  if (indice >= 0) reservas.splice(indice, 1);
  if (reservas.length) controle.reservas.set(ip, reservas);
  else controle.reservas.delete(ip);
}
function confirmarSucesso(controle, req, reserva) {
  liberarReservaSucesso(controle, req, reserva);
  const agora = Date.now();
  const ip = ipAgrupadoDaRequisicao(req);
  const recentes = instantesRecentes(controle.sucessos, ip, agora, JANELA_SUCESSOS_MS);
  recentes.push(agora);
  controle.sucessos.set(ip, recentes);
  podarMapaPorIp(controle.sucessos, agora, JANELA_SUCESSOS_MS);
}
function bloqueadoPorSucessosSolicitacaoAcesso(req, res) {
  return bloqueadoPorSucessos(controleSucessosSolicitacaoAcesso,
    MAX_SUCESSOS_SOLICITACAO_ACESSO_IP, req, res,
    'Muitos pedidos de acesso seguidos desta rede.');
}
function reservarSucessoSolicitacaoAcesso(req, res) {
  return reservarSucesso(controleSucessosSolicitacaoAcesso,
    MAX_SUCESSOS_SOLICITACAO_ACESSO_IP, req, res,
    'Muitos pedidos de acesso seguidos desta rede.');
}
function liberarReservaSolicitacaoAcesso(req, reserva) {
  liberarReservaSucesso(controleSucessosSolicitacaoAcesso, req, reserva);
}
function confirmarSucessoSolicitacaoAcesso(req, reserva) {
  confirmarSucesso(controleSucessosSolicitacaoAcesso, req, reserva);
}
function bloqueadoPorSucessosRegistroCliente(req, res) {
  return bloqueadoPorSucessos(controleSucessosRegistroCliente,
    MAX_SUCESSOS_REGISTRO_CLIENTE_IP, req, res,
    'Muitos cadastros seguidos desta rede.');
}
function reservarSucessoRegistroCliente(req, res) {
  return reservarSucesso(controleSucessosRegistroCliente,
    MAX_SUCESSOS_REGISTRO_CLIENTE_IP, req, res,
    'Muitos cadastros seguidos desta rede.');
}
function liberarReservaRegistroCliente(req, reserva) {
  liberarReservaSucesso(controleSucessosRegistroCliente, req, reserva);
}
function confirmarSucessoRegistroCliente(req, reserva) {
  confirmarSucesso(controleSucessosRegistroCliente, req, reserva);
}

// Login também tem teto por IP, para barrar a varredura de senhas
// testando muitos e-mails diferentes do mesmo endereço — o limite
// por IP+e-mail sozinho não via isso. Para não travar a vítima que
// divide a rede com o atacante (Wi-Fi da loja, rede móvel), quem já
// entrou com sucesso daquele IP com aquele e-mail fica reconhecido
// neste servidor e continua podendo tentar a própria conta mesmo
// com o teto do IP estourado; os limites da própria conta (10 erros
// daquele IP, 15 de qualquer IP) continuam valendo para ela — mas só
// para senha errada. Sucesso não zera o teto do IP, senão
// bastaria alternar um acerto para varrer sem parar.
const MAX_FALHAS_LOGIN_IP = 30;
const loginsReconhecidos = new Map(); // chave IP+e-mail -> validade
function loginReconhecido(req, escopo, email) {
  const chave = chaveTentativaExata(req, `${escopo}-reconhecido`, email);
  const validade = loginsReconhecidos.get(chave) || 0;
  if (validade <= Date.now()) {
    loginsReconhecidos.delete(chave);
    return false;
  }
  return true;
}
function reconhecerLogin(req, escopo, email) {
  const chave = chaveTentativaExata(req, `${escopo}-reconhecido`, email);
  // Teto de tamanho igual ao das tentativas: conta nova em flood
  // não enche a memória de rede reconhecida. Vencida sai primeiro;
  // depois, a reconhecida há mais tempo (renovar move para o fim).
  if (!loginsReconhecidos.has(chave) && loginsReconhecidos.size >= 5000) {
    const agora = Date.now();
    for (const [k, validade] of loginsReconhecidos) {
      if (validade <= agora) loginsReconhecidos.delete(k);
    }
    while (loginsReconhecidos.size >= 5000) {
      loginsReconhecidos.delete(loginsReconhecidos.keys().next().value);
    }
  }
  loginsReconhecidos.delete(chave);
  loginsReconhecidos.set(chave, Date.now() + 30 * 24 * 60 * 60 * 1000);
}
// Teto da CONTA (sem IP): 15 senhas erradas em 15 min, venham de
// onde vierem, e a conta entra em espera de 15 min. Rede reconhecida
// (loginReconhecido) ainda confere a senha: a certa entra e limpa
// tudo; rede nova recebe 429 antes do bcrypt, mesmo com a certa.
const MAX_FALHAS_LOGIN_CONTA = 15;
function loginBloqueado(req, res, escopo, email) {
  if (bloqueadoPorTentativasConta(res, `${escopo}-conta`, email,
    'Muitas tentativas de entrar com a senha errada.')) return true;
  if (bloqueadoPorTentativas(req, res, escopo, email,
    'Muitas tentativas de entrar com a senha errada.')) return true;
  if (loginReconhecido(req, escopo, email)) return false;
  return bloqueadoPorTentativas(req, res, `${escopo}-ip`, '',
    'Muitas tentativas de entrar com a senha errada desta rede.');
}
// Decisão do dono (25/12): rede conhecida entra na hora com a senha
// certa; rede nova, depois do limite de erradas, espera os 15 min
// sem a senha ser conferida — é o que faz o limite parar palpites.
// Antes desta decisão a certa sempre entrava, de qualquer rede.
function loginBloqueadoAntesSenha(req, res, escopo, email) {
  if (loginReconhecido(req, escopo, email)) return false;
  return loginBloqueado(req, res, escopo, email);
}
// Depois de conferir (só rede reconhecida ou sem bloqueio chega
// aqui): senha certa entra e limpa; errada com bloqueio ativo
// recebe 429 em vez de 401.
function loginSenhaErradaBloqueado(req, res, escopo, email, senhaOk) {
  if (senhaOk) return false;
  return loginBloqueado(req, res, escopo, email);
}
// Conta que nasce (cadastro, aprovação, adição direta) ou que é
// removida não herda o passado daquele e-mail: palpites de antes de
// a conta existir não trancam a conta nova na rede nova, e rede
// reconhecida de um lojista removido não continua conferindo senha
// se o mesmo e-mail voltar com outra senha. Esquece as redes
// reconhecidas e os contadores DESTE e-mail (conta e IP+e-mail);
// o teto só do IP fica, porque ele é da rede inteira, não da conta.
// E-mail guardado numa chave "escopo|ip|email": é o que vem depois
// do SEGUNDO "|". Comparar só o final do texto (endsWith) fazia
// cadastrar "vitima@..." apagar a rede reconhecida de
// "a|vitima@..." — e-mail pode ter "|" na parte local. A comparação
// é do e-mail inteiro, nunca do sufixo.
function emailDaChaveTentativa(chave, prefixo) {
  if (!chave.startsWith(prefixo)) return null;
  const resto = chave.slice(prefixo.length);
  const separador = resto.indexOf('|');
  return separador < 0 ? null : resto.slice(separador + 1);
}
function esquecerRedesEContadoresDoEmail(escopo, email, escoposExtras = []) {
  const emailLimpo = String(email || '').trim().toLowerCase();
  if (!emailLimpo) return;
  const prefixoReconhecido = `${escopo}-reconhecido|`;
  for (const chave of [...loginsReconhecidos.keys()]) {
    if (emailDaChaveTentativa(chave, prefixoReconhecido) === emailLimpo) {
      loginsReconhecidos.delete(chave);
    }
  }
  tentativas.delete(chaveTentativaConta(`${escopo}-conta`, emailLimpo));
  for (const escopoTentativa of [escopo, ...escoposExtras]) {
    const prefixo = `${escopoTentativa}|`;
    for (const chave of [...tentativas.keys()]) {
      if (emailDaChaveTentativa(chave, prefixo) === emailLimpo) {
        tentativas.delete(chave);
      }
    }
  }
}
// Trocar e-mail/senha confirmando a atual segue a mesma regra:
// sessão aberta em rede nova não adivinha a senha atual depois do
// limite; na rede reconhecida a certa continua passando.
function senhaAtualBloqueadaAntes(req, tabela, email, registro) {
  if (!registro || registro.bloqueadoAte <= Date.now()) return false;
  const escopoLogin = tabela === 'admins' ? 'login-lojista' : 'login-cliente';
  return !loginReconhecido(req, escopoLogin, email);
}
// Contador ÚNICO da senha da conta: login, trocar senha e trocar
// e-mail contam na mesma chave (a do login da conta). Antes cada um
// tinha o seu teto e uma sessão roubada ganhava palpites de senha
// atual além dos do login. A reserva da senha atual vai até o MESMO
// teto do login (15), sem bloqueio antes dele: com teto próprio de
// 5 sobre o contador comum, 6 senhas erradas no login — sem nenhum
// bloqueio, a certa ainda entrava — já recusavam trocar senha/e-mail
// com a senha atual CERTA. Palpite errado aqui continua contando no
// contador comum e bloqueia junto, na 15ª falha.
function chaveSenhaAtualConta(tabela, email) {
  const escopoLogin = tabela === 'admins' ? 'login-lojista' : 'login-cliente';
  return chaveTentativaConta(`${escopoLogin}-conta`, email);
}
const MAX_FALHAS_SENHA_ATUAL = MAX_FALHAS_LOGIN_CONTA;
function registrarFalhaLogin(req, escopo, email) {
  registrarFalhaTentativaConta(`${escopo}-conta`, email,
    MAX_FALHAS_LOGIN_CONTA, 15 * 60 * 1000);
  registrarFalhaTentativa(req, escopo, email, 10, 15 * 60 * 1000);
  registrarFalhaTentativa(req, `${escopo}-ip`, '', MAX_FALHAS_LOGIN_IP, 15 * 60 * 1000);
}
function registrarSucessoLogin(req, escopo, email) {
  limparTentativasConta(`${escopo}-conta`, email);
  limparTentativas(req, escopo, email);
  reconhecerLogin(req, escopo, email);
}
// Trocar senha/e-mail esquece as redes reconhecidas da conta,
// mantendo só a rede atual: IP antigo reconhecido não continua
// conferindo palpite depois da troca (igual ao protótipo, que
// esquece os outros aparelhos).
function esquecerLoginsReconhecidos(req, escopo, emailAntigo, emailNovo) {
  const emailLimpo = String(emailAntigo || '').trim().toLowerCase();
  const prefixo = `${escopo}-reconhecido|`;
  for (const chave of [...loginsReconhecidos.keys()]) {
    if (emailDaChaveTentativa(chave, prefixo) === emailLimpo) {
      loginsReconhecidos.delete(chave);
    }
  }
  reconhecerLogin(req, escopo, emailNovo || emailAntigo);
}

// Hora da LOJA no formato "AAAA-MM-DDTHH:MM", igual ao que o campo
// datetime-local do navegador envia. A conta é sempre em
// America/Sao_Paulo (igual aos horários de entrega/retirada), mesmo
// se o servidor rodar em outro fuso (hospedagem em UTC, por exemplo):
// a janela da promoção entra e sai na hora de Muriaé, sem depender
// do TZ do servidor nem do aparelho de quem olha.
const FORMATADOR_HORA_LOJA = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
function agoraLocal(agora = new Date()) {
  const partes = FORMATADOR_HORA_LOJA.formatToParts(agora);
  const pegar = (tipo) => partes.find((parte) => parte.type === tipo).value;
  const hora = String(Number(pegar('hour')) % 24).padStart(2, '0');
  return `${pegar('year')}-${pegar('month')}-${pegar('day')}T${hora}:${pegar('minute')}`;
}

// A promoção relâmpago vale quando há preço promocional E estamos
// dentro da janela agendada. Sem datas, vale na hora; com só o
// início, vale a partir dele; com só o fim, vale até ele.
function emPromocao(p, agora) {
  if (!p || p.preco_promocional == null) return false;
  // Dado legado/manual fora da faixa não é promoção: promocional
  // maior ou igual ao preço (a tela já ignorava e o servidor
  // cobrava a MAIOR), zero ou negativo (fechava o pedido grátis)
  // não vale — cobra o preço normal, igual ao que o cliente viu.
  // Base e promocional precisam ser preço vendável (centavos
  // inteiros, R$ 0,01 ao teto): promocional 2.675/0.004/acima do
  // teto não cobra arredondado nem grátis — vale o preço normal,
  // se ele for vendável; base fora dos centavos com promocional
  // certo também não é promoção (o vigente seria a base inválida
  // fora da janela, e o pedido recusa como preço em revisão).
  const baseCentavos = precoVendavelCentavos(p.preco);
  const promoCentavos = precoVendavelCentavos(p.preco_promocional);
  if (baseCentavos == null || promoCentavos == null
      || promoCentavos >= baseCentavos) return false;
  if (janelaPromoMalformada(p)) return false;
  const a = agora || agoraLocal();
  if (p.promo_inicio && a < p.promo_inicio) return false;
  if (p.promo_fim && a > p.promo_fim) return false;
  return true;
}

// Promoção vencida some sozinha: passou o fim agendado, o preço
// promocional e as datas são apagados do produto, para o lojista não
// ver promoção velha na lista nem ela voltar a valer por engano.
// Roda ao ligar o servidor e antes das leituras principais.
function limparPromocoesVencidas() {
  const agora = agoraLocal();
  // Checagem barata antes de escrever (índice em promo_fim, ver
  // src/db.js): leitura pública chama isto a cada pedido e, sem
  // promoção vencida nem data malformada, não pode virar UPDATEs
  // varrendo o catálogo nem segurar o SQLite em flood. A prévia em
  // SQL pega vencida, formato fora do canônico, mês/dia/hora fora
  // da faixa, 29/02-30/02 e 31 de mês curto, e fim <= início; a
  // conferência final é em JS (dataPromoValida), linha a linha, só
  // nas candidatas. Promoção vencida E data malformada somem do
  // mesmo jeito: preço promocional e datas apagados, para o
  // lojista não ver promoção velha/torta na lista nem ela voltar a
  // valer por engano. A limpeza NÃO sobe a versão do produto:
  // promoção que vence com a edição aberta não pode fazer o salvar
  // (só o estoque, por exemplo) voltar 409 e perder a edição —
  // validarProduto já apaga a promoção vencida que a tela mandar
  // de volta.
  const padrao = '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]';
  const malformadaSql = (coluna) => `(${coluna} IS NOT NULL AND ${coluna} <> '' AND (
      ${coluna} NOT GLOB '${padrao}'
      OR CAST(substr(${coluna}, 6, 2) AS INTEGER) NOT BETWEEN 1 AND 12
      OR CAST(substr(${coluna}, 9, 2) AS INTEGER) NOT BETWEEN 1 AND 31
      OR CAST(substr(${coluna}, 12, 2) AS INTEGER) > 23
      OR CAST(substr(${coluna}, 15, 2) AS INTEGER) > 59
      OR (substr(${coluna}, 6, 2) = '02'
        AND CAST(substr(${coluna}, 9, 2) AS INTEGER) > 29)
      OR (substr(${coluna}, 6, 2) IN ('04', '06', '09', '11')
        AND CAST(substr(${coluna}, 9, 2) AS INTEGER) > 30)))`;
  const candidataSql = `(promo_fim IS NOT NULL AND promo_fim < ?)
    OR ${malformadaSql('promo_inicio')}
    OR ${malformadaSql('promo_fim')}
    OR (promo_inicio IS NOT NULL AND promo_inicio <> ''
      AND promo_fim IS NOT NULL AND promo_fim <> ''
      AND promo_fim <= promo_inicio)`;
  for (const tabela of ['produtos', 'variantes']) {
    const candidatas = db.prepare(
      `SELECT id, promo_inicio, promo_fim FROM ${tabela}
       WHERE ${candidataSql}`).all(agora);
    const apagar = db.prepare(
      `UPDATE ${tabela}
       SET preco_promocional = NULL, promo_inicio = NULL, promo_fim = NULL
       WHERE id = ?`);
    for (const linha of candidatas) {
      if ((linha.promo_fim && linha.promo_fim < agora
            && dataPromoValida(linha.promo_fim))
          || janelaPromoMalformada(linha)) {
        apagar.run(linha.id);
      }
    }
  }
}

// Preço que vale agora para o produto: o promocional, quando a
// promoção está vigente; fora da janela, o preço normal.
function precoVigente(p, agora) {
  return emPromocao(p, agora) ? p.preco_promocional : p.preco;
}

// "Sem foto" tem UMA definição no servidor (etapa 4), usada igual no
// filtro e no contador do painel: sem imagem, imagem que não é link
// válido (texto solto, caminho que não é foto nossa nem URL http/https),
// link de rede social já expirado (Facebook/fbcdn/Instagram, que
// param de abrir depois de um tempo) ou foto nossa cujo arquivo não
// está mais no servidor. Foto que a tela viu quebrada ao carregar
// (link com cara de válido que respondeu erro) entra pela lista
// `quebradas` da consulta do painel, somando na mesma definição.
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
  if (/(^|\.)(facebook\.com|fbcdn\.net|instagram\.com|cdninstagram\.com)$/.test(host)
      || host.includes('fbcdn') || host.includes('cdninstagram')) {
    return true;
  }
  return false;
}

// Data de promoção ("2027-01-20T18:00") do jeito que a pessoa lê.
function fmtDataHoraPromo(s) {
  const [data, hora = ''] = String(s || '').split('T');
  const partes = data.split('-');
  if (partes.length !== 3) return String(s || '');
  return `${partes[2]}/${partes[1]}/${partes[0]}${hora ? ` às ${hora.slice(0, 5)}` : ''}`;
}
// Aviso de promoção mantida ao subir o preço (massa): vale para a
// vigente E para a agendada para o futuro — subir o preço muda o
// desconto das duas, então nenhuma fica calada. Esgotado não está
// "vendendo": volta a vender ao repor o estoque.
function avisoPromocaoMantida(atual, precoNovo, estoqueAtual, ativoAtual = 1) {
  if (!atual || atual.preco_promocional == null) return null;
  // Promocional legado fora dos centavos/teto ou janela malformada
  // não é promoção que vende: nenhum aviso de "mantida" para ela.
  if (precoVendavelCentavos(atual.preco_promocional) == null
      || janelaPromoMalformada(atual)) return null;
  const agora = agoraLocal();
  const precoPromo = formatarReais(atual.preco_promocional);
  const desconto = descontoPercentual(precoNovo, atual.preco_promocional);
  const janela = atual.promo_fim
    ? ` até ${fmtDataHoraPromo(atual.promo_fim)}` : '';
  if (atual.promo_inicio && agora < atual.promo_inicio) {
    return `promoção agendada mantida: ${ativoAtual ? 'vai vender' : 'produto inativo — ao reativar, vai vender'} por ${precoPromo} de ${fmtDataHoraPromo(atual.promo_inicio)}${janela} (desconto de ${desconto}% sobre o preço novo)`;
  }
  if (atual.promo_fim && agora > atual.promo_fim) return null;
  if (!ativoAtual) {
    return `promoção mantida, mas o produto está inativo: volta a vender por ${precoPromo} ao reativar${janela} (desconto de ${desconto}% sobre o preço novo)`;
  }
  return estoqueDisponivel(estoqueAtual) > 0
    ? `promoção mantida: continua vendendo por ${precoPromo}${janela} (desconto de ${desconto}% sobre o preço novo)`
    : `promoção mantida, mas o produto está esgotado: volta a vender por ${precoPromo} ao repor o estoque${janela} (desconto de ${desconto}% sobre o preço novo)`;
}

// Preço vigente de uma opção: o preço promocional PRÓPRIO dela quando
// a janela dela está valendo; fora da janela (ou sem promoção na
// opção), o preço normal dela. A promoção do produto NÃO entra mais
// como percentual nas opções (etapa 4): pôr só o saco de 15kg em
// oferta não baixa o de 1kg junto. Mínimo R$ 0,01, nunca grátis.
function precoVarianteVigente(p, v, agora) {
  if (!v) return precoVigente(p, agora);
  if (emPromocao(v, agora)) return Number(v.preco_promocional);
  return v.preco;
}
function descontoPercentual(preco, precoPromocional) {
  if (!(preco > 0) || precoPromocional == null) return 0;
  return Math.min(99, Math.max(0, Math.round((1 - precoPromocional / preco) * 100))); // nunca -100% cobrando
}
// Promoção que ACENDE a vitrine de ofertas (banner, seção de
// promoções, ?promocao=1, etiqueta/riscado no cartão): vigente, com
// estoque e desconto arredondado de pelo menos 1%. Desconto de
// 1 centavo em R$ 100,00 (0% arredondado) continua valendo como
// PREÇO — o cliente paga os R$ 99,99 —, mas não vira "oferta" com
// etiqueta PROMOÇÃO nem entra na grade de promoções. `em_promocao`
// da API é esta vitrine; quem cobra é emPromocao/precoVigente.
function promocaoAcendeVitrine(item, agora) {
  return !!(item && estoqueDisponivel(item.estoque) > 0 && emPromocao(item, agora)
    && descontoPercentual(item.preco, item.preco_promocional) >= 1);
}
// Opção pronta para a API: preço vigente e desconto já calculados no
// servidor, para cartão, sugestão de busca, detalhe e carrinho
// mostrarem a promoção da opção sem refazer a conta (item 26).
// Na resposta PÚBLICA (publico=true: vitrine, busca/sugestões e
// detalhe), promoção fora da janela (agendada para depois ou já
// vencida) não vaza: preço promocional e datas vão zerados, para
// ninguém descobrir a oferta antes da hora. Dentro da janela os
// campos vão como estão — a tela confere a janela para a promoção
// entrar/sair com a página aberta — mesmo com a opção esgotada (o
// selo continua apagado pelo estoque). No painel (publico=false) o
// lojista continua vendo a promoção agendada para poder editar.
function variantePublica(v, agora, publico = false) {
  // Opção esgotada não está em promoção para o cliente: sem selo, sem
  // preço promocional no cartão/detalhe (igual à regra do produto).
  // Preço promocional vigente com estoque vale como preço mesmo com
  // desconto arredondado 0%; só a vitrine (em_promocao) exige 1%+.
  const estoque = estoqueDisponivel(v.estoque);
  const precoVale = estoque > 0 && emPromocao(v, agora);
  const emPromo = promocaoAcendeVitrine(v, agora);
  const vigenteBruto = precoVale ? v.preco_promocional : v.preco;
  // Vigente fora dos centavos/teto vai nulo e marcado em revisão:
  // a tela não anuncia preço arredondado que o pedido recusaria.
  const vigenteCentavos = precoVendavelCentavos(vigenteBruto);
  const vigente = vigenteCentavos == null ? null : vigenteCentavos / 100;
  const desconto = precoVale ? descontoPercentual(v.preco, vigente) : 0;
  const esconderPromo = publico && !emPromocao(v, agora);
  return {
    ...v,
    estoque,
    preco_em_revisao: vigenteCentavos == null,
    ...(esconderPromo
      ? { preco_promocional: null, promo_inicio: null, promo_fim: null }
      : {}),
    em_promocao: emPromo,
    preco_vigente: vigente,
    desconto_percentual: desconto,
    desconto_pct: desconto,
  };
}

// Variações de um produto (ex.: 1kg / 15kg, 37 / 38 / Amarela),
// na ordem em que foram cadastradas.
function variantesDe(produtoId) {
  return db.prepare(
    `SELECT id, produto_id, rotulo, preco, preco_promocional,
            promo_inicio, promo_fim, estoque
     FROM variantes WHERE produto_id = ? ORDER BY ordem, id`
  ).all(produtoId);
}

// Produto completo para a API: selo de promoção, preço "a partir de"
// e desconto já resolvidos + opções com preço vigente. Com opções,
// quem manda é a opção: `em_promocao` é "alguma opção COM ESTOQUE
// acendendo a vitrine de ofertas agora" (desconto arredondado 1%+),
// o "a partir de" é o menor preço vigente entre as
// opções com estoque e o desconto é o maior entre elas — opção
// esgotada nunca define preço nem selo. Sem opções, vale a promoção
// do produto, como sempre. Se TODAS as opções estão esgotadas, o
// preço exibido é o menor vigente entre elas (o cartão mostra
// esgotado de qualquer forma), sem selo de promoção.
// publico=true só nas respostas da vitrine/busca/detalhe: promoção
// do produto (e das opções) fora da janela vai zerada, igual à
// opção acima. O painel chama sem o parâmetro e mantém tudo, para o
// lojista ver e editar a promoção agendada.
function montarProduto(p, variantes, agora, publico = false) {
  if (!p) return p;
  const a = agora || agoraLocal();
  const vars = (variantes || []).map((v) => variantePublica(v, a, publico));
  let emPromo;
  let precoAPartirDe;
  let desconto;
  let precoEmRevisao = false;
  if (vars.length) {
    const comEstoque = vars.filter((v) => v.estoque > 0);
    // "A partir de" só de opção com estoque E preço vendável: opção
    // em revisão não anuncia o menor preço que ninguém consegue
    // pagar. Com estoque mas nenhuma vendável, o produto inteiro
    // está em revisão; todas esgotadas, o exibido é o menor
    // vendável entre elas (o cartão mostra esgotado de qualquer
    // forma), ou revisão se nenhuma presta.
    const vendaveis = (comEstoque.length ? comEstoque : vars)
      .filter((v) => v.preco_vigente != null);
    emPromo = comEstoque.some((v) => v.em_promocao);
    precoAPartirDe = vendaveis.length
      ? Math.min(...vendaveis.map((v) => v.preco_vigente)) : null;
    precoEmRevisao = precoAPartirDe == null;
    desconto = comEstoque.length
      ? Math.max(0, ...comEstoque.map((v) => v.desconto_percentual)) : 0;
  } else {
    // Produto sem opções ESGOTADO não acende oferta: banner, seção de
    // promoções e selo só com estoque (antes só a opção conferia).
    // Desconto arredondado 0% idem: preço vale, vitrine não acende.
    const precoVale = estoqueDisponivel(p.estoque) > 0 && emPromocao(p, a);
    emPromo = promocaoAcendeVitrine(p, a);
    const vigenteCentavos = precoVendavelCentavos(
      precoVale ? p.preco_promocional : p.preco);
    precoAPartirDe = vigenteCentavos == null ? null : vigenteCentavos / 100;
    precoEmRevisao = vigenteCentavos == null;
    desconto = precoVale ? descontoPercentual(p.preco, p.preco_promocional) : 0;
  }
  const esconderPromo = publico && !emPromocao(p, a);
  return {
    ...p,
    // Estoque legado texto/fracionário/negativo vale 0 também na
    // API (vitrine, detalhe, conferência e painel): esgotado na
    // tela igual ao pedido, e o formulário de edição abre com 0
    // para o lojista corrigir, em vez de 'abc'/2,5 travando o
    // salvar. Inteiro acima do teto (devolução) continua inteiro.
    estoque: estoqueDisponivel(p.estoque),
    preco_em_revisao: precoEmRevisao,
    ...(esconderPromo
      ? { preco_promocional: null, promo_inicio: null, promo_fim: null }
      : {}),
    em_promocao: emPromo,
    preco_vigente: precoAPartirDe,
    preco_a_partir_de: precoAPartirDe,
    desconto_percentual: desconto,
    desconto_pct: desconto,
    sem_foto: imagemEhSemFoto(p.imagem),
    variantes: vars,
  };
}
function comVariantes(p, agora, publico = false) {
  if (!p) return p;
  return montarProduto(p, variantesDe(p.id), agora, publico);
}
// Resumo para ordenar/filtrar sem montar o produto inteiro: maior
// desconto vigente (opção com estoque ou produto) e se está esgotado.
function descontoDoProduto(p, variantes, agora) {
  return montarProduto(p, variantes, agora).desconto_percentual;
}
// Desconto REAL (sem o teto de 99% do selo) só para ORDENAR as
// promoções: 100 -> 0,01 é 99,99% e vem antes de 100 -> 1,00
// (99%), embora os dois selos mostrem 99%. Mesma regra do selo:
// opção com estoque em promoção, ou o produto sem opções.
function descontoRealDoProduto(p, variantes, agora) {
  const a = agora || agoraLocal();
  const real = (preco, promo) => (preco > 0 && promo != null
    ? Math.max(0, (1 - promo / preco) * 100) : 0);
  if (variantes && variantes.length) {
    const comEstoque = variantes.filter((v) => estoqueDisponivel(v.estoque) > 0 && emPromocao(v, a));
    return comEstoque.length
      ? Math.max(...comEstoque.map((v) => real(v.preco, v.preco_promocional))) : 0;
  }
  return estoqueDisponivel(p.estoque) > 0 && emPromocao(p, a) ? real(p.preco, p.preco_promocional) : 0;
}
function produtoEsgotado(p, variantes) {
  if (variantes && variantes.length) {
    return variantes.every((v) => !(estoqueDisponivel(v.estoque) > 0));
  }
  return !(estoqueDisponivel(p.estoque) > 0);
}

// Valida o array de variações vindo do formulário do lojista. Aceita
// o array direto (JSON) ou uma string JSON (campo do FormData).
// O preço da variação pode ser maior que o preço base do produto
// (15kg custa mais que 1kg): só precisa ser maior que zero.
// `rotulosExistentes`: rótulos que o produto já tinha antes do teto
// baixar para 60 — editar preço/estoque sem mexer no rótulo antigo
// continua permitido; rótulo novo ou alterado obedece ao teto.
// `estoquesExistentes` (id -> estoque): estoque legado/manual pode
// estar acima do teto de 1.000.000 (devolução de cancelamento
// não passa mais do teto);
// salvar a opção com esse estoque INALTERADO continua permitido
// (senão nem o preço dava para editar), mas mudar para outro valor
// acima do teto, ou opção nova acima do teto, é recusado.
function lerVariantes(valor, rotulosExistentes = new Set(), estoquesExistentes = new Map(), idsExistentes = new Set()) {
  if (valor == null || valor === '') return { lista: [], erro: null };
  let arr;
  try {
    arr = typeof valor === 'string' ? JSON.parse(valor) : valor;
  } catch {
    return { lista: [], erro: 'Variações inválidas.' };
  }
  if (!Array.isArray(arr)) return { lista: [], erro: 'Variações inválidas.' };
  if (arr.length > LIMITES.variantesPorProduto) {
    return { lista: [], erro: `Um produto pode ter no máximo ${LIMITES.variantesPorProduto} opções. Junte ou remova algumas opções e tente de novo.` };
  }
  const lista = [];
  const rotulosVistos = new Set();
  const idsVistos = new Set();
  for (const v of arr) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) {
      return { lista: [], erro: 'Variações inválidas.' };
    }
    const rotulo = textoUmaLinha(v.rotulo);
    const preco = dinheiro(v.preco);
    const idBruto = v.id == null || v.id === '' ? null : lerInteiroEstrito(v.id, 1);
    const estoqueBruto = v.estoque == null || v.estoque === ''
      ? 0 : lerInteiroEstrito(v.estoque, 0);
    // Acima do teto só passa o estoque atual inalterado da MESMA
    // opção (legado/manual); id repetido na lista não
    // clona o estoque gigante para uma opção nova.
    const estoqueInalteradoAcimaDoTeto = estoqueBruto != null
      && estoqueBruto > LIMITES.estoque
      && idBruto != null && !idsVistos.has(idBruto)
      && estoquesExistentes.get(idBruto) === estoqueBruto;
    const estoque = estoqueBruto != null
      && (estoqueBruto <= LIMITES.estoque || estoqueInalteradoAcimaDoTeto)
      ? estoqueBruto : null;
    // Id repetido na mesma lista não clona a opção em silêncio.
    if (idBruto != null && idsVistos.has(idBruto)) {
      return { lista: [], erro: `A opção "${rotulo}" veio repetida na lista de opções. Recarregue o produto e confira as opções antes de salvar.` };
    }
    if (idBruto != null) idsVistos.add(idBruto);
    if (!rotulo) return { lista: [], erro: 'Toda variação precisa de um rótulo (ex.: 1kg, 15kg, 37, Amarela).' };
    // Rótulo só de símbolos ("!!!") não diz nada ao cliente; rótulo
    // antigo assim, sem alteração, não trava a edição do produto.
    if (!temLetraOuNumero(rotulo) && !rotulosExistentes.has(chaveNome(rotulo))) {
      return { lista: [], erro: `O rótulo da opção "${rotulo}" precisa ter pelo menos uma letra ou número (ex.: 1kg, 15kg, 37, Amarela).` };
    }
    if (comprimentoVisivel(rotulo) > LIMITES.rotuloVariante
        && !rotulosExistentes.has(chaveNome(rotulo))) {
      return { lista: [], erro: `O rótulo da opção precisa ter no máximo ${LIMITES.rotuloVariante} caracteres.` };
    }
    // Rótulo repetido (mesmo mudando caixa/acento/espaço/pontuação:
    // "15kg" e "15 kg" são a mesma opção) confunde o cliente
    // e a devolução de estoque pelo rótulo no cancelamento: recusado.
    if (rotulosVistos.has(chaveNome(rotulo))) {
      return { lista: [], erro: `A opção "${rotulo}" está repetida. Cada opção precisa de um nome diferente.` };
    }
    rotulosVistos.add(chaveNome(rotulo));
    if (preco == null || !(preco > 0)) {
      return { lista: [], erro: `A variação "${rotulo}" precisa de um preço maior que zero e de no máximo R$ 1.000.000,00.` };
    }
    if (estoque == null) {
      return { lista: [], erro: `O estoque da variação "${rotulo}" precisa ser um número inteiro de 0 a ${LIMITES.estoque}.` };
    }
    const id = idBruto;
    if (v.id != null && v.id !== '' && id == null) {
      return { lista: [], erro: 'Variações inválidas.' };
    }
    // Id de opção que não é DESTE produto (de outro produto ou
    // inexistente) não vira opção nova em silêncio trocando o id:
    // recusa nomeando, para a tela recarregar as opções de verdade.
    if (id != null && !idsExistentes.has(id)) {
      return { lista: [], erro: `A opção "${rotulo}" não pertence a este produto (pode ter sido removida em outro aparelho). Recarregue o produto e confira as opções antes de salvar.` };
    }
    // Promoção própria da opção: preço promocional + janela dela.
    // Vazio = sem promoção na opção (e a janela some junto, para não
    // ressuscitar promoção velha). Preenchido ilegível, maior/igual
    // ao preço da opção ou janela inválida é erro claro.
    const inicioPromo = lerDataPromo(v.promo_inicio ?? '');
    const fimPromo = lerDataPromo(v.promo_fim ?? '');
    // Promoção já vencida é apagada antes de comparar com o preço:
    // baixar o preço para abaixo da promoção morta salva normal.
    const promoVencida = fimPromo.valor && fimPromo.valor < agoraLocal();
    const promoBruta = promoVencida ? '' : v.preco_promocional;
    const temPromo = promoBruta !== '' && promoBruta != null;
    const precoPromocional = temPromo ? dinheiro(promoBruta) : null;
    if (temPromo && (precoPromocional == null || !(precoPromocional > 0))) {
      return { lista: [], erro: `O preço promocional da opção "${rotulo}" precisa ser maior que zero, com vírgula (ex.: 79,90). Para tirar a promoção da opção, deixe o campo vazio.` };
    }
    if (temPromo && precoPromocional >= preco) {
      return { lista: [], erro: `O preço promocional da opção "${rotulo}" precisa ser menor que o preço normal dela.` };
    }
    if (!temPromo && !promoVencida && (inicioPromo.valor || fimPromo.valor)) {
      return { lista: [], erro: `A opção "${rotulo}" tem data de promoção sem preço promocional. Preencha o preço promocional da opção ou apague as datas.` };
    }
    if (inicioPromo.erro || fimPromo.erro) {
      return { lista: [], erro: `Opção "${rotulo}": ${inicioPromo.erro || fimPromo.erro}` };
    }
    if (inicioPromo.valor && fimPromo.valor && fimPromo.valor <= inicioPromo.valor) {
      return { lista: [], erro: `O fim da promoção da opção "${rotulo}" precisa ser depois do início.` };
    }
    lista.push({
      id, rotulo, preco, estoque,
      preco_promocional: temPromo ? Math.max(0.01, precoPromocional) : null,
      promo_inicio: temPromo ? inicioPromo.valor : null,
      promo_fim: temPromo ? fimPromo.valor : null,
    });
  }
  return { lista, erro: null };
}

// Salva as variações de um produto mantendo o id das que já existiam:
// o carrinho do cliente guarda o id da opção escolhida, então apagar e
// recriar tudo a cada edição quebraria o checkout de quem já tinha o
// item no carrinho. Opção existente é atualizada (rótulo/preço/estoque/
// ordem), opção nova é inserida e só a removida é apagada. Chamar
// dentro de uma transação junto com o produto.
function salvarVariantes(produtoId, lista) {
  const existentes = variantesDe(produtoId);
  const manter = new Set();
  const inserir = db.prepare(
    `INSERT INTO variantes
       (produto_id, rotulo, preco, preco_promocional, promo_inicio, promo_fim, estoque, ordem)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const atualizar = db.prepare(
    `UPDATE variantes SET rotulo = ?, preco = ?, preco_promocional = ?,
       promo_inicio = ?, promo_fim = ?, estoque = ?, ordem = ?
     WHERE id = ? AND produto_id = ?`
  );
  lista.forEach((v, ordem) => {
    if (v.id && existentes.some((e) => e.id === v.id) && !manter.has(v.id)) {
      atualizar.run(v.rotulo, v.preco, v.preco_promocional ?? null,
        v.promo_inicio ?? null, v.promo_fim ?? null, v.estoque, ordem, v.id, produtoId);
      manter.add(v.id);
    } else {
      inserir.run(produtoId, v.rotulo, v.preco, v.preco_promocional ?? null,
        v.promo_inicio ?? null, v.promo_fim ?? null, v.estoque, ordem);
    }
  });
  const apagar = db.prepare('DELETE FROM variantes WHERE id = ? AND produto_id = ?');
  for (const e of existentes) if (!manter.has(e.id)) apagar.run(e.id, produtoId);
}

function clientePublico(linha) {
  if (!linha) return null;
  const { senha_hash, token_versao, ...resto } = linha;
  return resto;
}

function adminPublico(linha) {
  if (!linha) return null;
  const { senha_hash, token_versao, ...resto } = linha;
  return resto;
}

// ---------------------------------------------------------------------------
// Paginação das listas grandes (etapa 3): a tela pede uma página por vez
// (?pagina=1&por_pagina=48) e recebe { itens, total, pagina, por_pagina,
// total_paginas } — o contador mostra o total do filtro inteiro, então
// nenhum produto/pedido some da vista. Nas listas de produtos, sem
// ?pagina vem a primeira página: o catálogo inteiro nunca é a
// resposta padrão de ninguém.
function lerPaginacao(req, padrao = 48) {
  if (req.query.pagina == null && req.query.por_pagina == null) return null;
  const pagina = Math.max(1, Math.floor(Number(req.query.pagina)) || 1);
  const porPagina = Math.min(100, Math.max(1, Math.floor(Number(req.query.por_pagina)) || padrao));
  return { pagina, porPagina };
}
function envelopePagina(chave, itens, total, pag, extras = {}) {
  return {
    [chave]: itens,
    total,
    pagina: pag.pagina,
    por_pagina: pag.porPagina,
    total_paginas: Math.max(1, Math.ceil(total / pag.porPagina)),
    ...extras,
  };
}
// Página pedida com texto/negativo é erro claro, nunca a primeira
// página disfarçada (parâmetro inválido não vira "tudo" nem "nada").
function problemaPaginacao(req) {
  for (const campo of ['pagina', 'por_pagina']) {
    const valor = req.query[campo];
    if (valor != null && (!ehTexto(valor) || !/^\d+$/.test(valor) || Number(valor) < 1)) {
      return 'Página inválida. Recarregue a lista e tente de novo.';
    }
  }
  return null;
}
function fatiarPagina(lista, pag) {
  const inicio = (pag.pagina - 1) * pag.porPagina;
  return lista.slice(inicio, inicio + pag.porPagina);
}

// Cursor do "Mostrar mais" de produtos (vitrine e lojista) por
// INSTANTÂNEO da ordem: a primeira página guarda no servidor a
// lista de ids NA ORDEM mostrada e o cursor_proxima (opaco para a
// tela, que só devolve em depois_de/cursor) carrega token +
// posição nessa lista. Antes o cursor era a chave de ordenação
// do último mostrado, COM o grupo de estoque (disponível antes
// do esgotado): item ainda não mostrado que mudava de grupo
// entre uma página e outra (esgotado que volta ao estoque, ou o
// contrário) passava para antes do cursor e era PULADO para
// sempre no "Mostrar mais" — só recarregar achava. Com o
// instantâneo, mudar estoque/relevância/desconto/nome não move
// ninguém de lugar no meio da paginação: cada item aparece uma
// vez, na posição em que a lista nasceu; item inativado/excluído
// no meio só sai (a página puxa o seguinte para preencher) e
// item novo entra na próxima recarga da lista, como numa
// paginação estável. Repetir o mesmo cursor devolve a mesma
// página (nada é consumido). Instantâneo vive em memória, com
// teto e validade; se vencer (ou o servidor reiniciar), o cursor
// traz também a chave reserva SEM o grupo de estoque
// (relevância/desconto/nome/id) e a página continua depois dela,
// já nascendo um instantâneo novo — nunca volta para a primeira
// página nem repete a lista inteira.
const INSTANTANEOS_PAGINA = new Map(); // token -> { ids, assinatura, expira }
const MAX_INSTANTANEOS_PAGINA = 100;
const VALIDADE_INSTANTANEO_PAGINA_MS = 2 * 60 * 60 * 1000;
function criarInstantaneoPagina(entradas, assinatura) {
  const agora = Date.now();
  for (const [token, snap] of INSTANTANEOS_PAGINA) {
    if (snap.expira <= agora) INSTANTANEOS_PAGINA.delete(token);
  }
  while (INSTANTANEOS_PAGINA.size >= MAX_INSTANTANEOS_PAGINA) {
    INSTANTANEOS_PAGINA.delete(INSTANTANEOS_PAGINA.keys().next().value);
  }
  const token = crypto.randomBytes(12).toString('base64url');
  INSTANTANEOS_PAGINA.set(token, {
    ids: entradas.map((e) => e.p.id),
    assinatura,
    expira: agora + VALIDADE_INSTANTANEO_PAGINA_MS,
  });
  return token;
}
function codificarCursorPagina(token, posicao, chaveReserva) {
  return Buffer.from(JSON.stringify(
    { v: 2, s: token, o: posicao, k: chaveReserva })).toString('base64url');
}
const COMPARADOR_CURSOR_PAGINA = new Intl.Collator('pt-BR',
  { sensitivity: 'base', numeric: true });
function compararChavesPagina(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i]; const y = b[i];
    if (x === y) continue;
    if (typeof x === 'string' && typeof y === 'string') {
      const c = COMPARADOR_CURSOR_PAGINA.compare(x, y);
      if (c) return c;
      continue;
    }
    return (Number(x) || 0) - (Number(y) || 0);
  }
  return 0;
}
// Fatia da página + cursor da próxima, pelo instantâneo quando o
// cursor traz um válido para ESTE filtro (assinatura); senão pela
// chave reserva/legada, e a resposta já nasce com instantâneo
// novo. `converterLegado` traduz o cursor antigo (array com o
// grupo de estoque) para a chave reserva sem esse grupo.
function paginarComCursorPagina({
  entradas, pag, cursorBruto, assinatura, chaveReserva,
  converterLegado = null, cursorIdLegado = false,
}) {
  const porId = new Map(entradas.map((e) => [e.p.id, e]));
  const comInstantaneoNovo = (fatia, posicao) => ({
    fatia,
    temMais: entradas.length > posicao,
    cursorProxima: fatia.length
      ? codificarCursorPagina(
        criarInstantaneoPagina(entradas, assinatura), posicao,
        chaveReserva(fatia[fatia.length - 1]))
      : null,
  });
  // Cursor inválido é erro claro (400 em quem chama), nunca a
  // primeira página disfarçada: voltar calado repetia a lista e a
  // pessoa achava que tinha visto tudo. Vale para cursor ilegível,
  // de outro filtro (assinatura diferente com instantâneo vivo) e
  // id legado que não está mais na lista. Instantâneo vencido/
  // desconhecido (reinício, teto) NÃO é inválido: cai para a chave
  // reserva que o próprio cursor carrega, como sempre.
  const erroCursor = { erroCursor: true, fatia: [], temMais: false, cursorProxima: null };
  const chaveValida = (chave) => Array.isArray(chave) && chave.length >= 1
    && chave.length <= 6
    && chave.every((v) => (typeof v === 'number' && Number.isFinite(v))
      || (typeof v === 'string' && v.length <= 200));
  // Cursor legado só com o id do último mostrado (tela antiga sem
  // cursor_proxima): continua depois dele na ordem de agora.
  if (cursorIdLegado && cursorBruto && /^\d+$/.test(cursorBruto)) {
    const idx = entradas.findIndex((e) => e.p.id === Number(cursorBruto));
    if (idx < 0) return erroCursor;
    const fatia = entradas.slice(idx + 1, idx + 1 + pag.porPagina);
    return comInstantaneoNovo(fatia, idx + 1 + fatia.length);
  }
  if (!cursorBruto) {
    // Sem cursor: página pelo deslocamento, já com instantâneo
    // para o "Mostrar mais".
    const fatia = fatiarPagina(entradas, pag);
    return comInstantaneoNovo(
      fatia, (pag.pagina - 1) * pag.porPagina + fatia.length);
  }
  let cursor = null;
  try {
    cursor = JSON.parse(
      Buffer.from(cursorBruto, 'base64url').toString('utf8'));
  } catch { return erroCursor; }
  if (cursor && typeof cursor === 'object' && !Array.isArray(cursor)
      && cursor.v === 2
      && typeof cursor.s === 'string' && cursor.s.length >= 1
      && cursor.s.length <= 100
      && Number.isInteger(cursor.o) && cursor.o >= 0) {
    const snap = INSTANTANEOS_PAGINA.get(cursor.s);
    if (snap && snap.expira > Date.now()) {
      if (snap.assinatura !== assinatura) return erroCursor;
      // Uso renova a vez na fila do teto (lista aberta não é a
      // primeira a ser despejada por visitas novas).
      INSTANTANEOS_PAGINA.delete(cursor.s);
      INSTANTANEOS_PAGINA.set(cursor.s, snap);
      const fatia = [];
      let posicao = Math.min(cursor.o, snap.ids.length);
      while (posicao < snap.ids.length && fatia.length < pag.porPagina) {
        const entrada = porId.get(snap.ids[posicao]);
        posicao++;
        if (entrada) fatia.push(entrada);
      }
      const restantes = snap.ids.slice(posicao)
        .some((id) => porId.has(id));
      return {
        fatia,
        temMais: restantes,
        cursorProxima: fatia.length
          ? codificarCursorPagina(cursor.s, posicao,
            chaveReserva(fatia[fatia.length - 1]))
          : null,
      };
    }
    // Instantâneo vencido/desconhecido (reinício, teto): cai para
    // a chave reserva que o próprio cursor carrega.
    cursor = cursor.k;
  } else if (Array.isArray(cursor) && converterLegado) {
    cursor = converterLegado(cursor);
  }
  if (chaveValida(cursor)) {
    const restantes = entradas.filter(
      (e) => compararChavesPagina(chaveReserva(e), cursor) > 0);
    const fatia = restantes.slice(0, pag.porPagina);
    const ultimo = fatia[fatia.length - 1];
    const posicao = ultimo ? entradas.indexOf(ultimo) + 1 : entradas.length;
    const resultado = comInstantaneoNovo(fatia, posicao);
    resultado.temMais = restantes.length > pag.porPagina;
    return resultado;
  }
  return erroCursor;
}

// ---------------------------------------------------------------------------
// Rotas públicas: configurações, categorias e produtos
// ---------------------------------------------------------------------------
// Configuração pública + se há promoção valendo agora (o banner de
// promoção da home só aparece quando existe promoção ativa).
function configPublica() {
  const agora = agoraLocal();
  const candidatos = db.prepare(
    `SELECT preco, preco_promocional, promo_inicio, promo_fim, estoque FROM produtos
     WHERE ativo = 1 AND preco_promocional IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM variantes WHERE produto_id = produtos.id)
     UNION ALL
     SELECT v.preco, v.preco_promocional, v.promo_inicio, v.promo_fim, v.estoque
     FROM variantes v JOIN produtos p ON p.id = v.produto_id
     WHERE p.ativo = 1 AND v.preco_promocional IS NOT NULL`
  ).all();
  const config = getAllConfig();
  return {
    ...config,
    // O wa.me só aceita dígitos: número estrangeiro guardado com "+"
    // (para a tela distinguir do brasileiro antigo) ganha aqui a
    // forma do link, sem sinal nenhum.
    whatsapp_digitos: String(config.whatsapp || '').replace(/\D/g, ''),
    // Banner só com promoção que acende a vitrine (1%+ arredondado):
    // desconto de 1 centavo vale como preço, não como oferta.
    tem_promocao_ativa: candidatos.some((p) => promocaoAcendeVitrine(p, agora)),
    // Só o INSTANTE da próxima virada (começo ou fim de promoção),
    // sem preço nem produto: a página aberta recarrega a vitrine
    // quando a promoção agendada acende, sem revelar nada antes.
    // Esgotado entra na virada: se repuser antes do início, a
    // página aberta ainda acende na hora certa.
    proxima_virada_promocao: candidatos
      .flatMap((p) => [p.promo_inicio, p.promo_fim])
      .filter((d) => d && d > agora)
      .sort()[0] || null,
  };
}

app.get('/api/config', (req, res) => {
  // Mesmo teto de leitura pública da vitrine (300/min por rede,
  // leituraPesadaBloqueada abaixo): config/categorias/detalhe sem
  // teto eram o caminho de flood que contornava o da grade.
  if (leituraPesadaBloqueada(req, res)) return;
  limparPromocoesVencidas();
  res.json(configPublica());
});

// Ordem da vitrine é a ordem manual guardada no banco (etapa 4):
// cada categoria tem `ordem` e `icone` próprios, ajustáveis no
// painel sem mexer em código. A migração preencheu a ordem definida
// da loja (rações para cães e gatos primeiro) e o ícone padrão de
// cada uma. Empate de ordem desempata pela posição definida antiga,
// depois nome — nunca fica aleatório.
const ORDEM_CATEGORIAS_VITRINE = [
  'racoes-para-caes',
  'racoes-para-gatos',
  'brinquedos',
  'racoes-para-outros-animais',
  'saude-e-veterinaria',
  'agropecuaria-e-jardim',
  'petiscos-e-ossos',
  'higiene-e-beleza',
  'acessorios',
  'outros',
];
function categoriasNaOrdemDaVitrine() {
  const posicao = new Map(ORDEM_CATEGORIAS_VITRINE.map((slug, i) => [slug, i]));
  // produtos_ativos vai junto para a tela do cliente esconder da
  // faixa/menu/banner a categoria sem nenhum produto ativo (tocar
  // caía numa grade vazia; as seções da home já escondiam). A lista
  // continua completa — o painel do lojista precisa ver e gerenciar
  // a categoria vazia também.
  return db.prepare(
    `SELECT c.id, c.nome, c.slug, c.icone, c.ordem,
            COUNT(p.id) AS produtos_ativos
     FROM categorias c
     LEFT JOIN produtos p ON p.categoria_id = c.id AND p.ativo = 1
     GROUP BY c.id`).all()
    .map((c) => ({ ...c, icone: c.icone || iconePadraoCategoria(c.slug, c.nome) }))
    .sort((a, b) => {
      const oa = a.ordem == null ? Number.MAX_SAFE_INTEGER : a.ordem;
      const ob = b.ordem == null ? Number.MAX_SAFE_INTEGER : b.ordem;
      const pa = posicao.has(a.slug) ? posicao.get(a.slug) : ORDEM_CATEGORIAS_VITRINE.length;
      const pb = posicao.has(b.slug) ? posicao.get(b.slug) : ORDEM_CATEGORIAS_VITRINE.length;
      return oa - ob || pa - pb
        || String(a.nome).localeCompare(String(b.nome), 'pt-BR', { sensitivity: 'base' })
        || a.id - b.id;
    })
    // Posição que o lojista vê e edita: 1 é a primeira da vitrine.
    // A coluna `ordem` continua 0,1,2... por dentro, sempre sem
    // empate depois de qualquer mudança de posição pelo painel.
    .map((c, i) => ({ ...c, posicao: i + 1 }));
}

// Posição atual (1..N) de uma categoria na vitrine, ou null.
function posicaoAtualCategoria(id) {
  const ordenadas = categoriasNaOrdemDaVitrine();
  const i = ordenadas.findIndex((c) => String(c.id) === String(id));
  return i < 0 ? null : i + 1;
}
// Renumera a coluna `ordem` 0,1,2... seguindo a sequência dada.
// Chamar dentro de transação junto com a mudança que a motivou.
function renumerarCategorias(sequencia) {
  const atualizar = db.prepare('UPDATE categorias SET ordem = ? WHERE id = ?');
  sequencia.forEach((c, ordem) => atualizar.run(ordem, c.id));
}
// Põe a categoria na posição pedida (1..N) empurrando as outras para
// o lado, na ordem atual do banco, e renumera tudo sem empate:
// posição duplicada ou 0-based nunca mais aparece no painel.
function reposicionarCategoria(id, posicao) {
  const ordenadas = categoriasNaOrdemDaVitrine();
  const atual = ordenadas.findIndex((c) => String(c.id) === String(id));
  if (atual < 0) return false;
  const destino = Math.min(Math.max(posicao, 1), ordenadas.length) - 1;
  const sequencia = [...ordenadas];
  const [movida] = sequencia.splice(atual, 1);
  sequencia.splice(destino, 0, movida);
  renumerarCategorias(sequencia);
  return true;
}

app.get('/api/categorias', (req, res) => {
  if (leituraPesadaBloqueada(req, res)) return;
  res.json(categoriasNaOrdemDaVitrine());
});

// Busca do cliente sem depender de acento nem da ordem das palavras:
// "racao gatos", "ração gatos" e "gatos racao" acham os mesmos produtos.
// Cada palavra digitada precisa aparecer no nome, na descrição ou no
// nome da categoria. Singular e plural também são a mesma busca:
// "rações", "brinquedos", "coleiras", "sachês" e "remédios" encontram
// os produtos cadastrados no singular (e o contrário também).
function normalizarBusca(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}
function singularizarPalavraBusca(palavra) {
  const p = String(palavra || '');
  if (p.length <= 3) return p;
  // "bois" é plural de boi, não de "bol": a regra do -ois abaixo
  // transformava a busca "bois" em "bol" e ela trazia bola, não boi.
  if (p === 'bois') return 'boi';
  if (p.endsWith('oes')) return `${p.slice(0, -3)}ao`; // rações -> ração
  if (p.endsWith('aes')) return `${p.slice(0, -3)}ao`; // cães -> cão
  if (p.endsWith('eis')) return `${p.slice(0, -3)}el`; // papéis -> papel
  if (p.endsWith('ais')) return `${p.slice(0, -3)}al`; // animais -> animal
  if (p.endsWith('ois')) return `${p.slice(0, -3)}ol`;
  if (p.endsWith('ens')) return `${p.slice(0, -3)}em`; // itens -> item
  // Plural em -es de palavra terminada em -r/-z: tirar só o "s"
  // deixava "arranhadore"/"cicatrize", que não casam com o singular
  // do catálogo ("arranhadores" achava 1 de 20, "cicatrizes" 0).
  if (p.endsWith('ores')) return `${p.slice(0, -4)}or`; // arranhadores -> arranhador, sabores -> sabor
  if (p.endsWith('zes')) return `${p.slice(0, -3)}z`; // cicatrizes -> cicatriz, luzes -> luz
  // "Azuis" é plural de azul (o -l vira -is): tirar só o "s"
  // deixava "azui", que não casa com nada ("azuis" achava 0 de 13).
  if (p.endsWith('uis')) return `${p.slice(0, -3)}ul`; // azuis -> azul
  if (p.endsWith('s') && !p.endsWith('ss')) return p.slice(0, -1);
  return p;
}
// Sinônimos naturais do cliente viram a palavra do catálogo, dos dois
// lados (índice e busca): "ração cachorro" acha "Rações para Cães",
// "xampu" acha "shampoo", "gatinho"/"felino" acham gato, "comida
// gato" acha as rações de gato (o catálogo quase nunca diz "comida")
// e "cortador de unha" acha o "ALICATE PARA CORTE DE UNHAS".
const SINONIMOS_BUSCA = {
  cachorro: 'cao', cachorra: 'cao', caozinho: 'cao', canino: 'cao', dog: 'cao',
  cachorrinho: 'cao', cachorrinha: 'cao', cadela: 'cao', canina: 'cao',
  gatinho: 'gato', gatinha: 'gato', felino: 'gato', cat: 'gato',
  gata: 'gato', felina: 'gato',
  // Feminino de animal/adjetivo é a mesma busca do masculino, dos
  // dois lados (índice e busca): o catálogo escreve "GATO
  // CASTRADO", "ADULTO" e "MÉDIO", e quem procura "gata castrada",
  // "ração adulta" ou "coleira média" achava zero. Par explícito,
  // nunca regra de trocar o "a" final: "coleira" não vira "coleiro".
  castrada: 'castrado', adulta: 'adulto', idosa: 'idoso',
  media: 'medio', pequena: 'pequeno', filhota: 'filhote',
  // "Pequenino" é o pequeno com diminutivo dentro da palavra: sem
  // o sinônimo, "pequenino"/"pequenininho" não casava com o
  // PEQUENO do catálogo (o diminutivo genérico gera "pequenino"
  // como base de "pequenininho" e o sinônimo leva até "pequeno").
  pequenino: 'pequeno', pequenina: 'pequeno',
  obesa: 'obeso', alergica: 'alergico', diabetica: 'diabetico',
  urinaria: 'urinario', digestiva: 'digestivo', cardiaca: 'cardiaco',
  higienica: 'higienico',
  hepatica: 'hepatico', hipoalergenica: 'hipoalergenico',
  // Cor no gênero trocado é a mesma cor: "bota branco" acha a
  // "BOTA BRANCA", "coleira roxa" acha a "ROXO".
  branca: 'branco', preta: 'preto', vermelha: 'vermelho', roxa: 'roxo',
  amarela: 'amarelo', dourada: 'dourado', prateada: 'prateado',
  xampu: 'shampoo', champu: 'shampoo',
  // "Sabão" do cliente é o sabonete do catálogo (12 SABONETE, nenhum
  // SABÃO): sem o sinônimo, "sabao"/"sabões" achava zero.
  sabao: 'sabonete',
  // Areia "sanitária" é a areia higiênica do catálogo (a descrição
  // diz "areia higiênica"; "higiênica" já vira "higienico" acima):
  // "areia sanitaria" achava zero. Vale dos dois lados, então quem
  // cadastra "granulado sanitário" também é achado por "higiênico".
  sanitaria: 'higienico', sanitario: 'higienico',
  remedio: 'remedio', medicamento: 'remedio',
  comida: 'racao',
  cortador: 'corte',
  // "Passarinho" é o pássaro do catálogo (bebedouro/mistura/gaiola
  // para pássaros): sem o sinônimo achava zero, porque o diminutivo
  // genérico (ver basesDiminutivoBusca) só casa palavra com palavra
  // e "passarinho" sozinho não virava "passaro" no índice nem na
  // sugestão. Não vira "ave" de propósito: ave é o grupo inteiro
  // (ração, remédio, ninho...) e quem digita passarinho quer o
  // produto de pássaro, não as centenas de produtos de aves.
  passarinho: 'passaro', passarinha: 'passaro',
  // Bifinho é o bife do catálogo (18 BIFINHO, nenhum BIFE): o
  // diminutivo genérico não gera "bife" de "bifinho" (radical
  // curto demais para a base em -e, ver basesDiminutivoBusca).
  bifinho: 'bife',
  // "Boi" é o bovino do catálogo: o catálogo nunca escreve boi
  // (escreve BOVINO/BOVINA em osso, bebedouro, brinco, remédio) e
  // a busca "boi" só achava a BOIA do bebedouro, pelo começo da
  // palavra. Com o sinônimo dos dois lados, "boi"/"bois" acham o
  // bovino e a boia sai do caminho (quem quer a boia digita boia).
  // "Bovina" entra junto: o feminino é a mesma busca do masculino,
  // igual às cores/adjetivos acima — sem isso, "boi" acharia o
  // BOVINO mas não a ORELHA BOVINA.
  boi: 'bovino', bovina: 'bovino',
};
// Palavra de ligação não filtra nada: "ração pra gato" é "ração gato",
// "ração ou gato" também (sem o "ou" na lista, ele virava palavra de
// verdade e a busca caía de 299 para 12; "shampoo ou condicionador"
// zerava). Vale dos dois lados: o "ou" que o catálogo escreve num
// nome/descrição também sai do índice, então nada fica inalcançável.
// "cor preta" é "preta" e "tamanho m" é o tamanho "m" exato ("cores"
// singulariza para "core", por isso os dois estão na lista).
// "Pelo" NÃO é ligação aqui: além de "por + o", é o pelo do pet —
// com ele na lista, "pelo"/"pelos" achava zero, "bola de pelo" era
// só "bola" (65 bolas quaisquer) e "pelo gato" era só "gato" (mais
// de mil produtos). "Pela" continua ligação (não é substantivo; o
// pelo é "pele", palavra própria).
const PALAVRAS_LIGACAO_BUSCA = new Set([
  'pra', 'para', 'de', 'do', 'da', 'dos', 'das', 'o', 'a', 'os', 'as',
  'um', 'uma', 'uns', 'umas', 'e', 'ou', 'em', 'no', 'na', 'nos', 'nas',
  'por', 'pela', 'ao', 'aos',
  'cor', 'core', 'tamanho',
  // "tam" é o tamanho abreviado ("bota tam 39", "meia tam p"): é
  // ligação igual a "tamanho", dos dois lados — o catálogo também
  // escreve TAM (vestido/meia/peitoral) e esse TAM some do índice
  // do mesmo jeito, então "meia tam p" continua achando a meia P.
  // Sem isso, "bota tam 39" achava zero ("tam" só casava com
  // "tampa") e "bota tamanho 39" achava as botas 39.
  'tam',
]);
// Unidade por extenso e a grafia "GR" do catálogo viram a abreviação
// de sempre, dos dois lados: "15 quilos" é "15kg", "1 litro" é "1l",
// "85 gramas" e o sachê "85GR" são "85g" e "6 unidades", "6unid" e
// "6 und" são o "6UN" do catálogo (igual ao protótipo). Quilo vira
// "kg" mesmo sem número ("vendida por quilo" continua achável por
// "quilo"); litro e grama só juntam com o número, porque sozinhos
// virariam "l"/"g" e cairiam na regra de 1 letra (tamanho exato) —
// "litro" sozinho continua achando quem diz "litro" no
// nome/descrição. "Unidade" sozinha vira "un", igual a "kg"/"ml"
// sozinhos: casa com qualquer medida em unidades.
const UNIDADE_BUSCA_POR_EXTENSO = {
  gr: 'g', grs: 'g', gs: 'g', grama: 'g', gramas: 'g',
  litro: 'l', litros: 'l', ls: 'l',
  mililitro: 'ml', mililitros: 'ml',
  metro: 'm', metros: 'm',
  unidade: 'un', unidades: 'un', unid: 'un', unids: 'un',
  und: 'un', unds: 'un',
  comprimido: 'comp', comprimidos: 'comp', comp: 'comp',
};
// Unidades de medida que valem sozinhas na busca ("areia kg" acha a
// areia de 4kg, "shampoo ml" acha o de 500ml): a palavra é a unidade
// e casa com qualquer medida daquela unidade, não só com quem diz a
// unidade solta no texto.
const UNIDADES_BUSCA = new Set(['kg', 'mg', 'ml', 'cm', 'mm', 'un', 'g', 'l', 'comp']);
// Número/medida na forma única: "02L" e "2 litros" são o mesmo "2l",
// "1,50kg" é "1,5kg" e "2,0kg" é "2kg" — zero à esquerda e zero
// sobrando depois da vírgula não podem esconder o produto.
function normalizarNumeroBusca(token) {
  const m = String(token).match(/^(\d+)(?:,(\d+))?([a-z]*)$/);
  if (!m) return token;
  const inteiro = m[1].replace(/^0+(?=\d)/, '');
  const decimal = (m[2] || '').replace(/0+$/, '');
  return inteiro + (decimal ? `,${decimal}` : '') + m[3];
}
// Fração e "meio" são medida de verdade: "meio quilo", "1/2kg",
// "½kg" e "metade do litro" são "0,5kg"/"0,5l" dos dois lados
// (índice e busca) — antes "meio quilo" virava [meio, kg] (kg
// sozinho casa com qualquer peso), "1/2kg" virava [1, 2kg] e
// "½kg" perdia o ½ na quebra e sobrava só o kg (centenas de
// resultados, nenhum deles o de meio quilo). Inteiro com fração
// também vale: "1½kg" e "1 1/2kg" são "1,5kg"; "quilo e meio" e
// "2kg e meio" são "1,5kg"/"2,5kg".
const FRACOES_BUSCA = {
  '½': 1 / 2, '¼': 1 / 4, '¾': 3 / 4, '⅓': 1 / 3, '⅔': 2 / 3,
  '⅕': 1 / 5, '⅖': 2 / 5, '⅗': 3 / 5, '⅘': 4 / 5, '⅙': 1 / 6,
  '⅚': 5 / 6, '⅛': 1 / 8, '⅜': 3 / 8, '⅝': 5 / 8, '⅞': 7 / 8,
};
const UNIDADE_FRACAO_BUSCA = 'quilos?|kilos?|kgs?|mililitros?|mls?|litros?|gramas?|grs?|gs?|mgs?|cms?|mms?|unidades?|unids?|unds?|uns?|comprimidos?|comp|metros?|kg|mg|ml|cm|mm|un|g|l|m';
function unidadeCanonicaBusca(unidade) {
  if (!unidade) return '';
  if (/^(quilos?|kilos?|kgs?)$/.test(unidade)) return 'kg';
  return UNIDADE_BUSCA_POR_EXTENSO[unidade]
    || unidade.replace(/s$/, '');
}
function numeroDecimalBusca(valor) {
  return String(Math.round(valor * 10000) / 10000).replace('.', ',');
}
function fracoesParaBusca(texto) {
  const fracao = '[½¼¾⅓⅔⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞]';
  let t = texto;
  // Inteiro + fração unicode ("1½kg", "1 ½ kg") antes da fração
  // sozinha, senão o inteiro grudava no decimal ("10,5kg").
  t = t.replace(new RegExp(
    `\\b(\\d+)\\s*(${fracao})\\s*(${UNIDADE_FRACAO_BUSCA})?(?![a-z0-9])`, 'g'),
  (_tudo, inteiro, simbolo, unidade) => numeroDecimalBusca(
    Number(inteiro) + FRACOES_BUSCA[simbolo])
    + unidadeCanonicaBusca(unidade));
  t = t.replace(new RegExp(
    `(${fracao})\\s*(${UNIDADE_FRACAO_BUSCA})?(?![a-z0-9])`, 'g'),
  (_tudo, simbolo, unidade) => numeroDecimalBusca(FRACOES_BUSCA[simbolo])
    + unidadeCanonicaBusca(unidade));
  // Fração escrita ("1/2kg", "1 1/2 kg"): denominador de medida
  // (2,3,4,5,6,8) e sem outra barra grudada — data "1/2/2026" e
  // fórmula não viram decimal.
  t = t.replace(new RegExp(
    `(?<![\\d/])\\b(\\d+)\\s+(\\d)\\/([234568])\\s*(${UNIDADE_FRACAO_BUSCA})?\\b(?!\\/)`, 'g'),
  (_tudo, inteiro, numerador, denominador, unidade) =>
    numeroDecimalBusca(Number(inteiro) + numerador / denominador)
    + unidadeCanonicaBusca(unidade));
  t = t.replace(new RegExp(
    `(?<![\\d/])\\b(\\d{1,2})\\/([234568])\\s*(${UNIDADE_FRACAO_BUSCA})?\\b(?!\\/)`, 'g'),
  (_tudo, numerador, denominador, unidade) =>
    numeroDecimalBusca(numerador / denominador)
    + unidadeCanonicaBusca(unidade));
  // "meio quilo"/"meia unidade"/"metade do litro" = 0,5 da unidade.
  // "Meio" sem unidade continua palavra ("meio ambiente" não vira
  // medida).
  t = t.replace(new RegExp(
    `\\b(?:mei[oa]\\s+|metade\\s+(?:de\\s+|do\\s+|da\\s+)?)(${UNIDADE_FRACAO_BUSCA})\\b`, 'g'),
  (_tudo, unidade) => `0,5${unidadeCanonicaBusca(unidade)}`);
  // "quilo e meio"/"2kg e meio" = unidade + 0,5.
  t = t.replace(new RegExp(
    `\\b(\\d+(?:[.,]\\d+)?)?\\s*(${UNIDADE_FRACAO_BUSCA})\\s+e\\s+mei[oa]\\b`, 'g'),
  (_tudo, numero, unidade) => numeroDecimalBusca(
    (numero ? parseFloat(numero.replace(',', '.')) : 1) + 0.5)
    + unidadeCanonicaBusca(unidade));
  return t;
}
// Medida é token único e exato: "10,1kg" não vira "10 1kg" (senão
// "gato 1kg" sugeria saco de 10,1kg) e "85 g" vira "85g" (não casa
// com 855ml). Unidade no plural vale igual ("15kgs", "500 mls" são
// "15kg"/"500ml"). "Anti-" vale de qualquer jeito: "antipulgas",
// "anti-pulgas" e "anti pulgas" decompõem em "anti" + "pulga" dos
// dois lados (índice e busca) — antes, "antipulgas" achava 27 e
// "anti-pulgas" 77, e "anti-parasitario" não achava nada, porque o
// catálogo escreve junto e o cliente, com hífen (e o contrário).
function tokensParaBusca(s) {
  let texto = normalizarBusca(s);
  // Vírgula colada entre palavras é separador, igual ao espaço:
  // "ração,gato" zerava porque a vírgula do decimal ficava grudada
  // no token ("racao,gato" não casa com nada). Só a vírgula entre
  // dois dígitos é decimal e fica ("1,5kg", "10,1kg"); qualquer
  // outra ("ração,gato", "ração,10kg", "gato,") separa. Vale dos
  // dois lados (índice e busca), então nome de produto com vírgula
  // continua achável do mesmo jeito.
  texto = texto.replace(/,/g, (virgula, posicao, inteiro) => (
    /\d/.test(inteiro[posicao - 1] || '')
      && /\d/.test(inteiro[posicao + 1] || '') ? virgula : ' '));
  // "p/" do catálogo é "para" (ligação), não tamanho P: "COLEIRA
  // P/ CAES" não pode entrar na busca "coleira p".
  texto = texto.replace(/\bp\/\s*/g, 'para ');
  // "c/" é "com" e "s/" é "sem", dos dois lados: o catálogo escreve
  // "BEBEDOURO C/ BOIA", "FOICE S/CABO" e o cliente digita "com
  // boia"/"sem cabo" (e o contrário). Antes o "c"/"s" solto virava
  // tamanho exato de 1 letra e a busca só acertava quando a
  // descrição escrevia com/sem por extenso. Com/sem continuam
  // palavra de verdade (não ligação): "sem cabo" não pode trazer a
  // foice COM cabo. Duas exceções antes da regra geral: "S/O" da
  // Royal Canin Urinary é nome da fórmula, não "sem o" — vira o
  // token "so" e "urinary s/o" continua achando só os 4 dela, sem
  // trazer coador s/tela nem foice s/cabo; e "S/N" é "sem número".
  texto = texto.replace(/\bs\/o\b/g, 'so');
  texto = texto.replace(/\bs\/n\b/g, 'sem numero');
  texto = texto.replace(/\bc\/\s*/g, 'com ');
  texto = texto.replace(/\bs\/\s*/g, 'sem ');
  // "Pasta de dente" é o gel/creme dental do catálogo: a loja não
  // vende pasta de dente com esse nome (PASTA no catálogo é pasta
  // de vermífugo, ENRO/HANDICAP) e a busca achava zero. A frase
  // inteira vira o token interno "pastadente", dos dois lados:
  // "pasta de dente", "pasta dental", "creme de dente" e "gel de
  // dente" acham o gel e o creme dental (que ganham o token na
  // expansão do índice, ver expansoesIndiceBusca), sem trazer a
  // pasta de vermífugo nem o DENTAL BONE/mordedor dental, que
  // virar só "dental" trazia na frente. "Pasta" sozinha continua
  // achando a pasta de vermífugo, como antes, e "creme dental"/
  // "gel dental" continuam sendo cada um o seu (o nome do produto
  // já diz assim e a busca exata não pode alargar).
  texto = texto.replace(/\b(?:pasta|creme|gel)\s+(?:de\s+)?dentes?\b/g, 'pastadente');
  texto = texto.replace(/\bpasta\s+dental\b/g, 'pastadente');
  // Fração/"meio quilo" vira decimal com unidade (ver
  // fracoesParaBusca) antes de qualquer outra quebra.
  texto = fracoesParaBusca(texto);
  // Ponto de milhar não é decimal: "1.500g" é 1500g e
  // "1.500,5g" é 1500,5g — ponto seguido de grupo de exatamente
  // 3 dígitos (e sem dígito depois do grupo) é milhar, igual ao
  // dinheiro. "1.5kg"/"1.50kg" continuam decimal (grupo de 1-2
  // dígitos) e viram "1,5kg" na troca de baixo. Antes, "1.500g"
  // virava "1,500g" -> "1,5g" e não achava o produto de 1500g.
  texto = texto.replace(
    /(?<![\d.,])(\d{1,3}(?:\.\d{3})+)(,\d+)?(?!\d)/g,
    (_tudo, inteiro, decimal) => inteiro.replace(/\./g, '')
      + (decimal || ''));
  // Dimensão de qualquer grafia é o mesmo token: "50 x 65",
  // "50x65cm" e "2em1"/"2 x 1" viram "50x65cm"/"2x1" dos dois lados.
  // Três lados também são um token só ("40X25X25" do aquário,
  // "30X38X38" do vaso, "152,4 X 19,0 X 31,8" da pedra): antes a
  // regra só juntava dois lados e o terceiro grudava no token
  // ("40x25x25" não era dimensão reconhecida e "40x25"/"aquario
  // 40" achavam zero). "50 por 65" e o "×" de copiar/colar são a
  // mesma dimensão escrita de outro jeito.
  texto = texto.replace(/\b(\d+)\s*em\s*(\d+)\b/g, '$1x$2');
  texto = texto.replace(
    /\b(\d+(?:[.,]\d+)?(?:\s*(?:x|×|por)\s*\d+(?:[.,]\d+)?)+)(?:\s*(cm|mm|m)\b)?/g,
    (_t, lados, u) => lados.split(/\s*(?:x|×|por)\s*/)
      .map((lado) => lado.replace('.', ',')).join('x') + (u || ''));
  texto = texto.replace(/(\d)[.,](\d)/g, '$1,$2');
  texto = texto.replace(/\b(?:quilos?|kilos?)\b/g, 'kg');
  texto = texto.replace(
    /(\d(?:,\d+)?)\s*(kgs|kg|mgs|mg|mls|ml|mililitros?|litros?|gramas?|grs|gr|gs|g|ls|l|unidades?|unids?|unds?|uns|un|cms|cm|mms|mm|comprimidos?|comp|metros?|m)\b/g,
    (_tudo, numero, unidade) => numero
      + (UNIDADE_BUSCA_POR_EXTENSO[unidade] || unidade.replace(/s$/, '')));
  texto = texto.replace(/\banti\s+/g, 'anti');
  // Fórmula com hífen é termo ÚNICO: "10-10-10" e "04-14-08" são a
  // fórmula do fertilizante, não três números soltos. Quebrada em
  // "10 10 10", a busca casava com qualquer produto com "10" no nome
  // (138 resultados, o fertilizante na posição 48). A sequência vira
  // um token só, com zero à esquerda fora de cada parte dos dois
  // lados ("04-14-08" e "4-14-8" são a mesma fórmula). O "§" é só
  // um marcador interno para o hífen da sequência sobreviver à
  // quebra em palavras sem juntar "anti-pulgas" num token só; ele
  // volta a ser hífen no token final.
  texto = texto.replace(/\b\d+(?:-\d+)+\b/g, (sequencia) => sequencia
    .split('-')
    .map((parte) => parte.replace(/^0+(?=\d)/, ''))
    .join('§'));
  return texto
    .split(/[^a-z0-9,§]+/)
    .map((t) => t.replace(/^[,§]+|[,§]+$/g, ''))
    .filter(Boolean)
    .flatMap((t) => {
      if (/^\d/.test(t)) return [normalizarNumeroBusca(t)]; // número/medida
      const singular = singularizarPalavraBusca(t);
      // Abreviação de unidade sozinha no plural/"GR" vira a unidade
      // ("kgs" já singularizou para "kg"; "gs"/"ls"/"gr" são curtos
      // demais para o singularizador). Por extenso sozinho continua
      // palavra ("grama" também é a grama do jardim, não só peso).
      const palavra = SINONIMOS_BUSCA[singular] || SINONIMOS_BUSCA[t]
        || { gr: 'g', grs: 'g', gs: 'g', ls: 'l',
          unidade: 'un', unid: 'un', und: 'un' }[singular] || singular;
      // "antipulga" -> "anti" + "pulga"; "antisseptico" -> "anti" +
      // "septico" (o s/r dobrado é da junção com o prefixo, então
      // "anti-septico" acha o mesmo). Resto curto não decompõe:
      // "antigo" continua "antigo", não vira "anti" + "go".
      if (palavra.startsWith('anti') && palavra.length >= 7) {
        const resto = palavra.slice(4).replace(/^([sr])\1/, '$1');
        if (resto.length >= 3) return ['anti', SINONIMOS_BUSCA[resto] || resto];
      }
      return [palavra];
    })
    .filter((t) => !PALAVRAS_LIGACAO_BUSCA.has(t))
    .map((t) => t.replace(/§/g, '-'));
}
function palavrasDaBusca(busca) {
  return tokensParaBusca(busca);
}
// Marca escrita junta pelo cliente ("royalcanin", "specialcat",
// "dogchow", "formulanatural") precisa achar o nome com espaço: o
// índice guarda também a junção de cada par de palavras vizinhas.
// Vale para a palavra como está no catálogo ("hot"+"cat") e para a
// forma normalizada ("racao"+"gato", de "ração para gatos"), porque
// sinônimo troca "cat" por "gato" e a junção normalizada sozinha
// nunca seria "hotcat". Nome com hífen curto também junta com
// 1 letra/número de um lado, porque o cliente digita junto:
// "K-OTHRINE" é "kothrine", "AZICOX-2" é "azicox2", "NGF-5" é
// "ngf5" e "GLICOTON-B12" é "glicotonb12" (antes os quatro davam
// zero; só com hífen achava). Um lado continua precisando ser
// palavra de verdade (2+ letras) ou a letra/número curto grudado
// nela — número com número e medida com palavra não juntam, para
// não encher o índice de junção sem sentido ("500mlshampoo").
// Palavra de ligação já saiu dos tokens, então "vitamina a" não
// vira "vitaminaa"; tamanho de 1 letra junto da palavra junta
// ("coleira g" é "coleirag", igual ao cliente digita).
function podeJuntarBusca(a, b) {
  const palavra = /^[a-z]{2,}$/;
  const letra = /^[a-z]$/;
  const numero = /^\d+$/;
  const letraNumero = /^[a-z]\d+$/; // "b12", "d3"
  const medida = /^\d+(,\d+)?[a-z]+$/; // "15kg", "500ml"
  if (palavra.test(a)) {
    return palavra.test(b) || letra.test(b) || numero.test(b)
      || letraNumero.test(b) || medida.test(b);
  }
  if (letra.test(a)) {
    return palavra.test(b) || numero.test(b) || letraNumero.test(b);
  }
  // Número+letra não junta: medida de verdade já vira token único
  // ("3 m" é "3m" pelo tokensParaBusca) e juntar aqui criava "1m"
  // falso do "2 em 1 tamanho M" (o "tamanho" de ligação some e o
  // 1 grudava no M).
  if (numero.test(a)) return false;
  if (letraNumero.test(a)) return palavra.test(b); // "b12 glicoton"
  return false;
}
function juncoesVizinhasBusca(tokens) {
  const juncoes = [];
  for (let i = 0; i + 1 < tokens.length; i++) {
    const a = tokens[i];
    const b = tokens[i + 1];
    if (podeJuntarBusca(a, b)) juncoes.push(a + b);
  }
  return juncoes;
}
// Tokens de um campo para o índice: os normalizados mais as junções
// de vizinhas (sem repetir). É o que entra em nome/descrição/
// categoria/opções do catálogo indexado.
// Expansão só do ÍNDICE (a busca digitada não muda): palavra que
// o cliente usa como gênero/tamanho equivalente entra como token
// a mais no produto, sem apagar o token original.
// - Peitoral é coleira/guia de peito: os 50 "GUIA PEITORAL" do
//   catálogo não dizem "coleira" em lugar nenhum, e "coleira
//   peitoral" achava zero. O produto com "peitoral" também é
//   indexado como "coleira" — o contrário não vale (buscar
//   "peitoral" não traz toda coleira).
// - XG é o GG/EXG do catálogo (nenhum produto diz XG): quem
//   procura "roupa xg"/"cama xg" quer o tamanho grande de
//   verdade. Produto/opção GG ou EXG também é indexado como
//   "xg"; produto que um dia diga XG também entra como GG e EXG,
//   para a busca por qualquer grafia achar. GG e EXG entre si
//   continuam distintos ("gg" não traz só-EXG e vice-versa).
// - Gel/creme dental é a "pasta de dente" do cliente: o produto
//   com gel/creme + dental no mesmo campo também é indexado com
//   o token interno "pastadente", que é o que a frase digitada
//   vira (ver tokensParaBusca). DENTAL BONE e mordedor dental
//   não ganham o token: não são pasta de dente.
function expansoesIndiceBusca(canonicos) {
  const extras = [];
  for (const t of canonicos) {
    if (t === 'peitoral') extras.push('coleira');
    if (t === 'gg' || t === 'exg') extras.push('xg');
    if (t === 'xg') extras.push('gg', 'exg');
  }
  if (canonicos.includes('dental')
      && (canonicos.includes('gel') || canonicos.includes('creme'))) {
    extras.push('pastadente');
  }
  return extras;
}
// Cache dos tokens por texto: a busca de pedidos tokenizava nome,
// itens e endereço de cada pedido a cada tecla (20 mil pedidos =
// segundos travando o servidor), e os textos se repetem muito
// (mesmo produto, mesmo bairro/pagamento). Quem recebe a lista só
// lê (espalha/confere), nunca altera. Teto simples: encheu, limpa
// e recomeça — memória não cresce sem fim com texto de cliente.
const cacheTokensBusca = new Map();
function tokensBuscaIndexados(s, comJuncoes = true) {
  const chave = `${comJuncoes ? 'j' : 's'}:${String(s || '')}`;
  const guardados = cacheTokensBusca.get(chave);
  if (guardados) return guardados;
  const canonicos = tokensParaBusca(s);
  const brutos = normalizarBusca(s)
    .split(/[^a-z0-9]+/)
    .filter((t) => t && !PALAVRAS_LIGACAO_BUSCA.has(t));
  const tokens = [...new Set([
    ...canonicos,
    ...expansoesIndiceBusca(canonicos),
    // As partes da fórmula também entram no índice: quem procura
    // "fertilizante 10" ou "10 10 10" (com espaço) continua
    // achando o "10-10-10" — só a busca COM hífen é que exige a
    // sequência inteira e exata.
    ...canonicos.flatMap((t) => (t.includes('-') ? t.split('-') : [])),
    ...(comJuncoes ? juncoesVizinhasBusca(canonicos) : []),
    ...(comJuncoes ? juncoesVizinhasBusca(brutos) : []),
  ])];
  // Texto longo (descrição de produto) não entra: a chave guardaria
  // a descrição inteira na memória pelo ganho de um produto só.
  if (chave.length <= 240) {
    if (cacheTokensBusca.size >= 20000) cacheTokensBusca.clear();
    cacheTokensBusca.set(chave, tokens);
  }
  return tokens;
}
function juncoesBuscaDe(s) {
  const canonicos = tokensParaBusca(s);
  const brutos = normalizarBusca(s)
    .split(/[^a-z0-9]+/)
    .filter((t) => t && !PALAVRAS_LIGACAO_BUSCA.has(t));
  return [...new Set([
    ...juncoesVizinhasBusca(canonicos),
    ...juncoesVizinhasBusca(brutos),
  ])];
}
// Junção das duas primeiras palavras do nome, como está e
// normalizada ("royalcanin", "specialcat"): quem procura a marca
// junta vê primeiro quem começa com a marca, não quem só cita a
// marca no meio do nome ("PATE ... ROYAL CANIN").
function inicioJuntoBusca(s) {
  const canonicos = tokensParaBusca(s);
  const brutos = normalizarBusca(s)
    .split(/[^a-z0-9]+/)
    .filter((t) => t && !PALAVRAS_LIGACAO_BUSCA.has(t));
  return [...new Set([canonicos, brutos]
    .filter((tokens) => tokens.length > 1
      && podeJuntarBusca(tokens[0], tokens[1]))
    .map((tokens) => tokens[0] + tokens[1]))];
}
function ehMedidaOuNumeroBusca(palavra) {
  return /^\d+(,\d+)?(kg|mg|ml|g|l|un|cm|mm|m|comp)?$/.test(palavra);
}
// Partes de uma medida do índice ("15kg" -> 15 + kg, "1,5l" ->
// 1,5 + l); token que não é medida devolve null.
function partesMedidaBusca(token) {
  const m = String(token).match(/^(\d+(?:,\d+)?)(kg|mg|ml|cm|mm|un|g|l|m|comp)$/);
  return m ? { numero: m[1], unidade: m[2] } : null;
}
// Um token do índice casa com a palavra procurada: por começo de
// palavra, nunca pedaço no meio ("ração gato" não pode trazer
// "...RECUPERACAO" em primeiro). Medida com unidade só exata ("1kg"
// não casa "10,1kg" nem "15kg"; "85g" não casa "855ml") e 1 letra só
// como tamanho exato ("g" acha o tamanho G, não tudo que começa
// com g; "m" acha o tamanho M). Número sem unidade casa com a
// medida de mesmo número ("golden 15" acha o saco de 15kg,
// "shampoo 500" o frasco de 500ml, "sachê 85" o de 85g — e as
// sugestões não somem no meio de digitar "golden 15kg"), e unidade
// de 2+ letras sozinha casa com qualquer medida dela ("areia kg"
// acha a de 4kg; "85g" é unidade "g", "15kg" não é). Letra sozinha
// é SEMPRE tamanho exato, acompanhada ou não (decisão do dono):
// "coleira g" é a coleira tamanho G, nunca a de 500GR/250GR — em
// troca, "sachê g"/"shampoo l" não valem mais como unidade.
// Diminutivo é a mesma busca da palavra normal, dos dois lados:
// quem digita "coleirinha"/"caminha"/"brinquedinho"/"petisquinho"/
// "comidinha"/"tapetinho" quer a coleira/cama/brinquedo/petisco/
// ração/tapete do catálogo (achava zero ou só o produto que por
// acaso diz o diminutivo no nome), e quem digita "sapato"/"bife"/
// "pinto"/"osso" quer também o SAPATINHO/BIFINHO/PINTINHO/OSSINHO
// do catálogo (o começo da palavra não casava: sapato x sapatinho).
// A base é candidata, não troca definitiva: "casinha" gera casa
// (e "tapetinho" gera tapeto/tapete) e só casa se o token for
// exatamente uma delas — a vogal final que o diminutivo engoliu
// não dá para saber por inteiro (casa->casinha, caso->casinho,
// peixe->peixinho, filhote->filhotinho), mas o gênero do sufixo
// manda: -inha gera base em -a, -inho em -o, e a base em -e só
// entra onde ela é plausível (radical comprido terminado em
// t/d/x/v/f: tapete, grande, peixe, chave) — sem isso "patinha"
// trazia o PATÊ na frente e "carinha" trazia os produtos CARE.
// Base em -io/-ia também entra (remedio->remedinho, historia->
// historinha: o i do radical some no diminutivo). A grafia que muda
// também entra: petisco->petisquinho, porco->porquinho, rosca->
// rosquinha, frango->franguinho, boca->boquinha (qu/gu voltam a
// c/g) sem perder lingua->linguinha/agua->aguinha, em que o gu é
// da palavra. "-zinho" guarda a palavra inteira (raçãozinha->
// racao, sachezinho->sache, arranhadorzinho->arranhador,
// pezinho->pe). A base ainda passa pelo sinônimo (comidinha->
// comida->racao, cachorrinho->cachorro->cao). Palavra que só
// PARECE diminutivo não entra: caminho não é cama, carinho não é
// cara, focinho não é foco, galinha não é gala, farinha não é
// fara — as de radical curto (ninho, vinho, linha, rainha) já
// caem fora pelo tamanho mínimo do radical.
const NAO_EH_DIMINUTIVO_BUSCA = new Set([
  'caminho', 'carinho', 'focinho', 'golfinho', 'espinho', 'cominho',
  'sobrinho', 'sobrinha', 'padrinho', 'madrinha', 'marinho',
  'galinha', 'farinha', 'sardinha', 'andorinha', 'campainha',
  'vizinha', 'ladainha',
]);
const cacheBasesDiminutivoBusca = new Map();
function basesDiminutivoBusca(palavra) {
  const guardadas = cacheBasesDiminutivoBusca.get(palavra);
  if (guardadas) return guardadas;
  let bases = [];
  if (/^[a-z]+$/.test(palavra) && !NAO_EH_DIMINUTIVO_BUSCA.has(palavra)) {
    if (/(?:zinho|zinha)$/.test(palavra)) {
      const radical = palavra.slice(0, -5);
      if (radical.length >= 3 || radical === 'pe') bases = [radical];
    } else if (/(?:inho|inha)$/.test(palavra)) {
      const radical = palavra.slice(0, -4);
      if (radical.length >= 3) {
        const feminino = palavra.endsWith('inha');
        bases = [radical + (feminino ? 'a' : 'o'),
          radical + (feminino ? 'ia' : 'io')];
        if (radical.length >= 4 && /[tdxvf]$/.test(radical)) {
          bases.push(`${radical}e`);
        }
        if (radical.endsWith('qu')) {
          bases.push(radical.slice(0, -2) + (feminino ? 'ca' : 'co'));
        }
        if (radical.endsWith('gu')) {
          bases.push(radical.slice(0, -2) + (feminino ? 'ga' : 'go'));
        }
      }
    }
  }
  bases = [...new Set(bases.flatMap((base) =>
    [base, SINONIMOS_BUSCA[base]].filter(Boolean)))];
  if (cacheBasesDiminutivoBusca.size > 20000) cacheBasesDiminutivoBusca.clear();
  cacheBasesDiminutivoBusca.set(palavra, bases);
  return bases;
}
function diminutivoCasaBusca(token, palavra) {
  if (!/(?:inho|inha)$/.test(token) && !/(?:inho|inha)$/.test(palavra)) {
    return false;
  }
  return basesDiminutivoBusca(palavra).includes(token)
    || basesDiminutivoBusca(token).includes(palavra);
}
function partesDimensaoBusca(token) {
  const m = String(token)
    .match(/^(\d+(?:,\d+)?(?:x\d+(?:,\d+)?)+)(cm|mm|m)?$/);
  return m ? { lados: m[1].split('x'), unidade: m[2] || '' } : null;
}
const BASE_COMPRIMENTO_BUSCA = { mm: 1, cm: 10, m: 1000 };
function valorComprimentoBusca(numero, unidade) {
  return parseFloat(String(numero).replace(',', '.'))
    * (BASE_COMPRIMENTO_BUSCA[unidade] || 1);
}
function dimensaoCasaBusca(token, palavra) {
  const a = partesDimensaoBusca(palavra);
  const b = partesDimensaoBusca(token);
  if (!a || !b || a.lados.length > b.lados.length) return false;
  // Dimensão parcial casa com a dimensão maior que contém os lados
  // procurados: "40x25" acha o aquário "40X25X25" e "30x38" acha o
  // vaso "30X38X38" — quem digita dois lados não pode ficar sem o
  // produto porque o catálogo escreveu os três. A ordem dos lados
  // não manda ("tapete 65x50" é o tapete 50x65 virado), mas cada
  // lado procurado consome um lado do produto: "25x25" casa com
  // 40x25x25 e "40x40" não. Dimensão procurada com MAIS lados que
  // a do produto não casa (40x25x25 não é o tapete 40x25).
  // Com/sem unidade é a mesma dimensão ("50x65" acha "50x65cm" e o
  // contrário, valor cru); com unidade dos dois lados, converte
  // ("50x65cm" é "500x650mm"). "2em1"/"2x1" continua exato: os
  // dois lados precisam estar no produto, então 2x1 não traz o
  // shampoo 10x1 nem o 5x1. Fórmula com hífen (10-10-10) nem
  // chega aqui: é token de hífen, não dimensão.
  const restantes = [...b.lados];
  return a.lados.every((lado) => {
    const indice = restantes.findIndex((outro) => {
      if (!a.unidade || !b.unidade) {
        return Math.abs(parseFloat(lado.replace(',', '.'))
          - parseFloat(outro.replace(',', '.'))) < 0.001;
      }
      return Math.abs(valorComprimentoBusca(lado, a.unidade)
        - valorComprimentoBusca(outro, b.unidade)) < 0.001;
    });
    if (indice < 0) return false;
    restantes.splice(indice, 1);
    return true;
  });
}
function tokenCasaPalavraBusca(token, palavra, totalPalavras = 2) {
  // 1 letra é tamanho exato sempre ("coleira g" não traz gramas);
  // unidade sozinha só vale com 2+ letras ("areia kg", "shampoo ml").
  if (palavra.length === 1) return token === palavra;
  if (UNIDADES_BUSCA.has(palavra)) {
    const medida = partesMedidaBusca(token);
    return token === palavra || (!!medida && medida.unidade === palavra);
  }
  if (/^\d+(,\d+)?$/.test(palavra)) {
    if (token === palavra) return true;
    const medida = partesMedidaBusca(token);
    if (medida && medida.numero === palavra) return true;
    // Número solto casa com o LADO da dimensão: "tapete 50" e
    // "tapete 65" acham o tapete gelado 50X65 (antes só achavam o
    // tapete higiênico de 50UN e o 65 achava zero), "aquario 40"
    // acha o aquário 40X25X25 e "colar 50" o colar 3,5X50CM. O
    // lado vale cru (agulha 40 é a de 1,2X40MM) e também em cm,
    // que é como o cliente lê tapete/aquário (dimensão sem unidade
    // é cm; lado em mm/m converte). Lado é exato: "tapete 5" não
    // casa com 50X65 e medida com unidade continua exata ("1kg"
    // não casa "10,1kg", ramo de baixo).
    const dim = partesDimensaoBusca(token);
    if (!dim) return false;
    const alvo = parseFloat(palavra.replace(',', '.'));
    return dim.lados.some((lado) => {
      const cru = parseFloat(lado.replace(',', '.'));
      const emCm = valorComprimentoBusca(lado, dim.unidade || 'cm') / 10;
      return Math.abs(cru - alvo) < 0.001 || Math.abs(emCm - alvo) < 0.001;
    });
  }
  if (partesDimensaoBusca(palavra)) {
    return dimensaoCasaBusca(token, palavra);
  }
  if (ehMedidaOuNumeroBusca(palavra)) {
    if (token === palavra) return true;
    // Medida de comprimento casa com o lado da dimensão: "50cm"
    // acha "3,5x50cm", "500mm" acha "50x65cm", "1cm" acha "10mm"
    // (pela equivalência abaixo) e o lado sem unidade vale cru.
    const dim = partesDimensaoBusca(token);
    const medidaPalavra = partesMedidaBusca(palavra);
    if (dim && medidaPalavra && BASE_COMPRIMENTO_BUSCA[medidaPalavra.unidade]) {
      const alvo = valorComprimentoBusca(medidaPalavra.numero, medidaPalavra.unidade);
      // Dimensão sem unidade no catálogo é cm ("40x50" do tapete):
      // "50cm"/"500mm" casam o lado, "1m" não casa o "2em1". Vale
      // para qualquer lado, inclusive o terceiro do aquário
      // 40X25X25 ("aquario 25cm" acha).
      const lados = dim.lados.map((lado) =>
        valorComprimentoBusca(lado, dim.unidade || 'cm'));
      if (lados.some((lado) => Math.abs(lado - alvo) < 0.001)) return true;
    }
    // Medida equivalente em outra unidade é a mesma medida:
    // "1000g" acha o "1kg", "0,5l" acha o "500ml", "2000ml" o "2l".
    const a = partesMedidaBusca(palavra);
    const b = partesMedidaBusca(token);
    if (!a || !b) return false;
    const base = { mg: 0.001, g: 1, kg: 1000, ml: 1, l: 1000, mm: 1, cm: 10, m: 1000 };
    if (!(a.unidade in base) || !(b.unidade in base)) return false;
    const familia = (u) => (u === 'ml' || u === 'l' ? 'volume'
      : (u === 'mm' || u === 'cm' || u === 'm' ? 'comprimento' : 'peso'));
    if (familia(a.unidade) !== familia(b.unidade)) return false;
    const va = parseFloat(a.numero.replace(',', '.')) * base[a.unidade];
    const vb = parseFloat(b.numero.replace(',', '.')) * base[b.unidade];
    return Math.abs(va - vb) < 0.001;
  }
  // Fórmula com hífen ("10-10-10") completa só casa exata:
  // "10-10-100" é outra fórmula, não o mesmo produto com dígito a
  // mais. Fórmula ainda incompleta na digitação ("10-10", "10-1")
  // casa como começo da sequência, para a sugestão ao vivo não
  // sumir no meio de digitar a fórmula.
  if (palavra.includes('-')) {
    if (token === palavra) return true;
    const partesPalavra = palavra.split('-');
    const partesToken = token.split('-');
    if (partesPalavra.length >= partesToken.length) return false;
    return partesPalavra.every((parte, i) =>
      i === partesPalavra.length - 1
        ? partesToken[i].startsWith(parte)
        : partesToken[i] === parte);
  }
  // Palavra terminada em número ("azicox2", "glicotonb12",
  // "racao10") não casa com token que continua em outro dígito
  // ("azicox20", "racao100kg" são outro produto), mas casa com a
  // unidade grudada depois do número ("racao10" acha "racao10kg",
  // junção de "ração 10kg"). Sem isso, a junção com número de um
  // lado enchia a busca de falso positivo pelo prefixo.
  if (/\d$/.test(palavra)) {
    return token === palavra
      || (token.startsWith(palavra) && !/\d/.test(token[palavra.length] || ''));
  }
  // "com"/"sem" são palavra inteira, não começo de palavra: "sem
  // cabo" não pode casar com SEMENTEIRA nem "com guizo" com
  // COMEDOURO/COMBO pelo prefixo — é o com/sem do "c/"/"s/" do
  // catálogo (ver tokensParaBusca) e a distinção com x sem é o
  // sentido da busca. "so" é o token interno do "S/O" da Royal
  // Canin: exato também, senão "urinary s/o" trazia SOFT/SOLUCAO
  // pelo começo da palavra.
  if (palavra === 'com' || palavra === 'sem' || palavra === 'so') {
    return token === palavra;
  }
  if (token.startsWith(palavra)) return true;
  // Diminutivo dos dois lados (ver basesDiminutivoBusca):
  // "coleirinha" casa com o token "coleira" e "sapato" casa com o
  // token "sapatinho", sem alargar o começo de palavra acima.
  return diminutivoCasaBusca(token, palavra);
}
function correspondePalavraBusca(texto, palavra, totalPalavras = 2) {
  const tokens = Array.isArray(texto) ? texto : texto.split(' ').filter(Boolean);
  return tokens.some((token) => tokenCasaPalavraBusca(token, palavra, totalPalavras));
}
// Apelidos que o cliente usa para a categoria: quem procura "remédios"
// quer a Saúde e Veterinária (é até o texto do banner "Ver remédios"),
// mesmo sem nenhum produto com essa palavra no nome/descrição.
const APELIDOS_BUSCA_CATEGORIA = {
  'Saúde e Veterinária': 'remedio medicamento',
};
// Quem digita "promoção", "ofertas" ou "desconto" quer ver as
// ofertas, não um produto com essa palavra no nome (achava 0/1/0 e
// ainda sugeria "proteção"/"descanso"). O termo vira o filtro de
// promoções (promocao=1) e sai da busca: sozinho, abre as ofertas
// por maior desconto; acompanhado ("ração em promoção"), filtra as
// promoções pela palavra que sobrou. Plural já singulariza antes
// ("promoções" -> "promocao", "ofertas" -> "oferta").
const TERMOS_PROMOCAO_BUSCA = new Set(['promocao', 'oferta', 'desconto']);

// ---------------------------------------------------------------------------
// Catálogo leve: índice em memória + página como padrão.
// Antes, cada busca varria o catálogo inteiro no banco, remontando o
// texto de busca de milhares de produtos a cada tecla, e pedir
// /api/produtos sem página devolvia o catálogo todo (~1,7 MB) para
// qualquer um baixar. Agora o servidor mantém um índice pronto
// (produto + texto de busca já normalizado, em ordem alfabética
// pt-BR) e só o reconstrói quando algo muda de verdade: a impressão
// digital é contagem + soma das versões dos produtos (toda edição,
// baixa/devolução de estoque, importação e foto atualizada sobem a
// versão) + categorias. A resposta continua paginada — sem pedir
// página, vem a primeira página, nunca o catálogo inteiro.
// ---------------------------------------------------------------------------
let cacheCatalogo = null;
function catalogoIndexado() {
  const resumo = db.prepare(
    `SELECT COUNT(*) AS total, COALESCE(SUM(versao), 0) AS soma_versao,
            COALESCE(MAX(id), 0) AS maior_id,
            COALESCE(SUM(CASE WHEN preco_promocional IS NOT NULL
              THEN 1 ELSE 0 END), 0) AS promos,
            COALESCE(SUM(CAST(COALESCE(preco_promocional, 0) * 100
              AS INTEGER)), 0) AS promos_centavos
     FROM produtos`).get();
  const cats = db.prepare('SELECT id, nome, slug, icone, ordem FROM categorias ORDER BY id').all();
  // As opções entram na impressão digital: promoção/estoque de opção
  // muda filtro de ofertas, desconto e "esgotado" das seções mesmo
  // sem a versão do produto mudar por outro caminho.
  const resumoVariantes = db.prepare(
    `SELECT COUNT(*) AS total, COALESCE(SUM(estoque), 0) AS estoque,
            COALESCE(SUM(CAST(preco * 100 AS INTEGER)), 0) AS precos,
            COALESCE(SUM(CAST(COALESCE(preco_promocional, 0) * 100 AS INTEGER)), 0) AS promos,
            COALESCE(MAX(id), 0) AS maior_id FROM variantes`).get();
  // Promoção do PRODUTO entra na impressão: limparPromocoesVencidas
  // apaga a vencida sem subir versão (de propósito), e sem isto a
  // lista do lojista mostrava "promoção encerrada" para sempre.
  const chave = `${resumo.total}|${resumo.soma_versao}|${resumo.maior_id}|`
    + `${resumo.promos}|${resumo.promos_centavos}|`
    + `${resumoVariantes.total}|${resumoVariantes.estoque}|${resumoVariantes.precos}|`
    + `${resumoVariantes.promos}|${resumoVariantes.maior_id}|`
    + cats.map((c) => `${c.id}:${c.nome}:${c.slug || ''}:${c.icone || ''}:${c.ordem ?? ''}`).join(';');
  if (cacheCatalogo && cacheCatalogo.chave === chave) return cacheCatalogo.entradas;
  const comparadorNome = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true });
  const variantesPorProduto = new Map();
  for (const v of db.prepare(
    `SELECT id, produto_id, rotulo, preco, preco_promocional,
            promo_inicio, promo_fim, estoque
     FROM variantes ORDER BY produto_id, ordem, id`).all()) {
    if (!variantesPorProduto.has(v.produto_id)) variantesPorProduto.set(v.produto_id, []);
    variantesPorProduto.get(v.produto_id).push(v);
  }
  const entradas = db.prepare(
    `SELECT p.*, c.nome AS categoria_nome
     FROM produtos p LEFT JOIN categorias c ON c.id = p.categoria_id`
  ).all()
    .sort((a, b) => comparadorNome.compare(String(a.nome), String(b.nome)) || a.id - b.id)
    .map((p) => {
      // Índice por campo, para a relevância saber onde cada palavra
      // casou: nome, depois descrição (com o rótulo das opções, que
      // também é achável: "15kg", "Amarela 37") e só então a
      // categoria/apelido. Cada campo leva as junções de palavras
      // vizinhas ("royalcanin" acha "ROYAL CANIN").
      // Junção do nome só casa EXATA (igual à da descrição): por
      // prefixo, "coleiraa" (letra sobrando) casava com a junção
      // "coleiraazul" e trazia 2 produtos em vez de sugerir a
      // correção. Marca junta digitada inteira continua achando.
      const tokensNome = tokensBuscaIndexados(p.nome, false);
      const juncoesNome = juncoesBuscaDe(p.nome);
      // Junção da DESCRIÇÃO só casa exata, nunca por prefixo:
      // "ração ou água" virava "racaoou" e a busca "raçãoo"
      // (erro de digitação) trazia comedouro em primeiro.
      const tokensDescricao = [...new Set([
        ...tokensBuscaIndexados(p.descricao || '', false),
        ...(variantesPorProduto.get(p.id) || [])
          .flatMap((v) => tokensBuscaIndexados(v.rotulo)),
      ])];
      const juncoesDescricao = juncoesBuscaDe(p.descricao || '');
      const juncoesCategoria = juncoesBuscaDe(
        `${p.categoria_nome || ''} ${APELIDOS_BUSCA_CATEGORIA[p.categoria_nome] || ''}`);
      const tokensCategoria = tokensBuscaIndexados(
        `${p.categoria_nome || ''} ${APELIDOS_BUSCA_CATEGORIA[p.categoria_nome] || ''}`, false);
      return {
        p,
        variantes: variantesPorProduto.get(p.id) || [],
        inicioNomeJunto: inicioJuntoBusca(p.nome),
        tokensNome,
        juncoesNome,
        tokensDescricao,
        juncoesDescricao: [...juncoesDescricao, ...juncoesCategoria],
        tokensCategoria,
        tokensBusca: [...tokensNome, ...tokensDescricao, ...tokensCategoria],
      };
    });
  cacheCatalogo = { chave, entradas };
  return entradas;
}
// Variações de vários produtos numa consulta só (a página inteira),
// em vez de uma consulta por produto da página.
function variantesDeProdutos(ids) {
  const porProduto = new Map(ids.map((id) => [id, []]));
  if (!ids.length) return porProduto;
  const linhas = db.prepare(
    `SELECT id, produto_id, rotulo, preco, preco_promocional,
            promo_inicio, promo_fim, estoque FROM variantes
     WHERE produto_id IN (${ids.map(() => '?').join(',')})
     ORDER BY produto_id, ordem, id`
  ).all(...ids);
  for (const v of linhas) {
    if (porProduto.has(v.produto_id)) porProduto.get(v.produto_id).push(v);
  }
  return porProduto;
}
function entradasComOpcoes(entradas, agora, publico = false) {
  const variantes = variantesDeProdutos(entradas.map((e) => e.p.id));
  return entradas.map((e) => montarProduto(e.p, variantes.get(e.p.id) || [], agora, publico));
}

// Relevância da busca: palavra inteira no nome vem antes de quem
// só casa pelo começo de outra palavra — "cola" é a MOSCAWAY COLA,
// não os COLAR, e "mel" é o BISCOITO ... MEL, não os MELOXI, mesmo
// com o prefixo abrindo o nome e a palavra inteira no meio dele.
// Dentro da palavra inteira e dentro do prefixo vale a ordem de
// sempre: quem tem o termo no começo do nome primeiro, depois quem
// tem no nome, depois quem casou pela descrição/opções e só então
// quem só casou pela categoria/apelido. Sem isso, a ordem
// alfabética enterrava o produto procurado atrás de quem só estava
// na categoria ("ração cachorro" sugeria 8 ALCON de "Rações para
// Outros Animais", sem nenhuma ração de cachorro; "coleira"
// começava por ARGOLA). Dentro de cada grupo, quem dá para comprar
// vem antes de quem está esgotado (as 8 sugestões de "coleira" já
// foram todas esgotadas, com dezenas disponíveis atrás) e depois
// vale a ordem alfabética de sempre; em ofertas, o maior desconto
// desempata dentro do grupo. A chave reserva do cursor do
// "Mostrar mais" usa esta mesma função (vitrine e painel), então
// a paginação por instantâneo continua na ordem mostrada.
// Palavra inteira é o token igual ao termo já normalizado dos dois
// lados (singular, sinônimo e gênero já viram o mesmo token no
// índice: "coleiras"/"cachorro"/"castrada" casam exatos), o
// diminutivo da mesma palavra ("sapato" no SAPATINHO, "coleirinha"
// na COLEIRA — palavra de verdade, não prefixo de outra) e o
// casamento que já é exato por natureza: medida equivalente
// ("1000g" no 1KG), número na medida ("15" no 15KG), unidade
// sozinha ("kg" no 15KG) e dimensão com todos os lados ("50x65"
// no 50X65CM, mas não no 50X65X30, que é dimensão maior). Fórmula
// com hífen ainda incompleta ("10-10" no 10-10-10) e palavra
// terminada em número com continuação ("racao10" no RACAO10KG)
// continuam valendo como prefixo, igual ao casamento da busca.
function tokenExatoPalavraBusca(token, palavra) {
  if (token === palavra) return true;
  if (diminutivoCasaBusca(token, palavra)) return true;
  if (palavra.length === 1) return false;
  if (UNIDADES_BUSCA.has(palavra) || /^\d+(,\d+)?$/.test(palavra)
    || ehMedidaOuNumeroBusca(palavra)) {
    return tokenCasaPalavraBusca(token, palavra);
  }
  const dimensao = partesDimensaoBusca(palavra);
  if (dimensao) {
    const doToken = partesDimensaoBusca(token);
    return !!doToken && doToken.lados.length === dimensao.lados.length
      && dimensaoCasaBusca(token, palavra);
  }
  return false;
}
function relevanciaBusca(entrada, palavras) {
  const tokensNome = entrada.tokensNome;
  // Nome começando pelo termo procurado (na busca de várias palavras,
  // a primeira abre o nome e as outras aparecem nele): "RACAO
  // BASICA" antes de "BRINQUEDO RACAO". Medida e tamanho de 1 letra
  // só contam exatos, igual ao casamento da busca.
  const comecaComTermo = tokensNome.length > 0
    && (tokenCasaPalavraBusca(tokensNome[0], palavras[0], palavras.length)
      // Marca junta abrindo o nome: "royalcanin" em "ROYAL CANIN ...".
      || (palavras[0].length >= 4
        && entrada.inicioNomeJunto.some((junto) => junto === palavras[0])))
    && palavras.slice(1).every((palavra) =>
      correspondePalavraBusca(tokensNome, palavra, palavras.length));
  // Todas as palavras procuradas como palavra inteira no nome
  // (marca junta no meio do nome também conta, igual ao grupo do
  // nome abaixo). Na busca de várias palavras, uma só pelo prefixo
  // já tira do grupo da palavra inteira: "COLA MELOXI" não passa
  // na frente de quem tem "cola" e "mel" inteiros no nome.
  const todasExatasNoNome = palavras.every((palavra) =>
    tokensNome.some((token) => tokenExatoPalavraBusca(token, palavra))
      || (entrada.juncoesNome || []).includes(palavra));
  const comecaExato = todasExatasNoNome && tokensNome.length > 0
    && (tokenExatoPalavraBusca(tokensNome[0], palavras[0])
      || (palavras[0].length >= 4
        && entrada.inicioNomeJunto.some((junto) => junto === palavras[0])));
  if (comecaExato) return 0;
  if (todasExatasNoNome) return 1;
  if (comecaComTermo) return 2;
  if (palavras.every((palavra) =>
    correspondePalavraBusca(tokensNome, palavra, palavras.length)
      || (entrada.juncoesNome || []).includes(palavra))) return 3;
  // Nome + descrição/opções fecham a busca sem precisar da
  // categoria: é quem fala do assunto, antes de quem só está
  // pendurado na categoria certa.
  const nomeEDescricao = [...tokensNome, ...entrada.tokensDescricao];
  if (palavras.every((palavra) =>
    correspondePalavraBusca(nomeEDescricao, palavra, palavras.length))) return 4;
  return 5;
}
function ordenarPorRelevancia(entradas, palavras, desempate = null) {
  return entradas
    .map((entrada, posicao) => ({
      entrada, posicao,
      grupo: relevanciaBusca(entrada, palavras),
      esgotado: produtoEsgotado(entrada.p, entrada.variantes) ? 1 : 0,
    }))
    .sort((a, b) => a.grupo - b.grupo
      || a.esgotado - b.esgotado
      || (desempate ? desempate(a.entrada, b.entrada) : 0)
      || a.posicao - b.posicao)
    .map(({ entrada }) => entrada);
}

// Correção de digitação a 1 edição (troca, falta, sobra ou
// transposição de letras vizinhas) contra o vocabulário do
// catálogo ativo. Só sugere se a busca corrigida acha produto.
function distanciaEdicao1(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  if (a === b) return false;
  let i = 0; let j = 0; let diferencas = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    diferencas++;
    if (diferencas > 1) return false;
    if (a.length === b.length) {
      // Transposição de vizinhas conta como 1 erro ("rcao"/"racao"
      // já é falta; "coleirra" é sobra; "goldem" é troca).
      if (a[i + 1] === b[j] && a[i] === b[j + 1]) { i += 2; j += 2; continue; }
      i++; j++;
    } else if (a.length > b.length) i++;
    else j++;
  }
  return diferencas + (a.length - i) + (b.length - j) <= 1;
}
function distanciaEdicaoMax2(a, b) {
  // Levenshtein com teto 2, só para palavra longa ("cachoroo" ->
  // "cachorro" são 2 edições: falta um r e sobra um o).
  if (Math.abs(a.length - b.length) > 2) return false;
  let anterior = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const atual = [i];
    let minimo = i;
    for (let j = 1; j <= b.length; j++) {
      atual[j] = Math.min(anterior[j] + 1, atual[j - 1] + 1,
        anterior[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      minimo = Math.min(minimo, atual[j]);
    }
    if (minimo > 2) return false;
    anterior = atual;
  }
  return anterior[b.length] <= 2 && anterior[b.length] > 0;
}
// Vocabulário da sugestão ("você quis dizer") guardado junto do
// índice: remontar a cada busca com erro de digitação custava
// ~26 ms de processo único por pedido. Só remonta quando a
// impressão digital do catálogo muda.
let cacheVocabularioBusca = null;
function vocabularioBusca(ativas) {
  const chave = cacheCatalogo ? cacheCatalogo.chave : '';
  if (cacheVocabularioBusca && cacheVocabularioBusca.chave === chave) {
    return cacheVocabularioBusca.vocabulario;
  }
  const vocabulario = new Map(); // palavra -> quantos produtos
  for (const e of ativas) {
    for (const t of new Set([...e.tokensNome, ...e.tokensDescricao])) {
      // "pastadente" é token interno da frase "pasta de dente":
      // nunca pode aparecer como sugestão "você quis dizer".
      if (t !== 'pastadente' && /^[a-z]{4,}$/.test(t)) {
        vocabulario.set(t, (vocabulario.get(t) || 0) + 1);
      }
    }
  }
  // Apelido de sinônimo também é candidata: o índice guarda "cao",
  // mas quem digita "cachoroo" precisa ouvir "cachorro".
  const tokensTodos = new Set(ativas.flatMap(
    (e) => [...e.tokensNome, ...e.tokensDescricao]));
  for (const [apelido, canonico] of Object.entries(SINONIMOS_BUSCA)) {
    // Canônico curto ("cao") não entra no vocabulário de 4+ letras,
    // mas o apelido ("cachorro") precisa ser candidata mesmo assim.
    // Apelido curto também fica fora, igual aos tokens: "cat"/"dog"/
    // "boi" a 1 edição de palavra curta de verdade ("cao") faziam a
    // busca de cão sugerir "você quis dizer cat?" e clicar levava
    // para produto de gato. Quem digita o apelido curto já cai no
    // canônico pelo sinônimo, sem precisar da sugestão.
    if (/^[a-z]{4,}$/.test(apelido)
        && tokensTodos.has(canonico) && !vocabulario.has(apelido)) {
      vocabulario.set(apelido, vocabulario.get(canonico) || 1);
    }
  }
  cacheVocabularioBusca = { chave, vocabulario };
  return vocabulario;
}
function sugerirCorrecaoBusca(palavras) {
  const ativas = catalogoIndexado().filter((e) => e.p.ativo === 1);
  const vocabulario = vocabularioBusca(ativas);
  const corrigidas = [];
  let mudou = false;
  for (const palavra of palavras) {
    // Palavra que existe no catálogo como está não é erro de
    // digitação, mesmo curta e fora do vocabulário de 4+ letras:
    // "cao" (de "cão") com 1-2 resultados sugeria correção para
    // palavra vizinha em vez de reconhecer o termo exato. Token de
    // nome/descrição/opção/categoria conta, igual à junção exata.
    const casaExata = ativas.some((e) => e.tokensBusca.includes(palavra)
      || (e.juncoesNome || []).includes(palavra)
      || (e.juncoesDescricao || []).includes(palavra));
    if (!/^[a-z]{3,}$/.test(palavra) || vocabulario.has(palavra) || casaExata) {
      corrigidas.push(palavra); continue;
    }
    let melhor = null; let melhorNota = -1;
    for (const [candidata, frequencia] of vocabulario) {
      if (Math.abs(candidata.length - palavra.length) > 2) continue;
      const perto = distanciaEdicao1(palavra, candidata)
        || (palavra.length >= 8 && distanciaEdicaoMax2(palavra, candidata))
        // "pedigri" -> "pedigree": fim trocado em palavra longa.
        || (palavra.length >= 6 && candidata.startsWith(palavra.slice(0, -1)));
      if (!perto) continue;
      // Mesma inicial e palavra comum do catálogo vencem:
      // "rcao" sugere "racao" (não "acao"), "goldem" -> "golden".
      let prefixo = 0;
      while (prefixo < Math.min(palavra.length, candidata.length)
        && palavra[prefixo] === candidata[prefixo]) prefixo++;
      const nota = prefixo * 100000 + Math.min(frequencia, 9999);
      if (nota > melhorNota) { melhorNota = nota; melhor = candidata; }
    }
    if (!melhor) return null;
    corrigidas.push(melhor); mudou = true;
  }
  if (!mudou) return null;
  const corrigidasBusca = palavrasDaBusca(corrigidas.join(' '));
  const acha = ativas.some((e) => corrigidasBusca
    .every((p) => correspondePalavraBusca(e.tokensBusca, p, corrigidasBusca.length)
      || (e.juncoesNome || []).includes(p)
      || (e.juncoesDescricao || []).includes(p)));
  return acha ? corrigidas.join(' ') : null;
}

// Teto generoso por rede na leitura pública (grade/busca/seções da
// home, lote do carrinho, config, categorias e detalhe do produto
// — um contador só para todas): dezenas de pedidos por segundo de
// um endereço só deixavam a loja lenta para todo mundo, sem login.
// 300 por minuto é muito acima do uso de verdade (digitar na busca
// com sugestões, família inteira no mesmo Wi-Fi) e corta o flood.
const MAX_LEITURA_PESADA_IP_MINUTO = 300;
const leiturasPesadasPorIp = new Map(); // ip -> [instantes]
function leituraPesadaBloqueada(req, res) {
  const agora = Date.now();
  const ip = ipAgrupadoDaRequisicao(req);
  const recentes = (leiturasPesadasPorIp.get(ip) || [])
    .filter((t) => agora - t < 60 * 1000);
  if (recentes.length >= MAX_LEITURA_PESADA_IP_MINUTO) {
    leiturasPesadasPorIp.set(ip, recentes);
    res.set('Retry-After', '60');
    erro(res, 429, 'Muitas consultas seguidas desta rede. Espere um instante e tente de novo.');
    return true;
  }
  recentes.push(agora);
  leiturasPesadasPorIp.set(ip, recentes);
  if (leiturasPesadasPorIp.size > 5000) {
    for (const [k, v] of leiturasPesadasPorIp) {
      if (!v.length || agora - v[v.length - 1] >= 60 * 1000) {
        leiturasPesadasPorIp.delete(k);
      }
    }
    while (leiturasPesadasPorIp.size > 5000) {
      leiturasPesadasPorIp.delete(leiturasPesadasPorIp.keys().next().value);
    }
  }
  return false;
}

app.get('/api/produtos', (req, res) => {
  // Toda a grade pública conta no teto, não só busca/seções:
  // promocao=1 e a grade comum (categoria, "Ver produtos") fazem o
  // mesmo trabalho de filtrar/ordenar o catálogo e contornavam o
  // limite de 300/min. Uso de verdade fica muito abaixo disso.
  if (leituraPesadaBloqueada(req, res)) return;
  limparPromocoesVencidas();
  const { busca = '', categoria = '', promocao = '', limite = '', secoes = '', depois_de = '' } = req.query;
  if (![busca, categoria, promocao, limite, secoes, depois_de].every(ehTexto)
      || (depois_de !== '' && depois_de.length > 500
        || (depois_de !== '' && !/^\d+$/.test(depois_de)
          && !/^[A-Za-z0-9_-]+$/.test(depois_de)))
      || busca.length > 200
      || !['', '1'].includes(promocao) || !['', '1'].includes(secoes)) {
    return erro(res, 400, 'Busca inválida. Encurte o termo e tente de novo.');
  }
  const problemaPag = problemaPaginacao(req);
  if (problemaPag) return erro(res, 400, problemaPag);
  // Parâmetro inválido é erro claro, nunca o catálogo inteiro disfarçado
  // de resposta: categoria=abc ou limite=-5 não podem virar "tudo".
  if (limite !== '' && (!/^\d+$/.test(String(limite)) || Number(limite) < 1)) {
    return erro(res, 400, 'Limite de produtos inválido.');
  }
  let idsCategorias = null;
  if (categoria && categoria !== 'sem') {
    // Uma categoria ("3") ou várias juntas ("1,2,4", o banner de rações
    // mostra cães, gatos e outros animais de uma vez). Teto de 50 ids
    // por chamada, igual ao protótipo (categoryIds): a tela manda no
    // máximo as categorias de um tema.
    const ids = String(categoria).split(',').map(Number);
    if (ids.length > 50
        || ids.some((n) => !Number.isInteger(n) || n < 1)) {
      return erro(res, 400, 'Categoria inválida.');
    }
    idsCategorias = new Set(ids);
  }
  const agora = agoraLocal();
  // Índice em memória, já em ordem alfabética pt-BR (igual ao
  // protótipo): filtrar aqui não varre o banco nem remonta texto de
  // busca; só a página que vai na resposta ganha as opções.
  let entradas = catalogoIndexado().filter((e) => e.p.ativo === 1);
  if (categoria === 'sem') {
    entradas = entradas.filter((e) => e.p.categoria_id == null);
  } else if (idsCategorias) {
    entradas = entradas.filter((e) => idsCategorias.has(e.p.categoria_id));
  }
  const palavrasDigitadas = palavrasDaBusca(busca);
  // Termo de promoção na busca liga o filtro de ofertas e sai das
  // palavras procuradas (ver TERMOS_PROMOCAO_BUSCA): "promoção"
  // sozinho é a grade de ofertas, não busca sem palavra válida.
  const promocaoEfetiva = promocao === '1'
    || palavrasDigitadas.some((palavra) => TERMOS_PROMOCAO_BUSCA.has(palavra));
  const palavras = palavrasDigitadas
    .filter((palavra) => !TERMOS_PROMOCAO_BUSCA.has(palavra));
  // Busca só com palavra de ligação, símbolo ou letra solta de
  // ligação ("para", "de", "!!!", "a") não tem palavra para
  // procurar: é nenhum resultado, nunca o catálogo inteiro despejado
  // como se fosse resposta. A tela recebe o aviso para explicar.
  const buscaSemPalavraValida = !!String(busca).trim()
    && !palavrasDigitadas.length;
  if (buscaSemPalavraValida) {
    entradas = [];
  } else if (palavras.length) {
    entradas = entradas.filter((e) => palavras
      .every((palavra) => correspondePalavraBusca(e.tokensBusca, palavra, palavras.length)
        || (e.juncoesNome || []).includes(palavra)
        || (e.juncoesDescricao || []).includes(palavra)));
  }
  // promocao=1 (ou termo de promoção digitado na busca): só os
  // produtos em promoção neste momento (a janela agendada é
  // respeitada aqui, no servidor).
  // Maior desconto primeiro: "Melhores Promoções" é ordenada pelo
  // tamanho do desconto, não pela ordem de cadastro.
  // Desconto e "em promoção" consideram a promoção própria da opção
  // (com estoque) e, sem opções, a do produto — o mesmo cálculo do
  // cartão, para a oferta da opção aparecer em ofertas/sugestões.
  const descontoEntrada = (e) => descontoRealDoProduto(e.p, e.variantes, agora);
  const emPromoAgora = (e) => montarProduto(e.p, e.variantes, agora).em_promocao;
  const porDesconto = (a, b) => descontoEntrada(b) - descontoEntrada(a) || b.p.id - a.p.id;
  if (promocaoEfetiva) {
    entradas = entradas.filter(emPromoAgora);
    // Com busca, a relevância manda e o desconto desempata dentro do
    // grupo; sem busca, "Melhores Promoções" é maior desconto primeiro.
    entradas = palavras.length
      ? ordenarPorRelevancia(entradas, palavras, porDesconto)
      : entradas.sort(porDesconto);
  } else if (palavras.length && secoes !== '1') {
    entradas = ordenarPorRelevancia(entradas, palavras);
  } else if (secoes !== '1') {
    // Grade sem busca (categoria, tema de banner, "Ver produtos"):
    // quem dá para comprar vem antes do esgotado, igual às seções
    // da home e à busca — a ordem alfabética continua dentro de
    // cada grupo (a lista já vem alfabética e a ordenação é estável).
    entradas = entradas
      .map((e, posicao) => ({ e, posicao, esgotado: produtoEsgotado(e.p, e.variantes) ? 1 : 0 }))
      .sort((a, b) => a.esgotado - b.esgotado || a.posicao - b.posicao)
      .map(({ e }) => e);
  }
  // secoes=1: página inicial pronta do servidor — promoções e uma seção
  // por categoria com os 4 primeiros e o total de cada uma. A home não
  // baixa mais o catálogo inteiro só para desenhar as seções.
  if (secoes === '1') {
    // Nas seções da home, esgotado nunca ocupa a vitrine na frente de
    // quem tem estoque: dentro de cada seção (e nas promoções, depois
    // do maior desconto), quem tem estoque vem primeiro e o esgotado
    // só aparece se sobrar lugar. A ordem alfabética continua valendo
    // dentro de cada grupo. Prévia de promoções: 8 produtos.
    const comEstoquePrimeiro = (lista) => lista
      .map((e, posicao) => ({ e, posicao, esgotado: produtoEsgotado(e.p, e.variantes) ? 1 : 0 }))
      .sort((a, b) => a.esgotado - b.esgotado || a.posicao - b.posicao)
      .map(({ e }) => e);
    const promos = comEstoquePrimeiro(entradas.filter(emPromoAgora).sort(porDesconto));
    const cats = categoriasNaOrdemDaVitrine();
    const semCategoria = comEstoquePrimeiro(
      entradas.filter((e) => e.p.categoria_id == null));
    return res.json({
      total: entradas.length,
      promocoes: { total: promos.length, produtos: entradasComOpcoes(promos.slice(0, 8), agora, true) },
      categorias: cats.map((c) => {
        const itens = comEstoquePrimeiro(
          entradas.filter((e) => String(e.p.categoria_id) === String(c.id)));
        return {
          id: c.id, nome: c.nome, slug: c.slug, icone: c.icone, ordem: c.ordem,
          total: itens.length,
          produtos: entradasComOpcoes(itens.slice(0, 4), agora, true),
        };
      }).filter((c) => c.total > 0),
      sem_categoria: {
        total: semCategoria.length,
        produtos: entradasComOpcoes(semCategoria.slice(0, 4), agora, true),
      },
    });
  }
  // limite=N: devolve só os primeiros N (as sugestões da busca ao vivo
  // pedem 8, para não baixar centenas de produtos a cada tecla).
  // Teto de 60, igual ao protótipo; por_pagina continua cortando em
  // 100 (a tela pede 48 na vitrine e 60 no painel do lojista).
  const teto = Number(limite);
  if (Number.isFinite(teto) && teto > 0) {
    return res.json(entradasComOpcoes(entradas.slice(0, Math.min(teto, 60)), agora, true));
  }
  // Sem página pedida, vem a primeira página — o catálogo inteiro
  // nunca é a resposta padrão.
  const pag = lerPaginacao(req, 48) || { pagina: 1, porPagina: 48 };
  // Cursor do "Mostrar mais" por instantâneo da ordem (ver
  // paginarComCursorPagina): item que muda de grupo de estoque
  // entre páginas não é pulado nem repetido. A chave reserva que
  // o cursor carrega para o caso de o instantâneo vencer NÃO tem
  // o grupo de estoque — relevância/desconto/nome/id, na ordem
  // desta lista. Nome cortado em 60 letras só na chave reserva,
  // para o cursor nunca passar do teto de depois_de.
  const chaveReserva = (e) => {
    if (promocaoEfetiva && !palavras.length) {
      return [-descontoEntrada(e), -e.p.id];
    }
    if (palavras.length) {
      return [relevanciaBusca(e, palavras),
        promocaoEfetiva ? -descontoEntrada(e) : 0,
        promocaoEfetiva ? -e.p.id : 0,
        String(e.p.nome).slice(0, 60), e.p.id];
    }
    return [String(e.p.nome).slice(0, 60), e.p.id];
  };
  // Cursor antigo (array com o grupo de estoque) vira chave
  // reserva tirando esse grupo: busca tinha 6 campos
  // [relevância, esgotado, desconto, id, nome, id], grade sem
  // busca 3 [esgotado, nome, id] e ofertas 2 [-desconto, -id].
  const converterLegado = (chave) => {
    if (chave.length === 6) {
      return [chave[0], chave[2], chave[3],
        String(chave[4]).slice(0, 60), chave[5]];
    }
    if (chave.length === 3) return [String(chave[1]).slice(0, 60), chave[2]];
    return chave;
  };
  const paginaVitrine = paginarComCursorPagina({
    entradas, pag, cursorBruto: depois_de || null,
    assinatura: JSON.stringify(
      ['vitrine', palavras.join(' '), categoria, promocaoEfetiva]),
    chaveReserva, converterLegado, cursorIdLegado: true,
  });
  if (paginaVitrine.erroCursor) {
    return erro(res, 400, 'Página inválida. Recarregue a lista e tente de novo.');
  }
  const { fatia, cursorProxima } = paginaVitrine;
  // Erro de digitação de 1 letra não pode zerar a busca sem saída:
  // sem resultado, sugere a palavra do catálogo a 1 edição de
  // distância ("rcao" -> "racao", "wiskas" -> "whiskas") quando a
  // busca corrigida encontra produto. A tela mostra "Você quis
  // dizer?" clicável; nada é trocado em silêncio.
  let sugestaoBusca = null;
  if (entradas.length <= 2 && palavras.length && !buscaSemPalavraValida) {
    // Pouquíssimo resultado também pode ser letra sobrando
    // ("coleiraa" achando 1-2): sugere a correção junto, sem
    // esconder o que achou.
    sugestaoBusca = sugerirCorrecaoBusca(palavras);
    if (sugestaoBusca === palavras.join(' ')) sugestaoBusca = null;
  }
  return res.json(envelopePagina(
    'produtos', entradasComOpcoes(fatia, agora, true),
    entradas.length, pag,
    {
      ...(cursorProxima ? { cursor_proxima: cursorProxima } : {}),
      ...(buscaSemPalavraValida ? { busca_sem_palavra_valida: true } : {}),
      ...(sugestaoBusca ? { voce_quis_dizer: sugestaoBusca } : {}),
    }));
});

app.get('/api/produtos/:id', (req, res) => {
  if (leituraPesadaBloqueada(req, res)) return;
  limparPromocoesVencidas();
  const linha = db.prepare(
    `SELECT p.*, c.nome AS categoria_nome
     FROM produtos p LEFT JOIN categorias c ON c.id = p.categoria_id
     WHERE p.id = ?`
  ).get(req.params.id);
  if (!linha || linha.ativo !== 1) return erro(res, 404, 'Produto não encontrado.');
  res.json(comVariantes(linha, undefined, true));
});

// Conferência do carrinho em lote (igual ao protótipo): a tela manda
// os ids dos itens e recebe de uma vez os produtos atuais, com
// opções/preço/estoque, em vez de uma requisição por produto a cada
// abertura/checkout/confirmação. Id que não existe ou está fora do
// ar volta em nao_encontrados — é a confirmação de que saiu do ar;
// falha da requisição inteira a tela trata como passageira e mantém
// o carrinho. Teto de 100 ids por chamada, igual ao protótipo e ao
// máximo de itens diferentes do carrinho/pedido (a tela manda o
// carrinho inteiro, que nunca passa de 100); id inválido é erro
// claro. Lote vazio (ids: []) é sucesso com as listas vazias,
// igual ao protótipo — conferir nada não é erro.
app.post('/api/produtos/lote', (req, res) => {
  if (leituraPesadaBloqueada(req, res)) return;
  limparPromocoesVencidas();
  const idsBrutos = req.body && req.body.ids;
  if (!Array.isArray(idsBrutos) || idsBrutos.length > 100
    || idsBrutos.some((id) => !Number.isInteger(id) || id < 1)) {
    return erro(res, 400, 'Lista de produtos inválida para conferência.');
  }
  if (!idsBrutos.length) {
    return res.json({ produtos: [], nao_encontrados: [] });
  }
  const ids = [...new Set(idsBrutos)];
  // Inativo volta MARCADO (ativo=0), não some: o item do espelho do
  // carrinho fica indisponível e reaparece se reativar, em vez de a
  // conferência apagar o espelho. Só id inexistente é nao_encontrado.
  // Mas inativo volta SÓ com id+ativo (igual ao protótipo): nome,
  // preço, promoção e estoque de produto fora da vitrine não vazam
  // para quem varrer ids sem login.
  const linhas = db.prepare(
    `SELECT p.*, c.nome AS categoria_nome
     FROM produtos p LEFT JOIN categorias c ON c.id = p.categoria_id
     WHERE p.id IN (${ids.map(() => '?').join(',')})`
  ).all(...ids);
  const porId = new Map(linhas.map((linha) => [linha.id, linha]));
  const variantes = variantesDeProdutos(ids.filter((id) => porId.has(id)));
  const agora = agoraLocal();
  return res.json({
    produtos: ids.filter((id) => porId.has(id))
      .map((id) => (porId.get(id).ativo === 1
        ? montarProduto(porId.get(id), variantes.get(id) || [], agora, true)
        : { id, ativo: 0 })),
    nao_encontrados: ids.filter((id) => !porId.has(id)),
  });
});

// ---------------------------------------------------------------------------
// Conta do cliente: cadastro, login e "eu"
// ---------------------------------------------------------------------------
// Cadastro completo, sem exceção: nome, e-mail, celular, endereço,
// número, bairro, cidade, CEP e senha são todos obrigatórios (decisão
// do dono). O endereço/CEP é o de onde a pessoa mora — qualquer cidade
// vale; a entrega do pedido continua exigindo Muriaé no checkout. A
// mesma conferência vale ao salvar o perfil: conta antiga criada
// incompleta continua entrando e vendo tudo, mas só salva o perfil
// quando completar o que falta. Devolve a lista do que falta, com os
// nomes que a pessoa vê na tela, para a mensagem dizer exatamente o
// que preencher.
// Casa sem número: a caixinha "Sem número" marcada (sem_numero) dispensa
// o campo número no cadastro, no perfil e na entrega do checkout. O
// valor guardado é sempre "S/N", para pedido, painel e WhatsApp
// mostrarem a mesma coisa. Quem digitar S/N no campo também vale.
function semNumeroEndereco(dados) {
  if (!dados || typeof dados !== 'object') return false;
  if (dados.sem_numero === true) return true;
  // "S\u200b/N" digitado/colado também é S/N: o invisível sai
  // antes de comparar, igual ao número de verdade.
  return /^s\/?n$/i.test(numeroEnderecoLimpo(dados.numero));
}
function numeroEnderecoParaGuardar(dados) {
  // Grava o número já limpo (sem invisível, uma linha só), igual
  // no cadastro, no perfil e no pedido.
  return semNumeroEndereco(dados)
    ? 'S/N' : numeroEnderecoLimpo(dados && dados.numero);
}
// Tamanho máximo dos dados da pessoa, igual no cadastro e no perfil:
// campo gigante é recusado dizendo qual é o teto, em vez de gravado.
// Devolve { mensagem, campos } para a tela destacar o campo certo.
function problemaLimitesCliente(corpo, { incluirConta = false } = {}) {
  const dados = corpo && typeof corpo === 'object' ? corpo : {};
  const campos = [
    ['nome', 'nome', dados.nome, LIMITES.nomePessoa],
    ['endereço', 'endereco', dados.endereco, LIMITES.endereco],
    ['número', 'numero', dados.numero, LIMITES.numeroEndereco],
    ['complemento', 'complemento', dados.complemento, LIMITES.complemento],
    ['ponto de referência', 'ponto_referencia', dados.ponto_referencia, LIMITES.pontoReferencia],
    ['bairro', 'bairro', dados.bairro, LIMITES.bairro],
    ['cidade', 'cidade', dados.cidade, LIMITES.cidade],
  ];
  for (const [rotulo, campo, valor, limite] of campos) {
    // Grafemas do texto como ele é gravado (limpo, uma linha):
    // emoji conta 1 e espaço repetido/invisível colado não estoura
    // o teto de um nome/endereço que gravado cabe.
    const limpo = campo === 'numero'
      ? numeroEnderecoLimpo(valor)
      : campo === 'cidade' ? cidadeParaGuardar(valor)
        : textoUmaLinha(textoPerfil(valor));
    if (ehTexto(valor) && comprimentoVisivel(limpo) > limite) {
      return {
        mensagem: `O campo ${rotulo} precisa ter no máximo ${limite} caracteres.`,
        campos: [campo],
      };
    }
  }
  if (incluirConta && ehTexto(dados.email) && dados.email.trim().length > LIMITES.email) {
    return {
      mensagem: `O e-mail precisa ter no máximo ${LIMITES.email} caracteres.`,
      campos: ['email'],
    };
  }
  if (incluirConta && ehTexto(dados.senha) && dados.senha.length > LIMITES.senhaNova) {
    return { mensagem: MENSAGEM_SENHA_NOVA, campos: ['senha'] };
  }
  return null;
}
// Lista do que falta com o campo de cada item: o rótulo monta a
// mensagem, o campo diz à tela onde destacar/focar.
function camposClienteFaltandoDetalhado(corpo, { incluirConta = false } = {}) {
  const dados = corpo && typeof corpo === 'object' ? corpo : {};
  // Nome e endereço de verdade, com o mesmo rigor do pedido e da
  // equipe: nome "A"/"12345"/só emoji, rua "x", bairro "x" e número
  // "abc!!!" não viram conta — depois esse dado pré-preenche a
  // entrega e o motoboy não acha a casa.
  const campos = [
    ['nome', 'nome completo (pelo menos duas letras)', () => nomeEquipeValido(dados.nome)],
    ...(incluirConta ? [
      ['email', 'e-mail válido', () => emailValidoEntrada(dados.email)],
    ] : []),
    ['telefone', 'celular válido com DDD', () => !!telefoneCanonico(textoPerfil(dados.telefone))],
    ['endereco', 'endereço de verdade (rua/avenida)', () => ruaEntregaValida(dados.endereco)],
    ['numero', 'número válido (ou marque Sem número)', () => numeroEntregaValido(dados)],
    ['bairro', 'bairro de verdade', () => bairroEntregaValido(dados.bairro)],
    ['cidade', 'cidade de verdade (pelo menos duas letras)', () => cidadeValida(dados.cidade)],
    ['cep', 'CEP com 8 dígitos', () => cepValido(textoPerfil(dados.cep))],
    ...(incluirConta ? [
      ['senha', 'senha válida (pelo menos 6 caracteres, sem espaço nas pontas e não óbvia)', () => senhaNovaValida(dados.senha,
        { email: dados.email, telefone: dados.telefone })],
    ] : []),
  ];
  return campos.filter(([, , valido]) => !valido())
    .map(([campo, rotulo]) => ({ campo, rotulo }));
}
function mensagemCamposFaltando(inicio, faltando) {
  const lista = faltando.length === 1
    ? faltando[0]
    : `${faltando.slice(0, -1).join(', ')} e ${faltando[faltando.length - 1]}`;
  return `${inicio} falta preencher: ${lista}.`;
}

app.post('/api/auth/registro', async (req, res) => {
  const { nome, email, senha, telefone = '', endereco = '', numero = '', sem_numero = false, complemento = '', ponto_referencia = '', bairro = '', cidade = '', cep = '', uf = '' } = req.body;
  // Teto de cadastros que deram certo nesta rede, conferido antes de
  // olhar e-mail ou formulário: rede estourada recebe sempre o mesmo
  // 429 genérico, sem revelar se o e-mail já tem conta.
  if (bloqueadoPorSucessosRegistroCliente(req, res)) return;
  if (bloqueadoPorTentativas(req, res, 'registro-cliente', email,
    'Muitas tentativas de cadastro seguidas.')) return;
  if (bloqueadoPorTentativas(req, res, 'registro-cliente-ip', '',
    'Muitas tentativas de cadastro seguidas desta rede.')) return;
  if (![nome, email, telefone, endereco, numero, complemento, ponto_referencia, bairro, cidade, cep, uf].every(textoOpcionalValido)
    || typeof sem_numero !== 'boolean'
    || (senha != null && !ehTexto(senha))) {
    return erro(res, 400, 'Confira os dados informados e tente de novo.');
  }
  const problemaLimites = problemaLimitesCliente(req.body, { incluirConta: true });
  if (problemaLimites) {
    return erro(res, 400, problemaLimites.mensagem,
      { campos: problemaLimites.campos });
  }
  const faltando = camposClienteFaltandoDetalhado(req.body, { incluirConta: true });
  if (faltando.length) {
    return erro(res, 400,
      mensagemCamposFaltando('Para criar sua conta,',
        faltando.map((f) => f.rotulo)),
      { campos: faltando.map((f) => f.campo) });
  }
  const problemaEndereco = problemaCoerenciaEnderecoDetalhado({ cidade, cep, uf });
  if (problemaEndereco) {
    return erro(res, 400, problemaEndereco.mensagem,
      { campos: problemaEndereco.campos });
  }
  // Formulário incompleto corrigido campo a campo não conta como
  // falha. E-mail duplicado conta (é a tentativa de enumeração);
  // cadastro válido conta só no teto folgado de sucessos da rede e
  // NÃO limpa o contador de falhas dela — senão alternar duplicados
  // com um válido zerava a rede e a enumeração nunca tomava 429.
  const emailNormalizado = String(email).trim().toLowerCase();
  if (db.prepare('SELECT 1 FROM clientes WHERE email = ?').get(emailNormalizado)) {
    registrarFalhaTentativa(req, 'registro-cliente', email, 5, 15 * 60 * 1000);
    registrarFalhaTentativa(req, 'registro-cliente-ip', '', 20, 15 * 60 * 1000);
    return erro(res, 409, 'Já existe uma conta com este e-mail.',
      { campos: ['email'] });
  }
  // Reserva a vaga do teto de cadastros ANTES do hash: simultâneos
  // não furam o teto conferindo todos antes de qualquer registrar.
  const reservaRegistro = reservarSucessoRegistroCliente(req, res);
  if (reservaRegistro == null) return;
  let senhaHashRegistro;
  try {
    senhaHashRegistro = await hashSenha(senha, ipAgrupadoDaRequisicao(req));
  } catch (e) {
    liberarReservaRegistroCliente(req, reservaRegistro);
    if (e && e.filaCheia) return erro(res, 429, 'Muitas tentativas ao mesmo tempo. Tente de novo em instantes.');
    throw e;
  }
  let r;
  try {
    r = db.prepare(
      'INSERT INTO clientes (nome, email, senha_hash, telefone, endereco, numero, complemento, ponto_referencia, bairro, cidade, cep) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(textoUmaLinha(nome), emailNormalizado, senhaHashRegistro, telefoneCanonico(telefone) || '', textoUmaLinha(endereco), numeroEnderecoParaGuardar(req.body), textoUmaLinha(textoPerfil(complemento)), textoUmaLinha(textoPerfil(ponto_referencia)), textoUmaLinha(bairro), cidadeParaGuardar(cidade), cepDigitos(cep));
  } catch (e) {
    // Dois cadastros simultâneos com o mesmo e-mail: quem perde a
    // corrida ouve que é o e-mail, não um genérico.
    liberarReservaRegistroCliente(req, reservaRegistro);
    if (/UNIQUE constraint failed/i.test(e.message || '')) {
      registrarFalhaTentativa(req, 'registro-cliente', email, 5, 15 * 60 * 1000);
      registrarFalhaTentativa(req, 'registro-cliente-ip', '', 20, 15 * 60 * 1000);
      return erro(res, 409, 'Já existe uma conta com este e-mail.',
      { campos: ['email'] });
    }
    throw e;
  }
  // Sucesso limpa só o contador daquele e-mail (a conta acabou de
  // nascer); o da rede fica, e o sucesso entra no teto da rede.
  // Palpite de login de antes de a conta existir também sai: conta
  // recém-criada não nasce bloqueada na rede nova por chute alheio.
  limparTentativas(req, 'registro-cliente', email);
  confirmarSucessoRegistroCliente(req, reservaRegistro);
  esquecerRedesEContadoresDoEmail('login-cliente', emailNormalizado);
  reconhecerLogin(req, 'login-cliente', email);
  const cliente = db.prepare('SELECT * FROM clientes WHERE id = ?').get(r.lastInsertRowid);
  res.status(201).json({
    token: gerarToken({ tipo: 'cliente', id: cliente.id, nome: cliente.nome, email: cliente.email, tv: cliente.token_versao || 0 }),
    cliente: clientePublico(cliente),
  });
});

app.post('/api/auth/login', async (req, res) => {
  const { email, senha } = req.body;
  if (!textoLimpo(email) || !ehTexto(senha) || !senha || senha.length > 1000
      || textoLimpo(email).length > LIMITES.email) {
    return erro(res, 400, 'Informe e-mail e senha.', { campos: ['email', 'senha'] });
  }
  // Rede nova com limite estourado espera sem conferir a senha.
  if (loginBloqueadoAntesSenha(req, res, 'login-cliente', email)) return;
  // Reserva a vaga antes do bcrypt: rajada simultânea não fura o teto.
  if (!reservarTentativaLogin(req, 'login-cliente', email)) {
    return erro(res, 429, 'Muitas tentativas de entrar com a senha errada. Tente de novo em alguns minutos.');
  }
  const cliente = db.prepare('SELECT * FROM clientes WHERE email = ?').get(String(email).trim().toLowerCase());
  // Confere sempre (hash falso se não existe): tempo igual, sem
  // revelar se o e-mail está cadastrado. Se a conferência falhar
  // (fila cheia), a reserva é liberada — vaga presa trancava a conta.
  let senhaClienteOk;
  try {
    senhaClienteOk = !!cliente && await confereSenha(senha, cliente.senha_hash, ipAgrupadoDaRequisicao(req));
    if (!cliente) await confereSenha(senha, null, ipAgrupadoDaRequisicao(req));
  } catch (e) {
    finalizarTentativaLogin(req, 'login-cliente', email, 'liberar');
    if (e && e.filaCheia) return erro(res, 429, 'Muitas tentativas ao mesmo tempo. Tente de novo em instantes.');
    throw e;
  }
  if (loginSenhaErradaBloqueado(req, res, 'login-cliente', email, senhaClienteOk)) {
    // Errada durante o bloqueio conta e estende a espera.
    finalizarTentativaLogin(req, 'login-cliente', email, 'falha');
    return;
  }
  if (!cliente || !senhaClienteOk) {
    finalizarTentativaLogin(req, 'login-cliente', email, 'falha');
    return erro(res, 401, 'E-mail ou senha incorretos.', { campos: ['senha', 'email'] });
  }
  finalizarTentativaLogin(req, 'login-cliente', email, 'sucesso');
  reconhecerLogin(req, 'login-cliente', email);
  res.json({
    token: gerarToken({ tipo: 'cliente', id: cliente.id, nome: cliente.nome, email: cliente.email, tv: cliente.token_versao || 0 }),
    cliente: clientePublico(cliente),
  });
});

// Sair encerra a sessão NO SERVIDOR (igual ao protótipo): o token
// desta sessão para de valer na hora, mesmo se tiver sido copiado.
app.post('/api/auth/logout', exigirCliente, (req, res) => {
  revogarSessao(req.cliente);
  res.json({ ok: true });
});

app.get('/api/auth/eu', exigirCliente, (req, res) => {
  const cliente = db.prepare('SELECT * FROM clientes WHERE id = ?').get(req.cliente.id);
  if (!cliente) return erro(res, 401, 'Conta não encontrada.');
  res.json(clientePublico(cliente));
});

// ---------------------------------------------------------------------------
// Perfil (cliente e lojista): trocar dados, e-mail e senha da própria conta
// ---------------------------------------------------------------------------
// Só a conta do próprio token é alterada — ninguém troca dados de outra
// pessoa. Trocar e-mail ou senha exige a senha atual correta; senha
// errada não muda nada. Trocar a SENHA encerra as sessões dos outros
// aparelhos (a versão do token sobe) e esta sessão recebe um token
// novo para continuar; a próxima entrada já usa o e-mail/senha novos.
// O papel do lojista nunca é alterado pelo perfil.
function emailValido(email) {
  return emailValidoEntrada(email);
}

// Troca de e-mail igual para cliente e lojista, cada um na sua tabela
// ('clientes' ou 'admins' — nome fixo do código, nunca vindo do pedido).
// Devolve { status, mensagem, campos? } se não trocou (`campos`
// nomeia o campo do formulário para a tela destacar/focar); se trocou, devolve
// { tokenVersao } — trocar o e-mail encerra as sessões dos outros
// aparelhos igual à troca de senha, porque sessão aberta com o
// e-mail antigo não pode continuar valendo depois da troca.
// Sessão desta conta ainda vale AGORA? Trocar e-mail/senha demora
// no bcrypt: Sair (revoga o jti) ou troca em outro aparelho
// (sobe o token_versao) no meio não pode deixar a troca completar
// e emitir token novo para uma sessão já encerrada. O UPDATE
// condicionado à versão lida já pegava a troca concorrente; o
// Sair, que só revoga o jti, escapava.
function sessaoDaContaAindaValida(req, tabela, id) {
  const sessao = tabela === 'admins' ? req.admin : req.cliente;
  if (!sessao || sessaoRevogada(sessao)) return false;
  const conta = db.prepare(
    `SELECT token_versao FROM ${tabela} WHERE id = ?`).get(id);
  return !!conta && (sessao.tv || 0) === (conta.token_versao || 0);
}
const ERRO_SESSAO_CONTA_REVOGADA = {
  status: 401,
  mensagem: 'Sua sessão foi encerrada ou os dados da conta foram alterados em outro aparelho enquanto esta alteração era conferida. Nada foi trocado — faça login de novo e tente outra vez.',
};
async function trocarEmail(req, tabela, id, corpo, mensagemJaExiste) {
  const { novo_email, confirmar_novo_email, senha_atual } = corpo;
  if (!textoLimpo(novo_email) || !ehTexto(senha_atual) || !senha_atual
      || senha_atual.length > 1000) {
    return { status: 400, mensagem: 'Informe o novo e-mail e a sua senha atual.', campos: ['novo_email', 'senha_atual'] };
  }
  const emailNormalizado = String(novo_email).trim().toLowerCase();
  if (!emailValido(emailNormalizado)) return { status: 400, mensagem: 'Informe um e-mail válido.', campos: ['novo_email'] };
  // Confirmar o novo e-mail é obrigatório, igual à senha: sem
  // recuperação de senha, um erro de digitação aqui perderia a conta
  // ao sair. A conferência vem antes da senha atual para erro de
  // digitação não contar como tentativa de senha errada.
  if (!textoLimpo(confirmar_novo_email)
      || String(confirmar_novo_email).trim().toLowerCase() !== emailNormalizado) {
    return { status: 400, mensagem: 'O novo e-mail e a confirmação não são iguais. Confira os dois e tente de novo — o e-mail não foi trocado.', campos: ['confirmar_novo_email'] };
  }
  const conta = db.prepare(`SELECT * FROM ${tabela} WHERE id = ?`).get(id);
  if (!conta) return { status: 401, mensagem: 'Conta não encontrada.' };
  // Senha atual errada repetida trava igual ao login: sem limite, quem
  // pega uma sessão aberta poderia adivinhar a senha na base da tentativa.
  // O contador é o MESMO do login da conta (sem IP): trocar de rede
  // não zera, e palpite aqui conta junto com o do login.
  const chaveSenhaAtual = chaveSenhaAtualConta(tabela, conta.email);
  const registro = tentativas.get(chaveSenhaAtual);
  if (senhaAtualBloqueadaAntes(req, tabela, conta.email, registro)) {
    return { status: 429, mensagem: 'Muitas tentativas com a senha atual errada. Tente de novo em alguns minutos.' };
  }
  // Reserva antes do bcrypt: rajada simultânea não fura o teto comum.
  if (!reservarTentativaChave(chaveSenhaAtual, MAX_FALHAS_SENHA_ATUAL)) {
    return { status: 429, mensagem: 'Muitas tentativas com a senha atual errada. Tente de novo em alguns minutos.' };
  }
  let senhaAtualOk;
  try {
    senhaAtualOk = await confereSenha(senha_atual, conta.senha_hash, ipAgrupadoDaRequisicao(req));
  } catch (e) {
    // Fila cheia não prende a reserva nem conta como palpite.
    finalizarTentativaChave(chaveSenhaAtual, MAX_FALHAS_SENHA_ATUAL, 15 * 60 * 1000, false);
    if (e && e.filaCheia) {
      return { status: 429, mensagem: 'Muitas tentativas ao mesmo tempo. Tente de novo em instantes.' };
    }
    throw e;
  }
  if (!senhaAtualOk) {
    if (registro && registro.bloqueadoAte > Date.now()) {
      // Errada durante o bloqueio conta e estende a espera.
      finalizarTentativaChave(chaveSenhaAtual, MAX_FALHAS_SENHA_ATUAL, 15 * 60 * 1000, true);
      return { status: 429, mensagem: 'Muitas tentativas com a senha atual errada. Tente de novo em alguns minutos.' };
    }
    finalizarTentativaChave(chaveSenhaAtual, MAX_FALHAS_SENHA_ATUAL, 15 * 60 * 1000, true);
    return { status: 400, mensagem: 'Senha atual incorreta. O e-mail não foi trocado.', campos: ['senha_atual'] };
  }
  finalizarTentativaChave(chaveSenhaAtual, MAX_FALHAS_SENHA_ATUAL, 15 * 60 * 1000, false, true);
  if (!sessaoDaContaAindaValida(req, tabela, id)) {
    return { ...ERRO_SESSAO_CONTA_REVOGADA };
  }
  if (emailNormalizado === conta.email) {
    return { status: 400, mensagem: 'Este já é o seu e-mail atual.', campos: ['novo_email'] };
  }
  if (db.prepare(`SELECT 1 FROM ${tabela} WHERE email = ? AND id != ?`).get(emailNormalizado, id)) {
    return { status: 409, mensagem: mensagemJaExiste, campos: ['novo_email'] };
  }
  // Lojista trocando para o e-mail de um pedido de acesso pendente
  // deixaria o pedido impossível de aprovar: recusa igual ao protótipo.
  if (tabela === 'admins') expirarSolicitacoesAcesso();
  if (tabela === 'admins'
      && db.prepare("SELECT 1 FROM solicitacoes_acesso WHERE email = ? AND status = 'pendente'")
        .get(emailNormalizado)) {
    return { status: 409, mensagem: 'Este e-mail tem um pedido de acesso de lojista pendente. O administrador total precisa aprovar ou recusar o pedido antes de você usar este e-mail.', campos: ['novo_email'] };
  }
  // UPDATE condicionado à versão lida: trocar em duas abas ao mesmo
  // tempo — a segunda recebe 409 em vez de "trocado" com token morto.
  let r;
  try {
    r = db.prepare(`UPDATE ${tabela} SET email = ?, token_versao = token_versao + 1 WHERE id = ? AND token_versao = ?`)
      .run(emailNormalizado, id, conta.token_versao || 0);
  } catch (e) {
    if (/UNIQUE constraint failed/i.test(e.message || '')) {
      return { status: 409, mensagem: mensagemJaExiste, campos: ['novo_email'] };
    }
    throw e;
  }
  if (!r.changes) {
    return { status: 409, mensagem: 'Seu e-mail ou senha foi alterado em outro aparelho enquanto esta tela estava aberta. Nada foi trocado agora — entre de novo com os dados atuais e confira.' };
  }
  esquecerLoginsReconhecidos(req,
    tabela === 'admins' ? 'login-lojista' : 'login-cliente',
    conta.email, emailNormalizado);
  const atualizada = db.prepare(`SELECT token_versao FROM ${tabela} WHERE id = ?`).get(id);
  return { tokenVersao: atualizada.token_versao };
}

// Troca de senha igual para cliente e lojista, cada um na sua tabela.
// Devolve { status, mensagem, campos? } se não trocou (`campos`
// nomeia o campo do formulário para a tela destacar/focar); se trocou, devolve
// { tokenVersao } com a versão nova para reemitir o token desta sessão
// (os tokens dos outros aparelhos param de valer na hora).
async function trocarSenha(req, tabela, id, corpo) {
  const { senha_atual, nova_senha } = corpo;
  if (!ehTexto(senha_atual) || !senha_atual || senha_atual.length > 1000
      || !ehTexto(nova_senha) || !nova_senha) {
    return { status: 400, mensagem: 'Informe a senha atual e a nova senha.', campos: ['senha_atual', 'nova_senha'] };
  }
  if (!senhaNovaValida(nova_senha)) {
    return { status: 400, mensagem: MENSAGEM_SENHA_NOVA.replace('A senha', 'A nova senha'), campos: ['nova_senha'] };
  }
  const conta = db.prepare(`SELECT * FROM ${tabela} WHERE id = ?`).get(id);
  if (!conta) return { status: 401, mensagem: 'Conta não encontrada.' };
  // Com a conta na mão, a nova senha também não pode ser o próprio
  // telefone nem o começo do próprio e-mail — conferido antes de
  // reservar tentativa, para senha óbvia não gastar palpite.
  if (!senhaNovaValida(nova_senha,
    { email: conta.email, telefone: conta.telefone })) {
    return { status: 400, mensagem: MENSAGEM_SENHA_NOVA.replace('A senha', 'A nova senha'), campos: ['nova_senha'] };
  }
  // Contador único da conta, o mesmo do login e da troca de e-mail.
  const chaveSenhaAtual = chaveSenhaAtualConta(tabela, conta.email);
  const registro = tentativas.get(chaveSenhaAtual);
  if (senhaAtualBloqueadaAntes(req, tabela, conta.email, registro)) {
    return { status: 429, mensagem: 'Muitas tentativas com a senha atual errada. Tente de novo em alguns minutos.' };
  }
  // Reserva antes do bcrypt: rajada simultânea não fura o teto comum.
  if (!reservarTentativaChave(chaveSenhaAtual, MAX_FALHAS_SENHA_ATUAL)) {
    return { status: 429, mensagem: 'Muitas tentativas com a senha atual errada. Tente de novo em alguns minutos.' };
  }
  let senhaAtualOk;
  try {
    senhaAtualOk = await confereSenha(senha_atual, conta.senha_hash, ipAgrupadoDaRequisicao(req));
  } catch (e) {
    // Fila cheia não prende a reserva nem conta como palpite.
    finalizarTentativaChave(chaveSenhaAtual, MAX_FALHAS_SENHA_ATUAL, 15 * 60 * 1000, false);
    if (e && e.filaCheia) {
      return { status: 429, mensagem: 'Muitas tentativas ao mesmo tempo. Tente de novo em instantes.' };
    }
    throw e;
  }
  if (!senhaAtualOk) {
    if (registro && registro.bloqueadoAte > Date.now()) {
      // Errada durante o bloqueio conta e estende a espera.
      finalizarTentativaChave(chaveSenhaAtual, MAX_FALHAS_SENHA_ATUAL, 15 * 60 * 1000, true);
      return { status: 429, mensagem: 'Muitas tentativas com a senha atual errada. Tente de novo em alguns minutos.' };
    }
    finalizarTentativaChave(chaveSenhaAtual, MAX_FALHAS_SENHA_ATUAL, 15 * 60 * 1000, true);
    return { status: 400, mensagem: 'Senha atual incorreta. A senha não foi trocada.', campos: ['senha_atual'] };
  }
  finalizarTentativaChave(chaveSenhaAtual, MAX_FALHAS_SENHA_ATUAL, 15 * 60 * 1000, false, true);
  // Nova senha igual à atual não é troca: recusar em vez de "trocar"
  // para a mesma e encerrar as sessões dos outros aparelhos à toa
  // (a pessoa acha que trocou e continua com a senha de sempre).
  if (nova_senha === senha_atual) {
    return { status: 400, mensagem: 'A nova senha precisa ser diferente da senha atual. A senha não foi trocada.', campos: ['nova_senha'] };
  }
  const novoHash = await hashSenha(nova_senha, ipAgrupadoDaRequisicao(req));
  // Depois do hash da nova senha, antes de gravar: sessão revogada
  // no meio não troca a senha nem recebe token novo.
  if (!sessaoDaContaAindaValida(req, tabela, id)) {
    return { ...ERRO_SESSAO_CONTA_REVOGADA };
  }
  const r = db.prepare(`UPDATE ${tabela} SET senha_hash = ?, token_versao = token_versao + 1 WHERE id = ? AND token_versao = ?`)
    .run(novoHash, id, conta.token_versao || 0);
  if (!r.changes) {
    return { status: 409, mensagem: 'Sua senha ou e-mail foi alterado em outro aparelho enquanto esta tela estava aberta. Nada foi trocado agora — entre de novo com os dados atuais e confira.' };
  }
  esquecerLoginsReconhecidos(req,
    tabela === 'admins' ? 'login-lojista' : 'login-cliente',
    conta.email, conta.email);
  const atualizada = db.prepare(`SELECT token_versao FROM ${tabela} WHERE id = ?`).get(id);
  return { tokenVersao: atualizada.token_versao };
}

// Ação sensível do administrador total (adicionar/remover lojista,
// aprovar/recusar acesso, trocar WhatsApp/taxa da loja) pede a
// senha atual: sessão de 7 dias copiada não cria lojista próprio
// que sobrevive à troca de senha do total. Conta no MESMO contador
// único da conta (login/trocar senha/e-mail), com a mesma regra de
// rede reconhecida. Devolve null se passou; senão {status,mensagem}.
// A sessão é reconferida DEPOIS do bcrypt: trocar a senha (ou o
// Sair revogar) enquanto a conferência rodava não pode deixar a
// ação sensível completar com a sessão já morta — era aprovar
// acesso com a senha antiga ~150ms depois da troca, e só a
// requisição seguinte dava 401.
function sessaoAdminTotalAindaValida(req) {
  const conta = db.prepare('SELECT * FROM admins WHERE id = ?')
    .get(req.admin.id);
  if (!conta || (conta.papel || 'lojista') !== 'total'
      || (req.admin.tv || 0) !== (conta.token_versao || 0)
      || sessaoRevogada(req.admin)) return null;
  return conta;
}
const ERRO_SESSAO_ADMIN_REVOGADA = {
  status: 401,
  mensagem: 'Sua sessão foi encerrada ou a senha foi trocada em outro aparelho enquanto esta ação era conferida. Nada foi alterado — faça login de novo e tente outra vez.',
};
async function conferirSenhaAtualAdminTotal(req, senhaAtual) {
  if (!ehTexto(senhaAtual) || !senhaAtual || senhaAtual.length > 1000) {
    return { status: 400, mensagem: 'Confirme com a sua senha atual para fazer esta alteração.' };
  }
  const conta = sessaoAdminTotalAindaValida(req);
  if (!conta) return { ...ERRO_SESSAO_ADMIN_REVOGADA };
  const chave = chaveSenhaAtualConta('admins', conta.email);
  const registro = tentativas.get(chave);
  if (senhaAtualBloqueadaAntes(req, 'admins', conta.email, registro)) {
    return { status: 429, mensagem: 'Muitas tentativas com a senha atual errada. Tente de novo em alguns minutos.' };
  }
  if (!reservarTentativaChave(chave, MAX_FALHAS_SENHA_ATUAL)) {
    return { status: 429, mensagem: 'Muitas tentativas com a senha atual errada. Tente de novo em alguns minutos.' };
  }
  let ok;
  try {
    ok = await confereSenha(senhaAtual, conta.senha_hash,
      ipAgrupadoDaRequisicao(req));
  } catch (e) {
    finalizarTentativaChave(chave, MAX_FALHAS_SENHA_ATUAL,
      15 * 60 * 1000, false);
    if (e && e.filaCheia) {
      return { status: 429, mensagem: 'Muitas tentativas ao mesmo tempo. Tente de novo em instantes.' };
    }
    throw e;
  }
  if (!ok) {
    const bloqueado = registro && registro.bloqueadoAte > Date.now();
    finalizarTentativaChave(chave, MAX_FALHAS_SENHA_ATUAL,
      15 * 60 * 1000, true);
    return bloqueado
      ? { status: 429, mensagem: 'Muitas tentativas com a senha atual errada. Tente de novo em alguns minutos.' }
      : { status: 400, mensagem: 'Senha atual incorreta. Nada foi alterado.' };
  }
  finalizarTentativaChave(chave, MAX_FALHAS_SENHA_ATUAL,
    15 * 60 * 1000, false, true);
  // Senha certa, mas a sessão morreu durante o bcrypt (troca de
  // senha/e-mail ou Sair em outro aparelho): a ação não completa.
  if (!sessaoAdminTotalAindaValida(req)) {
    return { ...ERRO_SESSAO_ADMIN_REVOGADA };
  }
  return null;
}

// Foto dos dados do perfil para a trava de tela velha: a tela manda
// em `esperado` os dados que ela estava vendo ao abrir Meus dados.
// Se outro aparelho salvou no meio (endereço novo, complemento),
// esta tela antiga NÃO sobrescreve por cima em silêncio — recebe
// 409 com os dados atuais e a tela recarrega o formulário. A
// comparação normaliza os dois lados do mesmo jeito que o perfil é
// gravado (telefone canônico, CEP só dígitos, S/N, uma linha só),
// para formato antigo gravado não virar conflito falso.
function fotoPerfilCliente(dados) {
  const d = dados && typeof dados === 'object' ? dados : {};
  return {
    nome: textoUmaLinha(textoPerfil(d.nome)),
    telefone: telefoneCanonico(textoPerfil(d.telefone))
      || textoUmaLinha(textoPerfil(d.telefone)),
    endereco: textoUmaLinha(textoPerfil(d.endereco)),
    // Número/cidade na mesma forma limpa em que são gravados:
    // invisível colado no enviado ou no gravado antigo não vira
    // conflito falso de tela velha nem esconde o já-salvo igual.
    numero: numeroEnderecoParaGuardar(d),
    complemento: textoUmaLinha(textoPerfil(d.complemento)),
    ponto_referencia: textoUmaLinha(textoPerfil(d.ponto_referencia)),
    bairro: textoUmaLinha(textoPerfil(d.bairro)),
    cidade: cidadeParaGuardar(d.cidade),
    cep: cepDigitos(textoPerfil(d.cep)),
  };
}
function esperadoPerfilValido(esperado) {
  if (!esperado || typeof esperado !== 'object' || Array.isArray(esperado)) return false;
  return ['nome', 'telefone', 'endereco', 'numero', 'complemento',
    'ponto_referencia', 'bairro', 'cidade', 'cep']
    .every((campo) => esperado[campo] == null || ehTexto(esperado[campo]));
}

// Atualizar os dados do perfil do cliente (nome, telefone e endereço).
// Como o checkout pré-preenche a partir desta mesma conta, salvar aqui
// já atualiza o pré-preenchimento da próxima compra.
app.put('/api/auth/perfil', exigirCliente, (req, res) => {
  const { nome, telefone = '', endereco = '', numero = '', sem_numero = false, complemento = '', ponto_referencia = '', bairro = '', cidade = '', cep = '', uf = '' } = req.body;
  if (![nome, telefone, endereco, numero, complemento, ponto_referencia, bairro, cidade, cep, uf].every(textoOpcionalValido)
    || typeof sem_numero !== 'boolean') {
    return erro(res, 400, 'Confira os dados informados e tente de novo.');
  }
  const problemaLimites = problemaLimitesCliente(req.body);
  if (problemaLimites) {
    return erro(res, 400, problemaLimites.mensagem,
      { campos: problemaLimites.campos });
  }
  // Salvar o perfil exige o cadastro completo, igual à criação da
  // conta. Quem já tinha conta incompleta não perde nada — continua
  // entrando normalmente —, mas ao salvar precisa completar o que
  // falta (a mensagem diz exatamente quais campos).
  const faltando = camposClienteFaltandoDetalhado(req.body);
  if (faltando.length) {
    return erro(res, 400,
      mensagemCamposFaltando('Para salvar seus dados,',
        faltando.map((f) => f.rotulo)),
      { campos: faltando.map((f) => f.campo) });
  }
  const problemaEndereco = problemaCoerenciaEnderecoDetalhado({ cidade, cep, uf });
  if (problemaEndereco) {
    return erro(res, 400, problemaEndereco.mensagem,
      { campos: problemaEndereco.campos });
  }
  // Trava de tela velha (igual ao protótipo): com `esperado` na tela,
  // salvar por cima de alteração feita em outro aparelho é recusado
  // com os dados atuais, para a tela recarregar — o endereço novo do
  // outro aparelho não volta ao antigo nem o complemento some.
  if (req.body.esperado != null) {
    if (!esperadoPerfilValido(req.body.esperado)) {
      return erro(res, 400, 'Confira os dados informados e tente de novo.');
    }
    const atual = db.prepare('SELECT * FROM clientes WHERE id = ?').get(req.cliente.id);
    if (!atual) return erro(res, 401, 'Conta não encontrada.');
    const fotoAtual = fotoPerfilCliente(atual);
    const fotoEsperada = fotoPerfilCliente(req.body.esperado);
    // Resposta perdida do salvamento anterior: o enviado já é o
    // gravado — sucesso de novo, não 409 (igual ao perfil do
    // lojista e às configurações).
    const fotoEnviada = fotoPerfilCliente({
      ...req.body, numero: numeroEnderecoParaGuardar(req.body),
    });
    const jaSalvoIgual = Object.keys(fotoAtual)
      .every((campo) => fotoAtual[campo] === fotoEnviada[campo]);
    if (!jaSalvoIgual && Object.keys(fotoAtual)
      .some((campo) => fotoAtual[campo] !== fotoEsperada[campo])) {
      return res.status(409).json({
        erro: 'Seus dados foram alterados em outro aparelho enquanto esta tela estava aberta. Recarreguei o formulário com os dados atuais — confira e salve de novo se ainda quiser mudar.',
        perfil_atual: clientePublico(atual),
      });
    }
  }
  const r = db.prepare(
    'UPDATE clientes SET nome = ?, telefone = ?, endereco = ?, numero = ?, complemento = ?, ponto_referencia = ?, bairro = ?, cidade = ?, cep = ? WHERE id = ?'
  ).run(
    textoUmaLinha(nome), telefoneCanonico(textoPerfil(telefone)) || '', textoUmaLinha(endereco),
    numeroEnderecoParaGuardar(req.body), textoUmaLinha(textoPerfil(complemento)),
    textoUmaLinha(textoPerfil(ponto_referencia)), textoUmaLinha(bairro), cidadeParaGuardar(cidade),
    cepDigitos(textoPerfil(cep)),
    req.cliente.id
  );
  if (r.changes === 0) return erro(res, 401, 'Conta não encontrada.');
  const cliente = db.prepare('SELECT * FROM clientes WHERE id = ?').get(req.cliente.id);
  res.json(clientePublico(cliente));
});

app.put('/api/auth/email', exigirCliente, async (req, res) => {
  const r = await trocarEmail(req, 'clientes', req.cliente.id, req.body, 'Já existe uma conta com este e-mail.');
  if (r.status) return erro(res, r.status, r.mensagem,
    r.campos ? { campos: r.campos } : null);
  const cliente = db.prepare('SELECT * FROM clientes WHERE id = ?').get(req.cliente.id);
  res.json({
    ...clientePublico(cliente),
    mensagem: 'E-mail trocado! As sessões dos outros aparelhos foram encerradas.',
    token: gerarToken({ tipo: 'cliente', id: cliente.id, nome: cliente.nome, email: cliente.email, tv: r.tokenVersao }),
  });
});

app.put('/api/auth/senha', exigirCliente, async (req, res) => {
  const r = await trocarSenha(req, 'clientes', req.cliente.id, req.body);
  if (r.status) return erro(res, r.status, r.mensagem,
    r.campos ? { campos: r.campos } : null);
  const cliente = db.prepare('SELECT * FROM clientes WHERE id = ?').get(req.cliente.id);
  res.json({
    ok: true,
    mensagem: 'Senha trocada! As sessões dos outros aparelhos foram encerradas.',
    token: gerarToken({ tipo: 'cliente', id: cliente.id, nome: cliente.nome, email: cliente.email, tv: r.tokenVersao }),
  });
});

// ---------------------------------------------------------------------------
// Carrinho esquecido de cliente logado (aba Carrinhos do lojista)
// ---------------------------------------------------------------------------
// O carrinho continua morando no navegador (localStorage), igual a
// sempre — aqui fica só um ESPELHO no servidor, sincronizado a cada
// mudança, para o lojista ver quem montou carrinho e não fechou e
// lembrar a pessoa no WhatsApp com mensagem pronta (nada automático,
// sem API, igual aos Lembretes de 30 dias). Só cliente LOGADO entra:
// convidado não tem telefone garantido, então não há para quem
// lembrar. Esvaziar o carrinho ou fechar um pedido apaga o espelho;
// carrinho já lembrado só volta para a lista se o cliente mudar a
// composição (produto/opção/quantidade — preço mudando sozinho, por
// promoção vencendo ou conferência, não é mudança do cliente).
// Regra do dono (22/12/2026): carrinho recém-montado NÃO é esquecido.
// Ele só entra na aba depois de 2 horas sem o cliente voltar ao site
// ou mexer no carrinho; voltar/mexer reinicia a contagem. Por isso
// ultima_atividade_em anda em toda sincronização do cliente logado,
// mesmo sem mudar a composição, enquanto atualizado_em continua
// marcando só a última mudança de composição.
const MINUTOS_PARA_CARRINHO_ESQUECIDO = 120;
function assinaturaCarrinho(itens) {
  const composicao = itens
    .map((i) => [i.produto_id, i.variante_id || null, i.quantidade])
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  return crypto.createHash('sha256').update(JSON.stringify(composicao)).digest('hex');
}
// Tetos de sincronização por cliente, SEPARADOS por tipo: sinal
// só de atividade (voltar para a aba/janela) não pode consumir o
// teto da composição e bloquear a sincronização de verdade —
// antes 125 sinais de foco/visibilidade em um minuto faziam a
// mudança de carrinho seguinte receber 429 e se perder. A tela já
// junta as mudanças (debounce) e trava o sinal de atividade, então
// uso de verdade fica muito abaixo disto; o teto é só para uma
// conta não virar enxurrada de escrita no banco.
const MAX_SINCRONIZACOES_CARRINHO_MIN = 120;
const MAX_ATIVIDADES_CARRINHO_MIN = 60;
const sincronizacoesCarrinho = new Map(); // "cliente:tipo" -> [instantes]
function sincronizacaoCarrinhoBloqueada(clienteId, soAtividade) {
  const agora = Date.now();
  const chave = `${clienteId}:${soAtividade ? 'atividade' : 'composicao'}`;
  const teto = soAtividade
    ? MAX_ATIVIDADES_CARRINHO_MIN : MAX_SINCRONIZACOES_CARRINHO_MIN;
  const recentes = (sincronizacoesCarrinho.get(chave) || [])
    .filter((instante) => agora - instante < 60000);
  if (recentes.length >= teto) {
    sincronizacoesCarrinho.set(chave, recentes);
    return true;
  }
  recentes.push(agora);
  sincronizacoesCarrinho.set(chave, recentes);
  if (sincronizacoesCarrinho.size > 5000) {
    for (const [id, instantes] of sincronizacoesCarrinho) {
      if (!instantes.some((instante) => agora - instante < 60000)) {
        sincronizacoesCarrinho.delete(id);
      }
    }
    while (sincronizacoesCarrinho.size > 5000) {
      sincronizacoesCarrinho.delete(sincronizacoesCarrinho.keys().next().value);
    }
  }
  return false;
}

// Opção de um item do carrinho resolvida no banco de hoje: pelo id
// e, se o id morreu (opção removida e recriada com o mesmo rótulo
// numa edição do produto, id novo), pelo RÓTULO guardado — igual à
// devolução de estoque de pedido cancelado. Sem isso, o carrinho
// esquecido morria junto: item "indisponível" na aba Carrinhos e a
// sincronização seguinte apagava o item do espelho, mesmo a opção
// existindo com o mesmo nome. Rótulo que não existe mais volta
// null e o item sai (PUT, leitura do espelho e lista). A
// comparação do rótulo ignora caixa/acento/espaço ("15kg" é
// "15 kg"), igual ao resto da loja.
function varianteDoCarrinho(produtoId, varianteId, varianteRotulo) {
  if (varianteId) {
    const peloId = db.prepare(
      'SELECT * FROM variantes WHERE id = ? AND produto_id = ?')
      .get(varianteId, produtoId);
    if (peloId) return peloId;
  }
  const rotulo = textoUmaLinha(varianteRotulo);
  if (!rotulo) return null;
  const chave = chaveNome(rotulo);
  return variantesDe(produtoId)
    .find((v) => v.rotulo === rotulo || chaveNome(v.rotulo) === chave)
    || null;
}
// Item do espelho resolvido para leitura/mescla: produto que não
// existe mais sai; opção morta remapeia pelo rótulo e, sem rótulo
// vivo, o item sai. Produto INATIVO fica no espelho de propósito
// (regra única): se o lojista reativar, o item reaparece no
// carrinho do cliente em vez de ter sumido para sempre — quem
// barra a compra é a conferência do carrinho/checkout, e a aba
// Carrinhos marca o item como indisponível, sem oferecer.
function itemEspelhoResolvido(item) {
  const produto = db.prepare('SELECT * FROM produtos WHERE id = ?')
    .get(item.produto_id);
  if (!produto) return null;
  let variante = null;
  if (item.variante_id || textoUmaLinha(item.variante_rotulo)) {
    variante = varianteDoCarrinho(
      produto.id, item.variante_id || null, item.variante_rotulo || '');
    // Opção sumida sai do espelho — inclusive quando removeram
    // TODAS as opções: item de "15kg R$ 150" não vira produto base
    // de R$ 50 sem rótulo em silêncio.
    if (!variante) return null;
  }
  // Preço igual ao cartão: sem opção escolhida de produto COM
  // opções, o "a partir de" (não o base escondido); opção esgotada
  // em promoção volta pelo preço normal, sem selo — igual à
  // vitrine. A mescla não mostra subtotal/frete transitório errado.
  // Preço em revisão (legado fora dos centavos/teto) vai nulo no
  // espelho: a conferência do carrinho marca o item indisponível
  // nomeando a revisão, em vez de somar preço arredondado.
  const precoEspelho = variante
    ? variantePublica(variante).preco_vigente
    : montarProduto(produto, variantesDe(produto.id)).preco_vigente;
  return {
    produto_id: produto.id,
    variante_id: variante ? variante.id : null,
    variante_rotulo: variante ? variante.rotulo : '',
    nome: produto.nome,
    preco: precoEspelho,
    quantidade: Math.min(item.quantidade, LIMITES.quantidadePorItem),
  };
}

// Espelho guardado do cliente logado, para a tela restaurar/
// mesclar ao entrar (carrinho montado em outro aparelho volta
// neste, em vez de o carrinho local vazio ou parcial sobrescrever
// o espelho). Só a própria conta lê o próprio espelho. A leitura
// já devolve a opção remapeada pelo rótulo (id novo) para a mescla
// nascer certa, e mantém produto inativo para ele reaparecer se
// for reativado.
app.get('/api/carrinho', exigirCliente, (req, res) => {
  const linha = db.prepare(
    'SELECT itens FROM carrinhos_clientes WHERE cliente_id = ?')
    .get(req.cliente.id);
  let itens = [];
  if (linha) {
    try {
      const salvos = JSON.parse(linha.itens);
      if (Array.isArray(salvos)) {
        // Resolve cada item no banco de hoje (opção recriada volta
        // com o id novo pelo rótulo; rótulo morto e produto apagado
        // saem; inativo fica para reaparecer se for reativado).
        // Dois itens que remapeiam para a mesma opção somam numa
        // linha só, igual ao carrinho da tela.
        const porChave = new Map();
        for (const salvo of salvos) {
          if (!salvo || !inteiroValido(salvo.produto_id, 1)
              || !inteiroValido(salvo.quantidade, 1)) continue;
          const resolvido = itemEspelhoResolvido(salvo);
          if (!resolvido) continue;
          const chave = `${resolvido.produto_id}|${resolvido.variante_id || ''}`;
          const existente = porChave.get(chave);
          if (existente) {
            existente.quantidade = Math.min(
              LIMITES.quantidadePorItem,
              existente.quantidade + resolvido.quantidade);
          } else {
            porChave.set(chave, resolvido);
          }
        }
        itens = [...porChave.values()];
      }
    } catch { itens = []; }
  }
  return res.json({ itens });
});

// Sincroniza o espelho: a tela manda produto/opção/quantidade e o
// rótulo da opção (variante_rotulo), e o servidor resolve nome e
// preço vigente do banco (o navegador nunca define preço, igual ao
// pedido). Opção removida e recriada com o mesmo rótulo (id novo)
// remapeia pelo rótulo mandado, igual à devolução de estoque; item
// de produto que não existe mais, ou cujo rótulo não existe mais,
// sai do espelho sem travar a sincronização inteira — a conferência
// do carrinho tira o mesmo item da tela. Produto inativo FICA no
// espelho (regra única): reativado, ele reaparece no carrinho.
// Carrinho vazio apaga o espelho: some da aba do lojista.
app.put('/api/carrinho', exigirCliente, (req, res) => {
  const itensBrutos = req.body ? req.body.itens : null;
  if (!Array.isArray(itensBrutos)) {
    return erro(res, 400, 'Carrinho em formato inválido. Recarregue a página e tente de novo.');
  }
  if (req.body.atividade != null && typeof req.body.atividade !== 'boolean') {
    return erro(res, 400, 'Carrinho em formato inválido. Recarregue a página e tente de novo.');
  }
  const soAtividade = req.body.atividade === true && itensBrutos.length === 0;
  if (itensBrutos.length > LIMITES.itensPorPedido) {
    return erro(res, 400, `O carrinho pode ter no máximo ${LIMITES.itensPorPedido} itens diferentes.`);
  }
  if (sincronizacaoCarrinhoBloqueada(req.cliente.id, soAtividade)) {
    res.set('Retry-After', '60');
    return erro(res, 429, 'Muitas mudanças seguidas no carrinho. Aguarde um minuto e tente de novo.');
  }
  // Tipo torto é recusado, nunca convertido calado. O rótulo da
  // opção é texto curto, igual ao cadastro da opção.
  const brutosValidados = [];
  for (const item of itensBrutos) {
    if (!item || typeof item !== 'object' || Array.isArray(item)
        || !inteiroValido(item.produto_id, 1)) {
      return erro(res, 400, 'Há um item inválido no carrinho. Recarregue a página e tente de novo.');
    }
    if (!inteiroValido(item.quantidade, 1) || item.quantidade > LIMITES.quantidadePorItem) {
      return erro(res, 400, `A quantidade de cada item precisa ser um número inteiro de 1 a ${LIMITES.quantidadePorItem}.`);
    }
    if (item.variante_id != null && item.variante_id !== ''
        && !inteiroValido(item.variante_id, 1)) {
      return erro(res, 400, 'Há uma opção inválida no carrinho. Recarregue a página e tente de novo.');
    }
    if (item.variante_rotulo != null && !ehTexto(item.variante_rotulo)) {
      return erro(res, 400, 'Há uma opção inválida no carrinho. Recarregue a página e tente de novo.');
    }
    // Rótulo legado acima do teto atual (opção antiga mantida na
    // edição) não pode quebrar a sincronização inteira: aceita se
    // ele é mesmo o rótulo de uma opção deste produto hoje.
    if (ehTexto(item.variante_rotulo)
        && comprimentoVisivel(item.variante_rotulo.trim()) > LIMITES.rotuloVariante) {
      const existente = varianteDoCarrinho(item.produto_id,
        inteiroValido(item.variante_id, 1) ? item.variante_id : null,
        item.variante_rotulo);
      if (!existente
          || chaveNome(existente.rotulo) !== chaveNome(item.variante_rotulo)) {
        return erro(res, 400, 'Há uma opção inválida no carrinho. Recarregue a página e tente de novo.');
      }
    }
    brutosValidados.push({
      produto_id: item.produto_id,
      variante_id: item.variante_id == null || item.variante_id === ''
        ? null : item.variante_id,
      variante_rotulo: textoUmaLinha(item.variante_rotulo),
      quantidade: item.quantidade,
    });
  }
  limparPromocoesVencidas();
  // Produto INATIVO só continua no espelho de quem já tinha esse
  // item (mesma opção) guardado antes de ele sair da vitrine —
  // quem já tinha continua vendo nome/preço e o item reaparece se
  // reativar. Inativo novo no PUT é ignorado (sai, igual a produto
  // que não existe): sem isso, conta de cliente varria ids pelo
  // espelho e lia nome/preço/opção de produto fora da vitrine que
  // o detalhe (404) e a conferência em lote (só id+ativo) escondem.
  const guardado = db.prepare(
    'SELECT itens FROM carrinhos_clientes WHERE cliente_id = ?')
    .get(req.cliente.id);
  const chavesGuardadas = new Set();
  if (guardado) {
    try {
      const salvos = JSON.parse(guardado.itens);
      if (Array.isArray(salvos)) {
        for (const salvo of salvos) {
          if (!salvo || !inteiroValido(salvo.produto_id, 1)) continue;
          const resolvidoSalvo = itemEspelhoResolvido({
            produto_id: salvo.produto_id,
            variante_id: salvo.variante_id || null,
            variante_rotulo: salvo.variante_rotulo || '',
            quantidade: 1,
          });
          if (resolvidoSalvo) {
            chavesGuardadas.add(
              `${resolvidoSalvo.produto_id}|${resolvidoSalvo.variante_id || ''}`);
          }
        }
      }
    } catch { /* espelho corrompido: nenhum inativo é "já tinha" */ }
  }
  // Resolve no banco de hoje (remapeando opção recriada pelo
  // rótulo) e só então soma repetidos: item com id morto e item já
  // com id novo da mesma opção viram uma linha só. Inativo que já
  // estava guardado fica; inativo novo sai (acima).
  const porChave = new Map();
  for (const bruto of brutosValidados) {
    const resolvido = itemEspelhoResolvido(bruto);
    if (!resolvido) continue; // produto/rótulo não existe mais: sai
    const chaveResolvido = `${resolvido.produto_id}|${resolvido.variante_id || ''}`;
    if (!chavesGuardadas.has(chaveResolvido)) {
      const linhaProduto = db.prepare(
        'SELECT ativo FROM produtos WHERE id = ?').get(resolvido.produto_id);
      if (!linhaProduto || linhaProduto.ativo !== 1) continue;
    }
    const chave = `${resolvido.produto_id}|${resolvido.variante_id || ''}`;
    const existente = porChave.get(chave);
    if (existente) {
      existente.quantidade = Math.min(
        LIMITES.quantidadePorItem,
        existente.quantidade + resolvido.quantidade);
    } else {
      porChave.set(chave, resolvido);
    }
  }
  const itens = [...porChave.values()];
  if (!itens.length) {
    if (soAtividade) {
      // Cliente voltou num aparelho com o carrinho local vazio: não
      // apaga o espelho montado em outro aparelho, só reinicia a
      // contagem das 2 horas dele. Sem espelho, não cria linha.
      db.prepare(
        `UPDATE carrinhos_clientes
            SET ultima_atividade_em = datetime('now', 'localtime')
          WHERE cliente_id = ?`).run(req.cliente.id);
      return res.json({ ok: true, atividade: true });
    }
    db.prepare('DELETE FROM carrinhos_clientes WHERE cliente_id = ?')
      .run(req.cliente.id);
    return res.json({ ok: true, vazio: true });
  }
  const assinatura = assinaturaCarrinho(itens);
  const atual = db.prepare(
    'SELECT * FROM carrinhos_clientes WHERE cliente_id = ?')
    .get(req.cliente.id);
  // Mesma composição também quando só o id da opção mudou porque
  // ela foi removida e recriada com o mesmo rótulo: a assinatura
  // guardada é do id morto, então compara com a assinatura do
  // espelho atual já remapeado — senão sincronizar o mesmo
  // carrinho pareceria mudança do cliente e carrinho já lembrado
  // voltaria para a aba sem a pessoa ter mexido em nada.
  let assinaturaAtualRemapeada = null;
  if (atual && atual.assinatura !== assinatura) {
    try {
      const salvos = JSON.parse(atual.itens);
      if (Array.isArray(salvos)) {
        const resolvidos = salvos
          .filter((i) => i && inteiroValido(i.produto_id, 1)
            && inteiroValido(i.quantidade, 1))
          .map((i) => itemEspelhoResolvido(i))
          .filter(Boolean);
        // Item que saiu na resolução (rótulo morto) é mudança de
        // verdade da composição guardada, não remapeamento.
        if (resolvidos.length === salvos.length) {
          assinaturaAtualRemapeada = assinaturaCarrinho(resolvidos);
        }
      }
    } catch { assinaturaAtualRemapeada = null; }
  }
  if (atual && (atual.assinatura === assinatura
      || assinaturaAtualRemapeada === assinatura)) {
    // Mesma composição (voltar ao site, recarregar a página,
    // conferência de preço): refresca nome/preço e a ÚLTIMA
    // ATIVIDADE — a pessoa voltou, então a contagem das 2 horas
    // recomeça. criado_em/atualizado_em NÃO andam, porque a
    // composição não mudou, e carrinho já lembrado continua fora
    // da lista.
    db.prepare(
      `UPDATE carrinhos_clientes
          SET itens = ?,
              ultima_atividade_em = datetime('now', 'localtime')
        WHERE cliente_id = ?`)
      .run(JSON.stringify(itens), req.cliente.id);
    return res.json({ ok: true, inalterado: true });
  }
  // Composição nova: atualizado_em anda e o "já lembrado" cai — mudou
  // o carrinho, ele volta para a lista do lojista. criado_em fica o
  // de quando o carrinho foi montado (só nasce de novo depois de
  // esvaziar ou comprar, quando a linha some).
  db.prepare(
    `INSERT INTO carrinhos_clientes
       (cliente_id, itens, assinatura, lembrado_em, lembrado_assinatura,
        ultima_atividade_em)
     VALUES (?, ?, ?, NULL, NULL, datetime('now', 'localtime'))
     ON CONFLICT(cliente_id) DO UPDATE SET
       itens = excluded.itens,
       assinatura = excluded.assinatura,
       lembrado_em = NULL,
       lembrado_assinatura = NULL,
       atualizado_em = datetime('now', 'localtime'),
       ultima_atividade_em = datetime('now', 'localtime')`)
    .run(req.cliente.id, JSON.stringify(itens), assinatura);
  return res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Pedidos (checkout): sem login (convidado) ou com login de cliente
// ---------------------------------------------------------------------------
const STATUS_VALIDOS = ['pendente', 'confirmado', 'preparando', 'pronto', 'a_caminho', 'entregue', 'cancelado'];

// Idempotência do checkout: a tela gera uma chave única para aquela
// tentativa de compra e manda junto. Se a resposta se perder (rede
// caiu depois de o servidor gravar) e a pessoa tentar de novo com a
// mesma chave, o servidor devolve o pedido já criado — sem criar
// outro nem baixar o estoque de novo. A chave vale por 30 minutos;
// depois disso, a mesma chave pode gerar um pedido novo.
const VALIDADE_CHAVE_PEDIDO_MIN = 24 * 60; // igual ao guardado na tela
function lerChaveIdempotencia(req) {
  const bruta = req.headers['idempotency-key'] ?? (req.body && req.body.chave_idempotencia);
  if (bruta == null || bruta === '') return { chave: null, erro: 'Chave do pedido ausente. Recarregue a página e tente de novo.' };
  if (!ehTexto(bruta) || !/^[A-Za-z0-9_-]{16,128}$/.test(bruta.trim())) {
    return { chave: null, erro: 'Chave do pedido inválida. Recarregue a página e tente de novo.' };
  }
  return { chave: bruta.trim(), erro: null };
}
function expirarChavesPedido() {
  db.prepare(
    `UPDATE pedidos SET chave_idempotencia = NULL, chave_resumo = NULL
     WHERE chave_idempotencia IS NOT NULL
       AND criado_em < datetime('now', 'localtime', ?)`
  ).run(`-${VALIDADE_CHAVE_PEDIDO_MIN} minutes`);
}
function pedidoPorChave(chave) {
  if (!chave) return null;
  expirarChavesPedido();
  const pedido = db.prepare('SELECT * FROM pedidos WHERE chave_idempotencia = ?').get(chave);
  if (!pedido) return null;
  // Itens corrompidos de pedido legado/manual não derrubam a
  // repetição do checkout: sem itens legíveis o resumo não confere
  // e a resposta é o conflito de chave, nunca um 500.
  try { pedido.itens = JSON.parse(pedido.itens); } catch { pedido.itens = []; }
  return pedido;
}

// A chave sozinha não devolve o pedido: quem repetir o envio precisa
// mandar o MESMO pedido (mesmo cliente, mesmos dados e itens). Sem
// isso, uma chave vazada/adivinhada entregaria nome, telefone e
// endereço do pedido para qualquer pessoa, e reusar a chave com outro
// carrinho devolveria a compra errada. Guardamos um resumo (hash) do
// corpo normalizado junto do pedido e comparamos na repetição.
function itensParaResumo(itens) {
  if (!Array.isArray(itens)) return null;
  const lista = [];
  for (const item of itens) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
    // Opção pelo RÓTULO normalizado, não pelo id: opção removida e
    // recriada com o mesmo nome (id novo) continua sendo a mesma
    // compra na repetição — pelo id, a chave conflitaria, a tela
    // apagaria a chave e o próximo confirmar duplicaria o pedido.
    // Sem rótulo no corpo, resolve pelo id atual no banco.
    let rotulo = textoUmaLinha(item.variante_rotulo);
    if (!rotulo && item.variante_id) {
      const v = db.prepare('SELECT rotulo FROM variantes WHERE id = ?')
        .get(item.variante_id);
      rotulo = v ? v.rotulo : '';
    }
    lista.push([
      item.produto_id ?? null,
      rotulo ? chaveNome(rotulo) : null,
      item.quantidade ?? null,
    ]);
  }
  return lista.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
}
function resumoPedido(dados) {
  return crypto.createHash('sha256').update(JSON.stringify(dados)).digest('hex');
}
// Pagamentos são os três interruptores fixos (Pix, Dinheiro, Cartão).
// Nome antigo guardado no aparelho ("Cartão de crédito", "cartao",
// "PIX") é reconhecido e gravado na forma fixa; forma fora dos três
// não fecha pedido. Dinheiro é o que libera o campo de troco.
function pagamentoCanonico(pagamento) {
  return ehTexto(pagamento) ? formaPagamentoCanonica(pagamento) : null;
}
function pagamentoEhDinheiro(pagamento) {
  return pagamentoCanonico(pagamento) === 'Dinheiro';
}
function trocoDoCorpo(corpo) {
  const bruto = corpo && typeof corpo === 'object' ? corpo.troco_para : null;
  if (bruto == null || bruto === '') return null;
  // Sem o teto de preço (R$ 1 milhão): o teto do troco é a faixa do
  // total do pedido + R$ 500, conferida na rota — pedido acima de
  // R$ 1 milhão com troco dentro da faixa não é "valor inválido".
  // Valor absurdo continua recusado lá, pela faixa. Aqui também vale
  // para o resumo de idempotência antigo (incluirTroco): troco
  // gravado acima de R$ 1 milhão precisa conferir com o reenvio.
  return dinheiro(bruto, Number.POSITIVE_INFINITY);
}
function resumoCorpoPedido(corpo, clienteId, opcoes = {}) {
  // Observação, complemento, referência e troco NÃO entram (igual à
  // assinatura da tela): editar um deles entre a resposta perdida e
  // a nova tentativa continua sendo a mesma compra. As opções só
  // existem para reconhecer o resumo antigo já gravado.
  const { incluirTroco = false, incluirComplemento = false } = opcoes;
  const dados = corpo && typeof corpo === 'object' ? corpo : {};
  const tipo = dados.tipo_entrega || 'entrega';
  const entrega = tipo === 'entrega';
  return resumoPedido([
    clienteId ?? null,
    textoUmaLinha(dados.cliente_nome),
    telefoneCanonico(dados.telefone) || textoLimpo(dados.telefone),
    tipo,
    entrega ? textoUmaLinha(dados.endereco) : '',
    entrega ? textoUmaLinha(numeroEnderecoParaGuardar(dados)) : '',
    ...(incluirComplemento ? [
      entrega ? textoUmaLinha(textoPerfil(dados.complemento)) : '',
      entrega ? textoUmaLinha(textoPerfil(dados.ponto_referencia)) : '',
    ] : []),
    entrega ? textoUmaLinha(dados.bairro) : '',
    entrega ? 'Muriaé' : (cidadeParaGuardar(dados.cidade) || 'Muriaé'),
    entrega ? cepDigitos(dados.cep) : '',
    ...(opcoes.incluirObservacoes ? [textoUmaLinha(dados.observacoes)] : []),
    pagamentoCanonico(dados.pagamento) || (ehTexto(dados.pagamento) ? dados.pagamento : ''),
    ...(incluirTroco
      ? [pagamentoEhDinheiro(dados.pagamento) ? trocoDoCorpo(dados) : null]
      : []),
    itensParaResumo(dados.itens),
  ]);
}
function resumoPedidoGravado(pedido, opcoes = {}) {
  const { incluirTroco = false, incluirComplemento = false } = opcoes;
  // Pedido antigo, de antes do resumo guardado: reconstrói dos campos
  // gravados (já normalizados) para a comparação continuar valendo.
  return resumoPedido([
    pedido.cliente_id ?? null,
    pedido.cliente_nome,
    pedido.telefone,
    pedido.tipo_entrega,
    pedido.endereco || '',
    pedido.numero || '',
    ...(incluirComplemento ? [
      pedido.complemento || '',
      pedido.ponto_referencia || '',
    ] : []),
    pedido.bairro || '',
    pedido.cidade || 'Muriaé',
    pedido.cep || '',
    ...(opcoes.incluirObservacoes ? [pedido.observacoes || ''] : []),
    pagamentoCanonico(pedido.pagamento) || pedido.pagamento,
    ...(incluirTroco ? [pedido.troco_para ?? null] : []),
    itensParaResumo(pedido.itens),
  ]);
}
// Pedido pronto para a API (Minha conta, painel e resposta do
// checkout): cada item traz o valor da linha (preço x quantidade) e
// o pedido traz a data também em ISO, para a tela formatar sem
// depender do formato "AAAA-MM-DD HH:MM:SS" do banco.
function prepararPedido(pedido) {
  if (!pedido) return pedido;
  const { chave_resumo, chave_idempotencia, ...resto } = pedido;
  let itens = resto.itens;
  if (ehTexto(itens)) {
    try { itens = JSON.parse(itens); } catch { itens = []; }
  }
  resto.itens = (Array.isArray(itens) ? itens : [])
    .filter((item) => item && typeof item === 'object')
    .map((item) => {
      const preco = Number(item.preco) || 0;
      const quantidade = Number(item.quantidade) || 0;
      // Linha em centavos inteiros, igual à soma do subtotal:
      // preço gravado exato multiplica em centavos e a linha bate
      // com o subtotal/WhatsApp. Item legado fora dos centavos
      // (pedido antigo) mantém o arredondamento de antes.
      const precoCentavos = centavosExatos(item.preco);
      const valorItem = precoCentavos != null
        && Number.isInteger(quantidade)
        ? (precoCentavos * quantidade) / 100
        : Math.round(preco * quantidade * 100) / 100;
      return {
        ...item,
        preco_unitario: preco,
        valor_total_item: valorItem,
        subtotal_item: valorItem,
      };
    });
  const data = new Date(String(resto.criado_em || '').replace(' ', 'T'));
  resto.criado_em_iso = Number.isNaN(data.getTime()) ? null : data.toISOString();
  return resto;
}
// Cliente do token do checkout (se houver): token presente mas
// expirado/inválido/conta apagada/sessão encerrada NÃO vira convidado
// em silêncio. Devolve { clienteId } ou { sessaoExpirada: true }.
function clienteDoCheckout(req) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ') || !header.slice(7).trim()) return { clienteId: null };
  try {
    const { verificarToken } = require('./src/auth');
    const dados = verificarToken(header.slice(7));
    if (dados.tipo !== 'cliente') throw new Error('tipo');
    const conta = db.prepare('SELECT token_versao FROM clientes WHERE id = ?').get(dados.id);
    if (!conta || (dados.tv || 0) !== (conta.token_versao || 0) || sessaoRevogada(dados)) {
      throw new Error('cliente inexistente ou sessão encerrada');
    }
    return { clienteId: dados.id };
  } catch {
    return { sessaoExpirada: true };
  }
}
const MENSAGEM_SESSAO_CHECKOUT = 'Sua sessão expirou. Entre de novo para o pedido ficar salvo na sua conta — o que você digitou continua aqui.';
// Repetição com a mesma chave: só devolve o pedido se o corpo e o
// cliente forem os mesmos que criaram a chave; senão recusa sem
// mostrar dado nenhum do pedido original.
function responderPedidoRepetido(req, res, pedidoExistente) {
  const { clienteId, sessaoExpirada } = clienteDoCheckout(req);
  if (sessaoExpirada) return erro(res, 401, MENSAGEM_SESSAO_CHECKOUT);
  const esperado = pedidoExistente.chave_resumo || resumoPedidoGravado(pedidoExistente);
  // Resumo novo (sem observação/complemento/referência/troco, opção
  // pelo rótulo) reconstruído do pedido gravado; resumo antigo já
  // gravado continua valendo na combinação completa, para chave
  // criada antes desta correção não conflitar à toa.
  const confere = resumoCorpoPedido(req.body, clienteId)
      === resumoPedidoGravado(pedidoExistente)
    || resumoCorpoPedido(req.body, clienteId,
      { incluirTroco: true, incluirComplemento: true, incluirObservacoes: true })
      === esperado;
  if (!confere) {
    return res.status(409).json({ erro: 'Este envio já foi usado para outro pedido (ex.: conta trocada entre tentativas). Confira e confirme de novo.', chave_conflito: true });
  }
  // Pedido já cancelado pela loja não volta como "confirmado": avisa e
  // a tela mantém o carrinho para a pessoa decidir se pede de novo.
  if (pedidoExistente.status === 'cancelado') {
    return res.status(409).json({
      erro: `O pedido #${pedidoExistente.id} já foi cancelado pela loja, então este envio não vale mais. Confira o carrinho e confirme de novo se quiser fazer um pedido novo.`,
      pedido_cancelado: true,
      status: 'cancelado',
    });
  }
  return res.status(201).json({ ...prepararPedido(pedidoExistente), duplicado: true });
}

// A chave da previsão inclui a janela de 1 a 2 horas: janela de
// horas atrás (checkout aberto das 9h07 às 11h30) não confere e o
// pedido para para reconfirmar. Mas a janela andando entre a tela
// conferir e o servidor gravar não pode virar loop de 409: só a
// janela andando até 15 minutos (mesma tolerância da tela depois
// do pop-up e do protótipo), com todo o resto da chave igual,
// ainda confere.
function previsaoEsperadaConfere(esperada, atual) {
  if (esperada === atual) return true;
  if (!ehTexto(esperada) || !ehTexto(atual)) return false;
  const janelaDe = (chave) => {
    const m = /:janela-(\d+)-(\d+)$/.exec(chave);
    return m ? { inicio: Number(m[1]), fim: Number(m[2]),
      resto: chave.slice(0, m.index) } : null;
  };
  const a = janelaDe(esperada);
  const b = janelaDe(atual);
  return !!a && !!b && a.resto === b.resto
    && Math.abs(a.inicio - b.inicio) <= 15
    && Math.abs(a.fim - b.fim) <= 15;
}

app.post('/api/pedidos', (req, res) => {
  limparPromocoesVencidas();
  const { chave: chaveIdempotencia, erro: erroChave } = lerChaveIdempotencia(req);
  if (erroChave) return erro(res, 400, erroChave);
  // Repetição do mesmo envio: devolve o pedido que já existe, sem
  // validar de novo nem baixar estoque outra vez.
  const pedidoExistente = pedidoPorChave(chaveIdempotencia);
  if (pedidoExistente) return responderPedidoRepetido(req, res, pedidoExistente);
  const config = getAllConfig();
  const {
    cliente_nome, telefone, tipo_entrega = 'entrega',
    endereco = '', numero = '', sem_numero = false, complemento = '', ponto_referencia = '',
    bairro = '', cidade = 'Muriaé', cep = '', uf = '',
    observacoes = '', pagamento, troco_para = null, itens = [],
  } = req.body;

  if (!textoLimpo(telefone)) {
    return erro(res, 400, 'Informe nome e telefone.');
  }
  // Nome de verdade, igual ao da equipe: "null", "12345" e nome de
  // uma letra só não fecham pedido (a loja precisa saber para quem
  // está entregando e como chamar a pessoa no WhatsApp).
  if (!nomeEquipeValido(cliente_nome)) {
    return erro(res, 400, 'Informe o nome de verdade (pelo menos duas letras).');
  }
  const camposPedido = { cliente_nome, endereco, numero, complemento, ponto_referencia, bairro, cidade, observacoes };
  for (const [campo, limite] of Object.entries(LIMITES_PEDIDO)) {
    // Grafemas do texto limpo que vai ser gravado, igual ao
    // cadastro/perfil: emoji conta 1 no nome/endereço/observação.
    const limpoPedido = campo === 'numero'
      ? numeroEnderecoLimpo(camposPedido[campo])
      : campo === 'cidade' ? cidadeParaGuardar(camposPedido[campo])
        : textoUmaLinha(camposPedido[campo]);
    if (ehTexto(camposPedido[campo])
        && comprimentoVisivel(limpoPedido) > limite) {
      return erro(res, 400, `Um campo do pedido passou do tamanho permitido (${limite} caracteres). Encurte e tente de novo.`);
    }
  }
  if (!telefoneCanonico(telefone)) {
    return erro(res, 400, MENSAGEM_TELEFONE);
  }
  if (!['entrega', 'retirada'].includes(tipo_entrega)) return erro(res, 400, 'Tipo de entrega inválido.');
  if (![endereco, numero, complemento, ponto_referencia, bairro, cidade, cep, uf, observacoes].every(textoOpcionalValido)
    || typeof sem_numero !== 'boolean') {
    return erro(res, 400, 'Confira o endereço informado e tente de novo.');
  }
  if (tipo_entrega === 'entrega') {
    if (!textoLimpo(endereco) || !textoLimpo(bairro)
      || (!textoLimpo(numero) && !semNumeroEndereco(req.body))) {
      return erro(res, 400, 'Informe o endereço completo para entrega em Muriaé: rua, número (ou marque Sem número) e bairro.');
    }
    // Endereço de verdade, não só preenchido: rua "undefined",
    // bairro "x", número "0" ou "abc!!!" não levam o motoboy a
    // lugar nenhum — recusa dizendo o que corrigir.
    if (!ruaEntregaValida(endereco)) {
      return erro(res, 400, 'Informe a rua/avenida de verdade para a entrega (ex.: Rua das Flores).');
    }
    if (!numeroEntregaValido(req.body)) {
      return erro(res, 400, 'Informe o número da casa de verdade (ex.: 123 ou 123A) ou marque Sem número.');
    }
    if (!bairroEntregaValido(bairro)) {
      return erro(res, 400, 'Informe o bairro de verdade para a entrega.');
    }
    // A entrega é só em Muriaé: outra cidade não fecha pedido de entrega
    // (retirada na loja continua liberada para qualquer pessoa). O CEP
    // conferido é o do endereço de ENTREGA — o CEP de onde a pessoa
    // mora, guardado no cadastro, pode ser de outra cidade.
    if (!cidadeEhMuriae(cidade || 'Muriaé')) {
      return erro(res, 400, 'A entrega é só em Muriaé. Para outra cidade, escolha a retirada na loja.');
    }
    if (!cepEhMuriae(cep)) return erro(res, 400, MENSAGEM_CEP_ENTREGA);
    // Cidade x CEP x UF incoerentes na entrega também são recusados
    // (ex.: Muriaé com UF de outro estado vinda da busca de CEP).
    const problemaEndereco = problemaCoerenciaEndereco(
      { cidade: cidade || 'Muriaé', cep, uf });
    if (problemaEndereco) return erro(res, 400, problemaEndereco);
  } else if (textoUmaLinha(cidade) && !cidadeValida(cidade)) {
    // Retirada grava a cidade de onde a pessoa vem (quando manda):
    // "1"/"12345"/só emoji não entra, igual ao cadastro/perfil.
    // Vazia continua valendo e grava Muriaé, como antes.
    return erro(res, 400, 'Informe a cidade de verdade (pelo menos duas letras) ou deixe o campo vazio.');
  }
  // Só os três interruptores fixos, e só os ligados: Pix, Dinheiro
  // ou Cartão. Nome antigo ("Cartão de crédito") é aceito e gravado
  // como Cartão; desligado ou fora dos três é recusado.
  const pagamentoFinal = pagamentoCanonico(pagamento);
  if (!pagamentoFinal || !config.formas_pagamento.includes(pagamentoFinal)) {
    return erro(res, 400, 'Forma de pagamento inválida. Escolha uma das formas aceitas pela loja.');
  }
  // Troco só faz sentido pagando em dinheiro: em outra forma, valor
  // de troco vindo no envio é recusado em vez de gravado à toa.
  // Sem o teto de preço: quem limita o troco é a faixa total + R$ 500
  // conferida abaixo, depois do total esperado (ver trocoDoCorpo).
  const trocoPara = troco_para == null || troco_para === ''
    ? null : dinheiro(troco_para, Number.POSITIVE_INFINITY);
  if (troco_para != null && troco_para !== '' && pagamentoFinal !== 'Dinheiro') {
    return erro(res, 400, 'Troco só vale para pagamento em dinheiro. Nada foi registrado — confira a forma de pagamento e tente de novo.');
  }
  if (troco_para != null && troco_para !== '' && (trocoPara == null || !(trocoPara > 0))) {
    return erro(res, 400, 'Informe um valor de troco válido, com vírgula (ex.: 100,00), ou deixe o campo vazio.');
  }
  if (!Array.isArray(itens) || itens.length === 0) {
    return erro(res, 400, 'O carrinho está vazio.');
  }
  if (itens.length > LIMITES.itensPorPedido) {
    return erro(res, 400, `O pedido pode ter no máximo ${LIMITES.itensPorPedido} itens diferentes. Divida em dois pedidos, por favor.`);
  }

  // Os preços são calculados no servidor a partir do banco — o cliente
  // nunca define o valor do pedido. Com variação escolhida, o preço e
  // o estoque são os da variação (com a promoção própria dela, quando
  // vigente — sem percentual do produto); sem variação, valem o preço
  // e o estoque do produto, com a promoção do produto.
  const itensPedido = [];
  // Soma por produto/variação: o mesmo item repetido no pedido não pode
  // passar do estoque somando as repetições (4 + 4 com estoque 5).
  const pedidoPorItem = new Map();
  let subtotal = 0;
  for (const item of itens) {
    if (!item || typeof item !== 'object' || Array.isArray(item)
        || !inteiroValido(item.produto_id, 1)) {
      return erro(res, 400, 'Há um item inválido no carrinho. Recarregue a página e tente de novo.');
    }
    // Quantidade precisa ser inteira e pelo menos 1: 0, negativa,
    // fracionária ou texto são recusados, nunca viram 1 em silêncio.
    if (!inteiroValido(item.quantidade, 1) || item.quantidade > LIMITES.quantidadePorItem) {
      return erro(res, 400, `A quantidade de cada item precisa ser um número inteiro de 1 a ${LIMITES.quantidadePorItem}.`);
    }
    if (item.variante_id != null && item.variante_id !== ''
        && !inteiroValido(item.variante_id, 1)) {
      return erro(res, 400, 'Há uma opção inválida no carrinho. Recarregue a página e tente de novo.');
    }
    const produto = db.prepare('SELECT * FROM produtos WHERE id = ? AND ativo = 1').get(item.produto_id);
    if (!produto) return erro(res, 400, 'Um produto do carrinho não está mais disponível na loja. Nada foi registrado — atualize a página, confira o carrinho e tente de novo.');
    const quantidade = item.quantidade;
    let variante = null;
    let varianteRotulo = '';
    // Produto com opções exige a opção escolhida: sem ela, o pedido
    // sairia pelo preço base e baixaria o estoque errado.
    // Opção escolhida pode vir só pelo RÓTULO (sem id): ele vale
    // igual ao id. Só exige escolher quando não veio id NEM rótulo.
    const rotuloPedido = textoUmaLinha(item.variante_rotulo);
    if ((item.variante_id == null || item.variante_id === '') && !rotuloPedido
        && db.prepare('SELECT 1 FROM variantes WHERE produto_id = ? LIMIT 1').get(produto.id)) {
      return erro(res, 400, `Escolha uma opção de ${produto.nome} (ex.: tamanho ou peso) para continuar.`);
    }
    if ((item.variante_id != null && item.variante_id !== '') || rotuloPedido) {
      variante = varianteDoCarrinho(produto.id,
        item.variante_id || null, rotuloPedido);
      if (!variante) {
        // Opção que sumiu (inclusive removendo TODAS as opções) NÃO
        // vira venda pelo preço/estoque base em silêncio: o cliente
        // escolheu aquela opção, não o produto sem opção.
        return erro(res, 400, `A opção escolhida de ${produto.nome} não existe mais. Escolha outra opção e tente de novo.`);
      }
      varianteRotulo = variante.rotulo;
    }
    // O preço é o vigente na hora do pedido: promocional só quando a
    // promoção está dentro da janela agendada; fora dela, o normal.
    const precoBruto = precoVarianteVigente(produto, variante);
    // Preço vigente fora dos centavos inteiros (0.004, 2.675),
    // zero/negativo ou acima do teto do painel (1e12) só existe em
    // dado legado/manual: pedido não fecha grátis, arredondado nem
    // astronômico — o cliente é avisado e a loja corrige o
    // cadastro. Promocional torto com base certa não cai aqui:
    // emPromocao já ignora e cobra a base.
    const precoCentavos = precoVendavelCentavos(precoBruto);
    if (precoCentavos == null) {
      return erro(res, 400, `${produto.nome} está com o preço em revisão na loja e não pode ser pedido agora. Tente de novo mais tarde ou fale com a loja.`);
    }
    const preco = precoCentavos / 100;
    // Estoque texto/fracionário/negativo legado vale 0 (esgotado),
    // nunca "sem limite" (Math.max com 'abc' virava NaN e 999
    // fechava) nem "Restam 2.5" com sobra invendável.
    const disponivel = estoqueDisponivel(
      variante ? variante.estoque : produto.estoque);
    const chaveItem = `${produto.id}|${variante ? variante.id : ''}`;
    const totalPedidoItem = (pedidoPorItem.get(chaveItem) || 0) + quantidade;
    pedidoPorItem.set(chaveItem, totalPedidoItem);
    if (totalPedidoItem > LIMITES.quantidadePorItem) {
      return erro(res, 400, `A quantidade de cada item precisa ser no máximo ${LIMITES.quantidadePorItem}, somando repetições.`);
    }
    if (totalPedidoItem > disponivel) {
      return erro(res, 400, `Estoque insuficiente para ${produto.nome}${varianteRotulo ? ` (${varianteRotulo})` : ''}. Restam ${disponivel}.`);
    }
    subtotal += precoCentavos * quantidade; // soma em centavos exatos
    itensPedido.push({
      produto_id: produto.id,
      variante_id: variante ? variante.id : null,
      variante_rotulo: varianteRotulo,
      nome: produto.nome, preco, quantidade,
    });
  }
  const subtotalCentavos = subtotal;
  subtotal = subtotalCentavos / 100;
  const taxaEntrega = tipo_entrega === 'retirada' ? 0
    : (subtotalCentavos >= Math.round(config.frete_gratis_acima * 100)
      ? 0 : config.taxa_entrega);
  const total = (subtotalCentavos + Math.round(taxaEntrega * 100)) / 100;
  // Se veio com token de cliente, vincula o pedido à conta dele.
  // Token presente mas expirado/inválido NÃO vira pedido de convidado
  // em silêncio: a pessoa acha que comprou logada e o pedido some da
  // conta dela. Avisa para entrar de novo (o checkout mantém o digitado).
  const clienteCheckout = clienteDoCheckout(req);
  if (clienteCheckout.sessaoExpirada) return erro(res, 401, MENSAGEM_SESSAO_CHECKOUT);
  const clienteId = clienteCheckout.clienteId;

  // Total que a tela mostrou ao cliente: se preço ou taxa mudou com
  // o checkout aberto, o pedido NÃO fecha cobrando outro valor em
  // silêncio — devolve o total novo para a tela atualizar e a pessoa
  // confirmar de novo vendo o valor certo.
  if (req.body.total_esperado != null && req.body.total_esperado !== ''
      && (typeof req.body.total_esperado !== 'number'
        || !Number.isFinite(req.body.total_esperado)
        || req.body.total_esperado < 0
        || req.body.total_esperado > LIMITES.preco * LIMITES.itensPorPedido * LIMITES.quantidadePorItem)) {
    return erro(res, 400, 'Confira o total do pedido e tente de novo.');
  }
  // null/vazio é campo AUSENTE, não R$ 0,00: Number(null) é 0 e
  // pedido válido voltava 409 "preço mudou" para quem manda null.
  const totalEsperado = req.body.total_esperado == null
    || req.body.total_esperado === '' ? NaN : Number(req.body.total_esperado);
  if (Number.isFinite(totalEsperado) && Math.abs(totalEsperado - total) > 0.004) {
    return res.status(409).json({
      erro: 'O preço ou a taxa de entrega mudou enquanto você finalizava. Confira o novo total e confirme de novo.',
      preco_mudou: true, subtotal, taxa_entrega: taxaEntrega, total,
    });
  }
  // Faixa do troco só DEPOIS da conferência do total esperado:
  // preço que mudou com o checkout aberto devolve o 409 que
  // atualiza a tela, não um erro de troco com o total velho.
  if (trocoPara != null && Math.round(trocoPara * 100) < Math.round(total * 100)) {
    return erro(res, 400, `O valor para o troco precisa ser pelo menos o total do pedido (${formatarReais(total)}). Confira e tente de novo.`);
  }
  if (trocoPara != null
      && Math.round(trocoPara * 100) > Math.round((total + TROCO_ACIMA_DO_TOTAL_MAX) * 100)) {
    return erro(res, 400, `O valor para o troco está alto demais para este pedido (no máximo ${formatarReais(total + TROCO_ACIMA_DO_TOTAL_MAX)}). Confira o valor ou deixe o campo vazio.`);
  }


  // Previsão de recebimento pela regra de horários da loja, na hora
  // de Muriaé: dentro do horário sai hoje; depois do fechamento da
  // entrega (ou domingo fechado), sai no próximo dia de entrega —
  // sem bloquear o pedido. Se a tela mostrou outra previsão (o
  // horário virou com o checkout aberto), para e pede confirmação
  // de novo vendo o aviso certo, igual à mudança de total.
  const previsao = previsaoRecebimento(tipo_entrega, config.horarios, new Date(), config.datas_fechadas, config.horarios_especiais, config.pausas);
  if (req.body.previsao_esperada != null
      && !previsaoEsperadaConfere(req.body.previsao_esperada, previsao.chave)) {
    return res.status(409).json({
      erro: `${previsao.aviso} Confira e confirme de novo se estiver de acordo.`,
      previsao_mudou: true,
      previsao_recebimento: previsao.texto,
      previsao_chave: previsao.chave,
    });
  }

  // Limite justo de pedidos: só pedido válido e pronto para gravar
  // conta (erro de formulário não pune ninguém). O teto principal é
  // por telefone; o por rede é alto, para Wi-Fi/rede móvel
  // compartilhada não bloquear clientes diferentes uns pelos outros.
  const fonePedido = telefoneCanonico(telefone);
  // Teto do telefone é SÓ pelo telefone, sem a rede: trocar de rede
  // não zera (antes rotacionar rede drenava estoque com pedido
  // falso). O outro lado, aceito: alguém usando o telefone de outra
  // pessoa pode travar os pedidos dela por 15 minutos.
  if (bloqueadoPorTentativasConta(res, 'criar-pedido-fone', fonePedido,
    'Muitos pedidos seguidos para este telefone.')) return;
  if (bloqueadoPorTentativas(req, res, 'criar-pedido-rede', '',
    'Muitos pedidos seguidos desta rede.')) return;
  registrarFalhaTentativaConta('criar-pedido-fone', fonePedido, 10, 15 * 60 * 1000);
  registrarFalhaTentativa(req, 'criar-pedido-rede', '', 60, 15 * 60 * 1000);

  // Baixa o estoque (da variação escolhida, ou do produto) e grava o
  // pedido na mesma transação, para não vender o que não tem. O marco
  // do aviso (aviso_seq) também é consumido aqui dentro, da sequência
  // persistente própria — nunca é o id: marco igual ao id do próximo
  // pedido fazia esse próximo nascer já "visto" e nunca apitar.
  db.exec('BEGIN');
  let r;
  try {
    const marcoAviso = proximoMarcoAvisoPedido();
    for (const item of itensPedido) {
      if (item.variante_id) {
        db.prepare('UPDATE variantes SET estoque = estoque - ? WHERE id = ?')
          .run(item.quantidade, item.variante_id);
      } else {
        db.prepare('UPDATE produtos SET estoque = estoque - ? WHERE id = ?')
          .run(item.quantidade, item.produto_id);
      }
      // Estoque mudou: a versão sobe para uma tela de edição aberta
      // antes do pedido não salvar por cima restaurando o estoque.
      db.prepare('UPDATE produtos SET versao = versao + 1 WHERE id = ?').run(item.produto_id);
    }
    r = db.prepare(
      `INSERT INTO pedidos
       (cliente_id, cliente_nome, telefone, tipo_entrega, endereco, numero,
        complemento, ponto_referencia, bairro, cidade,
        cep, observacoes, pagamento, troco_para, subtotal, taxa_entrega, total, chave_idempotencia, chave_resumo, itens, aviso_seq, previsao_recebimento)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      clienteId, textoUmaLinha(cliente_nome), telefoneCanonico(telefone), tipo_entrega,
      // Retirada não pede endereço de entrega: não guarda endereço à
      // toa — complemento e ponto de referência também são limpos,
      // mesmo se vierem preenchidos no envio.
      tipo_entrega === 'entrega' ? textoUmaLinha(endereco) : '',
      tipo_entrega === 'entrega' ? textoUmaLinha(numeroEnderecoParaGuardar(req.body)) : '',
      tipo_entrega === 'entrega' ? textoUmaLinha(textoPerfil(complemento)) : '',
      tipo_entrega === 'entrega' ? textoUmaLinha(textoPerfil(ponto_referencia)) : '',
      tipo_entrega === 'entrega' ? textoUmaLinha(bairro) : '',
      tipo_entrega === 'entrega' ? 'Muriaé' : (cidadeParaGuardar(cidade) || 'Muriaé'),
      tipo_entrega === 'entrega' ? cepDigitos(cep) : '',
      textoUmaLinha(observacoes),
      pagamentoFinal, trocoPara, subtotal, taxaEntrega, total, chaveIdempotencia,
      chaveIdempotencia ? resumoCorpoPedido(req.body, clienteId) : null, JSON.stringify(itensPedido),
      marcoAviso, previsao.texto
    );
    // Comprou: o carrinho esquecido some da aba do lojista na mesma
    // transação do pedido. Se sobrar item no carrinho da tela (outra
    // aba adicionou durante o envio), a sincronização seguinte
    // recria o espelho só com o que sobrou. Pedido de convidado com
    // o mesmo telefone de um cadastro também apaga o espelho dessa
    // conta: a pessoa comprou, só não estava logada — lembrar o
    // carrinho dela depois seria lembrar quem já comprou. (Só
    // apaga o espelho; nada do cadastro é revelado na resposta.)
    if (clienteId) {
      db.prepare('DELETE FROM carrinhos_clientes WHERE cliente_id = ?')
        .run(clienteId);
    } else {
      db.prepare(
        `DELETE FROM carrinhos_clientes
          WHERE cliente_id IN (SELECT id FROM clientes WHERE telefone = ?)`)
        .run(telefoneCanonico(telefone));
    }
    db.exec('COMMIT');
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch { /* já sem transação */ }
    // Dois envios com a mesma chave ao mesmo tempo: o índice único
    // barra o segundo e ele recebe o pedido que o primeiro criou.
    const repetido = pedidoPorChave(chaveIdempotencia);
    if (repetido) return responderPedidoRepetido(req, res, repetido);
    console.error(err);
    return erro(res, 500, 'Não foi possível registrar o pedido.');
  }

  const pedido = db.prepare('SELECT * FROM pedidos WHERE id = ?').get(r.lastInsertRowid);
  res.status(201).json(prepararPedido(pedido));
});

// Busca em pedidos: número, nome, telefone, itens, endereço completo
// (rua, número, complemento, ponto de referência, bairro, cidade),
// CEP, forma de pagamento, tipo (entrega/retirada), status, data
// ("05/11/2026", "05/11", "novembro", "2026", dia da semana da
// criação "sexta"), valor total ("R$ 57,00") e observações. Sem
// acento nem ordem de palavras, igual à busca de
// produtos. Telefone pode ser
// digitado do jeito que a pessoa lê — "(32) 98853-2033",
// "32 98853-2033", "+55 32 98853-2033" ou só o final — porque a
// conferência é pelos dígitos contra o telefone guardado.
const MESES_BUSCA_PEDIDO = [
  ['janeiro', 'jan'], ['fevereiro', 'fev'], ['marco', 'mar'],
  ['abril', 'abr'], ['maio', 'mai'], ['junho', 'jun'],
  ['julho', 'jul'], ['agosto', 'ago'], ['setembro', 'set'],
  ['outubro', 'out'], ['novembro', 'nov'], ['dezembro', 'dez'],
];
// Dia da semana da CRIAÇÃO do pedido (domingo primeiro, igual ao
// getUTCDay da data gravada): "sexta", "sexta-feira", "sex" e
// "sextafeira" acham quem foi criado na sexta — antes só a
// previsão escrita no pedido casava, e criado sexta com previsão
// sábado aparecia no sábado e não na sexta.
const DIAS_SEMANA_BUSCA_PEDIDO = [
  ['domingo', 'dom'], ['segunda', 'seg', 'segundafeira'],
  ['terca', 'ter', 'tercafeira'], ['quarta', 'qua', 'quartafeira'],
  ['quinta', 'qui', 'quintafeira'], ['sexta', 'sex', 'sextafeira'],
  ['sabado', 'sab'],
];
const UFS_BUSCA = new Set(['ac','al','ap','am','ba','ce','df','es','go','ma','mt','ms','mg','pa','pb','pr','pe','pi','rj','rn','rs','ro','rr','sc','sp','se','to']);
// "Muriaé MG" / "Muriaé/MG": a UF junto da cidade não é palavra de
// busca (a cidade guardada não traz a UF) — descartada quando há
// outra palavra; UF sozinha continua buscando o que houver.
function semUfDaBusca(palavras) {
  return palavras.length > 1
    ? palavras.filter((palavra) => !UFS_BUSCA.has(palavra)) : palavras;
}
// Análise do termo buscado, igual para todos os pedidos da mesma
// busca: antes ela era refeita pedido a pedido (20 mil vezes por
// tecla). Cache pequeno por termo; encheu, limpa e recomeça.
const cacheAnaliseBuscaPedido = new Map();
function analisarTextoBuscaPedido(textoBusca) {
  // Valor total do pedido: "R$ 57,00", "57,00", "R$ 57" e
  // "57 reais" conferem contra o total gravado. O trecho sai do
  // resto da análise para os dígitos dele não virarem telefone/
  // CEP/número de item. Número solto sem R$/centavos continua
  // sendo nº do pedido/item/telefone, como antes; medida com
  // unidade grudada ("1,50kg") não é valor.
  let valorCentavos = null;
  const textoSemValor = String(textoBusca).replace(
    /(?:r\$\s*)?(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{2}))?\s+reais\b|(?:r\$\s*)?(\d{1,3}(?:\.\d{3})+|\d+),(\d{2})(?![\d\p{L}])|r\$\s*(\d{1,3}(?:\.\d{3})+|\d+)(?![\d.,])/iu,
    (trecho, reaisInteiro, reaisCentavos, virgulaInteiro,
      virgulaCentavos, soReaisInteiro) => {
      const inteiro = reaisInteiro || virgulaInteiro || soReaisInteiro;
      const centavos = reaisCentavos || virgulaCentavos || '00';
      valorCentavos = Number(inteiro.replace(/\./g, '')) * 100
        + Number(centavos);
      return ' ';
    });
  const palavrasBrutas = semUfDaBusca(palavrasDaBusca(textoSemValor));
  // "sexta-feira" chega em duas palavras e a "feira" não filtra
  // nada sozinha: sai quando vem depois do dia da semana.
  const palavras = palavrasBrutas.filter((palavra, i) =>
    !(palavra === 'feira'
      && ['segunda', 'terca', 'quarta', 'quinta', 'sexta']
        .includes(palavrasBrutas[i - 1])));
  // Fórmula com hífen ("10-10-10", partes curtas) é palavra de
  // item, não número solto: entra na conferência de texto, exata.
  // Sequência longa ("99138-2020", "36880-000") continua sendo
  // telefone/CEP pelos dígitos, logo abaixo.
  const palavrasTexto = palavras.filter((palavra) =>
    (/[a-z]/.test(palavra) || /^\d{1,3}(?:-\d{1,3})+$/.test(palavra))
    && palavra !== 'pedido');
  const digitosBusca = textoSemValor.replace(/\D/g, '');
  return {
    textoBusca,
    palavras,
    palavrasTexto,
    digitosBusca,
    valorCentavos,
    querNumeroPedido: palavras.includes('pedido'),
    partesNumero: palavras.filter((palavra) => /^\d+$/.test(palavra)),
    pareceTelefone: digitosBusca.length >= 9
      || (digitosBusca.length >= 8 && /[()+\-]/.test(textoSemValor)),
    // Sequência numérica longa com hífen ("99999-999" CEP que não
    // existe, "9999-9999", "99999-99") que não casou como telefone
    // nem CEP NÃO some da busca: ela não é palavra de texto (parte
    // longa demais para fórmula) nem número solto, e o
    // numeros.every vazio devolvia TODOS os pedidos. Só passa se o
    // texto do pedido tiver a sequência exata (código de item com
    // hífen); senão reprova este pedido.
    sequenciasHifen: palavras.filter((palavra) =>
      /^\d+(?:-\d+)+$/.test(palavra)
      && !/^\d{1,3}(?:-\d{1,3})+$/.test(palavra)),
    numeros: palavras.filter((palavra) => /^\d+$/.test(palavra)),
    // Ano de 4 dígitos sozinho ("2026") é busca por ano; dia/ano
    // junto do nome do mês ("05 novembro", "novembro 26") conferem
    // contra a data do pedido. Número curto sozinho continua sendo
    // nº do pedido/item como antes ("11" não vira novembro inteiro).
    temNomeMes: palavrasTexto.some((palavra) =>
      MESES_BUSCA_PEDIDO.some(([nome, abrev]) =>
        palavra === nome || palavra === abrev)),
  };
}
function analisarBuscaPedido(busca) {
  const chave = String(busca || '');
  const guardada = cacheAnaliseBuscaPedido.get(chave);
  if (guardada) return guardada;
  // "+55" explícito é código do país, não DDD/pedaço do número:
  // sai ANTES das regras de telefone, senão "+55 32 2033" (8
  // dígitos) não casava com nada, embora "32 2033" achasse.
  // Sem o "+", "55 ..." continua podendo ser DDD 55.
  const textoBruto = chave.trim()
    .replace(/(^|\s)\+\s*55(?=[\s(]|$)/g, '$1')
    .replace(/\s+/g, ' ').trim();
  const analise = {
    textoBruto,
    // Só "+55" não é busca: ninguém, em vez da lista inteira.
    retornoVazio: !/\d/.test(chave),
    data: null,
    semData: textoBruto ? analisarTextoBuscaPedido(textoBruto) : null,
    comData: null,
  };
  if (textoBruto) {
    // Data do pedido também é buscável, em Meus pedidos e no painel
    // (mesmo mecanismo): "05/11/2026", "05/11", "5/11/26",
    // "2026-11-05", "novembro", "novembro 2026", "05 novembro" e só
    // "2026" acham o pedido daquele dia/mês/ano. A data escrita com
    // barra (ou ISO) é conferida contra o criado_em e sai do resto
    // da busca, para os dígitos dela não virarem telefone/CEP/número
    // de item. Fórmula com hífen ("10-10-10") não é data e continua
    // buscando o item.
    let dataEscrita = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/.exec(textoBruto)
      || /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?\b/.exec(textoBruto)
      || /\b(\d{1,2})-(\d{1,2})-(\d{4})\b/.exec(textoBruto);
    let curta = false;
    if (!dataEscrita) {
      // "13-11-26" também é data (dia-mês-ano curto), igual a
      // "13/11/26". Só vale como data quando casa com a data DESTE
      // pedido: fórmula de adubo "10-10-10" continua buscando o
      // item, porque não é a data do pedido e cai na busca de
      // texto. Por isso as duas variantes ficam prontas aqui.
      dataEscrita = /\b(\d{1,2})-(\d{1,2})-(\d{2})\b/.exec(textoBruto);
      curta = !!dataEscrita;
    }
    if (dataEscrita) {
      const iso = /^\d{4}-/.test(dataEscrita[0]);
      const dia = Number(iso ? dataEscrita[3] : dataEscrita[1]);
      const mes = Number(dataEscrita[2]);
      let ano = iso ? Number(dataEscrita[1])
        : (dataEscrita[3] ? Number(dataEscrita[3]) : null);
      if (ano != null && ano < 100) ano += 2000;
      const resto = (textoBruto.slice(0, dataEscrita.index)
        + ' ' + textoBruto.slice(dataEscrita.index + dataEscrita[0].length))
        .replace(/\s+/g, ' ').trim();
      analise.data = {
        dia, mes, ano, curta,
        invalida: dia < 1 || dia > 31 || mes < 1 || mes > 12,
        resto,
      };
      analise.comData = resto ? analisarTextoBuscaPedido(resto) : null;
    }
  }
  if (cacheAnaliseBuscaPedido.size >= 50) cacheAnaliseBuscaPedido.clear();
  cacheAnaliseBuscaPedido.set(chave, analise);
  return analise;
}
function pedidoCasaBusca(p, busca) {
  const analise = analisarBuscaPedido(busca);
  if (!analise.textoBruto) return analise.retornoVazio;
  const criado = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(p.criado_em || ''));
  const dataPedido = criado
    ? { ano: Number(criado[1]), mes: Number(criado[2]), dia: Number(criado[3]) }
    : null;
  let termo = analise.semData;
  if (analise.data) {
    const { dia, mes, ano, curta, invalida, resto } = analise.data;
    const casaData = !!dataPedido && dataPedido.dia === dia
      && dataPedido.mes === mes
      && (ano == null || dataPedido.ano === ano);
    if (curta) {
      if (casaData) {
        if (!resto) return true;
        termo = analise.comData;
      }
    } else {
      if (invalida || !casaData) return false;
      if (!resto) return true;
      termo = analise.comData;
    }
  }
  const {
    textoBusca, palavras, palavrasTexto, digitosBusca,
    querNumeroPedido, partesNumero, pareceTelefone,
    sequenciasHifen, numeros, temNomeMes, valorCentavos,
  } = termo;
  // Só ligação/símbolo ("para", "!!!") não é busca: nenhum pedido,
  // em vez de despejar a lista inteira. Número/telefone continua
  // valendo pelos dígitos, logo abaixo.
  if (!palavras.length && !/\d/.test(textoBusca)) return false;
  // Valor buscado confere contra o TOTAL do pedido, em centavos
  // exatos; junto de palavra ("vitin R$ 57,00") os dois precisam
  // casar.
  if (valorCentavos != null
      && Math.round(Number(p.total) * 100) !== valorCentavos) return false;
  // Texto indexado do pedido, montado só se a busca precisar dele
  // (busca por telefone/data/número não tokeniza nome/itens/
  // endereço de cada pedido). Mesma normalização da vitrine:
  // plural, sinônimo, começo de palavra e marca junta — "racoes" e
  // "royalcanin" acham o item em Meus pedidos igual à loja.
  let texto = null;
  const textoDoPedido = () => {
    if (texto) return texto;
    // Itens corrompidos de pedido legado/manual: busca pelo resto
    // (nome, número, telefone, data) continua achando o pedido; só
    // o nome do item some da busca, igual aos irmãos que já
    // protegem o JSON.parse. Sem isto o pedido sumia de qualquer
    // busca.
    let itensBrutos = [];
    try { itensBrutos = JSON.parse(p.itens || '[]'); } catch { itensBrutos = []; }
    const itens = (Array.isArray(itensBrutos) ? itensBrutos : [])
      .filter((i) => i && typeof i === 'object');
    const rotuloTipo = p.tipo_entrega === 'retirada'
      ? 'retirada na loja' : 'entrega';
    const rotuloStatus = p.status === 'a_caminho'
      ? 'a caminho acaminho' : String(p.status || '');
    texto = [
      ...tokensBuscaIndexados(p.cliente_nome),
      ...itens.flatMap((i) => tokensBuscaIndexados(`${i.nome} ${i.variante_rotulo || ''}`)),
      ...tokensBuscaIndexados([
        p.endereco, p.numero, p.complemento,
        p.ponto_referencia || p.referencia, p.bairro, p.cidade,
        p.pagamento, rotuloTipo, rotuloStatus, p.observacoes,
        p.previsao_recebimento,
      ].filter(Boolean).join(' ')),
      // Mês do pedido por extenso/abreviado: "novembro" e "nov"
      // acham os pedidos de novembro.
      ...(dataPedido ? MESES_BUSCA_PEDIDO[dataPedido.mes - 1] : []),
      // Dia da semana da criação: "sexta"/"sex" acham quem foi
      // criado na sexta (a previsão continua no texto acima, como
      // sempre). Data gravada impossível não ganha dia da semana.
      ...(() => {
        if (!dataPedido) return [];
        const data = new Date(Date.UTC(
          dataPedido.ano, dataPedido.mes - 1, dataPedido.dia));
        return data.getUTCFullYear() === dataPedido.ano
          && data.getUTCMonth() === dataPedido.mes - 1
          && data.getUTCDate() === dataPedido.dia
          ? DIAS_SEMANA_BUSCA_PEDIDO[data.getUTCDay()] : [];
      })(),
    ];
    return texto;
  };
  if (palavrasTexto.length
      && !palavrasTexto.every((palavra) =>
        correspondePalavraBusca(textoDoPedido(), palavra, palavras.length))) {
    return false;
  }
  // "pedido 2" é o pedido nº 2 exato, não qualquer um com 2 no meio.
  if (querNumeroPedido && digitosBusca) return Number(digitosBusca) === p.id;
  // Sequência longa de dígitos (ou telefone com pontuação) é busca
  // por telefone; número curto continua casando id/texto como antes.
  // DDD + pedaço do número ("(32) 98853", "32 2033", "32 98853")
  // também é telefone, igual a Clientes: 6-7 dígitos que são o
  // começo/pedaço do telefone do pedido acham o pedido. Se não
  // casar como telefone, cai nas regras abaixo (CEP/número/texto),
  // sem bloquear a busca.
  if (digitosBusca.length >= 6 && digitosBusca.length <= 8) {
    const digitosTel = String(p.telefone || '').replace(/\D/g, '');
    const semPaisTel = digitosTel.startsWith('55')
      ? digitosTel.slice(2) : digitosTel;
    if (semPaisTel.includes(digitosBusca)) return true;
    // DDD + pedaço colado ("322033"): idem, sem espaço no meio.
    if (semPaisTel.startsWith(digitosBusca.slice(0, 2))
        && semPaisTel.includes(digitosBusca.slice(2))) return true;
    // DDD + pedaço separado ("32 2033", "(32) 2033"): o DDD casa o
    // começo do número e o pedaço casa em qualquer parte dele.
    if (partesNumero.length >= 2 && partesNumero[0].length === 2) {
      const pedaco = partesNumero.slice(1).join('');
      if (pedaco.length >= 4 && semPaisTel.startsWith(partesNumero[0])
          && semPaisTel.includes(pedaco)) return true;
    }
  }
  if (pareceTelefone) {
    const digitosPedido = String(p.telefone || '').replace(/\D/g, '');
    const semPais = digitosPedido.startsWith('55') ? digitosPedido.slice(2) : digitosPedido;
    // O "termina com" só vale com DDD+ número inteiro (10/11
    // dígitos): telefone vazio casava com qualquer busca
    // (endsWith('') é sempre verdade — CEP/telefone inexistente
    // com hífen trazia esse pedido) e legado sem DDD casava com
    // busca de DDD errado que terminasse no mesmo número.
    if (digitosPedido.includes(digitosBusca) || semPais.includes(digitosBusca)
      || (semPais.length >= 10 && digitosBusca.endsWith(semPais))) return true;
    // 8 dígitos com pontuação também é CEP ("36880-000"): se não
    // casou como telefone, ainda pode casar como CEP logo abaixo.
    if (digitosBusca.length !== 8) return false;
  }
  // CEP pelos dígitos, inteiro ou pelo começo: "36880-000", "36880000"
  // e "36880" acham o pedido; junto de palavra ("centro 36880") a
  // palavra já foi conferida acima e o CEP fecha a busca.
  const cepDigitos = String(p.cep || '').replace(/\D/g, '');
  if (cepDigitos && digitosBusca.length >= 5
      && cepDigitos.startsWith(digitosBusca)) return true;
  if (sequenciasHifen.length
      && !sequenciasHifen.every((sequencia) =>
        correspondePalavraBusca(textoDoPedido(), sequencia, palavras.length))) {
    return false;
  }
  const digitosTelefonePedido = String(p.telefone || '').replace(/\D/g, '');
  return numeros.every((n) => Number(n) === p.id
    // Final do telefone (4+ dígitos) casa como pedaço, igual a
    // Clientes: "98853", "2033" e "vitin 2033" acham o pedido.
    || (n.length >= 4 && digitosTelefonePedido.includes(n))
    || (cepDigitos && n.length >= 4 && cepDigitos.startsWith(n))
    || (!!dataPedido && n.length === 4 && Number(n) === dataPedido.ano)
    || (!!dataPedido && temNomeMes
      && (Number(n) === dataPedido.dia || Number(n) === dataPedido.mes
        || Number(n) === dataPedido.ano
        || (n.length === 2 && Number(n) === dataPedido.ano % 100)))
    || correspondePalavraBusca(textoDoPedido(), n, palavras.length));
}

// A busca normalizada (acento/plural/sinônimo) não cabe em SQL puro,
// então ela vira função registrada no SQLite: o WHERE filtra e o
// LIMIT pagina NO BANCO, e só a página pedida volta para o servidor
// (antes ele lia TODOS os pedidos e filtrava/fatiava em memória a
// cada página — e a aba Pedidos aberta refazia isso a cada 10s).
// Sem db.function (Node antigo), cai para o filtro em memória, com o
// mesmo resultado.
const COLUNAS_BUSCA_PEDIDO = [
  'id', 'cliente_nome', 'telefone', 'tipo_entrega', 'endereco',
  'numero', 'complemento', 'ponto_referencia', 'bairro', 'cidade',
  'cep', 'observacoes', 'pagamento', 'status', 'itens', 'previsao_recebimento',
  'criado_em', 'total',
];
let buscaPedidoNoSql = false;
try {
  if (typeof db.function === 'function') {
    db.function('pedido_casa_busca', { deterministic: true, varargs: true },
      (...valores) => {
        const busca = valores[valores.length - 1];
        const p = {};
        COLUNAS_BUSCA_PEDIDO.forEach((coluna, i) => { p[coluna] = valores[i]; });
        try { return pedidoCasaBusca(p, busca) ? 1 : 0; } catch { return 0; }
      });
    buscaPedidoNoSql = true;
  }
} catch { buscaPedidoNoSql = false; }

// Cursor "antes_de" ("marco:id" do último pedido já mostrado; marco
// é o aviso_seq, ou o id nos antigos). A página seguinte é quem vem
// DEPOIS desse par na ordem (marco DESC, id DESC) — pedido novo no
// topo entre páginas não repete nem esconde nenhum, e marcos iguais
// não se escondem: o id desempata. O formato antigo, só o marco
// numérico, continua aceito (marco menor que o informado).
function cursorPedidos(req) {
  const cursor = ehTexto(req.query.antes_de)
    ? /^([0-9]+)(?::([0-9]+))?$/.exec(req.query.antes_de.trim())
    : null;
  if (!cursor || Number(cursor[1]) <= 0
      || (cursor[2] != null && Number(cursor[2]) <= 0)) return null;
  return {
    marco: Number(cursor[1]),
    id: cursor[2] == null ? null : Number(cursor[2]),
  };
}

// Consulta de pedidos já paginada/filtrada no SQL. Devolve
// { pedidos, total, temMais }: total é o total do filtro (não só o
// que resta depois do cursor) e temMais diz se existe pedido depois
// desta página — é ele que manda no "Mostrar mais", porque o total
// pode crescer com pedido novo no topo e a lista mostrada nunca
// alcançaria esse total. Sem paginação (chamada antiga sem
// pagina/por_pagina), devolve todos os que casam, como antes.
function consultarPedidos(req, condicoesBase, paramsBase, pag) {
  const { status = '', busca = '' } = req.query;
  const condicoes = [...condicoesBase];
  const params = [...paramsBase];
  if (status) { condicoes.push('status = ?'); params.push(status); }
  const temBusca = !!String(busca).trim();
  if (temBusca && buscaPedidoNoSql) {
    condicoes.push(
      `pedido_casa_busca(${COLUNAS_BUSCA_PEDIDO.join(', ')}, ?) = 1`);
    params.push(String(busca));
  }
  const onde = condicoes.join(' AND ');
  const ordem = 'COALESCE(aviso_seq, id) DESC, id DESC';
  if (!pag) {
    let linhas = db.prepare(
      `SELECT * FROM pedidos WHERE ${onde} ORDER BY ${ordem}`).all(...params);
    if (temBusca && !buscaPedidoNoSql) {
      linhas = linhas.filter((p) => pedidoCasaBusca(p, busca));
    }
    return {
      pedidos: linhas.map((p) => prepararPedido(p)),
      total: linhas.length,
      temMais: false,
    };
  }
  const cursor = cursorPedidos(req);
  if (buscaPedidoNoSql) {
    const condicaoPagina = cursor
      ? (cursor.id == null
        ? 'COALESCE(aviso_seq, id) < ?'
        : '(COALESCE(aviso_seq, id) < ?'
          + ' OR (COALESCE(aviso_seq, id) = ? AND id < ?))')
      : '1 = 1';
    const paramsPagina = cursor
      ? (cursor.id == null
        ? [cursor.marco] : [cursor.marco, cursor.marco, cursor.id])
      : [];
    const deslocamento = cursor ? 0 : (pag.pagina - 1) * pag.porPagina;
    if (!temBusca) {
      // Sem busca: COUNT direto e página pelo índice da ordem
      // (COALESCE(aviso_seq, id)) — antes a CTE com COUNT(*) OVER ()
      // materializava e ordenava a tabela inteira a cada recarga
      // de 10s da aba (~140ms com 20 mil pedidos).
      const total = db.prepare(
        `SELECT COUNT(*) AS n FROM pedidos WHERE ${onde}`).get(...params).n;
      const linhas = db.prepare(
        `SELECT * FROM pedidos WHERE ${onde} AND ${condicaoPagina}
          ORDER BY ${ordem} LIMIT ? OFFSET ?`)
        .all(...params, ...paramsPagina, pag.porPagina + 1, deslocamento);
      return {
        pedidos: linhas.slice(0, pag.porPagina)
          .map((p) => prepararPedido(p)),
        total,
        temMais: linhas.length > pag.porPagina,
      };
    }
    // Com busca: uma passada só, devolvendo id+marco de quem casa
    // (antes a CTE trazia SELECT * de TODOS os que casavam e
    // ordenava linha larga — busca de produto com 20 mil
    // resultados levava ~2s). Total é o tamanho dessa lista; a
    // página cheia vem depois, só pelos ids dela.
    const casados = db.prepare(
      `SELECT id, COALESCE(aviso_seq, id) AS marco
         FROM pedidos WHERE ${onde} ORDER BY ${ordem}`).all(...params);
    const total = casados.length;
    const restantes = cursor
      ? casados.filter((p) => (cursor.id == null
        ? p.marco < cursor.marco
        : p.marco < cursor.marco
          || (p.marco === cursor.marco && p.id < cursor.id)))
      : casados.slice(deslocamento);
    const paginaIds = restantes.slice(0, pag.porPagina).map((p) => p.id);
    const porId = new Map((paginaIds.length
      ? db.prepare(
        `SELECT * FROM pedidos WHERE id IN (${paginaIds.map(() => '?').join(',')})`)
        .all(...paginaIds)
      : []).map((p) => [p.id, p]));
    return {
      pedidos: paginaIds.map((id) => prepararPedido(porId.get(id)))
        .filter(Boolean),
      total,
      temMais: restantes.length > pag.porPagina,
    };
  }
  // Reserva sem função SQL: filtra em memória, mas já só com as
  // condições do SQL (status/cliente) aplicadas no banco.
  let linhas = db.prepare(
    `SELECT * FROM pedidos WHERE ${onde} ORDER BY ${ordem}`).all(...params);
  if (temBusca) linhas = linhas.filter((p) => pedidoCasaBusca(p, busca));
  const total = linhas.length;
  const restantes = cursor
    ? linhas.filter((p) => {
      const marco = p.aviso_seq ?? p.id;
      return cursor.id == null
        ? marco < cursor.marco
        : marco < cursor.marco || (marco === cursor.marco && p.id < cursor.id);
    })
    : linhas.slice((pag.pagina - 1) * pag.porPagina);
  return {
    pedidos: restantes.slice(0, pag.porPagina).map((p) => prepararPedido(p)),
    total,
    temMais: restantes.length > pag.porPagina,
  };
}
// Filtro de pedidos inválido é erro claro, não lista vazia disfarçada.
function problemaFiltroPedidos(req) {
  const { status = '', busca = '' } = req.query;
  if (!ehTexto(status) || !ehTexto(busca) || busca.length > 200) {
    return 'Busca de pedidos inválida. Encurte o termo e tente de novo.';
  }
  if (status && !STATUS_VALIDOS.includes(status)) return 'Status de pedido inválido.';
  // Cursor do "Mostrar mais" malformado é erro claro, nunca a
  // primeira página disfarçada (que repetiria pedidos já mostrados).
  // Zerado ("0", "0:0", "1:0") também: marco/id de pedido começa
  // em 1, e o cursorPedidos trataria o zero como "sem cursor".
  const antesDe = req.query.antes_de;
  const cursor = ehTexto(antesDe)
    ? /^([0-9]+)(?::([0-9]+))?$/.exec(antesDe.trim()) : null;
  if (antesDe != null && (!cursor || Number(cursor[1]) < 1
      || (cursor[2] != null && Number(cursor[2]) < 1))) {
    return 'Página inválida. Recarregue a lista e tente de novo.';
  }
  return problemaPaginacao(req);
}

// Meus pedidos (só os do cliente logado), paginados com busca e filtro
// por status: pedido antigo continua achável pelo "mostrar mais".
// A página seguinte vai pelo cursor "antes_de", igual ao painel do
// lojista: pedido novo entre páginas não repete nem esconde nenhum.
app.get('/api/pedidos', exigirCliente, (req, res) => {
  const problema = problemaFiltroPedidos(req);
  if (problema) return erro(res, 400, problema);
  const pag = lerPaginacao(req, 20) || { pagina: 1, porPagina: 20 };
  const { pedidos, total, temMais } =
    consultarPedidos(req, ['cliente_id = ?'], [req.cliente.id], pag);
  if (pag) {
    return res.json(envelopePagina('pedidos', pedidos, total, pag,
      { tem_mais: temMais }));
  }
  res.json(pedidos);
});

// Consulta leve do aviso de andamento: com o site aberto, o cliente
// logado confere de tempos em tempos só id/status dos pedidos dele
// (sem itens nem dados pessoais) para ser avisado na tela quando o
// lojista mudar o andamento. Só pedidos da própria conta. TODOS os
// pedidos em aberto entram, sem teto: antes eram só os 30 mais
// recentes e um pedido aberto antigo (31º em diante) mudava de
// andamento sem avisar nunca. Os 30 mais recentes no geral também
// entram para a tela ver o fechamento (entregue/cancelado) dos
// pedidos recentes; aberto antigo que fecha sai da lista e a tela
// avisa que mudou, mandando conferir em Meus pedidos.
app.get('/api/pedidos/andamento', exigirCliente, (req, res) => {
  const pedidos = db.prepare(
    `SELECT id, status, tipo_entrega, criado_em FROM pedidos
      WHERE cliente_id = ?
        AND (status NOT IN ('entregue', 'cancelado')
          OR id IN (SELECT id FROM pedidos WHERE cliente_id = ?
                    ORDER BY id DESC LIMIT 30))
      ORDER BY id DESC`).all(req.cliente.id, req.cliente.id)
    .map((p) => {
      const data = new Date(String(p.criado_em || '').replace(' ', 'T'));
      return { ...p, criado_em_iso: Number.isNaN(data.getTime()) ? null : data.toISOString() };
    });
  res.json({ pedidos });
});

// ---------------------------------------------------------------------------
// Área do lojista (admin)
// ---------------------------------------------------------------------------
// NENHUMA rota pública cria conta de administrador. Quem quer ser lojista
// pede acesso (POST /api/admin/solicitar-acesso) e só entra depois que o
// administrador total aprovar. O administrador total é criado pelo dono
// da loja no terminal do servidor: node scripts/criar-admin-total.js

// Pedido pendente esquecido há mais de 90 dias expira sozinho, para
// a aba Equipe não virar depósito de solicitação antiga. A idade é
// conferida em TODO caminho que usa um pendente (lista, aprovar,
// recusar, login de quem pediu, pedir de novo, adicionar direto,
// trocar e-mail) — antes só abrir a lista expirava, e um pedido de
// 100 dias ainda era aprovado direto e ouvia "aguarda aprovação".
// criado_em é gravado em horário local: o corte usa localtime igual.
function expirarSolicitacoesAcesso() {
  return db.prepare(`UPDATE solicitacoes_acesso SET status = 'recusado'
    WHERE status = 'pendente'
      AND criado_em < datetime('now', 'localtime', '-90 days')`).run().changes;
}
function solicitacaoAcessoExpirada(pedido) {
  if (!pedido || pedido.status !== 'pendente') return false;
  const criado = Date.parse(String(pedido.criado_em || '').replace(' ', 'T'));
  return Number.isFinite(criado)
    && criado < Date.now() - 90 * 24 * 60 * 60 * 1000;
}

// Pedido de acesso de lojista: só grava o pedido como pendente. Quem
// pediu NÃO consegue fazer login enquanto o administrador total não aprovar.
app.post('/api/admin/solicitar-acesso', async (req, res) => {
  const { nome, email, senha, confirmar_senha, telefone = '' } = req.body;
  // Teto de sucessos da rede primeiro, antes de qualquer olhar no
  // e-mail: rede estourada recebe sempre o mesmo 429 genérico, sem
  // revelar se existe pedido pendente ou lojista com aquele e-mail.
  if (bloqueadoPorSucessosSolicitacaoAcesso(req, res)) return;
  if (bloqueadoPorTentativas(req, res, 'solicitar-acesso', email,
    'Muitos pedidos de acesso seguidos.')) return;
  if (bloqueadoPorTentativas(req, res, 'solicitar-acesso-ip', '',
    'Muitos pedidos de acesso seguidos desta rede.')) return;
  if (!textoLimpo(nome) || !textoLimpo(email) || !ehTexto(senha) || !senha) {
    return erro(res, 400, 'Informe nome, e-mail e senha.');
  }
  if (!nomeEquipeValido(nome)) return erro(res, 400, MENSAGEM_NOME_EQUIPE);
  if (!textoDentroDoLimite(nome, LIMITES.nomePessoa)) {
    return erro(res, 400, `O nome precisa ter no máximo ${LIMITES.nomePessoa} caracteres.`);
  }
  if (!emailValidoEntrada(email)) return erro(res, 400, 'Informe um e-mail válido.');
  // Celular é obrigatório na solicitação: o administrador total
  // precisa conseguir falar com quem pediu acesso (WhatsApp).
  if (!textoOpcionalValido(telefone) || !telefoneCanonico(telefone)) {
    return erro(res, 400, MENSAGEM_TELEFONE);
  }
  if (!senhaNovaValida(senha, { email, telefone })) {
    return erro(res, 400, MENSAGEM_SENHA_NOVA);
  }
  if (confirmar_senha != null && confirmar_senha !== senha) {
    return erro(res, 400, 'A senha e a confirmação não são iguais.');
  }
  // Falha de verdade (e-mail que já é lojista ou já tem pedido
  // pendente/aprovado) conta no limite de tentativas por e-mail e
  // por rede. Pedido que DÁ CERTO não conta como falha, mas conta
  // no teto próprio de sucessos da rede (5 em 15 min, conferido no
  // começo da rota) — diferente do cadastro de cliente, aqui cada
  // sucesso vira um pendente na aba Equipe para o total revisar.
  const registrarFalhaSolicitacao = () => {
    registrarFalhaTentativa(req, 'solicitar-acesso', email, 5, 15 * 60 * 1000);
    registrarFalhaTentativa(req, 'solicitar-acesso-ip', '', 20, 15 * 60 * 1000);
  };
  const emailNormalizado = String(email).trim().toLowerCase();
  // Pendente vencido (90+ dias) não bloqueia pedir de novo para sempre.
  expirarSolicitacoesAcesso();
  if (db.prepare('SELECT 1 FROM admins WHERE email = ?').get(emailNormalizado)) {
    registrarFalhaSolicitacao();
    return erro(res, 409, 'Já existe um lojista com este e-mail.');
  }
  const pedido = db.prepare('SELECT * FROM solicitacoes_acesso WHERE email = ?').get(emailNormalizado);
  if (pedido && pedido.status === 'pendente') {
    registrarFalhaSolicitacao();
    return erro(res, 409, 'Já existe um pedido de acesso pendente com este e-mail. Aguarde a aprovação do administrador total.');
  }
  if (pedido && pedido.status === 'aprovado'
      && db.prepare('SELECT 1 FROM admins WHERE email = ?').get(emailNormalizado)) {
    registrarFalhaSolicitacao();
    return erro(res, 409, 'Este e-mail já teve o acesso aprovado. Faça login.');
  }
  // Hash ANTES e reconferência síncrona depois, sem await no meio:
  // adicionar lojista/trocar e-mail/solicitar ao mesmo tempo não
  // cria pedido órfão nem apaga a senha da primeira solicitação —
  // quem perde a corrida recebe 409 nomeando o que já existe.
  // Reserva a vaga do teto de pedidos ANTES do hash: 6 simultâneos
  // não criam 6 pendentes com teto 5 (todos conferiam o teto no
  // começo e só registravam o sucesso depois do bcrypt).
  const reservaSolicitacao = reservarSucessoSolicitacaoAcesso(req, res);
  if (reservaSolicitacao == null) return;
  let senhaHashPedido;
  try {
    senhaHashPedido = await hashSenha(senha, ipAgrupadoDaRequisicao(req));
  } catch (e) {
    liberarReservaSolicitacaoAcesso(req, reservaSolicitacao);
    if (e && e.filaCheia) return erro(res, 429, 'Muitas tentativas ao mesmo tempo. Tente de novo em instantes.');
    throw e;
  }
  expirarSolicitacoesAcesso();
  if (db.prepare('SELECT 1 FROM admins WHERE email = ?').get(emailNormalizado)) {
    liberarReservaSolicitacaoAcesso(req, reservaSolicitacao);
    registrarFalhaSolicitacao();
    return erro(res, 409, 'Já existe um lojista com este e-mail.');
  }
  const pedidoAgora = db.prepare(
    'SELECT * FROM solicitacoes_acesso WHERE email = ?').get(emailNormalizado);
  if (pedidoAgora && pedidoAgora.status === 'pendente') {
    liberarReservaSolicitacaoAcesso(req, reservaSolicitacao);
    registrarFalhaSolicitacao();
    return erro(res, 409, 'Já existe um pedido de acesso pendente com este e-mail. Aguarde a aprovação do administrador total.');
  }
  if (pedidoAgora) {
    // Pedido recusado antes — ou aprovado de um lojista que depois foi
    // removido (a conta não existe mais): reabre com os dados novos e
    // volta para a fila de aprovação do administrador total. Update
    // condicionado ao status lido: a segunda solicitação simultânea
    // não sobrescreve a senha da primeira em silêncio.
    const r = db.prepare(
      `UPDATE solicitacoes_acesso SET nome = ?, senha_hash = ?, telefone = ?, status = 'pendente',
       criado_em = datetime('now', 'localtime') WHERE id = ? AND status = ?`
    ).run(textoUmaLinha(nome), senhaHashPedido, telefoneCanonico(telefone) || '',
      pedidoAgora.id, pedidoAgora.status);
    if (!r.changes) {
      liberarReservaSolicitacaoAcesso(req, reservaSolicitacao);
      registrarFalhaSolicitacao();
      return erro(res, 409, 'Já existe um pedido de acesso pendente com este e-mail. Aguarde a aprovação do administrador total.');
    }
  } else {
    try {
      db.prepare(
        `INSERT INTO solicitacoes_acesso (nome, email, senha_hash, telefone, status)
         VALUES (?, ?, ?, ?, 'pendente')`
      ).run(textoUmaLinha(nome), emailNormalizado, senhaHashPedido, telefoneCanonico(telefone) || '');
    } catch (e) {
      liberarReservaSolicitacaoAcesso(req, reservaSolicitacao);
      if (/UNIQUE constraint failed/i.test(e.message || '')) {
        registrarFalhaSolicitacao();
        return erro(res, 409, 'Já existe um pedido de acesso pendente com este e-mail. Aguarde a aprovação do administrador total.');
      }
      throw e;
    }
  }
  // Sucesso limpa só o contador de falhas daquele e-mail; o da rede
  // NÃO é limpo (limpar deixava alternar sucesso e sondagem de
  // e-mails sem nunca estourar o limite de falhas do IP) e o pedido
  // entra no teto de sucessos da rede.
  limparTentativas(req, 'solicitar-acesso', email);
  confirmarSucessoSolicitacaoAcesso(req, reservaSolicitacao);
  res.status(201).json({ ok: true, mensagem: 'Pedido enviado. O administrador total precisa aprovar seu acesso antes de você entrar.' });
});

app.post('/api/admin/login', async (req, res) => {
  const { email, senha } = req.body;
  if (!textoLimpo(email) || !ehTexto(senha) || !senha || senha.length > 1000
      || textoLimpo(email).length > LIMITES.email) {
    return erro(res, 400, 'Informe e-mail e senha.');
  }
  const emailNormalizado = String(email).trim().toLowerCase();
  if (loginBloqueadoAntesSenha(req, res, 'login-lojista', email)) return;
  if (!reservarTentativaLogin(req, 'login-lojista', email)) {
    return erro(res, 429, 'Muitas tentativas de entrar com a senha errada. Tente de novo em alguns minutos.');
  }
  const admin = db.prepare('SELECT * FROM admins WHERE email = ?').get(emailNormalizado);
  let senhaAdminOk; let pedidoPendente; let senhaPendenteOk;
  try {
    senhaAdminOk = !!admin && await confereSenha(senha, admin.senha_hash, ipAgrupadoDaRequisicao(req));
    // Pedido de acesso ainda pendente: com a senha CERTA do pedido, a
    // pessoa ouve que aguarda aprovação (antes ouvia "incorretos" e
    // achava que tinha esquecido a senha). Com senha errada, continua
    // o genérico — existência do pedido não se revela sem a senha.
    pedidoPendente = !admin
      ? db.prepare(`SELECT id, senha_hash, status, criado_em
                    FROM solicitacoes_acesso
                    WHERE email = ? AND status = 'pendente'`).get(emailNormalizado)
      : null;
    senhaPendenteOk = !!pedidoPendente
      && await confereSenha(senha, pedidoPendente.senha_hash, ipAgrupadoDaRequisicao(req));
    if (!admin && !pedidoPendente) await confereSenha(senha, null, ipAgrupadoDaRequisicao(req));
  } catch (e) {
    // Fila cheia libera a reserva: vaga presa trancava a conta.
    finalizarTentativaLogin(req, 'login-lojista', email, 'liberar');
    if (e && e.filaCheia) return erro(res, 429, 'Muitas tentativas ao mesmo tempo. Tente de novo em instantes.');
    throw e;
  }
  if (loginSenhaErradaBloqueado(req, res, 'login-lojista', email,
    senhaAdminOk || senhaPendenteOk)) {
    // Errada durante o bloqueio conta e estende a espera.
    finalizarTentativaLogin(req, 'login-lojista', email, 'falha');
    return;
  }
  if (senhaPendenteOk && solicitacaoAcessoExpirada(pedidoPendente)) {
    // Senha certa, mas o pedido venceu (90+ dias): encerra e diz o
    // caminho (pedir de novo), em vez de "aguarda aprovação" eterno.
    // Senha errada continua no genérico, sem revelar o pedido.
    db.prepare(`UPDATE solicitacoes_acesso SET status = 'recusado'
                WHERE id = ?`).run(pedidoPendente.id);
    // Pedido pendente/recusado NÃO reconhece a rede: só login de
    // lojista aprovado reconhece. Senha certa do pedido também não
    // conta como falha.
    finalizarTentativaLogin(req, 'login-lojista', email, 'liberar');
    return res.status(403).json({
      erro: 'Seu pedido de acesso expirou (ficou mais de 90 dias aguardando aprovação) e foi encerrado. Peça acesso de novo para o administrador total aprovar.',
      pedido_expirado: true,
    });
  }
  if (senhaPendenteOk) {
    // Pedido pendente/recusado NÃO reconhece a rede: só login de
    // lojista aprovado reconhece. Senha certa do pedido também não
    // conta como falha.
    finalizarTentativaLogin(req, 'login-lojista', email, 'liberar');
    return res.status(403).json({
      erro: 'Seu pedido de acesso aguarda aprovação do administrador total. Assim que ele aprovar na aba Equipe da loja, você entra com este e-mail e esta senha.',
      aguardando_aprovacao: true,
    });
  }
  if (!admin || !senhaAdminOk) {
    finalizarTentativaLogin(req, 'login-lojista', email, 'falha');
    return erro(res, 401, 'E-mail ou senha incorretos.');
  }
  finalizarTentativaLogin(req, 'login-lojista', email, 'sucesso');
  reconhecerLogin(req, 'login-lojista', email);
  res.json({
    token: gerarToken({ tipo: 'admin', id: admin.id, nome: admin.nome, email: admin.email, papel: admin.papel || 'lojista', tv: admin.token_versao || 0 }),
    admin: adminPublico(admin),
  });
});

app.post('/api/admin/logout', exigirAdmin, (req, res) => {
  revogarSessao(req.admin);
  res.json({ ok: true });
});

app.get('/api/admin/eu', exigirAdmin, (req, res) => {
  const admin = db.prepare('SELECT * FROM admins WHERE id = ?').get(req.admin.id);
  if (!admin) return erro(res, 401, 'Conta não encontrada.');
  res.json(adminPublico(admin));
});

// Perfil do lojista: trocar o próprio nome, e-mail e senha. O papel
// (administrador total ou lojista) nunca muda pelo perfil — quem cuida
// disso é o administrador total, na aba Equipe da loja.
app.put('/api/admin/perfil', exigirAdmin, async (req, res) => {
  const { nome, telefone, esperado } = req.body;
  if (!textoPerfil(nome)) return erro(res, 400, 'Informe o seu nome.');
  if (!nomeEquipeValido(nome)) return erro(res, 400, MENSAGEM_NOME_EQUIPE);
  if (!textoDentroDoLimite(nome, LIMITES.nomePessoa)) {
    return erro(res, 400, `O nome precisa ter no máximo ${LIMITES.nomePessoa} caracteres.`);
  }
  // Telefone da equipe é opcional, igual ao protótipo: administrador
  // total criado no terminal sem telefone salva o nome normalmente.
  // Vazio limpa; preenchido precisa ser celular válido. Sem o campo,
  // fica o atual.
  const telefoneLimpo = telefone == null ? null : String(telefone).trim();
  if (telefoneLimpo && !telefoneCanonico(telefoneLimpo)) {
    return erro(res, 400, MENSAGEM_TELEFONE);
  }
  // Tela velha não desfaz alteração de outro aparelho: a tela manda
  // em `esperado` o nome/telefone que leu ao abrir; se o banco já
  // mudou, recusa (409) e a tela avisa e recarrega, sem sobrescrever.
  if (esperado != null) {
    if (typeof esperado !== 'object' || Array.isArray(esperado)) {
      return erro(res, 400, 'Dados do perfil em formato inválido. Recarregue a página e tente de novo.');
    }
    const atual = db.prepare('SELECT nome, telefone FROM admins WHERE id = ?').get(req.admin.id);
    const digitos = (v) => String(v || '').replace(/\D/g, '');
    const nomeMudou = esperado.nome != null
      && textoUmaLinha(esperado.nome) !== textoUmaLinha(atual && atual.nome);
    const telefoneMudou = esperado.telefone != null
      && digitos(esperado.telefone) !== digitos(atual && atual.telefone);
    // Resposta perdida do salvamento anterior: o que esta tela
    // manda já é exatamente o que está gravado — é sucesso de
    // novo, não 409 que descarta o rascunho. Só diverge de
    // verdade quem mandaria valor diferente do atual.
    const jaSalvoIgual = atual
      && textoUmaLinha(nome) === textoUmaLinha(atual.nome)
      && (telefone == null
        || digitos(telefoneLimpo ? telefoneCanonico(telefoneLimpo) : '')
          === digitos(atual.telefone));
    if ((nomeMudou || telefoneMudou) && !jaSalvoIgual) {
      return res.status(409).json({
        erro: 'Seu perfil foi alterado em outro aparelho depois que esta tela abriu. Nada foi salvo por cima: a tela foi recarregada com os dados atuais — confira e salve de novo se ainda quiser mudar.',
        perfil_alterado: true,
      });
    }
  }
  if (telefone != null) {
    db.prepare('UPDATE admins SET nome = ?, telefone = ? WHERE id = ?')
      .run(textoUmaLinha(nome), telefoneLimpo ? telefoneCanonico(telefoneLimpo) : '', req.admin.id);
  } else {
    db.prepare('UPDATE admins SET nome = ? WHERE id = ?').run(textoUmaLinha(nome), req.admin.id);
  }
  const admin = db.prepare('SELECT * FROM admins WHERE id = ?').get(req.admin.id);
  res.json(adminPublico(admin));
});

app.put('/api/admin/email', exigirAdmin, async (req, res) => {
  const r = await trocarEmail(req, 'admins', req.admin.id, req.body, 'Já existe um lojista com este e-mail.');
  if (r.status) return erro(res, r.status, r.mensagem,
    r.campos ? { campos: r.campos } : null);
  const admin = db.prepare('SELECT * FROM admins WHERE id = ?').get(req.admin.id);
  res.json({
    ...adminPublico(admin),
    mensagem: 'E-mail trocado! As sessões dos outros aparelhos foram encerradas.',
    token: gerarToken({ tipo: 'admin', id: admin.id, nome: admin.nome, email: admin.email, papel: admin.papel || 'lojista', tv: r.tokenVersao }),
  });
});

app.put('/api/admin/senha', exigirAdmin, async (req, res) => {
  const r = await trocarSenha(req, 'admins', req.admin.id, req.body);
  if (r.status) return erro(res, r.status, r.mensagem,
    r.campos ? { campos: r.campos } : null);
  const admin = db.prepare('SELECT * FROM admins WHERE id = ?').get(req.admin.id);
  res.json({
    ok: true,
    mensagem: 'Senha trocada! As sessões dos outros aparelhos foram encerradas.',
    token: gerarToken({ tipo: 'admin', id: admin.id, nome: admin.nome, email: admin.email, papel: admin.papel || 'lojista', tv: r.tokenVersao }),
  });
});

// Categorias (admin): nome, ícone e ordem manual da vitrine. Ícone é
// a chave do desenho ('dog', 'cat', 'paw'...); ordem é a posição
// (menor primeiro). Criar sem ícone/ordem usa o padrão pelo nome e
// entra no fim; editar aceita só os campos enviados.
function problemaNomeCategoria(nome, nomeAtual = null) {
  if (!textoLimpo(nome)) return 'Informe o nome da categoria.';
  // Nome só de símbolos ("!!!") não vira categoria; nome antigo
  // assim, sem alteração, não trava a edição.
  if (!temLetraOuNumero(nome)
      && !(nomeAtual != null && textoUmaLinha(nome) === nomeAtual)) {
    return 'O nome da categoria precisa ter pelo menos uma letra ou número.';
  }
  // Nome antigo acima do teto novo (60), sem alteração, não trava.
  if (nomeAtual != null && textoUmaLinha(nome) === nomeAtual) return null;
  // Teto sobre o nome como ele é gravado (textoUmaLinha): colar
  // "Rações" + 90 espaços + "Teste" grava 12 caracteres e não pode
  // ser recusado pelo teto de 80 antes de limpar, igual a
  // produto/opção.
  if (comprimentoVisivel(textoUmaLinha(nome)) > LIMITES.nomeCategoria) {
    return `O nome da categoria precisa ter no máximo ${LIMITES.nomeCategoria} caracteres.`;
  }
  return null;
}
// Slugs dos temas dos banners da home ("Ver rações" / "Ver
// remédios"): o botão procura a categoria pelo slug, então renomear
// uma categoria de tema mantém o slug — o banner passa a abrir o
// nome novo, sem quebrar.
const SLUGS_TEMA_BANNER = ['racoes-para-caes', 'racoes-para-gatos',
  'racoes-para-outros-animais', 'saude-e-veterinaria'];
// Slug livre para um nome novo. Colisão de verdade ("Pet-Shop" x
// "Pet Shop", os dois geram o mesmo slug a partir do próprio nome)
// continua recusada com 409. Mas se quem guarda o slug não o gera a
// partir do nome atual — é o caso da categoria de tema renomeada,
// que manteve o slug do banner — o nome antigo está livre: a
// categoria nova entra com slug desambiguado (slug-2, slug-3...) e o
// banner continua abrindo a renomeada. Devolve { slug, aviso } ou
// { erro }.
function slugLivreParaCategoria(nome, ignorarId = null) {
  const slugNovo = slugCategoria(nome);
  const dona = db.prepare('SELECT id, nome, slug FROM categorias WHERE slug = ?')
    .get(slugNovo);
  if (!dona || (ignorarId != null && Number(dona.id) === Number(ignorarId))) {
    return { slug: slugNovo, aviso: null };
  }
  if (slugCategoria(dona.nome) === slugNovo) {
    return { erro: `"${textoUmaLinha(nome)}" é parecido demais com a categoria "${dona.nome}" (os dois geram o mesmo endereço "${slugNovo}"). Escolha um nome mais diferente.` };
  }
  let slug = slugNovo;
  for (let n = 2; db.prepare('SELECT 1 FROM categorias WHERE slug = ?').get(slug); n++) {
    slug = `${slugNovo}-${n}`;
  }
  return {
    slug,
    aviso: `A categoria "${textoUmaLinha(nome)}" foi criada como categoria separada: o botão do banner continua abrindo "${dona.nome}" (a categoria renomeada), não esta.`,
  };
}
function lerIconeOrdemCategoria(corpo) {
  const dados = corpo && typeof corpo === 'object' ? corpo : {};
  let icone;
  if (dados.icone != null && dados.icone !== '') {
    if (!ehTexto(dados.icone) || !ICONES_CATEGORIA_VALIDOS.includes(dados.icone.trim())) {
      return { erro: 'Ícone de categoria inválido. Escolha um dos ícones da lista.' };
    }
    icone = dados.icone.trim();
  }
  let ordem;
  if (dados.ordem != null && dados.ordem !== '') {
    ordem = lerInteiroEstrito(dados.ordem, 0, 100000);
    if (ordem == null) {
      return { erro: 'A ordem da categoria precisa ser um número inteiro a partir de 0 (menor aparece primeiro).' };
    }
  }
  // Posição é o que o painel mostra e edita: 1 é a primeira da
  // vitrine. O `ordem` antigo (0 = primeira) continua aceito de
  // telas/versões velhas e vira posição (ordem + 1), empurrando as
  // outras em vez de empatar com quem já estava naquele número.
  let posicao;
  if (dados.posicao != null && dados.posicao !== '') {
    posicao = lerInteiroEstrito(dados.posicao, 1, 100000);
    if (posicao == null) {
      return { erro: 'A posição da categoria precisa ser um número inteiro a partir de 1 (1 é a primeira da vitrine).' };
    }
  } else if (ordem != null) {
    posicao = ordem + 1;
  }
  return { icone, ordem, posicao, erro: null };
}
// Chave de idempotência do salvamento do lojista (produto/categoria,
// criar e editar): a tela gera uma chave por tentativa e, se a
// resposta se perder na rede, reenvia com a MESMA chave — o servidor
// reconhece que aquele salvamento já entrou e devolve o registro
// salvo, em vez de duplicar o cadastro ou recusar a edição como
// "tela velha". O resumo amarra a chave ao conteúdo: mesma chave
// com outro conteúdo é conflito, nunca devolve o salvamento errado.
// O registro vive na memória por 30 minutos (igual à chave do
// pedido): reiniciar o servidor esquece, e aí quem protege é a tela
// conferindo a lista antes de dizer que deu erro, mais as travas de
// nome duplicado/versão que já existiam.
const salvamentosAdminRecentes = new Map();
function chaveIdempotenciaAdmin(req) {
  const valor = req.body
    && (req.body.chave_idempotencia ?? req.body.chave_criacao);
  return typeof valor === 'string' && /^[A-Za-z0-9_-]{16,128}$/.test(valor)
    ? valor : null;
}
function resumoSalvamentoAdmin(partes) {
  return crypto.createHash('sha256')
    .update(JSON.stringify(partes)).digest('hex');
}
function salvamentoAdminJaFeito(chave, tipo, resumo) {
  if (!chave) return null;
  const agora = Date.now();
  for (const [k, v] of salvamentosAdminRecentes) {
    if (v.expiraEm <= agora) salvamentosAdminRecentes.delete(k);
  }
  const feito = salvamentosAdminRecentes.get(chave);
  if (!feito) return null;
  if (feito.tipo !== tipo || feito.resumo !== resumo) return { conflito: true };
  return feito;
}
function registrarSalvamentoAdmin(chave, tipo, resumo, id) {
  if (!chave) return;
  salvamentosAdminRecentes.set(chave, {
    tipo, resumo, id, expiraEm: Date.now() + 30 * 60 * 1000,
  });
  while (salvamentosAdminRecentes.size > 500) {
    salvamentosAdminRecentes.delete(
      salvamentosAdminRecentes.keys().next().value);
  }
}
const ERRO_CHAVE_IDEMPOTENCIA_ADMIN = 'Esta tentativa de salvamento já foi usada para outro cadastro. Recarregue a lista e confira o que já foi salvo antes de tentar de novo.';
// "Já salvo" só vale se o registro ATUAL ainda bate com a
// tentativa reenviada: A salva preço 20 e a resposta se perde, B
// põe 30, o reenvio de A devolvia ja_salvo com 30 e a tela
// limpava o formulário como se o 20 tivesse entrado. Divergiu,
// volta 409 nomeando o valor atual e nada é sobrescrito — a tela
// mantém o formulário para o lojista conferir. Vale nos quatro
// salvamentos com chave (produto/categoria, criar/editar).
function dinheiroIgual(a, b) {
  if (a == null || b == null) return a == null && b == null;
  return Number.isFinite(Number(a)) && Number.isFinite(Number(b))
    && Math.round(Number(a) * 100) === Math.round(Number(b) * 100);
}
function categoriaTentativaBate(tentativa, atual, parcial) {
  if (!atual) return false;
  if (tentativa.nome != null
      && textoUmaLinha(tentativa.nome) !== atual.nome) return false;
  const iconeAtual = atual.icone
    || iconePadraoCategoria(atual.slug, atual.nome);
  if (tentativa.icone) {
    if (tentativa.icone !== iconeAtual) return false;
  } else if (!parcial
      && iconePadraoCategoria(atual.slug, atual.nome) !== iconeAtual) {
    // Criar sem ícone grava o padrão pelo nome/slug: ícone atual
    // diferente do padrão foi troca de outro aparelho depois.
    return false;
  }
  if (tentativa.posicao != null
      && tentativa.posicao !== posicaoAtualCategoria(atual.id)) return false;
  return true;
}
function conflitoJaSalvoCategoria(atual) {
  const iconeAtual = atual.icone
    || iconePadraoCategoria(atual.slug, atual.nome);
  return {
    erro: `A resposta da tentativa anterior se perdeu e a categoria já tinha sido salva, mas ela foi alterada depois em outro aparelho: agora ela se chama "${atual.nome}" (ícone ${iconeAtual}, posição ${posicaoAtualCategoria(atual.id)}). Nada foi salvo por cima — recarregue a lista e confira como ela está agora antes de tentar de novo.`,
    codigo: 'ja_salvo_divergiu',
    categoria: { ...atual, icone: iconeAtual,
      posicao: posicaoAtualCategoria(atual.id) },
  };
}
function produtoTentativaBate(dados, req, atual, criando) {
  if (!atual || !dados) return false;
  // Promoção vencida entre a tentativa e o reenvio é apagada na
  // gravação (validarProduto): a comparação apaga igual, senão o
  // reenvio legítimo divergia da promoção que já morreu.
  const agora = agoraLocal();
  const semPromoVencida = (item) => (item.promo_fim && item.promo_fim < agora
    ? { preco_promocional: null, promo_inicio: null, promo_fim: null }
    : { preco_promocional: item.preco_promocional ?? null,
      promo_inicio: item.promo_inicio || null,
      promo_fim: item.promo_fim || null });
  const promoTentada = semPromoVencida(dados);
  const promoAtual = semPromoVencida(atual);
  if (dados.nome !== atual.nome
      || dados.descricao !== String(atual.descricao || '')
      || !dinheiroIgual(dados.preco, atual.preco)
      || !dinheiroIgual(promoTentada.preco_promocional,
        promoAtual.preco_promocional)
      || promoTentada.promo_inicio !== promoAtual.promo_inicio
      || promoTentada.promo_fim !== promoAtual.promo_fim
      || (dados.categoria_id ?? null) !== (atual.categoria_id ?? null)
      || dados.estoque !== atual.estoque
      || dados.ativo !== atual.ativo) return false;
  const removerImagem = ['1', 'true', true]
    .includes(req.body && req.body.remover_imagem);
  if (req.file) {
    if (!String(atual.imagem || '').startsWith('/uploads/')) return false;
  } else if (criando || removerImagem) {
    if (atual.imagem) return false;
  }
  // Editar sem arquivo novo e sem remover: a foto anterior não
  // vem na tentativa, então troca de foto de outro aparelho não
  // dá para distinguir aqui — o resto dos campos é conferido.
  const atuais = variantesDe(atual.id);
  const tentadas = dados.variantes || [];
  if (atuais.length !== tentadas.length) return false;
  return tentadas.every((v, i) => {
    const a = atuais[i];
    const promoV = semPromoVencida(v);
    const promoA = semPromoVencida(a);
    return (v.id == null || Number(v.id) === Number(a.id))
      && v.rotulo === a.rotulo
      && dinheiroIgual(v.preco, a.preco)
      && dinheiroIgual(promoV.preco_promocional, promoA.preco_promocional)
      && promoV.promo_inicio === promoA.promo_inicio
      && promoV.promo_fim === promoA.promo_fim
      && v.estoque === a.estoque;
  });
}
function conflitoJaSalvoProduto(atual) {
  const categoria = atual.categoria_id != null
    ? db.prepare('SELECT nome FROM categorias WHERE id = ?')
      .get(atual.categoria_id) : null;
  const opcoes = variantesDe(atual.id);
  const resumoOpcoes = opcoes.length
    ? `, opções: ${opcoes.map((v) => `"${v.rotulo}" ${formatarReais(v.preco)} (estoque ${v.estoque})`).join(', ')}`
    : '';
  return {
    erro: `A resposta da tentativa anterior se perdeu e o produto já tinha sido salvo, mas ele foi alterado depois em outro aparelho: agora ele se chama "${atual.nome}" (preço ${formatarReais(atual.preco)}, estoque ${atual.estoque}, ${atual.ativo ? 'ativo' : 'inativo'}, categoria ${categoria ? `"${categoria.nome}"` : 'nenhuma'}${resumoOpcoes}). Nada foi salvo por cima — recarregue a lista, abra o produto e confira como ele está agora antes de tentar de novo.`,
    codigo: 'ja_salvo_divergiu',
    produto: comVariantes(atual),
  };
}
app.post('/api/admin/categorias', exigirAdmin, (req, res) => {
  const { nome } = req.body;
  const problema = problemaNomeCategoria(nome);
  if (problema) return erro(res, 400, problema);
  const { icone, posicao, erro: erroIconeOrdem } = lerIconeOrdemCategoria(req.body);
  if (erroIconeOrdem) return erro(res, 400, erroIconeOrdem);
  // Reenvio da mesma tentativa (resposta perdida): devolve a
  // categoria já criada, sem duplicar nem cair no "já existe".
  const chaveIdem = chaveIdempotenciaAdmin(req);
  const resumoIdem = resumoSalvamentoAdmin(
    ['categoria-criar', textoUmaLinha(nome), icone || '', posicao ?? '']);
  const jaFeito = salvamentoAdminJaFeito(chaveIdem, 'categoria-criar', resumoIdem);
  if (jaFeito && jaFeito.conflito) {
    return erro(res, 409, ERRO_CHAVE_IDEMPOTENCIA_ADMIN);
  }
  if (jaFeito) {
    const criada = db.prepare(
      'SELECT id, nome, slug, icone, ordem FROM categorias WHERE id = ?')
      .get(jaFeito.id);
    if (criada) {
      if (!categoriaTentativaBate({ nome, icone, posicao }, criada, false)) {
        return res.status(409).json(conflitoJaSalvoCategoria(criada));
      }
      return res.status(201).json({
        ...criada, posicao: posicaoAtualCategoria(criada.id), ja_salvo: true,
      });
    }
    // Criada e excluída depois: a tentativa vale de novo, do zero.
  }
  const totalCategorias = db.prepare('SELECT COUNT(*) AS n FROM categorias').get().n;
  if (posicao != null && posicao > totalCategorias + 1) {
    return erro(res, 400,
      `A posição da nova categoria precisa ser de 1 a ${totalCategorias + 1} (1 é a primeira da vitrine; ${totalCategorias + 1} é o fim).`);
  }
  // "brinquedos" ao lado de "Brinquedos" é a mesma categoria duas
  // vezes na vitrine: caixa e acento não criam categoria nova.
  const existente = db.prepare('SELECT nome FROM categorias').all()
    .find((c) => chaveNome(c.nome) === chaveNome(nome));
  if (existente) return erro(res, 409, `Já existe a categoria "${existente.nome}".`);
  // Nome antigo de categoria de tema renomeada está livre para
  // recriar (slug desambiguado, com aviso); colisão de verdade
  // ("Pet-Shop" x "Pet Shop") continua 409.
  const { slug, aviso, erro: erroSlug } = slugLivreParaCategoria(nome);
  if (erroSlug) return erro(res, 409, erroSlug);
  try {
    // Sem posição, entra no fim. Com posição, entra empurrando as
    // outras e tudo é renumerado sem empate, numa transação só.
    db.exec('BEGIN');
    try {
      const ordemFinal = db.prepare(
        'SELECT COALESCE(MAX(ordem), -1) + 1 AS ordem FROM categorias').get().ordem;
      const r = db.prepare(
        'INSERT INTO categorias (nome, slug, icone, ordem) VALUES (?, ?, ?, ?)')
        .run(textoUmaLinha(nome), slug, icone || iconePadraoCategoria(slug, nome), ordemFinal);
      if (posicao != null) reposicionarCategoria(r.lastInsertRowid, posicao);
      db.exec('COMMIT');
      const criada = db.prepare(
        'SELECT id, nome, slug, icone, ordem FROM categorias WHERE id = ?').get(r.lastInsertRowid);
      registrarSalvamentoAdmin(chaveIdem, 'categoria-criar', resumoIdem, criada.id);
      const comPosicao = { ...criada, posicao: posicaoAtualCategoria(criada.id) };
      res.status(201).json(aviso ? { ...comPosicao, aviso } : comPosicao);
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch { /* já sem transação */ }
      throw err;
    }
  } catch {
    return erro(res, 409, 'Já existe uma categoria com este nome.');
  }
});

// Reordenar de uma vez (arrastar no painel): recebe a lista de ids na
// ordem nova ({ ids: [3, 1, 2] }) ou pares ({ ordens: [{id, ordem}] }).
// Grava tudo ou nada.
app.put('/api/admin/categorias/ordem', exigirAdmin, (req, res) => {
  const corpo = req.body || {};
  let pares = null;
  if (Array.isArray(corpo.ids)) {
    if (corpo.ids.length > 500 || corpo.ids.some((id) => !inteiroValido(id, 1))) {
      return erro(res, 400, 'Lista de categorias inválida para reordenar.');
    }
    pares = corpo.ids.map((id, ordem) => ({ id, ordem }));
  } else if (Array.isArray(corpo.ordens)) {
    if (corpo.ordens.length > 500
        || corpo.ordens.some((o) => !o || typeof o !== 'object'
          || !inteiroValido(o.id, 1) || lerInteiroEstrito(o.ordem, 0, 100000) == null)) {
      return erro(res, 400, 'Lista de categorias inválida para reordenar.');
    }
    pares = corpo.ordens.map((o) => ({ id: o.id, ordem: lerInteiroEstrito(o.ordem, 0, 100000) }));
  }
  if (!pares || pares.length === 0) {
    return erro(res, 400, 'Informe a ordem nova das categorias.');
  }
  if (new Set(pares.map((par) => par.id)).size !== pares.length) {
    return erro(res, 400, 'A mesma categoria aparece duas vezes na ordem nova.');
  }
  db.exec('BEGIN');
  try {
    const atualizar = db.prepare('UPDATE categorias SET ordem = ? WHERE id = ?');
    for (const par of pares) {
      if (atualizar.run(par.ordem, par.id).changes === 0) {
        db.exec('ROLLBACK');
        return erro(res, 404, 'Uma das categorias não existe mais. Recarregue a lista.');
      }
    }
    // Renumera 0,1,2... na ordem resultante SEMPRE: lista parcial
    // com ordem repetida (0/0) também não deixa empate na frente
    // da vitrine — quem foi pedido primeiro fica na frente do empate.
    const sequencia = categoriasNaOrdemDaVitrine();
    renumerarCategorias(sequencia);
    db.exec('COMMIT');
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch { /* já sem transação */ }
    console.error(err);
    return erro(res, 500, 'Não foi possível salvar a ordem das categorias.');
  }
  res.json(categoriasNaOrdemDaVitrine());
});

// Subir/descer um passo: a tela manda SÓ "subir/descer esta
// categoria" ({ direcao: -1 | 1 }) e o servidor troca com a vizinha
// na ordem ATUAL do banco. Tela velha não desfaz a ordem que outro
// lojista acabou de salvar, porque nenhuma sequência do cache é
// gravada. A ordem é renumerada 0,1,2... a partir da ordem atual do
// banco (com a troca aplicada), então empate de ordem antigo também
// se resolve sem mudar a posição de mais ninguém.
app.put('/api/admin/categorias/:id/mover', exigirAdmin, (req, res) => {
  const direcao = Number((req.body || {}).direcao);
  if (direcao !== -1 && direcao !== 1) {
    return erro(res, 400, 'Informe a direção: -1 para subir ou 1 para descer a categoria.');
  }
  const ordenadas = categoriasNaOrdemDaVitrine();
  const posicao = ordenadas.findIndex((c) => String(c.id) === String(req.params.id));
  if (posicao < 0) return erro(res, 404, 'Categoria não encontrada.');
  // Tela velha: se a categoria já não está na posição que a tela
  // leu, outro aparelho mexeu na ordem — recusa e a tela recarrega,
  // em vez de mover a partir de uma posição que não existe mais.
  const esperadoPosicao = (req.body || {}).esperado_posicao;
  if (esperadoPosicao != null && esperadoPosicao !== ''
      && lerInteiroEstrito(esperadoPosicao, 1) !== posicao + 1) {
    return res.status(409).json({
      erro: 'A ordem das categorias foi alterada em outro aparelho depois que você abriu esta tela. A lista foi recarregada — confira a posição atual e tente de novo.',
      codigo: 'categoria_alterada',
      categorias: ordenadas,
    });
  }
  const destino = posicao + direcao;
  if (destino < 0 || destino >= ordenadas.length) {
    // Já está na ponta na ordem atual (outro aparelho pode ter
    // movido): nada muda e a tela recarrega a ordem de verdade.
    return res.json({ ok: true, movida: false, categorias: ordenadas });
  }
  const sequencia = [...ordenadas];
  const [movida] = sequencia.splice(posicao, 1);
  sequencia.splice(destino, 0, movida);
  db.exec('BEGIN');
  try {
    renumerarCategorias(sequencia);
    db.exec('COMMIT');
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch { /* já sem transação */ }
    console.error(err);
    return erro(res, 500, 'Não foi possível salvar a ordem das categorias.');
  }
  res.json({ ok: true, movida: true, categorias: categoriasNaOrdemDaVitrine() });
});

app.put('/api/admin/categorias/:id', exigirAdmin, (req, res) => {
  const atual = db.prepare('SELECT * FROM categorias WHERE id = ?').get(req.params.id);
  if (!atual) return erro(res, 404, 'Categoria não encontrada.');
  const { nome } = req.body;
  const { icone, posicao, erro: erroIconeOrdem } = lerIconeOrdemCategoria(req.body);
  if (erroIconeOrdem) return erro(res, 400, erroIconeOrdem);
  if (nome == null && icone == null && posicao == null) {
    return erro(res, 400, 'Nenhum campo para alterar.');
  }
  // Reenvio da mesma tentativa (resposta perdida): a edição já
  // entrou — devolve a categoria como está, sem cair na trava de
  // tela velha do `esperado` (que diverge justamente porque salvou).
  const chaveIdem = chaveIdempotenciaAdmin(req);
  const resumoIdem = resumoSalvamentoAdmin(['categoria-editar', atual.id,
    nome != null ? textoUmaLinha(nome) : '', icone || '', posicao ?? '']);
  const jaFeito = salvamentoAdminJaFeito(
    chaveIdem, `categoria-editar:${atual.id}`, resumoIdem);
  if (jaFeito && jaFeito.conflito) {
    return erro(res, 409, ERRO_CHAVE_IDEMPOTENCIA_ADMIN);
  }
  if (jaFeito) {
    // Edição parcial: só os campos que esta tentativa mandou são
    // conferidos (renomear de novo depois diverge; mexer noutro
    // campo não invalida o já salvo deste).
    if (!categoriaTentativaBate({ nome, icone, posicao }, atual, true)) {
      return res.status(409).json(conflitoJaSalvoCategoria(atual));
    }
    return res.json({
      id: atual.id, nome: atual.nome, slug: atual.slug,
      icone: atual.icone || iconePadraoCategoria(atual.slug, atual.nome),
      ordem: atual.ordem, posicao: posicaoAtualCategoria(atual.id),
      ja_salvo: true,
    });
  }
  const totalCategorias = db.prepare('SELECT COUNT(*) AS n FROM categorias').get().n;
  if (posicao != null && posicao > totalCategorias) {
    return erro(res, 400,
      `A posição da categoria precisa ser de 1 a ${totalCategorias} (1 é a primeira da vitrine).`);
  }
  // Trava de tela velha (igual ao protótipo): a tela manda em
  // `esperado` o valor que ela leu do campo que vai mudar; se outro
  // aparelho mudou ESSE campo no meio, nada é gravado e volta 409
  // para a tela recarregar — renomear/trocar ícone/mudar posição
  // não desfaz o outro em silêncio. Campo que esta gravação não
  // toca não é conferido: trocar só o ícone não é barrado porque
  // outro aparelho mexeu na posição (nem renomear, pelo ícone).
  // Sem `esperado`, vale o comportamento antigo (parcial).
  const esperado = req.body.esperado;
  if (esperado != null) {
    if (typeof esperado !== 'object' || Array.isArray(esperado)) {
      return erro(res, 400, 'Dados da tela inválidos. Recarregue a lista de categorias e tente de novo.');
    }
    const iconeAtual = atual.icone || iconePadraoCategoria(atual.slug, atual.nome);
    const divergiu =
      (nome != null && esperado.nome != null && (!ehTexto(esperado.nome)
        || textoUmaLinha(esperado.nome) !== atual.nome))
      || (icone != null && esperado.icone != null
        && esperado.icone !== iconeAtual)
      || (posicao != null && esperado.posicao != null
        && lerInteiroEstrito(esperado.posicao, 1) !== posicaoAtualCategoria(atual.id))
      || (posicao != null && esperado.ordem != null
        && lerInteiroEstrito(esperado.ordem, 0) !== atual.ordem);
    if (divergiu) {
      return res.status(409).json({
        erro: `A categoria "${atual.nome}" foi alterada em outro aparelho depois que você abriu esta tela. A lista foi recarregada — confira como ela está agora e tente de novo.`,
        codigo: 'categoria_alterada',
        categoria: { ...atual, icone: iconeAtual, posicao: posicaoAtualCategoria(atual.id) },
      });
    }
  }
  if (nome != null) {
    const problema = problemaNomeCategoria(nome, atual.nome);
    if (problema) return erro(res, 400, problema);
    const existente = db.prepare('SELECT id, nome FROM categorias WHERE id != ?').all(req.params.id)
      .find((c) => chaveNome(c.nome) === chaveNome(nome));
    if (existente) return erro(res, 409, `Já existe a categoria "${existente.nome}".`);
  }
  // Renomear libera o nome antigo: o slug acompanha o nome novo,
  // senão recriar a categoria com o nome antigo era recusado para
  // sempre como "parecido demais". Exceção: categoria de tema de
  // banner (rações/saúde) mantém o slug, para o botão do banner não
  // quebrar — o banner passa a abrir o nome novo (a tela avisa antes
  // de renomear). O nome antigo mesmo assim fica livre: recriar ou
  // renomear outra categoria para ele entra com slug desambiguado
  // (slugLivreParaCategoria), sem colisão e sem roubar o banner.
  const ehTemaBanner = SLUGS_TEMA_BANNER.includes(atual.slug);
  let slugFinal = atual.slug;
  let avisoSlug = null;
  if (nome != null && !ehTemaBanner) {
    const livre = slugLivreParaCategoria(nome, atual.id);
    if (livre.erro) return erro(res, 409, livre.erro);
    slugFinal = livre.slug;
    avisoSlug = livre.aviso;
  }
  try {
    // Nome/ícone e posição nova na mesma transação: posição empurra
    // as outras e renumera tudo sem empate.
    db.exec('BEGIN');
    try {
      db.prepare('UPDATE categorias SET nome = ?, slug = ?, icone = ? WHERE id = ?')
        .run(
          nome != null ? textoUmaLinha(nome) : atual.nome,
          slugFinal,
          icone ?? atual.icone ?? iconePadraoCategoria(atual.slug, atual.nome),
          req.params.id);
      if (posicao != null) reposicionarCategoria(atual.id, posicao);
      db.exec('COMMIT');
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch { /* já sem transação */ }
      throw err;
    }
    const salva = db.prepare(
      'SELECT id, nome, slug, icone, ordem FROM categorias WHERE id = ?').get(req.params.id);
    registrarSalvamentoAdmin(
      chaveIdem, `categoria-editar:${atual.id}`, resumoIdem, salva.id);
    const renomeouTema = ehTemaBanner && nome != null
      && textoUmaLinha(nome) !== atual.nome;
    res.json({
      ...salva,
      posicao: posicaoAtualCategoria(salva.id),
      ...(renomeouTema ? { tema_banner: true } : {}),
      ...(avisoSlug ? { aviso: avisoSlug } : {}),
    });
  } catch {
    return erro(res, 409, 'Já existe uma categoria com este nome.');
  }
});

app.delete('/api/admin/categorias/:id', exigirAdmin, (req, res) => {
  const atual = db.prepare('SELECT * FROM categorias WHERE id = ?')
    .get(req.params.id);
  if (!atual) return erro(res, 404, 'Categoria não encontrada.');
  // Excluir pela tela velha: categoria renomeada em outro aparelho
  // não some pela confirmação genérica — 409 nomeando o nome atual.
  const esperado = esperadoExclusao(req);
  if (esperado.nome != null && esperado.nome !== atual.nome) {
    return res.status(409).json({
      erro: `A categoria foi renomeada em outro aparelho depois que esta tela abriu: agora ela se chama "${atual.nome}". Nada foi excluído — recarregue a lista e confira antes de excluir.`,
      codigo: 'categoria_alterada',
      categoria: { id: atual.id, nome: atual.nome, slug: atual.slug },
    });
  }
  const produtosAfetados = db.prepare(
    'SELECT COUNT(*) AS n FROM produtos WHERE categoria_id = ?')
    .get(atual.id).n;
  // Contagem que a confirmação da tela mostrou (`esperado_total`):
  // outro aparelho moveu produtos para cá (ou tirou) depois, a
  // confirmação velha não vale — 409 nomeando a contagem atual,
  // para ninguém ficar sem categoria sem pergunta. Sem o campo,
  // vale o comportamento antigo.
  const esperadoTotalBruto = (req.body || {}).esperado_total
    ?? req.query.esperado_total;
  if (esperadoTotalBruto != null && esperadoTotalBruto !== ''
      && lerInteiroEstrito(esperadoTotalBruto, 0) !== produtosAfetados) {
    return res.status(409).json({
      erro: `A categoria "${atual.nome}" mudou em outro aparelho depois que esta tela abriu: agora ela tem ${produtosAfetados} produto(s), que ficariam sem categoria. Nada foi excluído — recarregue a lista e confira antes de excluir.`,
      codigo: 'categoria_alterada',
      categoria: { id: atual.id, nome: atual.nome, slug: atual.slug,
        total_produtos: produtosAfetados },
    });
  }
  db.prepare('DELETE FROM categorias WHERE id = ?').run(req.params.id);
  res.json({ ok: true, produtos_sem_categoria: produtosAfetados });
});

// Produtos (admin) — lista TODOS, inclusive inativos, paginados no
// servidor com busca por nome, filtro de categoria e "sem foto".
// ?ids=1 devolve só os ids do filtro inteiro (seleção em massa leve);
// o envelope traz total do filtro, total geral, total sem foto e a
// contagem por categoria, para os contadores enxergarem tudo.
// Consulta da lista do lojista resolvida num lugar só, para a tela
// poder mandar os filtros no CORPO (POST .../consulta) em vez da
// URL: com milhares de fotos quebradas, os ids na URL passavam de
// 10.000 caracteres, a consulta era recusada e a lista velha ficava
// na tela sem aviso; busca colada longa idem. No corpo não há esse
// teto de URL nem corte nos 500 primeiros ids quebrados.
// Hash curto (FNV-1a 64) do endereço da foto quebrada: a tela manda
// [id, hash] em vez do endereço inteiro, e o servidor confere contra
// o endereço atual — foto trocada sai do "Sem foto" na hora, igual
// à marca com endereço, sem estourar o corpo da consulta.
function hashEnderecoFoto(imagem) {
  let h = 0xcbf29ce484222325n;
  for (const byte of Buffer.from(String(imagem || '').trim(), 'utf8')) {
    h ^= BigInt(byte);
    h = (h * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return h.toString(16).padStart(16, '0');
}
function consultarAdminProdutos({ busca, categoria, semFoto, quebradas, soIds, pag, cursor = null }) {
  limparPromocoesVencidas();
  const agora = agoraLocal();
  // "Sem foto" é a definição única do servidor (sem imagem, link
  // inválido, link de rede social expirado ou arquivo nosso sumido),
  // igual no filtro e no contador. Fotos que a tela viu quebradas ao
  // carregar (link com cara de válido que respondeu erro) somam na
  // mesma definição, nos dois lugares ao mesmo tempo — todas elas,
  // sem corte.
  // Marca quebrada vale só para o endereço que quebrou: foto já
  // trocada não conta mais (mapa id -> endereço; null = marca
  // antiga só com id, da consulta GET legada).
  const ehSemFoto = (p) => imagemEhSemFoto(p.imagem)
    || (quebradas.has(p.id)
      && (quebradas.get(p.id) == null
        || quebradas.get(p.id) === String(p.imagem || '').trim()
        || quebradas.get(p.id) === `#${hashEnderecoFoto(p.imagem)}`));
  // Mesmo índice leve da vitrine (ordem alfabética pt-BR, texto de
  // busca pronto): contadores enxergam o catálogo inteiro sem baixar
  // nem varrer o banco a cada página.
  const todas = catalogoIndexado();
  const contagens = {};
  let semCategoriaTotal = 0;
  let semFotoTotal = 0;
  for (const e of todas) {
    if (e.p.categoria_id == null) semCategoriaTotal++;
    else contagens[e.p.categoria_id] = (contagens[e.p.categoria_id] || 0) + 1;
    if (ehSemFoto(e.p)) semFotoTotal++;
  }
  const extras = {
    total_geral: todas.length,
    sem_foto_total: semFotoTotal,
    contagens_categorias: contagens,
    sem_categoria_total: semCategoriaTotal,
  };
  let entradas = todas;
  const palavras = palavrasDaBusca(busca);
  // Igual à vitrine: busca só com ligação/símbolo ("para", "!!!")
  // não despeja o catálogo inteiro na lista do lojista.
  if (String(busca).trim() && !palavras.length) {
    entradas = [];
  } else if (palavras.length) {
    entradas = ordenarPorRelevancia(
      entradas.filter((e) => palavras
        .every((palavra) => correspondePalavraBusca(e.tokensBusca, palavra, palavras.length))),
      palavras);
  }
  if (categoria === 'sem') entradas = entradas.filter((e) => e.p.categoria_id == null);
  else if (categoria) {
    entradas = entradas.filter((e) => String(e.p.categoria_id) === String(categoria));
  }
  if (semFoto) entradas = entradas.filter((e) => ehSemFoto(e.p));
  if (soIds) {
    const comOpcoes = new Set(db.prepare('SELECT DISTINCT produto_id FROM variantes')
      .all().map((v) => v.produto_id));
    return {
      ids: entradas.map((e) => e.p.id),
      ids_com_opcoes: entradas.filter((e) => comOpcoes.has(e.p.id)).map((e) => e.p.id),
      total: entradas.length, ...extras,
    };
  }
  // Sem página pedida, vem a primeira página — nunca o catálogo todo.
  const pagina = pag || { pagina: 1, porPagina: 60 };
  // Cursor do "Mostrar mais" do lojista, igual à vitrine:
  // instantâneo da ordem (ver paginarComCursorPagina) — excluir
  // ou mudar o estoque de um item entre páginas não pula nem
  // repete ninguém. Chave reserva sem o grupo de estoque
  // (relevância/nome/id na busca, nome/id sem busca), para o
  // instantâneo vencido. A assinatura amarra o instantâneo a
  // este filtro (busca/categoria/sem foto): cursor de outro
  // filtro não continua nesta lista. As fotos quebradas NÃO
  // entram na assinatura: foto que quebra entre uma página e
  // outra (a miniatura da página 1 falha depois) mudava a
  // assinatura e o "Mostrar mais" de Produtos e da categoria
  // aberta devolvia 400 "Página inválida" até recarregar. O
  // instantâneo já congela os ids da lista que nasceu; quebrada
  // nova entra no contador/filtro na próxima recarga, e quem
  // saiu do filtro no meio só é pulado puxando o seguinte.
  const chaveReservaAdmin = (e) => (palavras.length
    ? [relevanciaBusca(e, palavras),
      String(e.p.nome).slice(0, 60), e.p.id]
    : [String(e.p.nome).slice(0, 60), e.p.id]);
  const converterLegadoAdmin = (chave) => (chave.length === 4
    ? [chave[0], String(chave[2]).slice(0, 60), chave[3]]
    : chave);
  const assinaturaAdmin = crypto.createHash('sha256').update(JSON.stringify([
    'admin', palavras.join(' '), categoria || '', !!semFoto,
  ])).digest('hex');
  const paginaAdmin = paginarComCursorPagina({
    entradas, pag: pagina, cursorBruto: cursor,
    assinatura: assinaturaAdmin,
    chaveReserva: chaveReservaAdmin,
    converterLegado: converterLegadoAdmin,
  });
  if (paginaAdmin.erroCursor) return { erroCursor: true };
  const { fatia, cursorProxima, temMais } = paginaAdmin;
  const paginaProdutos = entradasComOpcoes(fatia, agora)
    .map((produto) => ({ ...produto, sem_foto: ehSemFoto(produto) }));
  return envelopePagina('produtos', paginaProdutos, entradas.length, pagina, {
    ...extras,
    tem_mais: temMais,
    ...(cursorProxima ? { cursor_proxima: cursorProxima } : {}),
  });
}
app.get('/api/admin/produtos', exigirAdmin, (req, res) => {
  const { busca = '', categoria = '', sem_foto = '', quebradas = '', ids = '' } = req.query;
  if (![busca, categoria, sem_foto, quebradas, ids].every(ehTexto) || busca.length > 120
      || !['', '1'].includes(sem_foto) || !['', '1'].includes(ids)
      || (categoria && categoria !== 'sem' && !/^\d+$/.test(categoria))) {
    return erro(res, 400, 'Busca inválida. Encurte o termo e tente de novo.');
  }
  const problemaPag = problemaPaginacao(req);
  if (problemaPag) return erro(res, 400, problemaPag);
  const mapaQuebradas = new Map(String(quebradas).split(',').map(Number)
    .filter((n) => Number.isInteger(n) && n > 0).map((id) => [id, null]));
  const depoisDe = req.query.depois_de;
  if (depoisDe != null && (!ehTexto(depoisDe) || depoisDe.length > 2000)) {
    return erro(res, 400, 'Página inválida. Recarregue a lista e tente de novo.');
  }
  const resultadoAdmin = consultarAdminProdutos({
    busca, categoria, semFoto: sem_foto === '1', quebradas: mapaQuebradas,
    soIds: ids === '1', pag: lerPaginacao(req, 60),
    cursor: depoisDe || null,
  });
  if (resultadoAdmin.erroCursor) {
    return erro(res, 400, 'Página inválida. Recarregue a lista e tente de novo.');
  }
  return res.json(resultadoAdmin);
});
// Mesma consulta com os filtros no corpo: é o caminho da tela, para
// milhares de ids de foto quebrada e busca colada longa não
// estourarem a URL nem serem cortados em silêncio.
app.post('/api/admin/produtos/consulta', exigirAdmin, (req, res) => {
  const corpo = req.body || {};
  const busca = corpo.busca == null ? '' : corpo.busca;
  const categoria = corpo.categoria == null ? '' : String(corpo.categoria);
  const quebradas = corpo.quebradas == null ? [] : corpo.quebradas;
  const quebradaValida = (q) => inteiroValido(q, 1)
    || (Array.isArray(q) && q.length === 2 && inteiroValido(q[0], 1)
      && ehTexto(q[1]) && /^[0-9a-f]{16}$/.test(q[1]))
    || (q && typeof q === 'object' && !Array.isArray(q)
      && inteiroValido(q.id, 1) && ehTexto(q.imagem) && q.imagem.length <= 4000);
  if (!ehTexto(busca) || busca.length > 120
      || (categoria && categoria !== 'sem' && !/^\d+$/.test(categoria))
      || !Array.isArray(quebradas) || quebradas.length > 50000
      || quebradas.some((q) => !quebradaValida(q))) {
    return erro(res, 400, 'Busca inválida. Encurte o termo e tente de novo.');
  }
  if (corpo.cursor != null && (!ehTexto(corpo.cursor) || corpo.cursor.length > 2000)) {
    return erro(res, 400, 'Página inválida. Recarregue a lista e tente de novo.');
  }
  let pag = null;
  if (corpo.pagina != null || corpo.por_pagina != null || corpo.cursor != null) {
    const pagina = lerInteiroEstrito(corpo.pagina ?? 1, 1);
    const porPagina = lerInteiroEstrito(corpo.por_pagina ?? 60, 1);
    if (pagina == null || porPagina == null) {
      return erro(res, 400, 'Página inválida. Recarregue a lista e tente de novo.');
    }
    pag = { pagina, porPagina: Math.min(100, porPagina) };
  }
  const resultadoConsulta = consultarAdminProdutos({
    busca, categoria,
    semFoto: corpo.sem_foto === true || corpo.sem_foto === '1' || corpo.sem_foto === 1,
    quebradas: new Map(quebradas.map((q) => (Array.isArray(q)
      ? [q[0], `#${q[1]}`]
      : typeof q === 'object' ? [q.id, q.imagem.trim()] : [q, null]))),
    soIds: corpo.ids === true || corpo.ids === '1' || corpo.ids === 1,
    pag,
    cursor: corpo.cursor || null,
  });
  if (resultadoConsulta.erroCursor) {
    return erro(res, 400, 'Página inválida. Recarregue a lista e tente de novo.');
  }
  return res.json(resultadoConsulta);
});

// Um produto do lojista pelo id (formulário de edição sem baixar a
// lista inteira para achar o produto).
// Links de foto externos para o botão "Verificar todas as fotos"
// conferir no navegador (igual ao protótipo): sem isso, link quebrado
// ainda não desenhado na tela não entrava no filtro "Sem foto".
app.get('/api/admin/produtos/fotos-externas', exigirAdmin, (_req, res) => {
  const todas = db.prepare(
    'SELECT id, imagem FROM produtos ORDER BY id').all();
  const linhas = todas.filter((p) => /^https?:\/\//i.test(String(p.imagem || '').trim())
    && !imagemEhSemFoto(p.imagem));
  // O que fica FORA da verificação vai contado na resposta, para a
  // tela dizer em vez de excluir calado: link de Facebook/Instagram
  // (expirado, já conta como "Sem foto") e foto nossa (/uploads/)
  // com o arquivo sumido do servidor (idem). Foto nossa com o
  // arquivo no lugar não precisa de verificação no navegador.
  let redesSociais = 0;
  let uploadsSumidos = 0;
  for (const p of todas) {
    const imagem = String(p.imagem || '').trim();
    if (imagem.startsWith('/uploads/')) {
      if (imagemEhSemFoto(imagem)) uploadsSumidos++;
    } else if (/^https?:\/\//i.test(imagem) && imagemEhSemFoto(imagem)) {
      redesSociais++;
    }
  }
  res.json({
    fotos: linhas,
    total: linhas.length,
    fora_da_verificacao: {
      redes_sociais: redesSociais,
      uploads_sumidos: uploadsSumidos,
      total: redesSociais + uploadsSumidos,
    },
  });
});

app.get('/api/admin/produtos/:id', exigirAdmin, (req, res) => {
  limparPromocoesVencidas();
  const linha = db.prepare(
    `SELECT p.*, c.nome AS categoria_nome
     FROM produtos p LEFT JOIN categorias c ON c.id = p.categoria_id
     WHERE p.id = ?`
  ).get(req.params.id);
  if (!linha) return erro(res, 404, 'Produto não encontrado.');
  res.json(comVariantes(linha));
});

// Valida uma data de agendamento ("AAAA-MM-DDTHH:MM", hora da loja
// em America/Sao_Paulo, igual ao campo datetime-local do painel).
// Vazio vale como sem agendamento (null); formato errado é erro.
function lerDataPromo(valor) {
  if (valor != null && !ehTexto(valor)) {
    return { valor: null, erro: 'Data de início ou fim da promoção inválida.' };
  }
  const s = String(valor ?? '').trim();
  if (!s) return { valor: null, erro: null };
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) {
    return { valor: null, erro: 'Data de início ou fim da promoção inválida.' };
  }
  // Data impossível (mês 13, dia 45, hora 99) também é recusada: sem
  // isso a promoção era aceita e simplesmente nunca entrava.
  const [ano, mes, dia, hora, minuto] = s.split(/[-T:]/).map(Number);
  // Conferência em UTC de propósito: a janela é hora da loja
  // (America/Sao_Paulo) e validar no fuso do servidor recusaria/
  // aceitaria conforme onde o servidor roda.
  const data = new Date(Date.UTC(ano, mes - 1, dia, hora, minuto));
  if (data.getUTCFullYear() !== ano || data.getUTCMonth() !== mes - 1 || data.getUTCDate() !== dia
      || data.getUTCHours() !== hora || data.getUTCMinutes() !== minuto) {
    return { valor: null, erro: 'Data de início ou fim da promoção inválida.' };
  }
  // Teto de 3 anos à frente (hora de Muriaé), igual às datas
  // fechadas/especiais: início daqui a 10 anos ou fim em 9999 era
  // aceito calado e a promoção nunca entrava/terminava como o
  // lojista achava. 29/02 no limite cai para 28/02.
  const agora = agoraLocal();
  const anoLimite = Number(agora.slice(0, 4)) + 3;
  const mesLimite = agora.slice(5, 7);
  let diaLimite = Number(agora.slice(8, 10));
  const ultimoDia = new Date(Date.UTC(anoLimite, Number(mesLimite), 0))
    .getUTCDate();
  diaLimite = Math.min(diaLimite, ultimoDia);
  const limite = `${anoLimite}-${mesLimite}-`
    + `${String(diaLimite).padStart(2, '0')}${agora.slice(10)}`;
  if (s > limite) {
    return { valor: null,
      erro: 'Data de início ou fim da promoção longe demais: só dá para agendar promoção até 3 anos à frente. Confira se o ano não foi digitado errado e tente de novo.' };
  }
  return { valor: s, erro: null };
}

// `atual` (edição): nome/rótulo que já existia acima do teto novo
// (120/60) não trava a edição se continuar igual — o teto vale para
// nome novo ou alterado, sem quebrar produto antigo do catálogo.
// Idem o estoque: legado/manual pode estar acima do teto de
// 1.000.000 (devolução de cancelamento não passa mais do teto); salvar só o preço, com esse
// estoque inalterado, continua permitido — mudar para outro valor
// acima do teto é que é recusado.
function lerProdutoDoForm(req, atual = null) {
  const { nome, descricao = '', preco, preco_promocional = '', categoria_id = '', estoque = 0, ativo = 1, promo_inicio = '', promo_fim = '', variantes = '' } = req.body;
  const inicio = lerDataPromo(promo_inicio);
  const fim = lerDataPromo(promo_fim);
  let erroPromo = inicio.erro || fim.erro;
  if (!erroPromo && inicio.valor && fim.valor && fim.valor <= inicio.valor) {
    erroPromo = 'O fim da promoção precisa ser depois do início.';
  }
  const variantesAtuais = atual ? variantesDe(atual.id) : [];
  const vars = lerVariantes(variantes,
    new Set(variantesAtuais.map((v) => chaveNome(v.rotulo))),
    new Map(variantesAtuais.map((v) => [v.id, v.estoque])),
    new Set(variantesAtuais.map((v) => v.id)));
  const precoPromocional = preco_promocional === '' || preco_promocional == null
    ? null : dinheiro(preco_promocional);
  const estoqueBruto = estoque === '' || estoque == null
    ? 0 : lerInteiroEstrito(estoque, 0);
  const estoqueNumero = estoqueBruto != null
    && (estoqueBruto <= LIMITES.estoque
      || (atual && estoqueBruto === atual.estoque))
    ? estoqueBruto : null;
  const categoriaNumero = categoria_id === '' || categoria_id == null
    ? null : lerInteiroEstrito(categoria_id, 1);
  const ativoValido = [true, false, 1, 0, '1', '0'].includes(ativo);
  const nomeLimpo = textoUmaLinha(nome);
  const descricaoLimpa = ehTexto(descricao)
    ? semBidiInvisivel(descricao)
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ').trim() : '';
  return {
    nome: nomeLimpo,
    descricao: descricaoLimpa,
    erro_tipos: (!textoOpcionalValido(nome) || !textoOpcionalValido(descricao))
      ? 'Confira o nome e a descrição do produto.'
      : comprimentoVisivel(nomeLimpo) > LIMITES.nomeProduto
          && !(atual && nomeLimpo === atual.nome)
        ? `O nome do produto precisa ter no máximo ${LIMITES.nomeProduto} caracteres.`
        : comprimentoVisivel(descricaoLimpa) > LIMITES.descricaoProduto
          ? `A descrição do produto precisa ter no máximo ${LIMITES.descricaoProduto} caracteres.`
          : null,
    erro_estoque: estoqueNumero == null
      ? `O estoque precisa ser um número inteiro de 0 a ${LIMITES.estoque}.` : null,
    erro_categoria: (categoria_id !== '' && categoria_id != null && categoriaNumero == null)
      ? 'A categoria escolhida é inválida. Recarregue a página e escolha outra.' : null,
    erro_ativo: ativoValido ? null : 'Valor de produto ativo inválido.',
    preco: dinheiro(preco),
    preco_promocional: precoPromocional,
    // Preço promocional preenchido mas ilegível não pode virar "sem
    // promoção" em silêncio: é erro, para o lojista conferir o valor.
    erro_preco_promocional: preco_promocional !== '' && preco_promocional != null && precoPromocional == null
      ? 'Informe um preço promocional válido, com vírgula (ex.: 79,90).'
      : null,
    promo_inicio: inicio.valor,
    promo_fim: fim.valor,
    erro_promo: erroPromo,
    variantes: vars.lista,
    erro_variantes: vars.erro,
    categoria_id: categoriaNumero,
    estoque: estoqueNumero ?? 0,
    ativo: ativo === true || ativo === 1 || ativo === '1' ? 1 : 0,
  };
}

// Valida o produto ANTES de gravar qualquer coisa (inclusive antes de
// apagar a foto antiga): se algo está errado, nada muda no banco nem
// no disco, e a foto recém-enviada é apagada para não ficar órfã.
// Devolve a mensagem de erro, ou null se está tudo certo.
function validarProduto(dados, atual = null) {
  if (dados.erro_tipos) return dados.erro_tipos;
  if (!dados.nome) return 'Informe o nome do produto.';
  // Nome só de símbolos ("!!!") não vira produto; nome antigo assim,
  // sem alteração, não trava a edição.
  if (!temLetraOuNumero(dados.nome) && !(atual && dados.nome === atual.nome)) {
    return 'O nome do produto precisa ter pelo menos uma letra ou número.';
  }
  if (dados.preco == null || !(dados.preco > 0)) {
    return 'Informe um preço maior que zero e de no máximo R$ 1.000.000,00, com vírgula (ex.: 89,90).';
  }
  if (dados.preco_promocional != null && !(dados.preco_promocional > 0)) {
    return 'O preço promocional precisa ser maior que zero e de no máximo R$ 1.000.000,00. Para tirar a promoção, deixe o campo vazio.';
  }
  if (dados.erro_estoque) return dados.erro_estoque;
  if (dados.erro_categoria) return dados.erro_categoria;
  if (dados.erro_ativo) return dados.erro_ativo;
  if (dados.erro_preco_promocional) return dados.erro_preco_promocional;
  // Promoção já vencida ao salvar é APAGADA em silêncio (etapa 4,
  // igual ao protótipo), não recusada — e apagada ANTES de comparar
  // com o preço novo: baixar o preço para abaixo da promoção morta
  // salva normal, sem travar a edição por uma data que já passou.
  const agora = agoraLocal();
  if (dados.promo_fim && dados.promo_fim < agora) {
    dados.preco_promocional = null;
    dados.promo_inicio = null;
    dados.promo_fim = null;
  }
  for (const v of dados.variantes || []) {
    if (v.promo_fim && v.promo_fim < agora) {
      v.preco_promocional = null;
      v.promo_inicio = null;
      v.promo_fim = null;
    }
  }
  if (dados.preco_promocional != null && dados.preco_promocional >= dados.preco) {
    return 'O preço promocional precisa ser menor que o preço normal.';
  }
  if (dados.erro_promo) return dados.erro_promo;
  // Data de promoção sem preço promocional é janela órfã: recusa
  // dizendo o que fazer, em vez de gravar promoção que nunca entra.
  if (dados.preco_promocional == null && (dados.promo_inicio || dados.promo_fim)) {
    return 'Você preencheu data de promoção sem preço promocional. Preencha o preço promocional ou apague as datas.';
  }
  // Produto com opções: quem manda na promoção é cada opção. Promoção
  // do produto junto de opções não some em silêncio: recusa e explica
  // onde pôr (na opção), para o lojista não achar que pôs em oferta.
  if (dados.variantes && dados.variantes.length
      && (dados.preco_promocional != null || dados.promo_inicio || dados.promo_fim)) {
    return 'Produto com opções tem a promoção em cada opção, não no produto. Apague o preço promocional e as datas do produto e ponha a promoção na opção que você quer em oferta.';
  }
  // Nome igual ao de outro produto (caixa/acento/espaço/pontuação
  // não diferenciam: "Produto!" ao lado de "Produto" é o mesmo) é
  // recusado na criação e ao renomear; editar um produto antigo que
  // já tinha um xará no catálogo continua permitido sem trocar o nome.
  if (!atual || chaveNome(dados.nome) !== chaveNome(atual.nome)) {
    const xara = db.prepare('SELECT id, nome, ativo FROM produtos WHERE id != ?').all(atual ? atual.id : -1)
      .find((p) => chaveNome(p.nome) === chaveNome(dados.nome));
    if (xara) {
      // Xará inativo não aparece na vitrine e some da lista filtrada
      // por ativos: a recusa diz que ele está inativo e manda
      // reativar, em vez de o lojista procurar um produto "que não
      // existe" e cadastrar duplicado com outro nome.
      return xara.ativo
        ? `Já existe um produto chamado "${xara.nome}". Confira se não é o mesmo produto antes de cadastrar de novo.`
        : `Já existe um produto chamado "${xara.nome}", mas ele está INATIVO (fora da vitrine). Busque esse nome na lista de Produtos, abra em Editar e reative esse produto em vez de cadastrar de novo.`;
    }
  }
  if (dados.erro_variantes) return dados.erro_variantes;
  if (dados.categoria_id != null
      && !db.prepare('SELECT 1 FROM categorias WHERE id = ?').get(dados.categoria_id)) {
    return 'A categoria escolhida não existe mais. Recarregue a página e escolha outra.';
  }
  return null;
}

// Resumo do conteúdo do salvamento de produto para amarrar a chave
// de idempotência: campos do formulário + opções + foto/remover
// foto. O conteúdo da foto não entra (a tela reduz de novo no
// reenvio e os bytes podem mudar); quem identifica a tentativa é a
// chave, o resumo só impede reusar a chave para outro produto.
function resumoProdutoAdmin(dados, req, tipo) {
  return resumoSalvamentoAdmin([tipo, dados.nome, dados.descricao,
    dados.preco, dados.preco_promocional, dados.promo_inicio,
    dados.promo_fim, dados.categoria_id, dados.estoque, dados.ativo,
    dados.variantes,
    ['1', 'true', true].includes(req.body.remover_imagem),
    !!req.file]);
}
app.post('/api/admin/produtos', exigirAdmin, uploadFotoProduto, (req, res) => {
  const dados = lerProdutoDoForm(req);
  // Reenvio da mesma tentativa (resposta perdida): devolve o
  // produto já criado, sem duplicar nem cair no nome repetido.
  const chaveIdem = chaveIdempotenciaAdmin(req);
  const resumoIdem = resumoProdutoAdmin(dados, req, 'produto-criar');
  const jaFeito = salvamentoAdminJaFeito(chaveIdem, 'produto-criar', resumoIdem);
  if (jaFeito && jaFeito.conflito) {
    apagarUploadNovo(req);
    return erro(res, 409, ERRO_CHAVE_IDEMPOTENCIA_ADMIN);
  }
  if (jaFeito) {
    const criado = db.prepare('SELECT * FROM produtos WHERE id = ?')
      .get(jaFeito.id);
    if (criado) {
      apagarUploadNovo(req);
      if (!produtoTentativaBate(dados, req, criado, true)) {
        return res.status(409).json(conflitoJaSalvoProduto(criado));
      }
      return res.status(201).json({ ...comVariantes(criado), ja_salvo: true });
    }
    // Criado e excluído depois: a tentativa vale de novo, do zero.
  }
  const problema = validarProduto(dados);
  if (problema) {
    apagarUploadNovo(req);
    return erro(res, 400, problema);
  }
  const imagem = req.file ? `/uploads/${req.file.filename}` : '';
  db.exec('BEGIN');
  try {
    const r = db.prepare(
      `INSERT INTO produtos (nome, descricao, preco, preco_promocional, promo_inicio, promo_fim, categoria_id, imagem, estoque, ativo)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(dados.nome, dados.descricao, dados.preco, dados.preco_promocional, dados.promo_inicio, dados.promo_fim, dados.categoria_id, imagem, dados.estoque, dados.ativo);
    salvarVariantes(r.lastInsertRowid, dados.variantes);
    db.exec('COMMIT');
    registrarSalvamentoAdmin(
      chaveIdem, 'produto-criar', resumoIdem, r.lastInsertRowid);
    res.status(201).json(comVariantes(db.prepare('SELECT * FROM produtos WHERE id = ?').get(r.lastInsertRowid)));
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch { /* já sem transação */ }
    apagarUploadNovo(req);
    console.error(err);
    return erro(res, 500, 'Não foi possível salvar o produto.');
  }
});

// Pedidos ainda em aberto (nem entregue, nem cancelado) com este
// produto, com os itens dele em cada pedido: excluir, remover/
// renomear opção e inativar mexem com a devolução de estoque ou
// com a entrega desses pedidos, então essas ações conferem aqui.
function pedidosAbertosComProduto(produtoId, incluirCancelados = false) {
  const abertos = db.prepare(
    `SELECT id, itens, status FROM pedidos
      WHERE status NOT IN ('entregue'${incluirCancelados ? '' : ", 'cancelado'"}) ORDER BY id`).all();
  const resultado = [];
  for (const pedido of abertos) {
    let itens = [];
    try { itens = JSON.parse(pedido.itens); } catch { itens = []; }
    if (!Array.isArray(itens)) continue;
    const doProduto = itens.filter(
      (i) => Number(i.produto_id) === Number(produtoId));
    if (doProduto.length) resultado.push({ pedido, itens: doProduto });
  }
  return resultado;
}
function pedidoAbertoComProduto(produtoId) {
  const abertos = pedidosAbertosComProduto(produtoId);
  return abertos.length ? abertos[0].pedido : null;
}
// Aviso que pede confirmação (inativar com pedido aberto, reabrir
// cancelado de produto inativo): a primeira tentativa volta 409
// com aviso_confirmar e nada gravado; a tela pergunta nomeando o
// pedido/produto e, se o lojista confirmar, reenvia com
// confirmar_aviso e aí grava. Sem a confirmação, nada muda.
function confirmarAvisoRecebido(valor) {
  return [true, 1, '1', 'true'].includes(valor);
}
function avisoInativarComPedidoAberto(atual) {
  const pedido = pedidoAbertoComProduto(atual.id);
  if (!pedido) return null;
  return {
    erro: `O pedido #${pedido.id} ainda está em aberto com "${atual.nome}". Inativar tira o produto da vitrine, mas esse pedido continua valendo e precisa ser entregue ou cancelado. Inativar mesmo assim?`,
    aviso_confirmar: true,
    pedido_aberto: pedido.id,
  };
}

// Carrinhos guardados (cliente logado) afetados por uma mudança do
// lojista: remover opção, excluir produto, renomear produto/opção
// ou ganhar opções mexia no carrinho do cliente em silêncio (item
// sumia, trocava de nome ou virava base). Agora essas ações voltam
// 409 nomeando quantos carrinhos são afetados e só gravam com
// confirmar_aviso (a tela pergunta e reenvia o mesmo pedido com a
// flag) — igual ao aviso de inativar com pedido aberto.
// `mudancas`: [{ tipo, produto_id, nome_atual, nome_novo, variante,
// rotulo_novo }] com tipo em produto_excluido | produto_renomeado |
// opcao_removida | opcao_renomeada | ganhou_opcoes.
function carrinhosAfetadosPorMudancas(mudancas) {
  const linhas = db.prepare(
    'SELECT cliente_id, itens FROM carrinhos_clientes').all()
    .map((linha) => {
      let itens = [];
      try { itens = JSON.parse(linha.itens); } catch { itens = []; }
      return { cliente_id: linha.cliente_id,
        itens: Array.isArray(itens) ? itens.filter((i) => i && typeof i === 'object') : [] };
    });
  const itemDaOpcao = (item, mudanca) => Number(item.produto_id) === Number(mudanca.produto_id)
    && (Number(item.variante_id) === Number(mudanca.variante.id)
      || (item.variante_rotulo
        && chaveNome(item.variante_rotulo) === chaveNome(mudanca.variante.rotulo)));
  const casa = (item, mudanca) => {
    if (Number(item.produto_id) !== Number(mudanca.produto_id)) return false;
    if (mudanca.tipo === 'opcao_removida' || mudanca.tipo === 'opcao_renomeada') {
      return itemDaOpcao(item, mudanca);
    }
    if (mudanca.tipo === 'ganhou_opcoes') {
      return !item.variante_id && !textoUmaLinha(item.variante_rotulo);
    }
    return true; // produto_excluido / produto_renomeado: qualquer item dele
  };
  const clientes = new Set();
  const detalhes = [];
  for (const mudanca of mudancas) {
    const clientesMudanca = new Set();
    let itens = 0;
    for (const linha of linhas) {
      const doItem = linha.itens.filter((i) => casa(i, mudanca));
      if (doItem.length) {
        clientesMudanca.add(linha.cliente_id);
        clientes.add(linha.cliente_id);
        itens += doItem.length;
      }
    }
    if (clientesMudanca.size) {
      detalhes.push({
        tipo: mudanca.tipo,
        produto_id: mudanca.produto_id,
        nome_atual: mudanca.nome_atual || null,
        nome_novo: mudanca.nome_novo || null,
        rotulo: mudanca.variante ? mudanca.variante.rotulo : null,
        rotulo_novo: mudanca.rotulo_novo || null,
        carrinhos: clientesMudanca.size,
        itens,
      });
    }
  }
  return { total_carrinhos: clientes.size, detalhes };
}
function textoDetalheCarrinho(d) {
  const n = `${d.carrinhos} carrinho(s) guardado(s) de cliente(s)`;
  if (d.tipo === 'opcao_removida') {
    return `remover a opção "${d.rotulo}" de "${d.nome_atual}" tira esse item de ${n}`;
  }
  if (d.tipo === 'opcao_renomeada') {
    return `renomear a opção "${d.rotulo}" para "${d.rotulo_novo}" de "${d.nome_atual}" troca o nome do item em ${n}`;
  }
  if (d.tipo === 'produto_renomeado') {
    return `renomear "${d.nome_atual}" para "${d.nome_novo}" troca o nome do item em ${n}`;
  }
  if (d.tipo === 'ganhou_opcoes') {
    return `adicionar opções a "${d.nome_atual}" deixa o item sem opção escolhida em ${n} (o cliente vai precisar escolher uma opção para comprar)`;
  }
  return `excluir "${d.nome_atual}" tira esse produto de ${n}`;
}
// Objeto de aviso 409 pronto para a tela: pergunta nomeando os
// carrinhos e, confirmando, reenvia com confirmar_aviso: true.
function avisoCarrinhosAfetados(mudancas) {
  const { total_carrinhos, detalhes } = carrinhosAfetadosPorMudancas(mudancas);
  if (!total_carrinhos) return null;
  return {
    erro: `Atenção: ${detalhes.map(textoDetalheCarrinho).join('; ')}. `
      + 'Continuar mesmo assim?',
    aviso_confirmar: true,
    codigo: 'carrinhos_afetados',
    carrinhos_afetados: total_carrinhos,
    detalhes_carrinhos: detalhes,
  };
}

app.put('/api/admin/produtos/:id', exigirAdmin, uploadFotoProduto, (req, res) => {
  const atual = db.prepare('SELECT * FROM produtos WHERE id = ?').get(req.params.id);
  if (!atual) {
    apagarUploadNovo(req);
    return erro(res, 404, 'Produto não encontrado.');
  }
  const dados = lerProdutoDoForm(req, atual);
  // Reenvio da mesma tentativa (resposta perdida): a edição já
  // entrou — devolve o produto como está, sem cair na trava de
  // versão abaixo (que diverge justamente porque salvou).
  const chaveIdem = chaveIdempotenciaAdmin(req);
  const resumoIdem = resumoProdutoAdmin(dados, req, 'produto-editar');
  const jaFeito = salvamentoAdminJaFeito(
    chaveIdem, `produto-editar:${atual.id}`, resumoIdem);
  if (jaFeito && jaFeito.conflito) {
    apagarUploadNovo(req);
    return erro(res, 409, ERRO_CHAVE_IDEMPOTENCIA_ADMIN);
  }
  if (jaFeito) {
    apagarUploadNovo(req);
    if (!produtoTentativaBate(dados, req, atual, false)) {
      return res.status(409).json(conflitoJaSalvoProduto(atual));
    }
    return res.json({ ...comVariantes(atual), ja_salvo: true });
  }
  // Tela aberta há muito tempo não salva por cima: se o produto mudou
  // depois que o formulário abriu (pedido baixou estoque, outro
  // lojista editou), a versão não bate e nada é gravado.
  const versaoEsperada = req.body.versao_esperada;
  if (versaoEsperada != null && versaoEsperada !== '') {
    if (lerInteiroEstrito(versaoEsperada, 1) !== atual.versao) {
      apagarUploadNovo(req);
      return erro(res, 409, 'Este produto foi alterado depois que você abriu a edição (estoque ou preço podem ter mudado). Recarregue a lista e abra o produto de novo para não desfazer a alteração.');
    }
  }
  const problema = validarProduto(dados, atual);
  if (problema) {
    // Nada foi gravado e a foto antiga continua no lugar.
    apagarUploadNovo(req);
    return erro(res, 400, problema);
  }
  // Mudar a ESTRUTURA de opções com pedido em aberto quebraria a
  // devolução de estoque no cancelamento (opção removida = estoque
  // some; ganhar opções = devolução cai no estoque base escondido;
  // renomear a opção do pedido = a devolução cai na opção com o
  // nome novo, que já representa outro tamanho/cor — ex.: vender
  // 1kg, renomear para 15kg e o cancelamento inflar o 15kg).
  // Recusa só a mudança que afeta pedido aberto; editar preço/
  // estoque das mesmas opções, e renomear opção sem pedido aberto
  // (ou só caixa/acento do rótulo), continua livre.
  {
    const existentes = variantesDe(atual.id);
    const idsNovos = new Set((dados.variantes || []).map((v) => v.id).filter(Boolean));
    const removidas = existentes.filter((v) => !idsNovos.has(v.id));
    const ganhouOpcoes = existentes.length === 0 && (dados.variantes || []).length > 0;
    const renomeadas = existentes.flatMap((v) => {
      const nova = (dados.variantes || []).find((n) => Number(n.id) === Number(v.id));
      return nova && chaveNome(nova.rotulo) !== chaveNome(v.rotulo)
        ? [{ ...v, rotuloNovo: nova.rotulo }] : [];
    });
    if (removidas.length || ganhouOpcoes || renomeadas.length) {
      for (const { pedido, itens: doProduto } of pedidosAbertosComProduto(atual.id, true)) {
        const itemDaOpcao = (v) => doProduto.some((i) =>
          Number(i.variante_id) === Number(v.id)
          || (i.variante_rotulo && chaveNome(i.variante_rotulo) === chaveNome(v.rotulo)));
        const renomeadaAfetada = renomeadas.find(itemDaOpcao);
        if (renomeadaAfetada) {
          apagarUploadNovo(req);
          return erro(res, 409, `Não dá para renomear a opção "${renomeadaAfetada.rotulo}" para "${renomeadaAfetada.rotuloNovo}" de "${atual.nome}" agora: o pedido #${pedido.id} ${pedido.status === 'cancelado' ? 'está cancelado e pode ser reaberto' : 'ainda está em aberto'} com essa opção e a baixa/devolução de estoque cairia na opção renomeada. Mantenha o nome da opção e edite só preço/estoque.`);
        }
        const afeta = pedido.status !== 'cancelado' && (ganhouOpcoes || removidas.some(itemDaOpcao));
        if (afeta) {
          apagarUploadNovo(req);
          return erro(res, 409, `Não dá para ${ganhouOpcoes ? 'adicionar opções a' : 'remover opções de'} "${atual.nome}" agora: o pedido #${pedido.id} ainda está em aberto com este produto e a devolução de estoque dele depende das opções atuais. Entregue ou cancele esse pedido primeiro, ou edite só preço/estoque das opções que já existem.`);
        }
      }
    }
    // Mudanças que mexem no carrinho guardado do cliente: remover
    // opção (inclusive todas), renomear opção/produto e ganhar
    // opções. Sem confirmação, volta 409 nomeando os carrinhos.
    const mudancasCarrinho = [
      ...removidas.map((v) => ({ tipo: 'opcao_removida',
        produto_id: atual.id, nome_atual: atual.nome, variante: v })),
      ...renomeadas.map((v) => ({ tipo: 'opcao_renomeada',
        produto_id: atual.id, nome_atual: atual.nome, variante: v,
        rotulo_novo: v.rotuloNovo })),
      ...(ganhouOpcoes ? [{ tipo: 'ganhou_opcoes',
        produto_id: atual.id, nome_atual: atual.nome }] : []),
      // Renomear só a caixa ("ração" -> "Ração") não muda o item no
      // carrinho de ninguém: sem aviso à toa. Nome de verdade
      // diferente continua avisando nomeando os carrinhos.
      ...(dados.nome !== atual.nome
          && dados.nome.toLocaleLowerCase('pt-BR')
            !== atual.nome.toLocaleLowerCase('pt-BR')
        ? [{ tipo: 'produto_renomeado',
          produto_id: atual.id, nome_atual: atual.nome,
          nome_novo: dados.nome }] : []),
    ];
    if (mudancasCarrinho.length
        && !confirmarAvisoRecebido(req.body.confirmar_aviso)) {
      const avisoCarrinhos = avisoCarrinhosAfetados(mudancasCarrinho);
      if (avisoCarrinhos) {
        // Inativando junto com pedido aberto: uma pergunta só,
        // nomeando os dois efeitos, e um confirmar_aviso cobre.
        const avisoInativar = atual.ativo && !dados.ativo
          ? avisoInativarComPedidoAberto(atual) : null;
        apagarUploadNovo(req);
        return res.status(409).json(avisoInativar
          ? { ...avisoCarrinhos,
              erro: `${avisoCarrinhos.erro} ${avisoInativar.erro}`,
              pedido_aberto: avisoInativar.pedido_aberto }
          : avisoCarrinhos);
      }
    }
  }
  // Inativar com pedido em aberto não é proibido (tirar da vitrine
  // pode ser justamente o que o lojista quer), mas avisa nomeando o
  // pedido e só grava com a confirmação — nada some em silêncio.
  if (atual.ativo && !dados.ativo
      && !confirmarAvisoRecebido(req.body.confirmar_aviso)) {
    const aviso = avisoInativarComPedidoAberto(atual);
    if (aviso) {
      apagarUploadNovo(req);
      return res.status(409).json(aviso);
    }
  }
  // Remover foto (paridade com o protótipo): remover_imagem=1 sem
  // arquivo novo deixa o produto sem foto; com arquivo novo, troca.
  const removerImagem = ['1', 'true', true].includes(req.body.remover_imagem);
  const imagem = req.file ? `/uploads/${req.file.filename}`
    : (removerImagem ? '' : atual.imagem);
  db.exec('BEGIN');
  try {
    db.prepare(
      `UPDATE produtos SET nome = ?, descricao = ?, preco = ?, preco_promocional = ?,
       promo_inicio = ?, promo_fim = ?, categoria_id = ?, imagem = ?, estoque = ?, ativo = ?,
       versao = versao + 1 WHERE id = ?`
    ).run(dados.nome, dados.descricao, dados.preco, dados.preco_promocional, dados.promo_inicio, dados.promo_fim, dados.categoria_id, imagem, dados.estoque, dados.ativo, req.params.id);
    salvarVariantes(req.params.id, dados.variantes);
    db.exec('COMMIT');
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch { /* já sem transação */ }
    apagarUploadNovo(req);
    console.error(err);
    return erro(res, 500, 'Não foi possível salvar o produto.');
  }
  // Só depois de salvar com sucesso a foto antiga sai do disco.
  if ((req.file || removerImagem) && atual.imagem && atual.imagem !== imagem) apagarArquivo(atual.imagem);
  registrarSalvamentoAdmin(
    chaveIdem, `produto-editar:${atual.id}`, resumoIdem, atual.id);
  res.json(comVariantes(db.prepare('SELECT * FROM produtos WHERE id = ?').get(req.params.id)));
});


// Atualização parcial do produto (edição em massa e seletor de
// categoria): muda SÓ os campos enviados, lendo o produto atual no
// servidor. É o caminho seguro contra tela velha — mover de categoria
// ou editar em massa nunca reenvia nome/preço/estoque antigos, então
// não restaura estoque já baixado por um pedido nem desfaz a edição
// de outro lojista. Campos aceitos: categoria_id, ativo, preco,
// estoque. Produto com opções: preço/estoque em massa são PULADOS
// (quem vale na venda é o preço/estoque de cada opção) e o retorno
// avisa em `ignorados`; categoria e ativo valem normalmente.
// Núcleo da atualização parcial de UM produto, usado pelo PATCH de
// um produto e pelo lote em massa: mesma regra nos dois caminhos.
// Devolve { aviso } (nada gravado, pede confirmação) ou
// { alterado, ignorados, recusados }. Quem chama decide a transação.
// Trava de tela velha POR CAMPO na edição parcial/massa: a tela
// manda em `esperado` o valor que leu de cada campo que vai mudar
// ({ categoria_id, ativo, preco, estoque }); se outro aparelho
// mudou aquele campo no meio, ele NÃO é sobrescrito — volta em
// recusados com codigo 'alterado_outro_aparelho', esperado e atual,
// e os outros campos do mesmo produto continuam aplicando. Campo
// que já está no valor novo não conflita (nada seria desfeito).
function normalizarValorCampo(campo, valor) {
  if (campo === 'categoria_id') {
    return valor === '' || valor == null ? null : lerInteiroEstrito(valor, 1);
  }
  if (campo === 'ativo') {
    return [true, 1, '1'].includes(valor) ? 1
      : [false, 0, '0'].includes(valor) ? 0 : null;
  }
  if (campo === 'preco') {
    const v = dinheiro(valor);
    return v == null ? null : Math.round(v * 100);
  }
  return lerInteiroEstrito(valor, 0); // estoque
}
function valorAtualCampo(atual, campo) {
  if (campo === 'categoria_id') return atual.categoria_id ?? null;
  if (campo === 'ativo') return atual.ativo === 1 ? 1 : 0;
  // Preço legado fora dos centavos não tem centavos atuais: volta
  // null para o esperado igual ao gravado (2.675) não virar
  // conflito nem "sem mudança" — gravar o digitado corrige.
  if (campo === 'preco') return centavosExatos(atual.preco);
  return estoqueDisponivel(atual.estoque);
}
const ROTULOS_CAMPO_PRODUTO = {
  categoria_id: 'a categoria', ativo: 'o ativo/inativo',
  preco: 'o preço', estoque: 'o estoque',
};
function conflitoEsperadoCampo(atual, corpo, campo) {
  const esperado = corpo && corpo.esperado;
  if (!esperado || typeof esperado !== 'object' || Array.isArray(esperado)
      || !Object.prototype.hasOwnProperty.call(esperado, campo)) return null;
  const valorEsperado = normalizarValorCampo(campo, esperado[campo]);
  const valorAtual = valorAtualCampo(atual, campo);
  if (valorEsperado !== null && valorEsperado === valorAtual) return null;
  // Esperado é exatamente o valor legado gravado (preço 2.675,
  // estoque 2.5/'abc', ativo torto): a tela leu o que está lá, não
  // houve mudança de outro aparelho — corrigir não pode travar em
  // "alterado em outro aparelho" para sempre.
  if ((campo === 'preco' || campo === 'estoque')
      && esperado[campo] === atual[campo]) return null;
  if (campo === 'estoque'
      && Number(esperado[campo]) === estoqueDisponivel(atual.estoque)
      && !Number.isInteger(atual.estoque)) return null;
  if (campo === 'categoria_id' && valorEsperado === null
      && (esperado[campo] === '' || esperado[campo] == null)
      && valorAtual === null) return null;
  return {
    campo: campo === 'categoria_id' ? 'categoria' : campo,
    codigo: 'alterado_outro_aparelho',
    motivo: `${ROTULOS_CAMPO_PRODUTO[campo]} de "${atual.nome}" foi alterado em outro aparelho depois que esta tela abriu — não sobrescrevi. Recarregue a lista e confira o valor atual antes de mudar de novo`,
    esperado: campo === 'preco' && valorEsperado != null
      ? valorEsperado / 100 : valorEsperado,
    atual: campo === 'preco'
      ? (valorAtual == null ? atual.preco : valorAtual / 100) : valorAtual,
  };
}
function aplicarCamposProduto(atual, corpo) {
  const campos = ['categoria_id', 'ativo', 'preco', 'estoque']
    .filter((c) => Object.prototype.hasOwnProperty.call(corpo, c));
  const temOpcoes = !!db.prepare('SELECT 1 FROM variantes WHERE produto_id = ? LIMIT 1').get(atual.id);
  const ignorados = [];
  // Campo inválido não bloqueia os outros do mesmo produto: aplica o
  // que vale e devolve o recusado com o motivo, para a tela dizer
  // qual produto e por quê.
  const recusados = [];
  const sets = [];
  const params = [];

  if (campos.includes('categoria_id')) {
    const bruto = corpo.categoria_id;
    const categoriaId = bruto === '' || bruto == null ? null : lerInteiroEstrito(bruto, 1);
    if (bruto !== '' && bruto != null && categoriaId == null) {
      recusados.push({ campo: 'categoria', motivo: 'a categoria escolhida é inválida' });
    } else if (categoriaId != null
        && !db.prepare('SELECT 1 FROM categorias WHERE id = ?').get(categoriaId)) {
      recusados.push({ campo: 'categoria', motivo: 'a categoria escolhida não existe mais' });
    } else if (categoriaId !== (atual.categoria_id ?? null)) {
      const conflito = conflitoEsperadoCampo(atual, corpo, 'categoria_id');
      if (conflito) recusados.push(conflito);
      else { sets.push('categoria_id = ?'); params.push(categoriaId); }
    }
  }
  if (campos.includes('ativo')) {
    const bruto = corpo.ativo;
    if (![true, false, 1, 0, '1', '0'].includes(bruto)) {
      recusados.push({ campo: 'ativo', motivo: 'valor de ativo inválido' });
    } else {
      const ativoNovo = bruto === true || bruto === 1 || bruto === '1' ? 1 : 0;
      // Inativar (inclusive em massa) com pedido em aberto avisa
      // nomeando o pedido e só grava com confirmação: volta o aviso
      // sem aplicar campo nenhum deste produto, a tela pergunta e
      // reenvia com confirmar_aviso se o lojista confirmar.
      if (ativoNovo !== (atual.ativo === 1 ? 1 : 0)) {
        const conflito = conflitoEsperadoCampo(atual, corpo, 'ativo');
        if (conflito) {
          recusados.push(conflito);
        } else {
          if (atual.ativo === 1 && !ativoNovo
              && !confirmarAvisoRecebido(corpo.confirmar_aviso)) {
            const aviso = avisoInativarComPedidoAberto(atual);
            if (aviso) return { aviso };
          }
          sets.push('ativo = ?');
          params.push(ativoNovo);
        }
      }
    }
  }
  if (campos.includes('preco')) {
    if (temOpcoes) {
      ignorados.push('preco');
    } else {
      const preco = dinheiro(corpo.preco);
      if (preco == null || !(preco > 0)) {
        recusados.push({ campo: 'preco', motivo: 'preço precisa ser maior que zero' });
      } else if (centavosExatos(atual.preco) != null
          && Math.round(preco * 100) === centavosExatos(atual.preco)) {
        // Preço igual ao atual EXATO em centavos: sem mudança, sem
        // gravar/subir versão. Gravado legado fora dos centavos
        // (2.675) com digitado 2,68 NÃO é sem_mudanca: grava o
        // digitado e corrige o cadastro.
      } else if (precoVendavelCentavos(atual.preco_promocional) != null
          && atual.preco_promocional >= preco
          && !janelaPromoMalformada(atual)) {
        recusados.push({ campo: 'preco',
          motivo: `preço novo ficaria menor ou igual ao promocional atual (${formatarReais(atual.preco_promocional)})` });
      } else {
        const conflito = conflitoEsperadoCampo(atual, corpo, 'preco');
        if (conflito) recusados.push(conflito);
        else { sets.push('preco = ?'); params.push(preco); }
      }
    }
  }
  if (campos.includes('estoque')) {
    if (temOpcoes) {
      ignorados.push('estoque');
    } else {
      // Estoque atual acima do teto (legado/manual)
      // inalterado passa; outro valor acima do teto é recusado.
      const estoqueBruto = lerInteiroEstrito(corpo.estoque, 0);
      const estoque = estoqueBruto != null
        && (estoqueBruto <= LIMITES.estoque || estoqueBruto === atual.estoque)
        ? estoqueBruto : null;
      if (estoque == null) {
        recusados.push({ campo: 'estoque',
          motivo: `estoque precisa ser inteiro de 0 a ${LIMITES.estoque}` });
      } else if (estoque !== atual.estoque
          || !Number.isInteger(atual.estoque)) {
        // Estoque legado texto/fracionário: gravar o digitado
        // corrige, mesmo digitando o 0 que ele já vale — sem isso
        // o valor torto ficava para sempre como sem_mudanca.
        const conflito = conflitoEsperadoCampo(atual, corpo, 'estoque');
        if (conflito) recusados.push(conflito);
        else { sets.push('estoque = ?'); params.push(estoque); }
      }
    }
  }

  if (sets.length > 0) {
    db.prepare(
      `UPDATE produtos SET ${sets.join(', ')}, versao = versao + 1 WHERE id = ?`
    ).run(...params, atual.id);
  }
  const avisos = [];
  const indicePreco = sets.findIndex((x) => x.startsWith('preco'));
  if (indicePreco >= 0 && atual.preco_promocional != null) {
    const indiceEstoque = sets.findIndex((x) => x.startsWith('estoque'));
    const indiceAtivo = sets.findIndex((x) => x.startsWith('ativo'));
    const aviso = avisoPromocaoMantida(atual, params[indicePreco],
      indiceEstoque >= 0 ? params[indiceEstoque] : atual.estoque,
      indiceAtivo >= 0 ? params[indiceAtivo] : atual.ativo);
    if (aviso) avisos.push(aviso);
  }
  return {
    avisos,
    alterado: sets.length > 0,
    // Pediu campo válido e tudo já estava assim: não é falha nem
    // alteração — a tela relata "já estava assim, sem mudança".
    sem_mudanca: sets.length === 0 && recusados.length === 0
      && ignorados.length === 0,
    ignorados, recusados,
  };
}
app.patch('/api/admin/produtos/:id/campos', exigirAdmin, (req, res) => {
  limparPromocoesVencidas();
  const atual = db.prepare('SELECT * FROM produtos WHERE id = ?').get(req.params.id);
  if (!atual) return erro(res, 404, 'Produto não encontrado.');
  const corpo = req.body || {};
  const campos = ['categoria_id', 'ativo', 'preco', 'estoque']
    .filter((c) => Object.prototype.hasOwnProperty.call(corpo, c));
  if (campos.length === 0) return erro(res, 400, 'Nenhum campo para alterar.');
  const r = aplicarCamposProduto(atual, corpo);
  if (r.aviso) return res.status(409).json(r.aviso);
  if (!r.alterado && r.recusados.length && !r.ignorados.length) {
    const conflito = r.recusados.some(
      (x) => x.codigo === 'alterado_outro_aparelho');
    if (conflito) {
      return res.status(409).json({
        erro: `Nada foi aplicado neste produto: ${r.recusados.map((x) => x.motivo).join('; ')}.`,
        codigo: 'alterado_outro_aparelho',
        recusados: r.recusados,
        produto: comVariantes(db.prepare(
          'SELECT * FROM produtos WHERE id = ?').get(atual.id)),
      });
    }
    return erro(res, 400,
      `Nada foi aplicado neste produto: ${r.recusados.map((x) => x.motivo).join('; ')}.`);
  }
  const produto = comVariantes(db.prepare('SELECT * FROM produtos WHERE id = ?').get(atual.id));
  res.json({
    ok: true,
    alterado: r.alterado,
    sem_mudanca: !!r.sem_mudanca,
    ignorados: r.ignorados,
    recusados: r.recusados,
    avisos: r.avisos || [],
    aviso: (r.avisos && r.avisos.length) ? r.avisos.join('; ') : r.ignorados.length
      ? 'Produto com opções: preço e estoque em massa não foram aplicados, porque quem vale na venda é o preço e o estoque de cada opção.'
      : null,
    produto,
  });
});

// Ids de uma operação em massa: lista de inteiros, sem repetição,
// teto folgado acima do catálogo inteiro. Inválido devolve null.
function lerIdsMassa(corpo) {
  const ids = corpo && corpo.ids;
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 10000
      || ids.some((id) => !inteiroValido(id, 1))) return null;
  return [...new Set(ids)];
}
// Resumos id+nome dos produtos pedidos (igual ao protótipo): a tela
// nomeia quem falhou na massa mesmo fora da página carregada, e quem
// não existe mais (excluído em outro aparelho) volta em
// `nao_encontrados` para sair da seleção em vez de ficar fantasma.
app.post('/api/admin/produtos/resumos', exigirAdmin, (req, res) => {
  const ids = lerIdsMassa(req.body || {});
  if (!ids) return erro(res, 400, 'Lista de produtos inválida. Recarregue a lista e tente de novo.');
  const buscar = db.prepare(
    `SELECT id, nome, versao, categoria_id, ativo, preco, estoque
       FROM produtos WHERE id = ?`);
  const resumos = [];
  const naoEncontrados = [];
  for (const id of ids) {
    const linha = buscar.get(id);
    // Estoque/ativo legados normalizados igual ao resto da API
    // (texto/fracionário vale 0, ativo só o 1): o esperado da
    // massa nasce do valor que vale, sem conflito fantasma.
    if (linha) {
      resumos.push({ ...linha, estoque: estoqueDisponivel(linha.estoque),
        ativo: linha.ativo === 1 ? 1 : 0 });
    } else naoEncontrados.push(id);
  }
  res.json({ resumos, nao_encontrados: naoEncontrados });
});

// Edição em massa em LOTE (igual ao protótipo): uma requisição para
// todos os selecionados, numa transação só, com relatório por item
// (id + nome + o que foi aplicado/pulado/recusado). Antes era uma
// requisição sequencial por produto — o catálogo inteiro levava
// ~15s sem progresso e fechar a aba aplicava metade sem relatório.
// Inativar com pedido em aberto: sem `confirmar_aviso`, nada é
// gravado e volta 409 com todos os avisos de uma vez; a tela
// pergunta uma vez só e reenvia confirmando. `apenas_conferir: true`
// só confere os avisos/existência, sem gravar (a tela usa antes de
// aplicar em partes mostrando o progresso).
app.post('/api/admin/produtos/massa', exigirAdmin, (req, res) => {
  limparPromocoesVencidas();
  const corpo = req.body || {};
  const ids = lerIdsMassa(corpo);
  const camposCorpo = corpo.campos && typeof corpo.campos === 'object'
    && !Array.isArray(corpo.campos) ? corpo.campos : null;
  const campos = camposCorpo
    ? ['categoria_id', 'ativo', 'preco', 'estoque']
      .filter((c) => Object.prototype.hasOwnProperty.call(camposCorpo, c))
    : [];
  if (!ids || campos.length === 0) {
    return erro(res, 400, 'Informe os produtos e pelo menos um campo para alterar em massa.');
  }
  // Esperado POR PRODUTO: { esperados: { "<id>": { preco, estoque,
  // categoria_id, ativo } } } — o valor que a tela leu de cada um.
  const esperados = corpo.esperados == null ? {}
    : (typeof corpo.esperados === 'object' && !Array.isArray(corpo.esperados)
      ? corpo.esperados : null);
  if (!esperados || Object.values(esperados).some(
    (e) => !e || typeof e !== 'object' || Array.isArray(e))) {
    return erro(res, 400, 'Dados da tela inválidos. Recarregue a lista e tente de novo.');
  }
  const buscar = db.prepare('SELECT * FROM produtos WHERE id = ?');
  const atuais = new Map(ids.map((id) => [id, buscar.get(id) || null]));
  const naoEncontrados = ids.filter((id) => !atuais.get(id));
  const camposAplicar = { ...camposCorpo };
  if (confirmarAvisoRecebido(corpo.confirmar_aviso)) camposAplicar.confirmar_aviso = true;
  // Avisos de inativar com pedido em aberto, conferidos ANTES de
  // gravar qualquer coisa: confirmar é uma pergunta só para o lote.
  const avisos = [];
  const inativando = campos.includes('ativo')
    && [false, 0, '0'].includes(camposCorpo.ativo);
  if (inativando && !confirmarAvisoRecebido(corpo.confirmar_aviso)) {
    for (const id of ids) {
      const atual = atuais.get(id);
      if (!atual || !atual.ativo) continue;
      const aviso = avisoInativarComPedidoAberto(atual);
      if (aviso) avisos.push({ id, nome: atual.nome, motivo: aviso.erro, pedido_aberto: aviso.pedido_aberto });
    }
  }
  if (corpo.apenas_conferir === true) {
    // Conflitos de tela velha por campo, sem gravar: campo que a
    // massa mudaria, mas outro aparelho já mudou depois da leitura.
    const conflitos = [];
    for (const id of ids) {
      const atual = atuais.get(id);
      if (!atual) continue;
      for (const campo of campos) {
        const novo = normalizarValorCampo(campo, camposCorpo[campo]);
        if (novo === valorAtualCampo(atual, campo)) continue;
        const conflito = conflitoEsperadoCampo(
          atual, { esperado: esperados[id] }, campo);
        if (conflito) conflitos.push({ id, nome: atual.nome, ...conflito });
      }
    }
    return res.json({ ok: true, apenas_conferir: true, avisos, conflitos, nao_encontrados: naoEncontrados, total: ids.length });
  }
  if (avisos.length) {
    return res.status(409).json({
      erro: avisos.length === 1
        ? avisos[0].motivo
        : `${avisos.length} produtos selecionados têm pedido em aberto (${avisos.slice(0, 5).map((a) => `"${a.nome}" — pedido #${a.pedido_aberto}`).join('; ')}${avisos.length > 5 ? ` e mais ${avisos.length - 5}` : ''}). Inativar tira esses produtos da vitrine, mas os pedidos continuam valendo e precisam ser entregues ou cancelados. Inativar mesmo assim?`,
      aviso_confirmar: true,
      avisos,
    });
  }
  const resultados = [];
  const falhas = naoEncontrados.map((id) => ({
    id, nome: null, status: 404, motivo: 'produto não existe mais (foi excluído em outro aparelho)',
  }));
  db.exec('BEGIN');
  try {
    for (const id of ids) {
      const atual = atuais.get(id);
      if (!atual) continue;
      const r = aplicarCamposProduto(atual,
        { ...camposAplicar, esperado: esperados[id] });
      if (r.aviso) {
        // Não deveria acontecer (avisos conferidos antes), mas se
        // acontecer, o item entra no relatório sem travar o lote.
        falhas.push({ id, nome: atual.nome, status: 409, motivo: r.aviso.erro });
        continue;
      }
      resultados.push({
        id, nome: atual.nome, alterado: r.alterado,
        sem_mudanca: !!r.sem_mudanca,
        ignorados: r.ignorados, recusados: r.recusados, avisos: r.avisos || [],
      });
      if (r.recusados.length) {
        falhas.push({
          id, nome: atual.nome,
          status: r.recusados.some(
            (x) => x.codigo === 'alterado_outro_aparelho') ? 409 : 400,
          codigo: r.recusados.find((x) => x.codigo)?.codigo || undefined,
          motivo: r.recusados.map((x) => x.motivo).join('; '),
          recusados: r.recusados,
        });
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch { /* já sem transação */ }
    console.error(err);
    return erro(res, 500, 'Não foi possível aplicar a edição em massa. Nada foi alterado — tente de novo.');
  }
  res.json({
    ok: true,
    total: ids.length,
    alterados: resultados.filter((r) => r.alterado).length,
    sem_mudanca: resultados.filter((r) => r.sem_mudanca).length,
    pulados_opcoes: resultados.filter((r) => r.ignorados.length).length,
    resultados,
    falhas,
    nao_encontrados: naoEncontrados,
  });
});

// Esperado da exclusão (nome/versão que a tela leu): corpo
// { esperado: { nome, versao } } ou { esperado_nome, esperado_versao },
// ou query ?esperado_nome=&esperado_versao= no DELETE um a um.
// Produto/categoria renomeado em outro aparelho não é excluído pela
// confirmação genérica da tela velha: volta 409 nomeando o atual.
function esperadoExclusao(req, esperadoBruto) {
  const corpo = req.body || {};
  const esperado = esperadoBruto
    || (corpo.esperado && typeof corpo.esperado === 'object'
      ? corpo.esperado : null);
  const nome = esperado && esperado.nome != null ? esperado.nome
    : (corpo.esperado_nome ?? req.query.esperado_nome);
  const versao = esperado && esperado.versao != null ? esperado.versao
    : (corpo.esperado_versao ?? req.query.esperado_versao);
  return {
    nome: nome == null ? null : textoUmaLinha(nome),
    versao: versao == null || versao === '' ? null
      : lerInteiroEstrito(versao, 1),
    versaoInvalida: versao != null && versao !== ''
      && lerInteiroEstrito(versao, 1) == null,
  };
}
function conflitoExclusaoProduto(atual, esperado) {
  if (!esperado) return null;
  if (esperado.versaoInvalida
      || (esperado.nome != null && esperado.nome !== atual.nome)
      || (esperado.versao != null && esperado.versao !== atual.versao)) {
    return {
      erro: `O produto foi alterado em outro aparelho depois que esta tela abriu: agora ele se chama "${atual.nome}" (versão ${atual.versao}). Nada foi excluído — recarregue a lista e confira antes de excluir.`,
      codigo: 'produto_alterado',
      produto: { id: atual.id, nome: atual.nome, versao: atual.versao },
    };
  }
  return null;
}

// Exclusão em massa em LOTE: uma requisição, uma transação,
// relatório por item com id+nome. Quem tem pedido em aberto não
// exclui (mesma regra da exclusão um a um) e volta em `falhas`
// nomeado; quem já não existe volta em `nao_encontrados` para sair
// da seleção. As fotos só saem do disco depois do COMMIT.
app.post('/api/admin/produtos/excluir-massa', exigirAdmin, (req, res) => {
  const ids = lerIdsMassa(req.body || {});
  if (!ids) return erro(res, 400, 'Lista de produtos inválida. Recarregue a lista e tente de novo.');
  const esperados = (req.body || {}).esperados == null ? {}
    : (typeof req.body.esperados === 'object'
        && !Array.isArray(req.body.esperados) ? req.body.esperados : null);
  if (!esperados || Object.values(esperados).some(
    (e) => !e || typeof e !== 'object' || Array.isArray(e))) {
    return erro(res, 400, 'Dados da tela inválidos. Recarregue a lista e tente de novo.');
  }
  const confirmarCarrinhos = confirmarAvisoRecebido(
    (req.body || {}).confirmar_aviso);
  const buscar = db.prepare('SELECT * FROM produtos WHERE id = ?');
  const atuais = new Map(ids.map((id) => [id, buscar.get(id) || null]));
  // Só conferir os carrinhos afetados, sem excluir nada: a tela usa
  // para o total ÚNICO de carrinhos do conjunto inteiro (somar por
  // produto contava o mesmo cliente duas vezes — 1 cliente com 2
  // produtos selecionados virava "2 carrinhos", também entre lotes).
  if ((req.body || {}).apenas_conferir_carrinhos === true) {
    const mudancas = ids.filter((id) => atuais.get(id)).map((id) => ({
      tipo: 'produto_excluido', produto_id: id,
      nome_atual: atuais.get(id).nome,
    }));
    const { total_carrinhos, detalhes } = carrinhosAfetadosPorMudancas(mudancas);
    return res.json({
      ok: true,
      apenas_conferir_carrinhos: true,
      carrinhos_afetados_total: total_carrinhos,
      detalhes_carrinhos: detalhes,
    });
  }
  // Carrinhos afetados de TODOS de uma vez (uma leitura só).
  const carrinhosPorProduto = new Map();
  let carrinhosAfetadosTotal = 0;
  if (!confirmarCarrinhos) {
    const mudancas = ids.filter((id) => atuais.get(id)).map((id) => ({
      tipo: 'produto_excluido', produto_id: id,
      nome_atual: atuais.get(id).nome,
    }));
    const afetados = carrinhosAfetadosPorMudancas(mudancas);
    carrinhosAfetadosTotal = afetados.total_carrinhos;
    for (const d of afetados.detalhes) {
      carrinhosPorProduto.set(d.produto_id, d);
    }
  }
  const resultados = [];
  const falhas = [];
  const naoEncontrados = [];
  const fotosParaApagar = [];
  db.exec('BEGIN');
  try {
    for (const id of ids) {
      const atual = atuais.get(id);
      if (!atual) {
        naoEncontrados.push(id);
        falhas.push({
          id, nome: null, status: 404,
          motivo: 'produto não existe mais (foi excluído em outro aparelho)',
        });
        continue;
      }
      const conflito = conflitoExclusaoProduto(
        atual, esperadoExclusao(req, esperados[id]));
      if (conflito) {
        falhas.push({
          id, nome: atual.nome, status: 409, codigo: conflito.codigo,
          motivo: conflito.erro, produto: conflito.produto,
        });
        continue;
      }
      const pedidoAberto = pedidoAbertoComProduto(atual.id);
      if (pedidoAberto) {
        falhas.push({
          id, nome: atual.nome, status: 409,
          motivo: `pedido #${pedidoAberto.id} ainda está em aberto com este produto`,
        });
        continue;
      }
      const detalheCarrinho = carrinhosPorProduto.get(id);
      if (detalheCarrinho) {
        falhas.push({
          id, nome: atual.nome, status: 409,
          codigo: 'carrinhos_afetados',
          carrinhos_afetados: detalheCarrinho.carrinhos,
          detalhes_carrinhos: [detalheCarrinho],
          motivo: `excluir "${atual.nome}" tira esse produto de ${detalheCarrinho.carrinhos} carrinho(s) guardado(s) de cliente(s) — confirme para excluir mesmo assim`,
        });
        continue;
      }
      db.prepare('DELETE FROM produtos WHERE id = ?').run(id);
      if (atual.imagem) fotosParaApagar.push(atual.imagem);
      resultados.push({ id, nome: atual.nome, excluido: true });
    }
    db.exec('COMMIT');
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch { /* já sem transação */ }
    console.error(err);
    return erro(res, 500, 'Não foi possível excluir os produtos. Nada foi excluído — tente de novo.');
  }
  for (const imagem of fotosParaApagar) apagarArquivo(imagem);
  // Total ÚNICO de carrinhos entre os que ficaram esperando a
  // confirmação (quem falhou por outro motivo não entra na conta).
  const idsAguardandoCarrinhos = falhas
    .filter((f) => f.codigo === 'carrinhos_afetados').map((f) => f.id);
  if (idsAguardandoCarrinhos.length
      && idsAguardandoCarrinhos.length !== carrinhosPorProduto.size) {
    carrinhosAfetadosTotal = carrinhosAfetadosPorMudancas(
      idsAguardandoCarrinhos.map((id) => ({
        tipo: 'produto_excluido', produto_id: id,
        nome_atual: atuais.get(id)?.nome,
      }))).total_carrinhos;
  } else if (!idsAguardandoCarrinhos.length) {
    carrinhosAfetadosTotal = 0;
  }
  res.json({
    ok: true,
    total: ids.length,
    excluidos: resultados.length,
    carrinhos_afetados_total: carrinhosAfetadosTotal,
    resultados,
    falhas,
    nao_encontrados: naoEncontrados,
  });
});

// Excluir com pedido ainda em aberto faria a devolução de estoque
// do cancelamento sumir (recadastrar o produto não recebe a
// devolução, porque o pedido guarda o id antigo): recusado
// nomeando o pedido, igual à remoção de opções. Desativar pode,
// com o aviso de confirmação acima.
app.delete('/api/admin/produtos/:id', exigirAdmin, (req, res) => {
  const atual = db.prepare('SELECT * FROM produtos WHERE id = ?').get(req.params.id);
  if (!atual) return erro(res, 404, 'Produto não encontrado.');
  const conflito = conflitoExclusaoProduto(atual, esperadoExclusao(req));
  if (conflito) return res.status(409).json(conflito);
  const pedidoAberto = pedidoAbertoComProduto(atual.id);
  if (pedidoAberto) {
        return erro(res, 409, `Não dá para excluir "${atual.nome}" agora: o pedido #${pedidoAberto.id} ainda está em aberto com este produto e a devolução de estoque dele depende do produto existir. Entregue ou cancele esse pedido primeiro; se quiser tirar o produto da vitrine agora, desative ele (o site avisa do pedido em aberto e pede confirmação).`);
  }
  if (!confirmarAvisoRecebido((req.body || {}).confirmar_aviso)
      && !confirmarAvisoRecebido(req.query.confirmar_aviso)) {
    const aviso = avisoCarrinhosAfetados([{
      tipo: 'produto_excluido', produto_id: atual.id,
      nome_atual: atual.nome,
    }]);
    if (aviso) return res.status(409).json(aviso);
  }
  db.prepare('DELETE FROM produtos WHERE id = ?').run(req.params.id);
  if (atual.imagem) apagarArquivo(atual.imagem);
  res.json({ ok: true });
});

// Pedidos (admin): listar todos e mudar o status
app.get('/api/admin/pedidos', exigirAdmin, (req, res) => {
  const problema = problemaFiltroPedidos(req);
  if (problema) return erro(res, 400, problema);
  const pag = lerPaginacao(req, 30) || { pagina: 1, porPagina: 30 };
  const { pedidos, total, temMais } =
    consultarPedidos(req, ['1 = 1'], [], pag);
  // Contador de pendentes enxerga TODOS os pedidos, não só a página.
  const pendentes = db.prepare(
    "SELECT COUNT(*) AS n FROM pedidos WHERE status = 'pendente'").get().n;
  if (pag) {
    // Cursor "antes_de" do "Mostrar mais" (ver cursorPedidos):
    // andamento mudado em outro aparelho entre páginas não pula nem
    // repete pedido, nem com marcos iguais de pedidos antigos.
    return res.json(envelopePagina('pedidos', pedidos, total, pag,
      { pendentes_total: pendentes, tem_mais: temMais }));
  }
  res.json(pedidos);
});

// Aviso de pedido novo no painel: consulta leve que o navegador do
// lojista faz ao abrir o painel e repete de tempos em tempos.
// "desde_id" é o último pedido já visto naquele navegador (ou o
// último já conferido com o painel aberto): devolve os pedidos
// ainda pendentes depois dele — inclusive o que chegou com a loja
// fechada, para apitar já na abertura — com o mínimo para o pop-up
// (número, cliente, total), o total dessa fila (para o navegador
// saber se a resposta veio cortada no limite) e o contador de
// pendentes da aba. "avisando" traz os ids que estão apitando
// naquele aparelho: a resposta devolve quais deles continuam
// pendentes, para o aviso parar sozinho aqui quando o pedido já
// foi atendido em outro aparelho. Sem "desde_id" válido, considera
// desde o zero.
app.get('/api/admin/pedidos/novos', exigirAdmin, (req, res) => {
  const ultimo = db.prepare(
    'SELECT MAX(COALESCE(aviso_seq, id)) AS id FROM pedidos').get().id || 0;
  const pendentes = db.prepare(
    "SELECT COUNT(*) AS n FROM pedidos WHERE status = 'pendente'").get().n;
  const desdeBruto = Number(req.query.desde_id);
  const desde = Number.isInteger(desdeBruto) && desdeBruto >= 0 ? desdeBruto : 0;
  const novosTotal = db.prepare(
    `SELECT COUNT(*) AS n FROM pedidos
      WHERE status = 'pendente' AND COALESCE(aviso_seq, id) > ?`)
    .get(desde).n;
  const novos = db.prepare(
    `SELECT id, aviso_seq, cliente_nome, total, tipo_entrega, criado_em
       FROM pedidos
       WHERE status = 'pendente' AND COALESCE(aviso_seq, id) > ?
       ORDER BY COALESCE(aviso_seq, id) ASC LIMIT 500`).all(desde);
  const avisandoIds = [...new Set(String(req.query.avisando || '')
    .split(',')
    .map((parte) => Math.floor(Number(parte)))
    .filter((id) => Number.isInteger(id) && id > 0))]
    .slice(0, 500);
  const avisandoPendentes = avisandoIds.length
    ? db.prepare(
      `SELECT id FROM pedidos
        WHERE status = 'pendente' AND id IN (${avisandoIds.map(() => '?').join(',')})
        ORDER BY id ASC`).all(...avisandoIds).map((linha) => linha.id)
    : [];
  res.json({
    ultimo_id: ultimo,
    pendentes_total: pendentes,
    novos_total: novosTotal,
    novos,
    avisando_pendentes: avisandoPendentes,
  });
});

// Ajusta o estoque dos itens de um pedido: sinal +1 devolve (pedido
// cancelado), sinal -1 baixa de novo (pedido descancelado). Itens
// repetidos do mesmo produto/variação são somados antes de conferir,
// para a conferência valer para o total. A variação é procurada pelo
// id e, se ela foi recriada numa edição do produto (ids novos), pelo
// rótulo — assim a devolução cai na opção certa. Produto ou variação
// que não existe mais é ignorado na devolução; na baixa, falta de
// estoque devolve a mensagem de erro e nada é alterado.
// Devolução não passa do teto de estoque do painel (1.000.000):
// cancelar com o estoque já no teto deixava 1.000.999 e depois
// nem editar mantendo o estoque salvava. Quem já estava acima
// do teto (legado) não perde o que tinha — só não cresce mais.
function estoqueAposAjustePedido(disponivel, sinal, quantidade) {
  if (sinal < 0) return disponivel - quantidade;
  return Math.min(Math.max(disponivel, LIMITES.estoque),
    disponivel + quantidade);
}
function ajustarEstoquePedido(itens, sinal, pedidoId = null) {
  const somas = new Map();
  for (const item of itens) {
    if (!item || typeof item !== 'object') continue;
    const chave = `${item.produto_id}|${item.variante_id || ''}|${item.variante_rotulo || ''}`;
    const atual = somas.get(chave) || { ...item, quantidade: 0 };
    atual.quantidade += Math.max(0, Math.floor(Number(item.quantidade) || 0));
    somas.set(chave, atual);
  }
  for (const item of somas.values()) {
    if (!item.quantidade) continue;
    let variante = null;
    if (item.variante_id || item.variante_rotulo) {
      // Pelo id e, se a opção foi removida/recriada (id novo), pelo
      // rótulo guardado no pedido — mesmo remapeamento do carrinho.
      variante = varianteDoCarrinho(
        item.produto_id, item.variante_id || null, item.variante_rotulo || '');
      if (!variante) {
        // Na baixa (reabrir cancelado), opção que não existe mais
        // barra a reabertura nomeando a opção removida — inclusive
        // quando TODAS as opções foram removidas e o produto hoje
        // não tem opção nenhuma: baixar do estoque base seria
        // entregar sem baixar a opção que o cliente escolheu (e a
        // mensagem antiga, "estoque insuficiente, restam 0", não
        // dizia o que aconteceu). Nada baixa: quem chamou desfaz a
        // transação e o status não muda.
        if (sinal < 0) {
          return `Não dá para reativar o pedido: a opção ${item.variante_rotulo || ''} de ${item.nome} não existe mais na loja.`;
        }
        // Devolução (cancelar): opção removida depois do pedido e
        // produto hoje sem opções — a devolução cai no estoque do
        // produto, não some. Com outras opções restantes, não há o
        // que ajustar (devolver ao base inflaria estoque invisível).
        const produtoBase = db.prepare('SELECT * FROM produtos WHERE id = ?').get(item.produto_id);
        const temOpcoesHoje = produtoBase
          && db.prepare('SELECT 1 FROM variantes WHERE produto_id = ? LIMIT 1').get(item.produto_id);
        if (produtoBase && !temOpcoesHoje) {
          // Devolução normaliza estoque legado texto/fracionário:
          // vale 0 + devolvido, em vez de 'abc' + qtd ou 2,5 + qtd
          // perpetuando o valor torto.
          db.prepare('UPDATE produtos SET estoque = ?, versao = versao + 1 WHERE id = ?')
            .run(estoqueAposAjustePedido(
              estoqueDisponivel(produtoBase.estoque), 1, item.quantidade),
              item.produto_id);
        }
        continue;
      }
      // Reabrir com estoque texto/fracionário legado: vale 0 e
      // recusa nomeando (Restam 0), nunca baixa sem limite.
      const disponivelVariante = estoqueDisponivel(variante.estoque);
      if (sinal < 0 && item.quantidade > disponivelVariante) {
        return `Estoque insuficiente para reativar o pedido: ${item.nome} (${item.variante_rotulo}). Restam ${disponivelVariante}.`;
      }
      db.prepare('UPDATE variantes SET estoque = ? WHERE id = ?')
        .run(estoqueAposAjustePedido(disponivelVariante, sinal,
          item.quantidade), variante.id);
      db.prepare('UPDATE produtos SET versao = versao + 1 WHERE id = ?').run(item.produto_id);
    } else {
      const produto = db.prepare('SELECT * FROM produtos WHERE id = ?').get(item.produto_id);
      if (!produto) {
        if (sinal < 0) {
          return `Não dá para reativar o pedido: ${item.nome} não existe mais na loja.`;
        }
        continue; // produto excluído: na devolução, nada a ajustar
      }
      // Item sem opção de produto que GANHOU opções depois do
      // pedido: baixar de novo (reabrir cancelado) mexeria no
      // estoque base, que fica invisível enquanto há opções, sem
      // baixar opção nenhuma — a loja entregaria sem o estoque da
      // opção andar e poderia vender o que já saiu. Recusa
      // nomeando produto e pedido, sem baixar nada (quem chamou
      // desfaz a transação) e sem mudar o status. Na devolução
      // (cancelar) continua devolvendo ao base, que foi de onde a
      // unidade saiu quando o pedido foi feito.
      if (sinal < 0
          && db.prepare('SELECT 1 FROM variantes WHERE produto_id = ? LIMIT 1')
            .get(item.produto_id)) {
        return `Não dá para reabrir o pedido${pedidoId ? ` #${pedidoId}` : ''}: "${produto.nome}" ganhou opções depois desse pedido e o item não tem opção escolhida. Reabrir baixaria o estoque errado, sem mexer no estoque das opções. Confirme a opção com o cliente e crie um pedido novo com essa opção.`;
      }
      const disponivelProduto = estoqueDisponivel(produto.estoque);
      if (sinal < 0 && item.quantidade > disponivelProduto) {
        return `Estoque insuficiente para reativar o pedido: ${item.nome}. Restam ${disponivelProduto}.`;
      }
      // Grava a partir do disponível válido: cancelar normaliza
      // estoque legado texto/fracionário (vale 0 + devolvido).
      db.prepare('UPDATE produtos SET estoque = ?, versao = versao + 1 WHERE id = ?')
        .run(estoqueAposAjustePedido(disponivelProduto, sinal,
          item.quantidade), item.produto_id);
    }
  }
  return null;
}

// Transições permitidas: o pedido anda para a frente (podendo pular
// etapa) ou volta uma etapa para corrigir um clique; cancelar vale de
// qualquer etapa antes da entrega, e pedido cancelado reabre para
// pendente. Pedido ENTREGUE não cancela nem volta — o produto já está
// com o cliente, e cancelar devolveria ao estoque o que foi entregue.
// "A caminho" é a etapa do motoboy, entre pronto e entregue, e só
// existe para entrega: pedido de retirada vai de pronto direto para
// entregue. Se um pedido de retirada estiver em a_caminho por algum
// dado antigo, ele ainda consegue sair de lá (pronto/entregue/cancelar).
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

app.patch('/api/admin/pedidos/:id', exigirAdmin, (req, res) => {
  const { status, status_esperado } = req.body;
  if (!STATUS_VALIDOS.includes(status)) return erro(res, 400, 'Status inválido.');
  const atual = db.prepare('SELECT * FROM pedidos WHERE id = ?').get(req.params.id);
  if (!atual) return erro(res, 404, 'Pedido não encontrado.');
  // Trava de concorrência: a tela manda o andamento que ela estava
  // vendo. Se outro aparelho já mudou (ex.: cancelou), esta tela velha
  // não ressuscita o pedido nem baixa o estoque de novo — recebe
  // conflito e recarrega a lista com o andamento que vale.
  if (status_esperado != null && status_esperado !== atual.status) {
    return res.status(409).json({
      erro: `Este pedido já foi atualizado em outro aparelho e agora está ${atual.status.replace('_', ' ')}. A lista foi recarregada.`,
      status_atual: atual.status,
    });
  }
  if (!transicoesPedido(atual.status, atual.tipo_entrega).includes(status)) {
    return erro(res, 400, atual.status === 'entregue'
      ? 'Este pedido já foi entregue e não pode ser cancelado nem voltar de etapa.'
      : status === 'a_caminho' && atual.tipo_entrega === 'retirada'
        ? 'Pedido de retirada não passa por A caminho: de pronto ele vai direto para entregue.'
        : `Não dá para mudar um pedido ${atual.status.replace('_', ' ')} direto para ${status.replace('_', ' ')}.`);
  }
  // Cancelar devolve o estoque baixado na compra; tirar do cancelado
  // baixa de novo (conferindo se ainda há estoque). Sem isso, pedido
  // cancelado segurava o estoque para sempre e o produto sumia da loja.
  const devolve = status === 'cancelado' && atual.status !== 'cancelado';
  const baixa = status !== 'cancelado' && atual.status === 'cancelado';
  // Voltar para pendente (reabrir ou voltar etapa) ganha marco NOVO da
  // sequência persistente, consumido dentro da transação: apita de
  // novo até em aparelho que já tinha visto o pedido e sobe para o
  // topo da lista. Sair de pendente NÃO mexe no marco (antes ele era
  // rebaixado para o id, e o próximo pedido colidia com marco já
  // visto); pendente -> pendente também mantém.
  const voltaPendente = status === 'pendente' && atual.status !== 'pendente';
  // Reabrir cancelado de produto que ganhou opções depois do
  // pedido, com item sem opção escolhida: recusa de cara, nomeando
  // produto e pedido, antes de qualquer aviso/confirmação —
  // reabrir baixaria o estoque base invisível sem mexer nas
  // opções. Nada baixa e o status não muda. (ajustarEstoquePedido
  // repete a trava dentro da transação, para qualquer transição
  // que baixe estoque.)
  if (baixa) {
    let itensPedido = [];
    try { itensPedido = JSON.parse(atual.itens); } catch { itensPedido = []; }
    const semOpcao = [];
    for (const item of Array.isArray(itensPedido) ? itensPedido : []) {
      if (!item || item.variante_id || textoUmaLinha(item.variante_rotulo)) continue;
      const produto = db.prepare(
        'SELECT nome FROM produtos WHERE id = ?').get(item.produto_id);
      if (produto
          && db.prepare('SELECT 1 FROM variantes WHERE produto_id = ? LIMIT 1')
            .get(item.produto_id)
          && !semOpcao.includes(produto.nome)) {
        semOpcao.push(produto.nome);
      }
    }
    if (semOpcao.length) {
      return erro(res, 400, `Não dá para reabrir o pedido #${atual.id}: ${semOpcao.map((nome) => `"${nome}"`).join(', ')} ${semOpcao.length > 1 ? 'ganharam' : 'ganhou'} opções depois desse pedido e o item não tem opção escolhida. Reabrir baixaria o estoque errado, sem mexer no estoque das opções. Confirme a opção com o cliente e crie um pedido novo com essa opção.`);
    }
  }
  // Reabrir cancelado cujo produto foi inativado depois: não é
  // proibido (o cliente pode ter voltado atrás), mas avisa
  // nomeando o produto e só baixa o estoque com a confirmação —
  // sem isso o pedido voltava a pendente, apitava e baixava
  // estoque de produto fora da vitrine sem ninguém perceber.
  if (baixa && !confirmarAvisoRecebido(req.body.confirmar_aviso)) {
    let itensPedido = [];
    try { itensPedido = JSON.parse(atual.itens); } catch { itensPedido = []; }
    const inativos = [];
    for (const item of Array.isArray(itensPedido) ? itensPedido : []) {
      const produto = db.prepare(
        'SELECT nome, ativo FROM produtos WHERE id = ?').get(item.produto_id);
      if (produto && !produto.ativo && !inativos.includes(produto.nome)) {
        inativos.push(produto.nome);
      }
    }
    if (inativos.length) {
      return res.status(409).json({
        erro: `O pedido #${atual.id} tem produto inativo na loja: ${inativos.map((nome) => `"${nome}"`).join(', ')}. Reabrir volta o pedido para pendente e baixa o estoque de novo, mesmo com o produto fora da vitrine. Reabrir mesmo assim?`,
        aviso_confirmar: true,
        produtos_inativos: inativos,
      });
    }
  }
  db.exec('BEGIN');
  try {
    if (devolve || baixa) {
      // Itens corrompidos de pedido legado/manual: cancelar/reabrir
      // não pode dar 500 nem inventar estoque — sem itens legíveis
      // não há o que devolver/baixar, e o status muda mesmo assim
      // (o lojista confere o estoque na mão se precisar).
      let itensPedido = [];
      try { itensPedido = JSON.parse(atual.itens); } catch { itensPedido = []; }
      const problema = ajustarEstoquePedido(
        Array.isArray(itensPedido) ? itensPedido : [],
        devolve ? 1 : -1, atual.id);
      if (problema) {
        db.exec('ROLLBACK');
        return erro(res, 400, problema);
      }
    }
    const novoMarco = voltaPendente ? proximoMarcoAvisoPedido() : null;
    let novaPrevisao = null;
    // Voltar para pendente (não só reabrir cancelado) com a previsão
    // já vencida recalcula: data passada não volta como promessa.
    // Previsão ainda futura fica como está.
    const previsaoVencida = (() => {
      const texto = String(atual.previsao_recebimento || '');
      const agora = agoraLocal();
      const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(texto);
      if (m) {
        const dataPrevisao = `${m[3]}-${m[2]}-${m[1]}`;
        const minutosAgora = Number(agora.slice(11, 13)) * 60
          + Number(agora.slice(14, 16));
        const diasDiff = Math.round(
          (Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1]))
            - Date.UTC(Number(agora.slice(0, 4)),
              Number(agora.slice(5, 7)) - 1,
              Number(agora.slice(8, 10)))) / 86400000);
        // Janela de entrega: "entre 10h e 11h" e também a que vira
        // a meia-noite ("entre 23h e 0h do dia seguinte") — essa só
        // vence depois da 0h do dia seguinte, nunca às 23h30 do dia
        // da previsão nem na virada do dia.
        const janela = /entre (\d{1,2})h(\d{2})? e (\d{1,2})h(\d{2})?( do dia seguinte)?/
          .exec(texto);
        if (janela) {
          const inicioJanela = Number(janela[1]) * 60
            + Number(janela[2] || 0);
          let fimJanela = Number(janela[3]) * 60
            + Number(janela[4] || 0);
          if (janela[5] || fimJanela <= inicioJanela) fimJanela += 1440;
          return minutosAgora > diasDiff * 1440 + fimJanela;
        }
        if (diasDiff < 0) return true;
        if (diasDiff > 0) return false;
        // Previsão de HOJE "a partir das X" (retorno da pausa,
        // abertura, horário especial): passou das X, o texto ficou
        // velho o resto do dia — recalcula (ex.: retirada "a partir
        // das 12h30 (retorno da pausa)" voltando às 15h).
        const aPartir = /a partir das (\d{1,2})h(\d{2})?/.exec(texto);
        if (aPartir) {
          return minutosAgora
            > Number(aPartir[1]) * 60 + Number(aPartir[2] || 0);
        }
        // "dentro do horário ... (8h às 13h)" e "horário especial
        // das 8h às 14h" em qualquer posição do texto.
        const periodo = /(?:das |\()(\d{1,2})h(\d{2})? às (\d{1,2})h(\d{2})?/
          .exec(texto);
        if (periodo) {
          return minutosAgora
            > Number(periodo[3]) * 60 + Number(periodo[4] || 0);
        }
        // Sem hora nenhuma no texto: vale o fechamento de hoje na
        // configuração (especial manda; data fechada = vencida).
        const cfg = getAllConfig();
        if (normalizarDatasFechadas(cfg.datas_fechadas)
          .includes(dataPrevisao)) return true;
        const especial = normalizarHorariosEspeciais(
          cfg.horarios_especiais).find((e) => e.data === dataPrevisao);
        const tipo = atual.tipo_entrega === 'retirada'
          ? 'retirada' : 'entrega';
        const diaSemana = new Date(Date.UTC(
          Number(m[3]), Number(m[2]) - 1, Number(m[1]))).getUTCDay();
        const periodoHoje = especial ? especial[tipo]
          : normalizarHorarios(cfg.horarios)[tipo].dias[diaSemana];
        if (!periodoHoje) return true;
        const [horaFim, minutoFim] = periodoHoje[1].split(':').map(Number);
        return minutosAgora > horaFim * 60 + minutoFim;
      }
      if (/^(hoje|amanhã)\b/.test(texto)) {
        return String(atual.criado_em || '').slice(0, 10) < agora.slice(0, 10);
      }
      return !texto;
    })();
    // Avançar pedido aberto (confirmar, preparar, pronto) com a
    // previsão vencida também recalcula: o cliente não fica vendo
    // data passada em Meus pedidos nem na mensagem de andamento.
    // A CAMINHO não recalcula: o pedido já saiu, e recalcular no
    // feriado prometia sábado para quem já estava na rua (cartão e
    // Meus pedidos mostravam a data futura errada). Fica a previsão
    // que valia quando ele ficou pronto. Entregue/cancelado
    // escondem a previsão, não recalculam.
    if (baixa || (previsaoVencida
        && !['entregue', 'cancelado', 'a_caminho'].includes(status))) {
      const cfg = getAllConfig();
      novaPrevisao = previsaoRecebimento(atual.tipo_entrega, cfg.horarios,
        new Date(), cfg.datas_fechadas, cfg.horarios_especiais, cfg.pausas).texto;
    }
    const upd = db.prepare(
      `UPDATE pedidos SET status = ?,
         previsao_recebimento = COALESCE(?, previsao_recebimento),
         entregue_em = CASE WHEN ? = 'entregue' AND entregue_em IS NULL
           THEN datetime('now', 'localtime') ELSE entregue_em END,
         aviso_seq = CASE WHEN ? IS NOT NULL THEN ?
           ELSE COALESCE(aviso_seq, id) END
       WHERE id = ? AND status = ?`)
      .run(status, novaPrevisao, status, novoMarco, novoMarco, req.params.id, atual.status);
    if (upd.changes === 0) {
      db.exec('ROLLBACK');
      return res.status(409).json({
        erro: 'Este pedido já foi atualizado em outro aparelho. A lista foi recarregada.',
      });
    }
    db.exec('COMMIT');
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch { /* já sem transação */ }
    console.error(err);
    return erro(res, 500, 'Não foi possível atualizar o pedido.');
  }
  const pedido = db.prepare('SELECT * FROM pedidos WHERE id = ?').get(req.params.id);
  res.json(prepararPedido(pedido));
});

// Lembretes de retorno (admin): clientes que compraram e sumiram.
// Compra de verdade é pedido ENTREGUE: pendente antigo que nunca foi
// atendido não conta como última compra (nem cria lembrete sozinho).
// QUALQUER pedido ainda em aberto segura o lembrete, tenha ele 2 ou
// 35 dias: lembrar quem está com compra pendente esquecida na loja
// (ou a caminho) não faz sentido — primeiro resolve o pedido.
// Agrupa pela conta (ou pelo telefone, no convidado) e lista quem
// entregou há 30 dias ou
// mais, sem pedido em aberto e ainda não lembrado depois dessa
// compra. A MESMA regra vale na lista e no registro: registrar com
// lista velha (cliente comprou de novo, abriu pedido ou já foi
// lembrado em outro aparelho) não pode suprimir o lembrete futuro.
const DIAS_LEMBRETE = 30;
const STATUS_PEDIDO_ABERTO = [
  'pendente', 'confirmado', 'preparando', 'pronto', 'a_caminho'];

function soDigitos(s) {
  return String(s || '').replace(/\D/g, '');
}

// Última compra conta da ENTREGA (entregue_em), não da criação:
// pedido criado há 40 dias e entregue hoje não gera lembrete.
// Pedido antigo sem entregue_em usa a criação (melhor dado que há).
function dataCompraPedido(p) {
  return p.entregue_em || p.criado_em;
}
// Agrupamento do lembrete: pedido de cliente LOGADO agrupa pela
// conta (cliente_id), com nome/telefone ATUAIS do cadastro — quem
// trocou de número e comprou (ou tem pedido aberto) com o número
// novo não recebe lembrete no número antigo, e a compra nova da
// conta segura o lembrete velho. Pedido de convidado (sem conta)
// agrupa pelo telefone canônico do pedido, como antes. Lembrete já
// registrado vale pela conta (cliente_id gravado) ou, nos antigos
// só com telefone, por qualquer telefone que a conta já usou nos
// pedidos ou usa hoje no cadastro.
// Conferência do que a tela viu na lista (preço/estoque/telefone/
// nome/total): a lista devolve `conferencia` (hash do estado que a
// mensagem pronta promete) e o registro exige a mesma conferência
// de volta. Se preço subiu, estoque caiu, telefone/nome trocou ou
// o total mudou com a lista aberta, o hash não bate e NADA é
// registrado — a tela recarrega e o lojista confere a mensagem nova
// antes de enviar, em vez de registrar lembrete com promessa velha.
function hashConferencia(dados) {
  return crypto.createHash('sha256')
    .update(JSON.stringify(dados)).digest('hex');
}
function conferenciaLembrete(grupo, situacao) {
  comItensUltimaCompra(grupo);
  const p = grupo.ultimaCompra;
  let itens = [];
  try { itens = JSON.parse(p.itens); } catch { itens = []; }
  return hashConferencia({
    chave: grupo.chave,
    cliente_id: grupo.cliente_id,
    nome: grupo.nome,
    telefone: grupo.telefone_canonico ?? telefoneCanonico(grupo.telefone),
    pedido_id: p.id,
    ultima_compra: dataCompraPedido(p),
    dias_sem_comprar: situacao.dias,
    total: p.total,
    itens: (Array.isArray(itens) ? itens : [])
      .filter((i) => i && typeof i === 'object')
      .map((i) => [i.nome, i.variante_rotulo || '', i.quantidade, i.preco]),
  });
}
// Itens da última compra só quando a tela/registro precisa (página
// da lista e conferência): o mapa abaixo lê só colunas leves dos
// pedidos, sem baixar o JSON de itens de anos de pedidos a cada
// ciclo do contador (~1min, mesmo com a aba fechada).
function comItensUltimaCompra(grupo) {
  const p = grupo && grupo.ultimaCompra;
  if (p && p.itens === undefined) {
    const linha = db.prepare('SELECT itens FROM pedidos WHERE id = ?')
      .get(p.id);
    p.itens = linha ? linha.itens : '[]';
  }
  return grupo;
}
function mapaLembretes() {
  // Colunas leves e pré-filtro no SQL: cadastro sem pedido não
  // cancelado nunca forma grupo, então nem vem do banco.
  const pedidos = db.prepare(
    `SELECT id, cliente_id, cliente_nome, telefone, status, total,
            entregue_em, criado_em
       FROM pedidos WHERE status <> 'cancelado'
      ORDER BY criado_em DESC, id DESC`
  ).all();
  const cadastros = new Map(db.prepare(
    `SELECT id, nome, telefone FROM clientes
      WHERE id IN (SELECT cliente_id FROM pedidos
                    WHERE status <> 'cancelado'
                      AND cliente_id IS NOT NULL)`).all()
    .map((c) => [c.id, c]));
  const grupos = new Map();
  // Telefone canônico memoizado por texto gravado: o mesmo número
  // se repete em anos de pedidos do mesmo cliente e a conversão
  // (validação completa) rodava pedido a pedido a cada ciclo.
  const canonicos = new Map();
  const canonicoDe = (telefone) => {
    const chave = String(telefone || '');
    if (!canonicos.has(chave)) {
      canonicos.set(chave, telefoneCanonico(telefone));
    }
    return canonicos.get(chave);
  };
  const grupoDe = (pedido) => {
    const cadastro = pedido.cliente_id ? cadastros.get(pedido.cliente_id) : null;
    const telefonePedido = canonicoDe(pedido.telefone)
      || soDigitos(pedido.telefone);
    const chave = cadastro
      ? `cliente:${cadastro.id}` : `telefone:${telefonePedido}`;
    if (!telefonePedido && !cadastro) return null;
    if (!grupos.has(chave)) {
      grupos.set(chave, {
        chave,
        cliente_id: cadastro ? cadastro.id : null,
        // Nome/telefone de HOJE (cadastro) para conta; convidado usa
        // os do pedido mais recente (preenchidos abaixo).
        nome: cadastro ? cadastro.nome : null,
        telefone: cadastro ? cadastro.telefone : null,
        telefones: new Set(),
        ultimaCompra: null,
        pedidoAberto: null,
        ultimoLembrete: null,
      });
    }
    const grupo = grupos.get(chave);
    if (telefonePedido) grupo.telefones.add(telefonePedido);
    if (cadastro) {
      const atual = canonicoDe(cadastro.telefone)
        || soDigitos(cadastro.telefone);
      if (atual) grupo.telefones.add(atual);
    }
    if (!cadastro && !grupo.nome) {
      grupo.nome = pedido.cliente_nome;
      grupo.telefone = pedido.telefone;
    }
    return grupo;
  };
  for (const pedido of pedidos) {
    const grupo = grupoDe(pedido);
    if (!grupo) continue;
    if (STATUS_PEDIDO_ABERTO.includes(pedido.status)
        && !grupo.pedidoAberto) {
      grupo.pedidoAberto = pedido;
    }
    if (pedido.status === 'entregue') {
      const guardada = grupo.ultimaCompra;
      if (!guardada
          || dataCompraPedido(pedido) > dataCompraPedido(guardada)) {
        grupo.ultimaCompra = pedido;
      }
    }
  }
  // Último lembrete de cada grupo, indexado por conta e por
  // telefone (antes: cada lembrete varria todos os grupos e cada
  // grupo varria todos os outros — quadrático, ~1,8s com 20 mil
  // pedidos/5 mil clientes travando o servidor a cada ciclo). O
  // SQL já pré-filtra o mais recente por conta e, nos antigos sem
  // conta, por telefone gravado; a conferência do telefone
  // canônico continua aqui, igual a antes.
  const lembretePorCliente = new Map();
  const lembretePorTelefone = new Map();
  for (const l of db.prepare(
    `SELECT id, telefone, cliente_id, criado_em FROM (
       SELECT id, telefone, cliente_id, criado_em,
              ROW_NUMBER() OVER (PARTITION BY cliente_id
                ORDER BY criado_em DESC, id DESC) AS rn
         FROM lembretes_enviados WHERE cliente_id IS NOT NULL
     ) WHERE rn = 1
     UNION ALL
     SELECT id, telefone, cliente_id, criado_em FROM (
       SELECT id, telefone, cliente_id, criado_em,
              ROW_NUMBER() OVER (PARTITION BY telefone
                ORDER BY criado_em DESC, id DESC) AS rn
         FROM lembretes_enviados WHERE cliente_id IS NULL
     ) WHERE rn = 1
     ORDER BY criado_em DESC, id DESC`
  ).all()) {
    if (l.cliente_id != null) {
      if (!lembretePorCliente.has(l.cliente_id)) {
        lembretePorCliente.set(l.cliente_id, l);
      }
    } else {
      const canonico = canonicoDe(l.telefone) || soDigitos(l.telefone);
      if (canonico && !lembretePorTelefone.has(canonico)) {
        lembretePorTelefone.set(canonico, l);
      }
    }
  }
  for (const grupo of grupos.values()) {
    if (grupo.cliente_id != null) {
      // Lembrete DE CONTA só suprime aquela conta: outra conta (ou
      // convidado) com o mesmo telefone continua na lista.
      grupo.ultimoLembrete = lembretePorCliente.get(grupo.cliente_id) || null;
    } else {
      // Telefone só casa lembrete antigo sem cliente_id, e só no
      // grupo de convidado — sem conta gravada não dá para saber de
      // quem era. Vale o mais recente entre os telefones do grupo.
      let ultimo = null;
      for (const telefone of grupo.telefones) {
        const l = lembretePorTelefone.get(telefone);
        if (l && (!ultimo || l.criado_em > ultimo.criado_em
            || (l.criado_em === ultimo.criado_em && l.id > ultimo.id))) {
          ultimo = l;
        }
      }
      grupo.ultimoLembrete = ultimo;
    }
  }
  // Convidado x conta com o MESMO telefone de destino: quem comprou
  // ontem logado e há 40 dias como convidado (ou o contrário) não
  // recebe lembrete dizendo "faz 40 dias" — a compra recente e o
  // pedido aberto do outro grupo seguram este. Duas CONTAS com o
  // mesmo telefone continuam separadas (família dividindo número):
  // lembrete e compra de uma não suprimem a outra. O cruzamento é
  // sempre conta x convidado, então basta o resumo por telefone de
  // cada lado (compra mais recente e primeiro pedido aberto, na
  // mesma ordem de antes) em vez de comparar grupo com grupo.
  const resumoPorTelefone = { conta: new Map(), convidado: new Map() };
  for (const grupo of grupos.values()) {
    const resumos = grupo.cliente_id == null
      ? resumoPorTelefone.convidado : resumoPorTelefone.conta;
    for (const telefone of grupo.telefones) {
      let resumo = resumos.get(telefone);
      if (!resumo) {
        resumo = { compra: null, pedidoAberto: null };
        resumos.set(telefone, resumo);
      }
      if (grupo.pedidoAberto && !resumo.pedidoAberto) {
        resumo.pedidoAberto = grupo.pedidoAberto;
      }
      if (grupo.ultimaCompra && (!resumo.compra
          || dataCompraPedido(grupo.ultimaCompra)
            > dataCompraPedido(resumo.compra))) {
        resumo.compra = grupo.ultimaCompra;
      }
    }
  }
  for (const grupo of grupos.values()) {
    grupo.telefone_canonico = canonicoDe(grupo.telefone);
    const destino = grupo.telefone_canonico
      || soDigitos(grupo.telefone);
    const outroLado = grupo.cliente_id == null
      ? resumoPorTelefone.conta : resumoPorTelefone.convidado;
    const resumo = destino ? outroLado.get(destino) : null;
    grupo.compraOutroGrupo = resumo ? resumo.compra : null;
    grupo.pedidoAbertoOutroGrupo = resumo ? resumo.pedidoAberto : null;
  }
  return grupos;
}
// Elegível para lembrar AGORA? Devolve { elegivel, motivo, dias,
// compra, aberto, lembrado, grupo } — motivo explica a recusa do
// registro com lista velha em vez de gravar e sumir o cliente para
// sempre. Conta sem celular válido no cadastro não entra: não há
// WhatsApp atual para lembrar (o número antigo do pedido não vale).
function situacaoLembrete(grupo) {
  const compra = grupo ? grupo.ultimaCompra : null;
  const aberto = grupo ? grupo.pedidoAberto : null;
  const lembrado = grupo ? grupo.ultimoLembrete : null;
  if (!grupo || !compra) {
    return { elegivel: false, motivo: 'sem_compra_entregue', compra, aberto, lembrado, grupo };
  }
  if (!(grupo.telefone_canonico ?? telefoneCanonico(grupo.telefone))) {
    return { elegivel: false, motivo: 'sem_telefone', compra, aberto, lembrado, grupo };
  }
  const dataCompra = new Date(String(dataCompraPedido(compra)).replace(' ', 'T'));
  if (Number.isNaN(dataCompra.getTime())) {
    return { elegivel: false, motivo: 'sem_compra_entregue', compra, aberto, lembrado, grupo };
  }
  const dias = Math.floor((Date.now() - dataCompra.getTime()) / 86400000);
  if (lembrado && lembrado.criado_em >= dataCompraPedido(compra)) {
    return { elegivel: false, motivo: 'ja_lembrado', dias, compra, aberto, lembrado, grupo };
  }
  if (aberto || grupo.pedidoAbertoOutroGrupo) {
    return { elegivel: false, motivo: 'pedido_aberto', dias, compra,
      aberto: aberto || grupo.pedidoAbertoOutroGrupo, lembrado, grupo };
  }
  if (grupo.compraOutroGrupo
      && dataCompraPedido(grupo.compraOutroGrupo) > dataCompraPedido(compra)) {
    const dataOutra = new Date(
      String(dataCompraPedido(grupo.compraOutroGrupo)).replace(' ', 'T'));
    const diasOutra = Math.floor((Date.now() - dataOutra.getTime()) / 86400000);
    if (Number.isFinite(diasOutra) && diasOutra < DIAS_LEMBRETE) {
      return { elegivel: false, motivo: 'compra_recente', dias: diasOutra,
        compra: grupo.compraOutroGrupo, aberto, lembrado, grupo };
    }
  }
  if (dias < DIAS_LEMBRETE) {
    return { elegivel: false, motivo: 'compra_recente', dias, compra, aberto, lembrado, grupo };
  }
  return { elegivel: true, motivo: null, dias, compra, aberto, lembrado, grupo };
}
// Acha o grupo do registro: pela conta (cliente_id mandado pela
// tela) ou pelo telefone (convidado, ou tela antiga sem cliente_id)
// casando com o telefone atual/qualquer telefone já usado.
function grupoLembreteDoRegistro(grupos, corpo) {
  const clienteId = lerInteiroEstrito(corpo && corpo.cliente_id, 1);
  if (clienteId) return grupos.get(`cliente:${clienteId}`) || null;
  const telefone = telefoneCanonico(corpo && corpo.telefone);
  if (!telefone) return null;
  return grupos.get(`telefone:${telefone}`)
    || [...grupos.values()].find((g) => g.telefones.has(telefone))
    || null;
}

// Busca das listas do painel por nome/telefone (Lembretes e
// Carrinhos), palavra a palavra e sem acento, igual a Clientes:
// "Silva Maria", "(32) 99138", "99138-2020" e "maria 99138" acham
// a pessoa; termo numérico com hífen que não casa ("99999-999")
// reprova, nunca some devolvendo a lista inteira.
function casaBuscaNomeTelefone(nome, telefone, busca) {
  const buscaSemPais = String(busca || '')
    .replace(/(^|\s)\+\s*55(?=[\s(]|$)/g, '$1')
    .replace(/\s+/g, ' ').trim();
  const palavras = semUfDaBusca(palavrasDaBusca(buscaSemPais));
  if (!palavras.length) return false;
  const palavrasTexto = palavras.filter((palavra) => /[a-z]/.test(palavra));
  const numerosBusca = palavras.flatMap((palavra) => {
    if (/^\d+$/.test(palavra)) return [palavra];
    if (/^\d+(?:-\d+)+$/.test(palavra)) return palavra.split('-');
    return [];
  });
  const digitosNumericos = numerosBusca.join('');
  const tokens = tokensBuscaIndexados(String(nome || ''));
  if (!palavrasTexto.every((palavra) =>
    correspondePalavraBusca(tokens, palavra, palavras.length))) {
    return false;
  }
  if (!digitosNumericos) return palavrasTexto.length > 0;
  const digitosTelefone = String(telefone || '').replace(/\D/g, '');
  const semPaisTelefone = digitosTelefone.startsWith('55')
    ? digitosTelefone.slice(2) : digitosTelefone;
  const dddEPedaco = digitosNumericos.length >= 6
    && digitosNumericos.length <= 8
    && semPaisTelefone.startsWith(digitosNumericos.slice(0, 2))
    && semPaisTelefone.includes(digitosNumericos.slice(2));
  return (digitosNumericos.length >= 3
      && (digitosTelefone.includes(digitosNumericos) || dddEPedaco))
    || numerosBusca.every((numero) =>
      correspondePalavraBusca(tokens, numero, palavras.length));
}
// Parâmetros comuns das listas paginadas do painel (Lembretes e
// Carrinhos): busca curta, página válida, "somente_total=1" para o
// contador leve do ciclo com a aba fechada (sem baixar a lista
// inteira a cada ~1min) e cursor opaco do "Mostrar mais".
function problemaListaAdmin(req, rotulo) {
  const busca = req.query.busca;
  if (busca != null && (!ehTexto(busca) || busca.length > 200)) {
    return `Busca de ${rotulo} inválida. Encurte o termo e tente de novo.`;
  }
  if (req.query.somente_total != null
      && req.query.somente_total !== '1') {
    return 'Pedido inválido. Recarregue a lista e tente de novo.';
  }
  if (req.query.depois_de != null
      && (!ehTexto(req.query.depois_de)
        || req.query.depois_de.length > 500)) {
    return 'Página inválida. Recarregue a lista e tente de novo.';
  }
  return problemaPaginacao(req);
}
function cursorListaAdmin(req) {
  if (req.query.depois_de == null) return { cursor: null, invalido: false };
  try {
    const bruto = JSON.parse(Buffer.from(
      String(req.query.depois_de), 'base64url').toString('utf8'));
    if (!bruto || typeof bruto !== 'object') throw new Error('cursor');
    return { cursor: bruto, invalido: false };
  } catch {
    return { cursor: null, invalido: true };
  }
}
function codificarCursorAdmin(cursor) {
  return Buffer.from(JSON.stringify(cursor)).toString('base64url');
}

// Lista paginada/buscável (30 por vez, "Mostrar mais" por cursor
// na ordem da lista): sem página pedida vem a primeira, nunca a
// lista inteira — com milhares de elegíveis ela passava de 1 MB e
// o ciclo de ~1min baixava tudo mesmo com a aba fechada. O
// contador da aba usa somente_total=1 (só o número) e o envelope
// traz total_geral (sem busca) para o contador não mudar ao buscar.
// "chave" busca um elegível só: é a reconferência antes de abrir o
// WhatsApp, sem depender de ele caber na página mostrada.
app.get('/api/admin/lembretes', exigirAdmin, (req, res) => {
  const problema = problemaListaAdmin(req, 'lembretes');
  if (problema) return erro(res, 400, problema);
  if (req.query.chave != null
      && (!ehTexto(req.query.chave) || req.query.chave.length > 200)) {
    return erro(res, 400, 'Cliente inválido. Recarregue a lista e tente de novo.');
  }
  const { cursor, invalido } = cursorListaAdmin(req);
  if (invalido || (cursor && (!Number.isInteger(cursor.dias)
      || cursor.dias < 0 || !ehTexto(cursor.ultima_compra)
      || !ehTexto(cursor.chave)))) {
    return erro(res, 400, 'Página inválida. Recarregue a lista e tente de novo.');
  }
  const pag = lerPaginacao(req, 30) || { pagina: 1, porPagina: 30 };
  const grupos = mapaLembretes();
  const elegiveis = [];
  for (const grupo of grupos.values()) {
    const situacao = situacaoLembrete(grupo);
    if (situacao.elegivel) elegiveis.push({ grupo, situacao });
  }
  const totalGeral = elegiveis.length;
  const busca = String(req.query.busca || '').trim();
  let filtrados = busca
    ? elegiveis.filter(({ grupo }) =>
      casaBuscaNomeTelefone(grupo.nome, grupo.telefone, busca))
    : elegiveis;
  if (req.query.chave != null) {
    filtrados = filtrados.filter(
      ({ grupo }) => grupo.chave === req.query.chave);
  }
  const total = filtrados.length;
  // somente_total respeita busca/chave: total é o do filtro e
  // total_geral o da aba inteira (antes devolvia o geral mesmo
  // com busca, e quem pedisse o número filtrado recebia errado).
  if (req.query.somente_total === '1') {
    return res.json({ total, total_geral: totalGeral });
  }
  // Quem está há mais tempo sem comprar aparece primeiro; empate
  // desempata pela compra mais antiga e pela chave, para o cursor
  // do "Mostrar mais" não pular nem repetir ninguém entre páginas.
  filtrados.sort((a, b) => b.situacao.dias - a.situacao.dias
    || String(dataCompraPedido(a.grupo.ultimaCompra))
      .localeCompare(String(dataCompraPedido(b.grupo.ultimaCompra)))
    || String(a.grupo.chave).localeCompare(String(b.grupo.chave)));
  const depoisDoCursor = ({ grupo, situacao }) => !cursor
    || situacao.dias < cursor.dias
    || (situacao.dias === cursor.dias
      && (String(dataCompraPedido(grupo.ultimaCompra)) > cursor.ultima_compra
        || (String(dataCompraPedido(grupo.ultimaCompra)) === cursor.ultima_compra
          && String(grupo.chave) > cursor.chave)));
  const restantes = cursor
    ? filtrados.filter(depoisDoCursor)
    : filtrados.slice((pag.pagina - 1) * pag.porPagina);
  const paginaItens = restantes.slice(0, pag.porPagina);
  const lista = paginaItens.map(({ grupo, situacao }) => {
    comItensUltimaCompra(grupo);
    const p = grupo.ultimaCompra;
    const dias = situacao.dias;
    const compra = new Date(String(dataCompraPedido(p)).replace(' ', 'T'));
    let itens = [];
    try { itens = JSON.parse(p.itens); } catch { itens = []; }
    const primeiroNome = primeiroNomeWhatsApp(grupo.nome);
    const ola = primeiroNome ? `Olá, ${primeiroNome}!` : 'Olá!';
    return {
      conferencia: conferenciaLembrete(grupo, situacao),
      chave: grupo.chave,
      cliente_id: grupo.cliente_id,
      nome: grupo.nome,
      telefone: grupo.telefone,
      telefone_digitos: grupo.telefone_canonico,
      ultima_compra: dataCompraPedido(p),
      ultima_compra_iso: compra.toISOString(),
      // Dias REAIS desde a última compra (não só "faz um mês"): a
      // mensagem pronta usa este número.
      dias_sem_comprar: dias,
      dias: dias,
      // Texto neutro, igual à tela: nada de prometer entrega para
      // quem retira na loja ou mora fora de Muriaé.
      mensagem_sugerida: `${ola} Aqui é da S/A Armazém Pet 🐾 Faz ${dias} dias da sua última compra com a gente. Está precisando de ração ou de alguma coisa para o seu pet? É só chamar por aqui!`,
      pedido_id: p.id,
      itens: (Array.isArray(itens) ? itens : [])
        .filter((i) => i && typeof i === 'object')
        .map((i) => ({
          nome: i.variante_rotulo ? `${i.nome} — ${i.variante_rotulo}` : i.nome,
          quantidade: i.quantidade,
          preco: i.preco,
        })),
      total: p.total,
    };
  });
  const ultimo = paginaItens[paginaItens.length - 1];
  const temMais = restantes.length > pag.porPagina;
  return res.json(envelopePagina('lembretes', lista, total, pag, {
    total_geral: totalGeral,
    tem_mais: temMais,
    proximo_cursor: ultimo && temMais ? codificarCursorAdmin({
      dias: ultimo.situacao.dias,
      ultima_compra: String(dataCompraPedido(ultimo.grupo.ultimaCompra)),
      chave: ultimo.grupo.chave,
    }) : null,
  }));
});

// Registra que o lojista lembrou o cliente — SÓ depois da confirmação
// de envio (etapa 4, igual ao protótipo): abrir o WhatsApp não basta,
// porque a mensagem pode nunca ter sido enviada e o cliente sumiria
// da lista sem ser lembrado. A tela confirma ("já enviei") e manda
// confirmado: true; sem confirmação, nada é registrado. A tela
// reconfere a lista fresca ANTES de abrir o WhatsApp, então o que
// muda DEPOIS do envio (o dia virou e os dias sem comprar mudaram,
// nome/telefone trocou, comprou ou abriu pedido) não pode impedir
// registrar o já enviado da MESMA pessoa: não registrar é o que
// faz lembrar de novo depois. Só não registra quem não dá para
// identificar como a mesma pessoa com compra entregue. Já
// lembrado depois da última compra é duplicado idempotente.
app.post('/api/admin/lembretes', exigirAdmin, (req, res) => {
  const corpo = req.body || {};
  const confirmado = corpo.confirmado === true
    || corpo.confirmacao_envio === true
    || corpo.confirmacao === true
    || corpo.enviado === true;
  if (!confirmado) {
    return erro(res, 400, 'Confirme que a mensagem foi enviada para registrar o lembrete. Abrir o WhatsApp, sozinho, não registra.');
  }
  const telefone = telefoneCanonico(corpo.telefone);
  const nome = textoUmaLinha(corpo.nome);
  if (!telefone && !lerInteiroEstrito(corpo.cliente_id, 1)) {
    return erro(res, 400, 'Telefone inválido.');
  }
  if (comprimentoVisivel(nome) > LIMITES.nomePessoa) {
    return erro(res, 400, `O nome precisa ter no máximo ${LIMITES.nomePessoa} caracteres.`);
  }
  const grupo = grupoLembreteDoRegistro(mapaLembretes(), corpo);
  const situacao = situacaoLembrete(grupo);
  if (situacao.motivo === 'ja_lembrado') {
    return res.json({ ok: true, id: situacao.lembrado.id, duplicado: true });
  }
  if (!grupo || !situacao.compra) {
    return res.status(409).json({
      erro: 'Não registrei o lembrete: não encontrei este cliente com compra entregue na lista atual. A lista foi recarregada — confira antes de enviar de novo.',
      lembrete_nao_elegivel: true,
      motivo: situacao.motivo || 'sem_compra_entregue',
    });
  }
  // Mesma pessoa identificada (conta ou telefone já usado por ela):
  // divergência com o que a tela viu, ou inelegibilidade surgida
  // depois do envio, só marca o registro — não o impede.
  const telefoneVisto = corpo.telefone == null ? null
    : telefoneCanonico(corpo.telefone);
  const divergiu = (telefoneVisto
      && telefoneVisto !== grupo.telefone_canonico)
    || (nome && nome !== textoUmaLinha(grupo.nome))
    || (situacao.elegivel
      && corpo.conferencia !== conferenciaLembrete(grupo, situacao));
  const aposMudanca = divergiu || !situacao.elegivel;
  const telefoneRegistro = grupo.telefone_canonico
    || telefoneVisto || telefone || soDigitos(grupo.telefone);
  // Compra entregue recente DEPOIS do envio: gravar com a hora de
  // agora (depois dessa compra) esconderia o lembrete de daqui a
  // 30 dias. Grava um segundo antes dela: o envio já feito fica
  // registrado, quem comprou não volta antes dos 30 dias e o ciclo
  // futuro continua valendo.
  let criadoEm = null;
  if (situacao.motivo === 'compra_recente') {
    const compra = new Date(
      String(dataCompraPedido(situacao.compra)).replace(' ', 'T'));
    if (!Number.isNaN(compra.getTime())) {
      const antes = new Date(compra.getTime() - 1000);
      const p2 = (n) => String(n).padStart(2, '0');
      criadoEm = `${antes.getFullYear()}-${p2(antes.getMonth() + 1)}-`
        + `${p2(antes.getDate())} ${p2(antes.getHours())}:`
        + `${p2(antes.getMinutes())}:${p2(antes.getSeconds())}`;
    }
  }
  const r = criadoEm
    ? db.prepare(
      `INSERT INTO lembretes_enviados (telefone, nome, cliente_id, criado_em)
       VALUES (?, ?, ?, ?)`)
      .run(telefoneRegistro, textoUmaLinha(grupo.nome) || nome,
        grupo.cliente_id, criadoEm)
    : db.prepare(
      'INSERT INTO lembretes_enviados (telefone, nome, cliente_id) VALUES (?, ?, ?)')
      .run(telefoneRegistro, textoUmaLinha(grupo.nome) || nome,
        grupo.cliente_id);
  res.status(201).json({
    ok: true, id: r.lastInsertRowid,
    ...(aposMudanca ? { registrado_apos_mudanca: true } : {}),
  });
});

// Carrinhos esquecidos (admin): cliente logado que montou carrinho e
// não fechou, do que está há mais tempo sem voltar/mexer para o mais
// recente. Só entra depois de 2 horas sem atividade do cliente
// (regra do dono): quem acabou de montar, voltou ao site ou mexeu
// no carrinho fica fora e a contagem recomeça. Só entra quem tem
// celular válido no cadastro (sem
// telefone não há WhatsApp para lembrar) e carrinho ainda não
// lembrado nesta composição. Nome/preço são resolvidos na hora, do
// banco: promoção que acabou ou produto que saiu do ar aparece como
// está agora — item indisponível (apagado, inativo ou esgotado) fica
// marcado e fora do total, para a mensagem não prometer o que a
// loja não tem.
function prepararCarrinhoEsquecido(linha) {
  let itensSalvos = [];
  try { itensSalvos = JSON.parse(linha.itens); } catch { itensSalvos = []; }
  let totalCentavos = 0;
  // Opção removida e recriada com o mesmo rótulo (id novo) remapeia
  // pelo rótulo guardado, igual ao espelho do cliente: o carrinho
  // esquecido não morre porque o lojista editou as opções. Rótulo
  // que não existe mais: o item não é oferecido nem entra no
  // total, mas continua nomeado como indisponível na lista e numa
  // linha de aviso da mensagem — sumir em silêncio fazia o cliente
  // achar que o carrinho dele era só o resto. Produto inativo
  // continua no espelho,
  // mas aqui entra só como indisponível (estoque 0 abaixo), nunca
  // como disponível para lembrar. Dois itens que remapeiam para a
  // mesma opção somam antes do teto de estoque, para a mensagem
  // não prometer o estoque duas vezes.
  const resolvidosPorChave = new Map();
  for (const item of (Array.isArray(itensSalvos) ? itensSalvos : [])) {
    if (!item || typeof item !== 'object') continue;
    const produto = db.prepare('SELECT * FROM produtos WHERE id = ?')
      .get(item.produto_id);
    let variante = null;
    let opcaoRemovida = false;
    if (produto && (item.variante_id || textoUmaLinha(item.variante_rotulo))) {
      variante = varianteDoCarrinho(
        produto.id, item.variante_id || null, item.variante_rotulo || '');
      // Opção sumida (inclusive removendo TODAS): nunca oferecida
      // pelo preço base sem o rótulo escolhido — fica como
      // indisponível nomeado, fora do total.
      if (!variante) opcaoRemovida = true;
    }
    const chave = opcaoRemovida
      ? `${item.produto_id}|removida:${textoUmaLinha(item.variante_rotulo)}`
      : `${item.produto_id}|${variante ? variante.id : ''}`;
    const existente = resolvidosPorChave.get(chave);
    if (existente) {
      existente.item = {
        ...existente.item,
        quantidade: (Number(existente.item.quantidade) || 0)
          + (Number(item.quantidade) || 0),
      };
    } else {
      resolvidosPorChave.set(chave, { item, produto, variante, opcaoRemovida });
    }
  }
  const itens = [...resolvidosPorChave.values()]
    .map(({ item, produto, variante, opcaoRemovida }) => {
    // Item antigo sem opção escolhida, de produto que ganhou opções:
    // o preço mostrado é o "a partir de" das opções com estoque e a
    // tela avisa que falta escolher — igual ao carrinho do cliente.
    const opcoes = produto && !variante && !opcaoRemovida
      ? variantesDe(produto.id) : [];
    const precisaOpcao = opcoes.length > 0;
    let preco = Number(item.preco) || 0;
    let estoque = 0;
    // "A partir de" só com 2+ preços vigentes distintos em estoque
    // (igual ao cartão/carrinho do cliente): opção única ou preços
    // iguais são valor fechado, mesmo faltando escolher a opção.
    let precosDistintosOpcoes = 0;
    if (produto && produto.ativo === 1 && !opcaoRemovida) {
      if (variante) {
        estoque = estoqueDisponivel(variante.estoque);
        preco = precoVarianteVigente(produto, variante);
      } else if (precisaOpcao) {
        const comEstoque = opcoes.filter(
          (v) => estoqueDisponivel(v.estoque) > 0
            && precoVendavelCentavos(precoVarianteVigente(produto, v)) != null);
        precosDistintosOpcoes = new Set(comEstoque.map(
          (v) => Math.round(precoVarianteVigente(produto, v) * 100))).size;
        if (comEstoque.length) {
          // O preço mostrado é o da opção mais barata ("a partir
          // de"), então a quantidade prometida é o estoque DELA:
          // prometer 10 pelo preço da opção que só tem 1 (porque
          // outra opção, mais cara, tem 10) era promessa falsa.
          preco = Math.min(...comEstoque.map(
            (v) => precoVarianteVigente(produto, v)));
          // Opções empatadas no menor preço somam o estoque: duas
          // de R$ 10 com 5 cada prometem 10 pelo preço mostrado.
          estoque = comEstoque
            .filter((v) => Math.round(precoVarianteVigente(produto, v) * 100)
              === Math.round(preco * 100))
            .reduce((soma, v) => soma + estoqueDisponivel(v.estoque), 0);
        }
      } else {
        estoque = estoqueDisponivel(produto.estoque);
        preco = precoVigente(produto);
      }
    }
    const quantidade = Number(item.quantidade) || 0;
    // Quantidade prometida nunca passa do estoque: carrinho de
    // 10x com estoque 1 mostra, soma e sugere só 1, avisando o
    // corte — a mensagem não pede para separar o que não existe.
    const quantidadeDisponivel = Math.min(quantidade, estoque);
    // Preço legado zero/negativo/fora dos centavos/acima do teto
    // não é oferecido na mensagem: item fica indisponível
    // nomeado, fora do total, igual ao checkout que recusa como
    // preço em revisão.
    const disponivel = quantidadeDisponivel > 0
      && precoVendavelCentavos(preco) != null;
    const subtotalCentavos = disponivel
      ? Math.round(preco * 100) * quantidadeDisponivel : 0;
    totalCentavos += subtotalCentavos;
    return {
      produto_id: item.produto_id,
      variante_id: variante ? variante.id : null,
      nome: produto ? produto.nome : (item.nome || 'Produto'),
      // Rótulo guardado só nomeia o indisponível (opção removida,
      // produto excluído): nunca é prometido pelo preço base.
      variante_rotulo: variante
        ? variante.rotulo : textoUmaLinha(item.variante_rotulo),
      opcao_removida: !!opcaoRemovida,
      quantidade,
      quantidade_disponivel: quantidadeDisponivel,
      estoque,
      limitado_ao_estoque: disponivel && quantidadeDisponivel < quantidade,
      preco,
      subtotal: subtotalCentavos / 100,
      disponivel,
      precisa_opcao: precisaOpcao,
      // Preço "a partir de": vale para a opção mais barata quando
      // outra opção em estoque pode custar mais; a tela/mensagem
      // dizem isso. Preço único não ganha o prefixo.
      preco_a_partir_de: precisaOpcao && disponivel
        && precosDistintosOpcoes > 1,
    };
  });
  const total = totalCentavos / 100;
  const primeiroNome = primeiroNomeWhatsApp(linha.nome);
  const ola = primeiroNome ? `Olá, ${primeiroNome}!` : 'Olá!';
  const temAPartirDe = itens.some((i) => i.disponivel && i.preco_a_partir_de);
  const linhasItens = itens.filter((i) => i.disponivel).map((i) =>
    `• ${i.quantidade_disponivel}x ${textoWhatsAppSeguro(i.nome)}${i.variante_rotulo ? ` — ${textoWhatsAppSeguro(i.variante_rotulo)}` : ''}${i.precisa_opcao ? ` (escolher a opção${i.preco_a_partir_de ? '; preço a partir de' : ''})` : ''}${i.limitado_ao_estoque ? ` (só temos ${i.estoque} em estoque agora — no carrinho estavam ${i.quantidade})` : ''} — ${i.preco_a_partir_de ? 'a partir de ' : ''}${formatarReais(i.subtotal)}`);
  // Indisponível/opção removida não some em silêncio da mensagem:
  // linha nomeando o que ficou fora da lista e do total.
  const indisponiveis = itens.filter(
    (i) => !i.disponivel && i.quantidade > 0);
  const linhaIndisponiveis = indisponiveis.length
    ? `\nObs.: ${indisponiveis.map((i) =>
      `${i.quantidade}x ${textoWhatsAppSeguro(i.nome)}${i.variante_rotulo ? ` — ${textoWhatsAppSeguro(i.variante_rotulo)}` : ''}`).join('; ')}`
      + (indisponiveis.length > 1
        ? ' não estão disponíveis agora e ficaram fora dessa lista e do total.'
        : ' não está disponível agora e ficou fora dessa lista e do total.')
    : '';
  const criado = new Date(String(linha.criado_em || '').replace(' ', 'T'));
  const atualizado = new Date(
    String(linha.atualizado_em || '').replace(' ', 'T'));
  const ultimaAtividade = new Date(String(
    linha.ultima_atividade_em || linha.atualizado_em || '')
    .replace(' ', 'T'));
  return {
    cliente_id: linha.cliente_id,
    nome: linha.nome,
    telefone: linha.telefone,
    telefone_digitos: telefoneCanonico(linha.telefone),
    itens,
    total,
    assinatura: linha.assinatura,
    // Hash do que a mensagem pronta promete hoje (nome, telefone,
    // itens disponíveis com preço e quantidade que o estoque
    // aguenta, total): o registro exige esta conferência de volta.
    conferencia: hashConferencia({
      cliente_id: linha.cliente_id,
      nome: linha.nome,
      telefone: telefoneCanonico(linha.telefone),
      total,
      itens: itens.filter((i) => i.disponivel).map((i) => [
        i.produto_id, i.variante_id, i.nome, i.variante_rotulo,
        i.quantidade_disponivel, i.preco, i.precisa_opcao,
        i.preco_a_partir_de, i.limitado_ao_estoque ? i.estoque : null]),
      // A linha de aviso também é promessa da mensagem: mudou o
      // conjunto de indisponíveis, a conferência muda junto.
      indisponiveis: indisponiveis.map((i) => [
        i.produto_id, i.nome, i.variante_rotulo, i.quantidade,
        !!i.opcao_removida]),
    }),
    criado_em: linha.criado_em,
    criado_em_iso: Number.isNaN(criado.getTime()) ? null : criado.toISOString(),
    atualizado_em: linha.atualizado_em,
    atualizado_em_iso: Number.isNaN(atualizado.getTime())
      ? null : atualizado.toISOString(),
    ultima_atividade_em: linha.ultima_atividade_em || linha.atualizado_em,
    ultima_atividade_em_iso: Number.isNaN(ultimaAtividade.getTime())
      ? null : ultimaAtividade.toISOString(),
    total_a_partir_de: temAPartirDe,
    mensagem_sugerida: `${ola} Aqui é da S/A Armazém Pet 🐾 Vi que você montou um carrinho na nossa loja e não finalizou:\n${linhasItens.join('\n')}${linhaIndisponiveis}\nTotal dos itens: ${temAPartirDe ? 'a partir de ' : ''}${formatarReais(total)} (sem a entrega). Quer que eu separe para você ou prefere finalizar pelo site? É só chamar por aqui!`,
  };
}

// Idem Lembretes: paginado/buscável (30 por vez, cursor na ordem
// de última atividade), contador leve com somente_total=1 para o
// ciclo com a aba fechada e "cliente_id" para reconferir um
// carrinho só antes de abrir o WhatsApp.
app.get('/api/admin/carrinhos-esquecidos', exigirAdmin, (req, res) => {
  const problema = problemaListaAdmin(req, 'carrinhos');
  if (problema) return erro(res, 400, problema);
  const clienteIdBusca = req.query.cliente_id == null ? null
    : lerInteiroEstrito(req.query.cliente_id, 1);
  if (req.query.cliente_id != null && !clienteIdBusca) {
    return erro(res, 400, 'Carrinho inválido. Recarregue a lista e tente de novo.');
  }
  const { cursor, invalido } = cursorListaAdmin(req);
  if (invalido || (cursor && (!ehTexto(cursor.atividade)
      || !Number.isInteger(cursor.cliente_id) || cursor.cliente_id < 1))) {
    return erro(res, 400, 'Página inválida. Recarregue a lista e tente de novo.');
  }
  const pag = lerPaginacao(req, 30) || { pagina: 1, porPagina: 30 };
  limparPromocoesVencidas();
  const linhas = db.prepare(
    `SELECT cc.*, c.nome, c.telefone
       FROM carrinhos_clientes cc
       JOIN clientes c ON c.id = cc.cliente_id
      WHERE cc.lembrado_em IS NULL
        AND COALESCE(cc.ultima_atividade_em, cc.atualizado_em)
            <= datetime('now', 'localtime', ?)
      ORDER BY COALESCE(cc.ultima_atividade_em, cc.atualizado_em) ASC,
               cc.cliente_id ASC`)
    .all(`-${MINUTOS_PARA_CARRINHO_ESQUECIDO} minutes`);
  // Sem celular válido não entra: não há WhatsApp para lembrar.
  // Carrinho só com item indisponível também não entra (nem no
  // contador): total R$ 0, mensagem vazia e Lembrar desabilitado
  // prendiam o carrinho na aba para sempre, sem o que lembrar. Se
  // o item voltar ao estoque, o carrinho reaparece sozinho.
  const elegiveis = linhas
    .filter((linha) => telefoneCanonico(linha.telefone))
    .map(prepararCarrinhoEsquecido)
    .filter((carrinho) => carrinho.itens.some((i) => i.disponivel));
  const totalGeral = elegiveis.length;
  const busca = String(req.query.busca || '').trim();
  let filtrados = busca
    ? elegiveis.filter((carrinho) =>
      casaBuscaNomeTelefone(carrinho.nome, carrinho.telefone, busca))
    : elegiveis;
  if (clienteIdBusca) {
    filtrados = filtrados.filter(
      (carrinho) => Number(carrinho.cliente_id) === clienteIdBusca);
  }
  const total = filtrados.length;
  // somente_total respeita busca/cliente_id, igual aos Lembretes.
  if (req.query.somente_total === '1') {
    return res.json({ total, total_geral: totalGeral });
  }
  const restantes = cursor
    ? filtrados.filter((carrinho) =>
      String(carrinho.ultima_atividade_em) > cursor.atividade
      || (String(carrinho.ultima_atividade_em) === cursor.atividade
        && Number(carrinho.cliente_id) > cursor.cliente_id))
    : filtrados.slice((pag.pagina - 1) * pag.porPagina);
  const lista = restantes.slice(0, pag.porPagina);
  const ultimo = lista[lista.length - 1];
  const temMais = restantes.length > pag.porPagina;
  return res.json(envelopePagina('carrinhos', lista, total, pag, {
    total_geral: totalGeral,
    tem_mais: temMais,
    proximo_cursor: ultimo && temMais ? codificarCursorAdmin({
      atividade: String(ultimo.ultima_atividade_em),
      cliente_id: Number(ultimo.cliente_id),
    }) : null,
  }));
});

// Registra que o lojista lembrou o carrinho — SÓ depois da
// confirmação de envio, igual aos Lembretes: abrir o WhatsApp não
// basta. A tela reconfere a lista fresca ANTES de abrir o
// WhatsApp e manda a assinatura do carrinho que ela viu: mesma
// assinatura é o mesmo carrinho, e mudança DEPOIS do envio
// (preço/estoque/telefone, item esgotou, cliente voltou ao site)
// não impede registrar o já enviado — não registrar é o que faz
// lembrar de novo. Assinatura diferente é outro carrinho, que
// ninguém lembrou: aí recusa e a tela recarrega. Já lembrado
// nesta mesma composição é duplicado idempotente.
app.post('/api/admin/carrinhos-esquecidos/lembrar', exigirAdmin, (req, res) => {
  const corpo = req.body || {};
  const confirmado = corpo.confirmado === true
    || corpo.confirmacao_envio === true
    || corpo.confirmacao === true
    || corpo.enviado === true;
  if (!confirmado) {
    return erro(res, 400, 'Confirme que a mensagem foi enviada para registrar o lembrete do carrinho. Abrir o WhatsApp, sozinho, não registra.');
  }
  const clienteId = lerInteiroEstrito(corpo.cliente_id, 1);
  if (!clienteId || !ehTexto(corpo.assinatura) || !corpo.assinatura) {
    return erro(res, 400, 'Carrinho inválido. Recarregue a lista e tente de novo.');
  }
  const linha = db.prepare(
    `SELECT cc.*, c.nome, c.telefone
       FROM carrinhos_clientes cc
       JOIN clientes c ON c.id = cc.cliente_id
      WHERE cc.cliente_id = ?`).get(clienteId);
  if (!linha) {
    return res.status(409).json({
      erro: 'Não registrei o lembrete: este carrinho não está mais na lista (o cliente comprou ou esvaziou o carrinho). A lista foi recarregada.',
      carrinho_nao_elegivel: true,
      motivo: 'carrinho_sumiu',
    });
  }
  if (linha.lembrado_em && linha.lembrado_assinatura === linha.assinatura) {
    // Carrinho atual já lembrado: registrar de novo (mesma
    // assinatura ou uma anterior já enviada) não duplica nada.
    return res.json({ ok: true, duplicado: true });
  }
  if (corpo.assinatura !== linha.assinatura) {
    return res.status(409).json({
      erro: 'Não registrei o lembrete: o cliente mudou o carrinho depois do envio, então este carrinho novo ainda não foi lembrado. Confira o carrinho novo na lista recarregada antes de lembrar.',
      carrinho_nao_elegivel: true,
      motivo: 'carrinho_mudou',
    });
  }
  // Mesmo carrinho: o que mudou depois do envio só marca o
  // registro, não o impede.
  const preparadoAtual = prepararCarrinhoEsquecido(linha);
  const telefoneVisto = corpo.telefone == null ? null
    : telefoneCanonico(corpo.telefone);
  const aindaRecente = db.prepare(
    `SELECT 1 AS recente FROM carrinhos_clientes
      WHERE cliente_id = ?
        AND COALESCE(ultima_atividade_em, atualizado_em)
            > datetime('now', 'localtime', ?)`).get(
    clienteId, `-${MINUTOS_PARA_CARRINHO_ESQUECIDO} minutes`);
  const aposMudanca = !telefoneCanonico(linha.telefone)
    || !preparadoAtual.itens.some((i) => i.disponivel)
    || corpo.conferencia !== preparadoAtual.conferencia
    || (telefoneVisto
      && telefoneVisto !== preparadoAtual.telefone_digitos)
    || !!aindaRecente;
  db.prepare(
    `UPDATE carrinhos_clientes
        SET lembrado_em = datetime('now', 'localtime'),
            lembrado_assinatura = assinatura
      WHERE cliente_id = ?`).run(clienteId);
  return res.json({
    ok: true,
    ...(aposMudanca ? { registrado_apos_mudanca: true } : {}),
  });
});

// Clientes cadastrados (admin): lista para o lojista achar uma
// pessoa pelo nome, telefone, e-mail ou cidade e abrir o histórico dela
// (ex.: qual ração ela costuma levar). Só lojista logado — cliente
// e convidado recebem 401 do exigirAdmin, igual às outras abas.
// Senha/hash NUNCA entram na resposta: as consultas abaixo nomeiam
// coluna por coluna, sem SELECT * na tabela de clientes.
// "total_gasto" soma só pedido não cancelado (cancelado não foi
// gasto); "total_pedidos" conta todos os pedidos da conta,
// inclusive cancelados, para o histórico bater com o detalhe.
function resumoPedidosCliente(clienteId) {
  const linha = db.prepare(
    `SELECT COUNT(*) AS total_pedidos,
            COALESCE(SUM(CASE WHEN status <> 'cancelado'
                              THEN total ELSE 0 END), 0) AS total_gasto,
            MAX(criado_em) AS ultimo_pedido_em
       FROM pedidos WHERE cliente_id = ?`).get(clienteId);
  return {
    total_pedidos: Number(linha.total_pedidos) || 0,
    total_gasto: Math.round((Number(linha.total_gasto) || 0) * 100) / 100,
    ultimo_pedido_em: linha.ultimo_pedido_em || null,
  };
}

app.get('/api/admin/clientes', exigirAdmin, (req, res) => {
  const busca = req.query.busca == null ? '' : req.query.busca;
  if (!ehTexto(busca) || busca.length > 200) {
    return erro(res, 400, 'Busca de clientes inválida. Encurte o termo e tente de novo.');
  }
  const problema = problemaPaginacao(req);
  if (problema) return erro(res, 400, problema);
  if (req.query.somente_total != null
      && req.query.somente_total !== '1') {
    return erro(res, 400, 'Pedido inválido. Recarregue a lista e tente de novo.');
  }
  // Contador da aba: COUNT direto, sem montar lista nenhuma (antes
  // ele pedia uma página de 1 e o servidor juntava clientes x
  // pedidos inteiros para responder — ~0,2s a cada ciclo).
  if (req.query.somente_total === '1' && !String(busca).trim()
      && req.query.depois_de == null) {
    const total = db.prepare('SELECT COUNT(*) AS n FROM clientes').get().n;
    return res.json({ total, total_geral: total });
  }
  // Sem ?pagina vem a primeira página (30): a lista inteira nunca é
  // a resposta padrão, igual aos produtos/pedidos do painel.
  const pag = lerPaginacao(req, 30) || { pagina: 1, porPagina: 30 };
  // Só colunas leves de todos os cadastros (busca/ordem alfabética
  // pt-BR continuam em memória, iguais a antes); o resumo de
  // pedidos (contagem/gasto/último) é buscado depois, só para a
  // página mostrada — não para a base inteira a cada abertura.
  const linhas = db.prepare(
    `SELECT id, nome, telefone, email, cidade, criado_em
       FROM clientes`).all();
  const totalGeral = linhas.length;
  // Busca palavra a palavra, em qualquer ordem, igual à de pedidos:
  // "Silva Maria" e "maria teste" acham "Maria Silva Teste" (antes
  // era a frase inteira e os dois davam zero). Vale para nome,
  // e-mail e CIDADE (a tela anuncia a cidade na busca), sem
  // depender de acento/caixa, por começo de palavra. Telefone casa
  // pelos dígitos, então "(32) 99138", "3299138", "99138-2020" e
  // "maria 99138" acham o mesmo cadastro.
  // Idem Pedidos: "+55" explícito sai antes da regra do telefone
  // ("+55 32 2033" acha igual a "32 2033"); sem "+", 55 pode ser DDD.
  const buscaSemPais = String(busca)
    .replace(/(^|\s)\+\s*55(?=[\s(]|$)/g, '$1')
    .replace(/\s+/g, ' ').trim();
  const termo = normalizarBusca(buscaSemPais).trim().replace(/\s+/g, ' ');
  const palavras = semUfDaBusca(palavrasDaBusca(buscaSemPais));
  const palavrasTexto = palavras.filter((palavra) => /[a-z]/.test(palavra));
  // Telefone com hífen ("99138-2020") vira sequência numérica de
  // um token só na tokenização da vitrine; aqui as partes voltam a
  // ser os dígitos do telefone procurado.
  const numerosBusca = palavras.flatMap((palavra) => {
    if (/^\d+$/.test(palavra)) return [palavra];
    if (/^\d+(?:-\d+)+$/.test(palavra)) return palavra.split('-');
    return [];
  });
  const digitosNumericos = numerosBusca.join('');
  const filtrados = (String(busca).trim()
    ? linhas.filter((c) => {
      const texto = normalizarBusca(`${c.nome} ${c.email} ${c.cidade || ''}`);
      // Só ligação/símbolo ("para", "!!!", só "+55") não é busca:
      // ninguém, em vez da lista inteira disfarçada de resultado
      // (frase vazia casaria com todo mundo no includes abaixo).
      if (!palavras.length) return false;
      if (termo && texto.includes(termo)) return true;
      const tokens = tokensBuscaIndexados(
        `${c.nome} ${c.email} ${c.cidade || ''}`);
      if (!palavrasTexto.every((palavra) =>
        correspondePalavraBusca(tokens, palavra, palavras.length))) {
        return false;
      }
      if (!digitosNumericos) return palavrasTexto.length > 0;
      // Número junto de palavra é telefone (ou número no e-mail):
      // precisa casar também, não basta o nome.
      const digitosTelefone = String(c.telefone || '').replace(/\D/g, '');
      const semPaisTelefone = digitosTelefone.startsWith('55')
        ? digitosTelefone.slice(2) : digitosTelefone;
      // DDD + pedaço do número ("32 2020", "+55 32 2020", "322020"),
      // igual a Pedidos: DDD casa o começo e o pedaço casa em
      // qualquer parte — os dígitos juntos não são contíguos no
      // telefone guardado.
      const dddEPedaco = digitosNumericos.length >= 6
        && digitosNumericos.length <= 8
        && semPaisTelefone.startsWith(digitosNumericos.slice(0, 2))
        && semPaisTelefone.includes(digitosNumericos.slice(2));
      return (digitosNumericos.length >= 3
          && (digitosTelefone.includes(digitosNumericos) || dddEPedaco))
        || numerosBusca.every((numero) =>
          correspondePalavraBusca(tokens, numero, palavras.length));
    })
    : linhas);
  // Um Collator só para ordenar e para o cursor: localeCompare com
  // opções a cada comparação remontava o comparador milhares de
  // vezes por abertura da aba. Mesma ordem pt-BR de antes.
  const comparadorNomeCliente = new Intl.Collator('pt-BR',
    { sensitivity: 'base' });
  const compararCliente = (a, b) => comparadorNomeCliente
    .compare(String(a.nome), String(b.nome)) || a.id - b.id;
  filtrados.sort(compararCliente);
  const total = filtrados.length;
  // Cursor do "Mostrar mais" (nome+id do último cliente já
  // mostrado, na mesma ordem alfabética da lista): cadastro novo
  // entre páginas não repete nem esconde ninguém, igual ao cursor
  // de pedidos. Sem cursor vale a página por deslocamento, como
  // antes (o contador da aba usa somente_total=1).
  // Limite aceito (tarde 25/12): cliente que TROCA DE NOME entre
  // uma página e outra pode pular/repetir nesta lista até o ciclo
  // de ~1 min da aba recarregar — nome é a ordem da lista, não há
  // cursor estável sem congelar a lista inteira no servidor.
  let cursor = null;
  if (req.query.depois_de != null) {
    try {
      const bruto = JSON.parse(Buffer.from(
        String(req.query.depois_de), 'base64url').toString('utf8'));
      if (!bruto || !ehTexto(bruto.nome)
          || !Number.isInteger(bruto.id) || bruto.id < 1) throw new Error('cursor');
      cursor = bruto;
    } catch {
      return erro(res, 400, 'Página inválida. Recarregue a lista e tente de novo.');
    }
  }
  // somente_total com busca devolve só o total do filtro (antes
  // caía no envelope da lista inteira); sem busca o atalho do
  // COUNT direto acima continua valendo.
  if (req.query.somente_total === '1') {
    return res.json({ total, total_geral: totalGeral });
  }
  const restantes = cursor
    ? filtrados.filter((c) => compararCliente(c, cursor) > 0)
    : filtrados.slice((pag.pagina - 1) * pag.porPagina);
  const paginaLeve = restantes.slice(0, pag.porPagina);
  const resumos = new Map((paginaLeve.length
    ? db.prepare(
      `SELECT cliente_id, COUNT(*) AS total_pedidos,
              COALESCE(SUM(CASE WHEN status <> 'cancelado'
                                THEN total ELSE 0 END), 0) AS total_gasto,
              MAX(criado_em) AS ultimo_pedido_em
         FROM pedidos
        WHERE cliente_id IN (${paginaLeve.map(() => '?').join(',')})
        GROUP BY cliente_id`).all(...paginaLeve.map((c) => c.id))
    : []).map((r) => [r.cliente_id, r]));
  const clientes = paginaLeve.map((c) => {
    const resumo = resumos.get(c.id);
    return {
      ...c,
      total_pedidos: resumo ? Number(resumo.total_pedidos) || 0 : 0,
      total_gasto: resumo
        ? Math.round((Number(resumo.total_gasto) || 0) * 100) / 100 : 0,
      ultimo_pedido_em: resumo ? resumo.ultimo_pedido_em : null,
    };
  });
  const ultimo = clientes[clientes.length - 1];
  return res.json(envelopePagina('clientes', clientes, total, pag, {
    total_geral: totalGeral,
    tem_mais: restantes.length > pag.porPagina,
    proximo_cursor: ultimo && restantes.length > pag.porPagina
      ? Buffer.from(JSON.stringify({ nome: ultimo.nome, id: ultimo.id }))
        .toString('base64url')
      : null,
  }));
});

// Detalhe de um cliente: cadastro completo (sem senha) e os
// pedidos feitos COM ESTA CONTA (logado), do mais recente para o
// mais antigo, com itens e variantes — é onde o lojista confere o
// que a pessoa costuma levar. Pedido de convidado não entra: sem
// conta não dá para afirmar que é a mesma pessoa só pelo telefone.
// Os pedidos vêm paginados (50 por vez) para cliente antigo com
// centenas de pedidos não travar a aba.
app.get('/api/admin/clientes/:id', exigirAdmin, (req, res) => {
  const clienteId = lerInteiroEstrito(req.params.id, 1);
  if (!clienteId) return erro(res, 404, 'Cliente não encontrado.');
  for (const campo of ['pagina_pedidos', 'por_pagina_pedidos',
    'pedidos_antes_de']) {
    const valor = req.query[campo];
    if (valor != null && (!ehTexto(valor) || !/^\d+$/.test(valor)
        || Number(valor) < 1)) {
      return erro(res, 400, 'Página inválida. Recarregue a lista e tente de novo.');
    }
  }
  const paginaPedidos = Math.max(1,
    Math.floor(Number(req.query.pagina_pedidos)) || 1);
  const porPaginaPedidos = Math.min(100, Math.max(1,
    Math.floor(Number(req.query.por_pagina_pedidos)) || 50));
  const cliente = db.prepare(
    `SELECT id, nome, telefone, email, endereco, numero, complemento,
            ponto_referencia, bairro, cidade, cep, criado_em
       FROM clientes WHERE id = ?`).get(clienteId);
  if (!cliente) return erro(res, 404, 'Cliente não encontrado.');
  const pedidosTotal = db.prepare(
    'SELECT COUNT(*) AS n FROM pedidos WHERE cliente_id = ?')
    .get(clienteId).n;
  // Cursor do "Mostrar mais pedidos" (id do último pedido já
  // mostrado; a ordem é id DESC, do mais novo para o mais
  // antigo): pedido novo entre páginas não repete nem esconde
  // nenhum. Sem cursor vale pagina_pedidos, como antes. Uma
  // linha a mais diz se tem mais, sem depender do total.
  const antesDe = req.query.pedidos_antes_de != null
    ? Number(req.query.pedidos_antes_de) : null;
  const linhasPedidos = db.prepare(
    `SELECT id, cliente_id, cliente_nome, telefone, tipo_entrega,
            endereco, numero, complemento, ponto_referencia, bairro,
            cidade, cep, observacoes, pagamento, troco_para, subtotal,
            taxa_entrega, total, status, itens, entregue_em,
            previsao_recebimento, criado_em
       FROM pedidos WHERE cliente_id = ?
         AND (? IS NULL OR id < ?)
      ORDER BY id DESC LIMIT ? OFFSET ?`)
    .all(clienteId, antesDe, antesDe, porPaginaPedidos + 1,
      antesDe != null ? 0 : (paginaPedidos - 1) * porPaginaPedidos);
  const pedidosTemMais = linhasPedidos.length > porPaginaPedidos;
  const pedidos = linhasPedidos.slice(0, porPaginaPedidos)
    .map((p) => prepararPedido(p));
  return res.json({
    cliente: { ...cliente, ...resumoPedidosCliente(clienteId) },
    pedidos,
    pedidos_total: pedidosTotal,
    pedidos_pagina: paginaPedidos,
    pedidos_por_pagina: porPaginaPedidos,
    pedidos_tem_mais: pedidosTemMais,
    pedidos_proximo_cursor: pedidosTemMais && pedidos.length
      ? pedidos[pedidos.length - 1].id : null,
  });
});

// Configurações da loja: lojista comum pode VER (é o que aparece
// para o cliente), mas mudar taxa, frete grátis, pagamentos, o
// WhatsApp que recebe os pedidos, o endereço/horário mostrados na
// retirada, os horários por dia da semana, as datas fechadas/
// horários especiais (aba Feriados) ou a pausa temporária de
// atendimento (aba Pausas) é só do administrador total.
app.get('/api/admin/config', exigirAdmin, (_req, res) => {
  res.json(configPublica());
});

app.put('/api/admin/config', exigirAdminTotal, async (req, res) => {
  const { taxa_entrega, frete_gratis_acima, formas_pagamento, whatsapp,
    endereco_loja, horario_loja, horarios, datas_fechadas,
    horarios_especiais } = req.body;
  const temPausa = Object.prototype.hasOwnProperty.call(req.body, 'pausa');
  const temPausas = Object.prototype.hasOwnProperty.call(req.body, 'pausas')
    || Object.prototype.hasOwnProperty.call(req.body, 'storePauses');
  const atual = getAllConfig();
  // Valida TUDO antes de gravar qualquer campo: configuração pela
  // metade (taxa nova salva e WhatsApp recusado) não acontece mais.
  const novos = {};
  if (taxa_entrega != null) {
    const v = dinheiro(taxa_entrega, LIMITES.taxaEntrega);
    if (v == null) return erro(res, 400, `Taxa de entrega inválida. Use um valor de R$ 0,00 a R$ ${LIMITES.taxaEntrega.toLocaleString('pt-BR')}, com vírgula.`);
    novos.taxa_entrega = v;
  }
  if (frete_gratis_acima != null) {
    const v = dinheiro(frete_gratis_acima, LIMITES.freteGratis);
    if (v == null) return erro(res, 400, 'Valor do frete grátis inválido. Confira o valor, com vírgula.');
    if (!(v > 0)) {
      return erro(res, 400, 'Frete grátis a partir de R$ 0,00 deixaria TODA entrega grátis. Informe um valor maior que zero (ex.: 100,00) — para entrega sempre grátis, deixe a taxa de entrega em R$ 0,00.');
    }
    novos.frete_gratis_acima = v;
  }
  // Pagamentos: três interruptores fixos (Pix, Dinheiro, Cartão).
  // Aceita o objeto de interruptores ({ pix: true, dinheiro: false,
  // cartao: true }, em `pagamentos` ou `formas_pagamento`) e, por
  // compatibilidade, a lista de nomes — mas só os três, sem texto
  // livre: nome fora dos três é recusado, e pelo menos um precisa
  // ficar ligado.
  const pagamentosBrutos = req.body.pagamentos ?? formas_pagamento;
  if (pagamentosBrutos != null) {
    let ligadas = null;
    if (pagamentosBrutos && typeof pagamentosBrutos === 'object'
        && !Array.isArray(pagamentosBrutos)) {
      const chaves = { pix: 'Pix', dinheiro: 'Dinheiro', cartao: 'Cartão' };
      // Os TRÊS interruptores são explícitos: objeto parcial
      // ({ pix: true }) desligava Dinheiro e Cartão em silêncio.
      const chavesEnviadas = Object.keys(pagamentosBrutos)
        .map((c) => normalizarBusca(c).trim());
      if (chavesEnviadas.length !== 3
          || !['pix', 'dinheiro', 'cartao'].every((c) => chavesEnviadas.includes(c))) {
        return erro(res, 400, 'Informe os três interruptores de pagamento (Pix, Dinheiro e Cartão), cada um ligado ou desligado — configuração parcial não desliga forma de pagamento em silêncio.');
      }
      ligadas = [];
      for (const [chave, valor] of Object.entries(pagamentosBrutos)) {
        const nomeFixo = chaves[normalizarBusca(chave).trim()];
        if (!nomeFixo) {
          return erro(res, 400, 'Forma de pagamento inválida. As formas da loja são Pix, Dinheiro e Cartão.');
        }
        if (typeof valor !== 'boolean') {
          return erro(res, 400, 'Cada forma de pagamento precisa estar ligada ou desligada (sim ou não).');
        }
        if (valor) ligadas.push(nomeFixo);
      }
    } else {
      const bruta = Array.isArray(pagamentosBrutos)
        ? pagamentosBrutos
        : (ehTexto(pagamentosBrutos) ? pagamentosBrutos.split(',') : null);
      if (!bruta || bruta.some((f) => !ehTexto(f))) {
        return erro(res, 400, 'Informe as formas de pagamento aceitas: Pix, Dinheiro e/ou Cartão.');
      }
      ligadas = [];
      for (const formaBruta of bruta) {
        if (!textoUmaLinha(formaBruta)) continue;
        if (textoUmaLinha(formaBruta).length > LIMITES.formaPagamento) {
          return erro(res, 400, `Cada forma de pagamento precisa ter no máximo ${LIMITES.formaPagamento} caracteres.`);
        }
        const canonica = formaPagamentoCanonica(formaBruta);
        if (!canonica) {
          return erro(res, 400, `"${textoUmaLinha(formaBruta)}" não é uma forma de pagamento da loja. As formas são Pix, Dinheiro e Cartão — ligue ou desligue cada uma.`);
        }
        if (!ligadas.includes(canonica)) ligadas.push(canonica);
      }
    }
    if (!ligadas || ligadas.length === 0) {
      return erro(res, 400, 'Deixe pelo menos uma forma de pagamento ligada (Pix, Dinheiro ou Cartão).');
    }
    novos.formas_pagamento = JSON.stringify(
      FORMAS_PAGAMENTO_FIXAS.filter((f) => ligadas.includes(f)));
  }
  if (whatsapp != null) {
    if (!ehTexto(whatsapp)) {
      return erro(res, 400, 'Informe um celular válido para o WhatsApp da loja, com DDD e 9 dígitos (ex.: (32) 98853-2033). Telefone fixo não recebe WhatsApp.');
    }
    const canonico = telefoneCanonico(whatsapp);
    if (!canonico) return erro(res, 400, 'Informe um celular válido para o WhatsApp da loja, com DDD e 9 dígitos (ex.: (32) 98853-2033). Telefone fixo não recebe WhatsApp.');
    // Número fora do Brasil só com confirmação explícita: um erro de
    // digitação no país mandaria todos os pedidos para número errado.
    if (!canonico.replace(/\D/g, '').startsWith('55')
        && req.body.confirmar_whatsapp_estrangeiro !== true) {
      return erro(res, 400, 'O WhatsApp da loja informado não é brasileiro. Confira o país do número; para usar número de outro país, confirme na tela.');
    }
    // Guardado na forma canônica (estrangeiro com "+", para a tela
    // não confundir com brasileiro antigo); o link wa.me usa só os
    // dígitos de whatsapp_digitos, nunca o sinal.
    novos.whatsapp = canonico;
  }
  // Horários de entrega e retirada estruturados (seg–sex, sábado;
  // domingo fechado): é deles que saem os textos que o cliente lê e
  // a previsão do checkout. Salvar os horários limpa o texto livre
  // antigo da retirada, para não ficar texto velho mandando.
  if (horarios != null) {
    const validacao = validarHorarios(horarios);
    if (validacao.erro) return erro(res, 400, validacao.erro);
    novos.horarios_funcionamento = JSON.stringify(validacao.horarios);
    novos.horario_loja = '';
  }
  // Datas fechadas (feriados/recessos além dos domingos): lista de
  // datas que a previsão pula. Só o administrador total (a rota já
  // é dele); lista vazia vale — a loja abre em todo feriado.
  if (datas_fechadas != null) {
    const validacaoDatas = validarDatasFechadas(datas_fechadas);
    if (validacaoDatas.erro) return erro(res, 400, validacaoDatas.erro);
    novos.datas_fechadas = JSON.stringify(validacaoDatas.datas_fechadas);
  }
  // Horários especiais por data (ex.: 31/12 até as 14h nos dois
  // tipos): naquela data o período especial manda na previsão e no
  // texto do cliente. Só o administrador total (a rota já é dele);
  // lista vazia vale — sem horário especial nenhum. Salvar também
  // limpa o texto livre antigo da retirada, igual aos horários,
  // para o texto velho não esconder o especial anunciado.
  if (horarios_especiais != null) {
    const validacaoEspeciais = validarHorariosEspeciais(horarios_especiais);
    if (validacaoEspeciais.erro) return erro(res, 400, validacaoEspeciais.erro);
    novos.horarios_especiais = JSON.stringify(validacaoEspeciais.horarios_especiais);
    novos.horario_loja = '';
  }
  // Pausas de atendimento (aba Pausas, modelo do protótipo): a tela
  // manda a LISTA inteira em `pausas` (ou `storePauses`), até 50
  // pausas agendadas { startsAt, endsAt, fulfillment, reason } com
  // fuso explícito. Criar/editar pede confirmar_pausa; só remover
  // pede confirmar_cancelar_pausa (confirmar_pausa também cobre).
  // O campo antigo `pausa` (uma imediata ou null) continua aceito e
  // substitui a lista por essa uma — nunca os dois jeitos juntos.
  if (temPausa && temPausas) {
    return erro(res, 400, 'Informe as pausas de um jeito só: a lista de pausas agendadas ou a pausa imediata antiga.');
  }
  const chavePausaCanonica = (lista) => normalizarPausas(lista)
    .map((x) => `${x.startsAt}|${x.endsAt}|${x.fulfillment}|${x.reason}`);
  if (temPausas) {
    const listaBruta = req.body.pausas ?? req.body.storePauses;
    if (!Array.isArray(listaBruta)) {
      return erro(res, 400, 'Pausas em formato inválido. Recarregue a página e tente de novo.');
    }
    // Pausa que estava gravada e venceu com a tela aberta sai da
    // lista sem travar o salvamento; pausa vencida NOVA é recusada
    // pela validação, nomeando o período.
    const chavesAtuais = new Set(chavePausaCanonica(atual.pausas));
    const lista = listaBruta.filter((item) => {
      if (!item || typeof item !== 'object') return true;
      const fim = new Date(item.endsAt ?? item.fim ?? item.ate);
      if (Number.isNaN(fim.getTime()) || fim > new Date()) return true;
      const canonica = normalizarPausas([item],
        new Date(fim.getTime() - 60000));
      return !(canonica.length
        && chavesAtuais.has(chavePausaCanonica(canonica)[0]));
    });
    const validacao = validarPausas(lista);
    if (validacao.erro) return erro(res, 400, validacao.erro);
    const novasChaves = new Set(chavePausaCanonica(validacao.pausas));
    const adicionou = [...novasChaves].some((c) => !chavesAtuais.has(c));
    const removeu = [...chavesAtuais].some((c) => !novasChaves.has(c));
    if (adicionou && req.body.confirmar_pausa !== true) {
      return erro(res, 400, 'Confirme na tela a pausa do atendimento antes de pausar.');
    }
    if (removeu && !adicionou
        && req.body.confirmar_cancelar_pausa !== true
        && req.body.confirmar_pausa !== true) {
      return erro(res, 400, 'Confirme na tela o cancelamento da pausa antes de voltar ao atendimento normal.');
    }
    novos.pausas_atendimento = JSON.stringify(validacao.pausas);
    novos.pausa_atendimento = 'null';
  }
  if (temPausa) {
    const validacaoPausa = validarPausa(req.body.pausa);
    if (validacaoPausa.erro) return erro(res, 400, validacaoPausa.erro);
    if (validacaoPausa.pausa && req.body.confirmar_pausa !== true) {
      return erro(res, 400, 'Confirme na tela a pausa temporária do atendimento antes de pausar.');
    }
    if (!validacaoPausa.pausa && req.body.confirmar_cancelar_pausa !== true) {
      return erro(res, 400, 'Confirme na tela o cancelamento da pausa antes de voltar ao atendimento normal.');
    }
    novos.pausas_atendimento = JSON.stringify(validacaoPausa.pausas);
    novos.pausa_atendimento = 'null';
  }
  // Endereço da loja: texto livre de uma linha, opcional — vazio
  // limpa e a tela volta ao aviso genérico de Muriaé/MG. O texto
  // livre antigo de horário continua aceito pela API (compatibilidade),
  // mas a tela usa os horários estruturados acima.
  for (const [campo, valor, limite, rotulo] of [
    ['endereco_loja', endereco_loja, LIMITES.enderecoLoja, 'O endereço da loja'],
    ...(horarios == null && horarios_especiais == null
      ? [['horario_loja', horario_loja, LIMITES.horarioLoja, 'O horário de funcionamento']]
      : []),
  ]) {
    if (valor == null) continue;
    if (!ehTexto(valor)) {
      return erro(res, 400, `${rotulo} precisa ser um texto (pode ficar vazio para não mostrar).`);
    }
    const limpo = textoUmaLinha(valor);
    if (comprimentoVisivel(limpo) > limite) {
      return erro(res, 400, `${rotulo} precisa ter no máximo ${limite} caracteres.`);
    }
    // Endereço da loja vai para o cliente na retirada: "null"/
    // "undefined" (valor vazio disfarçado) e texto só de símbolos
    // ("!!!") não são endereço — exige letra ou número de verdade.
    // Vazio continua valendo (limpa e volta ao aviso genérico).
    if (campo === 'endereco_loja' && limpo
        && (/^(null|undefined)$/i.test(limpo)
          || !/[\p{L}\p{N}]/u.test(limpo))) {
      return erro(res, 400, 'Informe o endereço da loja de verdade (ex.: Avenida Constantino Pinto 265, Centro, Muriaé/MG) — ou deixe vazio para não mostrar endereço.');
    }
    novos[campo] = limpo;
  }
  // PUT vazio ou só com campos desconhecidos/flags não é sucesso:
  // nada válido para salvar é erro claro, nunca 200 fingindo salvou.
  if (Object.keys(novos).length === 0) {
    return erro(res, 400, 'Nada para salvar: informe taxa de entrega, frete grátis, formas de pagamento, WhatsApp, endereço, horários, datas fechadas, horários especiais e/ou as pausas de atendimento da loja.');
  }
  // Tela velha não desfaz alteração de outro aparelho: a tela manda
  // em `esperado` os valores que leu ao abrir; se o banco já mudou,
  // recusa (409) e a tela avisa e recarrega, sem sobrescrever.
  const esperado = req.body.esperado;
  if (esperado != null) {
    if (typeof esperado !== 'object' || Array.isArray(esperado)) {
      return erro(res, 400, 'Configurações em formato inválido. Recarregue a página e tente de novo.');
    }
    const centavos = (v) => Math.round(Number(v) * 100);
    const digitos = (v) => String(v || '').replace(/\D/g, '');
    let divergiu = false;
    if (esperado.taxa_entrega != null) {
      const v = dinheiro(esperado.taxa_entrega, LIMITES.taxaEntrega);
      if (v == null) return erro(res, 400, 'Configurações em formato inválido. Recarregue a página e tente de novo.');
      divergiu = divergiu || centavos(v) !== centavos(atual.taxa_entrega);
    }
    if (esperado.frete_gratis_acima != null) {
      const v = dinheiro(esperado.frete_gratis_acima, LIMITES.freteGratis);
      if (v == null) return erro(res, 400, 'Configurações em formato inválido. Recarregue a página e tente de novo.');
      divergiu = divergiu || centavos(v) !== centavos(atual.frete_gratis_acima);
    }
    const pagamentosEsperados = esperado.pagamentos ?? esperado.formas_pagamento;
    if (pagamentosEsperados != null) {
      let ligadasEsperadas = null;
      if (pagamentosEsperados && typeof pagamentosEsperados === 'object'
          && !Array.isArray(pagamentosEsperados)) {
        ligadasEsperadas = FORMAS_PAGAMENTO_FIXAS.filter((nome) => {
          const chave = normalizarBusca(nome).trim();
          return pagamentosEsperados[chave] === true;
        });
      } else if (Array.isArray(pagamentosEsperados)) {
        ligadasEsperadas = FORMAS_PAGAMENTO_FIXAS
          .filter((nome) => pagamentosEsperados.some(
            (f) => formaPagamentoCanonica(f) === nome));
      }
      if (!ligadasEsperadas) {
        return erro(res, 400, 'Configurações em formato inválido. Recarregue a página e tente de novo.');
      }
      divergiu = divergiu
        || JSON.stringify(ligadasEsperadas) !== JSON.stringify(atual.formas_pagamento);
    }
    if (esperado.whatsapp != null) {
      divergiu = divergiu || digitos(esperado.whatsapp) !== digitos(atual.whatsapp);
    }
    for (const campo of ['endereco_loja', 'horario_loja']) {
      if (esperado[campo] != null) {
        if (!ehTexto(esperado[campo])) {
          return erro(res, 400, 'Configurações em formato inválido. Recarregue a página e tente de novo.');
        }
        // horario_loja no esperado é o texto DERIVADO da retirada que
        // a tela leu; o gravado pode ser o texto livre antigo vazio.
        const atualCampo = campo === 'horario_loja'
          ? atual.horario_retirada : atual[campo];
        divergiu = divergiu
          || textoUmaLinha(esperado[campo]) !== textoUmaLinha(atualCampo);
      }
    }
    if (esperado.datas_fechadas != null) {
      const validacaoDatasEsperado = validarDatasFechadas(esperado.datas_fechadas);
      if (validacaoDatasEsperado.erro) {
        return erro(res, 400, 'Configurações em formato inválido. Recarregue a página e tente de novo.');
      }
      divergiu = divergiu
        || JSON.stringify(validacaoDatasEsperado.datas_fechadas)
          !== JSON.stringify(normalizarDatasFechadas(atual.datas_fechadas));
    }
    if (esperado.horarios != null) {
      const validacaoEsperado = validarHorarios(esperado.horarios);
      if (validacaoEsperado.erro) {
        return erro(res, 400, 'Configurações em formato inválido. Recarregue a página e tente de novo.');
      }
      divergiu = divergiu
        || JSON.stringify(validacaoEsperado.horarios)
          !== JSON.stringify(normalizarHorarios(atual.horarios));
    }
    if (esperado.horarios_especiais != null) {
      const validacaoEspeciaisEsperado = validarHorariosEspeciais(
        esperado.horarios_especiais);
      if (validacaoEspeciaisEsperado.erro) {
        return erro(res, 400, 'Configurações em formato inválido. Recarregue a página e tente de novo.');
      }
      divergiu = divergiu
        || JSON.stringify(validacaoEspeciaisEsperado.horarios_especiais)
          !== JSON.stringify(normalizarHorariosEspeciais(atual.horarios_especiais));
    }
    if ((temPausa || temPausas)
        && (Object.prototype.hasOwnProperty.call(esperado, 'pausas')
          || Object.prototype.hasOwnProperty.call(esperado, 'storePauses'))) {
      // Lista esperada x lista atual (vencida some dos dois lados):
      // outro aparelho agendou/cancelou pausa depois que esta tela
      // abriu — não sobrescreve em silêncio.
      const esperadas = esperado.pausas ?? esperado.storePauses;
      if (!Array.isArray(esperadas)) {
        return erro(res, 400, 'Configurações em formato inválido. Recarregue a página e tente de novo.');
      }
      const chaveLista = (lista) => normalizarPausas(lista)
        .map((x) => `${x.startsAt}|${x.endsAt}|${x.fulfillment}|${x.reason}`)
        .sort().join(';');
      divergiu = divergiu || chaveLista(esperadas) !== chaveLista(atual.pausas);
    }
    if (temPausa && Object.prototype.hasOwnProperty.call(esperado, 'pausa')) {
      // Pausa vigente esperada x atual (formato antigo).
      const esperadaPausa = normalizarPausa(esperado.pausa);
      const atualPausa = normalizarPausa(atual.pausas);
      const chavePausa = (x) => (x ? `${x.escopo}|${x.ate}` : '');
      divergiu = divergiu || chavePausa(esperadaPausa) !== chavePausa(atualPausa);
    }
    // Resposta perdida do salvamento anterior (configurações ou
    // criar/cancelar pausa): o `esperado` ficou velho porque o
    // salvamento JÁ entrou, e o que esta tela manda de novo é
    // exatamente o que está gravado — é sucesso, não 409 que
    // descarta o rascunho. Só diverge de verdade quem mandaria
    // algum valor diferente do atual.
    const chaveListaPausas = (lista) => normalizarPausas(lista)
      .map((x) => `${x.startsAt}|${x.endsAt}|${x.fulfillment}|${x.reason}`)
      .sort().join(';');
    const jaSalvoIgual = Object.entries(novos).every(([chave, valor]) => {
      switch (chave) {
        case 'taxa_entrega':
          return centavos(valor) === centavos(atual.taxa_entrega);
        case 'frete_gratis_acima':
          return centavos(valor) === centavos(atual.frete_gratis_acima);
        case 'formas_pagamento':
          return valor === JSON.stringify(atual.formas_pagamento);
        case 'whatsapp':
          return digitos(valor) === digitos(atual.whatsapp);
        case 'endereco_loja':
          return textoUmaLinha(valor) === textoUmaLinha(atual.endereco_loja);
        case 'horario_loja':
          // Limpeza do texto antigo ao salvar horários/especiais é
          // efeito colateral já feito no salvamento anterior.
          return (valor === '' && (novos.horarios_funcionamento != null
              || novos.horarios_especiais != null))
            || textoUmaLinha(valor) === textoUmaLinha(atual.horario_loja);
        case 'horarios_funcionamento':
          return valor === JSON.stringify(normalizarHorarios(atual.horarios));
        case 'datas_fechadas':
          return valor
            === JSON.stringify(normalizarDatasFechadas(atual.datas_fechadas));
        case 'horarios_especiais':
          return valor === JSON.stringify(
            normalizarHorariosEspeciais(atual.horarios_especiais));
        case 'pausas_atendimento':
          return chaveListaPausas(JSON.parse(valor))
            === chaveListaPausas(atual.pausas);
        case 'pausa_atendimento':
          return true; // chave antiga, sempre limpa ao salvar pausas
        default:
          return false;
      }
    });
    if (divergiu && !jaSalvoIgual) {
      return res.status(409).json({
        erro: 'As configurações foram alteradas em outro aparelho depois que esta tela abriu. Nada foi salvo por cima: a tela foi recarregada com os valores atuais — confira e salve de novo se ainda quiser mudar.',
        config_alterada: true,
      });
    }
  }
  // Data ao mesmo tempo fechada e com horário especial é contradição
  // (fecha o dia todo ou abre até as 14h?): recusa nomeando a data,
  // valendo para o resultado final das duas listas — tanto adicionar
  // o especial numa data já fechada quanto fechar uma data que já
  // tem especial. Nada é gravado pela metade. Só confere quando
  // este salvamento mexe numa das listas: conflito antigo gravado
  // à mão no banco (a previsão trata como fechada) não trava
  // salvar outra configuração qualquer.
  if (novos.datas_fechadas != null || novos.horarios_especiais != null) {
    const fechadasFinais = novos.datas_fechadas != null
      ? JSON.parse(novos.datas_fechadas)
      : normalizarDatasFechadas(atual.datas_fechadas);
    const especiaisFinais = novos.horarios_especiais != null
      ? JSON.parse(novos.horarios_especiais)
      : normalizarHorariosEspeciais(atual.horarios_especiais);
    const conflito = especiaisFinais.find((e) => fechadasFinais.includes(e.data));
    if (conflito) {
      const dataBR = `${conflito.data.slice(8, 10)}/${conflito.data.slice(5, 7)}/${conflito.data.slice(0, 4)}`;
      return erro(res, 400, `A data ${dataBR} está ao mesmo tempo nas datas fechadas e nos horários especiais: ou a loja fecha o dia todo, ou abre em horário especial. Tire a data de uma das duas listas e salve de novo — nada foi salvo.`);
    }
  }
  // Horário especial em data que já passou não entra novo: ocupava
  // a lista sem valer para previsão nenhuma. O que já estava
  // gravado e passou continua podendo ficar/sair (salvar outra
  // configuração não trava por causa dele) — só data passada NOVA
  // é recusada, nomeando a data.
  if (novos.horarios_especiais != null) {
    const sp = partesSaoPaulo();
    const p2 = (n) => String(n).padStart(2, '0');
    const hojeISO = `${sp.ano}-${p2(sp.mes)}-${p2(sp.dia)}`;
    const datasAtuais = new Set(
      normalizarHorariosEspeciais(atual.horarios_especiais)
        .map((e) => e.data));
    const passadaNova = JSON.parse(novos.horarios_especiais)
      .find((e) => e.data < hojeISO && !datasAtuais.has(e.data));
    if (passadaNova) {
      const dataBR = `${passadaNova.data.slice(8, 10)}/${passadaNova.data.slice(5, 7)}/${passadaNova.data.slice(0, 4)}`;
      return erro(res, 400, `O horário especial de ${dataBR} já passou e não vale para nenhum pedido. Tire essa linha (ou corrija a data) e salve de novo — nada foi salvo.`);
    }
  }
  // Horário especial de HOJE já encerrado (ex.: às 15h37, especial
  // hoje das 8h às 9h) não entra novo/alterado sem confirmação: ele
  // anuncia horário especial ao cliente, mas a previsão pula o dia
  // — para fechar o resto de hoje o caminho é Pausas ou fechar a
  // data. Especial que já estava gravado igual não pede de novo.
  if (novos.horarios_especiais != null
      && req.body.confirmar_especial_hoje_encerrado !== true) {
    const sp = partesSaoPaulo();
    const p2 = (n) => String(n).padStart(2, '0');
    const hojeISO = `${sp.ano}-${p2(sp.mes)}-${p2(sp.dia)}`;
    const atuaisPorData = new Map(
      normalizarHorariosEspeciais(atual.horarios_especiais)
        .map((e) => [e.data, JSON.stringify(e)]));
    const encerradoHoje = JSON.parse(novos.horarios_especiais)
      .find((e) => e.data === hojeISO
        && atuaisPorData.get(e.data) !== JSON.stringify(e)
        && ['entrega', 'retirada'].every((tipo) => !e[tipo]
          || sp.minutos >= Number(e[tipo][1].slice(0, 2)) * 60
            + Number(e[tipo][1].slice(3, 5))));
    if (encerradoHoje) {
      const periodos = ['entrega', 'retirada']
        .map((tipo) => encerradoHoje[tipo]
          ? `${tipo} das ${encerradoHoje[tipo][0]} às ${encerradoHoje[tipo][1]}`
          : `${tipo} fechada`).join(', ');
      return res.status(400).json({
        erro: `O horário especial de hoje (${periodos}) já encerrou: ele seria anunciado ao cliente, mas nenhum pedido de hoje sairia nesse horário. Para fechar o resto de hoje, use Pausas ou feche a data em Feriados. Se é isso mesmo, confirme na tela (confirmar_especial_hoje_encerrado) e salve de novo — nada foi salvo.`,
        codigo: 'especial_hoje_encerrado',
        confirmar_especial_hoje_encerrado: true,
      });
    }
  }
  // Horário SEMANAL de hoje já encerrado também não entra sem
  // confirmação, igual ao especial de hoje acima: às 15h, aplicar
  // seg–sex das 8h às 12h (ou encurtar o dia de hoje para um
  // horário que já passou) fechava a loja pelo resto de hoje em
  // silêncio. Só pede quando hoje ainda atenderia no horário
  // gravado e o novo já encerrou — horário que já estava encerrado
  // (salvar outra coisa à noite) e dia de hoje com especial/data
  // fechada (o semanal nem vale hoje) não pedem de novo.
  if (novos.horarios_funcionamento != null
      && req.body.confirmar_horario_hoje_encerrado !== true) {
    const sp = partesSaoPaulo();
    const p2 = (n) => String(n).padStart(2, '0');
    const hojeISO = `${sp.ano}-${p2(sp.mes)}-${p2(sp.dia)}`;
    const especiaisFinaisHoje = novos.horarios_especiais != null
      ? JSON.parse(novos.horarios_especiais)
      : normalizarHorariosEspeciais(atual.horarios_especiais);
    const fechadasFinaisHoje = novos.datas_fechadas != null
      ? JSON.parse(novos.datas_fechadas)
      : normalizarDatasFechadas(atual.datas_fechadas);
    const semanalValeHoje = !fechadasFinaisHoje.includes(hojeISO)
      && !especiaisFinaisHoje.some((e) => e.data === hojeISO);
    if (semanalValeHoje) {
      const horariosNovos = JSON.parse(novos.horarios_funcionamento);
      const horariosAtuais = normalizarHorarios(atual.horarios);
      const minutosFim = (periodo) => Number(periodo[1].slice(0, 2)) * 60
        + Number(periodo[1].slice(3, 5));
      const encerradosHoje = ['entrega', 'retirada'].filter((tipo) => {
        const novo = horariosNovos[tipo].dias[sp.diaSemana];
        const gravado = horariosAtuais[tipo].dias[sp.diaSemana];
        return novo && gravado
          && JSON.stringify(novo) !== JSON.stringify(gravado)
          && sp.minutos >= minutosFim(novo)
          && sp.minutos < minutosFim(gravado);
      });
      if (encerradosHoje.length) {
        const nomesDias = ['domingo', 'segunda-feira', 'terça-feira',
          'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
        const periodos = encerradosHoje.map((tipo) => {
          const novo = horariosNovos[tipo].dias[sp.diaSemana];
          return `${tipo} das ${novo[0]} às ${novo[1]}`;
        }).join(', ');
        return res.status(400).json({
          erro: `O horário de hoje (${nomesDias[sp.diaSemana]}: ${periodos}) já encerrou: salvar assim fecha a loja para ${encerradosHoje.join(' e ')} pelo resto de hoje, e o horário novo vale para esse dia da semana nas próximas semanas também. Para fechar só hoje, use Pausas ou feche a data em Feriados. Se é isso mesmo, confirme na tela (confirmar_horario_hoje_encerrado) e salve de novo — nada foi salvo.`,
          codigo: 'horario_hoje_encerrado',
          confirmar_horario_hoje_encerrado: true,
        });
      }
    }
  }
  // Data fechada em dia que já passou não entra NOVA: entrava em
  // silêncio (25/12/2025) e a loja abria no Natal achando que
  // estava fechada. A que já estava gravada e passou pode ficar ou
  // sair, sem travar salvar outra configuração — igual ao horário
  // especial passado, logo acima.
  if (novos.datas_fechadas != null) {
    const sp = partesSaoPaulo();
    const p2 = (n) => String(n).padStart(2, '0');
    const hojeISO = `${sp.ano}-${p2(sp.mes)}-${p2(sp.dia)}`;
    const datasAtuais = new Set(
      normalizarDatasFechadas(atual.datas_fechadas));
    const passadaNova = JSON.parse(novos.datas_fechadas)
      .find((d) => d < hojeISO && !datasAtuais.has(d));
    if (passadaNova) {
      const dataBR = `${passadaNova.slice(8, 10)}/${passadaNova.slice(5, 7)}/${passadaNova.slice(0, 4)}`;
      return erro(res, 400, `A data fechada ${dataBR} já passou e não fecha dia nenhum daqui para frente. Confira o ano (feriado que se quer fechar é o próximo, não o do ano passado), tire ou corrija essa linha e salve de novo — nada foi salvo.`);
    }
  }
  // Fechar a data de HOJE em Feriados também confirma o efeito,
  // igual ao especial/semanal de hoje já encerrado e à pausa de
  // agora: sem isso, aplicar "fechada o dia todo" numa data que é
  // hoje fechava a loja pelo resto do dia em silêncio. Só pede
  // quando hoje ainda atenderia em algum tipo (pelo horário
  // gravado — especial de hoje ou semanal — ou pelo semanal novo
  // deste salvamento, que fecharia junto): depois do fechamento
  // dos dois tipos, ou com hoje já fechado, não há resto de hoje
  // para fechar e salvar outra coisa não pede de novo.
  if (novos.datas_fechadas != null
      && req.body.confirmar_data_hoje_fechada !== true) {
    const sp = partesSaoPaulo();
    const p2 = (n) => String(n).padStart(2, '0');
    const hojeISO = `${sp.ano}-${p2(sp.mes)}-${p2(sp.dia)}`;
    const fechadasNovas = JSON.parse(novos.datas_fechadas);
    const fechadasAtuais = normalizarDatasFechadas(atual.datas_fechadas);
    if (fechadasNovas.includes(hojeISO)
        && !fechadasAtuais.includes(hojeISO)) {
      const minutosFim = (periodo) => Number(periodo[1].slice(0, 2)) * 60
        + Number(periodo[1].slice(3, 5));
      const especialAtualHoje = normalizarHorariosEspeciais(
        atual.horarios_especiais).find((e) => e.data === hojeISO);
      const horariosAtuais = normalizarHorarios(atual.horarios);
      const horariosFinais = novos.horarios_funcionamento != null
        ? JSON.parse(novos.horarios_funcionamento) : horariosAtuais;
      const aindaAtendeHoje = ['entrega', 'retirada'].filter((tipo) => {
        const gravado = especialAtualHoje
          ? especialAtualHoje[tipo]
          : horariosAtuais[tipo].dias[sp.diaSemana];
        const novoSemanal = horariosFinais[tipo].dias[sp.diaSemana];
        return (gravado && sp.minutos < minutosFim(gravado))
          || (novoSemanal && sp.minutos < minutosFim(novoSemanal));
      });
      if (aindaAtendeHoje.length) {
        const dataBR = `${hojeISO.slice(8, 10)}/${hojeISO.slice(5, 7)}/${hojeISO.slice(0, 4)}`;
        return res.status(400).json({
          erro: `Fechar hoje (${dataBR}) em Feriados fecha a loja para ${aindaAtendeHoje.join(' e ')} pelo resto de hoje: nenhum pedido de hoje sai mais nesse atendimento, e a previsão pula para o próximo dia aberto. Se é isso mesmo, confirme na tela (confirmar_data_hoje_fechada) e salve de novo — nada foi salvo.`,
          codigo: 'data_hoje_fechada',
          confirmar_data_hoje_fechada: true,
        });
      }
    }
  }
  // Fechar só um tipo num dia (sábado sem entrega, especial sem
  // entrega) só com confirmação explícita da tela, igual trocar o
  // WhatsApp: apagar os campos sem querer não fecha a entrega de
  // sábado em silêncio. Fechamento que já estava gravado não pede
  // confirmação de novo para salvar outra configuração.
  {
    const fechamentosParciais = (hor, esp) => {
      const lista = [];
      const nomesDias = ['domingo', 'segunda-feira', 'terça-feira',
        'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
      for (const tipo of ['entrega', 'retirada']) {
        const outro = tipo === 'entrega' ? 'retirada' : 'entrega';
        for (let dia = 0; dia < 7; dia += 1) {
          // Domingo com os dois fechados é o normal e não pede
          // confirmação; qualquer outro dia sem um tipo (ou domingo
          // aberto só para um tipo) nomeia o fechamento parcial.
          if (!hor[tipo].dias[dia]
              && (dia !== 0 || hor[outro].dias[dia])) {
            lista.push(`${nomesDias[dia]} sem ${tipo}`);
          }
        }
      }
      for (const e of esp) {
        for (const tipo of ['entrega', 'retirada']) {
          if (!e[tipo]) {
            lista.push(`${e.data.slice(8, 10)}/${e.data.slice(5, 7)}/${e.data.slice(0, 4)} sem ${tipo} (horário especial)`);
          }
        }
      }
      return lista;
    };
    const horariosFinais = novos.horarios_funcionamento != null
      ? JSON.parse(novos.horarios_funcionamento)
      : normalizarHorarios(atual.horarios);
    const especiaisFinais = novos.horarios_especiais != null
      ? JSON.parse(novos.horarios_especiais)
      : normalizarHorariosEspeciais(atual.horarios_especiais);
    const jaExistiam = new Set(fechamentosParciais(
      normalizarHorarios(atual.horarios),
      normalizarHorariosEspeciais(atual.horarios_especiais)));
    const novosFechamentos = fechamentosParciais(
      horariosFinais, especiaisFinais)
      .filter((f) => !jaExistiam.has(f));
    if (novosFechamentos.length
        && req.body.confirmar_fechamento_parcial !== true) {
      return erro(res, 400, `Confirme na tela o fechamento parcial: ${novosFechamentos.join('; ')}. Nesse(s) dia(s) o cliente só tem o outro tipo de atendimento e a previsão pula o dia para esse tipo.`);
    }
  }
  // Trocar o WhatsApp da loja (brasileiro ou não) só com confirmação
  // explícita antigo → novo: um dígito errado manda todos os pedidos
  // para outra pessoa.
  if (novos.whatsapp != null
      && novos.whatsapp.replace(/\D/g, '') !== String(atual.whatsapp || '').replace(/\D/g, '')
      && req.body.confirmar_troca_whatsapp !== true) {
    return erro(res, 400, `Confirme a troca do WhatsApp da loja de ${atual.whatsapp} para ${novos.whatsapp}: é para o número novo que todos os pedidos vão.`);
  }
  // Taxa maior que o limite do frete grátis (ex.: taxa R$ 200,00 e
  // grátis a partir de R$ 100,00) só com confirmação explicando o
  // efeito: compra abaixo do limite paga taxa maior que o próprio
  // limite, e a partir dele a entrega é grátis de uma vez.
  const taxaFinal = novos.taxa_entrega ?? atual.taxa_entrega;
  const limiteFinal = novos.frete_gratis_acima ?? atual.frete_gratis_acima;
  const mexeuTaxaOuLimite = Math.round(taxaFinal * 100) !== Math.round(atual.taxa_entrega * 100)
    || Math.round(limiteFinal * 100) !== Math.round(atual.frete_gratis_acima * 100);
  if (taxaFinal > limiteFinal && mexeuTaxaOuLimite
      && req.body.confirmar_taxa_maior_que_frete_gratis !== true) {
    return erro(res, 400, `A taxa de entrega (${formatarReais(taxaFinal)}) ficou maior que o limite do frete grátis (${formatarReais(limiteFinal)}): compra abaixo do limite paga essa taxa inteira e, a partir do limite, a entrega sai grátis de uma vez. Confirme na tela se é isso mesmo.`);
  }
  // Trocar WhatsApp ou taxa/limite do frete pede a senha atual
  // (sessão copiada não desvia os pedidos nem muda o preço da
  // entrega). Salvar igual ao gravado (resposta perdida) e mexer
  // só em horário/pausa/feriado não pede.
  const trocouSensivel = (novos.whatsapp != null
      && novos.whatsapp.replace(/\D/g, '')
        !== String(atual.whatsapp || '').replace(/\D/g, ''))
    || mexeuTaxaOuLimite;
  if (trocouSensivel) {
    const recusa = await conferirSenhaAtualAdminTotal(
      req, req.body.senha_atual);
    if (recusa) return erro(res, recusa.status, recusa.mensagem);
    // A conferência da senha leva um tempo (bcrypt): outro aparelho
    // pode ter salvo nesse meio-tempo, e gravar por cima desfazia a
    // mudança dele em silêncio, com os dois vendo "salvo". Relê o
    // gravado: campo que este salvamento escreve, que mudou depois
    // da leitura e que não é igual ao que esta tela manda, recusa
    // com o mesmo 409 de tela velha. Igual ao já gravado (resposta
    // perdida) continua sucesso.
    const fresco = getAllConfig();
    const centavosCfg = (v) => Math.round(Number(v) * 100);
    const digitosCfg = (v) => String(v || '').replace(/\D/g, '');
    const chavePausasCfg = (lista) => normalizarPausas(lista)
      .map((x) => `${x.startsAt}|${x.endsAt}|${x.fulfillment}|${x.reason}`)
      .sort().join(';');
    const valorAtualCfg = (cfg, chave) => {
      switch (chave) {
        case 'taxa_entrega': return centavosCfg(cfg.taxa_entrega);
        case 'frete_gratis_acima': return centavosCfg(cfg.frete_gratis_acima);
        case 'formas_pagamento': return JSON.stringify(cfg.formas_pagamento);
        case 'whatsapp': return digitosCfg(cfg.whatsapp);
        case 'endereco_loja': return textoUmaLinha(cfg.endereco_loja);
        case 'horario_loja': return textoUmaLinha(cfg.horario_loja);
        case 'horarios_funcionamento':
          return JSON.stringify(normalizarHorarios(cfg.horarios));
        case 'datas_fechadas':
          return JSON.stringify(normalizarDatasFechadas(cfg.datas_fechadas));
        case 'horarios_especiais':
          return JSON.stringify(
            normalizarHorariosEspeciais(cfg.horarios_especiais));
        case 'pausas_atendimento': return chavePausasCfg(cfg.pausas);
        default: return null;
      }
    };
    const valorNovoCfg = (chave, valor) => {
      switch (chave) {
        case 'taxa_entrega':
        case 'frete_gratis_acima': return centavosCfg(valor);
        case 'whatsapp': return digitosCfg(valor);
        case 'endereco_loja':
        case 'horario_loja': return textoUmaLinha(valor);
        case 'pausas_atendimento': return chavePausasCfg(JSON.parse(valor));
        case 'pausa_atendimento': return null;
        default: return valor;
      }
    };
    const mudouNoMeio = Object.entries(novos).some(([chave, valor]) => {
      const antes = valorAtualCfg(atual, chave);
      const agora = valorAtualCfg(fresco, chave);
      return antes !== agora && valorNovoCfg(chave, valor) !== agora;
    });
    if (mudouNoMeio) {
      return res.status(409).json({
        erro: 'As configurações foram alteradas em outro aparelho depois que esta tela abriu. Nada foi salvo por cima: a tela foi recarregada com os valores atuais — confira e salve de novo se ainda quiser mudar.',
        config_alterada: true,
      });
    }
  }
  db.exec('BEGIN');
  try {
    for (const [chave, valor] of Object.entries(novos)) setConfig(chave, valor);
    db.exec('COMMIT');
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch { /* já sem transação */ }
    console.error(err);
    return erro(res, 500, 'Não foi possível salvar as configurações.');
  }
  res.json(configPublica());
});

// Pedidos de acesso (só o administrador total vê e decide)
app.get('/api/admin/solicitacoes', exigirAdminTotal, (req, res) => {
  expirarSolicitacoesAcesso();
  // Só pendentes por padrão (histórico inteiro não baixa sempre);
  // ?status=todas traz o histórico, ?status=aprovado/recusado só
  // aquele status — status fora desses é erro claro, nunca cai em
  // pendentes disfarçado.
  const status = String(req.query.status || 'pendente').trim().toLowerCase();
  if (!['pendente', 'aprovado', 'recusado', 'todas'].includes(status)) {
    return erro(res, 400, 'Status inválido. Use pendente, aprovado, recusado ou todas.');
  }
  const limite = Math.min(200, Math.max(1, Math.floor(Number(req.query.limite)) || 100));
  const deslocamento = Math.max(0, Math.floor(Number(req.query.deslocamento)) || 0);
  // "Mostrar mais" vai pelo cursor (grupo do status + criado_em +
  // id do último mostrado, igual ao cursor de clientes): aprovar
  // um pedido em outro aparelho entre páginas não pula o próximo
  // pendente — por deslocamento, a página 2 começava depois dele
  // e ele sumia da lista com tem_mais falso. Sem cursor vale o
  // deslocamento de antes (contador pede limite=1).
  let cursor = null;
  if (req.query.depois_de != null) {
    try {
      const bruto = JSON.parse(Buffer.from(
        String(req.query.depois_de), 'base64url').toString('utf8'));
      if (!bruto || !ehTexto(bruto.criado_em) || !bruto.criado_em
          || !Number.isInteger(bruto.id) || bruto.id < 1
          || ![0, 1].includes(bruto.grupo)) throw new Error('cursor');
      cursor = bruto;
    } catch {
      return erro(res, 400, 'Página inválida. Recarregue a lista e tente de novo.');
    }
  }
  // Antigo primeiro (quem espera há mais tempo aparece primeiro) e
  // total REAL no envelope: com mais de 100 pendentes, os antigos não
  // somem da vista nem o contador mente.
  const filtro = status === 'todas' ? '' : 'WHERE status = ?';
  const paramsFiltro = status === 'todas' ? [] : [status];
  const total = db.prepare(
    `SELECT COUNT(*) AS n FROM solicitacoes_acesso ${filtro}`)
    .get(...paramsFiltro).n;
  const grupoSql = `CASE status WHEN 'pendente' THEN 0 ELSE 1 END`;
  const condicaoCursor = cursor
    ? `${filtro ? 'AND' : 'WHERE'} (${grupoSql} > ?
        OR (${grupoSql} = ? AND criado_em > ?)
        OR (${grupoSql} = ? AND criado_em = ? AND id > ?))`
    : '';
  const paramsCursor = cursor
    ? [cursor.grupo, cursor.grupo, cursor.criado_em,
      cursor.grupo, cursor.criado_em, cursor.id]
    : [];
  // Um a mais que o limite só para saber se tem próxima página
  // (com cursor, deslocamento + página não diz mais isso).
  const linhasBuscadas = db.prepare(
    `SELECT id, nome, email, telefone, status, criado_em FROM solicitacoes_acesso
     ${filtro} ${condicaoCursor}
     ORDER BY ${grupoSql} ASC, criado_em ASC, id ASC
     LIMIT ? OFFSET ?`)
    .all(...paramsFiltro, ...paramsCursor,
      limite + 1, cursor ? 0 : deslocamento);
  const temMais = linhasBuscadas.length > limite;
  const linhas = linhasBuscadas.slice(0, limite);
  const ultimo = linhas[linhas.length - 1];
  res.json({
    solicitacoes: linhas,
    total,
    limite,
    deslocamento: cursor ? null : deslocamento,
    tem_mais: temMais,
    proximo_cursor: temMais && ultimo
      ? Buffer.from(JSON.stringify({
        grupo: ultimo.status === 'pendente' ? 0 : 1,
        criado_em: ultimo.criado_em,
        id: ultimo.id,
      })).toString('base64url')
      : null,
  });
});

// "Recusar todos" recusa SÓ os ids que a tela mandou (os que o
// administrador total viu e confirmou com a quantidade): pedido que
// chegou depois da lista aberta — ou que está além do "Mostrar
// mais" — não é recusado sem ele ter visto. Sem ids é erro claro,
// nunca recusa a fila inteira em silêncio.
app.post('/api/admin/solicitacoes/recusar-pendentes', exigirAdminTotal, async (req, res) => {
  const idsBrutos = req.body && req.body.ids;
  if (!Array.isArray(idsBrutos) || !idsBrutos.length
      || idsBrutos.length > 10000
      || idsBrutos.some((id) => !Number.isInteger(id) || id < 1)) {
    return erro(res, 400, 'Informe os pedidos que estão na tela para recusar. Recarregue a lista e tente de novo — nada foi recusado.');
  }
  const recusaSenha = await conferirSenhaAtualAdminTotal(
    req, req.body.senha_atual);
  if (recusaSenha) return erro(res, recusaSenha.status, recusaSenha.mensagem);
  const ids = [...new Set(idsBrutos)];
  const marcadores = ids.map(() => '?').join(',');
  // Dos mostrados, o vencido (90+ dias) conta como expirado, não
  // como recusado agora — a tela avisa a diferença.
  const expirados = db.prepare(
    `UPDATE solicitacoes_acesso SET status = 'recusado'
     WHERE status = 'pendente' AND id IN (${marcadores})
       AND criado_em < datetime('now', 'localtime', '-90 days')`)
    .run(...ids).changes;
  const r = db.prepare(
    `UPDATE solicitacoes_acesso SET status = 'recusado'
     WHERE status = 'pendente' AND id IN (${marcadores})`).run(...ids);
  res.json({ ok: true, recusados: r.changes, expirados });
});

// Aprovar: cria a conta de lojista ativa a partir do pedido.
// Resposta perdida (aprovou, mas a tela não soube) e repetir a
// aprovação é sucesso "já estava aprovado", igual a salvar
// Configurações/Perfil com o que já está gravado — não erro 409.
// A senha atual continua exigida também na repetição: reconhecer
// o já-feito não afrouxa a ação sensível. Pedido recusado (decisão
// contrária) continua 409.
app.post('/api/admin/solicitacoes/:id/aprovar', exigirAdminTotal, async (req, res) => {
  const pedido = db.prepare('SELECT * FROM solicitacoes_acesso WHERE id = ?').get(req.params.id);
  if (!pedido) return erro(res, 404, 'Pedido não encontrado.');
  if (pedido.status === 'aprovado') {
    const jaLojista = db.prepare(
      'SELECT id, nome, email, telefone, papel, criado_em FROM admins WHERE email = ?')
      .get(pedido.email);
    if (jaLojista) {
      const recusaSenha = await conferirSenhaAtualAdminTotal(
        req, req.body && req.body.senha_atual);
      if (recusaSenha) return erro(res, recusaSenha.status, recusaSenha.mensagem);
      return res.json({ ...jaLojista, ja_estava: true });
    }
  }
  if (pedido.status === 'recusado') {
    return erro(res, 409, 'Este pedido já foi recusado — ninguém virou lojista. Recarregue a lista para conferir.');
  }
  if (pedido.status !== 'pendente') return erro(res, 409, 'Este pedido já foi decidido.');
  if (solicitacaoAcessoExpirada(pedido)) {
    db.prepare(`UPDATE solicitacoes_acesso SET status = 'recusado' WHERE id = ?`).run(pedido.id);
    return erro(res, 409, 'Este pedido expirou (ficou mais de 90 dias aguardando) e foi encerrado — ninguém virou lojista. A pessoa precisa pedir acesso de novo.');
  }
  const recusaSenha = await conferirSenhaAtualAdminTotal(
    req, req.body && req.body.senha_atual);
  if (recusaSenha) return erro(res, recusaSenha.status, recusaSenha.mensagem);
  // Aprovar x recusar ao mesmo tempo: a conferência da senha abre
  // janela para a outra decisão entrar. Relê o pedido: decisão
  // contrária que já valeu não é sobrescrita (conta ativa com
  // histórico "recusado" não acontece); quem perdeu recebe 409
  // nomeando a decisão que valeu.
  const pedidoFresco = db.prepare(
    'SELECT * FROM solicitacoes_acesso WHERE id = ?').get(pedido.id);
  if (!pedidoFresco) return erro(res, 404, 'Pedido não encontrado.');
  if (pedidoFresco.status === 'recusado') {
    return erro(res, 409, 'Este pedido já foi recusado em outro aparelho — ninguém virou lojista. Recarregue a lista para conferir.');
  }
  if (pedidoFresco.status === 'aprovado') {
    const jaLojista = db.prepare(
      'SELECT id, nome, email, telefone, papel, criado_em FROM admins WHERE email = ?')
      .get(pedido.email);
    if (jaLojista) return res.json({ ...jaLojista, ja_estava: true });
    return erro(res, 409, 'Este pedido já foi aprovado em outro aparelho. Recarregue a lista para conferir.');
  }
  if (db.prepare('SELECT 1 FROM admins WHERE email = ?').get(pedido.email)) {
    // Pedido órfão (conta criada por outro caminho): fecha o pedido
    // em vez de deixar pendente impossível de aprovar para sempre.
    db.prepare(`UPDATE solicitacoes_acesso SET status = 'recusado' WHERE id = ?`).run(pedido.id);
    return erro(res, 409, 'Já existe um lojista com este e-mail, então este pedido foi encerrado. A pessoa já pode entrar com a conta existente.');
  }
  db.exec('BEGIN');
  try {
    const r = db.prepare('INSERT INTO admins (nome, email, senha_hash, telefone, papel) VALUES (?, ?, ?, ?, \'lojista\')')
      .run(pedido.nome, pedido.email, pedido.senha_hash, pedido.telefone || '');
    db.prepare(`UPDATE solicitacoes_acesso SET status = 'aprovado' WHERE id = ? AND status = 'pendente'`).run(pedido.id);
    db.exec('COMMIT');
    // Conta que acabou de nascer não herda palpite nem rede
    // reconhecida de antes: aprovado entra na primeira tentativa,
    // de qualquer rede, com a senha certa.
    esquecerRedesEContadoresDoEmail('login-lojista', pedido.email);
    res.status(201).json(db.prepare('SELECT id, nome, email, telefone, papel, criado_em FROM admins WHERE id = ?').get(r.lastInsertRowid));
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch { /* já sem transação */ }
    return erro(res, 500, 'Não foi possível aprovar o pedido.');
  }
});

app.post('/api/admin/solicitacoes/:id/recusar', exigirAdminTotal, async (req, res) => {
  const pedido = db.prepare('SELECT * FROM solicitacoes_acesso WHERE id = ?').get(req.params.id);
  if (!pedido) return erro(res, 404, 'Pedido não encontrado.');
  // Idem aprovar: recusar de novo o que já está recusado (resposta
  // perdida) é sucesso com a senha atual conferida; aprovado
  // (decisão contrária) continua 409.
  if (pedido.status === 'recusado') {
    const recusaSenha = await conferirSenhaAtualAdminTotal(
      req, req.body && req.body.senha_atual);
    if (recusaSenha) return erro(res, recusaSenha.status, recusaSenha.mensagem);
    return res.json({ ok: true, expirado: false, ja_estava: true });
  }
  if (pedido.status === 'aprovado') {
    return erro(res, 409, 'Este pedido já foi aprovado e a pessoa já é lojista — a recusa não valeu. Para tirar o acesso, remova na Equipe.');
  }
  if (pedido.status !== 'pendente') return erro(res, 409, 'Este pedido já foi decidido.');
  const recusaSenha = await conferirSenhaAtualAdminTotal(
    req, req.body && req.body.senha_atual);
  if (recusaSenha) return erro(res, recusaSenha.status, recusaSenha.mensagem);
  // Idem aprovar: decisão que entrou durante a conferência da
  // senha vale — recusar não sobrescreve aprovação já feita.
  const pedidoFresco = db.prepare(
    'SELECT * FROM solicitacoes_acesso WHERE id = ?').get(pedido.id);
  if (!pedidoFresco) return erro(res, 404, 'Pedido não encontrado.');
  if (pedidoFresco.status === 'aprovado') {
    return erro(res, 409, 'Este pedido já foi aprovado em outro aparelho e a pessoa já é lojista — a recusa não valeu. Para tirar o acesso, remova na Equipe.');
  }
  if (pedidoFresco.status === 'recusado') {
    return res.json({ ok: true, expirado: false, ja_estava: true });
  }
  const expirado = solicitacaoAcessoExpirada(pedidoFresco);
  db.prepare(`UPDATE solicitacoes_acesso SET status = 'recusado' WHERE id = ? AND status = 'pendente'`).run(pedido.id);
  res.json({ ok: true, expirado });
});

// Equipe da loja (admin): listar quem tem acesso todos os lojistas
// veem (nome e papel, como aprovado); e-mail e telefone da equipe
// só o administrador total vê. Adicionar e remover: só o total.
app.get('/api/admin/equipe', exigirAdmin, (req, res) => {
  // Total primeiro e depois ordem alfabética de verdade (pt-BR, sem
  // acento/caixa): a ordenação binária do SQLite jogava "Álvaro"
  // para depois de "Zeca".
  const linhas = db.prepare(
    'SELECT id, nome, email, telefone, papel, criado_em FROM admins').all()
    .sort((a, b) => (a.papel === 'total' ? 0 : 1) - (b.papel === 'total' ? 0 : 1)
      || String(a.nome).localeCompare(String(b.nome), 'pt-BR',
        { sensitivity: 'base' })
      || a.id - b.id);
  if (req.admin.papel !== 'total') {
    return res.json(linhas.map(({ email, telefone, ...resto }) => resto));
  }
  res.json(linhas);
});

app.post('/api/admin/equipe', exigirAdminTotal, async (req, res) => {
  const { nome, email, senha, confirmar_senha, telefone = '' } = req.body;
  if (!textoLimpo(nome) || !textoLimpo(email) || !ehTexto(senha) || !senha) {
    return erro(res, 400, 'Informe nome, e-mail e senha.');
  }
  if (!nomeEquipeValido(nome)) return erro(res, 400, MENSAGEM_NOME_EQUIPE);
  if (!textoDentroDoLimite(nome, LIMITES.nomePessoa)) {
    return erro(res, 400, `O nome precisa ter no máximo ${LIMITES.nomePessoa} caracteres.`);
  }
  if (!emailValidoEntrada(email)) return erro(res, 400, 'Informe um e-mail válido.');
  // Celular OPCIONAL ao adicionar direto na equipe, igual ao
  // protótipo e ao perfil do lojista (na solicitação de acesso ele
  // continua obrigatório, para o total conseguir falar com quem
  // pediu). Vazio entra sem telefone; preenchido precisa ser válido.
  const telefoneLimpo = telefone == null ? '' : String(telefone).trim();
  if (!textoOpcionalValido(telefone)
      || (telefoneLimpo && !telefoneCanonico(telefoneLimpo))) {
    return erro(res, 400, MENSAGEM_TELEFONE);
  }
  if (!senhaNovaValida(senha, { email, telefone })) {
    return erro(res, 400, MENSAGEM_SENHA_NOVA);
  }
  if (confirmar_senha != null && confirmar_senha !== senha) {
    return erro(res, 400, 'A senha e a confirmação não são iguais.');
  }
  const recusaSenha = await conferirSenhaAtualAdminTotal(
    req, req.body.senha_atual);
  if (recusaSenha) return erro(res, recusaSenha.status, recusaSenha.mensagem);
  const emailNormalizado = String(email).trim().toLowerCase();
  // Resposta perdida do adicionar (gravou, a tela não soube) e
  // repetir o MESMO cadastro é sucesso "já estava na equipe",
  // igual a salvar Configurações/Perfil com o gravado. Só reconhece
  // se nome, telefone, papel e a senha do novo lojista forem os
  // mesmos já gravados: e-mail igual com dado diferente continua
  // 409, sem dizer qual campo difere (a senha gravada não vaza).
  // Devolve o lojista, false se o e-mail já é de outro cadastro,
  // null se não existe e 'fila' se a conferência de senha lotou.
  const lojistaJaAdicionado = async () => {
    const existente = db.prepare(
      'SELECT * FROM admins WHERE email = ?').get(emailNormalizado);
    if (!existente) return null;
    const telefoneEsperado = telefoneLimpo
      ? telefoneCanonico(telefoneLimpo) : '';
    const telefoneExistente = existente.telefone
      ? (telefoneCanonico(existente.telefone) || String(existente.telefone))
      : '';
    const mesmoCadastro = existente.papel === 'lojista'
      && textoUmaLinha(existente.nome) === textoUmaLinha(nome)
      && telefoneExistente === telefoneEsperado;
    if (!mesmoCadastro) return false;
    try {
      const mesmaSenha = await confereSenha(
        senha, existente.senha_hash, ipAgrupadoDaRequisicao(req));
      return mesmaSenha ? existente : false;
    } catch (e) {
      if (e && e.filaCheia) return 'fila';
      throw e;
    }
  };
  const responderJaAdicionado = (existente) => res.json({
    id: existente.id, nome: existente.nome, email: existente.email,
    telefone: existente.telefone, papel: existente.papel,
    criado_em: existente.criado_em, ja_estava: true,
  });
  const jaAdicionado = await lojistaJaAdicionado();
  // A conferência acima pode ter demorado (bcrypt do lojista que
  // já existe): sessão revogada no meio não completa a ação.
  if (!sessaoAdminTotalAindaValida(req)) {
    return erro(res, ERRO_SESSAO_ADMIN_REVOGADA.status,
      ERRO_SESSAO_ADMIN_REVOGADA.mensagem);
  }
  if (jaAdicionado === 'fila') {
    return erro(res, 429, 'Muitas tentativas ao mesmo tempo. Tente de novo em instantes.');
  }
  if (jaAdicionado) return responderJaAdicionado(jaAdicionado);
  if (jaAdicionado === false) {
    return erro(res, 409, 'Já existe um lojista com este e-mail.');
  }
  // Adicionar direto quem tem pedido pendente deixaria o pedido órfão:
  // aprova ou recusa o pedido primeiro (igual ao protótipo). Pedido
  // vencido (90+ dias) expira antes e não bloqueia para sempre.
  expirarSolicitacoesAcesso();
  if (db.prepare("SELECT 1 FROM solicitacoes_acesso WHERE email = ? AND status = 'pendente'")
    .get(emailNormalizado)) {
    return erro(res, 409, 'Este e-mail tem um pedido de acesso pendente. Aprove ou recuse o pedido na lista acima em vez de adicionar direto, para o pedido não ficar órfão.');
  }
  const senhaHashEquipe = await hashSenha(senha, ipAgrupadoDaRequisicao(req));
  // Reconferência depois do hash: solicitação simultânea com o
  // mesmo e-mail não vira pedido órfão ao lado da conta nova, e
  // adicionar simultâneo idêntico reconhece o que já entrou.
  expirarSolicitacoesAcesso();
  const jaAdicionadoNaCorrida = await lojistaJaAdicionado();
  // Hash da senha nova + reconferência demoram: última conferência
  // da sessão antes de gravar o lojista novo.
  if (!sessaoAdminTotalAindaValida(req)) {
    return erro(res, ERRO_SESSAO_ADMIN_REVOGADA.status,
      ERRO_SESSAO_ADMIN_REVOGADA.mensagem);
  }
  if (jaAdicionadoNaCorrida === 'fila') {
    return erro(res, 429, 'Muitas tentativas ao mesmo tempo. Tente de novo em instantes.');
  }
  if (jaAdicionadoNaCorrida) {
    return responderJaAdicionado(jaAdicionadoNaCorrida);
  }
  if (jaAdicionadoNaCorrida === false) {
    return erro(res, 409, 'Já existe um lojista com este e-mail.');
  }
  if (db.prepare("SELECT 1 FROM solicitacoes_acesso WHERE email = ? AND status = 'pendente'")
    .get(emailNormalizado)) {
    return erro(res, 409, 'Este e-mail tem um pedido de acesso pendente. Aprove ou recuse o pedido na lista acima em vez de adicionar direto, para o pedido não ficar órfão.');
  }
  let r;
  try {
    r = db.prepare('INSERT INTO admins (nome, email, senha_hash, telefone, papel) VALUES (?, ?, ?, ?, \'lojista\')')
      .run(textoUmaLinha(nome), emailNormalizado, senhaHashEquipe, telefoneLimpo ? telefoneCanonico(telefoneLimpo) : '');
  } catch (e) {
    if (/UNIQUE constraint failed/i.test(e.message || '')) {
      const jaAdicionadoNoConflito = await lojistaJaAdicionado();
      if (!sessaoAdminTotalAindaValida(req)) {
        return erro(res, ERRO_SESSAO_ADMIN_REVOGADA.status,
          ERRO_SESSAO_ADMIN_REVOGADA.mensagem);
      }
      if (jaAdicionadoNoConflito === 'fila') {
        return erro(res, 429, 'Muitas tentativas ao mesmo tempo. Tente de novo em instantes.');
      }
      if (jaAdicionadoNoConflito) {
        return responderJaAdicionado(jaAdicionadoNoConflito);
      }
      return erro(res, 409, 'Já existe um lojista com este e-mail.');
    }
    throw e;
  }
  // Igual à aprovação: adicionado direto não nasce bloqueado por
  // palpite de antes de a conta existir, nem herda rede reconhecida
  // de um lojista antigo com o mesmo e-mail.
  esquecerRedesEContadoresDoEmail('login-lojista', emailNormalizado);
  res.status(201).json(db.prepare('SELECT id, nome, email, telefone, papel, criado_em FROM admins WHERE id = ?').get(r.lastInsertRowid));
});

app.delete('/api/admin/equipe/:id', exigirAdminTotal, async (req, res) => {
  // Id inválido (abc, 2.5, -1) é 404 igual aprovar/recusar: sem
  // isto caía no "já tinha sido removido" com 200, como se a
  // remoção tivesse acontecido. Id válido que não existe mais
  // continua ja_estava (resposta perdida), logo abaixo.
  if (!/^[1-9]\d*$/.test(String(req.params.id))) {
    return erro(res, 404, 'Lojista não encontrado.');
  }
  const id = Number(req.params.id);
  if (id === req.admin.id) return erro(res, 403, 'Você não pode remover a sua própria conta.');
  const alvo = db.prepare('SELECT * FROM admins WHERE id = ?').get(id);
  if (!alvo) {
    // Resposta perdida da remoção (removeu, a tela não soube) e
    // repetir: a pessoa já está fora da equipe, então é sucesso
    // "já tinha sido removido", não 404 — com a senha atual
    // conferida igual à remoção de verdade.
    const recusaSenha = await conferirSenhaAtualAdminTotal(
      req, req.body && req.body.senha_atual);
    if (recusaSenha) return erro(res, recusaSenha.status, recusaSenha.mensagem);
    return res.json({ ok: true, ja_estava: true });
  }
  const recusaSenha = await conferirSenhaAtualAdminTotal(
    req, req.body && req.body.senha_atual);
  if (recusaSenha) return erro(res, recusaSenha.status, recusaSenha.mensagem);
  if (alvo.papel === 'total') {
    const totalTotais = db.prepare(`SELECT COUNT(*) AS n FROM admins WHERE papel = 'total'`).get().n;
    if (totalTotais <= 1) return erro(res, 403, 'Não é possível remover o último administrador total.');
  }
  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM admins WHERE id = ?').run(id);
    // Limpa o pedido de acesso antigo: se a pessoa quiser voltar um
    // dia, pede acesso de novo e passa pela aprovação normalmente,
    // em vez de ficar bloqueada para sempre com aquele e-mail.
    db.prepare('DELETE FROM solicitacoes_acesso WHERE email = ?').run(alvo.email);
    db.exec('COMMIT');
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch { /* já sem transação */ }
    console.error(err);
    return erro(res, 500, 'Não foi possível remover o lojista.');
  }
  // Remover esquece as redes reconhecidas e os contadores daquele
  // e-mail: se o mesmo e-mail voltar um dia com outra senha, o IP
  // antigo não continua "conhecido" conferindo palpite durante um
  // bloqueio, nem o contador velho tranca a conta nova. O contador
  // do pedir-acesso sai junto, para a pessoa poder pedir de novo.
  esquecerRedesEContadoresDoEmail('login-lojista', alvo.email,
    ['solicitar-acesso']);
  res.json({ ok: true });
});


// ---------------------------------------------------------------------------
// Endereço que não existe é 404 de verdade:
// - rota /api/* desconhecida responde 404 em JSON (nunca a home);
// - arquivo estático ou foto que não existe responde 404 (não mascara
//   foto quebrada com a página inicial e status 200);
// - página desconhecida mostra a página 404 bonita da loja, com a
//   logo, o tema da pessoa e botão para voltar à loja.
// Só a raiz (e /index.html) abre o site.
// ---------------------------------------------------------------------------
app.use('/api', (_req, res) => erro(res, 404, 'Endereço não encontrado.'));
app.use((req, res) => {
  const caminho = req.path || '/';
  if ((req.method === 'GET' || req.method === 'HEAD') && (caminho === '/' || caminho === '/index.html')) {
    return res.sendFile(path.join(__dirname, 'public', 'index.html'));
  }
  const ehArquivo = caminho.startsWith('/uploads/') || /\.[a-z0-9]+$/i.test(caminho);
  if (ehArquivo || (req.method !== 'GET' && req.method !== 'HEAD')) {
    return res.status(404).type('text/plain; charset=utf-8').send('Não encontrado.');
  }
  return res.status(404).sendFile(path.join(__dirname, 'public', '404.html'));
});

// ---------------------------------------------------------------------------
// Tratamento de erros
// ---------------------------------------------------------------------------
app.use((err, _req, res, _next) => {
  // Percent-encoding malformado em parâmetro de rota
  // (/api/produtos/%E0%A4%A, %, %zz): o Express não consegue nem
  // decodificar o endereço — é formato inválido (400), nunca erro
  // interno 500 com stack no log.
  if (err instanceof URIError) {
    return erro(res, 400, 'O endereço enviado veio em formato inválido. Recarregue a página e tente de novo.');
  }
  if (err && err.type === 'entity.too.large') {
    return erro(res, 413, 'O que você enviou é grande demais. Tente de novo com menos conteúdo.');
  }
  if (err && (err.type === 'entity.parse.failed' || err instanceof SyntaxError)) {
    return erro(res, 400, 'Os dados enviados vieram em formato inválido. Recarregue a página e tente de novo.');
  }
  if (err instanceof multer.MulterError) return erro(res, 400, err.code === 'LIMIT_FILE_SIZE' ? 'A foto passa de 2 MB. Envie uma foto menor.' : 'O envio veio grande demais ou com campos demais. Recarregue e tente de novo.');
  if (/foto do produto/i.test(err.message || '')) {
    return erro(res, 400, err.message);
  }
  // Conflito de unicidade (dois cadastros/pedidos simultâneos com o
  // mesmo e-mail): 409 claro, nunca processo derrubado.
  if (/UNIQUE constraint failed/i.test(err.message || '')) {
    return erro(res, 409, 'Já existe um registro com esses dados. Confira e tente de novo.');
  }
  if (err && err.filaCheia) return erro(res, 429, err.message);
  console.error(err);
  erro(res, 500, 'Erro interno do servidor.');
});

limparPromocoesVencidas();
app.listen(PORT, process.env.HOST || undefined, () => {
  console.log(`S/A Armazém Pet rodando em http://localhost:${PORT}`);
  console.log(`Banco SQLite: ${DB_PATH}`);
  console.log(`Fotos dos produtos: ${PASTA_UPLOADS}`);
});
