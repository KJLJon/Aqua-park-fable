import * as THREE from 'three';
import './styles.css';
import { store, save, unlock, IS_TOUCH } from './core/storage.js';
import { Input, lockPageGestures } from './core/input.js';
import { sfx, resumeAudio } from './core/audio.js';
import { createRenderer, buildScene } from './game/scene.js';
import { RaceManager } from './game/race.js';
import { ChaseCamera } from './game/camera.js';
import { ParticleSystem, Trail } from './game/vfx.js';
import { STATE } from './game/racer.js';
import { PALETTES, ACCESSORIES } from './game/trackdata.js';
import { HUD } from './ui/hud.js';
import { Screens } from './ui/screens.js';

const canvas = document.getElementById('game-canvas');
const uiRoot = document.getElementById('ui-root');

lockPageGestures();

// ---------- renderer & quality ----------
const renderer = createRenderer(canvas);
let dprCap = 1.5;
let adaptiveDpr = 1.5;
let composer = null;

function applyQuality() {
  const q = store.settings.quality;
  dprCap = q === 'low' ? 1.0 : q === 'high' ? 2.0 : 1.5;
  adaptiveDpr = Math.min(adaptiveDpr, dprCap);
  if (q !== 'auto') adaptiveDpr = dprCap;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, adaptiveDpr));
  const shadows = store.settings.shadows && q !== 'low';
  if (renderer.shadowMap.enabled !== shadows) {
    renderer.shadowMap.enabled = shadows;
    world.scene.traverse((o) => {
      if (o.material) o.material.needsUpdate = true;
    });
  }
  world.sun.castShadow = shadows;
  setupPost();
  resize();
}

async function setupPost() {
  if (!store.settings.post) {
    composer = null;
    return;
  }
  if (composer) return;
  const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }] = await Promise.all([
    import('three/addons/postprocessing/EffectComposer.js'),
    import('three/addons/postprocessing/RenderPass.js'),
    import('three/addons/postprocessing/UnrealBloomPass.js'),
  ]);
  const c = new EffectComposer(renderer);
  c.addPass(new RenderPass(world.scene, chaseCam.camera));
  c.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.32, 0.6, 0.85));
  composer = c;
  resize();
}

// ---------- world ----------
const race = new RaceManager(null); // scene assigned below
const world = buildScene(race.ctx);
race.scene = world.scene;
const chaseCam = new ChaseCamera();
const particles = new ParticleSystem(world.scene);
const trail = new Trail(world.scene);

race.setupRacers();
race.setPlayerCosmetics(store.palette, ACCESSORIES[store.accessory].id);

// ---------- input ----------
const input = new Input(uiRoot);
const playerInput = { steer: 0, jump: false };

// ---------- UI ----------
const hud = new HUD(uiRoot, () => pauseGame());
let mode = 'menu'; // menu | race | paused | results
let resultsShown = false;
let shortcutFlashed = false;
let unlockedThisRace = [];

const screens = new Screens(uiRoot, {
  startRace(practice) {
    startRace(practice);
  },
  resume() {
    resumeGame();
  },
  restart() {
    startRace(race.ctx.practice);
  },
  quitToMenu() {
    toMenu();
  },
  applySettings() {
    applyQuality();
    input.applyHandedness();
    trail.visible = store.settings.trails;
  },
  cosmeticsChanged() {
    race.setPlayerCosmetics(store.palette, ACCESSORIES[store.accessory].id);
  },
});

race.onCount = (n) => {
  screens.setCount(n);
  if (n === 0) {
    setTimeout(() => {
      if (mode === 'race') screens.showOnly('none');
    }, 700);
  }
};
race.onPlayerDone = () => {
  setTimeout(() => showResults(), 1100);
};
race.onEvent = (racer, type) => {
  const isP = racer.isPlayer;
  if (type === 'splash') {
    if (store.settings.splashes) particles.emit(racer.worldPos, isP ? 40 : 18, 6, 5);
    if (isP || racer.worldPos.distanceTo(race.player.worldPos) < 60) sfx.splash();
    if (isP && race.ctx.practice) hud.flash('Respawned!');
  } else if (type === 'jump' || type === 'launch') {
    if (isP) sfx.jump();
  } else if (type === 'land') {
    if (store.settings.splashes) particles.emit(racer.worldPos, isP ? 16 : 8, 4, 3);
    if (isP) {
      sfx.land();
      if (racer.usedShortcut && !shortcutFlashed) {
        shortcutFlashed = true;
        hud.flash('SHORTCUT! ⚡');
      }
    }
  } else if (type === 'finish') {
    if (isP) sfx.finish();
  }
};

function startRace(practice) {
  resumeAudio();
  race.setupRacers();
  race.setPlayerCosmetics(store.palette, ACCESSORIES[store.accessory].id);
  race.startRace(practice);
  trail.reset();
  trail.visible = store.settings.trails;
  unlockedThisRace = [];
  resultsShown = false;
  shortcutFlashed = false;
  mode = 'race';
  chaseCam.snapNext = true;
  screens.showOnly('countdown');
  screens.setCount(3);
  hud.show(true);
  input.setVisible(IS_TOUCH);
}

