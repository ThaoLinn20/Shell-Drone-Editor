# FDShowStudio - 開発者向けドキュメント（`dev` ブランチ）

**言語:** [English](README_en.md) | [Tiếng Việt](README_vi.md) | [日本語](README_ja.md) | [中文](README_zh.md)

**FDShowStudio** は、Three.js・Vite・Electron で構築された 3D 花火ショーの設計・演出・シミュレーションソフトウェアです。このドキュメントは `dev` ブランチのソースコードで開発を行う開発者向けです。

---

## 動作要件とクイックセットアップ

必要な環境: **[Node.js](https://nodejs.org/) >= 18** および **[Git](https://git-scm.com/)**。

```bash
git clone -b dev https://github.com/ThaoLinn20/Shell-Drone-Editor.git
cd Shell-Drone-Editor
npm install
```

---

## 主な開発コマンド

| コマンド | 説明 |
| :--- | :--- |
| `npm run electron:dev` | Electron でデスクトップアプリを起動します（推奨。`Ctrl + S` による直接保存やネイティブ機能を利用可能）。 |
| `npm run dev` | ブラウザ向けに Vite 開発サーバー（`http://localhost:5173`）を起動します（保存時はブラウザ経由でダウンロード）。 |
| `npm test` | Vitest による自動ユニットテスト一式を実行します。 |
| `npm run build` | 本番用 Web バンドルを `dist/` にビルドします。 |
| `npm run electron:build` | Windows デスクトップアプリ（`.exe` および `.zip`）を `dist-electron/` にパッケージングします。 |

---

## 共通エンジンライブラリ (`@shell-drone/firework-engine`)

花火の物理計算、形状（Shape）、動力学（Dynamics）、シェーダー、光学エフェクトはすべて独立リポジトリ **[`@shell-drone/firework-engine`](https://github.com/ThaoLinn20/firework-engine)** で一元管理されています。Studio リポジトリ側でエンジンのコアロジックを直接編集しないでください。

- **最新のエンジンを Studio に同期:**
  ```bash
  npm update @shell-drone/firework-engine
  ```

- **花火エフェクトの追加・変更フロー:**
  1. `../firework-engine` リポジトリで Component-based Composition に沿って実装します。
  2. `firework-engine` 内で `npm test` と `npm run build` を実行します。
  3. `firework-engine` の `main` ブランチへコミット・プッシュします。
  4. Studio リポジトリで `npm update @shell-drone/firework-engine` を実行して最新版を取り込みます。

---

## 関連ドキュメント

- **リリースノート:** [RELEASE_NOTES.md](../../RELEASE_NOTES.md)
- **ライセンス:** [MIT License](../../LICENSE)
