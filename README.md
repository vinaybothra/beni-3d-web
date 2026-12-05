<div align="center">

<a href="https://vinaybothra.github.io/beni-3d-web/">
<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/images/beni-alive-black.webp">
  <img src="docs/images/beni-alive-white.webp" alt="The realistic Beni, a small two-wheeled robot with binocular eyes and two orange ears, looking around, turning and changing eye colour by itself in the browser" width="560">
</picture>
</a>

<h1>Beni 3D</h1>

<p><b>An interactive 3D model of the Beni robot that lives by itself in your browser.</b><br>
Now in two versions: a new, <b>realistic Beni</b> with every curve, tread and screw, and the original <b>cute Beni</b>.<br>
Three.js, a personality engine and an endless-runner game.</p>

<p>
<a href="https://github.com/vinaybothra/beni-3d-web/actions/workflows/ci.yml"><img alt="CI status" src="https://img.shields.io/github/actions/workflow/status/vinaybothra/beni-3d-web/ci.yml?branch=main&label=CI"></a>
<a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-22c55e"></a>
<a href="https://vinaybothra.github.io/beni-3d-web/"><img alt="Live demo" src="https://img.shields.io/badge/demo-live-0ea5e9"></a>
<img alt="Three.js r187" src="https://img.shields.io/badge/three.js-r187-111827">
<img alt="No build step" src="https://img.shields.io/badge/build%20step-none-7c3aed">
<a href="https://github.com/Mondo-Robotics/awesome-beni"><img alt="Mentioned in Awesome Beni" src="https://awesome.re/mentioned-badge.svg"></a>
<a href="#support-the-project"><img alt="Buy me a coffee" src="https://img.shields.io/badge/%E2%98%95%20Buy%20me%20a%20coffee-support-ffdd00"></a>
</p>

<p>
<a href="https://vinaybothra.github.io/beni-3d-web/"><b>▶ Open the realistic Beni</b></a> ·
<a href="https://vinaybothra.github.io/beni-3d-web/v1/"><b>✿ Open the cute Beni</b></a> ·
<a href="https://vinaybothra.github.io/beni-3d-web/game.html"><b>🏃 Play Beni Run</b></a>
</p>

<p>
<a href="#why-beni-3d">Why</a> ·
<a href="#two-versions">Two versions</a> ·
<a href="#the-model">The model</a> ·
<a href="#beni-run">Beni Run</a> ·
<a href="#how-it-works">How it works</a> ·
<a href="#run-it-yourself">Run it</a> ·
<a href="#faq">FAQ</a> ·
<a href="CONTRIBUTING.md">Contribute</a> ·
<a href="#support-the-project">Support</a>
</p>

</div>

> [!NOTE]
> **An independent fan project.** Beni is a robot made by Mondo Robotics. This model is not an
> official Mondo Robotics product, so small details are approximate.

## Why Beni 3D

| Feature | What it means for you |
| --- | --- |
| ✨ **Realistic, down to the screws** | The new version has Beni's true curves, the tread on its tyres, the screws and seams, on the same jointed body |
| ✿ **Or keep it cute** | The original, rounder Beni is one tap away, built entirely from code shapes with nothing extra to download |
| 💛 **Lives by itself** | It looks around, wiggles, dozes off, gets lonely and perks up when you come back |
| 👆 **Answers to touch** | Tap its head, ears, legs or body, tap a wheel and it drives off that way, drag to turn it, pinch to zoom |
| 🎨 **Twelve palettes and a dice** | White, black and ten more colourways in one picker, plus a dice that mixes a new, well-matched palette every press |
| 🎧 **Hears the room** | With the mic on it reacts to a clap. Only a loudness number is used, nothing is recorded |
| 🏃 **Has its own game** | Beni Run, an endless runner with three surfaces and five kinds of weather |
| 📱 **Touch first on Android phones** | Every button is in reach upright or sideways, the colours sit in rows along the bottom, and How to use and Beni Run speak touch, not keys |
| ⚡ **No build step** | Plain JavaScript modules in a static folder. Serve it and open it |
| 🔓 **Open source** | MIT licensed, with a browser smoke test that runs on every change |

## Two versions

