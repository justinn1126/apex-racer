# Development status

## Branches
- `main`: stable and playable. GitHub Pages deploys it only after the tests pass. Never push unfinished work here.
- `development`: all new work and frequent backups.

## Workflow
1. Work on `development`, commit and push after each meaningful step.
2. Run `npm install && npm test` (first time also `npx playwright install chromium`).
3. Only when everything passes, merge into `main`, run the tests again and push.
4. Update this file, `CHANGELOG.md` and `TODO.md`. The latest commit is `git log -1`.

## Architecture
Plain ES modules and three.js 0.170.0 bundled at the repository root; no build step.
- `src/main.js` game loop, modes, camera, HUD
- `src/car.js` car bodies, Original handling, computer drivers; `src/sim.js` Sim handling
- `src/garage.js` car list and tuning; `src/drag.js` drag racing
- `src/tracks.js` circuits; `src/parkway.js` + `src/hhp-data.js` Henry Hudson Parkway; `src/skyline.js` the distant skyline; `src/nyc-scenery.js` mapped buildings, water, parks, ramps (data `src/nyc-geo.js`, made by `tools/build-geo.py`); `src/nyc-traffic.js`
- `src/inwood.js` Inwood free roam (data `src/inwood-geo.js`, made by `tools/build-inwood.py` from the downloads of `inwood.html` and `inwood-names.html`). Gaps: flat ground, no traffic or pedestrians, most road widths and all storefront designs estimated.
- `src/weather.js`, `src/render.js`, `src/effects.js`, `src/cockpit.js`, `src/audio.js`, `src/input.js`, `src/menu.js`, `src/save.js`

## Decisions
- Original handling is the owner's preferred default. Tuning at stock must leave it unchanged (unit test).
- Parkway shape is 1:1 from OpenStreetMap (ODbL, keep the credit). Heights, scenery and landmarks are approximations.
- No asset files: graphics and sound are generated in code.

## Limits
WebGL has no hardware ray tracing or true global illumination. Frame rate on real devices and how the audio sounds have not been checked by a person.

## Open reports
- 2026-12-30: black screen on opening the game. A start-up error message was added to find the cause.
- 2026-12-31: on Xbox One X (Edge) the message showed "Error creating WebGL context". The game now retries with lighter graphics settings (73c66f3). Tested headless by refusing the first request; not yet confirmed on the console.

## Next task
See the first item in `TODO.md`.
