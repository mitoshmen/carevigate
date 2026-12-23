#!/bin/sh
# Frames + sound -> one mp4 for Instagram. usage: FEAT=<workdir> sh assemble.sh <lang> <name>
set -e
ffmpeg -y -loglevel error -framerate 30 -i "$FEAT/fr/$1/%05d.jpg" -i "$FEAT/mix-$1.wav" -c:v libx264 -preset medium -crf 18 -maxrate 14M -bufsize 20M -vf "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:a aac -b:a 192k -ar 48000 -shortest -movflags +faststart "$FEAT/$2.mp4"
ffprobe -v error -show_entries stream=codec_name,width,height,r_frame_rate,duration -show_entries format=size -of csv=p=0 "$FEAT/$2.mp4"
