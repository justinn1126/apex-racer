# Apex Racer

3D arcade racing: three circuits, five rivals, drifting and nitro, championship, time trial with ghost, ten cars with different bodies, MPH speedometer and tuning.

## Run
Host the folder on any web server (GitHub Pages works), or run `python -m http.server` and open http://localhost:8000.

## Controls
Xbox: left stick steer, RT gas, LT brake, A/X drift, B/RB nitro, Y camera, View reset, Menu pause.
Keyboard: arrows/WASD, Space drift, Shift nitro, C camera, R reset, P pause.
Touch: on-screen buttons.

## Sim handling
Off by default; turn it on in Settings. Tyre slip model with weight transfer and downforce, engine and six-speed gearbox (natural, turbo, supercharged), traction control, ABS, stability control, tyre and water temperature, tuning parts, cockpit view with working mirror and gauges. The original handling is the default. Gears: Q/E or LB/RB. Lights: L or D-pad left.
Visual effects: tyre smoke, skid marks, rain spray, barrier sparks, moving clouds and crash damage (can be turned off in Settings).

## Audio
All sound is synthesised: layered engine and exhaust that follow RPM (a different voice per car), turbo spool and blow-off, supercharger whine, gear shifts, tyre squeal, brakes, kerb and suspension knocks, road surface, wind, rain, muffled cockpit sound, and Doppler with stereo panning for rivals.

## Weather and graphics
Settings, Weather: Track, Dynamic, Clear, Rain or Snow. Rain darkens the road, forms puddles and lengthens braking; snow cuts grip further. HDR rendering with screen-space reflections, ambient occlusion, height fog with sun scattering, light shafts, a sky-driven environment map and drops on the windscreen. WebGL has no hardware ray tracing or true real-time global illumination, so these are screen-space and image-based approximations.

## Drag racing
1/8, 1/4, 1/2 and 1 mile against one rival, with a starting tree, launch revs, shift timing (E, RB or SHIFT), trap speed, reaction time and best times.

## Inwood Free Roam

Drive the mapped streets of Inwood from the main menu, or take the Dyckman Street exit from the parkway (northbound Free Drive). Street layout, building heights and place names come from OpenStreetMap; rebuild the data with `python3 tools/build-inwood.py inwood-map.json inwood-names.json`.

## Henry Hudson Parkway
The real route in both directions at 1:1 length (about 12 miles, from near West 53rd Street to the Bronx), as a race or free drive. The road shape comes from OpenStreetMap: map data © OpenStreetMap contributors, available under the [ODbL](https://www.openstreetmap.org/copyright). `src/hhp-data.js` is derived from it and carries the same licence. Heights, scenery and landmarks are approximations; road width is widened for racing.
