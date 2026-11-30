// Voxel storage. A flat byte grid, a set of chunk columns that need remeshing,
// and the block raycast used for mining and placing.
//
// The renderer breaks the world into columns of CHUNK x CHUNK blocks, full
// height, and rebuilds one column's geometry when an edit touches it.

import { AIR, isSolid } from './blocks.js';

export const CHUNK = 16;

export class World {
  constructor(width, height, depth) {
    this.width = width;
    this.height = height;
    this.depth = depth;
    this.data = new Uint8Array(width * height * depth);
    this.chunkX = Math.ceil(width / CHUNK);
    this.chunkZ = Math.ceil(depth / CHUNK);
    this.dirty = new Set();
    this.edits = 0;
  }

  inside(x, y, z) {
    return x >= 0 && y >= 0 && z >= 0 && x < this.width && y < this.height && z < this.depth;
  }

  at(x, y, z) {
    if (x < 0 || y < 0 || z < 0 || x >= this.width || y >= this.height || z >= this.depth) return AIR;
    return this.data[(y * this.depth + z) * this.width + x];
  }

  solid(x, y, z) {
    return isSolid(this.at(x, y, z));
  }

  set(x, y, z, id) {
    if (!this.inside(x, y, z)) return false;
    const i = (y * this.depth + z) * this.width + x;
    if (this.data[i] === id) return false;
    this.data[i] = id;
    this.edits++;
    this.touch(x, z);
    return true;
  }

  /** Mark the chunk holding (x,z) dirty, plus neighbours the face touches. */
  touch(x, z) {
    const cx = Math.floor(x / CHUNK);
    const cz = Math.floor(z / CHUNK);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const nx = cx + dx;
        const nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= this.chunkX || nz >= this.chunkZ) continue;
        this.dirty.add(nz * this.chunkX + nx);
      }
    }
  }

  markAllDirty() {
    for (let cz = 0; cz < this.chunkZ; cz++) {
      for (let cx = 0; cx < this.chunkX; cx++) this.dirty.add(cz * this.chunkX + cx);
    }
  }

  /** Highest solid block inside a column, or -1. Used for spawning. */
  surfaceY(x, z, from = this.height - 1) {
    for (let y = Math.min(from, this.height - 1); y >= 0; y--) {
      if (this.solid(x, y, z)) return y;
    }
    return -1;
  }

  /**
   * Walk a ray through the grid (Amanatides–Woo) and report the first solid
   * block it meets, with the face normal pointing back at the caster.
   */
  raycast(ox, oy, oz, dx, dy, dz, maxDistance) {
    let x = Math.floor(ox);
    let y = Math.floor(oy);
    let z = Math.floor(oz);
    const stepX = dx > 0 ? 1 : -1;
    const stepY = dy > 0 ? 1 : -1;
    const stepZ = dz > 0 ? 1 : -1;
    const inv = (v) => (v === 0 ? Infinity : Math.abs(1 / v));
    const tDeltaX = inv(dx);
    const tDeltaY = inv(dy);
    const tDeltaZ = inv(dz);
    const boundary = (o, cell, step) => (step > 0 ? cell + 1 - o : o - cell);
    let tMaxX = boundary(ox, x, stepX) * tDeltaX;
    let tMaxY = boundary(oy, y, stepY) * tDeltaY;
    let tMaxZ = boundary(oz, z, stepZ) * tDeltaZ;
    let nx = 0;
    let ny = 0;
    let nz = 0;
    let t = 0;

    // A ray starting inside a block reports that block with an upward normal.
    if (this.solid(x, y, z)) {
      return { x, y, z, nx: 0, ny: 1, nz: 0, distance: 0 };
    }

    for (let guard = 0; guard < 512; guard++) {
      if (tMaxX < tMaxY) {
        if (tMaxX < tMaxZ) {
          x += stepX; t = tMaxX; tMaxX += tDeltaX; nx = -stepX; ny = 0; nz = 0;
        } else {
          z += stepZ; t = tMaxZ; tMaxZ += tDeltaZ; nx = 0; ny = 0; nz = -stepZ;
        }
      } else if (tMaxY < tMaxZ) {
        y += stepY; t = tMaxY; tMaxY += tDeltaY; nx = 0; ny = -stepY; nz = 0;
      } else {
        z += stepZ; t = tMaxZ; tMaxZ += tDeltaZ; nx = 0; ny = 0; nz = -stepZ;
      }
      if (t > maxDistance) return null;
      if (y < 0 || y >= this.height) {
        if (y < -2 || y > this.height + 2) return null;
        continue;
      }
      if (this.solid(x, y, z)) {
        return { x, y, z, nx, ny, nz, distance: t };
      }
    }
    return null;
  }
}
