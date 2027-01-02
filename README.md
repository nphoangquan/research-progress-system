# Research Progress Management System

Hệ thống quản lý tiến độ nghiên cứu khoa học (dự án, nhiệm vụ, tài liệu, phân quyền).

## Tính năng

- **Dự án & nhiệm vụ:** Kanban, trạng thái, deadline, xin gia hạn, chấm điểm nhiệm vụ, nhãn (labels), file đính kèm, bình luận
- **Tài liệu:** upload, quản lý file; tệp nằm trên server và chỉ tải được khi có quyền
- **Tìm kiếm:** theo từ (không dấu, gõ sai, cả nội dung tệp) + **semantic** (pgvector + embedding, Gemini, bật qua `GEMINI_API_KEY`)
- **Người dùng:** đăng ký/đăng nhập, JWT, vai trò (admin / giảng viên / sinh viên)
- **Admin:** quản lý user, import/export, cài đặt hệ thống (email, storage, bảo trì), nhật ký/audit
- **Real-time:** thông báo qua Socket.io
- **Khác:** analytics/báo cáo, bộ lọc nâng cao, chế độ bảo trì, rate limit, gửi mail (SMTP tùy chọn), email tóm tắt việc mỗi sáng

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
yarn docker:prod        # hoặc: docker compose -f docker-compose.prod.yml up -d --build
```

Backend và database đọc cấu hình từ `.env.docker` (chép từ `.env.docker.example`, đổi mật khẩu, `JWT_SECRET` và `FRONTEND_URL`).

**Quản trị viên đầu tiên:** bản cài mới chưa có tài khoản nào. Đăng ký một tài khoản trên web, rồi cấp quyền cho email đó:

```bash
docker compose -f docker-compose.prod.yml exec backend node dist/src/scripts/make-admin.js email@cua-ban
```

Chi tiết image tag xem comment đầu `docker-compose.prod.yml`.

**Theo dõi:** cho công cụ kiểm tra uptime gọi `https://<tên miền>/api/health`. Trả về 200 khi chạy tốt, 503 khi không nối được database.

**Báo lỗi:** mọi lỗi, kể cả lỗi trên trình duyệt của người đã đăng nhập, nằm trong trang Nhật ký, mục Hệ thống. Muốn nhận email khi có lỗi mới thì tạo project Node.js trên [Sentry](https://sentry.io) rồi đặt `SENTRY_DSN` trong `.env.docker`. Mỗi lỗi giống nhau chỉ gửi một lần mỗi giờ.

### Sao lưu

Bản production tự sao lưu database và tệp tải lên mỗi ngày vào thư mục `backups/`, giữ 7 ngày gần nhất. `docker compose -f docker-compose.prod.yml ps` báo `backup` là `unhealthy` nếu hơn 26 giờ chưa có bản mới.

Đặt trong file `.env` ở thư mục gốc nếu muốn đổi:

- `BACKUP_DIR`: nơi lưu. Nên trỏ sang ổ khác hoặc thư mục được đồng bộ đi nơi khác, vì hỏng ổ đĩa là mất cả dữ liệu lẫn bản sao lưu.
- `BACKUP_KEEP_DAYS`: số ngày giữ lại.

Bản sao lưu chứa toàn bộ dữ liệu người dùng và không được mã hóa, nên chỉ để ở nơi riêng tư.

```bash
# Sao lưu ngay, ví dụ trước khi cập nhật
docker compose -f docker-compose.prod.yml run --rm backup now

# Khôi phục: dừng backend, khôi phục, rồi chạy lại. Bỏ tên bản sao lưu để xem danh sách
docker compose -f docker-compose.prod.yml stop backend
docker compose -f docker-compose.prod.yml run --rm backup restore 2027-01-02_000312
docker compose -f docker-compose.prod.yml start backend
```

Database bị thay vẫn được giữ với tên `..._before_<thời điểm>`, tệp đang có không bị xóa.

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

| Lệnh                                           | Việc                                                                                            |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `yarn dev`                                     | Chạy backend và frontend cùng lúc (chạy riêng: `dev:backend`, `dev:frontend`)                   |
| `yarn build`                                   | Build cả hai (build riêng: `build:backend`, `build:frontend`)                                   |
| `yarn check`                                   | Kiểm tra định dạng, lint và kiểu dữ liệu, giống CI                                              |
| `yarn lint:fix`, `yarn format`                 | Tự sửa lỗi lint, định dạng code                                                                 |
| `yarn test`                                    | Test API; cần backend đang chạy với dữ liệu mẫu                                                 |
| `yarn clean`                                   | Xóa thư mục build                                                                               |
| `yarn db:migrate`                              | Áp dụng migration và tạo lại Prisma Client                                                      |
| `yarn db:migration <tên>`                      | Tạo migration mới sau khi sửa `schema.prisma`                                                   |
| `yarn db:seed`, `yarn db:studio`               | Nạp dữ liệu mẫu vào database trống (`RESET_DATA=true` để xóa hết rồi nạp lại), mở Prisma Studio |
| `yarn docker:up`, `docker:down`, `docker:logs` | Bật, tắt, xem log toàn bộ hệ thống bằng Docker                                                  |
| `yarn docker:prod`                             | Build và chạy bằng `docker-compose.prod.yml`                                                    |

**Tệp tải lên** nằm trong thư mục `UPLOAD_DIR` (mặc định `backend/uploads`; khi chạy Docker là volume `backend_uploads`). Nếu không chạy bằng `docker-compose.prod.yml` thì hãy tự sao lưu thư mục này cùng lúc với database: thiếu một trong hai là mất tệp.

Thêm gói: `yarn workspace backend add <gói>` hoặc `yarn workspace frontend add <gói>`.

Khi commit, các file đã stage được lint và định dạng tự động.
