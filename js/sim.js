// Yarış fiziği, yapay zekâ ve kurallar. Pist uzayında çalışır:
//   dist = eksen boyunca toplam yol, x = eksene yanal uzaklık (+ sağ), y = yoldan yükseklik.
import { clamp, lerp } from './track.js';

export const CRAFTS = [
  { id: 'marti', vmax: 118, accel: 44, turn: 1.12, grip: 5.6, mass: 1, bars: [7, 7, 7, 6] },
  { id: 'vatoz', vmax: 115, accel: 46, turn: 1.3, grip: 7, mass: 0.9, bars: [6, 8, 10, 5] },
  { id: 'kilic', vmax: 123, accel: 37, turn: 1.0, grip: 4.9, mass: 0.85, bars: [10, 5, 5, 4] },
  { id: 'yengec', vmax: 116.5, accel: 42, turn: 1.06, grip: 5.9, mass: 1.5, bars: [6, 6, 6, 10] },
];
export const LEVELS = [
  { id: 'cirak', pace: 0.93, wobble: 1.6, hit: 0.1, boost: 60 },
  { id: 'kaptan', pace: 0.985, wobble: 0.8, hit: 0.35, boost: 40 },
  { id: 'reis', pace: 1.02, wobble: 0.3, hit: 0.7, boost: 25 },
];
export const NO_INPUT = Object.freeze({ steer: 0, gas: 0, brake: 0, boost: 0, drift: 0, dash: 0 });

const G = 50, ASSIST = 0.35, HALF = 1.7;

