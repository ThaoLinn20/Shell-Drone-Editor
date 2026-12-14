---
name: ds-generate-release-notes
description: Full end-to-end release workflow that verifies tests, bumps semantic version, builds and packages the Electron application (including auto-update metadata), generates release notes and Facebook announcement post, creates a git tag, and pushes/publishes the release. Use when the user asks to generate release notes or create a new release.
---

# Generate Release Notes, Build, Tag & Publish Release

When the user asks you to generate release notes or create a new release, execute the full release pipeline below instead of only updating Markdown files. Follow these STRICT rules:

**CRITICAL RULES:**
1. **NO ICONS OR EMOJIS**: Do not use any emojis (like rocket, bug, fire, etc.) anywhere in the output, release notes, commit messages, or Facebook post. Keep everything strictly text-only and professional.
2. **ENGLISH ONLY FOR RELEASE_NOTES.md**: The generated `RELEASE_NOTES.md` MUST be written entirely in English, regardless of the language used in the commit messages or the user's prompt.
3. **CONCISE VIETNAMESE FACEBOOK POST (TIẾNG VIỆT CÓ DẤU)**: The post in `docs/details/facebook-detail-release-update.md` must be written concisely in proper accented Vietnamese (Tiếng Việt có dấu đầy đủ) in a single compact section (no long bilingual duplicate), suitable for social media groups and fanpages.
4. **INCLUDE GITHUB RELEASE LINK IN FACEBOOK POST**: Always include the direct GitHub Release page URL for the new version (`https://github.com/ThaoLinn20/Shell-Drone-Editor/releases/tag/[New Version Tag]`) in the Facebook announcement text so users can jump straight to the downloads.
5. **PLAIN-LANGUAGE HEADLINE BULLETS (NO JARGON, NO COLON EXPLANATIONS)**: Keep each bullet point in the Facebook post strictly to one short, natural Vietnamese headline that any general user understands, avoiding app/UI jargon or English parameter names and without adding `: <explanation>` after it.
6. **MANDATORY HASHTAGS IN FACEBOOK POST**: Always append the official hashtags `#FDShowStudio #fireworksimulator` at the end of the Facebook post.
7. **MANDATORY SECTIONS IN RELEASE_NOTES.md**: You must use exactly the main sections defined below (Downloads, Features, Bug Fixes, Updates, Chores). If a section has no relevant commits, you may omit that section.
8. **NON-TECHNICAL DESCRIPTIONS**: All descriptions must be extremely concise, simple, and easy to understand for non-technical users. Avoid coding jargon (such as 'instanced rendering', 'draw calls', 'vertex shader', 'buffer allocation') and instead focus on user-facing benefits (e.g., write 'Improved display performance when spawning many fireworks' instead of 'implemented instanced shell rendering to reduce draw calls').
9. **NEVER RELEASE BROKEN BUILDS**: Every release MUST pass the full test suite (`npm test`) and production build (`npm run build` / `npm run electron:build`) BEFORE committing, tagging, or publishing.
10. **AUTONOMOUS SEMVER DECISION & BRANCH SAFETY**: Unless the user explicitly specifies a target version argument, the AI MUST autonomously decide the next Semantic Version (`MAJOR.MINOR.PATCH`) by analyzing the commits since the last tag (and `../firework-engine` updates if any). Only stop to confirm a branch-vs-tag mismatch if the user explicitly typed a version that conflicts with an embedded version in the active branch name (e.g. active branch is `feat/v3.5.7` and user explicitly asks for `v3.5.8`).

## 1. Pre-flight Checks & Fetch Commits Since Last Tag
- Check active git branch: `git branch --show-current`. If the user explicitly passed a version tag that mismatches an embedded version in the branch name, stop and confirm before bumping versions or creating tags; otherwise proceed with autonomous SemVer determination.
- Check working tree status (`git status -s`) so unintended temporary files are not accidentally tagged.
- Sync `@shell-drone/firework-engine` in `package-lock.json` by running `npm update @shell-drone/firework-engine` so GitHub Actions CI (`npm ci`) uses the exact same engine commit as local development.
- Find the most recent git tag: `git describe --tags --abbrev=0`.
- If no tags exist, get all commits from the beginning: `git log --oneline`.
- Otherwise, get all commits from the last tag to HEAD: `git log <last_tag>..HEAD --oneline`.
- Run `npm test` early to confirm the codebase is healthy before preparing the release. If tests fail, stop and report the failure instead of creating a broken release.

