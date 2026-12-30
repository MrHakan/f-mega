# F-MEGA: Storm Duel

One-on-one race car duels on roads through canyons, storms, ice and a dead city. Drawn like an inked comic, in real time. Runs in the browser with WebGPU and falls back to WebGL2.
English and Japanese. An original game: every car, track, sound and tune here is made in code for it, except the announcer's two lines, which are short recordings, and the pilots' voices, which were made with an AI voice model (Eleven v4). The pilot pictures were drawn with an AI image model (gpt-image-2).

- **Modes:** duel against the computer, two players on one keyboard (split screen), time trial with a ghost
- **Tracks:** Red Drop (a dark pipe you can drive all the way round, a shortcut off the edge), Copper Canyon (wide bends between striped cliffs, ore trains overhead), Gale Ridge (lightning, crosswind, storm fans), Aurora Pass (ice, corkscrew, avalanche gallery), Deep Vein (glass tunnel through a crystal mine). Each has its own road surface, barriers and lamps
- **Cars:** Kestrel, Viper, Rapier, Mammoth. Wedge-nosed open-wheelers with hoop wings, fat slicks and spiked hubs

## Pilots and weather

Each car has its own pilot: Mira Halden (Kestrel), Idris Vale (Viper), Lorcan Vey (Rapier) and Nana Bruk (Mammoth). They cut in at key moments and speak Japanese, in either game language: at the start, when passing, in a wheel lock, when they win or take a hit, when lightning strikes or a rival slips past, and when they fall. Only one of them speaks at a time. They follow the effects volume and can be turned off in Settings.
The weather worsens with every lap. On the last lap the music speeds up, and in Deep Vein the tunnel glass cracks and sand pours in.

## Wheel lock

When two cars run side by side and hit each other, they can jam together. Tap the steering key toward your rival faster than they do:
the winner breaks through with a boost, the loser is thrown into the rail. The camera cuts and slow motion can be turned off in Settings.

## Whirl

With at least 35% wind in the tank, whirl shoots out spikes and spins the car twice. It cuts and throws a rival beside you. If both cars whirl, the blades cross and both are thrown apart.

## Red Drop

A cracked concrete road lined with oil drums, through a ruined city under a red sky.

- **The pipe:** the road rolls up into a closed tube. Walls and ceiling are road too. The middle is unlit: only headlights, reflectors and pillars that show up late.
- **The edge:** one stretch has no rail. Leap off it and you land on the road far below, about a quarter of a lap ahead. The landing costs about half the body, so a damaged car is wrecked instead and gains nothing.

## Controls

| | Solo | Player 1 | Player 2 | Gamepad |
|---|---|---|---|---|
| Gas / brake | W S or ↑ ↓ | W S | ↑ ↓ | RT / LT |
| Steer | A D or ← → | A D | ← → | Left stick |
| Wind boost | Space | F | L | X |
| Drift | Shift | G | K | Y |
| Side slam | Q E | Q E | I O | LB RB |
| Whirl | C or Enter | R | U | B |
| Pause | Esc | Esc | Esc | Start |

On phones and tablets there is a steering wheel (60 degrees each way) and three icon buttons: boost, drift and whirl. Double-tap a side of the wheel to slam that way.

## Publish on GitHub Pages

There is no build step. In the repository, open **Settings → Pages** and set **Source** to **GitHub Actions**.
Every push to `main` then publishes the site through `.github/workflows/pages.yml`; you can also start it by hand from the Actions tab.
All paths are relative and every library and font is in the repository, so it works under any address.
`tools/publish.mjs` gives every version its own addresses, so browsers cannot mix old and new files, and a page kept from an older version reloads itself once when it opens. The version is set by the workflow; there is nothing to change by hand.

## Run locally

```
npm start        # http://localhost:8080 (needs Python 3)
npm test         # checks the job runner and the script list, races the computer drivers on every track; no browser needed
```

