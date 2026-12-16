#!/bin/bash
# usage: battery.sh outfile seed [extra-json] [opts-json]
cd /home/claude/zwsm
OUT=$1; SEED=${2:-1}; EXTRA=${3:-}; OPTS=${4:-"{}"}
: > $OUT
export SEED OUT OPTS
for n in base side sideHigh obFront obBack far close sideLow dark red white wet hardShadow noShadow lowContrast spray sit shake shifted drift noisy blurry fps15 fps60 extraRefs far4; do echo $n; done | \
  xargs -P 2 -I@@ sh -c 'node test/scen.js @@ "{\"seed\":$SEED}" "$OPTS" 2>&1 | tail -1 >> $OUT'
echo DONE >> $OUT
