#!/usr/bin/env ts-node
/**
 * Quản trị viên đầu tiên của một bản cài mới: đăng ký tài khoản trên web, rồi chạy script với email đó.
 * Những quản trị viên sau thì tạo ở trang Quản lý Người dùng.
 *
 *   yarn workspace backend make-admin <email>
 *   docker compose -f docker-compose.prod.yml exec backend node dist/src/scripts/make-admin.js <email>
 */
import 'dotenv/config';
import { prisma } from '../utils/prisma';

async function main() {
  const email = process.argv[2]?.toLowerCase();
  if (!email) throw new Error('Thiếu email. Ví dụ: make-admin ten@truong.edu.vn');

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) throw new Error(`Chưa có tài khoản ${email}. Hãy đăng ký trên web trước`);

  await prisma.user.update({
    where: { id: user.id },
    data: { role: 'ADMIN', emailVerified: true },
  });
  // The app looks for this project: it holds the documents everyone can read
  await prisma.project.upsert({
    where: { id: 'system-library-project' },
    update: {},
    create: {
      id: 'system-library-project',
      title: 'Thư viện chung',
      description: 'Biểu mẫu, quy định và tài liệu tham khảo cho mọi sinh viên',
      lecturerId: user.id,
      status: 'COMPLETED',
      startDate: new Date(),
      progress: 100,
      isSystemProject: true,
    },
  });
  console.log(`${email} đã là quản trị viên. Hãy đăng xuất rồi đăng nhập lại`);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
