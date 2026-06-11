// Builds tracks + race context and steps the simulation. DOM-free so the
// whole race can be simulation-tested headless (scripts/sim.mjs).
import { Track } from './track.js';
import { Racer, STATE } from './racer.js';
import { NPCController, makePersonality, seedAI } from './ai.js';
import {
  MAIN_POINTS,
  SHORTCUT_POINTS,
  TRACK_WIDTH,
  GUTTER_DEPTH,
  ANCHORS,
  NPC_NAMES,
} from './trackdata.js';

export const POOL_Y = -7;
export const NPC_COUNT = 12;

export function buildWorld() {
  const main = new Track(MAIN_POINTS, { width: TRACK_WIDTH, gutterDepth: GUTTER_DEPTH, name: 'main' });
  const shortcut = new Track(SHORTCUT_POINTS, { width: TRACK_WIDTH, gutterDepth: GUTTER_DEPTH, name: 'shortcut' });

  const gap1Start = main.sNear(...ANCHORS.gap1Start);
  const gap1End = main.sNear(...ANCHORS.gap1End);
  main.addGap(gap1Start, gap1End);

  const ctx = {
    main,
    shortcut,
    entryS: main.sNear(...ANCHORS.decision),
    exitS: main.sNear(...ANCHORS.shortcutExit),
    decisionS: main.sNear(...ANCHORS.decision),
    ramps: [
      { s: main.sNear(...ANCHORS.ramp1), boost: 5.0 },
      { s: main.sNear(...ANCHORS.ramp2), boost: 3.4 },
    ],
    finishS: main.sNear(...ANCHORS.finish),
    checkpoints: [],
    poolY: POOL_Y,
    practice: false,
    gap1Start,
    gap1End,
  };
  // checkpoints every ~9% of the race, skipping the gap
  for (let f = 0.06; f < 0.96; f += 0.09) {
    const s = f * ctx.finishS;
    if (main.hasSurface(s) && main.hasSurface(s + 6)) ctx.checkpoints.push(s);
  }
  return ctx;
}

export function createRacers(ctx, { seed = 20260611 } = {}) {
  seedAI(seed);
  const racers = [];
  const player = new Racer(ctx, { isPlayer: true, name: 'You', thrust: 1.0 });
  racers.push(player);
  for (let i = 0; i < NPC_COUNT; i++) {
    const personality = makePersonality();
    const npc = new Racer(ctx, { name: NPC_NAMES[i % NPC_NAMES.length], thrust: personality.pace });
    npc.brain = new NPCController(personality);
    racers.push(npc);
  }
  return { racers, player };
}

export function gridStart(racers) {
  // 13 racers in a 3-wide staggered grid near s=4
  for (let i = 0; i < racers.length; i++) {
    const row = Math.floor(i / 3);
    const col = i % 3;
    const u = (col - 1) * 1.9;
    racers[i].placeAt(4 + row * 2.4, u);
    racers[i].speed = 0.01;
    racers[i].rampIdx.clear();
    racers[i].finishTime = null;
    racers[i].usedShortcut = false;
    racers[i].checkpoint = { s: 4 };
    if (racers[i].brain) racers[i].brain.reset();
  }
}

// Sort by race standing; assign .place. Finished first (by time), then by
// progress (tie-break speed), fallen last.
export function updatePlacements(racers) {
  const order = racers.slice().sort((a, b) => {
    const aOut = a.state === STATE.OUT;
    const bOut = b.state === STATE.OUT;
    if (aOut !== bOut) return aOut ? 1 : -1;
    const aFin = a.finishTime !== null;
    const bFin = b.finishTime !== null;
    if (aFin && bFin) return a.finishTime - b.finishTime;
    if (aFin !== bFin) return aFin ? -1 : 1;
    if (b.progress !== a.progress) return b.progress - a.progress;
    return b.speed - a.speed;
  });
  for (let i = 0; i < order.length; i++) order[i].place = i + 1;
  return order;
}

/** One fixed physics step for every racer. playerInput: {steer, jump} */
export function stepRace(ctx, racers, dt, time, playerInput, events) {
  for (const r of racers) {
    if (r.state === STATE.FINISHED || r.state === STATE.OUT) continue;
    const input = r.brain ? r.brain.update(r, dt, time, racers) : playerInput;
    r.update(dt, input);
    if (r.state === STATE.FINISHED && r.finishTime === null) r.finishTime = time;
    for (const ev of r.events) events?.push({ racer: r, type: ev });
    r.events.length = 0;
  }
  updatePlacements(racers);
}
