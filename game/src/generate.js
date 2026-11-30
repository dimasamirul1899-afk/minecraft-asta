// Isle generation. The world is a fixed-size sky field: a handful of islands of
// different sizes and heights, each one a domed cap of mosscap and loam over
// slate, thinning to emberstone spikes below. Shards grow in the underside rock,
// so the richest ore is only reachable with gravity flipped.

import { MOSSCAP, LOAM, SLATE, EMBER, BARK, CANOPY, SHARD, GLIMMER } from './blocks.js';

/** Small deterministic PRNG: same seed, same isles. */
export function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(x, z, seed) {
  let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ Math.imul(seed, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth value noise in 0..1. */
function valueNoise(x, z, seed) {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const fx = x - xi;
  const fz = z - zi;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const a = hash2(xi, zi, seed);
  const b = hash2(xi + 1, zi, seed);
  const c = hash2(xi, zi + 1, seed);
  const d = hash2(xi + 1, zi + 1, seed);
  return (a + (b - a) * sx) * (1 - sz) + (c + (d - c) * sx) * sz;
}

// Where the isles sit. Hand-composed so the gaps are jumpable at sprint speed
// and the silhouette reads well from the title screen.
const LAYOUT = [
  { x: 29, y: 22, z: 44, rx: 13, rz: 11, depth: 11, trees: 6, ore: 9, gantry: true },
  { x: 51, y: 25, z: 33, rx: 9, rz: 8, depth: 8, trees: 3, ore: 5 },
  { x: 25, y: 28, z: 22, rx: 8, rz: 8, depth: 9, trees: 2, ore: 4 },
  { x: 60, y: 19, z: 57, rx: 8, rz: 7, depth: 7, trees: 2, ore: 4 },
  { x: 41, y: 34, z: 65, rx: 10, rz: 7, depth: 7, trees: 2, ore: 4 },
  { x: 71, y: 30, z: 38, rx: 7, rz: 7, depth: 6, trees: 1, ore: 4 },
  { x: 48, y: 42, z: 47, rx: 6, rz: 6, depth: 5, trees: 1, ore: 3 },
  { x: 34, y: 36, z: 8, rx: 6, rz: 6, depth: 5, trees: 0, ore: 3 },
  { x: 76, y: 15, z: 74, rx: 5, rz: 5, depth: 4, trees: 0, ore: 2 },
];

/**
 * Fill `world` with islands and return what the game needs to know about them:
 * their footprints, the spawn point and how many shard blocks exist.
 */
export function generateWorld(world, seed) {
  const rng = makeRng(seed);
  const islands = [];
  let shardBlocks = 0;

  for (let li = 0; li < LAYOUT.length; li++) {
    const spec = LAYOUT[li];
    const { x: cx, y: cy, z: cz, rx, rz, depth } = spec;
    const wobble = seed * 0.37 + li * 11.3;
    const minX = Math.max(2, cx - rx - 3);
    const maxX = Math.min(world.width - 3, cx + rx + 3);
    const minZ = Math.max(2, cz - rz - 3);
    const maxZ = Math.min(world.depth - 3, cz + rz + 3);
    let topMost = cy;

    for (let x = minX; x <= maxX; x++) {
      for (let z = minZ; z <= maxZ; z++) {
        const dx = (x - cx) / rx;
        const dz = (z - cz) / rz;
        const dist = Math.sqrt(dx * dx + dz * dz);
        const edge = valueNoise(x * 0.16 + wobble, z * 0.16 - wobble, seed + li) * 0.34;
        const r = dist - edge * dist;
        if (r > 1) continue;

        const dome = Math.sqrt(Math.max(0, 1 - r * r));
        const rough = valueNoise(x * 0.22, z * 0.22, seed + 71 + li) - 0.5;
        const top = cy + Math.round(dome * 4 + rough * 2.2);
        const under = Math.pow(Math.max(0, 1 - r * r), 0.62);
        const jag = rough * 2.6;
        const bottom = cy - Math.round(depth * under + jag);
        topMost = Math.max(topMost, top);

        for (let y = Math.max(1, bottom); y <= Math.min(world.height - 2, top); y++) {
          const fromTop = top - y;
          let id;
          if (fromTop === 0) id = MOSSCAP;
          else if (fromTop <= 2) id = LOAM;
          else if (y < bottom + 3) id = EMBER;
          else id = SLATE;
          world.set(x, y, z, id);
        }

        // Crystal pockets near the underside: the ore only flips will show you.
        if (rng() < 0.045) {
          const pocket = 1 + Math.floor(rng() * 3);
          for (let k = 0; k < pocket; k++) {
            const py = bottom + 1 + Math.floor(rng() * 3);
            // Count only crystal that actually replaced rock, so the tally the
            // game reports matches the blocks in the world.
            if (world.solid(x, py, z) && world.set(x, py, z, SHARD)) shardBlocks++;
          }
        }
      }
    }

    // A few ragged spikes hanging off the bottom, each tipped with emberstone.
    const spikes = 1 + Math.floor(rng() * 3);
    for (let s = 0; s < spikes; s++) {
      const ang = rng() * Math.PI * 2;
      const rad = rng() * 0.62;
      const sx = Math.round(cx + Math.cos(ang) * rx * rad);
      const sz = Math.round(cz + Math.sin(ang) * rz * rad);
      const start = world.surfaceY(sx, sz, cy + 8);
      if (start < 0) continue;
      const len = 3 + Math.floor(rng() * depth * 0.7);
      for (let k = 1; k <= len; k++) {
        const y = start - (1 + Math.floor((k - 1) * 1.6));
        if (y < 1) break;
        const wide = k < len * 0.5;
        const tip = k === len;
        // set() returns false when the cell already held that id; only a real
        // new crystal block should join the count.
        if (world.set(sx, y, sz, tip ? SHARD : EMBER) && tip) shardBlocks++;
        if (wide) {
          world.set(sx + 1, y, sz, EMBER);
          world.set(sx, y, sz + 1, EMBER);
        }
      }
    }

    // Trees on the shoulders of the cap.
    for (let t = 0; t < spec.trees; t++) {
      const ang = rng() * Math.PI * 2;
      const rad = 0.15 + rng() * 0.55;
      const tx = Math.round(cx + Math.cos(ang) * rx * rad);
      const tz = Math.round(cz + Math.sin(ang) * rz * rad);
      const ty = world.surfaceY(tx, tz, cy + 10);
      if (ty < 1 || world.at(tx, ty, tz) !== MOSSCAP) continue;
      const h = 3 + Math.floor(rng() * 2);
      for (let k = 1; k <= h; k++) world.set(tx, ty + k, tz, BARK);
      const leafY = ty + h;
      for (let ly = -1; ly <= 1; ly++) {
        const rad2 = ly === 0 ? 2 : 1;
        for (let lx = -rad2; lx <= rad2; lx++) {
          for (let lz = -rad2; lz <= rad2; lz++) {
            if (Math.abs(lx) === rad2 && Math.abs(lz) === rad2 && rng() < 0.7) continue;
            if (lx === 0 && lz === 0 && ly < 1) continue;
            world.set(tx + lx, leafY + ly, tz + lz, CANOPY);
          }
        }
      }
      world.set(tx, leafY + 2, tz, CANOPY);
    }

    // A gantry on the main isle: a bark post with a glimmer at the top, so it
    // reads as a landmark from every other island.
    if (spec.gantry) {
      const gx = cx + 4;
      const gz = cz - 3;
      let gy = world.surfaceY(gx, gz, cy + 12);
      if (gy >= 0) {
        for (let k = 1; k <= 4; k++) world.set(gx, gy + k, gz, BARK);
        world.set(gx, gy + 5, gz, GLIMMER);
        world.set(gx + 1, gy + 5, gz, GLIMMER);
        world.set(gx - 1, gy + 5, gz, GLIMMER);
        world.set(gx, gy + 5, gz + 1, GLIMMER);
        world.set(gx, gy + 5, gz - 1, GLIMMER);
      }
    }

    const topY = world.surfaceY(cx, cz, world.height - 1);
    islands.push({
      index: li,
      x: cx, z: cz,
      top: topY >= 0 ? topY + 1 : cy,
      radius: Math.max(rx, rz),
      peak: topMost,
    });
  }

  // A handful of free-floating shard clusters beneath the main isle: a treat
  // for anyone who flips.
  const main = islands[0];
  for (let i = 0; i < 3; i++) {
    const ang = (i / 3) * Math.PI * 2 + 0.6;
    const ox = Math.round(main.x + Math.cos(ang) * 7);
    const oz = Math.round(main.z + Math.sin(ang) * 6);
    const oy = 9 + i * 2;
    for (let k = 0; k < 4; k++) {
      const bx = ox + (k % 2);
      const bz = oz + (k % 3 === 0 ? 1 : 0);
      if (world.set(bx, oy + Math.floor(k / 2), bz, SHARD)) shardBlocks++;
    }
  }

  const spawn = { x: main.x + 0.5, y: main.top + 1.2, z: main.z + 0.5 };
  return { islands, spawn, shardBlocks };
}

/** Nearest island top to a point, used when a fall costs the player a heart. */
export function nearestIsland(islands, x, y, z) {
  let best = islands[0];
  let bestD = Infinity;
  for (const isle of islands) {
    const dx = isle.x - x;
    const dz = isle.z - z;
    const dy = (isle.top - y) * 0.4;
    const d = dx * dx + dz * dz + dy * dy;
    if (d < bestD) { bestD = d; best = isle; }
  }
  return best;
}
