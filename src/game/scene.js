// Renderer + world dressing: lights, gradient sky, pool, supports, decor.
import * as THREE from 'three';
import { POOL_Y } from './racecore.js';
import {
  buildTrackMesh,
  buildSupports,
  buildRampMarker,
  buildArch,
  buildShortcutSign,
  getWaterTexture,
} from './trackmesh.js';

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = false;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  return renderer;
}

function makeSky() {
  const geo = new THREE.SphereGeometry(900, 16, 12);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      top: { value: new THREE.Color(0x2f9fe8) },
      bottom: { value: new THREE.Color(0xcdeeff) },
    },
    vertexShader: `
      varying vec3 vPos;
      void main() {
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 top; uniform vec3 bottom; varying vec3 vPos;
      void main() {
        float h = clamp(vPos.y / 500.0 + 0.25, 0.0, 1.0);
        gl_FragColor = vec4(mix(bottom, top, h), 1.0);
      }
    `,
  });
  return new THREE.Mesh(geo, mat);
}

export function buildScene(ctx) {
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xbfe6f7, 120, 520);

  scene.add(makeSky());

  const hemi = new THREE.HemisphereLight(0xcfeeff, 0x4a90b8, 0.95);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff3da, 1.5);
  sun.position.set(60, 120, 40);
  sun.castShadow = false;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 300;
  const sc = 26;
  sun.shadow.camera.left = -sc;
  sun.shadow.camera.right = sc;
  sun.shadow.camera.top = sc;
  sun.shadow.camera.bottom = -sc;
  sun.shadow.bias = -0.002;
  scene.add(sun);
  scene.add(sun.target);

  // big pool below everything
  const pool = new THREE.Mesh(
    new THREE.CircleGeometry(600, 40),
    new THREE.MeshLambertMaterial({ color: 0x1d8ecf, map: getWaterTexture() })
  );
  pool.material.map = pool.material.map.clone();
  pool.material.map.repeat.set(60, 60);
  pool.material.map.needsUpdate = true;
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = POOL_Y;
  scene.add(pool);

  // tracks
  const mainMesh = buildTrackMesh(ctx.main, { surfColor: 0x49c5f2, rimColor: 0xfef7ff });
  const shortMesh = buildTrackMesh(ctx.shortcut, { surfColor: 0x57d6a8, rimColor: 0xfff8e8 });
  scene.add(mainMesh, shortMesh);
  scene.add(buildSupports(ctx.main, POOL_Y));
  scene.add(buildSupports(ctx.shortcut, POOL_Y));

  // markers
  for (const r of ctx.ramps) scene.add(buildRampMarker(ctx.main, r.s));
  scene.add(buildRampMarker(ctx.main, ctx.decisionS, 0x7bdf6e));
  const sign = buildShortcutSign(ctx.main, ctx.decisionS - 8);
  scene.add(sign);
  scene.add(buildArch(ctx.main, ctx.finishS, { text: 'FINISH', color: 0xff4d6d }));
  scene.add(buildArch(ctx.main, 8, { text: 'AQUA PARK', color: 0x3ec6ff }));

  // floating decor rings in the pool
  const ringGeo = new THREE.TorusGeometry(2.4, 0.8, 8, 18);
  const ringMats = [0xff5d5d, 0xffd23e, 0x7bdf6e, 0xb886ff].map(
    (c) => new THREE.MeshLambertMaterial({ color: c })
  );
  for (let i = 0; i < 10; i++) {
    const ring = new THREE.Mesh(ringGeo, ringMats[i % ringMats.length]);
    const a = (i / 10) * Math.PI * 2;
    const rr = 60 + (i % 4) * 35;
    ring.position.set(Math.cos(a) * rr, POOL_Y + 0.5, Math.sin(a) * rr - 40);
    ring.rotation.x = -Math.PI / 2;
    scene.add(ring);
  }

  return { scene, sun, sign, waterTexture: getWaterTexture() };
}
