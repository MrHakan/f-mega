// The opening: a huge F-MEGA slams onto the loading screen while the announcer says it. Kept apart from main.js so that it starts before three.js has arrived.
// Browsers keep a page silent until the first key, click or tap. If sound is allowed the title speaks at once; if not, it speaks on the first press, and a loaded game waits for that press.
import { Audio } from './audio.js';
import { t as T } from './i18n.js';

const $ = (id) => document.getElementById(id), sleep = (s) => new Promise((r) => setTimeout(r, s * 1000)), never = new Promise(() => {});
const load = $('load'), el = $('boot'), upright = matchMedia('(pointer:coarse) and (orientation:portrait)'); // #turn covers the title then
let opt = {}; try { opt = JSON.parse(localStorage.getItem('fmini.opt')) ?? {}; } catch {}
export const audio = new Audio(); audio.setVol({ sfx: opt.sfx ?? 0.8 }); audio.start();
el.classList.toggle('calm', opt.calm ?? matchMedia('(prefers-reduced-motion:reduce)').matches);

let spokenAt = 0, downAt = 0, loaded = false, over = false, skip; const skipped = new Promise((r) => (skip = r)), t0 = performance.now();
const shown = () => !upright.matches && !document.hidden;
const seen = new Promise((r) => { const f = () => { if (shown()) r(); }; upright.addEventListener('change', f); document.addEventListener('visibilitychange', f); f(); });
const voice = (async () => {
  await seen; if (!audio.vol.sfx) return; const d = await audio.say('f-mega', Infinity); if (!d) return;
  spokenAt = performance.now(); el.style.setProperty('--d', '0s'); el.classList.remove('slam'); void el.offsetWidth; el.classList.add('slam'); await sleep(d);
})();

/** First press: lets the title speak. A press after that skips it */
function press() { if (over || !shown()) return; if (spokenAt) return skip(); audio.start(); if (loaded) sleep(0.5).then(() => { if (!spokenAt) skip(); }); }
const key = (e) => { if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || /^(F\d+|Shift|Tab|CapsLock|Control|Alt|Meta)$/.test(e.key) || !shown()) return; if (/^( |Enter|Arrow)/.test(e.key)) e.preventDefault(); press(); };
const down = () => { downAt = performance.now(); }, click = () => { if (!spokenAt || downAt > spokenAt) press(); }; // the press that starts the voice must not also skip it
let held = true; const pad = setInterval(() => { let on = false; try { on = [...(navigator.getGamepads?.() || [])].some((p) => p?.buttons.some((b) => b.pressed)); } catch {} if (on && !held) press(); held = on; }, 60);
addEventListener('keydown', key); addEventListener('pointerdown', down, true); load.addEventListener('click', click);

/** Called once the game is ready: returns when the title has had its moment */
export async function intro() {
  loaded = true; const beat = sleep(Math.max(0, 1.5 - (performance.now() - t0) / 1000));
  if (!audio.c || !audio.vol.sfx) await Promise.race([beat, skipped]);
  else {
    if (audio.c.state !== 'running') { load.classList.add('wait'); $('loadMsg').textContent = T(matchMedia('(pointer:coarse)').matches ? 'tap' : 'press'); }
    const late = audio.c.state === 'running' ? sleep(1.5).then(() => (spokenAt ? never : 0)) : never; // sound is allowed but the file is not here
    await Promise.race([Promise.all([voice, beat]), skipped, late]);
  }
  over = true; clearInterval(pad); removeEventListener('keydown', key); removeEventListener('pointerdown', down, true); load.removeEventListener('click', click);
  el.remove(); load.classList.remove('booting', 'wait'); $('loadMsg').textContent = T('loading');
}
