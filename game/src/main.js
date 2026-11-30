// Gravity Isles. This file owns the run: the world, the player, the HUD, the
// menu screens and the frame loop. The rules live here too: mining pays a shard
// for crystal, a gravity swing costs one, and the void costs a heart.

import { World } from './world.js';
import { generateWorld, nearestIsland } from './generate.js';
import { Player, REACH } from './player.js';
import { Renderer } from './renderer.js';
import { Input } from './input.js';
import { Sound } from './audio.js';
import { Hud } from './hud.js';
import { enterShot } from './shots.js';
import { AIR, BLOCKS, HOTBAR, SHARD } from './blocks.js';

const WORLD_W = 96;
const WORLD_H = 64;
const WORLD_D = 96;
const SEED = 7;
const GOAL = 16;
const START_HEARTS = 3;
const START_SHARDS = 2;
const VOID_MARGIN = 6;

class Game {
  constructor() {
    this.canvas = document.getElementById('view');
    this.titleEl = document.getElementById('title');
    this.overEl = document.getElementById('over');
    this.pauseEl = document.getElementById('paused-note');
    this.pauseEl.style.pointerEvents = 'none';

    this.hud = new Hud(GOAL);
    this.sound = new Sound();
    this.renderer = new Renderer(this.canvas);

    this.state = 'title';
    this.seed = SEED;
    this.shot = null;
    this.cameraOverride = null;
    this.target = null;
    this.selected = 2;
    this.lastTime = 0;
    this.shotFrames = 0;

    this.newRun(SEED);
    this.bindInput();
    this.bindScreens();

    const params = new URLSearchParams(window.location.search);
    const shot = params.get('shot');
    if (shot) {
      const seed = Number(params.get('seed'));
      enterShot(this, shot, Number.isFinite(seed) && seed > 0 ? seed : SEED);
      this.hud.setSelected(this.selected);
      this.renderer.flushDirty(Infinity);
    }

    this.frame = this.frame.bind(this);
    requestAnimationFrame(this.frame);
  }

  /** A fresh world and a fresh player: used by start, restart and the shots. */
  newRun(seed) {
    this.seed = seed;
    this.world = new World(WORLD_W, WORLD_H, WORLD_D);
    this.gen = generateWorld(this.world, seed);
    this.player = new Player(this.world);
    this.player.spawnAt(this.gen.spawn.x, this.gen.spawn.y, this.gen.spawn.z, Math.PI * 0.3);
    this.renderer.setWorld(this.world);

    this.hearts = START_HEARTS;
    this.gathered = 0;
    this.hand = START_SHARDS;
    this.placed = 0;
    this.elapsed = 0;
    this.target = null;
    this.placedShards = new Set();
    this.hud.setHearts(this.hearts);
    this.hud.setShards(this.gathered, this.hand);
    this.hud.setPlaced(this.placed);
    this.hud.setGravity(false);
    this.hud.setSelected(this.selected);
    this.hud.el.hint.classList.remove('hidden');
    this.hintTime = 16;
    this.cameraOverride = null;
  }

  bindInput() {
    this.input = new Input(this.canvas, {
      onLook: (dx, dy) => this.look(dx, dy),
      onMine: () => this.mine(),
      onPlace: () => this.place(),
      onFlip: () => this.flipGravity(),
      onSlot: (i) => this.selectBlock(i),
      onWheel: (dir) => this.selectBlock((this.selected + dir + HOTBAR.length) % HOTBAR.length),
      onMute: () => this.hud.toast(this.sound.toggleMute() ? 'Sound off' : 'Sound on', 1.4),
      onEscape: () => this.input.unlock(),
      onLockChange: (locked) => this.onLockChange(locked),
    });
  }

  bindScreens() {
    document.getElementById('start').addEventListener('click', () => this.start());
    document.getElementById('restart').addEventListener('click', () => this.restart());
    window.addEventListener('resize', () => this.renderer.resize());
  }

  /** Sail again: a brand new world and run, not the spent one. */
  restart() {
    this.newRun(this.seed + 1);
    this.start();
  }