function toMenu() {
  mode = 'menu';
  race.state = 'idle';
  race.setupRacers();
  race.setPlayerCosmetics(store.palette, ACCESSORIES[store.accessory].id);
  hud.show(false);
  input.setVisible(false);
  screens.showOnly('menu');
  screens._refreshMenu();
  chaseCam.snapNext = true;
}

function pauseGame() {
  if (mode !== 'race') return;
  mode = 'paused';
  screens.showOnly('pause');
}

function resumeGame() {
  if (mode !== 'paused') return;
  mode = 'race';
  screens.showOnly(race.state === 'countdown' ? 'countdown' : 'none');
}

function showResults() {
  if (resultsShown) return;
  resultsShown = true;
  mode = 'results';
  const p = race.player;
  const practice = race.ctx.practice;
  let newBest = false;
  if (!practice && p.finishTime !== null) {
    store.racesFinished += 1;
    if (store.bestTime === null || p.finishTime < store.bestTime) {
      store.bestTime = p.finishTime;
      newBest = true;
    }
    if (store.bestPlace === null || p.place < store.bestPlace) store.bestPlace = p.place;
    // unlocks
    if (unlock('palette4')) unlockedThisRace.push('Mango suit');
    if (p.place <= 6 && unlock('acc_cap')) unlockedThisRace.push('Swim Cap');
    if (p.place <= 3 && unlock('palette5')) unlockedThisRace.push('Midnight suit');
    if (p.place === 1 && unlock('acc_ring')) unlockedThisRace.push('Float Ring');
    save();
  }
  if (p.finishTime === null && !practice) sfx.fail();
  screens.showResults(race, { practice, newBest, unlocked: unlockedThisRace });
  hud.show(false);
  input.setVisible(false);
}

// ---------- resize / orientation ----------
function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, adaptiveDpr));
  chaseCam.setViewport(w, h);
  composer?.setSize(w, h);
}
window.addEventListener('resize', resize);
window.visualViewport?.addEventListener('resize', resize);
resize();

// ---------- adaptive performance (auto quality) ----------
let fpsAcc = 0;
let fpsN = 0;
let fpsT = 0;
function adaptPerf(dt) {
  if (store.settings.quality !== 'auto') return;
  fpsAcc += dt;
  fpsN++;
  fpsT += dt;
  if (fpsT < 4) return;
  const avg = fpsN / fpsAcc;
  fpsAcc = 0;
  fpsN = 0;
  fpsT = 0;
  if (avg < 42 && adaptiveDpr > 0.85) {
    adaptiveDpr = Math.max(0.85, adaptiveDpr - 0.25);
    resize();
  } else if (avg > 57 && adaptiveDpr < dprCap) {
    adaptiveDpr = Math.min(dprCap, adaptiveDpr + 0.25);
    resize();
  }
}

// ---------- main loop ----------
const clock = new THREE.Clock();
let elapsed = 0;
let resultsTick = 0;

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05);
  elapsed += dt;

  if (input.consumePause()) {
    if (mode === 'race') pauseGame();
    else if (mode === 'paused') resumeGame();
  }

  if (mode === 'race') {
    playerInput.steer = input.steer;
    if (input.consumeJump()) playerInput.jump = true;
    race.update(dt, elapsed, playerInput);
    hud.update(dt, race);

    const p = race.player;
    trail.update(
      p.worldPos,
      p.frame.right,
      0.5,
      store.settings.trails && p.state === STATE.SLIDING && p.speed > 12
    );
    if (store.settings.splashes && p.state === STATE.SLIDING && p.speed > 16 && Math.random() < dt * 18) {
      particles.emit(p.worldPos, 1, 3, 2);
    }
    chaseCam.update(p, dt);
  } else if (mode === 'paused') {
    // frozen
  } else if (mode === 'menu') {
    race.syncVisuals(dt, elapsed);
    chaseCam.orbit(race.player.worldPos, elapsed, dt);
  }

  // keep simulating in the background while results are up
  if (resultsShown && !race.allSettled()) {
    playerInput.steer = 0;
    playerInput.jump = false;
    race.update(dt, elapsed, playerInput);
    resultsTick += dt;
    if (resultsTick > 0.5) {
      resultsTick = 0;
      screens.updateResultsList(race);
    }
    chaseCam.update(race.player, dt);
  }

  particles.update(dt);

  // animated water flow
  world.waterTexture.offset.y -= dt * 0.6;

  // shadow camera follows the player
  if (world.sun.castShadow) {
    const p = race.player.worldPos;
    world.sun.position.set(p.x + 40, p.y + 80, p.z + 26);
    world.sun.target.position.copy(p);
  }

  // bob the shortcut sign
  const arrow = world.sign.userData.arrow;
  arrow.position.y = world.sign.userData.bobBase + Math.sin(elapsed * 2.4) * 0.35;

  adaptPerf(dt);

  if (composer && store.settings.post) composer.render();
  else renderer.render(world.scene, chaseCam.camera);
}

applyQuality();
input.applyHandedness();
toMenu();
frame();

// debug/testing handle
window.__game = { race, chaseCam, input, get mode() { return mode; } };

// boot splash out
const splash = document.getElementById('boot-splash');
splash.classList.add('fade');
setTimeout(() => splash.remove(), 600);

// ---------- PWA service worker (scoped to this app's subpath) ----------
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {});
  });
}
