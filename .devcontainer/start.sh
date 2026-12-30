#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
umask 077
test -f node_modules/@defuse-protocol/nearcom-cli/dist/nearcom.mjs || {
  echo "Install the locked packages using npm ci --ignore-scripts first." >&2
  exit 1
}
# Do not pass repository credentials or the editor environment to the service.
log=$(mktemp /tmp/netdue-server.XXXXXXXX)
nohup env -i PATH="$PATH" HOME="$HOME" LANG=C.UTF-8 \
  CODESPACES="$CODESPACES" CODESPACE_NAME="$CODESPACE_NAME" \
  GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN="$GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN" \
  node codespace.mjs </dev/null >"$log" 2>&1 &
pid=$!
sleep 1
if ! kill -0 "$pid" 2>/dev/null; then
  echo "The preview did not start. See $log in this Codespace." >&2
  exit 1
fi
echo "Open port 4197 in your browser from the Ports panel. Keep its visibility Private."
