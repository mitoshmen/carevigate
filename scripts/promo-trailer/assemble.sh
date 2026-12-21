#!/bin/bash
# usage: assemble.sh <workdir> [ru|en]   (<workdir>/frames[-en]/ + mix[-en].wav -> Carevigate-Trailer-<LANG>.mp4)
W=$1; L=${2:-ru}; SUF=""; [ "$L" != "ru" ] && SUF="-$L"; U=$(echo $L | tr a-z A-Z)
ffmpeg -y -loglevel error -framerate 30 -i $W/frames$SUF/f%05d.jpg -i $W/mix$SUF.wav \
 -af "loudnorm=I=-14:TP=-2:LRA=11,alimiter=limit=0.9" -c:v libx264 -preset medium -crf 25 -pix_fmt yuv420p -profile:v high -r 30 \
 -c:a aac -b:a 192k -movflags +faststart -shortest $W/Carevigate-Trailer-$U.mp4
ls -la $W/Carevigate-Trailer-$U.mp4
