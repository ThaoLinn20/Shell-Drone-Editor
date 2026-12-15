# Plan: Nocturnal Light-Reveal Rendering (Phase 1 & Phase 2)

## Overview
All non-emissive entities in the night scene (smoke, macro smoke clouds, sky clouds, mountains, terrain, stage, launchers) stay dark by default against a faint moonlit floor, and are revealed organically whenever a firework light source (rising launching shells, burst centers, burning star clusters, or drones) passes through or erupts nearby.

## Core Design Principles
- **Zero Shader Recompilation:** Never dynamically add/remove Three.js `PointLight` instances. Use a fixed-size shared uniform light array (`4` burst lights + `8` local firework particle lights).
- **No Pitch-Black Spatial Collapse (`0.0` Trap):** Keep a subtle moon-scaled nocturnal ambient floor (`0.02 - 0.05`) so horizons, mountains, and water silhouettes remain legible between firework barrages.
- **Editor Usability Preserved:** Smoothly blend a neutral **Editor Worklight** when paused/editing and fade it out automatically during playback or recording (`~250ms`), so choreographers never lose visibility when placing launchers or framing cameras.
- **Config Over Hardcode:** Centralize all nocturnal ambient floors, light-reveal intensities, and worklight transition speeds in `../firework-engine/src/config/fireworks.js` and `./src/config/rendering.js`.

## Phase 1: Deep-Night Smoke, Clouds, and Ambient Floor
1. **`../firework-engine/src/config/fireworks.js`**:
   - Add `nocturnalReveal` block under `FIREWORK_CONFIG.SMOKE.lighting`:
     - `smokeNightAmbient: 0.03` (down from `0.16`)
     - `macroNightAmbient: 0.025` (down from `0.14`)
     - `moonAmbientBoost: 0.03` (scaled by moon illumination)
     - `revealLightBoost: 1.15`
2. **`../firework-engine/src/systems/SmokeSystem.js`**:
   - Bind `uSmokeNightAmbient` (updated via `setMoonIllumination(factor)`) and `uParticleLightPos[8]` / `uParticleLightColor[8]` / `uParticleLightCount` / `uParticleLightDye` into **both** `smokeMaterial` (GPU smoke puffs) and `macroCanopyMaterial` (`Hạt khói siêu to`).
   - Update `FireworkSystem.updateSmokeParticleLights()` to feed particle lights whenever EITHER `smokeSystem.macroClouds.length > 0` OR live GPU smoke puffs exist (so small rising/burst smoke puffs are also revealed by passing rockets and stars!).
3. **`./src/environment/CloudSystem.js` & `../firework-engine/src/systems/SkyLightReactionSystem.js`**:
   - Lower nocturnal cloud base brightness to a deep moonlit silhouette so clouds pop dramatically when illuminated by high-altitude bursts.
   - Calibrate `baseAmbientIntensity` and `baseHemisphereIntensity` to nocturnal defaults.

## Phase 2: Unified Light-Reveal on Terrain, Mountains, Launchers & Editor Worklight
1. **Shared Light-Reveal Material Hook (`./src/core/NocturnalLightReveal.js`)**:
   - Create a lightweight, zero-recompilation `applyNocturnalLightReveal(material, sharedUniforms)` helper using `onBeforeCompile` that injects the shared `4` burst lights + `8` firework particle lights into static scene meshes (`Terrain`, `Mountains`, `Launchers`, `Stage`) using world-space distance attenuation (`vRevealWorldPos`) and smooth white-dominant firework tinting.
   - Sync `sharedUniforms` directly from `SmokeSystem`'s already-smoothed temporal EMA light arrays (`uLightPositions[4]`, `uLightColors[4]`, `uLightIntensities[4]`, `uLightRadii[4]`, `uParticleLightPos[8]`, `uParticleLightColor[8]`, `uParticleLightCount`) so terrain, launchers, smoke, and water reflections share a single source of truth before both the `WaterSurface` reflection pass and the main render pass.
2. **Editor Worklight Auto-Fade**:
   - Track playback/recording state (`setPlaybackDarkMode(isPlayingOrRecording)`) and smoothly lerp `uWorklightFactor` (`1.0` in Edit/Pause -> `0.0` in Playback/Record over `~250ms`) so launchers/terrain stay easy to inspect while editing and drop cleanly into nocturnal light-reveal during playback.
   - Keep `WaterSurface` reflections synchronized with the same shared light uniforms.

## Verification
- Unit tests in `../firework-engine/tests/systems/SmokeSystemDualPipeline.test.js` covering `setMoonIllumination`, shared `uParticleLightPos` binding on both `smokeMaterial` and `macroCanopyMaterial`, and nocturnal ambient floor bounds.
- Unit tests in `./tests/core/NocturnalLightReveal.test.js` covering shared uniform synchronization, worklight playback fade transition, and `onBeforeCompile` shader injection.
- Full `npm test` in both `firework-engine` and Studio + `npm run build`.
