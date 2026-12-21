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

## Local Git history

In a standalone project folder, choose **Enable Git** in the project overview. Confirm your author name and email to save the first commit on `main`. Git is bundled. This works offline and uploads nothing.

**Save & Commit** (Ctrl/Cmd+S) records the whole project, including changes to samples and patterns already written to disk. Unchanged saves skip the commit. Projects without Git keep their usual track saves. Castrum leaves existing repositories and projects nested inside other repositories alone.

Use any Git client to inspect history. Finish any external merge or staged commit before saving in Castrum. If a commit fails after saving, the files remain on disk and you can retry. Absolute export destinations stay local. The generated README and .gitignore preserve text outside their Castrum sections.

## Share a private project

Choose **Share** after enabling Git. Sign in, review the outgoing history, then **Create & Publish** or connect a compatible private repository. Invite collaborators and copy the link. An invited musician accepts the GitHub invitation and uses **Add from GitHub** in the launcher. The project is downloaded into a fresh folder. Personal repositories support editors only. Organization repositories can also support viewers.

- **Ctrl/Cmd+Shift+G** opens Source Control. Select **History** to preview, tag, restore or undo a merge. Restores create new commits.
- **Ctrl/Cmd+Shift+P** opens the publication review. Publish explicitly after each merge. Branches and tags are published separately.
- **Ctrl/Cmd+Shift+L** opens Pull. Fetch checks for changes in the background. Pull applies them after confirmation. Resolve conflicts by choosing a version or keeping both when offered.
- If another Git client changes the working files, use **Reload from disk**. Pending track edits stay in memory. Check those edits before saving.
- Shared revisions must contain only portable Castrum files. Enabled raw JavaScript layers are blocked in shared revisions and history previews. Audio uses ordinary Git blobs, with a 100 MiB limit per file. Publishing includes historical files, commit names and email addresses.

### GitHub sign-in setup

Castrum ships with its public GitHub OAuth client ID. Choose **Sign in with GitHub** and enter the displayed code in your browser. For a custom OAuth app, enable device flow and override `CASTRUM_GITHUB_CLIENT_ID` at build or launch time, or set the same repository variable for desktop package builds. Never provide a client secret. The app requests `repo` and `read:org`. Tokens use Electron safe storage when an encrypted backend is available and otherwise remain in memory for the session. Sign out clears the local token. Disconnect removes the project remote and keeps both copies of the repository.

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
