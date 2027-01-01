// Dữ liệu mẫu. Ngày tháng tính từ hôm nay, nên nạp lúc nào cũng có việc sắp đến hạn và quá hạn.
//   yarn db:seed                    chỉ nạp vào database trống
//   RESET_DATA=true yarn db:seed    XÓA HẾT dữ liệu và tệp đang có, rồi nạp lại
import { writeFile } from 'fs/promises';
import path from 'path';
import { randomUUID } from 'crypto';
import { AccessLevel, DocumentStatus, Prisma, PrismaClient, ProjectStatus } from '@prisma/client';
import bcrypt from 'bcrypt';
import { strToU8, zipSync } from 'fflate';
import {
  findStoredFiles,
  removeAvatar,
  removeFiles,
  storeFile,
  UPLOAD_DIR,
} from '../src/utils/storage';

const prisma = new PrismaClient();

/** So many days from today, never later than now */
const at = (days: number, hour = 9, minute = 0) => {
  const now = new Date();
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, hour, minute);
  return date > now ? now : date;
};
/** Calendar days (due dates, project dates) are stored as midnight UTC */
const day = (days: number) => {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + days));
};

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/** The smallest file Word opens: one paragraph per line */
const docx = (text: string) => {
  const escape = (line: string) => line.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const body = text
    .split('\n')
    .map((line) => `<w:p><w:r><w:t xml:space="preserve">${escape(line)}</w:t></w:r></w:p>`)
    .join('');
  const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  return zipSync({
    '[Content_Types].xml': strToU8(
      `${xml}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
    ),
    '_rels/.rels': strToU8(
      `${xml}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    ),
    'word/document.xml': strToU8(
      `${xml}<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`,
    ),
  });
};

async function saveFile(fileName: string, text: string) {
  const isDocx = fileName.endsWith('.docx');
  const data = isDocx ? docx(text) : strToU8(text);
  const upload = path.join(UPLOAD_DIR, randomUUID());
  await writeFile(upload, data);
  return {
    fileName,
    fileUrl: await storeFile(upload),
    fileSize: data.length,
    mimeType: isDocx ? DOCX : 'text/plain',
  };
}

// ---------------------------------------------------------------- people

const PEOPLE = {
  admin: { email: 'admin@gmail.com', fullName: 'Quản trị viên', role: 'ADMIN' },
  duc: { email: 'lecturer1@gmail.com', fullName: 'TS. Nguyễn Minh Đức', role: 'LECTURER' },
  ha: { email: 'lecturer2@gmail.com', fullName: 'ThS. Trần Thu Hà', role: 'LECTURER' },
  vinh: { email: 'lecturer3@gmail.com', fullName: 'PGS. Lê Quang Vinh', role: 'LECTURER' },
  huy: { email: 'student1@gmail.com', fullName: 'Phạm Gia Huy', role: 'STUDENT' },
  anh: { email: 'student2@gmail.com', fullName: 'Lê Ngọc Anh', role: 'STUDENT' },
  long: { email: 'student3@gmail.com', fullName: 'Hoàng Đức Long', role: 'STUDENT' },
  vy: { email: 'student4@gmail.com', fullName: 'Vũ Thảo Vy', role: 'STUDENT' },
  bao: { email: 'student5@gmail.com', fullName: 'Đặng Quốc Bảo', role: 'STUDENT' },
  linh: { email: 'student6@gmail.com', fullName: 'Bùi Khánh Linh', role: 'STUDENT' },
  kiet: { email: 'student7@gmail.com', fullName: 'Ngô Tuấn Kiệt', role: 'STUDENT' },
  mai: { email: 'student8@gmail.com', fullName: 'Đỗ Phương Mai', role: 'STUDENT' },
} as const;
type Person = keyof typeof PEOPLE;
const PASSWORDS = { ADMIN: 'admin123', LECTURER: 'lecturer123', STUDENT: 'student123' };

// ---------------------------------------------------------------- projects

interface Round {
  at: number; // Days from today
  content: string;
  file?: [name: string, text: string];
  review?: { at: number; approved: boolean; feedback?: string };
}

interface SeedTask {
  title: string;
  description: string;
  assignee: Person;
  priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  created: number;
  due?: number;
  started?: boolean; // Being worked on, nothing handed in yet
  labels?: string[];
  rounds?: Round[]; // Oldest first
  score?: number;
  extension?: {
    at: number;
    until: number;
    reason: string;
    answer?: { at: number; approved: boolean; response?: string };
  };
  comments?: [by: Person, at: number, content: string][];
}

interface SeedDocument {
  by: Person;
  at: number;
  file: [name: string, text: string];
  description: string;
  status: DocumentStatus;
}

interface SeedProject {
  title: string;
  description: string;
  lecturer: Person;
  students: Person[]; // The first one leads
  status: ProjectStatus;
  start: number;
  end: number;
  labels: [name: string, color: string][];
  tasks: SeedTask[];
  documents: SeedDocument[];
}

const GLOBAL_LABELS: [string, string][] = [
  ['Gấp', '#DC2626'],
  ['Quan trọng', '#D97706'],
  ['Nghiên cứu', '#7C3AED'],
  ['Viết báo cáo', '#059669'],
];

