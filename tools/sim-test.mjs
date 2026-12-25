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
    console.log(def.id.padEnd(6), lv.id.padEnd(7), rs.map((r) => `${r.craft.id} ${fmt(r.finish)} tepe ${(r.topV * 3.6 * 1.5).toFixed(0)}`).join(' | '), JSON.stringify(n));
  }
}
// elle sürüş: gazda dümdüz giden oyuncu da ilerleyebilmeli, boşluğa yavaş giren düşmeli
const t = new Track(TRACKS[0]), r = new Racer(t, CRAFTS[0]), race = new Race(t, [r]); let fell = false;
while (race.t < 60) { race.step(1 / 120, [{ steer: 0, gas: r.v < 45 ? 1 : 0, brake: 0, boost: 0, drift: 0, dash: 0 }]); fell ||= r.events.some((e) => e.type === 'fall'); r.events.length = 0; }
assert(fell, 'yavaş gelen boşluğa düşmedi'); assert(r.dist > 500);
console.log('tamam');
