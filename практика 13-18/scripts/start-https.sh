#!/bin/bash
# Генерация сертификатов и запуск HTTPS (практика 15)
set -e
cd "$(dirname "$0")/.."
CERTS="certs"

if ! command -v mkcert &>/dev/null; then
  echo "Установите mkcert: brew install mkcert && mkcert -install"
  exit 1
fi

mkdir -p "$CERTS"
if [ ! -f "$CERTS/localhost.pem" ]; then
  mkcert -cert-file "$CERTS/localhost.pem" -key-file "$CERTS/localhost-key.pem" localhost 127.0.0.1 ::1
  echo "Сертификаты созданы в $CERTS/"
fi

USE_HTTPS=1 node server.js
