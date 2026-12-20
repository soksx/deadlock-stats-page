#!/usr/bin/env bash
# Builds and tests the mod (build/see_stats.vpk) and the website (build/site).
set -euo pipefail
cd "$(dirname "$0")"
for PY in python3 python; do "$PY" -c "" 2>/dev/null && break; done
rm -rf build; mkdir -p build/log
pids=(); names=()
job() { local n="$1"; shift; "$@" > "build/log/$n.log" 2>&1 & pids+=($!); names+=("$n"); }
finish() { local fail=0 i; for i in "${!pids[@]}"; do wait "${pids[$i]}" || { echo "${names[$i]} failed:"; cat "build/log/${names[$i]}.log"; fail=1; }; done; pids=(); names=(); [ "$fail" = 0 ]; }
run() { local t="$1"; shift; dotnet "tools/$t/bin/Release/net10.0/$t.dll" "$@"; }

for t in graft verify decompile; do job "$t" dotnet build "tools/$t/$t.csproj" -c Release -v q --nologo; done
site() { cp -r site build/site && "$PY" -I tools/make_page.py src/stats_page.js build/site/v3.html; }
job site site
finish
job mod run graft game src build/out
job game run decompile game build/game
finish
pack() { "$PY" -I tools/pack.py build/out build/see_stats.vpk && run verify build/see_stats.vpk build/out; }
check() { run decompile build/out build/src && node tools/simulate.mjs build/src build/game build/site/v3.html; }
job pack pack
job check check
finish
cat build/log/check.log build/log/pack.log
echo "Built build/see_stats.vpk and build/site"
