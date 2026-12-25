// Yarış fiziği, yapay zekâ ve kurallar. Pist uzayında çalışır:
//   dist = eksen boyunca toplam yol, x = eksene yanal uzaklık (+ sağ), y = yoldan yükseklik.
import { clamp, lerp, TUBE_R, TUBE_W } from './track.js';

export const CRAFTS = [
  { id: 'marti', vmax: 118, accel: 44, turn: 1.12, grip: 5.6, mass: 1, bars: [7, 7, 7, 6] },
  { id: 'vatoz', vmax: 115, accel: 46, turn: 1.3, grip: 7, mass: 0.9, bars: [6, 8, 10, 5] },
  { id: 'kilic', vmax: 123, accel: 37, turn: 1.0, grip: 4.9, mass: 0.85, bars: [10, 5, 5, 4] },
  { id: 'yengec', vmax: 116.5, accel: 42, turn: 1.06, grip: 5.9, mass: 1.5, bars: [6, 6, 6, 10] },
];
export const LEVELS = [
  { id: 'cirak', pace: 0.93, wobble: 1.6, hit: 0.15, boost: 60, taps: 2.3, dive: 0.1 },
  { id: 'kaptan', pace: 0.985, wobble: 0.8, hit: 0.45, boost: 40, taps: 3.7, dive: 0.45 },
  { id: 'reis', pace: 1.02, wobble: 0.3, hit: 0.75, boost: 25, taps: 5, dive: 0.8 },
];
export const NO_INPUT = Object.freeze({ steer: 0, gas: 0, brake: 0, boost: 0, drift: 0, dash: 0, whirl: 0 });
/** Whirl: spikes out, two full turns. Reach is measured between car centres. */
export const WHIRL = { cost: 35, time: 0.85, reach: 5.4, along: 6.6 };

const G = 50, ASSIST = 0.35, HALF = 1.7;
// Kilitlenme: arabalar arası mesafe, en uzun süre, bir itişin ağırlığı
export const CLASH = { gap: 3.42, max: 2.8, tap: 0.125, hold: 0.22, rest: 6 };

