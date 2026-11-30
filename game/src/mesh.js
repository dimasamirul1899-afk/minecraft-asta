// Chunk geometry. Only faces that touch air are emitted, each vertex tinted by
// its block's per-face colour, the fixed face shading of the direction it looks
// at, and the ambient occlusion of the three neighbours around that corner.
// Emissive blocks (shards, glimmers) ignore occlusion and get a lift.

import { AIR, BLOCKS, faceColor } from './blocks.js';
import { CHUNK } from './world.js';

// n = outward normal, t1/t2 = tangents across the face, corners = the four
// corners of the unit cube on that face, shade = how lit a face pointing that
// way reads.
const FACES = [
  { n: [0, 1, 0], t1: [1, 0, 0], t2: [0, 0, 1], shade: 1.00, corners: [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]] },
  { n: [0, -1, 0], t1: [1, 0, 0], t2: [0, 0, 1], shade: 0.60, corners: [[0, 0, 0], [0, 0, 1], [1, 0, 1], [1, 0, 0]] },
  { n: [1, 0, 0], t1: [0, 0, 1], t2: [0, 1, 0], shade: 0.82, corners: [[1, 0, 0], [1, 0, 1], [1, 1, 1], [1, 1, 0]] },
  { n: [-1, 0, 0], t1: [0, 0, 1], t2: [0, 1, 0], shade: 0.72, corners: [[0, 0, 1], [0, 0, 0], [0, 1, 0], [0, 1, 1]] },
  { n: [0, 0, 1], t1: [1, 0, 0], t2: [0, 1, 0], shade: 0.90, corners: [[1, 0, 1], [0, 0, 1], [0, 1, 1], [1, 1, 1]] },
  { n: [0, 0, -1], t1: [1, 0, 0], t2: [0, 1, 0], shade: 0.66, corners: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]] },
];

// How much of a face's light survives with 0, 1, 2 or 3 of its corner's
// neighbours solid: the single-neighbour levels still read as edges.
const AO_LEVEL = [0.55, 0.74, 0.88, 1.0];

function tintHash(x, y, z) {
  let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791);
  h = (h ^ (h >>> 13)) >>> 0;
  return ((h % 1000) / 1000 - 0.5) * 0.075;
}

/** A float list that grows itself, so a big chunk costs one allocation. */
class FloatBag {
  constructor(capacity = 4096) {
    this.data = new Float32Array(capacity);
    this.length = 0;
  }
  push4(a, b, c, d) {
    if (this.length + 4 > this.data.length) {
      const next = new Float32Array(this.data.length * 2);
      next.set(this.data);
      this.data = next;
    }
    const d4 = this.data;
    const i = this.length;
    d4[i] = a; d4[i + 1] = b; d4[i + 2] = c; d4[i + 3] = d;
    this.length = i + 4;
  }
  take() {
    return this.data.slice(0, this.length);
  }
}

class ByteBag {
  constructor(capacity = 4096) {
    this.data = new Uint8Array(capacity);
    this.length = 0;
  }
  push4(a, b, c, d) {
    if (this.length + 4 > this.data.length) {
      const next = new Uint8Array(this.data.length * 2);
      next.set(this.data);
      this.data = next;
    }
    const d4 = this.data;
    const i = this.length;
    d4[i] = a; d4[i + 1] = b; d4[i + 2] = c; d4[i + 3] = d;
    this.length = i + 4;
  }
  take() {
    return this.data.slice(0, this.length);
  }
}

/**
 * Build the triangles for one chunk column.
 * Returns empty typed arrays for a column with nothing in it.
 */
export function buildChunkMesh(world, cx, cz) {
  const positions = new FloatBag();
  const colors = new ByteBag();
  const indices = [];
  let vertexCount = 0;

  const x0 = cx * CHUNK;
  const x1 = Math.min(x0 + CHUNK, world.width);
  const z0 = cz * CHUNK;
  const z1 = Math.min(z0 + CHUNK, world.depth);

  for (let x = x0; x < x1; x++) {
    for (let z = z0; z < z1; z++) {
      for (let y = 0; y < world.height; y++) {
        const id = world.at(x, y, z);
        if (id === AIR) continue;
        const def = BLOCKS[id];
        if (!def) continue;
        const glow = def.glow || 0;

        for (let f = 0; f < 6; f++) {
          const face = FACES[f];
          const n = face.n;
          if (world.solid(x + n[0], y + n[1], z + n[2])) continue;

          const rgb = faceColor(def, n[1]);
          const jitter = tintHash(x, y, z);
          const r = clampByte(rgb[0] + jitter);
          const g = clampByte(rgb[1] + jitter);
          const b = clampByte(rgb[2] + jitter);
          const t1 = face.t1;
          const t2 = face.t2;

          for (let c = 0; c < 4; c++) {
            const corner = face.corners[c];
            const px = x + corner[0];
            const py = y + corner[1];
            const pz = z + corner[2];

            let shade = face.shade;
            if (glow > 0) {
              // Emissive blocks lift their own faces, but never to a flat white.
              shade = Math.min(1.14, face.shade + glow * 0.45);
            } else {
              const u = corner[0] * t1[0] + corner[1] * t1[1] + corner[2] * t1[2];
              const v = corner[0] * t2[0] + corner[1] * t2[1] + corner[2] * t2[2];
              const du = u === 1 ? 1 : -1;
              const dv = v === 1 ? 1 : -1;
              const bx = x + n[0];
              const by = y + n[1];
              const bz = z + n[2];
              const s1 = world.solid(bx + du * t1[0], by + du * t1[1], bz + du * t1[2]) ? 1 : 0;
              const s2 = world.solid(bx + dv * t2[0], by + dv * t2[1], bz + dv * t2[2]) ? 1 : 0;
              const sc = world.solid(bx + du * t1[0] + dv * t2[0], by + du * t1[1] + dv * t2[1], bz + du * t1[2] + dv * t2[2]) ? 1 : 0;
              const ao = s1 && s2 ? 0 : 3 - (s1 + s2 + sc);
              shade *= AO_LEVEL[ao];
            }

            positions.push4(px, py, pz, shade);
            colors.push4(r, g, b, 255);
          }

          indices.push(vertexCount, vertexCount + 1, vertexCount + 2, vertexCount, vertexCount + 2, vertexCount + 3);
          vertexCount += 4;
        }
      }
    }
  }

  return {
    positions: positions.take(),
    colors: colors.take(),
    indices: new Uint32Array(indices),
    count: indices.length,
  };
}

function clampByte(v) {
  const n = Math.round(v * 255);
  return n < 0 ? 0 : n > 255 ? 255 : n;
}
