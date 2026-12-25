// First-time setup: creates the .env files that do not exist yet.
import { constants, copyFileSync } from 'node:fs';

const files = [
  ['backend/.env.example', 'backend/.env'],
  ['frontend/.env.example', 'frontend/.env'],
  ['.env.docker.example', '.env.docker'],
];

for (const [from, to] of files) {
  try {
    copyFileSync(from, to, constants.COPYFILE_EXCL);
    console.log(`Đã tạo ${to}`);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    console.log(`Giữ nguyên ${to} (đã có)`);
  }
}

console.log('\nTiếp theo: điền DATABASE_URL, JWT_SECRET trong backend/.env rồi chạy:');
console.log('  yarn db:up        # hoặc dùng PostgreSQL có sẵn trên máy');
console.log('  yarn db:migrate && yarn db:seed');
console.log('  yarn dev');
