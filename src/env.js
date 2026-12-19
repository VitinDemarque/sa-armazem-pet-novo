// Carrega o arquivo .env da raiz do projeto (se existir) antes de
// qualquer leitura de variável de ambiente. Servidor e scripts de
// terminal passam por aqui: sem isso, um script rodado na hospedagem
// ignorava o DB_PATH do .env e operava num banco que o site não usa
// (criar admin, trocar senha e importar catálogo no lugar errado).
// Variável já definida no ambiente tem prioridade sobre a do .env.
const fs = require('node:fs');
const path = require('node:path');

const RAIZ_PROJETO = path.join(__dirname, '..');

try {
  const caminhoEnv = path.join(RAIZ_PROJETO, '.env');
  if (fs.existsSync(caminhoEnv)) process.loadEnvFile(caminhoEnv);
} catch (err) {
  console.warn(`[aviso] Não consegui ler o arquivo .env: ${err.message}`);
}

// Caminho configurado no .env/ambiente: relativo é resolvido a partir
// da raiz do projeto, não da pasta onde o comando foi digitado —
// rodar o script de outra pasta não muda o banco nem as fotos.
function caminhoDoProjeto(valor, padrao) {
  if (!valor) return padrao;
  return path.isAbsolute(valor) ? valor : path.join(RAIZ_PROJETO, valor);
}

module.exports = { RAIZ_PROJETO, caminhoDoProjeto };
