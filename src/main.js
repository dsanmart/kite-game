// Game flow: menu, lesson, free ride, heat, pause, replay. The simulation, the picture and the sound live in their own files.
import { Sim, emptyInput } from './sim/rider.js';
import { judge, judgeTurn, judgeLeap, ground, heat, kind, HEAT } from './sim/tricks.js';
import { World, loadAssets, QUALITY, STYLES } from './scene.js';
import { Input } from './input.js';
import { snap } from './state.js';
import { Hud } from './hud.js';
import { Sound } from './audio.js';
import { Tutorial, Tips } from './tutorial.js';
import { MiniMap, TrickLog } from './map.js';
import { SPOT, spotId, setSpot, toBridge, shoreLine, pierAt, shopAt, inShop, bargeAt } from './sim/spot.js';
import { Replay } from './replay.js';
import { Ghost } from './ghost.js';
import { DAYS, dayAt } from './days.js';
import { SPOTS, SPOT0 } from './spots.js';
import { aim } from './render/common.js';
import { guess, GpuTimer, verdict } from './quality.js';
import { Goals, here } from './goals.js';
import { Social } from './social.js';
import { Shop } from './shop.js';
import { RIDER, LOCAL, voiceOf } from './lines.js';
import { DEFAULT, tidy, specs, KITES, BOARDS, HARNESSES } from './gear.js';
const $ = id => document.getElementById(id), KEY = 'levante-1';
const store = { load() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }, save(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch { /* private window: play on without saving */ } } };
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const saved = store.load(), set = { sens: 1, wind: 30, kite: 9, wave: 1, vol: .8, voice: .9, music: 0, qual: 'auto', blur: !calm, shake: !calm, ghost: true, level: 'rookie', board: 'auto', day: 'levante', style: 'sunset', head: 'hair', glasses: 'on', ...saved.set }, best = { jump: 0, heat: 0, trick: 0, trickName: '', ...saved.best };
if (saved.set && !saved.v && set.qual === 'medium') set.qual = 'auto';   // before there was an automatic setting
set.gear = tidy(set.gear); if (!QUALITY[set.qual]) set.qual = 'auto'; if (!QUALITY[set.auto]) set.auto = guess(); const level = () => set.qual === 'auto' ? set.auto : set.qual; const keep = () => store.save({ set, best, v: 2 });
// the best jump and heat of each spot. Tarifa keeps the ones from before there were others
const rec = () => spotId === SPOT0 ? best : ((best.at ||= {})[spotId] ||= { jump: 0, heat: 0 });
const goals = new Goals(best, w => { keep(); goal(); hud.pop(`Challenge done: ${w[1]}`, `${goals.count} of ${here().length}`); sound.tone(659, .5, .05); sound.tone(988, .6, .04, .1); });
const input = new Input(), hud = new Hud(), sound = new Sound(), social = new Social(goals, sound), replay = new Replay(), ghost = new Ghost(), map = new MiniMap(), log = new TrickLog(map);
let world, sim, tut = null, tips = null, logFrom = 'play', path = [], screen = 'menu', from = 'menu', g = { mode: 'menu', score: 0, timer: null, tricks: [], names: [] }, view = 'chase', S = null, last = 0, res = 1, slow = 0, frames = 0, spent = 0, pilotT = 0, trickN = 0, viewT = 0, indoors = false, lostN = 0, knock = 0;
const fail = t => { $('err').textContent = t; $('err').classList.add('on'); };

