#!/bin/sh
# Bakes every sky picture again: sh tools/skies.sh <work folder> [python]    (about half an hour without a graphics card)
W=$1; P=${2:-python3}; cd "$(dirname "$0")/.."; mkdir -p $W
bake() { [ -s $W/$1.png ] || DAY=$2 SKY="$3" node tools/bake-sky.cjs $W/$1.png 4096 1024; }
pack() { $P - $W/$1.png assets/$2.webp $3 <<'Q'
import sys, os; from PIL import Image; im = Image.open(sys.argv[1]).convert('RGB'); im.save(sys.argv[2], quality=int(sys.argv[3]), method=6); j = sys.argv[2][:-4] + 'jpg'
if os.path.exists(j): im.save(j, quality=90)      # the fallback for browsers without webp
Q
}
bake sky day ""; bake light light ""; bake storm storm ""; bake storm0 storm "land=0&sun=120,30"
bake capetown day "sun=122,16&land=0&cov=.55&seed=23.7&cir=.8"; bake lemorne day "sun=120,38&land=0&cov=.53&seed=61.2&cir=.6"; bake hoodriver day "sun=140,31&land=0&cov=.56&seed=88.4&cir=1"; bake dakhla day "sun=110,42&land=0&cov=.60&seed=5.2&cir=.7&dust=2.1"
for s in capetown lemorne hoodriver dakhla; do $P tools/horizon.py $s $W/$s.png $W/${s}_h.png; $P tools/horizon.py $s $W/storm0.png $W/${s}_s.png .3; done
# the desert wind: the same sky behind a curtain of dust
$P - $W/dakhla_h.png $W/dakhla_s.png <<'Q'
import sys, numpy as np; from PIL import Image
a = (np.asarray(Image.open(sys.argv[1]).convert('RGB'), float) / 255) ** 2 * 4; h = a.shape[0]; up = np.linspace(1, 0, h)[:, None, None]; l = a @ np.array([.3, .5, .2]); veil = np.array([.60, .52, .425]) * (.86 + .24 * (1 - up)) * (.80 + .20 * np.clip(l, 0, 2))[..., None]; k = .80 + .14 * (1 - up)
Image.fromarray((np.sqrt(np.clip(a * .55 * (1 - k) + veil * k, 0, 4) / 4) * 255 + .5).astype(np.uint8)).save(sys.argv[2])
Q
pack sky sky 88; pack light sky_light 88; pack storm sky_storm 88; for s in capetown lemorne hoodriver dakhla; do pack ${s}_h sky_$s 88; pack ${s}_s sky_storm_$s 86; done; ls -l assets/sky*.webp