export class Racer {
  constructor(track, craft, { x = 0, dist = -24, name = craft.id } = {}) {
    Object.assign(this, {
      track, craft, name, dist, x, y: 0, v: 0, hd: 0, vd: 0, vy: 0, slopeV: 0, steer: 0, dashV: 0, dashT: 0,
      hull: 100, wind: 30, air: false, out: 0, safe: 0, gustT: 0, stall: 0, spin: 0, draft: 0, crossT: 0,
      boosting: false, drifting: false, padOn: null, whirlT: 0, whirlHit: false, over: false, pace: 1, press: null, held: false, events: [],
      lapTimes: [], lapDone: 0, finish: null, topV: 0, gasOn: 0,
    });
  }
  emit(type, d = {}) { this.events.push({ type, ...d }); }
  hurt(n) {
    if (this.safe > 0 || this.out > 0) return;
    this.hull -= n / this.craft.mass;
    if (this.hull <= 0) { this.hull = 0; this.out = 2.2; this.emit('wreck'); }
  }
  respawn() {
    const s = this.track.wrap(this.dist);
    for (const g of this.track.gaps) if (s > g.s0 - 40 && s < g.s1 + 6) this.dist += g.s1 + 12 - s;
    Object.assign(this, { x: 0, y: 0, v: 48, hd: 0, vd: 0, vy: 0, dashV: 0, air: false, over: false, whirlT: 0, out: 0, safe: 1.8, spin: 0, hull: Math.max(this.hull, 45) });
    this.emit('respawn');
  }
  /** Fell off an open edge and came down on the road below */
  drop(q) {
    const from = this.dist, cost = 48;
    let d = this.track.wrap(q.s - this.track.wrap(this.dist)); if (d > this.track.length / 2) d -= this.track.length;
    this.emit('dive', { dx: q.x - this.x, dy: -this.y, turn: q.turn, gain: d });
    const hd = clamp(this.hd + q.turn, -0.5, 0.5); Object.assign(this, { x: q.x, y: 0, vy: 0, air: false, over: false, hd, vd: hd * 0.5, dashV: 0, stall: 0.9, v: this.v * 0.25 }); this.dist += d;
    this.hurt(cost * this.craft.mass); if (this.out > 0) this.dist = from; // too damaged to survive the landing: no shortcut
  }
  /** Kilitlenme sırasında: yol takibi otomatik, yanal konumu düello belirler */
  glide(dt, x, lean, v) {
    for (const k of ['safe', 'gustT', 'dashT']) if (this[k] > 0) this[k] -= dt;
    const tr = this.track; this.v = v; this.dist += v / Math.max(0.5, 1 - tr.curv(this.dist) * this.x) * dt; this.x = x; this.topV = Math.max(this.topV, v);
    this.steer += (lean - this.steer) * Math.min(1, dt * 10); this.hd += (lean * 0.06 - this.hd) * Math.min(1, dt * 8); this.vd = this.hd; this.dashV = 0;
    this.y = tr.surface(this.dist)?.y ?? 0; this.slopeV = 0; this.gasOn = 1; this.boosting = this.drifting = false; this.padOn = null;
  }
  /** Bayrak indiği anda gazın ne zaman basıldığına göre kalkış. rel: saniye, 0 = işaret */
  launch(rel) {
    if (rel < -1.25) { this.stall = 0.9; this.emit('launch', { q: 0 }); }
    else if (rel < -0.5) { this.v = 30; this.emit('launch', { q: 1 }); }
    else { this.v = 58; this.gustT = 1; this.emit('launch', { q: 2 }); }
  }
  step(dt, inp, t) {
    for (const k of ['safe', 'gustT', 'stall', 'spin', 'dashT', 'whirlT']) if (this[k] > 0) this[k] -= dt;
    if (this.out > 0) {
      if (this.y > -60 && this.air) { this.vy -= G * dt; this.y += this.vy * dt; this.dist += this.v * 0.4 * dt; }
      else if (!this.air) { this.v = this.track.surface(this.dist + 6) ? this.v * Math.exp(-2.1 * dt) : 0; this.dist += this.v * dt; this.gasOn = 0; this.boosting = false; } // enkaz kayar
      this.out -= dt; if (this.out <= 0) this.respawn();
      return;
    }
    const tr = this.track, c = this.craft, s = tr.wrap(this.dist);
    const open = tr.zone('open', s), off = Math.abs(this.x) > tr.hw + 0.8;
    const surf = open && off ? null : tr.surface(s);
    const ice = !this.air && tr.zone('ice', s), cw = tr.zone('cross', s);
    const want = this.spin > 0 ? Math.sin(t * 21) : clamp(inp.steer, -1, 1);
    this.steer += (want - this.steer) * Math.min(1, dt * (Math.abs(want) > Math.abs(this.steer) ? 9 : 14));

    // yön
    this.drifting = !!inp.drift && !this.air && this.v > 35 && Math.abs(this.steer) > 0.12;
    if (inp.whirl && this.whirlT <= 0 && this.wind >= WHIRL.cost && this.v > 30 && this.spin <= 0) { this.wind -= WHIRL.cost; this.whirlT = WHIRL.time; this.whirlHit = false; this.emit('whirl'); }
    const curl = tr.curl(s), turn = c.turn * (this.whirlT > 0 ? 0.55 : 1) * (this.drifting ? 1.42 : 1) * (this.air ? 0.45 : 1) * (0.5 + 0.5 * Math.min(1, this.v / 45));
    const k = tr.curv(s), ds = this.v * Math.cos(this.vd) / Math.max(0.5, 1 - k * tr.lat(s, this.x));
    const curve = k * ds * dt * (1 - ASSIST);
    this.hd = clamp(this.hd + this.steer * turn * dt - curve, -1.15, 1.15);
    this.vd -= curve;
    const grip = this.air ? 0.5 : ice ? 1.25 : this.drifting ? 2.3 : c.grip;
    this.vd = clamp(this.vd + (this.hd - this.vd) * (1 - Math.exp(-grip * dt)), -1.15, 1.15);
    const slip = Math.abs(Math.sin(this.hd - this.vd));

    // hız
    const boost = inp.boost && this.stall <= 0 && (this.boosting ? this.wind > 0 : this.wind > 8);
    if (boost && !this.boosting) this.emit('boost');
    this.boosting = !!boost;
    const push = boost || this.gustT > 0;
    const vmax = c.vmax * this.pace * (push ? 1.3 : 1) * (1 + 0.07 * this.draft);
    this.gasOn = this.stall > 0 ? 0 : Math.max(inp.gas, boost ? 1 : 0);
    if (this.gasOn > 0) {
      const a = 1 - this.v / vmax;
      this.v += c.accel * (a > 0 ? (push ? 2.2 : 1) * this.gasOn : 1.3) * a * dt;
    } else this.v -= (7 + this.v * 0.1) * dt;
    if (inp.brake) this.v -= 62 * inp.brake * dt;
    this.v -= slip * this.v * (this.drifting ? 0.22 : 0.5) * dt;
    this.v = Math.max(0, this.v); this.topV = Math.max(this.topV, this.v);

    // rüzgâr deposu
    this.wind += (1.6 + (this.drifting ? 8 + slip * 60 : 0) + this.draft * 11 - (boost ? 27 : 0)) * dt;
    this.wind = clamp(this.wind, 0, 100);

    // yanal hamle
    if (inp.dash && this.dashT <= 0 && this.v > 20 && this.spin <= 0) { this.dashV = inp.dash * 30; this.dashT = 1; this.emit('dash', { dir: inp.dash }); }
    this.dashV *= Math.exp(-5 * dt);
    this.crossT = cw ? cw.dir * (0.65 + 0.35 * Math.sin(t * 2.6)) : 0;
    const side = this.v * Math.sin(this.vd) + this.dashV + this.crossT * 9 * (this.air ? 1.5 : 1);
    this.x += side * dt; this.dist += ds * dt;
    if (curl) { this.x -= Math.sin(curl / TUBE_R * this.x) * 9 * dt; if (curl > 0.999 && Math.abs(this.x) > TUBE_W / 2) this.x -= Math.sign(this.x) * TUBE_W; } // gravity pulls you off the wall

    // düşey
    if (!this.air) {
      if (surf) { this.y = surf.y; this.slopeV = surf.slope * this.v; }
      else { this.air = true; this.over = open && off; this.vy = off ? 0 : this.slopeV; this.emit(off ? 'over' : 'jump'); }
    } else {
      this.vy -= G * dt; this.y += this.vy * dt;
      if (this.over && tr.def.dive) { // the car straightens out and leans toward the road below
        const q = Math.exp(-1.6 * dt), n = this.y < -4 && tr.below(this.dist, this.x, this.y, 26); this.hd *= q; this.vd *= q;
        if (n) { const m = Math.abs(n.x) - (tr.hw - 4); if (m > 0) this.x -= Math.sign(n.x) * Math.min(m, 20 * dt); }
      }
      if (surf && this.y <= surf.y && this.y > surf.y - 2.6 && this.vy < 0) {
        this.emit('land', { hit: -this.vy }); this.air = false; this.over = false; this.y = surf.y; this.vy = 0;
      } else if (this.over && tr.def.dive && this.y > -64) { if (this.y < -12) { const q = tr.below(this.dist, this.x, this.y); if (q && q.h < 0.6) { this.drop(q); return; } }
      } else if (this.y < -9) { this.emit('fall'); this.out = 1.5; this.hull = Math.max(20, this.hull - 12); return; }
    }

    // korkuluk
    const lim = tr.lim(this.dist) - HALF;
    if (!open && curl <= 0.999 && Math.abs(this.x) > lim && this.y > -2) {
      const sg = Math.sign(this.x), hit = side * sg;
      this.x = sg * lim;
      if (hit > 0) {
        this.v *= 1 - Math.min(0.24, hit * 0.007);
        if (this.vd * sg > 0) this.vd *= -0.3;
        if (this.hd * sg > 0) this.hd *= 0.55;
        this.dashV *= -0.4;
        if (hit > 5) { this.hurt(hit * 0.3); this.emit('rail', { side: sg, hit }); }
      }
      this.v -= 14 * dt; if (this.v > 20) this.emit('scrape', { side: sg });
    }

    // pillars run from floor to ceiling, so the spot opposite is blocked too
    if (curl) for (const p of tr.posts) if (this.safe <= 0 && Math.abs(tr.wrap(this.dist) - p.s0) < 1.6) {
      const a = tr.side(this.dist, this.x, p.x), b = tr.side(this.dist, this.x, p.x + TUBE_W / 2), d = Math.abs(a) < Math.abs(b) ? a : b;
      if (Math.abs(d) < 2.5) { const sg = Math.sign(d) || 1; this.v *= 0.5; this.x += sg * (2.6 - Math.abs(d)); this.dashV = sg * 16; this.spin = 0.45; this.hurt(24); this.emit('post', { side: -sg }); this.safe = Math.max(this.safe, 0.5); }
    }

    // şeritler
    const pad = this.air ? null : tr.pad(this.dist, this.x);
    if (pad && pad.type === 'gust' && this.padOn !== pad) { this.gustT = 0.85; this.v += 14; this.wind = Math.min(100, this.wind + 14); this.emit('gust'); }
    if (pad && pad.type === 'dock') { this.hull = Math.min(100, this.hull + 42 * dt); if (this.padOn !== pad) this.emit('dock'); }
    this.padOn = pad;
  }
}

