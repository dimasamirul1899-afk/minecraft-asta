// Screenshot staging. `?shot=title|play|under|end` builds a deterministic scene
// for that pose and then holds it still, so a headless browser can photograph a
// real frame of the game. Every vantage is found by querying the terrain, not by
// guessing coordinates. None of this runs during normal play.

import { LOAM, SLATE, BARK, CANOPY, SHARD, GLIMMER, AIR } from './blocks.js';

/** First air block above the ground in a column, or -1 when there is no ground. */
function columnTop(world, x, z) {
  const y = world.surfaceY(x, z);
  return y >= 0 ? y + 1 : -1;
}

/** Lowest solid block in a column: the island's underside. */
function columnBottom(world, x, z) {
  // Generation never fills y = 0, so the search can start one above the floor.
  for (let y = 1; y < world.height; y++) if (world.solid(x, y, z)) return y;
  return -1;
}

function normalize2(x, z) {
  const len = Math.hypot(x, z) || 1;
  return [x / len, z / len];
}

/** A flat, open column near (x,z) to stand on. */
function standable(world, x, z) {
  const top = columnTop(world, x, z);
  if (top < 2 || top > world.height - 8) return -1;
  if (world.solid(x, top, z) || world.solid(x, top + 1, z)) return -1;
  return top;
}

/** Nothing solid in the way for `n` blocks along (dx,dz), from the feet up. */
function clearAhead(world, x, z, y, dx, dz, n) {
  for (let k = 1; k <= n; k++) {
    const bx = Math.floor(x + dx * k);
    const bz = Math.floor(z + dz * k);
    for (let h = 0; h <= 3; h++) if (world.solid(bx, y + h, bz)) return false;
  }
  return true;
}

/** True when a column has clear air from the ground up past head height. */
function openColumn(world, x, z, top) {
  for (let h = 0; h <= 4; h++) if (world.solid(x, top + h, z)) return false;
  return true;
}

function normalize(x, y, z) {
  const len = Math.hypot(x, y, z) || 1;
  return [x / len, y / len, z / len];
}

/**
 * Put the game into one of its four photographed poses. `game` is the running
 * Game; everything it reads is public on it.
 */
