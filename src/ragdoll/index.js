// People who are knocked over. A handful at a time get a body of 22 parts with muscles in a small physics world, stumble, fall, lie there a moment, get up again and are handed back to people.js.
// Loaded a little after the start (people.js), because the physics engine is large. How it works: docs/RAGDOLL.md.
import initJolt from 'jolt-physics/wasm';
import wasm from 'jolt-physics/jolt-physics.wasm.wasm?url';
import { KERB } from '../ground.js';
import { Falls } from './falls.js';
export async function load(streets, most) {
  const [r, J] = await Promise.all([fetch('./data/getups.json'), initJolt({ locateFile: () => wasm })]);
  if (!r.ok) throw new Error('getups');
  return new Falls(J, await r.json(), streets, { most, kerb: KERB });
}