/** Yapay zekâ: ileri bakan yarış çizgisi + şeritleri kovalama + temas hamleleri. */
export class Pilot {
  constructor(level = LEVELS[1], seed = 1) { this.lv = level; this.seed = seed; this.inp = { ...NO_INPUT }; this.t = seed * 7; this.jab = 2; this.whet = 4; }
  think(dt, me, race) {
    this.t += dt; this.jab -= dt; this.whet -= dt;
    if (race.clash && (race.clash.l === me || race.clash.r === me)) { // kilitliyken: ritimle rakibe yüklen
      const dir = race.clash.l === me ? 1 : -1, i = this.inp; this.beat = (this.beat || 0) + dt * this.lv.taps * (0.75 + 0.5 * Math.sin(this.t * 3 + this.seed) ** 2); const on = this.beat % 1 < 0.5; return Object.assign(i, { steer: on ? dir : 0, gas: 1, brake: 0, boost: 0, drift: 0, dash: 0 });
    }
    const tr = me.track, i = this.inp, hw = tr.hw - 2.6, look = 26 + me.v * 0.42;
    const kNear = tr.curv(me.dist + look * 0.5), kFar = tr.curv(me.dist + look * 1.7);
    let tx = clamp(kFar * 1500, -0.75, 0.75) * hw + Math.sin(this.t * 0.7) * this.lv.wobble;
    const s = tr.wrap(me.dist);
    for (const p of tr.pads) {
      const d = tr.wrap(p.s0 - s);
      if (d < 150 && (p.type === 'gust' || me.hull < 60)) tx = p.x;
      if (p.type === 'dock' && me.hull < 85 && s > p.s0 && s < p.s1) tx = p.x;
    }
    if (tr.zone('open', me.dist + look) || tr.zone('open', s)) tx = clamp(tx, -hw * 0.4, hw * 0.4) - me.crossT * 2;
    for (const z of race.strikes) {
      const d = tr.wrap(z.s - s); if (d > 170) continue;
      if (z.hot) tx = z.x; else if (Math.abs(tx - z.x) < 5.5) tx = z.x + (z.x > 0 ? -6.5 : 6.5);
    }
    i.dash = 0;
    for (const o of race.racers) if (o !== me && !o.out) {
      const d = race.gap(o, me), dx = o.x - me.x;
      if (Math.abs(d) < 5 && Math.abs(dx) < 8 && this.jab <= 0 && !tr.zone('open', me.dist + 90) && !tr.zone('open', s)) { this.jab = 2.5; if (Math.random() < this.lv.hit) i.dash = Math.sign(dx) || 1; }
      else if (d > 6 && d < 13 && Math.abs(dx) < 3.4) tx = me.x + (dx > 0 ? -5 : 5);
      else if (d > 13 && d < 60 && Math.abs(kNear) < 0.004) tx = lerp(tx, o.x, 0.6);
    }
    { let post = null, near = 150; for (const p of tr.posts) { const d = tr.wrap(p.s0 - s); if (d < near) { near = d; post = p; } } // only the next pillar counts
      if (post && Math.abs(tx - post.x) < 5.6) { const sg = Math.abs(me.x - post.x) > 0.6 ? Math.sign(me.x - post.x) : this.seed % 2 ? 1 : -1; tx = post.x + sg * 5.6; } }
    tx = clamp(tx, -hw, hw);
    const z = tr.def.dive && tr.zone('open', s); // jump for the road below?
    if (z) { const n = Math.floor(me.dist / tr.length); if (this.diveLap !== n) { this.diveLap = n; this.leap = me.hull > 62 && Math.random() < this.lv.dive; } if (this.leap && (me.over || s < z.s0 + (z.s1 - z.s0) * 0.45)) { tx = 20; i.dash = 0; } }
    i.whirl = 0; if (this.whet <= 0 && me.wind > WHIRL.cost) for (const o of race.racers) if (o !== me && !o.out && Math.abs(race.gap(o, me)) < 5.5 && Math.abs(tr.side(me.dist, o.x, me.x)) < 5) { this.whet = 2.4; if (Math.random() < this.lv.hit) i.whirl = 1; }
    const aim = clamp(Math.atan2(tx - me.x, look), -0.5, 0.5) - Math.asin(clamp((me.crossT * 9 - Math.sin(tr.curl(s) / TUBE_R * me.x) * 9) / Math.max(30, me.v), -0.4, 0.4));
    const ff = kNear * me.v * (1 - ASSIST) / me.craft.turn;
    i.steer = clamp((aim - me.hd) * 4.2 + ff, -1, 1);
    i.drift = Math.abs(ff) > 0.86 && Math.abs(i.steer) > 0.8 ? 1 : 0;
    const tooFast = Math.abs(kFar) * me.v * (1 - ASSIST) > me.craft.turn * 1.25;
    i.brake = tooFast && me.v > 70 ? 0.6 : 0; i.gas = i.brake ? 0 : 1;
    const calm = Math.abs(kNear) < 0.0045 && Math.abs(kFar) < 0.0055;
    i.boost = calm && (i.boost ? me.wind > 4 : me.wind > this.lv.boost) ? 1 : 0;
    return i;
  }
}

