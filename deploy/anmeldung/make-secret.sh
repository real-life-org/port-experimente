#!/usr/bin/env bash
# Makes the file `secret` beside the compose file: 32 random bytes as 64 hex digits, readable by the
# container's user (uid 1000) and by nobody else. Run once, in the directory of docker-compose.yml.
#
# It never writes over a secret that is there: the service's DID log opens only under the secret it was
# made with, so another secret is another service. The file appears complete or not at all (it is written
# beside its name and then linked to it, which fails where the name exists).
set -euo pipefail

NAME=${1:-secret}
OWNER=1000
[ ! -e "$NAME" ] || { echo "ABORT: $NAME exists already and is kept" >&2; exit 1; }

umask 077
TMP=$(mktemp "$NAME.XXXXXX")
trap 'rm -f "$TMP"' EXIT
head -c 32 /dev/urandom | od -An -v -tx1 | tr -d ' \n' > "$TMP"
[ "$(wc -c < "$TMP")" -eq 64 ] || { echo "ABORT: no 32 random bytes could be read" >&2; exit 1; }
chmod 400 "$TMP"
# the container reads the file as uid 1000: made by root, it is handed over; made by anyone else, it
# must be that user's own
if [ "$(id -u)" -eq 0 ]; then
  chown "$OWNER" "$TMP"
elif [ "$(id -u)" -ne "$OWNER" ]; then
  echo "ABORT: run this as root or as uid $OWNER, else the container cannot read the file" >&2; exit 1
fi
# the one step that gives the file its name: it fails where the name exists by now
ln "$TMP" "$NAME" || { echo "ABORT: $NAME exists already and is kept" >&2; exit 1; }
echo "$NAME: made ($(stat -c '%u %a' "$NAME"))"
