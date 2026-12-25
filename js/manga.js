// A small manga drawing kit that returns SVG strings: tapered pen strokes, two-tone hair locks, layered eyes, screentone.
// Everything is drawn in a 400 × 480 bust, turned three-quarters to the right, lit from the upper right.
export const INK = '#1a1230';
const r1 = (n) => Math.round(n * 10) / 10;
export const fill = (d, c, x = '') => `<path d="${d}" fill="${c}" ${x}/>`;
export const line = (d, w = 2.4, c = INK, x = '') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round" ${x}/>`;
export const shape = (d, c, w = 2.6) => `<path d="${d}" fill="${c}" stroke="${INK}" stroke-width="${w}" stroke-linejoin="round"/>`;
const quad = (a, c, b, n = 10) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, u = 1 - t; return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]; });
function curve(pts, m = 7) { const n = pts.length, at = (i) => pts[Math.max(0, Math.min(n - 1, i))], c = []; for (let i = 0; i < n - 1; i++) for (let j = 0; j < m + (i === n - 2); j++) { const t = j / m, [a, b, d, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)]; c.push([0, 1].map((q) => 0.5 * (2 * b[q] + (d[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * d[q] - e[q]) * t * t + (3 * b[q] - a[q] - 3 * d[q] + e[q]) * t * t * t))); } return c; }
/** Kalem çizgisi. k: both (ortası kalın), in (başı kalın), out (sonu kalın) */
export function pen(pts, w = 3, k = 'both', col = INK, raw = false) {
  const c = raw ? pts : curve(pts), L = [], R = [];
  c.forEach(([x, y], i) => { const p = c[Math.max(0, i - 1)], q = c[Math.min(c.length - 1, i + 1)], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1, t = i / (c.length - 1), h = w / 2 * (k === 'both' ? Math.sin(Math.PI * t) ** 0.55 : k === 'in' ? (1 - t) ** 0.75 : t ** 0.75) + 0.3; L.push([x - dy / l * h, y + dx / l * h]); R.push([x + dy / l * h, y - dx / l * h]); });
  return `<path d="M${[...L, ...R.reverse()].map((p) => r1(p[0]) + ' ' + r1(p[1])).join('L')}Z" fill="${col}"/>`;
}
/** Saç tutamı: [kökSol, kontrol, uç, kontrol, kökSağ]; sağ yarısı gölgeli iki ton + incelen kontur */
export function lock([x0, y0, a, b, tx, ty, c, d, x1, y1], base, shade, o = {}) {
  const { w = 2.6, k = 0.52, inner = true } = o, mx = x0 + (x1 - x0) * k, my = y0 + (y1 - y0) * k, mcx = a + (c - a) * k * 0.9, mcy = b + (d - b) * k;
  return fill(`M${x0} ${y0}Q${a} ${b} ${tx} ${ty}Q${c} ${d} ${x1} ${y1}Z`, base) + (shade ? fill(`M${mx} ${my}Q${r1(mcx)} ${r1(mcy)} ${tx} ${ty}Q${c} ${d} ${x1} ${y1}Z`, shade) : '') +
    pen(quad([x0, y0], [a, b], [tx, ty], 14), w, 'both', INK, true) + pen(quad([x1, y1], [c, d], [tx, ty], 14), w * 1.25, 'both', INK, true) + (inner ? pen(quad([mx - (x1 - x0) * 0.1, my + (ty - my) * 0.18], [mcx - 2, mcy + 6], [tx + (mx - tx) * 0.22, ty + (my - ty) * 0.24]), 1.5, 'both', INK, true) : '');
}
export const locks = (list, base, shade, o) => list.map((l) => lock(l, base, shade, o)).join('');
/** Noktalardan geçen kapalı biçim + aynı noktalardan geçen kontur */
export function blob(pts, col, w = 2.6, open = false) { const c = curve(open ? pts : [...pts, pts[0]]); return `<path d="M${c.map((p) => r1(p[0]) + ' ' + r1(p[1])).join('L')}Z" fill="${col}"/>` + (w ? pen(c, w, 'both', INK, true) : ''); }
/** Saç parlaması: kök çizgisi boyunca zikzak */
export const shine = (pts, h, col = '#fff', op = 0.9) => { const c = curve(pts, 5); let a = '', b = ''; c.forEach(([x, y], i) => { a += `${i ? 'L' : 'M'}${r1(x)} ${r1(y - (i % 2 ? h * 0.35 : 0))}`; }); [...c].reverse().forEach(([x, y], i) => { b += `L${r1(x)} ${r1(y + (i % 2 ? h : h * 0.3))}`; }); return `<path d="${a}${b}Z" fill="${col}" opacity="${op}"/>`; };
export const hatch = (x0, y0, x1, y1, dx, dy, n, w = 1.8, col = INK) => Array.from({ length: n }, (_, i) => { const t = n > 1 ? i / (n - 1) : 0, k = 0.7 + 0.3 * Math.sin(i * 2.4 + 1), x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t; return pen([[x, y], [x + dx * k * 0.5, y + dy * k * 0.5], [x + dx * k, y + dy * k]], w, 'in', col); }).join('');

