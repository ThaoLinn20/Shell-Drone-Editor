# FDShowStudio - Tài liệu Nhà phát triển (Nhánh `dev`)

**Ngôn ngữ:** [English](README_en.md) | [Tiếng Việt](README_vi.md) | [日本語](README_ja.md) | [中文](README_zh.md)

**FDShowStudio** là phần mềm thiết kế, biên kịch và mô phỏng trình diễn pháo hoa 3D (xây dựng bằng Three.js, Vite và Electron). Tài liệu này dành cho nhà phát triển làm việc trực tiếp trên mã nguồn nhánh `dev`.

---

## Yêu cầu & Cài đặt nhanh

Yêu cầu môi trường: **[Node.js](https://nodejs.org/) >= 18** và **[Git](https://git-scm.com/)**.

```bash
git clone -b dev https://github.com/ThaoLinn20/Shell-Drone-Editor.git
cd Shell-Drone-Editor
npm install
```

---

## Các lệnh phát triển

| Lệnh | Mô tả |
| :--- | :--- |
| `npm run electron:dev` | Chạy ứng dụng Desktop bằng Electron (khuyên dùng, hỗ trợ lưu file trực tiếp `Ctrl + S` và đầy đủ tính năng native). |
| `npm run dev` | Chạy máy chủ Vite trên trình duyệt tại `http://localhost:5173` (khi lưu sẽ tải file qua trình duyệt). |
| `npm test` | Chạy toàn bộ bộ kiểm thử tự động bằng Vitest. |
| `npm run build` | Biên dịch bản production web bundle ra thư mục `dist/`. |
| `npm run electron:build` | Biên dịch và đóng gói ứng dụng Windows (`.exe` và `.zip`) vào thư mục `dist-electron/`. |

---

## Thư viện dùng chung (`@shell-drone/firework-engine`)

Toàn bộ logic vật lý, hình dạng (Shape), động học (Dynamics), shader và hiệu ứng pháo hoa được quản lý tập trung tại kho mã nguồn **[`@shell-drone/firework-engine`](https://github.com/ThaoLinn20/firework-engine)**. Không chỉnh sửa trực tiếp logic lõi của engine trong repo Studio.

- **Cập nhật engine mới nhất vào Studio:**
  ```bash
  npm update @shell-drone/firework-engine
  ```

- **Quy trình thêm hoặc chỉnh sửa hiệu ứng pháo hoa:**
  1. Thực hiện thay đổi trong repo `../firework-engine` (theo mô hình Component-based Composition).
  2. Chạy `npm test` và `npm run build` tại `firework-engine`.
  3. Commit và push lên nhánh `main` của `firework-engine`.
  4. Chạy `npm update @shell-drone/firework-engine` tại repo Studio để đồng bộ bản mới nhất.

---

## Tài liệu liên quan

- **Ghi chú phát hành:** [RELEASE_NOTES.md](../../RELEASE_NOTES.md)
- **Giấy phép:** [MIT License](../../LICENSE)
