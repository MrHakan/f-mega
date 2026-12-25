// smoothstep with edge0 > edge1 is undefined in the WGSL and GLSL specs, so flip it safely when the edges are plain numbers.
import { smoothstep as raw } from 'three/tsl';
export const smoothstep = (a, b, x) => (typeof a === 'number' && typeof b === 'number' && a > b ? raw(b, a, x).oneMinus() : raw(a, b, x));
