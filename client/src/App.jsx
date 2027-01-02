import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BadgeCheck,
  Bell,
  BookOpen,
  Building2,
  CalendarCheck2,
  CalendarClock,
  CalendarRange,
  Clock,
  HardDriveDownload,
  History,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  SlidersHorizontal,
  ShieldCheck,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import { api, getToken, isDemoMode } from './api.js';
import { applyDocumentTitle, applyFavicon, applySeoMeta, applyThemeColors } from './utils/branding.js';
import ProfileDrawer from './components/ProfileDrawer.jsx';
import ConfirmDialog from './components/ConfirmDialog.jsx';
import LoginPage from './pages/LoginPage.jsx';
import OverviewPage from './pages/OverviewPage.jsx';
import DepartmentsPage from './pages/DepartmentsPage.jsx';
import JobTitlesPage from './pages/JobTitlesPage.jsx';
import EmployeesPage from './pages/EmployeesPage.jsx';
import UsersPage from './pages/UsersPage.jsx';
import RolesPage from './pages/RolesPage.jsx';
import ShiftsPage from './pages/ShiftsPage.jsx';
import SchedulePage from './pages/SchedulePage.jsx';
import SchedulePeriodsPage from './pages/SchedulePeriodsPage.jsx';
import PublicSchedulePage from './pages/PublicSchedulePage.jsx';
import SettingsPage from './pages/SettingsPage.jsx';
import CompanySettingsPage from './pages/CompanySettingsPage.jsx';
import AuditLogsPage from './pages/AuditLogsPage.jsx';
import BackupPage from './pages/BackupPage.jsx';
import UserGuidePage from './pages/UserGuidePage.jsx';

// eslint-disable-next-line no-undef
const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0';

const NAV_GROUPS = [
  {
    id: 'ops',
    label: 'Vận hành',
    items: [
      { id: 'overview', label: 'Tổng quan', icon: LayoutDashboard, perm: 'overview.view' },
      { id: 'public-schedule', label: 'Lịch làm việc', icon: CalendarRange, perm: 'schedule.view' },
      { id: 'schedule', label: 'Xếp lịch làm việc', icon: CalendarClock, perm: ['schedule.manage', 'schedule.approve'] },
      { id: 'schedule-periods', label: 'Kỳ xếp lịch', icon: CalendarCheck2, perm: 'schedule_periods.manage' },
    ],
  },
  {
    id: 'master',
    label: 'Danh mục tổ chức & nhân sự',
    items: [
      { id: 'departments', label: 'Khoa / Phòng', icon: Building2, perm: 'departments.manage' },
      { id: 'job-titles', label: 'Chức danh', icon: BadgeCheck, perm: 'job_titles.manage' },
      { id: 'employees', label: 'Nhân viên', icon: Users, perm: 'employees.manage' },
    ],
  },
  {
    id: 'shift-config',
    label: 'Thiết lập lịch',
    items: [{ id: 'shifts', label: 'Ca làm việc', icon: Clock, perm: 'shifts.manage' }],
  },
  {
    id: 'system',
    label: 'Hệ thống',
    items: [
      { id: 'users', label: 'Người dùng', icon: ShieldCheck, perm: 'users.manage' },
      { id: 'roles', label: 'Phân quyền', icon: KeyRound, perm: 'roles.manage' },
      { id: 'settings', label: 'Cấu hình hệ thống', icon: SlidersHorizontal, perm: 'settings.manage' },
      { id: 'company-settings', label: 'Cài đặt hệ thống', icon: Settings, perm: 'settings.manage' },
      { id: 'audit-logs', label: 'Nhật ký hệ thống', icon: History, perm: 'roles.manage' },
      { id: 'backup', label: 'Sao lưu & Khôi phục', icon: HardDriveDownload, perm: 'roles.manage' },
    ],
  },
  {
    id: 'support',
    label: 'Hỗ trợ',
    items: [{ id: 'guide', label: 'Hướng dẫn sử dụng', icon: BookOpen, perm: null }],
  },
];

const NAV_ITEMS = NAV_GROUPS.flatMap((group) => group.items);

const NOTIF_STORAGE_KEY = 'qa_schedule_notifications_v1';

