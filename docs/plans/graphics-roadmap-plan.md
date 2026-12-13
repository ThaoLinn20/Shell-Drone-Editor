# Graphics & Rendering Upgrade Roadmap Plan

This plan outlines candidate graphics technologies to elevate visual realism, cinematic depth, and large-scale GPU performance in FDShowStudio on top of the current WebGL2 True HDR pipeline (`THREE.HalfFloatType`, `UnrealBloomPass`, `OutputPass`, GPU ring-buffer trails and smoke, and planar water reflections).

For deferred Anti-Aliasing / FXAA vs WebGL2 MSAA evaluation, see [fxaa-antialiasing-plan.md](./fxaa-antialiasing-plan.md).

---

## Phase 1: High-Impact Visual Realism (Low to Medium Effort)

### 1.1 AgX Tone Mapping
- **Goal**: Replace or offer `THREE.AgXToneMapping` alongside `THREE.ACESFilmicToneMapping` so high-energy red, blue, and purple firework stars transition smoothly to incandescent white at the core without hue-shifting or over-bleaching saturated rims.
- **Affected Files**:
  - [Renderer.js](../../src/core/Renderer.js)
  - [rendering.js](../../src/config/rendering.js)
  - [settings.js](../../src/config/settings.js) (optional Tone Mapping selector or default switch after visual A/B verification)
- **Verification**:
  - Visual comparison of red, blue, gold, purple, and white bursts against `ACESFilmicToneMapping`.
  - Confirm `OutputPass` applies `AgXToneMapping` once after HDR bloom with zero double tone mapping.

### 1.2 Volumetric Smoke Self-Lighting (Henyey-Greenstein Phase Function)
- **Goal**: Give firework smoke clouds true 3D depth by computing forward/back-scattering relative to active burst light sources in the smoke fragment shader (bright inner rims facing explosions, darker silhouettes along outer edges).
- **Affected Files**:
  - `../firework-engine/src/systems/SmokeSystem.js` (per `AGENTS.md`, edit strictly in `../firework-engine` and sync to Studio)
- **Quality Profile Integration**:
  - `low`: Simplified scalar light tint.
  - `medium` / `high`: Full phase-function directional rim scattering.
- **Verification**:
  - Confirm smoke clouds remain soft and never blow out to solid white during multi-shell finales.
  - Maintain 60 FPS under GPU smoke simulation.

### 1.3 Fresnel & Roughness-Based Lake Reflection Blur
- **Goal**: Modulate water mirror reflection clarity by grazing angle (Fresnel) and wave roughness so firework reflections stretch and shimmer naturally across distant water instead of looking uniformly sharp.
- **Affected Files**:
  - [SceneManager.js](../../src/core/SceneManager.js) / water shader module in `src/environment/`
  - [settings.js](../../src/config/settings.js) (`lake_reflection_resolution`, `lake_wave_distortion`)
- **Verification**:
  - Confirm near-field reflections stay crisp while mid/far-field streaks soften organically with wave distortion.

---

## Phase 2: Cinematic Post-Processing & Atmosphere (Medium Effort)

### 2.1 Subtle Lens Glare / Anamorphic Streak Pass
- **Goal**: Add an ultra-subtle optical flare/streak response strictly above a high HDR threshold (e.g. `> 2.5`) so extreme peak flashes like `terminal-flare` and large willow/chrysanthemum ignitions feel captured through a real cinema lens.
- **Affected Files**:
  - [PostProcessingPipeline.js](../../src/core/PostProcessingPipeline.js)
  - [rendering.js](../../src/config/rendering.js)
  - [settings.js](../../src/config/settings.js)
- **Quality Profile Integration**:
  - `low` / `medium`: Off by default.
  - `high`: Subtle optional toggle or calibrated low-intensity default.

### 2.2 Subtle Vignette & Reactive Ground Mist
- **Goal**:
  - Add a very gentle screen-edge vignette to frame the night sky without darkening HUD elements.
  - Add low-lying ground mist above the lake that reacts softly to `SkyLightReactionSystem` burst colors, visually tying the water, launch barges, and sky together.
- **Affected Files**:
  - [PostProcessingPipeline.js](../../src/core/PostProcessingPipeline.js)
  - `src/environment/` (mist / atmosphere layer)

---

## Phase 3: Large-Scale GPU Performance & Particle Fidelity (High Effort)

### 3.1 Particle Texture Atlas (Multi-Shape Star Sprites)
- **Goal**: Upgrade from a single uniform circular point sprite to a compact GPU texture atlas containing distinct pyrotechnic star shapes (sharp round core, stretched velocity spark, 4-point scintillation star, soft ember) selected per particle type via a vertex attribute without adding draw calls.
- **Affected Files**:
  - `../firework-engine/src/render/` (star head material & shaders)
  - `../firework-engine/src/systems/FireworkSystem.js`
- **Constraints**:
  - Must preserve `THREE.AdditiveBlending` and existing brightness/core calibration.
  - Must preserve CPU/Vitest compatibility.

### 3.2 GPU-Driven Burst Particle Kinematics (Hybrid Tier)
- **Goal**: Offload non-branching burst particle integration (closed-form damped drag + gravity + wind + thermal fade) to GPU ring-buffer VBOs (`uniform float uTime`) while keeping branching effects (`crossette`, `second-burst`, `erratic-dart`, `tadpole-flurry`) on CPU orchestration. Enables 100,000+ simultaneous burst particles at 60 FPS during finale barrages.
- **Affected Files**:
  - `../firework-engine/src/systems/FireworkSystem.js`
  - `../firework-engine/src/render/`
- **Constraints**:
  - Must maintain CPU fallback path for Vitest and low-power GPUs (mirroring `gpu_trail_simulation` and `gpu_smoke_simulation`).

---

## Recommended Implementation Order
1. **AgX Tone Mapping** (fastest win, immediate color fidelity upgrade for red/blue/purple fireworks).
2. **Fresnel & Roughness Lake Reflection Blur** (big visual realism boost on the lower half of every shot).
3. **Volumetric Smoke Self-Lighting** (elevates smoke from soft clouds to 3D illuminated plumes).
4. **Particle Texture Atlas** (distinct visual identity for strobe, scintillation, glitter, and ember stars).
5. **Lens Glare / Ground Mist** (optional cinematic polish for `high` profile and Full Show Video Export).
6. **GPU-Driven Burst Particles** (long-term scalability for massive shows).
