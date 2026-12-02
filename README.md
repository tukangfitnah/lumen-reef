# Lumen Reef

[![make.fun · best-arcade-game-20261201-2000](https://make.fun/badge/best-arcade-game-20261201-2000.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000?utm_source=github&utm_medium=readme&utm_campaign=best-arcade-game-20261201-2000)
[![rank](https://make.fun/badge/best-arcade-game-20261201-2000/tukangfitnah/lumen-reef/rank.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-arcade-game-20261201-2000)
[![reward](https://make.fun/badge/best-arcade-game-20261201-2000/tukangfitnah/lumen-reef/reward.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000?utm_source=github&utm_medium=readme&utm_campaign=best-arcade-game-20261201-2000)

A lantern-ship arcade defense: pilot the little ship **Mote** through five
waves of reef creatures and break the **Reefheart**. An original game built
for the make.fun bounty "Make the best arcade game"
(`best-arcade-game-20261201-2000`).

## How to play

Serve `game/` and open it in desktop Chrome:

```sh
node serve.ts   # http://localhost:8080
```

- **WASD / arrows** — move
- **Mouse** — aim
- **Hold left click** — fire (each shot spends energy)
- **Space** — nova bomb (clears orbs, damages everything nearby)
- **P** — pause · **M** — mute

## The game

- **Five waves with a visible mission** — `WAVE 3/5 — CLEAR THE REEF`, then
  the boss wave: break the Reefheart. Wave-clear bonuses, victory screen.
- **Three enemy breeds, three answers** — Skitters are fast and fragile
  (zigzag chase + lunge), Lances keep their distance and shoot orbs
  (telegraphed windup), Bulwarks are slow armored shells (bomb them).
  The Reefheart boss fires radial bursts and calls skitters at half health.
- **Energy is the resource sink** — every shot spends energy; kills drop
  lumen shards that refill it, and a shard drifts in every 8 s so the game
  can never soft-lock.
- **Weapon upgrades** — crates upgrade PULSE → TWIN → SPREAD → RAPID;
  death costs the upgrade. Bombs are limited (max 3) and refilled by drops.
- **Scoring pays for risk** — combo multiplier up to x3.0 for kills inside
  2.5 s, +50% risk bonus for close-range kills. Score is always on top.
- **HUD proves the systems** — score top-center, lives top-left, wave
  top-right, energy bar, bombs, weapon, kills, combo, boss HP bar, event
  log, enemy name labels with HP bars, damage numbers.
- **Sound** — every effect is synthesised in code with the Web Audio API
  (no audio files, no network), plus a quiet adaptive bass pulse.
- **Deterministic** — seeded RNG (`?seed=N`); the same seed stages the
  same game. Best score is kept in `localStorage`.

## Screenshots

Staged from the real rules with an autopilot (`?shot=…&seed=7`, see
`shots.json`): title screen, busy wave-3 action, a fully kitted wave-4
loadout, and a real game over with the final score.

## Hand in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` copies `game/` and `screenshots/` to the output directory and
writes `dossier.json` with the vendored make.fun library
(`vendor/makefun-game.ts`, copied from the kit unchanged).

## License

MIT — see `LICENSE`. All art, sound and names are original.
