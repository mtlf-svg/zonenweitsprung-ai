#!/bin/bash
cd /home/claude/zwsm
OUT=$1; N=${2:-40}; START=${3:-0}
: > $OUT; export OUT
seq $START $((START+N-1)) | xargs -P 2 -I@@ sh -c 'node test/mc.js @@ 2>&1 | tail -1 >> $OUT'
echo DONE >> $OUT
