#!/bin/sh
# A copy that is easy to send and post (two passes, about 44 MB) from the graded master. usage: FILM=<workdir> ./deliver.sh <ru|kk|en> <out.mp4>
set -e
L=$1; O=$2; T=$(case $L in ru) echo rus;; kk) echo kaz;; *) echo eng;; esac)
V="-c:v libx264 -preset slow -tune film -profile:v high -b:v 3150k -maxrate 9M -bufsize 14M -pix_fmt yuv420p -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv -x264-params aq-mode=3:aq-strength=0.9 -passlogfile $FILM/2p-$L"
ffmpeg -y -loglevel error -i "$FILM/pic-$L.mp4" $V -pass 1 -an -f null /dev/null
ffmpeg -y -loglevel error -i "$FILM/pic-$L.mp4" -i "$FILM/mix-$L.wav" -map 0:v -map 1:a $V -pass 2 -c:a aac -b:a 224k -shortest -movflags +faststart -metadata title=Carevigate -metadata:s:a:0 language=$T "$O"
rm -f "$FILM"/2p-$L*; ls -la "$O" | awk '{print $5/1e6" MB"}'
