import { useEffect, useMemo, useState } from 'react';
import { Download, Pencil, Plus, Search, Trash2, Upload } from 'lucide-react';
import Modal from '../components/Modal.jsx';
import Pagination from '../components/Pagination.jsx';
import SearchableSelect from '../components/SearchableSelect.jsx';
import EmployeeImportDrawer from '../components/EmployeeImportDrawer.jsx';
import { api } from '../api.js';

const emptyForm = {
  code: '',
  full_name: '',
  job_title_id: '',
  primary_department_id: '',
  phone: '',
  email: '',
  is_active: 1,
};

function formatScheduleName(emp, format = 'title_last_name') {
  const fullName = String(emp.full_name || '').trim();
  if (format === 'full_name') return fullName;
  const parts = fullName.split(/\s+/).filter(Boolean);
  const lastName = parts[parts.length - 1] || fullName;
  if (format === 'last_name') return lastName;
  return `${emp.job_title_code || ''} ${lastName}`.trim();
}

export default function EmployeesPage({ employees, departments, jobTitles, settings, onRefresh, notify, askConfirm }) {
  const [search, setSearch] = useState('');
  const [filterTitle, setFilterTitle] = useState('');
  const [filterDept, setFilterDept] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [modalOpen, setModalOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const nameFormat = settings?.schedule_name_format || 'title_last_name';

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
    return employees.filter((e) => {
      if (filterTitle && String(e.job_title_id) !== filterTitle) return false;
      if (filterDept && String(e.primary_department_id) !== filterDept) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return [e.code, e.full_name, e.phone, e.department_name, formatScheduleName(e, nameFormat)].some((v) =>
          (v || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [employees, search, filterTitle, filterDept, nameFormat]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedRows = useMemo(
    () => filtered.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filtered, safePage, pageSize]
  );

  useEffect(() => {
    setPage(1);
  }, [search, filterTitle, filterDept]);

  function openCreate() {
    setEditing(null);
    setForm({
      ...emptyForm,
      job_title_id: jobTitles[0]?.id ? String(jobTitles[0].id) : '',
      primary_department_id: departments[0]?.id ? String(departments[0].id) : '',
    });
    setError('');
    setModalOpen(true);
  }

  function openEdit(emp) {
    setEditing(emp);
    setForm({
      code: emp.code,
      full_name: emp.full_name,
      job_title_id: String(emp.job_title_id),
      primary_department_id: String(emp.primary_department_id),
      phone: emp.phone || '',
      email: emp.email || '',
      is_active: emp.is_active ? 1 : 0,
    });
    setError('');
    setModalOpen(true);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!form.primary_department_id) {
      setError('Vui lòng chọn khoa/phòng chính.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...form,
        short_name: null,
      };
      if (editing) {
        await api.updateEmployee(editing.id, payload);
        notify('Đã cập nhật thông tin nhân viên.');
      } else {
        await api.createEmployee(payload);
        notify('Đã thêm nhân viên mới.');
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(emp) {
    const nextActive = emp.is_active ? 0 : 1;
    try {
      await api.updateEmployee(emp.id, {
        code: emp.code,
        full_name: emp.full_name,
        short_name: emp.short_name || null,
        job_title_id: emp.job_title_id,
        primary_department_id: emp.primary_department_id,
        phone: emp.phone || null,
        email: emp.email || null,
        is_active: nextActive,
      });
      notify(nextActive ? 'Đã kích hoạt nhân viên.' : 'Đã chuyển nhân viên sang tạm nghỉ.');
      await onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function handleDelete(emp) {
    const ok = await askConfirm(`Xóa nhân viên "${emp.full_name}"?`, { title: 'Xác nhận xóa', confirmLabel: 'Xóa' });
    if (!ok) return;
    try {
      await api.deleteEmployee(emp.id);
      notify('Đã xóa nhân viên.');
      await onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function handleExportExcel() {
    if (!filtered.length) {
      notify('Không có dữ liệu nhân viên để xuất.', 'error');
      return;
    }
    const XLSX = await import('xlsx');
    const rows = filtered.map((emp, idx) => ({
      STT: idx + 1,
      'Mã NV': emp.code,
      'Họ và tên': emp.full_name,
      'Tên trên lịch': formatScheduleName(emp, nameFormat),
      'Mã chức danh': emp.job_title_code || '',
      'Chức danh': emp.job_title_name || '',
      'Khoa/Phòng': emp.department_name || '',
      'Số điện thoại': emp.phone || '',
      Email: emp.email || '',
      'Trạng thái': emp.is_active ? 'Đang làm việc' : 'Tạm nghỉ',
    }));
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [
      { wch: 6 },
      { wch: 12 },
      { wch: 24 },
      { wch: 16 },
      { wch: 13 },
      { wch: 18 },
      { wch: 24 },
      { wch: 14 },
      { wch: 26 },
      { wch: 14 },
    ];
    XLSX.utils.book_append_sheet(wb, ws, 'Nhan_Vien');
    const today = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `danh-sach-nhan-vien-${today}.xlsx`);
    notify(`Đã xuất ${rows.length} nhân viên ra file Excel.`);
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Nhân viên</h1>
          <p className="page-desc">
            Gắn chức danh và khoa/phòng chính cho từng nhân sự để hệ thống tự lọc đúng khi xếp lịch.
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn" onClick={handleExportExcel}>
            <Download size={15} />
            Xuất Excel
          </button>
          <button type="button" className="btn" onClick={() => setImportOpen(true)}>
            <Upload size={15} />
            Import Excel
          </button>
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            <Plus size={16} />
            Thêm nhân viên
          </button>
        </div>
      </div>

      <div className="panel">
        <div className="toolbar">
          <div className="search-wrap">
            <Search size={15} className="search-icon" />
            <input
              className="input with-icon"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm mã NV, họ tên, SĐT..."
            />
          </div>
          <select
            className="select select-filter"
            value={filterTitle}
            onChange={(e) => setFilterTitle(e.target.value)}
          >
            <option value="">Tất cả chức danh</option>
            {jobTitles.map((jt) => (
              <option key={jt.id} value={jt.id}>
                {jt.name}
              </option>
            ))}
          </select>
          <select
            className="select select-filter"
            value={filterDept}
            onChange={(e) => setFilterDept(e.target.value)}
          >
            <option value="">Tất cả khoa/phòng</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>

        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ width: 52, textAlign: 'center' }}>STT</th>
                <th>Mã NV</th>
                <th>Họ tên</th>
                <th>Tên trên lịch</th>
                <th>Chức danh</th>
                <th>Khoa / Phòng chính</th>
                <th>Điện thoại</th>
                <th>Tài khoản</th>
                <th>Trạng thái</th>
                <th style={{ width: 140, textAlign: 'right' }}>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={10} className="empty-state">
                    Không tìm thấy nhân viên phù hợp.
                  </td>
                </tr>
              ) : (
                pagedRows.map((emp, index) => (
                  <tr key={emp.id} className="clickable-row" onClick={() => openEdit(emp)}>
                    <td style={{ textAlign: 'center', color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                      {(safePage - 1) * pageSize + index + 1}
                    </td>
                    <td>
                      <span className="code-pill">{emp.code}</span>
                    </td>
                    <td style={{ fontWeight: 600 }}>{emp.full_name}</td>
                    <td style={{ color: 'var(--text-muted)' }}>
                      {formatScheduleName(emp, nameFormat)}
                    </td>
                    <td>
                      <span className="badge-title" style={{ background: emp.job_title_color || '#0F4C5C' }}>
                        {emp.job_title_code}
                      </span>
                    </td>
                    <td>{emp.department_name}</td>
                    <td style={{ color: 'var(--text-muted)' }}>{emp.phone || '—'}</td>
                    <td>
                      {emp.username ? (
                        <code style={{ fontSize: 12, color: 'var(--primary)' }}>{emp.username}</code>
                      ) : (
                        <span style={{ color: 'var(--text-muted)', fontSize: 12.5 }}>Chưa cấp</span>
                      )}
                    </td>
                    <td>
                      <span className={`badge ${emp.is_active ? 'badge-active' : 'badge-inactive'}`}>
                        {emp.is_active ? 'Đang làm' : 'Tạm nghỉ'}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                      <div className="row-actions" style={{ gap: 6 }}>
                        <label
                          className="switch switch-sm"
                          title={emp.is_active ? 'Ngưng hoạt động' : 'Kích hoạt'}
                          aria-label={emp.is_active ? 'Ngưng hoạt động' : 'Kích hoạt'}
                        >
                          <input
                            type="checkbox"
                            checked={Boolean(emp.is_active)}
                            onChange={() => handleToggleActive(emp)}
                          />
                          <span className="switch-track" />
                        </label>
                        <button type="button" className="icon-btn" title="Sửa" onClick={() => openEdit(emp)}>
                          <Pencil size={15} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn danger"
                          disabled={Boolean(emp.user_id)}
                          title={
                            emp.user_id
                              ? `Không thể xóa: đang liên kết tài khoản "${emp.username}"`
                              : 'Xóa'
                          }
                          onClick={() => handleDelete(emp)}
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
          title={editing ? 'Chỉnh sửa nhân viên' : 'Thêm nhân viên mới'}
          onClose={() => setModalOpen(false)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setModalOpen(false)}>
                Hủy
              </button>
              <button type="submit" form="emp-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Đang lưu...' : 'Lưu nhân viên'}
              </button>
            </>
          }
        >
          <form id="emp-form" onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {error && <div className="error-box">{error}</div>}
            <div className="form-grid-2">
              <div className="field">
                <label>
                  Mã nhân viên<span className="req">*</span>
                </label>
                <input
                  className="input"
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value })}
                  placeholder="Nhập mã nhân viên"
                  required
                />
              </div>
              <div className="field">
                <label>
                  Chức danh<span className="req">*</span>
                </label>
                <select
                  className="select"
                  value={form.job_title_id}
                  onChange={(e) => setForm({ ...form, job_title_id: e.target.value })}
                  required
                >
                  {jobTitles.map((jt) => (
                    <option key={jt.id} value={jt.id}>
                      {jt.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="field">
              <label>
                Họ và tên<span className="req">*</span>
              </label>
              <input
                className="input"
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                placeholder="Nhập họ và tên"
                required
              />
            </div>
            <div className="field">
              <label>
                Khoa / Phòng chính<span className="req">*</span>
              </label>
              <SearchableSelect
                options={departmentOptions}
                value={form.primary_department_id}
                placeholder="Gõ mã hoặc tên khoa/phòng"
                emptyOptionLabel=""
                allowClear={false}
                required
                onChange={(val) => setForm({ ...form, primary_department_id: val })}
              />
            </div>
            <div className="form-grid-2">
              <div className="field">
                <label>Số điện thoại</label>
                <input
                  className="input"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="Nhập số điện thoại"
                />
              </div>
              <div className="field">
                <label>Email</label>
                <input
                  type="email"
                  className="input"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="Nhập email"
                />
              </div>
            </div>
            <div className="switch-row">
              <span>Đang làm việc</span>
              <label className="switch" aria-label="Đang làm việc">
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

      {importOpen && (
        <EmployeeImportDrawer
          jobTitles={jobTitles}
          departments={departments}
          onClose={() => setImportOpen(false)}
          onImported={onRefresh}
          notify={notify}
        />
      )}
    </div>
  );
}
