import { survey } from './land.js';
addEventListener('message', ({ data: id }) => { const H = survey(id); postMessage({ id, H }, [H.buffer]); });
