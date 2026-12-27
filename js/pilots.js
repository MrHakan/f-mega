// The four pilots: card colours, voices and their manga pictures in img/pilots (one per mood: calm, push, win, lose).
// portrait(id, mood) → square card, bust(id, mood) → large cut-out without background.
const INK = '#120a14', W = 820, H = 897, MOODS = ['calm', 'push', 'win', 'lose'];
export const PILOTS = {
  marti: { bg: '#2a76f0', bg2: '#1448b8', voice: { f: 255, v: [[700, 1700], [500, 2100], [400, 2300]], rate: 0.085 } },
  vatoz: { bg: '#8a3df5', bg2: '#4c14b4', voice: { f: 104, v: [[420, 900], [350, 800], [520, 1000]], rate: 0.13 } },
  kilic: { bg: '#ffcb1f', bg2: '#ff8f1a', voice: { f: 158, v: [[560, 1900], [680, 1500], [380, 2200]], rate: 0.075 } },
  yengec: { bg: '#ff7a24', bg2: '#d93a12', voice: { f: 188, v: [[620, 1200], [750, 1300], [480, 1000]], rate: 0.1 } },
};
const src = (pid, mood) => `img/pilots/${pid}-${mood}.webp`;
const rays = (col, cx, cy, n = 30) => Array.from({ length: n }, (_, i) => { const a = i / n * 6.283 + Math.sin(i * 5.1) * 0.07, w = 0.03 + 0.045 * Math.abs(Math.sin(i * 2.7)), q = 120 + 50 * Math.abs(Math.sin(i * 3.9)), P = (r, d) => `${(cx + Math.cos(a + d) * r).toFixed(1)} ${(cy + Math.sin(a + d) * r).toFixed(1)}`; return `<path d="M${P(q, 0)}L${P(460, -w)}L${P(460, w)}Z" fill="${col}"/>`; }).join('');
let n = 0;
export function portrait(pid, mood = 'calm') {
  const p = PILOTS[pid], k = 'p' + n++;
  return `<svg viewBox="22 16 366 366" aria-hidden="true"><defs><pattern id="${k}d" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(28)"><circle cx="5" cy="5" r="2.7" fill="${INK}"/></pattern><linearGradient id="${k}g" x1="0" y1="0" x2="1" y2="1"><stop offset=".4" stop-color="#000"/><stop offset="1" stop-color="#fff"/></linearGradient><mask id="${k}m"><rect width="420" height="420" fill="url(#${k}g)"/></mask></defs><rect width="420" height="420" fill="${p.bg}"/>${rays(p.bg2, 205, 210)}${mood === 'push' || mood === 'lose' ? rays(INK, 205, 220, 38) : ''}<rect width="420" height="420" fill="url(#${k}d)" mask="url(#${k}m)" opacity=".45"/><image href="${src(pid, mood)}" x="-62" y="22" width="500" height="${500 * H / W}"/></svg>`;
}
// the pictures end at the elbow, so the cut-out is sliced at a slant like a manga panel
export const bust = (pid, mood = 'calm') => `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true"><clipPath id="b${++n}"><path d="M0 0H${W}V${H * 0.3}L${W * 0.84} ${H}H0Z"/></clipPath><image clip-path="url(#b${n})" href="${src(pid, mood)}" width="${W}" height="${H}"/></svg>`;
let kept = [];
/** Fetch every picture early and hold on to it, so a cut-in never shows an empty card */
export const preload = () => { kept = Object.keys(PILOTS).flatMap((k) => MOODS.map((m) => { const i = new Image(); i.src = src(k, m); return i; })); };
