// The HUD is plain DOM over the canvas: hearts, shard progress, blocks placed,
// which way gravity points, the block underfoot altitude and the hotbar. All
// colours come from the block table so the swatches match the world.

import { BLOCKS, HOTBAR } from './blocks.js';

const HEART_COUNT = 3;

export class Hud {
  constructor(goal) {
    this.goal = goal;
    this.el = {
      root: document.getElementById('hud'),
      hearts: document.getElementById('hearts'),
      shards: document.getElementById('shard-count'),
      goal: document.getElementById('shard-goal'),
      placed: document.getElementById('placed-count'),
      gravity: document.getElementById('gravity-line'),
      alt: document.getElementById('alt'),
      isle: document.getElementById('isle-line'),
      hotbar: document.getElementById('hotbar'),
      toast: document.getElementById('toast'),
      crosshair: document.getElementById('crosshair'),
      hint: document.getElementById('hint'),
    };
    this.heartEls = [];
    this.slotEls = [];
    this.toastTimer = 0;
    this.build();
  }

  build() {
    const { hearts, hotbar, goal } = this.el;
    hearts.textContent = '';
    for (let i = 0; i < HEART_COUNT; i++) {
      const h = document.createElement('span');
      h.className = 'heart';
      hearts.appendChild(h);
      this.heartEls.push(h);
    }

    // "6 in hand" sits beside the progress figure.
    this.handEl = document.createElement('span');
    this.handEl.className = 'value small';
    goal.parentElement.appendChild(this.handEl);
    // The goal never changes during a run, so the label is set once here.
    goal.textContent = `/ ${this.goal} shards`;

    hotbar.textContent = '';
    HOTBAR.forEach((id, i) => {
      const def = BLOCKS[id];
      const slot = document.createElement('div');
      slot.className = 'slot';
      slot.title = def.name;
      slot.setAttribute('aria-label', `${i + 1}: ${def.name}`);
      const swatch = document.createElement('div');
      swatch.className = 'swatch';
      swatch.style.background = `linear-gradient(150deg, ${def.swatch}, ${shade(def.swatch)})`;
      const key = document.createElement('div');
      key.className = 'key';
      key.textContent = String(i + 1);
      slot.appendChild(swatch);
      slot.appendChild(key);
      hotbar.appendChild(slot);
      this.slotEls.push(slot);
    });
  }

  show() {
    this.el.root.classList.remove('hidden');
  }

  hide() {
    this.el.root.classList.add('hidden');
  }

  setHearts(n) {
    this.heartEls.forEach((el, i) => el.classList.toggle('out', i >= n));
  }

  setShards(gathered, hand) {
    this.el.shards.textContent = String(gathered);
    this.handEl.textContent = `· ${hand} in hand`;
  }

  setPlaced(n) {
    this.el.placed.textContent = String(n);
  }

  setGravity(flipped) {
    this.el.gravity.textContent = flipped ? 'GRAVITY UP' : 'GRAVITY DOWN';
    this.el.gravity.classList.toggle('flipped', flipped);
  }

  setAltitude(y) {
    this.el.alt.textContent = `ALT ${Math.round(y)} M`;
  }

  setFocus(label) {
    this.el.isle.textContent = label;
  }

  setSelected(index) {
    this.slotEls.forEach((el, i) => el.classList.toggle('on', i === index));
  }

  setTarget(hasTarget) {
    this.el.crosshair.classList.toggle('grab', hasTarget);
  }

  toast(text, seconds = 2.4) {
    this.el.toast.textContent = text;
    this.el.toast.classList.add('show');
    this.toastTimer = seconds;
  }

  tick(dt) {
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.el.toast.classList.remove('show');
    }
  }
}

/** Darken a #rrggbb colour for the hotbar swatch's lower half. */
function shade(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(((n >> 16) & 255) * 0.62);
  const g = Math.round(((n >> 8) & 255) * 0.62);
  const b = Math.round((n & 255) * 0.62);
  return `rgb(${r}, ${g}, ${b})`;
}
