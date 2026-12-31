# Credits and licences

| What | Where it came from | Licence |
|---|---|---|
| three.js r187 (`vendor/three.*.js`, `GLTFLoader.js`, `BufferGeometryUtils.js`, `SkeletonUtils.js`) | threejs.org | MIT, see `vendor/LICENSE.txt`. Import paths changed to local files. |
| Human body mesh, body shapes, bone weights and skeleton used for the rider and the people on the beach | MakeHuman base mesh and targets | CC0 |
| Skin colour, muscles and skin relief | MakeHuman community asset packs Skins 01 and 02: "light skin male bronze" and "light skin female bronze" by Margaret Toigo, "male african middleage" and "Aksel" by Mindfront, "old eurasian male" by OnlyTheGhosts, "midtoned female" by callharvey3d, "middle aged eurasian female" by OnlyTheGhosts, "light skin male freckles" by Margaret Toigo | CC0 |
| Shape of the rider's face and its expressions (`blender/scanface.py`): a mix of 60 scanned variations and 30 scanned expressions, laid over the MakeHuman mesh. It is nobody in particular | [ICT-FaceKit](https://github.com/ICT-VGL/ICT-FaceKit), USC Institute for Creative Technologies, light stage face scans | MIT, notice below |
| Eyebrows and eyelashes of the people on the beach | MakeHuman community asset packs Eyebrows 01 and Eyelashes 01, by Mindfront | CC0 |
| Lettering on shirts and caps (`prints.webp`), drawn with Pacifico, Shrikhand, Bebas Neue (SIL Open Font License) and Permanent Marker (Apache 2.0). The brands are made up | Google Fonts | OFL, Apache 2.0 |
| Face movements of the people on the beach | MakeHuman Faceunits 01, contributed by Mika Suominen | CC0 |
| Props in the kite shop: cash register, boombox, stools, plants, pots, hats, life ring, baskets, clock, barrel and more (`assets/shop.js`, `shop_tex.webp`) | Poly Haven: CashRegister_01, boombox, bar_chair_round_01, potted_plant_04, pachira_aquatica_01, calathea_orbifolia_01, planter_pot_clay, fishermans_hat, life_jacket, lifebuoy, bronze_shark_statue, Ukulele_01, wicker_basket_01, wicker_basket_02, wall_clock, metal_toolbox, tire_pump, plastic_crate_02, lambis_shell, round_spectacles, vintage_suitcase, modified_thermos, wine_barrel_01 | CC0 |
| Wood, iron and cloth in the kite shop (`shop_tex.webp`) | Poly Haven: green_rough_planks, white_planks_clean, raw_plank_wall, oak_veneer_01, wood_table_worn, wood_floor_worn, weathered_planks, corrugated_iron_03, cotton_jersey, hessian_230, wood_peeling_paint_weathered | CC0 |
| Lettering in the kite shop (`shop_art.webp`), drawn with Pacifico, Shrikhand, Bebas Neue (SIL Open Font License), Permanent Marker and Rock Salt (Apache 2.0) | Google Fonts | OFL, Apache 2.0 |
| Ground, wood and thatch photos behind `hills_*`, `sand`, `grass`, `wood` and `thatch` in `assets/` | Poly Haven: Damp Sand, Withered Grass, Sparse Grass, Dry Ground 01, Aerial Rocks 02, Old Planks 02, Reed Roof 04 | CC0 |
| Ground photos behind `hills_dakhla*`, `hills_capetown*`, `hills_lemorne*` and `hills_hoodriver*` | Poly Haven: Dense Sand, Aerial Beach 01, Sandstone Cracks, Withered Grass, Sparse Grass, Aerial Rocks 04, Aerial Grass Rock, Dry Ground 01, Rock Face 04, Forest Ground 04 | CC0 |
| Vest, shorts, harness, helmet, beach clothes, hair, kite, board, bar, all textures and logos | Built by the scripts in `blender/` | Made for this game |
| Recorded human movement (`assets/motion.js`): walking, running, jumping, flips, falls, talking, dancing and more | Carnegie Mellon University motion-capture library. The data used in this project was obtained from mocap.cs.cmu.edu; the database was created with funding from NSF EIA-0196217. BVH conversion by Bruce Hahne | Free for research and commercial projects; the raw recordings may not be resold |
| Kite moves (`assets/moves.js`) | Animated in Blender, `blender/kite_moves.py` | Made for this game |
| Sky panoramas (`assets/sky.jpg`, `sky_light.jpg`, `sky_storm.jpg`) | Rendered by `tools/sky.html` (all of them: `tools/skies.sh`) | Made for this game |
| AgX tone curve in `src/render/post.js` | Polynomial fit published by Benjamin Wrensch, after Troy Sobotka's AgX | MIT |
| Lettering on the kite and vest | Drawn with DejaVu Sans Bold (as pixels, no font file included) | Bitstream Vera licence |
| Sound | Generated in code, `src/audio.js` | Made for this game |

No artwork or code was taken from the games that inspired the camera and lighting.

