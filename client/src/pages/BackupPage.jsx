import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Download,
  HardDriveDownload,
  RotateCcw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { api } from '../api.js';

function formatBytes(bytes) {
  const b = Number(bytes) || 0;
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDateTimeVN(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export default function BackupPage({ onRestored, notify, askConfirm }) {
  const fileRef = useRef(null);
  const [config, setConfig] = useState({
    auto_enabled: false,
    frequency: 'daily',
    time: '02:00',
  });
  const [backups, setBackups] = useState([]);
  const [maxBackups, setMaxBackups] = useState(3);
  const [loading, setLoading] = useState(true);
  const [savingCfg, setSavingCfg] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [restoring, setRestoring] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getBackups();
      setConfig(data.config || { auto_enabled: false, frequency: 'daily', time: '02:00' });
      setBackups(data.backups || []);
      setMaxBackups(data.maxBackups || 3);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleSaveConfig() {
    setSavingCfg(true);
    try {
      await api.saveBackupConfig(config);
      notify('Đã lưu cấu hình sao lưu tự động.');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSavingCfg(false);
    }
  }

  async function handleCreateBackup() {
    setBackingUp(true);
    try {
      const res = await api.createBackup();
      setBackups(res.backups || []);
      notify(`Đã tạo bản sao lưu ${res.backup.filename} (tự giữ tối đa ${maxBackups} bản gần nhất).`);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBackingUp(false);
    }
  }

  async function handleDownload(filename) {
    try {
      await api.downloadBackup(filename);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function handleRestore(filename) {
    const ok = await askConfirm(
      `Khôi phục toàn bộ dữ liệu hệ thống từ bản sao lưu "${filename}"?\nDữ liệu hiện tại sẽ được thay thế bằng bản sao lưu này.`,
      { title: 'Xác nhận khôi phục dữ liệu', confirmLabel: 'Khôi phục', danger: true }
    );
    if (!ok) return;
    setRestoring(true);
    try {
      const res = await api.restoreBackup(filename);
      notify(res.message || 'Đã khôi phục dữ liệu thành công.');
      await onRestored?.();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setRestoring(false);
    }
  }

  async function handleRestoreUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const snapshot = JSON.parse(text);
      const ok = await askConfirm(
        `Khôi phục toàn bộ dữ liệu hệ thống từ file "${file.name}"?\nDữ liệu hiện tại sẽ được thay thế bằng file này.`,
        { title: 'Xác nhận khôi phục từ file', confirmLabel: 'Khôi phục', danger: true }
      );
      if (!ok) return;
      setRestoring(true);
      const res = await api.restoreBackupUpload(snapshot);
      notify(res.message || 'Đã khôi phục dữ liệu thành công.');
      await onRestored?.();
    } catch (err) {
      notify(err.message || 'File sao lưu không hợp lệ.', 'error');
    } finally {
      setRestoring(false);
      e.target.value = '';
    }
  }

  async function handleDelete(filename) {
    const ok = await askConfirm(`Xóa bản sao lưu "${filename}"?`, {
      title: 'Xác nhận xóa',
      confirmLabel: 'Xóa',
    });
    if (!ok) return;
    try {
      const res = await api.deleteBackup(filename);
      setBackups(res.backups || []);
      notify('Đã xóa bản sao lưu.');
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Sao lưu &amp; Khôi phục</h1>
          <p className="page-desc">
            Thiết lập sao lưu tự động hoặc thủ công (hệ thống tự động giữ tối đa <strong>{maxBackups} bản gần nhất</strong>).
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <input
            ref={fileRef}
            type="file"
            accept=".json"
            onChange={handleRestoreUpload}
            style={{ display: 'none' }}
          />
          <button
            type="button"
            className="btn"
            disabled={restoring}
            onClick={() => fileRef.current?.click()}
          >
            <Upload size={15} />
            Khôi phục từ file
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={backingUp}
            onClick={handleCreateBackup}
          >
            <HardDriveDownload size={15} />
            {backingUp ? 'Đang sao lưu...' : 'Sao lưu ngay'}
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* Auto Backup Config */}
        <div className="panel">
          <div className="panel-header">
            <h2 className="panel-title">Cấu hình sao lưu tự động</h2>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={savingCfg}
              onClick={handleSaveConfig}
            >
              <Save size={14} />
              {savingCfg ? 'Đang lưu...' : 'Lưu cấu hình'}
            </button>
          </div>
          <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="switch-row">
              <span>Bật chế độ sao lưu tự động</span>
              <label className="switch" aria-label="Bật chế độ sao lưu tự động">
                <input
                  type="checkbox"
                  checked={Boolean(config.auto_enabled)}
                  onChange={(e) => setConfig({ ...config, auto_enabled: e.target.checked })}
                />
                <span className="switch-track" />
              </label>
            </div>
            <div className="form-grid-2">
              <div className="field">
                <label>Tần suất sao lưu</label>
                <select
                  className="select"
                  value={config.frequency}
                  disabled={!config.auto_enabled}
                  onChange={(e) => setConfig({ ...config, frequency: e.target.value })}
                >
                  <option value="daily">Hằng ngày</option>
                  <option value="weekly">Hằng tuần (Chủ nhật)</option>
                </select>
              </div>
              <div className="field">
                <label>Giờ thực hiện</label>
                <input
                  type="time"
                  className="input"
                  value={config.time}
                  disabled={!config.auto_enabled}
                  onChange={(e) => setConfig({ ...config, time: e.target.value })}
                />
              </div>
            </div>
            <div className="scope-preview">
              Khi vượt quá <strong>{maxBackups} bản sao lưu</strong>, hệ thống tự động xóa bản cũ nhất để tối ưu dung lượng lưu trữ.
            </div>
          </div>
        </div>

        {/* Stored Backups List */}
        <div className="panel">
          <div className="panel-header">
            <h2 className="panel-title">Danh sách bản sao lưu gần nhất ({backups.length}/{maxBackups})</h2>
          </div>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th style={{ width: 52, textAlign: 'center' }}>STT</th>
                  <th>Tên file sao lưu</th>
                  <th>Thời gian tạo</th>
                  <th>Loại</th>
                  <th>Dung lượng</th>
                  <th style={{ width: 170, textAlign: 'right' }}>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={6} className="empty-state">Đang tải danh sách bản sao lưu...</td>
                  </tr>
                ) : backups.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="empty-state">
                      Chưa có bản sao lưu nào. Bấm <strong>Sao lưu ngay</strong> để tạo bản đầu tiên.
                    </td>
                  </tr>
                ) : (
                  backups.map((b, idx) => (
                    <tr key={b.filename}>
                      <td style={{ textAlign: 'center', color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                        {idx + 1}
                      </td>
                      <td>
                        <code style={{ fontWeight: 600, color: 'var(--primary)' }}>{b.filename}</code>
                      </td>
                      <td style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                        {formatDateTimeVN(b.created_at)}
                      </td>
                      <td>
                        <span className={`badge ${b.type === 'auto' ? 'badge-role-admin' : 'badge-active'}`}>
                          {b.type === 'auto' ? 'Tự động' : 'Thủ công'}
                        </span>
                      </td>
                      <td style={{ color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                        {formatBytes(b.size)}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div className="row-actions" style={{ gap: 4 }}>
                          <button
                            type="button"
                            className="icon-btn"
                            title="Tải xuống"
                            onClick={() => handleDownload(b.filename)}
                          >
                            <Download size={15} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            title="Khôi phục hệ thống từ bản này"
                            disabled={restoring}
                            onClick={() => handleRestore(b.filename)}
                          >
                            <RotateCcw size={15} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn danger"
                            title="Xóa bản sao lưu"
                            onClick={() => handleDelete(b.filename)}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