  start() {
    this.sound.ensure();
    this.titleEl.classList.add('hidden');
    this.overEl.classList.add('hidden');
    this.pauseEl.classList.add('hidden');
    this.hud.show();
    this.state = 'playing';
    this.elapsed = 0;
    this.hintTime = 16;
    this.input.lock();
  }

  onLockChange(locked) {
    if (this.shot) return;
    if (locked && this.state === 'paused') {
      this.state = 'playing';
      this.pauseEl.classList.add('hidden');
    } else if (!locked && this.state === 'playing') {
      this.state = 'paused';
      this.pauseEl.classList.remove('hidden');
    }
  }

  look(dx, dy) {
    const s = this.input.sensitivity;
    this.player.yaw += dx * s;
    this.player.pitch = clamp(this.player.pitch - dy * s, -1.42, 1.42);
  }

  selectBlock(index) {
    // The wheel wraps, but a click handler or a short hotbar must never leave
    // the selection pointing outside HOTBAR.
    this.selected = clamp(Math.floor(index), 0, HOTBAR.length - 1);
    this.hud.setSelected(this.selected);
  }

  /** Where the eye is pointing, as a block and the face it would attach to. */
  aim() {
    const eye = this.player.eye();
    const dir = this.player.forward();
    return this.world.raycast(eye[0], eye[1], eye[2], dir[0], dir[1], dir[2], REACH);
  }

  mine() {
    if (this.state !== 'playing' || this.shot) return;
    const hit = this.aim();
    if (!hit) return;
    const id = this.world.at(hit.x, hit.y, hit.z);
    if (!id) return;
    this.world.set(hit.x, hit.y, hit.z, AIR);
    this.sound.mine(id);
    const key = `${hit.x},${hit.y},${hit.z}`;
    if (id === SHARD) {
      this.hand += 1;
      if (this.placedShards.delete(key)) {
        // Taking back a shard you paid to place: no progress, no double count.
      } else {
        this.gathered += 1;
        this.sound.shard();
        if (this.gathered >= GOAL) {
          this.hud.setShards(this.gathered, this.hand);
          this.win();
          return;
        }
      }
    }
    this.hud.setShards(this.gathered, this.hand);
  }

  place() {
    if (this.state !== 'playing' || this.shot) return;
    const hit = this.aim();
    if (!hit) return;
    const id = HOTBAR[this.selected];
    const bx = hit.x + hit.nx;
    const by = hit.y + hit.ny;
    const bz = hit.z + hit.nz;
    if (!this.world.inside(bx, by, bz) || this.world.solid(bx, by, bz)) return;
    if (this.blockHitsPlayer(bx, by, bz)) return;
    if (id === SHARD && this.hand < 1) {
      this.sound.denied();
      this.hud.toast('No shards in hand — mine crystal for more', 2);
      return;
    }
    if (!this.world.set(bx, by, bz, id)) return;
    this.placed += 1;
    if (id === SHARD) {
      this.hand -= 1;
      this.placedShards.add(`${bx},${by},${bz}`);
    }
    this.sound.place(id);
    this.hud.setPlaced(this.placed);
    this.hud.setShards(this.gathered, this.hand);
  }

  blockHitsPlayer(bx, by, bz) {
    const b = this.player.box;
    const e = 1e-4;
    return bx < b.max[0] - e && bx + 1 > b.min[0] + e &&
      by < b.max[1] - e && by + 1 > b.min[1] + e &&
      bz < b.max[2] - e && bz + 1 > b.min[2] + e;
  }

  flipGravity() {
    if (this.state !== 'playing' || this.shot) return;
    if (this.hand < 1) {
      this.sound.denied();
      this.hud.toast('A swing costs one shard — mine crystal first', 2.2);
      return;
    }
    const res = this.player.flip();
    if (!res.ok) {
      this.sound.denied();
      this.hud.toast(res.reason === 'no room to swing' ? 'No room to swing through here' : res.reason, 1.8);
      return;
    }
    this.hand -= 1;
    this.sound.flip();
    this.hud.setGravity(this.player.g > 0);
    this.hud.setShards(this.gathered, this.hand);
    this.hud.toast(this.player.g > 0 ? 'Gravity inverted' : 'Gravity restored', 1.5);
  }

