# Project-Scoped Rules and Coding Conventions

## General, Formatting & Docs
- **No Icons or Emojis**: Keep all generated prose, docs, release notes, and commit messages strictly professional and text-only.
- **Line Length & Single Property Per Line**: Break multiline calls, constructors, arrays, and object literals so each argument/property sits on its own line.
- **Terminology & Impact Brain**: Follow [GLOSSARY.md](../GLOSSARY.md) naming (Playhead, Anchor Head, Beat, Snap-to-beat). Always read [IMPACT_MAP.md](../IMPACT_MAP.md) before modifying shared pipelines, schemas, presets, IPC, or engine modules, and keep it synchronized.
- **Relative Markdown Links**: Use relative links (`./src/main.js`) rather than `file:///` inside workspace docs.

## Firework Engine Single Source of Truth
- **Edit Strictly in `../firework-engine`**: NEVER edit firework physics, shapes, dynamics, shaders, systems, renderers, or presets inside this repo (`src/factories/`, `src/systems/`, `src/entities/`, `src/render/`, `src/config/fireworks.js`). Make all changes in `../firework-engine`, run `npm test` and `npm run build` there, push, and sync Studio via `npm update @shell-drone/firework-engine`.
- **Thin Re-export Proxies Only**: Consumer engine modules must strictly re-export from `@shell-drone/firework-engine` with zero duplicate implementations.
- **Read Centralized Config**: Always consult `../firework-engine/src/config/fireworks.js` before tuning firework parameters or presets.

## Firework Composition, Naming & Sub-Shell Parity
- **Composition over Presets**:
  - **Shape** (`BurstShapeGenerator.js`): spatial geometry at `t = 0` only, no dynamics/physics.
  - **Dynamics** (`BurstEffectProcessor.js`): particle kinematics at `t > 0` (e.g. `willow` is Dynamics, not Shape).
  - **Modifiers & Active Effects**: structural (`pistil`, `instantBurst`) and optical (`strobe`, `crackle`, `ghost`, `crossette`, `tadpole-flurry`, `burst-smoke`, `smoke-trail`) must be universal modifiers working on any shell/shape and composable together.
  - **Centralized Taxonomy**: Register new tags/templates in `FireworkCompositionHelper.js` + `ShellPresetFactory.js` and translate in `src/config/lang/{en,vi,zh,ja}.js`.
- **Naming Convention**: Lowercase `snake_case` prefixed by primary category: `{primary_category}_{variant}_{modifier}` (legacy keys as secondary aliases only).
- **Never Guess Schema Keys**: Before adding, filtering, forwarding, or resetting any parameter (`SUB_SHELL_EFFECT_KEYS`, `OPTIONAL_SCALAR_KEYS`, `FireworkSequencer.js`, `PropertyInspector.js`), ALWAYS grep and verify exact canonical key names across UI writers, `parameterDescriptors.js`, and `FireworkSystem.js`.
- **Mandatory 3-Path Burst Parity**: Any Active/Triggered Effect or burst parameter change MUST be audited across all three paths in `FireworkSystem.js`:
  1. Primary burst (`createBurst`)
  2. Multi-Nested stages (`triggerMultiNestedBurst` — explicitly reset parent-inherited effect fields before spreading `pickSubShellEffectProps(stage)`)
  3. Second Burst child shells (`spawnSecondBurst` — share helpers with `createBurst`, never leave parallel loops out of sync)
- **End-to-End Sub-Shell Tests**: Unit tests for effect parameters MUST test real UI payloads through `pickSubShellEffectProps()`, `resolveSecondBurstConfig()`, `triggerMultiNestedBurst()` (verifying zero parent leakage), and `spawnSecondBurst()`.

## UI, Localization & Motion Conventions
- **English Canonical & No Parentheses**: All default UI strings and fallbacks (`t('key') || 'English'`) must be English; keep `vi/zh/ja` in `src/config/lang/`. Never use parentheses `(...)` in UI labels, options, preset names, or i18n strings.
- **Icon-First & Flat Borderless Controls**: Use compact uniform SVG icon buttons (`26–28px`, localized `title` + `aria-label`) for common actions. Keep toolbar/HUD/action buttons flat (`background: transparent`, `border: none`, `border-radius: 3px` or `0`, subtle hover highlight — no rounded bordered pills).
- **Smooth Transitions**: Prefer `160–260ms` GPU-friendly transitions (`transform`, `opacity`, `background-color`, CSS Grid `1fr -> 0fr`) over abrupt jumps; set `pointer-events: none`, `aria-hidden="true"`, and `tabIndex = -1` when collapsed.

## Rendering, CPU/GPU Physics & Parameter Contracts
- **Additive Blending & Spatial Integrity**: NEVER switch emissive firework burst/trail particles off `THREE.AdditiveBlending`. Never alter `BurstShapeGenerator.js` geometry when fixing brightness/glare; instead soften shader gradient stops, tame HDR multipliers, or calibrate bloom in `rendering.js`/`settings.js`.
- **CPU Orchestration vs GPU Repetition**: Keep burst particle physics, branching, state machines, and testing on CPU (`burstParticles`); run high-volume independent trail/smoke particles on GPU ring-buffer VBOs (`uniform float uTime`, zero per-frame CPU loops) using exact closed-form damped kinematics `(1 - exp(-k*t)) / k` for drag + gravity/buoyancy parity, preserving CPU fallback (`gpu_trail_simulation`, `gpu_smoke_simulation`) for Vitest and low-power hardware.
- **Soft vs Hard Limits & Zero Silent Clamping**: UI slider bounds are soft ergonomics only; safety hard limits live centrally in `parameterDescriptors.js` and are normalized once at ingestion (`normalizeParameter` / `normalizePresetParameters`). Never scatter arbitrary `Math.max`/`Math.min` clamps inside simulation subsystems; scale particle floors proportionally down to 1 for fractional multipliers (`< 1.0`) and test boundary values (e.g. `0.01x`, `5.0x`).

## Code Integrity, Schema Compatibility & Modularity
- **Surgical Edits & Regression Protection**: Never remove/disable existing features, events, or quotas unless explicitly asked. Inspect `git diff` and run tests before completion.
- **Backward-Compatible JSON Schema**: New schema fields must be optional with safe defaults; never rename/delete legacy fields or leak transient runtime keys (`_waveformPeaks`, `_blobUrl`, `_trackRow`, `_deleted`) on export.
- **Modular Subfolders**: Group cohesive multi-file sub-features (3+ files or repeatable pairs) into domain subfolders (e.g. `src/ui/guides/`, `src/ui/inspector/`) and mirror under `tests/`. Keep pure state logic separate from DOM.
- **Config Over Hardcode**: NEVER hardcode tunable numbers, budgets, thresholds, palettes, or timings in systems, renderers, UI, or tests; define them centrally in `src/config/*.js` (or `../firework-engine/src/config/fireworks.js`) and read from config everywhere.