export class Racer {
  constructor(track, craft, { x = 0, dist = -24, name = craft.id } = {}) {
    Object.assign(this, {
      track, craft, name, dist, x, y: 0, v: 0, hd: 0, vd: 0, vy: 0, slopeV: 0, steer: 0, dashV: 0, dashT: 0,
      hull: 100, wind: 30, air: false, out: 0, safe: 0, gustT: 0, stall: 0, spin: 0, draft: 0, crossT: 0,
      boosting: false, drifting: false, padOn: null, pace: 1, press: null, held: false, events: [],
      lapTimes: [], finish: null, topV: 0, gasOn: 0,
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
    Object.assign(this, { x: 0, y: 0, v: 48, hd: 0, vd: 0, vy: 0, dashV: 0, air: false, out: 0, safe: 1.8, spin: 0, hull: Math.max(this.hull, 45) });
    this.emit('respawn');
  }
  /** Bayrak indiği anda gazın ne zaman basıldığına göre kalkış. rel: saniye, 0 = işaret */
  launch(rel) {
    if (rel < -1.25) { this.stall = 0.9; this.emit('launch', { q: 0 }); }
    else if (rel < -0.5) { this.v = 30; this.emit('launch', { q: 1 }); }
    else { this.v = 58; this.gustT = 1; this.emit('launch', { q: 2 }); }
  }
  step(dt, inp, t) {
    for (const k of ['safe', 'gustT', 'stall', 'spin', 'dashT']) if (this[k] > 0) this[k] -= dt;
    if (this.out > 0) {
      if (this.y > -60 && this.air) { this.vy -= G * dt; this.y += this.vy * dt; this.dist += this.v * 0.4 * dt; }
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
    const turn = c.turn * (this.drifting ? 1.42 : 1) * (this.air ? 0.45 : 1) * (0.5 + 0.5 * Math.min(1, this.v / 45));
    const k = tr.curv(s), ds = this.v * Math.cos(this.vd) / Math.max(0.5, 1 - k * this.x);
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

    // düşey
    if (!this.air) {
      if (surf) { this.y = surf.y; this.slopeV = surf.slope * this.v; }
      else { this.air = true; this.vy = off ? 0 : this.slopeV; if (!off) this.emit('jump'); }
    } else {
      this.vy -= G * dt; this.y += this.vy * dt;
      if (surf && this.y <= surf.y && this.y > surf.y - 2.6 && this.vy < 0) {
        this.emit('land', { hit: -this.vy }); this.air = false; this.y = surf.y; this.vy = 0;
      } else if (this.y < -9) { this.emit('fall'); this.out = 1.5; this.hull = Math.max(20, this.hull - 12); return; }
    }

    // korkuluk
    const lim = tr.hw - HALF;
    if (!open && Math.abs(this.x) > lim && this.y > -2) {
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

    // şeritler
    const pad = this.air ? null : tr.pad(this.dist, this.x);
    if (pad && pad.type === 'gust' && this.padOn !== pad) { this.gustT = 0.85; this.v += 14; this.wind = Math.min(100, this.wind + 14); this.emit('gust'); }
    if (pad && pad.type === 'dock') { this.hull = Math.min(100, this.hull + 42 * dt); if (this.padOn !== pad) this.emit('dock'); }
    this.padOn = pad;
  }
}

/** Yapay zekâ: ileri bakan yarış çizgisi + şeritleri kovalama + temas hamleleri. */
export class Pilot {
  constructor(level = LEVELS[1], seed = 1) { this.lv = level; this.seed = seed; this.inp = { ...NO_INPUT }; this.t = seed * 7; this.jab = 2; }
  think(dt, me, race) {
    this.t += dt; this.jab -= dt;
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
    tx = clamp(tx, -hw, hw);
    const aim = clamp(Math.atan2(tx - me.x, look), -0.5, 0.5) - Math.asin(clamp(me.crossT * 9 / Math.max(30, me.v), -0.4, 0.4));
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
    Object.assign(this, { track, racers, laps, t: -countdown, over: false, strikes: [], nextStrike: 5, events: [], autopilot: new Map() });
  }
  /** a, b'nin kaç metre önünde (en yakın tur farkıyla) */
  gap(a, b) { const L = this.track.length; let d = (a.dist - b.dist) % L; if (d > L / 2) d -= L; if (d < -L / 2) d += L; return d; }
  place(r) { return 1 + this.racers.filter((o) => o !== r && (o.finish !== null ? r.finish === null || o.finish < r.finish : r.finish === null && o.dist > r.dist)).length; }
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
      const lap0 = Math.floor(r.dist / this.track.length);
      r.step(dt, inp, this.t);
      const lap1 = Math.floor(r.dist / this.track.length);
      if (lap1 > lap0 && lap1 >= 1 && r.finish === null) {
        r.lapTimes.push(this.t - r.lapTimes.reduce((a, b) => a + b, 0));
        if (lap1 >= this.laps) { r.finish = this.t; r.emit('finish'); } else r.emit('lap', { lap: lap1 + 1 });
      }
    });
    if (this.t < 0) return;
    this.contact(dt); if (this.track.def.lightning) this.storm(dt);
    if (!this.over && this.racers.every((r) => r.finish !== null || r.ghost)) this.over = true;
  }

  contact(dt) {
    const rs = this.racers;
    for (const r of rs) r.draft = Math.max(0, r.draft - dt * 2.5);
    for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
      const a = rs[i], b = rs[j]; if (a.out > 0 || b.out > 0 || a.ghost || b.ghost) continue;
      const d = this.gap(a, b), dx = a.x - b.x;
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
        const push = (r, o) => (Math.abs(r.dashV) > 8 && r.dashT > 0.55 ? 1 : 0);
        if (rel > 6) {
          a.hurt(rel * (push(b) && !push(a) ? 0.75 : 0.3) * mb); b.hurt(rel * (push(a) && !push(b) ? 0.75 : 0.3) * ma);
          a.emit('bump', { hit: rel, side: -sg }); b.emit('bump', { hit: rel, side: sg });
        }
      }
    }
  }

  storm(dt) {
    this.nextStrike -= dt;
    if (this.nextStrike <= 0) {
      this.nextStrike = 4.5 + Math.random() * 4;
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
