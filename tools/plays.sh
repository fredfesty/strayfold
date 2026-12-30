#!/bin/sh
# all towns at once, in parallel: tools/plays.sh mode seeds
for g in "aubry calder veld" "fosco harrow ochava" "norrby bahr linden" "kumoi seren" "alder fair" "field belrose"; do node "$(dirname "$0")/play.mjs" $1 $2 $g & done; wait