function show(name) { screen = name; for (const id of ['menu', 'pause', 'result', 'log', 'shop']) $(id).classList.toggle('on', id === name); document.body.classList.toggle('play', name === 'play'); hud.show(name === 'play'); $('rec').classList.toggle('on', name === 'replay'); if (name !== 'play') $('hint').classList.remove('on'); else if ($('hint').dataset.t) $('hint').classList.add('on'); if (name === 'pause') $('bGo').focus(); if (name === 'log') $('bLog2').focus(); if (name === 'play') { input.calm(); input.over = false; document.activeElement?.blur?.(); } }
// the lesson always has the wind, the kite and the help it was made for, whatever the menu says
const LESSON = { day: 'levante', wind: 30, kite: 9, wave: 1, gust: 1, pro: false, board: 'off', help: 6 }, now = () => { const pro = set.level === 'pro', d = dayAt(set.day); return g.mode === 'learn' ? LESSON : { day: set.day, wind: set.wind, kite: set.kite, wave: set.wave, gust: pro ? d.gustPro : d.gust, pro, board: set.board === 'auto' ? pro ? 'always' : 'some' : set.board, help: g.mode === 'heat' ? 4 : pro ? 0 : 6 }; };
function apply() {
  const n = now(); if (world.dayId !== n.day) world.setDay(n.day).catch(() => { set.day = 'levante'; pickDay(); });
  input.sens = set.sens; sound.vol = set.vol; sound.music = set.music; sound.voices = set.voice; sim.configure({ knots: n.wind, kite: n.kite, waves: n.wave, pro: n.pro, gust: n.gust, board: n.board, help: n.help, ...specs(g.mode === 'learn' || g.mode === 'menu' ? DEFAULT : set.gear) }); world.wearGear(set.gear, set.hide); world.ocean.setWaves(sim.waves, n.wind); world.kite.resize(n.kite); world.post.blur = set.blur ? 1 : 0; world.rig.shakeOn = set.shake;
}
const buoys = target => world.setBuoys([{ ...map.start, color: 0xea5a2d }, ...(target ? [{ ...target, color: 0xf6b73c, size: 1.7 }] : [])]);
function begin(mode, step = 0) {
  if (going) return;   // on the way to another spot: the buttons wait, and so does the keyboard
  const from = { x: SPOT.start + (mode === 'heat' ? -450 : 0), z: 0 };
  sound.start(); g = { mode, score: 0, timer: mode === 'heat' ? 180 : null, tricks: [], names: [], over: 0 }; apply(); sim.reset(from.x, from.z + 16); sim.drain(); map.reset(from); buoys(); path.length = 0; replay.clear(); view = 'chase'; world.rig.view = 'chase'; world.rig.reset(); world.rider.reset(); world.post.first = true; hud.trail.length = 0; hud.pops.replaceChildren(); hud.hint(''); social.reset();
  tut = mode === 'learn' ? new Tutorial(hud, sound, b => { map.buoy = b; buoys(b); }, step) : null; tips = mode === 'learn' ? null : new Tips(hud); if (tut) tut.over = () => { tips = new Tips(hud); tips.until = S.t + 9; goal(); }; if (mode === 'heat') { const old = ghost.start() && set.ghost; hud.pop('Three minutes', old ? `Your best five tricks count. Your ghost has ${ghost.rec.total.toLocaleString('en-GB')}` : 'Your best five tricks count, all different'); } else ghost.run = ghost.rec = null; $('versus').textContent = ''; slots(); goal(); show('play');
}
// what to try next, and in a heat the five tricks that count so far
function goal() { const n = goals.next; hud.next(n && (g.mode === 'free' || tut?.done) ? n[1] : ''); }
function slots() { $('slots').replaceChildren(...(g.mode === 'heat' ? Array.from({ length: HEAT }, (_, i) => { const t = heat(g.tricks).top[i], e = document.createElement('i'); e.className = t ? 'on' : ''; e.textContent = t ? t.score.toLocaleString('en-GB') : '–'; return e; }) : [])); }
function menu() { g = { mode: 'menu', score: 0, timer: null, tricks: [], names: [] }; tut = null; hud.hint(''); hud.next(''); $('slots').replaceChildren(); pilotT = 0; apply(); sim.configure({ pro: false, school: false, board: 'off' }); sim.reset(SPOT.start - 120, 0); world.rider.reset(); world.rig.reset(); view = 'chase'; world.post.first = true; labels(); show('menu'); }
// the kite shop: from the beach, or straight from the menu
const shop = new Shop({ gear: () => set.gear, wind: () => now().wind, world: () => world, sound, hide: () => !!set.hide, setHide: b => { set.hide = b; keep(); world.wearGear(set.gear, b); }, take: g => { set.gear = g; keep(); apply(); labels(); }, stand: ([u, w]) => { const s = shopAt(sim.pos.z); if (sim.act) { sim.act.x = s.x + u; sim.act.z = s.z + w; } }, say: t => { if (!S) return; const s = shopAt(sim.pos.z); social.paces(S, t, { x: s.x + 2.28, y: s.y + 1.6, z: s.z + 1.1 }); }, me: (t, own) => S ? social.reply(S, t, own) : 0, leave: (toMenu, bye) => { sim.act = null; if (toMenu) return menu(); show('play'); social.shopSay = null; if (social.paco) social.bye(bye); } });
social.where = S => world?.shop && !(tut && !tut.done) && g.mode !== 'heat' ? shop.where(S) : null; social.enter = area => enter(area);
function enter(area, fromMenu) { if (!world.shop?.ready) return; const s = shopAt(sim.pos.z); sim.act = null; sim.walkV = 0; hud.hint(''); show('shop'); sim.startAct({ clip: 'idle', loop: true, walk: true, shop: true, hold: 1e9, x: s.x + .55, z: s.z + 1.05, h: 0, look: social.paco?.eye || { x: s.x + 2.28, y: s.y + 1.6, z: s.z + 1.1 } }); shop.open(area, fromMenu); }
async function shopping() { if (going) return; const b = $('bShop'), was = $('myGear').textContent; b.disabled = true; $('myGear').textContent = 'Opening the shop'; sound.start(); try { for (let w; w !== world;) { w = world; await w.shop.load(); await Promise.race([sound.voice(voiceOf(SPOT.keeper)), new Promise(r => setTimeout(r, 3000))]); } } catch { $('myGear').textContent = 'It did not load. Try again'; b.disabled = false; return; } b.disabled = false; $('myGear').textContent = was; if (screen !== 'menu') return; begin('free'); sim.reset(shoreLine(pierAt(0)), pierAt(0)); sim.drain(); sim.visit(); world.rider.reset(); world.beach.next = 0; S = snap(sim); enter('talk', true); world.rig.standing = false; }
function labels() { $('myGear').textContent = `${KITES[set.gear.kite].name}, ${BOARDS[set.gear.board].name}, ${HARNESSES[set.gear.harness].name}`; const b = rec(); $('bestJump').textContent = b.jump ? `Highest jump ${b.jump.toFixed(1)} m` : 'No clock, no crowd'; $('bestHeat').textContent = b.heat ? `Best heat ${b.heat.toLocaleString('en-GB')} points` : 'Three minutes, best five tricks count'; }
function pause(first) { if (screen === 'play' || first) { from = first ? 'menu' : 'play'; $('ptitle').textContent = first ? 'Controls and settings' : 'Paused'; $('bGo').textContent = first ? 'Done' : 'Continue'; for (const b of ['bRe', 'bRep', 'bLog', 'bMenu']) $(b).hidden = !!first; $('bRep').disabled = !replay.can; $('bSkip').hidden = !!first || !tut || tut.done; show('pause'); } }
const resume = () => { apply(); if (from === 'menu') sim.configure({ pro: false, board: 'off' }); show(from); };
function openLog() { if (screen === 'log') return closeLog(); if (screen !== 'play' && !(screen === 'pause' && from === 'play')) return; if (screen === 'play' && path.length) { sim.park = path[0]; } logFrom = screen; show('log'); log.show(S); $('goaln').textContent = `${goals.count} of ${here().length}`; $('goals').replaceChildren(...here().map(([id, name, how]) => { const li = document.createElement('li'), b = document.createElement('b'), p = document.createElement('span'); li.className = goals.has(id) ? 'ok' : ''; b.textContent = name; p.textContent = goals.has(id) ? 'Done' : how; li.append(b, p); return li; })); }
function closeLog() { show(logFrom); }
function startReplay() { if (!replay.can || !(screen === 'play' || screen === 'pause')) return; if (!replay.start()) return; world.rig.reset(); world.rider.reset(); world.post.first = true; show('replay'); }
function endReplay() { replay.clip = null; world.rig.reset(); world.rider.reset(); world.post.first = true; show('play'); }

