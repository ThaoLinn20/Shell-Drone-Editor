# Project-Scoped Rules and Coding Conventions

## Code Formatting and Readability
- **Limit Horizontal Line Length**: Avoid long horizontal lines of code. If a function call, constructor, array, or object has multiple arguments or properties, break them onto separate lines.
- **Single Property Per Line**: For multiline function calls, array declarations, or object literals, place each argument/property on its own line for maximum readability and clean git diffs.
  - *Example*:
    ```javascript
    const gradient = ctx.createRadialGradient(
      size * 0.5,
      size * 0.5,
      size * 0.1,
      size * 0.5,
      size * 0.5,
      size * 0.5
    );
    ```

## General Communication & Output Rules
- **No Icons or Emojis**: Do NOT use any icons or emojis in any generated content, documentation, release notes, commit messages, or general communication. Keep everything strictly professional and text-only.

## Terminology & Glossary
- **Terminology Reference**: Always refer to [GLOSSARY.md](../GLOSSARY.md) for naming conventions and definitions of timeline/editor components (such as Playhead, Anchor Head, Beat, Snap-to-beat). Do not invent new terms or mix names (e.g. do not call Anchor Head "playhead cursor" or "timeline pointer").

## Architecture & Dependency Impact Brain
- **Consult `IMPACT_MAP.md` Before Editing**: Before planning or modifying shared pipelines, event schemas, presets, Electron IPC, or engine modules, ALWAYS read [IMPACT_MAP.md](../IMPACT_MAP.md) to trace cross-file dependencies and blast radius (including `../firework-engine`, `FireworkSequencer.js`, `presetComposition.js`, `PropertyInspector.js`, and localization files).
- **Keep `IMPACT_MAP.md` Synchronized**: Whenever introducing a new cross-module coupling, IPC channel, schema field group, or shared helper, update [IMPACT_MAP.md](../IMPACT_MAP.md) so future changes remain impact-aware.

## Documentation & Markdown Rules
- **Relative Markdown Links**: Always prioritize using relative links (for example, `./src/main.js`) instead of absolute file paths (such as `file:///...`) when writing links inside workspace documentation and files (such as `STRUCTURE.md`).

## AI Directive: Firework Engine Single Source of Truth
- **NEVER modify firework factories, systems, or entities directly in this repository**: When a user asks to add, modify, fix, or configure any firework shell, preset, burst shape, dynamics, particle physics, shaders, or visual effect, the AI Agent MUST NOT edit files in `src/factories/`, `src/systems/`, `src/entities/`, `src/render/`, or `src/config/fireworks.js` inside this repository.
- **Mandatory Target Repository**: All firework mathematics, shapes, dynamics, shaders, systems, renderers, and presets must be edited strictly inside `../firework-engine` (or `e:\firework-engine`), followed by executing `npm test` and `npm run build` in `../firework-engine`.
- **Zero Duplicate Implementations & Thin Re-export Proxies**: Consumer repositories (`shell-drone-animation` and `shell-drone-live`) must NEVER hold standalone physical implementations of engine files. All corresponding modules (`src/factories/*`, `src/systems/*`, `src/entities/*`, `src/render/*`, `src/config/fireworks.js`, `src/config/launchZone.js`, `src/config/layers.js`, `src/config/effectPreviews.js`, `src/core/EventBus.js`, `src/environment/AtmosphereManager.js`) must strictly be thin re-export proxies (`export * from '@shell-drone/firework-engine';` or `export { Named } from '@shell-drone/firework-engine';`). Never duplicate logic or copy-paste patches across repositories.
- **Consumer App Synchronization**: After building `firework-engine` and pushing to GitHub, consumer projects (Studio and Live) consume the updated library via `npm update @shell-drone/firework-engine` or local resolve alias. Only application-specific translations (`src/config/lang/`), editor UI, and preview assets are committed in consumer repositories.

## Firework & Shell Configurations
- **Single Source of Truth in Firework Engine**: All firework physics, mathematics, shapes, dynamics, visual effects, and shell presets are maintained centrally inside the standalone engine at `../firework-engine`. Whenever adding or updating firework logic, you MUST implement the changes in `../firework-engine`, run `npm test` and `npm run build` there, and let this studio project consume the updated package `@shell-drone/firework-engine`. Do not directly modify firework factories inside this studio repository.
- **Read Centralized Configurations**: Whenever a user request relates to configuring firework parameters, particle counts, gravity, multipliers, or special shell presets (such as bouquet or comet settings), you MUST first read and refer to the centralized configuration file at `../firework-engine/src/config/fireworks.js` to ensure configurations remain unified and follow the established parameter schemas.

