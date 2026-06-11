// NPC brains. Personality: skill (accuracy), risk (shortcut appetite),
// aggression (edge-riding / overtaking). DOM-free for headless sims.
import * as THREE from 'three';
import { STATE } from './racer.js';

let seed = 1234567;
export function seedAI(v) {
  seed = v >>> 0 || 1;
}
function rand() {
  // xorshift32 — deterministic for headless tests
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  seed >>>= 0;
  return seed / 0xffffffff;
}
function gauss() {
  return (rand() + rand() + rand()) * 2 - 3; // ~N(0,1)-ish in [-3,3]
}

export function makePersonality() {
  const skill = 0.35 + rand() * 0.6;
  return {
    skill,
    risk: 0.1 + rand() * 0.8,
    aggression: rand(),
    pace: 0.9 + skill * 0.13 + rand() * 0.03, // fast racers are skilled racers
    wanderF: 0.25 + rand() * 0.4,
    wanderP: rand() * Math.PI * 2,
  };
}

export class NPCController {
  constructor(personality) {
    this.p = personality;
    this.shortcutDecision = null; // null = undecided, true/false once rolled
    this.jumped = false;
    this.botched = false;
    this.botchPlanned = false;
    this.botchDir = -1;
    this.steerNoiseT = 0;
    this.steerNoise = 0;
  }

  reset() {
    this.shortcutDecision = null;
    this.jumped = false;
    this.botched = false;
    this.botchPlanned = false;
    this.botchDir = -1;
  }

  /** Returns {steer, jump, airSteer} for this frame. */
  update(racer, dt, time, racers) {
    const p = this.p;
    const ctx = racer.ctx;
    const out = { steer: 0, jump: false, airSteer: 0 };

    if (racer.state === STATE.AIRBORNE || racer.state === STATE.FALLING) {
      if (this.botched) {
        out.airSteer = this.botchDir; // panic: full deflection, usually misses everything
        return out;
      }
      const aimingForShortcut =
        this.jumped &&
        !racer.onShortcut &&
        ctx.shortcut &&
        racer.hintMain > ctx.decisionS - 12 &&
        racer.hintMain < ctx.exitS - 40;
      if (aimingForShortcut) {
        // crossing the gap: aim at a world-space point a few meters into
        // the shortcut (projection u is unreliable until we're alongside)
        out.airSteer = aimAtTrackPoint(racer, ctx.shortcut, 13, -1.0 + racer.airSteerErr) * (0.55 + p.skill * 0.45);
        return out;
      }
      const hint = racer.onShortcut ? racer.hintShort : racer.hintMain;
      const pr = racer.track.project(racer.worldPos, hint, racer.proj);
      const want = -pr.u + racer.airSteerErr;
      out.airSteer = THREE.MathUtils.clamp(want * 0.45, -1, 1) * (0.5 + p.skill * 0.5);
      return out;
    }
    if (racer.state !== STATE.SLIDING) return out;
    this.botched = false; // survived the landing — back to normal driving

    // periodic steering-noise refresh (cheaper + less twitchy than per-frame)
    this.steerNoiseT -= dt;
    if (this.steerNoiseT <= 0) {
      this.steerNoiseT = 0.35 + rand() * 0.4;
      this.steerNoise = gauss() * 0.12 * (1 - p.skill);
    }

    const hw = racer.track.halfWidth;
    // wander target: skilled racers hold the racing line (center-ish)
    let targetU =
      Math.sin(time * p.wanderF + p.wanderP) * hw * 0.45 * (1 - p.skill * 0.55) +
      (p.aggression - 0.5) * 0.6;

    // overtake bias: swerve around the racer directly ahead
    for (const other of racers) {
      if (other === racer || other.track !== racer.track) continue;
      if (other.state !== STATE.SLIDING) continue;
      const ds = other.s - racer.s;
      if (ds > 0.5 && ds < 7 && Math.abs(other.u - racer.u) < 1.1) {
        const side = other.u > 0 ? -1 : 1;
        targetU = other.u + side * (1.1 + p.aggression * 1.1);
        break;
      }
    }
    targetU = THREE.MathUtils.clamp(targetU, -hw * 0.8, hw * 0.8);

    // --- shortcut decision ---
    if (!racer.onShortcut && ctx.shortcut) {
      const ds = ctx.decisionS - racer.s;
      if (this.shortcutDecision === null && ds < 35 && ds > 0) {
        const behind = racer.place > 6 ? 0.25 : 0;
        const pTake = THREE.MathUtils.clamp(0.12 + p.risk * 0.55 + behind, 0, 0.9) * (0.45 + p.skill * 0.55);
        this.shortcutDecision = rand() < pTake;
        if (this.shortcutDecision) {
          // hesitation kills: low skill sometimes jumps way past the kicker,
          // into the chasm where the shortcut is no longer reachable
          const botchChance = THREE.MathUtils.clamp(0.5 - p.skill * 0.45, 0.05, 0.5);
          this.botchPlanned = rand() < botchChance;
          this.jumpAtS = ctx.decisionS + (this.botchPlanned ? 18 + Math.abs(gauss()) * 5 : gaussTiming(p.skill));
        }
      }
      if (this.shortcutDecision && ds < 18) {
        targetU = -hw * 0.68; // line up on the left edge for the jump
      }
      if (this.shortcutDecision && !this.jumped && racer.s >= this.jumpAtS) {
        this.jumped = true;
        out.jump = true;
        if (this.botchPlanned) {
          this.botched = true;
          this.botchDir = -1; // committed left, far too late
          racer.uVel -= 6;
        } else {
          // landing error shrinks with skill
          racer.airSteerErr = gauss() * (1 - p.skill) * 2.2;
        }
      }
      if (!this.jumped && racer.s > ctx.decisionS + 30) this.shortcutDecision = false; // window passed
    }

    // ramps: set landing error before auto-launch so skill matters there too
    for (const r of ctx.ramps) {
      if (!racer.onShortcut && racer.s > r.s - 4 && racer.s < r.s) {
        racer.airSteerErr = gauss() * (1 - p.skill) * 1.6;
        targetU *= 0.3; // line up the jump
      }
    }

    out.steer = THREE.MathUtils.clamp((targetU - racer.u) * 0.85 - racer.uVel * 0.12 + this.steerNoise, -1, 1);
    return out;
  }
}

function gaussTiming(skill) {
  return Math.abs(gauss()) * (1 - skill) * 3; // late jumps for low skill
}

const _target = new THREE.Vector3();
const _frame = { pos: new THREE.Vector3(), tan: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3(), bank: 0, signedK: 0 };

/** Steer (-1..1) so the velocity heading swings toward a point on `track`. */
export function aimAtTrackPoint(racer, track, s, uOffset = 0) {
  track.surfacePoint(s, uOffset, _target, _frame);
  const tx = _target.x - racer.worldPos.x;
  const tz = _target.z - racer.worldPos.z;
  const vx = racer.worldVel.x;
  const vz = racer.worldVel.z;
  const vLen = Math.hypot(vx, vz) || 1;
  const tLen = Math.hypot(tx, tz) || 1;
  const sin = (vz * tx - vx * tz) / (vLen * tLen); // >0: target is left of heading
  return THREE.MathUtils.clamp(-sin * 3, -1, 1);
}
