# Lumen Reef — build session log

Builder session for the make.fun bounty "Make the best arcade game"
(`best-arcade-game-20261201-2000`, opened 2026-12-01T20:00:00Z, $100 / 50
places, fee $0). Session started after the competition opened, 2 Dec 2026
~03:12 WIB. This file is the builder's own record of the session; the full
agent-session bundle for submission is produced by the kit CLI
(`node cli/makefun.mjs bundle`) from the harness session log.

## What was built

**Lumen Reef** — an original lantern-ship arcade defense (no copy of any
commercial game: own idea, art, sounds and names). Pilot the ship Mote
through 5 waves and break the Reefheart boss.

- `game/index.html` + `game/src/*.js` (9 source files, ~75 KB): config,
  seeded RNG, keyboard+mouse input, procedural Web Audio synth, simulation,
  canvas renderer, screenshot staging, boot/loop.
- Systems: 3 enemy breeds with distinct behaviours and counters (Skitter
  zigzag-chase, Lance keep-distance + telegraphed orbs, Bulwark slow armored
  push) + Reefheart boss (radial bursts, spawns skitters at half HP);
  visible 5-wave mission + wave-clear bonuses; combo scoring (x3.0 cap) with
  close-range risk bonus; energy as a resource sink (shots cost energy,
  shards refill, lumen drift every 8 s prevents soft-lock); weapon upgrades
  PULSE → TWIN → SPREAD → RAPID (lost on death); nova bombs (max 3);
  event log, enemy labels + HP bars, damage numbers, boss HP bar.
- `main.ts` (Node 22): copies game/ + screenshots/ to /output, writes
  dossier.json with the vendored library. `serve.ts`: local static server.
- `vendor/makefun-game.ts`: kit copy, unchanged (verified by diff).
- `LICENSE`: MIT. `shots.json`: 4 staged scenes (?shot= + seed 7).

## Skills applied (local, read before building)

- `game-architecture` (fixed timestep, central state, Type Object breeds,
  object pools, uniform grid collision, seeded RNG), `game-ai` (enemy FSMs),
  `game-combat` (telegraphs ≥12 frames, one contact per shot, damage
  numbers), `game-progression` (energy faucet/sink, upgrade ladder,
  reward presentation), `game-audio` (procedural Web Audio, buses, limiter,
  first-gesture unlock), `game-performance` (pools, no hot-loop allocation),
  `game-save` (best score in localStorage), `makefun_bounties` (build +
  submit pattern), plus the Glimmergrove comparison
  (`~/workspace/makefun/glimmergrove-comparison.md`): visible staged goal,
  3 enemy types, weapon upgrade + resource sink, 4 distinct rich
  screenshots, 5+ systems in the HUD.

## Self-check results (2 Dec 2026, before handoff)

1. **Determinism**: `MAKEFUN_OUTPUT_DIR` run twice → `diff -r` identical;
   dossier.json 329,672 bytes (< 1.5 MiB cap).
2. **Screenshots**: 4 real renders from the game's own code via headless
   Chrome (`?shot=title|action|loadout|over&seed=7`), 1280x720 JPEG,
   43–51 KiB each (< 256 KiB): title screen; wave-3 action (score, lives,
   wave, combo, labels + HP bars, damage numbers, event log); wave-4
   loadout (SPREAD/RAPID crates, 3 bombs, full event log); game over
   (FINAL SCORE 9530, BEST, wave, kills, best combo).
3. **Interactive playtest** (CDP, real key/mouse events, seed 7): 12/12
   PASS — boot, title, Space starts, score rises (455 in 12 s), kills
   happen, bomb consumes a charge (2→1), pause/resume, reaches game-over
   screen (score 1480, wave 2), zero console errors, zero network requests
   outside localhost (only local module files loaded).
4. **Headless staging test** (Node, no browser): all 4 scenes stage without
   errors; action scene ends wave 3 mid-fight, loadout scene holds SPREAD +
   3 bombs + combo, over scene dies for real (lives 0, screen OVER).