## Firework Composition Architecture Conventions
- **Composition over Presets**: Fireworks must strictly adhere to the Component-based Composition model:
  - **Shape** (spatial geometry at t = 0): Handled by `BurstShapeGenerator.js`. Must NOT contain particle physics or dynamics logic.
  - **Dynamics** (particle kinematics, drift, drag, drooping at t > 0): Handled by `BurstEffectProcessor.js`. Must NOT hard-code shapes. Note: `willow` is a Dynamics behavior, not a Shape.
  - **Modifiers** (structural modifiers): E.g. `pistil` (inner core burst), `instantBurst` (immediate velocity burst).
  - **Visual Effects** (stackable optical modifiers): E.g. `strobe`, `white-strobe`, `glitter-strobe`, `crackle`, `ghost`.
  - **Presets as Templates**: New presets must be registered as Composition Templates in `FireworkCompositionHelper.js` and `ShellPresetFactory.js`.
- **Centralized Taxonomy**: Whenever adding a new Shape, Dynamics, Modifier, or Visual Effect tag, you MUST register it in `./src/factories/FireworkCompositionHelper.js` and provide translations in all language files (`./src/config/lang/{en,vi,zh,ja}.js`).
- **Active Effects Universality**: Any effect tag classified under "Active Effects" (e.g. `strobe`, `crackle`, `ghost`, `crossette`, `tadpole-flurry`, `burst-smoke`) MUST be implemented as a universal modifier capable of running on ANY firework shell type, shape, or particle stream. It must not be tightly coupled or restricted to a single preset, and must seamlessly compose with other active effects (inheriting dynamic colors, fade lifecycle, physics, and companion modifiers).

## Preset & Shell Naming Conventions
- **Lowercase snake_case Format**: All preset keys, shell types, and composition identifiers MUST be written in lowercase `snake_case`.
- **Primary Effect / Category Prefix**: The identifier MUST always start with the primary effect or base category, followed by variants and modifiers:
  `{primary_category}_{variant}_{modifier}`
  - *Examples*:
    - `strobe_dying_embers`, `strobe_white`, `strobe_glitter`
    - `crysanthemum_spiral_v2`, `crysanthemum_smoke`, `crysanthemum_nested`
    - `comet_cluster_detached`, `comet_single_beam`, `comet_cluster_cc`
    - `willow_falling_comets`, `willow_arch`
    - `crossette_ring`, `crossette_matrix`
- **Aliases for Backward Compatibility**: If camelCase or legacy keys exist in codebase, map them as secondary aliases only, with the primary canonical key adhering to the structured `snake_case` prefix rule.

## UI & Localization Text Conventions
- **English as Primary Canonical Language**: English is the official primary language of this application. All default text strings, UI labels, tooltips, alert messages, error notifications, confirmations, placeholders, and especially fallback/rollback values (e.g. `t('key') || 'English Default'`) MUST be written in English. Never hardcode Vietnamese, Japanese, Chinese, or other non-English text as fallback strings in source code. Localizations for other languages (vi, zh, ja) must reside in their dedicated language files (`src/config/lang/{vi,zh,ja}.js`).
- **No Parentheses in Text Strings**: Do NOT use parentheses `(...)` in UI labels, options, preset display names, or translation strings. Keep titles and labels clean, natural, and concise without parenthetical notes (e.g. use "Chrysanthemum Spiral V2" instead of "Chrysanthemum Spiral V2 (Spiral -> Sphere)", "Bouquet Cluster" instead of "Bouquet (Cluster)", "Direct Save" instead of "(Direct Save)").
- **Icon-First Compact Action Buttons**: For common, repetitive UI actions that users are universally familiar with (such as add `+`, remove `-` / trash, expand / full-screen, collapse, lock / unlock, reset / distribute, close), prioritize clean vector SVG icon buttons over verbose text labels to eliminate UI clutter and prevent inspector panel overflow.
  - Always provide descriptive tooltips via `title` (using localized strings `t(...)`) and `aria-label` for clear accessibility.
  - Maintain a uniform compact button footprint (e.g. 26x26px or 28x28px) with subtle hover and active state transitions.
  - Place icon buttons in natural ergonomic locations (such as header corners, inline action bars, or compact toolbars).
  - Note: This UI control icon guideline is distinct from the communication rule "No Icons or Emojis", which strictly applies to text prose in assistant messages, release notes, documentation, and commit messages (prohibiting emotion emojis).
