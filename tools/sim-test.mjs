// Başsız yarış testi: yapay zekâ her pisti, her tekneyle bitirebiliyor mu? → npm test
import assert from 'node:assert';
import { TRACKS, Track } from '../js/track.js';
import { CRAFTS, LEVELS, Racer, Pilot, Race } from '../js/sim.js';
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
const t = new Track(TRACKS[0]), r = new Racer(t, CRAFTS[0]), race = new Race(t, [r]); let fell = false;
while (race.t < 60) { race.step(1 / 120, [{ steer: 0, gas: r.v < 45 ? 1 : 0, brake: 0, boost: 0, drift: 0, dash: 0 }]); fell ||= r.events.some((e) => e.type === 'fall'); r.events.length = 0; }
assert(fell, 'yavaş gelen boşluğa düşmedi'); assert(r.dist > 500);
// kilitlenme: hızlı itişen kazanmalı, kimse kıpırdamazsa berabere bitmeli, arabalar yolda kalmalı
for (const [name, taps, want] of [['sol', [7, 0], 0], ['sağ', [0, 7], 1], ['kimse', [0, 0], null]]) {
  const t = new Track(TRACKS[0]), rs = [-2, 2].map((x, i) => Object.assign(new Racer(t, CRAFTS[i], { x, dist: 900 }), { v: 100 })), race = new Race(t, rs, { countdown: 0 }); race.clashRest = 0; race.step(1 / 120, [null, null]);
  assert(race.lock(rs[0], rs[1]), 'kilitlenmedi'); let res = null;
  for (let k = 0; k < 500 && race.clash; k++) { race.step(1 / 120, rs.map((r, i) => ({ steer: taps[i] && (race.t * taps[i]) % 1 < 0.5 ? (i ? -1 : 1) : 0, gas: 1, brake: 0, boost: 0, drift: 0, dash: 0 }))); assert(rs.every((r) => Math.abs(r.x) <= t.hw - 1.6), 'yoldan çıktı'); }
  assert(!race.clash, 'bitmedi'); rs.forEach((r, i) => { const e = r.events.find((q) => q.type === 'clashEnd'); assert(e, 'sonuç yok'); if (e.won) res = i; }); assert.strictEqual(res, want, name);
  console.log('kilitlenme', name, 'süre', race.t.toFixed(2), rs.map((r) => `x ${r.x.toFixed(1)} gövde ${r.hull.toFixed(0)} hız ${r.v.toFixed(0)}`).join(' | '));
}
// kilitliyken çizgiden geçilen tur sayılmalı
{
  const t = new Track(TRACKS[0]), rs = [-2, 2].map((x, i) => Object.assign(new Racer(t, CRAFTS[i], { x, dist: t.length - 60 }), { v: 100 })), race = new Race(t, rs, { countdown: 0 }); race.clashRest = 0; race.step(1 / 120, [null, null]);
  assert(race.lock(rs[0], rs[1])); while (race.t < 1.2) race.step(1 / 120, [null, null]); assert(race.clash, 'kilitlenme sürmeliydi'); assert(rs.every((r) => r.lapTimes.length === 1 && r.dist > t.length), 'kilitliyken tur sayılmadı');
}
console.log('tamam');
