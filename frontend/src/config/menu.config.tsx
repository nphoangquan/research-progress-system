import type { LucideIcon } from 'lucide-react';
import {
  Activity,
  BarChart3,
  CheckSquare,
  FileText,
  FolderOpen,
  HelpCircle,
  LayoutDashboard,
  ScrollText,
  Settings,
  Tag,
  User,
  Users,
} from 'lucide-react';

export interface MenuItem {
  label: string;
  path: string;
  icon: LucideIcon;
  shortLabel?: string; // In the phone menu
  alsoAt?: string; // Another address that belongs to the same item
}

export const mainMenu: MenuItem[] = [
  { label: 'Việc hôm nay', shortLabel: 'Hôm nay', path: '/dashboard', icon: LayoutDashboard },
  { label: 'Dự án', path: '/projects', icon: FolderOpen },
  { label: 'Nhiệm vụ', path: '/tasks', icon: CheckSquare },
  { label: 'Tài liệu', path: '/documents', icon: FileText, alsoAt: '/library' },
];

export const analyticsItem: MenuItem = { label: 'Phân tích', path: '/analytics', icon: BarChart3 };

export const adminMenu: MenuItem[] = [
  { label: 'Người dùng', path: '/admin/users', icon: Users },
  { label: 'Cài đặt hệ thống', path: '/admin/settings', icon: Settings },
  { label: 'Báo cáo và nhật ký', path: '/admin/reports', icon: ScrollText },
  { label: 'Nhãn', path: '/admin/labels', icon: Tag },
  { label: 'Bài trợ giúp', path: '/admin/help', icon: HelpCircle },
];

export const accountMenu: MenuItem[] = [
  { label: 'Hồ sơ và cài đặt', path: '/profile', icon: User },
  { label: 'Hoạt động người dùng', path: '/user-activity', icon: Activity },
  { label: 'Trợ giúp', path: '/help', icon: HelpCircle },
];

export const isMenuItemActive = ({ path, alsoAt }: MenuItem, pathname: string) =>
  [path, alsoAt].some((start) => start && (pathname === start || pathname.startsWith(`${start}/`)));
