#!/bin/bash
# usage: assemble.sh <workdir>   (frames/ + mix.wav -> Carevigate-Trailer-RU.mp4)
W=$1
ffmpeg -y -loglevel error -framerate 30 -i $W/frames/f%05d.jpg -i $W/mix.wav \
 -af "loudnorm=I=-14:TP=-2:LRA=11,alimiter=limit=0.9" -c:v libx264 -preset medium -crf 25 -pix_fmt yuv420p -profile:v high -r 30 \
 -c:a aac -b:a 192k -movflags +faststart -shortest $W/Carevigate-Trailer-RU.mp4
ls -la $W/Carevigate-Trailer-RU.mp4
