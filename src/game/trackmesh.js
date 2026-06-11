// Builds the visible slide ribbon (with lips/walls), water texture,
// supports and decorations. Geometry matches Track's analytic surface.
import * as THREE from 'three';

// Cross-section profile in (u, extra-height) pairs, relative to the
// analytic surface. lip rises beyond halfWidth for the classic flume look.
function profilePoints(hw, depth, lip = 0.85, lipH = 0.7) {
  const pts = [];
  const inner = 8; // segments across the gutter
  pts.push({ u: -hw - lip, h: depth + lipH + 0.12, rim: 1 });
  pts.push({ u: -hw - lip * 0.45, h: depth + lipH, rim: 1 });
  for (let i = 0; i <= inner; i++) {
    const u = -hw + (i / inner) * 2 * hw;
    pts.push({ u, h: 0, rim: Math.abs(u) > hw * 0.82 ? 0.4 : 0 });
  }
  pts.push({ u: hw + lip * 0.45, h: depth + lipH, rim: 1 });
  pts.push({ u: hw + lip, h: depth + lipH + 0.12, rim: 1 });
  return pts;
}

function makeWaterTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#35b6e8';
  g.fillRect(0, 0, 64, 256);
  for (let i = 0; i < 90; i++) {
    const x = Math.random() * 64;
    const y = Math.random() * 256;
    const len = 12 + Math.random() * 36;
    const w = 1 + Math.random() * 2.4;
    const a = 0.05 + Math.random() * 0.16;
    g.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`;
    g.beginPath();
    g.ellipse(x, y, w, len, 0, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let waterTex = null;
export function getWaterTexture() {
  if (!waterTex) waterTex = makeWaterTexture();
  return waterTex;
}

export function buildTrackMesh(track, { rimColor = 0xfff3f8, surfColor = 0x49c5f2 } = {}) {
  const prof = profilePoints(track.halfWidth, track.gutterDepth);
  const cols = prof.length;
  const rows = track.count;
  const positions = new Float32Array(rows * cols * 3);
  const colors = new Float32Array(rows * cols * 3);
  const uvs = new Float32Array(rows * cols * 2);
  const rim = new THREE.Color(rimColor);
  const surf = new THREE.Color(surfColor);
  const tmpC = new THREE.Color();
  const p = new THREE.Vector3();

  for (let i = 0; i < rows; i++) {
    const pos = track.pos[i];
    const right = track.right[i];
    const up = track.up[i];
    for (let j = 0; j < cols; j++) {
      const pp = prof[j];
      p.copy(pos)
        .addScaledVector(right, pp.u)
        .addScaledVector(up, track.surfaceOffset(THREE.MathUtils.clamp(pp.u, -track.halfWidth, track.halfWidth)) + pp.h);
      const k = (i * cols + j) * 3;
      positions[k] = p.x;
      positions[k + 1] = p.y;
      positions[k + 2] = p.z;
      tmpC.copy(surf).lerp(rim, pp.rim);
      colors[k] = tmpC.r;
      colors[k + 1] = tmpC.g;
      colors[k + 2] = tmpC.b;
      uvs[(i * cols + j) * 2] = pp.u / track.width + 0.5;
      uvs[(i * cols + j) * 2 + 1] = (i * track.step) / 14;
    }
  }

  const indices = [];
  for (let i = 0; i < rows - 1; i++) {
    const s = i * track.step;
    if (!track.hasSurface(s + track.step * 0.5)) continue; // skip gap faces
    for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new THREE.MeshPhongMaterial({
    vertexColors: true,
    map: getWaterTexture(),
    shininess: 80,
    specular: 0x99ddff,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  return mesh;
}

export function buildSupports(track, poolY) {
  const spacing = 24; // meters between pillars
  const n = Math.floor(track.length / spacing);
  const geo = new THREE.CylinderGeometry(0.55, 0.7, 1, 8);
  geo.translate(0, 0.5, 0); // pivot at bottom so scaling stretches upward
  const mat = new THREE.MeshLambertMaterial({ color: 0xf2f7fa });
  const inst = new THREE.InstancedMesh(geo, mat, n);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  const tp = new THREE.Vector3();
  let count = 0;
  for (let i = 1; i <= n; i++) {
    const s = i * spacing;
    if (!track.hasSurface(s)) continue;
    const idx = Math.min(track.count - 1, Math.round(s / track.step));
    tp.copy(track.pos[idx]);
    tp.y -= 0.6;
    const h = tp.y - poolY;
    if (h < 2) continue;
    sc.set(1, h, 1);
    m.compose(new THREE.Vector3(tp.x, poolY, tp.z), q, sc);
    inst.setMatrixAt(count++, m);
  }
  inst.count = count;
  inst.instanceMatrix.needsUpdate = true;
  return inst;
}

export function buildRampMarker(track, s, color = 0xffd23e) {
  // a kicker wedge spanning the gutter
  const f = { pos: new THREE.Vector3(), tan: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3(), bank: 0, signedK: 0 };
  track.frame(s, f);
  const geo = new THREE.BoxGeometry(track.width * 0.9, 0.28, 3.4);
  const mat = new THREE.MeshLambertMaterial({ color });
  const mesh = new THREE.Mesh(geo, mat);
  const p = new THREE.Vector3();
  track.surfacePoint(s, 0, p, f);
  mesh.position.copy(p).addScaledVector(f.up, 0.05);
  const m = new THREE.Matrix4().makeBasis(f.right, f.up, f.tan.clone().negate());
  mesh.quaternion.setFromRotationMatrix(m);
  mesh.rotateX(-0.12); // tilt nose up
  return mesh;
}

export function buildArch(track, s, { text = 'FINISH', color = 0xff4d6d } = {}) {
  const group = new THREE.Group();
  const f = { pos: new THREE.Vector3(), tan: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3(), bank: 0, signedK: 0 };
  track.frame(s, f);
  const pillarGeo = new THREE.CylinderGeometry(0.32, 0.32, 7.4, 8);
  const mat = new THREE.MeshLambertMaterial({ color });
  for (const side of [-1, 1]) {
    const p = new THREE.Mesh(pillarGeo, mat);
    p.position.copy(f.pos).addScaledVector(f.right, side * (track.halfWidth + 1.4));
    p.position.y += 2.4;
    group.add(p);
  }
  // banner with canvas text
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 96;
  const g = c.getContext('2d');
  const squares = 8;
  for (let i = 0; i < squares * 2; i++) {
    g.fillStyle = i % 2 ? '#222' : '#fff';
    g.fillRect((i % squares) * (512 / squares), i < squares ? 0 : 48, 512 / squares, 48);
  }
  g.fillStyle = 'rgba(255,77,109,0.92)';
  g.fillRect(36, 14, 440, 68);
  g.fillStyle = '#fff';
  g.font = 'bold 56px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 256, 48);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const banner = new THREE.Mesh(
    new THREE.PlaneGeometry(track.width + 3.2, 1.7),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })
  );
  banner.position.copy(f.pos).addScaledVector(f.up, 5.4);
  const m = new THREE.Matrix4().makeBasis(f.right, f.up, f.tan.clone().negate());
  banner.quaternion.setFromRotationMatrix(m);
  group.add(banner);
  return group;
}

export function buildShortcutSign(track, s) {
  const f = { pos: new THREE.Vector3(), tan: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3(), bank: 0, signedK: 0 };
  track.frame(s, f);
  const group = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ color: 0xffd23e, emissive: 0x664400 });
  const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.85, 2.4, 4), mat);
  arrow.position.copy(f.pos).addScaledVector(f.up, 4.2).addScaledVector(f.right, -1.2);
  const m = new THREE.Matrix4().makeBasis(f.right, f.up, f.tan.clone().negate());
  const q = new THREE.Quaternion().setFromRotationMatrix(m);
  const qz = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
  arrow.quaternion.copy(q).multiply(qz); // cone apex points track-left
  group.add(arrow);
  group.userData.bobBase = arrow.position.y;
  group.userData.arrow = arrow;
  return group;
}