const PROJECTS: SeedProject[] = [
  {
    title: 'Nhận diện bệnh trên lá lúa bằng học sâu',
    description:
      'Xây dựng mô hình phân loại bệnh đạo ôn, bạc lá và đốm nâu từ ảnh chụp bằng điện thoại, kèm ứng dụng web để nông dân tra cứu nhanh ngoài đồng.',
    lecturer: 'duc',
    students: ['huy', 'anh', 'vy'],
    status: 'IN_PROGRESS',
    start: -75,
    end: 60,
    labels: [
      ['Dữ liệu ảnh', '#0284C7'],
      ['Mô hình', '#4F46E5'],
      ['Ứng dụng web', '#DB2777'],
    ],
    tasks: [
      {
        title: 'Tổng quan các nghiên cứu về bệnh lá lúa',
        description:
          'Đọc ít nhất 10 bài báo từ 2020 đến nay. Lập bảng so sánh bộ dữ liệu, mô hình và độ chính xác, rồi chỉ ra khoảng trống mà đề tài sẽ giải quyết.',
        assignee: 'huy',
        priority: 'HIGH',
        created: -74,
        due: -58,
        labels: ['Nghiên cứu', 'Quan trọng'],
        rounds: [
          {
            at: -61,
            content:
              '<p>Em đã đọc 12 bài báo và tổng hợp trong bảng đính kèm. Phần lớn dùng ResNet và EfficientNet trên ảnh nền trắng.</p>',
            file: [
              'Tong_quan_nghien_cuu.docx',
              'Tổng quan các nghiên cứu về bệnh lá lúa\nĐã khảo sát 12 bài báo từ năm 2020 đến 2026.\nCác mô hình thường gặp: ResNet50, EfficientNet-B0, MobileNetV3.\nKhoảng trống: rất ít nghiên cứu dùng ảnh chụp ngoài đồng, có bóng đổ và nhiều lá chồng nhau.',
            ],
            review: {
              at: -59,
              approved: true,
              feedback:
                'Bảng so sánh rõ ràng, phần khoảng trống viết tốt. Dùng luôn cho chương 2 của báo cáo.',
            },
          },
        ],
        score: 9,
      },
      {
        title: 'Thu thập và gán nhãn 2.000 ảnh lá lúa',
        description:
          'Chụp ảnh tại hai xã đã liên hệ, mỗi loại bệnh ít nhất 400 ảnh. Hai người gán nhãn độc lập rồi đối chiếu.',
        assignee: 'anh',
        priority: 'HIGH',
        created: -60,
        due: -30,
        labels: ['Dữ liệu ảnh'],
        rounds: [
          {
            at: -36,
            content:
              '<p>Đã có 1.650 ảnh, bệnh đốm nâu mới được 210 ảnh vì ít gặp trong vụ này.</p>',
            review: {
              at: -35,
              approved: false,
              feedback: 'Đốm nâu còn quá ít, mô hình sẽ lệch. Chụp thêm hoặc xin ảnh từ viện lúa.',
            },
          },
          {
            at: -31,
            content:
              '<p>Đã bổ sung 220 ảnh đốm nâu xin từ viện lúa. Tổng cộng 2.080 ảnh, hai người gán nhãn trùng nhau 94%.</p>',
            file: [
              'Thong_ke_du_lieu.txt',
              'Thống kê bộ dữ liệu ảnh lá lúa\nĐạo ôn: 620 ảnh\nBạc lá: 540 ảnh\nĐốm nâu: 430 ảnh\nLá khỏe: 490 ảnh\nTỉ lệ hai người gán nhãn giống nhau: 94%',
            ],
            review: {
              at: -29,
              approved: true,
              feedback: 'Đủ dùng rồi. Nhớ ghi nguồn ảnh của viện.',
            },
          },
        ],
        score: 8.5,
      },
      {
        title: 'Huấn luyện mô hình phân loại',
        description:
          'So sánh ít nhất ba mô hình trên cùng tập kiểm tra. Báo cáo độ chính xác, F1 từng lớp và thời gian chạy trên điện thoại.',
        assignee: 'huy',
        priority: 'URGENT',
        created: -28,
        due: 2,
        labels: ['Mô hình', 'Quan trọng'],
        rounds: [
          {
            at: -3,
            content:
              '<p>EfficientNet-B0 đạt 91,2% trên tập kiểm tra, cao nhất trong ba mô hình đã thử.</p>',
            file: [
              'Ket_qua_huan_luyen.txt',
              'Kết quả trên tập kiểm tra\nResNet50: 89,7%\nMobileNetV3: 87,4%\nEfficientNet-B0: 91,2%',
            ],
            review: {
              at: -1,
              approved: false,
              feedback:
                'Thiếu ma trận nhầm lẫn và F1 của từng lớp. Bổ sung hai phần này rồi nộp lại nhé.',
            },
          },
        ],
        comments: [
          ['huy', -10, 'Thầy ơi, em nên chia tập kiểm tra theo ruộng hay chia ngẫu nhiên ạ?'],
          [
            'duc',
            -9,
            'Chia theo ruộng. Chia ngẫu nhiên thì ảnh cùng một ruộng nằm ở cả hai tập, kết quả sẽ đẹp giả.',
          ],
          ['huy', -9, 'Dạ em hiểu rồi, em chia lại theo ruộng.'],
        ],
      },
      {
        title: 'Thiết kế giao diện ứng dụng web',
        description:
          'Màn hình chụp hoặc chọn ảnh, màn hình kết quả và cách xử lý từng bệnh. Dùng được bằng một tay, chữ đủ lớn để đọc ngoài nắng.',
        assignee: 'vy',
        created: -20,
        due: -4,
        labels: ['Ứng dụng web'],
        started: true,
        extension: {
          at: -1,
          until: 5,
          reason:
            'Em phải thi giữa kỳ ba môn trong tuần rồi nên chưa kịp hỏi thử nông dân. Em xin thêm vài ngày để hoàn thành bản vẽ sau khi hỏi thử.',
        },
        comments: [['vy', -6, 'Bản nháp có ba màn hình rồi ạ, em đang chỉnh màn hình kết quả.']],
      },
      {
        title: 'Xây dựng API nhận ảnh và trả kết quả',
        description:
          'Nhận ảnh tối đa 10 MB, trả về tên bệnh, độ tin cậy và gợi ý xử lý trong dưới 3 giây.',
        assignee: 'anh',
        created: -12,
        due: 6,
        labels: ['Ứng dụng web'],
        started: true,
      },
      {
        title: 'Thử nghiệm ngoài đồng với nông dân',
        description: 'Mời ít nhất 8 người dùng thử, ghi lại chỗ họ vướng và tỉ lệ nhận diện đúng.',
        assignee: 'vy',
        created: -12,
        due: 24,
        labels: ['Nghiên cứu'],
      },
      {
        title: 'Viết báo cáo tổng kết',
        description:
          'Theo mẫu của khoa trong Thư viện chung, tối thiểu 40 trang không tính phụ lục.',
        assignee: 'huy',
        priority: 'HIGH',
        created: -12,
        due: 50,
        labels: ['Viết báo cáo'],
      },
    ],
    documents: [
      {
        by: 'huy',
        at: -70,
        file: [
          'De_cuong_benh_la_lua.docx',
          'Đề cương: Nhận diện bệnh trên lá lúa bằng học sâu\nMục tiêu: phân loại ba bệnh phổ biến với độ chính xác từ 90% trở lên trên ảnh chụp ngoài đồng.\nPhương pháp: học chuyển giao, tăng cường dữ liệu, đánh giá chia theo ruộng.\nSản phẩm: bộ dữ liệu 2.000 ảnh, mô hình và ứng dụng web.',
        ],
        description: 'Đề cương đã được bộ môn thông qua',
        status: 'APPROVED',
      },
      {
        by: 'anh',
        at: -2,
        file: [
          'Quy_trinh_gan_nhan.docx',
          'Quy trình gán nhãn ảnh lá lúa\nBước 1: Hai người xem ảnh độc lập, không trao đổi.\nBước 2: Đối chiếu kết quả, ảnh lệch nhau thì hỏi chuyên gia bảo vệ thực vật.\nBước 3: Loại ảnh mờ hoặc không thấy rõ vết bệnh.',
        ],
        description: 'Cách nhóm gán nhãn và xử lý ảnh bị lệch',
        status: 'PENDING',
      },
    ],
  },
  {
    title: 'Giám sát chất lượng không khí trong lớp học bằng cảm biến IoT',
    description:
      'Lắp cảm biến CO2, bụi mịn và độ ẩm tại sáu phòng học, gửi số liệu về máy chủ và cảnh báo khi cần mở cửa thông gió.',
    lecturer: 'duc',
    students: ['anh', 'bao', 'linh'],
    status: 'IN_PROGRESS',
    start: -50,
    end: 90,
    labels: [
      ['Phần cứng', '#EA580C'],
      ['Máy chủ', '#0D9488'],
    ],
    tasks: [
      {
        title: 'Chọn cảm biến và dự trù kinh phí',
        description:
          'So sánh ít nhất ba loại cảm biến CO2 theo sai số, giá và khả năng mua trong nước.',
        assignee: 'bao',
        created: -48,
        due: -36,
        labels: ['Phần cứng', 'Nghiên cứu'],
        rounds: [
          {
            at: -38,
            content:
              '<p>Nhóm chọn SCD41 vì sai số ±40 ppm và tự hiệu chuẩn. Tổng kinh phí cho sáu phòng là 7,8 triệu đồng.</p>',
            review: { at: -37, approved: true, feedback: 'Lý do chọn hợp lý, dự trù đủ chi tiết.' },
          },
        ],
        score: 8,
      },
      {
        title: 'Lắp mạch mẫu và đo thử một phòng',
        description: 'Đo liên tục 48 giờ tại một phòng học, so sánh với máy đo chuẩn của khoa.',
        assignee: 'bao',
        priority: 'HIGH',
        created: -35,
        due: 1,
        labels: ['Phần cứng'],
        started: true,
        comments: [
          [
            'bao',
            -5,
            'Cảm biến bụi bị nhiễu khi quạt trần chạy, em đang thử thêm bộ lọc trung bình.',
          ],
          ['linh', -4, 'Mình có làm hộp in 3D che gió, mai mang qua thử nhé.'],
        ],
      },
      {
        title: 'Dựng máy chủ nhận số liệu',
        description: 'Nhận dữ liệu qua MQTT, lưu 6 tháng và chịu được khi mất mạng tạm thời.',
        assignee: 'linh',
        created: -30,
        due: 3,
        labels: ['Máy chủ'],
        rounds: [
          {
            at: -4,
            content:
              '<p>Máy chủ đã nhận được số liệu mỗi 30 giây. Khi mất mạng, thiết bị giữ tối đa 2 ngày rồi gửi bù.</p>',
            file: [
              'Huong_dan_cai_may_chu.txt',
              'Hướng dẫn cài máy chủ nhận số liệu\n1. Cài Mosquitto làm máy chủ MQTT.\n2. Tạo bảng số liệu theo phòng và thời gian.\n3. Chạy dịch vụ ghi dữ liệu, kiểm tra bằng lệnh mosquitto_sub.',
            ],
          },
        ],
      },
      {
        title: 'Khảo sát sáu phòng học',
        description: 'Ghi diện tích, số chỗ ngồi, vị trí cửa sổ và ổ điện của từng phòng.',
        assignee: 'anh',
        created: -30,
        due: -9,
        labels: ['Nghiên cứu'],
      },
      {
        title: 'Làm trang theo dõi theo thời gian thực',
        description: 'Biểu đồ theo phòng, màu cảnh báo khi CO2 vượt 1.000 ppm.',
        assignee: 'linh',
        created: -10,
        due: 20,
        labels: ['Máy chủ'],
      },
    ],
    documents: [
      {
        by: 'bao',
        at: -36,
        file: [
          'So_sanh_cam_bien_CO2.docx',
          'So sánh cảm biến CO2\nMH-Z19B: giá thấp, sai số ±50 ppm, cần hiệu chuẩn tay.\nSCD41: sai số ±40 ppm, tự hiệu chuẩn, đo kèm nhiệt độ và độ ẩm.\nSenseAir S8: bền, khó mua lẻ trong nước.\nKết luận: chọn SCD41.',
        ],
        description: 'Bảng so sánh ba cảm biến đã thử',
        status: 'APPROVED',
      },
      {
        by: 'linh',
        at: -8,
        file: [
          'So_do_mach_ban_nhap.txt',
          'Sơ đồ mạch bản nháp\nESP32 nối SCD41 qua I2C, cảm biến bụi qua UART. Nguồn 5V từ củ sạc điện thoại.',
        ],
        description: 'Bản nháp, chưa có phần nguồn dự phòng',
        status: 'REJECTED',
      },
    ],
  },
  {
    title: 'Phân tích cảm xúc trong bình luận tiếng Việt',
    description:
      'Phân loại bình luận mua sắm trực tuyến thành tích cực, tiêu cực và trung lập, có xử lý viết tắt, không dấu và biểu tượng cảm xúc.',
    lecturer: 'ha',
    students: ['long', 'kiet'],
    status: 'IN_PROGRESS',
    start: -65,
    end: 45,
    labels: [
      ['Xử lý ngôn ngữ', '#2563EB'],
      ['Đánh giá', '#65A30D'],
    ],
    tasks: [
      {
        title: 'Thu thập 10.000 bình luận',
        description:
          'Lấy từ nguồn cho phép dùng để nghiên cứu, xóa tên và số điện thoại trước khi lưu.',
        assignee: 'long',
        priority: 'HIGH',
        created: -64,
        due: -45,
        labels: ['Xử lý ngôn ngữ'],
        rounds: [
          {
            at: -47,
            content: '<p>Đã có 10.400 bình luận, tất cả đã xóa thông tin cá nhân.</p>',
            review: {
              at: -46,
              approved: true,
              feedback: 'Tốt. Giữ lại đoạn mã xóa thông tin để nộp kèm.',
            },
          },
        ],
        score: 9.5,
      },
      {
        title: 'Chuẩn hóa văn bản không dấu và viết tắt',
        description: 'Lập từ điển viết tắt, thêm dấu tự động và đo tỉ lệ sửa đúng trên 500 câu.',
        assignee: 'kiet',
        created: -44,
        due: -20,
        labels: ['Xử lý ngôn ngữ'],
        rounds: [
          {
            at: -21,
            content: '<p>Từ điển có 860 từ viết tắt, tỉ lệ sửa đúng 88% trên 500 câu.</p>',
            review: {
              at: -19,
              approved: true,
              feedback: 'Đạt yêu cầu, nên liệt kê thêm các lỗi hay gặp.',
            },
          },
        ],
        score: 7.75,
      },
      {
        title: 'Tinh chỉnh PhoBERT',
        description: 'Huấn luyện trên tập đã chuẩn hóa, so sánh với mô hình SVM làm mốc.',
        assignee: 'long',
        priority: 'URGENT',
        created: -18,
        due: 0,
        labels: ['Xử lý ngôn ngữ', 'Gấp'],
        started: true,
      },
      {
        title: 'Phân tích các câu đoán sai',
        description:
          'Chọn 100 câu đoán sai, chia nhóm nguyên nhân: mỉa mai, thiếu ngữ cảnh, sai nhãn.',
        assignee: 'kiet',
        created: -18,
        due: -7,
        labels: ['Đánh giá'],
        extension: {
          at: -5,
          until: 20,
          reason: 'Em chờ mô hình của bạn Long xong mới có câu đoán sai để phân tích.',
          answer: {
            at: -4,
            approved: false,
            response:
              'Hai tuần rưỡi là quá dài. Dùng tạm kết quả của SVM rồi xin lại ngày gần hơn.',
          },
        },
      },
    ],
    documents: [
      {
        by: 'long',
        at: -60,
        file: [
          'De_cuong_phan_tich_cam_xuc.docx',
          'Đề cương: Phân tích cảm xúc trong bình luận tiếng Việt\nDữ liệu: 10.000 bình luận mua sắm, ba nhãn tích cực, tiêu cực và trung lập.\nMô hình: PhoBERT, so với mốc SVM.\nThước đo: F1 trung bình các lớp.',
        ],
        description: 'Đề cương và kế hoạch 16 tuần',
        status: 'APPROVED',
      },
    ],
  },
  {
    title: 'Gợi ý sách cho thư viện trường đại học',
    description:
      'Gợi ý sách theo ngành học và lịch sử mượn, tôn trọng quyền riêng tư: không lưu tên người mượn trong mô hình.',
    lecturer: 'ha',
    students: ['mai', 'huy'],
    status: 'UNDER_REVIEW',
    start: -140,
    end: 10,
    labels: [['Thuật toán', '#9333EA']],
    tasks: [
      {
        title: 'Làm sạch dữ liệu mượn sách ba năm',
        description: 'Gộp sách trùng, thay mã sinh viên bằng mã ngẫu nhiên.',
        assignee: 'mai',
        created: -138,
        due: -110,
        rounds: [
          {
            at: -112,
            content: '<p>Còn 84.000 lượt mượn sau khi gộp sách trùng và ẩn danh.</p>',
            review: { at: -110, approved: true, feedback: 'Phần ẩn danh làm cẩn thận.' },
          },
        ],
        score: 9,
      },
      {
        title: 'So sánh hai thuật toán gợi ý',
        description: 'Lọc cộng tác và dựa trên nội dung, đo trên học kỳ gần nhất.',
        assignee: 'huy',
        created: -105,
        due: -60,
        labels: ['Thuật toán'],
        rounds: [
          {
            at: -62,
            content: '<p>Kết hợp hai cách cho kết quả tốt nhất, đúng 31% trong 10 gợi ý đầu.</p>',
            review: { at: -60, approved: true },
          },
        ],
        score: 8.25,
      },
      {
        title: 'Hoàn thiện báo cáo nghiệm thu',
        description: 'Sửa theo góp ý của hội đồng, nộp bản cuối kèm mã nguồn.',
        assignee: 'mai',
        priority: 'HIGH',
        created: -25,
        due: 4,
        labels: ['Viết báo cáo', 'Quan trọng'],
        rounds: [
          {
            at: -1,
            content: '<p>Bản cuối đã sửa đủ sáu góp ý của hội đồng, xem chi tiết ở trang 3.</p>',
            file: [
              'Bao_cao_nghiem_thu.docx',
              'Báo cáo nghiệm thu: Gợi ý sách cho thư viện trường đại học\nĐã sửa đủ sáu góp ý của hội đồng.\nKết quả: 31% gợi ý đúng trong 10 kết quả đầu, thời gian trả lời 120 ms.\nHướng tiếp theo: gợi ý cho sinh viên năm nhất chưa có lịch sử mượn.',
            ],
          },
        ],
      },
    ],
    documents: [],
  },
  {
    title: 'Xác thực văn bằng bằng chữ ký số',
    description:
      'Cấp văn bằng điện tử có chữ ký số và mã QR, nhà tuyển dụng kiểm tra được mà không cần liên hệ nhà trường.',
    lecturer: 'vinh',
    students: ['kiet', 'bao'],
    status: 'COMPLETED',
    start: -240,
    end: -40,
    labels: [],
    tasks: [
      {
        title: 'Thiết kế định dạng văn bằng điện tử',
        description: 'Chọn chuẩn, liệt kê các trường bắt buộc và cách thu hồi.',
        assignee: 'kiet',
        created: -235,
        due: -190,
        rounds: [
          {
            at: -194,
            content: '<p>Dùng chuẩn Verifiable Credentials, có danh sách thu hồi công khai.</p>',
            review: { at: -191, approved: true, feedback: 'Lập luận chặt chẽ.' },
          },
        ],
        score: 8.5,
      },
      {
        title: 'Trang kiểm tra bằng mã QR',
        description: 'Quét mã là biết văn bằng còn hiệu lực hay không.',
        assignee: 'bao',
        created: -180,
        due: -60,
        rounds: [
          {
            at: -64,
            content: '<p>Trang chạy được trên điện thoại cũ, kiểm tra xong trong 1 giây.</p>',
            review: { at: -61, approved: true, feedback: 'Chạy tốt trong buổi nghiệm thu.' },
          },
        ],
        score: 9,
      },
    ],
    documents: [],
  },
  {
    title: 'Dự báo phụ tải điện cho ký túc xá',
    description:
      'Dự báo lượng điện dùng trong 24 giờ tới để ban quản lý ký túc xá bố trí máy phát và nhắc tiết kiệm điện.',
    lecturer: 'vinh',
    students: ['linh', 'mai'],
    status: 'NOT_STARTED',
    start: 10,
    end: 150,
    labels: [],
    tasks: [
      {
        title: 'Viết đề cương chi tiết',
        description:
          'Nêu mục tiêu, dữ liệu cần xin và kế hoạch theo tuần. Dùng mẫu trong Thư viện chung.',
        assignee: 'linh',
        created: -2,
        due: 14,
        labels: ['Viết báo cáo'],
      },
      {
        title: 'Xin số liệu công tơ điện hai năm',
        description: 'Gửi công văn cho ban quản lý ký túc xá, hỏi rõ định dạng tệp.',
        assignee: 'mai',
        created: -2,
        due: 21,
      },
    ],
    documents: [],
  },
];

