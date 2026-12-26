# Research Progress Management System

Hệ thống quản lý tiến độ nghiên cứu khoa học (dự án, nhiệm vụ, tài liệu, phân quyền).

## Tính năng

- **Dự án & nhiệm vụ:** Kanban, trạng thái, deadline, chấm điểm nhiệm vụ, nhãn (labels), file đính kèm, bình luận
- **Tài liệu:** upload, quản lý file (tùy chọn Cloudinary)
- **Tìm kiếm:** theo từ (không dấu, gõ sai, cả nội dung tệp) + **semantic** (pgvector + embedding, Gemini, bật qua `GEMINI_API_KEY`)
- **Người dùng:** đăng ký/đăng nhập, JWT, vai trò (admin / giảng viên / sinh viên)
- **Admin:** quản lý user, import/export, cài đặt hệ thống (email, storage, bảo trì), nhật ký/audit
- **Real-time:** thông báo qua Socket.io
- **Khác:** analytics/báo cáo, bộ lọc nâng cao, chế độ bảo trì, rate limit, gửi mail (SMTP tùy chọn)

## Công nghệ

| Tầng     | Stack                                                |
| -------- | ---------------------------------------------------- |
| Frontend | React 18, TypeScript, Vite, TailwindCSS, React Query |
| Backend  | Node.js, Express, TypeScript, Prisma, Socket.io      |
| Dữ liệu  | PostgreSQL 16 + **pgvector** (semantic search)       |

## Chạy bằng Docker

**Dev:**

```bash
docker compose up --build
```

Web: `http://localhost` (nginx), API qua proxy; Postgres host: `localhost:5432`.

**Production:** dùng riêng `docker-compose.prod.yml` (không merge với file dev):

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production up --build
```

Chi tiết image tag xem comment đầu `docker-compose.prod.yml`.

## Cài đặt local (không Docker)

### Yêu cầu

- Node.js 24+
- PostgreSQL 16+ có extension **pgvector**

### Thiết lập

Chạy ở thư mục gốc của repo:

```bash
corepack enable        # bật Yarn, chỉ cần một lần (Windows: mở terminal bằng quyền Admin)
yarn install
yarn setup             # tạo các file .env còn thiếu từ file mẫu
```

Điền `DATABASE_URL`, `JWT_SECRET`... trong `backend/.env`, rồi:

```bash
yarn db:up             # PostgreSQL + pgvector bằng Docker (bỏ qua nếu máy đã có sẵn)
yarn db:migrate
yarn db:seed           # dữ liệu mẫu
yarn dev               # backend :3000 và frontend :5173
```

Nếu dùng `yarn db:up`, user/mật khẩu/tên database trong `DATABASE_URL` phải khớp `.env.docker`.

## Các lệnh

| Lệnh                                           | Việc                                                                          |
| ---------------------------------------------- | ----------------------------------------------------------------------------- |
| `yarn dev`                                     | Chạy backend và frontend cùng lúc (chạy riêng: `dev:backend`, `dev:frontend`) |
| `yarn build`                                   | Build cả hai (build riêng: `build:backend`, `build:frontend`)                 |
| `yarn check`                                   | Kiểm tra định dạng, lint và kiểu dữ liệu, giống CI                            |
| `yarn lint:fix`, `yarn format`                 | Tự sửa lỗi lint, định dạng code                                               |
| `yarn test`                                    | Test API; cần backend đang chạy với dữ liệu mẫu                               |
| `yarn clean`                                   | Xóa thư mục build                                                             |
| `yarn db:migrate`                              | Áp dụng migration và tạo lại Prisma Client                                    |
| `yarn db:migration <tên>`                      | Tạo migration mới sau khi sửa `schema.prisma`                                 |
| `yarn db:seed`, `yarn db:studio`               | Nạp dữ liệu mẫu, mở Prisma Studio                                             |
| `yarn docker:up`, `docker:down`, `docker:logs` | Bật, tắt, xem log toàn bộ hệ thống bằng Docker                                |
| `yarn docker:prod`                             | Build và chạy bằng `docker-compose.prod.yml`                                  |

Thêm gói: `yarn workspace backend add <gói>` hoặc `yarn workspace frontend add <gói>`.

Khi commit, các file đã stage được lint và định dạng tự động.
