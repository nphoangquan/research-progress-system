const projectStatusLabels = {
  NOT_STARTED: 'Chưa bắt đầu',
  IN_PROGRESS: 'Đang thực hiện',
  UNDER_REVIEW: 'Đang duyệt',
  COMPLETED: 'Hoàn thành',
  CANCELLED: 'Đã hủy',
  ARCHIVED: 'Đã lưu trữ',
};

export const translateProjectStatus = (status: string) =>
  projectStatusLabels[status as keyof typeof projectStatusLabels] || status;

export const documentStatusLabels = {
  PENDING: 'Chờ duyệt',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Bị từ chối',
};

export const documentCategoryLabels = {
  PROJECT: 'Dự án',
  REFERENCE: 'Tham khảo',
  TEMPLATE: 'Biểu mẫu',
  GUIDELINE: 'Hướng dẫn',
  SYSTEM: 'Hệ thống',
};

const priorityLabels = {
  LOW: 'Thấp',
  MEDIUM: 'Trung bình',
  HIGH: 'Cao',
  URGENT: 'Khẩn cấp',
};

export const translatePriority = (priority: string) =>
  priorityLabels[priority as keyof typeof priorityLabels] || priority;

// Role translations
export const roleLabels = {
  ADMIN: 'Quản trị viên',
  LECTURER: 'Giảng viên',
  STUDENT: 'Sinh viên',
};

export const translateRole = (role: string) => roleLabels[role as keyof typeof roleLabels] || role;

export const activityTypeLabels: Record<string, string> = {
  TASK_CREATED: 'Tạo nhiệm vụ',
  TASK_UPDATED: 'Sửa nhiệm vụ',
  TASK_ASSIGNED: 'Giao nhiệm vụ',
  TASK_SUBMITTED: 'Nộp bài',
  TASK_COMPLETED: 'Duyệt nhiệm vụ',
  TASK_GRADED: 'Chấm điểm',
  TASK_GRADE_UPDATED: 'Sửa điểm',
  TASK_GRADE_DELETED: 'Xóa điểm',
  DOCUMENT_UPLOADED: 'Tải tài liệu lên',
  DOCUMENT_UPDATED: 'Sửa tài liệu',
  COMMENT_ADDED: 'Bình luận',
  PROJECT_CREATED: 'Tạo dự án',
  PROJECT_UPDATED: 'Sửa dự án',
  PROJECT_JOINED: 'Tham gia dự án',
  USER_LOGIN: 'Đăng nhập',
  USER_LOGOUT: 'Đăng xuất',
};

// Document type translations
export const documentTypeLabels = {
  PDF: 'PDF',
  DOC: 'DOC',
  DOCX: 'DOCX',
  TXT: 'TXT',
  XLS: 'XLS',
  XLSX: 'XLSX',
  PPT: 'PPT',
  PPTX: 'PPTX',
};

export const translateDocumentType = (type: string) => {
  const upperType = type?.toUpperCase();
  return documentTypeLabels[upperType as keyof typeof documentTypeLabels] || upperType || 'KHÁC';
};
