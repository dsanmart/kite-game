// The models travel as text. Inside, every list of numbers is stored as differences, the low bytes first and then the high ones, because that squeezes much better (tools/pack-models.mjs).
// Here they become an ordinary .glb again. text: the base64 text, z: for each list [where, how many rows, numbers in a row, bytes in a number]
export function unpackGlb({ text, z }) {
  const t = atob(text.replace(/\s+/g, '')), b = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i);
  for (const [at, n, w, s] of z) { const src = b.slice(at, at + n * w * s); for (let c = 0; c < w; c++) { let v = 0; for (let r = 0; r < n; r++) { let d = 0; for (let k = s - 1; k >= 0; k--) d = d * 256 + src[(c * s + k) * n + r]; v = v + (d >>> 1 ^ -(d & 1)) | 0; for (let k = 0; k < s; k++) b[at + (r * w + c) * s + k] = v >> 8 * k & 255; } } }
  return b.buffer;
}
