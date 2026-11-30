// The player: an axis-aligned box that walks, jumps and falls in whichever
// direction gravity points. Collision is resolved one axis at a time against
// the voxel grid, so it works upside down without a second code path.
//
// Flipping gravity is the twist: instead of launching into the sky, the player
// grips what is underfoot and swings through it to the far face of whatever it
// is part of, so a swing from an island's cap leaves you hanging under that
// same island. Too much rock, or no room on the far side, refuses the swing.
// With nothing underfoot at all, a flip just inverts gravity where you float.

export const GRAVITY = 30;
export const WALK_SPEED = 5.7;
export const SPRINT_SPEED = 8.8;
export const JUMP_SPEED = 9.6;
export const REACH = 5.6;
/** Deepest run of blocks a swing can carry the player through. */
export const MAX_SWING = 24;

const EPS = 1e-3;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export class Player {
  constructor(world) {
    this.world = world;
    this.pos = [0, 0, 0];
    this.vel = [0, 0, 0];
    this.g = -1;
    this.yaw = 0;
    this.pitch = 0;
    this.onGround = false;
    this.height = 1.78;
    this.radius = 0.3;
    this.eyeHeight = 1.62;
    this.bob = 0;
    this.box = {
      min: [0, 0, 0],
      max: [0, 0, 0],
    };
    this.syncBox();
  }

  get up() {
    return -this.g;
  }

  spawnAt(x, y, z, yaw = 0) {
    this.pos[0] = x;
    this.pos[1] = y;
    this.pos[2] = z;
    this.vel[0] = this.vel[1] = this.vel[2] = 0;
    this.g = -1;
    this.yaw = yaw;
    this.pitch = -0.08;
    this.onGround = false;
    this.bob = 0;
    this.syncBox();
  }

  eye() {
    const bobY = this.onGround ? Math.sin(this.bob) * 0.035 : 0;
    return [this.pos[0], this.pos[1] + this.up * (this.eyeHeight + bobY), this.pos[2]];
  }

  forward() {
    const cp = Math.cos(this.pitch);
    const sp = Math.sin(this.pitch);
    return [Math.sin(this.yaw) * cp, this.up * sp, -Math.cos(this.yaw) * cp];
  }

  camera(fov = 1.24) {
    return { pos: this.eye(), forward: this.forward(), up: [0, this.up, 0], fov };
  }

  syncBox() {
    const r = this.radius;
    const a = this.pos[1];
    const b = this.pos[1] + this.up * this.height;
    this.box.min[0] = this.pos[0] - r;
    this.box.max[0] = this.pos[0] + r;
    this.box.min[2] = this.pos[2] - r;
    this.box.max[2] = this.pos[2] + r;
    this.box.min[1] = Math.min(a, b);
    this.box.max[1] = Math.max(a, b);
  }

  /** True when an upright box at (x, feetY, z) pointing `up` holds no solid block. */
  roomAt(x, feetY, z, up) {
    const r = this.radius;
    const y0 = Math.min(feetY, feetY + up * this.height);
    const y1 = Math.max(feetY, feetY + up * this.height);
    const x0 = Math.floor(x - r + EPS);
    const x1 = Math.floor(x + r - EPS);
    const z0 = Math.floor(z - r + EPS);
    const z1 = Math.floor(z + r - EPS);
    const cy0 = Math.floor(y0 + EPS);
    const cy1 = Math.floor(y1 - EPS);
    for (let by = cy0; by <= cy1; by++) {
      for (let bz = z0; bz <= z1; bz++) {
        for (let bx = x0; bx <= x1; bx++) {
          if (this.world.solid(bx, by, bz)) return false;
        }
      }
    }
    return true;
  }

  /** Move along one axis and push out of anything solid the move ran into. */
  moveAxis(axis, amount) {
    if (amount === 0) return false;
    const box = this.box;
    box.min[axis] += amount;
    box.max[axis] += amount;

    const x0 = Math.floor(box.min[0] + EPS);
    const x1 = Math.floor(box.max[0] - EPS);
    const y0 = Math.floor(box.min[1] + EPS);
    const y1 = Math.floor(box.max[1] - EPS);
    const z0 = Math.floor(box.min[2] + EPS);
    const z1 = Math.floor(box.max[2] - EPS);

    let hit = false;
    for (let by = y0; by <= y1; by++) {
      for (let bz = z0; bz <= z1; bz++) {
        for (let bx = x0; bx <= x1; bx++) {
          if (!this.world.solid(bx, by, bz)) continue;
          hit = true;
          const cellMin = axis === 0 ? bx : axis === 1 ? by : bz;
          const cellMax = cellMin + 1;
          if (amount > 0) box.max[axis] = Math.min(box.max[axis], cellMin - EPS);
          else box.min[axis] = Math.max(box.min[axis], cellMax + EPS);
        }
      }
    }

    // Write the resolved box back to the feet position.
    this.pos[0] = (box.min[0] + box.max[0]) / 2;
    this.pos[2] = (box.min[2] + box.max[2]) / 2;
    this.pos[1] = this.up > 0 ? box.min[1] : box.max[1];
    if (hit) this.vel[axis] = 0;
    return hit;
  }

  step(dt, move) {
    const g = this.g;
    const up = -g;
    const speed = move.sprint ? SPRINT_SPEED : WALK_SPEED;

    const fx = Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw);
    const rz = Math.sin(this.yaw);
    let wx = fx * move.fwd + rx * move.strafe;
    let wz = fz * move.fwd + rz * move.strafe;
    const len = Math.hypot(wx, wz);
    if (len > 1e-4) {
      wx = (wx / len) * speed;
      wz = (wz / len) * speed;
    } else {
      wx = 0;
      wz = 0;
    }

    const accel = this.onGround ? 16 : 5.5;
    const k = 1 - Math.exp(-accel * dt);
    this.vel[0] += (wx - this.vel[0]) * k;
    this.vel[2] += (wz - this.vel[2]) * k;

    if (move.jump && this.onGround) {
      this.vel[1] = up * JUMP_SPEED;
      this.onGround = false;
    }

    this.vel[1] += g * GRAVITY * dt;
    this.vel[1] = clamp(this.vel[1], -38, 38);

    this.syncBox();
    this.moveAxis(0, this.vel[0] * dt);
    this.moveAxis(2, this.vel[2] * dt);
    // Landing means the vertical move was stopped while travelling along
    // gravity; bumping a ceiling with a jump must not count as standing.
    const fallSpeed = this.vel[1];
    const landed = this.moveAxis(1, fallSpeed * dt);
    this.onGround = landed && fallSpeed * g > 0;
    this.syncBox();

    const horiz = Math.hypot(this.vel[0], this.vel[2]);
    // Keep the head-bob phase bounded; Math.sin loses precision on huge angles.
    if (this.onGround && horiz > 0.4) this.bob = (this.bob + dt * horiz * 1.5) % (Math.PI * 2);
    return this.onGround;
  }

  /**
   * Swing gravity over. Returns { ok, reason } so the caller can charge a
   * shard only when the swing actually happened.
   */
  flip() {
    const g = this.g;
    const up = -g;
    const ox = this.pos[0];
    const oy = this.pos[1] + up * 0.02;
    const oz = this.pos[2];
    const hit = this.world.raycast(ox, oy, oz, 0, g, 0, MAX_SWING);

    let feet = this.pos[1];
    if (hit && hit.nx === 0 && hit.nz === 0) {
      // Walk on through the connected block run to its far face.
      let last = hit.y;
      let depth = 1;
      while (depth < MAX_SWING && this.world.solid(hit.x, last + g, hit.z)) {
        last += g;
        depth++;
      }
      if (depth >= MAX_SWING) return { ok: false, reason: 'too much rock to swing through' };
      feet = g < 0 ? last : last + 1;
    }

    const newG = -g;
    const newUp = -newG;
    if (!this.roomAt(ox, feet, oz, newUp)) return { ok: false, reason: 'no room to swing' };

    this.g = newG;
    this.pos[1] = feet;
    this.vel[0] = this.vel[1] = this.vel[2] = 0;
    // Standing on the far face only when the swing actually crossed rock; a
    // flip in open air leaves the player falling in the new direction.
    this.onGround = hit !== null;
    this.syncBox();
    return { ok: true, grounded: hit !== null };
  }
}
