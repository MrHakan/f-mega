// The job runner behind track building (js/jobs.js): order, waiting for the GPU, resting, errors.
import assert from 'node:assert/strict'; import { Jobs } from '../js/jobs.js';
const log = [], steps = function* (n, k) { for (let i = 0; i < k; i++) { log.push(n + i); yield; } return n; }, busy = (ms) => { const t = performance.now(); while (performance.now() - t < ms); };

{ const j = new Jobs(), a = j.add(steps('a', 3)), b = j.add(steps('b', 2)); j.first(b); while (j.list.length) j.step(j.list[0]); assert.deepEqual(log, ['b0', 'b1', 'a0', 'a1', 'a2']); assert.equal(await a.done, 'a'); assert.equal(await b.done, 'b'); }
{ let open; const gate = new Promise((ok) => (open = ok)), j = new Jobs(), a = j.add((function* () { yield gate; return 1; })()); j.step(a); assert.ok(a.held); j.step(a); assert.ok(!a.over, 'a waiting job is left alone'); setTimeout(open, 20); assert.equal(await j.finish(a), 1); }
{ const j = new Jobs(); j.add((function* () { for (;;) { busy(8); yield; } })()); assert.equal(j.tick(0.1), true); assert.equal(j.tick(0.1), false, 'rests after a long step'); }
{ const j = new Jobs(), bad = j.add((function* () { yield; throw new Error('no'); })()); await assert.rejects(j.finish(bad), /no/); assert.equal(j.list.length, 0); const late = j.add((function* () { yield Promise.reject(new Error('gpu')); })()); await assert.rejects(j.finish(late), /gpu/); }
console.log('jobs ok');