export function enterShot(game, name, seed) {
  game.shot = name;
  game.seed = seed;
  game.newRun(seed);

  const { world, player, gen, hud } = game;
  const main = gen.islands[0];
  const next = gen.islands[1];
  game.titleEl.classList.add('hidden');
  game.overEl.classList.add('hidden');
  hud.el.root.classList.add('hidden');
  game.cameraOverride = null;
  game.target = null;
  game.state = 'playing';
  game.elapsed = 96;

  if (name === 'title') {
    game.state = 'title';
    const eye = [main.x - 34, main.top + 20, main.z - 27];
    const look = [main.x + 13, main.top - 3, main.z + 4];
    game.cameraOverride = {
      pos: eye,
      forward: normalize(look[0] - eye[0], look[1] - eye[1], look[2] - eye[2]),
      up: [0, 1, 0],
      fov: 1.05,
    };
    game.titleEl.classList.remove('hidden');
    return;
  }

  hud.el.root.classList.remove('hidden');
  hud.setHearts(3);

  if (name === 'play') {
    // Stand on the cap with a slate jetty running off the rim toward the next
    // isle, an arch and a lamp on it, and a crystal pit dug out at the feet.
    const [dx, dz] = normalize2(next.x - main.x, next.z - main.z);
    const px = -dz;
    const pz = dx;

    // Find a stand with a clear sight line out over the rim, so the shot is
    // not framed by a tree trunk.
    let spot = null;
    for (let t = 1; t <= 8 && !spot; t++) {
      for (const o of [0, 1, -1, 2, -2, 3, -3]) {
        const x = Math.round(main.x + dx * t + px * o);
        const z = Math.round(main.z + dz * t + pz * o);
        const top = standable(world, x, z);
        if (top < 0) continue;
        if (!openColumn(world, x, z, top)) continue;
        if (!clearAhead(world, x, z, top, dx, dz, 9)) continue;
        spot = { x, z, top };
        break;
      }
    }
    if (!spot) {
      const x = Math.round(main.x);
      const z = Math.round(main.z);
      spot = { x, z, top: columnTop(world, x, z) + 2 };
    }

    // Clear any canopy that would sit on the lens: a chopped clearing reads
    // naturally and keeps the frame open.
    for (let cx = -3; cx <= 3; cx++) {
      for (let cz = -3; cz <= 3; cz++) {
        for (let cy = 0; cy <= 5; cy++) {
          const id = world.at(spot.x + cx, spot.top + cy, spot.z + cz);
          if (id === CANOPY || id === BARK || (id === GLIMMER && cy < 5)) {
            world.set(spot.x + cx, spot.top + cy, spot.z + cz, AIR);
          }
        }
      }
    }

    const y = spot.top;
    const at = (t, o) => [Math.round(spot.x + dx * t + px * o), Math.round(spot.z + dz * t + pz * o)];
    const put = (t, o, dy, id) => {
      const [x, z] = at(t, o);
      world.set(x, y + dy, z, id);
    };

    // A slate bridge running out over the rim on bark legs, with a lamp post at
    // its end. The shot stands on the cap with the dug pit right in front.
    for (let t = 6; t <= 14; t++) put(t, 0, 0, SLATE);
    for (let t = 12; t <= 15; t++) {
      put(t, 1, 0, SLATE);
      put(t, -1, 0, SLATE);
    }
    for (const legT of [8, 11, 14]) {
      for (let d = 1; d <= 4; d++) put(legT, 0, -d, BARK);
    }
    // A lamp post on the platform, and crystal laid out beside the walkway.
    put(14, 1, 1, BARK);
    put(14, 1, 2, BARK);
    put(14, 1, 3, GLIMMER);
    put(13, -1, 1, SHARD);
    put(12, -1, 1, SHARD);
    put(11, -1, 1, SLATE);
    put(11, -1, 2, SHARD);
    // The mined pit, out in front, with crystal still in its walls.
    for (let t = 4; t <= 6; t++) {
      for (let o = -3; o <= -1; o++) {
        put(t, o, 0, AIR);
        put(t, o, -1, AIR);
      }
    }
    put(6, -3, -2, SHARD);
    put(5, -1, -2, SHARD);
    put(4, -2, -2, AIR);

    player.pos[0] = spot.x + 0.5;
    player.pos[1] = y;
    player.pos[2] = spot.z + 0.5;
    player.g = -1;
    player.yaw = Math.atan2(dx, -dz) + 0.16;
    player.pitch = -0.24;
    player.vel[0] = player.vel[1] = player.vel[2] = 0;
    player.onGround = true;
    player.bob = 0;
    player.syncBox();

    hud.setHearts(3);
    hud.setShards(6, 2);
    hud.setPlaced(16);
    hud.setGravity(false);
    hud.setSelected(2);
    hud.setAltitude(player.pos[1]);
    hud.setFocus('SLATE');
    const [tx, tz] = at(12, 0);
    game.target = { x: tx, y, z: tz };
    return;
  }

  if (name === 'under') {
    // Hanging under the rim of the main isle, in first person, looking along the
    // underside the way a flipped player sees it: rock above the head, sky where
    // the ground used to be.
    const bx = main.x;
    const bz = main.z;
    const px = bx + 1;
    const pz = bz + 1;
    const feet = columnBottom(world, px, pz);

    // The player's own shelf, bolted to the deep underside of the isle: slate,
    // lit by glimmers, with crystal prised out of the rock beside it. Standing on
    // this is the whole point of the swing.
    const shelfY = feet - 1;
    for (let x = -4; x <= 4; x++) {
      for (let z = -3; z <= 3; z++) world.set(px + x, shelfY, pz + z, SLATE);
    }
    world.set(px + 3, shelfY - 1, pz + 2, GLIMMER);
    world.set(px - 3, shelfY - 1, pz - 2, GLIMMER);
    world.set(px + 2, shelfY - 1, pz - 1, SHARD);
    world.set(px - 1, shelfY - 1, pz + 2, SHARD);
    world.set(px + 4, shelfY - 1, pz - 2, SHARD);
    // Crystal still in the rock above the shelf, prised out of the underside.
    for (let i = 0; i < 5; i++) {
      world.set(px - 3 + i, feet, pz + (i % 2 === 0 ? 1 : -1), SHARD);
    }

    player.pos[0] = px + 0.5;
    player.pos[1] = shelfY;
    player.pos[2] = pz + 0.5;
    player.g = 1;
    player.vel[0] = player.vel[1] = player.vel[2] = 0;
    player.onGround = true;
    player.syncBox();
    player.yaw = Math.atan2(0.6, -0.8);
    player.pitch = -0.12;

    // Photographed from under the shelf looking up at the isle's belly, so the
    // dark underside, the lit shelf and the crystal all read in one frame. The
    // camera rolls with gravity, so the isle hangs over the top of the sky.
    const eye = [px + 7, shelfY - 10, pz + 11];
    const look = [px - 1, shelfY + 3, pz - 1];
    game.cameraOverride = {
      pos: eye,
      forward: normalize(look[0] - eye[0], look[1] - eye[1], look[2] - eye[2]),
      up: [0, -1, 0],
      fov: 1.24,
    };

    hud.setHearts(2);
    hud.setShards(7, 1);
    hud.setPlaced(9);
    hud.setGravity(true);
    hud.setSelected(6);
    hud.setAltitude(player.pos[1]);
    hud.setFocus('SHARD');
    hud.toast('Gravity inverted — the sky is the floor', 9);
    game.target = { x: px - 2, y: shelfY, z: pz + 2 };
    return;
  }

  if (name === 'end') {
    // The fall that ended the run, framed from outside the isles.
    const eye = [main.x - 26, main.top + 6, main.z + 26];
    const look = [main.x + 2, main.top - 6, main.z - 2];
    game.cameraOverride = {
      pos: eye,
      forward: normalize(look[0] - eye[0], look[1] - eye[1], look[2] - eye[2]),
      up: [0, 1, 0],
      fov: 1.1,
    };
    player.spawnAt(main.x + 6.5, main.top - 7, main.z + 6.5, 0.9);
    hud.hide();
    hud.setHearts(0);
    hud.setShards(11, 0);
    hud.setPlaced(23);
    hud.setGravity(true);
    game.state = 'over';
    game.showOver({
      win: false,
      kicker: 'The void took you',
      title: 'Isle Lost',
      why: 'Three hearts spent on the long fall. Mine a shard, swing gravity over and build your way back.',
      shards: 11,
      placed: 23,
      time: '04:12',
    });
  }
}
