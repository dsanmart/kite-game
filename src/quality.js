// Which picture quality suits this computer? A first guess from the name of the graphics card, checked by measuring in the menu.
const ORDER = ['low', 'medium', 'high'];
export const step = (q, by) => ORDER[Math.min(2, Math.max(0, ORDER.indexOf(q) + by))];
export function guess() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2'), x = gl.getExtension('WEBGL_debug_renderer_info'), n = x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : ''; gl.getExtension('WEBGL_lose_context')?.loseContext();
    if (/swiftshader|llvmpipe|software|basic render|mali|adreno|powervr|gma|hd graphics|uhd graphics/i.test(n)) return 'low'; if (/apple m\d+ (pro|max|ultra)|apple m[3-9]|rtx|gtx 1[06][678]0|rx (5[67]|6[6-9]|7|9)\d\d/i.test(n)) return 'high';
  } catch { /* no name: start in the middle */ } return 'medium';
}
// time the graphics card itself spends on a frame, where the browser tells (Chrome and Edge do)
export class GpuTimer {
  constructor(gl) { this.gl = gl; this.x = gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.q = []; this.ms = null; }
  begin() { if (!this.x || this.on || this.q.length > 3) return; this.cur = this.gl.createQuery(); this.gl.beginQuery(this.x.TIME_ELAPSED_EXT, this.cur); this.on = true; }
  end() { if (!this.on) return; this.gl.endQuery(this.x.TIME_ELAPSED_EXT); this.q.push(this.cur); this.on = false; const a = this.q[0]; if (this.gl.getQueryParameter(a, this.gl.QUERY_RESULT_AVAILABLE)) { this.q.shift(); if (!this.gl.getParameter(this.x.GPU_DISJOINT_EXT)) { const t = this.gl.getQueryParameter(a, this.gl.QUERY_RESULT) / 1e6; this.ms = this.ms == null ? t : this.ms * .9 + t * .1; } this.gl.deleteQuery(a); } }
}
// after a few seconds of measuring: stay, or go one step up or down? ms: whole frame, gpu: graphics card alone (or null), res: how far the resolution was already cut
export function verdict(q, ms, gpu, res) { if (ms > 24 || (ms > 19 && res < .75)) return step(q, -1); if (gpu != null && gpu < (q === 'low' ? 5 : 6) && ms < 18.5 && res >= .99) return step(q, 1); return q; }
