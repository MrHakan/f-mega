// The pilots' voices: every clip has its line (js/voices.js, js/i18n.js), and audio.voice() lets one pilot speak at a time.
import assert from 'node:assert/strict'; import { existsSync } from 'node:fs'; import { CLIPS, reel } from '../js/voices.js'; import { LANGS } from '../js/i18n.js'; import { Audio } from '../js/audio.js';

for (const [id, moments] of Object.entries(CLIPS)) {
  assert.ok(existsSync(reel(id)), `${reel(id)} is missing`); let end = 0;
  for (const [key, clips] of Object.entries(moments)) {
    for (const l in LANGS) assert.equal(LANGS[l].lines[id][key].length, clips.length, `${l} ${id}.${key}: lines and clips differ`);
    for (const [at, len] of clips) { assert.ok(at >= end + 0.1 && len > 0.3 && len < 3.4, `${id}.${key}: bad clip`); end = at + len; }
  }
}

const node = () => ({ gain: { value: 1, setTargetAtTime() {}, cancelScheduledValues() {} }, pan: {}, connect: (x) => x });
const fresh = () => {
  const a = Object.create(Audio.prototype), log = []; Object.assign(a, { vol: { sfx: 0.8 }, reels: {}, films: { marti: {}, kilic: {}, vatoz: null }, heard: {}, said: [], pilot: null, bed: node(), vox: node() });
  a.c = { currentTime: 10, state: 'running', createGain: node, createStereoPanner: node, createBufferSource: () => ({ connect: (x) => x, start(t) { this.t = t; log.push(this); }, stop() { this.cut = true; } }) }; return [a, log];
};
{ const [a, log] = fresh(); assert.ok(a.voice('marti', 'pass', 0, 0, 1)); assert.ok(!a.voice('kilic', 'start', 0, 0, 0), 'a lesser line stays silent'); assert.ok(a.voice('kilic', 'clash', 0, 0, 3)); assert.ok(log[0].cut, 'a greater line cuts in'); }
{ const [a, log] = fresh(), len = CLIPS.marti.clash[0][1]; assert.ok(a.voice('marti', 'clash', 0, 0, 3) === true && len < 1.7); a.c.currentTime += 0.2; assert.ok(a.voice('kilic', 'clash', 0, 0, 3)); assert.ok(!log[0].cut && log[1].t >= log[0].t + len, 'an equal line waits its turn'); assert.ok(!a.voice('kilic', 'clash', 1, 0, 3), 'only one waits'); }
{ const [a] = fresh(); assert.ok(a.voice('marti', 'win', 0)); a.c.currentTime += 6; assert.ok(!a.voice('marti', 'win', 0), 'no repeat within 12 seconds'); assert.ok(a.voice('marti', 'win', 1)); a.c.currentTime += 13; assert.ok(a.voice('marti', 'win', 0)); }
{ const [a, log] = fresh(); assert.ok(!a.voice('marti', 'final', 0)); assert.ok(!a.voice('vatoz', 'win', 0), 'not decoded'); assert.ok(!a.voice('yengec', 'win', 0), 'not here yet'); a.vol.sfx = 0; assert.ok(!a.voice('marti', 'win', 0), 'effects off'); a.vol.sfx = 1; a.caller = {}; assert.ok(!a.voice('marti', 'win', 0), 'the announcer is speaking'); assert.equal(log.length, 0); }
console.log('voices ok');
