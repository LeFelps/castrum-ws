# Castrum WS

Standalone desktop **Strudel** music workstation built with Electron, React 19, TypeScript, Tailwind v4, and `@strudel/web`.

## Highlights
- **General-purpose multi-layer Strudel DAW** with opt-in **Adaptive / Dynamic Layers** mode per track
- **Git-friendly project folders on disk** (`castrum-project.json` + one `tracks/<id>.track.json` per track)
- **100% offline bundled drum & melodic sample banks** + custom local `.wav`/`.ogg` sample import (one-shot & pitched chromatic)
- **WebAudio Master Bus** (3-band EQ, tape warmth, glue compressor, `-0.3 dBFS` safety limiter, stereo meter)
- **Dedicated per-layer Superdough Orbits + Web Worker clock** for rock-solid, zero-dropped-beat playback & smooth adaptive fades
- **Grid-Slot & Sub-Section Pattern Studio** with selectable density, implicit empty slots, and `@dnd-kit` drag-and-drop
- **Cycle-exact seamless audio export** (`.ogg` / `.wav` stems + full stereo mix + `soundtrack-manifest.json`)

## Development
```bash
pnpm install
pnpm dev
```

## App icon

Edit `src/assets/castrum.svg` to change the Rounded Grid mark. Run `python3 scripts/generate-icons.py` with Pillow and `rsvg-convert` installed to refresh the SVG favicon, Electron PNG, Windows ICO and macOS ICNS in `build/`. These exports are checked in, so normal builds need no icon tools.

## Scripts
- `pnpm dev` — Launch Electron + Vite dev server with hot reload
- `pnpm typecheck` — Run TypeScript typechecks across main, preload, and renderer
- `pnpm test` — Run Vitest unit & integration test suite
- `pnpm build` — Build Electron main, preload, and renderer bundles

See [PLAN.md](./PLAN.md) for full architecture and roadmap details.
