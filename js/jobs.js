// Long work in small steps: a track is built and its shaders are compiled a little at a time, so the picture never stands still.
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
/** A job is a generator: it yields after every small step, and yields a promise when it has to wait for the GPU. */
export class Jobs {
  constructor() { this.list = []; this.rest = 0; }
  add(steps) { const job = { steps, held: false, over: false }; job.done = new Promise((ok, no) => { job.ok = ok; job.no = no; }); job.done.catch(() => {}); this.list.push(job); return job; }
  /** Do this one before the others */
  first(job) { const i = this.list.indexOf(job); if (i > 0) this.list.unshift(...this.list.splice(i, 1)); }
  step(job) {
    if (job.held || job.over) return; const end = (how, v) => { job.over = true; const i = this.list.indexOf(job); if (i >= 0) this.list.splice(i, 1); job[how](v); };
    try { const { value, done } = job.steps.next(); if (done) end('ok', value); else if (value?.then) { job.held = true; value.then(() => { job.held = false; }, (e) => end('no', e)); } } catch (e) { end('no', e); }
  }
  /** Called once per frame. share: how much of the time may go into jobs; after a long step it rests accordingly. Returns true if it worked. */
  tick(share, ms = 5) {
    const t0 = performance.now(); if (t0 < this.rest) return false; let job, n = 0, t = t0;
    while (t - t0 < ms && (job = this.list.find((j) => !j.held))) { this.step(job); n++; t = performance.now(); }
    if (n) this.rest = t + (t - t0) * (1 / share - 1); return n > 0;
  }
  /** Behind the loading screen: as fast as it goes, with a breath in between so the screen can paint */
  async finish(job) { this.first(job); while (!job.over) { const t = performance.now(); while (!job.over && !job.held && performance.now() - t < 40) this.step(job); if (!job.over) await wait(job.held ? 4 : 0); } return job.done; }
}
