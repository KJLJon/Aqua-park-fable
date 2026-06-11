// Smooth chase camera with look-ahead. FOV/distance adapt to orientation
// and speed.
import * as THREE from 'three';
import { makeFrame } from './track.js';
import { STATE } from './racer.js';

export class ChaseCamera {
  constructor() {
    this.camera = new THREE.PerspectiveCamera(70, 1, 0.1, 1200);
    this.pos = new THREE.Vector3(0, 90, 30);
    this.look = new THREE.Vector3(0, 80, 0);
    this._frame = makeFrame();
    this._target = new THREE.Vector3();
    this._lookT = new THREE.Vector3();
    this.portrait = false;
    this.snapNext = true;
  }

  setViewport(w, h) {
    this.portrait = h > w;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  update(racer, dt) {
    const portrait = this.portrait;
    const baseFov = portrait ? 78 : 66;
    const dist = portrait ? 8.2 : 7.0;
    const height = portrait ? 5.0 : 3.9;
    const lookAhead = 6.5;

    const f = this._frame;
    const track = racer.track;
    let sCam = racer.s;
    if (racer.state === STATE.AIRBORNE || racer.state === STATE.FALLING) {
      sCam = racer.onShortcut ? racer.hintShort : racer.hintMain;
    }
    track.frame(Math.max(0, sCam - 2), f);

    // desired position: behind along tangent, lifted along world up
    this._target
      .copy(racer.worldPos)
      .addScaledVector(f.tan, -dist)
      .addScaledVector(f.right, racer.u * 0.18);
    this._target.y += height;

    // look at a point ahead on the track
    this._lookT.copy(racer.worldPos).addScaledVector(f.tan, lookAhead);
    this._lookT.y += 0.4;

    if (racer.state === STATE.FALLING || racer.state === STATE.OUT) {
      // hold position, watch them drop
      this._lookT.copy(racer.worldPos);
    }

    const k = this.snapNext ? 1 : 1 - Math.exp(-dt * 5.5);
    const kl = this.snapNext ? 1 : 1 - Math.exp(-dt * 9);
    this.snapNext = false;
    this.pos.lerp(this._target, k);
    this.look.lerp(this._lookT, kl);

    // speed-reactive FOV
    const speed01 = THREE.MathUtils.clamp(racer.speed / 28, 0, 1);
    const fov = baseFov + speed01 * 9;
    this.camera.fov += (fov - this.camera.fov) * Math.min(1, dt * 4);
    this.camera.updateProjectionMatrix();

    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.look);
  }

  // gentle orbit for the main menu backdrop
  orbit(center, t, dt) {
    const r = 9;
    this._target.set(center.x + Math.cos(t * 0.25) * r, center.y + 3.2, center.z + Math.sin(t * 0.25) * r);
    const k = this.snapNext ? 1 : 1 - Math.exp(-dt * 3);
    this.snapNext = false;
    this.pos.lerp(this._target, k);
    this.look.lerp(this._lookT.copy(center).setY(center.y + 1), k);
    const fov = this.portrait ? 72 : 62;
    this.camera.fov += (fov - this.camera.fov) * Math.min(1, dt * 3);
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.look);
  }
}
