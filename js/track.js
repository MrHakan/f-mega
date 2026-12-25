// Pist tanımları ve pist matematiği. DOM/WebGL kullanmaz; Node'da da çalışır (tools/sim-test.mjs).

const TAU = Math.PI * 2;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

/*
  pts: [x, z, yükseklik, yarı genişlik?]  (metre; -z kuzey)
  Özellik konumları (at/from/to) turun oranı olarak verilir (0..1).
    gust  : rüzgâr şeridi (üstünden geçince hız + rüzgâr)
    dock  : gövde onarım şeridi
    gap   : yolun olmadığı bölüm, önünde rampa vardır
    open  : korkuluksuz bölüm, dışarı çıkan uçuruma düşer
    cross : yan rüzgâr bölümü (dir: +1 sağa iter)
    ice   : düşük tutunma
    twist : yolun kendi ekseninde tam dönüşü
    tube  : the road curls up into a closed pipe; walls and ceiling are drivable, the middle is unlit
    post  : pillar across the pipe, floor to ceiling
  dive: leaving an open edge can land you on a lower stretch of the same road
*/
export const TRACKS = [
  {
    id: 'kizil',
    width: 12, laps: 3, dive: true,
    pts: [
      [-200, 400, 60], [100, 400, 60], [400, 390, 62], [600, 310, 68], [685, 140, 76], [690, -60, 80], [690, -270, 80],
      [765, -440, 77], [925, -500, 72], [1080, -420, 66], [1125, -240, 59], [1080, -60, 52], [945, 40, 46], [800, 10, 42], [715, -120, 39],
      [708, -310, 37], [670, -500, 37], [560, -650, 39], [390, -725, 42], [170, -745, 46], [-60, -725, 48], [-280, -690, 47], [-470, -590, 46],
      [-590, -420, 48], [-620, -220, 54], [-570, -40, 60], [-600, 140, 63], [-550, 310, 61], [-400, 395, 60],
    ],
    features: [
      { type: 'gust', at: 0.045, x: 0, len: 34 }, { type: 'gust', at: 0.265, x: -4, len: 30 }, { type: 'dock', at: 0.315, x: 6.5, len: 74 },
      { type: 'open', from: 0.181, to: 0.217 }, { type: 'gust', at: 0.445, x: 4, len: 30 },
      { type: 'tube', from: 0.525, to: 0.74 },
      { type: 'post', at: 0.605, x: 0, len: 2 }, { type: 'post', at: 0.632, x: 6, len: 2 }, { type: 'post', at: 0.656, x: -6, len: 2 }, { type: 'post', at: 0.68, x: 0, len: 2 },
      { type: 'gap', at: 0.815, len: 38 }, { type: 'gust', at: 0.785, x: 0, len: 26 }, { type: 'gust', at: 0.91, x: 4, len: 28 },
    ],
  },
  {
    id: 'fener',
    width: 13, laps: 3,
    pts: [
      [0, 300, 14], [0, 0, 14], [0, -300, 16], [70, -530, 24], [270, -660, 32], [480, -600, 32],
      [575, -410, 24], [545, -200, 18], [640, -10, 18], [830, 90, 24], [960, 260, 32], [890, 460, 34],
      [690, 530, 26], [490, 480, 18], [330, 570, 14], [160, 610, 12], [35, 500, 12],
    ],
    features: [
      { type: 'gust', at: 0.075, x: 0, len: 34 }, { type: 'gust', at: 0.235, x: 5, len: 30 },
      { type: 'gust', at: 0.41, x: -5, len: 30 }, { type: 'gust', at: 0.66, x: 4, len: 30 },
      { type: 'gust', at: 0.83, x: -4, len: 30 }, { type: 'gap', at: 0.125, len: 34 },
      { type: 'dock', at: 0.955, x: 7.5, len: 80 },
    ],
  },
  {
    id: 'burun',
    width: 12, laps: 3,
    pts: [
      [-330, 0, 14], [0, 0, 14], [290, 0, 14], [520, 70, 18], [640, 260, 26], [560, 460, 32],
      [345, 510, 34], [190, 390, 38], [120, 200, 42], [60, 0, 44], [0, -210, 40], [-95, -410, 34],
      [-290, -530, 28], [-520, -500, 24], [-650, -330, 22], [-690, -130, 24], [-800, 40, 24],
      [-850, 240, 20], [-750, 400, 16], [-590, 400, 14], [-500, 240, 14], [-450, 70, 14],
    ],
    features: [
      { type: 'gust', at: 0.09, x: 0, len: 34 }, { type: 'gust', at: 0.3, x: -5, len: 30 },
      { type: 'gust', at: 0.525, x: 4, len: 30 }, { type: 'gust', at: 0.72, x: -4, len: 28 },
      { type: 'gust', at: 0.905, x: 4, len: 26 },
      { type: 'cross', from: 0.385, to: 0.5, dir: 1 }, { type: 'open', from: 0.4, to: 0.485 },
      { type: 'cross', from: 0.1, to: 0.16, dir: -1 },
      { type: 'gap', at: 0.62, len: 38 }, { type: 'dock', at: 0.965, x: -7, len: 70 },
    ],
    lightning: true,
  },
  {
    id: 'kutup',
    width: 11.5, laps: 3,
    pts: [
      [0, 260, 20], [0, 0, 26], [0, -260, 32], [0, -480, 32], [90, -680, 28], [290, -780, 24],
      [490, -690, 22], [540, -490, 24], [430, -310, 28], [400, -110, 30], [530, 50, 28],
      [760, 90, 26], [980, 60, 28], [1180, 130, 32], [1240, 330, 36], [1100, 490, 36],
      [880, 480, 30], [680, 480, 24], [500, 600, 18], [270, 660, 16], [70, 540, 18],
    ],
    features: [
      { type: 'twist', from: 0.045, to: 0.165, turns: 1 },
      { type: 'gust', at: 0.03, x: 0, len: 30 }, { type: 'gust', at: 0.295, x: -4, len: 28 },
      { type: 'gust', at: 0.52, x: 0, len: 34 }, { type: 'gust', at: 0.73, x: 4, len: 28 },
      { type: 'gust', at: 0.875, x: -4, len: 28 },
      { type: 'ice', from: 0.335, to: 0.385 }, { type: 'ice', from: 0.655, to: 0.7 }, { type: 'ice', from: 0.9, to: 0.935 },
      { type: 'gap', at: 0.555, len: 36 }, { type: 'gap', at: 0.785, len: 40 },
      { type: 'open', from: 0.525, to: 0.6 }, { type: 'dock', at: 0.965, x: 6.5, len: 64 }, { type: 'shed', from: 0.42, to: 0.5 },
    ],
  },
  {
    id: 'derin',
    width: 12, laps: 3,
    pts: [
      [330, 0, 16], [80, 0, 16], [-180, 0, 15], [-400, -40, 6], [-590, -170, -14], [-680, -370, -30], [-610, -570, -36], [-410, -660, -36],
      [-200, -580, -34], [-70, -400, -34], [20, -190, -34], [40, 40, -34], [-60, 240, -32], [-240, 350, -20], [-440, 370, 0], [-620, 450, 16],
      [-660, 620, 24], [-520, 750, 28], [-300, 740, 28], [-90, 640, 26], [150, 610, 24], [380, 560, 22], [560, 400, 20], [590, 190, 18], [490, 40, 16],
    ],
    features: [
      { type: 'tunnel', from: 0.128, to: 0.592 },
      { type: 'gust', at: 0.06, x: 0, len: 32 }, { type: 'gust', at: 0.2, x: 4, len: 30 }, { type: 'gust', at: 0.335, x: -4, len: 30 },
      { type: 'gust', at: 0.46, x: 0, len: 36 }, { type: 'gust', at: 0.69, x: -4, len: 28 }, { type: 'gust', at: 0.89, x: 4, len: 28 },
      { type: 'gap', at: 0.785, len: 38 }, { type: 'dock', at: 0.965, x: 7, len: 66 },
    ],
  },
];

