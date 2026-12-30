# F-MEGA: Storm Duel

One-on-one race car duels on roads through canyons, storms, ice and a dead city. Drawn like an inked comic, in real time. Runs in the browser with WebGPU and falls back to WebGL2.
English and Japanese. An original game: every car, track, sound and tune here is made in code for it, except the announcer on the car select screen, which is a short recording. The pilot pictures were drawn with an AI image model (gpt-image-2).

- **Modes:** duel against the computer, two players on one keyboard (split screen), time trial with a ghost
- **Tracks:** Red Drop (a dark pipe you can drive all the way round, a shortcut off the edge), Copper Canyon (wide bends between striped cliffs, ore trains overhead), Gale Ridge (lightning, crosswind, storm fans), Aurora Pass (ice, corkscrew, avalanche gallery), Deep Vein (glass tunnel through a crystal mine). Each has its own road surface, barriers and lamps
- **Cars:** Kestrel, Viper, Rapier, Mammoth. Wedge-nosed open-wheelers with hoop wings, fat slicks and spiked hubs

## Pilots and weather

Each car has its own pilot: Mira Halden (Kestrel), Idris Vale (Viper), Lorcan Vey (Rapier) and Nana Bruk (Mammoth). They cut in at key moments and can be turned off in Settings.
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

## Run locally

```
npm start        # http://localhost:8080 (needs Python 3)
npm test         # races the computer drivers on every track, no browser needed
```

URL options: `?lang=en|ja`, `?webgl` (force WebGL2), `?gfx=high|balanced|light` (graphics: high, balanced, light).

## Where things are

| File | What it does |
|---|---|
| `js/config.js` | the game's name |
| `js/i18n.js` | all text, English and Japanese (run `tools/subset-ja.sh` after changing the Japanese) |
| `js/track.js` | track shapes and features |
| `js/sim.js` | driving physics, computer drivers, race rules |
| `js/road.js`, `js/surface.js` | road shape; road surfaces, barriers and lamp posts per track |
| `js/waste.js`, `js/world.js`, `js/sets.js`, `js/kit.js` | ground, shared scenery, the cliffs and big structures of each track, and the parts they are built from |
| `js/sky.js`, `js/crafts.js`, `js/fx.js` | sky and palettes, cars, effects |
| `js/jobs.js` | long work in small steps: tracks are built and their shaders compiled a little at a time |
| `js/engine.js`, `js/ink.js` | renderer, split screen, and the comic look: contour lines, hatching, flat tones, impact frames |
| `js/pilots.js`, `img/pilots/` | the four pilots: cards, voices, and one picture per mood (calm, push, win, lose) |
| `js/audio.js` | synthesised engine, effects and the 7/8 music |
| `snd/select-your-car.mp3` | the announcer heard when the car select screen opens |

## Keeping it smooth

- Tracks and cars are built once and kept. The picked track comes first, the others follow in the background while the menus run; nothing is built during a race.
- A track is only shown when every shader is ready (`warm()` in `js/engine.js`). Anything new that can appear in a race has to be in the list in `ready()` in `js/main.js`, or it will stutter the first time it is seen.
- Functions that build a track are generators: `yield` between steps of a few milliseconds.
- For many copies of a shape use `copies()` or `many()` from `js/kit.js`, not `THREE.InstancedMesh`: three.js writes a new shader for every one of those.

Libraries: [three.js](https://threejs.org) (MIT). Fonts: Sofia Sans and M PLUS 1p (SIL Open Font License). Licences are next to the files.
