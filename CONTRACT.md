# Room Ninja: build contract

**What it does:** you snap a photo of any room. A vision model finds the surfaces (table tops, shelves, sills, chair seats, the floor line, walls). A tiny chibi ninja then runs, jumps, wall-climbs and double-flips across the real furniture in the photo. When left alone, he sits on table edges with his legs swinging, meditates, looks around and stretches. Other people in the same room appear live as ghost ninjas.

The app is static, with no build step: plain ES modules, served as-is. It is served as a static site from an AWS Lightsail box (nginx) at a permanent URL, and it must run on phones (portrait and landscape) and on desktop.

## Files and owners

| File | Owner |
|---|---|
| `src/ninja.js` | Agent A: character rig and drawing only |
| `src/game.js` | Agent B: physics, surfaces, camera fit, idle AI, particles, ghost drawing |
| `index.html`, `style.css`, `src/main.js`, `src/api.js` | Agent C: screens, Supabase, upload, realtime |
| `supabase/**` | Orchestrator (the Edge Function `scan-room` and the migration) |

Don't edit another owner's files. If you need something from them, code against the interface below.

## Surface data (what `scan-room` returns and what the `rooms.surfaces` column stores)

```json
{
  "surfaces": [
    {"label": "desk top", "kind": "platform", "x1": 0.12, "y1": 0.61, "x2": 0.48, "y2": 0.63, "figure_height": 0.18},
    {"label": "left wall edge", "kind": "wall", "x1": 0.05, "y1": 0.20, "x2": 0.05, "y2": 0.70, "figure_height": 0.15}
  ]
}
```

- Coordinates are normalised 0..1 of the image width and height, with y going down.
- A `platform` is the top edge the ninja stands on. It may slope slightly and is one-way: he can jump up through it from below.
- A `wall` is a near-vertical edge he can cling to, climb and wall-jump from.
- `figure_height` is how tall a 30 cm figure standing on that surface looks, as a fraction of the image height. It is used for perspective scaling.
- The client always adds a floor platform across the bottom 3% of the image, and side walls at x=0 and x=1, so the ninja never falls out.

## Interfaces

### `src/ninja.js` (A)

```js
export function drawNinja(ctx, s)
// s = {
//   x, y,        // canvas px: the point between the FEET
//   h,           // canvas px: total height of the character
//   face,        // 1 = facing right, -1 = facing left
//   act,         // 'idle'|'run'|'jump'|'fall'|'wall'|'sit'|'meditate'|'look'|'stretch'|'wave'
//   t,           // seconds, monotonic (drives breathing, blinking, leg swing, tails)
//   speed,       // 0..1 horizontal speed fraction (run cycle rate, tail flutter)
//   spin,        // radians: whole-body rotation for the double-jump flip (0 normally)
//   squash,      // 0..1 landing squash
//   color,       // headband/belt colour, default '#e63946'
//   ghost,       // true: draw at 45% alpha with no shadow
//   name,        // optional small label above the head (ghosts)
//   bubble,      // optional short string shown in a speech bubble ('?', 'om', '!', 'zzz')
// }
export const PALETTE = ['#e63946', '#3a86ff', '#ffbe0b', '#8338ec', '#06d6a0', '#fb5607']
```

### `src/game.js` (B)

```js
export function createGame(canvas, { image, surfaces, color, onEvent })
// image: a loaded HTMLImageElement. surfaces: the array above.
// The canvas fills its parent. The photo is drawn 'contain'-fitted and centred, with letterbox bars filled by a blurred copy of the photo.
// Returns:
// {
//   input: { left:false, right:false, jump:false },  // shell touch buttons set these; keyboard is handled internally (arrows/WASD/space)
//   setGhosts(list),  // list of {id, x, y, act, face, spin, color, name} with x,y in NORMALISED image coords and y at the feet
//   getPlayer(),      // -> {x, y, act, face, spin, color} in NORMALISED image coords (for broadcasting)
//   setOptions({ showSurfaces, filter }),  // filter: 'none' | 'comic' | 'night'
//   destroy(),
// }
// onEvent(name, data) for 'land', 'walljump', 'flip', 'sit', 'trick' ({name, points}) so the shell can toast or score.
```

