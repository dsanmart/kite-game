#!/bin/bash
# sheet.sh prefix cols out img...  : contact sheet
out=$1; cols=$2; w=$3; shift 3; n=$#; a=(); for f in "$@"; do a+=(-i "$f"); done
ffmpeg -v error -y "${a[@]}" -filter_complex "$(for i in $(seq 0 $((n-1))); do echo -n "[$i]scale=$w:-1,setsar=1[v$i];"; done)$(for i in $(seq 0 $((n-1))); do echo -n "[v$i]"; done)concat=n=$n:v=1:a=0,tile=${cols}x$(( (n+cols-1)/cols ))" -frames:v 1 "$out"
