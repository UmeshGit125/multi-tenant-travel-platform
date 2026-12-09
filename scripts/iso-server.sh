#!/usr/bin/env bash
# Runs a private copy of the app (own .next dir) so concurrent edits/builds by other agents cannot break the test server.
# usage: scripts/iso-server.sh sync|start|stop   (ISO_DIR, WEB_PORT default 3300)
set -e
SRC="$(cd "$(dirname "$0")/.." && pwd)"; ISO="${ISO_DIR:-/tmp/wl-iso}"; PORT="${WEB_PORT:-3300}"
case "$1" in
  sync) mkdir -p "$ISO"; [ -d "$ISO/node_modules" ] || cp -cR "$SRC/node_modules" "$ISO/node_modules"
        rsync -a --delete --exclude node_modules --exclude .next --exclude .git --exclude test-results --exclude playwright-report "$SRC/" "$ISO/"
        for d in apps/web packages/db packages/auth packages/config packages/ui packages/adapters; do
          [ -d "$ISO/$d/node_modules" ] || { [ -d "$SRC/$d/node_modules" ] && cp -cR "$SRC/$d/node_modules" "$ISO/$d/node_modules"; }; done ;;
  start) "$0" sync; cd "$ISO/apps/web"; PORT=$PORT nohup ./node_modules/.bin/next dev -p "$PORT" > "$ISO/web.log" 2>&1 & echo $! > "$ISO/pid"; 
         for i in $(seq 1 60); do curl -s -o /dev/null -m 2 -H "Host: acme.platform.localtest.me:$PORT" "localhost:$PORT/api/health" && exit 0; sleep 2; done; exit 1 ;;
  stop) [ -f "$ISO/pid" ] && kill "$(cat "$ISO/pid")" 2>/dev/null || true; pkill -f "$ISO/.*next" 2>/dev/null || true ;;
esac
