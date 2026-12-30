#!/bin/bash
# Every stage, course and ready-made machine, then every marble on every stage. Prints any failure.
cd "$(dirname "$0")"; T=$(mktemp -d); i=0
for g in "" 1,5,9,16 2,6,10,14,11 3,4,7,8,12,13,15 17,18,19 20,21 22,23 24 25,26 27,28; do i=$((i+1)); echo "$g" "$T/$i"; done | xargs -P 4 -L1 bash -c 'if [ $# = 1 ]; then node test-levels.mjs > $1; else node test-levels.mjs $1 > $2; fi' _
cat $T/* | grep -v '^---'; ! grep -q '^FAIL\|MISSING' $T/*
