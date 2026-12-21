import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Database, Info, Loader2, Save, SlidersHorizontal, XCircle } from 'lucide-react';
import { api } from '../api.js';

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
  }, [settings]);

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
      const updated = await api.updateSettings({
        app_name: appName.trim() || 'Hệ thống Xếp lịch',
        developer_name: developerName.trim(),
        schedule_name_format: format,
      });
      onSaved(updated);
      notify('Đã lưu cấu hình hệ thống.');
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
