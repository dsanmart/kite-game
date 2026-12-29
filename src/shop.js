// Paco and his shop: what he says, what you can pick, and the card with the numbers. The room itself is in render/shop.js
import * as THREE from '../vendor/three.module.js';
import { PARTS, BARS, BRANDS, SETS, KITES, BOARDS, HARNESSES, ARTS, look, tidy } from './gear.js';
import { SHOTS } from './render/shop.js';
import { inShop, shopAt, SHOP } from './sim/spot.js';
const $ = id => document.getElementById(id), el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; }, pick = a => a[Math.floor(Math.random() * a.length)];
// what is behind each bar: better and worse, in words
const WORDS = { kite: [['jumps higher', 'jumps lower'], ['turns faster', 'turns slower'], ['forgives more', 'forgives less'], ['needs less wind', 'needs more wind'], ['is better unhooked', 'is worse unhooked']], board: [['pops harder', 'pops less'], ['climbs upwind better', 'loses more ground'], ['turns quicker', 'turns slower'], ['takes harder landings', 'needs softer landings'], ['stays on better', 'comes off sooner']], harness: [['takes harder landings', 'needs softer landings'], ['holds your edge better', 'gives a little on the edge'], ['spins quicker', 'spins slower'], ['hooks in faster', 'hooks in slower']] };
const SAYS = {
  kite: { round: 'I put half this beach on that one. Nobody has brought it back.', air: 'That one wants to go to Morocco. Be ready when it pulls.', open: 'Careful. My nephew bought it and now he only talks about handle passes.', wave: 'Push the bar out and it goes quiet. In the waves that is worth gold.', light: 'No struts, weighs nothing. Everybody else on the sand, you on the water.' },
  board: { round: 'You can’t go wrong with it.', first: 'Everyone should start on this. Everyone thinks they don’t need to.', air: 'Hard edge, soft landings. Your knees will write me a letter.', free: 'Boots. You look like a robot walking down the beach, but the pop!', door: 'My wife used it as a table. It still goes in twelve knots.', wave: 'No straps, no excuses. You will be swimming after it, amigo.' },
  harness: { soft: 'Light and soft. You forget you have it on.', hard: 'Like leaning on a wall. Good for the big ones.', seat: 'Nobody thinks it’s cool. Then their back hurts and they come and see me.' },
};
const HELLO = ['Hola! Come in, come in. What are you after?', 'Buenas! Wind’s up. What do you need?', 'Ah, a customer. What are we riding today?'], TAKEN = ['Good choice. It’s rigged and waiting.', 'Yours. Bring it back wet.', 'Hecho! Go and use it.', 'Nice. It suits you.'], BYE = ['Suerte! Mind the jetty.', 'Go, go, before the wind drops.', 'Hasta luego!'];
const PITCH = { easy: 'Then make it easy on yourself. A kite that forgives, a wide board and a harness that stays put.', air: 'Ha! Another one. Then you want these three. Send it late and hold on.', free: 'You need a kite that waits for you, and boots. And strong arms.' };
export class Shop {
  // o: gear() what you ride, take(gear), wind(), world(), say(name), leave(fromMenu), ride(), hide(), setHide(b), sound
  constructor(o) {
    this.o = o; this.on = false; this.area = 'talk'; this.sel = {}; this.mouse = null; const sec = $('shop');
    sec.addEventListener('pointermove', e => { this.mouse = e.target === sec ? [e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2] : null; }); sec.addEventListener('click', e => { if (e.target === sec && this.hover) { const h = this.hover; if (this.area === h.part && this.id === h.id) this.take(); else this.browse(h.part, h.id); } });
    addEventListener('keydown', e => { if (!this.on || e.metaKey || e.ctrlKey || e.altKey || /^(text|color)$/.test(e.target.type || '')) return; const c = e.code, n = /^(Digit|Numpad)[1-9]$/.test(c) ? +c.at(-1) : 0, b = e.target.tagName === 'BUTTON';
      if (n) { const x = $('shPick').children[n - 1]; if (x) x.click(); } else if (/^(KeyA|ArrowLeft)$/.test(c)) this.step(-1); else if (/^(KeyD|ArrowRight)$/.test(c)) this.step(1); else if ((c === 'KeyE' || c === 'Enter' || c === 'Space') && !(b && c !== 'KeyE') && !e.repeat && performance.now() > this.quiet) { e.preventDefault(); if (!PARTS[this.area]) $('shPick').children[0]?.click(); else this.take(); } else if (c === 'KeyQ') this.back(); });
    for (const b of document.querySelectorAll('#shTabs button')) b.onclick = () => b.dataset.a === 'talk' ? this.talk() : this.browse(b.dataset.a); $('shPrev').onclick = () => this.step(-1); $('shNext').onclick = () => this.step(1); $('shTake').onclick = () => this.take(); $('shOut').onclick = () => this.leave(); $('shOwn').onclick = () => this.own(true); $('shOwnOk').onclick = () => { this.own(false); this.say('It looks like nobody else’s. That is the point.'); }; $('shOwnNo').onclick = () => { this.mine = null; this.fill(); this.paint(true); };
    $('shArt').replaceChildren(...ARTS.map((a, i) => { const l = el('label'), r = el('input'); r.type = 'radio'; r.name = 'art'; r.value = a; l.append(r, el('span', '', ['Panels', 'Rays', 'Scribble', 'Fade', 'Mist'][i])); r.onchange = () => this.paint(); return l; })); for (const i of [0, 1, 2]) $('shC' + i).oninput = () => this.paint(); $('shText').oninput = () => this.paint(); $('shHide').onchange = e => { this.o.setHide(e.target.checked); this.paint(); };
  }
  // which part of the shop you are standing at
  where(S) {
    if (S.mode !== 'walk') return null; const p = inShop(S.pos.x, S.pos.z, 1.9); if (!p) return null; const f = [Math.cos(S.heading), Math.sin(S.heading)]; if (!S.gear) return p.u < -SHOP.deep + .4 && Math.abs(p.w) < SHOP.door + 1 ? 'door' : null; if (!inShop(S.pos.x, S.pos.z)) return null;
    if (p.w < -W0 && f[1] < .25) return 'kite'; if (p.w > W0 + .4 && f[1] > -.25 && p.u < 1.2) return 'board'; if (p.u > 1.3 && p.w < -.6) return 'harness'; if (p.u > -.6 && p.w > -.6) return 'talk'; return null;
  }
  open(area, menu) { this.on = true; this.menu = !!menu; this.quiet = performance.now() + 350; this.editing = false; this.mine = this.o.gear().look; if (area && area !== 'talk') { this.browse(area); this.say(pick(['Take your time. Shout if you need me.', 'You can touch. Just don’t drip on it.'])); } else this.talk(HELLO); }
  say(t) { t = Array.isArray(t) ? pick(t) : t; $('shLine').textContent = t; this.spoke = t; this.o.say?.(t); }
  mode(area) { this.area = area; this.o.stand?.(area === 'board' ? [-.5, -1.3] : area === 'harness' ? [.2, -.35] : area === 'kite' ? [.4, .6] : [.55, 1.05]); $('shop').dataset.a = area; for (const b of document.querySelectorAll('#shTabs button')) b.setAttribute('aria-pressed', b.dataset.a === area || (b.dataset.a === 'talk' && area === 'set')); if (area !== 'kite') this.own(false); }
  choices(list) { $('shPick').replaceChildren(...list.map(([t, f], i) => { const b = el('button', '', t); b.prepend(el('kbd', '', i + 1)); b.onclick = f; return b; })); }
  talk(line = 'What else can I do for you?') {
    this.mode('talk'); this.id = null; this.set = null; this.say(line); this.choices([['I’m still learning', () => this.pitch(0)], ['I want to go high', () => this.pitch(1)], ['I want to throw tricks unhooked', () => this.pitch(2)], ['I’ll look around', () => { this.browse('kite', this.o.gear().kite); this.say('Kites here, boards behind you, harnesses at the back.'); }], [this.menu ? 'That’s all, back to the menu' : 'That’s all, thanks', () => this.leave()]]);
  }
  // three things that go together, pulled out for you
  pitch(i) {
    const s = SETS[i]; this.mode('set'); this.set = s; this.id = null; this.say(PITCH[s.id]); this.choices([['I’ll take all three', () => { this.o.take(tidy({ ...this.o.gear(), kite: s.kite, board: s.board, harness: s.harness, look: this.o.gear().look })); this.done(); this.talk(TAKEN); }], ['Show me the kite', () => this.browse('kite', s.kite)], ['Something else', () => this.talk()]]); this.card();
  }
  browse(part, id) { this.wear = 0; this.mode(part); this.set = null; this.id = id || this.o.gear()[part]; this.choices([]); if (id) this.say(SAYS[part][id]); this.card(); }
  step(d) { if (!PARTS[this.area] || this.editing) return; const k = Object.keys(PARTS[this.area]); const a = this.area === 'board' ? -d : d; this.browse(this.area, k[(k.indexOf(this.id) + a + k.length) % k.length]); }
  get has() { return this.o.gear()[this.area] === this.id; }
  take() { if (!PARTS[this.area] || this.has) return; const g = { ...this.o.gear(), [this.area]: this.id }; if (this.area === 'kite') g.look = null; this.o.take(tidy(g)); this.mine = g.look ?? this.mine; this.done(); this.wear = this.area === 'harness' ? 3 : 0; this.card(); this.say(this.windy() || pick(TAKEN)); }
  done() { this.o.sound.click(); this.o.sound.tone(659, .3, .045); this.o.sound.tone(988, .45, .04, .09); }
  back() { if (this.editing) return this.own(false); if (this.area === 'talk') this.leave(); else this.talk(); }
  leave() { if (!this.on) return; this.on = false; this.own(false); this.o.world().shop?.preview(null); this.o.leave(this.menu, pick(BYE)); }
  windy() { if (this.area !== 'kite') return ''; const [a, b] = KITES[this.id].best, w = this.o.wind(); return w < a ? `It only blows ${w} today. That one needs ${a} or more, or a big size.` : w > b ? `It blows ${w} today. That one is happy up to ${b}. I warned you.` : ''; }
  // ---- the card
  card() {
    const c = $('shCard'), A = this.area, g = this.o.gear(); c.hidden = A === 'talk'; if (A === 'talk') return; const all = A === 'set'; c.classList.toggle('set', all); if (all) { $('shBrand').textContent = 'Paco’s pick'; $('shName').textContent = this.set.name; $('shKind').textContent = this.set.line; $('shText0').textContent = ''; $('shFit').textContent = ''; $('shCmp').textContent = ''; $('shBars').replaceChildren(...['kite', 'board', 'harness'].map(p => { const x = PARTS[p][this.set[p]], r = el('div', 'it'); r.append(el('b', '', x.name), el('span', '', `${x.kind} ${p}`)); return r; })); $('shTake').hidden = $('shOwn').hidden = $('shStep').hidden = true; return; }
    const x = PARTS[A][this.id], mine = PARTS[A][g[A]]; $('shBrand').textContent = BRANDS[x.brand].name; $('shName').textContent = x.name; $('shKind').textContent = x.kind; $('shText0').textContent = x.line; $('shFit').textContent = A === 'kite' ? `Made for ${x.best[0]} to ${x.best[1]} knots` : '';
    $('shBars').replaceChildren(...BARS[A].map((n, i) => { const r = el('div', 'br'), t = el('i'), f = el('u'), m = el('s'); f.style.width = x.bars[i] * 10 + '%'; m.style.left = mine.bars[i] * 10 + '%'; m.hidden = this.has; t.append(f, m); r.append(el('span', '', n), t); r.setAttribute('role', 'img'); r.setAttribute('aria-label', `${n}: ${x.bars[i]} of 10`); return r; }));
    const d = x.bars.map((v, i) => [v - mine.bars[i], i]), up = d.filter(q => q[0] > 0).sort((p, q) => q[0] - p[0])[0], dn = d.filter(q => q[0] < 0).sort((p, q) => p[0] - q[0])[0], W = WORDS[A], say = q => W[q[1]][q[0] > 0 ? 0 : 1]; $('shCmp').textContent = this.has ? 'This is the one you ride' : (s => s && `Next to your ${mine.name}, it ${s}.`)([up && say(up), dn && say(dn)].filter(Boolean).join(up && dn ? ' but ' : ''));
    const k = Object.keys(PARTS[A]); $('shAt').textContent = `${(A === 'board' ? k.length - 1 - k.indexOf(this.id) : k.indexOf(this.id)) + 1} of ${k.length}`; $('shStep').hidden = false; $('shTake').hidden = false; $('shTake').disabled = this.has; $('shTake').textContent = this.has ? 'You have it' : 'Take it'; $('shOwn').hidden = A !== 'kite'; $('shOwn').textContent = this.has && g.look ? 'Change your colours' : 'Make it yours'; if (this.editing) this.fill();
  }
  // ---- your own colours and words. They stay on this computer
  own(on) { if (on && !this.has) this.take(); this.editing = !!on; $('shMine').hidden = !on; $('shCard').classList.toggle('edit', !!on); if (on) { this.mine = this.o.gear().look; this.fill(); this.say('Now we’re talking. What colours?'); } }
  fill() { const l = this.mine || look({ kite: this.id || this.o.gear().kite, look: null }); l.c.forEach((c, i) => { $('shC' + i).value = c; }); $('shText').value = l.text; $('shHide').checked = this.o.hide(); for (const r of document.querySelectorAll('[name=art]')) r.checked = r.value === l.art; }
  paint(reset) { const g = this.o.gear(); this.mine = reset ? null : { c: [0, 1, 2].map(i => $('shC' + i).value), art: document.querySelector('[name=art]:checked')?.value || 'panel', text: $('shText').value.slice(0, 14) }; clearTimeout(this.later); this.later = setTimeout(() => this.o.take(tidy({ ...g, look: this.mine })), 220); }
  // ---- every frame: where to look from
  frame(S, dt) {
    const w = this.o.world(), m = w.shop; if (!m) return { shot: null }; this.wear = Math.max(0, (this.wear || 0) - dt); const A = this.area, it = m.items.find(i => i.part === A && i.id === this.id), l = inShop(S.pos.x, S.pos.z, 9) || { u: 0, w: 0 }, s = this.wear > 0 && A === 'harness' ? { p: [l.u - 1.80, 1.34, l.w - .72], to: [l.u, 1.00, l.w + .30], fov: 40 } : A === 'talk' ? SHOTS.talk : A === 'set' ? SHOTS.room : SHOTS[A](it), at = a => m.group.position.clone().add(new THREE.Vector3(...a)), o = shopAt(S.pos.z); m.group.position.set(o.x, o.y, o.z);
    const lk = it && A === 'kite' ? { ...(this.has ? look({ kite: this.id, look: this.mine }) : look({ kite: this.id, look: null })) } : null; if (lk && this.has && this.o.hide()) lk.text = ''; const now = performance.now(); if (!lk) m.preview(null); else if (m.kiteId !== this.id || now - (this.painted || 0) > 90) { this.painted = now; m.preview(this.id, lk); }
    if (this.mouse && !this.editing) { const r = this.ray ||= new THREE.Raycaster(); if ((this.n = (this.n || 0) + 1) % 3 === 0) { r.setFromCamera(new THREE.Vector2(...this.mouse), w.cam); this.hover = m.pick(r); } } else this.hover = null; $('shop').classList.toggle('hot', !!this.hover);
    const narrow = innerWidth < 760; return { shot: { p: at(s.p), to: at(s.to), fov: s.fov * (narrow ? 1.3 : 1) }, sel: this.set ? { set: this.set } : it ? { part: A, id: this.id } : null, hover: this.hover };
  }
}
const W0 = 1.6;
