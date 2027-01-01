import { Prisma, Role } from '@prisma/client';
import { prisma } from '../utils/prisma';
import { CLOSED_PROJECT_STATUSES } from '../utils/projectStatus';
import {
  ownWork,
  startOfToday,
  TaskQueue,
  taskQueueOrder,
  taskQueueWhere,
} from '../utils/taskQueue';
import emailService from './email.service';
import logger from '../utils/logger';

const DAY_MS = 24 * 60 * 60 * 1000;
const CHECK_EVERY_MS = 10 * 60 * 1000;
const FROM_HOUR = 7;
const UNTIL_HOUR = 12; // A server that was down all morning does not send a "morning" email at night
const MAX_ROWS = 5;
const MAX_REFUSED_IN_A_ROW = 3;

interface Section {
  label: string;
  path: string;
  total: number;
  rows: { title: string; path: string; note: string }[];
}

const taskSelect = {
  id: true,
  title: true,
  dueDate: true,
  submittedAt: true,
  project: { select: { title: true } },
  extensionRequests: { where: { approved: null }, take: 1, select: { requestedDate: true } },
} satisfies Prisma.TaskSelect;
type Task = Prisma.TaskGetPayload<{ select: typeof taskSelect }>;

// Due dates are calendar days stored at midnight UTC
const formatDay = (date: Date) => date.toISOString().slice(5, 10).split('-').reverse().join('/');

const describeDue = ({ dueDate }: Task) => {
  const days = Math.round((dueDate!.getTime() - startOfToday().getTime()) / DAY_MS);
  if (days < 0) return `trễ ${-days} ngày`;
  return days === 0 ? 'hạn hôm nay' : days === 1 ? 'hạn ngày mai' : `hạn ${formatDay(dueDate!)}`;
};

const NOTES: Record<TaskQueue, (task: Task) => string> = {
  sent_back: () => 'giảng viên đã trả lại',
  overdue: describeDue,
  due_soon: describeDue,
  to_review: ({ submittedAt }) => {
    const days = submittedAt ? Math.floor((Date.now() - submittedAt.getTime()) / DAY_MS) : 0;
    return days > 0 ? `đợi ${days} ngày` : 'mới nộp';
  },
  extension: ({ extensionRequests: [request] }) => `xin đến ${formatDay(request.requestedDate)}`,
};

/** The same work as on the user's home page, without what only waits for someone else */
const getSections = async (user: { id: string; role: Role }): Promise<Section[]> => {
  const isStudent = user.role === 'STUDENT';
  const project: Prisma.ProjectWhereInput = isStudent
    ? { students: { some: { studentId: user.id } } }
    : { lecturerId: user.id };

  const getTasks = async (queue: TaskQueue, label: string): Promise<Section> => {
    const where = {
      AND: [{ project }, isStudent ? ownWork(user.id) : {}, taskQueueWhere(queue, !isStudent)],
    };
    const [total, tasks] = await Promise.all([
      prisma.task.count({ where }),
      prisma.task.findMany({
        where,
        orderBy: taskQueueOrder(queue),
        take: MAX_ROWS,
        select: taskSelect,
      }),
    ]);
    return {
      label,
      total,
      path: `/tasks?queue=${queue}`,
      rows: tasks.map((task) => ({
        title: task.title,
        path: `/tasks/${task.id}`,
        note: `${task.project.title}, ${NOTES[queue](task)}`,
      })),
    };
  };

  const getDocuments = async (): Promise<Section> => {
    const where: Prisma.DocumentWhereInput = {
      status: 'PENDING',
      project: { AND: [project, { status: { notIn: CLOSED_PROJECT_STATUSES } }] },
    };
    const [total, documents] = await Promise.all([
      prisma.document.count({ where }),
      prisma.document.findMany({
        where,
        orderBy: { createdAt: 'asc' },
        take: MAX_ROWS,
        select: { id: true, fileName: true, project: { select: { title: true } } },
      }),
    ]);
    return {
      label: 'Tài liệu chờ duyệt',
      total,
      path: '/documents',
      rows: documents.map(({ id, fileName, project: { title } }) => ({
        title: fileName,
        path: `/documents/${id}`,
        note: title,
      })),
    };
  };

  const sections = await Promise.all(
    isStudent
      ? [
          getTasks('sent_back', 'Cần sửa lại'),
          getTasks('overdue', 'Quá hạn'),
          getTasks('due_soon', 'Đến hạn 7 ngày'),
        ]
      : [
          getTasks('to_review', 'Chờ chấm'),
          getTasks('extension', 'Xin gia hạn'),
          getTasks('overdue', 'Quá hạn'),
          getDocuments(),
        ],
  );
  return sections.filter(({ total }) => total > 0);
};

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