// what happened this frame: names, points, sounds
function events(list) {
  for (const e of list) {
    world.event(e, S);
    noise(e);
    if (screen !== 'play') continue;
    if (e.type === 'land' || (e.type === 'crash' && e.jump)) {
      const r = judge(e, g.names), up = e.t - e.air, how = advice(r.crash ? r.why : e.stumble, e); goals.jump(r); if (e.air > 1.2) replay.mark(up, e.t); if (!r.crash && r.height > 7) clapping(r.height > 11 ? 1 : .6);
      if (r.crash ? r.height > 1.2 || r.air > 1 : r.counts && (r.height > 1.3 || r.unhooked)) log.add(r, S, map.start, e.t);
      if (r.crash) says('crash', 3.2, .6); if (r.crash) hud.pop(r.why, how || `${r.name}, ${r.height.toFixed(1)} m`, 'bad');
      else if (r.counts && (r.height > 1.3 || r.unhooked)) {
        g.score += r.score; g.names.push(r.name); if (g.names.length > 6) g.names.shift(); g.tricks.push(r); const pb = r.height > rec().jump && r.height > 3; if (pb) rec().jump = r.height; if (r.score > best.trick) { best.trick = r.score; best.trickName = r.name; } keep();
        hud.pop(`${r.name}  +${r.score.toLocaleString('en-GB')}`, `${r.height.toFixed(1)} m, ${r.air.toFixed(1)} s, ${r.stumble ? 'stumbled. ' + how : r.land.toLowerCase() + ' landing'}${pb ? '. Your highest yet' : ''}`); sound.tone(523, .4, .045); if (!r.stumble) { const big = pb || r.height > 9 || r.score > 1200; if (big) says('big', .5, .75); sim.cheer = { k: S.unhooked ? 'smile' : big ? 'claim' : ['pump', 'arms', 'shaka'][g.tricks.length % 3], t: sim.t + .5 }; } if (r.score > 1500) sound.tone(784, .6, .045, .08);
        if (g.mode === 'heat') count(r);
      }
      tut?.event(e, r.crash ? null : r);
    } else if (e.type === 'turn') turned(e); else if (e.type === 'splash' || e.type === 'hopland') leapt(e);
    else if (e.type === 'crash') { hud.pop(e.why, advice(e.why, e), 'bad'); }
    else if (e.type === 'boardlost') { lostN++; says('lost', 1.4); hud.hint(now().pro ? 'Your board is over there. Fly the kite to that side and it drags you along. Hold [S] to work your way upwind, and [E] grabs it.' : 'Your board floated off. Steer the kite towards it and it drags you along. [Space] brings it back.'); }
    else if (e.type === 'boardback') { hud.hint(''); if (!e.beach) says('back', .3, .8); if (!e.beach) hud.pop('Got it', e.how === 'called' ? 'Off you go again' : `${e.secs.toFixed(0)} seconds in the water`); }
    else if (e.type === 'unhooked' && !best.hooked) { best.hooked = 1; keep(); hud.pop('Unhooked', hud.words('Your arms hold the kite now. [X] hooks back in').replace(/[[\]]/g, '')); }
    else if (e.type === 'hookfail') { if (e.why === 'arms') says('arms'); hud.pop(e.why === 'arms' ? 'Your arms are tired' : 'Too much pull', e.why === 'arms' ? 'Ride hooked in for a few seconds' : 'Let the bar out or lift the kite first', 'bad'); }
    else if (e.type === 'sink') hud.pop('Too slow, you sank', set.level === 'pro' && g.mode !== 'learn' ? 'Dive the kite to get going again' : hud.words('Let go of [S] and pull the mouse towards you').replace(/[[\]]/g, ''), 'bad');
    else if (e.type === 'kitedown') hud.pop('Kite in the water', now().pro ? 'Hold the bar hard over to relaunch' : 'It will relaunch in a moment', 'bad');
  }
}
// the rider has something to say now and then, never twice in a row and never under water
let spoke = -9, later = null; const says = (kind, wait = 0, chance = 1) => { if (Math.random() < chance && S && sim.t - spoke > 8) later = { kind, t: sim.t + wait }; };
let steelT = -99; function bridgeAhead() { if (S.mode !== 'ride' || sim.t - steelT < 25 && sim.t > steelT) return; const b = toBridge(S.pos.z), v = S.vel.z; if (Math.sign(b) === Math.sign(v) && Math.abs(b) / Math.max(1, Math.abs(v)) < 7) { steelT = sim.t; hud.pop('Bridge ahead', 'Turn round, or go under with the kite low'); } }
function rider() { if (!(Math.abs(world.rider.headP.x + world.cam.position.x) < 1e6)) { for (const o of [world.rider, world.rig]) world.rider.mend(o); world.cam.position.copy(S.pos); world.cam.quaternion.identity(); world.rider.reset(); world.rig.reset(); world.rider.headP.set(S.pos.x, S.pos.y + .7, S.pos.z); }   // should a sum ever go wrong, he starts from a clean pose instead of staying lost
  if (SPOT.bridge) bridgeAhead(); if (later && sim.t > later.t) { const k = later.kind; later = null; if (S.mode !== 'crash') { spoke = sim.t; sound.speak('rider', RIDER[k][Math.floor(Math.random() * RIDER[k].length)], null, 1, 'rider', .8); } } world.rider.say = sound.mouth('rider'); if (sound.c && screen === 'play') { const d = shoreLine(S.pos.z) - S.pos.x; if (d < 170) for (const n of ['ana', 'leo', 'mara', 'tom']) for (const q of LOCAL[spotId] ? [n, n + '_' + spotId] : [n]) if (!sound.V[q]) { sound.voice(q); return; } if (d < 60) sound.voice(voiceOf(SPOT.keeper)); } social.lips(S, world.beach); }
