// Headless race simulation: validates track math, NPC survival rates,
// race duration, shortcut viability and a scripted "player" run.
// Usage: npm run sim
import { buildWorld, createRacers, gridStart, stepRace, updatePlacements } from '../src/game/racecore.js';
import { STATE } from '../src/game/racer.js';
import { aimAtTrackPoint } from '../src/game/ai.js';

function runRace(seed, { practice = false, playerBot = true } = {}) {
  const ctx = buildWorld();
  ctx.practice = practice;
  const { racers, player } = createRacers(ctx, { seed });
  gridStart(racers);
  const dt = 1 / 60;
  let time = 0;
  const events = [];
  // scripted player: steer gently toward center, jump at the decision point
  let jumped = false;
  for (let step = 0; step < 60 * 180; step++) {
    time += dt;
    let input = { steer: 0, jump: false };
    if (playerBot && player.state === STATE.SLIDING) {
      let targetU = -player.u * 0.5;
      // line up on the left edge approaching the shortcut jump
      if (!jumped && !player.onShortcut && player.s > ctx.decisionS - 20 && player.s < ctx.decisionS + 6) {
        targetU = Math.max(-1, (-2.2 - player.u) * 0.8);
      }
      input.steer = Math.max(-1, Math.min(1, targetU - player.uVel * 0.1));
      if (!jumped && !player.onShortcut && player.s >= ctx.decisionS && player.s < ctx.decisionS + 6) {
        input.jump = true;
        jumped = true;
      }
    } else if (playerBot && player.state === STATE.AIRBORNE && jumped && !player.usedShortcut) {
      // steer toward the shortcut entry after the decision jump
      input.steer = aimAtTrackPoint(player, ctx.shortcut, 13, -1.0);
    }
    stepRace(ctx, racers, dt, time, input, events);
    // NaN guard
    for (const r of racers) {
      if (!Number.isFinite(r.worldPos.x) || !Number.isFinite(r.speed)) {
        throw new Error(`NaN detected for ${r.name} at t=${time.toFixed(2)} state=${r.state}`);
      }
    }
    if (racers.every((r) => r.state === STATE.FINISHED || r.state === STATE.OUT)) break;
  }
  return { ctx, racers, player, time, events };
}

console.log('=== world sanity ===');
{
  const ctx = buildWorld();
  console.log(`main length: ${ctx.main.length.toFixed(1)}m, shortcut: ${ctx.shortcut.length.toFixed(1)}m`);
  console.log(`finishS: ${ctx.finishS.toFixed(1)}, decisionS: ${ctx.decisionS.toFixed(1)}, exitS: ${ctx.exitS.toFixed(1)}`);
  console.log(`gap: ${ctx.gap1Start.toFixed(1)} -> ${ctx.gap1End.toFixed(1)} (${(ctx.gap1End - ctx.gap1Start).toFixed(1)}m)`);
  console.log(`ramps at s = ${ctx.ramps.map((r) => r.s.toFixed(1)).join(', ')}`);
  console.log(`checkpoints: ${ctx.checkpoints.map((c) => c.toFixed(0)).join(', ')}`);
  const mainSaved = ctx.exitS - ctx.entryS - ctx.shortcut.length;
  console.log(`shortcut saves ~${mainSaved.toFixed(1)}m of main line`);
  if (ctx.exitS <= ctx.entryS) throw new Error('shortcut exit before entry!');
  if (ctx.gap1End <= ctx.gap1Start) throw new Error('bad gap');
}

console.log('\n=== 5 seeded races ===');
let totFinished = 0;
let totShortcut = 0;
let playerFinishes = 0;
for (let i = 0; i < 5; i++) {
  const seed = 1000 + i * 777;
  const { racers, player, time } = runRace(seed);
  const finished = racers.filter((r) => r.finishTime !== null);
  const out = racers.filter((r) => r.state === STATE.OUT);
  const sc = racers.filter((r) => r.usedShortcut);
  totFinished += finished.length;
  totShortcut += sc.length;
  if (player.finishTime !== null) playerFinishes++;
  const order = updatePlacements(racers);
  const times = finished.map((r) => r.finishTime).sort((a, b) => a - b);
  console.log(
    `seed ${seed}: ${finished.length}/13 finished, ${out.length} fell, ${sc.length} took shortcut, ` +
      `winner ${times[0]?.toFixed(1)}s, last ${times[times.length - 1]?.toFixed(1)}s, ` +
      `player: place ${player.finishTime !== null ? order.indexOf(player) + 1 : 'DNF/' + player.state}` +
      `${player.finishTime !== null ? ' t=' + player.finishTime.toFixed(1) + 's' : ''}` +
      `${player.usedShortcut ? ' (shortcut)' : ''}`
  );
}
console.log(`\nacross runs: avg finishers ${(totFinished / 5).toFixed(1)}/13, shortcut takers ${(totShortcut / 5).toFixed(1)}, player finished ${playerFinishes}/5`);

console.log('\n=== practice mode (respawns) ===');
{
  const { racers, player, time } = runRace(55555, { practice: true });
  const finished = racers.filter((r) => r.finishTime !== null).length;
  console.log(`practice: ${finished}/13 finished (should be ~13), player ${player.state}, t=${time.toFixed(1)}s`);
}

if (totFinished / 5 < 8) {
  console.error('FAIL: too many NPCs falling');
  process.exit(1);
}
if (playerFinishes < 4) {
  console.error('FAIL: scripted player keeps failing the shortcut');
  process.exit(1);
}
console.log('\nSIM OK');