const buildEmail = (fullName: string, sections: Section[]) => {
  const site = process.env.FRONTEND_URL || 'http://localhost:5173';
  const link = (path: string, text: string) =>
    `<a href="${site}${path}" style="color:#1c1d1f">${escapeHtml(text)}</a>`;
  const more = ({ total, rows }: Section) => total - rows.length;

  return {
    subject: `Việc hôm nay: ${sections
      .map(({ label, total }) => `${total} ${label.toLocaleLowerCase('vi')}`)
      .join(', ')}`,
    html: `<!DOCTYPE html>
<html lang="vi">
  <head><meta charset="utf-8"></head>
  <body style="margin:0;padding:24px;background:#ffffff;color:#1c1d1f;font:15px/1.6 Arial,sans-serif">
    <div style="max-width:560px;margin:0 auto">
      <p style="margin:0 0 20px">Chào ${escapeHtml(fullName)}, đây là những việc đang đợi bạn.</p>
      ${sections
        .map(
          (section) => `
      <h2 style="margin:24px 0 8px;font-size:16px">${section.label} (${section.total})</h2>
      ${section.rows
        .map(
          ({ title, path, note }) => `
      <p style="margin:0;padding:10px 0;border-top:1px solid #dcdde0">
        ${link(path, title)}<br><span style="color:#5f6167;font-size:13px">${escapeHtml(note)}</span>
      </p>`,
        )
        .join('')}
      ${more(section) > 0 ? `<p style="margin:0;padding:10px 0;border-top:1px solid #dcdde0">${link(section.path, `Xem ${more(section)} việc nữa`)}</p>` : ''}`,
        )
        .join('')}
      <p style="margin:28px 0 0;color:#5f6167;font-size:13px">
        Email này chỉ gửi vào buổi sáng khi có việc. Không muốn nhận nữa thì tắt trong ${link('/profile', 'Hồ sơ và cài đặt')}.
      </p>
    </div>
  </body>
</html>`,
    text: [
      `Chào ${fullName}, đây là những việc đang đợi bạn.`,
      ...sections.map((section) =>
        [
          `${section.label} (${section.total})`,
          ...section.rows.map(({ title, path, note }) => `- ${title} (${note})\n  ${site}${path}`),
          ...(more(section) > 0 ? [`- Còn ${more(section)} việc nữa: ${site}${section.path}`] : []),
        ].join('\n'),
      ),
      `Tắt email này: ${site}/profile`,
    ].join('\n\n'),
  };
};

/**
 * One email to everyone who has work waiting and has not had today's yet. Returns how many went out.
 * shortcut: one by one over one SMTP account, and Gmail stops at about 500 a day; use a mail service for more users
 */
export async function sendDailyEmails(): Promise<number> {
  const today = startOfToday();
  const notToday: Prisma.UserWhereInput = {
    OR: [{ dailyEmailSentOn: null }, { dailyEmailSentOn: { lt: today } }],
  };
  const users = await prisma.user.findMany({
    where: {
      ...notToday,
      isActive: true,
      emailVerified: true,
      role: { in: ['STUDENT', 'LECTURER'] },
    },
    select: { id: true, role: true, email: true, fullName: true, preferences: true },
  });

  let sent = 0;
  let refused: string[] = []; // in a row
  for (const user of users) {
    if (isStopping) break;
    if ((user.preferences as Prisma.JsonObject | null)?.dailyEmail === false) continue;
    // Marked before sending, so a second server or a restart never sends it twice
    const { count } = await prisma.user.updateMany({
      where: { id: user.id, ...notToday },
      data: { dailyEmailSentOn: today },
    });
    if (count === 0) continue;

    try {
      const sections = await getSections(user);
      if (sections.length === 0) continue;
      await emailService.sendDailyEmail(user.email, buildEmail(user.fullName, sections));
      sent++;
      refused = [];
    } catch (error) {
      const { code = '', response = '' } = ((error as Error).cause ?? {}) as {
        code?: string;
        response?: string;
      };
      // 5.1.x: this address does not exist
      if (/^\d{3}[ -]5\.1\./.test(response)) continue;
      // One refused message is skipped. Several in a row (the day's quota), or any other failure,
      // would go on for everyone: stop, and try these people again later
      refused.push(user.id);
      if (['EENVELOPE', 'EMESSAGE'].includes(code) && refused.length < MAX_REFUSED_IN_A_ROW)
        continue;
      await prisma.user.updateMany({
        where: { id: { in: refused } },
        data: { dailyEmailSentOn: null },
      });
      throw error;
    }
  }
  return sent;
}

let isStopping = false;
let running: Promise<void> | null = null;

/** Lets the email on its way go out: its receiver is already marked as having today's */
export async function stopDailyEmails(): Promise<void> {
  isStopping = true;
  await running;
}

export function startDailyEmails(): void {
  // Production only: a developer's data may hold addresses of people who never signed up
  if (process.env.NODE_ENV !== 'production' || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
    return;
  }

  const run = () => {
    const hour = new Date().getHours();
    if (running || hour < FROM_HOUR || hour >= UNTIL_HOUR) return;
    running = sendDailyEmails()
      .then(
        (sent) => void (sent > 0 && logger.info(`Daily emails sent: ${sent}`)),
        (error) => void logger.error('Error sending daily emails:', error),
      )
      .finally(() => {
        running = null;
      });
  };
  run();
  setInterval(run, CHECK_EVERY_MS);
}
