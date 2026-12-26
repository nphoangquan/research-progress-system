#!/usr/bin/env ts-node
/**
 * Cập nhật chỉ mục tìm kiếm ngay: đọc các tài liệu đang chờ hoặc từng lỗi, rồi tạo embedding còn thiếu.
 * Server cũng tự làm việc này, script dùng khi muốn chạy tay (vừa thêm GEMINI_API_KEY, vừa seed...).
 *
 *   yarn sync-embeddings
 */
import 'dotenv/config';
import { retryIndexer } from '../services/searchIndexer.service';

retryIndexer()
  .then((stats) => {
    console.log(`Tài liệu đã đọc:    ${stats.documents}`);
    console.log(`Tài liệu lỗi:       ${stats.failedDocuments}`);
    console.log(`Embedding đã tạo:   ${stats.embeddings}`);
    console.log(`Embedding còn thiếu: ${stats.missingEmbeddings}`);
    process.exit(0);
  })
  .catch((error) => {
    console.error('Cập nhật chỉ mục thất bại:', error);
    process.exit(1);
  });
