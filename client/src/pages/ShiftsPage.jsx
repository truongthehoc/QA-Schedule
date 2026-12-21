import { useEffect, useMemo, useState } from 'react';
import { Moon, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import Modal from '../components/Modal.jsx';
import Pagination from '../components/Pagination.jsx';
import SearchableSelect from '../components/SearchableSelect.jsx';
import { api } from '../api.js';

const SHIFT_TYPE_META = {
  normal: { label: 'Hành chính', bg: '#fef3c7', color: '#92400e', defaultColor: '#FEF3C7' },
  on_call_night: { label: 'Trực đêm', bg: '#fde2e7', color: '#9f1239', defaultColor: '#FAD1D8' },
  on_call_noon: { label: 'Trực trưa', bg: '#fce7f3', color: '#9d174d', defaultColor: '#FDE2E7' },
  overtime: { label: 'Tăng cường', bg: '#ede9fe', color: '#5b21b6', defaultColor: '#EDE9FE' },
};

const COLOR_PRESETS = ['#FEF3C7', '#FFFBEB', '#FAD1D8', '#FDE2E7', '#E0F2FE', '#EDE9FE', '#DCFCE7'];

const emptyForm = {
  code: '',
  name: '',
  start_time: '07:00',
  end_time: '16:00',
  shift_type: 'normal',
  color: '#FEF3C7',
  scope: 'global', // 'global' | 'department'
  department_id: '',
  sort_order: 0,
  note: '',
  is_active: 1,
};

function formatDuration(minutes) {
  const m = Number(minutes) || 0;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (!rem) return `${h}h`;
  return `${h}h${String(rem).padStart(2, '0')}`;
}

function previewDuration(startTime, endTime) {
  const toMin = (s) => {
    const match = String(s || '').match(/^(\d{1,2}):(\d{2})/);
    return match ? Number(match[1]) * 60 + Number(match[2]) : null;
  };
  const s = toMin(startTime);
  const e = toMin(endTime);
  if (s === null || e === null) return { isOvernight: false, label: '—' };
  const isOvernight = e <= s;
  const total = isOvernight ? 1440 - s + e : e - s;
  return { isOvernight, label: formatDuration(total) };
}

export default function ShiftsPage({ shifts, departments, onRefresh, notify, askConfirm }) {
  const [search, setSearch] = useState('');
  const [filterScope, setFilterScope] = useState('');
  const [filterType, setFilterType] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const departmentOptions = useMemo(
    () =>
      departments.map((d) => ({
        value: String(d.id),
        label: d.name,
        subLabel: d.parent_name ? `${d.code} · Thuộc ${d.parent_name}` : d.code,
        searchText: `${d.code} ${d.name} ${d.parent_name || ''}`,
      })),
    [departments]
  );

  const filtered = useMemo(() => {
    return shifts.filter((s) => {
      if (filterScope === 'global' && s.department_id) return false;
      if (filterScope === 'department' && !s.department_id) return false;
      if (filterType && s.shift_type !== filterType) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return [s.code, s.name, s.department_name, s.start_time, s.end_time].some((v) =>
          (v || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [shifts, search, filterScope, filterType]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedRows = useMemo(
    () => filtered.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filtered, safePage, pageSize]
  );

  useEffect(() => {
    setPage(1);
  }, [search, filterScope, filterType]);

  const formDuration = useMemo(
    () => previewDuration(form.start_time, form.end_time),
    [form.start_time, form.end_time]
  );

  function openCreate() {
    setEditing(null);
    setForm({ ...emptyForm, sort_order: shifts.length + 1 });
    setError('');
    setModalOpen(true);
  }

  function openEdit(shift) {
    setEditing(shift);
    setForm({
      code: shift.code,
      name: shift.name,
      start_time: shift.start_time,
      end_time: shift.end_time,
      shift_type: shift.shift_type || 'normal',
      color: shift.color || '#FEF3C7',
      scope: shift.department_id ? 'department' : 'global',
      department_id: shift.department_id ? String(shift.department_id) : '',
      sort_order: shift.sort_order ?? 0,
      note: shift.note || '',
      is_active: shift.is_active ? 1 : 0,
    });
    setError('');
    setModalOpen(true);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (form.scope === 'department' && !form.department_id) {
      setError('Vui lòng chọn khoa/phòng áp dụng cho ca riêng.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        code: form.code,
        name: form.name,
        start_time: form.start_time,
        end_time: form.end_time,
        shift_type: form.shift_type,
        color: form.color,
        department_id: form.scope === 'department' ? Number(form.department_id) : null,
        sort_order: Number(form.sort_order) || 0,
        note: form.note || null,
        is_active: form.is_active ? 1 : 0,
      };
      if (editing) {
        await api.updateShift(editing.id, payload);
        notify('Đã cập nhật ca làm việc.');
      } else {
        await api.createShift(payload);
        notify('Đã thêm ca làm việc mới.');
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(shift) {
    const nextActive = shift.is_active ? 0 : 1;
    try {
      await api.updateShift(shift.id, {
        code: shift.code,
        name: shift.name,
        start_time: shift.start_time,
        end_time: shift.end_time,
        shift_type: shift.shift_type,
        color: shift.color,
        department_id: shift.department_id || null,
        sort_order: shift.sort_order ?? 0,
        note: shift.note || null,
        is_active: nextActive,
      });
      notify(nextActive ? 'Đã kích hoạt ca làm việc.' : 'Đã ngưng sử dụng ca làm việc.');
      await onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function handleDelete(shift) {
    const ok = await askConfirm(`Xóa ca làm việc "${shift.name}"?`, { title: 'Xác nhận xóa', confirmLabel: 'Xóa' });
    if (!ok) return;
    try {
      await api.deleteShift(shift.id);
      notify('Đã xóa ca làm việc.');
      await onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Ca làm việc</h1>
          <p className="page-desc">
            Quản lý khung giờ dùng chung toàn viện và các ca riêng theo từng khoa/phòng.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={openCreate}>
          <Plus size={16} />
          Thêm ca làm việc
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
              placeholder="Tìm mã ca, tên ca, giờ làm..."
            />
          </div>
          <select
            className="select select-filter"
            value={filterScope}
            onChange={(e) => setFilterScope(e.target.value)}
          >
            <option value="">Tất cả phạm vi</option>
            <option value="global">Ca dùng chung</option>
            <option value="department">Ca riêng theo khoa</option>
          </select>
          <select
            className="select select-filter"
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
          >
            <option value="">Tất cả loại ca</option>
            {Object.entries(SHIFT_TYPE_META).map(([key, meta]) => (
              <option key={key} value={key}>
                {meta.label}
              </option>
            ))}
          </select>
        </div>

        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ width: 52, textAlign: 'center' }}>STT</th>
                <th>Mã ca</th>
                <th>Tên ca làm việc</th>
                <th>Khung giờ</th>
                <th>Thời lượng</th>
                <th>Loại ca</th>
                <th>Phạm vi áp dụng</th>
                <th>Trạng thái</th>
                <th style={{ width: 140, textAlign: 'right' }}>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="empty-state">
                    Không tìm thấy ca làm việc phù hợp.
                  </td>
                </tr>
              ) : (
                pagedRows.map((s, index) => {
                  const meta = SHIFT_TYPE_META[s.shift_type] || SHIFT_TYPE_META.normal;
                  return (
                    <tr key={s.id} className="clickable-row" onClick={() => openEdit(s)}>
                      <td style={{ textAlign: 'center', color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                        {(safePage - 1) * pageSize + index + 1}
                      </td>
                      <td>
                        <span
                          style={{
                            display: 'inline-block',
                            padding: '2px 8px',
                            borderRadius: 4,
                            fontSize: 12,
                            fontWeight: 600,
                            background: s.color || '#FEF3C7',
                            color: '#16232B',
                            border: '1px solid rgba(15, 35, 45, 0.12)',
                          }}
                        >
                          {s.code}
                        </span>
                      </td>
                      <td style={{ fontWeight: 600 }}>{s.name}</td>
                      <td style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                        <span style={{ fontWeight: 600 }}>{s.start_time} – {s.end_time}</span>
                        {Boolean(s.is_overnight) && (
                          <span
                            title="Ca qua đêm"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 3,
                              marginLeft: 7,
                              padding: '1px 6px',
                              borderRadius: 99,
                              fontSize: 11,
                              background: 'var(--danger-soft)',
                              color: 'var(--danger)',
                              fontWeight: 600,
                            }}
                          >
                            <Moon size={11} />
                            Qua đêm
                          </span>
                        )}
                      </td>
                      <td style={{ color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                        {formatDuration(s.duration_minutes)}
                      </td>
                      <td>
                        <span
                          className="badge"
                          style={{ background: meta.bg, color: meta.color }}
                        >
                          {meta.label}
                        </span>
                      </td>
                      <td>
                        {s.department_id ? (
                          <span style={{ fontWeight: 500 }}>{s.department_name}</span>
                        ) : (
                          <span className="badge badge-role-admin">Dùng chung toàn viện</span>
                        )}
                      </td>
                      <td>
                        <span className={`badge ${s.is_active ? 'badge-active' : 'badge-inactive'}`}>
                          {s.is_active ? 'Hoạt động' : 'Ngưng dùng'}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                        <div className="row-actions" style={{ gap: 6 }}>
                          <label
                            className="switch switch-sm"
                            title={s.is_active ? 'Ngưng hoạt động' : 'Kích hoạt'}
                            aria-label={s.is_active ? 'Ngưng hoạt động' : 'Kích hoạt'}
                          >
                            <input
                              type="checkbox"
                              checked={Boolean(s.is_active)}
                              onChange={() => handleToggleActive(s)}
                            />
                            <span className="switch-track" />
                          </label>
                          <button type="button" className="icon-btn" title="Sửa" onClick={() => openEdit(s)}>
                            <Pencil size={15} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn danger"
                            disabled={s.slot_count > 0}
                            title={
                              s.slot_count > 0
                                ? `Không thể xóa: đang dùng trong ${s.slot_count} vị trí lịch trực`
                                : 'Xóa'
                            }
                            onClick={() => handleDelete(s)}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <Pagination
          totalItems={filtered.length}
          page={safePage}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />
      </div>

      {modalOpen && (
        <Modal
          title={editing ? 'Chỉnh sửa ca làm việc' : 'Thêm ca làm việc mới'}
          onClose={() => setModalOpen(false)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setModalOpen(false)}>
                Hủy
              </button>
              <button type="submit" form="shift-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Đang lưu...' : 'Lưu ca làm việc'}
              </button>
            </>
          }
        >
          <form id="shift-form" onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {error && <div className="error-box">{error}</div>}

            <div className="form-grid-2">
              <div className="field">
                <label>
                  Mã ca<span className="req">*</span>
                </label>
                <input
                  className="input"
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value })}
                  placeholder="Nhập mã ca"
                  required
                />
              </div>
              <div className="field">
                <label>Thứ tự hiển thị</label>
                <input
                  type="number"
                  className="input"
                  value={form.sort_order}
                  onChange={(e) => setForm({ ...form, sort_order: e.target.value })}
                />
              </div>
            </div>

            <div className="field">
              <label>
                Tên ca làm việc<span className="req">*</span>
              </label>
              <input
                className="input"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Nhập tên ca làm việc"
                required
              />
            </div>

            <div className="form-grid-2">
              <div className="field">
                <label>
                  Giờ bắt đầu<span className="req">*</span>
                </label>
                <input
                  type="time"
                  className="input"
                  value={form.start_time}
                  onChange={(e) => setForm({ ...form, start_time: e.target.value })}
                  required
                />
              </div>
              <div className="field">
                <label>
                  Giờ kết thúc<span className="req">*</span>
                </label>
                <input
                  type="time"
                  className="input"
                  value={form.end_time}
                  onChange={(e) => setForm({ ...form, end_time: e.target.value })}
                  required
                />
              </div>
            </div>

            <div className="scope-preview">
              Tổng thời lượng: <strong>{formDuration.label}</strong>
              {formDuration.isOvernight && (
                <span style={{ color: 'var(--danger)', fontWeight: 600 }}> · Ca trực qua đêm (sang ngày hôm sau)</span>
              )}
            </div>

            <div className="form-grid-2">
              <div className="field">
                <label>
                  Loại ca<span className="req">*</span>
                </label>
                <select
                  className="select"
                  value={form.shift_type}
                  onChange={(e) => {
                    const nextType = e.target.value;
                    setForm({
                      ...form,
                      shift_type: nextType,
                      color: SHIFT_TYPE_META[nextType]?.defaultColor || form.color,
                    });
                  }}
                  required
                >
                  {Object.entries(SHIFT_TYPE_META).map(([key, meta]) => (
                    <option key={key} value={key}>
                      {meta.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>
                  Phạm vi áp dụng<span className="req">*</span>
                </label>
                <select
                  className="select"
                  value={form.scope}
                  onChange={(e) => setForm({ ...form, scope: e.target.value, department_id: e.target.value === 'global' ? '' : form.department_id })}
                  required
                >
                  <option value="global">Ca dùng chung toàn viện</option>
                  <option value="department">Ca riêng theo khoa/phòng</option>
                </select>
              </div>
            </div>

            {form.scope === 'department' && (
              <div className="field">
                <label>
                  Khoa / Phòng áp dụng<span className="req">*</span>
                </label>
                <SearchableSelect
                  options={departmentOptions}
                  value={form.department_id}
                  placeholder="Gõ mã hoặc tên khoa/phòng"
                  emptyOptionLabel=""
                  allowClear={false}
                  required
                  onChange={(val) => setForm({ ...form, department_id: val })}
                />
              </div>
            )}

            <div className="field">
              <label>Màu hiển thị trên lịch</label>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                {COLOR_PRESETS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setForm({ ...form, color: c })}
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 6,
                      background: c,
                      border: form.color.toLowerCase() === c.toLowerCase() ? '2px solid #16232B' : '1px solid #cbd5e1',
                      cursor: 'pointer',
                    }}
                    aria-label={c}
                  />
                ))}
                <label
                  title="Chọn màu tùy chọn"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '2px 8px 2px 3px',
                    border: '1px solid var(--border-strong)',
                    borderRadius: 6,
                    background: 'var(--surface)',
                    cursor: 'pointer',
                    height: 28,
                    fontSize: 12,
                    color: 'var(--text-muted)',
                  }}
                >
                  <input
                    type="color"
                    value={/^#[0-9a-fA-F]{6}$/.test(form.color) ? form.color : '#FEF3C7'}
                    onChange={(e) => setForm({ ...form, color: e.target.value.toUpperCase() })}
                    style={{
                      width: 22,
                      height: 22,
                      padding: 0,
                      border: 0,
                      background: 'transparent',
                      cursor: 'pointer',
                    }}
                  />
                  <span style={{ fontWeight: 600, color: 'var(--text)' }}>{form.color.toUpperCase()}</span>
                </label>
              </div>
            </div>

            <div className="field">
              <label>Ghi chú</label>
              <input
                className="input"
                value={form.note}
                onChange={(e) => setForm({ ...form, note: e.target.value })}
                placeholder="Nhập ghi chú"
              />
            </div>

            <div className="switch-row">
              <span>Đang hoạt động</span>
              <label className="switch" aria-label="Đang hoạt động">
                <input
                  type="checkbox"
                  checked={Boolean(form.is_active)}
                  onChange={(e) => setForm({ ...form, is_active: e.target.checked ? 1 : 0 })}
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
