// Procedural cartoony humanoid built from primitives, posed seated for a
// water slide (legs forward, arms out). All geometries and materials are
// shared/cached across the 13 racers to keep draw calls and memory low.
import * as THREE from 'three';

const geoCache = {};
function G(key, make) {
  if (!geoCache[key]) geoCache[key] = make();
  return geoCache[key];
}

const matCache = new Map();
export function M(color, opts = {}) {
  const key = color + '|' + (opts.key || '');
  if (!matCache.has(key)) {
    matCache.set(key, new THREE.MeshLambertMaterial({ color, ...opts.params }));
  }
  return matCache.get(key);
}

const SKIN_TONES = [0xffd5ad, 0xf2b184, 0xc98a5c, 0x8d5a3a, 0xffe0c4, 0x6b4226];

export function createCharacter({ suit = 0xff5d5d, accent = 0xffe066, skin = 0, accessory = 'none' } = {}) {
  const skinMat = M(SKIN_TONES[skin % SKIN_TONES.length]);
  const suitMat = M(suit);
  const accentMat = M(accent);

  const root = new THREE.Group(); // sits at the slide surface contact point
  const body = new THREE.Group(); // animated (bob/lean)
  root.add(body);

  // torso — slightly reclined
  const torso = new THREE.Mesh(G('torso', () => new THREE.CapsuleGeometry(0.21, 0.34, 4, 10)), suitMat);
  torso.position.set(0, 0.42, 0.02);
  torso.rotation.x = -0.35;
  body.add(torso);

  // belly accent band
  const band = new THREE.Mesh(G('band', () => new THREE.CylinderGeometry(0.225, 0.235, 0.12, 10)), accentMat);
  band.position.set(0, 0.34, 0.05);
  band.rotation.x = -0.35;
  body.add(band);

  // head
  const head = new THREE.Mesh(G('head', () => new THREE.SphereGeometry(0.19, 14, 12)), skinMat);
  head.position.set(0, 0.83, -0.04);
  body.add(head);

  // eyes (tiny shared spheres, dark)
  const eyeGeo = G('eye', () => new THREE.SphereGeometry(0.028, 6, 6));
  const eyeMat = M(0x20242c);
  for (const sgn of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(sgn * 0.07, 0.86, 0.13);
    body.add(eye);
  }

  // arms: pivot groups at shoulders so we can pose them
  const armGeo = G('arm', () => {
    const g = new THREE.CapsuleGeometry(0.055, 0.3, 4, 8);
    g.translate(0, -0.18, 0);
    return g;
  });
  const handGeo = G('hand', () => new THREE.SphereGeometry(0.06, 8, 6));
  const arms = [];
  for (const sgn of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(sgn * 0.24, 0.62, 0);
    const arm = new THREE.Mesh(armGeo, skinMat);
    const hand = new THREE.Mesh(handGeo, skinMat);
    hand.position.set(0, -0.4, 0);
    shoulder.add(arm, hand);
    shoulder.rotation.z = sgn * 0.9;
    shoulder.rotation.x = 0.5;
    body.add(shoulder);
    arms.push(shoulder);
  }

  // legs: forward along the slide, slight bend
  const legGeo = G('leg', () => {
    const g = new THREE.CapsuleGeometry(0.075, 0.4, 4, 8);
    g.translate(0, -0.24, 0);
    return g;
  });
  const footGeo = G('foot', () => {
    const g = new THREE.SphereGeometry(0.085, 8, 6);
    g.scale(0.9, 0.7, 1.3);
    return g;
  });
  const legs = [];
  for (const sgn of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(sgn * 0.12, 0.2, -0.05);
    const leg = new THREE.Mesh(legGeo, suitMat);
    const foot = new THREE.Mesh(footGeo, skinMat);
    foot.position.set(0, -0.52, -0.03);
    hip.add(leg, foot);
    hip.rotation.x = -1.85; // legs point forward (-z), raised a touch
    hip.rotation.z = sgn * 0.12;
    body.add(hip);
    legs.push(hip);
  }

  // --- accessories (primitives only) ---
  if (accessory === 'goggles') {
    const lensGeo = G('lens', () => new THREE.SphereGeometry(0.055, 8, 6));
    const lensMat = M(0x9fe8ff, { key: 'lens' });
    for (const sgn of [-1, 1]) {
      const lens = new THREE.Mesh(lensGeo, lensMat);
      lens.position.set(sgn * 0.075, 0.88, 0.11);
      body.add(lens);
    }
    const strap = new THREE.Mesh(G('strap', () => new THREE.TorusGeometry(0.185, 0.022, 6, 14)), accentMat);
    strap.position.copy(head.position);
    strap.position.y += 0.045;
    strap.rotation.x = Math.PI / 2 - 0.25;
    body.add(strap);
  } else if (accessory === 'cap') {
    const cap = new THREE.Mesh(
      G('cap', () => new THREE.SphereGeometry(0.2, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2)),
      accentMat
    );
    cap.position.copy(head.position);
    cap.position.y += 0.025;
    body.add(cap);
  } else if (accessory === 'ring') {
    const ring = new THREE.Mesh(G('ring', () => new THREE.TorusGeometry(0.34, 0.105, 8, 18)), accentMat);
    ring.position.set(0, 0.3, 0.02);
    ring.rotation.x = Math.PI / 2;
    body.add(ring);
  } else if (accessory === 'headband') {
    const hb = new THREE.Mesh(G('strap', () => new THREE.TorusGeometry(0.185, 0.022, 6, 14)), accentMat);
    hb.position.copy(head.position);
    hb.position.y += 0.06;
    hb.rotation.x = Math.PI / 2 - 0.1;
    body.add(hb);
  }

  // blob shadow — fake contact shadow, cheap and readable on mobile
  const blobGeo = G('blob', () => new THREE.CircleGeometry(0.42, 12));
  const blobMat = matCache.get('blob') || (() => {
    const m = new THREE.MeshBasicMaterial({ color: 0x06283c, transparent: true, opacity: 0.28, depthWrite: false });
    matCache.set('blob', m);
    return m;
  })();
  body.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });

  const blob = new THREE.Mesh(blobGeo, blobMat);
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.02;
  root.add(blob);

  return {
    root,
    body,
    arms,
    legs,
    head,
    blob,
    animPhase: Math.random() * Math.PI * 2,
  };
}

