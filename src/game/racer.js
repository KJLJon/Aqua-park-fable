// Racer movement: track-constraint model, no rigidbody physics.
// States: sliding -> airborne -> (sliding | falling) -> (finished | out).
// DOM-free so it can run headless for simulation tests.
import * as THREE from 'three';
import { makeFrame } from './track.js';

const G = 9.8;
const AIR_G = 13.0; // snappier arcade gravity when airborne
const MAX_SPEED = 30;
const MIN_SPEED = 2.5;
const JUMP_V = 6.0;
const EDGE_MARGIN = 0.35; // beyond halfWidth+this => off the lip
const LAND_H = 0.08;

export const STATE = {
  SLIDING: 'sliding',
  AIRBORNE: 'airborne',
  FALLING: 'falling',
  FINISHED: 'finished',
  OUT: 'out',
};

export class Racer {
  /**
   * ctx: {
   *   main, shortcut: Track,
   *   entryS, exitS: shortcut mapping anchors on main,
   *   decisionS, ramps: [{s, boost}], finishS, checkpoints: [s...],
   *   poolY: number, practice: bool
   * }
   */
  constructor(ctx, { isPlayer = false, name = 'Racer', thrust = 1 } = {}) {
    this.ctx = ctx;
    this.isPlayer = isPlayer;
    this.name = name;
    this.thrust = thrust;

    this.track = ctx.main;
    this.s = 0;
    this.u = 0;
    this.uVel = 0;
    this.speed = 4;
    this.state = STATE.SLIDING;
    this.worldPos = new THREE.Vector3();
    this.worldVel = new THREE.Vector3();
    this.frame = makeFrame();
    this.proj = { s: 0, u: 0, h: 0 };
    this.hintMain = 0;
    this.hintShort = 0;
    this.airSteerErr = 0; // per-jump landing error (NPC skill)
    this.airTime = 0;
    this.rampIdx = new Set(); // ramps already triggered (by index)
    this.finishTime = null;
    this.place = 0;
    this.progress = 0;
    this.checkpoint = { s: 4 };
    this.usedShortcut = false;
    this.events = []; // drained by race manager: 'jump'|'land'|'splash'|'finish'|'launch'
    this.stateTime = 0;
  }

  get onShortcut() {
    return this.track === this.ctx.shortcut;
  }

  mainEquivalentS() {
    const c = this.ctx;
    if (this.state === STATE.FINISHED) return c.finishS;
    if (this.onShortcut) {
      return c.entryS + (this.s / c.shortcut.length) * (c.exitS - c.entryS);
    }
    if (this.state === STATE.AIRBORNE || this.state === STATE.FALLING) {
      // use last projection hint on whichever track we're tracking
      return this._lastEqS ?? this.s;
    }
    return this.s;
  }

  placeAt(s, u = 0) {
    this.track = this.ctx.main;
    this.s = s;
    this.u = u;
    this.uVel = 0;
    this.speed = 6;
    this.state = STATE.SLIDING;
    this.stateTime = 0;
    this.hintMain = s;
    this._updateWorldFromTrack();
  }

  respawn() {
    this.placeAt(this.checkpoint.s, 0);
    this.speed = 8;
  }

  _updateWorldFromTrack() {
    this.track.surfacePoint(this.s, this.u, this.worldPos, this.frame);
    this.worldPos.addScaledVector(this.frame.up, 0.04);
  }

  toAirborne(vyExtra = 0, fwdBoost = 0) {
    const f = this.frame;
    this.track.frame(this.s, f);
    this.worldVel
      .copy(f.tan)
      .multiplyScalar(this.speed + fwdBoost)
      .addScaledVector(f.right, this.uVel)
      .addScaledVector(f.up, Math.max(0, vyExtra));
    this.state = STATE.AIRBORNE;
    this.stateTime = 0;
    this.airTime = 0;
    if (this.onShortcut) this.hintShort = this.s;
    else this.hintMain = this.s;
  }

  /** input: {steer: -1..1, jump: bool (edge), airSteer: -1..1 (NPC override)} */
  update(dt, input) {
    this.stateTime += dt;
    switch (this.state) {
      case STATE.SLIDING:
        this._updateSliding(dt, input);
        break;
      case STATE.AIRBORNE:
      case STATE.FALLING: // falling is airborne past rescue height — landing still possible
        this._updateAirborne(dt, input);
        break;
      default:
        break;
    }
    // progress for leaderboard
    const eq = this.mainEquivalentS();
    if (this.state === STATE.SLIDING) this._lastEqS = eq;
    this.progress = Math.min(1, Math.max(0, eq / this.ctx.finishS));
  }

