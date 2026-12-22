import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Download, FolderPlus, Pencil, Plus, Search, Trash2, Upload } from 'lucide-react';
import Modal from '../components/Modal.jsx';
import Pagination from '../components/Pagination.jsx';
import DepartmentImportDrawer from '../components/DepartmentImportDrawer.jsx';
import { api } from '../api.js';

function buildFlatTree(departments) {
  const byParent = new Map();
  departments.forEach((d) => {
    const key = d.parent_id ?? 'root';
    if (!byParent.has(key)) byParent.set(key, []);
    byParent.get(key).push(d);
  });
  byParent.forEach((list) =>
    list.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.name.localeCompare(b.name, 'vi'))
  );

  const result = [];
  function walk(parentKey, depth) {
    const list = byParent.get(parentKey) || [];
    list.forEach((node) => {
      const hasChildren = (byParent.get(node.id) || []).length > 0;
      result.push({ ...node, depth, hasChildren });
      walk(node.id, depth + 1);
    });
  }
  walk('root', 0);
  return result;
}

const emptyForm = {
  code: '',
  name: '',
  parent_id: '',
  sort_order: 0,
  description: '',
  is_active: 1,
};

export default function DepartmentsPage({ departments, onRefresh, notify, askConfirm }) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [collapsed, setCollapsed] = useState(new Set());
  const [modalOpen, setModalOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const flatTree = useMemo(() => buildFlatTree(departments), [departments]);

  const visibleRows = useMemo(() => {
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return flatTree.filter(
        (d) =>
          d.name.toLowerCase().includes(q) ||
          d.code.toLowerCase().includes(q) ||
          (d.parent_name || '').toLowerCase().includes(q)
      );
    }
    const hiddenParents = new Set();
    return flatTree.filter((node) => {
      if (node.parent_id && hiddenParents.has(node.parent_id)) {
        hiddenParents.add(node.id);
        return false;
      }
      if (collapsed.has(node.id)) {
        hiddenParents.add(node.id);
      }
      return true;
    });
  }, [flatTree, collapsed, search]);

  const totalPages = Math.max(1, Math.ceil(visibleRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedRows = useMemo(
    () => visibleRows.slice((safePage - 1) * pageSize, safePage * pageSize),
    [visibleRows, safePage, pageSize]
  );

  useEffect(() => {
    setPage(1);
  }, [search]);

  function toggleCollapse(id) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function openCreate(parentId = '') {
    setEditing(null);
    setForm({ ...emptyForm, parent_id: parentId ? String(parentId) : '' });
    setError('');
    setModalOpen(true);
  }

  function openEdit(dept) {
    setEditing(dept);
    setForm({
      code: dept.code,
      name: dept.name,
      parent_id: dept.parent_id ? String(dept.parent_id) : '',
      sort_order: dept.sort_order ?? 0,
      description: dept.description || '',
      is_active: dept.is_active ? 1 : 0,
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
        ...form,
        parent_id: form.parent_id ? Number(form.parent_id) : null,
        sort_order: Number(form.sort_order) || 0,
      };
      if (editing) {
        await api.updateDepartment(editing.id, payload);
        notify('Đã cập nhật khoa/phòng.');
      } else {
        await api.createDepartment(payload);
        notify('Đã thêm khoa/phòng mới.');
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(dept) {
    const nextActive = dept.is_active ? 0 : 1;
    try {
      await api.updateDepartment(dept.id, {
        code: dept.code,
        name: dept.name,
        parent_id: dept.parent_id || null,
        sort_order: dept.sort_order ?? 0,
        description: dept.description || null,
        is_active: nextActive,
      });
      notify(nextActive ? 'Đã kích hoạt khoa/phòng.' : 'Đã ngưng hoạt động khoa/phòng.');
      await onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function handleDelete(dept) {
    const ok = await askConfirm(`Xóa khoa/phòng "${dept.name}"?`, { title: 'Xác nhận xóa', confirmLabel: 'Xóa' });
    if (!ok) return;
    try {
      await api.deleteDepartment(dept.id);
      notify('Đã xóa khoa/phòng.');
      await onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function handleExportExcel() {
    const exportList = search.trim() ? visibleRows : flatTree;
    if (!exportList.length) {
      notify('Không có dữ liệu khoa/phòng để xuất.', 'error');
      return;
    }
    const XLSX = await import('xlsx');
    const byId = new Map(departments.map((d) => [d.id, d]));
    const rows = exportList.map((d, idx) => {
      const parent = d.parent_id ? byId.get(d.parent_id) : null;
      return {
        STT: idx + 1,
        'Mã khoa/phòng': d.code,
        'Tên khoa/phòng': d.name,
        'Cấp': (d.depth ?? 0) + 1,
        'Mã cấp trên': parent?.code || '',
        'Tên cấp trên': parent?.name || d.parent_name || '',
        'Thứ tự': d.sort_order ?? 0,
        'Mô tả': d.description || '',
        'Số nhân viên': d.employee_count ?? 0,
        'Trạng thái': d.is_active ? 'Hoạt động' : 'Ngưng dùng',
      };
    });
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [
      { wch: 6 },
      { wch: 16 },
      { wch: 28 },
      { wch: 6 },
      { wch: 16 },
      { wch: 24 },
      { wch: 8 },
      { wch: 30 },
      { wch: 12 },
      { wch: 12 },
    ];
    XLSX.utils.book_append_sheet(wb, ws, 'Khoa_Phong');
    const today = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `danh-sach-khoa-phong-${today}.xlsx`);
    notify(`Đã xuất ${rows.length} khoa/phòng ra file Excel.`);
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Khoa / Phòng</h1>
          <p className="page-desc">
            Cấu trúc phân cấp Chuyên khoa / Hệ → Khoa / Đơn vị → Phòng làm việc.
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn"
            onClick={handleExportExcel}
          >
            <Download size={15} />
            Xuất Excel
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => setImportOpen(true)}
          >
            <Upload size={15} />
            Import Excel
          </button>
          <button type="button" className="btn btn-primary" onClick={() => openCreate('')}>
            <Plus size={16} />
            Thêm khoa/phòng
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
              placeholder="Tìm theo mã hoặc tên khoa/phòng..."
            />
          </div>
          <button type="button" className="btn btn-sm" onClick={() => setCollapsed(new Set())}>
            Mở tất cả
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setCollapsed(new Set(departments.filter((d) => d.child_count > 0).map((d) => d.id)))}
          >
            Thu gọn
          </button>
        </div>

        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ width: 52, textAlign: 'center' }}>STT</th>
                <th>Tên khoa / phòng</th>
                <th>Mã</th>
                <th>Cấp</th>
                <th>Nhân sự</th>
                <th>Trạng thái</th>
                <th style={{ width: 162, textAlign: 'right' }}>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="empty-state">
                    Không tìm thấy khoa/phòng phù hợp.
                  </td>
                </tr>
              ) : (
                pagedRows.map((dept, index) => (
                  <tr key={dept.id} className="clickable-row" onClick={() => openEdit(dept)}>
                    <td style={{ textAlign: 'center', color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                      {(safePage - 1) * pageSize + index + 1}
                    </td>
                    <td>
                      <div className="tree-cell" style={{ paddingLeft: search ? 0 : dept.depth * 24 }}>
                        {!search && dept.hasChildren ? (
                          <button
                            type="button"
                            className="tree-toggle"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleCollapse(dept.id);
                            }}
                            aria-label="Mở/đóng nhánh"
                          >
                            {collapsed.has(dept.id) ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
                          </button>
                        ) : (
                          !search && <span className="tree-spacer" />
                        )}
                        <span style={{ fontWeight: dept.depth === 0 ? 700 : dept.depth === 1 ? 600 : 400 }}>
                          {dept.name}
                        </span>
                      </div>
                    </td>
                    <td>
                      <span className="code-pill">{dept.code}</span>
                    </td>
                    <td style={{ color: 'var(--text-muted)', fontSize: 12.5 }}>
                      {dept.depth === 0 ? 'Chuyên khoa' : dept.depth === 1 ? 'Khoa / Đơn vị' : 'Phòng / Bàn'}
                    </td>
                    <td>{dept.employee_count || 0}</td>
                    <td>
                      <span className={`badge ${dept.is_active ? 'badge-active' : 'badge-inactive'}`}>
                        {dept.is_active ? 'Hoạt động' : 'Tạm ngưng'}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                      <div className="row-actions" style={{ gap: 6 }}>
                        <label
                          className="switch switch-sm"
                          title={dept.is_active ? 'Ngưng hoạt động' : 'Kích hoạt'}
                          aria-label={dept.is_active ? 'Ngưng hoạt động' : 'Kích hoạt'}
                        >
                          <input
                            type="checkbox"
                            checked={Boolean(dept.is_active)}
                            onChange={() => handleToggleActive(dept)}
                          />
                          <span className="switch-track" />
                        </label>
                        <button
                          type="button"
                          className="icon-btn"
                          title="Thêm phòng cấp dưới"
                          onClick={() => openCreate(dept.id)}
                        >
                          <FolderPlus size={15} />
                        </button>
                        <button type="button" className="icon-btn" title="Sửa" onClick={() => openEdit(dept)}>
                          <Pencil size={15} />
                        </button>
                        {(() => {
                          const reasons = [];
                          if (dept.child_count > 0) reasons.push(`${dept.child_count} đơn vị con`);
                          if (dept.employee_count > 0) reasons.push(`${dept.employee_count} nhân viên`);
                          if (dept.user_count > 0) reasons.push(`${dept.user_count} tài khoản`);
                          const locked = reasons.length > 0;
                          return (
                            <button
                              type="button"
                              className="icon-btn danger"
                              disabled={locked}
                              title={locked ? `Không thể xóa: đang có ${reasons.join(', ')}` : 'Xóa'}
                              onClick={() => handleDelete(dept)}
                            >
                              <Trash2 size={15} />
                            </button>
                          );
                        })()}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Pagination
          totalItems={visibleRows.length}
          page={safePage}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />
      </div>

      {modalOpen && (
        <Modal
          title={editing ? 'Chỉnh sửa khoa/phòng' : 'Thêm khoa/phòng mới'}
          onClose={() => setModalOpen(false)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setModalOpen(false)}>
                Hủy
              </button>
              <button type="submit" form="dept-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Đang lưu...' : 'Lưu khoa/phòng'}
              </button>
            </>
          }
        >
          <form id="dept-form" onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {error && <div className="error-box">{error}</div>}
            <div className="form-grid-2">
              <div className="field">
                <label>Mã khoa/phòng<span className="req">*</span></label>
                <input
                  className="input"
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value })}
                  placeholder="Nhập mã khoa/phòng"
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
              <label>Tên khoa/phòng<span className="req">*</span></label>
              <input
                className="input"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Nhập tên khoa/phòng"
                required
              />
            </div>
            <div className="field">
              <label>Trực thuộc (cấp trên)</label>
              <select
                className="select"
                value={form.parent_id}
                onChange={(e) => setForm({ ...form, parent_id: e.target.value })}
              >
                <option value="">— Không (Cấp cao nhất / Chuyên khoa) —</option>
                {flatTree
                  .filter((d) => !editing || d.id !== editing.id)
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {'\u00A0'.repeat(d.depth * 3)}
                      {d.depth > 0 ? '└ ' : ''}
                      {d.name} ({d.code})
                    </option>
                  ))}
              </select>
            </div>
            <div className="field">
              <label>Ghi chú</label>
              <input
                className="input"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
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
      {importOpen && (
        <DepartmentImportDrawer
          departments={departments}
          onClose={() => setImportOpen(false)}
          onImported={onRefresh}
          notify={notify}
        />
      )}
    </div>
  );
}
