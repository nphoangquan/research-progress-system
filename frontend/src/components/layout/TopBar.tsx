import { useEffect, useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Bell, ChevronDown, CircleHelp, LogOut } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useDropdown } from '../../hooks/useDropdown';
import { useNotificationCount } from '../../hooks/useNotificationCount';
import { useTheme } from '../../hooks/useTheme';
import {
  accountMenu,
  adminMenu,
  analyticsItem,
  isMenuItemActive,
  mainMenu,
} from '../../config/menu.config';
import type { MenuItem } from '../../config/menu.config';
import type { Theme } from '../../lib/theme';
import { translateRole } from '../../pages/analytics/utils';
import BusyLine from './BusyLine';
import ConnectionStatus from '../ConnectionStatus';
import GlobalSearch from '../GlobalSearch';
import Legend from '../features/Legend';
import Avatar from '../ui/Avatar';
import Logo from '../ui/Logo';
import Segmented from '../ui/Segmented';

const THEMES: { value: Theme; label: string }[] = [
  { value: 'light', label: 'Sáng' },
  { value: 'dark', label: 'Tối' },
  { value: 'auto', label: 'Tự động' },
];

interface DropdownProps {
  label: string;
  trigger: ReactNode;
  triggerClass: string;
  current?: boolean;
  menuClass?: string;
  children: ReactNode;
}

/** Links behind a button. Closes on a choice, a click outside, Escape or tabbing out */
function Dropdown({
  label,
  trigger,
  triggerClass,
  current,
  menuClass = '',
  children,
}: DropdownProps) {
  const { isOpen, setIsOpen, rootProps } = useDropdown();
  const { pathname } = useLocation();
  useEffect(() => setIsOpen(false), [pathname, setIsOpen]);

  return (
    <div {...rootProps} className="relative flex h-full items-center">
      <button
        type="button"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-current={current ? 'true' : undefined}
        onClick={() => setIsOpen(!isOpen)}
        className={triggerClass}
      >
        {trigger}
      </button>
      {isOpen && (
        <div role="dialog" aria-label={label} className={`menu raised ${menuClass}`}>
          {children}
        </div>
      )}
    </div>
  );
}

function MenuLink({ item }: { item: MenuItem }) {
  const { pathname } = useLocation();
  const Icon = item.icon;
  return (
    <Link
      to={item.path}
      aria-current={isMenuItemActive(item, pathname) ? 'page' : undefined}
      className="menu-item"
    >
      <Icon aria-hidden className="h-[18px] w-[18px]" />
      {item.label}
    </Link>
  );
}