### `src/api.js` (C)

- Supabase URL: `https://dfmflkcichlyvwnoauqn.supabase.co`
- Publishable key: `sb_publishable_6tl589QC6WuZlKylfX9AqA_4X88l5Zf`
- Client: `import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm'`

| Supabase feature | How the app uses it |
|---|---|
| Storage | public bucket `rooms`. Upload to `uploads/<uuid>.jpg`. The client downscales to a 1280 px long side, as JPEG at 0.85 quality. |
| Edge Function | `supabase.functions.invoke('scan-room', { body: { path } })` returns `{ room }`, the full row. It takes about 10–15 s. |
| Database | table `rooms(id uuid, created_at, image_path text, image_url text, width int, height int, surfaces jsonb, title text, plays int)`. Anyone can select. Only the function inserts. `rpc('bump_plays', { room_id })` increments plays. |
| Realtime | broadcast channel `room:<id>`, event `pos`, payload `{id, x, y, act, face, spin, color, name}`, sent at about 10 Hz. Presence on the same channel gives the player count. Uses `config: { broadcast: { self: false } }`. |

## Round 2 additions

- **Characters.** `drawNinja(ctx, s)` takes `s.kind`, one of `'ninja'` (the default), `'cat'` or `'bird'`. Also export `CHARACTERS = [{kind, name, blurb}]`, for example: Ninja "climbs walls", Neko "triple jump", Birb "flap to fly".
- **`game.setCharacter(kind)`** changes physics live:
  - **ninja**: double jump with a flip, wall cling, climb and wall-jump.
  - **cat**: triple jump, 15% higher, fast; can't cling to walls, but bounces off them with a small boost.
  - **bird**: each jump press is a flap, up to 6 in the air with a smaller impulse. Holding jump while falling glides (fall speed capped very low). Gravity is lower. No wall cling. Act `'fly'` while flapping or gliding.
  - Ghost payloads carry `kind`.
- **`game.setColor(c)`** recolours live.
- **Portrait phones.** When the photo is wider than the viewport aspect, the game fits the photo to the viewport HEIGHT (cover) and the camera pans horizontally to follow the player smoothly, clamped to the photo edges. Otherwise it stays contain-fit. In landscape and on desktop it keeps contain.

## Round 3: a goal in every room (snack run)

- **game.js** spawns 6 dumpling snacks on random reachable surfaces when the game starts, using a seed from the room id so everyone in a room gets the same layout. `createGame(..., { seed })`. Snacks bob gently and sparkle. They are drawn procedurally as cute dumplings with faces.
- Touching a snack collects it: pop particles, a +100 trick event `onEvent('snack', {left, total})`. When all are collected, `onEvent('clear', {time_ms, points})`. The timer starts at the first input.
- `game.restart()` respawns the snacks and the player, and resets the timer.
- **Database**: table `scores(room_id uuid, name text, kind text, color text, time_ms int, points int)`. Anyone can read and insert, and it's in the realtime publication.
- **main.js/api.js**:
  - A HUD shows "🥟 3/6" and a running timer.
  - On clear: a celebration card with "Room cleared in 23.4 s!", a submit to `scores`, the room's top-5 leaderboard (by time_ms), and buttons for Play again (`game.restart()`) and Share.
  - Realtime INSERT on `scores` for this room fires a toast like "Sneaky Dumpling cleared it in 19.2 s!".

## Look + entrance (added)

- `createGame(canvas, {..., kind, hat, trail})`; `game.setLook({kind,color,hat,trail})` updates the look live and replays the entrance move; `game.replayEntrance()`.
- `getPlayer()` and the broadcast payload include `hat` and `trail`; ghosts render them.
- Entrance plays on start, `restart()`, room switch and look change. Input is ignored while it plays.
- Snacks never spawn within 1.5 character heights of the spawn point and only count once the run timer has started (first input).
- Look persists in localStorage: `rn-kind`, `rn-color`, `rn-hat`, `rn-trail`; `rn_clears` counts cleared rooms and unlocks hats/trails.
