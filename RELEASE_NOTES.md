# Release Notes - v4.6.0

## Downloads
- Windows Installer (.exe): [FDShowStudio-Setup-4.6.0.exe](https://github.com/ThaoLinn20/Shell-Drone-Editor/releases/download/v4.6.0/FDShowStudio-Setup-4.6.0.exe)
- Portable Archive (.zip): [FDShowStudio-4.6.0-win.zip](https://github.com/ThaoLinn20/Shell-Drone-Editor/releases/download/v4.6.0/FDShowStudio-4.6.0-win.zip)
- All Release Assets: [GitHub Releases v4.6.0](https://github.com/ThaoLinn20/Shell-Drone-Editor/releases/tag/v4.6.0)

## Features
- Unified all color pickers across the inspector into one consistent palette and circular swatch layout for main shells, terminal flares, tadpole trails, multi-nested stages, and second burst shells.
- Added Random color support for Second Burst child shells, allowing each secondary burst to ignite in its own vibrant random color.

## Bug Fixes
- Fixed the Flow fish swimming effect so it activates strictly within its configured start and end time window instead of triggering immediately upon burst.
- Fixed timing window accuracy for Ghost Flare, Crackle, Strobe, Breathing Pulse, and Diamond Scintillation effects across primary, multi-nested, and second burst fireworks.
- Prevented parent firework effects from accidentally leaking into child stages during multi-nested bursts.

## Chores
- Added automated test coverage for the unified color picker, Second Burst random color batch editing, and active effect timing windows.