URL options: `?lang=en|ja`, `?webgl` (force WebGL2), `?gfx=high|balanced|light` (graphics: high, balanced, light), `?times` (shows how long each part of the start and each newly picked track took, in milliseconds).

## Where things are

| File | What it does |
|---|---|
| `js/config.js` | the game's name |
| `js/i18n.js` | all text, English and Japanese (run `tools/subset-ja.sh` after changing the Japanese) |
| `js/track.js` | track shapes and features |
| `js/sim.js` | driving physics, computer drivers, race rules |
| `js/road.js`, `js/surface.js` | road shape; road surfaces, barriers and lamp posts per track |
| `js/land.js`, `js/land-worker.js` | height of the ground, worked out on another processor core |
| `js/waste.js`, `js/world.js`, `js/sets.js`, `js/kit.js` | ground, shared scenery, the cliffs and big structures of each track, and the parts they are built from |
| `js/sky.js`, `js/crafts.js`, `js/fx.js` | sky and palettes, cars, effects |
| `js/jobs.js` | long work in small steps: tracks are built and their shaders compiled a little at a time |
| `js/engine.js`, `js/ink.js` | renderer, split screen, and the comic look: contour lines, hatching, flat tones, impact frames |
| `js/pilots.js`, `img/pilots/` | the four pilots: cards, and one picture per mood (calm, push, win, lose) |
| `js/voices.js`, `snd/pilots/` | the pilots' Japanese lines: one recording per pilot, and where each line is in it. Loaded in the background when the car select opens |
| `js/audio.js` | synthesised engine, effects and the 7/8 music |
| `js/intro.js` | the F-MEGA title on the loading screen |
| `snd/` | the announcer: "F-Mega" on the title, "select your car" when the car select screen opens |

## Keeping it smooth

- Tracks and cars are built once and kept. The picked track comes first, the others follow in the background while the menus run; nothing is built during a race. While a track that was just picked is being built, the picture in the garage is held still.
- Most of the loading time goes into shaders: three.js writes one for every new graph of nodes, even if it comes out the same as another. Make a graph once, outside the function that builds things, and let every material that looks like it use the same one. What differs between them goes into `material.userData` and is read with `tint()` from `js/kit.js`, or into `mesh.userData`.
- Light from the sky goes through `skyLight()` in `js/sky.js`. Plain `scene.environment` gives the same picture and takes about twice as long to build a shader.
- A new file in `js/` also goes into the list at the top of `index.html`; `npm test` checks that.
- A track is only shown when every shader is ready (`warm()` in `js/engine.js`). Anything new that can appear in a race has to be in the list in `news()` in `js/main.js`, or it will stutter the first time it is seen.
- Functions that build a track are generators: `yield` between steps of a few milliseconds.
- For many copies of a shape use `copies()` or `many()` from `js/kit.js`, not `THREE.InstancedMesh`: three.js writes a new shader for every one of those.

## Licence

The game's code is © MrHakan and licensed under the GNU Affero General Public License, version 3 only (`AGPL-3.0-only`), see [LICENSE](LICENSE). If you put a changed version online, offer its source to the people who play it, under the same licence.

These parts keep their own terms:

- **Library:** [three.js](https://threejs.org) in `vendor/`, MIT. The licence is next to the files.
- **Fonts:** Sofia Sans and M PLUS 1p in `fonts/`, SIL Open Font License. The licences are next to the files.
- **Announcer clips:** the two recordings in `snd/` were cut from a video and belong to its makers. The licence above does not cover them, and no permission to reuse them is given here.
- **Pilot voices:** the recordings in `snd/pilots/` were made with an AI voice model (ElevenLabs Eleven v4, through Higgsfield) from lines written for this game. They are ready-made voices of that service. The licence above does not cover them; the terms of those services do, and they do not allow training AI models with them.

The pilot pictures in `img/pilots/` were made with an AI image model (gpt-image-2).
