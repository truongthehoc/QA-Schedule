import { useState } from 'react';
import {
  CalendarCheck2,
  CalendarDays,
  Clock,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Lock,
  ShieldCheck,
  Stethoscope,
  User,
} from 'lucide-react';
import { api } from '../api.js';

// eslint-disable-next-line no-undef
const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0';

export default function LoginPage({ onAuthenticated, branding }) {
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const companyName = branding?.company_name || 'Thuận Mỹ';
  const appName = branding?.app_name || 'Hệ thống Xếp lịch';
  const logo = branding?.company_logo || '';

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (mode === 'register') {
        if (password.length < 6) {
          setError('Mật khẩu cần tối thiểu 6 ký tự.');
          setLoading(false);
          return;
        }
        if (password !== confirmPassword) {
          setError('Mật khẩu nhập lại chưa khớp.');
          setLoading(false);
          return;
        }
        const user = await api.register(username, password, fullName);
        onAuthenticated(user, false);
      } else {
        const user = await api.login(username, password);
        onAuthenticated(user, false);
      }
    } catch (err) {
      setError(err.message || 'Không thể kết nối máy chủ API.');
    } finally {
      setLoading(false);
    }
  }

  function switchMode(nextMode) {
    setMode(nextMode);
    setError('');
    setPassword('');
    setConfirmPassword('');
  }

  return (
    <div className="login-page">
      {/* Left Executive Brand Panel */}
      <aside className="login-brand-panel">
        <div className="login-orb login-orb-brand-1" />
        <div className="login-orb login-orb-brand-2" />

        {/* Subtle schedule grid motif on left brand panel */}
        <div className="login-brand-schedule-deco" aria-hidden="true">
          <div className="lbsd-head">
            <span className="lbsd-dot" />
            <span className="lbsd-dot" />
            <span className="lbsd-dot" />
            <span className="lbsd-title">LỊCH TRỰC TUẦN</span>
          </div>
          <div className="lbsd-days">
            <span />
            <span>T2</span>
            <span>T3</span>
            <span>T4</span>
            <span>T5</span>
            <span>T6</span>
          </div>
          <div className="lbsd-row">
            <span className="lbsd-label">HC</span>
            <span className="lbsd-pill fill-a" />
            <span className="lbsd-pill fill-a" />
            <span className="lbsd-pill fill-a" />
            <span className="lbsd-pill fill-b" />
            <span className="lbsd-pill fill-a" />
          </div>
          <div className="lbsd-row">
            <span className="lbsd-label">Trực</span>
            <span className="lbsd-pill fill-c" />
            <span className="lbsd-pill fill-c" />
            <span className="lbsd-pill fill-c" />
            <span className="lbsd-pill fill-c" />
            <span className="lbsd-pill fill-c" />
          </div>
          <div className="lbsd-row">
            <span className="lbsd-label">Họp</span>
            <span className="lbsd-pill fill-b" />
            <span className="lbsd-pill" />
            <span className="lbsd-pill fill-b" />
            <span className="lbsd-pill" />
            <span className="lbsd-pill fill-a" />
          </div>
        </div>
        <div className="login-brand-top">
          {logo ? (
            <img
              src={logo}
              alt={companyName}
              style={{ height: 48, maxWidth: 120, objectFit: 'contain', display: 'block' }}
            />
          ) : (
            <div className="login-brand-mark">{companyName.slice(0, 2).toUpperCase()}</div>
          )}
          <div>
            <div className="login-brand-company">{companyName}</div>
            <div className="login-brand-app">{appName}</div>
          </div>
        </div>

        <div className="login-brand-hero">
          <h2 className="login-hero-title">Điều phối lịch trực rõ ràng cho toàn bệnh viện</h2>
          <p className="login-hero-desc">
            Chuẩn hóa danh mục khoa/phòng, chức danh và ca làm việc trên một nền tảng tập trung, dễ theo dõi và hạn chế sai sót.
          </p>

          <div className="login-features">
            <div className="login-feature-item">
              <div className="login-feature-icon">
                <ShieldCheck size={18} />
              </div>
              <span>Tự động lọc đúng chức danh theo từng vị trí trực</span>
            </div>
            <div className="login-feature-item">
              <div className="login-feature-icon">
                <CalendarCheck2 size={18} />
              </div>
              <span>Cảnh báo trùng giờ trực và theo dõi tiến độ theo khoa</span>
            </div>
            <div className="login-feature-item">
              <div className="login-feature-icon">
                <FileSpreadsheet size={18} />
              </div>
              <span>Import Excel nhanh và xuất lịch làm việc toàn viện</span>
            </div>
          </div>
        </div>

        <div className="login-brand-footer">
          <span>© {new Date().getFullYear()} {companyName}</span>
          <span>
            {branding?.developer_name ? `${branding.developer_name} · ` : ''}v{APP_VERSION}
          </span>
        </div>
      </aside>

      {/* Right Authentication Form Panel */}
      <main className="login-form-panel">
        <div className="login-orb login-orb-form-1" />
        <div className="login-orb login-orb-form-2" />
        <div className="login-deco-ring" style={{ width: 220, height: 220, top: '8%', right: '8%' }} />
        <div className="login-deco-ring" style={{ width: 150, height: 150, bottom: '12%', left: '7%', animationDirection: 'reverse' }} />
        <span className="login-deco-plus" style={{ top: '12%', left: '10%' }}>+</span>
        <span className="login-deco-plus" style={{ top: '20%', right: '14%', fontSize: 28, animationDelay: '-3s' }}>+</span>
        <span className="login-deco-plus" style={{ bottom: '18%', right: '11%', fontSize: 32, animationDelay: '-4s' }}>+</span>
        <span className="login-deco-plus" style={{ bottom: '24%', left: '14%', fontSize: 24, animationDelay: '-2s' }}>+</span>

        {/* Schedule-themed floating motifs on form panel */}
        <div className="login-float-chip login-float-chip-1" aria-hidden="true">
          <div className="lfc-icon">
            <CalendarDays size={16} />
          </div>
          <div>
            <div className="lfc-title">Lịch trực 24/7</div>
            <div className="lfc-sub">Tự động phân ca khoa</div>
          </div>
        </div>

        <div className="login-float-chip login-float-chip-2" aria-hidden="true">
          <div className="lfc-icon">
            <Clock size={16} />
          </div>
          <div>
            <div className="lfc-title">Ca đêm</div>
            <div className="lfc-sub">16:00 – 07:00</div>
          </div>
        </div>

        <div className="login-float-chip login-float-chip-3" aria-hidden="true">
          <div className="lfc-icon">
            <Stethoscope size={16} />
          </div>
          <div>
            <div className="lfc-title">Đúng chức danh</div>
            <div className="lfc-sub">BS · ĐD · HS · KTV</div>
          </div>
        </div>

        <svg className="login-cal-pattern" viewBox="0 0 180 150" fill="none" aria-hidden="true">
          <rect x="6" y="18" width="168" height="126" rx="14" stroke="currentColor" strokeWidth="1.8" />
          <path d="M6 48H174" stroke="currentColor" strokeWidth="1.6" />
          <rect x="44" y="6" width="10" height="22" rx="5" fill="currentColor" />
          <rect x="126" y="6" width="10" height="22" rx="5" fill="currentColor" />
          <rect x="24" y="64" width="22" height="18" rx="4" fill="currentColor" opacity="0.22" />
          <rect x="58" y="64" width="22" height="18" rx="4" fill="currentColor" opacity="0.5" />
          <rect x="92" y="64" width="22" height="18" rx="4" fill="currentColor" opacity="0.22" />
          <rect x="126" y="64" width="22" height="18" rx="4" fill="currentColor" opacity="0.22" />
          <rect x="24" y="92" width="22" height="18" rx="4" fill="currentColor" opacity="0.22" />
          <rect x="58" y="92" width="22" height="18" rx="4" fill="currentColor" opacity="0.22" />
          <rect x="92" y="92" width="22" height="18" rx="4" fill="currentColor" opacity="0.65" />
          <rect x="126" y="92" width="22" height="18" rx="4" fill="currentColor" opacity="0.35" />
          <rect x="24" y="118" width="22" height="14" rx="4" fill="currentColor" opacity="0.18" />
          <rect x="58" y="118" width="22" height="14" rx="4" fill="currentColor" opacity="0.18" />
        </svg>

        <svg className="login-ecg-bg" viewBox="0 0 1000 90" preserveAspectRatio="none" aria-hidden="true">
          <path
            className="login-ecg-path"
            d="M0,50 L210,50 L235,50 L250,24 L270,76 L290,12 L310,66 L325,50 L540,50 L565,50 L580,26 L600,72 L618,16 L638,64 L652,50 L1000,50"
          />
        </svg>
        <div className="login-card">
          {/* Mobile-only logo */}
          <div className="login-mobile-brand">
            {logo ? (
              <img
                src={logo}
                alt={companyName}
                style={{ height: 42, maxWidth: 110, objectFit: 'contain', display: 'block' }}
              />
            ) : (
              <div className="brand-mark">{companyName.slice(0, 2).toUpperCase()}</div>
            )}
            <div>
              <div style={{ fontWeight: 700, fontSize: 16 }}>{companyName}</div>
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{appName}</div>
            </div>
          </div>

          <div style={{ marginBottom: 24 }}>
            <h1 className="login-title">
              {mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'}
            </h1>
            <p className="login-sub">
              {mode === 'login'
                ? 'Nhập thông tin tài khoản để truy cập hệ thống.'
                : 'Tài khoản mới mặc định có vai trò Nhân viên.'}
            </p>
          </div>

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
            {error && <div className="error-box">{error}</div>}

            {mode === 'register' && (
              <div className="field">
                <label htmlFor="reg-fullname">
                  Họ và tên<span className="req">*</span>
                </label>
                <div className="login-input-wrap">
                  <User size={16} className="login-input-icon" />
                  <input
                    id="reg-fullname"
                    className="input login-input"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Nhập họ và tên"
                    required
                  />
                </div>
              </div>
            )}

            <div className="field">
              <label htmlFor="login-username">
                Tên đăng nhập<span className="req">*</span>
              </label>
              <div className="login-input-wrap">
                <User size={16} className="login-input-icon" />
                <input
                  id="login-username"
                  className="input login-input"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Nhập tên đăng nhập"
                  required
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="login-password">
                Mật khẩu<span className="req">*</span>
              </label>
              <div className="login-input-wrap">
                <Lock size={16} className="login-input-icon" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  className="input login-input"
                  style={{ paddingRight: 40 }}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Nhập mật khẩu"
                  required
                />
                <button
                  type="button"
                  className="login-eye-btn"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            {mode === 'register' && (
              <div className="field">
                <label htmlFor="reg-confirm">
                  Nhập lại mật khẩu<span className="req">*</span>
                </label>
                <div className="login-input-wrap">
                  <Lock size={16} className="login-input-icon" />
                  <input
                    id="reg-confirm"
                    type={showPassword ? 'text' : 'password'}
                    className="input login-input"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Nhập lại mật khẩu"
                    required
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              className="btn btn-primary login-submit-btn"
              disabled={loading}
              style={{ width: '100%', padding: '11px 16px', fontSize: 14.5, fontWeight: 600, marginTop: 4 }}
            >
              {loading
                ? mode === 'register'
                  ? 'Đang tạo tài khoản...'
                  : 'Đang đăng nhập...'
                : mode === 'register'
                ? 'Tạo tài khoản'
                : 'Đăng nhập'}
            </button>
          </form>

          <p style={{ margin: '18px 0 0', textAlign: 'center', fontSize: 13.5, color: 'var(--text-muted)' }}>
            {mode === 'login' ? (
              <>
                Chưa có tài khoản?{' '}
                <button
                  type="button"
                  className="link-btn"
                  style={{ fontSize: 13.5 }}
                  onClick={() => switchMode('register')}
                >
                  Đăng ký
                </button>
              </>
            ) : (
              <>
                Đã có tài khoản?{' '}
                <button
                  type="button"
                  className="link-btn"
                  style={{ fontSize: 13.5 }}
                  onClick={() => switchMode('login')}
                >
                  Đăng nhập
                </button>
              </>
            )}
          </p>
        </div>
      </main>
    </div>
  );
}
