#!/bin/sh
# usage: render_test.sh <lang> <times> <cols> <width>  — quick stills into $FILM/t and one contact sheet
rm -rf "$FILM/t/$1"; timeout 110 node "$(dirname "$0")/render.cjs" $1 "$FILM/t/$1" "$2" - ${5-1} 2>&1 | grep -vE "^t[0-9]" | tail -8; python3 "$(dirname "$0")/grid.py" "$FILM/t/$1" "$FILM/g-$1.jpg" $3 $4
