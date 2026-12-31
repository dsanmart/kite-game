"""Kite moves, animated by hand: key poses with Blender timing curves, baked to assets/moves.js.   python kite_moves.py <out file>
Written for a rider whose nose (direction of travel) is on the left; the game mirrors it for the other side.
Body frame: x = left (nose), y = up, z = front (toe side, towards the kite when edging). Angles in degrees, lengths in metres.
  d   hips above the deck          hx, hz  hips towards the nose / towards the toes
  pp pr py  hips: tip forward, nose side up, turn to the nose        sf ss st  back: bend forward, bend to the nose, twist to the nose
  hn ht     head: nod down, turn to the nose       bp br by  board: toes up, nose up, turned to the nose
  kn  knees apart    pull  bar pulled in to the body (0 as steered, 1 close)    ax ay az aw  free hand (from the shoulder) and how free it is
  bw  the other hand lets go too and mirrors it    sh fi  shaka, fist"""
import sys, json, bpy
CH = 'd hx hz pp pr py sf ss st hn ht bp br by kn pull ax ay az aw bw sh fi'.split(); ZERO = dict.fromkeys(CH, 0.); ZERO.update(d=.74, kn=.55, ax=.45, ay=.15, az=.1)
def P(base=None, **k): p = dict(base or ZERO); p.update(k); return p
cruise = P(d=.742, hx=-.045, hz=.005, pp=-4, pr=3, py=12, sf=4, ss=-3, st=22, hn=-5, ht=28, kn=.52)
edge = P(cruise, d=.79, hx=-.085, hz=.075, pp=-10, pr=5, sf=-7, ss=-4, st=24, hn=-8, ht=34, kn=.36)
load = P(cruise, d=.60, hx=-.11, hz=-.05, pp=10, pr=9, sf=20, ss=-7, st=22, hn=-14, ht=14, kn=.75, pull=.35)
stretch = P(d=.842, hx=-.03, hz=.07, pp=-8, sf=-15, st=6, hn=-26, ht=4, bp=-20, br=9, kn=.25, pull=.9)
gather = P(d=.60, hx=0, hz=-.05, pp=8, sf=16, st=8, hn=-10, ht=10, bp=14, br=5, kn=.7, pull=.6)
flt = P(d=.655, hz=-.04, pp=5, sf=11, st=5, hn=-6, ht=12, bp=13, br=4, kn=.6, pull=.25)
tuck = P(d=.43, hz=-.10, pp=18, sf=34, st=20, hn=14, ht=48, bp=16, br=0, kn=.95, pull=.75)
ONCE, LOOP = 0, 1
MOVES = {
 # riding: small, slow, never still
 'cruise': (LOOP, [(0, cruise), (.9, P(cruise, d=.695, hx=-.02, hz=-.035, sf=11, ss=3, st=15, pr=-1, hn=1, ht=20, kn=.66)), (1.7, P(cruise, d=.765, hx=-.07, hz=.03, sf=-1, ss=-7, st=28, py=16, hn=-9, ht=38, kn=.42)), (2.7, P(cruise, d=.72, hx=-.03, hz=-.01, sf=7, ss=1, st=19, hn=-2, ht=24)), (3.7, P(cruise, d=.755, hx=-.065, hz=.02, sf=1, ss=-6, st=25, py=9, hn=-8, ht=34)), (4.6, cruise)]),
 'edge': (LOOP, [(0, edge), (.8, P(edge, d=.755, hz=.045, sf=0, ss=1, st=17, ht=28, kn=.46)), (1.7, P(edge, d=.812, hx=-.11, hz=.095, sf=-12, ss=-8, st=29, hn=-14, ht=40, kn=.28)), (2.7, P(edge, d=.775, hz=.06, sf=-3, ss=-1, st=21)), (3.6, edge)]),
 'flat': (LOOP, [(0, P(cruise, d=.68, hx=.035, sf=16, ss=5, st=28, ht=34, kn=.75)), (.8, P(cruise, d=.725, hx=.06, sf=9, ss=9, st=33, py=17, ht=40, kn=.62)), (1.6, P(cruise, d=.66, hx=.02, sf=20, ss=1, st=24, ht=30, kn=.85)), (2.4, P(cruise, d=.68, hx=.035, sf=16, ss=5, st=28, ht=34, kn=.75))]),
 # one hand on the bar: the other one hangs, floats out in the wind, or goes through the hair
 'hang': (LOOP, [(0, P(cruise, d=.75, sf=0, ss=-6, st=10, ht=30, ax=.30, ay=-.42, az=-.16, aw=1)), (1.1, P(cruise, d=.71, sf=7, ss=1, st=5, ht=22, ax=.38, ay=-.38, az=-.06, aw=1)), (2.2, P(cruise, d=.765, hz=.03, sf=-3, ss=-9, st=12, ht=38, ax=.26, ay=-.44, az=-.22, aw=1)), (3.4, P(cruise, d=.75, sf=0, ss=-6, st=10, ht=30, ax=.30, ay=-.42, az=-.16, aw=1))]),
 'wing': (LOOP, [(0, P(cruise, d=.755, hz=.03, sf=-5, ss=-10, st=2, hn=-10, ht=26, ax=.58, ay=.02, az=-.16, aw=1)), (.9, P(cruise, d=.72, hz=.0, sf=1, ss=-4, st=6, hn=-5, ht=20, ax=.56, ay=.16, az=-.10, aw=1)), (1.9, P(cruise, d=.78, hz=.05, sf=-9, ss=-14, st=-3, hn=-14, ht=34, ax=.60, ay=-.10, az=-.22, aw=1)), (3.0, P(cruise, d=.755, hz=.03, sf=-5, ss=-10, st=2, hn=-10, ht=26, ax=.58, ay=.02, az=-.16, aw=1))]),
 'flick': (ONCE, [(0, P(cruise, ax=.35, ay=-.1, az=.2, aw=.2)), (.35, P(cruise, sf=6, st=8, hn=14, ht=6, ax=-.10, ay=.33, az=.16, aw=1)), (.60, P(cruise, sf=2, st=8, hn=2, ht=2, ax=-.12, ay=.41, az=.04, aw=1)), (.95, P(cruise, d=.765, sf=-6, ss=-6, st=10, hn=-20, ht=10, ax=-.06, ay=.34, az=-.14, aw=1)), (1.25, P(cruise, sf=-4, ss=-8, st=14, hn=-14, ht=34, ax=.45, ay=.18, az=-.20, aw=1)), (1.7, P(cruise, ax=.40, ay=-.30, az=.0, aw=.3)), (1.9, cruise)]),
 # laid right out over the water with the back hand trailing in it
 'soul': (LOOP, [(0, P(edge, d=.80, hx=-.08, hz=.05, pp=-10, sf=-6, ss=-16, st=-10, hn=2, ht=-14, kn=.34, aw=1)), (1.2, P(edge, d=.825, hx=-.10, hz=.07, pp=-13, sf=-11, ss=-21, st=-15, hn=-4, ht=-24, kn=.26, aw=1)), (2.3, P(edge, d=.79, hx=-.07, hz=.04, pp=-9, sf=-4, ss=-14, st=-8, hn=4, ht=8, kn=.38, aw=1)), (3.5, P(edge, d=.80, hx=-.08, hz=.05, pp=-10, sf=-6, ss=-16, st=-10, hn=2, ht=-14, kn=.34, aw=1))]),
 'shaka': (LOOP, [(0, P(cruise, d=.75, sf=-3, ss=-8, st=-2, hn=-6, ht=-8, ax=.36, ay=.20, az=.14, aw=1, sh=1)), (.5, P(cruise, d=.725, sf=0, ss=-5, st=-4, hn=2, ht=-16, ax=.40, ay=.26, az=.10, aw=1, sh=1)), (1.0, P(cruise, d=.765, sf=-5, ss=-10, st=0, hn=-8, ht=-4, ax=.34, ay=.17, az=.18, aw=1, sh=1)), (1.5, P(cruise, d=.75, sf=-3, ss=-8, st=-2, hn=-6, ht=-8, ax=.36, ay=.20, az=.14, aw=1, sh=1))]),
 # riding away from a good one
 'claim': (ONCE, [(0, P(cruise, d=.66, sf=16)), (.16, P(cruise, d=.60, sf=24, hn=12, ax=.30, ay=-.10, az=.26, aw=1, bw=1, fi=1)), (.40, P(cruise, d=.835, hz=.05, pp=-8, sf=-15, st=6, hn=-26, ht=6, ax=.36, ay=.50, az=.02, aw=1, bw=1, fi=1, kn=.35)), (.75, P(cruise, d=.79, hz=.05, pp=-6, sf=-13, st=10, ss=-5, hn=-24, ht=12, ax=.42, ay=.45, az=-.05, aw=1, bw=1, fi=1)), (1.1, P(cruise, d=.825, hz=.055, pp=-8, sf=-16, st=2, ss=5, hn=-26, ht=0, ax=.38, ay=.50, az=-.02, aw=1, bw=1, fi=1)), (1.6, P(cruise, d=.78, hz=.03, sf=-8, st=12, hn=-14, ht=20, ax=.55, ay=.25, az=.0, aw=1, bw=1, fi=.2)), (2.0, P(cruise, d=.75, ax=.35, ay=-.05, az=.30, aw=.3, bw=.1)), (2.2, cruise)]),
 'pump': (ONCE, [(0, P(cruise, d=.68, sf=12)), (.18, P(cruise, d=.70, sf=6, st=4, ss=-4, hn=4, ax=.24, ay=.32, az=.22, aw=1, fi=1)), (.36, P(cruise, d=.60, sf=24, st=16, ss=6, hn=16, ax=.22, ay=-.20, az=.24, aw=1, fi=1)), (.62, P(cruise, d=.74, sf=2, st=0, ss=-6, hn=-6, ax=.24, ay=.36, az=.18, aw=1, fi=1)), (.80, P(cruise, d=.60, sf=26, st=18, ss=8, hn=18, ax=.20, ay=-.24, az=.24, aw=1, fi=1)), (1.2, P(cruise, d=.77, sf=-6, st=12, hn=-14, ht=30, ax=.34, ay=-.32, az=-.05, aw=1, fi=.3)), (1.6, cruise)]),
 'arms': (ONCE, [(0, P(cruise, d=.68, sf=12)), (.30, P(cruise, d=.80, hz=.06, pp=-9, sf=-14, ss=-6, st=4, hn=-20, ht=8, ax=.60, ay=.06, az=-.08, aw=1, bw=1, kn=.35)), (.9, P(cruise, d=.83, hz=.08, pp=-12, sf=-18, ss=-10, st=0, hn=-28, ht=4, ax=.60, ay=.14, az=-.18, aw=1, bw=1, kn=.30)), (1.5, P(cruise, d=.80, hz=.06, pp=-9, sf=-13, ss=2, st=6, hn=-20, ht=14, ax=.60, ay=.02, az=-.10, aw=1, bw=1, kn=.35)), (2.0, P(cruise, ax=.40, ay=-.1, az=.28, aw=.3, bw=.1)), (2.2, cruise)]),
 'load': (ONCE, [(0, cruise), (.18, P(load, d=.66, sf=13)), (.55, load), (1.2, P(load, d=.575, sf=23, hx=-.125, hn=-20, pull=.45))]),
 # leaving the water: push off through both legs, then the knees come up and the kite takes over
 'pop': (ONCE, [(0, P(load, d=.62, bp=0)), (.07, P(stretch, d=.80, sf=-4, bp=-8)), (.15, stretch), (.26, P(stretch, d=.80, sf=-9, bp=-10, hn=-22)), (.46, gather), (.75, flt)]),
 'lift': (ONCE, [(0, P(edge, d=.80)), (.16, P(stretch, d=.835, sf=-8, bp=-14, pull=.3)), (.42, P(gather, d=.66)), (.8, flt)]),
 # hanging under the kite: legs swing slowly, eyes on the kite, then on the water
 'float': (LOOP, [(0, flt), (.9, P(flt, d=.625, bp=17, br=8, st=8, ss=3, hx=.02, ht=18)), (1.9, P(flt, d=.67, bp=10, br=1, st=2, sf=9, ht=6, hn=-12)), (2.9, P(flt, d=.64, bp=15, br=-3, by=5, st=6, ss=-3, hx=-.02, ht=14)), (3.8, flt)]),
 # the same hang with a signature: one arm thrown back, the board poked out in front, or laid back flat
 'floatOne': (LOOP, [(0, P(flt, d=.72, hz=-.06, pp=-8, sf=-8, ss=-14, st=-20, hn=-12, ht=20, bp=-4, br=10, kn=.45, pull=.4, ax=.68, ay=-.17, az=-.20, aw=1)), (.85, P(flt, d=.68, hz=-.05, pp=-4, sf=-2, ss=-10, st=-15, hn=-8, ht=28, bp=4, br=15, kn=.55, pull=.4, ax=.64, ay=-.34, az=-.02, aw=1)), (1.75, P(flt, d=.75, hz=-.07, pp=-11, sf=-12, ss=-17, st=-24, hn=-16, ht=14, bp=-9, br=7, kn=.4, pull=.4, ax=.67, ay=.03, az=-.28, aw=1)), (2.6, P(flt, d=.72, hz=-.06, pp=-8, sf=-8, ss=-14, st=-20, hn=-12, ht=20, bp=-4, br=10, kn=.45, pull=.4, ax=.68, ay=-.17, az=-.20, aw=1))]),
 'floatPoke': (LOOP, [(0, P(flt, d=.76, hx=.05, hz=-.10, pp=10, sf=16, ss=10, st=12, hn=4, ht=26, bp=30, br=-14, by=14, kn=.35, pull=.6)), (1.1, P(flt, d=.72, hx=.03, hz=-.08, pp=8, sf=13, ss=6, st=16, hn=0, ht=32, bp=24, br=-20, by=20, kn=.45, pull=.6)), (2.3, P(flt, d=.78, hx=.06, hz=-.11, pp=12, sf=19, ss=13, st=9, hn=6, ht=20, bp=35, br=-10, by=10, kn=.3, pull=.6)), (3.4, P(flt, d=.76, hx=.05, hz=-.10, pp=10, sf=16, ss=10, st=12, hn=4, ht=26, bp=30, br=-14, by=14, kn=.35, pull=.6))]),
 'floatLay': (LOOP, [(0, P(flt, d=.79, hz=.03, pp=-20, pr=6, sf=-12, ss=-8, st=14, hn=-20, ht=16, bp=-22, br=12, by=-8, kn=.3, pull=.7)), (1.2, P(flt, d=.76, hz=.02, pp=-16, pr=2, sf=-8, ss=-4, st=10, hn=-16, ht=24, bp=-17, br=17, by=-4, kn=.4, pull=.7)), (2.4, P(flt, d=.81, hz=.04, pp=-23, pr=9, sf=-15, ss=-11, st=17, hn=-22, ht=10, bp=-26, br=8, by=-11, kn=.25, pull=.7)), (3.6, P(flt, d=.79, hz=.03, pp=-20, pr=6, sf=-12, ss=-8, st=14, hn=-20, ht=16, bp=-22, br=12, by=-8, kn=.3, pull=.7))]),
 'yank': (ONCE, [(0, P(flt, d=.72, sf=0, pull=.7)), (.22, P(d=.835, hz=-.11, pp=-14, sf=-13, hn=-20, bp=-26, br=7, kn=.3, pull=1)), (.7, P(d=.80, hz=-.09, pp=-9, sf=-7, hn=-16, bp=-17, br=2, kn=.4, pull=.8))]),
 # rotations: the head and shoulders go first, the hips follow, tuck, look for the water, open
 'throwBack': (ONCE, [(0, P(flt, st=0, ht=0)), (.10, P(flt, d=.72, sf=-9, st=30, ss=12, ht=58, hn=-12, br=12, pull=.6)), (.26, P(tuck, d=.56, sf=16, st=34, ss=14, ht=66, br=8)), (.46, tuck)]),
 'throwFront': (ONCE, [(0, P(flt, st=0, ht=0)), (.10, P(flt, d=.70, sf=24, st=-24, ss=-12, ht=-46, hn=22, br=-14, pull=.6)), (.26, P(tuck, d=.54, sf=40, st=-28, ht=-52, hn=24, br=-8)), (.46, P(tuck, st=-20, ht=-46, sf=40, hn=20))]),
 'tuckBack': (LOOP, [(0, tuck), (.5, P(tuck, d=.445, ht=56, sf=32)), (1., tuck)]),
 'tuckFront': (LOOP, [(0, P(tuck, st=-20, ht=-46, sf=40, hn=20)), (.5, P(tuck, d=.44, st=-22, ht=-52, sf=42, hn=22)), (1., P(tuck, st=-20, ht=-46, sf=40, hn=20))]),
 'spin': (ONCE, [(0, P(flt)), (.12, P(flt, d=.62, st=40, py=8, ht=62, sf=14, pull=.6)), (.32, P(flt, d=.53, st=30, py=16, ht=58, sf=20, bp=10, kn=.6, pull=.8)), (.7, P(flt, d=.54, st=24, py=14, ht=52, sf=18, kn=.6, pull=.7))]),
 # grabs: pull the board up into the hand, then tweak it
 'Indy': (ONCE, [(0, flt), (.22, P(d=.46, pp=16, sf=36, ss=-16, st=-16, hn=16, ht=22, bp=20, kn=.95, pull=.5)), (.5, P(d=.47, hx=.03, pp=16, sf=33, ss=-20, st=-18, hn=4, ht=36, bp=22, br=17, kn=.9, pull=.5)), (1., P(d=.465, hx=.04, pp=15, sf=32, ss=-21, st=-18, hn=0, ht=40, bp=24, br=21, by=6, kn=.9, pull=.5))]),
 'Tail grab': (ONCE, [(0, flt), (.24, P(d=.50, hx=-.05, pp=8, sf=22, ss=-28, st=-24, ht=10, bp=8, br=-22, kn=.9, pull=.5)), (.55, P(d=.52, hx=-.09, pp=6, pr=-8, sf=17, ss=-32, st=-26, hn=-6, ht=44, bp=4, br=-37, kn=.8, pull=.5)), (1., P(d=.525, hx=-.10, pp=5, pr=-9, sf=15, ss=-33, st=-26, hn=-8, ht=48, bp=2, br=-40, kn=.8, pull=.5))]),
 'Stalefish': (ONCE, [(0, flt), (.24, P(d=.47, hz=.04, pp=-4, sf=16, ss=-22, st=-34, hn=4, ht=26, bp=-16, kn=1., pull=.5)), (.55, P(d=.47, hz=.08, pp=-12, sf=6, ss=-25, st=-38, hn=-10, ht=44, bp=-32, br=9, kn=1., pull=.5)), (1., P(d=.47, hz=.085, pp=-13, sf=4, ss=-26, st=-39, hn=-12, ht=48, bp=-35, br=11, kn=1., pull=.5))]),
 'Melon': (ONCE, [(0, flt), (.24, P(d=.47, hz=.04, pp=-2, sf=18, ss=22, st=26, hn=8, ht=8, bp=-15, kn=1., pull=.5)), (.55, P(d=.47, hz=.08, pp=-11, sf=8, ss=24, st=30, hn=-6, ht=-10, bp=-30, br=-12, kn=1., pull=.5)), (1., P(d=.47, hz=.085, pp=-12, sf=6, ss=25, st=31, hn=-8, ht=-14, bp=-33, br=-15, kn=1., pull=.5))]),
 'Mute': (ONCE, [(0, flt), (.22, P(d=.46, pp=16, sf=36, ss=17, st=16, hn=16, ht=18, bp=20, kn=.95, pull=.5)), (.5, P(d=.465, hx=-.03, pp=16, sf=33, ss=20, st=22, hn=4, ht=-20, bp=22, br=-13, by=16, kn=.9, pull=.5)), (1., P(d=.46, hx=-.035, pp=15, sf=32, ss=21, st=24, hn=0, ht=-28, bp=23, br=-16, by=21, kn=.9, pull=.5))]),
 'Nose grab': (ONCE, [(0, flt), (.24, P(d=.50, hx=.05, pp=8, sf=22, ss=28, st=20, ht=30, bp=8, br=22, kn=.9, pull=.5)), (.55, P(d=.52, hx=.09, pp=6, pr=8, sf=17, ss=32, st=22, hn=6, ht=40, bp=4, br=36, kn=.8, pull=.5)), (1., P(d=.525, hx=.10, pp=5, pr=9, sf=15, ss=33, st=22, hn=4, ht=44, bp=2, br=39, kn=.8, pull=.5))]),
 'boardOff': (ONCE, [(0, tuck), (.3, P(d=.60, pp=-6, sf=8, ss=-6, st=-14, hn=6, ht=-18, kn=.5, pull=.5)), (.8, P(d=.62, pp=-12, sf=-4, ss=-8, st=-18, hn=-12, ht=-22, kn=.5, pull=.4))]),
 # board in the hand and a full turn: long body to start, then pulled in tight round the board, long again before the feet go back in
 'offSpin': (ONCE, [(0, P(d=.62, pp=-10, sf=0, ss=-8, st=-16, hn=-8, ht=-20, kn=.5, pull=.4)), (.16, P(d=.72, pp=-4, sf=-8, ss=-14, st=34, hn=-6, ht=60, kn=.35, pull=.7)), (.5, P(d=.50, pp=10, sf=20, ss=-6, st=26, hn=6, ht=56, kn=.35, pull=.9)), (.95, P(d=.56, pp=2, sf=10, ss=-4, st=10, hn=10, ht=34, kn=.45, pull=.7)), (1.3, P(d=.64, pp=-8, sf=2, ss=-6, st=-8, hn=14, ht=4, kn=.5, pull=.5))]),
 # a roll thrown on the way down: no float, everything snaps in, eyes straight back to the water
 'late': (ONCE, [(0, P(flt, d=.70, sf=-4)), (.09, P(flt, d=.78, sf=-13, st=36, ss=16, ht=64, hn=-16, br=16, pull=.7)), (.24, P(tuck, d=.40, sf=40, st=30, ss=8, ht=62, hn=20, kn=1., pull=1)), (.60, P(tuck, d=.39, sf=42, st=20, ht=54, hn=26, kn=1., pull=1)), (.95, P(tuck, d=.52, sf=22, st=16, ht=40, hn=30, pull=.6))]),
 # the kite pulls from the other side: the body is whipped round and stretched before the legs can come back under it
 'contra': (ONCE, [(0, P(flt, d=.66, pull=.8)), (.20, P(d=.84, hx=-.08, hz=-.14, pp=-18, pr=-9, sf=-19, ss=-15, st=-24, hn=-24, ht=-20, bp=-32, br=-14, kn=.25, pull=1)), (.55, P(d=.79, hx=-.05, hz=-.12, pp=-12, pr=-5, sf=-10, ss=-9, st=-14, hn=-14, ht=-8, bp=-20, br=-8, kn=.35, pull=.9)), (1.1, P(d=.70, hz=-.06, pp=-2, sf=4, ss=-2, st=0, hn=2, ht=10, bp=-4, kn=.45, pull=.6))]),
 # handle pass: bar to the hip and chest proud, eyes away over the shoulder, knees up while it goes round the back, then catch and open up for the water
 'pass': (ONCE, [(0, P(flt, d=.66, pull=1)), (.12, P(d=.70, pp=-8, sf=-7, st=26, ss=6, hn=-4, ht=62, kn=.35, pull=1)), (.38, P(d=.50, pp=-4, sf=-11, st=10, ss=0, hn=4, ht=60, bp=10, kn=.30, pull=1)), (.58, P(d=.48, pp=-2, sf=-9, st=12, ss=-5, hn=8, ht=54, bp=12, kn=.30, pull=1)), (.95, P(flt, d=.72, sf=2, st=8, hn=10, ht=20, kn=.40, pull=.6))]),
 # coming down: legs reach for the water, board flat and pointing where you go, then sink through the knees and stand up again
 'spot': (ONCE, [(0, flt), (.25, P(d=.755, hz=.0, pp=2, sf=9, st=16, hn=24, ht=30, bp=5, br=7, kn=.5, pull=.3)), (.55, P(d=.815, hz=.02, pp=-2, sf=5, st=18, hn=30, ht=34, bp=1, br=6, kn=.45, pull=.35))]),
 'absorb': (ONCE, [(0, P(d=.80, sf=6, st=16, hn=22, ht=30, kn=.5)), (.10, P(d=.52, hx=-.05, hz=-.10, pp=14, sf=30, st=14, hn=6, ht=26, kn=.9)), (.19, P(d=.455, hx=-.06, hz=-.12, pp=16, sf=35, st=14, hn=-6, ht=26, kn=1.)), (.40, P(d=.58, hx=-.05, hz=-.05, pp=9, sf=20, st=16, hn=-6, ht=28, kn=.85)), (.66, P(d=.765, hx=-.05, hz=.01, pp=1, sf=4, st=18, ht=30)), (.95, cruise)]),
 # turning round: sit back over the tail as the board slides, let it stop, swing the hips through and stand up on the other side
 'slide': (ONCE, [(0, cruise), (.30, P(cruise, d=.62, hx=-.12, hz=-.10, pp=8, sf=20, st=2, ht=0, hn=-8)), (.75, P(cruise, d=.56, hx=-.05, hz=-.13, pp=10, sf=25, st=-6, ht=-16, hn=-14, kn=.8))]),
 'swing': (ONCE, [(0, P(cruise, d=.55, hx=.06, hz=-.13, pp=10, sf=25, st=-20, ht=-10, hn=-10, kn=.85)), (.28, P(cruise, d=.60, hx=.0, hz=-.08, sf=19, st=10, ht=30, kn=.75)), (.70, P(cruise, d=.76, hx=-.06, hz=.01, sf=5, st=20, ht=34)), (1.05, cruise)]),
 'rise': (ONCE, [(0, P(d=.40, hx=-.10, hz=-.30, pp=-8, sf=26, st=6, hn=-22, kn=1., pull=.2)), (.28, P(d=.45, hx=-.09, hz=-.20, pp=8, sf=30, st=8, hn=-24, kn=1., pull=.7)), (.62, P(d=.64, hx=-.08, hz=-.03, pp=4, sf=14, st=14, hn=-10, ht=16, kn=.7, pull=.5)), (1.0, P(d=.785, hx=-.07, hz=.03, sf=1, st=18, ht=28)), (1.35, cruise)]),
 'wobble': (ONCE, [(0, P(d=.52, sf=30, st=10, pp=12, kn=.9, aw=1, ax=.62, ay=.18, az=.10)), (.16, P(d=.60, hx=.06, sf=16, ss=20, st=-14, pr=8, ht=10, hn=16, kn=.8, aw=1, ax=.66, ay=.42, az=-.05)), (.38, P(d=.56, hx=-.08, sf=24, ss=-18, st=22, pr=-7, ht=24, hn=12, kn=.9, aw=1, ax=.60, ay=.05, az=.30)), (.62, P(d=.64, hx=.02, sf=12, ss=8, st=8, ht=26, kn=.7, aw=.7, ax=.55, ay=.22, az=.1)), (.95, cruise)]),
 'swim': (LOOP, [(0, P(d=.58, pp=-20, sf=22, hn=-26, kn=.8, bp=10)), (1.1, P(d=.52, pp=-16, sf=26, hn=-24, st=8, kn=.9, bp=18)), (2.2, P(d=.58, pp=-20, sf=22, hn=-26, kn=.8, bp=10))]),
}
def bake(keys, loop):
    act = bpy.data.actions.new('m'); ob = bpy.data.objects.new('m', None); ob.animation_data_create(); ob.animation_data.action = act; T = keys[-1][0]; n = max(2, int(round(T * 30)) + (0 if loop else 1)); out = []
    for c in CH: ob[c] = 0.
    for c in CH:
        for t, p in keys: ob[c] = float(p[c]); ob.keyframe_insert(data_path=f'["{c}"]', frame=t * 30)
    curves = act.fcurves if hasattr(act, 'fcurves') else act.layers[0].strips[0].channelbags[0].fcurves
    for f in curves:
        for k in f.keyframe_points: k.interpolation = 'BEZIER'; k.handle_left_type = k.handle_right_type = 'AUTO_CLAMPED'
        if loop: f.modifiers.new('CYCLES')
        f.update()
    F = {f.data_path[2:-2]: f for f in curves}
    for i in range(n): out.append([round(F[c].evaluate(i), 4 if c[0] in 'dh' and len(c) < 3 or c in ('kn', 'pull') or c[0] == 'a' else 2) for c in CH])
    return out
if __name__ == '__main__':
    R = {n: {'loop': bool(l), 'k': bake(k, l)} for n, (l, k) in MOVES.items()}
    open(sys.argv[1], 'w').write('// Kite moves animated in Blender (blender/kite_moves.py), 30 frames a second. One row per frame, one number per channel.\nexport const CHANNELS = ' + json.dumps(CH) + ';\nexport const MOVES = {\n' + ',\n'.join(f'{json.dumps(n)}: {json.dumps(m, separators=(",", ":"))}' for n, m in R.items()) + '\n};\n'); print({n: len(m['k']) for n, m in R.items()})