  _updateSliding(dt, input) {
    const t = this.track;
    t.frame(this.s, this.frame);
    const f = this.frame;

    // forward dynamics: gravity along slope + water push - drag
    const slope = -f.tan.y; // >0 downhill
    const accel = (G * slope * 0.95 + 1.6) * this.thrust - 0.013 * this.speed * this.speed;
    this.speed = THREE.MathUtils.clamp(this.speed + accel * dt, MIN_SPEED, MAX_SPEED);

    // lateral dynamics in the gutter
    const hw = t.halfWidth;
    const cf = f.signedK * this.speed * this.speed * 0.6; // centrifugal (outward)
    const bankPull = G * Math.sin(f.bank) * 0.9; // banking compensates
    const gutter = -G * ((2 * t.gutterDepth * this.u) / (hw * hw)) * 0.6; // bowl centering
    const steerTarget = (input.steer || 0) * 6.5;
    this.uVel += (steerTarget - this.uVel) * Math.min(1, dt * 4.2);
    this.uVel += (cf + bankPull + gutter) * dt;
    this.u += this.uVel * dt;

    // advance along centerline (u shortens/extends effective radius slightly — ignored for stability)
    this.s += this.speed * dt;
    if (this.onShortcut) this.hintShort = this.s;
    else this.hintMain = this.s;

    // checkpoints (practice respawn targets), main line only
    if (!this.onShortcut) {
      for (const cs of this.ctx.checkpoints) {
        if (this.s >= cs && cs > this.checkpoint.s) this.checkpoint.s = cs;
      }
    }

    // finish?
    if (!this.onShortcut && this.s >= this.ctx.finishS) {
      this.state = STATE.FINISHED;
      this.events.push('finish');
      this._updateWorldFromTrack();
      return;
    }

    // shortcut end merges back onto the main line (drop-in)
    if (this.onShortcut && this.s >= t.length - 1.5) {
      this.toAirborne(0.5);
      this.track = this.ctx.main;
      this.hintMain = this.ctx.exitS;
      return;
    }

    // ramps: auto-launch kickers
    for (let i = 0; i < this.ctx.ramps.length; i++) {
      const r = this.ctx.ramps[i];
      if (!this.onShortcut && !this.rampIdx.has(i) && this.s >= r.s && this.s < r.s + 6) {
        this.rampIdx.add(i);
        this.toAirborne(r.boost + this.speed * 0.08, 0.5);
        this.events.push('launch');
        return;
      }
    }

    // gap edge: flying off into the gap start
    if (!t.hasSurface(this.s + 0.2)) {
      this.toAirborne(0.2);
      return;
    }

    // edge fall: ride over the lip
    if (Math.abs(this.u) > hw + EDGE_MARGIN) {
      this.toAirborne(1.2);
      this.events.push('jump');
      return;
    }

    // manual jump — boosted at the decision kicker so the shortcut gap is makeable
    if (input.jump) {
      const inDecision =
        !this.onShortcut && this.s > this.ctx.decisionS - 6 && this.s < this.ctx.decisionS + 12;
      this.toAirborne(inDecision ? JUMP_V * 1.15 : JUMP_V, 0.6);
      this.events.push('jump');
      return;
    }

    this._updateWorldFromTrack();
  }

  _updateAirborne(dt, input) {
    this.airTime += dt;
    this.worldVel.y -= AIR_G * dt;
    // limited air steering relative to the track frame we're tracking
    const steer = input.airSteer !== undefined ? input.airSteer : input.steer || 0;
    const hint = this.onShortcut ? this.hintShort : this.hintMain;
    this.track.frame(hint, this.frame);
    this.worldVel.addScaledVector(this.frame.right, steer * 7.0 * dt);
    this.worldPos.addScaledVector(this.worldVel, dt);

    // landing candidates: current track + the shortcut entry (or main after shortcut)
    if (this.airTime > 0.12) {
      const c = this.ctx;
      const candidates = [];
      candidates.push({ track: this.track, hint: this.onShortcut ? this.hintShort : this.hintMain });
      if (!this.onShortcut && c.shortcut) {
        const eq = this.hintMain;
        if (eq > c.decisionS - 40 && eq < c.entryS + 60) {
          candidates.push({ track: c.shortcut, hint: this.hintShort });
        }
      }
      for (const cand of candidates) {
        const proj = cand.track.project(this.worldPos, cand.hint, this.proj);
        if (cand.track === c.main) {
          this.hintMain = proj.s;
          if (this.track === c.main) this._lastEqS = Math.max(this._lastEqS ?? 0, Math.min(proj.s, c.finishS));
        } else {
          this.hintShort = proj.s;
        }
        const movingDown = this.worldVel.dot(this.frame.up) < 1.0;
        if (
          proj.h <= LAND_H &&
          proj.h > -1.2 &&
          movingDown &&
          Math.abs(proj.u) <= cand.track.halfWidth + 0.45 &&
          cand.track.hasSurface(proj.s)
        ) {
          this._land(cand.track, proj);
          return;
        }
      }
      // cosmetic: flail once we're clearly below every nearby surface
      if (this.state === STATE.AIRBORNE) {
        let minH = Infinity;
        for (const cand of candidates) {
          const proj = cand.track.project(this.worldPos, cand.track === c.main ? this.hintMain : this.hintShort, this.proj);
          minH = Math.min(minH, proj.h);
        }
        if ((minH < -6 && this.worldVel.y < -6) || this.worldPos.y < this.ctx.poolY + 6) {
          this.state = STATE.FALLING;
          this.stateTime = 0;
        }
      }
    }

    // splashdown
    if (this.worldPos.y <= this.ctx.poolY + 0.4) {
      this.events.push('splash');
      if (this.ctx.practice) {
        this.respawn(); // everyone respawns in practice — keeps the race alive
      } else {
        this.state = STATE.OUT;
        this.worldPos.y = this.ctx.poolY + 0.2;
        this.worldVel.set(0, 0, 0);
      }
    }
  }

  _land(track, proj) {
    const wasShort = this.onShortcut;
    this.track = track;
    this.s = proj.s;
    this.u = THREE.MathUtils.clamp(proj.u, -track.halfWidth, track.halfWidth);
    track.frame(this.s, this.frame);
    const fwd = this.worldVel.dot(this.frame.tan);
    this.speed = THREE.MathUtils.clamp(Math.abs(fwd) * 0.96, 5, MAX_SPEED);
    this.uVel = THREE.MathUtils.clamp(this.worldVel.dot(this.frame.right) * 0.4, -5, 5);
    this.state = STATE.SLIDING;
    this.stateTime = 0;
    if (!wasShort && this.onShortcut) {
      this.usedShortcut = true;
      this.checkpoint.s = this.ctx.entryS; // practice respawn before the gap
    }
    this.events.push('land');
    this._updateWorldFromTrack();
  }

}