// one thing to do better next time
function advice(why, e) {
  const roll = (e.roll || 0) > 0 ? 'W' : 'S', pad = input.pad, k = { W: pad ? 'the stick' : 'W', S: pad ? 'the stick' : 'S', F: pad ? 'Y' : 'F', Space: pad ? 'A' : 'Space', X: pad ? 'LB' : 'X' };
  if (/^Hit/.test(why)) return 'Give it more room, or jump over it'; return { 'Kite caught the bridge': 'Fly it low and to one side to go under', 'Over-rotated': `Let go of ${k[roll]} sooner`, 'Under-rotated': `Hold ${k[roll]} a little longer`, 'Landed sideways': 'Finish the spin so the board points where you go', 'Landed too hard': `Send the kite forward and hold ${k.Space} before you touch down`, 'Board still off': `Let go of ${k.F} earlier`, 'Dropped the bar': `Tap ${k.X} higher up, it takes a second to go round`, 'Arms gave out': `Hook back in with ${k.X} before they do`, 'Fell over': 'Finish the turn before your feet are down' }[why] || '';
}
// the heat: a new trick only helps if it is one of your best five, and different from the others
function count(r) { const h = heat(g.tricks); g.score = h.total; slots(); if (!r.crash && r.score && !h.top.includes(r) && h.top.some(t => (t.kind === 'turn' ? 'turn' : kind(t.name)) === (r.kind === 'turn' ? 'turn' : kind(r.name)))) hud.pop('Same trick, not better', 'Try a different one: five kinds count'); }
// what each event sounds like
function noise(e) {
  const t = e.type, ground = S.dry ? S.deck ? 'wood' : 'sand' : 'water';
  if (t === 'takeoff') sound.pop(Math.min(1, Math.max(.10, (e.pop - .6) / 3))); else if (t === 'land') sound.touchdown(Math.min(1, .12 + e.impact / 11)); else if (t === 'splash') sound.plunge(Math.min(1, .3 + e.drop * .12));
  else if (t === 'crash') { if (S.dry) { sound.thump(90, 45, .22, .5); sound.foot(ground, 1); } else sound.plunge(1); } else if (t === 'loop') sound.swoop(S.kp); else if (t === 'passed') sound.click(); else if (t === 'hop') sound.foot(ground, .8); else if (t === 'hopland') sound.foot(ground, 1); else if (t === 'boing') sound.boing(Math.min(1, e.up / 9));
  else if (t === 'gear') { sound.click(); sound.thump(120, 60, .16, .25); } else if (t === 'kitedown') sound.hit(.6, 1, S.kp); else if (t === 'boardlost') sound.hit(.5, 1); else if (t === 'boardback') { sound.click(); sound.tone(587, .3, .04); sound.tone(880, .4, .04, .09); } else if (t === 'unhooked' || t === 'hooked') { sound.click(); sound.thump(t === 'hooked' ? 210 : 140, 90, .08, .2); } else if (t === 'letgo') sound.swoop(S.kp); else if (t === 'relaunch') { sound.hit(.45, 0, S.kp); sound.swoop(S.kp); } else if (t === 'waterstart') { sound.pop(.25); sound.hit(.35, 0); } else if (t === 'wade' || t === 'sink') sound.hit(.25, 0);
}
// where the shore, the bar and the breakers are, for the sound
function around() { const x = S.pos.x, hand = world.contact.hand, z = S.pos.z, line = shoreLine(z) - x, bz = pierAt(z) + 13; const b = SPOT.barge ? bargeAt(z, S.t) : null; return { shore: line, hand, bow: b && Math.hypot(b.x - x, b.z + b.long - z) < 160 ? { x: b.x, y: 1, z: b.z + b.long } : null, storm: !!dayAt(now().day).rain, bar: { x: shoreLine(bz) + 36, y: 3, z: bz }, pier: Math.max(0, Math.abs(z - pierAt(z)) - 2) + Math.max(0, line - 34) + Math.max(0, -line - 8), room: S.mode === 'walk' && !!inShop(x, z), flags: Math.max(0, 1 - Math.hypot(x - shopAt(z).x + 3, z - shopAt(z).z) / 30), surf: .5 + .5 * Math.sin(12 * .19 + S.t * .75 + Math.sin(z * .035) * 2.2 + 1) }; }
// everyone who saw it
function clapping(k) { world.beach.applaud(S.t); const z = S.pos.z; if (shoreLine(z) - S.pos.x < 200) sound.applause({ x: shoreLine(z) + 12, y: 3, z }, k); }
// tricks on your own two feet, off the sand or off the jetty
function leapt(e) {
  const r = judgeLeap(e, g.names); if (social.from) goals.leap(e, r, social.from); if (!r.counts) return; if (g.mode === 'heat') r.score = 0; if (e.water || r.score > 400) clapping(r.score > 900 ? .9 : .5); if (e.air > .9) replay.mark(e.t - e.air, e.t); log.add(r, S, map.start, e.t); g.score += r.score; g.names.push(r.name); if (g.names.length > 6) g.names.shift();
  hud.pop(r.score ? `${r.name}  +${r.score.toLocaleString('en-GB')}` : r.name, `${r.water ? `${r.drop.toFixed(1)} m drop, ` : ''}${r.air.toFixed(1)} s${r.flop ? ', belly flop' : ''}`); sound.tone(523, .4, .04);
}
// every transition goes in the list, made or not, with the ground it cost
function turned(e) {
  const jump = log.since(e.t - e.secs, map.start), lost = ground(Math.round(e.down)), secs = e.secs.toFixed(1) + ' s'; if (!e.ok && !e.meant && !jump?.tags?.some(t => /transition/i.test(t))) return;
  if (jump) { jump.turn = { ok: e.ok, why: e.why, down: Math.round(e.down), secs: e.secs }; if (e.ok) hud.pop('Transition made', `${lost}, ${secs}`); else if (!jump.crash) hud.pop('Transition failed', `${e.why}, ${lost}`, 'bad'); return; }
  const r = judgeTurn(e, g.names); log.add(r, S, map.start, e.t); if (e.ok) goals.turn(Math.round(e.down)); if (!e.ok) return hud.pop('Transition failed', `${e.why}, ${lost}`, 'bad');
  g.names.push(r.name); if (g.names.length > 6) g.names.shift(); g.tricks.push(r); if (g.mode === 'heat') count(r); else g.score += r.score;
  hud.pop(`Transition  +${r.score.toLocaleString('en-GB')}`, `${lost}, ${secs}`); sound.tone(523, .4, .04);
}
function heatOver() {
  const { top, total, variety } = heat(g.tricks), pb = total > rec().heat, was = ghost.rec?.total; if (pb) rec().heat = total; keep(); if (total && (pb || !ghost.rec)) ghost.keep(total); ghost.run = ghost.rec = null; $('versus').textContent = '';
  $('rTotal').textContent = total.toLocaleString('en-GB'); $('rBest').textContent = pb && total ? was ? `You beat your ghost by ${(total - was).toLocaleString('en-GB')}` : 'Your best heat yet' : rec().heat ? `Best ${rec().heat.toLocaleString('en-GB')}` : ''; $('rList').replaceChildren(...(top.length ? [...top, ...(variety ? [{ name: 'Variety', score: variety, none: 2 }] : [])] : [{ name: 'No tricks landed this time', score: 0, none: 1 }]).map(r => { const li = document.createElement('li'), a = document.createElement('span'), b = document.createElement('b'); a.textContent = r.none ? r.name : r.kind === 'turn' ? `Transition, ${ground(r.turn.down)}` : `${r.name}, ${r.height.toFixed(1)} m`; b.textContent = r.none === 1 ? '' : r.score.toLocaleString('en-GB'); li.append(a, b); return li; }));
  g.mode = 'menu'; pilotT = 0; sim.configure({ pro: false }); show('result'); $('bAgain').focus();
}
// behind the menu the game plays itself
const pi = emptyInput();
function pilot(dt) {
  pilotT += dt; const c = pilotT % 17, t = c - 5, sd = Math.sign(S?.vel.z || 1); if (c < dt) { trickN++; pilot.sd = null; } if (t > 0 && pilot.sd == null) pilot.sd = sd; const s = pilot.sd ?? sd;
  Object.assign(pi, emptyInput(), { sheet: .5, edge: t < -1 ? 1 : 0 }); if (sim.mode === 'walk' || shoreLine(sim.pos.z) - sim.pos.x < 140) { sim.reset(SPOT.start - 120, sim.pos.z); sim.drain(); world.rider.reset(); world.rig.reset(); world.post.first = true; } if (t > 0) { pi.load = t < .95 || (S?.mode === 'air' && S.vel.y < -2 && S.clear < 4); pi.edge = t < .95 ? 1 : 0; pi.steer = t > .5 && t < 1.15 ? -s : 0; pi.sheet = t < .8 ? .45 : 1; if (S?.mode === 'air' && S.clear > 3) { const k = trickN % 4; if (k === 0 && t > 1.9 && t < 2.7) pi.edge = 1; if (k === 1 && t > 2 && t < 4) pi.grabB = true; if (k === 2 && t > 2 && t < 3.6) pi.off = true; if (k === 3 && t > 1.8 && t < 2.6) pi.edge = -1; } }
  return pi;
}
// menus with a gamepad: the d-pad or the left stick moves, A chooses, B goes back
function padMenu() {
  const m = input.menu(); if (!m) return; const el = $(screen), can = el ? [...el.querySelectorAll('button,input,select')].filter(e => !e.disabled && e.offsetParent && (e.type !== 'radio' || e.checked)) : []; if (m === 'back') return input.on.Escape(); if (!can.length) return;
  const at = can.indexOf(document.activeElement), e = can[at]; if (m === 'ok') { if (!e) can[0].focus(); else if (e.type === 'checkbox' || e.tagName === 'BUTTON') e.click(); return; }
  if ((m === 'left' || m === 'right') && e && e.tagName !== 'BUTTON' && e.type !== 'checkbox') { const d = m === 'right' ? 1 : -1; if (e.type === 'range') { e.value = +e.value + d * +e.step; e.dispatchEvent(new Event('input')); } else if (e.type === 'radio') { const all = [...document.querySelectorAll(`[name=${e.name}]`)], r = all[(all.indexOf(e) + d + all.length) % all.length]; r.focus(); r.click(); } else { e.selectedIndex = (e.selectedIndex + d + e.length) % e.length; e.dispatchEvent(new Event('change')); } return; }
  can[(at + (m === 'down' || m === 'right' ? 1 : -1) + can.length) % can.length].focus();
}
function tick(now) {
  requestAnimationFrame(tick); if (screen !== 'play' && screen !== 'replay') padMenu(); if (window.__fixed) { last = now; return; } let dt = Math.min(.1, (now - last) / 1000 || .016); last = now; perf(dt);
  if (screen === 'log' || (screen === 'pause' && from === 'play')) { sound.update(S, now().wind, false); return; }
  gpu?.begin(); step(Math.min(dt, .05)); gpu?.end();
}
function step(dt) {
  if (screen === 'log') return;
  if (screen === 'replay') {
    const r = replay.step(dt); if (!r) return endReplay(); S = r.S; const c = replay.clip, f = (c.t - c.from) / (c.to - c.from), v = f < .30 ? 'chase' : f < .66 ? 'drone' : 'beach'; for (const e of r.ev) { world.event(e, S); noise(e); }
    world.frame(S, r.dt, { view: v, wind: now().wind * .514 }); sound.update(S, now().wind, true, world.cam.matrixWorld.elements, around()); return;
  }
  const buying = screen === 'shop', playing = screen === 'play', inp = playing ? input.read(dt) : buying ? emptyInput() : pilot(dt), look = buying ? shop.frame(S, dt) : null; sim.opt.school = !!tut?.school; if (playing && input.hold > .6) { input.hold = -9; return begin(g.mode, tut && !tut.done ? tut.i : 0); } sim.step(dt, inp); S = snap(sim); const ev = sim.drain(); events(ev);
  let v = view; if (buying) { social.t = S.t; social.world = world; social.buying = true; social.moves(S); social.signal(S); } else if (!playing) { viewT += dt; v = ['chase', 'drone', 'beach'][Math.floor(viewT / 9) % 3]; } else { replay.push(S, ev); social.world = world; social.frame(S, sim, world.beach, dt); const n = !!inShop(S.pos.x, S.pos.z); if (n && !indoors) { sound.tone(1568, .7, .030); sound.tone(2093, .9, .022, .07); } indoors = n; }   // a bell over the door
  rider(); world.ghosted(playing && g.mode === 'heat' && set.ghost ? ghost.at(180 - g.timer) : null, S.t, dt, S.pos); world.frame(S, dt, { view: v, ...look, wind: now().wind * .514, shift: screen === 'menu' && innerWidth > 800 ? .36 : 0 }); sound.update(S, now().wind, playing || buying, world.cam.matrixWorld.elements, around());
  if (playing) { g.help = !now().pro; hud.pad = input.pad; hud.quietCue = !!tut && !tut.done; document.body.classList.toggle('level', !!tut && !tut.done && tut.i === 3); goals.ride(S, dt); hud.frame(S, g); hud.tag(S, world.cam); if (S.board) { knock -= dt; if (knock < 0) { knock = .35 + Math.min(1.5, S.board.d * .09); sound.knock(S.board); } } document.body.classList.toggle('free', !!S.gear); tut?.frame(S, inp, dt); if (!input.over) { path.push(sim.park); if (path.length > 45) path.shift(); } map.frame(S, { az: world.az, wind: now().wind * sim.wind.factor(S.pos.x, S.pos.z, S.t), others: world.others?.k, ghost: g.mode === 'heat' && set.ghost ? ghost.at(180 - g.timer) : null, gear: S.gear || S.board, marks: log.all.filter(r => !r.crash && r.where === map.start) }, dt); if (g.help && g.mode !== 'heat') tips?.frame(S, map, dt); if (g.timer != null) { const T = 180 - g.timer; ghost.write(T, S, g.score); $('versus').textContent = ghost.rec && set.ghost ? `Ghost ${ghost.points(T).toLocaleString('en-GB')}` : ''; g.timer = Math.max(0, g.timer - dt); if (g.timer <= 10 && Math.ceil(g.timer) !== g.beep) { g.beep = Math.ceil(g.timer); if (g.beep) sound.tone(440, .15, .05); } if (!g.timer && (S.mode !== 'air' || (g.over += dt) > 9)) heatOver(); } }
}
// keep it smooth: drop or raise the drawing resolution to hold about 60 frames a second
let gpu, easy = 0, judge0 = null, judged = false;
function perf(dt) {
  if (document.hidden || dt > .09 || window.__fixed) return; if (set.qual === 'auto' && !judged && screen === 'menu') auto(dt); frames++; spent += dt; if (spent < 1.6) return; const ms = spent / frames * 1000; frames = spent = 0; let r = res;
  if (ms > 19.5 && res < .74 && easy < 3) world.ease(++easy); else if (ms < 17.4 && slow > 3 && easy) { world.ease(--easy); slow = -4; return; }
  if (ms > 19.5) r = Math.max(.55, res * (ms > 30 ? .72 : .87)); else if (ms < 17.4 && slow > 3) r = Math.min(Math.max(1, Math.min(devicePixelRatio || 1, level() === 'high' ? 2 : 1.75) / world.q.scale), res * 1.14); slow = ms < 17.4 ? slow + 1 : 0; if (Math.abs(r - res) > .01) { if (r > res) slow = -4; res = r; size(); }
}
function size() { const w = Math.max(2, innerWidth), h = Math.max(2, innerHeight); world.setSize(w, h, Math.min(devicePixelRatio || 1, world.q.scale) * res, res > 1); }
// automatic quality: watch the menu for a few seconds, then stay or move one step. It is remembered, so the next visit starts right
function auto(dt) {
  const j = judge0 ||= { t: 0, n: 0, sum: 0 }; j.t += dt; if (j.t < 2) return; j.n++; j.sum += dt; if (j.t < 5) return; judged = true; const q = verdict(set.auto, j.sum / j.n * 1000, gpu.ms, res); if (q !== set.auto) { set.auto = q; keep(); build(); }
}
let assets;
function build() {
  if (world) { const old = $('c'); old.replaceWith(old.cloneNode()); world.r.dispose(); world.r.forceContextLoss(); }   // a browser keeps only so many of these alive, and each holds its memory until it is let go
  world = new World($('c'), assets, level()); gpu = new GpuTimer(world.r.getContext()); easy = 0; judge0 = null;   world.life.sound = (what, p) => { if (screen !== 'play' || !S) return; if (what === 'blow') sound.blow(1, p); else sound.hit(1, 1, p); };   world.contact.noise = (who, k, p) => { if (screen !== 'play' && screen !== 'replay' || S?.mode === 'walk' && /^(foot|shin|waist)/.test(who)) return; sound.slap(who, k, p); };
  world.waves = sim.waves; { const d = devicePixelRatio || 1, k = world.q.scale; res = level() === 'low' ? 1 : Math.max(1, Math.min(d, 1.35) / Math.min(d, k)); }   // sharp from the start on dense screens; perf() takes it from there
  S = snap(sim); size(); world.makeOthers(ridePose()); world.rider.head(set.head); world.rider.glasses(set.glasses === 'on'); apply(); if (map.start) buoys(map.buoy);
  world.warm();
  const c = $('c'); c.addEventListener('webglcontextlost', e => { e.preventDefault(); if (c === $('c')) fail('The graphics card dropped the connection. Reload the page to carry on.'); });
}
function ridePose() { const s = new Sim({ knots: 28 }), i = emptyInput(); for (let k = 0; k < 600; k++) s.step(1 / 60, i); let q = snap(s); for (let k = 0; k < 900 && !(s.mode === 'ride' && s.modeT > .5 && s.up.y < .85); k++) { s.step(1 / 60, i); q = snap(s); } return q; }

