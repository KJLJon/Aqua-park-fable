// Race orchestration: wires the headless simulation (racecore) to the 3D
// characters, VFX and audio events. Owns race lifecycle: countdown ->
// running -> done.
import * as THREE from 'three';
import { buildWorld, createRacers, gridStart, stepRace, updatePlacements } from './racecore.js';
import { STATE } from './racer.js';
import { createCharacter, animateCharacter } from './character.js';
import { PALETTES, ACCESSORIES } from './trackdata.js';
import { makeFrame } from './track.js';

const FIXED_DT = 1 / 60;
const _m = new THREE.Matrix4();
const _fwd = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _right = new THREE.Vector3();
const _upv = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _qInv = new THREE.Quaternion();
const _blobPos = new THREE.Vector3();
const _blobFrame = makeFrame();

export class RaceManager {
  constructor(scene) {
    this.scene = scene;
    this.ctx = buildWorld();
    this.state = 'idle'; // idle | countdown | running | done
    this.raceTime = 0;
    this.countdown = 0;
    this.results = []; // racers in finish order
    this.events = [];
    this.onEvent = null; // (racer, type) => {}
    this.accum = 0;
    this.simTime = 0;
    this.racers = [];
    this.player = null;
    this._chars = new Map();
  }

  setupRacers(seed = (Math.random() * 1e9) | 0) {
    // tear down old characters
    for (const ch of this._chars.values()) this.scene.remove(ch.root);
    this._chars.clear();

    const { racers, player } = createRacers(this.ctx, { seed });
    this.racers = racers;
    this.player = player;

    racers.forEach((r, i) => {
      const cfg = r.isPlayer
        ? this._playerCfg || { suit: PALETTES[0].suit, accent: PALETTES[0].accent, skin: 0, accessory: 'goggles' }
        : {
            suit: PALETTES[i % PALETTES.length].suit,
            accent: PALETTES[(i + 2) % PALETTES.length].accent,
            skin: i % 6,
            accessory: ACCESSORIES[i % ACCESSORIES.length].id,
          };
      const ch = createCharacter(cfg);
      this.scene.add(ch.root);
      this._chars.set(r, ch);
    });
    gridStart(racers);
    this.syncVisuals(0.1, 0);
  }

  setPlayerCosmetics(paletteIdx, accessoryId) {
    const pal = PALETTES[paletteIdx] || PALETTES[0];
    this._playerCfg = { suit: pal.suit, accent: pal.accent, skin: 0, accessory: accessoryId };
    if (this.player) {
      const old = this._chars.get(this.player);
      if (old) this.scene.remove(old.root);
      const ch = createCharacter(this._playerCfg);
      this.scene.add(ch.root);
      this._chars.set(this.player, ch);
      this.syncVisuals(0.1, 0);
    }
  }

  startRace(practice) {
    this.ctx.practice = practice;
    gridStart(this.racers);
    this.state = 'countdown';
    this.countdown = 3.999;
    this.raceTime = 0;
    this.simTime = 0;
    this.accum = 0;
    this.results = [];
    this.syncVisuals(0.1, 0);
  }

  playerChar() {
    return this._chars.get(this.player);
  }

  /** Returns countdown digit (3,2,1,0=GO) transitions via onCount callback. */
  update(dt, time, playerInput) {
    if (this.state === 'countdown') {
      const before = Math.ceil(this.countdown);
      this.countdown -= dt;
      const after = Math.ceil(this.countdown);
      if (after !== before && this.onCount) this.onCount(Math.max(0, after));
      if (this.countdown <= 0) {
        this.state = 'running';
      }
      this.syncVisuals(dt, time);
      return;
    }
    if (this.state !== 'running' && this.state !== 'done') {
      this.syncVisuals(dt, time);
      return;
    }

    // fixed-step simulation for stability
    this.accum = Math.min(this.accum + dt, FIXED_DT * 5);
    while (this.accum >= FIXED_DT) {
      this.accum -= FIXED_DT;
      this.simTime += FIXED_DT;
      if (this.state === 'running' || this.state === 'done') {
        this.events.length = 0;
        stepRace(this.ctx, this.racers, FIXED_DT, this.simTime, playerInput, this.events);
        playerInput.jump = false; // edge-triggered: consume once
        for (const ev of this.events) {
          if (ev.type === 'finish' && !this.results.includes(ev.racer)) this.results.push(ev.racer);
          this.onEvent?.(ev.racer, ev.type);
        }
      }
    }
    this.raceTime = this.simTime;

    if (this.state === 'running') {
      const p = this.player;
      const playerDone = p.state === STATE.FINISHED || p.state === STATE.OUT;
      if (playerDone) {
        this.state = 'done';
        this.onPlayerDone?.();
      }
    }

    this.syncVisuals(dt, time);
  }

