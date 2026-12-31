#!/bin/sh
# Run with sudo on watchtower04, from the directory holding grotto.conf.
# Installs the port-80 block, gets the certificate, then installs the full site.
set -eu
here=$(dirname "$(readlink -f "$0")")
# the pages, owned by whoever runs this so later updates need no sudo
install -d -o "${SUDO_USER:-root}" -m 755 /var/www/grotto
install -o "${SUDO_USER:-root}" -m 644 "$here"/dist/* /var/www/grotto/
site=/etc/nginx/sites-available/grotto.conf
link=/etc/nginx/sites-enabled/grotto.conf
# Never leave a config nginx cannot load: other sites share this server.
trap 'nginx -t >/dev/null 2>&1 || rm -f "$link"' EXIT

if [ ! -e /etc/letsencrypt/live/grotto.ravenscrest.xyz/fullchain.pem ]; then
    awk '/^server \{/{n++} n==1{print} n==1 && /^\}/{exit}' "$here/grotto.conf" > "$site"
    ln -sf "$site" "$link"
    nginx -t
    systemctl reload nginx
    certbot certonly --webroot -w /var/www/html -d grotto.ravenscrest.xyz
fi
cp "$here/grotto.conf" "$site"
ln -sf "$site" "$link"
nginx -t
systemctl reload nginx
echo "grotto.ravenscrest.xyz is configured"