// menus and settings
const fmt = { sSens: v => (+v).toFixed(1), sWind: v => v + ' kn', sKite: v => v + ' m²', sWave: v => (+v).toFixed(1), sVol: v => Math.round(v * 100) + '%', sVoice: v => +v ? Math.round(v * 100) + '%' : 'Off', sMusic: v => +v ? Math.round(v * 100) + '%' : 'Off' }, bind = { sSens: 'sens', sWind: 'wind', sKite: 'kite', sWave: 'wave', sVol: 'vol', sVoice: 'voice', sMusic: 'music' };
for (const [id, k] of Object.entries(bind)) { const e = $(id), o = e.nextElementSibling, up = () => { set[k] = +e.value; o.textContent = fmt[id](e.value); }; e.value = set[k]; up(); e.addEventListener('input', () => { up(); keep(); if (world) apply(); }); }
for (const [id, k] of [['sBlur', 'blur'], ['sShake', 'shake'], ['sGhost', 'ghost']]) { $(id).checked = set[k]; $(id).addEventListener('change', e => { set[k] = e.target.checked; keep(); apply(); }); }
$('sBoard').value = set.board; $('sBoard').addEventListener('change', e => { set.board = e.target.value; keep(); apply(); });
$('sQual').value = set.qual; const sayQ = () => { $('sQual').nextElementSibling.textContent = set.qual === 'auto' ? level()[0].toUpperCase() + level().slice(1) : ''; }; sayQ(); $('sQual').addEventListener('change', e => { set.qual = e.target.value; judged = false; keep(); build(); sayQ(); if (from === 'menu') step(.016); else { world.frame(S, .016, { view, wind: now().wind * .514 }); } });   // paused in the middle of something: draw it again, nobody moves
for (const r of document.querySelectorAll('[name=lv]')) { r.checked = r.value === set.level; r.addEventListener('change', () => { set.level = r.value; keep(); }); }
// ---- another spot: its pictures are fetched, then the world is built again around you
for (const [id, s] of Object.entries(SPOTS)) { const l = document.createElement('label'), r = document.createElement('input'), t = document.createElement('span'), q = document.createElement('small'); r.type = 'radio'; r.name = 'spot'; r.value = id; q.textContent = s.land; t.append(s.name, q); l.append(r, t); $('spot').append(l); r.addEventListener('change', () => travel(id)); }
function place() { for (const r of document.querySelectorAll('[name=spot]')) r.checked = r.value === spotId; $('sub').textContent = SPOT.line; document.querySelector('#shTabs button').textContent = document.querySelector('#shSay b').textContent = SPOT.keeper; for (const r of document.querySelectorAll('[name=day]')) { const d = dayAt(r.value), s = r.nextElementSibling; s.firstChild.textContent = d.name; s.querySelector('small').textContent = d.wind + ' kn'; } }
let going = null; async function travel(id) {
  if (going || id === spotId || !SPOTS[id]) return; let bad; going = id; document.body.classList.add('away'); $('sub').textContent = `On the way to ${SPOTS[id].name}`;
  try { const use = await assets.place(id, SPOTS[id]); await new Promise(r => setTimeout(r, 380)); setSpot(id); aim(); use(); set.spot = id; const d = dayAt(set.day); for (const [e, v] of [['sWind', d.wind], ['sKite', d.kite], ['sWave', d.wave]]) { $(e).value = v; $(e).dispatchEvent(new Event('input')); } keep(); sim = new Sim({ knots: set.wind, kite: set.kite, waves: set.wave }); map.reset({ x: SPOT.start, z: 0 }); build(); menu(); await world.warm(); }
  catch (e) { console.warn(e); bad = 'That spot did not load. Try again in a moment'; } going = null; place(); if (bad) $('sub').textContent = bad; document.body.classList.remove('away');
}
function pickDay() { for (const r of document.querySelectorAll('[name=day]')) r.checked = r.value === set.day; }
if (!DAYS[set.day]) set.day = 'levante'; pickDay();
for (const r of document.querySelectorAll('[name=day]')) r.addEventListener('change', () => { set.day = r.value; const d = dayAt(set.day); for (const [id, v] of [['sWind', d.wind], ['sKite', d.kite], ['sWave', d.wave]]) { const e = $(id); e.value = v; e.dispatchEvent(new Event('input')); } keep(); });
// who you are: an outfit, and what is on your head
if (!STYLES[set.style]) set.style = 'sunset'; delete set.suited;   // the wetsuit is gone: whoever wore it is back in vest and shorts
 if (!['hair', 'cap', 'helmet'].includes(set.head)) set.head = 'hair';
