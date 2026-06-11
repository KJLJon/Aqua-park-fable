// Track = centerline spline sampled into frames (pos/tangent/right/up,
// width, banking). Racers live in (s, u) track coordinates; the surface
// height is analytic (parabolic gutter cross-section), which replaces
// raycasts with a stable closed-form lookup that exactly matches the
// generated mesh.
import * as THREE from 'three';

const STEP = 2; // meters between samples
const WORLD_UP = new THREE.Vector3(0, 1, 0);

export class Track {
  constructor(points, { width = 6.4, gutterDepth = 0.85, name = 'track' } = {}) {
    this.name = name;
    this.width = width;
    this.halfWidth = width / 2;
    this.gutterDepth = gutterDepth;
    this.gaps = []; // [{start, end}] in s where there is no surface
    this.curve = new THREE.CatmullRomCurve3(
      points.map((p) => new THREE.Vector3(p[0], p[1], p[2])),
      false,
      'centripetal'
    );
    this.length = this.curve.getLength();
    this._build();
  }

  _build() {
    const n = Math.max(8, Math.ceil(this.length / STEP));
    this.count = n + 1;
    this.step = this.length / n;
    this.pos = [];
    this.tan = [];
    this.right = [];
    this.up = [];
    this.bank = new Float32Array(this.count);
    this.signedK = new Float32Array(this.count); // lateral curvature (rad/m), >0 = turning left

    for (let i = 0; i <= n; i++) {
      const t = i / n;
      this.pos.push(this.curve.getPointAt(t));
      this.tan.push(this.curve.getTangentAt(t).normalize());
    }
    // signed horizontal curvature from neighboring tangents
    const a = new THREE.Vector2();
    const b = new THREE.Vector2();
    for (let i = 0; i <= n; i++) {
      const t0 = this.tan[Math.max(0, i - 1)];
      const t1 = this.tan[Math.min(n, i + 1)];
      a.set(t0.x, t0.z).normalize();
      b.set(t1.x, t1.z).normalize();
      const cross = a.x * b.y - a.y * b.x; // y-up cross in xz-plane: <0 turning right... see below
      const dot = THREE.MathUtils.clamp(a.x * b.x + a.y * b.y, -1, 1);
      // angle sign: cross(t0,t1).y = t0.z*t1.x - t0.x*t1.z = -(a.x*b.y - a.y*b.x)
      const crossY = -cross;
      const dyaw = Math.atan2(crossY, dot);
      this.signedK[i] = dyaw / (2 * this.step); // <0 = right turn
    }
    // smooth curvature (box blur) then derive banking
    const sm = new Float32Array(this.count);
    const R = 7;
    for (let i = 0; i <= n; i++) {
      let acc = 0;
      let c = 0;
      for (let j = -R; j <= R; j++) {
        const k = Math.min(n, Math.max(0, i + j));
        acc += this.signedK[k];
        c++;
      }
      sm[i] = acc / c;
    }
    const V_DESIGN = 15; // banking sized for typical race speed
    const MAX_BANK = 0.55;
    for (let i = 0; i <= n; i++) {
      this.signedK[i] = sm[i];
      this.bank[i] = THREE.MathUtils.clamp(
        Math.atan((-sm[i] * V_DESIGN * V_DESIGN) / 9.8),
        -MAX_BANK,
        MAX_BANK
      );
    }
    // frames: right = tangent x worldUp, rotated around tangent by bank
    for (let i = 0; i <= n; i++) {
      const t = this.tan[i];
      const r = new THREE.Vector3().crossVectors(t, WORLD_UP);
      if (r.lengthSq() < 1e-6) r.set(1, 0, 0);
      r.normalize();
      r.applyAxisAngle(t, this.bank[i]); // bank>0 (right turn) raises the left/outer edge
      const u = new THREE.Vector3().crossVectors(r, t).normalize();
      if (u.y < 0) u.negate();
      this.right.push(r);
      this.up.push(u);
    }
  }

  addGap(start, end) {
    this.gaps.push({ start, end });
  }

  hasSurface(s) {
    for (const g of this.gaps) if (s >= g.start && s <= g.end) return false;
    return s >= 0 && s <= this.length;
  }

  // Find s nearest to an (x, z) anchor — robust against layout tweaks.
  sNear(x, z) {
    let best = 0;
    let bd = Infinity;
    for (let i = 0; i < this.count; i++) {
      const p = this.pos[i];
      const d = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z);
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return best * this.step;
  }

  // Interpolated frame at s. Writes into `out` to avoid allocations.
  frame(s, out) {
    const f = THREE.MathUtils.clamp(s / this.step, 0, this.count - 1.001);
    const i = Math.floor(f);
    const w = f - i;
    const j = Math.min(this.count - 1, i + 1);
    out.pos.lerpVectors(this.pos[i], this.pos[j], w);
    out.tan.lerpVectors(this.tan[i], this.tan[j], w).normalize();
    out.right.lerpVectors(this.right[i], this.right[j], w).normalize();
    out.up.lerpVectors(this.up[i], this.up[j], w).normalize();
    out.bank = this.bank[i] + (this.bank[j] - this.bank[i]) * w;
    out.signedK = this.signedK[i] + (this.signedK[j] - this.signedK[i]) * w;
    return out;
  }

  // Parabolic gutter: height offset above centerline along `up`.
  surfaceOffset(u) {
    const hw = this.halfWidth;
    return this.gutterDepth * (u / hw) * (u / hw);
  }

  // World position of the slide surface at (s, u). Writes into out.
  surfacePoint(s, u, out, frame) {
    this.frame(s, frame);
    out.copy(frame.pos).addScaledVector(frame.right, u).addScaledVector(frame.up, this.surfaceOffset(u));
    return out;
  }

  // Project a world position onto the track near sHint.
  // Returns {s, u, h} where h = height above the surface (along up).
  project(worldPos, sHint, out, windowMeters = 70) {
    const c = Math.round(THREE.MathUtils.clamp(sHint / this.step, 0, this.count - 1));
    const w = Math.ceil(windowMeters / this.step);
    let bi = c;
    let bd = Infinity;
    for (let i = Math.max(0, c - w); i <= Math.min(this.count - 1, c + w); i++) {
      const d = worldPos.distanceToSquared(this.pos[i]);
      if (d < bd) {
        bd = d;
        bi = i;
      }
    }
    // refine along tangent
    const p = this.pos[bi];
    const t = this.tan[bi];
    const dx = worldPos.x - p.x;
    const dy = worldPos.y - p.y;
    const dz = worldPos.z - p.z;
    const along = dx * t.x + dy * t.y + dz * t.z;
    const s = THREE.MathUtils.clamp(bi * this.step + along, 0, this.length);
    this.frame(s, _frame);
    const rx = worldPos.x - _frame.pos.x;
    const ry = worldPos.y - _frame.pos.y;
    const rz = worldPos.z - _frame.pos.z;
    const u = rx * _frame.right.x + ry * _frame.right.y + rz * _frame.right.z;
    const hAboveCenter = rx * _frame.up.x + ry * _frame.up.y + rz * _frame.up.z;
    out.s = s;
    out.u = u;
    out.h = hAboveCenter - this.surfaceOffset(u);
    return out;
  }
}

const _frame = makeFrame();

export function makeFrame() {
  return {
    pos: new THREE.Vector3(),
    tan: new THREE.Vector3(),
    right: new THREE.Vector3(),
    up: new THREE.Vector3(),
    bank: 0,
    signedK: 0,
  };
}
