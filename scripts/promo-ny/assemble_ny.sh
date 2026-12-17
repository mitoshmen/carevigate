#!/bin/bash
# usage: assemble_ny.sh lang   (frames-ny-<lang>/f%05d.jpg + mix-<lang>.wav in the current folder)
L=$1
ffmpeg -y -loglevel error -framerate 30 -i frames-ny-$L/f%05d.jpg -i mix-$L.wav \
 -af "loudnorm=I=-14:TP=-1.5:LRA=11" -c:v libx264 -preset slow -crf 24 -pix_fmt yuv420p -profile:v high -r 30 \
 -c:a aac -b:a 192k -movflags +faststart -shortest Carevigate-NewYear-$L.mp4
ls -la Carevigate-NewYear-$L.mp4
