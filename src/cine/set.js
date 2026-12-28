// Where a hero film (director.js) is shot: one of the game's stages, dug from a seed with a level
// clearing made at its middle, or a studio, which is a bare floor in whatever light the film wants.

import * as THREE from 'three';
import { World } from '../world.js';
import { clamp, lerp, smooth } from '../util.js';
import { SHARED, lit, makeCeilTexture } from '../gfx.js';
import { mood, MOODS } from './looks.js';

const STAGES = { verdant: 0, dunes: 1, ash: 2 };

/**
 * A stage with its middle made level (y = 0) out to `flat` metres, rising to the land around over
 * `soft` more, and everything standing in the clearing taken away. `keep(box)` can save a tree or a
 * block of stone in it (box: minX maxX minY maxY minZ maxZ, type 'trunk' | 'rock' | 'stone'...).
 */
export function stageWorld({ stage, seed = 7, flat = 36, soft = 30, keep = null }) {
  if (STAGES[stage] === undefined) throw new Error(`film: no stage "${stage}": ${Object.keys(STAGES).join(' ')}`);
  const w = new World(seed, STAGES[stage]).generate();
  if (!flat) return w;
  for (let j = 0; j < w.n; j++) {
    for (let i = 0; i < w.n; i++) {
      const r = Math.hypot(-w.half + i * w.cell, -w.half + j * w.cell);
      if (r < flat + soft) w.heights[j * w.n + i] = lerp(0, w.heights[j * w.n + i], smooth(clamp((r - flat) / soft, 0, 1)));
    }
  }
  const near = (x, z) => Math.hypot(x, z) < flat + soft * 0.7;
  w.boxes = w.boxes.filter((b) => {
    if (!near(clamp(0, b.minX, b.maxX), clamp(0, b.minZ, b.maxZ)) || (keep && keep(b))) return true;
    b.minY = b.maxY = -999; // the grid the collision queries use still holds it
    return false;
  });
  for (const k of ['pads', 'kickers', 'sites']) w[k] = w[k].filter((p) => !near(p.x, p.z));
  return w;
}

/** The look a film's set asks for: a mood by name, a look, or the stage's own. */
export function lookOf(set) {
  const l = set.look;
  if (typeof l === 'string') {
    if (!MOODS[l] && STAGES[l] === undefined) throw new Error(`film: no mood "${l}": ${Object.keys(MOODS).concat(Object.keys(STAGES)).join(' ')}`);
    return MOODS[l] || mood(l);
  }
  return l || (set.stage ? mood(set.stage) : MOODS.void);
}

let bare = null;
/** No hills: nothing on the set stands in anything's shadow but by the shadow maps. */
export function levelGround() {
  if (!bare) bare = makeCeilTexture(new Float32Array(4).fill(-1000), new Float32Array(4).fill(0), 2);
  SHARED.uSunCeil.value = bare;
  SHARED.uCeilMap.value.set(1 / 400, 0.5, 2.5);
  SHARED.uCeilUV.value.set(1 / 400, 1 / 400, 0.5, 0.5);
}

/**
 * A studio floor at y = 0. o: { color (0x808080), r (90: metres to its edge), cell (0: how big a
 * tile is), paint(x, z) => colour for the tile round (x, z) }. With no `paint` it is one plain colour.
 */
export function studioFloor({ color = 0x808080, r = 90, cell = 0, paint = null } = {}) {
  let geo;
  if (cell && paint) {
    const n = Math.min(160, Math.ceil((r * 2) / cell));
    const pos = [];
    const col = [];
    const c = new THREE.Color();
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const x = (i - n / 2) * cell;
        const z = (j - n / 2) * cell;
        c.set(paint(x + cell / 2, z + cell / 2));
        for (const [a, b] of [[0, 0], [0, 1], [1, 0], [1, 0], [0, 1], [1, 1]]) {
          pos.push(x + a * cell, 0, z + b * cell);
          col.push(c.r, c.g, c.b);
        }
      }
    }
    geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.computeVertexNormals();
  } else geo = new THREE.CircleGeometry(r, 72).rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, lit({ key: paint ? 'filmtiles' : 'filmfloor', toon: false, vertexColors: !!paint, color: paint ? 0xffffff : color }));
  mesh.receiveShadow = true;
  return mesh;
}