  update(dt) {
    this.elapsed += dt;
    const p = this.player;
    p.step(dt, this.input.move());
    this.input.tick(dt);

    if (p.pos[1] < -VOID_MARGIN || p.pos[1] > WORLD_H + VOID_MARGIN) {
      this.loseHeart();
      return;
    }

    this.target = this.aim();
    this.hud.setAltitude(p.pos[1]);
    this.hud.setTarget(this.target !== null);
    this.hud.setGravity(p.g > 0);
    if (this.hintTime > 0) {
      this.hintTime -= dt;
      if (this.hintTime <= 0) this.hud.el.hint.classList.add('hidden');
    }
    this.hud.setFocus(this.target ? (BLOCKS[this.world.at(this.target.x, this.target.y, this.target.z)]?.name ?? 'AETHER ISLES').toUpperCase() : 'AETHER ISLES');
    this.hud.tick(dt);
  }

  loseHeart() {
    this.hearts -= 1;
    this.sound.hurtVoid();
    this.hud.setHearts(this.hearts);
    this.hud.setGravity(false);
    if (this.hearts <= 0) {
      this.gameOver();
      return;
    }
    const p = this.player;
    const isle = nearestIsland(this.gen.islands, p.pos[0], p.pos[1], p.pos[2]);
    p.spawnAt(isle.x + 0.5, isle.top + 1.4, isle.z + 0.5, p.yaw);
    this.target = null;
    this.hud.toast('Fell into the void — a heart is gone', 3);
  }

  gameOver() {
    this.state = 'over';
    this.input.unlock();
    this.sound.defeat();
    this.showOver({
      win: false,
      kicker: 'The void took you',
      title: 'Isle Lost',
      why: 'Three hearts, all spent on the long fall. Mine crystal, swing gravity over and build your way back up.',
      shards: this.gathered,
      placed: this.placed,
      time: this.clock(),
    });
  }

  win() {
    this.state = 'over';
    this.input.unlock();
    this.sound.victory();
    this.showOver({
      win: true,
      kicker: 'The isles hold',
      title: 'Skybound',
      why: 'Sixteen shards gathered and the sky field settled around you. Every face of every island is yours to build on now.',
      shards: this.gathered,
      placed: this.placed,
      time: this.clock(),
    });
  }

  showOver(opts) {
    this.hud.hide();
    // Drop the aimed-block outline: nothing is under the crosshair while the
    // result card is up, and the frame behind it should not glow.
    this.target = null;
    document.getElementById('over-kicker').textContent = opts.kicker;
    document.getElementById('over-title').textContent = opts.title;
    document.getElementById('over-why').textContent = opts.why;
    document.getElementById('over-shards').textContent = String(opts.shards);
    document.getElementById('over-placed').textContent = String(opts.placed);
    document.getElementById('over-time').textContent = opts.time;
    this.overEl.classList.toggle('win', Boolean(opts.win));
    this.overEl.classList.remove('hidden');
  }

  clock() {
    const total = Math.floor(this.elapsed);
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  frame(now) {
    const raw = (now - this.lastTime) / 1000;
    this.lastTime = now;
    let dt = this.shot ? 1 / 60 : Math.min(0.05, Math.max(0, raw));

    if (this.shot) {
      this.shotFrames += 1;
      if (this.shotFrames === 1) this.renderer.flushDirty(Infinity);
      if (this.shotFrames === 10) window.__shotReady = true;
    } else if (this.state === 'playing') {
      const steps = Math.min(3, Math.max(1, Math.ceil(dt / (1 / 60))));
      const sub = dt / steps;
      for (let i = 0; i < steps; i++) {
        if (this.state !== 'playing') break;
        this.update(sub);
      }
      this.renderer.flushDirty(3);
    } else {
      this.hud.tick(dt);
    }

    const camera = this.cameraOverride ?? this.player.camera();
    this.renderer.frame(camera, this.target);
    requestAnimationFrame(this.frame);
  }
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

const game = new Game();

// Handy in the console while building; nothing in the game reads it.
window.gravityIsles = game;
