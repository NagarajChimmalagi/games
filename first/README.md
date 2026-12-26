# Shadow Fold: Paper & Light

A cozy HTML5 papercraft puzzle game (vanilla JS ES modules, Canvas 2D, Web Audio). Fold paper sheets to redirect light beams, light every lantern, avoid moon moths, and earn Sun Drops.

## Run locally

ES modules must be served over HTTP (not `file://`).

```bash
npm run dev
# open the printed URL (default http://localhost:5173)
```

## Test

```bash
npm test
```

## Project structure

- `index.html` - shell/markup, CrazyGames SDK v3 script tag.
- `style.css` - UI styling.
- `server.mjs` - small local static server.
- `src/main.js` - composition root (wires modules, game flow).
- `src/core/` - `events.js`, `EventBus.js`, `GameStateStore.js`.
- `src/engine/` - pure deterministic logic: `ColorMix.js`, `RaycasterEngine.js`, `LevelSolver.js`.
- `src/data/` - `LevelCatalog.js` (handcrafted levels), `StorybookCatalog.js`.
- `src/services/` - `PlatformBridge.js` (CrazyGames SDK / local fallback / ads / save).
- `src/audio/` - `SynthAudioEngine.js` (procedural Web Audio).
- `src/input/` - `InputController.js`.
- `src/render/` - canvas rendering (`CanvasRenderer.js`, artists).
- `src/ui/` - `UiController.js`.
- `assets/` - CrazyGames logos.

## How to play

- Click/tap a paper sheet to fold or unfold it.
- Mirrors redirect beams, tinted glass filters color, splitters split beams, opaque sheets block light.
- Light all lanterns with the required colors.
- Avoid moon moth hazards.
- Earn Sun Drops (first clear + first 3-star bonus). Replays do not farm Sun Drops.
- Master rooms unlock by stars (30★ up to 45★ for Endless).

## Storybook themes

- Buy landmarks with Sun Drops in the Pop-Up Storybook.
- On an owned landmark, click **Use theme** to apply its background tint, ambient animation, and music tune.
- Click again to return to default.

## CrazyGames / QA notes

- SDK: `https://sdk.crazygames.com/crazygames-sdk-v3.js` is included in `<head>` before game code.
- Portal mute: `?muteAudio=true` forces mute (in-game mute toggle locked).
- Ad debug:
  - `?simulateAdError=1` simulates ad error/unfilled.
  - `?adblock=1` simulates adblock.
  - `?cgSdk=1` forces SDK path on localhost.
- Local fallback (no SDK): gameplay works, saves to localStorage, ads are mocked.
- Save key: `shadow-fold-paper-light-save-v1` (localStorage + CrazyGames cloud when SDK is active).
- No external links, no custom fullscreen button, no site-lock/hostname check.
- Game starts directly in gameplay (Level 1 / resume playable room).

## Upload

Upload the project folder contents (keep relative paths, including `assets/`).
