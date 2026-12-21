import { useEffect, useState } from 'react';
import { CheckCircle2, Database, Loader2, XCircle } from 'lucide-react';
import Modal from './Modal.jsx';
import { api } from '../api.js';

export default function SetupModal({ onClose, onInitialized, initialStatus }) {
  const [form, setForm] = useState({
    host: initialStatus?.config?.host || '127.0.0.1',
    port: initialStatus?.config?.port || 3306,
    user: initialStatus?.config?.user || 'root',
    password: '',
    database: initialStatus?.config?.database || 'qa_schedule',
    seedSampleData: true,
  });

  const [testing, setTesting] = useState(false);
  const [initializing, setInitializing] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [initResult, setInitResult] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (initialStatus?.config) {
      setForm((prev) => ({
        ...prev,
        host: initialStatus.config.host || prev.host,
        port: initialStatus.config.port || prev.port,
        user: initialStatus.config.user || prev.user,
        database: initialStatus.config.database || prev.database,
      }));
    }
  }, [initialStatus]);

  async function handleTest() {
    setError('');
    setInitResult(null);
    setTesting(true);
    try {
      const res = await api.testMysql({
        host: form.host,
        port: Number(form.port),
        user: form.user,
        password: form.password,
        database: form.database,
      });
      setTestResult(res);
    } catch (err) {
      setTestResult(null);
      setError(err.message);
    } finally {
      setTesting(false);
    }
  }

  async function handleInit(e) {
    e.preventDefault();
    setError('');
    setInitializing(true);
    try {
      const res = await api.initMysql({
        host: form.host,
        port: Number(form.port),
        user: form.user,
        password: form.password,
        database: form.database,
        seedSampleData: form.seedSampleData,
      });
      setInitResult(res);
      setTestResult({
        ok: true,
        database: res.database,
        databaseExists: true,
        existingTables: res.existingTables,
        missingTables: res.missingTables,
      });
      onInitialized?.(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setInitializing(false);
    }
  }

  return (
    <Modal
      title="Cấu hình kết nối MySQL lần đầu"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Đóng
          </button>
          <button type="button" className="btn" onClick={handleTest} disabled={testing || initializing}>
            {testing ? <Loader2 size={14} className="spin" /> : <Database size={14} />}
            Kiểm tra kết nối
          </button>
          <button type="submit" form="mysql-setup-form" className="btn btn-primary" disabled={initializing || testing}>
            {initializing && <Loader2 size={14} className="spin" />}
            Kết nối &amp; Khởi tạo bảng
          </button>
        </>
      }
    >
      <form id="mysql-setup-form" onSubmit={handleInit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
          Nhập thông tin MySQL. Hệ thống sẽ tự tạo database và các bảng{' '}
          <code>departments</code>, <code>job_titles</code>, <code>employees</code>, <code>users</code> nếu chưa tồn tại, đồng thời lưu cấu hình vào <code>server/.env</code>.
        </p>

        {error && (
          <div className="error-box" style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
            <XCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{error}</span>
          </div>
        )}

        {initResult && (
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--success-soft)',
              color: 'var(--success)',
              border: '1px solid #99f6e4',
              fontSize: 13,
              display: 'flex',
              gap: 8,
              alignItems: 'flex-start',
            }}
          >
            <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <strong>Đã kết nối và khởi tạo thành công database `{initResult.database}`.</strong>
              {initResult.seeded && (
                <div style={{ marginTop: 3 }}>
                  Bạn có thể đóng cửa sổ này và đăng nhập bằng <code>admin</code> / <code>Admin@123</code>.
                </div>
              )}
            </div>
          </div>
        )}

        <div className="form-grid-2">
          <div className="field">
            <label>Host<span className="req">*</span></label>
            <input
              className="input"
              value={form.host}
              onChange={(e) => setForm({ ...form, host: e.target.value })}
              placeholder="Nhập địa chỉ máy chủ"
              required
            />
          </div>
          <div className="field">
            <label>Port<span className="req">*</span></label>
            <input
              type="number"
              className="input"
              value={form.port}
              onChange={(e) => setForm({ ...form, port: e.target.value })}
              placeholder="Nhập cổng kết nối"
              required
            />
          </div>
        </div>

        <div className="form-grid-2">
          <div className="field">
            <label>User<span className="req">*</span></label>
            <input
              className="input"
              value={form.user}
              onChange={(e) => setForm({ ...form, user: e.target.value })}
              placeholder="Nhập tài khoản cơ sở dữ liệu"
              required
            />
          </div>
          <div className="field">
            <label>Password</label>
            <input
              type="password"
              className="input"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder="Để trống nếu không có mật khẩu"
            />
          </div>
        </div>

        <div className="field">
          <label>Tên Database<span className="req">*</span></label>
          <input
            className="input"
            value={form.database}
            onChange={(e) => setForm({ ...form, database: e.target.value })}
            placeholder="Nhập tên database"
            required
          />
        </div>

        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={form.seedSampleData}
            onChange={(e) => setForm({ ...form, seedSampleData: e.target.checked })}
          />
          Nạp dữ liệu mẫu ban đầu (7 chuyên khoa, chức danh, nhân viên &amp; tài khoản <code>admin / Admin@123</code>)
        </label>

        {testResult && !initResult && (
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--surface-subtle)',
              border: '1px solid var(--border)',
              fontSize: 12.5,
            }}
          >
            <div style={{ fontWeight: 600, color: 'var(--success)', marginBottom: 4 }}>
              ✓ Kết nối MySQL thành công{testResult.version ? ` (v${testResult.version})` : ''}
            </div>
            <div>
              Database <code>{testResult.database}</code>:{' '}
              {testResult.databaseExists ? 'Đã tồn tại' : 'Chưa tồn tại (sẽ được tạo mới)'}
            </div>
            <div style={{ marginTop: 4, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {testResult.existingTables?.map((t) => (
                <span key={t} className="badge badge-active">
                  {t} ✓
                </span>
              ))}
              {testResult.missingTables?.map((t) => (
                <span key={t} className="badge badge-inactive">
                  {t} (sẽ tạo)
                </span>
              ))}
            </div>
          </div>
        )}
      </form>
    </Modal>
  );
}
