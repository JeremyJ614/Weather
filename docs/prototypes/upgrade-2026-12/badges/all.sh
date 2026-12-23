cd /tmp/claude-0/s/167506468528/scratchpad/bad
node c1.cjs "" 1.6 && node c3.cjs "" 1.6
ls layers | grep -E "^c[123]" | xargs -P 4 -I{} python3 -I stitch.py {} 
python3 c4.py 1500 legendary epic rare common
python3 fin.py && ls -la ../site/img/b