  allSettled() {
    return this.racers.every((r) => r.state === STATE.FINISHED || r.state === STATE.OUT);
  }

  standings() {
    return updatePlacements(this.racers);
  }

  syncVisuals(dt, time) {
    for (const r of this.racers) {
      const ch = this._chars.get(r);
      if (!ch) continue;
      ch.root.position.copy(r.worldPos);

      let pose = 'slide';
      if (r.state === STATE.AIRBORNE) pose = 'air';
      else if (r.state === STATE.FALLING) pose = 'fall';
      else if (r.state === STATE.FINISHED) pose = 'win';
      else if (r.state === STATE.OUT) pose = 'fall';

      // orientation
      if (r.state === STATE.SLIDING || r.state === STATE.FINISHED) {
        const f = r.frame;
        r.track.frame(r.s, f);
        _m.makeBasis(f.right, f.up, f.tan);
        _q.setFromRotationMatrix(_m);
        ch.root.quaternion.slerp(_q, Math.min(1, dt * 10));
      } else {
        // face along velocity, stay mostly upright
        _fwd.copy(r.worldVel);
        _fwd.y *= 0.3;
        if (_fwd.lengthSq() > 0.5) {
          _fwd.normalize();
          _right.crossVectors(_fwd, _up).normalize();
          _upv.crossVectors(_right, _fwd);
          _m.makeBasis(_right, _upv, _fwd);
          _q.setFromRotationMatrix(_m);
          ch.root.quaternion.slerp(_q, Math.min(1, dt * 5));
        }
      }

      animateCharacter(ch, dt, time, {
        pose,
        speed01: THREE.MathUtils.clamp(r.speed / 28, 0, 1),
        steer: r.state === STATE.SLIDING ? THREE.MathUtils.clamp(r.uVel / 6, -1, 1) : 0,
      });

      // blob shadow projected onto the slide surface
      if (r.state === STATE.SLIDING || r.state === STATE.FINISHED) {
        ch.blob.visible = true;
        ch.blob.position.set(0, 0.02, 0);
        ch.blob.scale.setScalar(1);
      } else if (r.state === STATE.AIRBORNE) {
        const hint = r.onShortcut ? r.hintShort : r.hintMain;
        const proj = r.track.project(r.worldPos, hint, r.proj);
        if (proj.h > 0 && proj.h < 12 && Math.abs(proj.u) < r.track.halfWidth && r.track.hasSurface(proj.s)) {
          r.track.surfacePoint(proj.s, proj.u, _blobPos, _blobFrame);
          ch.blob.visible = true;
          // blob is a child of root: convert world -> local offset
          _qInv.copy(ch.root.quaternion).invert();
          ch.blob.position.copy(_blobPos).sub(r.worldPos).applyQuaternion(_qInv);
          ch.blob.position.y += 0.04;
          const s = THREE.MathUtils.clamp(1 - proj.h / 14, 0.3, 1);
          ch.blob.scale.setScalar(s);
        } else {
          ch.blob.visible = false;
        }
      } else {
        ch.blob.visible = false;
      }

      // hide racers that splashed out (sink them slowly)
      if (r.state === STATE.OUT) {
        ch.root.position.y = Math.max(r.worldPos.y - r.stateTime * 0.4, r.ctx.poolY - 1.4);
      }
    }
  }
}
