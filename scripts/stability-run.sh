#!/usr/bin/env bash
# Runs unit, RLS, integration(+outage), e2e N times against the isolated server; appends summaries to $LOG.
cd "$(dirname "$0")/.."; export WEB_PORT="${WEB_PORT:-3300}" ISO_DIR="${ISO_DIR:-/tmp/wl-iso}"; LOG="${LOG:-/tmp/wl-stability.log}"; : > "$LOG"
for i in $(seq 1 "${RUNS:-3}"); do
  scripts/iso-server.sh sync
  echo "=== RUN $i $(date +%T)" >> "$LOG"
  echo "unit: $(npx vitest run --project unit 2>&1 | grep -E '^ +Tests ' )" >> "$LOG"
  echo "rls: $(pnpm test:rls 2>&1 | grep -E '^ +Tests ')" >> "$LOG"
  scripts/run-integration.sh >> "$LOG" 2>&1
  (cd e2e && pnpm exec playwright test --reporter=line 2>&1 | grep -E "^\s+[0-9]+ (passed|failed|flaky)|^\s+\[(acme|globex)\] ›" | sed 's/^/e2e: /' >> "$LOG")
done
echo DONE >> "$LOG"