export default function TopBar() {
  const { getCurrentUser, logout } = useAuth();
  const user = getCurrentUser();
  const { pathname } = useLocation();
  const { data: unread = 0 } = useNotificationCount();
  const { theme, changeTheme } = useTheme(user?.id);
  const navRef = useRef<HTMLElement>(null);
  const lineRef = useRef<HTMLSpanElement>(null);

  // One underline that slides to the current item
  useLayoutEffect(() => {
    const place = () => {
      const current = navRef.current?.querySelector<HTMLElement>('[aria-current]');
      const line = lineRef.current;
      if (!line) return;
      line.style.visibility = current ? '' : 'hidden';
      if (current) {
        const left =
          current.getBoundingClientRect().left - line.parentElement!.getBoundingClientRect().left;
        line.style.transform = `translateX(${left}px) scaleX(${current.offsetWidth / 100})`;
      }
    };
    place();
    document.fonts.ready.then(place); // The names change width once the font is in
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [pathname]);

  if (!user) return null;

  const isAdmin = user.role === 'ADMIN';

  return (
    <>
      <header className="topbar">
        <BusyLine />
        <div className="topbar-in">
          <Link to="/dashboard" aria-label="Về Việc hôm nay" className="brand">
            <Logo />
          </Link>

          <nav ref={navRef} aria-label="Chính" className="mainnav">
            {[...mainMenu, analyticsItem].map((item) => (
              <Link
                key={item.path}
                to={item.path}
                aria-current={isMenuItemActive(item, pathname) ? 'page' : undefined}
                className={item === analyticsItem ? 'max-lg:hidden' : undefined}
              >
                {item.label}
              </Link>
            ))}
            {isAdmin && (
              <Dropdown
                label="Quản trị"
                triggerClass="navbtn"
                menuClass="menu-admin"
                current={pathname.startsWith('/admin/')}
                trigger={
                  <>
                    Quản trị <ChevronDown aria-hidden className="h-4 w-4" />
                  </>
                }
              >
                {adminMenu.map((item) => (
                  <MenuLink key={item.path} item={item} />
                ))}
              </Dropdown>
            )}
            <span ref={lineRef} aria-hidden className="navline" />
          </nav>

          <GlobalSearch />

          <div className="flex h-full shrink-0 items-center gap-1">
            <ConnectionStatus />
            <Link
              to="/notifications"
              aria-label={unread > 0 ? `Thông báo, ${unread} chưa đọc` : 'Thông báo'}
              className={`iconbtn relative ${unread > 0 ? 'mr-2' : ''}`}
            >
              <Bell aria-hidden className="h-5 w-5" />
              {unread > 0 && <span className="count">{unread > 99 ? '99+' : unread}</span>}
            </Link>
            <Dropdown
              label="Ký hiệu và trợ giúp"
              triggerClass="iconbtn"
              menuClass="menu-help"
              trigger={<CircleHelp aria-hidden className="h-5 w-5" />}
            >
              <h2 className="mb-3 text-[17px] font-semibold">Ký hiệu trong ứng dụng</h2>
              <Legend />
              <dl className="keys">
                <dt>Tìm nhanh</dt>
                <dd>
                  <kbd>Ctrl</kbd> <kbd>K</kbd>
                </dd>
                <dt>Lật trang danh sách</dt>
                <dd>
                  <kbd>←</kbd> <kbd>→</kbd>
                </dd>
                <dt>Đóng bảng đang mở</dt>
                <dd>
                  <kbd>Esc</kbd>
                </dd>
              </dl>
              <Link to="/help" className="btn-secondary mt-4 w-full">
                Mở trang Trợ giúp
              </Link>
            </Dropdown>
            <Dropdown
              label={`Tài khoản: ${user.fullName}`}
              triggerClass="iconbtn"
              trigger={<Avatar name={user.fullName} />}
            >
              <div className="menu-who">
                <Avatar name={user.fullName} className="h-11 w-11 text-[15px]" />
                <div className="min-w-0">
                  <p className="break-words font-semibold">{user.fullName}</p>
                  <p className="break-words text-sm text-gray-600">
                    {translateRole(user.role)}, {user.email}
                  </p>
                </div>
              </div>
              <div className="menu-group">
                <Segmented
                  label="Giao diện"
                  options={THEMES}
                  value={theme}
                  onChange={changeTheme}
                  wide
                />
              </div>
              {/* Already in the bar on wider screens */}
              <div className="menu-group tiles lg:hidden">
                {isAdmin && <p className="menu-label md:hidden">Quản trị</p>}
                <MenuLink item={analyticsItem} />
                {isAdmin && (
                  <div className="contents md:hidden">
                    {adminMenu.map((item) => (
                      <MenuLink key={item.path} item={item} />
                    ))}
                  </div>
                )}
              </div>
              <div className="menu-group">
                {accountMenu.map((item) => (
                  <MenuLink key={item.path} item={item} />
                ))}
              </div>
              <div className="menu-group">
                <button type="button" onClick={() => logout()} className="menu-item">
                  <LogOut aria-hidden className="h-[18px] w-[18px]" />
                  Đăng xuất
                </button>
              </div>
            </Dropdown>
          </div>
        </div>
      </header>

      <nav aria-label="Chính" className="dock">
        {mainMenu.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.path}
              to={item.path}
              aria-current={isMenuItemActive(item, pathname) ? 'page' : undefined}
            >
              <Icon aria-hidden className="h-5 w-5" />
              {item.shortLabel ?? item.label}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
