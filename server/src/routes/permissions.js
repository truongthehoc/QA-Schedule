import { Router } from 'express';
import pool from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

export const ROLES = [
  { key: 'admin', label: 'Quản trị', desc: 'Toàn quyền quản trị hệ thống' },
  { key: 'khth', label: 'KHTH', desc: 'Kế hoạch tổng hợp — điều phối lịch toàn viện' },
  { key: 'manager', label: 'Quản lý khoa', desc: 'Quản lý lịch & nhân sự trong khoa' },
  { key: 'head_nurse', label: 'Điều dưỡng trưởng', desc: 'Điều phối lịch trực điều dưỡng/nhân sự' },
  { key: 'staff', label: 'Nhân viên', desc: 'Quyền mặc định thấp nhất khi tự đăng ký' },
];

export const PERMISSION_CATALOG = [
  { key: 'overview.view', group: 'Vận hành', label: 'Xem Tổng quan hệ thống' },
  { key: 'schedule.view', group: 'Vận hành', label: 'Xem Lịch làm việc toàn viện' },
  { key: 'schedule.manage', group: 'Vận hành', label: 'Xếp / chỉnh sửa Lịch trực' },
  { key: 'schedule.approve', group: 'Vận hành', label: 'Duyệt lịch làm việc' },
  { key: 'schedule_periods.manage', group: 'Vận hành', label: 'Mở / đóng & Quản lý kỳ xếp lịch' },
  { key: 'schedule.manage_leadership', group: 'Vận hành', label: 'Xếp lịch Ban lãnh đạo & Lịch họp' },
  { key: 'schedule.export_pdf', group: 'Vận hành', label: 'Xuất file lịch làm việc (PDF)' },
  { key: 'schedule.export_excel', group: 'Vận hành', label: 'Xuất file lịch làm việc (Excel)' },
  { key: 'slots.manage', group: 'Vận hành', label: 'Cấu hình Định biên vị trí' },
  { key: 'departments.manage', group: 'Danh mục tổ chức & nhân sự', label: 'Quản lý Khoa / Phòng & Import' },
  { key: 'job_titles.manage', group: 'Danh mục tổ chức & nhân sự', label: 'Quản lý Chức danh' },
  { key: 'employees.manage', group: 'Danh mục tổ chức & nhân sự', label: 'Quản lý Nhân viên & Import' },
  { key: 'shifts.manage', group: 'Thiết lập lịch', label: 'Quản lý Ca làm việc' },
  { key: 'users.manage', group: 'Hệ thống', label: 'Quản lý Người dùng & đổi vai trò' },
  { key: 'roles.manage', group: 'Hệ thống', label: 'Cấu hình Phân quyền vai trò' },
  { key: 'settings.manage', group: 'Hệ thống', label: 'Quản lý Cấu hình hệ thống' },
];

export const DEFAULT_ROLE_PERMISSIONS = {
  admin: PERMISSION_CATALOG.map((p) => p.key),
  khth: ['overview.view', 'schedule.view', 'schedule.manage', 'schedule.approve', 'schedule_periods.manage', 'schedule.manage_leadership', 'slots.manage', 'departments.manage', 'job_titles.manage', 'employees.manage', 'shifts.manage'],
  manager: ['overview.view', 'schedule.view', 'schedule.manage', 'slots.manage', 'departments.manage', 'employees.manage', 'shifts.manage'],
  head_nurse: ['overview.view', 'schedule.view', 'schedule.manage'],
  staff: ['overview.view', 'schedule.view'],
};

let ensured = false;

