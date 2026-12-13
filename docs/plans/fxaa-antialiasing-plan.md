# Anti-Aliasing and FXAA Plan

## Current State
- `renderingConfig.renderer.antialias` is `true` in [rendering.js](../../src/config/rendering.js), which applies to the default backbuffer when post-processing is bypassed.
- `PostProcessingPipeline` in [PostProcessingPipeline.js](../../src/core/PostProcessingPipeline.js) renders the scene into an offscreen `THREE.WebGLRenderTarget` with `THREE.HalfFloatType` for HDR bloom. Offscreen render targets do not inherit WebGL backbuffer MSAA unless `samples` is configured on WebGL2 or a post-process anti-aliasing pass is active.
- `renderingConfig.post.aa.enabled` is currently `false`, so `this.aaPass` (`FXAAShader`) is not constructed. Because of this, `fxaaEnabled` was removed from `QUALITY_PROFILES` in [settings.js](../../src/config/settings.js) to avoid dead configuration until anti-aliasing is intentionally designed and tested.

## Options to Evaluate
1. **WebGL2 Offscreen MSAA (`WebGLRenderTarget` with `samples: 4`)**
   - Pros: Smooths geometric edges such as launch barges, mountains, lake horizon, and UI gizmos without softening sub-pixel firework star cores.
   - Cons: Higher GPU memory bandwidth on integrated GPUs; needs fallback to `samples: 0` on WebGL1 or low quality tier.
2. **FXAA ShaderPass (`FXAAShader` after `OutputPass`)**
   - Pros: Lightweight single fullscreen pass, works on both WebGL1 and WebGL2, easy to toggle live per quality tier.
   - Cons: Luminance-based edge blur can slightly soften sharp 1-2px firework star heads and fine trails if not tuned carefully.
3. **Hybrid Strategy by Quality Profile**
   - `low`: Anti-aliasing disabled (`samples: 0`, no `aaPass`).
   - `medium`: `samples: 2` or FXAA pass.
   - `high`: `samples: 4` MSAA on WebGL2 HDR render target (preserves pin-sharp star cores while eliminating polygon aliasing).

## Implementation Checklist When Ready
- [ ] Benchmark GPU frame time and visual sharpness of small firework star heads under FXAA vs WebGL2 MSAA `samples: 2 / 4` on `HalfFloatType` render targets.
- [ ] Add an explicit anti-aliasing strategy in [PostProcessingPipeline.js](../../src/core/PostProcessingPipeline.js) wired to `QUALITY_PROFILES` in [settings.js](../../src/config/settings.js).
- [ ] Handle WebGL context compatibility safely (fallback when `isWebGL2` is false or `samples` unsupported).
- [ ] Verify video export in [FullShowRecordingService.js](../../src/core/FullShowRecordingService.js) renders cleanly without black frames or readback errors on MSAA render targets.
- [ ] Add unit tests verifying AA tier switching on `low`, `medium`, and `high` profiles.
