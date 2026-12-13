<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/gameplay-static.jpg" />
    <img src="docs/gameplay.gif" alt="A chibi ninja parkours across a photographed desk, collecting dumplings" width="560" />
  </picture>
</p>

# Room Ninja: snap any room, a tiny ninja moves in

**Supabase Builder Day Singapore · One photo · A whole parkour level**

Snap a photo of any room. **A vision model finds the tables, shelves and walls**, and a chibi ninja (or cat, or bird) parkours across your real furniture. Collect 6 dumplings against the clock while other players show up live as ghosts.

[**Play the illustrated room instantly ↗**](https://18-139-127-128.sslip.io/arcade/room-ninja/play/) · [**All games ↗**](https://18-139-127-128.sslip.io/arcade/)

[**Open Room Ninja ↗**](https://18-139-127-128.sslip.io/arcade/room-ninja/) · [**Tiny Desk Dojo ↗**](https://18-139-127-128.sslip.io/arcade/room-ninja/?room=0b9b4114-c655-4dd2-a7b5-e97e0e696c70) · [**Teacup Treetops ↗**](https://18-139-127-128.sslip.io/arcade/room-ninja/?room=862a3948-0ea1-4ea5-bc19-fe8b32ed9ac6)

![Room Ninja home screen: Snap a room, Play now, pick your hero](docs/home.png)

## How to play

1. **Snap a room.** Take or upload a photo. In about 25 seconds the room is scanned and playable. Or hit **Play now** and jump into a room someone else made.
2. **Pick your hero.** Ninja, Neko or Birb, each with its own entrance move.
3. **Run, jump, climb.** Arrow keys or WASD plus Space on desktop; on-screen buttons on phones. Double-jump into a flip, hug walls to climb.
4. **Clear the room.** Grab all 6 dumplings. The timer starts at your first move. Beat the top-5 leaderboard.

![Playing in Tiny Desk Dojo](docs/play.png)

| Clear it, get on the board | Play on your phone |
| --- | --- |
| ![Room cleared card with time and leaderboard](docs/clear.png) | ![Touch controls on a phone](docs/phone.png) |

## Features

- **Three heroes, three movesets.** Ninja double-jumps with a flip and clings to walls. Neko triple-jumps and bounces off walls. Birb flaps up to 6 times and glides.
- **Entrance moves.** Every hero makes an entrance on start, restart, room switch and look change.
- **A rolodex picker.** Hats and trails unlock as you clear rooms.
- **Room sidebar.** Teleport between rooms without leaving the game.
- **Ghosts.** Other players appear live in the same room, with their hats, trails and names, plus a 👥 count.
- **Cute WebAudio sound.** Generated in the browser, no audio files.
- **Phone touch controls.** Portrait phones fit the photo to the screen height and the camera pans to follow you.

![The hero picker](docs/picker.png)

## How it works

```mermaid
flowchart LR
  A[Photo] --> B[Supabase Storage]
  B --> C[Edge Function scan-room]
  C --> D[OpenAI vision]
  D --> E[surfaces JSON]
  E --> F[(rooms table)]
  F --> G[Canvas 2D platformer]
  G <--> H[Realtime: ghosts, presence, toasts]
  G --> I[(scores table)]
```

**The photo becomes a level.** OpenAI vision returns normalised platform and wall segments for the table tops, shelves, sills and floor line, plus a per-surface `figure_height`: how tall a figure standing there should look. That scales the character with the photo's perspective, so he is small on the far shelf and bigger on the near desk.

**The level runs on canvas.** A canvas 2D platformer treats platforms as one-way and sloped, so you can jump up through them. Walls can be clung to and climbed. The camera follows you in portrait. The surface JSON shape is documented in [`CONTRACT.md`](CONTRACT.md).

**Snacks are seeded by the room id,** so everyone in a room sees the same dumpling layout.

## How Supabase is used

| Feature | What it does here |
| --- | --- |
| **Storage** | Public `rooms` bucket holds the room photos and thumbnails. The client downscales uploads to 1280 px. |
| **Edge Function** `scan-room` | Calls the vision model and keeps the API key server-side. Returns the full room row. |
| **Database** | `rooms` (photo, surfaces JSON, title, plays) and `scores`, the per-room leaderboard. |
| **Realtime** | **Broadcast** carries ghost positions at about 10 Hz. **Presence** gives the 👥 player count. **postgres_changes** announces new rooms and leaderboard toasts like "Sneaky Dumpling cleared it in 19.2 s!". |

## Stack

No build step. Plain static ES modules, served by **Caddy** on **AWS Lightsail**. The only dependency, `supabase-js`, loads from a CDN.

## Run locally

```sh
gh repo clone Collaboration95/room-ninja
cd room-ninja
python3 -m http.server 8000
```

Open **http://localhost:8000**. It talks to the hosted Supabase project, so rooms, scores and ghosts work as-is. Handy query flags: `?picker` opens the hero picker, `&touch` forces touch controls, and `&democlear` shows the clear card without saving a score.

| Path | What's there |
| --- | --- |
| [`src/game.js`](src/game.js) | Physics, surfaces, camera, snacks |
| [`src/ninja.js`](src/ninja.js) | Chibi rig and drawing for all heroes |
| [`src/main.js`](src/main.js), [`src/api.js`](src/api.js) | Screens, Supabase, upload, realtime |
| [`src/picker.js`](src/picker.js), [`src/entrance.js`](src/entrance.js) | Hero picker and entrance moves |
| [`src/sfx.js`](src/sfx.js) | WebAudio sounds |
| [`CONTRACT.md`](CONTRACT.md) | The build contract between modules |

---

Built solo at Supabase Builder Day Singapore, 10 Dec 2026, with Claude Code: Opus orchestrating, Sonnet agents coding. Sample room photos are from Wikimedia Commons (CC licensed). The ninja, cat, bird and dumplings are drawn in code.