export class Race {
  constructor(track, racers, { laps = track.def.laps, countdown = 4 } = {}) {
    Object.assign(this, { track, racers, laps, t: -countdown, over: false, clash: null, clashRest: 3, touchT: 0, strikes: [], nextStrike: 5, events: [], autopilot: new Map(), fury: 0 });
  }
  /** a, b'nin kaç metre önünde (en yakın tur farkıyla) */
  gap(a, b) { const L = this.track.length; let d = (a.dist - b.dist) % L; if (d > L / 2) d -= L; if (d < -L / 2) d += L; return d; }
  place(r) { return 1 + this.racers.filter((o) => o !== r && (o.finish !== null ? r.finish === null || o.finish < r.finish : r.finish === null && (o.dist > r.dist || (o.dist === r.dist && this.racers.indexOf(o) < this.racers.indexOf(r))))).length; }
  lap(r) { return clamp(Math.floor(r.dist / this.track.length) + 1, 1, this.laps); }

  step(dt, inputs) {
    const before = this.t; this.t += dt;
    const go = before < 0 && this.t >= 0;
    this.racers.forEach((r, i) => {
      let inp = inputs[i] || NO_INPUT;
      if (r.finish !== null) { if (!this.autopilot.has(r)) this.autopilot.set(r, new Pilot(LEVELS[0], i + 3)); inp = { ...this.autopilot.get(r).think(dt, r, this), boost: 0 }; }
      const down = inp.gas > 0.4 || inp.boost;
      if (down && !r.held) { r.press = this.t; if (this.t >= 0 && this.t < 0.14 && r.v < 5) r.launch(0); }
      if (!down) r.press = null;
      r.held = !!down;
      if (this.t < 0) { r.gasOn = down ? 1 : 0; return; }
      if (go && r.press !== null) r.launch(r.press);
      if (this.clash) this.shove(dt, r, inp); else r.step(dt, inp, this.t);
      const lap1 = Math.floor(r.dist / this.track.length);
      // kilitlenme ve yeniden doğuş da çizgiyi geçirebilir; bu yüzden son sayılan turla karşılaştır
      if (lap1 > r.lapDone && r.finish === null) {
        r.lapDone = lap1;
        r.lapTimes.push(this.t - r.lapTimes.reduce((a, b) => a + b, 0));
        if (lap1 >= this.laps) { r.finish = this.t; r.emit('finish'); } else r.emit('lap', { lap: lap1 + 1 });
      }
    });
    if (this.t < 0) return;
    if (this.clash) this.grind(dt); else this.contact(dt);
    if (this.track.def.lightning) this.storm(dt);
    if (!this.over && this.racers.every((r) => r.finish !== null || r.ghost)) this.over = true;
  }

