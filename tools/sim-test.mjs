// Başsız yarış testi: yapay zekâ her pisti, her arabayla bitirebiliyor mu? → npm test
import assert from 'node:assert';
import { TRACKS, Track, TUBE_W } from '../js/track.js';
import { CRAFTS, LEVELS, NO_INPUT, Racer, Pilot, Race } from '../js/sim.js';
const BAY = TRACKS.find((d) => d.id === 'fener');
const fmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
for (const def of TRACKS) {
  const track = new Track(def);
  for (const lv of LEVELS) for (let c = 0; c < CRAFTS.length; c += 2) {
    const rs = [new Racer(track, CRAFTS[c], { x: -4 }), new Racer(track, CRAFTS[c + 1], { x: 4 })];
    const ai = rs.map((_, i) => new Pilot(lv, i + 1)); rs.forEach((r) => (r.pace = lv.pace));
    const race = new Race(track, rs), n = {};
    while (!race.over && race.t < 400) {
      race.step(1 / 120, rs.map((r, i) => (race.t < -0.3 ? null : ai[i].think(1 / 120, r, race))));
      for (const r of rs) { for (const e of r.events) n[e.type] = (n[e.type] || 0) + 1; r.events.length = 0; assert(Number.isFinite(r.dist + r.x + r.y + r.v), 'NaN'); }
    }
    assert(race.over, `${def.id}/${lv.id} bitmedi`);
    for (const r of rs) { assert.strictEqual(r.lapTimes.length, race.laps, 'tur eksik'); assert(Math.max(...r.lapTimes) < Math.min(...r.lapTimes) * 1.6, 'tur süresi tutarsız'); }
    console.log(def.id.padEnd(6), lv.id.padEnd(7), rs.map((r) => `${r.craft.id} ${fmt(r.finish)} tepe ${(r.topV * 3.6 * 1.5).toFixed(0)}`).join(' | '), JSON.stringify(n));
  }
}
// elle sürüş: gazda dümdüz giden oyuncu da ilerleyebilmeli, boşluğa yavaş giren düşmeli
const t = new Track(BAY), r = new Racer(t, CRAFTS[0]), race = new Race(t, [r]); let fell = false;
while (race.t < 60) { race.step(1 / 120, [{ steer: 0, gas: r.v < 45 ? 1 : 0, brake: 0, boost: 0, drift: 0, dash: 0 }]); fell ||= r.events.some((e) => e.type === 'fall'); r.events.length = 0; }
assert(fell, 'yavaş gelen boşluğa düşmedi'); assert(r.dist > 500);
// kilitlenme: hızlı itişen kazanmalı, kimse kıpırdamazsa berabere bitmeli, arabalar yolda kalmalı
for (const [name, taps, want] of [['sol', [7, 0], 0], ['sağ', [0, 7], 1], ['kimse', [0, 0], null]]) {
  const t = new Track(BAY), rs = [-2, 2].map((x, i) => Object.assign(new Racer(t, CRAFTS[i], { x, dist: 900 }), { v: 100 })), race = new Race(t, rs, { countdown: 0 }); race.clashRest = 0; race.step(1 / 120, [null, null]);
  assert(race.lock(rs[0], rs[1]), 'kilitlenmedi'); let res = null;
  for (let k = 0; k < 500 && race.clash; k++) { race.step(1 / 120, rs.map((r, i) => ({ steer: taps[i] && (race.t * taps[i]) % 1 < 0.5 ? (i ? -1 : 1) : 0, gas: 1, brake: 0, boost: 0, drift: 0, dash: 0 }))); assert(rs.every((r) => Math.abs(r.x) <= t.hw - 1.6), 'yoldan çıktı'); }
  assert(!race.clash, 'bitmedi'); rs.forEach((r, i) => { const e = r.events.find((q) => q.type === 'clashEnd'); assert(e, 'sonuç yok'); if (e.won) res = i; }); assert.strictEqual(res, want, name);
  console.log('kilitlenme', name, 'süre', race.t.toFixed(2), rs.map((r) => `x ${r.x.toFixed(1)} gövde ${r.hull.toFixed(0)} hız ${r.v.toFixed(0)}`).join(' | '));
}
// kilitliyken çizgiden geçilen tur sayılmalı
{
  const t = new Track(BAY), rs = [-2, 2].map((x, i) => Object.assign(new Racer(t, CRAFTS[i], { x, dist: t.length - 60 }), { v: 100 })), race = new Race(t, rs, { countdown: 0 }); race.clashRest = 0; race.step(1 / 120, [null, null]);
  assert(race.lock(rs[0], rs[1])); while (race.t < 1.2) race.step(1 / 120, [null, null]); assert(race.clash, 'kilitlenme sürmeliydi'); assert(rs.every((r) => r.lapTimes.length === 1 && r.dist > t.length), 'kilitliyken tur sayılmadı');
}
// Red Drop: the pipe can be driven all the way round, pillars block floor and ceiling, the edge drops you on the road below
{
  const t = new Track(TRACKS.find((d) => d.id === 'kizil')), z = t.tube, mid = (z.s0 + z.s1) / 2, go = { ...NO_INPUT, gas: 1 };
  assert(Math.abs(t.lim(z.s0) - t.hw) < 0.01 && t.curl(mid) === 1 && t.dark(mid) === 1, 'curl');
  const a = t.at(mid, TUBE_W / 2).p, b = t.at(mid, -TUBE_W / 2).p; assert(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.01, 'the pipe does not close');
  const r = Object.assign(new Racer(t, CRAFTS[0], { dist: z.s0 + 110 }), { v: 100 }); let top = 0, wraps = 0, px = 0;
  for (let k = 0; k < 900 && t.curl(r.dist) > 0.999; k++) { r.safe = 1; r.step(1 / 120, { ...go, steer: r.hd < 0.35 ? 1 : 0 }, k / 120); top = Math.max(top, Math.abs(r.x)); if (Math.abs(r.x - px) > 30) wraps++; px = r.x; } assert(top > 26 && wraps >= 1, 'could not loop the pipe');
  for (const x of [0, TUBE_W / 2 - 0.01]) { const p = t.posts[0], q = Object.assign(new Racer(t, CRAFTS[0], { dist: p.s0 - 8, x }), { v: 90 }); for (let k = 0; k < 30; k++) q.step(1 / 120, go, k / 120); assert(q.events.some((e) => e.type === 'post'), 'pillar missed at x ' + x); }
  for (const [st, v] of [[5, 100], [40, 100], [90, 100], [40, 125], [110, 80]]) {
  const o = t.zone('open', 0.2 * t.length), d = Object.assign(new Racer(t, CRAFTS[0], { dist: o.s0 + st, x: 11 }), { v }); let hit = null;
  for (let k = 0; k < 600 && !hit; k++) { d.step(1 / 120, { ...go, steer: Math.max(-1, Math.min(1, (Math.atan2(20 - d.x, 60) - d.hd) * 4)) }, k / 120); hit = d.events.find((e) => e.type === 'dive'); assert(!d.events.some((e) => e.type === 'fall'), `missed the lower road from +${st} at ${v}`); }
  assert(hit && hit.gain > 300 && d.hull < 65 && Math.abs(d.x) < t.hw, 'dive'); console.log('dive gain', hit.gain.toFixed(0), 'm of', t.length.toFixed(0), '| turn', hit.turn.toFixed(2), '| x', d.x.toFixed(1));
  }
}
// whirl: costs wind, throws the rival, two whirls cancel out
for (const both of [false, true]) {
  const t = new Track(BAY), rs = [-2.2, 2.2].map((x, i) => Object.assign(new Racer(t, CRAFTS[i], { x, dist: 900 }), { v: 100, wind: 60 })), race = new Race(t, rs, { countdown: 0 }); race.step(1 / 120, [{ ...NO_INPUT, gas: 1, whirl: 1 }, { ...NO_INPUT, gas: 1, whirl: both ? 1 : 0 }]);
  const has = (r, n) => r.events.some((e) => e.type === n); assert(rs[0].wind < 30, 'whirl was free'); if (both) assert(rs.every((r) => has(r, 'parry') && r.hull === 100)); else assert(has(rs[0], 'slash') && has(rs[1], 'slashed') && rs[1].hull < 85 && rs[1].dashV > 15 && rs[0].hull === 100, 'whirl did not land');
}
console.log('tamam');