5. **Gate hygiene**: no `http(s)://`, `fetch`, `eval`, `new Function`,
   cookies or service worker in game/; all imports relative inside game/;
   game/ is 9 files / 75,210 bytes (caps 993 / 48 MiB); vendor file
   byte-identical to the kit's.
6. **Bugs found and fixed during the build**: `WEAPON_ORDER` missing import
   (crashed 3 scenes); twin-bullet offset pointed at the wrong pool entry;
   HUD label collisions (ENERGY over COMBO, BOMBS over icons, crate names
   clipped); title-screen enemies clustering over the title text (parked
   the ship in a corner + froze the title spawn queue); autopilot too
   strong for a busy action frame (shortened staging + fresh arrivals).

## Fix session — audit findings (2 Dec 2026, ~03:48–04:00 WIB)

Independent audit verdict was PASS WITH NOTES: 1 blocking finding (B1),
2 minors (M1, M2), 1 cosmetic (M3), 1 optional (M4). All fixed below; no
repo/entry name changed, no push, no submit.

### B1 — Space did not fire the bomb (BLOCKING, fixed)
- Cause: `game/src/input.js` mapped Space/Enter to `ACTION_CONFIRM` only,
  and `main.js` did nothing with confirm during PLAY, while README + HUD
  promised "SPACE bomb".
- Fix: `input.js` — a Space/Enter keydown now raises `ACTION_CONFIRM |
  ACTION_BOMB` (mouse click still raises confirm only, so clicking never
  spends a bomb). `main.js` `handleActions` — the bomb branch now also
  runs on that flag, but only when the game was already in PLAY before
  this frame's confirm was handled (`wasPlaying`), so Space-to-start,
  Space-to-resume and Space-to-retry never spend a bomb on the fresh game.
  X / Shift still bomb exactly as before.
- Re-test (headless Chrome + CDP, real keyboard events, seed 7):
  - Focused bomb test: start → Space leaves bombs at 2; during PLAY
    (alive, waveState fight, 4 enemies) Space → bombs 2→1, score 0→445,
    enemies 4→1 (bomb killed 3 around the ship). Earlier run: X 2→1
    (score +265), then Space 1→0 (score +120). X still works.
  - One full-playtest run pressed Space while the ship was inside its
    1.2 s respawn window after a hit, so no bomb was spent — correct
    behaviour (`bomb()` requires a living ship); re-tested with the ship
    confirmed alive and it fired as above.

### M1 — Shot 3 showed two contradicting kill numbers (fixed)
- Cause: `shots.js` loadout scene pre-set `state.combo = 12`, then 7 real
  kills pushed the combo line to "19 KILLS" vs "KILLS 7" top-right.
- Fix: `shots.js` — removed the `state.combo = 12` / `comboTimer = 2.0`
  preset; combo now forms only from the real 4 s of autopilot play.
- Regenerated shot 3 now reads "COMBO x1.6 · 7 KILLS" under the score and
  "KILLS 7" top-right — consistent (7 real kills).

### M2 — Loadout scene faked 4 event-log lines (fixed)
- Cause: `shots.js` wrote `addLog('BULWARK down +250')` etc. — events
  that never happened in that run.
- Fix: `shots.js` — removed all 4 fabricated `addLog` lines. Kept the
  staging presets the task allows (score 4850, SPREAD, 3 bombs, energy
  100). The log on the new shot 3 is real play: "LANCE down +195",
  "BULWARK down +350", "LANCE down +225", "SKITTER down +160".
  (Note: during the 4 s drive the autopilot picked up the staged RAPID
  crate, so the frame shows WEAPON RAPID and energy ~60% — real play
  outcomes, not presets.)

### M3 — Enemy name labels overlapped (fixed, cheap)
- Fix: `render.js` `drawEnemy` — when another already-drawn enemy's label
  would land within 80 px / 20 px of this one, the later enemy drops its
  name pill but keeps its HP bar (first-drawn wins, deterministic).