  /** Önümüzde uçurum, korkuluksuz bölüm ya da bitiş yoksa kilitlenme güvenli */
  clear(r, d = 330) {
    const tr = this.track, s = tr.wrap(r.dist); if (tr.gaps.some((g) => tr.wrap(g.s0 - s) < d || tr.wrap(s - g.s0) < 60)) return false;
    if (tr.tube && (tr.zone('tube', s) || tr.wrap(tr.tube.s0 - s) < d)) return false;
    if (tr.zone('open', s) || tr.zone('open', s + d / 2) || tr.zone('open', s + d)) return false;
    return this.laps * tr.length - r.dist > d + 60;
  }
  lock(a, b) { // l: soldaki, r: sağdaki. bal > 0 → soldaki kazanıyor
    if (this.clashRest > 0 || a.v < 60 || b.v < 60 || !this.clear(a) || !this.clear(b)) return false;
    const [l, r] = a.x < b.x ? [a, b] : [b, a], lim = this.track.hw - HALF - CLASH.gap / 2 - 0.2;
    this.clash = { l, r, t: 0, bal: 0, cx: clamp((a.x + b.x) / 2, -lim, lim), v: Math.max(a.v, b.v), push: new Map([[l, 0], [r, 0]]), was: new Map() };
    for (const q of [l, r]) { q.spin = 0; q.emit('clash', { side: q === l ? 1 : -1 }); } return true;
  }
  shove(dt, r, inp) {
    const c = this.clash, dir = r === c.l ? 1 : -1, toward = inp.steer * dir > 0.35, tap = (toward && !c.was.get(r)) || inp.dash === dir; c.was.set(r, toward);
    const w = Math.pow(r.craft.mass, 0.35); c.push.set(r, (toward ? CLASH.hold * dt : 0) * w + (tap ? CLASH.tap * w : 0)); if (tap) r.emit('shove', { side: dir });
    c.bal = clamp(c.bal + dir * c.push.get(r), -1, 1);
  }
  grind(dt) {
    const c = this.clash, { l, r } = c, lim = this.track.hw - HALF - CLASH.gap / 2; c.t += dt;
    c.v += (Math.max(l.craft.vmax, r.craft.vmax) * 1.06 - c.v) * dt * 0.9; c.cx = clamp(c.cx + c.bal * 7.5 * dt, -lim, lim);
    const mid = l.dist + this.gap(r, l) / 2, k = Math.min(1, dt * 7), ease = Math.min(1, c.t * 6), jig = Math.sin(c.t * 47) * 0.05;
    for (const [q, sg] of [[l, -1], [r, 1]]) { const x = c.cx + sg * (CLASH.gap / 2 + jig * sg); q.dist += (mid + Math.round((q.dist - mid) / this.track.length) * this.track.length - q.dist) * k; q.glide(dt, q.x + (x - q.x) * ease, -sg * (0.35 + 0.25 * -sg * c.bal), c.v); }
    if (Math.random() < dt * 34) l.emit('grind', { side: 1 });
    const wall = Math.abs(c.cx) >= lim - 0.02 && c.t > 0.7, done = Math.abs(c.bal) >= 1 || wall || c.t >= CLASH.max || !this.clear(l, 130);
    if (!done) return;
    const lw = Math.abs(c.bal) > 0.06 ? c.bal > 0 : wall ? c.cx > 0 : null; this.clash = null; this.clashRest = CLASH.rest;
    if (lw === null) { for (const [q, sg] of [[l, -1], [r, 1]]) { q.dashV = sg * 9; q.emit('clashEnd', { won: null, side: -sg }); } return; }
    const [w, z, sg] = lw ? [l, r, 1] : [r, l, -1]; // z, sg yönüne savrulur
    w.gustT = 1.1; w.v += 10; w.wind = Math.min(100, w.wind + 25); w.dashV = -sg * 3; w.dashT = 0.8;
    z.v *= 0.8; z.dashV = sg * 34; z.dashT = 0.8; z.hurt(13); w.emit('clashEnd', { won: true, side: sg }); z.emit('clashEnd', { won: false, side: -sg });
  }

