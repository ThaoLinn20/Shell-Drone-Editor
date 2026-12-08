# Release Notes - v4.3.0

## Downloads
- Windows Installer (.exe): [FDShowStudio-Setup-4.3.0.exe](https://github.com/ThaoLinn20/Shell-Drone-Editor/releases/download/v4.3.0/FDShowStudio-Setup-4.3.0.exe)
- Portable Archive (.zip): [FDShowStudio-4.3.0-win.zip](https://github.com/ThaoLinn20/Shell-Drone-Editor/releases/download/v4.3.0/FDShowStudio-4.3.0-win.zip)
- All Release Assets: [GitHub Releases v4.3.0](https://github.com/ThaoLinn20/Shell-Drone-Editor/releases/tag/v4.3.0)

## Features
- Added a split-view Multi Nested Stage 2D shape editor with 3D position, rotation, and scale controls, interactive 3D tilt preview, delay scrubbing, and support for up to 8 nested stages.
- Added one-click Stage Color Blending to smoothly transition colors from the first stage to the last stage across all nested layers.
- Added the new Comet Launch Trail single-beam preset featuring a continuous launch wake and subtle apex drift.
- Added the new Wiggle Worm launch trail style with a wriggling serpentine path and occasional helical twists for both firework shells and comets.
- Added an inline color swatch directly inside the Burst Smoke toggle so smoke defaults to white and can be tinted to any custom color on demand.
- Enabled ascending sub-bursts and unified launch trail styles across all comet types.

## Bug Fixes
- Fixed missing firework trails when launching dozens of heavy-trail shells simultaneously by increasing trail capacity and smoothly balancing trail density under heavy load.
- Fixed smoke clouds disappearing abruptly when the sky becomes dense by preserving visible smoke and gently simplifying newly spawned clouds.
- Fixed smoke lighting limits so multiple simultaneous firework bursts illuminate nearby smoke clouds naturally at higher quality levels.
- Fixed oversized glowing heads on Comet Launch Trail shells so the leading tip matches the slim launch beam.

## Updates
- Reshaped Tadpole Flurry arrow sparks into a swept-back radial plume trailing cleanly around the leading star head.
- Organized Triggered Effects into a uniform two-column grid and simplified the Second Burst summary header for a cleaner inspector layout.

## Chores
- Updated translations across English, Vietnamese, Chinese, and Japanese for all new presets, launch trails, and inspector controls.
- Synchronized the core firework engine package and improved test stability across automated builds.
