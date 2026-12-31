# Koro Koro Table

A 3D marble run on a wooden table. Join tracks, lifts, launchers, clear pipes and dominoes, then let one marble set it all off.

- **Stages:** 28 puzzles that teach the parts
- **Free table:** every part, no rules, a normal or big table, save and swap machines
- **Marble race:** lap courses of 1 to 3 minutes, and long one-way courses
- **Marble shelf:** 24 marbles to win, each with its own weight, bounce, glide and grip

## Run it

It is plain HTML and JavaScript with no build step, but it needs a web server:

    npm start

Then open http://localhost:8000. It also works on GitHub Pages, served from the root of the main branch.
Outside Claude, progress is saved in the browser only.

## Look around

Drag to slide the table. Tap a spot to go there. Pinch or scroll to zoom. The round buttons zoom, turn and show everything.
While marbles roll, tap one to follow it. On a keyboard: arrows slide, `+` `-` zoom, `,` `.` turn, `Home` shows everything.

## Files

| Path | What it holds |
|---|---|
| `js/parts.js` | Every part: shape, joints, colliders, behaviour |
| `js/sim.js` | Physics |
| `js/levels.js` | Stages, race courses, ready-made machines |
| `js/marbles.js` | The marbles and how to win them |
| `js/look.js` | Materials, lighting, the room |
| `js/sound.js` | Sound effects and music, made in the browser |
| `js/main.js` | Screens, building, racing, saving |
| `vendor/` | three.js and Rapier, with their licences |
| `tests/` | Simulated runs of every stage and course |

## Test

    npm install
    npm test
