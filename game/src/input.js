// Keyboard and mouse. Pointer lock keeps the mouse on the game; while the left
// button is held the caller is asked to mine again on a slow repeat, which is
// what makes digging feel continuous.

const MINE_REPEAT = 0.24;

export class Input {
  constructor(canvas, handlers = {}) {
    this.canvas = canvas;
    this.handlers = handlers;
    this.keys = new Set();
    this.locked = false;
    this.sensitivity = 0.0026;
    this.mineHeld = false;
    this.mineTimer = 0;
    this.pointerLockFailed = false;

    window.addEventListener('keydown', (e) => this.onKeyDown(e));
    window.addEventListener('keyup', (e) => this.onKeyUp(e));
    window.addEventListener('blur', () => this.keys.clear());

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.canvas;
      this.keys.clear();
      if (!this.locked) this.mineHeld = false;
      this.handlers.onLockChange?.(this.locked);
    });

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    canvas.addEventListener('mousedown', (e) => {
      e.preventDefault();
      if (!this.locked) {
        this.lock();
        return;
      }
      if (e.button === 0) {
        this.mineHeld = true;
        this.mineTimer = 0;
        this.handlers.onMine?.();
      } else if (e.button === 2) {
        this.handlers.onPlace?.();
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mineHeld = false;
    });

    document.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.handlers.onLook?.(e.movementX || 0, e.movementY || 0);
    });

    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.handlers.onWheel?.(e.deltaY > 0 ? 1 : -1);
    }, { passive: false });
  }

  lock() {
    if (this.locked) return;
    // A browser can refuse the request (an embedded frame, a lost gesture) or
    // throw outright; the click-handler path must never break either way.
    try {
      const p = this.canvas.requestPointerLock?.();
      if (p && typeof p.catch === 'function') {
        p.catch(() => { this.pointerLockFailed = true; });
      }
    } catch {
      this.pointerLockFailed = true;
    }
  }

  unlock() {
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
  }

  onKeyDown(e) {
    const code = e.code;
    if (code === 'Space' || code === 'Tab' || code.startsWith('Arrow')) e.preventDefault();
    if (!this.keys.has(code)) {
      if (code === 'KeyG') this.handlers.onFlip?.();
      else if (code === 'KeyM') this.handlers.onMute?.();
      else if (code === 'Escape') this.handlers.onEscape?.();
      else if (code.startsWith('Digit')) {
        const n = Number(code.slice(5));
        if (n >= 1 && n <= 8) this.handlers.onSlot?.(n - 1);
      }
    }
    this.keys.add(code);
  }

  onKeyUp(e) {
    this.keys.delete(e.code);
  }

  /** Movement axes for this frame, in -1..1. */
  move() {
    const k = this.keys;
    let fwd = 0;
    let strafe = 0;
    if (k.has('KeyW') || k.has('ArrowUp')) fwd += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) fwd -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) strafe += 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) strafe -= 1;
    return {
      fwd,
      strafe,
      jump: k.has('Space'),
      sprint: k.has('ShiftLeft') || k.has('ShiftRight'),
    };
  }

  /** Called once per frame: repeats mining while the button stays down. */
  tick(dt) {
    if (!this.mineHeld || !this.locked) return;
    this.mineTimer += dt;
    if (this.mineTimer >= MINE_REPEAT) {
      this.mineTimer -= MINE_REPEAT;
      this.handlers.onMine?.();
    }
  }
}
