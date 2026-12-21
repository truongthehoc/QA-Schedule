import { useMemo, useState } from 'react';
import { KeyRound, Pencil, Plus, Trash2 } from 'lucide-react';
import Modal from '../components/Modal.jsx';
import Pagination from '../components/Pagination.jsx';
import SearchableSelect from '../components/SearchableSelect.jsx';
import { api } from '../api.js';

const ROLE_LABELS = {
  admin: 'Quản trị (Admin)',
  khth: 'KHTH',
  manager: 'Quản lý khoa',
  head_nurse: 'Điều dưỡng trưởng',
  staff: 'Nhân viên',
};

function formatDateTimeVN(value) {
  if (!value) return 'Chưa đăng nhập';
  const normalized = String(value).replace(' ', 'T');
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return String(value);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const emptyForm = {
  username: '',
  password: '',
  full_name: '',
  role: 'manager',
  employee_id: '',
  is_active: 1,
};

function getDescendantCount(rootId, departments) {
  if (!rootId) return 0;
  const childrenByParent = new Map();
  departments.forEach((d) => {
    if (!d.parent_id) return;
    if (!childrenByParent.has(d.parent_id)) childrenByParent.set(d.parent_id, []);
    childrenByParent.get(d.parent_id).push(d.id);
  });
  let count = 0;
  const stack = [...(childrenByParent.get(Number(rootId)) || [])];
  const seen = new Set();
  while (stack.length) {
    const id = stack.pop();
    if (seen.has(id)) continue;
    seen.add(id);
    count += 1;
    (childrenByParent.get(id) || []).forEach((cid) => stack.push(cid));
  }
  return count;
}

export default function UsersPage({ users, employees, departments, currentUser, onRefresh, notify, askConfirm }) {
  const [modalOpen, setModalOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const totalPages = Math.max(1, Math.ceil(users.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedRows = useMemo(
    () => users.slice((safePage - 1) * pageSize, safePage * pageSize),
    [users, safePage, pageSize]
  );
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const [resetUser, setResetUser] = useState(null);
  const [resetForm, setResetForm] = useState({ password: '', confirmPassword: '' });
  const [resetError, setResetError] = useState('');
  const [resetSaving, setResetSaving] = useState(false);

  const employeeOptions = useMemo(
    () =>
      employees.map((e) => ({
        value: String(e.id),
        label: `${e.code} — ${e.full_name}`,
        subLabel: `${e.job_title_code} · ${e.department_name}`,
        searchText: `${e.code} ${e.full_name} ${e.short_name || ''} ${e.job_title_code} ${e.department_name}`,
      })),
    [employees]
  );

  const selectedEmployee = useMemo(
    () => employees.find((e) => String(e.id) === String(form.employee_id)) || null,
    [employees, form.employee_id]
  );

  const selectedDeptChildCount = useMemo(
    () => (selectedEmployee ? getDescendantCount(selectedEmployee.primary_department_id, departments) : 0),
    [selectedEmployee, departments]
  );

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setError('');
    setModalOpen(true);
  }

  function openEdit(user) {
    setEditing(user);
    setForm({
      username: user.username,
      password: '',
      full_name: user.full_name,
      role: user.role,
      employee_id: user.employee_id ? String(user.employee_id) : '',
      is_active: user.is_active ? 1 : 0,
    });
    setError('');
    setModalOpen(true);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const payload = {
        username: form.username,
        password: form.password,
        full_name: form.full_name,
        role: form.role,
        employee_id: form.employee_id ? Number(form.employee_id) : null,
        is_active: form.is_active ? 1 : 0,
      };
      if (editing) {
        await api.updateUser(editing.id, payload);
        notify('Đã cập nhật người dùng.');
      } else {
        await api.createUser(payload);
        notify('Đã tạo tài khoản người dùng.');
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(user) {
    const nextActive = user.is_active ? 0 : 1;
    try {
      await api.updateUser(user.id, {
        full_name: user.full_name,
        role: user.role,
        employee_id: user.employee_id || null,
        is_active: nextActive,
      });
      notify(nextActive ? 'Đã kích hoạt tài khoản.' : 'Đã ngưng kích hoạt tài khoản.');
      await onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  function openResetPassword(user) {
    setResetUser(user);
    setResetForm({ password: '', confirmPassword: '' });
    setResetError('');
  }

  async function handleResetSubmit(e) {
    e.preventDefault();
    setResetError('');
    if (resetForm.password.length < 6) {
      setResetError('Mật khẩu mới cần tối thiểu 6 ký tự.');
      return;
    }
    if (resetForm.password !== resetForm.confirmPassword) {
      setResetError('Mật khẩu nhập lại chưa khớp.');
      return;
    }
    setResetSaving(true);
    try {
      await api.updateUser(resetUser.id, {
        full_name: resetUser.full_name,
        role: resetUser.role,
        employee_id: resetUser.employee_id || null,
        password: resetForm.password,
        is_active: resetUser.is_active ? 1 : 0,
      });
      notify(`Đã đặt lại mật khẩu cho "${resetUser.username}".`);
      setResetUser(null);
      await onRefresh();
    } catch (err) {
      setResetError(err.message);
    } finally {
      setResetSaving(false);
    }
  }

  async function handleDelete(user) {
    const ok = await askConfirm(`Xóa tài khoản "${user.username}"?`, { title: 'Xác nhận xóa', confirmLabel: 'Xóa' });
    if (!ok) return;
    try {
      await api.deleteUser(user.id);
      notify('Đã xóa người dùng.');
      await onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Người dùng &amp; Phân quyền</h1>
          <p className="page-desc">
            Phạm vi khoa/phòng tự động lấy từ hồ sơ nhân viên liên kết (kể cả các phòng cấp dưới).
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={openCreate}>
          <Plus size={16} />
          Tạo tài khoản
        </button>
      </div>

      <div className="panel">
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ width: 52, textAlign: 'center' }}>STT</th>
                <th>Tên đăng nhập</th>
                <th>Họ tên</th>
                <th>Vai trò</th>
                <th>Phạm vi khoa (từ nhân viên)</th>
                <th>Nhân viên liên kết</th>
                <th>Lần cuối đăng nhập</th>
                <th>Trạng thái</th>
                <th style={{ width: 174, textAlign: 'right' }}>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {pagedRows.map((u, index) => {
                const subCount = getDescendantCount(u.department_id, departments);
                return (
                  <tr key={u.id} className="clickable-row" onClick={() => openEdit(u)}>
                    <td style={{ textAlign: 'center', color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                      {(safePage - 1) * pageSize + index + 1}
                    </td>
                    <td>
                      <code style={{ fontWeight: 600, color: 'var(--primary)' }}>{u.username}</code>
                    </td>
                    <td style={{ fontWeight: 600 }}>{u.full_name}</td>
                    <td>
                      <span className={`badge badge-role-${u.role}`}>{ROLE_LABELS[u.role] || u.role}</span>
                    </td>
                    <td>
                      {u.role === 'admin' ? (
                        'Toàn viện'
                      ) : u.department_name ? (
                        <span>
                          {u.department_name}
                          {subCount > 0 && (
                            <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                              {' '}
                              (+{subCount} cấp dưới)
                            </span>
                          )}
                        </span>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>—</span>
                      )}
                    </td>
                    <td style={{ color: 'var(--text-muted)' }}>
                      {u.employee_code ? `${u.employee_code} · ${u.employee_name}` : '—'}
                    </td>
                    <td style={{ color: u.last_login_at ? 'var(--text)' : 'var(--text-muted)', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', fontSize: 13 }}>
                      {formatDateTimeVN(u.last_login_at)}
                    </td>
                    <td>
                      <span className={`badge ${u.is_active ? 'badge-active' : 'badge-inactive'}`}>
                        {u.is_active ? 'Hoạt động' : 'Đã khóa'}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                      <div className="row-actions" style={{ gap: 6 }}>
                        <label
                          className="switch switch-sm"
                          title={u.is_active ? 'Ngưng kích hoạt' : 'Kích hoạt'}
                          aria-label={u.is_active ? 'Ngưng kích hoạt' : 'Kích hoạt'}
                        >
                          <input
                            type="checkbox"
                            checked={Boolean(u.is_active)}
                            onChange={() => handleToggleActive(u)}
                          />
                          <span className="switch-track" />
                        </label>
                        <button
                          type="button"
                          className="icon-btn"
                          title="Đặt lại mật khẩu"
                          onClick={() => openResetPassword(u)}
                        >
                          <KeyRound size={15} />
                        </button>
                        <button type="button" className="icon-btn" title="Sửa" onClick={() => openEdit(u)}>
                          <Pencil size={15} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn danger"
                          disabled={currentUser?.id === u.id}
                          title={
                            currentUser?.id === u.id
                              ? 'Không thể tự xóa tài khoản đang đăng nhập'
                              : 'Xóa'
                          }
                          onClick={() => handleDelete(u)}
                        >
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
        <Pagination
          totalItems={users.length}
          page={safePage}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />
      </div>

      {modalOpen && (
        <Modal
          title={editing ? 'Chỉnh sửa tài khoản' : 'Tạo tài khoản mới'}
          onClose={() => setModalOpen(false)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setModalOpen(false)}>
                Hủy
              </button>
              <button type="submit" form="user-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Đang lưu...' : 'Lưu tài khoản'}
              </button>
            </>
          }
        >
          <form id="user-form" onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {error && <div className="error-box">{error}</div>}

            <div className="form-grid-2">
              <div className="field">
                <label>
                  Tên đăng nhập<span className="req">*</span>
                </label>
                <input
                  className="input"
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                  disabled={Boolean(editing)}
                  placeholder="Nhập tên đăng nhập"
                  required
                />
              </div>
              <div className="field">
                <label>
                  {editing ? 'Mật khẩu mới' : 'Mật khẩu'}
                  {!editing && <span className="req">*</span>}
                </label>
                <input
                  type="password"
                  className="input"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  placeholder={editing ? 'Để trống nếu giữ nguyên' : 'Nhập mật khẩu'}
                  required={!editing}
                />
              </div>
            </div>

            <div className="field">
              <label>Liên kết hồ sơ nhân viên</label>
              <SearchableSelect
                options={employeeOptions}
                value={form.employee_id}
                placeholder="Gõ mã hoặc tên nhân viên"
                emptyOptionLabel="— Không liên kết —"
                onChange={(empId) => {
                  const emp = employees.find((x) => String(x.id) === empId);
                  setForm({
                    ...form,
                    employee_id: empId,
                    full_name: emp ? emp.full_name : form.full_name,
                  });
                }}
              />
            </div>

            <div className="scope-preview">
              {form.role === 'admin' ? (
                <>
                  Phạm vi truy cập: <strong>Toàn viện</strong> (quyền Quản trị).
                </>
              ) : selectedEmployee ? (
                <>
                  Phạm vi khoa/phòng tự động theo nhân viên:{' '}
                  <strong>{selectedEmployee.department_name}</strong>
                  {selectedDeptChildCount > 0
                    ? ` (bao gồm ${selectedDeptChildCount} đơn vị/phòng cấp dưới trực thuộc).`
                    : '.'}
                </>
              ) : (
                'Chưa liên kết nhân viên. Hãy chọn nhân viên để hệ thống tự áp phạm vi khoa/phòng.'
              )}
            </div>

            <div className="form-grid-2">
              <div className="field">
                <label>
                  Họ tên hiển thị<span className="req">*</span>
                </label>
                <input
                  className="input"
                  value={form.full_name}
                  onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                  placeholder="Nhập họ tên hiển thị"
                  required
                />
              </div>
              <div className="field">
                <label>
                  Vai trò<span className="req">*</span>
                </label>
                <select
                  className="select"
                  value={form.role}
                  onChange={(e) => setForm({ ...form, role: e.target.value })}
                  required
                >
                  <option value="admin">Quản trị (Admin)</option>
                  <option value="khth">KHTH</option>
                  <option value="manager">Quản lý khoa</option>
                  <option value="head_nurse">Điều dưỡng trưởng</option>
                  <option value="staff">Nhân viên</option>
                </select>
              </div>
            </div>

            <div className="switch-row">
              <span>Kích hoạt tài khoản</span>
              <label className="switch" aria-label="Kích hoạt tài khoản">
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
      {resetUser && (
        <Modal
          title={`Đặt lại mật khẩu · ${resetUser.username}`}
          onClose={() => setResetUser(null)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setResetUser(null)}>
                Hủy
              </button>
              <button type="submit" form="reset-pwd-form" className="btn btn-primary" disabled={resetSaving}>
                {resetSaving ? 'Đang lưu...' : 'Cập nhật mật khẩu'}
              </button>
            </>
          }
        >
          <form id="reset-pwd-form" onSubmit={handleResetSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {resetError && <div className="error-box">{resetError}</div>}
            <div className="scope-preview">
              Tài khoản: <strong>{resetUser.full_name}</strong> ({resetUser.username})
            </div>
            <div className="field">
              <label>
                Mật khẩu mới<span className="req">*</span>
              </label>
              <input
                type="password"
                className="input"
                value={resetForm.password}
                onChange={(e) => setResetForm({ ...resetForm, password: e.target.value })}
                placeholder="Nhập mật khẩu mới"
                required
              />
            </div>
            <div className="field">
              <label>
                Nhập lại mật khẩu mới<span className="req">*</span>
              </label>
              <input
                type="password"
                className="input"
                value={resetForm.confirmPassword}
                onChange={(e) => setResetForm({ ...resetForm, confirmPassword: e.target.value })}
                placeholder="Nhập lại mật khẩu mới"
                required
              />
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
