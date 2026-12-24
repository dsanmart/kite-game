// Mouse position is the control bar. Keyboard is the board and the body. A gamepad works as well.
import { emptyInput } from './sim/rider.js';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export class Input {
  constructor(el) {
    this.k = new Set(); this.mx = 0; this.my = 0; this.sens = 1; this.i = emptyInput(); this.on = {}; this.pad = false; this.used = {}; this.over = false; this.rest = 0;
    addEventListener('pointermove', e => { this.mx = clamp((e.clientX / innerWidth - .5) * 2, -1, 1); this.my = clamp((e.clientY / innerHeight - .5) * 2, -1, 1); this.pad = false; this.moved = (this.moved || 0) + Math.abs(e.movementX || 0) + Math.abs(e.movementY || 0); });
    addEventListener('keydown', e => { if (e.repeat) { if (/Space|Arrow/.test(e.code)) e.preventDefault(); return; } if (e.metaKey || e.ctrlKey || e.altKey) return; if (/^(Space|Arrow|Tab)/.test(e.code) && e.code !== 'Tab' && !/^(BUTTON|INPUT|SELECT)$/.test(e.target.tagName)) e.preventDefault(); this.k.add(e.code); this.on[e.code]?.(e); });
    addEventListener('keyup', e => this.k.delete(e.code)); addEventListener('blur', () => { this.k.clear(); this.on.blur?.(); });
  }
  key(...c) { return c.some(x => this.k.has(x)) ? 1 : 0; }
  // hands still for a moment: after a menu the mouse is wherever you last clicked, which should not throw the kite
  // the bar waits until you really move it
  calm(t = 1.4) { this.rest = t; this.moved = 0; }
  read(dt = .016) {
    const i = this.i, dz = (x, d) => Math.abs(x) < d ? 0 : (x - Math.sign(x) * d) / (1 - d); const bar = x => { const a = Math.min(1, Math.abs(x)); return Math.sign(x) * a * (.55 + .45 * a); }; let steer = bar(dz(this.mx * 1.55 * this.sens, .05)), sheet = clamp(.5 + this.my * .85, 0, 1);
    i.turn = this.key('KeyD', 'ArrowRight') - this.key('KeyA', 'ArrowLeft'); i.edge = this.key('KeyS', 'ArrowDown') - this.key('KeyW', 'ArrowUp'); i.load = !!this.key('Space'); i.grabF = !!this.key('KeyQ'); i.grabB = !!this.key('KeyE'); i.off = !!this.key('KeyF'); i.pass = !!this.key('KeyX');
    const g = [...(navigator.getGamepads?.() || [])].find(Boolean);
    if (g) { const a = g.axes, b = n => g.buttons[n]?.value || 0; if (a.some(x => Math.abs(x) > .3) || g.buttons.some(x => x.pressed)) this.pad = true;
      if (this.pad) { steer = dz(a[2] || 0, .12) * 1.1; sheet = clamp(.5 + .5 * b(7) - .5 * b(6), 0, 1); i.turn = dz(a[0] || 0, .2); i.edge = dz(a[1] || 0, .25); i.load = b(0) > .4 || b(5) > .4; i.grabF = b(2) > .4; i.grabB = b(1) > .4; i.off = b(3) > .4; i.pass = b(4) > .4; for (const [n, c] of [[9, 'Escape'], [8, 'KeyC'], [12, 'KeyR']]) { const p = b(n) > .5; if (p && !this.used[n]) this.on[c]?.(); this.used[n] = p; } } }
    if (this.rest > 0) { this.rest = this.moved < 12 ? Math.max(.36, this.rest - dt) : this.rest - dt; if (this.rest < 1 && Math.abs(this.mx) < .3) this.rest = Math.min(this.rest, .25); }
    const w = this.pad ? 1 : this.over ? 0 : 1 - Math.min(1, Math.max(0, this.rest) / .35); i.steer = clamp(steer, -1, 1) * w; i.sheet = .5 + (sheet - .5) * w; return i;
  }
}
