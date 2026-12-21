# THAW LINE 04 — Steal Heater Fuses to Break 3 Locks · 10 Clues · 1 Room

[![make.fun · best-escape-room-game-20261221-1600](https://make.fun/badge/best-escape-room-game-20261221-1600.svg)](https://make.fun/bounty/best-escape-room-game-20261221-1600?utm_source=github&utm_medium=readme&utm_campaign=best-escape-room-game-20261221-1600)
[![rank](https://make.fun/badge/best-escape-room-game-20261221-1600/fariddesu/thaw-line-04/rank.svg)](https://make.fun/bounty/best-escape-room-game-20261221-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-escape-room-game-20261221-1600)
[![reward](https://make.fun/badge/best-escape-room-game-20261221-1600/fariddesu/thaw-line-04/reward.svg)](https://make.fun/bounty/best-escape-room-game-20261221-1600?utm_source=github&utm_medium=readme&utm_campaign=best-escape-room-game-20261221-1600)

An original, offline single-frame desktop escape room game built for the [make.fun Best Escape Room Game ($100)](https://make.fun/bounty/best-escape-room-game-20261221-1600) bounty.

## Core Mechanic
Your **3 live fuse cells** power both the ceiling heater and every puzzle station in Blast-Chiller Bay 04—pulling fuses drops room temperature toward **-20°C**, yet thermo frost-ink clues only appear at or below **-10°C**.

## Features
- **One room in a single frame** (`1280x800` desktop browser, static offline files, zero network requests)
- **3 chained security locks**: Brass Chain Padlock, 3-Ring Pressure Valve Dial (`4-7-2`), and 2-Fuse Override Keypad (combining UV Crate Prefix + Frost-Ink Suffix)
- **10 clues & 6-slot inventory** playable with full keyboard + mouse controls
- **Stalled-only intercom hint** unlocking only after 45 seconds without progress
- **Procedural offline WebAudio** sound effects and modular ES source (`game/src/`)

## Local Run & Build
```bash
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```
Serve `game/index.html` with any local static HTTP server in desktop Chrome.

## License
MIT (see `LICENSE`).