## 2. Determine New Version (Autonomous SemVer)
- If the user did not explicitly override the version, inspect all commits since the last tag (and any updated `@shell-drone/firework-engine` commits) and automatically choose the next version using Semantic Versioning:
  - **Major (`X.0.0`)**: Breaking changes to show JSON schemas, core coordinate/physics contracts, or major architectural/UI overhauls incompatible with prior versions.
  - **Minor (`3.Y.0`)**: Significant new user-facing features (`feat`) or new editor tools/presets/effects that remain backward-compatible with existing shows. Always reset `PATCH` to `0` (e.g. `v3.5.6` -> `v3.6.0`).
  - **Patch (`3.5.Z`)**: Bug fixes (`fix`), small visual/UX/performance refinements, documentation, or maintenance that preserve backward compatibility (e.g. `v3.5.6` -> `v3.5.7`).
- Determine the new tag name (`v<MAJOR>.<MINOR>.<PATCH>`) and state briefly why that bump level was chosen.

## 3. Analyze and Categorize
Categorize the fetched commits into the following standard groups:
- **Features** (`feat`, `add`, new functionalities)
- **Bug Fixes** (`fix`, `bug`, resolved issues)
- **Updates** (`refactor`, `perf`, `update`, optimizations)
- **Chores** (`docs`, `chore`, `test`, maintenance)

## 4. Update Version in package.json and package-lock.json
- Bump the version cleanly without creating a tag yet:
  `npm version <new_version_without_v> --no-git-tag-version`
  (For example, `npm version 3.4.0 --no-git-tag-version`). This keeps both `package.json` and `package-lock.json` synchronized so `npm ci` in CI/CD works cleanly.

## 5. Run Full Test Suite & Vite Production Bundle
Run verification steps locally without duplicating the full Electron packaging that GitHub Actions performs:
1. Run full unit tests:
   `npm test`
2. Verify production Vite bundle compiles cleanly:
   `npm run build`
3. Optional local packaging: only run `npm run electron:build` locally if debugging Windows installer output or publishing manually from local. Normally CI (`.github/workflows/release.yml`) builds and publishes the NSIS `.exe`, `.exe.blockmap`, portable `.zip`, and `latest.yml` once on tag push.

## 6. Determine Download Links (for RELEASE_NOTES.md only)
Determine the exact download URLs for `.exe` (Windows Installer) and `.zip` (Portable Archive):
1. **User-Provided Link**: If the user provided a download URL or draft release hash in their message, use that exact base path and file names.
2. **Standard Canonical Release URL Structure** (`package.json` configures `nsis.artifactName: "${productName}-Setup-${version}.${ext}"` so installer names use dashes cleanly without spaces):
   - Base URL: `https://github.com/ThaoLinn20/Shell-Drone-Editor/releases/download/[New Version Tag]/`
   - Windows Installer (.exe): `[FDShowStudio-Setup-<version>.exe](https://github.com/ThaoLinn20/Shell-Drone-Editor/releases/download/[New Version Tag]/FDShowStudio-Setup-<version>.exe)`
   - Portable Archive (.zip): `[FDShowStudio-<version>-win.zip](https://github.com/ThaoLinn20/Shell-Drone-Editor/releases/download/[New Version Tag]/FDShowStudio-<version>-win.zip)`
   - All Release Assets: `[GitHub Releases [New Version Tag]](https://github.com/ThaoLinn20/Shell-Drone-Editor/releases/tag/[New Version Tag])`

## 7. Format the Canonical Release Notes (RELEASE_NOTES.md)
Structure the output using Markdown IN ENGLISH. Use exactly this structure:

```markdown
# Release Notes - [New Version Tag]

## Downloads
- Windows Installer (.exe): [<exact-exe-filename>](https://github.com/ThaoLinn20/Shell-Drone-Editor/releases/download/[New Version Tag]/<exact-exe-filename>)
- Portable Archive (.zip): [<exact-zip-filename>](https://github.com/ThaoLinn20/Shell-Drone-Editor/releases/download/[New Version Tag]/<exact-zip-filename>)
- All Release Assets: [GitHub Releases [New Version Tag]](https://github.com/ThaoLinn20/Shell-Drone-Editor/releases/tag/[New Version Tag])

## Features
- [Short description of the new feature in English]
- ...

## Bug Fixes
- [Short description of the fix in English]
- ...

## Updates
- [Short description of the update in English]
- ...

## Chores
- [Short description of the chore in English]
- ...
```

