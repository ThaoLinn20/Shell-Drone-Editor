# FDShowStudio - 开发者文档（`dev` 分支）

**语言:** [English](README_en.md) | [Tiếng Việt](README_vi.md) | [日本語](README_ja.md) | [中文](README_zh.md)

**FDShowStudio** 是一款基于 Three.js、Vite 与 Electron 构建的 3D 烟花表演设计、编排与模拟软件。本文档面向在 `dev` 分支直接参与源码开发的人员。

---

## 环境要求与快速安装

前置依赖：**[Node.js](https://nodejs.org/) >= 18** 与 **[Git](https://git-scm.com/)**。

```bash
git clone -b dev https://github.com/ThaoLinn20/Shell-Drone-Editor.git
cd Shell-Drone-Editor
npm install
```

---

## 常用开发命令

| 命令 | 说明 |
| :--- | :--- |
| `npm run electron:dev` | 使用 Electron 启动桌面端应用（推荐，支持 `Ctrl + S` 直接保存及完整原生功能）。 |
| `npm run dev` | 启动 Vite 浏览器开发服务器，地址为 `http://localhost:5173`（保存时通过浏览器下载文件）。 |
| `npm test` | 使用 Vitest 运行全部自动化单元测试。 |
| `npm run build` | 编译生产环境 Web 资源到 `dist/` 目录。 |
| `npm run electron:build` | 编译并打包 Windows 桌面安装包（`.exe` 与 `.zip`）到 `dist-electron/` 目录。 |

---

## 共享烟花引擎库 (`@shell-drone/firework-engine`)

所有烟花物理模拟、几何形状（Shape）、动力学（Dynamics）、着色器与光学特效均集中维护在独立仓库 **[`@shell-drone/firework-engine`](https://github.com/ThaoLinn20/firework-engine)** 中。请勿在 Studio 仓库内直接修改核心引擎逻辑。

- **同步最新引擎到 Studio：**
  ```bash
  npm update @shell-drone/firework-engine
  ```

- **新增或修改烟花特效流程：**
  1. 在 `../firework-engine` 仓库中按组件化组合（Component-based Composition）模式进行开发。
  2. 在 `firework-engine` 目录运行 `npm test` 与 `npm run build`。
  3. 提交并推送至 `firework-engine` 的 `main` 分支。
  4. 在 Studio 仓库运行 `npm update @shell-drone/firework-engine` 同步最新版本。

---

## 相关文档

- **发布说明：** [RELEASE_NOTES.md](../../RELEASE_NOTES.md)
- **开源协议：** [MIT License](../../LICENSE)