const LIBRARY: {
  file: [name: string, text: string];
  description: string;
  category: 'TEMPLATE' | 'GUIDELINE' | 'REFERENCE';
  accessLevel: AccessLevel;
}[] = [
  {
    file: [
      'Mau_de_cuong_nghien_cuu.docx',
      'MẪU ĐỀ CƯƠNG NGHIÊN CỨU\n1. Tên đề tài\n2. Lý do chọn đề tài\n3. Mục tiêu và câu hỏi nghiên cứu\n4. Phương pháp và dữ liệu\n5. Kế hoạch theo tuần\n6. Sản phẩm dự kiến\n7. Tài liệu tham khảo',
    ],
    description: 'Mẫu đề cương dùng chung cho mọi đề tài',
    category: 'TEMPLATE',
    accessLevel: 'STUDENT',
  },
  {
    file: [
      'Mau_bao_cao_tong_ket.docx',
      'MẪU BÁO CÁO TỔNG KẾT\nTrang bìa, lời cảm ơn, tóm tắt không quá 300 từ.\nChương 1: Giới thiệu\nChương 2: Tổng quan\nChương 3: Phương pháp\nChương 4: Kết quả và thảo luận\nChương 5: Kết luận và hướng phát triển',
    ],
    description: 'Mẫu báo cáo tổng kết đề tài',
    category: 'TEMPLATE',
    accessLevel: 'STUDENT',
  },
  {
    file: [
      'Quy_dinh_trinh_bay.docx',
      'QUY ĐỊNH TRÌNH BÀY BÁO CÁO\nKhổ A4, chữ cỡ 13, giãn dòng 1,5.\nLề trái 3,5 cm, các lề còn lại 2 cm.\nHình và bảng đánh số theo chương, có nguồn nếu lấy từ nơi khác.',
    ],
    description: 'Cỡ chữ, lề, cách đánh số hình và bảng',
    category: 'GUIDELINE',
    accessLevel: 'STUDENT',
  },
  {
    file: [
      'Huong_dan_trich_dan_IEEE.txt',
      'HƯỚNG DẪN TRÍCH DẪN KIỂU IEEE\nTrong bài: ghi số trong ngoặc vuông, ví dụ [1].\nBài báo: tác giả, "tên bài", tên tạp chí, tập, số, trang, năm.\nTrang web: tác giả, "tên trang", địa chỉ, ngày truy cập.',
    ],
    description: 'Cách ghi nguồn trong bài và danh mục tài liệu tham khảo',
    category: 'REFERENCE',
    accessLevel: 'STUDENT',
  },
];