## 8. Format the Facebook Announcement Post (facebook-detail-release-update.md)
Generate a concise announcement post in `docs/details/facebook-detail-release-update.md`.
It must strictly follow these rules:
1. **Concise Vietnamese with full accents (Tiếng Việt có dấu đầy đủ, ngắn gọn, 1 bản duy nhất)**.
2. **INCLUDE RELEASE LINK**: Include the direct GitHub Release URL (`https://github.com/ThaoLinn20/Shell-Drone-Editor/releases/tag/[New Version Tag]`) in the post text.
3. **Mandatory Hashtags**: End with `#FDShowStudio #fireworksimulator`.
4. **No Emojis**: Keep it text-only and clean.

Template:

```markdown
# Cập nhật phiên bản mới: FDShowStudio [New Version Tag]

Chào cả nhà, bản cập nhật [New Version Tag] của FDShowStudio đã chính thức ra mắt với nhiều tính năng mới hấp dẫn cùng các cải tiến tối ưu giúp trải nghiệm tạo show mượt mà và trực quan hơn!

Các điểm mới nổi bật:
- [Ý chính 1]
- [Ý chính 2]
- [Sửa lỗi & tối ưu nổi bật]

Tải bản cài đặt (.exe) hoặc bản chạy ngay (.zip) tại:
https://github.com/ThaoLinn20/Shell-Drone-Editor/releases/tag/[New Version Tag]

Mọi người tải về trải nghiệm và để lại góp ý nhé!

#FDShowStudio #fireworksimulator
```

## 9. Save the Release Notes Files
Use the file writing tool to save both release files:
- Completely OVERWRITE `RELEASE_NOTES.md` with the English technical release notes.
- Completely OVERWRITE `docs/details/facebook-detail-release-update.md` with the concise Vietnamese Facebook announcement post including the GitHub Release URL.

## 10. Stage, Commit, Tag, Push, and Publish Release Assets
After tests pass, the local Electron build is verified, and release files are saved:
1. Stage release files:
   `git add package.json package-lock.json RELEASE_NOTES.md docs/details/facebook-detail-release-update.md`
2. Commit:
   `git commit -m "docs: release <new_version>"`
3. Create git tag:
   `git tag <new_version>`
4. Push commit and tag to remote:
   `git push origin HEAD`
   `git push origin <new_version>`
5. Merge release branch into `dev`:
   - If the active branch is not `dev` (let `<release_branch>` be the current branch name):
     - Checkout `dev` and sync with remote: `git checkout dev && git pull origin dev`
     - Merge the release branch into `dev` preserving branch topology: `git merge --no-ff <release_branch>`
     - If a merge conflict occurs, STOP immediately, leave the repository state clear, and report the conflicting files to the user so they can resolve them manually.
     - Push `dev` to remote: `git push origin dev`
     - Switch back to `<release_branch>` (optional, or report clearly which branch is currently checked out).
   - If the active branch is already `dev`, `git push origin HEAD` in step 4 has already updated `origin/dev`.
6. Publish release assets to GitHub Releases so `electron-updater` can detect and auto-update existing installations:
   - **Primary (CI/CD via `.github/workflows/release.yml`)**: Pushing tag `v*` automatically triggers the GitHub Actions workflow `Build and Release Windows App` to run `npm ci`, `npm test`, `npm run electron:publish` (`electron-builder --publish always`), and `gh release edit` to populate the GitHub Release title and body directly from `RELEASE_NOTES.md`.
   - **Local fallback (when `GH_TOKEN` is set in environment and user prefers local publishing)**: Run `npm run electron:publish` (or verify release assets via `gh release view <new_version>` if `gh` CLI is available).
   - **Final Verification**: Confirm to the user that tests passed, `dist-electron/` artifacts (`latest.yml`, `.blockmap`, `.exe`) were verified, tag `<new_version>` was pushed, and either GitHub Actions workflow was triggered or local publish completed. Remind the user never to delete `latest.yml` or `.blockmap` from GitHub Release assets, as `electron-updater` depends on them for auto-updates.
