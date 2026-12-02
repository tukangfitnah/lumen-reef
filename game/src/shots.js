// The screenshot scenes behind ?shot=title|action|loadout|over. Each one plays
// the real rules forward from a fresh world for a fixed number of steps,
// steered by a simple autopilot (keep clear of enemies and orbs, chase shards,
// aim at the nearest enemy), so the frame is what a short game really looks
// like and the same seed always gives the same frame.
import { FIELD, STEP } from './config.js';
import { EVENT_OVER, KIND_BOMB, KIND_CRATE, KIND_SHARD } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const TITLE_SECONDS = 6;
const ACTION_SECONDS = 12;
const LOADOUT_SECONDS = 4;
const END_LIMIT_SECONDS = 300;
const SAMPLE = 1 / 30;

/** Nearest active enemy, or null. */
function nearestEnemy(state) {
  const p = state.player;
  let best = null;
  let bestD = Infinity;
  for (const e of state.enemies) {
    if (!e.active || e.state !== 'active') continue;
    const dx = e.x - p.x;
    const dy = e.y - p.y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = e; }
  }
  return best;
}

/** Nearest active pickup, or null. */
function nearestPickup(state) {
  const p = state.player;
  let best = null;
  let bestD = Infinity;
  for (const pk of state.pickups) {
    if (!pk.active) continue;
    const dx = pk.x - p.x;
    const dy = pk.y - p.y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = pk; }
  }
  return best;
}

/**
 * The autopilot's move: flee the nearest threat inside the danger radius,
 * else chase the nearest shard, else close to 300 px of the nearest enemy.
 * `skill` 1 plays well; 0 wanders into trouble (the game-over scene).
 */
function autopilotMove(state, skill) {
  const p = state.player;
  let tx = p.x;
  let ty = p.y;
  let danger = null;
  let dangerD = Infinity;
  for (const e of state.enemies) {
    if (!e.active || e.state !== 'active') continue;
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    if (d < dangerD) { dangerD = d; danger = e; }
  }
  for (const o of state.orbs) {
    if (!o.active) continue;
    const d = Math.hypot(o.x - p.x, o.y - p.y);
    if (d < dangerD) { dangerD = d; danger = o; }
  }
  const fleeRange = skill > 0.5 ? 150 : 0; // the careless pilot never flees
  if (danger && dangerD < fleeRange) {
    const d = dangerD || 1;
    tx = p.x + ((p.x - danger.x) / d) * 200;
    ty = p.y + ((p.y - danger.y) / d) * 200;
  } else {
    const shard = nearestPickup(state);
    if (shard && state.energy < 70) {
      tx = shard.x;
      ty = shard.y;
    } else {
      const enemy = nearestEnemy(state);
      if (enemy) {
        const d = Math.hypot(enemy.x - p.x, enemy.y - p.y);
        if (d > 320) { tx = enemy.x; ty = enemy.y; }
        else { tx = p.x + (p.x - enemy.x) * 0.2; ty = p.y + (p.y - enemy.y) * 0.2; }
      } else {
        tx = FIELD.width / 2;
        ty = FIELD.height / 2;
      }
    }
  }
  const dx = tx - p.x;
  const dy = ty - p.y;
  const len = Math.hypot(dx, dy) || 1;
  const dead = 12;
  return {
    move: { x: Math.abs(dx) > dead ? dx / len : 0, y: Math.abs(dy) > dead ? dy / len : 0 },
    aim: aimAt(state),
    firing: skill > 0.5,
  };
}

/** Aim at the nearest enemy; when none is near, aim at the field centre. */
function aimAt(state) {
  const p = state.player;
  const enemy = nearestEnemy(state);
  if (enemy) return { x: enemy.x, y: enemy.y };
  return { x: FIELD.width / 2, y: FIELD.height / 2 };
}

/** Step the world with the autopilot driving; returns the events of the last step. */
function drive(world, seconds, skill) {
  let events = 0;
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    const control = { ...autopilotMove(world.state, skill), harmless: false };
    events = world.step(STEP, control);
    if (events & EVENT_OVER) break;
  }
  return events;
}