| | Realistic Beni (latest) | Cute Beni (the original) |
| --- | --- | --- |
| **Address** | [`/`](https://vinaybothra.github.io/beni-3d-web/) (opens [`/v2/`](https://vinaybothra.github.io/beni-3d-web/v2/)) | [`/v1/`](https://vinaybothra.github.io/beni-3d-web/v1/) |
| **Look** | Beni's real proportions, the treaded tyres, the screws, seams and sensors | Rounder and simpler, every part made from code shapes |
| **Download** | 0.5 MB of detailed parts, loaded once | Nothing beyond the page |
| **Everything else** | The same personality, touch, keys, colours and Beni Run | The same |

The **✿ Cute Beni** and **✦ Realistic Beni** buttons at the bottom left switch between them. Each
version is its own folder with its own robot; the page, game and personality code in `shared/`
is the same for both, so switching is just opening the other page.

> [!TIP]
> Add `?real=0` to the realistic version's address to see its built-in shapes instead of the
> detailed ones, handy on a very slow connection.

## The model

<img src="docs/images/model-page.jpg" alt="The realistic Beni standing on its wheels with its reflection below, switches along the top, the How to use panel open on the left, colour pies down the right and the gloss, speaker and mic buttons at the bottom right" width="880">

**? How to use** at the bottom left opens a short guide to every control; ✕ or <kbd>Esc</kbd>
closes it. On a touch screen it lists the touch gestures, with a mouse the keys.

Leave it alone and it carries on by itself. Its eyes are the robot's 14 lights and change colour
with its mood. The browser console names each new mood as it changes (for example *mood: 🥺 lonely · doze*).

### Touch and keys

| Do this | And Beni |
| --- | --- |
| Move the pointer over the page | Notices you and watches you |
| Tap its head | Takes it as a pat and gets happy |
| Tap the ears, legs or body | Wobbles its ears, jumps or wiggles |
| Tap a wheel | Drives forward the way it faces, curving away from the wheel you touched (the left wheel turns it to its right, the right wheel to its left), stops, then backs up to its spot |
| Drag | Turns left and right, and glides back when you let go |
| Right-drag or Shift-drag | Moves around the floor |
| Scroll or pinch | Zooms in and out |
| <kbd>Space</kbd> | Jumps |
| <kbd>F</kbd>, or <kbd>F</kbd> with an arrow key | Flips backwards, or in that direction |
| <kbd>↓</kbd> | Crouches |
| <kbd>←</kbd> <kbd>→</kbd> | Looks left or right |
| <kbd>E</kbd> / <kbd>B</kbd> | Moves its ears / blinks |

### Switches

| Switch | What it does |
| --- | --- |
| **▶ Play runner** | Beni turns, the camera pulls back, and the page moves into Beni Run without a cut |
| **♥ Alive / Asleep** | Asleep folds Beni down, darkens its eyes and stops all reactions |
| **✦ Personality** | Off keeps Beni awake, but it only does what you tap or press |
| **〰 Flip curve** | A small graph where you shape how a flip is timed, with presets and a test button; <kbd>Esc</kbd> closes it. On computers only, as it is a mouse tool |

Three round icon buttons sit at the bottom right. Each is filled in when it is on and dim when it is
off; hover or focus one for its name.

| Button | What it does |
| --- | --- |
| **✦ Gloss** | A glossy finish instead of a matte one |
| **🔊 Speaker** | Turns its chirps and sounds on (Beni Run follows it) |
| **🎤 Mic** | Lets it react to loud noises around you |

### Colours

One picker holds every colour: the round pies down the right-hand side (in rows along the bottom
on a phone). The first two are white Beni and black Beni, then ten more palettes. The dice at the
end mixes a new palette every time you press it, built from a colour harmony and checked so the
ears always stand out from the body; it then shows the pie it made. The page always takes the
opposite shade to Beni's body, so a light Beni stands on a dark page and a dark Beni on a light one.

On your first visit Beni matches your device: with a light system setting it is black Beni on a
light page, with a dark one white Beni on a dark page. Once you pick a pie, that choice (and the
gloss, speaker and personality switches) is remembered in your browser.

If your system asks for reduced motion, Personality starts off (switch it on whenever you like),
Beni returns to place at once, a tapped wheel only turns over instead of driving, and the move into
Beni Run is short.

## Beni Run

<img src="docs/images/game.jpg" alt="Beni Run: the realistic Beni running on a blue track towards an orange cone, with a jump cue in the middle and the score at the top right" width="880">

| Keys or mouse | Touch | Action |
| --- | --- | --- |
| <kbd>↑</kbd>, <kbd>Space</kbd> or a click | Tap the top third of the screen | Jump. Hold for a full jump, let go early for a short one |
| <kbd>↓</kbd>, or a click low on the screen | Hold the bottom third | Fold flat to pass under tall bars and flying balls |
| Hold <kbd>→</kbd> | Hold the middle third | Run faster (1.6×) with a whoo from the wheels; the speed eases back when you let go |
| <kbd>P</kbd> | | Pause, and any jump goes on. The game also pauses when its window loses focus |
| <kbd>Esc</kbd> | **← 3D model** | Back to the model when you came from it, otherwise pause |
| <kbd>M</kbd> or **🔇 Sound** | **🔇 Sound** | Sound on or off. It starts the way the model page's Speaker was left |

On a phone, Beni Run plays sideways. Held upright it asks you to turn the phone, and a run in
progress waits until you do. While it waits to start (or is paused), faint guides mark the three
bands of the screen and say what each does; they fade as soon as Beni runs. Any tap starts, goes on
or runs again.

The track speeds up as the score grows. Cones and hurdles are jumped, tall bars and flying balls
are ducked, and a cue on screen tells you which.

```mermaid
stateDiagram-v2
  direction LR
  [*] --> Ready
  Ready --> Running: Space or a tap
  Running --> Running: new surface or weather
  Running --> Paused: P, Esc or focus lost
  Paused --> Running: Space or tap
  Running --> Over: Beni hits an obstacle
  Over --> Running: Space or tap
```

| Every | Changes | Cycle |
| --- | --- | --- |
| 250 points | The surface | Track → Clay → Grass |
| 1000 points | The weather | Clear → Rain → Night → Snow → Sunset |

Your best score is kept in your browser, also when you leave a run half-way.

## How it works

Each version is two static pages and its own robot, `beni-model.js`, in its own folder (`v1/`,
`v2/`). Everything else is one set of JavaScript modules in `shared/`: each page's import map
points `beni-model` at its own robot, so the same code drives both. Three.js is loaded from a CDN
through the same import map, so there is nothing to install or build. The realistic version's
`beni-model.js` also loads its detailed parts from `parts/` and places them on the same joints.

```mermaid
flowchart LR
  subgraph Pages
    I["<b>index.html</b><br/>the model page"]
    G["<b>game.html</b><br/>Beni Run"]
  end
  I --> B3["<b>beni3d.js</b><br/>scene, taps, keys,<br/>jumps and flips"]
  G --> GJ["<b>game.js</b><br/>rules, obstacles,<br/>scenery, weather"]
  B3 --> M["<b>beni-model.js</b><br/>the robot: geometry,<br/>joints, eyes"]
  GJ --> M
  B3 --> L["<b>life.js</b><br/>personality engine"]
  B3 --> FC["<b>flip-curve.js</b><br/>flip timing and its panel"]
  B3 --> RP["<b>random-palette.js</b><br/>the dice's colours"]
  B3 --> FW["<b>floor.js</b> · <b>water.js</b><br/>floor contact, reflection"]
  B3 --> E["<b>ears.js</b><br/>mic loudness"]
  B3 & GJ --> F["<b>feel.js</b><br/>synthesised sounds"]
  B3 & GJ --> H["<b>handoff.js</b><br/>the shared camera move"]
  M --> W["<b>logos.js</b><br/>wordmark"]
  I -. "keeps the game in<br/>a full-window frame" .-> G
```

| Piece | How it is done |
| --- | --- |
| **The robot** | A jointed rig. The cute version builds every part from procedural geometry; the realistic one fits detailed parts to the same joints, so every move works in both. Two-link leg kinematics keep the wheels planted however it leans, crouches or jumps |
| **The eyes** | 14 lights, the same count as the real robot, driven with patterns such as breathe, chase, sparkle and rainbow |
| **The sounds** | Short chirps and noise bursts synthesised with the Web Audio API. There are no audio files |
| **The move into the game** | Both pages draw the same Beni from the same camera along one timeline and cross-fade in the middle, so nothing jumps |

### The personality engine

`life.js` decides what Beni does next. Ten times a second it reads Beni's senses, turns changes
into events and updates its feelings. When a behaviour ends, it picks the next one.

```mermaid
flowchart LR
  S["<b>Senses</b><br/>your pointer, taps,<br/>tipping, mic loudness"] --> P["<b>Perception</b><br/>turns changes into events:<br/>someone arrived, everyone left,<br/>loud noise, picked up"]
  P --> FE["<b>Feelings</b><br/>energy, fatigue, social,<br/>curiosity, boredom<br/>→ a named emotion"]
  P -->|"reactions interrupt"| C{"<b>Choose</b>"}
  FE --> C
  C -->|"otherwise a weighted pick<br/>of 10 idle behaviours"| A["<b>Body</b><br/>eye lights, wheels and posture,<br/>jumps, flips, chirps"]
```

| Part | What it does |
| --- | --- |
| **Perception** | Notices a visitor (your pointer on the page), someone leaving, a loud noise and being tipped |
| **Feelings** | Slow drives that rise and fall over time. Events that repeat have less effect, so Beni gets used to them |
| **Choice** | Each idle behaviour, such as rest, watch, doze, look around, wiggle, play bow or zoomies, scores itself against the feelings, and one is picked at random in proportion to its score. The same one twice in a row is less likely |
| **Reactions** | A greeting, a startle, a sigh or a happy shimmy cuts in straight away, unless Beni is in the middle of something it should not drop |

> [!TIP]
> Add `?seed=1` to the address to make the engine repeatable, or `?ff=60` to live a minute
> instantly and print what Beni did to the browser console.

## Run it yourself

You need a recent Chromium-based browser (Chrome, Edge) with WebGL 2, an internet connection for
Three.js, and any static web server.

```bash
git clone https://github.com/vinaybothra/beni-3d-web.git
cd beni-3d-web
python3 -m http.server 8000
```

Then open <http://localhost:8000>. It goes on to the realistic version at `/v2/`; the cute one
is at `/v1/`. Opening `index.html` straight from the disk does not work,
because browsers only load JavaScript modules over HTTP.

### Run the tests

The smoke test serves the folder, opens the pages of both versions in headless Chromium and checks
that they load, draw, live and play without a single error or warning in the console. The lint
checks every script with ESLint's recommended rules. CI runs both. They need Node.js 20 or later.

```bash
npm ci
npx playwright install --only-shell chromium
npm run lint
npm test
```

| Check | What it proves |
| --- | --- |
| Top page opens the latest version | The address without a folder goes on to `v2/` |
| Model page loads and draws | The page, its modules and Three.js load, and the canvas has a WebGL context |
| Detailed parts load (realistic only) | The parts file is fetched and accepted |
| Flip curve panel opens, tests a flip and closes | The panel opens, runs a flip and closes on Esc |
| One colour picker | White Beni is first and picked by `?theme=light`, black Beni turns the page light, the dice mixes new colours, says it is picked and is saved |
| Gloss, speaker and mic are icon toggles | They sit in the bottom bar, have no text and report on or off with `aria-pressed` |
| Instructions open and close | How to use is hidden at first, opens, closes on Esc, and the version switch points to the other version |
| Play runner moves into the game | The move from the model page brings up the game |
| Personality engine lives by itself | Two minutes of life, played instantly, produce behaviours |
| Beni Run plays itself | A minute of self-play scores points |
| Beni Run starts on Space, speeds up on →, scores and pauses on P | The game starts from the keyboard, the score goes up, and P holds it |
| Beni Run on a touch screen | On a phone the ready screen says to tap, shows the three touch bands, starts on a tap and hides the bands while running |

Every check after the first runs once for each version, except the detailed parts check.

Screenshots of every check are written to `test-results/`.

<details>
<summary><b>Address switches for testing and screenshots</b></summary>

<br>

| Page | Switch | Effect |
| --- | --- | --- |
| Model | `?theme=light` or `dark` | White Beni or black Beni |
| Model | `?palette=N` or `random` | Start with colour palette N (0 = white Beni, 1 = black Beni), or a fresh random palette |
| Model | `?alive=0` | Start asleep |
| Model | `?still=1` | Awake, with the personality engine paused |
| Model | `?speaker=0` | Start with the speaker off |
| Model | `?person=1` | Behave as if a visitor is always there |
| Model | `?seed=N` | Repeatable personality engine |
| Model | `?rate=N` | How fast feelings drift |
| Model | `?ff=N` | Live N seconds instantly (at most 600) and log what happened to the console |
| Model | `?yaw=…&pitch=…` | The resting camera angle |
| Model (realistic) | `?real=0` | Use the built-in shapes instead of the detailed ones |
| Game | `?demo=1` | Start straight away and play by itself |
| Game | `?theme=N` | Start on surface N |
| Game | `?weather=N` | Start in weather N |
| Game | `?ff=N` | Play N seconds instantly (at most 600) and log the result to the console |

Switches from the address only change what this visit shows; your saved choices stay as they were.

</details>

## Repository layout

| Path | What it is |
| --- | --- |
| [`index.html`](index.html), [`game.html`](game.html) | Small pages that send visitors on to the latest version |
| [`v2/`](v2) | The realistic Beni (latest): its pages and robot, with its detailed parts in [`v2/parts/`](v2/parts) |
| [`v1/`](v1) | The cute Beni (the original): its pages and robot |
| [`shared/`](shared) | Everything both versions use: the page, the game, the personality engine, sounds and helpers |
| [`404.html`](404.html) | The page shown for an address that does not exist |
| [`LICENSE`](LICENSE), [`NOTICE`](NOTICE) | The MIT License for the code, and what it does not cover |
| [`tests/smoke.mjs`](tests/smoke.mjs) | The browser smoke test |
| [`eslint.config.mjs`](eslint.config.mjs) | The lint rules |
| [`docs/images/`](docs/images) | Screenshots used in this README |
| [`.github/`](.github) | CI, Dependabot, issue forms and the pull request template |

Each version folder holds `index.html` (the model page), `game.html` (Beni Run) and `beni-model.js`
(the robot itself: geometry, materials, joints, eyes and pose helpers). The rest is in `shared/`:

| File | What it is |
| --- | --- |
| `beni3d.js` | The model page: scene, colours, taps and keys, jumps, flips and driving, the move into the game |
| `random-palette.js` | The dice's colours: a new, readable palette from a colour harmony |
| `game.js` | Beni Run: rules, obstacles, scenery, weather and scoring |
| `life.js` | The personality engine |
| `flip-curve.js` | How a flip is timed, and the Flip curve panel |
| `floor.js` | Keeps Beni's lowest point on the floor in any pose |
| `water.js` | The reflection under Beni |
| `handoff.js` | The camera path and timeline shared by the move between the two pages |
| `feel.js` | Synthesised sounds |
| `ears.js` | Loudness from the microphone, for the Mic switch |
| `logos.js` | The wordmark on the body and on the game's boards |
| `fail.js` | The notice shown when a page cannot start |

## Limitations

- **Online only.** Three.js comes from a CDN, so the pages need an internet connection.
- **Chromium browsers only.** Beni 3D is built and tested in Chrome, Edge and other Chromium-based
  browsers. Safari and Firefox are not supported. Every browser on an iPhone or iPad uses Safari's engine,
  so those are not supported either.
- **WebGL 2 required.** Very old browsers and some locked-down machines cannot draw the scene; the
  page says so instead of staying blank.
- **An approximation.** Small details are simplified, and the cute version is built from photos
  and published measurements.
- **The realistic version downloads 0.5 MB of detailed parts** the first time it opens. Until they arrive,
  or if they cannot be loaded, the built-in shapes are shown.
- **Not the real robot's brain.** The personality engine is a browser version of a personality
  layer written for the robot. It does not talk, and it leaves out docking and faults.

## FAQ

<details>
<summary><b>Is this made by Mondo Robotics?</b></summary>

<br>

No. It is an independent project. Beni, the Mondo name and the wordmark belong to Mondo Robotics.

</details>

<details>
<summary><b>Does the Mic switch record me?</b></summary>

<br>

No. The browser asks for the microphone only when you turn the Mic on. `ears.js` turns the sound
into a single loudness number from 0 to 100, and nothing is recorded, stored or sent anywhere.
Turning the Mic off releases the microphone.

</details>

<details>
<summary><b>Does it work on a phone?</b></summary>

<br>

Yes, both versions. Tap the parts, drag to turn and pinch to zoom. On a phone Beni fits the width,
the switches wrap into rows so every one is in reach, the colours sit in rows along the bottom with
Gloss, Speaker and Mic beside them, and How to use opens as a short card, written for touch, that fits on the screen
without scrolling. Flip curve, a mouse tool, is left out on phones. Beni Run
plays with the phone on its side: tap the top of the screen to jump, hold the middle to speed up and
hold the bottom to fold.

</details>

<details>
<summary><b>Where are my settings and best score kept?</b></summary>

<br>

In your browser's local storage, on your device only. Clearing the site's data resets them.

</details>

<details>
<summary><b>Can I use the model in my own project?</b></summary>

<br>

The code is MIT licensed, so yes, with the license notice. The license does not cover the Beni and
Mondo names or the wordmark.

</details>

## Contributing

Bug reports, ideas and pull requests are welcome.

| If you have | Go here |
| --- | --- |
| 🐞 Something broken | [Open a bug report](https://github.com/vinaybothra/beni-3d-web/issues/new?template=bug_report.yml) |
| 💡 An idea | [Suggest a feature](https://github.com/vinaybothra/beni-3d-web/issues/new?template=feature_request.yml) |
| 💬 A question | [Start a discussion](https://github.com/vinaybothra/beni-3d-web/discussions) |
| 🔒 A security problem | [Report it privately](SECURITY.md) |

Read [CONTRIBUTING.md](CONTRIBUTING.md) before your first pull request. Everyone taking part
follows the [Code of Conduct](CODE_OF_CONDUCT.md).

## Support the project

Beni 3D is free and stays free, with no ads and no tracking. If it made you smile and you'd like
to say thanks, you can buy me a coffee. It pays for the time that goes into new moods, moves and
Beni Run levels.

<p>
<a href="https://github.com/sponsors/vinaybothra"><img alt="Sponsor on GitHub" src="https://img.shields.io/badge/Sponsor%20on%20GitHub-%E2%9D%A4-db61a2?logo=githubsponsors&logoColor=white&style=for-the-badge"></a>
<a href="https://buy.polar.sh/polar_cl_RYFwBrxlDU47v4LEdUtZPtacWpb6weADnyRZl0MqRwI"><img alt="Buy me a coffee on Polar" src="https://img.shields.io/badge/%E2%98%95%20Buy%20me%20a%20coffee-Polar-0062ff?style=for-the-badge"></a>
</p>

| Option | Best for |
| --- | --- |
| **GitHub Sponsors** | You have a GitHub account. One-off or monthly, and all of it reaches the project |
| **Polar** | No GitHub account needed. Pay by card |

Support goes to the work on this fan project. It does not go to Mondo Robotics and does not buy
anything from them.

### What's next

Ideas on the list, roughly in order. If one of them is something you would like to see, support
or a 👍 on its issue helps decide what comes first.

| Idea | What it would add |
| --- | --- |
| 🧢 **A cap for Beni** | The first accessory: a cap that sits on its head and moves with it |
| 🛡️ **Protectors** | Clip-on guards for the legs and wheels |
| 👾 **A retro runner mode** | A one-button, pixel-style take on Beni Run, in the spirit of the classic offline browser game, starring Beni |

Not in a position to give? A ⭐ on the repository, or a
[bug report](https://github.com/vinaybothra/beni-3d-web/issues/new?template=bug_report.yml)
when something looks wrong, helps just as much.

## License

The code is released under the [MIT License](LICENSE). The Beni and Mondo Robotics names and the
wordmark belong to Mondo Robotics and are not covered by it; [NOTICE](NOTICE) says so in full.

## Acknowledgements

| Project | License | What it gave this one |
| --- | --- | --- |
| [Three.js](https://threejs.org/) | MIT | The 3D engine, loaded from a CDN |
| [Playwright](https://playwright.dev/) | Apache-2.0 | Runs the browser smoke test |

Beni 3D is listed in [awesome-beni](https://github.com/Mondo-Robotics/awesome-beni), a curated
list of open-source projects around the Beni robot.

---

<sub>This project is not affiliated with or endorsed by Mondo Robotics.</sub>
