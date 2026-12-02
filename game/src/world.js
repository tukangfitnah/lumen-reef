// Lumen Reef — the game's rules and state, with no drawing and no browser in
// it: the lantern-ship, three enemy breeds plus the Reefheart boss, waves,
// energy, bombs, weapon upgrades, combo scoring and the event log. step()
// advances one fixed step and returns what happened as bit flags, so the
// caller can react (sound, announcements) without the world knowing about
// screens or sound. Pools are allocated once at boot; nothing here allocates
// in the hot loop.
import {
  BOMB, BOSS, BREEDS, FIELD, LANCE, LIVES, PICKUP, PLAYER, POOLS,
  SCORE, SPAWN, TOTAL_WAVES, WAVES, WEAPONS, WEAPON_ORDER,
} from './config.js';

export const EVENT_HIT = 1;
export const EVENT_KILL = 2;
export const EVENT_OVER = 4;
export const EVENT_WAVE_CLEAR = 8;
export const EVENT_VICTORY = 16;
export const EVENT_PICKUP = 32;
export const EVENT_WEAPON = 64;
export const EVENT_BOMB = 128;
export const EVENT_SPAWN = 256;
export const EVENT_SHOT = 512;

export const KIND_SHARD = 0;
export const KIND_CRATE = 1;
export const KIND_BOMB = 2;

