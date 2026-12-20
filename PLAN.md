# Castrum WS — Standalone Architecture & Implementation Plan

> **Target repository:** `/home/fellcor/Projects/apps/castrum-ws`  
> **Origin codebase:** `/home/fellcor/Projects/games/catapimbas!/tools/music-workstation` (~14.8k LOC React + Vite + `@strudel/web`)  
> **Scope:** Standalone Electron desktop Strudel workstation (`castrum-ws`) + Catapimbas! soundtrack project migration & stem/manifest export contract. *(Godot's `AudioManager` adaptive BGM player implementation is intentionally out of scope and deferred to a separate plan.)*

---

## 1. Locked Design Decisions

| Area | Decision |
|---|---|
| **Product Identity** | **General-purpose Strudel music workstation** (standard multi-layer tracks first); **Adaptive / Dynamic Layers** is an opt-in per-track mode. |
| **Desktop Runtime** | **Electron** (`electron-vite` + React 19 + TypeScript 5.8 + Tailwind v4 + shadcn/ui + Zustand + `@strudel/web`) with strict `contextIsolation` and a typed `window.castrum` IPC bridge. System `ffmpeg` and `ffprobe` are confirmed available (`/usr/bin/ffmpeg`, `/usr/bin/ffprobe`). |
| **Storage & Persistence** | Git-friendly **project folders on disk** (`castrum-project.json` + one `tracks/<id>.track.json` per track + `patterns/library.json` + `samples/`). **Explicit `Ctrl+S` save** with dirty indicator, unsaved-changes close/switch guard, and crash-recovery temp backups in `.castrum-cache/recovery/`. Zero Catapimbas data inside `castrum-ws`. |
| **Track Organization** | Project-defined **groups/collections** + freeform **tags** + a **Key/Value custom metadata panel** in Track Settings. |
| **Sound Engine & Sample Scope** | 1. **Bundled offline drum banks** (TR-909, TR-808, TR-707, LinnDrum, SpaceDrum + curated extras like TR-606 / Oberheim DMX) + **lightweight offline melodic multisample pack** (Piano, Chamber Strings, Pastoral Flute, Plucked Harp, Bass, Glass Celesta/Bells).<br>2. **Custom project sample import** (`.wav`/`.ogg`) usable as both **one-shot drums/SFX** and **pitched chromatic instruments** (configurable `rootNote`).<br>3. **Expanded per-layer synth shaping** (full ADSR `attack`/`decay`/`sustain`/`release`, unison/chorus width, sub-oscillator blend, plus optional "All Strudel Synths / Banks" toggle).<br>4. **Master Bus Strip** wired into `SuperdoughOutput.destinationGain` (3-band EQ, tape warmth saturation, glue compressor, `-0.3 dBFS` safety limiter, stereo peak/RMS meter). |
| **Playback Reliability (Sequence Fix)** | Eliminate random skipped beats in Sequence/Adaptive mode via **dedicated WebAudio Orbits per layer** (audio-thread `GainNode` fades/mutes, zero `.mask(__wsActive)` signal hacks), an **off-main-thread Web Worker scheduler clock** with generous lookahead, and **zero-rerender transient playback state** for clocks/meters/waveforms. |
| **Pattern Studio Bar Builder & DnD Rework** | 1. Replace all fragile hand-rolled HTML5 Drag-and-Drop across the entire app with **`@dnd-kit/core` + `@dnd-kit/sortable`**.<br>2. Redesign Pattern Studio bars around a **Grid-Slot & Sub-section Bar Builder**: divide a bar into beat/custom sub-sections with **selectable local density (`N` nodes)**, implicit empty slots (no manual `~` rest spam), one-click/paint node assignment, drag-to-hold sustain, and clean minimal Strudel mini-notation compilation. |
| **Transport, Adaptive UX & Ergonomics** | Bar:beat counter, **A–B bar-range loop auditioning**, **quick track switcher (`Ctrl+K`)**, **one-click loop-seam preview**, **Undo/Redo** (coalesced knob drags), and **DAW keyboard shortcuts**. Adaptive Mode uses a collapsible **Visual Intensity Bar** in the footer (`0–100%` scrub slider with layer unlock markers + live fade meters) and per-layer stage drawers. WebMIDI & audio-device picker deferred to v2. |
| **Audio Export & Mixing Contract** | **Formats (v1):** Cycle-exact seamless **`.ogg` Vorbis stems** + optional **`.wav` stems** + optional **full stereo mix (`.ogg` / `.wav` / `.mp3`)** + **`soundtrack-manifest.json`**.<br>**Mixing & Determinism:** 2-pass reverb/delay tail-wrap slice (`[loopBars .. 2*loopBars]`), identical `sampleCount` across all stems, baked layer mix gain + `-0.3 dBFS` safety ceiling + clipping report (full mix runs through full Master Bus; individual stems bypass cross-stem glue pumping by default so simultaneous Godot playback sums cleanly), deterministic cycle-seeded render for probabilistic FX. |
| **Catapimbas! Migration & Cutover** | Migrate all 11 tracks directly from `game-tracks.ts` (no unsaved `localhost:5174` edits) into **`catapimbas!/audio/soundtrack/`** (with a **`.gdignore`** so Godot ignores source JSONs/samples); export stems + manifest to **`catapimbas!/assets/audio/music/`**. Keep `catapimbas!/tools/music-workstation` intact until full feature parity is verified, then delete it. |

---

## 2. What Must Be Removed (Game Coupling & Prototype Debt)

Everything below currently lives inside `catapimbas!/tools/music-workstation` and is **stripped out** of `castrum-ws`:

1. **All hardcoded Catapimbas seed data**:
   - Delete `src/data/game-tracks.ts` (1,217 lines of hardcoded Catapimbas suites). These migrate into `catapimbas!/audio/soundtrack/tracks/*.track.json`.
2. **Hardcoded game taxonomy & lore fields**:
   - Remove `TrackCategory = "tower_section" | "boss_finale" | "hub_encounter" | "menu_story"` and `CATEGORY_META`.
   - Remove `gameContext` and `loreHook` from `TrackDocument` (replaced by generic `description`, `tags`, `groupId`, and extensible `metadata: Record<string, string>`).
   - Remove `simulatedOrbChargePct` from `PlaybackStatus` and `"Orb XX%"` / `"Boss Mix"` game-specific copy.
3. **Browser `localStorage` as primary database & legacy migrations**:
   - Remove `catapimbas.music-workstation.tracks.v2`, `LEGACY_STORAGE_KEY`, and `repairBurahLayer2Mishap` from `src/lib/storage.ts`.
   - Keep Electron `userData` strictly for app preferences (recent project paths, window bounds, master monitoring volume, UI layout) — never musical source data.
4. **Game-specific naming & copy**:
   - Strip Catapimbas/Frieren/Undertale/Risk-of-Rain branding from `index.html`, `package.json`, `README.md`, dialogs, `curated-options.ts` (`tower_flute`, `arcane_bell`, `ror_lead` → generic musical IDs with `LEGACY_INSTRUMENT_ALIASES` on import), and `help-docs.ts`.
5. **Runtime dependency on live GitHub raw URLs**:
   - Remove the uncached runtime fetch of `https://raw.githubusercontent.com/felixroos/dough-samples/main/tidal-drum-machines.json` as the primary sample source. All built-in banks work 100% offline.
6. **Hand-rolled HTML5 Drag-and-Drop & `.mask(__wsActive)` Sequence Signal Hacks**:
   - Remove all native `draggable`/`onDragStart`/`onDragOver`/`onDrop`/`dragPayloadRef` code and remove `.mask(__wsActive)` / `.gain(__wsGain)` signal wrappers in favor of `@dnd-kit` and native per-layer WebAudio Orbits.

---

## 3. Core Technical & UX Redesigns

### 3.1 Fixing Sequence Playback (Eliminating Random Skipped Beats)

**Diagnosed root causes in `tools/music-workstation`:**
1. **Main-thread scheduler starvation (`skip query: too late`)**: Strudel's default `Cyclist` (`zyklus.mjs`) runs `setInterval(onTick, 100)` on the main thread with a tight `0.1s` lookahead (`latency: 0.1`). Meanwhile, `playFullSequence` ran a `100ms` `setInterval` emitting React state every `240ms`, re-rendering `App` → `WorkstationView` → all 5 `LayerEditorCard`s (1,500+ lines each) and 5 `TrackWaveform`s. Whenever a render tick stalled the main thread past `phase`, `Cyclist` dropped the entire tick silently.
2. **JS-side `.mask(__wsActive)` / `.gain(__wsGain)` gating**: Evaluating continuous `signal()` masks inside Strudel's JS pattern query loop cannot smoothly fade already-ringing notes, adds per-event query overhead, and creates dropped hits around transition boundaries.
3. **Shared Orbit 0 & polyphony pressure**: All layers shared Orbit 0 with default `maxPolyphony = 128`, causing voice contention when dense layers stacked.

**Rock-solid replacement in `castrum-ws`:**
1. **Dedicated Superdough Orbit per Layer (`.orbit(idx + 1)`)**:
   - `superdough/superdoughoutput.mjs` creates an independent `Orbit` (`summingNode` + dedicated reverb/delay + stereo `output: GainNode`) per orbit index.
   - All live layers run continuously on their own orbit; **Mute, Solo, Sequence Escalation, and Adaptive Intensity Scrubbing** modulate `controller.getOrbit(idx + 1).output.gain.setTargetAtTime(targetGain, ctx.currentTime, 0.035)` directly on the native C++ WebAudio audio thread!
   - Zero `.mask(__wsActive)` / `.gain(__wsGain)` signal hacks, zero mid-sequence Strudel re-evaluation, zero beat drops, and glitch-free real-time swells even across sustained chords.
2. **Off-Main-Thread Web Worker Scheduler Clock + Headroom**:
   - Drive `Cyclist` (`setInterval` / `clearInterval` options in `Cyclist` / `createClock`) from a dedicated **Web Worker** timer so Chromium background/DOM throttling never delays audio lookahead ticks.
   - Increase lookahead/overlap gently (`latency: 0.15`, `overlap: 0.15`) and raise `setMaxPolyphony(256)`.
3. **Zero-Rerender Playback Telemetry**:
   - Store high-frequency playback values (elapsed time, current cycle, bar:beat, per-layer fade gain, waveform buffers, master peak L/R) in a transient ref/store read via `requestAnimationFrame` in leaf components (`TransportFooter`, `AdaptiveIntensityBar`, `TrackWaveform`, `MasterMeter`) — **never** triggering full-tree React re-renders during playback.

### 3.2 Complete Drag-and-Drop Rework (`@dnd-kit`)

Replace every hand-rolled HTML5 drag-and-drop interaction with **`@dnd-kit/core` + `@dnd-kit/sortable` + `@dnd-kit/utilities`**:
- **PointerSensor with `activationConstraint: { distance: 5 }`**: Clicks and knob turns never misfire as drags.
- **Smooth `<DragOverlay>` previews**: Crisp floating badges/cards rendered in a top-level portal (zero clipped native browser drag ghosts).
- **Consistent DnD surfaces**:
  1. **Workstation Layer Rack**: Sortable vertical reordering of layers via dedicated grip handles (`verticalListSortingStrategy`).
  2. **Pattern Studio Sections/Lanes**: Sortable reordering of bars/lanes + clean drop onto combine-mode tabs (`Bars`, `Stack`, `Chain`).
  3. **Pattern Studio Toolbox → Grid Slots & Slot ↔ Slot**: Drag tokens from Toolbox onto any bar slot, drag a node from one slot to another (move or swap — without shifting neighboring slots' timing!), and drag the right edge of a melodic node to **extend/hold (`_`)** across consecutive slots.
- **Escape-to-cancel & accessible keyboard sorting** out of the box.

### 3.3 Pattern Studio Redesign: Grid-Slot & Sub-Section Bar Builder

Instead of forcing users to insert dozens of manual `~` Rest blocks into a flat flex list (where adding or removing one block shifts every other note's timing):

1. **Bar Sub-sections with Selectable Local Density (`N` nodes)**:
   - Each bar/lane is modeled as an ordered list of **Bar Sub-sections (`BarDivision[]`)** — defaulting to **4 Beat Sub-sections** (or **1 whole bar** with selectable density `4`, `8`, `12`, `16`, or custom `1..32`).
   - Each sub-section has its own **local density `steps` (`1, 2, 3, 4, 6, 8`)** and **weight (`1, 2, 3, 4` beats)**:
     - Example: Beat 1 (`steps: 1`) = `[bd]`, Beat 2 (`steps: 1`) = `[sd]`, Beat 3 (`steps: 4`) = `[~ bd hh ~]`, Beat 4 (`steps: 2`) = `[sd rim]`.
   - **Implicit Empty Slots**: Unassigned slots are visually subtle clickable grid cells that represent silence (`~`) automatically — **zero manual rest-block clutter**.
   - **Quick Split / Merge / Density Controls**: Each sub-section header has a compact density pill (`1`, `2`, `3`, `4`, `6`, `8`) plus `Split` / `Merge` actions so you can dial in 16th-note fills or triplets *only* on the beat that needs them while keeping the rest of the bar clean.
2. **Fast Assignment & Editing Interactions**:
   - **Active Brush / Click-to-Place**: Clicking any Toolbox item selects & auditions it as the active brush; **left-clicking** (or click-drag painting) any empty slot assigns it immediately; **right-clicking** clears the slot back to empty.
   - **Drag-to-Sustain (Melodic Mode)**: Drag the right handle of a note/chord across adjacent empty slots to hold (`_`) its duration cleanly without inserting manual hold tokens.
   - **Per-Node Inspector Popover**: Clicking a placed node (or pressing `I`) opens its non-blocking inspector for velocity, pan, filter tone, timing drift, pitch bend, delay/reverb throw, reverse, and sparkle.
   - **Freeform Mini-Notation Fallback**: Complex imported patterns that cannot be represented losslessly on a fixed grid (e.g., nested Euclidean polyrhythms) gracefully open in a "Freeform / Token" lane mode or offer a 1-click "Quantize to Grid" helper — preserving 100% round-trip compatibility with existing Catapimbas tracks!
3. **Minimal, Human-Clean Strudel Compilation**:
   - A 4-beat bar with `Beat 1 (1): bd`, `Beat 2 (1): sd`, `Beat 3 (2): [~ bd]`, `Beat 4 (1): sd` compiles directly to:
     ```
     bd sd [~ bd] sd
     ```
   - Sub-sections with uniform density collapse cleanly without redundant nested brackets or trailing `~` spam.

### 3.4 Sound Richness, Master Bus & Offline Sample Architecture

1. **Master Bus WebAudio Chain (`src/audio/master-bus.ts`)**:
   - Spliced directly between `SuperdoughOutput.destinationGain` and `audioContext.destination` (verified in `superdough/superdoughoutput.mjs`):
     `destinationGain → LowShelf (110 Hz) → MidPeak (1.2 kHz) → HighShelf (7.5 kHz) → TapeWarmth WaveShaper (2x oversample) → Glue DynamicsCompressor → Safety Limiter (-0.3 dBFS, 20:1) → L/R Stereo Peak/RMS Analyser → destination`.
   - Configured per track in `track.masterBus` (neutral defaults on migrated tracks so original mixes remain faithful until enhanced).
2. **Expanded Per-Layer Synth Shaping**:
   - Full ADSR: `attack`, `decay` (`.decay()`), `sustain` (`.sustain()`), `release`.
   - `unison` (`0..1` → subtle detune/chorus stereo width) and `subOsc` (`0..0.8` → `-12` semitone sine sub layer stacked cleanly with the voice).
   - Keep all 17 curated voices (renamed by sonic identity + `LEGACY_INSTRUMENT_ALIASES` for Catapimbas compatibility) + add a **"All Strudel Synths / Banks"** toggle for power users.
3. **Offline Bundled Samples (`resources/samples/`)**:
   - Served via Electron custom privileged protocol `castrum-media://builtin/...` (with CORS + HTTP Range support):
     - **Drum Banks**: Offline copies of `RolandTR909`, `RolandTR808`, `AkaiLinn`, `RolandTR707`, `ViscoSpaceDrum` + curated extras (`RolandTR606`, `OberheimDMX`) + WebAudio synth drum fallback.
     - **Lightweight Melodic Multisample Pack (~15–25 MB `.ogg`, CC0/MIT)**: Pitched multisamples every 3–4 semitones for `sf_piano` (Acoustic Piano), `sf_strings` (Chamber Strings), `sf_flute` (Pastoral Flute), `sf_harp` (Plucked Harp), `sf_bass` (Acoustic/Electric Bass), and `sf_celesta` (Glass Bells/Celesta). Document all attributions in `resources/samples/THIRD_PARTY_LICENSES.md`.
4. **Custom Project Samples (`<project>/samples/`)**:
   - Served via `castrum-media://project/<relative-path>`.
   - Stored in `samples/manifest.json` with two modes:
     - `kind: "oneshot"` → registered as `{ [id]: "castrum-media://project/..." }` for `s("my_hit")`.
     - `kind: "chromatic"` with `rootNote` (default `"c4"`) → registered as `{ [id]: { [rootNote]: "castrum-media://project/..." } }` so Strudel pitch-shifts across the keyboard via `note("d4 f4 a4").s("my_chime")`.

### 3.5 Transport, Adaptive Mode UX & Persistence Details

- **Standard Track Mode (Default)**:
  - Transport Footer shows: **Play / Stop**, **Bar:Beat counter** (`01:1`), **A–B Loop Bar Range** toggle (`Bars 1..4` via Strudel `.zoom()`), **Loop-Seam Audition**, **BPM**, **Musical Key**, **Loop Length (bars)**, **Master Bus** popover + stereo L/R meter, and **Master Volume**.
  - **Quick Switcher (`Ctrl+K`)**: Fuzzy modal to jump between tracks, filter by group/tag, or trigger actions (Export, New Track, Toggle Adaptive Mode).
- **Optional Adaptive Mode (`adaptive.enabled: true`)**:
  - Collapsible **Visual Intensity Bar** docked directly above the transport controls:
    - Draggable `0–100%` intensity scrub slider with configurable parameter name (e.g., `"Intensity"`, `"Orb Charge"`).
    - Visual layer unlock threshold markers along the `0–100%` track + live mini fade-level bars per layer.
    - Controls: `Play Escalation` (timed sweep), `Full Mix (100%)`, `Cumulative (1..N)`.
  - Per-layer `stageLabel`, `unlockThreshold (0..100)`, `fadeInSec`, and `hint` live inside each layer's **Adaptive** section (hidden when Adaptive Mode is off).
- **Track Settings & Custom Metadata**:
  - Slide-over `TrackSettingsSheet` for track title, description, project group, tags, Adaptive Mode toggle, `loopBars` (auto-LCM suggestion + manual override), and a **Key/Value Custom Metadata** editor (clean string pairs serialized into `track.metadata` and forwarded into `soundtrack-manifest.json`).
- **Explicit `Ctrl+S` Persistence & Safety**:
  - Edits update Zustand document state + Undo/Redo history (coalesced on pointer-up for knobs/sliders) and mark the track dirty (`●` indicator in header & window title).
  - `Ctrl+S` atomically writes `tracks/<id>.track.json` (write `.tmp` → `fs.rename`).
  - Debounced crash-recovery snapshot (every ~10s while dirty) written to `<project>/.castrum-cache/recovery/<trackId>.json`, cleared on clean save; offered for recovery on next launch if the app crashed.
  - Closing the window, switching projects, or switching tracks with unsaved changes prompts `Save / Discard / Cancel`.

---

## 4. On-Disk Project & Export Schemas

### 4.1 Project Folder Layout

```text
<project-root>/
├── .gdignore                   # Optional (included for Godot projects like catapimbas!)
├── castrum-project.json        # Project name, schemaVersion, groups[], defaultExport, tags
├── tracks/
│   ├── <track_id>.track.json   # 1 human-readable JSON file per track (clean git diffs)
│   └── ...
├── patterns/
│   └── library.json            # Project-scoped saved custom patterns
├── samples/
│   ├── manifest.json           # Custom imported .wav/.ogg samples (oneshot & chromatic)
│   └── *.wav / *.ogg
└── .castrum-cache/             # Gitignored local cache (crash recovery, peak cache, temp renders)
```

### 4.2 Cycle-Exact Seamless Offline Renderer (`src/audio/offline-renderer.ts`)

1. **Exact Sample Alignment**:
   - `cps = track.bpm / 60 / 4`
   - `sampleRate = 48000` (configurable `48000` / `44100`)
   - `loopSamples = Math.round((track.loopBars / cps) * sampleRate)` — every stem in a track renders to the **exact same `loopSamples`** frame count so Godot's `AudioStreamSynchronized` / multi-`AudioStreamPlayer` stack never drifts.
2. **2-Pass Tail-Wrap Rendering (`OfflineAudioContext`)**:
   - Allocate `OfflineAudioContext(2, loopSamples * 2, sampleRate)` (covering `[0 .. 2 * loopBars]` cycles).
   - Swap Strudel's active audio context & controller (`setAudioContext(offlineCtx)` + `setSuperdoughAudioController(new SuperdoughAudioController(offlineCtx))` + `loadWorklets(offlineCtx)`), splice in `MasterBusChain`, pre-decode referenced audio buffers for `offlineCtx`, evaluate deterministic haps via `pattern.queryArc(0, loopBars * 2)`, schedule via `superdough(...)`, call `offlineCtx.startRendering()`, and **always restore** the live `AudioContext` + controller in `finally`.
   - Slice the **second pass** `[loopSamples .. 2 * loopSamples]` so reverb tails, delay feedback, and LFO filter sweeps wrap seamlessly across bar 1.
3. **Stem vs. Full-Mix Gain & Headroom Contract**:
   - **Individual Stems**: Bake each layer's workstation mix gain, apply `-0.3 dBFS` per-stem safety limiter (bypassing cross-stem glue compression by default so simultaneous stems sum cleanly in-game; optional toggle to include Master EQ/warmth).
   - **Full Stereo Mix**: Renders all enabled layers summed through the **complete Master Bus strip** (EQ → Tape Warmth → Glue Compressor → `-0.3 dBFS` Safety Limiter).
   - **Clipping Telemetry**: Report pre-limiter & post-limiter peak dBFS per stem and full mix in the Export Dialog, highlighting any track/stem that exceeds `-0.3 dBFS`.
   - **Deterministic Probabilistic FX**: `jungleChops` (`.sometimesBy()`) and `tapeDust` (`.degradeBy()`) use Strudel's cycle-indexed deterministic hash; 2-pass rendering produces reproducible, seamless loops.
4. **Encoding (`electron/services/ffmpeg.ts`) & Manifest**:
   - `.ogg` stems (default): `ffmpeg -c:a libvorbis -q:a 6`
   - `.wav` stems (optional): `pcm_s24le` (or `pcm_s16le`)
   - Full stereo mix (optional): `.ogg` (`libvorbis -q:a 6`), `.wav` (`pcm_s24le`), or `.mp3` (`libmp3lame -b:a 320k`)
   - `soundtrack-manifest.json` written to `export.targetDir` with `sampleRate`, `loopBars`, `loopDurationSec`, `sampleCount`, `adaptive` settings, `stems[]` (index, id, name, role, file, `defaultGain: 1.0`, `stageLabel`, `unlockThreshold`, `fadeInSec`), `metadata`, and a per-track SHA-256 `contentHash` so **Batch Export** skips unchanged tracks automatically.

---

## 5. Repository Structure (`castrum-ws`)

```text
/home/fellcor/Projects/apps/castrum-ws/
├── electron/
│   ├── main.ts
│   ├── preload.ts
│   ├── ipc/
│   │   ├── project-fs.ts
│   │   ├── samples-fs.ts
│   │   └── audio-export.ts
│   └── services/
│       ├── ffmpeg.ts
│       └── protocol.ts
├── resources/
│   └── samples/
│       ├── drums/
│       ├── melodic/
│       ├── manifest.json
│       └── THIRD_PARTY_LICENSES.md
├── src/
│   ├── main.tsx & index.css
│   ├── app/
│   │   ├── App.tsx
│   │   └── UnsavedChangesDialog.tsx
│   ├── bridge/
│   │   └── castrum-api.ts
│   ├── types/
│   │   ├── project.ts
│   │   ├── track.ts
│   │   ├── pattern-builder.ts
│   │   ├── manifest.ts
│   │   └── strudel-web.d.ts
│   ├── stores/
│   │   ├── project-store.ts
│   │   ├── track-history-store.ts
│   │   ├── transport-store.ts
│   │   └── ui-store.ts
│   ├── audio/
│   │   ├── worker-clock.ts          # Web Worker timer backing Strudel Cyclist
│   │   ├── master-bus.ts            # 3-band EQ, tape warmth, glue comp, -0.3 dBFS limiter, stereo meter
│   │   ├── sample-registry.ts       # Built-in + project custom one-shot & chromatic samples
│   │   ├── strudel-compiler.ts      # Full ADSR, unison, sub-osc, orbits, A-B zoom, strudel.cc export
│   │   ├── strudel-engine.ts        # Orbit-based audio-thread fading/muting, intensity scrub, audition
│   │   ├── offline-renderer.ts      # Deterministic OfflineAudioContext 2-pass renderer
│   │   └── pattern-builder/
│   │       ├── types.ts             # BarDivision / GridSlot + Freeform hybrid model
│   │       ├── parser.ts
│   │       ├── compiler.ts
│   │       ├── transforms.ts
│   │       └── toolbox.ts
│   ├── data/
│   │   ├── instruments.ts           # Categorized Synths, Sampled Instruments, Drum Kits + legacy aliases
│   │   ├── pattern-presets.ts
│   │   └── help-docs.ts
│   ├── components/                  # ui/*, Knob.tsx, InfoHover.tsx, TrackWaveform.tsx, MasterMeter.tsx
│   └── features/
│       ├── launcher/
│       ├── project/
│       ├── workstation/
│       │   ├── WorkstationView.tsx
│       │   ├── TransportFooter.tsx
│       │   ├── AdaptiveIntensityBar.tsx
│       │   ├── MasterBusDrawer.tsx
│       │   ├── TrackSettingsSheet.tsx
│       │   └── QuickSwitcherModal.tsx
│       ├── layer-card/
│       │   ├── LayerEditorCard.tsx
│       │   ├── LayerHeader.tsx
│       │   ├── LayerSoundTab.tsx
│       │   ├── LayerModulationTab.tsx
│       │   └── LayerCodeTab.tsx
│       ├── pattern-studio/
│       │   ├── PatternStudioDialog.tsx
│       │   ├── StudioTransportBar.tsx
│       │   ├── SectionLaneList.tsx
│       │   ├── BarGridEditor.tsx    # Sub-section & selectable-density grid slot builder (@dnd-kit)
│       │   ├── BlockInspectorPopover.tsx
│       │   ├── ToolboxSidebar.tsx
│       │   └── PatternTimelineCanvas.tsx
│       └── export/
│           ├── ExportAudioDialog.tsx
│           └── StrudelCodeDialog.tsx
└── tests/
```

---

## 6. Phased Implementation Roadmap

### Phase 0 — Electron + React + Tailwind v4 Project Scaffold
- Initialize `/home/fellcor/Projects/apps/castrum-ws` with `pnpm`, `electron-vite`, Electron, React 19, TypeScript 5.8, Tailwind v4, shadcn/ui, Zustand, `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities`, Vitest, and `@strudel/web`.
- Port dark earthy studio theme (`index.css`), UI primitives (`src/components/ui/*`), `Knob.tsx`, and `InfoHover.tsx`.
- Implement `electron/main.ts`, `electron/preload.ts`, native menus, window bounds persistence, and `castrum-media://` protocol handler.
- **Verify:** `pnpm dev` launches the Linux desktop app with hot reload, IPC bridge working, and unlocked WebAudio `AudioContext`.

### Phase 1 — Project-Folder Storage, Launcher, Project Overview & Explicit Save
- Define v1 TypeScript schemas (`CastrumProject`, `TrackDocument`, `MasterBusConfig`, `AdaptiveConfig`, `CustomSampleEntry`, `SoundtrackManifest`) + runtime validation.
- Implement Electron IPC filesystem handlers (`project-fs.ts`, `samples-fs.ts`) with atomic `.tmp → rename` writes, recent-project list in `userData`, and crash-recovery temp snapshots in `.castrum-cache/recovery/`.
- Build **Launcher View** (Recent Projects, Open Folder, New Project, Legacy Workstation JSON Import), **Project Overview** (project-defined groups, tag filtering, search, track CRUD, Sample Manager), and `UnsavedChangesDialog` guard.
- **Verify:** Create a test project on disk, edit/save tracks with `Ctrl+S`, verify clean per-track JSON files, test unsaved-changes guard and crash-recovery prompt.

### Phase 2 — Offline Samples, Orbit-Based Engine, Master Bus & Offline-Render Spike
- Bundle offline drum banks + lightweight CC0/MIT melodic multisamples in `resources/samples/` with `THIRD_PARTY_LICENSES.md`.
- Build `sample-registry.ts` (builtin + custom project one-shot & chromatic `rootNote` samples via `castrum-media://`).
- Build `worker-clock.ts` (Web Worker clock for `Cyclist`) and `master-bus.ts` (3-band EQ, tape warmth, glue compressor, `-0.3 dBFS` safety limiter, L/R meter) spliced into `SuperdoughOutput.destinationGain`.
- Port & upgrade `strudel-compiler.ts` (dedicated `.orbit(idx + 1)` per layer, full ADSR, unison, sub-oscillator, A–B bar `.zoom()`, chromatic custom samples, `LEGACY_INSTRUMENT_ALIASES`) and `strudel-engine.ts` (native audio-thread orbit gain fading/muting for Sequence/Adaptive scrubbing, zero skipped beats, transient telemetry).
- Rewrite `instruments.ts`, `pattern-presets.ts`, and `help-docs.ts` (100% game-agnostic + "All Strudel Synths / Banks" toggle).
- **Early Risk-Retirement Spike:** Validate `OfflineAudioContext` + `setSuperdoughAudioController` + `loadWorklets` rendering on a reverb/delay test pattern before Phase 4.
- **Verify:** Launch completely offline, run a dense 5-layer Sequence escalation for 60+ seconds while rapidly interacting with UI and confirm **zero skipped beats** and smooth audio-thread swells.

### Phase 3 — Modular Workstation UI, `@dnd-kit` Rework & Grid-Slot Pattern Studio
- Implement `track-history-store.ts` (Zustand Undo/Redo with pointer-up coalescing for knobs/sliders) and DAW keyboard shortcuts (`Space`, `Ctrl+S`, `Ctrl+Z/Shift+Z`, `Ctrl+K`, `Ctrl+E`, `1–9` mute, `Shift+1–9` solo).
- Build & unit-test `src/audio/pattern-builder/*` (new `BarDivision` / `GridSlot` model, minimal Strudel mini-notation compiler, parser with backward compatibility for existing patterns, transforms, toolbox) **before** building Pattern Studio UI.
- Build modular UI with `@dnd-kit` across all drag/sort surfaces:
  - `WorkstationView` + `TransportFooter` (bar:beat counter, A–B bar loop, loop-seam preview) + `MasterBusDrawer` + `AdaptiveIntensityBar` + `TrackSettingsSheet` (with Key/Value Metadata editor) + `QuickSwitcherModal` (`Ctrl+K`).
  - Decomposed `LayerEditorCard` (`LayerHeader`, `LayerSoundTab`, `LayerModulationTab`, `LayerCodeTab`).
  - Decomposed `PatternStudioDialog` with `BarGridEditor` (sub-section density pills, implicit empty slots, click/paint assignment, drag-to-hold sustain, `@dnd-kit` slot & lane DnD, freeform fallback) + `PatternTimelineCanvas`.
  - `StrudelCodeDialog` (`strudel.cc` export & raw code preview).
- **Verify:** Full round-trip bar building (split beat densities, click/paint nodes, drag-to-hold, `@dnd-kit` reorder), undo/redo, live playhead sync, `Ctrl+S`, and `strudel.cc` export.

### Phase 4 — Cycle-Exact Seamless Stem & Full-Mix Export Engine
- Complete `src/audio/offline-renderer.ts`: auto-`loopBars` LCM calculator, deterministic 2-pass tail-wrap rendering, identical `sampleCount` enforcement across stems, Master Bus stem vs. full-mix routing, and peak/clipping telemetry.
- Implement `electron/services/ffmpeg.ts` & `electron/ipc/audio-export.ts` (`.ogg` + optional `.wav` stems + optional `.ogg`/`.wav`/`.mp3` full mix + `soundtrack-manifest.json` with SHA-256 skip-unchanged batch export).
- Build `ExportAudioDialog.tsx` (single-track & batch export, progress bar, target folder preview, clipping warnings, pre-export loop-seam audition).
- **Verify:** Export a 5-layer track with heavy `.room()` and `.delay()` to `.ogg` + `.wav` stems + `.mp3` full mix; inspect with `ffprobe -show_streams` to confirm identical sample counts/durations across all 5 stems and click-free looping.

### Phase 5 — Catapimbas! Soundtrack Project Migration
- Build a clean conversion script migrating all 11 suites from `catapimbas!/tools/music-workstation/src/data/game-tracks.ts` into `/home/fellcor/Projects/games/catapimbas!/audio/soundtrack/`:
  - Creates `.gdignore`, `castrum-project.json` (4 groups + `export.targetDir: "../../assets/audio/music"`), and all 11 `tracks/*.track.json` files with `adaptive.enabled: true` and preserved game metadata (`gameContext`, `loreHook`, `vibeTags`).
  - Adds `audio/soundtrack/.castrum-cache/` to `catapimbas!/.gitignore`.
- Open `catapimbas!/audio/soundtrack/` in `castrum-ws`, verify all 11 tracks play identically and smoothly in Sequence/Adaptive mode, and batch-export stems + `soundtrack-manifest.json` to `catapimbas!/assets/audio/music/`.
- **Verify:** All 11 tracks load cleanly, produce valid `.ogg` stems + manifest, and Godot ignores `audio/soundtrack/` via `.gdignore`.

### Phase 6 — Parity Verification & Cleanup of `catapimbas!`
- Complete side-by-side feature parity checklist against `catapimbas!/tools/music-workstation`:
  - [ ] All 11 Catapimbas tracks open, play (with zero skipped beats), edit, and save cleanly
  - [ ] Grid-Slot Pattern Studio, `@dnd-kit` drag-and-drop, Undo/Redo, live playhead sync, and `strudel.cc` export verified
  - [ ] Offline drum + melodic multisamples + custom one-shot & chromatic sample import verified offline
  - [ ] Master Bus strip, A–B bar looping, `Ctrl+K` switcher, and Adaptive Intensity scrub bar verified
  - [ ] Seamless `.ogg`/`.wav` stems + full mix + `soundtrack-manifest.json` verified via `ffprobe`
- Only after sign-off on parity: remove `catapimbas!/tools/music-workstation` and update `catapimbas!/docs/AUDIO_SYSTEM.md` to document `castrum-ws` + `audio/soundtrack/`.

---

## 7. Verification Plan

### Automated Tests (`pnpm test` via Vitest + `pnpm typecheck`)
- **Pattern Builder suite:** Grid-Slot / `BarDivision` compilation (minimal brackets, implicit rests, hold spans), mini-notation round-trip parsing, override buckets, transforms, and freeform fallback.
- **Strudel Compiler suite:** per-layer `.orbit()`, full ADSR, unison, sub-oscillator, `LEGACY_INSTRUMENT_ALIASES`, chromatic custom samples, A–B loop `.zoom()`, and `strudel.cc` export.
- **Project FS & Manifest suite:** atomic `.tmp → rename` writes, schema validation, crash-recovery snapshot lifecycle, SHA-256 unchanged-track skipping, and `soundtrack-manifest.json` schema.
- **Undo/Redo store suite:** coalesced knob drags, explicit save dirty tracking, and unsaved-changes guard state.

### Manual & Audio Verification
1. **Sequence Stress Test (Zero Skipped Beats):** Run a 5-layer Catapimbas track in Sequence & Adaptive Scrub modes while dragging knobs, collapsing cards, and watching waveforms — verify rock-solid rhythm with zero dropped beats.
2. **Drag-and-Drop & Grid-Slot UX:** Reorder layers, reorder Pattern Studio lanes, split a beat into `4` steps while keeping adjacent beats at `1` step, click-paint notes without inserting `~` rests, drag-to-hold a chord across 2 beats, and drag nodes between slots cleanly.
3. **Offline Audio & Master Bus:** Launch offline; test bundled drums, bundled melodic multisamples, custom imported one-shot & chromatic samples, and live Master Bus EQ/Warmth/Glue/Limiter metering.
4. **Export & Godot Boundary:** Batch-export stems + manifest to `catapimbas!/assets/audio/music/`, verify exact `sampleCount` match with `ffprobe`, audition loop seams, and verify `.gdignore` hides `catapimbas!/audio/soundtrack/` from Godot.
