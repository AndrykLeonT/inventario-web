#!/bin/sh
# Generates the DEVELOPMENT certificate for the proxy (HT-13): a local authority of its own (ca.crt) and a
# server certificate signed by it (server.crt / server.key), in /certificates.
# If they already exist for the same domain, it does nothing. To remove the browser warning, install
# ca.crt once as a trusted root authority (see the README). It is NOT used in production.
set -eu

DOMAIN="${DOMAIN:-inventario.localhost}"
DIR=/certificates

if [ -f "$DIR/server.crt" ] && [ -f "$DIR/domain.txt" ] && [ "$(cat "$DIR/domain.txt")" = "$DOMAIN" ]; then
  echo "Development certificate is current for $DOMAIN; not generating another one."
  exit 0
fi

apk add --no-cache openssl >/dev/null
cd "$DIR"

if [ ! -f ca.key ] || [ ! -f ca.crt ]; then
  openssl genrsa -out ca.key 4096 2>/dev/null
  openssl req -x509 -new -nodes -key ca.key -sha256 -days 3650 \
    -subj "/CN=Inventario - local development authority" -out ca.crt
fi

openssl genrsa -out server.key 2048 2>/dev/null
openssl req -new -key server.key -subj "/CN=$DOMAIN" -out server.csr
cat > server.ext <<EXT
subjectAltName = DNS:$DOMAIN, DNS:localhost, IP:127.0.0.1
basicConstraints = CA:FALSE
keyUsage = digitalSignature, keyEncipherment
extendedKeyUsage = serverAuth
EXT
openssl x509 -req -in server.csr -CA ca.crt -CAkey ca.key -CAcreateserial \
  -out server.crt -days 800 -sha256 -extfile server.ext 2>/dev/null
rm -f server.csr server.ext ca.srl
echo "$DOMAIN" > domain.txt
chmod 644 ca.crt server.crt server.key
echo "Development certificate generated for $DOMAIN in .docker-data/certificates"
