// Lumen Reef — every tuning number, colour and data table in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to
// the window, so no rule below depends on the screen size.
export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Waves: 5 missions. Wave 5 is the boss. Composition is data, not code. */
export const WAVES = [
  { skitter: 6, lance: 0, bulwark: 0, boss: false },
  { skitter: 8, lance: 2, bulwark: 0, boss: false },
  { skitter: 10, lance: 3, bulwark: 2, boss: false },
  { skitter: 12, lance: 4, bulwark: 3, boss: false },
  { skitter: 0, lance: 0, bulwark: 0, boss: true },
];
export const TOTAL_WAVES = WAVES.length;

export const PLAYER = {
  radius: 14,
  speed: 330,
  fireRate: 7, // shots per second, basic weapon
  bulletSpeed: 660,
  bulletDamage: 10,
  energyMax: 100,
  energyPerShot: 3,
  energyPerShard: 12,
  bombsStart: 2,
  bombsMax: 3,
  invulnerable: 2.0,
  respawnDelay: 1.2,
};

/** Enemy breeds: one class, data rows — each forces a different answer. */
export const BREEDS = {
  skitter: {
    id: 'skitter', name: 'SKITTER', hp: 10, speed: 185, radius: 13,
    damage: 1, score: 100, shards: 1, color: '#ff5d8f', dark: '#8f1d47',
    behavior: 'zigzag-chase', label: 'fast · fragile',
  },
  lance: {
    id: 'lance', name: 'LANCE', hp: 20, speed: 95, radius: 15,
    damage: 1, score: 150, shards: 1, color: '#ffb020', dark: '#8a5a00',
    behavior: 'keep-distance', label: 'shoots orbs · keep moving',
  },
  bulwark: {
    id: 'bulwark', name: 'BULWARK', hp: 70, speed: 52, radius: 26,
    damage: 1, score: 250, shards: 3, color: '#9d7bff', dark: '#4a2fb0',
    behavior: 'slow-push', label: 'armored · bomb it',
  },
  reefheart: {
    id: 'reefheart', name: 'REEFHEART', hp: 320, speed: 42, radius: 52,
    damage: 1, score: 2000, shards: 8, color: '#ff3b30', dark: '#7a0d08',
    behavior: 'boss', label: 'THE REEFHEART — break it',
  },
};

export const LANCE = { keepDistance: 260, approachDistance: 330, fireInterval: 2.2, windup: 0.5, orbSpeed: 185, orbRadius: 7 };
export const BOSS = { burstInterval: 4.0, burstCount: 10, orbSpeed: 150, spawnAtHalf: true, trickleInterval: 12 };

export const WEAPONS = {
  basic: { name: 'PULSE', rate: 7, shots: 1, spread: 0, energy: 3, color: '#7fe7ff' },
  twin: { name: 'TWIN', rate: 8, shots: 2, spread: 0, energy: 3, color: '#8dff9e' },
  spread: { name: 'SPREAD', rate: 6.5, shots: 3, spread: 0.21, energy: 3, color: '#ffd166' },
  rapid: { name: 'RAPID', rate: 12, shots: 1, spread: 0, energy: 2, color: '#ff9de2' },
};
export const WEAPON_ORDER = ['basic', 'twin', 'spread', 'rapid'];

export const SCORE = {
  comboWindow: 2.5, // seconds between kills to keep the combo alive
  comboStep: 0.1, // +10% per combo step
  comboCap: 3.0,
  riskDistance: 170, // kills closer than this pay the risk bonus
  riskBonus: 0.5, // +50% score
  shardPoints: 10,
  waveClearBonus: 500, // x wave number
};

export const LIVES = 3;
export const SPAWN = { interval: 0.7, telegraph: 0.6, margin: 40 };
export const BOMB = { damage: 45, radius: 420, clearOrbs: true };
export const PICKUP = { shardRadius: 9, crateRadius: 14, magnet: 130, life: 14 };

/** Object-pool sizes, allocated once at boot (no `new` in the hot loop). */
export const POOLS = { enemies: 48, bullets: 96, orbs: 96, pickups: 64, particles: 320, floaters: 48 };

export const PALETTE = {
  backdropTop: '#04101f',
  backdropBottom: '#0a2438',
  reefFar: '#0d2f45',
  reefNear: '#123f57',
  coral: '#1d6a6a',
  player: '#7fe7ff',
  playerCore: '#eafcff',
  bullet: '#bff3ff',
  orb: '#ffb020',
  shard: '#ffe066',
  panel: 'rgba(4, 18, 32, 0.72)',
  text: '#eaf6ff',
  muted: '#8fb4c7',
  danger: '#ff5d5d',
  gold: '#ffd166',
};

export const FONT = '"Segoe UI", system-ui, -apple-system, sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'lumen-reef.best';
