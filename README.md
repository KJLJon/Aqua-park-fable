# Aqua Park Fable 🌊

A mobile-first 3D water slide racing game — race 12 rivals down a twisting
flume, jump the gap, and risk the shortcut. Built as an offline-capable
Progressive Web App with Three.js. No servers, no accounts, no analytics:
everything runs and is stored in your browser.

## Play

- **Mobile:** thumb joystick (bottom-left) to steer, big **JUMP** button
  (bottom-right). Works in portrait and landscape. Left-handed layout in
  settings.
- **Desktop:** `A`/`D` or arrow keys to steer, `Space` to jump, `Esc`/`P` to
  pause.
- **Goal:** finish first. Watch for the yellow arrow — jump left off the
  green kicker to hit the shortcut slide. Miss it and you're swimming.
- **Practice mode:** falling respawns you at the last checkpoint instead of
  ending your run.

## Features

- 13 racers (you + 12 AI) with personalities: skill, risk appetite and
  aggression drive steering lines, overtakes, shortcut decisions and the
  occasional botched jump.
- Original track: 3+ banked turns, 2 launch ramps, a jumpable gap and a
  shortcut branch that rejoins before the finish.
- Procedural characters built from primitives with shared geometry/materials,
  palette + accessory cosmetics (goggles, cap, float ring) and simple
  local unlocks.
- Track-constraint movement model (no rigidbody physics): racers live in
  `(s, u)` track coordinates with an analytic gutter surface — stable at
  any frame rate, validated by a headless race simulator (`npm run sim`).
- Adaptive quality: pixel-ratio caps, optional shadows + bloom, dynamic
  resolution in Auto mode. Splash particles, speed trail, chase camera with
  orientation-aware FOV.
- PWA: manifest + build-time-generated service worker precaches the app
  shell, so it loads offline after the first visit. The worker is registered
  with a **relative scope**, so it never collides with other PWAs hosted on
  the same GitHub Pages origin.
- Storage: `localStorage` only — settings, best time, last cosmetics,
  unlocks.

## Develop

```bash
npm install
npm run dev      # local dev server
npm run sim      # headless gameplay regression (13-racer races, no DOM)
npm run build    # production build into dist/ (also emits sw.js)
npm run preview  # serve the production build
npm run icons    # regenerate public/icons/*.png (procedural, no deps)
```

## Deploy to GitHub Pages

The Vite config uses `base: './'`, so the build works from **any** subpath
(`https://<user>.github.io/<repo>/`) without configuration.

1. Repo Settings → Pages → Source: **GitHub Actions**.
2. Push to `main` — `.github/workflows/deploy.yml` runs the headless sim,
   builds, and deploys.

## Architecture notes

- `src/game/track.js` — centerline spline sampled into frames (position,
  tangent, banked right/up, curvature); analytic parabolic cross-section
  doubles as both the rendered mesh profile and the collision surface.
- `src/game/racer.js` — state machine: `sliding → airborne → falling →
  finished/out`. Landing checks project the world position onto candidate
  tracks each frame, which is how the shortcut catch works.
- `src/game/racecore.js` — DOM-free world + race stepping shared by the
  game and `scripts/sim.mjs`.
- `src/game/ai.js` — seeded, deterministic NPC brains.
- `vite.config.js` — inline plugin that walks `dist/` after build and emits
  a versioned precache service worker.
