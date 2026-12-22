import { useCallback, useEffect, useState } from 'react';
import {
  CalendarRange,
  CheckCircle2,
  Database,
  Globe,
  Info,
  Loader2,
  Palette,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { api } from '../api.js';
import {
  DEFAULT_PRIMARY_COLOR,
  DEFAULT_SECONDARY_COLOR,
  applyDocumentTitle,
  applySeoMeta,
  applyThemeColors,
  isValidHexColor,
  suggestSecondaryColors,
} from '../utils/branding.js';

const THEME_PRESETS = [
  { name: 'Xanh cổ vịt (Mặc định)', primary: '#0c4453', secondary: '#dfeef1' },
  { name: 'Xanh dương y tế', primary: '#1d4ed8', secondary: '#e0ebff' },
  { name: 'Xanh ngọc lục bảo', primary: '#047857', secondary: '#dcfce7' },
  { name: 'Tím chàm hiện đại', primary: '#4338ca', secondary: '#e6e8fc' },
  { name: 'Đỏ đô bệnh viện', primary: '#9f1239', secondary: '#fde8ee' },
];

const NAME_FORMAT_OPTIONS = [
  {
    value: 'title_last_name',
    title: 'Mã chức danh + Tên',
    desc: 'Rút gọn theo chức danh và tên cuối để hiển thị gọn trên ô lịch.',
    preview: 'BS Công',
  },
  {
    value: 'full_name',
    title: 'Họ và tên đầy đủ',
    desc: 'Hiển thị nguyên họ tên nhân viên trên bảng lịch.',
    preview: 'Nguyễn Thành Công',
  },
  {
    value: 'last_name',
    title: 'Chỉ tên gọi',
    desc: 'Hiển thị ngắn nhất khi bảng lịch có nhiều cột ngày.',
    preview: 'Công',
  },
];

// eslint-disable-next-line no-undef
const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0';

export default function SettingsPage({ settings, onSaved, notify }) {
  const [tab, setTab] = useState('info'); // 'info' | 'params' | 'database'
  const [appName, setAppName] = useState(settings?.app_name || 'Hệ thống Xếp lịch');
  const [developerName, setDeveloperName] = useState(settings?.developer_name || '');
  const [format, setFormat] = useState(settings?.schedule_name_format || 'title_last_name');
  const [primaryColor, setPrimaryColor] = useState(settings?.theme_primary_color || DEFAULT_PRIMARY_COLOR);
  const [secondaryColor, setSecondaryColor] = useState(settings?.theme_secondary_color || DEFAULT_SECONDARY_COLOR);
  const [bgColor, setBgColor] = useState(settings?.theme_bg_color || '');
  const [seoTitle, setSeoTitle] = useState(settings?.seo_title || 'Thuận Mỹ — Quản lý Danh mục & Xếp lịch Bệnh viện');
  const [seoDescription, setSeoDescription] = useState(settings?.seo_description || '');
  const [seoKeywords, setSeoKeywords] = useState(settings?.seo_keywords || '');
  const [seoOgImage, setSeoOgImage] = useState(settings?.seo_og_image || '');
  const [saving, setSaving] = useState(false);

  // Database connection state
  const [dbStatus, setDbStatus] = useState(null);
  const [dbForm, setDbForm] = useState({
    host: '127.0.0.1',
    port: 3306,
    user: 'root',
    password: '',
    database: 'qa_schedule',
    seedSampleData: true,
  });
  const [testingDb, setTestingDb] = useState(false);
  const [initingDb, setInitingDb] = useState(false);
  const [dbTestResult, setDbTestResult] = useState(null);
  const [dbError, setDbError] = useState('');

  useEffect(() => {
    setAppName(settings?.app_name || 'Hệ thống Xếp lịch');
    setDeveloperName(settings?.developer_name || '');
    setFormat(settings?.schedule_name_format || 'title_last_name');
    setPrimaryColor(settings?.theme_primary_color || DEFAULT_PRIMARY_COLOR);
    setSecondaryColor(settings?.theme_secondary_color || DEFAULT_SECONDARY_COLOR);
    setBgColor(settings?.theme_bg_color || '');
    setSeoTitle(settings?.seo_title || 'Thuận Mỹ — Quản lý Danh mục & Xếp lịch Bệnh viện');
    setSeoDescription(settings?.seo_description || '');
    setSeoKeywords(settings?.seo_keywords || '');
    setSeoOgImage(settings?.seo_og_image || '');
  }, [settings]);

  const secondarySuggestions = suggestSecondaryColors(primaryColor);
  const previewPrimary = isValidHexColor(primaryColor) ? primaryColor : DEFAULT_PRIMARY_COLOR;
  const previewSecondary = isValidHexColor(secondaryColor) ? secondaryColor : DEFAULT_SECONDARY_COLOR;

  const fetchDbStatus = useCallback(async () => {
    try {
      const status = await api.setupStatus();
      setDbStatus(status);
      if (status?.config) {
        setDbForm((prev) => ({
          ...prev,
          host: status.config.host || prev.host,
          port: status.config.port || prev.port,
          user: status.config.user || prev.user,
          database: status.config.database || prev.database,
        }));
      }
    } catch {
      setDbStatus({ connected: false, initialized: false });
    }
  }, []);

  useEffect(() => {
    fetchDbStatus();
  }, [fetchDbStatus]);

  async function handleSave() {
    setSaving(true);
    try {
      const nextPrimary = isValidHexColor(primaryColor) ? primaryColor.toLowerCase() : DEFAULT_PRIMARY_COLOR;
      const nextSecondary = isValidHexColor(secondaryColor) ? secondaryColor.toLowerCase() : DEFAULT_SECONDARY_COLOR;
      const nextBg = isValidHexColor(bgColor) ? bgColor.toLowerCase() : '';
      const updated = await api.updateSettings({
        app_name: appName.trim() || 'Hệ thống Xếp lịch',
        developer_name: developerName.trim(),
        schedule_name_format: format,
        theme_primary_color: nextPrimary,
        theme_secondary_color: nextSecondary,
        theme_bg_color: nextBg,
        seo_title: seoTitle.trim(),
        seo_description: seoDescription.trim(),
        seo_keywords: seoKeywords.trim(),
        seo_og_image: seoOgImage.trim(),
      });
      applyThemeColors(nextPrimary, nextSecondary, nextBg);
      applyDocumentTitle(updated.company_name, updated.app_name, updated.seo_title);
      applySeoMeta(updated);
      onSaved(updated);
      notify('Đã lưu cấu hình & áp dụng màu chủ đạo hệ thống.');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleTestDb() {
    setDbError('');
    setDbTestResult(null);
    setTestingDb(true);
    try {
      const res = await api.testMysql({
        host: dbForm.host,
        port: Number(dbForm.port),
        user: dbForm.user,
        password: dbForm.password,
        database: dbForm.database,
      });
      setDbTestResult(res);
      notify('Kết nối cơ sở dữ liệu thành công.');
    } catch (err) {
      setDbError(err.message);
    } finally {
      setTestingDb(false);
    }
  }

  async function handleInitDb() {
    setDbError('');
    setInitingDb(true);
    try {
      const res = await api.initMysql({
        host: dbForm.host,
        port: Number(dbForm.port),
        user: dbForm.user,
        password: dbForm.password,
        database: dbForm.database,
        seedSampleData: dbForm.seedSampleData,
      });
      setDbTestResult({
        ok: true,
        database: res.database,
        databaseExists: true,
        existingTables: res.existingTables,
        missingTables: res.missingTables,
      });
      await fetchDbStatus();
      notify(`Đã kết nối & khởi tạo database "${res.database}".`);
    } catch (err) {
      setDbError(err.message);
    } finally {
      setInitingDb(false);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Cấu hình hệ thống</h1>
          <p className="page-desc">
            Thông tin phần mềm, phiên bản tự động, tham số hiển thị và kết nối cơ sở dữ liệu.
          </p>
        </div>
        {tab !== 'database' && (
          <button type="button" className="btn btn-primary" disabled={saving} onClick={handleSave}>
            <Save size={15} />
            {saving ? 'Đang lưu...' : 'Lưu cấu hình'}
          </button>
        )}
      </div>

      <div className="tab-bar">
        <button
          type="button"
          className={`tab-btn ${tab === 'info' ? 'active' : ''}`}
          onClick={() => setTab('info')}
        >
          <Info size={15} />
          Thông tin phần mềm
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'params' ? 'active' : ''}`}
          onClick={() => setTab('params')}
        >
          <SlidersHorizontal size={15} />
          Tham số hệ thống
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'seo' ? 'active' : ''}`}
          onClick={() => setTab('seo')}
        >
          <Globe size={15} />
          SEO &amp; Chia sẻ
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'database' ? 'active' : ''}`}
          onClick={() => setTab('database')}
        >
          <Database size={15} />
          Database
        </button>
      </div>

      {tab === 'info' && (
        <div className="panel">
          <div className="panel-header">
            <h2 className="panel-title">Thông tin phần mềm</h2>
            <span className="code-pill">Phiên bản v{APP_VERSION}</span>
          </div>
          <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="form-grid-2">
              <div className="field">
                <label>
                  Tên phần mềm<span className="req">*</span>
                </label>
                <input
                  className="input"
                  value={appName}
                  onChange={(e) => setAppName(e.target.value)}
                  placeholder="Nhập tên phần mềm"
                  required
                />
              </div>
              <div className="field">
                <label>Người phát triển</label>
                <input
                  className="input"
                  value={developerName}
                  onChange={(e) => setDeveloperName(e.target.value)}
                  placeholder="Nhập tên người hoặc đơn vị phát triển"
                />
              </div>
            </div>
            <div className="scope-preview">
              Phiên bản hiện tại: <strong>v{APP_VERSION}</strong> (tự động tăng mỗi lần chạy <code>npm run build</code>).
            </div>
          </div>
        </div>
      )}

      {tab === 'params' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="panel">
            <div className="panel-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Palette size={17} color="var(--primary)" />
                <h2 className="panel-title">Màu chủ đạo hệ thống</h2>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setPrimaryColor(DEFAULT_PRIMARY_COLOR);
                  setSecondaryColor(DEFAULT_SECONDARY_COLOR);
                  setBgColor('');
                }}
              >
                <RotateCcw size={13} />
                Mặc định
              </button>
            </div>
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
                Chọn <strong>Màu chính</strong> (chữ nhấn, icon, nút chính) và <strong>Màu phụ</strong> (nền mục đang chọn, nhãn nhẹ). Sau khi bấm <strong>Lưu cấu hình</strong>, màu sẽ được áp dụng đồng bộ trên toàn hệ thống.
              </p>

              {/* Presets */}
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 8 }}>
                  Bảng màu gợi ý sẵn
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {THEME_PRESETS.map((preset) => {
                    const isSelected =
                      previewPrimary.toLowerCase() === preset.primary.toLowerCase() &&
                      previewSecondary.toLowerCase() === preset.secondary.toLowerCase();
                    return (
                      <button
                        key={preset.name}
                        type="button"
                        onClick={() => {
                          setPrimaryColor(preset.primary);
                          setSecondaryColor(preset.secondary);
                        }}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 8,
                          padding: '7px 11px',
                          borderRadius: 8,
                          border: isSelected ? `2px solid ${preset.primary}` : '1px solid var(--border)',
                          background: isSelected ? preset.secondary : '#fff',
                          cursor: 'pointer',
                          fontSize: 12.5,
                          fontWeight: 600,
                          color: 'var(--text)',
                        }}
                      >
                        <span style={{ display: 'inline-flex', borderRadius: 99, overflow: 'hidden', border: '1px solid rgba(0,0,0,0.12)' }}>
                          <span style={{ width: 14, height: 14, background: preset.primary }} />
                          <span style={{ width: 14, height: 14, background: preset.secondary }} />
                        </span>
                        {preset.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Pickers */}
              <div className="form-grid-2">
                <div className="field">
                  <label>Màu chính (Primary — chữ, icon, nút chính)</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input
                      type="color"
                      aria-label="Chọn màu chính"
                      value={previewPrimary}
                      onChange={(e) => {
                        const next = e.target.value;
                        setPrimaryColor(next);
                      }}
                      style={{
                        width: 44,
                        height: 36,
                        padding: 2,
                        border: '1px solid var(--border)',
                        borderRadius: 6,
                        background: '#fff',
                        cursor: 'pointer',
                      }}
                    />
                    <input
                      className="input"
                      value={primaryColor}
                      onChange={(e) => setPrimaryColor(e.target.value)}
                      placeholder="#0c4453"
                      style={{ fontFamily: 'monospace' }}
                    />
                  </div>
                </div>

                <div className="field">
                  <label>Màu phụ (Secondary — nền nhẹ, menu đang chọn)</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input
                      type="color"
                      aria-label="Chọn màu phụ"
                      value={previewSecondary}
                      onChange={(e) => setSecondaryColor(e.target.value)}
                      style={{
                        width: 44,
                        height: 36,
                        padding: 2,
                        border: '1px solid var(--border)',
                        borderRadius: 6,
                        background: '#fff',
                        cursor: 'pointer',
                      }}
                    />
                    <input
                      className="input"
                      value={secondaryColor}
                      onChange={(e) => setSecondaryColor(e.target.value)}
                      placeholder="#dfeef1"
                      style={{ fontFamily: 'monospace' }}
                    />
                  </div>
                </div>
              </div>

              {/* Optional custom page background */}
              <div className="field">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                  <label style={{ margin: 0 }}>
                    Màu nền trang riêng <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>(tùy chọn — để trống để tự pha theo màu chính)</span>
                  </label>
                  {bgColor && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setBgColor('')}
                    >
                      Tự động theo màu chính
                    </button>
                  )}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <input
                    type="color"
                    aria-label="Chọn màu nền trang"
                    value={isValidHexColor(bgColor) ? bgColor : '#f4f6f8'}
                    onChange={(e) => setBgColor(e.target.value)}
                    style={{
                      width: 44,
                      height: 36,
                      padding: 2,
                      border: '1px solid var(--border)',
                      borderRadius: 6,
                      background: '#fff',
                      cursor: 'pointer',
                    }}
                  />
                  <input
                    className="input"
                    value={bgColor}
                    onChange={(e) => setBgColor(e.target.value)}
                    placeholder="Tự động theo màu chính"
                    style={{ fontFamily: 'monospace', maxWidth: 220 }}
                  />
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {[
                      { label: 'Trắng sáng', hex: '#ffffff' },
                      { label: 'Xám rất nhạt', hex: '#f4f5f7' },
                      { label: 'Kem ấm', hex: '#f8f5f0' },
                      { label: 'Hồng phấn', hex: '#f7f0f2' },
                    ].map((sw) => (
                      <button
                        key={sw.hex}
                        type="button"
                        onClick={() => setBgColor(sw.hex)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '6px 10px',
                          borderRadius: 6,
                          border: bgColor.toLowerCase() === sw.hex ? `2px solid ${previewPrimary}` : '1px solid var(--border)',
                          background: '#fff',
                          fontSize: 12,
                          cursor: 'pointer',
                          color: 'var(--text)',
                        }}
                      >
                        <span style={{ width: 13, height: 13, borderRadius: 3, background: sw.hex, border: '1px solid rgba(0,0,0,0.18)' }} />
                        {sw.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Auto suggestions from primary */}
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 5 }}>
                    <Sparkles size={13} color={previewPrimary} />
                    Gợi ý màu phụ tự động từ màu chính <code>{previewPrimary}</code>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setSecondaryColor(secondarySuggestions[1].hex)}
                  >
                    Áp dụng gợi ý chuẩn
                  </button>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
                  {secondarySuggestions.map((sg) => {
                    const active = previewSecondary.toLowerCase() === sg.hex.toLowerCase();
                    return (
                      <button
                        key={sg.label}
                        type="button"
                        onClick={() => setSecondaryColor(sg.hex)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 9,
                          padding: '8px 10px',
                          borderRadius: 8,
                          border: active ? `2px solid ${previewPrimary}` : '1px solid var(--border)',
                          background: sg.hex,
                          cursor: 'pointer',
                          textAlign: 'left',
                        }}
                      >
                        <span
                          style={{
                            width: 18,
                            height: 18,
                            borderRadius: 5,
                            background: previewPrimary,
                            flexShrink: 0,
                          }}
                        />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 12, fontWeight: 700, color: previewPrimary }}>{sg.label}</div>
                          <div style={{ fontSize: 11, fontFamily: 'monospace', color: previewPrimary, opacity: 0.85 }}>
                            {sg.hex}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Live Preview */}
              <div
                style={{
                  border: '1px solid var(--border)',
                  borderRadius: 10,
                  padding: '12px 14px',
                  background: '#f8fafc',
                  display: 'flex',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 14,
                }}
              >
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>Xem trước:</span>
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '8px 16px',
                    borderRadius: 10,
                    background: previewSecondary,
                    color: previewPrimary,
                    fontWeight: 700,
                    fontSize: 14,
                  }}
                >
                  <CalendarRange size={16} />
                  Lịch làm việc
                </div>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '7px 14px',
                    borderRadius: 8,
                    background: previewPrimary,
                    color: '#ffffff',
                    fontWeight: 600,
                    fontSize: 13,
                  }}
                >
                  <Save size={14} />
                  Nút chính
                </span>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    padding: '4px 10px',
                    borderRadius: 99,
                    background: previewSecondary,
                    color: previewPrimary,
                    fontWeight: 600,
                    fontSize: 12,
                  }}
                >
                  Nhãn nổi bật
                </span>
              </div>
            </div>
          </div>

          <div className="panel">
            <div className="panel-header">
              <h2 className="panel-title">Tên hiển thị gọn trên lịch</h2>
            </div>
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
                Tham số này áp dụng tự động cho cột <strong>Tên trên lịch</strong> ở danh sách Nhân viên và trên lưới xếp lịch trực.
              </p>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
                {NAME_FORMAT_OPTIONS.map((opt) => {
                  const active = format === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setFormat(opt.value)}
                      style={{
                        textAlign: 'left',
                        padding: '14px 16px',
                        borderRadius: 'var(--radius)',
                        border: active ? '2px solid var(--primary)' : '1px solid var(--border)',
                        background: active ? 'var(--primary-soft)' : 'var(--surface)',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                      }}
                    >
                      <div style={{ fontWeight: 700, fontSize: 14, color: active ? 'var(--primary)' : 'var(--text)' }}>
                        {opt.title}
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{opt.desc}</div>
                      <div style={{ marginTop: 4, fontSize: 12, color: 'var(--text-muted)' }}>
                        Minh họa: <span className="code-pill">{opt.preview}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'seo' && (
        <div className="panel">
          <div className="panel-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Globe size={17} color="var(--primary)" />
              <h2 className="panel-title">Thông tin SEO &amp; Xem trước khi chia sẻ link</h2>
            </div>
          </div>
          <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
              Nội dung này hiển thị trên tiêu đề tab trình duyệt, kết quả tìm kiếm Google và khi gửi link qua <strong>Zalo, Messenger, Telegram, Facebook</strong> (backend tự chèn trực tiếp vào HTML).
            </p>

            <div className="field">
              <label>
                Tiêu đề SEO (Title / og:title)
              </label>
              <input
                className="input"
                value={seoTitle}
                onChange={(e) => setSeoTitle(e.target.value)}
                placeholder="VD: Thuận Mỹ — Quản lý Danh mục & Xếp lịch Bệnh viện"
              />
              <span className="field-hint">
                Khuyến nghị 50–65 ký tự. Hiện tại: <strong>{seoTitle.trim().length}</strong> ký tự.
              </span>
            </div>

            <div className="field">
              <label>Mô tả ngắn (Meta description / og:description)</label>
              <textarea
                className="input"
                rows={3}
                value={seoDescription}
                onChange={(e) => setSeoDescription(e.target.value)}
                placeholder="Mô tả ngắn gọn chức năng hệ thống hiển thị dưới tiêu đề link..."
                style={{ resize: 'vertical', lineHeight: 1.5 }}
              />
              <span className="field-hint">
                Khuyến nghị 120–160 ký tự. Hiện tại: <strong>{seoDescription.trim().length}</strong> ký tự.
              </span>
            </div>

            <div className="form-grid-2">
              <div className="field">
                <label>Từ khóa SEO (phân cách bằng dấu phẩy)</label>
                <input
                  className="input"
                  value={seoKeywords}
                  onChange={(e) => setSeoKeywords(e.target.value)}
                  placeholder="xếp lịch, lịch trực, bệnh viện..."
                />
              </div>
              <div className="field">
                <label>Link ảnh đại diện chia sẻ (og:image — tùy chọn)</label>
                <input
                  className="input"
                  value={seoOgImage}
                  onChange={(e) => setSeoOgImage(e.target.value)}
                  placeholder="Để trống để tự động dùng Logo hệ thống"
                />
                <span className="field-hint">
                  {seoOgImage.trim()
                    ? 'Đang dùng ảnh tùy chỉnh bên trên.'
                    : settings?.company_logo
                    ? 'Đang tự động dùng Logo hệ thống (/api/settings/og-image) làm ảnh đại diện SEO.'
                    : 'Chưa có Logo hệ thống — hãy tải logo ở mục Cài đặt hệ thống hoặc dán link ảnh.'}
                </span>
              </div>
            </div>

            {/* Live link preview card */}
            <div style={{ marginTop: 4 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 8 }}>
                Xem trước thẻ chia sẻ link
              </div>
              <div
                style={{
                  maxWidth: 460,
                  border: '1px solid var(--border)',
                  borderRadius: 10,
                  overflow: 'hidden',
                  background: '#f3f4f6',
                }}
              >
                {(seoOgImage.trim() || settings?.company_logo) && (
                  <img
                    src={seoOgImage.trim() || settings.company_logo}
                    alt="OG Preview"
                    style={{
                      width: '100%',
                      maxHeight: 200,
                      objectFit: seoOgImage.trim() ? 'cover' : 'contain',
                      background: '#ffffff',
                      padding: seoOgImage.trim() ? 0 : 12,
                      display: 'block',
                    }}
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                )}
                <div style={{ padding: '12px 14px' }}>
                  <div style={{ fontWeight: 700, fontSize: 14.5, color: '#111827', lineHeight: 1.35 }}>
                    {seoTitle.trim() || `${settings?.company_name || 'Thuận Mỹ'} — ${appName}`}
                  </div>
                  {seoDescription.trim() && (
                    <div
                      style={{
                        fontSize: 12.5,
                        color: '#4b5563',
                        marginTop: 4,
                        lineHeight: 1.4,
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                      }}
                    >
                      {seoDescription.trim()}
                    </div>
                  )}
                  <div style={{ fontSize: 12, color: '#2563eb', marginTop: 5 }}>
                    {typeof window !== 'undefined' ? window.location.host : 'minlab.site'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'database' && (
        <div className="panel">
          <div className="panel-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <h2 className="panel-title">Kết nối cơ sở dữ liệu (MySQL / MariaDB)</h2>
              {dbStatus && (
                <span className={`badge ${dbStatus.connected ? 'badge-active' : 'badge-inactive'}`}>
                  {dbStatus.connected
                    ? `Đang kết nối${dbStatus.version ? ` (v${dbStatus.version})` : ''}`
                    : 'Chưa kết nối'}
                </span>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                className="btn btn-sm"
                disabled={testingDb || initingDb}
                onClick={handleTestDb}
              >
                {testingDb ? <Loader2 size={14} className="spin" /> : <Database size={14} />}
                Kiểm tra kết nối
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={initingDb || testingDb}
                onClick={handleInitDb}
              >
                {initingDb && <Loader2 size={14} className="spin" />}
                Kết nối &amp; Tạo bảng
              </button>
            </div>
          </div>

          <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {dbError && (
              <div className="error-box" style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                <XCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>{dbError}</span>
              </div>
            )}

            <div className="db-grid">
              <div className="field">
                <label>
                  Host<span className="req">*</span>
                </label>
                <input
                  className="input"
                  value={dbForm.host}
                  onChange={(e) => setDbForm({ ...dbForm, host: e.target.value })}
                  placeholder="Nhập địa chỉ máy chủ"
                  required
                />
              </div>
              <div className="field">
                <label>
                  Port<span className="req">*</span>
                </label>
                <input
                  type="number"
                  className="input"
                  value={dbForm.port}
                  onChange={(e) => setDbForm({ ...dbForm, port: e.target.value })}
                  placeholder="Nhập cổng"
                  required
                />
              </div>
              <div className="field">
                <label>
                  User<span className="req">*</span>
                </label>
                <input
                  className="input"
                  value={dbForm.user}
                  onChange={(e) => setDbForm({ ...dbForm, user: e.target.value })}
                  placeholder="Nhập tài khoản DB"
                  required
                />
              </div>
              <div className="field">
                <label>Password</label>
                <input
                  type="password"
                  className="input"
                  value={dbForm.password}
                  onChange={(e) => setDbForm({ ...dbForm, password: e.target.value })}
                  placeholder="Để trống nếu không có"
                />
              </div>
              <div className="field">
                <label>
                  Database<span className="req">*</span>
                </label>
                <input
                  className="input"
                  value={dbForm.database}
                  onChange={(e) => setDbForm({ ...dbForm, database: e.target.value })}
                  placeholder="Nhập tên database"
                  required
                />
              </div>
            </div>

            <div className="switch-row">
              <span>Nạp kèm dữ liệu mẫu nếu bảng còn trống</span>
              <label className="switch switch-sm" aria-label="Nạp kèm dữ liệu mẫu nếu bảng còn trống">
                <input
                  type="checkbox"
                  checked={dbForm.seedSampleData}
                  onChange={(e) => setDbForm({ ...dbForm, seedSampleData: e.target.checked })}
                />
                <span className="switch-track" />
              </label>
            </div>

            {dbTestResult && (
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--success-soft)',
                  border: '1px solid #99f6e4',
                  fontSize: 12.5,
                  color: 'var(--success)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, marginBottom: 5 }}>
                  <CheckCircle2 size={15} />
                  Kết nối thành công tới database <code>{dbTestResult.database}</code>
                  {dbTestResult.version ? ` (v${dbTestResult.version})` : ''}
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {dbTestResult.existingTables?.map((t) => (
                    <span key={t} className="badge badge-active">
                      {t} ✓
                    </span>
                  ))}
                  {dbTestResult.missingTables?.map((t) => (
                    <span key={t} className="badge badge-inactive">
                      {t} (sẽ tạo)
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
