import { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  CalendarCheck2,
  CalendarClock,
  Lock,
  LockOpen,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import Modal from '../components/Modal.jsx';
import DateInputVN from '../components/DateInputVN.jsx';
import { api } from '../api.js';

function formatDateVN(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso || '—';
}

function toInputDateTime(val) {
  if (!val) return '';
  const str = String(val);
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(str)) return str.slice(0, 16);
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function getCurrentMonthRange() {
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth(), 1);
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  const fmt = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { start: fmt(first), end: fmt(last), label: `Kỳ xếp lịch Tháng ${now.getMonth() + 1}/${now.getFullYear()}` };
}

const STATUS_META = {
  draft: { label: 'Chưa mở', bg: '#f1f5f9', color: '#475569' },
  open: { label: 'Đang mở', bg: '#dcfce7', color: '#166534' },
  closed: { label: 'Đã đóng', bg: '#fee2e2', color: '#991b1b' },
};

export default function SchedulePeriodsPage({ notify, askConfirm, onNotifyEvent, onRefreshGlobal }) {
  const [periods, setPeriods] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [form, setForm] = useState(() => {
    const r = getCurrentMonthRange();
    return {
      name: r.label,
      start_date: r.start,
      end_date: r.end,
      mode: 'manual',
      open_at: '',
      close_at: '',
      min_scheduled_days: 15,
      status: 'draft',
      announcement: '',
      notify_all: true,
    };
  });

  const loadPeriods = useCallback(async () => {
    try {
      const data = await api.listSchedulePeriods();
      setPeriods(Array.isArray(data) ? data : []);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadPeriods();
  }, [loadPeriods]);

  const activePeriod = periods.find((p) => p.status === 'open') || null;

  function openCreate() {
    const r = getCurrentMonthRange();
    setEditing(null);
    setForm({
      name: r.label,
      start_date: r.start,
      end_date: r.end,
      mode: 'manual',
      open_at: '',
      close_at: '',
      min_scheduled_days: 15,
      status: 'draft',
      announcement: '',
      notify_all: true,
    });
    setFormError('');
    setModalOpen(true);
  }

  function openEdit(period) {
    setEditing(period);
    setForm({
      name: period.name || '',
      start_date: period.start_date || '',
      end_date: period.end_date || '',
      mode: period.mode === 'auto' ? 'auto' : 'manual',
      open_at: toInputDateTime(period.open_at),
      close_at: toInputDateTime(period.close_at),
      min_scheduled_days: Number(period.min_scheduled_days) || 0,
      status: period.status || 'draft',
      announcement: period.announcement || '',
      notify_all: Boolean(period.notify_all),
    });
    setFormError('');
    setModalOpen(true);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setFormError('');
    if (!form.name.trim() || !form.start_date || !form.end_date) {
      setFormError('Vui lòng nhập đầy đủ tên kỳ, ngày bắt đầu và ngày kết thúc.');
      return;
    }
    if (form.end_date < form.start_date) {
      setFormError('Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.');
      return;
    }
    if (form.mode === 'auto' && !form.open_at && !form.close_at) {
      setFormError('Vui lòng chọn thời gian mở tự động hoặc đóng tự động.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        ...form,
        name: form.name.trim(),
        min_scheduled_days: Math.max(0, Number(form.min_scheduled_days) || 0),
        open_at: form.mode === 'auto' ? form.open_at || null : null,
        close_at: form.mode === 'auto' ? form.close_at || null : null,
      };
      if (editing) {
        await api.updateSchedulePeriod(editing.id, payload);
        notify('Đã cập nhật kỳ xếp lịch.');
      } else {
        await api.createSchedulePeriod(payload);
        notify('Đã tạo kỳ xếp lịch mới.');
      }
      setModalOpen(false);
      await loadPeriods();
      await onRefreshGlobal?.();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleOpenPeriod(period) {
    const ok = await askConfirm(
      `Mở kỳ xếp lịch "${period.name}" (${formatDateVN(period.start_date)} → ${formatDateVN(period.end_date)})?${period.notify_all ? '\nHệ thống sẽ gửi thông báo đến toàn bộ người dùng.' : ''}`,
      { title: 'Xác nhận mở kỳ xếp lịch', confirmLabel: 'Mở kỳ', danger: false }
    );
    if (!ok) return;
    try {
      await api.openSchedulePeriod(period.id);
      notify(`Đã mở kỳ "${period.name}".`);
      onNotifyEvent?.(`Đã mở kỳ xếp lịch: ${period.name}`, period.announcement || 'Các khoa/phòng có thể xếp lịch và gửi duyệt.');
      await loadPeriods();
      await onRefreshGlobal?.();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function handleClosePeriod(period) {
    const ok = await askConfirm(
      `Đóng kỳ xếp lịch "${period.name}"?${period.notify_all ? '\nHệ thống sẽ gửi thông báo đến toàn bộ người dùng.' : ''}\nSau khi đóng, user chỉ có thể xếp lịch nháp hoặc gửi yêu cầu chỉnh sửa lịch đã duyệt.`,
      { title: 'Xác nhận đóng kỳ xếp lịch', confirmLabel: 'Đóng kỳ', danger: true }
    );
    if (!ok) return;
    try {
      await api.closeSchedulePeriod(period.id);
      notify(`Đã đóng kỳ "${period.name}".`);
      onNotifyEvent?.(`Đã đóng kỳ xếp lịch: ${period.name}`, period.announcement || 'Không thể gửi duyệt mới sau khi đóng kỳ.');
      await loadPeriods();
      await onRefreshGlobal?.();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function handleDelete(period) {
    const ok = await askConfirm(`Xóa kỳ xếp lịch "${period.name}"?`, {
      title: 'Xác nhận xóa',
      confirmLabel: 'Xóa',
    });
    if (!ok) return;
    try {
      await api.deleteSchedulePeriod(period.id);
      notify('Đã xóa kỳ xếp lịch.');
      await loadPeriods();
      await onRefreshGlobal?.();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Quản lý Kỳ xếp lịch</h1>
          <p className="page-desc">
            Cấu hình thời gian mở/đóng kỳ (tự động hoặc thủ công), số ngày tối thiểu phải xếp và thông báo đến toàn bộ người dùng.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={openCreate}>
          <Plus size={16} />
          Tạo kỳ xếp lịch
        </button>
      </div>

      {/* Active Period Summary Banner */}
      <div
        className="panel"
        style={{
          marginBottom: 16,
          padding: '14px 18px',
          background: activePeriod ? '#f0fdf4' : '#fffbeb',
          border: `1px solid ${activePeriod ? '#bbf7d0' : '#fde68a'}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: 10,
              background: activePeriod ? '#dcfce7' : '#fef3c7',
              color: activePeriod ? '#166534' : '#92400e',
              display: 'grid',
              placeItems: 'center',
              flexShrink: 0,
            }}
          >
            {activePeriod ? <CalendarCheck2 size={20} /> : <CalendarClock size={20} />}
          </div>
          <div>
            {activePeriod ? (
              <>
                <div style={{ fontWeight: 700, color: '#14532d', fontSize: 14.5 }}>
                  Đang mở: {activePeriod.name}
                </div>
                <div style={{ fontSize: 12.5, color: '#166534', marginTop: 2 }}>
                  Phạm vi lịch: <strong>{formatDateVN(activePeriod.start_date)}</strong> → <strong>{formatDateVN(activePeriod.end_date)}</strong>
                  {' · '}Tối thiểu: <strong>{activePeriod.min_scheduled_days} ngày</strong>
                  {' · '}Chế độ: <strong>{activePeriod.mode === 'auto' ? 'Tự động' : 'Thủ công'}</strong>
                </div>
              </>
            ) : (
              <>
                <div style={{ fontWeight: 700, color: '#92400e', fontSize: 14.5 }}>
                  Hiện không có kỳ xếp lịch nào đang mở
                </div>
                <div style={{ fontSize: 12.5, color: '#b45309', marginTop: 2 }}>
                  Khi chưa mở kỳ, người dùng chỉ có thể xếp và lưu lịch ở trạng thái <strong>Nháp</strong> (không gửi duyệt được).
                </div>
              </>
            )}
          </div>
        </div>
        {activePeriod && (
          <button type="button" className="btn btn-sm btn-danger" onClick={() => handleClosePeriod(activePeriod)}>
            <Lock size={14} />
            Đóng kỳ ngay
          </button>
        )}
      </div>

      <div className="panel">
        {loading ? (
          <div className="empty-state">Đang tải danh sách kỳ xếp lịch...</div>
        ) : periods.length === 0 ? (
          <div className="empty-state">
            Chưa có kỳ xếp lịch nào. Bấm <strong>Tạo kỳ xếp lịch</strong> để thiết lập kỳ đầu tiên.
          </div>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th style={{ width: 52, textAlign: 'center' }}>STT</th>
                  <th>Tên kỳ xếp lịch</th>
                  <th>Khoảng ngày lịch</th>
                  <th style={{ textAlign: 'center' }}>Chế độ</th>
                  <th>Lịch mở / đóng tự động</th>
                  <th style={{ textAlign: 'center' }}>Tối thiểu</th>
                  <th style={{ textAlign: 'center' }}>Trạng thái</th>
                  <th style={{ width: 190, textAlign: 'right' }}>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {periods.map((p, idx) => {
                  const meta = STATUS_META[p.status] || STATUS_META.draft;
                  return (
                    <tr key={p.id}>
                      <td style={{ textAlign: 'center', color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                        {idx + 1}
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{p.name}</div>
                        {p.announcement && (
                          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                            <Bell size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                            {p.announcement}
                          </div>
                        )}
                      </td>
                      <td style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                        {formatDateVN(p.start_date)} → {formatDateVN(p.end_date)}
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <span className="badge" style={{ background: p.mode === 'auto' ? '#e0f2fe' : '#f1f5f9', color: p.mode === 'auto' ? '#0369a1' : '#475569' }}>
                          {p.mode === 'auto' ? 'Tự động' : 'Thủ công'}
                        </span>
                      </td>
                      <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        {p.mode === 'auto' ? (
                          <div>
                            <div>Mở: {p.open_at ? new Date(p.open_at).toLocaleString('vi-VN') : '—'}</div>
                            <div>Đóng: {p.close_at ? new Date(p.close_at).toLocaleString('vi-VN') : '—'}</div>
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td style={{ textAlign: 'center', fontWeight: 600 }}>
                        {p.min_scheduled_days > 0 ? `${p.min_scheduled_days} ngày` : 'Không giới hạn'}
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <span className="badge" style={{ background: meta.bg, color: meta.color, fontWeight: 600 }}>
                          {meta.label}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div className="row-actions" style={{ gap: 6 }}>
                          {p.status !== 'open' ? (
                            <button
                              type="button"
                              className="btn btn-sm"
                              style={{ background: '#16a34a', color: '#fff', borderColor: '#16a34a' }}
                              onClick={() => handleOpenPeriod(p)}
                              title="Mở kỳ xếp lịch"
                            >
                              <LockOpen size={13} />
                              Mở
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-sm btn-danger"
                              onClick={() => handleClosePeriod(p)}
                              title="Đóng kỳ xếp lịch"
                            >
                              <Lock size={13} />
                              Đóng
                            </button>
                          )}
                          <button type="button" className="icon-btn" title="Sửa" onClick={() => openEdit(p)}>
                            <Pencil size={15} />
                          </button>
                          <button type="button" className="icon-btn danger" title="Xóa" onClick={() => handleDelete(p)}>
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalOpen && (
        <Modal
          title={editing ? `Cập nhật kỳ xếp lịch · ${editing.name}` : 'Tạo kỳ xếp lịch mới'}
          onClose={() => !saving && setModalOpen(false)}
          footer={
            <>
              <button type="button" className="btn" disabled={saving} onClick={() => setModalOpen(false)}>
                Hủy
              </button>
              <button type="submit" form="period-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Đang lưu...' : editing ? 'Lưu thay đổi' : 'Tạo kỳ'}
              </button>
            </>
          }
        >
          <form id="period-form" onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {formError && <div className="form-error">{formError}</div>}

            <div className="field">
              <label>Tên kỳ xếp lịch *</label>
              <input
                className="input"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="Ví dụ: Kỳ xếp lịch Tháng 01/2027"
                required
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div className="field">
                <label>Ngày bắt đầu lịch *</label>
                <DateInputVN
                  value={form.start_date}
                  max={form.end_date}
                  onChange={(v) => setForm((f) => ({ ...f, start_date: v }))}
                />
              </div>
              <div className="field">
                <label>Ngày kết thúc lịch *</label>
                <DateInputVN
                  value={form.end_date}
                  min={form.start_date}
                  onChange={(v) => setForm((f) => ({ ...f, end_date: v }))}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div className="field">
                <label>Số ngày tối thiểu buộc phải xếp</label>
                <input
                  type="number"
                  min={0}
                  max={62}
                  className="input"
                  value={form.min_scheduled_days}
                  onChange={(e) => setForm((f) => ({ ...f, min_scheduled_days: e.target.value }))}
                />
                <span className="field-hint">Đặt 0 nếu không giới hạn.</span>
              </div>

              <div className="field">
                <label>Chế độ mở / đóng kỳ</label>
                <select
                  className="select"
                  value={form.mode}
                  onChange={(e) => setForm((f) => ({ ...f, mode: e.target.value }))}
                >
                  <option value="manual">Thủ công (Mở / Đóng bằng tay)</option>
                  <option value="auto">Tự động theo thời gian</option>
                </select>
              </div>
            </div>

            {form.mode === 'auto' ? (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div className="field">
                  <label>Thời gian mở tự động</label>
                  <input
                    type="datetime-local"
                    className="input"
                    value={form.open_at}
                    onChange={(e) => setForm((f) => ({ ...f, open_at: e.target.value }))}
                  />
                </div>
                <div className="field">
                  <label>Thời gian đóng tự động</label>
                  <input
                    type="datetime-local"
                    className="input"
                    value={form.close_at}
                    onChange={(e) => setForm((f) => ({ ...f, close_at: e.target.value }))}
                  />
                </div>
              </div>
            ) : (
              <div className="field">
                <label>Trạng thái ban đầu</label>
                <select
                  className="select"
                  value={form.status}
                  onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
                >
                  <option value="draft">Chưa mở</option>
                  <option value="open">Đang mở</option>
                  <option value="closed">Đã đóng</option>
                </select>
              </div>
            )}

            <div className="field">
              <label>Nội dung thông báo gửi đến toàn bộ người dùng</label>
              <textarea
                className="input"
                rows={3}
                value={form.announcement}
                onChange={(e) => setForm((f) => ({ ...f, announcement: e.target.value }))}
                placeholder="Ví dụ: Đề nghị các khoa phòng hoàn thành xếp lịch tháng trước ngày 25..."
              />
            </div>

            <div className="switch-row">
              <span style={{ fontSize: 13 }}>Gửi thông báo đến toàn bộ user khi mở / đóng kỳ</span>
              <label className="switch switch-sm">
                <input
                  type="checkbox"
                  checked={form.notify_all}
                  onChange={(e) => setForm((f) => ({ ...f, notify_all: e.target.checked }))}
                />
                <span className="switch-track" />
              </label>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
