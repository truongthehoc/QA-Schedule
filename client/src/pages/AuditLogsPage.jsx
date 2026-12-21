import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
import Pagination from '../components/Pagination.jsx';
import { api } from '../api.js';

const ACTION_META = {
  LOGIN: { label: 'Đăng nhập', bg: '#e0f2fe', color: '#0369a1' },
  REGISTER: { label: 'Đăng ký', bg: '#ede9fe', color: '#6d28d9' },
  CREATE: { label: 'Thêm mới', bg: '#ecfdf5', color: '#0f766e' },
  UPDATE: { label: 'Cập nhật', bg: '#fffbeb', color: '#b45309' },
  DELETE: { label: 'Xóa', bg: '#fdf2f4', color: '#be123c' },
  IMPORT: { label: 'Import Excel', bg: '#e6f2f4', color: '#0f4c5c' },
  COPY: { label: 'Sao chép lịch', bg: '#e6f2f4', color: '#0f4c5c' },
  BACKUP: { label: 'Sao lưu', bg: '#ecfdf5', color: '#15803d' },
  RESTORE: { label: 'Khôi phục', bg: '#fde2e7', color: '#9f1239' },
};

const RESOURCE_LABELS = {
  auth: 'Tài khoản',
  departments: 'Khoa / Phòng',
  'job-titles': 'Chức danh',
  employees: 'Nhân viên',
  shifts: 'Ca làm việc',
  schedule: 'Lịch làm việc',
  users: 'Người dùng',
  permissions: 'Phân quyền',
  settings: 'Cấu hình / Cài đặt',
  backup: 'Sao lưu & Khôi phục',
  setup: 'Cấu hình MySQL',
};

function formatDateTimeVN(value) {
  if (!value) return '—';
  const normalized = String(value).replace(' ', 'T');
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return String(value);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export default function AuditLogsPage({ notify }) {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterAction, setFilterAction] = useState('');
  const [filterResource, setFilterResource] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.listAuditLogs({
        q: search,
        action: filterAction,
        resource: filterResource,
      });
      setLogs(data || []);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [search, filterAction, filterResource, notify]);

  useEffect(() => {
    const t = window.setTimeout(loadLogs, 180);
    return () => window.clearTimeout(t);
  }, [loadLogs]);

  useEffect(() => {
    setPage(1);
  }, [search, filterAction, filterResource]);

  const totalPages = Math.max(1, Math.ceil(logs.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedLogs = useMemo(
    () => logs.slice((safePage - 1) * pageSize, safePage * pageSize),
    [logs, safePage, pageSize]
  );

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Nhật ký hệ thống</h1>
          <p className="page-desc">
            Theo dõi toàn bộ lịch sử thao tác của tất cả người dùng (đăng nhập, thêm/sửa/xóa, phân ca, sao lưu).
          </p>
        </div>
        <button type="button" className="btn" onClick={loadLogs} disabled={loading}>
          <RefreshCw size={15} className={loading ? 'spin' : undefined} />
          Làm mới
        </button>
      </div>

      <div className="panel">
        <div className="toolbar">
          <div className="search-wrap">
            <Search size={15} className="search-icon" />
            <input
              className="input with-icon"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm người dùng, nội dung thao tác, IP..."
            />
          </div>
          <select
            className="select select-filter"
            value={filterAction}
            onChange={(e) => setFilterAction(e.target.value)}
          >
            <option value="">Tất cả hành động</option>
            {Object.entries(ACTION_META).map(([key, meta]) => (
              <option key={key} value={key}>
                {meta.label}
              </option>
            ))}
          </select>
          <select
            className="select select-filter"
            value={filterResource}
            onChange={(e) => setFilterResource(e.target.value)}
          >
            <option value="">Tất cả phân hệ</option>
            {Object.entries(RESOURCE_LABELS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ width: 52, textAlign: 'center' }}>STT</th>
                <th>Thời gian</th>
                <th>Người thực hiện</th>
                <th>Hành động</th>
                <th>Phân hệ</th>
                <th>Chi tiết thao tác</th>
                <th>Địa chỉ IP</th>
                <th style={{ textAlign: 'center' }}>Kết quả</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} className="empty-state">Đang tải nhật ký...</td>
                </tr>
              ) : pagedLogs.length === 0 ? (
                <tr>
                  <td colSpan={8} className="empty-state">Chưa có bản ghi nhật ký phù hợp.</td>
                </tr>
              ) : (
                pagedLogs.map((log, idx) => {
                  const meta = ACTION_META[log.action] || { label: log.action, bg: '#f1f5f9', color: '#475569' };
                  const ok = log.status_code >= 200 && log.status_code < 400;
                  return (
                    <tr key={log.id}>
                      <td style={{ textAlign: 'center', color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                        {(safePage - 1) * pageSize + idx + 1}
                      </td>
                      <td style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums', fontSize: 12.5 }}>
                        {formatDateTimeVN(log.created_at)}
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{log.user_full_name || log.username}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                          <code>{log.username}</code>
                        </div>
                      </td>
                      <td>
                        <span className="badge" style={{ background: meta.bg, color: meta.color }}>
                          {meta.label}
                        </span>
                      </td>
                      <td>{RESOURCE_LABELS[log.resource] || log.resource}</td>
                      <td>{log.description}</td>
                      <td style={{ color: 'var(--text-muted)', fontSize: 12.5, fontVariantNumeric: 'tabular-nums' }}>
                        {log.ip_address || '—'}
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <span className={`badge ${ok ? 'badge-active' : 'badge-inactive'}`} style={!ok ? { background: 'var(--danger-soft)', color: 'var(--danger)' } : undefined}>
                          {ok ? 'Thành công' : `Lỗi ${log.status_code}`}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <Pagination
          totalItems={logs.length}
          page={safePage}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />
      </div>
    </div>
  );
}