- **Flat Borderless Toolbar & Action Buttons**: Do NOT design toolbar, HUD, or compact icon/action buttons as rounded bordered pills or boxed chips (avoid `border: 1px solid ...` and large `border-radius: 6px`, `8px`, or `999px` boxes around buttons such as close `x`, menu triggers, or inline actions). Follow the flat menu-bar style: `background: transparent`, `border: none`, crisp corners (`border-radius: 3px` or `0`), and subtle hover highlighting (`rgba(255, 255, 255, 0.08)` to `0.1`).

## Code Integrity & Regression Prevention
- **Preserve Existing Features & Subsystems**: When modifying, optimizing, or refactoring code (such as adjusting particle effects, smoke dynamics, timeline controls, or audio triggers), NEVER arbitrarily delete, disable, or comment out existing capabilities, lifecycle events, or subsystem quotas (such as launch smoke, barge exhaust, independent quotas, or physics properties) unless the user explicitly commands their removal.
- **Surgical & Scoped Modifications**: Always isolate code edits strictly to the requested behavior. Avoid blanket overrides or broad-brush suppression that accidentally silences adjacent pipelines or shared subsystem mechanisms.
- **Diff Inspection Before Completion**: Always review modified files using git diff to confirm that no unrelated functions, event listeners, or established quotas were inadvertently omitted, commented out, or overwritten.
- **Regression Protection via Tests**: Maintain and run comprehensive test suites to ensure both newly added behavior and pre-existing subsystem capabilities continue to function as intended without silent regressions.

## JSON Schema & Backward Compatibility Rules
- **Immutable Core Schema & Backward Compatibility**: Exported JSON files (show scripts, timeline sequences, formations, drone steps, and shell presets) are canonical data assets. System upgrades and architecture changes must guarantee strict backward compatibility at all times:
  - **Graceful Fallbacks & Optional Additions**: Any new schema properties or parameters introduced in future updates MUST be optional and provide safe default values. Older JSON files generated by previous versions must load, parse, and execute cleanly without runtime crashes or requiring manual file migration.
  - **Sanitization & Clean Export**: When serializing JSON data (e.g. through `cleanSequence` or export adapters), never leak transient runtime variables, UI caches, Promises, or ephemeral memory objects (such as `_waveformPeaks`, `_waveformPromise`, `_blobUrl`, `_trackRow`, `_deleted`). Only standardized, persistent schema attributes should be saved.
  - **Non-Destructive Evolution**: Never arbitrarily rename, reformat, or delete existing schema fields that legacy shows depend on. If a property is upgraded or superseded, maintain legacy adapters and compatibility aliases on import.
  - **Structural Stability of Hierarchies**: Nested structures (such as group sequences with `children`, audio blocks with `beats`, drone animations with `steps`) must retain their contract guarantees so that playback directors, sequencers, and loaders reliably traverse them across all versions.

## Visual Effects & Particle Rendering Constraints
- **Preserve Additive Blending for Emissive Fireworks**: Firework particles represent emissive photons and burning pyrotechnic stars. NEVER switch firework burst or trail particles to `THREE.NormalBlending` or custom opaque blending modes. Opaque blending creates unnatural flat circular discs with dark borders and destroys the authentic firework aesthetic. Always keep `THREE.AdditiveBlending`.
- **Preserve Spatial Structures & Shape Generators**: Never modify particle coordinates, spatial distributions, or geometry algorithms in `src/factories/BurstShapeGenerator.js` when responding to requests regarding particle brightness, glare, or color. Shape structure, particle counts, and dynamics must remain untouched unless the user explicitly requests a geometry change.
- **Handling Overlap Glare & Light Blowout**: When addressing excessive brightness or blinding glare caused by overlapping particles:
  - Do NOT change materials or particle models.
  - Dampen shader fragment accumulation by softening gradient stops in `FireworkSystem.js` and `TrailSystem.js` (e.g. blend `hotCenter` with diffuse color, lower center alpha from 1.0 to ~0.70, and reduce intermediate stop alphas).
  - Tame extreme HDR brightness multipliers on star meshes (`coreColor` / `innerMultiplier` in `ShellEntity.js` and `CometEntity.js`) while maintaining unit test assertions.
  - Calibrate post-processing bloom thresholds and strength in `src/config/rendering.js` and `src/config/settings.js` (raise threshold to prevent medium-brightness clusters from triggering bloom blowout, reduce bloom strength and radius).