  contact(dt) {
    const rs = this.racers; this.clashRest = Math.max(0, this.clashRest - dt); this.touchT = Math.max(0, this.touchT - dt * 0.8);
    for (const r of rs) r.draft = Math.max(0, r.draft - dt * 2.5);
    for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
      const a = rs[i], b = rs[j]; if (a.out > 0 || b.out > 0 || a.ghost || b.ghost) continue;
      const d = this.gap(a, b), dx = this.track.side(a.dist, a.x, b.x);
      if ((a.whirlT > 0 || b.whirlT > 0) && Math.abs(d) < WHIRL.along && Math.abs(dx) < WHIRL.reach && Math.abs(a.y - b.y) < 2.5) this.slash(a, b, Math.sign(dx) || 1);
      const [front, back] = d > 0 ? [a, b] : [b, a], ad = Math.abs(d);
      if (ad > 6 && ad < 48 && Math.abs(dx) < 3.4 && back.v > 50) back.draft = Math.min(1, back.draft + dt * 5);
      if (ad > 6 || Math.abs(dx) > 3.5 || Math.abs(a.y - b.y) > 2) continue;
      const ma = a.craft.mass, mb = b.craft.mass;
      if (ad > 4.9 && Math.abs(front.v - back.v) > 3) {
        back.v = Math.min(back.v, front.v - 3); front.v += 4; front.emit('bump', { hit: 6, side: 0 }); back.emit('bump', { hit: 6, side: 0 });
        continue;
      }
      const sg = Math.sign(dx) || 1, pen = 3.5 - Math.abs(dx);
      a.x += sg * pen * mb / (ma + mb); b.x -= sg * pen * ma / (ma + mb);
      const va = a.v * Math.sin(a.vd) + a.dashV, vb = b.v * Math.sin(b.vd) + b.dashV, rel = (vb - va) * sg;
      if (rel > 0) {
        a.dashV += sg * rel * 1.25 * mb / (ma + mb) * 1.2; b.dashV -= sg * rel * 1.25 * ma / (ma + mb) * 1.2;
        // yanlama vuruşu ya da uzayan temas arabaları birbirine kilitler
        this.touchT += dt * 3; if (ad < 4 && (rel > 12 || this.touchT > 0.4) && this.lock(a, b)) { this.touchT = 0; return; }
        const push = (r, o) => (Math.abs(r.dashV) > 8 && r.dashT > 0.55 ? 1 : 0);
        if (rel > 6) {
          a.hurt(rel * (push(b) && !push(a) ? 0.75 : 0.3) * mb); b.hurt(rel * (push(a) && !push(b) ? 0.75 : 0.3) * ma);
          a.emit('bump', { hit: rel, side: -sg }); b.emit('bump', { hit: rel, side: sg });
        }
      }
    }
  }

  /** Spikes meet a car. sg: side of a as seen from b. Two whirls cancel out and throw both apart. */
  slash(a, b, sg) {
    const A = a.whirlT > 0 && !a.whirlHit, B = b.whirlT > 0 && !b.whirlHit; if (!A && !B) return;
    if (a.whirlT > 0 && b.whirlT > 0) { for (const [r, s] of [[a, sg], [b, -sg]]) { r.whirlHit = true; r.whirlT = Math.min(r.whirlT, 0.2); r.dashV = s * 20; r.emit('parry', { side: -s }); } return; }
    const [w, z, s] = A ? [a, b, -sg] : [b, a, sg]; if (z.safe > 0) return;
    w.whirlHit = true; z.v *= 0.74; z.spin = 0.5; z.dashV = s * 30 / Math.sqrt(z.craft.mass); z.dashT = 0.6; z.hurt(20); w.emit('slash', { side: s }); z.emit('slashed', { side: -s });
  }

  storm(dt) {
    this.nextStrike -= dt;
    if (this.nextStrike <= 0) {
      this.nextStrike = (4.5 + Math.random() * 4) * (1 - 0.45 * this.fury);
      const alive = this.racers.filter((r) => r.finish === null && !r.out);
      if (alive.length) {
        const r = alive[Math.floor(Math.random() * alive.length)], s = this.track.wrap(r.dist + Math.max(60, r.v) * 2 + 20 + Math.random() * 40);
        if (this.track.surface(s) && !this.track.zone('open', s)) this.strikes.push({ s, x: (Math.random() * 2 - 1) * (this.track.hw - 3.5), t: 1.9, hot: false });
      }
    }
    for (const z of this.strikes) {
      z.t -= dt;
      if (!z.hot && z.t <= 0) {
        z.hot = true; z.t = 6; this.events.push({ type: 'strike', z });
        for (const r of this.racers) if (this.near(r, z, 8, 3.8)) { r.v *= 0.55; r.spin = 0.7; r.hurt(20); r.emit('zap'); }
      } else if (z.hot) for (const r of this.racers) if (z.t < 5.8 && !r.out && this.near(r, z, 6, 3.6)) { r.wind = 100; r.gustT = 1.3; r.v += 16; r.emit('charge'); z.t = 0; break; }
    }
    this.strikes = this.strikes.filter((z) => z.t > 0);
  }
  near(r, z, ds, dx) { const L = this.track.length; let d = Math.abs(this.track.wrap(r.dist) - z.s); d = Math.min(d, L - d); return d < ds && Math.abs(r.x - z.x) < dx && r.y < 2.5; }
}
