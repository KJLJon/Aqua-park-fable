// Unified input: keyboard (A/D, arrows, Space) and multi-touch on-screen
// joystick + jump button. Exposes steer in [-1, 1] and jump edge/hold.
import { store } from './storage.js';

export class Input {
  constructor(uiRoot) {
    this.steerRaw = 0; // joystick / keys, before sensitivity
    this.jumpHeld = false;
    this.jumpQueued = false; // edge-triggered, consumed by game
    this.pauseRequested = false;
    this._keys = new Set();
    this._joyPointer = null;
    this._buildTouchUI(uiRoot);
    this._bindKeyboard();
  }

  get steer() {
    const s = this.steerRaw * store.settings.sensitivity;
    return Math.max(-1, Math.min(1, s));
  }

  consumeJump() {
    const j = this.jumpQueued;
    this.jumpQueued = false;
    return j;
  }

  consumePause() {
    const p = this.pauseRequested;
    this.pauseRequested = false;
    return p;
  }

  setVisible(v) {
    this.touchRoot.classList.toggle('hidden', !v);
  }

  applyHandedness() {
    this.touchRoot.classList.toggle('left-handed', !!store.settings.leftHanded);
  }

  _bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this._keys.add(e.code);
      if (e.code === 'Space') {
        this.jumpHeld = true;
        this.jumpQueued = true;
        e.preventDefault();
      }
      if (e.code === 'Escape' || e.code === 'KeyP') this.pauseRequested = true;
      this._updateKeySteer();
    });
    window.addEventListener('keyup', (e) => {
      this._keys.delete(e.code);
      if (e.code === 'Space') this.jumpHeld = false;
      this._updateKeySteer();
    });
    window.addEventListener('blur', () => {
      this._keys.clear();
      this.jumpHeld = false;
      this._keySteer = 0;
      this._updateSteer();
    });
  }

  _updateKeySteer() {
    let s = 0;
    if (this._keys.has('KeyA') || this._keys.has('ArrowLeft')) s -= 1;
    if (this._keys.has('KeyD') || this._keys.has('ArrowRight')) s += 1;
    this._keySteer = s;
    this._updateSteer();
  }

  _updateSteer() {
    this.steerRaw = this._joySteer || this._keySteer || 0;
  }

  _buildTouchUI(uiRoot) {
    this._joySteer = 0;
    this._keySteer = 0;
    const root = document.createElement('div');
    root.id = 'touch-controls';
    root.className = 'hidden';
    root.innerHTML = `
      <div class="joy-zone" id="joy-zone">
        <div class="joy-base" id="joy-base"><div class="joy-knob" id="joy-knob"></div></div>
      </div>
      <button class="jump-btn" id="jump-btn" aria-label="Jump">JUMP</button>
    `;
    uiRoot.appendChild(root);
    this.touchRoot = root;
    this.applyHandedness();

    const zone = root.querySelector('#joy-zone');
    const base = root.querySelector('#joy-base');
    const knob = root.querySelector('#joy-knob');
    const RADIUS = 46;
    let baseCx = 0;
    let baseCy = 0;

    const setKnob = (dx, dy) => {
      const len = Math.hypot(dx, dy) || 1;
      const cl = Math.min(len, RADIUS);
      const nx = (dx / len) * cl;
      const ny = (dy / len) * cl;
      knob.style.transform = `translate(${nx}px, ${ny}px)`;
      this._joySteer = Math.max(-1, Math.min(1, nx / RADIUS));
      this._updateSteer();
    };

    zone.addEventListener('pointerdown', (e) => {
      if (this._joyPointer !== null) return;
      this._joyPointer = e.pointerId;
      try {
        zone.setPointerCapture(e.pointerId);
      } catch {
        /* synthetic events have no active pointer */
      }
      const zr = zone.getBoundingClientRect();
      // dynamic joystick: base recenters where the thumb lands
      const bx = Math.max(60, Math.min(zr.width - 60, e.clientX - zr.left));
      const by = Math.max(60, Math.min(zr.height - 60, e.clientY - zr.top));
      base.style.left = `${bx - 60}px`;
      base.style.top = `${by - 60}px`;
      baseCx = zr.left + bx;
      baseCy = zr.top + by;
      base.classList.add('active');
      setKnob(0, 0);
      e.preventDefault();
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this._joyPointer) return;
      setKnob(e.clientX - baseCx, e.clientY - baseCy);
      e.preventDefault();
    });
    const joyEnd = (e) => {
      if (e.pointerId !== this._joyPointer) return;
      this._joyPointer = null;
      this._joySteer = 0;
      this._updateSteer();
      knob.style.transform = 'translate(0,0)';
      base.classList.remove('active');
    };
    zone.addEventListener('pointerup', joyEnd);
    zone.addEventListener('pointercancel', joyEnd);

    const jump = root.querySelector('#jump-btn');
    jump.addEventListener('pointerdown', (e) => {
      this.jumpHeld = true;
      this.jumpQueued = true;
      jump.classList.add('pressed');
      e.preventDefault();
    });
    const jumpEnd = () => {
      this.jumpHeld = false;
      jump.classList.remove('pressed');
    };
    jump.addEventListener('pointerup', jumpEnd);
    jump.addEventListener('pointercancel', jumpEnd);
    jump.addEventListener('contextmenu', (e) => e.preventDefault());
  }
}

// Prevent page scroll / pinch zoom / double-tap zoom while playing.
export function lockPageGestures() {
  document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  let lastTouch = 0;
  document.addEventListener(
    'touchend',
    (e) => {
      const now = Date.now();
      if (now - lastTouch < 350) e.preventDefault();
      lastTouch = now;
    },
    { passive: false }
  );
  document.addEventListener('contextmenu', (e) => {
    if (e.target.closest('#touch-controls')) e.preventDefault();
  });
}