- **Adhere Strictly to Surgical Scoped Modifications**: Never rewrite an entire rendering pipeline, shader model, or factory when a request only targets visual balance. Adjust the minimum necessary scalar parameters or shader stops to solve the issue.

## CPU vs GPU Workload Distribution & Particle Kinematics Architecture
- **Core Principle: Complex Logic on CPU, Massive Repetition on GPU**:
  - **CPU Domain (The Conductor / Orchestrator)**:
    - Reserved for non-linear control flow, discrete event triggering, and state machines:
      - Launch timing, ballistic apex detection, burst scheduling, and timeline synchronization.
      - Dynamic branching: second-burst splitting (`second_burst`), sub-munitions (`crossette`, `pistil`), sudden deflection (`erratic_dart`), water splash triggering, and distance-based audio cue dispatch.
      - Headless unit testing: CPU zero-allocation particle pool enables assertions in Node.js/Vitest without mock WebGL rendering.
    - Scale: Suitable for dozens to hundreds of active shells/emitters.
  - **GPU Domain (Massive Parallel Data-Oriented Execution)**:
    - Reserved for high-volume, homogeneous, embarrassingly parallel particle simulations (e.g. 50,000 to 150,000+ trail sparks, falling comets, lingering willow embers).
    - Particles are completely independent and require no inter-particle collision or branching events.
    - Zero per-frame CPU loop overhead: CPU writes birth attributes (birth position, velocity, color, birth timestamp, life, gravity/drag scale) once into a circular ring-buffer VBO, and simply increments `uniform float uTime` each frame.
- **Closed-Form Analytical Physics Constraint on GPU**:
  - GPU vertex shaders are stateless across animation frames. Physics cannot be evaluated by accumulating unresisted free-fall parabolas (0.5 * g * t^2), as doing so removes air resistance on gravity and causes particles to plunge downwards up to 20x faster than real pyrotechnic embers.
  - Any kinematic motion moved to GPU vertex shaders MUST implement the exact closed-form analytical solution of the damped velocity differential equation:
    $$\frac{dv_y}{dt} = -k v_y + g_{eff}$$
    $$\Delta x(t) = v_{x0} \frac{1 - e^{-k t}}{k}$$
    $$\Delta z(t) = v_{z0} \frac{1 - e^{-k t}}{k}$$
    $$\Delta y(t) = v_{y0} \frac{1 - e^{-k t}}{k} + \frac{g_{eff}}{k} \left( t - \frac{1 - e^{-k t}}{k} \right)$$
    where $k = 4.0 \cdot dragScale$ and $g_{eff} = 0.5 \cdot GRAVITY \cdot gravityScale$.
  - This guarantees that falling velocity asymptotically converges to the pyrotechnic terminal drift velocity ($v_{terminal} = \frac{g_{eff}}{k} \approx -1.87$ m/s), perfectly preserving authentic lingering floatation and visual parity between CPU and GPU execution modes.
- **Hybrid Pipeline Coexistence**:
  - Systems with particle simulation (such as `TrailSystem.js`) must preserve a dual-pipeline architecture:
    - GPU simulation enabled by default in browser environments for locked 60 FPS performance.
    - CPU zero-allocation pool mode maintained as a fallback for automated unit testing (Vitest/Node.js) and low-power hardware, controllable via the centralized settings toggle (`gpu_trail_simulation`).

## Parameter Contracts, Soft Limits vs Hard Limits, and Anti-Silent-Clamping
- **Decouple Soft Limits (UI Ergonomics) from Hard Limits (Engine Physics Safety)**:
  - **Soft Limits** (e.g. `min: 0.25`, `max: 3.0` on range sliders) are purely visual suggestions for the timeline UI. They MUST NOT be hardcoded into the physics simulation, particle generators, or calculation logic as hard constraints.
  - **Hard Limits** (e.g. `hardMin: 0.0`, `hardMax: 20.0`) represent actual runtime safety boundaries (preventing division by zero, negative durations, or GPU memory overflow). They MUST be defined centrally in `firework-engine/src/config/parameterDescriptors.js`.
