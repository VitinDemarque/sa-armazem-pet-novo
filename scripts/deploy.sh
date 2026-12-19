#!/bin/bash
# S/A Armazém Pet — atualizar o site no servidor (VPS)
# Uso: rode dentro da pasta do projeto, no servidor:
#   bash scripts/deploy.sh
#
# O que ele faz, nesta ordem:
#   1. Backup prévio do banco e das fotos (scripts/backup.sh,
#      respeitando DB_PATH/UPLOADS_DIR do .env). Se o backup
#      falhar, o deploy para aqui e nada é alterado.
#   2. Baixa o código novo do GitHub (git pull --ff-only: se o
#      servidor tiver alteração local divergente, ele para em vez
#      de criar merge no servidor).
#   3. Instala as dependências (npm install --omit=dev).
#   4. Reinicia o site (pm2, se estiver instalado).
#   5. Confere se o site responde (GET /api/config na porta do
#      .env, tentando por cerca de 30 segundos). Se não responder,
#      o script termina com erro e aponta o backup e os logs.
#
# O que ele NÃO faz (de propósito):
#   - Não apaga nem mexe no banco (DB_PATH) nem nas fotos
#     (UPLOADS_DIR) — só lê os dois para o backup prévio. Por isso
#     as fotos e os pedidos não somem quando o site é atualizado.
#   - Não cria nem apaga contas de lojista ou de cliente.
#   - Não volta a versão sozinho se a conferência falhar: quem
#     decide é você, com o backup prévio em backups/.
#
# Conferência em outro endereço (ex.: atrás de proxy, noutra
# porta): DEPLOY_HEALTH_URL=https://saarmazempet.com.br/api/config \
#   bash scripts/deploy.sh
#
# Antes da primeira vez, configure o PM2 no servidor:
#   npm install -g pm2
#   pm2 start server.js --name armazem-pet
#   pm2 save
# Se preferir systemd, troque o trecho do pm2 por:
#   sudo systemctl restart armazem-pet
# (sem pm2 o script avisa, não reinicia nada e não faz a
# conferência — reinicie à mão e abra o site para conferir.)
set -euo pipefail

# Horário da loja, mesmo se o servidor estiver em UTC: os
# horários impressos (e o nome do backup) saem em hora de Muriaé.
export TZ=America/Sao_Paulo

# Vai para a pasta do projeto (a pasta acima de scripts/)
cd "$(dirname "$0")/.."

# Lê uma chave do .env sem executar o arquivo (nada de "source":
# o .env tem segredos e valores que não são comandos). Variável já
# definida no ambiente tem prioridade, igual ao src/env.js.
# (Mesma função no backup.sh — se mudar aqui, mude lá também.)
ler_env() {
  local chave="$1" valor=""
  valor="${!chave:-}"
  if [ -n "$valor" ]; then
    printf '%s' "$valor"
    return
  fi
  if [ -f .env ]; then
    valor=$(grep -E "^[[:space:]]*(export[[:space:]]+)?${chave}=" .env | tail -n 1 | cut -d= -f2- || true)
    valor=$(printf '%s' "$valor" | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//')
    case "$valor" in
      \"*\") valor=${valor#\"}; valor=${valor%\"} ;;
      \'*\') valor=${valor#\'}; valor=${valor%\'} ;;
      *) valor=$(printf '%s' "$valor" | sed -e 's/[[:space:]]*#.*$//') ;;
    esac
  fi
  printf '%s' "$valor"
}

# Caminho relativo é a partir da pasta do projeto (igual ao
# caminhoDoProjeto do src/env.js); absoluto fica como está.
resolver_caminho() {
  case "$1" in
    "") printf '%s' "$2" ;;
    /*) printf '%s' "$1" ;;
    *) printf '%s/%s' "$PWD" "$1" ;;
  esac
}

BANCO=$(resolver_caminho "$(ler_env DB_PATH)" "$PWD/data/loja.db")
PORTA=$(ler_env PORT)
case "$PORTA" in
  ""|*[!0-9]*) PORTA=3000 ;;
esac
URL_CONFERENCIA="${DEPLOY_HEALTH_URL:-http://127.0.0.1:${PORTA}/api/config}"

echo "==> Deploy iniciado em $(date '+%d/%m/%Y às %H:%M:%S') (America/Sao_Paulo)."

# 1. Backup prévio, antes de baixar código novo: se algo der
# errado depois, o estado de antes está em backups/. Na primeira
# instalação ainda não existe banco — aí não há o que salvar.
if [ -f "$BANCO" ]; then
  echo "==> Fazendo backup prévio (banco e fotos)..."
  if ! bash scripts/backup.sh; then
    echo "ERRO: o backup prévio falhou; deploy cancelado, nada foi alterado." >&2
    echo "Corrija o problema acima e rode o deploy de novo." >&2
    exit 1
  fi
else
  echo "==> Banco ainda não existe em $BANCO (primeira instalação?):"
  echo "    pulando o backup prévio."
fi

echo "==> Baixando o código novo do GitHub..."
git pull --ff-only

echo "==> Instalando dependências..."
npm install --omit=dev

echo "==> Reiniciando o site..."
if command -v pm2 >/dev/null 2>&1; then
  if ! pm2 restart armazem-pet; then
    pm2 start server.js --name armazem-pet
  fi
  pm2 save
  echo "Site reiniciado com o PM2."

  # 5. Conferência pós-deploy: /api/config é público, barato e
  # lê o banco — responder 200 prova que o processo novo subiu e
  # enxerga o banco. Tenta por cerca de 30 segundos, porque o
  # servidor leva alguns instantes para abrir a porta. Usa o
  # próprio Node (que o site já exige), sem depender de curl.
  echo "==> Conferindo se o site responde em $URL_CONFERENCIA ..."
  RESPONDEU=0
  TENTATIVA=1
  while [ "$TENTATIVA" -le 15 ]; do
    if HEALTH_URL="$URL_CONFERENCIA" node -e 'fetch(process.env.HEALTH_URL, { signal: AbortSignal.timeout(5000) }).then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))' 2>/dev/null; then
      RESPONDEU=1
      break
    fi
    sleep 2
    TENTATIVA=$((TENTATIVA + 1))
  done
  if [ "$RESPONDEU" -ne 1 ]; then
    echo "ERRO: o site não respondeu em $URL_CONFERENCIA depois do reinício." >&2
    echo "Veja o erro com:  pm2 logs armazem-pet" >&2
    echo "O backup de antes do deploy está em backups/ (o mais recente)." >&2
    exit 1
  fi
  echo "Site respondendo. Conferência pós-deploy OK."
else
  echo "AVISO: o PM2 não está instalado, então nada foi reiniciado e a"
  echo "conferência pós-deploy não foi feita. Reinicie o servidor à mão:"
  echo "  pm2 restart armazem-pet"
  echo "  ou: sudo systemctl restart armazem-pet"
  echo "  ou: pare o 'node server.js' e rode 'npm start' de novo."
  echo "Depois abra o site e confira se a loja carrega."
fi

echo "==> Pronto. Banco e fotos não foram alterados (só lidos para o backup)."