const RAMP = 30, RAMP_H = 2.4, CURL = 95;
export const TUBE_R = 9, TUBE_W = TUBE_R * TAU;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

function catmull(p0, p1, p2, p3, t) { // merkezcil Catmull-Rom
  const d = (a, b) => Math.max(1e-4, Math.pow(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), 0.5));
  const t0 = 0, t1 = d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3), u = lerp(t1, t2, t), o = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    const a1 = (t1 - u) / (t1 - t0) * p0[i] + (u - t0) / (t1 - t0) * p1[i];
    const a2 = (t2 - u) / (t2 - t1) * p1[i] + (u - t1) / (t2 - t1) * p2[i];
    const a3 = (t3 - u) / (t3 - t2) * p2[i] + (u - t2) / (t3 - t2) * p3[i];
    const b1 = (t2 - u) / (t2 - t0) * a1 + (u - t0) / (t2 - t0) * a2;
    const b2 = (t3 - u) / (t3 - t1) * a2 + (u - t1) / (t3 - t1) * a3;
    o[i] = (t2 - u) / (t2 - t1) * b1 + (u - t1) / (t2 - t1) * b2;
  }
  return o;
}

export class Track {
  constructor(def) {
    this.def = def;
    const P = def.pts.map((p) => [p[0], p[2], p[1]]), n = P.length;
    const raw = [], SUB = 60;
    for (let i = 0; i < n; i++) for (let j = 0; j < SUB; j++)
      raw.push(catmull(P[(i + n - 1) % n], P[i], P[(i + 1) % n], P[(i + 2) % n], j / SUB));
    // yay uzunluğuna göre yeniden örnekle
    const acc = [0];
    for (let i = 1; i <= raw.length; i++) acc.push(acc[i - 1] + Math.hypot(...sub(raw[i % raw.length], raw[i - 1])));
    const L = this.length = acc[raw.length], N = this.n = Math.round(L / 4);
    this.ds = L / N;
    const pos = []; let k = 0;
    for (let i = 0; i < N; i++) {
      const s = i * this.ds;
      while (acc[k + 1] < s) k++;
      const t = (s - acc[k]) / (acc[k + 1] - acc[k]), a = raw[k], b = raw[(k + 1) % raw.length];
      pos.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]);
    }
    const wrap = (i) => (i + N) % N;
    const T = pos.map((_, i) => norm(sub(pos[wrap(i + 1)], pos[wrap(i - 1)])));
    let kh = T.map((t, i) => {
      const d = sub(T[wrap(i + 1)], T[wrap(i - 1)]), R = norm(cross(t, [0, 1, 0]));
      return dot(d, R) / (2 * this.ds);
    });
    kh = kh.map((_, i) => { let s = 0, w = 0; for (let j = -6; j <= 6; j++) { const g = 7 - Math.abs(j); s += kh[wrap(i + j)] * g; w += g; } return s / w; });
    let bank = kh.map((v) => clamp(v * 62, -0.62, 0.62));
    bank = bank.map((_, i) => { let s = 0; for (let j = -8; j <= 8; j++) s += bank[wrap(i + j)]; return s / 17; });
    this.pos = pos; this.T = T; this.k = kh; this.R = []; this.U = []; this.roll = [];
    const F = this.features = def.features.map((f) => {
      const o = { ...f };
      if ('at' in f) { o.s0 = f.at * L; o.s1 = o.s0 + f.len; } else { o.s0 = f.from * L; o.s1 = f.to * L; }
      return o;
    });
    for (let i = 0; i < N; i++) {
      const s = i * this.ds; let a = bank[i];
      for (const f of F) if (f.type === 'twist') a += smooth((s - f.s0) / (f.s1 - f.s0)) * TAU * f.turns;
      const R0 = norm(cross(T[i], [0, 1, 0])), U0 = cross(R0, T[i]), c = Math.cos(a), sn = Math.sin(a);
      this.R.push([0, 1, 2].map((q) => R0[q] * c - U0[q] * sn));
      this.U.push([0, 1, 2].map((q) => U0[q] * c + R0[q] * sn));
      this.roll.push(a);
    }
    this.hw = def.width;
    this.gaps = F.filter((f) => f.type === 'gap');
    this.pads = F.filter((f) => f.type === 'gust' || f.type === 'dock');
    this.zones = F.filter((f) => f.from !== undefined);
    this.tube = F.find((f) => f.type === 'tube') || null; this.posts = F.filter((f) => f.type === 'post');
  }
  wrap(s) { s %= this.length; return s < 0 ? s + this.length : s; }
  /** s konumundaki çerçeve; out yeniden kullanılabilir. */
  frame(s, out = { p: [0, 0, 0], t: [0, 0, 0], r: [0, 0, 0], u: [0, 0, 0] }) {
    const f = this.wrap(s) / this.ds, i = Math.floor(f) % this.n, j = (i + 1) % this.n, w = f - Math.floor(f);
    for (let q = 0; q < 3; q++) {
      out.p[q] = lerp(this.pos[i][q], this.pos[j][q], w); out.t[q] = lerp(this.T[i][q], this.T[j][q], w);
      out.r[q] = lerp(this.R[i][q], this.R[j][q], w); out.u[q] = lerp(this.U[i][q], this.U[j][q], w);
    }
    return out;
  }
  /** 0 flat road … 1 closed pipe */
  curl(s) { const z = this.tube; if (!z) return 0; s = this.wrap(s); return s <= z.s0 || s >= z.s1 ? 0 : smooth((s - z.s0) / CURL) * smooth((z.s1 - s) / CURL); }
  /** 0 lit … 1 pitch dark */
  dark(s) { const z = this.tube; if (!z) return 0; s = this.wrap(s); const l = z.s1 - z.s0; return s <= z.s0 || s >= z.s1 ? 0 : smooth((s - z.s0 - l * 0.27) / 45) * smooth((z.s1 - l * 0.13 - s) / 45); }
  /** half width of the drivable surface */
  lim(s) { const k = this.curl(s); return k ? lerp(this.hw, TUBE_W / 2, k) : this.hw; }
  /** sideways offset from the axis once the curl is taken into account */
  lat(s, x) { const k = this.curl(s) / TUBE_R; return k ? Math.sin(k * x) / k : x; }
  /** shortest sideways way from b to a; wraps around inside the closed pipe */
  side(s, a, b) { let d = a - b; if (this.tube && this.curl(s) > 0.999) d -= Math.round(d / TUBE_W) * TUBE_W; return d; }
  /** frame at (s, x, y) on the road surface, following the curl */
  at(s, x, y = 0, out) {
    const f = this.frame(s, out), k = this.curl(s) / TUBE_R, { p, r, u } = f;
    if (!k) { for (let q = 0; q < 3; q++) p[q] += r[q] * x + u[q] * y; return f; }
    const c = Math.cos(k * x), n = Math.sin(k * x), X = n / k, Y = (1 - c) / k;
    for (let q = 0; q < 3; q++) { const a = r[q], b = u[q]; p[q] += a * X + b * Y; r[q] = a * c + b * n; u[q] = b * c - a * n; p[q] += u[q] * y; }
    return f;
  }
  /** the stretch of road under a falling car: { s, x, h: height above it, turn } or null. wide: metres past the edge that still count */
  below(s, x, y, wide = 0) {
    const f = this.at(s, x, y), { p, t } = f, s0 = this.wrap(s); let best = -1, bd = this.hw + 4 + wide;
    for (let i = 0; i < this.n; i++) {
      const q = this.pos[i], d = Math.hypot(q[0] - p[0], q[2] - p[2]); if (d >= bd || p[1] - q[1] < -5) continue;
      let ds = Math.abs(i * this.ds - s0); ds = Math.min(ds, this.length - ds); if (ds > 200) { bd = d; best = i; }
    }
    if (best < 0) return null; const q = this.pos[best], T = this.T[best], R = this.R[best], v = [p[0] - q[0], 0, p[2] - q[2]], dx = dot(v, R);
    return Math.abs(dx) > this.hw - 1 + wide ? null : { s: best * this.ds + dot(v, T), x: dx, h: p[1] - q[1] - R[1] * dx, turn: Math.atan2(dot(t, R), dot(t, T)) };
  }
  curv(s) { const f = this.wrap(s) / this.ds, i = Math.floor(f) % this.n; return lerp(this.k[i], this.k[(i + 1) % this.n], f - Math.floor(f)); }
  /** Yol yüzeyinin eksene göre yüksekliği (rampa) ve eğimi; boşlukta null. */
  surface(s) {
    s = this.wrap(s);
    for (const g of this.gaps) {
      if (s >= g.s0 && s <= g.s1) return null;
      const d = g.s0 - s;
      if (d > 0 && d < RAMP) { const t = 1 - d / RAMP; return { y: RAMP_H * t * t, slope: 2 * RAMP_H * t / RAMP }; }
    }
    return FLAT;
  }
  zone(type, s) { s = this.wrap(s); for (const z of this.zones) if (z.type === type && s >= z.s0 && s <= z.s1) return z; return null; }
  pad(s, x) { s = this.wrap(s); for (const p of this.pads) if (s >= p.s0 && s <= p.s1 && Math.abs(x - p.x) < 3.2) return p; return null; }
}
const FLAT = { y: 0, slope: 0 };