/** Uniform grid (cell 96) so bullets only test the enemies near them. */
function createGrid(cell) {
  const cells = new Map();
  const key = (x, y) => `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
  return {
    clear() { cells.clear(); },
    insert(e) {
      const k = key(e.x, e.y);
      let list = cells.get(k);
      if (!list) { list = []; cells.set(k, list); }
      list.push(e);
    },
    nearby(x, y, r) {
      const out = [];
      const x0 = Math.floor((x - r) / cell);
      const x1 = Math.floor((x + r) / cell);
      const y0 = Math.floor((y - r) / cell);
      const y1 = Math.floor((y + r) / cell);
      for (let cy = y0; cy <= y1; cy += 1) {
        for (let cx = x0; cx <= x1; cx += 1) {
          const list = cells.get(`${cx},${cy}`);
          if (list) for (const e of list) out.push(e);
        }
      }
      return out;
    },
  };
}

function dist(ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  return Math.sqrt(dx * dx + dy * dy);
}

export function createWorld(random) {
  const grid = createGrid(96);

  const player = {
    x: FIELD.width / 2, y: FIELD.height / 2, vx: 0, vy: 0,
    angle: -Math.PI / 2, radius: PLAYER.radius, invulnerable: 0,
    fireCooldown: 0, alive: true, respawnTimer: 0, thrust: 0,
  };

  function makePool(factory, size) {
    const items = [];
    for (let i = 0; i < size; i += 1) items.push(factory());
    return items;
  }
  const enemies = makePool(() => ({
    active: false, breed: null, x: 0, y: 0, vx: 0, vy: 0, hp: 1, maxHp: 1,
    radius: 10, state: 'spawning', spawnT: 0, angle: 0, zigPhase: 0,
    windup: 0, fireTimer: 2, lungeTimer: 0, lungeCooldown: 0, braceTimer: 0,
    burstTimer: BOSS.burstInterval, halfTriggered: false, flash: 0, knockX: 0, knockY: 0,
  }), POOLS.enemies);
  const bullets = makePool(() => ({ active: false, x: 0, y: 0, vx: 0, vy: 0, damage: 10 }), POOLS.bullets);
  const orbs = makePool(() => ({ active: false, x: 0, y: 0, vx: 0, vy: 0, radius: LANCE.orbRadius }), POOLS.orbs);
  const pickups = makePool(() => ({
    active: false, kind: KIND_SHARD, weapon: 'twin', x: 0, y: 0, vx: 0, vy: 0, life: PICKUP.life, bob: 0,
  }), POOLS.pickups);
  const particles = makePool(() => ({
    active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 3, color: '#fff',
  }), POOLS.particles);
  const floaters = makePool(() => ({
    active: false, x: 0, y: 0, life: 0, maxLife: 0.9, text: '', color: '#fff', size: 15,
  }), POOLS.floaters);

  const state = {
    player, enemies, bullets, orbs, pickups, particles, floaters,
    score: 0, combo: 0, comboTimer: 0, bestCombo: 0,
    lives: LIVES, wave: 1, waveState: 'banner', bannerTimer: 2.2,
    energy: PLAYER.energyMax, bombs: PLAYER.bombsStart,
    weapon: 'basic', kills: 0, shards: 0, time: 0,
    spawnQueue: [], spawnTimer: 0, trickleTimer: BOSS.trickleInterval,
    log: [], shake: 0, flash: 0, boss: null, lowEnergyTimer: 0,
  };

  let harmless = false; // staging mode: nothing can hurt the player, no firing

  function log(message) {
    state.log.push(message);
    if (state.log.length > 4) state.log.shift();
  }

  function free(pool) {
    for (let i = 0; i < pool.length; i += 1) if (!pool[i].active) return pool[i];
    return null;
  }

  function spawnParticle(x, y, vx, vy, life, size, color) {
    const p = free(particles);
    if (!p) return;
    p.active = true;
    p.x = x; p.y = y; p.vx = vx; p.vy = vy;
    p.life = life; p.maxLife = life; p.size = size; p.color = color;
  }

  function explosion(x, y, color, count, speed) {
    for (let i = 0; i < count; i += 1) {
      const a = random() * Math.PI * 2;
      const s = speed * (0.3 + random() * 0.7);
      spawnParticle(x, y, Math.cos(a) * s, Math.sin(a) * s, 0.4 + random() * 0.5, 2 + random() * 4, color);
    }
  }

  function floater(x, y, text, color, size) {
    const f = free(floaters);
    if (!f) return;
    f.active = true;
    f.x = x; f.y = y; f.life = f.maxLife; f.text = text; f.color = color; f.size = size || 15;
  }

  function buildQueue(waveIndex) {
    const def = WAVES[waveIndex];
    const queue = [];
    if (def.boss) {
      queue.push('reefheart');
      return queue;
    }
    for (let i = 0; i < def.skitter; i += 1) queue.push('skitter');
    for (let i = 0; i < def.lance; i += 1) queue.push('lance');
    for (let i = 0; i < def.bulwark; i += 1) queue.push('bulwark');
    // Fisher-Yates with the seeded RNG: the same seed stages the same wave.
    for (let i = queue.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      const tmp = queue[i];
      queue[i] = queue[j];
      queue[j] = tmp;
    }
    return queue;
  }

  function startWave(index) {
    state.wave = index + 1;
    state.spawnQueue = buildQueue(index);
    state.spawnTimer = 0.4;
    state.waveState = 'banner';
    state.bannerTimer = index === TOTAL_WAVES - 1 ? 2.6 : 2.2;
    state.trickleTimer = BOSS.trickleInterval;
    if (index === TOTAL_WAVES - 1) log('WARNING — the REEFHEART wakes');
    else log(`WAVE ${state.wave}/${TOTAL_WAVES} — clear the reef`);
  }

  function reset() {
    player.x = FIELD.width / 2;
    player.y = FIELD.height / 2;
    player.vx = 0; player.vy = 0;
    player.angle = -Math.PI / 2;
    player.invulnerable = 0;
    player.fireCooldown = 0;
    player.alive = true;
    player.respawnTimer = 0;
    for (const pool of [enemies, bullets, orbs, pickups, particles, floaters]) {
      for (const item of pool) item.active = false;
    }
    state.score = 0;
    state.combo = 0;
    state.comboTimer = 0;
    state.bestCombo = 0;
    state.lives = LIVES;
    state.energy = PLAYER.energyMax;
    state.bombs = PLAYER.bombsStart;
    state.weapon = 'basic';
    state.kills = 0;
    state.shards = 0;
    state.time = 0;
    state.shake = 0;
    state.flash = 0;
    state.boss = null;
    state.lowEnergyTimer = 0;
    state.driftTimer = 8;
    state.log.length = 0;
    log('LUMEN REEF — defend the light');
    startWave(0);
  }

  function spawnEnemy(breedId) {
    const e = free(enemies);
    if (!e) return null;
    const breed = BREEDS[breedId];
    const edge = Math.floor(random() * 4);
    let x = 0;
    let y = 0;
    if (edge === 0) { x = SPAWN.margin + random() * (FIELD.width - 2 * SPAWN.margin); y = -breed.radius; }
    else if (edge === 1) { x = SPAWN.margin + random() * (FIELD.width - 2 * SPAWN.margin); y = FIELD.height + breed.radius; }
    else if (edge === 2) { x = -breed.radius; y = SPAWN.margin + random() * (FIELD.height - 2 * SPAWN.margin); }
    else { x = FIELD.width + breed.radius; y = SPAWN.margin + random() * (FIELD.height - 2 * SPAWN.margin); }
    if (breedId === 'reefheart') { x = FIELD.width / 2; y = -breed.radius - 20; }
    e.active = true;
    e.breed = breed;
    e.x = x; e.y = y; e.vx = 0; e.vy = 0;
    e.hp = breed.hp; e.maxHp = breed.hp; e.radius = breed.radius;
    e.state = 'spawning'; e.spawnT = SPAWN.telegraph;
    e.angle = random() * Math.PI * 2;
    e.zigPhase = random() * Math.PI * 2;
    e.windup = 0;
    e.fireTimer = LANCE.fireInterval * (0.6 + random() * 0.8);
    e.lungeTimer = 0; e.lungeCooldown = 1 + random();
    e.braceTimer = 0; e.burstTimer = BOSS.burstInterval;
    e.halfTriggered = false; e.flash = 0; e.knockX = 0; e.knockY = 0;
    if (breedId === 'reefheart') state.boss = e;
    return e;
  }

  function spawnPickup(kind, x, y, weapon) {
    const p = free(pickups);
    if (!p) return;
    p.active = true;
    p.kind = kind;
    p.weapon = weapon || 'twin';
    p.x = Math.max(24, Math.min(FIELD.width - 24, x));
    p.y = Math.max(24, Math.min(FIELD.height - 24, y));
    const a = random() * Math.PI * 2;
    p.vx = Math.cos(a) * 40;
    p.vy = Math.sin(a) * 40;
    p.life = PICKUP.life;
    p.bob = random() * Math.PI * 2;
  }

  function fireBullet(x, y, angle, damage) {
    const b = free(bullets);
    if (!b) return null;
    b.active = true;
    b.x = x; b.y = y;
    b.vx = Math.cos(angle) * PLAYER.bulletSpeed;
    b.vy = Math.sin(angle) * PLAYER.bulletSpeed;
    b.damage = damage;
    return b;
  }

  function fireOrb(x, y, angle, speed) {
    const o = free(orbs);
    if (!o) return;
    o.active = true;
    o.x = x; o.y = y;
    o.vx = Math.cos(angle) * speed;
    o.vy = Math.sin(angle) * speed;
    o.radius = LANCE.orbRadius;
  }

  function killEnemy(e, events) {
    e.active = false;
    state.kills += 1;
    // Combo: a kill inside the window raises the multiplier; a gap resets it.
    if (state.comboTimer > 0) state.combo += 1;
    else state.combo = 1;
    state.comboTimer = SCORE.comboWindow;
    state.bestCombo = Math.max(state.bestCombo, state.combo);
    const mult = Math.min(SCORE.comboCap, 1 + SCORE.comboStep * (state.combo - 1));
    const near = dist(player.x, player.y, e.x, e.y) < SCORE.riskDistance;
    let points = Math.round(e.breed.score * mult * (near ? 1 + SCORE.riskBonus : 1));
    state.score += points;
    floater(e.x, e.y - e.radius - 6, `+${points}`, near ? '#ffd166' : '#eaf6ff', near ? 19 : 16);
    if (near) floater(e.x, e.y - e.radius - 28, 'RISK BONUS', '#ffd166', 12);
    if (state.combo >= 3) floater(e.x, e.y + e.radius + 14, `COMBO x${mult.toFixed(1)}`, '#ff9de2', 13);
    explosion(e.x, e.y, e.breed.color, e.breed.id === 'reefheart' ? 60 : 16, e.breed.id === 'reefheart' ? 320 : 200);
    state.shake = Math.max(state.shake, e.breed.id === 'reefheart' ? 14 : 5);
    log(`${e.breed.name} down +${points}`);
    for (let i = 0; i < e.breed.shards; i += 1) {
      spawnPickup(KIND_SHARD, e.x + (random() - 0.5) * 50, e.y + (random() - 0.5) * 50);
    }
    // Rare drops: a weapon crate or a spare bomb keeps the economy moving.
    // A crate always offers the next weapon up the ladder from the one held.
    const roll = random();
    if (e.breed.id === 'bulwark' || roll < 0.06) {
      const current = WEAPON_ORDER.indexOf(state.weapon);
      const next = WEAPON_ORDER[Math.min(WEAPON_ORDER.length - 1, current + 1)];
      spawnPickup(KIND_CRATE, e.x, e.y, roll < 0.03 ? 'rapid' : next);
    } else if (roll < 0.1 && state.bombs < PLAYER.bombsMax) {
      spawnPickup(KIND_BOMB, e.x, e.y);
    }
    if (e === state.boss) {
      state.boss = null;
      log('REEFHEART destroyed — the reef breathes again');
    }
    return EVENT_KILL;
  }

  function hurtPlayer(events) {
    if (harmless) return events;
    if (player.invulnerable > 0 || !player.alive) return events;
    state.lives -= 1;
    player.alive = false;
    player.respawnTimer = PLAYER.respawnDelay;
    player.invulnerable = PLAYER.invulnerable;
    state.weapon = 'basic'; // death costs the weapon upgrade
    state.combo = 0;
    state.comboTimer = 0;
    explosion(player.x, player.y, '#7fe7ff', 40, 300);
    state.shake = 12;
    state.flash = 0.35;
    log(state.lives > 0 ? `Ship lost — ${state.lives} ${state.lives === 1 ? 'life' : 'lives'} left` : 'Ship lost — last life');
    if (state.lives <= 0) return events | EVENT_HIT | EVENT_OVER;
    return events | EVENT_HIT;
  }

  /** Spend one bomb: clears orbs, damages everything near the ship. */
  function bomb() {
    if (state.bombs <= 0 || !player.alive || state.waveState !== 'fight') return 0;
    state.bombs -= 1;
    state.flash = 0.5;
    state.shake = 16;
    explosion(player.x, player.y, '#bff3ff', 50, 420);
    for (const o of orbs) o.active = false;
    let events = EVENT_BOMB;
    for (const e of enemies) {
      if (!e.active || e.state !== 'active') continue;
      if (dist(player.x, player.y, e.x, e.y) > BOMB.radius + e.radius) continue;
      e.hp -= BOMB.damage;
      e.flash = 0.25;
      floater(e.x, e.y - e.radius - 6, `-${BOMB.damage}`, '#bff3ff', 16);
      if (e.hp <= 0) events |= killEnemy(e, events);
    }
    log('NOVA BOMB — reef cleared around you');
    return events;
  }

  function updateEnemy(e, dt) {
    if (e.flash > 0) e.flash = Math.max(0, e.flash - dt);
    if (e.state === 'spawning') {
      e.spawnT -= dt;
      if (e.spawnT <= 0) {
        e.state = 'active';
        // Slide into the field from the edge it arrived on.
        e.x = Math.max(e.radius, Math.min(FIELD.width - e.radius, e.x));
        e.y = Math.max(e.radius, Math.min(FIELD.height - e.radius, e.y));
      }
      return;
    }
    const d = dist(e.x, e.y, player.x, player.y);
    const dx = (player.x - e.x) / (d || 1);
    const dy = (player.y - e.y) / (d || 1);
    const breed = e.breed;

    if (breed.behavior === 'zigzag-chase') {
      e.zigPhase += dt * 6;
      const px = -dy * Math.sin(e.zigPhase);
      const py = dx * Math.sin(e.zigPhase);
      let speed = breed.speed;
      e.lungeCooldown -= dt;
      if (e.lungeTimer > 0) {
        e.lungeTimer -= dt;
        speed = breed.speed * 1.9;
      } else if (d < 110 && e.lungeCooldown <= 0) {
        e.lungeTimer = 0.35;
        e.lungeCooldown = 1.4;
      }
      e.vx = (dx + px * 0.7) * speed;
      e.vy = (dy + py * 0.7) * speed;
      e.angle = Math.atan2(e.vy, e.vx);
    } else if (breed.behavior === 'keep-distance') {
      // Strafe around the player, holding the 260–330 ring.
      const strafe = Math.sin(e.zigPhase + state.time * 0.8) * 0.6;
      let mx = 0;
      let my = 0;
      if (d < LANCE.keepDistance) { mx = -dx; my = -dy; }
      else if (d > LANCE.approachDistance) { mx = dx; my = dy; }
      e.vx = (mx + -dy * strafe) * breed.speed;
      e.vy = (my + dx * strafe) * breed.speed;
      e.angle = Math.atan2(dy, dx);
      e.fireTimer -= dt;
      if (e.windup > 0) {
        e.windup -= dt;
        if (e.windup <= 0) {
          fireOrb(e.x + dx * (e.radius + 8), e.y + dy * (e.radius + 8), Math.atan2(dy, dx), LANCE.orbSpeed);
          e.fireTimer = LANCE.fireInterval * (0.85 + random() * 0.3);
        }
      } else if (e.fireTimer <= 0 && d < 520 && player.alive) {
        e.windup = LANCE.windup; // telegraph: flash before the orb leaves
      }
    } else if (breed.behavior === 'slow-push') {
      e.braceTimer -= dt;
      if (e.braceTimer <= 0) {
        e.vx = dx * breed.speed;
        e.vy = dy * breed.speed;
        if (random() < dt * 0.25) e.braceTimer = 0.7; // brief brace: a readable pause
      } else {
        e.vx = 0; e.vy = 0;
      }
      e.angle = Math.atan2(dy, dx);
    } else if (breed.behavior === 'boss') {
      e.vx = dx * breed.speed;
      e.vy = dy * breed.speed;
      e.angle = Math.atan2(dy, dx);
      if (!e.halfTriggered && e.hp <= e.maxHp / 2) {
        e.halfTriggered = true;
        log('REEFHEART cracks — skitters pour out!');
        for (let i = 0; i < 3; i += 1) spawnEnemy('skitter');
      }
      e.burstTimer -= dt;
      if (e.burstTimer <= 0 && player.alive) {
        e.burstTimer = BOSS.burstInterval;
        for (let i = 0; i < BOSS.burstCount; i += 1) {
          const a = (i / BOSS.burstCount) * Math.PI * 2 + random() * 0.2;
          fireOrb(e.x, e.y, a, BOSS.orbSpeed);
        }
      }
    }

    // Knockback decays; movement is applied by the caller.
    e.x += (e.vx + e.knockX) * dt;
    e.y += (e.vy + e.knockY) * dt;
    e.knockX *= 0.86;
    e.knockY *= 0.86;
    e.x = Math.max(e.radius, Math.min(FIELD.width - e.radius, e.x));
    e.y = Math.max(e.radius, Math.min(FIELD.height - e.radius, e.y));
  }

  function step(dt, control) {
    let events = 0;
    harmless = control.harmless === true;
    state.time += dt;
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 30);
    if (state.flash > 0) state.flash = Math.max(0, state.flash - dt * 1.4);
    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) state.combo = 0;
    }
    if (state.lowEnergyTimer > 0) state.lowEnergyTimer = Math.max(0, state.lowEnergyTimer - dt);

    // ---- wave state machine ----
    if (state.waveState === 'banner') {
      state.bannerTimer -= dt;
      if (state.bannerTimer <= 0) state.waveState = 'fight';
    } else if (state.waveState === 'clear') {
      state.bannerTimer -= dt;
      if (state.bannerTimer <= 0) {
        if (state.wave >= TOTAL_WAVES) {
          state.waveState = 'victory';
          events |= EVENT_VICTORY;
        } else {
          startWave(state.wave);
        }
      }
    }

    // ---- spawning ----
    if (state.waveState === 'fight' && state.spawnQueue.length > 0) {
      state.spawnTimer -= dt;
      if (state.spawnTimer <= 0) {
        const next = state.spawnQueue.shift();
        spawnEnemy(next);
        state.spawnTimer = SPAWN.interval;
        events |= EVENT_SPAWN;
      }
    }
    // Boss trickle: the Reefheart keeps calling skitters.
    if (state.waveState === 'fight' && state.boss) {
      state.trickleTimer -= dt;
      if (state.trickleTimer <= 0) {
        state.trickleTimer = BOSS.trickleInterval;
        let alive = 0;
        for (const e of enemies) if (e.active && e.breed.id === 'skitter') alive += 1;
        if (alive < 4) spawnEnemy('skitter');
      }
    }

    // Lumen drift: a shard floats in every 8 s so energy can never soft-lock.
    if (state.waveState === 'fight' && !harmless) {
      state.driftTimer -= dt;
      if (state.driftTimer <= 0) {
        state.driftTimer = 8;
        spawnPickup(KIND_SHARD, 60 + random() * (FIELD.width - 120), 60 + random() * (FIELD.height - 120));
      }
    }

    // ---- player ----
    if (player.alive) {
      const mx = control.move.x;
      const my = control.move.y;
      const len = Math.sqrt(mx * mx + my * my) || 1;
      player.vx = (mx / len) * PLAYER.speed * (mx || my ? 1 : 0);
      player.vy = (my / len) * PLAYER.speed * (mx || my ? 1 : 0);
      player.x = Math.max(player.radius, Math.min(FIELD.width - player.radius, player.x + player.vx * dt));
      player.y = Math.max(player.radius, Math.min(FIELD.height - player.radius, player.y + player.vy * dt));
      player.angle = Math.atan2(control.aim.y - player.y, control.aim.x - player.x);
      player.thrust = mx || my ? 1 : 0;
      if (player.invulnerable > 0) player.invulnerable = Math.max(0, player.invulnerable - dt);
      if (player.thrust) {
        spawnParticle(
          player.x - Math.cos(player.angle) * 16, player.y - Math.sin(player.angle) * 16,
          -Math.cos(player.angle) * 60 + (random() - 0.5) * 40,
          -Math.sin(player.angle) * 60 + (random() - 0.5) * 40,
          0.3, 2.5, '#4fc3f7',
        );
      }
      // Firing: each shot spends energy; empty energy means collect shards.
      player.fireCooldown -= dt;
      const weapon = WEAPONS[state.weapon];
      if (control.firing && !harmless && state.waveState === 'fight') {
        if (player.fireCooldown <= 0 && state.energy >= weapon.energy) {
          state.energy -= weapon.energy;
          player.fireCooldown = 1 / weapon.rate;
          const base = player.angle;
          const px = -Math.sin(base);
          const py = Math.cos(base);
          for (let i = 0; i < weapon.shots; i += 1) {
            const offset = weapon.shots === 1 ? 0 : (i - (weapon.shots - 1) / 2);
            const a = base + offset * weapon.spread;
            const ox = player.x + Math.cos(a) * (player.radius + 6) + px * offset * 9;
            const oy = player.y + Math.sin(a) * (player.radius + 6) + py * offset * 9;
            fireBullet(ox, oy, a, PLAYER.bulletDamage);
          }
          spawnParticle(player.x + Math.cos(base) * 22, player.y + Math.sin(base) * 22, Math.cos(base) * 120, Math.sin(base) * 120, 0.12, 3, weapon.color);
          events |= EVENT_SHOT;
        } else if (player.fireCooldown <= 0 && state.energy < weapon.energy) {
          state.lowEnergyTimer = 0.4; // HUD flashes LOW ENERGY
        }
      }
    } else {
      player.respawnTimer -= dt;
      if (player.respawnTimer <= 0 && state.lives > 0) {
        player.alive = true;
        player.x = FIELD.width / 2;
        player.y = FIELD.height / 2;
        player.invulnerable = PLAYER.invulnerable;
        player.fireCooldown = 0;
      }
    }

    // ---- enemies ----
    for (const e of enemies) if (e.active) updateEnemy(e, dt);

    // ---- bullets vs enemies (uniform grid) ----
    grid.clear();
    for (const e of enemies) if (e.active && e.state === 'active') grid.insert(e);
    for (const b of bullets) {
      if (!b.active) continue;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.x < -20 || b.x > FIELD.width + 20 || b.y < -20 || b.y > FIELD.height + 20) { b.active = false; continue; }
      const near = grid.nearby(b.x, b.y, 60);
      for (const e of near) {
        if (!e.active || e.state !== 'active') continue;
        const rr = e.radius + 5;
        const dx = e.x - b.x;
        const dy = e.y - b.y;
        if (dx * dx + dy * dy > rr * rr) continue;
        b.active = false;
        e.hp -= b.damage;
        e.flash = 0.12;
        e.knockX += b.vx * 0.02;
        e.knockY += b.vy * 0.02;
        floater(e.x, e.y - e.radius - 4, `-${b.damage}`, '#ffffff', 13);
        spawnParticle(b.x, b.y, -b.vx * 0.05, -b.vy * 0.05, 0.2, 2.5, '#bff3ff');
        if (e.hp <= 0) events |= killEnemy(e, events);
        break;
      }
    }

    // ---- orbs vs player ----
    for (const o of orbs) {
      if (!o.active) continue;
      o.x += o.vx * dt;
      o.y += o.vy * dt;
      if (o.x < -20 || o.x > FIELD.width + 20 || o.y < -20 || o.y > FIELD.height + 20) { o.active = false; continue; }
      if (player.alive && player.invulnerable <= 0) {
        const dx = player.x - o.x;
        const dy = player.y - o.y;
        const rr = player.radius + o.radius;
        if (dx * dx + dy * dy < rr * rr) {
          o.active = false;
          events = hurtPlayer(events);
        }
      }
    }

    // ---- enemies vs player (contact) ----
    if (player.alive && player.invulnerable <= 0) {
      for (const e of enemies) {
        if (!e.active || e.state !== 'active') continue;
        const dx = player.x - e.x;
        const dy = player.y - e.y;
        const rr = player.radius + e.radius - 2;
        if (dx * dx + dy * dy < rr * rr) {
          const d = Math.sqrt(dx * dx + dy * dy) || 1;
          e.knockX -= (dx / d) * 260;
          e.knockY -= (dy / d) * 260;
          events = hurtPlayer(events);
          break;
        }
      }
    }

    // ---- pickups ----
    for (const p of pickups) {
      if (!p.active) continue;
      p.life -= dt;
      p.bob += dt * 4;
      if (p.life <= 0) { p.active = false; continue; }
      const d = dist(p.x, p.y, player.x, player.y);
      if (player.alive && d < PICKUP.magnet) {
        const pull = (1 - d / PICKUP.magnet) * 420;
        p.vx += ((player.x - p.x) / (d || 1)) * pull * dt;
        p.vy += ((player.y - p.y) / (d || 1)) * pull * dt;
      }
      p.vx *= 0.94;
      p.vy *= 0.94;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (player.alive && d < player.radius + 16) {
        p.active = false;
        if (p.kind === KIND_SHARD) {
          state.energy = Math.min(PLAYER.energyMax, state.energy + PLAYER.energyPerShard);
          state.score += SCORE.shardPoints;
          state.shards += 1;
          floater(p.x, p.y - 10, `+${SCORE.shardPoints}`, '#ffe066', 12);
          events |= EVENT_PICKUP;
        } else if (p.kind === KIND_CRATE) {
          state.weapon = p.weapon;
          log(`${WEAPONS[p.weapon].name} acquired — firepower up`);
          events |= EVENT_WEAPON;
        } else if (p.kind === KIND_BOMB) {
          state.bombs = Math.min(PLAYER.bombsMax, state.bombs + 1);
          log(`NOVA BOMB +1 (${state.bombs}/${PLAYER.bombsMax})`);
          events |= EVENT_PICKUP;
        }
      }
    }

    // ---- particles & floaters ----
    for (const pt of particles) {
      if (!pt.active) continue;
      pt.life -= dt;
      if (pt.life <= 0) { pt.active = false; continue; }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 0.96;
      pt.vy *= 0.96;
    }
    for (const f of floaters) {
      if (!f.active) continue;
      f.life -= dt;
      if (f.life <= 0) { f.active = false; continue; }
      f.y -= 42 * dt;
    }

    // ---- wave clear ----
    if (state.waveState === 'fight' && state.spawnQueue.length === 0) {
      let anyAlive = false;
      for (const e of enemies) if (e.active) { anyAlive = true; break; }
      if (!anyAlive && !state.boss) {
        const bonus = SCORE.waveClearBonus * state.wave;
        state.score += bonus;
        state.waveState = 'clear';
        state.bannerTimer = 2.6;
        log(`WAVE ${state.wave} CLEAR +${bonus}`);
        spawnPickup(KIND_CRATE, FIELD.width / 2, FIELD.height / 2 - 60, WEAPON_ORDER[Math.min(state.wave, WEAPON_ORDER.length - 1)]);
        if (state.bombs < PLAYER.bombsMax) spawnPickup(KIND_BOMB, FIELD.width / 2 + 60, FIELD.height / 2 - 60);
        events |= EVENT_WAVE_CLEAR;
      }
    }

    return events;
  }

  /** Staging helpers for ?shot= scenes: place entities exactly, jump waves. */
  function placeEnemy(breedId, x, y) {
    const e = spawnEnemy(breedId);
    if (!e) return null;
    e.x = x; e.y = y;
    e.state = 'active';
    e.spawnT = 0;
    return e;
  }

  function placePickup(kind, x, y, weapon) {
    spawnPickup(kind, x, y, weapon);
  }

  function jumpToWave(index) {
    for (const e of enemies) e.active = false;
    for (const o of orbs) o.active = false;
    for (const b of bullets) b.active = false;
    for (const p of pickups) p.active = false;
    state.boss = null;
    startWave(index);
    state.waveState = 'fight';
    state.bannerTimer = 0;
  }

  reset();
  return { state, reset, step, bomb, placeEnemy, placePickup, jumpToWave, addLog: log };
}