const HELP: [category: string, title: string, content: string][] = [
  [
    'Sinh viên',
    'Nộp bài như thế nào?',
    'Mở nhiệm vụ từ trang Việc hôm nay, viết nội dung hoặc chọn tệp rồi bấm Nộp bài.\nCó thể nộp lại cho tới khi giảng viên duyệt. Các lần nộp trước vẫn được giữ trong phần Bài đã nộp.',
  ],
  [
    'Sinh viên',
    'Bài bị trả lại thì làm gì?',
    'Bài bị trả nằm ở mục Cần sửa lại trên trang Việc hôm nay, kèm nhận xét của giảng viên.\nSửa theo nhận xét rồi nộp lại. Bài bị trả vẫn nộp được sau hạn.',
  ],
  [
    'Sinh viên',
    'Không kịp hạn thì sao?',
    'Mở nhiệm vụ và bấm Xin gia hạn, chọn hạn mới và ghi lý do. Nên xin trước khi tới hạn.\nQuá hạn vẫn nộp được, nhưng bài bị ghi là nộp trễ. Nếu giảng viên dời hạn thì số ngày trễ tính theo hạn mới.',
  ],
  [
    'Giảng viên',
    'Chấm bài và cho điểm',
    'Mục Chờ chấm trên trang Việc hôm nay xếp bài đợi lâu nhất lên đầu.\nĐọc bài, nhập điểm và nhận xét rồi bấm Duyệt. Bấm Yêu cầu sửa nếu cần trả bài, khi đó phải ghi nhận xét.',
  ],
  [
    'Giảng viên',
    'Trả lời yêu cầu gia hạn',
    'Yêu cầu hiện ở mục Xin gia hạn trên trang Việc hôm nay.\nDuyệt thì hạn tự dời đến ngày sinh viên xin. Muốn đặt ngày khác, bấm Chỉnh sửa trong nhiệm vụ.',
  ],
  [
    'Chung',
    'Tìm kiếm',
    'Bấm Ctrl+K để tìm dự án, nhiệm vụ và tài liệu. Gõ không dấu vẫn tìm được, và tìm cả nội dung bên trong tệp Word, PDF.',
  ],
];