export async function ensurePermissionsTables() {
  if (ensured) return;

  // Ensure users.role supports 'khth' and 'head_nurse'
  try {
    await pool.query(
      `ALTER TABLE users MODIFY role ENUM('admin', 'khth', 'manager', 'head_nurse', 'staff') NOT NULL DEFAULT 'staff'`
    );
  } catch (err) {
    console.warn('Could not alter users.role enum (may already match):', err.message);
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS role_permissions (
      role VARCHAR(32) NOT NULL,
      permission_key VARCHAR(64) NOT NULL,
      allowed TINYINT(1) NOT NULL DEFAULT 0,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (role, permission_key)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS leadership_schedule_departments (
      department_id INT UNSIGNED NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (department_id),
      CONSTRAINT fk_lsd_department
        FOREIGN KEY (department_id) REFERENCES departments (id)
        ON DELETE CASCADE ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // Seed missing role/permission defaults idempotently (supports adding new roles like KHTH)
  for (const roleObj of ROLES) {
    const defaults = new Set(DEFAULT_ROLE_PERMISSIONS[roleObj.key] || []);
    for (const perm of PERMISSION_CATALOG) {
      await pool.query(
        `INSERT IGNORE INTO role_permissions (role, permission_key, allowed) VALUES (?, ?, ?)`,
        [roleObj.key, perm.key, defaults.has(perm.key) ? 1 : 0]
      );
    }
  }

  // Seed default leadership department grant for KHTH only if table is completely empty
  const [lsdCount] = await pool.query('SELECT COUNT(*) AS cnt FROM leadership_schedule_departments');
  if (Number(lsdCount[0]?.cnt || 0) === 0) {
    await pool.query(
      `INSERT IGNORE INTO leadership_schedule_departments (department_id)
       SELECT id FROM departments WHERE UPPER(code) = 'KHTH' LIMIT 1`
    );
  }

  ensured = true;
}

export async function getLeadershipAllowedDepartmentIds() {
  await ensurePermissionsTables();
  const [rows] = await pool.query('SELECT department_id FROM leadership_schedule_departments');
  return rows.map((r) => Number(r.department_id));
}

export async function getPermissionsForRole(role) {
  await ensurePermissionsTables();
  const [rows] = await pool.query(
    'SELECT permission_key FROM role_permissions WHERE role = ? AND allowed = 1',
    [role]
  );
  if (!rows.length && role === 'admin') {
    return DEFAULT_ROLE_PERMISSIONS.admin;
  }
  return rows.map((r) => r.permission_key);
}

router.get('/me', requireAuth, async (req, res) => {
  try {
    const [perms, leadershipDepartmentIds] = await Promise.all([
      getPermissionsForRole(req.user.role),
      getLeadershipAllowedDepartmentIds(),
    ]);
    return res.json({
      role: req.user.role,
      permissions: perms,
      leadershipDepartmentIds,
    });
  } catch (err) {
    console.error('GET /permissions/me error:', err);
    return res.status(500).json({ message: 'Không tải được quyền truy cập.' });
  }
});

router.get('/', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    await ensurePermissionsTables();
    const [[rows], [lsdRows]] = await Promise.all([
      pool.query('SELECT role, permission_key, allowed FROM role_permissions'),
      pool.query('SELECT department_id FROM leadership_schedule_departments'),
    ]);
    const matrix = {};
    ROLES.forEach((r) => {
      matrix[r.key] = {};
      PERMISSION_CATALOG.forEach((p) => {
        matrix[r.key][p.key] = false;
      });
    });
    rows.forEach((row) => {
      if (matrix[row.role] && row.permission_key in matrix[row.role]) {
        matrix[row.role][row.permission_key] = Boolean(row.allowed);
      }
    });
    // Safeguard admin lock
    matrix.admin['roles.manage'] = true;
    matrix.admin['users.manage'] = true;

    return res.json({
      roles: ROLES,
      catalog: PERMISSION_CATALOG,
      matrix,
      leadershipDepartmentIds: lsdRows.map((r) => Number(r.department_id)),
    });
  } catch (err) {
    console.error('GET /permissions error:', err);
    return res.status(500).json({ message: 'Không tải được danh mục phân quyền.' });
  }
});

router.put('/', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    await ensurePermissionsTables();
    const matrix = req.body?.matrix || {};
    const leadershipDepartmentIds = Array.isArray(req.body?.leadershipDepartmentIds)
      ? req.body.leadershipDepartmentIds
      : null;
    const validPerms = new Set(PERMISSION_CATALOG.map((p) => p.key));

    for (const roleObj of ROLES) {
      const rolePerms = matrix[roleObj.key];
      if (!rolePerms || typeof rolePerms !== 'object') continue;
      for (const permKey of validPerms) {
        let allowed = rolePerms[permKey] ? 1 : 0;
        // Never allow removing core admin management rights from admin role
        if (roleObj.key === 'admin' && (permKey === 'roles.manage' || permKey === 'users.manage')) {
          allowed = 1;
        }
        await pool.query(
          `INSERT INTO role_permissions (role, permission_key, allowed)
           VALUES (?, ?, ?)
           ON DUPLICATE KEY UPDATE allowed = VALUES(allowed)`,
          [roleObj.key, permKey, allowed]
        );
      }
    }

    if (leadershipDepartmentIds !== null) {
      const uniqueIds = [...new Set(leadershipDepartmentIds.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0))];
      await pool.query('DELETE FROM leadership_schedule_departments');
      for (const deptId of uniqueIds) {
        await pool.query(
          'INSERT IGNORE INTO leadership_schedule_departments (department_id) VALUES (?)',
          [deptId]
        );
      }
    }

    return res.json({ ok: true, message: 'Đã lưu phân quyền vai trò và phòng ban.' });
  } catch (err) {
    console.error('PUT /permissions error:', err);
    return res.status(500).json({ message: 'Không thể lưu phân quyền.' });
  }
});

export default router;
