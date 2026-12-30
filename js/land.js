// The height of the ground. Kept free of three.js, so that js/land-worker.js can work out the big grid on another processor core.
import { TRACKS, Track, TUBE_R } from './track.js';

export const wave = (x, z) => Math.sin(x * 0.021 + 1.3) * Math.cos(z * 0.017) + 0.5 * Math.sin(x * 0.047 + z * 0.039) + 0.3 * Math.cos(z * 0.083 - x * 0.061);
export const crag = (x, z) => Math.abs(Math.sin(x * 0.11 + 2 * Math.sin(z * 0.05))) + Math.abs(Math.sin(z * 0.13 + 2 * Math.cos(x * 0.043))) - 1;
/** Ground height: just below the lowest road nearby, following the road's altitude further out. A generator, like everything that builds a track: see jobs.js */
export function* makeLand(track) {
  const open = [], pipe = [], hw = track.hw;
  for (let s = 0; s < track.length; s += 7) {
    if (track.zone('open', s)) yield;
    const f = track.frame(s), under = !!track.zone('tunnel', s), ravine = track.gaps.some((q) => s > q.s0 - 3 && s < q.s1 + 3) || (!track.tube && track.zone('open', s));
    const y = f.p[1] - 3 - hw * Math.sqrt(Math.max(0, 1 - f.u[1] * f.u[1])) - 11 * Math.max(0, 0.6 - f.u[1]) - (ravine ? 22 : 0); // lower where the road rolls over, falls away or has no rail
    (under || track.curl(s) > 0.97 ? pipe : open).push([f.p[0], f.p[2], y, under ? Math.max(2, f.p[1]) : f.p[1]]);
    // the leap: a canyon from the open edge down to the road below
    if (track.zone('open', s)) for (const sg of [-1, 1]) { let low = null, at = 0; for (let x = hw + 6; x < 190 && !low; x += 6) { const e = track.at(s, sg * x, 0).p.slice(); for (let j = 0; j < track.n; j += 3) { const q = track.pos[j]; if (q[1] < f.p[1] - 14 && Math.hypot(q[0] - e[0], q[2] - e[2]) < 9) { low = q[1]; at = x; break; } } } if (low !== null) for (let x = hw + 5; x <= at; x += 8) { const e = track.at(s, sg * x, 0).p; open.push([e[0], e[2], low - 4, low]); } }
  }
  const O = Float64Array.from(open.flat()), Q = Float64Array.from(pipe.flat()); // asked tens of thousands of times per track, so plain numbers in a row
  return (x, z) => {
    let cap = 1e9, wsum = 0, ysum = 0, near = 1e9, top = 0;
    for (let i = 0; i < O.length; i += 4) { const dx = O[i] - x, dz = O[i + 1] - z, d2 = dx * dx + dz * dz, d = Math.sqrt(d2) - hw - 13, lim = O[i + 2] + 1.5 * (d > 0 ? d : 0); if (lim < cap) cap = lim; const w = 1 / (d2 + 900); wsum += w; ysum += O[i + 3] * w; }
    for (let i = 0; i < Q.length; i += 4) { const dx = Q[i] - x, dz = Q[i + 1] - z, d2 = dx * dx + dz * dz, w = 1 / (d2 + 900); wsum += w; ysum += Q[i + 3] * w; if (d2 < near) { near = d2; top = Q[i + 3]; } }
    const n = wave(x, z), k = crag(x, z); let h = ysum / wsum - 8 + n * 4 + k * 1.6; const d = Math.sqrt(near);
    if (d < 150) h = Math.max(h, top + TUBE_R * 2 + 9 + n * 7 + k * 7 - Math.pow(Math.max(0, d - 16) / 15, 1.6) * 5); // mountain over the pipe
    return Math.min(h, cap - Math.max(0, k) * 0.8);
  };
}

/** The grid the ground is drawn on: every 8 metres around the road, wider and wider towards the horizon */
export function plain(track) {
  const xs = track.pos.map((q) => q[0]), zs = track.pos.map((q) => q[2]), axis = (a, b, st) => { const o = []; for (let v = a - 90; v <= b + 90; v += st) o.push(v); for (let k = st, v = o[0]; v > a - 2600; k *= 1.35) o.unshift((v -= k)); for (let k = st, v = o[o.length - 1]; v < b + 2600; k *= 1.35) o.push((v += k)); return o; };
  return { X: axis(Math.min(...xs), Math.max(...xs), 8), Z: axis(Math.min(...zs), Math.max(...zs), 8) };
}
/** Ground heights on that grid, row by row */
export function survey(id) {
  const track = new Track(TRACKS.find((t) => t.id === id)), { X, Z } = plain(track), go = makeLand(track), H = new Float64Array(X.length * Z.length); let r; while (!(r = go.next()).done); const land = r.value;
  let n = 0; for (const z of Z) for (const x of X) H[n++] = land(x, z); return H;
}
let worker = null, broken = typeof Worker === 'undefined'; const asked = new Map();
/** The same from the worker. Resolves to null if the browser does not let it run; the caller then does the sums itself */
export function heights(id) {
  if (!asked.has(id)) asked.set(id, broken ? Promise.resolve(null) : new Promise((ok) => {
    const none = () => { broken = true; ok(null); }, late = setTimeout(none, 6000);
    try { worker ??= new Worker(new URL('./land-worker.js', import.meta.url), { type: 'module' }); } catch { return none(); }
    worker.addEventListener('message', ({ data }) => { if (data.id === id) { clearTimeout(late); ok(data.H); } }); worker.addEventListener('error', none); worker.postMessage(id);
  }));
  return asked.get(id);
}