const INITIAL_NOTIFICATIONS = [
  {
    id: 1,
    title: 'Hệ thống sẵn sàng',
    desc: 'Các thông báo xếp lịch và cập nhật lịch trực sẽ hiển thị tại đây.',
    time: 'Hôm nay',
    unread: false,
  },
];

function loadNotifications() {
  try {
    const raw = localStorage.getItem(NOTIF_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return INITIAL_NOTIFICATIONS;
}

const WEEKDAY_NAMES_FULL = [
  'Chủ nhật',
  'Thứ Hai',
  'Thứ Ba',
  'Thứ Tư',
  'Thứ Năm',
  'Thứ Sáu',
  'Thứ Bảy',
];

function formatSystemTime(date) {
  const pad = (n) => String(n).padStart(2, '0');
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
  const weekday = WEEKDAY_NAMES_FULL[date.getDay()];
  const day = `${weekday}, ${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
  return { time, day };
}

const VALID_PAGE_IDS = new Set(NAV_ITEMS.map((item) => item.id));

function getPageFromHash() {
  const raw = window.location.hash.replace(/^#\/?/, '').trim();
  return VALID_PAGE_IDS.has(raw) ? raw : 'overview';
}

export default function App() {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(true);
  const [demo, setDemo] = useState(isDemoMode());
  const [page, setPageState] = useState(() => getPageFromHash());
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const setPage = useCallback((nextPage) => {
    const safePage = VALID_PAGE_IDS.has(nextPage) ? nextPage : 'overview';
    setPageState(safePage);
    setMobileMenuOpen(false);
    window.location.hash = `#/${safePage}`;
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [mobileMenuOpen]);

  useEffect(() => {
    function handleHashChange() {
      setPageState(getPageFromHash());
      setMobileMenuOpen(false);
    }
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const [now, setNow] = useState(() => new Date());
  const [notifOpen, setNotifOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const userMenuRef = useRef(null);
  const notifRef = useRef(null);
  const [notifications, setNotifications] = useState(() => loadNotifications());

  useEffect(() => {
    function handleOutside(e) {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target)) {
        setUserMenuOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setNotifOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const pushNotification = useCallback((title, desc) => {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const timeStr = `${pad(d.getHours())}:${pad(d.getMinutes())} · ${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
    setNotifications((prev) => {
      const next = [
        { id: Date.now(), title, desc, time: timeStr, unread: true },
        ...prev,
      ].slice(0, 30);
      try {
        localStorage.setItem(NOTIF_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const [departments, setDepartments] = useState([]);
  const [jobTitles, setJobTitles] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [users, setUsers] = useState([]);
  const [shifts, setShifts] = useState([]);
  const [permissions, setPermissions] = useState(null);
  const [leadershipDeptIds, setLeadershipDeptIds] = useState([]);
  const [settings, setSettings] = useState({
    schedule_name_format: 'title_last_name',
    app_name: 'Hệ thống Xếp lịch',
    developer_name: '',
    company_name: 'Thuận Mỹ',
    company_logo: '',
    company_address: '',
    company_tax_code: '',
  });
  const [toast, setToast] = useState(null);
  const [confirmState, setConfirmState] = useState(null);

  const askConfirm = useCallback((message, options = {}) => {
    return new Promise((resolve) => {
      setConfirmState({
        message,
        title: options.title || 'Xác nhận thao tác',
        confirmLabel: options.confirmLabel || 'Xác nhận',
        danger: options.danger !== false,
        resolve,
      });
    });
  }, []);

  useEffect(() => {
    api
      .getPublicSettings()
      .then((pub) => {
        if (pub) setSettings((prev) => ({ ...prev, ...pub }));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (settings.company_logo) applyFavicon(settings.company_logo);
    applyDocumentTitle(settings.company_name, settings.app_name, settings.seo_title);
    applySeoMeta(settings);
    applyThemeColors(settings.theme_primary_color, settings.theme_secondary_color, settings.theme_bg_color);
  }, [
    settings.company_logo,
    settings.company_name,
    settings.app_name,
    settings.seo_title,
    settings.seo_description,
    settings.seo_keywords,
    settings.seo_og_image,
    settings.theme_primary_color,
    settings.theme_secondary_color,
    settings.theme_bg_color,
  ]);

  const unreadCount = notifications.filter((n) => n.unread).length;
  const activeNav = NAV_ITEMS.find((item) => item.id === page);
  const { time: clockTime, day: clockDay } = formatSystemTime(now);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const notify = useCallback((message, type = 'success') => {
    setToast({ message, type });
    window.clearTimeout(window.__qaToastTimer);
    window.__qaToastTimer = window.setTimeout(() => setToast(null), 3000);
  }, []);

  const loadAll = useCallback(async () => {
    const [d, jt, emp, usr, sh, cfg, myPerms, sysNotifs] = await Promise.all([
      api.listDepartments(),
      api.listJobTitles(),
      api.listEmployees(),
      api.listUsers().catch(() => []),
      api.listShifts().catch(() => []),
      api.getSettings().catch(() => ({ schedule_name_format: 'title_last_name' })),
      api.getMyPermissions().catch(() => ({ permissions: [], leadershipDepartmentIds: [] })),
      api.listSystemNotifications().catch(() => []),
    ]);
    setDepartments(d);
    setJobTitles(jt);
    setEmployees(emp);
    setUsers(usr);
    setShifts(sh);
    setSettings(cfg);
    setPermissions(myPerms.permissions || []);
    setLeadershipDeptIds(Array.isArray(myPerms.leadershipDepartmentIds) ? myPerms.leadershipDepartmentIds : []);
    if (Array.isArray(sysNotifs) && sysNotifs.length > 0) {
      setNotifications((prev) => {
        const existingIds = new Set(prev.map((item) => String(item.id)));
        const incoming = sysNotifs
          .filter((n) => !existingIds.has(`sys-${n.id}`))
          .map((n) => ({
            id: `sys-${n.id}`,
            title: n.title,
            desc: n.message || '',
            time: n.created_at ? new Date(n.created_at).toLocaleString('vi-VN') : '',
            unread: true,
          }));
        if (!incoming.length) return prev;
        return [...incoming, ...prev].slice(0, 40);
      });
    }
  }, []);

  useEffect(() => {
    async function bootstrap() {
      if (isDemoMode() || getToken()) {
        try {
          const me = await api.me();
          setUser(me);
          setDemo(isDemoMode());
          await loadAll();
        } catch {
          api.logout();
          setUser(null);
        }
      }
      setChecking(false);
    }
    bootstrap();
  }, [loadAll]);

  async function handleAuthenticated(loggedInUser, demoFlag) {
    setUser(loggedInUser);
    setDemo(demoFlag);
    try {
      await loadAll();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  function handleLogout() {
    api.logout();
    setUser(null);
    setUserMenuOpen(false);
    setProfileOpen(false);
    setDemo(false);
    setPage('overview');
  }

  function markAllRead() {
    setNotifications((prev) => {
      const next = prev.map((n) => ({ ...n, unread: false }));
      try {
        localStorage.setItem(NOTIF_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }

  function clearNotifications() {
    setNotifications([]);
    try {
      localStorage.setItem(NOTIF_STORAGE_KEY, JSON.stringify([]));
    } catch {
      // ignore
    }
  }

  if (checking) {
    return (
      <div className="login-page">
        <div style={{ color: 'var(--text-muted)' }}>Đang tải dữ liệu...</div>
      </div>
    );
  }

  if (!user) {
    return <LoginPage onAuthenticated={handleAuthenticated} branding={settings} />;
  }

  const roleLabel =
    user.role === 'admin'
      ? 'Quản trị hệ thống'
      : user.role === 'khth'
      ? 'KHTH'
      : user.role === 'manager'
      ? 'Quản lý khoa'
      : user.role === 'head_nurse'
      ? 'Điều dưỡng trưởng'
      : 'Nhân viên';

  const canAccess = (perm) => {
    if (user.role === 'admin') return true;
    if (!permissions) return false;
    if (Array.isArray(perm)) return perm.some((p) => permissions.includes(p));
    return permissions.includes(perm);
  };

  const visibleGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => !item.perm || canAccess(item.perm)),
  })).filter((group) => group.items.length > 0);

  const mobilePrimaryNav = [
    { id: 'overview', label: 'Tổng quan', icon: LayoutDashboard, perm: 'overview.view' },
    { id: 'public-schedule', label: 'Lịch trực', icon: CalendarRange, perm: 'schedule.view' },
    { id: 'schedule', label: 'Xếp lịch', icon: CalendarClock, perm: ['schedule.manage', 'schedule.approve'] },
    { id: 'employees', label: 'Nhân sự', icon: Users, perm: 'employees.manage' },
  ]
    .filter((item) => !item.perm || canAccess(item.perm))
    .slice(0, 3);

  return (
    <div className={`app-shell ${sidebarCollapsed ? 'sidebar-collapsed' : ''} ${mobileMenuOpen ? 'mobile-menu-open' : ''}`}>
      {mobileMenuOpen && (
        <div
          className="mobile-drawer-backdrop"
          aria-hidden="true"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}
      <aside className={`sidebar ${mobileMenuOpen ? 'open' : ''}`} aria-label="Menu điều hướng">
        <div className="brand">
          {settings.company_logo ? (
            <img
              src={settings.company_logo}
              alt={settings.company_name || 'Logo'}
              style={{
                height: sidebarCollapsed ? 32 : 36,
                maxWidth: sidebarCollapsed ? 42 : 76,
                objectFit: 'contain',
                display: 'block',
                flexShrink: 0,
              }}
            />
          ) : (
            <div className="brand-mark">{(settings.company_name || 'TM').slice(0, 2).toUpperCase()}</div>
          )}
          {!sidebarCollapsed && (
            <div className="brand-text">
              <div className="brand-title">{settings.company_name || 'Thuận Mỹ'}</div>
              <div className="brand-sub">{settings.app_name || 'Hệ thống Xếp lịch'}</div>
            </div>
          )}
          <button
            type="button"
            className="icon-btn mobile-drawer-close"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Đóng menu"
          >
            <X size={18} />
          </button>
        </div>

        <div className="sidebar-scroll">
          {visibleGroups.map((group, groupIdx) => (
            <div
              key={group.id}
              style={
                sidebarCollapsed && groupIdx > 0
                  ? { borderTop: '1px solid var(--border)', marginTop: 8, paddingTop: 8 }
                  : undefined
              }
            >
              {!sidebarCollapsed && (
                <div className="nav-group-label" style={groupIdx === 0 ? { paddingTop: 2 } : undefined}>
                  {group.label}
                </div>
              )}
              <nav className="nav-list">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      title={sidebarCollapsed ? item.label : undefined}
                      className={`nav-item ${page === item.id ? 'active' : ''}`}
                      onClick={() => setPage(item.id)}
                    >
                      <Icon size={17} />
                      {!sidebarCollapsed && <span>{item.label}</span>}
                    </button>
                  );
                })}
              </nav>
            </div>
          ))}
        </div>

        <div className="mobile-drawer-footer">
          <button
            type="button"
            className="nav-item"
            onClick={() => {
              setMobileMenuOpen(false);
              setProfileOpen(true);
            }}
          >
            <UserRound size={17} />
            <span>Thông tin tài khoản</span>
          </button>
          <button
            type="button"
            className="nav-item danger"
            onClick={handleLogout}
          >
            <LogOut size={17} />
            <span>Đăng xuất</span>
          </button>
        </div>
      </aside>

      <div className="app-content">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-btn desktop-sidebar-toggle"
              onClick={() => setSidebarCollapsed((prev) => !prev)}
              aria-label={sidebarCollapsed ? 'Mở rộng menu' : 'Thu gọn menu'}
              title={sidebarCollapsed ? 'Mở rộng menu' : 'Thu gọn menu'}
            >
              {sidebarCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
            </button>
            <button
              type="button"
              className="icon-btn mobile-menu-trigger"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Mở menu điều hướng"
            >
              <Menu size={20} />
            </button>
            <div className="mobile-topbar-title">
              <div className="mobile-topbar-page">{activeNav?.label || settings.company_name || 'Thuận Mỹ'}</div>
              <div className="mobile-topbar-sub">{settings.company_name || 'Thuận Mỹ'}</div>
            </div>
          </div>

          <div className="topbar-right">
            <div className="topbar-clock" aria-label="Thời gian hệ thống">
              <Clock size={15} />
              <span className="clock-time">{clockTime}</span>
              <span className="clock-day">{clockDay}</span>
            </div>

            <div className="notif-wrap" ref={notifRef}>
              <button
                type="button"
                className="icon-btn notif-btn"
                onClick={() => {
                  setNotifOpen((prev) => !prev);
                  setUserMenuOpen(false);
                }}
                aria-label="Thông báo"
                title="Thông báo"
              >
                <Bell size={18} />
                {unreadCount > 0 && <span className="notif-badge">{unreadCount}</span>}
              </button>

              {notifOpen && (
                <div className="notif-popover">
                  <div className="notif-header">
                    <strong>Thông báo</strong>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                      {unreadCount > 0 && (
                        <button type="button" className="link-btn" onClick={markAllRead}>
                          Đánh dấu đã đọc
                        </button>
                      )}
                      {notifications.length > 0 && (
                        <button
                          type="button"
                          className="link-btn"
                          style={{ color: 'var(--text-muted)' }}
                          onClick={clearNotifications}
                        >
                          Xóa
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="notif-list" style={{ maxHeight: 340, overflowY: 'auto' }}>
                    {notifications.length === 0 ? (
                      <div className="empty-state" style={{ padding: '24px 14px' }}>
                        Chưa có thông báo nào.
                      </div>
                    ) : (
                      notifications.map((item) => (
                        <div key={item.id} className={`notif-item ${item.unread ? 'unread' : ''}`}>
                          <div className="notif-item-title">{item.title}</div>
                          <div className="notif-item-desc">{item.desc}</div>
                          <div className="notif-item-time">{item.time}</div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="topbar-user" ref={userMenuRef}>
              <button
                type="button"
                className="topbar-user-btn"
                onClick={() => {
                  setUserMenuOpen((prev) => !prev);
                  setNotifOpen(false);
                }}
              >
                <div className="user-avatar">{(user.full_name || 'A').slice(0, 1).toUpperCase()}</div>
                <div className="topbar-user-meta">
                  <div className="user-name">{user.full_name}</div>
                  <div className="user-role">{roleLabel}</div>
                </div>
              </button>

              {userMenuOpen && (
                <div className="user-menu-popover">
                  <button
                    type="button"
                    className="user-menu-item"
                    onClick={() => {
                      setUserMenuOpen(false);
                      setProfileOpen(true);
                    }}
                  >
                    <UserRound size={15} />
                    <span>Thông tin tài khoản</span>
                  </button>
                  <button
                    type="button"
                    className="user-menu-item danger"
                    onClick={handleLogout}
                  >
                    <LogOut size={15} />
                    <span>Đăng xuất</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="main">
          {demo && (
            <div className="mode-banner">
              <span>
                Đang chạy <strong>chế độ dữ liệu mẫu cục bộ</strong> (chưa kết nối MySQL). Mọi thao tác thêm/sửa/xóa được lưu tạm trên trình duyệt.
              </span>
              <button type="button" className="btn btn-sm" onClick={handleLogout}>
                Chuyển sang MySQL
              </button>
            </div>
          )}

          {page === 'overview' && (
            <OverviewPage
              departments={departments}
              jobTitles={jobTitles}
              employees={employees}
              shifts={shifts}
              users={users}
              settings={settings}
              onNavigate={setPage}
            />
          )}
          {page === 'departments' && (
            <DepartmentsPage departments={departments} onRefresh={loadAll} notify={notify} askConfirm={askConfirm} />
          )}
          {page === 'job-titles' && (
            <JobTitlesPage jobTitles={jobTitles} onRefresh={loadAll} notify={notify} askConfirm={askConfirm} />
          )}
          {page === 'employees' && (
            <EmployeesPage
              employees={employees}
              departments={departments}
              jobTitles={jobTitles}
              settings={settings}
              onRefresh={loadAll}
              notify={notify}
              askConfirm={askConfirm}
            />
          )}
          {page === 'public-schedule' && (
            <PublicSchedulePage
              permissions={permissions || []}
              jobTitles={jobTitles}
              settings={settings}
              notify={notify}
            />
          )}
          {page === 'schedule' && (
            <SchedulePage
              user={user}
              permissions={permissions || []}
              leadershipDeptIds={leadershipDeptIds}
              departments={departments}
              jobTitles={jobTitles}
              employees={employees}
              shifts={shifts}
              settings={settings}
              notify={notify}
              onNotifyEvent={pushNotification}
              askConfirm={askConfirm}
            />
          )}
          {page === 'schedule-periods' && (
            <SchedulePeriodsPage
              notify={notify}
              askConfirm={askConfirm}
              onNotifyEvent={pushNotification}
              onRefreshGlobal={loadAll}
            />
          )}
          {page === 'shifts' && (
            <ShiftsPage
              shifts={shifts}
              departments={departments}
              onRefresh={loadAll}
              notify={notify}
              askConfirm={askConfirm}
            />
          )}
          {page === 'users' && (
            <UsersPage
              users={users}
              employees={employees}
              departments={departments}
              currentUser={user}
              onRefresh={loadAll}
              notify={notify}
              askConfirm={askConfirm}
            />
          )}
          {page === 'roles' && <RolesPage departments={departments} onSaved={loadAll} notify={notify} />}
          {page === 'settings' && (
            <SettingsPage settings={settings} onSaved={setSettings} notify={notify} />
          )}
          {page === 'company-settings' && (
            <CompanySettingsPage settings={settings} onSaved={setSettings} notify={notify} />
          )}
          {page === 'audit-logs' && <AuditLogsPage notify={notify} />}
          {page === 'backup' && <BackupPage onRestored={loadAll} notify={notify} askConfirm={askConfirm} />}
          {page === 'guide' && <UserGuidePage onNavigate={setPage} />}
        </main>

        <footer className="app-footer">
          <span>
            © {new Date().getFullYear()} <strong>{settings.company_name || 'Thuận Mỹ'}</strong>
          </span>
          <div className="app-footer-right">
            <span>{settings.developer_name || 'Đơn vị phát triển'}</span>
            <span className="app-footer-sep">|</span>
            <span>v{APP_VERSION}</span>
          </div>
        </footer>
      </div>

      {profileOpen && (
        <ProfileDrawer
          user={user}
          roleLabel={roleLabel}
          onClose={() => setProfileOpen(false)}
          onUpdated={setUser}
          notify={notify}
        />
      )}

      {confirmState && (
        <ConfirmDialog
          title={confirmState.title}
          message={confirmState.message}
          confirmLabel={confirmState.confirmLabel}
          danger={confirmState.danger}
          onConfirm={() => {
            confirmState.resolve(true);
            setConfirmState(null);
          }}
          onCancel={() => {
            confirmState.resolve(false);
            setConfirmState(null);
          }}
        />
      )}

      {toast && <div className={`toast ${toast.type}`}>{toast.message}</div>}

      <nav className="mobile-bottom-nav" aria-label="Điều hướng nhanh">
        {mobilePrimaryNav.map((item) => {
          const Icon = item.icon;
          const active = page === item.id;
          return (
            <button
              key={`mob-${item.id}`}
              type="button"
              className={`mobile-bottom-item ${active ? 'active' : ''}`}
              aria-current={active ? 'page' : undefined}
              onClick={() => setPage(item.id)}
            >
              <span className="mobile-bottom-icon">
                <Icon size={20} strokeWidth={active ? 2.3 : 1.9} />
              </span>
              <span className="mobile-bottom-label">{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          className={`mobile-bottom-item ${mobileMenuOpen ? 'active' : ''}`}
          aria-expanded={mobileMenuOpen}
          onClick={() => setMobileMenuOpen((prev) => !prev)}
        >
          <span className="mobile-bottom-icon">
            <Menu size={20} strokeWidth={mobileMenuOpen ? 2.3 : 1.9} />
          </span>
          <span className="mobile-bottom-label">Thêm</span>
        </button>
      </nav>
    </div>
  );
}
