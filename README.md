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

Edit `src/assets/castrum.svg` to change the Rounded Grid mark. Run `python3 scripts/generate-icons.py` with Pillow and `rsvg-convert` installed to refresh the SVG favicon, Electron PNG, Linux launcher icons, Windows ICO and macOS ICNS in `build/`. These exports are checked in, so normal builds need no icon tools.

## Scripts
- `pnpm dev` — Launch Electron + Vite dev server with hot reload
- `pnpm typecheck` — Run TypeScript typechecks across main, preload, and renderer
- `pnpm test` — Run Vitest unit & integration test suite
- `pnpm build` — Build Electron main, preload, and renderer bundles

See [PLAN.md](./PLAN.md) for full architecture and roadmap details.

## Desktop packages

Run `pnpm build`, `npm ci --prefix scripts/packaging`, then `node scripts/packaging/build.cjs` from the repository root. The package for the current platform appears in `release/`. Packaging tools have a separate lockfile so they can build existing tags.

To publish, create a GitHub release matching the app version and run **Desktop packages** from Actions on `main` with the release tag. It builds the tagged source for Linux (x64 AppImage), Windows (x64 NSIS installer), and macOS (Apple Silicon DMG), then attaches the packages and SHA256SUMS without replacing existing assets. No publisher certificates are configured. Export features that use FFmpeg need `ffmpeg` and `ffprobe` on the app's PATH.

## Desktop updates

Open **Preferences → Updates** to choose Stable or Nightly. Stable follows the latest public release. Nightly follows experimental builds from `main`. Back up your projects before trying Nightly. Switching back can install an older stable version.

Installed builds check at launch and every six hours. Windows and Linux AppImage download updates in the background. Choose **Restart and install** when ready. Unsaved tracks trigger the usual save prompt. Unsigned macOS builds offer the DMG download instead. Development builds skip network checks. Users of v0.1.0 need to install an updater-enabled release manually once.

The **Desktop packages** workflow publishes the platform update manifests alongside each stable release. At 04:17 UTC it checks for changes on `main` and refreshes the rolling `nightly` prerelease if needed. To build it manually, run the workflow on `main` with tag `nightly`. The build uses the next patch version plus `-nightly.<run number>` without modifying the version on `main`.

## License

Castrum WS is free software licensed under the [GNU Affero General Public License, version 3 or later](LICENSE) (`AGPL-3.0-or-later`), the same license as [Strudel](https://codeberg.org/uzu/strudel).

The [built-in sample banks](resources/samples/THIRD_PARTY_LICENSES.md) are released under CC0 1.0. Third-party dependencies retain their respective licenses.
