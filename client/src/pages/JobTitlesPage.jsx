import { useMemo, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import Modal from '../components/Modal.jsx';
import Pagination from '../components/Pagination.jsx';
import { api } from '../api.js';

const COLOR_PRESETS = ['#0F4C5C', '#2B6CB0', '#9D174D', '#0F766E', '#6B21A8', '#B45309', '#334155'];

const emptyForm = { code: '', name: '', color: '#0F4C5C', sort_order: 0, is_active: 1 };

export default function JobTitlesPage({ jobTitles, onRefresh, notify, askConfirm }) {
  const [modalOpen, setModalOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const totalPages = Math.max(1, Math.ceil(jobTitles.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedRows = useMemo(
    () => jobTitles.slice((safePage - 1) * pageSize, safePage * pageSize),
    [jobTitles, safePage, pageSize]
  );
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  function openCreate() {
    setEditing(null);
    setForm({ ...emptyForm, sort_order: jobTitles.length + 1 });
    setError('');
    setModalOpen(true);
  }

  function openEdit(jt) {
    setEditing(jt);
    setForm({
      code: jt.code,
      name: jt.name,
      color: jt.color || '#0F4C5C',
      sort_order: jt.sort_order ?? 0,
      is_active: jt.is_active ? 1 : 0,
    });
    setError('');
    setModalOpen(true);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      if (editing) {
        await api.updateJobTitle(editing.id, form);
        notify('Đã cập nhật chức danh.');
      } else {
        await api.createJobTitle(form);
        notify('Đã thêm chức danh mới.');
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(jt) {
    const nextActive = jt.is_active ? 0 : 1;
    try {
      await api.updateJobTitle(jt.id, {
        code: jt.code,
        name: jt.name,
        color: jt.color || '#0F4C5C',
        sort_order: jt.sort_order ?? 0,
        is_active: nextActive,
      });
      notify(nextActive ? 'Đã kích hoạt chức danh.' : 'Đã ngưng sử dụng chức danh.');
      await onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function handleDelete(jt) {
    const ok = await askConfirm(`Xóa chức danh "${jt.name}"?`, { title: 'Xác nhận xóa', confirmLabel: 'Xóa' });
    if (!ok) return;
    try {
      await api.deleteJobTitle(jt.id);
      notify('Đã xóa chức danh.');
      await onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Danh mục Chức danh</h1>
          <p className="page-desc">
            Chuẩn hóa mã chức danh (BS, ĐD, HS, KTV...) để lọc đúng nhân viên khi phân ca trực.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={openCreate}>
          <Plus size={16} />
          Thêm chức danh
        </button>
      </div>

      <div className="panel">
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ width: 52, textAlign: 'center' }}>STT</th>
                <th>Nhãn hiển thị</th>
                <th>Tên chức danh</th>
                <th>Nhân viên</th>
                <th>Thứ tự</th>
                <th>Trạng thái</th>
                <th style={{ width: 140, textAlign: 'right' }}>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {pagedRows.map((jt, index) => (
                <tr key={jt.id} className="clickable-row" onClick={() => openEdit(jt)}>
                  <td style={{ textAlign: 'center', color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                    {(safePage - 1) * pageSize + index + 1}
                  </td>
                  <td>
                    <span className="badge-title" style={{ background: jt.color }}>
                      {jt.code}
                    </span>
                  </td>
                  <td style={{ fontWeight: 600 }}>{jt.name}</td>
                  <td>{jt.employee_count || 0} người</td>
                  <td style={{ color: 'var(--text-muted)' }}>{jt.sort_order}</td>
                  <td>
                    <span className={`badge ${jt.is_active ? 'badge-active' : 'badge-inactive'}`}>
                      {jt.is_active ? 'Hoạt động' : 'Tạm ngưng'}
                    </span>
                  </td>
                  <td style={{ textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                    <div className="row-actions" style={{ gap: 6 }}>
                      <label
                        className="switch switch-sm"
                        title={jt.is_active ? 'Ngưng hoạt động' : 'Kích hoạt'}
                        aria-label={jt.is_active ? 'Ngưng hoạt động' : 'Kích hoạt'}
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(jt.is_active)}
                          onChange={() => handleToggleActive(jt)}
                        />
                        <span className="switch-track" />
                      </label>
                      <button type="button" className="icon-btn" title="Sửa" onClick={() => openEdit(jt)}>
                        <Pencil size={15} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn danger"
                        disabled={jt.employee_count > 0}
                        title={
                          jt.employee_count > 0
                            ? `Không thể xóa: đang có ${jt.employee_count} nhân viên mang chức danh này`
                            : 'Xóa'
                        }
                        onClick={() => handleDelete(jt)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination
          totalItems={jobTitles.length}
          page={safePage}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />
      </div>

      {modalOpen && (
        <Modal
          title={editing ? 'Chỉnh sửa chức danh' : 'Thêm chức danh mới'}
          onClose={() => setModalOpen(false)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setModalOpen(false)}>
                Hủy
              </button>
              <button type="submit" form="jt-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Đang lưu...' : 'Lưu chức danh'}
              </button>
            </>
          }
        >
          <form id="jt-form" onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {error && <div className="error-box">{error}</div>}
            <div className="form-grid-2">
              <div className="field">
                <label>Mã chức danh<span className="req">*</span></label>
                <input
                  className="input"
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value })}
                  placeholder="Nhập mã chức danh"
                  required
                />
              </div>
              <div className="field">
                <label>Thứ tự</label>
                <input
                  type="number"
                  className="input"
                  value={form.sort_order}
                  onChange={(e) => setForm({ ...form, sort_order: e.target.value })}
                />
              </div>
            </div>
            <div className="field">
              <label>Tên chức danh<span className="req">*</span></label>
              <input
                className="input"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Nhập tên chức danh"
                required
              />
            </div>
            <div className="field">
              <label>Màu nhãn</label>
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
                      border: form.color.toLowerCase() === c.toLowerCase() ? '2px solid #16232B' : '2px solid transparent',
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
                    value={/^#[0-9a-fA-F]{6}$/.test(form.color) ? form.color : '#0F4C5C'}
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
              <div style={{ marginTop: 6, display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: 'var(--text-muted)' }}>
                <span>Xem trước nhãn:</span>
                <span className="badge-title" style={{ background: form.color || '#0F4C5C' }}>
                  {(form.code || 'MÃ').toUpperCase()}
                </span>
              </div>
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