// pose: 'slide' | 'air' | 'fall' | 'win'
export function animateCharacter(ch, dt, time, { pose = 'slide', speed01 = 0.5, steer = 0 } = {}) {
  const t = time * 8 + ch.animPhase;
  const lerp = 1 - Math.exp(-dt * 10);
  let bodyY = 0;
  let leanZ = -steer * 0.45;
  let leanX = 0.12 * speed01;
  let armZ = [0.9, 0.9];
  let armX = [0.5, 0.5];
  let legX = -1.85;

  if (pose === 'slide') {
    bodyY = Math.sin(t) * 0.025 * (0.4 + speed01);
    armX = [0.5 + Math.sin(t) * 0.12, 0.5 - Math.sin(t) * 0.12];
  } else if (pose === 'air') {
    armZ = [2.6, 2.6]; // arms up!
    armX = [0.1, 0.1];
    legX = -1.5;
    leanX = -0.15;
    bodyY = 0.05;
  } else if (pose === 'fall') {
    armZ = [2.4 + Math.sin(t * 2) * 0.5, 2.4 - Math.sin(t * 2) * 0.5];
    armX = [Math.sin(t * 2.3) * 0.6, -Math.sin(t * 2.3) * 0.6];
    legX = -1.2 + Math.sin(t * 1.7) * 0.3;
    leanZ = Math.sin(t) * 0.4;
  } else if (pose === 'win') {
    armZ = [2.7, 2.7];
    armX = [0, 0];
    bodyY = Math.abs(Math.sin(t * 0.7)) * 0.08;
  }

  ch.body.position.y += (bodyY - ch.body.position.y) * lerp;
  ch.body.rotation.z += (leanZ - ch.body.rotation.z) * lerp;
  ch.body.rotation.x += (leanX - ch.body.rotation.x) * lerp;
  for (let i = 0; i < 2; i++) {
    const sgn = i === 0 ? -1 : 1;
    ch.arms[i].rotation.z += (sgn * armZ[i] - ch.arms[i].rotation.z) * lerp;
    ch.arms[i].rotation.x += (armX[i] - ch.arms[i].rotation.x) * lerp;
    ch.legs[i].rotation.x += (legX - ch.legs[i].rotation.x) * lerp;
  }
}
