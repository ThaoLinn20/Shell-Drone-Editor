---
name: ds-implement-plan
description: Reads the project implementation and testing Google Sheet, extracts items whose "Tiến độ" column is set to "Yêu cầu Antigravity đọc", and invokes bmad-party-mode to discuss and plan them.
---

# Implement Plan from Google Sheet (ds-implement-plan)

Read the tracked ideas from the project's Google Sheet, extract every item marked `"Yêu cầu Antigravity đọc"`, and start a multi-agent roundtable discussion using `bmad-party-mode`.

## Target Spreadsheet

- **URL**: `https://docs.google.com/spreadsheets/d/1_mJEn5I4abCMzwYt0BIMWK5SCWayiiRI--RKRnthw3w/edit?gid=0#gid=0`
- **Spreadsheet ID**: `1_mJEn5I4abCMzwYt0BIMWK5SCWayiiRI--RKRnthw3w`
- **Target Sheet**: `gid=0` (first sheet)

## Critical Rules

1. **Controlled Sheet Updates**: During the initial read and `bmad-party-mode` discussion, only read the spreadsheet. Only update `Tiến độ` and `AI test` cells at the explicit lifecycle milestones in Step 5, using the narrowest single-cell range (`gsheets mutate write`) after confirming the exact row number and column letter.
2. **Match Sheet Casing & Validation**: Check the sheet's existing summary/dropdown values (such as `Đang thực thi` and `Hoàn thành`) so formulas and data validation stay valid.
3. **Trim Header & Cell Whitespace**: Column headers (such as `Tiến độ `) or cell values may contain trailing spaces or newlines. Always trim whitespace before matching.
4. **Follow Firework Engine Rules**: When extracted ideas involve firework shapes, dynamics, effects, shaders, or presets, remind the discussion context that physics/rendering edits belong in `../firework-engine` rather than `src/`.

## Workflow Steps

### 1. Read the Google Sheet

1. Read the `gsheets` skill (`C:\Users\aotra\.gemini\config\plugins\gsheets\skills\gsheets\SKILL.md`) if you have not already loaded it in this session.
2. Fetch the sheet data using `gsheets`:
   - Run `gsheets readonly list-sheets 1_mJEn5I4abCMzwYt0BIMWK5SCWayiiRI--RKRnthw3w` to confirm the sheet name for `gid=0`.
   - Run `gsheets readonly read-all 1_mJEn5I4abCMzwYt0BIMWK5SCWayiiRI--RKRnthw3w --json` (or `gsheets readonly read 1_mJEn5I4abCMzwYt0BIMWK5SCWayiiRI--RKRnthw3w "<SheetName>!A1:Z200"`).
3. If `gsheets` is unavailable or fails, fall back to `gdrive readonly export 1_mJEn5I4abCMzwYt0BIMWK5SCWayiiRI--RKRnthw3w "<scratch_dir>/plan.csv" --format csv` and read the exported CSV.

### 2. Filter Matching Rows

1. Locate the header row containing: `ID`, `Loại`, `Ý tưởng`, `Độ ưu tiên`, `Tiến độ`, `AI test`, `test thủ công`, `trạng thái`, `ghi chú`.
2. Filter all data rows where the trimmed `Tiến độ` column equals `"Yêu cầu Antigravity đọc"`.
3. If **no rows** match `"Yêu cầu Antigravity đọc"`:
   - Inform the user that no items currently have `Tiến độ = "Yêu cầu Antigravity đọc"`.
   - From the remaining incomplete rows that have a non-empty `Ý tưởng` (for example, `Tiến độ` is `"Kế hoạch"` or not `"Hoàn thành"`), sort them by `Độ ưu tiên` from **highest to lowest** (`Cao` / `Khẩn cấp` > `Trung bình` > `Thấp`, breaking ties by `ID` ascending).
   - Suggest the top 3 to 5 items (showing `ID`, `Loại`, `Độ ưu tiên`, `Tiến độ`, and `Ý tưởng`) and ask the user which item(s) they want to pick for `bmad-party-mode` discussion—do not start `bmad-party-mode` until the user selects one.

### 3. Extract & Present Selected Ideas

For each matching row, extract:
- `ID`
- `Loại`
- `Ý tưởng`
- `Độ ưu tiên`
- `trạng thái`
- `ghi chú` (if non-empty)

Display a brief, structured summary of the extracted items to the user before starting the roundtable.

### 4. Invoke `bmad-party-mode`

1. Read `e:\shell-drone-animation\.agents\skills\bmad-party-mode\SKILL.md` and follow its full **On Activation** and **The Core Loop** instructions:
   - Load `{project-root}/_bmad/core/config.yaml` and `{project-root}/_bmad/_config/agent-manifest.csv`.
   - Load `project-context.md` if present.
   - Select 2 to 4 relevant BMAD agents based on the extracted ideas (for example: Architect, Developer, PM/Analyst, or UX/QA depending on the ideas).
   - Pass the extracted ideas (including `ID`, `Loại`, `Ý tưởng`, `Độ ưu tiên`, and `ghi chú`) as the discussion prompt to the spawned subagents in parallel (or run in `--solo` mode only if the user explicitly passed `--solo`).
2. Present each agent's unabridged response to the user as specified by `bmad-party-mode`, followed by a brief orchestrator note if helpful to guide next steps.

### 5. Update Sheet Status Across Implementation Lifecycle

Track the exact row index and column letters for `Tiến độ` and `AI test` from Step 1, and update only those individual cells using `gsheets mutate write`:

1. **On User Approval & Start of Coding**:
   - When the user approves the idea(s) after the `bmad-party-mode` discussion and coding begins, update `Tiến độ` for each approved item to `"Đang thực thi"`.
2. **On User Confirmation of Completion**:
   - Do **not** mark an item completed automatically after coding or running tests.
   - Only after the user explicitly confirms the task is complete, update:
     - `Tiến độ` -> `"Hoàn thành"`
     - `AI test` -> `"Thành công"` (or the exact matching dropdown option in the `AI test` column, e.g. via `gsheets readonly inspect-cell` if unsure).
