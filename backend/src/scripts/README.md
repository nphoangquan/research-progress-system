# Backend Scripts

Thư mục này chứa các script tiện ích để quản lý và bảo trì hệ thống.

## Danh sách Scripts

### sync-embeddings.ts

Cập nhật chỉ mục tìm kiếm (bảng `search_entries`) ngay lập tức:

1. Đọc nội dung các tài liệu đang chờ hoặc từng lỗi (PDF, Word, PowerPoint, Excel, txt).
2. Tạo embedding cho những mục còn thiếu, nếu có `GEMINI_API_KEY`.

Server đang chạy cũng tự làm việc này mỗi 15 giây, trừ việc thử lại tài liệu đã lỗi. Chạy tay khi vừa seed dữ liệu, vừa thêm API key, hoặc muốn thử lại tài liệu lỗi. Admin cũng gọi được qua `POST /api/admin/sync-embeddings`.

```bash
cd backend
yarn sync-embeddings
```

Ngắt giữa chừng (Ctrl+C) thì chạy lại được, script chỉ làm phần còn thiếu. Không có API key thì tìm theo từ vẫn hoạt động đầy đủ. Có API key thì nội dung tệp được gửi tới Google để tạo embedding, nên chỉ dùng key của project đã bật thanh toán (gói miễn phí cho Google dùng dữ liệu).

---

### measure-search.ts — đo chất lượng tìm kiếm, chọn tham số

```bash
cd backend
yarn measure-search
```

Chạy lại mỗi khi đổi model embedding hoặc sửa cách xếp hạng. Bộ đo nằm ở `prisma/eval/search-benchmark.json`: 80 mục và 209 câu tự soạn, gồm từ khoá, diễn đạt khác, câu hỏi, gõ sai và câu không có đáp án. 141 câu `tune` để chọn tham số, 68 câu `test` chỉ để chấm. Nếu đã xem điểm của câu `test` để sửa cách xếp hạng thì chuyển chúng sang `tune` và soạn câu `test` mới. Script dùng bảng tạm nên không đụng dữ liệu thật. Thiếu `GEMINI_API_KEY` thì chỉ đo phần tìm theo từ.

**Cách xếp hạng**

- Độ gần nghĩa: `cos = (a · b) / (|a| |b|)`. Mục phải đạt `minCosine` và không kém mục gần nghĩa nhất quá `maxGap`.
- Mục khớp đủ mọi từ như người dùng gõ thì luôn được giữ. Mục chỉ khớp một phần, khác dấu hoặc do sửa lỗi gõ thì phải đạt cả điều kiện về nghĩa ở trên.
- Ghép hai bảng điểm: `điểm = α · (cos + 1) / (cos cao nhất + 1) + (1 − α) · điểm từ / điểm từ cao nhất` ([Bruch và cộng sự, 2022](https://arxiv.org/abs/2210.11934)).

**Các chỉ số**

| Chỉ số    | Ý nghĩa                                                                                          |
| --------- | ------------------------------------------------------------------------------------------------ |
| nDCG@10   | Thứ tự 10 kết quả đầu tốt đến đâu, `Σ (2^mức − 1) / log2(hạng + 1)` chia cho thứ tự lý tưởng     |
| Recall@10 | Tỉ lệ đáp án đúng có mặt trong 10 kết quả đầu                                                    |
| MRR       | Trung bình của 1 / hạng của đáp án đúng đầu tiên                                                 |
| F1        | Cân bằng giữa ra đúng và ra đủ trên mọi kết quả hiển thị. Câu không có đáp án: 1 nếu không ra gì |
| Báo nhầm  | Tỉ lệ câu không có đáp án mà vẫn ra kết quả                                                      |
| AUC       | Xác suất cosine của cặp đúng cao hơn cặp sai: 0,5 là đoán mò, 1 là tách hoàn hảo                 |

Tham số nằm ở `MEANING` trong `src/services/search.service.ts`: `minCosine` và `maxGap` là cặp cho F1 cao nhất, `alpha` là giá trị cho nDCG@10 cao nhất trên các câu `tune`. Mỗi model embedding có thang cosine riêng nên phải đo lại khi đổi model.

Kết quả với `gemini-embedding-2` trên 68 câu `test` (`minCosine` 0,67, `maxGap` 0,04, `alpha` 0,5):

|                | nDCG@10 | Recall@10 | MRR   | F1    | Báo nhầm |
| -------------- | ------- | --------- | ----- | ----- | -------- |
| Chỉ theo từ    | 58,5%   | 57,1%     | 59,6% | 60,0% | 31,3%    |
| Chỉ theo nghĩa | 91,9%   | 87,5%     | 94,2% | 88,6% | 0,0%     |
| Kết hợp        | 95,7%   | 91,3%     | 98,1% | 91,0% | 0,0%     |

Gói miễn phí của Gemini chỉ nhận 100 đoạn mỗi phút nên script tự chờ, mất khoảng 3 phút. Bộ đo nhỏ và do nhóm tự gán đáp án, nên dùng để so các cách làm, không phải cam kết độ chính xác trên dữ liệu thật.

---

### evaluate-semantic-search.ts — đo P@K, R@K, MRR, nDCG

**Chuẩn bị**

1. `backend/.env`: `DATABASE_URL` (với Docker DB trên máy dùng `127.0.0.1:5432`), `GEMINI_API_KEY` (thiếu thì chỉ đo phần tìm theo từ).
2. Dữ liệu đã lập chỉ mục: `yarn sync-embeddings` (nếu chưa).
3. **Lấy **UUID admin****
   - `yarn eval-list-ids` — in sẵn `defaultUserId` + bảng `id` + tiêu đề (project / task / document) để copy vào JSON.
   - hoặc `yarn eval-starter-qrels` — tạo `prisma/eval/semantic-search-qrels.starter.json` (mỗi project một case, `query` tạm = title; nên sửa `query` để đo semantic). Copy file đó thành `semantic-search-qrels.json` rồi chỉnh.
4. Hoặc copy từ `semantic-search-qrels.example.json` → `semantic-search-qrels.json` và sửa tay như hướng dẫn cũ.

5. Lấy **UUID admin** (bảng `users`, role ADMIN) — dùng cho `defaultUserId`.
6. Copy `prisma/eval/semantic-search-qrels.example.json` → `prisma/eval/semantic-search-qrels.json`, sửa:
   - `defaultUserId`
   - Mỗi `case`: `query` + `relevant.project` / `task` / `document` (id **đúng** bạn chọn làm đáp án).
     **Chạy**

```bash
cd backend
yarn eval-search ./prisma/eval/semantic-search-qrels.json
yarn eval-search ./prisma/eval/semantic-search-qrels.json --verbose
```

Script in ra **P@K, R@K, nDCG@K** theo từng loại (project/task/document) và **MRR**. Thứ tự xếp hạng dùng đúng hàm của API tìm kiếm (`hybridSearch`).

---

## Thêm Scripts Mới

Khi tạo script mới, tuân theo template:

```typescript
#!/usr/bin/env ts-node
/**
 * Script Name
 *
 * Brief description of what this script does.
 *
 * Usage:
 *   yarn script-name
 */

import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

async function main() {
  try {
    // Your logic here
    console.log('Success!');
    process.exit(0);
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

process.on('SIGINT', () => {
  console.log('\nStopping script...');
  process.exit(0);
});

main();
```

**Lưu ý:** Các scripts thường chạy trực tiếp với database. Luôn backup dữ liệu quan trọng trước!
