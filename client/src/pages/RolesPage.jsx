import { useCallback, useEffect, useMemo, useState } from 'react';
import { Building2, Lock, Save, Search } from 'lucide-react';
import { api } from '../api.js';

export default function RolesPage({ departments = [], onSaved, notify }) {
  const [roles, setRoles] = useState([]);
  const [catalog, setCatalog] = useState([]);
  const [matrix, setMatrix] = useState({});
  const [leadershipDeptIds, setLeadershipDeptIds] = useState([]);
  const [deptSearch, setDeptSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadMatrix = useCallback(async () => {
    try {
      const data = await api.getPermissionsMatrix();
      setRoles(data.roles || []);
      setCatalog(data.catalog || []);
      setMatrix(data.matrix || {});
      setLeadershipDeptIds(Array.isArray(data.leadershipDepartmentIds) ? data.leadershipDepartmentIds.map(Number) : []);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadMatrix();
  }, [loadMatrix]);

  const groupedCatalog = useMemo(() => {
    const groups = new Map();
    catalog.forEach((perm) => {
      if (!groups.has(perm.group)) groups.set(perm.group, []);
      groups.get(perm.group).push(perm);
    });
    return Array.from(groups.entries());
  }, [catalog]);

  function isLocked(roleKey, permKey) {
    return roleKey === 'admin' && (permKey === 'roles.manage' || permKey === 'users.manage');
  }

  function togglePerm(roleKey, permKey) {
    if (isLocked(roleKey, permKey)) return;
    setMatrix((prev) => ({
      ...prev,
      [roleKey]: {
        ...(prev[roleKey] || {}),
        [permKey]: !prev[roleKey]?.[permKey],
      },
    }));
  }

  const filteredDepts = useMemo(() => {
    const q = deptSearch.trim().toLowerCase();
    const list = departments.filter(
      (d) => !d.parent_id && !['LANH_DAO', 'LICH_HOP'].includes(String(d.code || '').toUpperCase())
    );
    if (!q) return list;
    return list.filter((d) => `${d.code} ${d.name}`.toLowerCase().includes(q));
  }, [departments, deptSearch]);

  function toggleLeadershipDept(deptId) {
    const id = Number(deptId);
    setLeadershipDeptIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function handleSave() {
    setSaving(true);
    try {
      await api.savePermissionsMatrix(matrix, leadershipDeptIds);
      await onSaved?.();
      notify('Đã lưu phân quyền cho các nhóm vai trò và phòng ban.');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Danh mục Phân quyền</h1>
          <p className="page-desc">
            Phân chi tiết quyền cho từng nhóm vai trò. Tài khoản tự đăng ký luôn mặc định vai trò <strong>Nhân viên</strong>.
          </p>
        </div>
        <button type="button" className="btn btn-primary" disabled={loading || saving} onClick={handleSave}>
          <Save size={15} />
          {saving ? 'Đang lưu...' : 'Lưu phân quyền'}
        </button>
      </div>

      <div className="panel">
        {loading ? (
          <div className="empty-state">Đang tải danh mục phân quyền...</div>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th style={{ width: 52, textAlign: 'center' }}>STT</th>
                  <th>Nhóm / Quyền chức năng</th>
                  {roles.map((r) => (
                    <th key={r.key} style={{ textAlign: 'center', minWidth: 150 }}>
                      <div>{r.label}</div>
                      <div style={{ fontSize: 11, fontWeight: 400, color: 'var(--text-muted)', marginTop: 2 }}>
                        {r.key === 'staff' ? 'Mặc định khi tự đăng ký' : r.desc}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(() => {
                  let stt = 0;
                  return groupedCatalog.flatMap(([groupName, perms]) => [
                    <tr key={`group-${groupName}`}>
                      <td
                        colSpan={2 + roles.length}
                        style={{
                          background: 'var(--primary-soft)',
                          fontWeight: 700,
                          fontSize: 12.5,
                          color: 'var(--primary-hover)',
                          padding: '8px 14px',
                        }}
                      >
                        {groupName}
                      </td>
                    </tr>,
                    ...perms.map((perm) => {
                      stt += 1;
                      return (
                        <tr key={perm.key}>
                          <td style={{ textAlign: 'center', color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                            {stt}
                          </td>
                          <td>
                            <div style={{ fontWeight: 600 }}>{perm.label}</div>
                            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                              <code>{perm.key}</code>
                            </div>
                          </td>
                          {roles.map((r) => {
                            const checked = Boolean(matrix[r.key]?.[perm.key]);
                            const locked = isLocked(r.key, perm.key);
                            return (
                              <td key={`${r.key}-${perm.key}`} style={{ textAlign: 'center' }}>
                                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                  <label
                                    className="switch switch-sm"
                                    aria-label={`${perm.label} — ${r.label}`}
                                    title={locked ? 'Quyền cốt lõi của Quản trị không thể tắt' : undefined}
                                    style={locked ? { opacity: 0.65, cursor: 'not-allowed' } : undefined}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      disabled={locked}
                                      onChange={() => togglePerm(r.key, perm.key)}
                                    />
                                    <span className="switch-track" />
                                  </label>
                                  {locked && <Lock size={12} color="var(--text-muted)" />}
                                </div>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    }),
                  ]);
                })()}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="panel" style={{ marginTop: 18 }}>
        <div className="toolbar" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Building2 size={18} color="var(--primary)" />
            <div>
              <div style={{ fontWeight: 700, fontSize: 14.5 }}>
                Phòng ban được phép xếp lịch Ban lãnh đạo &amp; Lịch họp
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Người dùng thuộc các phòng ban được bật bên dưới (hoặc có quyền <code>schedule.manage_leadership</code> ở ma trận trên) sẽ được xếp lịch nhóm <strong>Trực và ký giấy LĐ</strong> &amp; <strong>LỊCH HỌP</strong>.
              </div>
            </div>
          </div>
          <div className="search-wrap" style={{ minWidth: 240 }}>
            <Search size={15} className="search-icon" />
            <input
              className="input with-icon"
              value={deptSearch}
              onChange={(e) => setDeptSearch(e.target.value)}
              placeholder="Tìm mã hoặc tên phòng ban..."
            />
          </div>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))',
            gap: 10,
            padding: '4px 16px 16px',
          }}
        >
          {filteredDepts.map((d) => {
            const checked = leadershipDeptIds.includes(Number(d.id));
            return (
              <label
                key={d.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  padding: '10px 12px',
                  borderRadius: 8,
                  border: `1px solid ${checked ? 'var(--primary)' : 'var(--border)'}`,
                  background: checked ? '#f0fdfa' : '#fff',
                  cursor: 'pointer',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 13, color: 'var(--text)' }}>{d.name}</div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                    {d.code}
                    {d.parent_name ? ` · ${d.parent_name}` : ''}
                  </div>
                </div>
                <span className="switch switch-sm">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleLeadershipDept(d.id)}
                  />
                  <span className="switch-track" />
                </span>
              </label>
            );
          })}
          {filteredDepts.length === 0 && (
            <div className="empty-state" style={{ gridColumn: '1 / -1', padding: '18px 0' }}>
              Không tìm thấy phòng ban phù hợp.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