for (const r of document.querySelectorAll('[name=style]')) { r.checked = r.value === set.style; r.addEventListener('change', () => { const w = set.style = r.value; keep(); assets.wear(w).then(l => { if (set.style !== w) return; assets.worn = w; world.rider.dress(...l, assets.T); world.warm(); }).catch(() => { $('sub').textContent = 'That outfit did not load. Try again in a moment'; }); }); }
for (const r of document.querySelectorAll('[name=head]')) { r.checked = r.value === set.head; r.addEventListener('change', () => { set.head = r.value; keep(); world.rider.head(set.head); }); }
if (!['on', 'off'].includes(set.glasses)) set.glasses = 'on'; for (const r of document.querySelectorAll('[name=glasses]')) { r.checked = r.value === set.glasses; r.addEventListener('change', () => { set.glasses = r.value; keep(); world.rider.glasses(set.glasses === 'on'); }); }
$('bLearn').onclick = () => begin('learn'); $('bFree').onclick = () => begin('free'); $('bHeat').onclick = $('bAgain').onclick = () => begin('heat'); $('bKeys').onclick = () => pause(true); $('bShop').onclick = shopping; $('bGo').onclick = resume; $('bRe').onclick = () => begin(g.mode); $('bSkip').onclick = () => { tut?.next(); resume(); }; $('bRep').onclick = startReplay; $('bLog').onclick = $('map').onclick = openLog; $('bLog2').onclick = closeLog; $('map').tabIndex = -1; $('map').addEventListener('pointerenter', () => { input.over = true; if (path.length) sim.park = path[0]; }); $('map').addEventListener('pointerleave', () => { input.over = false; }); $('bMenu').onclick = $('bMenu2').onclick = menu;
input.on = { KeyE: () => { if (screen === 'play') social.key(S); }, KeyG: () => { if (screen !== 'play') return; const no = social.gear(S); if (no) hud.pop(no === 'far' ? 'Your gear is further along' : 'Not here', no === 'far' ? 'It is marked on the map' : 'Go onto the dry sand first'); }, KeyX: () => { if (screen === 'play' && !now().pro && S.mode === 'air' && S.clear > 2) hud.pop('Handle pass is a Pro trick', 'Choose Pro in the menu to unhook'); else if (screen === 'play' && !now().pro && S.mode === 'ride') hud.pop('Unhooking is for Pro', 'Choose Pro in the menu'); }, KeyT: openLog, KeyM: () => { if (screen === 'play') map.toggle(); }, Escape: () => { if (screen === 'log') closeLog(); else if (screen === 'play') pause(); else if (screen === 'pause') resume(); else if (screen === 'replay') endReplay(); else if (screen === 'shop') shop.back(); }, blur: () => { if (screen === 'play') pause(); }, KeyC: () => { if (screen === 'play') { view = world.rig.cycle(); world.post.first = true; } }, KeyR: () => { if (screen === 'play') hud.pop('Hold R to start again', ''); }, KeyN: () => { if (screen === 'play' && tut && !tut.done) tut.next(); }, PadB: () => { if (screen === 'play' && S.mode === 'walk') social.key(S); }, PadLB: () => { if (S?.mode === 'walk') input.on.KeyG(); else if (screen === 'play') input.on.KeyX(); }, KeyV: () => { if (screen === 'play') startReplay(); } };
addEventListener('keydown', e => { if (screen === 'replay' && !e.repeat && e.code !== 'KeyV' && e.code !== 'Escape') endReplay(); }); addEventListener('pointerdown', () => { if (screen === 'replay') endReplay(); }); addEventListener('resize', () => { if (world) size(); if (screen === 'log') log.draw(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && screen === 'play') pause(); });