- **Zero Scattered Clamping & No Silent Clamping Anti-Pattern**:
  - Subsystems (such as `FireworkSystem`, `BurstShapeGenerator`, `BurstEffectProcessor`, `TrailSystem`, particle pools) MUST NEVER scatter arbitrary defensive clamping like `Math.max(0.25, Math.min(3.0, val))` across internal calculation branches.
  - Silent clamping masks bugs and silently swallows user customizations.
  - Sizing and scaling floors (such as `minParticles` or `effectiveMin`) MUST scale proportionally when user explicitly inputs fractional multipliers (`< 1.0`), allowing down to 1 particle rather than artificially clamping to a high floor.
- **Single Ingestion Normalization**:
  - Parameters entering the simulation must be normalized at a single boundary point (via `normalizePresetParameters()` or `normalizeParameter()` from `@shell-drone/firework-engine`). Once validated at the boundary, downstream subsystems must honor the contract without secondary re-clamping.
- **Boundary Condition Testing**:
  - Whenever supporting a numeric multiplier, write unit tests asserting that boundary values (e.g. `0.01x`, `5.0x`) flow untouched to the simulation and produce proportionally scaled particles or lifetimes.

## Directory Organization, Modularity & Separation of Responsibilities
- **Avoid Flat Folder Dumping**:
  - NEVER pile multi-file feature families or repetitive sub-modules directly into a flat parent directory (such as placing all guide flows, state machines, and spotlights directly in `src/ui/` or `tests/ui/`).
  - Reserve top-level layer folders (`src/ui/`, `src/systems/`, `src/core/`) for primary orchestrators, standalone core widgets, and cross-cutting primitives.
  - When a cohesive sub-feature spans multiple related files or introduces a repeatable module pair/pattern (for example, paired `*Flow.js` + `*StateMachine.js` files, or 3 or more modules belonging to one domain), organize them under a dedicated domain subfolder (e.g., `src/ui/guides/`).
- **Mirror Test Directory Hierarchy**:
  - Keep `tests/` synchronized with `src/` folder organization: whenever modules are placed in or moved to a subfolder under `src/` (e.g., `src/ui/guides/`), place their corresponding unit and integration tests under the mirrored subfolder in `tests/` (e.g., `tests/ui/guides/`).
- **Separate Concerns & Eliminate Duplicated Boilerplate**:
  - Strictly separate pure domain/state logic from DOM rendering and orchestration: keep state transitions in pure DOM-free state machines, UI orchestration in focused flow/controller modules, and shared visual scaffolding in reusable presenters (such as `InteractiveSpotlight.js`).
  - Whenever multiple features repeat similar setup, event-binding, teardown, or UI workflows, extract a shared helper, composable utility, or data-driven template instead of duplicating logic across sibling files.
- **Keep Templates & Docs Aligned**:
  - Whenever introducing a new subfolder or structural pattern, immediately update related workspace skill instructions (e.g., `.agents/skills/*/SKILL.md`) and structural references (`STRUCTURE.md`) so future tasks scaffold files in the right location.

## UI Motion & Transition Polish
- **Smooth Transitions for Interactive Controls & State Changes**:
  - Whenever adding or updating buttons, toggles, collapsible panels, floating pills, popovers, or state transitions that move, resize, show, or hide UI elements, prefer smooth CSS transitions/animations (e.g., `160ms` to `260ms` with `cubic-bezier(0.22, 1, 0.36, 1)` or `ease`) rather than abrupt `display: none` / instant jumps.
  - Favor GPU-friendly properties (`transform`, `opacity`, `background-color`) and CSS Grid track transitions (`grid-template-columns` / `grid-template-rows` `1fr` to `0fr`) so elements slide, expand, and collapse fluidly without layout jitter.
  - Keep hidden or collapsed controls non-interactive (`pointer-events: none`, `aria-hidden="true"`, `tabIndex = -1`) during and after collapse transitions.

## Centralized Constants & Configuration
- **Place Constants in `src/config/` Instead of Scattering Magic Values**:
  - Do NOT hardcode or scatter reusable constants, color palettes, thresholds, timing windows (such as double-click thresholds, debounce durations), or feature limits inside UI components, utilities, or system modules.
  - Centralize domain and UI constants in the appropriate `src/config/*.js` file (for example, `src/config/editor.js` for timeline/editor constants, `src/config/rendering.js` for rendering parameters, `src/config/settings.js` for user settings, and `../firework-engine/src/config/fireworks.js` for firework physics/presets) and import them where needed.
  - Always reuse existing config entries rather than duplicating constant values across files.


