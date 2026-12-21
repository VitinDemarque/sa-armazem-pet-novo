#!/bin/bash
# S/A Armazém Pet — backup do banco e das fotos dos produtos
# Uso: rode dentro da pasta do projeto:
#   bash scripts/backup.sh
#
# Compacta o banco SQLite (produtos, clientes, pedidos e
# configurações) e a pasta de fotos dos produtos num único arquivo
# com a data no nome, dentro da pasta backups/:
#   backups/armazem-pet-2026-12-09-143015.tar.gz
#
# Respeita DB_PATH e UPLOADS_DIR do .env (ou do ambiente, que tem
# prioridade — igual ao servidor, ver src/env.js). Caminho relativo
# é resolvido a partir da pasta do projeto. Sem .env, usa os
# padrões ./data/loja.db e ./uploads.
#
# Dentro do arquivo o layout é sempre o mesmo, mesmo com caminhos
# personalizados no servidor:
#   data/<nome do banco>   uploads/<fotos>   LEIA-ME.txt
# Para restaurar com os caminhos padrão, descompacte por cima da
# pasta do projeto. Com DB_PATH/UPLOADS_DIR personalizados, copie
# data/<nome do banco> para o DB_PATH e uploads/ para o
# UPLOADS_DIR (o LEIA-ME.txt dentro do backup repete isso com os
# caminhos de origem).
#
# Guarde esse arquivo fora do servidor (no seu computador ou num
# armazenamento em nuvem): backup só no mesmo servidor não protege
# se o servidor for perdido.
set -euo pipefail

# O backup leva o banco inteiro (clientes, pedidos e senhas): tudo que
# este script cria nasce só para o dono ler (pasta 700, arquivo 600),
# mesmo se a pasta backups/ já existia com permissão aberta.
umask 077

# Horário da loja, mesmo se o servidor estiver em UTC: o nome do
# arquivo sai com a data/hora de Muriaé, não a do servidor.
export TZ=America/Sao_Paulo

# Vai para a pasta do projeto (a pasta acima de scripts/)
cd "$(dirname "$0")/.."

# Lê uma chave do .env sem executar o arquivo (nada de "source":
# o .env tem segredos e valores que não são comandos). Variável já
# definida no ambiente tem prioridade, igual ao src/env.js.
# (Mesma função no deploy.sh — se mudar aqui, mude lá também.)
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
FOTOS=$(resolver_caminho "$(ler_env UPLOADS_DIR)" "$PWD/uploads")
NOME_BANCO=$(basename "$BANCO")

# Sem banco ou sem pasta de fotos não há backup de verdade:
# para aqui, em vez de criar um arquivo vazio que passa confiança.
if [ ! -f "$BANCO" ]; then
  echo "ERRO: banco não encontrado em: $BANCO" >&2
  echo "Confira o DB_PATH no .env (ou rode o site uma vez para criar o banco)." >&2
  exit 1
fi
if [ ! -d "$FOTOS" ]; then
  echo "ERRO: pasta de fotos não encontrada em: $FOTOS" >&2
  echo "Confira o UPLOADS_DIR no .env. Se a loja ainda não tem fotos," >&2
  echo "crie a pasta vazia e rode o backup de novo." >&2
  exit 1
fi

echo "Banco:  $BANCO"
echo "Fotos:  $FOTOS"

DATA=$(date +%Y-%m-%d-%H%M%S)
mkdir -p backups
chmod 700 backups
DESTINO="backups/armazem-pet-${DATA}.tar.gz"
# Dois backups no mesmo segundo não se sobrescrevem.
NUMERO=1
while [ -e "$DESTINO" ]; do
  NUMERO=$((NUMERO + 1))
  DESTINO="backups/armazem-pet-${DATA}-${NUMERO}.tar.gz"
done

# Monta o backup numa pasta temporária com o layout fixo
# data/ + uploads/, para o arquivo final ser igual mesmo quando
# o banco e as fotos moram fora da pasta do projeto.
TEMPORARIA=$(mktemp -d)
trap 'rm -rf "$TEMPORARIA"' EXIT
mkdir -p "$TEMPORARIA/data" "$TEMPORARIA/uploads"

# Cópia consistente do banco mesmo com o site no ar: o sqlite3
# (se instalado) copia com o comando .backup, que não pega o
# banco no meio de uma escrita. Sem sqlite3, copia o arquivo e
# os arquivos auxiliares (-wal/-shm/-journal) se existirem —
# nesse caso prefira rodar num momento sem pedidos entrando.
if command -v sqlite3 >/dev/null 2>&1; then
  sqlite3 "$BANCO" ".backup \"$TEMPORARIA/data/$NOME_BANCO\""
else
  cp "$BANCO" "$TEMPORARIA/data/$NOME_BANCO"
  for SUFIXO in -wal -shm -journal; do
    if [ -f "$BANCO$SUFIXO" ]; then
      cp "$BANCO$SUFIXO" "$TEMPORARIA/data/$NOME_BANCO$SUFIXO"
    fi
  done
fi

cp -a "$FOTOS/." "$TEMPORARIA/uploads/"

cat > "$TEMPORARIA/LEIA-ME.txt" <<EOF
Backup da S/A Armazém Pet feito em $(date '+%d/%m/%Y às %H:%M:%S') (America/Sao_Paulo).

Origem neste servidor:
  Banco (DB_PATH):       $BANCO
  Fotos (UPLOADS_DIR):   $FOTOS

Conteúdo deste arquivo:
  data/$NOME_BANCO   banco SQLite (produtos, clientes, pedidos, configurações)
  uploads/           fotos dos produtos

Para restaurar:
  1. Pare o site.
  2. Com os caminhos padrão, descompacte este arquivo por cima da
     pasta do projeto. Com DB_PATH/UPLOADS_DIR personalizados,
     copie data/$NOME_BANCO para o caminho do DB_PATH e o conteúdo
     de uploads/ para a pasta do UPLOADS_DIR.
  3. Suba o site de novo e confira produtos, fotos e pedidos.
EOF

tar -czf "$DESTINO" -C "$TEMPORARIA" data uploads LEIA-ME.txt
chmod 600 "$DESTINO"

# Confere que o arquivo abre e lista o conteúdo antes de dizer
# que deu certo.
tar -tzf "$DESTINO" >/dev/null

echo "Backup criado: $DESTINO"
ls -lh "$DESTINO"
if command -v sha256sum >/dev/null 2>&1; then
  sha256sum "$DESTINO"
fi