(async () => {
  try { const t = document.createElement('canvas').getContext('webgl2'); if (!t) return fail('This game needs WebGL 2. Try a current version of Chrome, Edge, Firefox or Safari with hardware acceleration switched on.'); t.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* let the real renderer report it */ }
  try { assets = await loadAssets(p => { $('bar0').style.width = Math.round(p * 100) + '%'; }, set.style); assets.worn = set.style; if (SPOTS[set.spot] && set.spot !== SPOT0) try { const use = await assets.place(set.spot, SPOTS[set.spot]); setSpot(set.spot); aim(); use(); } catch { set.spot = SPOT0; } sim = new Sim({ knots: set.wind, kite: set.kite, waves: set.wave }); build(); labels(); place(); await world.warm(); document.body.classList.add('ready'); window.__game = { get S() { return S; }, get g() { return g; }, get screen() { return screen; }, get world() { return world; }, get sim() { return sim; }, step, input, begin, replay, get tut() { return tut; }, map, log, social, goals, sound, shop, set, travel, get spot() { return spotId; }, get res() { return res; }, auto: { get level() { return level(); }, verdict } }; requestAnimationFrame(t => { last = t; tick(t); }); (function beach(n) { assets.rest().then(c => world.addPeople(c)).then(() => { document.body.classList.add('full'); $('bShop').disabled = false; }).catch(e => { if (n) setTimeout(() => beach(n - 1), 5000); else if (screen === 'menu') $('sub').textContent = 'The beach did not arrive. You can ride; reload the page for the people and the shop'; console.warn('No people on the beach: ' + (e.message || e.type)); }); })(2); }
  catch (e) { console.error(e); fail('The game could not start: ' + (e?.message || (e?.target?.src ? e.target.src.split('/').pop() + ' did not arrive. Check your connection and reload the page' : e))); }
})();
