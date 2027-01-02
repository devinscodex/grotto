#!/bin/sh
# Run with sudo on watchtower04, from the directory holding grotto.conf.
# Usage: sudo sh setup.sh [name]   (grotto or vivarium; both serve the same pages)
# Installs the port-80 block, gets the certificate, then installs the full site.
set -eu
here=$(dirname "$(readlink -f "$0")")
name=${1:-grotto}
host=$name.ravenscrest.xyz
conf=$(mktemp)
sed "s/grotto\.ravenscrest\.xyz/$host/g" "$here/grotto.conf" > "$conf"
# the pages, owned by whoever runs this so later updates need no sudo
install -d -o "${SUDO_USER:-root}" -m 755 /var/www/grotto
install -o "${SUDO_USER:-root}" -m 644 "$here"/dist/* /var/www/grotto/
site=/etc/nginx/sites-available/$name.conf
link=/etc/nginx/sites-enabled/$name.conf
# Never leave a config nginx cannot load: other sites share this server.
trap 'nginx -t >/dev/null 2>&1 || rm -f "$link"' EXIT

if [ ! -e "/etc/letsencrypt/live/$host/fullchain.pem" ]; then
    awk '/^server \{/{n++} n==1{print} n==1 && /^\}/{exit}' "$conf" > "$site"
    ln -sf "$site" "$link"
    nginx -t
    systemctl reload nginx
    certbot certonly --webroot -w /var/www/html -d "$host"
fi
cp "$conf" "$site"
ln -sf "$site" "$link"
nginx -t
systemctl reload nginx
rm -f "$conf"
echo "$host is configured"