/**
 * Set `world` to the named scene (title, action, loadout or over; any other
 * name is title) and return the screen to draw over it and the best score.
 */
export function stageShot(name, world) {
  world.reset();
  const state = world.state;

  if (name === 'action') {
    // Wave 3, mid-fight, a decent loadout: the busy action frame.
    state.score = 2400;
    state.weapon = 'twin';
    state.bombs = 2;
    state.energy = 82;
    world.jumpToWave(2);
    drive(world, ACTION_SECONDS, 1);
    // Fresh arrivals at the capture moment: a busy reef, labels and HP bars up.
    // If the wave just cleared, hold the fight open so the frame is combat, not a banner.
    world.placeEnemy('skitter', 210, 180);
    world.placeEnemy('skitter', 1070, 560);
    world.placeEnemy('lance', 990, 150);
    state.waveState = 'fight';
    state.bannerTimer = 0;
    drive(world, 0.5, 1);
    return { screen: state.lives === 0 ? SCREEN_OVER : SCREEN_PLAY, best: state.score };
  }

  if (name === 'loadout') {
    // Wave 4, fully kitted: spread weapon, full energy, max bombs, crates
    // and shards on the field. Score/weapon/bombs/energy are staged so the
    // "full loadout" composition reads, but combo and kills are NOT preset
    // and no log lines are fabricated: both form from the real 4 s of play
    // below, so every number and log line on the frame actually happened.
    state.score = 4850;
    state.weapon = 'spread';
    state.bombs = 3;
    state.energy = 100;
    world.jumpToWave(3);
    world.placeEnemy('bulwark', 880, 240);
    world.placeEnemy('bulwark', 1020, 470);
    world.placeEnemy('lance', 420, 200);
    world.placeEnemy('lance', 1080, 300);
    world.placeEnemy('skitter', 700, 480);
    world.placeEnemy('skitter', 560, 160);
    world.placePickup(KIND_CRATE, 640, 300, 'rapid');
    world.placePickup(KIND_SHARD, 590, 340);
    world.placePickup(KIND_SHARD, 700, 260);
    world.placePickup(KIND_BOMB, 760, 420);
    drive(world, LOADOUT_SECONDS, 1);
    return { screen: SCREEN_PLAY, best: state.score };
  }

  if (name === 'over') {
    // A careless pilot: never flees, wanders into contact, fires blindly half
    // the time and drains its energy — it dies for real.
    const limit = Math.floor(END_LIMIT_SECONDS / STEP);
    for (let i = 0; i < limit; i += 1) {
      const control = { ...autopilotMove(state, 0), harmless: false };
      if (i % 120 < 60) control.firing = true;
      const events = world.step(STEP, control);
      if (events & EVENT_OVER) break;
    }
    return { screen: SCREEN_OVER, best: state.score };
  }

  // Title: an ambient reef — enemies drift, nothing attacks, nothing scores.
  // Park the (undrawn) ship in a corner so the drift stays off the title text.
  state.player.x = 1150;
  state.player.y = 650;
  // Every breed chases the parked ship, so spawns must start FAR from it
  // and from each other: in 6 s a skitter covers ~1100 px and a bulwark
  // ~300 px, and anything that reaches the ship piles up on it — the old
  // layout (skitter 980,300 + bulwark 1080,540) ended with both skitters
  // and the bulwark stacked in the bottom-right corner, the bulwark sprite
  // covering the SKITTER label. These spawns stay spread after the drift.
  world.placeEnemy('skitter', 40, 40);
  world.placeEnemy('skitter', 60, 680);
  world.placeEnemy('lance', 760, 520);
  world.placeEnemy('bulwark', 60, 120);
  world.placePickup(KIND_SHARD, 520, 480);
  world.placePickup(KIND_SHARD, 880, 200);
  // No wave spawns on the title: the staged reef stays exactly this composition.
  state.spawnQueue.length = 0;
  const steps = Math.floor(TITLE_SECONDS / STEP);
  for (let i = 0; i < steps; i += 1) {
    world.step(STEP, { move: { x: 0, y: 0 }, aim: { x: 640, y: 200 }, firing: false, harmless: true });
  }
  return { screen: SCREEN_TITLE, best: 0 };
}