## Sounds

The voices were made with [Kokoro](https://github.com/hexgrad/kokoro), a free voice model (Apache 2.0), by `tools/voices.py`. Nobody was recorded and no real person is imitated.

The effects in `assets/sfx.mp3` come from Freesound, by way of the ESC-50 collection, which lists the licence of every clip. `tools/sfx.py` cuts them.

| Recording | By | Licence |
|---|---|---|
| [CFX-20130331-UK-DorsetSeaBeach02.wav](https://freesound.org/people/Carlvus/sounds/182613/) | Carlvus on Freesound | CC0 |
| [sea waves atmo.wav](https://freesound.org/people/monotraum/sounds/208810/) | monotraum on Freesound | CC0 |
| [Dock,Wood,Creak,Water,Laping.wav](https://freesound.org/people/Filipe%20Chagas/sounds/91912/) | Filipe Chagas on Freesound | CC0 |
| [Creaking pier](https://freesound.org/people/morosopher/sounds/191497/) | morosopher on Freesound | CC0 |
| [111224_04 wind.WAV](https://freesound.org/people/toiletrolltube/sounds/179496/) | toiletrolltube on Freesound | CC0 |
| [roaring wind.aiff](https://freesound.org/people/klangfabrik/sounds/117773/) | klangfabrik on Freesound | CC0 |
| [Wind With Rigging.flac](https://freesound.org/people/Benboncan/sounds/134699/) | Benboncan on Freesound | CC BY 3.0, cut, filtered and looped |
| [unlocki door to mod rain.wav](https://freesound.org/people/cognito%20perceptu/sounds/17367/) | cognito perceptu on Freesound | CC0 |
| [pouring_water_4.wav](https://freesound.org/people/vibe_crc/sounds/51433/), [pouring_water_6.wav](https://freesound.org/people/vibe_crc/sounds/51436/) | vibe_crc on Freesound | CC0 |
| [clapping.wav](https://freesound.org/people/Clagnut/sounds/149465/) | Clagnut on Freesound | CC0 |
| [cheering and clapping crowd 1](https://freesound.org/people/AlaskaRobotics/sounds/221568/), [cheering and clapping crowd 2](https://freesound.org/people/AlaskaRobotics/sounds/221567/) | AlaskaRobotics on Freesound | CC0 |
| [Small Crowd Clapping 2](https://freesound.org/people/snakebarney/sounds/138114/) | snakebarney on Freesound | CC0 |
| [Lightening.wav](https://freesound.org/people/chrscrwfrd18/sounds/156999/), [Thunder.wav](https://freesound.org/people/chrscrwfrd18/sounds/156993/) | chrscrwfrd18 on Freesound | CC0 |
| [20120202 Bangkok Thunderstorm](https://freesound.org/people/kijjaz/sounds/144891/) | kijjaz on Freesound | CC0 |
| [Water splash 2.wav](https://freesound.org/people/Adam_N/sounds/164593/), [Water splash 3.wav](https://freesound.org/people/Adam_N/sounds/164592/), [Water splash 1.wav](https://freesound.org/people/Adam_N/sounds/164594/), [Water splash 6.wav](https://freesound.org/people/Adam_N/sounds/164595/) | Adam_N on Freesound | CC0 |
| [Splashing Water.wav](https://freesound.org/people/rafael45/sounds/241846/) | rafael45 on Freesound | CC0 |
| [footsteps wet snow.wav](https://freesound.org/people/lwdickens/sounds/263501/) | lwdickens on Freesound | CC0 |
| [footsteps on wood](https://freesound.org/people/Mydo1/sounds/198962/) | Mydo1 on Freesound | CC0 |
| [Wet Footsteps in Small Shower Cabin.wav](https://freesound.org/people/RutgerMuller/sounds/51147/) | RutgerMuller on Freesound | CC0 |
| [Clap.mp3](https://freesound.org/people/therabidfrog/sounds/76408/) | therabidfrog on Freesound | CC0 |
| [laugh5_woman.wav](https://freesound.org/people/sagetyrtle/sounds/72695/) | sagetyrtle on Freesound | CC0 |
| [FemaleLaughing.wav](https://freesound.org/people/morningfrost/sounds/118487/) | morningfrost on Freesound | CC0 |
| [Laughing Man](https://freesound.org/people/scottemoil/sounds/263775/) | scottemoil on Freesound | CC0 |
| [breath.wav](https://freesound.org/people/UncleSigmund/sounds/30709/) | UncleSigmund on Freesound | CC0 |

## ICT-FaceKit

The rider's face is derived from ICT-FaceKit, which comes with this notice:

> MIT License
>
> Copyright (c) 2020 USC Institute for Creative Technologies
>
> Permission is hereby granted, free of charge, to any person obtaining a copy
> of this software and associated documentation files (the "Software"), to deal
> in the Software without restriction, including without limitation the rights
> to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all
> copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
> IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
> FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
> AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
> LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
> OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
> SOFTWARE.
