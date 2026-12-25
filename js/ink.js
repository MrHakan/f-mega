// The comic look starts here: next to its colour, every surface also writes depth, normal and an "ink weight" to a second target.
// engine.js turns those into contour lines, hatching and flat tones.
import { mrt, output, positionView, normalView, vec4 } from 'three/tsl';
const z = positionView.z.negate(), CLEAR = mrt({ ink: vec4(0) }), cache = new Map();
const solid = (w) => cache.get('s' + w) ?? cache.set('s' + w, mrt({ ink: vec4(z, normalView.xy, w) })).get('s' + w);
const plain = (w) => cache.get('p' + w) ?? cache.set('p' + w, mrt({ ink: vec4(z, 0, 0, w) })).get('p' + w);
export const SCENE_MRT = mrt({ output, ink: vec4(z, normalView.xy, 1) });
/** weight 0: no lines (sky) … 1: full contour and hatching. Transparent things leave the ink layer untouched. */
export function inkify(root, weight = 1) {
  root.traverse((o) => { if (!o.isMesh) return; for (const m of [o.material].flat()) if (!m.mrtNode) { const w = o.userData.ink ?? weight; m.mrtNode = m.transparent ? CLEAR : o.geometry.attributes.normal && w > 0.3 ? solid(w) : plain(w); } });
  return root;
}
