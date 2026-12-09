#!/bin/bash
# S/A Armazém Pet — atualizar o site no servidor (VPS)
# Uso: rode dentro da pasta do projeto, no servidor:
#   bash scripts/deploy.sh
#
# O que ele faz:
#   1. Baixa o código novo do GitHub (git pull)
#   2. Instala as dependências (npm install --production)
#   3. Reinicia o site (pm2, se estiver instalado)
#
# O que ele NÃO faz (de propósito):
#   - Não apaga nem mexe em data/ (banco SQLite) nem em uploads/
#     (fotos dos produtos). Por isso as fotos e os pedidos não somem
#     quando o site é atualizado.
#   - Não cria nem apaga contas de lojista ou de cliente.
#
# Antes da primeira vez, configure o PM2 no servidor:
#   npm install -g pm2
#   pm2 start server.js --name armazem-pet
#   pm2 save
# Se preferir systemd, troque o trecho do pm2 por:
#   sudo systemctl restart armazem-pet
set -euo pipefail

# Vai para a pasta do projeto (a pasta acima de scripts/)
cd "$(dirname "$0")/.."

echo "==> Baixando o código novo do GitHub..."
git pull

echo "==> Instalando dependências..."
npm install --production

echo "==> Reiniciando o site..."
if command -v pm2 >/dev/null 2>&1; then
  pm2 restart armazem-pet || pm2 start server.js --name armazem-pet
  pm2 save
  echo "Site reiniciado com o PM2."
else
  echo "AVISO: o PM2 não está instalado. Reinicie o servidor à mão, por exemplo:"
  echo "  pm2 restart armazem-pet"
  echo "  ou: sudo systemctl restart armazem-pet"
  echo "  ou: pare o 'node server.js' e rode 'npm start' de novo."
fi

echo "==> Pronto. data/ e uploads/ não foram tocados."
