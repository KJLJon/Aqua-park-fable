// Lightweight VFX: CPU particle pool (splashes/spray) and a speed trail
// ribbon for the player. Both toggleable in settings.
import * as THREE from 'three';

const MAX_PARTICLES = 240;

export class ParticleSystem {
  constructor(scene) {
    this.positions = new Float32Array(MAX_PARTICLES * 3);
    this.velocities = new Float32Array(MAX_PARTICLES * 3);
    this.life = new Float32Array(MAX_PARTICLES);
    this.next = 0;
    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.positions, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.posAttr);
    const mat = new THREE.PointsMaterial({
      color: 0xeafaff,
      size: 0.22,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.life.fill(0);
    // park dead particles far away
    for (let i = 0; i < MAX_PARTICLES; i++) this.positions[i * 3 + 1] = -9999;
  }

  emit(origin, count, spread, upBias = 2.5) {
    for (let n = 0; n < count; n++) {
      const i = this.next;
      this.next = (this.next + 1) % MAX_PARTICLES;
      this.positions[i * 3] = origin.x + (Math.random() - 0.5) * 0.4;
      this.positions[i * 3 + 1] = origin.y + Math.random() * 0.2;
      this.positions[i * 3 + 2] = origin.z + (Math.random() - 0.5) * 0.4;
      this.velocities[i * 3] = (Math.random() - 0.5) * spread;
      this.velocities[i * 3 + 1] = Math.random() * upBias + 1;
      this.velocities[i * 3 + 2] = (Math.random() - 0.5) * spread;
      this.life[i] = 0.5 + Math.random() * 0.5;
    }
  }

  update(dt) {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.positions[i * 3 + 1] = -9999;
        continue;
      }
      this.velocities[i * 3 + 1] -= 9.8 * dt;
      this.positions[i * 3] += this.velocities[i * 3] * dt;
      this.positions[i * 3 + 1] += this.velocities[i * 3 + 1] * dt;
      this.positions[i * 3 + 2] += this.velocities[i * 3 + 2] * dt;
    }
    this.posAttr.needsUpdate = true;
  }
}

const TRAIL_LEN = 22;

export class Trail {
  constructor(scene, color = 0xbdf1ff) {
    this.positions = new Float32Array(TRAIL_LEN * 2 * 3);
    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.positions, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.posAttr);
    const idx = [];
    for (let i = 0; i < TRAIL_LEN - 1; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    geo.setIndex(idx);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.history = [];
    this.visible = true;
  }

  reset() {
    this.history.length = 0;
    this.positions.fill(0);
    this.posAttr.needsUpdate = true;
  }

  update(worldPos, right, width, active) {
    if (!active) {
      this.mesh.visible = false;
      if (this.history.length) this.reset();
      return;
    }
    this.history.unshift({ p: worldPos.clone(), r: right.clone() });
    this.mesh.visible = this.visible && this.history.length > 2;
    if (this.history.length > TRAIL_LEN) this.history.pop();
    for (let i = 0; i < TRAIL_LEN; i++) {
      const h = this.history[Math.min(i, this.history.length - 1)];
      const w = width * (1 - i / TRAIL_LEN);
      const k = i * 6;
      this.positions[k] = h.p.x - h.r.x * w;
      this.positions[k + 1] = h.p.y + 0.06;
      this.positions[k + 2] = h.p.z - h.r.z * w;
      this.positions[k + 3] = h.p.x + h.r.x * w;
      this.positions[k + 4] = h.p.y + 0.06;
      this.positions[k + 5] = h.p.z + h.r.z * w;
    }
    this.posAttr.needsUpdate = true;
  }
}
