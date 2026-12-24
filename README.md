# Levante

A big air kitesurfing game for the browser. No build step: serve this folder and open `index.html`.

- `src/sim/` physics (kite, rider, waves, wind, the beach and jetties in `spot.js`, trick names and scoring; `turns.js` watches each transition), no graphics, runs in Node
- `src/render/` sea, sky, shore, rider, kite, spray, finishing effects
- `src/render/moves.js` directs the kite moves
- `src/render/motion.js` plays and blends recorded movement; `tools/motion.html` shows every move
- `src/render/life.js` people, jetties, beach bar, parasols
- `src/social.js` how people on the beach react to you, `src/goals.js` the challenges
- `src/days.js` the three wind days, `src/render/marks.js` boat, buoys and sandbar
- `src/render/sealife.js` flying fish, whales, shoals and jellyfish, now and then
- `src/map.js` mini map and trick history
- `src/camera.js` camera, `src/main.js` game flow, `src/hud.js`, `src/tutorial.js`, `src/replay.js`, `src/audio.js`, `src/input.js`
- `tools/pack-models.mjs` turns `assets/*.glb` into the smaller `.glb.js` files the page loads; run it after rebuilding a model
- `blender/` scripts that build the models in `assets/` (`rider.py`, `gear.py`, `people.py`) and fit recorded movement to our skeleton (`motion.py`, needs the CMU recordings) and animate the kite moves (`kite_moves.py`); `tools/` sky baker and screenshot helper
- `node --test test/sim.test.mjs` physics and tricks; `node test/play.cjs OUTDIR free|learn|heat|map|beach|cue|camera|views|menu|live|turns|jetty|people|gear|ball|goals|days|newtricks|sealife` plays the real page

## Controls

- Mouse: the bar. Left and right steer the kite, towards you adds power
- `A` `D` turn the board, `S` climbs upwind, `W` bears away. The board holds the course you leave it on
- `Space` pops. In the air: `S` `W` roll, `A` `D` spin, `Q` `E` grab, `F` board-off (with `A` `D`: spin with the board in your hand), `X` handle pass on Pro
- Loops: keep steering the way you sent the kite for a megaloop. Send it briefly and steer the other way for a contraloop
- On the beach: `W` runs, `S` steps back, `A` `D` turn, `Space` jumps. In the air tap `W` `S` to flip, `A` `D` to spin, hold `Q` tuck, `E` star, `F` dive. Run off a jetty to do it into the water
- `G` puts the kite and board down and picks them up. `E` talks, high fives, dances, plays ball or climbs the ladder
- `T` or a click on the map: trick history. `M` map, `C` camera, `V` replay, `Esc` pause

The board only leaves the water on a pop, when the kite lifts the rider, or off a really big wave.
