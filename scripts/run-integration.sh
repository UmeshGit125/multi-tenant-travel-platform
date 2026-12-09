#!/usr/bin/env bash
# Runs the integration project and prints a compact failure summary.
cd "$(dirname "$0")/.."
OUT="${TMPDIR:-/tmp}/wl-int.json"
npx vitest run --project integration --reporter=json --outputFile="$OUT" >/dev/null 2>&1
OUT2="${OUT%.json}-outage.json"
npx vitest run --project outage --reporter=json --outputFile="$OUT2" >/dev/null 2>&1
node -e '
const d=require(process.argv[1]);console.log("passed",d.numPassedTests,"failed",d.numFailedTests,"total",d.numTotalTests);
for(const f of d.testResults)for(const t of f.assertionResults)if(t.status==="failed")console.log(f.name.split("/").pop(),"|",t.fullName.slice(0,120),"|",(t.failureMessages[0]||"").split("\n")[0].slice(0,170));
' "$OUT"
node -e '
const d=require(process.argv[1]);console.log("outage: passed",d.numPassedTests,"failed",d.numFailedTests);
for(const f of d.testResults)for(const t of f.assertionResults)if(t.status==="failed")console.log(t.fullName,(t.failureMessages[0]||"").split("\n")[0]);
' "$OUT2"
