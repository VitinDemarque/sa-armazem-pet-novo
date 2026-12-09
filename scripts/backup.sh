#!/bin/bash
# S/A Armazém Pet — backup do banco e das fotos dos produtos
# Uso: rode dentro da pasta do projeto:
#   bash scripts/backup.sh
#
# Compacta data/ (banco SQLite com produtos, clientes, pedidos e
# configurações) e uploads/ (fotos dos produtos) num único arquivo
# com a data no nome, dentro da pasta backups/:
#   backups/armazem-pet-2026-12-09-1430.tar.gz
#
# Guarde esse arquivo fora do servidor (no seu computador ou num
# armazenamento em nuvem). Para restaurar, descompacte o arquivo
# por cima da pasta do projeto.
set -euo pipefail

# Vai para a pasta do projeto (a pasta acima de scripts/)
cd "$(dirname "$0")/.."

DATA=$(date +%Y-%m-%d-%H%M)
DESTINO="backups/armazem-pet-${DATA}.tar.gz"

mkdir -p backups

# -C . : compacta as pastas data/ e uploads/ com os nomes relativos,
# para restaurar descompactando na pasta do projeto.
tar -czf "$DESTINO" -C . data uploads

echo "Backup criado: $DESTINO"
ls -lh "$DESTINO"