- Verified on regenerated shots 1–2: no label prints over another label.

### M4 — Boss verified (headless simulation of the real rules)
- Ran the actual `world.js` + `random.js` + `config.js` in Node with a
  skill-1 autopilot (same steering as `shots.js`), seed 7, faster than
  real time: waves 1–4 cleared in ~63 s (50 kills, 0 lives lost), boss
  Reefheart spawned at t=62.9 s (wave 5, hp 320), took damage down to
  35 hp and died; outcome VICTORY, final score 20300, 54 kills, 3 bombs
  used. Boss spawn, radial bursts, half-HP skitter call, killability and
  the victory screen path all confirmed. (Simulation, not live browser
  play — the live CDP playtest covers input/render through wave 1–2 and
  game over.)

### Final verification after the fixes (2 Dec 2026)
1. **Determinism**: `main.ts` run twice to different dirs → `diff -r`
   byte-identical (dossier.json included).
2. **Playtest** (CDP, real key/mouse, seed 7): boot → Space starts (bombs
   stay 2) → firing raises score (335 in 12 s, 2 kills) → Space bomb
   verified separately (see B1) → P pauses (score frozen 2 s) → P
   resumes → idle to game over (screen OVER, score 335, wave 1) → 0
   console errors, 0 exceptions, 0 non-localhost requests.
3. **Vendor**: `vendor/makefun-game.ts` byte-identical to the kit copy
   (`arcade-kit/.../starter/vendor/makefun-game.ts`) — untouched.
4. **Screenshots**: all 4 regenerated (`?shot=…&seed=7`, CDP
   `__shotReady` + JPEG capture), 1280×720 each, 44–51 KiB (cap 256 KiB);
   shot 3 numbers consistent, shot 1/2 labels no longer overlap.
5. **Gate hygiene re-check**: `node --check` passes on all 9 game sources.

## Not done by this session (parent coordinates)

- No GitHub repo created, no push, no submit — those need the parent's
  audit + the kit CLI submit flow (repo under `tukangfitnah`, About field,
  badge, transcript bundle, claim code into `claim-codes.md`).

## Fix session 2 — re-audit minor m1, title label covered (2 Dec 2026, ~04:05–04:20 WIB)

Re-audit verdict: PASS WITH NOTES, one minor left (m1). No repo/entry name
changed, no push, no submit, no gameplay/logic change — title staging only.

### m1 — Label "SKITTER" di shot 1-title setengah tertutup badan Bulwark (fixed)
- Cause: every breed chases the parked ship (1150,650), so the old title
  spawns (skitter 980,300 + bulwark 1080,540) all converged on the
  bottom-right corner after the 6 s drift; the bulwark sprite (drawn later)
  covered the SKITTER label. The render.js label dedup only pushes
  label-vs-label, not label-vs-sprite.
- Fix: `game/src/shots.js` title scene only — spawns moved far from the
  parked ship and from each other (seed stays 7, drift stays 6 s):
  skitter (40,40), skitter (60,680), lance (760,520, unchanged), bulwark
  (60,120). Headless probe of the real staging code (seed 7) confirms the
  final frame: SKITTER (1011,576), SKITTER (1130,668), LANCE (878,466),
  BULWARK (277,225) — zero label/sprite or label/label overlaps.
- Regenerated ONLY shot 1 (`?shot=title&seed=7`, CDP `__shotReady` +
  JPEG capture, same method as before). Viewed the new frame: both
  SKITTER labels fully readable with HP bars, BULWARK label + hexagon
  top-left clear of the title, LANCE unchanged, "LUMEN REEF" + instructions
  fully readable, composition still spread across the frame. Shots 2/3/4
  untouched (same bytes, same timestamps as the audited set).
- Verification: `node --check` passes on `shots.js`; `main.ts` run twice
  to different dirs → `diff -r` byte-identical (dossier.json included);
  all 4 screenshots 1280x720, 44–51 KiB (cap 256 KiB); `vendor/makefun-game.ts`
  byte-identical to the kit copy — untouched.