let uid = 0; export const id = () => 'g' + uid++;
/**
 * Manga gözü. (x,y) merkez, w/h boy, far: uzaktaki göz (daha dar).
 * open 0..1.2, tilt: dış köşenin yüksekliği, iris renkleri [koyu, orta, ışık], small: şaşkın küçük iris
 */
export function eye({ x, y, w, h, dir = -1, open = 1, tilt = 6, iris, look = 2, lash = 3, thick = 7, small = false, heavy = 0, sclera = '#fffefa' }) {
  // dir: dış köşenin yönü (-1 sol, +1 sağ)
  const k = id(), ox = x + dir * w / 2, ix = x - dir * w / 2, top = y - h * 0.5 * open, bot = y + h * 0.42 * Math.min(1, open + 0.12), oy = y - tilt, iy = y + 3;
  const lidC1 = [ix + dir * w * 0.16, top + h * (0.02 + heavy)], lidC2 = [ox - dir * w * 0.22, top - h * 0.1 + h * heavy];
  const up = `M${r1(ix)} ${r1(iy)}C${r1(lidC1[0])} ${r1(lidC1[1])} ${r1(lidC2[0])} ${r1(lidC2[1])} ${r1(ox)} ${r1(oy)}`, body = `${up}C${r1(ox - dir * w * 0.06)} ${r1(bot - 3)} ${r1(x + dir * w * 0.1)} ${r1(bot + 3)} ${r1(x - dir * w * 0.12)} ${r1(bot)}Q${r1(ix + dir * w * 0.08)} ${r1(bot - 3)} ${r1(ix)} ${r1(iy)}Z`;
  const rx = small ? w * 0.13 : w * 0.31, ry = small ? h * 0.2 : h * 0.55, cx = x + look, cy = small ? y - 1 : (top + bot) / 2 + h * 0.02 + (open < 0.8 ? h * 0.03 : 0), [dk, md, lt] = iris;
  let s = `<clipPath id="${k}"><path d="${body}"/></clipPath><linearGradient id="${k}i" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${dk}"/><stop offset=".42" stop-color="${md}"/><stop offset="1" stop-color="${lt}"/></linearGradient>` + fill(body, sclera) + `<g clip-path="url(#${k})">`;
  s += `<ellipse cx="${r1(cx)}" cy="${r1(cy)}" rx="${r1(rx)}" ry="${r1(ry)}" fill="url(#${k}i)" stroke="${dk}" stroke-width="${small ? 1.6 : 2.6}"/>`;
  if (!small) {
    s += `<ellipse cx="${r1(cx)}" cy="${r1(cy + ry * 0.62)}" rx="${r1(rx * 0.62)}" ry="${r1(ry * 0.24)}" fill="${lt}" opacity=".95"/><ellipse cx="${r1(cx)}" cy="${r1(cy - ry * 0.04)}" rx="${r1(rx * 0.44)}" ry="${r1(ry * 0.5)}" fill="${INK}"/>`;
    s += Array.from({ length: 9 }, (_, i) => { const a = 0.35 + i * 0.3; return line(`M${r1(cx + Math.cos(a) * rx * 0.55)} ${r1(cy + Math.sin(a) * ry * 0.58)}L${r1(cx + Math.cos(a) * rx * 0.88)} ${r1(cy + Math.sin(a) * ry * 0.88)}`, 0.9, dk, 'opacity=".55"'); }).join('');
  } else s += `<circle cx="${r1(cx)}" cy="${r1(cy)}" r="1.8" fill="${INK}"/>`;
  s += fill(`${up}L${r1(ox)} ${r1(oy + h * 0.26)}C${r1(lidC2[0])} ${r1(lidC2[1] + h * 0.26)} ${r1(lidC1[0])} ${r1(lidC1[1] + h * 0.24)} ${r1(ix)} ${r1(iy + 2)}Z`, '#2a1f5a', 'opacity=".3"');
  if (!small) s += `<ellipse cx="${r1(cx - rx * 0.38)}" cy="${r1(cy - ry * 0.36)}" rx="${r1(rx * 0.34)}" ry="${r1(ry * 0.27)}" fill="#fff" transform="rotate(-18 ${r1(cx)} ${r1(cy)})"/><circle cx="${r1(cx + rx * 0.42)}" cy="${r1(cy + ry * 0.4)}" r="${r1(rx * 0.16)}" fill="#fff"/>`;
  s += '</g>';
  // üst kirpik kütlesi: içte ince, dışta kalın
  const T = thick, lid = quadCubic([ix, iy], lidC1, lidC2, [ox, oy]), out = lid.map(([px, py], i) => { const t = i / (lid.length - 1); return [px, py - T * (0.25 + 0.75 * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.62)) * (1 - 0.15 * t)]; });
  s += `<path d="M${lid.map((p) => r1(p[0]) + ' ' + r1(p[1])).join('L')}L${r1(ox + dir * T * 0.9)} ${r1(oy - T * 0.2)}L${out.reverse().map((p) => r1(p[0]) + ' ' + r1(p[1])).join('L')}Z" fill="${INK}"/>`;
  for (let i = 0; i < lash; i++) { const t = 0.98 - i * 0.13, p = lid[Math.round(t * (lid.length - 1))]; s += pen([[p[0], p[1] - T * 0.3], [p[0] + dir * (6 - i), p[1] - T * 0.7 - 2 - i], [p[0] + dir * (12 - i * 2.5), p[1] - T - 5 - i * 2.5]], 3.4 - i * 0.5, 'in'); }
  s += pen([[ox - dir * w * 0.1, bot - h * 0.12], [x + dir * w * 0.2, bot + 1.5], [x - dir * w * 0.06, bot + 2]], 1.8) + pen([[ix + dir * w * 0.22, top - T - h * 0.02], [x + dir * w * 0.1, top - T - h * 0.13], [ox - dir * w * 0.04, oy - T - h * 0.16]], 1.6);
  return s;
}
function quadCubic(a, b, c, d, n = 16) { return Array.from({ length: n + 1 }, (_, i) => { const t = i / n, u = 1 - t; return [0, 1].map((q) => u * u * u * a[q] + 3 * u * u * t * b[q] + 3 * u * t * t * c[q] + t * t * t * d[q]); }); }
/** Kapalı/gülen göz */
export const closed = (x, y, w, h, up = 1, thick = 6) => pen([[x - w / 2, y + h * 0.25 * up], [x - w * 0.22, y - h * 0.3 * up], [x + w * 0.2, y - h * 0.3 * up], [x + w / 2, y + h * 0.2 * up]], thick) + pen([[x - w / 2, y + h * 0.25 * up], [x - w * 0.62, y + h * 0.1 * up]], 3, 'in');