// ---------------------------------------------------------------- writing

type Ids = Record<Person, string>;

async function seedPeople(): Promise<Ids> {
  const hashes = Object.fromEntries(
    await Promise.all(
      Object.entries(PASSWORDS).map(async ([role, password]) => [
        role,
        await bcrypt.hash(password, 10),
      ]),
    ),
  );
  let students = 0;
  const ids = {} as Ids;
  for (const [key, person] of Object.entries(PEOPLE)) {
    const user = await prisma.user.create({
      data: {
        ...person,
        passwordHash: hashes[person.role],
        studentId:
          person.role === 'STUDENT' ? `SV${String(++students).padStart(3, '0')}` : undefined,
        emailVerified: true,
        preferences: {
          theme: 'light',
          language: 'vi',
          timezone: 'Asia/Ho_Chi_Minh',
          dailyEmail: false,
        }, // gmail.com addresses may belong to someone
        createdAt: at(-250),
      },
    });
    ids[key as Person] = user.id;
  }
  return ids;
}

async function seedProject(project: SeedProject, ids: Ids, globalLabels: Map<string, string>) {
  const lecturerId = ids[project.lecturer];
  const notifications: Prisma.NotificationCreateManyInput[] = [];
  const activities: Prisma.ActivityCreateManyInput[] = [];
  const done = project.tasks.filter((task) => task.rounds?.at(-1)?.review?.approved).length;

  const { id: projectId } = await prisma.project.create({
    data: {
      title: project.title,
      description: project.description,
      lecturerId,
      status: project.status,
      startDate: day(project.start),
      endDate: day(project.end),
      progress: Math.round((done / project.tasks.length) * 100),
      createdAt: at(Math.min(project.start, -3), 8),
      students: {
        create: project.students.map((student, i) => ({
          studentId: ids[student],
          role: i === 0 ? 'LEAD' : 'MEMBER',
          joinedAt: at(Math.min(project.start, -3), 8),
        })),
      },
    },
  });
  const notify = (
    person: Person,
    days: number,
    type: Prisma.NotificationCreateManyInput['type'],
    title: string,
    message: string,
  ) =>
    notifications.push({
      userId: ids[person],
      projectId,
      type,
      title,
      message,
      createdAt: at(days, 10),
      isRead: days < -3,
    });
  const log = (
    person: Person,
    days: number,
    type: Prisma.ActivityCreateManyInput['type'],
    description: string,
    target: { taskId?: string; documentId?: string } = {},
  ) =>
    activities.push({
      userId: ids[person],
      projectId,
      type,
      description,
      createdAt: at(days, 10),
      ...target,
    });

  log(
    project.lecturer,
    Math.min(project.start, -3),
    'PROJECT_CREATED',
    `Tạo dự án "${project.title}"`,
  );

  const labels = new Map(globalLabels);
  for (const [name, color] of project.labels) {
    const label = await prisma.label.create({
      data: { name, color, projectId, createdBy: lecturerId },
    });
    labels.set(name, label.id);
  }

  for (const task of project.tasks) {
    const { assignee, rounds = [], extension } = task;
    const last = rounds.at(-1);
    const isDone = Boolean(last?.review?.approved);
    const due = extension?.answer?.approved ? extension.until : task.due;
    const { id: taskId } = await prisma.task.create({
      data: {
        projectId,
        title: task.title,
        description: task.description,
        assigneeId: ids[assignee],
        priority: task.priority,
        status: isDone
          ? 'COMPLETED'
          : last && !last.review
            ? 'REVIEW'
            : last || task.started
              ? 'IN_PROGRESS'
              : 'TODO',
        dueDate: due === undefined ? null : day(due),
        createdAt: at(task.created, 8),
        completedAt: isDone ? at(last!.review!.at, 15) : null,
        ...(last && {
          submissionContent: last.content,
          submittedAt: at(last.at, 20),
          submittedBy: ids[assignee],
        }),
        labels: { create: task.labels?.map((name) => ({ labelId: labels.get(name)! })) },
        comments: {
          create: task.comments?.map(([by, days, content], i) => ({
            authorId: ids[by],
            content,
            createdAt: at(days, 9 + i),
          })),
        },
        ...(task.score !== undefined && {
          grade: {
            create: {
              score: task.score,
              gradedBy: lecturerId,
              gradedAt: at(last!.review!.at, 15),
            },
          },
        }),
        ...(extension && {
          extensionRequests: {
            create: {
              requestedBy: ids[assignee],
              requestedDate: day(extension.until),
              reason: extension.reason,
              createdAt: at(extension.at, 9),
              ...(extension.answer && {
                approved: extension.answer.approved,
                response: extension.answer.response,
                decidedAt: at(extension.answer.at, 14),
                decidedBy: lecturerId,
              }),
            },
          },
        }),
      },
    });
    log(project.lecturer, task.created, 'TASK_CREATED', `Tạo nhiệm vụ "${task.title}"`, { taskId });
    notify(
      assignee,
      task.created,
      'TASK_ASSIGNED',
      'Nhiệm vụ mới được giao',
      `Bạn được giao nhiệm vụ "${task.title}"`,
    );

    for (const { at: days, content, file, review } of rounds) {
      await prisma.taskSubmission.create({
        data: {
          taskId,
          content,
          submittedAt: at(days, 20),
          submittedBy: ids[assignee],
          ...(review && {
            approved: review.approved,
            feedback: review.feedback,
            reviewedAt: at(review.at, 15),
            reviewedBy: lecturerId,
          }),
          ...(file && {
            attachments: {
              create: {
                ...(await saveFile(...file)),
                taskId,
                uploadedBy: ids[assignee],
                description: 'Tệp nộp bài',
                createdAt: at(days, 20),
              },
            },
          }),
        },
      });
      log(assignee, days, 'TASK_SUBMITTED', `Nộp bài cho nhiệm vụ "${task.title}"`, { taskId });
      notify(
        project.lecturer,
        days,
        'PROJECT_STATUS_CHANGED',
        'Bài nộp chờ chấm',
        `${PEOPLE[assignee].fullName} đã nộp bài cho nhiệm vụ "${task.title}"`,
      );
      if (review) {
        const feedback = review.feedback ? `: ${review.feedback}` : '';
        notify(
          assignee,
          review.at,
          review.approved ? 'TASK_COMPLETED' : 'PROJECT_STATUS_CHANGED',
          review.approved ? 'Bài nộp đã được duyệt' : 'Bài nộp cần chỉnh sửa',
          review.approved
            ? `Nhiệm vụ "${task.title}" đã được duyệt, điểm ${task.score}/10${feedback}`
            : `Giảng viên yêu cầu chỉnh sửa bài nộp của nhiệm vụ "${task.title}"${feedback}`,
        );
        if (review.approved) {
          log(
            project.lecturer,
            review.at,
            'TASK_GRADED',
            `Chấm điểm nhiệm vụ "${task.title}" (${task.score}/10)`,
            { taskId },
          );
        }
      }
    }
    for (const [by, days] of task.comments ?? []) {
      log(by, days, 'COMMENT_ADDED', `Bình luận trong nhiệm vụ "${task.title}"`, { taskId });
    }
    if (extension) {
      notify(
        project.lecturer,
        extension.at,
        'PROJECT_STATUS_CHANGED',
        'Yêu cầu gia hạn',
        `${PEOPLE[assignee].fullName} xin dời hạn nhiệm vụ "${task.title}"`,
      );
      if (extension.answer) {
        notify(
          assignee,
          extension.answer.at,
          'PROJECT_STATUS_CHANGED',
          extension.answer.approved ? 'Đã được gia hạn' : 'Yêu cầu gia hạn bị từ chối',
          `Nhiệm vụ "${task.title}"${extension.answer.response ? `: ${extension.answer.response}` : ''}`,
        );
      }
    }
  }

  for (const document of project.documents) {
    const { id: documentId } = await prisma.document.create({
      data: {
        ...(await saveFile(...document.file)),
        projectId,
        uploadedBy: ids[document.by],
        description: document.description,
        status: document.status,
        createdAt: at(document.at, 11),
        updatedAt: at(document.at, 11),
      },
    });
    log(document.by, document.at, 'DOCUMENT_UPLOADED', `Tải lên tài liệu "${document.file[0]}"`, {
      documentId,
    });
    if (document.status === 'PENDING') {
      notify(
        project.lecturer,
        document.at,
        'DOCUMENT_UPLOADED',
        'Tài liệu chờ duyệt',
        `${PEOPLE[document.by].fullName} đã tải lên "${document.file[0]}"`,
      );
    }
  }

  await prisma.notification.createMany({ data: notifications });
  await prisma.activity.createMany({ data: activities });
}

