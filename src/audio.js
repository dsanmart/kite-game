// All sound is synthesised: wind in your ears, hum in the lines, hiss under the board, splashes.
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export class Sound {
  constructor() { this.vol = .8; this.ready = false; }
  start() {                                                         // must be called from a click
    if (this.ready) { this.c.resume?.(); return; } const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.c = new AC(), n = c.sampleRate * 3, b = this.noise = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); let last = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; last = last * .86 + w * .14; d[i] = w * .35 + last * 1.6; }
    this.out = c.createGain(); this.out.gain.value = 0; const comp = c.createDynamicsCompressor(); this.out.connect(comp); comp.connect(c.destination);
    const loop = (type, f, q) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; s.loopStart = Math.random(); const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(this.out); s.start(0, Math.random() * 2); return { fl, g }; };
    this.wind = loop('bandpass', 420, .7); this.gust = loop('bandpass', 900, 3); this.hiss = loop('highpass', 2400, .4); this.wash = loop('lowpass', 420, .5); this.whoosh = loop('bandpass', 260, 2.2);
    const o = c.createOscillator(), o2 = c.createOscillator(), hf = c.createBiquadFilter(), hg = c.createGain(); o.type = 'sawtooth'; o2.type = 'triangle'; hf.type = 'bandpass'; hf.Q.value = 6; hg.gain.value = 0; o.connect(hf); o2.connect(hf); hf.connect(hg); hg.connect(this.out); o.start(); o2.start(); this.hum = { o, o2, hf, hg }; this.ready = true;
  }
  set(p, v, t = .08) { p.setTargetAtTime(v, this.c.currentTime, t); }
  update(S, knots, on) {
    if (!this.ready) return; this.set(this.out.gain, on ? this.vol : 0, on ? .25 : .08); if (!on) return;
    const w = Math.hypot(S.vel.x - knots * .514, S.vel.y, S.vel.z), v = clamp(w / 24, 0, 1), ride = S.mode === 'ride' ? 1 : 0, sp = clamp(S.speed / 15, 0, 1), T = clamp(S.tension / 3200, 0, 1.3), ka = clamp(S.airspeed / 45, 0, 1.2), L = Math.sin(S.t * 1.3) * .5 + Math.sin(S.t * 2.9) * .3;
    this.set(this.wind.g.gain, .10 + .42 * v * v); this.set(this.wind.fl.frequency, 300 + 620 * v + 60 * L); this.set(this.gust.g.gain, .05 * v * (1 + L)); this.set(this.gust.fl.frequency, 800 + 700 * v + 160 * L);
    this.set(this.hiss.g.gain, ride * sp * (.05 + .13 * S.edge + .10 * Math.abs(S.carve)), .04); this.set(this.wash.g.gain, ride ? .16 + .34 * sp : .07, .05);
    this.set(this.whoosh.g.gain, .30 * ka * ka * ka); this.set(this.whoosh.fl.frequency, 170 + 330 * ka);
    const f = 74 + 78 * T; this.set(this.hum.o.frequency, f); this.set(this.hum.o2.frequency, f * 2.01); this.set(this.hum.hf.frequency, f * 3.2); this.set(this.hum.hg.gain, .014 + .075 * T * T);
  }
  hit(k, low = 1) {                                                  // splash
    if (!this.ready || !this.vol) return; const c = this.c, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; f.type = 'lowpass'; f.frequency.setValueAtTime(5200, t); f.frequency.exponentialRampToValueAtTime(380, t + .5 + k * .5); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.25 + .65 * k, t + .012); g.gain.exponentialRampToValueAtTime(.001, t + .5 + k * .9); s.connect(f); f.connect(g); g.connect(this.out); s.start(t, Math.random() * 2, 1.6);
    if (low) { const o = c.createOscillator(), h = c.createGain(); o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(38, t + .22); h.gain.setValueAtTime(.55 * k, t); h.gain.exponentialRampToValueAtTime(.001, t + .28); o.connect(h); h.connect(this.out); o.start(t); o.stop(t + .3); }
  }
  // a whale breathing out, far away
  blow(k) { if (!this.ready || !this.vol || k < .01) return; const c = this.c, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true; f.type = 'bandpass'; f.Q.value = .8; f.frequency.setValueAtTime(420, t); f.frequency.exponentialRampToValueAtTime(1150, t + .22); f.frequency.exponentialRampToValueAtTime(330, t + 1.5); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.30 * k, t + .12); g.gain.exponentialRampToValueAtTime(.0001, t + 1.6); s.connect(f).connect(g).connect(this.out); s.start(t); s.stop(t + 1.7); }
  tone(f, d = .5, v = .07, at = 0) { if (!this.ready || !this.vol) return; const c = this.c, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .01); g.gain.exponentialRampToValueAtTime(.0005, t + d); o.connect(g); g.connect(this.out); o.start(t); o.stop(t + d + .05); }
}
