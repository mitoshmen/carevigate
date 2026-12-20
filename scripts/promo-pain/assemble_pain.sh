#!/bin/bash
# usage: assemble_pain.sh lang   (frames-pain-<lang>/f%05d.jpg + mix-pain-<lang>.wav in the current folder)
L=$1
ffmpeg -y -loglevel error -framerate 30 -i frames-pain-$L/f%05d.jpg -i mix-pain-$L.wav \
 -af "loudnorm=I=-14:TP=-1.5:LRA=11" -c:v libx264 -preset slow -crf 24 -pix_fmt yuv420p -profile:v high -r 30 \
 -c:a aac -b:a 192k -movflags +faststart -shortest Carevigate-Pain-$L.mp4
ls -la Carevigate-Pain-$L.mp4
