# FDShowStudio - Developer Documentation (`dev` Branch)

**Languages:** [English](README_en.md) | [Tiếng Việt](README_vi.md) | [日本語](README_ja.md) | [中文](README_zh.md)

**FDShowStudio** is a 3D firework show design, choreography, and simulation studio built with Three.js, Vite, and Electron. This guide is for developers working directly with the source code on the `dev` branch.

---

## Requirements & Quick Setup

Prerequisites: **[Node.js](https://nodejs.org/) >= 18** and **[Git](https://git-scm.com/)**.

```bash
git clone -b dev https://github.com/ThaoLinn20/Shell-Drone-Editor.git
cd Shell-Drone-Editor
npm install
```

---

## Development Commands

| Command | Description |
| :--- | :--- |
| `npm run electron:dev` | Run the Desktop app with Electron (recommended; enables direct file saving via `Ctrl + S` and full native features). |
| `npm run dev` | Run the Vite dev server in the browser at `http://localhost:5173` (saving downloads files via the browser). |
| `npm test` | Run the full automated unit test suite with Vitest. |
| `npm run build` | Build the production web bundle into `dist/`. |
| `npm run electron:build` | Build and package the Windows Desktop app (`.exe` and `.zip`) into `dist-electron/`. |

---

## Shared Library (`@shell-drone/firework-engine`)

All firework physics, shapes, dynamics, shaders, and optical effects are maintained centrally in **[`@shell-drone/firework-engine`](https://github.com/ThaoLinn20/firework-engine)**. Do not edit core engine logic directly inside this Studio repository.

- **Update Studio to the latest engine:**
  ```bash
  npm update @shell-drone/firework-engine
  ```

- **Workflow for adding or modifying firework effects:**
  1. Make changes in the `../firework-engine` repository following Component-based Composition.
  2. Run `npm test` and `npm run build` inside `firework-engine`.
  3. Commit and push to the `main` branch of `firework-engine`.
  4. Run `npm update @shell-drone/firework-engine` in this Studio repo to sync the latest build.

---

## Related Documentation

- **Release Notes:** [RELEASE_NOTES.md](../../RELEASE_NOTES.md)
- **License:** [MIT License](../../LICENSE)