async function main() {
  if ((await prisma.user.count()) > 0) {
    if (!['true', '1'].includes(process.env.RESET_DATA ?? '')) {
      throw new Error(
        'Database đã có dữ liệu nên không nạp. Muốn XÓA HẾT rồi nạp lại thì đặt RESET_DATA=true',
      );
    }
    const files = await findStoredFiles({ documents: {}, attachments: {} });
    const avatars = await prisma.user.findMany({ select: { avatarUrl: true } });
    // Every table except the migration history
    const tables = await prisma.$queryRaw<{ name: string }[]>`
      SELECT quote_ident(tablename) AS name FROM pg_tables
      WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
    await prisma.$executeRawUnsafe(
      `TRUNCATE ${tables.map(({ name }) => name).join(', ')} RESTART IDENTITY`,
    );
    await removeFiles(files);
    await Promise.all(avatars.map(({ avatarUrl }) => removeAvatar(avatarUrl)));
    console.log('Đã xóa dữ liệu cũ');
  }

  const ids = await seedPeople();

  const globalLabels = new Map<string, string>();
  for (const [name, color] of GLOBAL_LABELS) {
    const label = await prisma.label.create({ data: { name, color, createdBy: ids.admin } });
    globalLabels.set(name, label.id);
  }

  for (const project of PROJECTS) await seedProject(project, ids, globalLabels);

  // The app looks for this project: it holds the documents everyone can read
  await prisma.project.create({
    data: {
      id: 'system-library-project',
      title: 'Thư viện chung',
      description: 'Biểu mẫu, quy định và tài liệu tham khảo cho mọi sinh viên',
      lecturerId: ids.admin,
      status: 'COMPLETED',
      startDate: day(-250),
      progress: 100,
      isSystemProject: true,
      createdAt: at(-250),
    },
  });
  for (const { file, ...document } of LIBRARY) {
    await prisma.document.create({
      data: {
        ...document,
        ...(await saveFile(...file)),
        projectId: 'system-library-project',
        uploadedBy: ids.admin,
        status: 'APPROVED',
        isPublic: true,
        createdAt: at(-200),
        updatedAt: at(-200),
      },
    });
  }

  await prisma.helpArticle.createMany({
    data: HELP.map(([category, title, content], order) => ({
      category,
      title,
      content,
      order,
      createdBy: ids.admin,
    })),
  });

  console.log('Đã nạp dữ liệu mẫu. Tài khoản dùng thử:');
  for (const { email, fullName, role } of Object.values(PEOPLE)) {
    console.log(`  ${email.padEnd(20)} ${PASSWORDS[role].padEnd(12)} ${fullName}`);
  }
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
