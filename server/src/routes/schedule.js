import { Router } from 'express';
import pool from '../db.js';
import { getDescendantDepartmentIds, requireAuth } from '../middleware/auth.js';
import { getLeadershipAllowedDepartmentIds, getPermissionsForRole } from './permissions.js';
import { getActiveSchedulePeriod } from './schedulePeriods.js';

const router = Router();

const LEADERSHIP_DEPT_CODES = new Set(['LANH_DAO', 'LICH_HOP']);

function getDeptAncestors(deptId, deptById) {
  const chain = [];
  let current = deptById.get(Number(deptId));
  const visited = new Set();
  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    chain.push(current);
    current = current.parent_id ? deptById.get(Number(current.parent_id)) : null;
  }
  return chain;
}

async function getUserScheduleScope(reqUser) {
  if (reqUser.role === 'admin') {
    return {
      isAdmin: true,
      canManageSchedule: true,
      canApproveSchedule: true,
      canManageSlots: true,
      canManageLeadership: true,
      userDeptId: null,
      allowedDeptIds: null,
      deptById: null,
    };
  }

  const [[depts], [userRows], perms, leadershipDeptIds] = await Promise.all([
    pool.query('SELECT id, code, name, parent_id FROM departments'),
    pool.query(
      `SELECT COALESCE(e.primary_department_id, u.department_id) AS dept_id
       FROM users u
       LEFT JOIN employees e ON e.id = u.employee_id
       WHERE u.id = ? LIMIT 1`,
      [reqUser.id]
    ),
    getPermissionsForRole(reqUser.role),
    getLeadershipAllowedDepartmentIds(),
  ]);

  const deptById = new Map(depts.map((d) => [Number(d.id), d]));
  const permSet = new Set(perms);
  const leadershipDeptSet = new Set(leadershipDeptIds.map((id) => Number(id)));

  const userDeptId = userRows[0]?.dept_id ? Number(userRows[0].dept_id) : null;
  const allowedDeptIds = new Set(getDescendantDepartmentIds(userDeptId, depts));
  const userChain = userDeptId ? getDeptAncestors(userDeptId, deptById) : [];

  const hasRoleLeadershipPerm = permSet.has('schedule.manage_leadership');
  const hasDeptLeadershipGrant = userChain.some((d) => leadershipDeptSet.has(Number(d.id)));
  const canManageLeadership = hasRoleLeadershipPerm || hasDeptLeadershipGrant;

  return {
    isAdmin: false,
    canManageSchedule: permSet.has('schedule.manage') || canManageLeadership,
    canApproveSchedule: permSet.has('schedule.approve'),
    canManageSlots: permSet.has('slots.manage'),
    canManageLeadership,
    userDeptId,
    allowedDeptIds,
    deptById,
  };
}

function checkDepartmentWritePermission(scope, targetDepartmentId, { requireSlotManage = false } = {}) {
  if (scope.isAdmin) return { allowed: true };
  const targetId = Number(targetDepartmentId);
  const chain = getDeptAncestors(targetId, scope.deptById);
  const isLeadershipDept = chain.some((d) => LEADERSHIP_DEPT_CODES.has(String(d.code || '').toUpperCase()));

  if (isLeadershipDept) {
    if (!scope.canManageLeadership) {
      return {
        allowed: false,
        message: 'Bạn chưa được cấp quyền xếp lịch Ban lãnh đạo & Lịch họp (liên hệ Quản trị viên cấu hình trong mục Phân quyền).',
      };
    }
    return { allowed: true };
  }

  if (requireSlotManage && !scope.canManageSlots) {
    return {
      allowed: false,
      message: 'Vai trò của bạn chưa được cấp quyền cấu hình định biên vị trí.',
    };
  }

  if (!scope.canManageSchedule) {
    return {
      allowed: false,
      message: 'Vai trò của bạn chưa được cấp quyền xếp lịch.',
    };
  }

  if (!scope.userDeptId) {
    return {
      allowed: false,
      message: 'Tài khoản chưa được gắn khoa/phòng trực thuộc nên không thể xếp ca.',
    };
  }

  if (!scope.allowedDeptIds.has(targetId)) {
    return {
      allowed: false,
      message: 'Bạn chỉ được phép xếp ca cho khoa/phòng mà bạn trực thuộc.',
    };
  }

  return { allowed: true };
}

let tablesEnsured = false;

async function ensureScheduleTables() {
  if (tablesEnsured) return;

  // Ensure shifts table exists first in case schedule route is hit before /api/shifts
  await pool.query(`
    CREATE TABLE IF NOT EXISTS shifts (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      code VARCHAR(32) NOT NULL,
      name VARCHAR(150) NOT NULL,
      start_time CHAR(5) NOT NULL,
      end_time CHAR(5) NOT NULL,
      is_overnight TINYINT(1) NOT NULL DEFAULT 0,
      duration_minutes INT NOT NULL DEFAULT 0,
      shift_type ENUM('normal', 'on_call_night', 'on_call_noon', 'overtime') NOT NULL DEFAULT 'normal',
      color VARCHAR(16) NOT NULL DEFAULT '#FEF3C7',
      department_id INT UNSIGNED NULL,
      sort_order INT NOT NULL DEFAULT 0,
      note VARCHAR(255) NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uk_shifts_code (code)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS schedule_slots (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      department_id INT UNSIGNED NOT NULL,
      job_title_id INT UNSIGNED NULL,
      shift_id INT UNSIGNED NOT NULL,
      duty_name VARCHAR(150) NOT NULL,
      slot_kind ENUM('staff', 'note') NOT NULL DEFAULT 'staff',
      skip_conflict_check TINYINT(1) NOT NULL DEFAULT 0,
      headcount INT UNSIGNED NOT NULL DEFAULT 1,
      sort_order INT NOT NULL DEFAULT 0,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_slots_dept (department_id),
      KEY idx_slots_title (job_title_id),
      KEY idx_slots_shift (shift_id),
      CONSTRAINT fk_slots_dept FOREIGN KEY (department_id) REFERENCES departments (id) ON DELETE RESTRICT ON UPDATE CASCADE,
      CONSTRAINT fk_slots_title FOREIGN KEY (job_title_id) REFERENCES job_titles (id) ON DELETE RESTRICT ON UPDATE CASCADE,
      CONSTRAINT fk_slots_shift FOREIGN KEY (shift_id) REFERENCES shifts (id) ON DELETE RESTRICT ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // Safe schema upgrades for existing databases
  const [slotCols] = await pool.query('SHOW COLUMNS FROM schedule_slots');
  const slotColMap = new Map(slotCols.map((c) => [c.Field, c]));
  if (!slotColMap.has('slot_kind')) {
    await pool.query(
      `ALTER TABLE schedule_slots ADD COLUMN slot_kind ENUM('staff', 'note') NOT NULL DEFAULT 'staff' AFTER duty_name`
    );
  }
  if (!slotColMap.has('skip_conflict_check')) {
    await pool.query(
      `ALTER TABLE schedule_slots ADD COLUMN skip_conflict_check TINYINT(1) NOT NULL DEFAULT 0 AFTER slot_kind`
    );
  }
  if (slotColMap.get('job_title_id')?.Null === 'NO') {
    await pool.query(`ALTER TABLE schedule_slots MODIFY COLUMN job_title_id INT UNSIGNED NULL`);
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS assignments (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      work_date DATE NOT NULL,
      schedule_slot_id INT UNSIGNED NOT NULL,
      slot_index INT UNSIGNED NOT NULL DEFAULT 1,
      employee_id INT UNSIGNED NULL,
      note VARCHAR(255) NULL,
      approval_status ENUM('draft', 'pending', 'approved', 'rejected') NOT NULL DEFAULT 'draft',
      submitted_by INT UNSIGNED NULL,
      submitted_at TIMESTAMP NULL,
      approved_by INT UNSIGNED NULL,
      approved_at TIMESTAMP NULL,
      reject_reason VARCHAR(255) NULL,
      updated_by INT UNSIGNED NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uk_assignment_cell (work_date, schedule_slot_id, slot_index),
      KEY idx_assignments_date (work_date),
      KEY idx_assignments_emp (employee_id),
      KEY idx_assignments_status (approval_status),
      CONSTRAINT fk_assign_slot FOREIGN KEY (schedule_slot_id) REFERENCES schedule_slots (id) ON DELETE RESTRICT ON UPDATE CASCADE,
      CONSTRAINT fk_assign_emp FOREIGN KEY (employee_id) REFERENCES employees (id) ON DELETE RESTRICT ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  const [assignCols] = await pool.query('SHOW COLUMNS FROM assignments');
  const assignColMap = new Map(assignCols.map((c) => [c.Field, c]));
  if (assignColMap.get('employee_id')?.Null === 'NO') {
    await pool.query(`ALTER TABLE assignments MODIFY COLUMN employee_id INT UNSIGNED NULL`);
  }
  if (!assignColMap.has('approval_status')) {
    // Existing assignments before approval workflow stay visible as approved
    await pool.query(
      `ALTER TABLE assignments ADD COLUMN approval_status ENUM('draft', 'pending', 'approved', 'rejected') NOT NULL DEFAULT 'approved' AFTER note`
    );
  }
  if (!assignColMap.has('submitted_by')) {
    await pool.query(`ALTER TABLE assignments ADD COLUMN submitted_by INT UNSIGNED NULL AFTER approval_status`);
  }
  if (!assignColMap.has('submitted_at')) {
    await pool.query(`ALTER TABLE assignments ADD COLUMN submitted_at TIMESTAMP NULL AFTER submitted_by`);
  }
  if (!assignColMap.has('approved_by')) {
    await pool.query(`ALTER TABLE assignments ADD COLUMN approved_by INT UNSIGNED NULL AFTER submitted_at`);
  }
  if (!assignColMap.has('approved_at')) {
    await pool.query(`ALTER TABLE assignments ADD COLUMN approved_at TIMESTAMP NULL AFTER approved_by`);
  }
  if (!assignColMap.has('reject_reason')) {
    await pool.query(`ALTER TABLE assignments ADD COLUMN reject_reason VARCHAR(255) NULL AFTER approved_at`);
  }

  // Seed default Thuận Mỹ schedule slots if empty
  const [cnt] = await pool.query('SELECT COUNT(*) AS cnt FROM schedule_slots');
  if (Number(cnt[0]?.cnt || 0) === 0) {
    const [depts] = await pool.query('SELECT id, code FROM departments');
    const [titles] = await pool.query('SELECT id, code FROM job_titles');
    const [shifts] = await pool.query('SELECT id, code FROM shifts');

    const deptMap = new Map(depts.map((d) => [String(d.code).toUpperCase(), d.id]));
    const titleMap = new Map(titles.map((t) => [String(t.code).toUpperCase(), t.id]));
    const shiftMap = new Map(shifts.map((s) => [String(s.code).toUpperCase(), s.id]));

    const seedRows = [
      // Ngoại khoa
      ['PK_NGOAI',     'BS',   'HC_SANG_DAI', 'PK Ngoại',           1, 1],
      ['PK_NGOAI',     'BS',   'HC_CHIEU',    'PK Ngoại',           1, 2],
      ['KHOA_NGOAI',   'BS',   'TRUC_DEM',    'Trực đêm',           1, 3],
      ['KHOA_NGOAI',   'DD',   'TRUC_DEM',    'Trực trại nội trú',  2, 4],
      ['KHOA_NGOAI',   'DD',   'TRUC_DEM',    'Trực phòng mổ',      1, 5],
      ['KHOA_NGOAI',   'DD',   'TRUC_DEM',    'Trực hậu phẫu',      1, 6],
      ['KHOA_NGOAI',   'BS',   'HC_NGAY',     'Hành chính',         2, 7],
      // GMHS
      ['KHOA_GMHS',    'DD',   'TRUC_DEM',    'Trực đêm',           2, 8],
      ['KHOA_GMHS',    'BS',   'HC_NGAY',     'Bác sĩ',             2, 9],
      // Sản khoa
      ['P_SAN_015',    'BS',   'HC_NGAY',     'PK Sản 015',         1, 10],
      ['P_SAN_016',    'BS',   'HC_NGAY',     'PK Sản 016',         1, 11],
      ['KHOA_SAN',     'BS',   'TRUC_DEM',    'Trực đêm (BS)',      2, 12],
      ['KHOA_SAN',     'HS',   'TRUC_DEM',    'Trực (Hộ sinh)',     2, 13],
      ['KHOA_SAN',     'BS',   'HC_NGAY',     'Bác sĩ',             2, 14],
      ['KHOA_SAN_VIP', 'DD',   'TRUC_DEM',    'Trực đêm (ĐD)',      2, 15],
      // Xét nghiệm
      ['KHOA_XN',      'KTV',  'TRUC_DEM',    'Trực đêm (KTV)',     1, 16],
      ['KHOA_XN',      'KTV',  'XN_16_19',    '16h–19h (KTV)',      1, 17],
      ['KHOA_XN',      'BS',   'HC_NGAY',     'HC ký KQ',           1, 18],
      ['KHOA_XN',      'CNXN', 'HC_NGAY',     'HC ký KQ',           1, 19],
      ['KHOA_XN',      'KTV',  'HC_NGAY',     'Lấy máu',            1, 20],
      // Chẩn đoán hình ảnh
      ['P_SA_26',      'BS',   'HC_SANG',     'Siêu âm 26',         1, 21],
      ['P_SA_26',      'BS',   'HC_CHIEU',    'Siêu âm 26',         1, 22],
      ['KHOA_CDHA',    'KTV',  'TRUC_DEM',    'Trực đêm (KTV)',     1, 23],
      // Nhi khoa
      ['PK_NHI_SS',    'BS',   'TRUC_DEM',    'Trực đêm (BS)',      1, 24],
      ['PK_NHI_SS',    'BS',   'TRUC_TRUA',   'Trực trưa (BS)',     1, 25],
      ['PK_NHI_SS',    'DD',   'TRUC_DEM',    'Trực (ĐD)',          2, 26],
      ['PK_NHI_SS',    'BS',   'HC_NGAY',     'PK Nhi (BS)',        1, 27],
      // Nội khoa
      ['P_VIP_004',    'BS',   'VIP_SOM',     'PK. VIP 004',        1, 28],
      ['P_VIP_004',    'BS',   'HC_SANG',     'PK. VIP 004',        1, 29],
      ['P_VIP_004',    'BS',   'VIP_TOI',     'PK. VIP 004',        1, 30],
      ['P_NOI_101',    'BS',   'HC_SANG',     'PK.101',             1, 31],
      ['P_NOI_101',    'BS',   'HC_CHIEU',    'PK.101',             1, 32],
      ['KHOA_NOI',     'BS',   'TRUC_DEM',    'Trực đêm (BS)',      1, 33],
      ['KHOA_NOI',     'DD',   'TRUC_DEM',    'Trực đêm (ĐD)',      2, 34],
      // Cấp cứu
      ['CAPCUU',       'BS',   'TRUC_DEM',    'Trực đêm (BS)',      1, 35],
      ['CAPCUU',       'DD',   'TRUC_DEM',    'Trực đêm (ĐD)',      5, 36],
      ['CAPCUU',       'BS',   'TRUC_TRUA',   'Trực trưa (BS)',     1, 37],
      ['CAPCUU',       'BS',   'HC_SANG',     'Bác sĩ',             1, 38],
      ['CAPCUU',       'BS',   'HC_CHIEU',    'Bác sĩ',             1, 39],
      ['CAPCUU',       'BS',   'HC_NGAY',     'Bác sĩ',             1, 40],
    ];

    for (const [dCode, tCode, sCode, dutyName, headcount, sortOrder] of seedRows) {
      const dId = deptMap.get(dCode);
      const tId = titleMap.get(tCode);
      const sId = shiftMap.get(sCode);
      if (!dId || !tId || !sId) continue;
      await pool.query(
        `INSERT INTO schedule_slots (department_id, job_title_id, shift_id, duty_name, headcount, sort_order)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [dId, tId, sId, dutyName, headcount, sortOrder]
      );
    }
  }

  // Ensure leadership, meeting, and KHTH departments/slots exist and appear at the top (idempotent)
  await pool.query(
    `INSERT IGNORE INTO departments (code, name, parent_id, sort_order, description) VALUES
      ('LANH_DAO', 'Trực và ký giấy LĐ',      NULL, -2, 'Lịch làm việc, ký giấy và trực lãnh đạo'),
      ('LICH_HOP', 'LỊCH HỌP',                NULL, -1, 'Lịch họp Sáng / Chiều dạng ghi chú tự do'),
      ('KHTH',     'Phòng Kế hoạch Tổng hợp', NULL, 10, 'Đơn vị quản lý lịch trực Ban lãnh đạo và Lịch họp')`
  );
  await pool.query(`UPDATE departments SET sort_order = -2 WHERE code = 'LANH_DAO' AND sort_order > -2`);
  await pool.query(`UPDATE departments SET sort_order = -1 WHERE code = 'LICH_HOP' AND sort_order > -1`);
  {
    const [depts] = await pool.query('SELECT id, code FROM departments');
    const [titles] = await pool.query('SELECT id, code FROM job_titles');
    const [shifts] = await pool.query('SELECT id, code FROM shifts');
    const deptMap = new Map(depts.map((d) => [String(d.code).toUpperCase(), d.id]));
    const titleMap = new Map(titles.map((t) => [String(t.code).toUpperCase(), t.id]));
    const shiftMap = new Map(shifts.map((s) => [String(s.code).toUpperCase(), s.id]));

    const leadershipRows = [
      // [deptCode, titleCode (null for note), shiftCode, dutyName, slotKind, skipConflict, headcount, sortOrder]
      ['LANH_DAO', 'BS', 'HC_NGAY',  'Lịch làm việc GM',               'staff', 1, 1, -8],
      ['LANH_DAO', 'BS', 'HC_NGAY',  'Lịch làm việc MD',               'staff', 1, 1, -7],
      ['LANH_DAO', 'BS', 'HC_NGAY',  'Lịch làm việc Trưởng phòng KHTH','staff', 1, 1, -6],
      ['LANH_DAO', 'BS', 'TRUC_DEM', 'Trực Lãnh Đạo',                  'staff', 1, 1, -5],
      ['LANH_DAO', 'BS', 'TRUC_DEM', 'Trực Trưởng tua',                'staff', 1, 1, -4],
      ['LANH_DAO', 'DD', 'TRUC_DEM', 'Điều dưỡng trưởng tua',          'staff', 1, 1, -3],
      ['LICH_HOP', null, 'HC_SANG',  'Sáng',                           'note',  1, 1, -2],
      ['LICH_HOP', null, 'HC_CHIEU', 'Chiều',                          'note',  1, 1, -1],
    ];

    for (const [dCode, tCode, sCode, dutyName, slotKind, skipConflict, headcount, sortOrder] of leadershipRows) {
      const dId = deptMap.get(dCode);
      const tId = tCode ? titleMap.get(tCode) : null;
      const sId = shiftMap.get(sCode);
      if (!dId || !sId || (tCode && !tId)) continue;
      const [exists] = await pool.query(
        'SELECT id, sort_order FROM schedule_slots WHERE department_id = ? AND duty_name = ? LIMIT 1',
        [dId, dutyName]
      );
      if (exists.length === 0) {
        await pool.query(
          `INSERT INTO schedule_slots (department_id, job_title_id, shift_id, duty_name, slot_kind, skip_conflict_check, headcount, sort_order)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [dId, tId, sId, dutyName, slotKind, skipConflict, headcount, sortOrder]
        );
      } else if (Number(exists[0].sort_order) >= 0) {
        await pool.query('UPDATE schedule_slots SET sort_order = ? WHERE id = ?', [sortOrder, exists[0].id]);
      }
    }
  }

  // Ensure "Bác sĩ hợp tác" job title & sample employees exist (idempotent)
  await pool.query(
    `INSERT INTO job_titles (code, name, color, sort_order)
     SELECT 'BSHT', 'Bác sĩ hợp tác', '#0E7490', 6
     FROM DUAL
     WHERE NOT EXISTS (
       SELECT 1 FROM job_titles WHERE code = 'BSHT' OR LOWER(TRIM(name)) = 'bác sĩ hợp tác'
     )`
  );
  {
    const [htRows] = await pool.query(
      `SELECT id FROM job_titles WHERE code = 'BSHT' OR LOWER(TRIM(name)) = 'bác sĩ hợp tác' LIMIT 1`
    );
    const htId = htRows[0]?.id;
    if (htId) {
      const [depts] = await pool.query(`SELECT id, code FROM departments WHERE code IN ('KHOA_NGOAI', 'KHOA_SAN')`);
      const deptByCode = new Map(depts.map((d) => [String(d.code).toUpperCase(), d.id]));
      const ngoaiId = deptByCode.get('KHOA_NGOAI');
      const sanId = deptByCode.get('KHOA_SAN');
      if (ngoaiId) {
        await pool.query(
          `INSERT IGNORE INTO employees (code, full_name, short_name, job_title_id, primary_department_id, phone, email)
           VALUES ('NV013', 'Nguyễn Minh Khôi', 'BS Khôi (HT)', ?, ?, '0901234013', 'khoi.nm@thuanmy.vn')`,
          [htId, ngoaiId]
        );
      }
      if (sanId) {
        await pool.query(
          `INSERT IGNORE INTO employees (code, full_name, short_name, job_title_id, primary_department_id, phone, email)
           VALUES ('NV014', 'Trần Quốc Hưng', 'BS Hưng (HT)', ?, ?, '0901234014', 'hung.tq@thuanmy.vn')`,
          [htId, sanId]
        );
      }
    }
  }

  tablesEnsured = true;
}

// Slots CRUD
router.get('/slots', requireAuth, async (req, res) => {
  try {
    await ensureScheduleTables();
    const [rows] = await pool.query(`
      SELECT sl.*,
             d.name AS department_name, d.code AS department_code, d.parent_id AS parent_department_id,
             p.name AS parent_department_name, p.parent_id AS grandparent_department_id,
             gp.name AS grandparent_department_name,
             jt.code AS job_title_code, jt.name AS job_title_name, jt.color AS job_title_color,
             sh.code AS shift_code, sh.name AS shift_name, sh.start_time, sh.end_time,
             sh.is_overnight, sh.shift_type, sh.color AS shift_color,
             (SELECT COUNT(*) FROM assignments a WHERE a.schedule_slot_id = sl.id) AS assignment_count
      FROM schedule_slots sl
      JOIN departments d ON d.id = sl.department_id
      LEFT JOIN departments p ON p.id = d.parent_id
      LEFT JOIN departments gp ON gp.id = p.parent_id
      LEFT JOIN job_titles jt ON jt.id = sl.job_title_id
      JOIN shifts sh ON sh.id = sl.shift_id
      ORDER BY sl.sort_order ASC, sl.id ASC
    `);
    return res.json(rows);
  } catch (err) {
    console.error('GET /schedule/slots error:', err);
    return res.status(500).json({ message: 'Không tải được cấu hình định biên.' });
  }
});

router.post('/slots', requireAuth, async (req, res) => {
  try {
    await ensureScheduleTables();
    const {
      department_id,
      job_title_id = null,
      shift_id,
      duty_name,
      slot_kind = 'staff',
      skip_conflict_check = 0,
      headcount = 1,
      sort_order = 0,
      is_active = 1,
    } = req.body || {};
    const kind = slot_kind === 'note' ? 'note' : 'staff';
    if (!department_id || !shift_id || !duty_name?.trim() || (kind === 'staff' && !job_title_id)) {
      return res.status(400).json({ message: 'Vui lòng nhập đầy đủ khoa/phòng, chức danh (nếu phân nhân viên), ca và tên nhiệm vụ.' });
    }
    const scope = await getUserScheduleScope(req.user);
    const perm = checkDepartmentWritePermission(scope, department_id, { requireSlotManage: true });
    if (!perm.allowed) {
      return res.status(403).json({ message: perm.message });
    }
    const [result] = await pool.query(
      `INSERT INTO schedule_slots (department_id, job_title_id, shift_id, duty_name, slot_kind, skip_conflict_check, headcount, sort_order, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        Number(department_id),
        kind === 'note' ? (job_title_id ? Number(job_title_id) : null) : Number(job_title_id),
        Number(shift_id),
        duty_name.trim(),
        kind,
        kind === 'note' || skip_conflict_check ? 1 : 0,
        Math.max(1, Number(headcount) || 1),
        Number(sort_order) || 0,
        is_active ? 1 : 0,
      ]
    );
    const [rows] = await pool.query('SELECT * FROM schedule_slots WHERE id = ?', [result.insertId]);
    return res.status(201).json(rows[0]);
  } catch (err) {
    console.error('POST /schedule/slots error:', err);
    return res.status(500).json({ message: 'Không thể thêm vị trí phân ca.' });
  }
});

router.put('/slots/:id', requireAuth, async (req, res) => {
  try {
    await ensureScheduleTables();
    const id = Number(req.params.id);
    const {
      department_id,
      job_title_id = null,
      shift_id,
      duty_name,
      slot_kind = 'staff',
      skip_conflict_check = 0,
      headcount = 1,
      sort_order = 0,
      is_active = 1,
    } = req.body || {};
    const kind = slot_kind === 'note' ? 'note' : 'staff';
    if (!department_id || !shift_id || !duty_name?.trim() || (kind === 'staff' && !job_title_id)) {
      return res.status(400).json({ message: 'Vui lòng nhập đầy đủ khoa/phòng, chức danh (nếu phân nhân viên), ca và tên nhiệm vụ.' });
    }
    const [existingRows] = await pool.query('SELECT department_id FROM schedule_slots WHERE id = ?', [id]);
    if (!existingRows[0]) return res.status(404).json({ message: 'Không tìm thấy vị trí phân ca.' });
    const scope = await getUserScheduleScope(req.user);
    const permOld = checkDepartmentWritePermission(scope, existingRows[0].department_id, { requireSlotManage: true });
    if (!permOld.allowed) {
      return res.status(403).json({ message: permOld.message });
    }
    const permNew = checkDepartmentWritePermission(scope, department_id, { requireSlotManage: true });
    if (!permNew.allowed) {
      return res.status(403).json({ message: permNew.message });
    }
    await pool.query(
      `UPDATE schedule_slots
       SET department_id = ?, job_title_id = ?, shift_id = ?, duty_name = ?, slot_kind = ?, skip_conflict_check = ?, headcount = ?, sort_order = ?, is_active = ?
       WHERE id = ?`,
      [
        Number(department_id),
        kind === 'note' ? (job_title_id ? Number(job_title_id) : null) : Number(job_title_id),
        Number(shift_id),
        duty_name.trim(),
        kind,
        kind === 'note' || skip_conflict_check ? 1 : 0,
        Math.max(1, Number(headcount) || 1),
        Number(sort_order) || 0,
        is_active ? 1 : 0,
        id,
      ]
    );
    const [rows] = await pool.query('SELECT * FROM schedule_slots WHERE id = ?', [id]);
    if (!rows[0]) return res.status(404).json({ message: 'Không tìm thấy vị trí phân ca.' });
    return res.json(rows[0]);
  } catch (err) {
    console.error('PUT /schedule/slots/:id error:', err);
    return res.status(500).json({ message: 'Không thể cập nhật vị trí phân ca.' });
  }
});

router.delete('/slots/:id', requireAuth, async (req, res) => {
  try {
    await ensureScheduleTables();
    const id = Number(req.params.id);
    const [existingRows] = await pool.query('SELECT department_id FROM schedule_slots WHERE id = ?', [id]);
    if (!existingRows[0]) return res.status(404).json({ message: 'Không tìm thấy vị trí phân ca.' });
    const scope = await getUserScheduleScope(req.user);
    const perm = checkDepartmentWritePermission(scope, existingRows[0].department_id);
    if (!perm.allowed) {
      return res.status(403).json({ message: perm.message });
    }
    const [used] = await pool.query('SELECT COUNT(*) AS cnt FROM assignments WHERE schedule_slot_id = ?', [id]);
    if (Number(used[0]?.cnt || 0) > 0) {
      return res.status(409).json({ message: 'Không thể xóa vì vị trí này đã có dữ liệu phân ca.' });
    }
    await pool.query('DELETE FROM schedule_slots WHERE id = ?', [id]);
    return res.json({ message: 'Đã xóa vị trí phân ca.' });
  } catch (err) {
    console.error('DELETE /schedule/slots/:id error:', err);
    return res.status(500).json({ message: 'Không thể xóa vị trí phân ca.' });
  }
});

// Assignments
router.get('/assignments', requireAuth, async (req, res) => {
  try {
    await ensureScheduleTables();
    const { start, end, approved_only } = req.query;
    if (!start || !end) {
      return res.status(400).json({ message: 'Thiếu khoảng ngày start/end.' });
    }
    const wantApprovedOnly = approved_only === '1' || approved_only === 'true';
    const scope = await getUserScheduleScope(req.user);

    const [rows] = await pool.query(
      `SELECT a.id, DATE_FORMAT(a.work_date, '%Y-%m-%d') AS work_date,
              a.schedule_slot_id, a.slot_index, a.employee_id, a.note,
              a.approval_status, a.submitted_by, a.submitted_at,
              a.approved_by, a.approved_at, a.reject_reason,
              sl.department_id AS slot_department_id,
              sub_u.full_name AS submitted_by_name,
              app_u.full_name AS approved_by_name,
              e.full_name AS employee_name, e.code AS employee_code,
              e.phone AS employee_phone, e.email AS employee_email,
              d.name AS employee_department_name,
              jt.code AS job_title_code, jt.name AS job_title_name, jt.color AS job_title_color
       FROM assignments a
       JOIN schedule_slots sl ON sl.id = a.schedule_slot_id
       LEFT JOIN employees e ON e.id = a.employee_id
       LEFT JOIN job_titles jt ON jt.id = e.job_title_id
       LEFT JOIN departments d ON d.id = e.primary_department_id
       LEFT JOIN users sub_u ON sub_u.id = a.submitted_by
       LEFT JOIN users app_u ON app_u.id = a.approved_by
       WHERE a.work_date BETWEEN ? AND ?
       ${wantApprovedOnly ? "AND a.approval_status = 'approved'" : ''}`,
      [start, end]
    );

    if (wantApprovedOnly || scope.isAdmin || scope.canApproveSchedule) {
      return res.json(rows);
    }

    if (!scope.canManageSchedule) {
      return res.json(rows.filter((r) => r.approval_status === 'approved'));
    }

    // Department managers see all statuses for their allowed departments, only approved elsewhere
    return res.json(
      rows.filter(
        (r) =>
          r.approval_status === 'approved' ||
          checkDepartmentWritePermission(scope, r.slot_department_id).allowed
      )
    );
  } catch (err) {
    console.error('GET /schedule/assignments error:', err);
    return res.status(500).json({ message: 'Không tải được dữ liệu phân ca.' });
  }
});

router.put('/assignments', requireAuth, async (req, res) => {
  try {
    await ensureScheduleTables();
    const { work_date, schedule_slot_id, slot_index = 1, employee_id = null, note = null } = req.body || {};
    if (!work_date || !schedule_slot_id) {
      return res.status(400).json({ message: 'Thiếu ngày hoặc vị trí phân ca.' });
    }
    const [slotRows] = await pool.query('SELECT department_id FROM schedule_slots WHERE id = ?', [Number(schedule_slot_id)]);
    if (!slotRows[0]) {
      return res.status(404).json({ message: 'Không tìm thấy vị trí phân ca.' });
    }
    const scope = await getUserScheduleScope(req.user);
    const perm = checkDepartmentWritePermission(scope, slotRows[0].department_id);
    if (!perm.allowed) {
      return res.status(403).json({ message: perm.message });
    }
    const idx = Math.max(1, Number(slot_index) || 1);
    const cleanNote = typeof note === 'string' ? note.trim() : '';
    const empId = employee_id ? Number(employee_id) : null;

    const [existingRows] = await pool.query(
      'SELECT id, approval_status FROM assignments WHERE work_date = ? AND schedule_slot_id = ? AND slot_index = ? LIMIT 1',
      [work_date, Number(schedule_slot_id), idx]
    );
    const existingStatus = existingRows[0]?.approval_status;
    if (existingStatus === 'pending') {
      return res.status(409).json({
        message: 'Lịch đang chờ duyệt (đã gửi duyệt) nên không thể chỉnh sửa hoặc xóa.',
      });
    }
    if (existingStatus === 'approved') {
      return res.status(409).json({
        message: 'Lịch đã được duyệt nên không thể chỉnh sửa hoặc xóa.',
      });
    }

    if (!empId && !cleanNote) {
      await pool.query(
        'DELETE FROM assignments WHERE work_date = ? AND schedule_slot_id = ? AND slot_index = ?',
        [work_date, Number(schedule_slot_id), idx]
      );
      return res.json({ cleared: true });
    }

    await pool.query(
      `INSERT INTO assignments (
         work_date, schedule_slot_id, slot_index, employee_id, note,
         approval_status, submitted_by, submitted_at, approved_by, approved_at, reject_reason, updated_by
       )
       VALUES (?, ?, ?, ?, ?, 'draft', NULL, NULL, NULL, NULL, NULL, ?)
       ON DUPLICATE KEY UPDATE
         employee_id = VALUES(employee_id),
         note = VALUES(note),
         approval_status = 'draft',
         submitted_by = NULL,
         submitted_at = NULL,
         approved_by = NULL,
         approved_at = NULL,
         reject_reason = NULL,
         updated_by = VALUES(updated_by)`,
      [work_date, Number(schedule_slot_id), idx, empId, cleanNote || null, req.user.id]
    );
    return res.json({ ok: true, approval_status: 'draft' });
  } catch (err) {
    console.error('PUT /schedule/assignments error:', err);
    return res.status(500).json({ message: 'Không lưu được phân ca.' });
  }
});

router.post('/copy-week', requireAuth, async (req, res) => {
  try {
    await ensureScheduleTables();
    const { from_start, to_start } = req.body || {};
    if (!from_start || !to_start) {
      return res.status(400).json({ message: 'Thiếu ngày bắt đầu tuần nguồn/đích.' });
    }

    const fromDate = new Date(`${from_start}T00:00:00`);
    const toDate = new Date(`${to_start}T00:00:00`);
    const fromEnd = new Date(fromDate);
    fromEnd.setDate(fromEnd.getDate() + 6);
    const fmt = (d) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

    const [sourceRows] = await pool.query(
      `SELECT DATE_FORMAT(a.work_date, '%Y-%m-%d') AS work_date, a.schedule_slot_id, a.slot_index, a.employee_id, a.note,
              sl.department_id
       FROM assignments a
       JOIN schedule_slots sl ON sl.id = a.schedule_slot_id
       WHERE a.work_date BETWEEN ? AND ?`,
      [fmt(fromDate), fmt(fromEnd)]
    );

    const scope = await getUserScheduleScope(req.user);
    const allowedRows = sourceRows.filter((row) => checkDepartmentWritePermission(scope, row.department_id).allowed);
    if (sourceRows.length > 0 && allowedRows.length === 0) {
      return res.status(403).json({
        message: 'Bạn không có quyền sao chép lịch của các khoa/phòng trong tuần trước.',
      });
    }

    let copied = 0;
    let skipped = 0;
    for (const row of allowedRows) {
      const src = new Date(`${row.work_date}T00:00:00`);
      const offsetDays = Math.round((src - fromDate) / 86400000);
      const target = new Date(toDate);
      target.setDate(target.getDate() + offsetDays);
      const targetStr = fmt(target);

      const [existingTarget] = await pool.query(
        'SELECT approval_status FROM assignments WHERE work_date = ? AND schedule_slot_id = ? AND slot_index = ? LIMIT 1',
        [targetStr, row.schedule_slot_id, row.slot_index]
      );
      if (existingTarget[0] && ['pending', 'approved'].includes(existingTarget[0].approval_status)) {
        skipped += 1;
        continue;
      }

      await pool.query(
        `INSERT INTO assignments (
           work_date, schedule_slot_id, slot_index, employee_id, note,
           approval_status, submitted_by, submitted_at, approved_by, approved_at, reject_reason, updated_by
         )
         VALUES (?, ?, ?, ?, ?, 'draft', NULL, NULL, NULL, NULL, NULL, ?)
         ON DUPLICATE KEY UPDATE
           employee_id = VALUES(employee_id),
           note = VALUES(note),
           approval_status = 'draft',
           submitted_by = NULL,
           submitted_at = NULL,
           approved_by = NULL,
           approved_at = NULL,
           reject_reason = NULL,
           updated_by = VALUES(updated_by)`,
        [targetStr, row.schedule_slot_id, row.slot_index, row.employee_id, row.note, req.user.id]
      );
      copied += 1;
    }

    return res.json({ copied, skipped });
  } catch (err) {
    console.error('POST /schedule/copy-week error:', err);
    return res.status(500).json({ message: 'Không thể sao chép lịch tuần.' });
  }
});

// Approval workflow
function getRootDeptIdFromMap(deptId, deptById) {
  let current = deptById.get(Number(deptId));
  const visited = new Set();
  while (current && current.parent_id && !visited.has(current.id)) {
    visited.add(current.id);
    const parent = deptById.get(Number(current.parent_id));
    if (!parent) break;
    current = parent;
  }
  return current ? Number(current.id) : Number(deptId);
}

router.get('/approvals', requireAuth, async (req, res) => {
  try {
    await ensureScheduleTables();
    const scope = await getUserScheduleScope(req.user);
    if (!scope.isAdmin && !scope.canApproveSchedule) {
      return res.status(403).json({ message: 'Bạn chưa được cấp quyền duyệt lịch làm việc.' });
    }

    const { start, end } = req.query;
    const params = [];
    let dateFilter = '';
    if (start && end) {
      dateFilter = 'AND a.work_date BETWEEN ? AND ?';
      params.push(start, end);
    }

    const [[depts], [rows]] = await Promise.all([
      pool.query('SELECT id, code, name, parent_id FROM departments'),
      pool.query(
        `SELECT a.id, DATE_FORMAT(a.work_date, '%Y-%m-%d') AS work_date,
                a.schedule_slot_id, a.slot_index, a.employee_id, a.note,
                a.approval_status, a.submitted_by, a.submitted_at, a.reject_reason,
                sl.department_id, sl.duty_name, sl.slot_kind,
                d.name AS department_name,
                sh.start_time, sh.end_time, sh.name AS shift_name,
                e.full_name AS employee_name, e.code AS employee_code,
                jt.code AS job_title_code, jt.color AS job_title_color,
                sub_u.full_name AS submitted_by_name
         FROM assignments a
         JOIN schedule_slots sl ON sl.id = a.schedule_slot_id
         JOIN departments d ON d.id = sl.department_id
         JOIN shifts sh ON sh.id = sl.shift_id
         LEFT JOIN employees e ON e.id = a.employee_id
         LEFT JOIN job_titles jt ON jt.id = e.job_title_id
         LEFT JOIN users sub_u ON sub_u.id = a.submitted_by
         WHERE a.approval_status = 'pending' ${dateFilter}
         ORDER BY a.work_date ASC, sl.sort_order ASC, a.slot_index ASC`,
        params
      ),
    ]);

    const deptById = new Map(depts.map((d) => [Number(d.id), d]));
    const groups = new Map();
    for (const row of rows) {
      const rootId = getRootDeptIdFromMap(row.department_id, deptById);
      const rootDept = deptById.get(rootId);
      if (!groups.has(rootId)) {
        groups.set(rootId, {
          root_department_id: rootId,
          root_department_name: rootDept?.name || row.department_name,
          count: 0,
          min_date: row.work_date,
          max_date: row.work_date,
          submitted_by_names: new Set(),
          latest_submitted_at: row.submitted_at,
          items: [],
        });
      }
      const g = groups.get(rootId);
      g.count += 1;
      if (row.work_date < g.min_date) g.min_date = row.work_date;
      if (row.work_date > g.max_date) g.max_date = row.work_date;
      if (row.submitted_by_name) g.submitted_by_names.add(row.submitted_by_name);
      if (row.submitted_at && (!g.latest_submitted_at || new Date(row.submitted_at) > new Date(g.latest_submitted_at))) {
        g.latest_submitted_at = row.submitted_at;
      }
      g.items.push(row);
    }

    const result = Array.from(groups.values()).map((g) => ({
      root_department_id: g.root_department_id,
      root_department_name: g.root_department_name,
      count: g.count,
      min_date: g.min_date,
      max_date: g.max_date,
      submitted_by_name: Array.from(g.submitted_by_names).join(', ') || '—',
      submitted_at: g.latest_submitted_at,
      items: g.items,
    }));

    return res.json(result);
  } catch (err) {
    console.error('GET /schedule/approvals error:', err);
    return res.status(500).json({ message: 'Không tải được danh sách lịch chờ duyệt.' });
  }
});

router.post('/submit', requireAuth, async (req, res) => {
  try {
    await ensureScheduleTables();
    const { start, end, department_id = null } = req.body || {};
    if (!start || !end) {
      return res.status(400).json({ message: 'Thiếu khoảng ngày start/end.' });
    }

    const activePeriod = await getActiveSchedulePeriod();
    if (!activePeriod) {
      return res.status(403).json({
        message: 'Hiện không có kỳ xếp lịch nào đang mở. Bạn chỉ có thể xếp và lưu lịch nháp.',
      });
    }

    const scope = await getUserScheduleScope(req.user);
    const [depts] = await pool.query('SELECT id, code, name, parent_id FROM departments');
    const deptById = new Map(depts.map((d) => [Number(d.id), d]));
    const filterRootId = department_id ? Number(department_id) : null;

    const minDays = Number(activePeriod.min_scheduled_days) || 0;
    if (minDays > 0) {
      const [periodAssigns] = await pool.query(
        `SELECT DISTINCT DATE_FORMAT(a.work_date, '%Y-%m-%d') AS work_date, sl.department_id
         FROM assignments a
         JOIN schedule_slots sl ON sl.id = a.schedule_slot_id
         WHERE a.work_date BETWEEN ? AND ?`,
        [activePeriod.start_date, activePeriod.end_date]
      );
      const distinctDates = new Set();
      periodAssigns.forEach((row) => {
        if (filterRootId && getRootDeptIdFromMap(row.department_id, deptById) !== filterRootId) {
          return;
        }
        if (checkDepartmentWritePermission(scope, row.department_id).allowed) {
          distinctDates.add(row.work_date);
        }
      });
      if (distinctDates.size < minDays) {
        return res.status(400).json({
          message: `Cần xếp lịch tối thiểu ${minDays} ngày trong kỳ "${activePeriod.name}" (hiện đã xếp ${distinctDates.size}/${minDays} ngày) mới có thể gửi duyệt.`,
        });
      }
    }

    const [candidates] = await pool.query(
      `SELECT a.id, sl.department_id
       FROM assignments a
       JOIN schedule_slots sl ON sl.id = a.schedule_slot_id
       WHERE a.work_date BETWEEN ? AND ?
         AND a.approval_status IN ('draft', 'rejected')`,
      [start, end]
    );

    const eligibleIds = candidates
      .filter((row) => {
        if (filterRootId && getRootDeptIdFromMap(row.department_id, deptById) !== filterRootId) {
          return false;
        }
        return checkDepartmentWritePermission(scope, row.department_id).allowed;
      })
      .map((r) => r.id);

    if (eligibleIds.length === 0) {
      return res.json({ updated: 0 });
    }

    await pool.query(
      `UPDATE assignments
       SET approval_status = 'pending',
           submitted_by = ?,
           submitted_at = NOW(),
           reject_reason = NULL
       WHERE id IN (${eligibleIds.map(() => '?').join(',')})`,
      [req.user.id, ...eligibleIds]
    );

    return res.json({ updated: eligibleIds.length });
  } catch (err) {
    console.error('POST /schedule/submit error:', err);
    return res.status(500).json({ message: 'Không thể gửi duyệt lịch làm việc.' });
  }
});

router.post('/approve', requireAuth, async (req, res) => {
  try {
    await ensureScheduleTables();
    const scope = await getUserScheduleScope(req.user);
    if (!scope.isAdmin && !scope.canApproveSchedule) {
      return res.status(403).json({ message: 'Bạn chưa được cấp quyền duyệt lịch làm việc.' });
    }

    const { start, end, department_id = null } = req.body || {};
    if (!start || !end) {
      return res.status(400).json({ message: 'Thiếu khoảng ngày start/end.' });
    }

    const [depts] = await pool.query('SELECT id, code, name, parent_id FROM departments');
    const deptById = new Map(depts.map((d) => [Number(d.id), d]));
    const filterRootId = department_id ? Number(department_id) : null;

    const [candidates] = await pool.query(
      `SELECT a.id, sl.department_id
       FROM assignments a
       JOIN schedule_slots sl ON sl.id = a.schedule_slot_id
       WHERE a.work_date BETWEEN ? AND ?
         AND a.approval_status = 'pending'`,
      [start, end]
    );

    const eligibleIds = candidates
      .filter((row) => !filterRootId || getRootDeptIdFromMap(row.department_id, deptById) === filterRootId)
      .map((r) => r.id);

    if (eligibleIds.length === 0) {
      return res.json({ updated: 0 });
    }

    await pool.query(
      `UPDATE assignments
       SET approval_status = 'approved',
           approved_by = ?,
           approved_at = NOW(),
           reject_reason = NULL
       WHERE id IN (${eligibleIds.map(() => '?').join(',')})`,
      [req.user.id, ...eligibleIds]
    );

    return res.json({ updated: eligibleIds.length });
  } catch (err) {
    console.error('POST /schedule/approve error:', err);
    return res.status(500).json({ message: 'Không thể duyệt lịch làm việc.' });
  }
});

router.post('/reject', requireAuth, async (req, res) => {
  try {
    await ensureScheduleTables();
    const scope = await getUserScheduleScope(req.user);
    if (!scope.isAdmin && !scope.canApproveSchedule) {
      return res.status(403).json({ message: 'Bạn chưa được cấp quyền từ chối duyệt lịch làm việc.' });
    }

    const { start, end, department_id = null, reason = '' } = req.body || {};
    if (!start || !end) {
      return res.status(400).json({ message: 'Thiếu khoảng ngày start/end.' });
    }

    const [depts] = await pool.query('SELECT id, code, name, parent_id FROM departments');
    const deptById = new Map(depts.map((d) => [Number(d.id), d]));
    const filterRootId = department_id ? Number(department_id) : null;

    const [candidates] = await pool.query(
      `SELECT a.id, sl.department_id
       FROM assignments a
       JOIN schedule_slots sl ON sl.id = a.schedule_slot_id
       WHERE a.work_date BETWEEN ? AND ?
         AND a.approval_status = 'pending'`,
      [start, end]
    );

    const eligibleIds = candidates
      .filter((row) => !filterRootId || getRootDeptIdFromMap(row.department_id, deptById) === filterRootId)
      .map((r) => r.id);

    if (eligibleIds.length === 0) {
      return res.json({ updated: 0 });
    }

    const cleanReason = String(reason || '').trim().slice(0, 250) || null;
    await pool.query(
      `UPDATE assignments
       SET approval_status = 'rejected',
           approved_by = ?,
           approved_at = NOW(),
           reject_reason = ?
       WHERE id IN (${eligibleIds.map(() => '?').join(',')})`,
      [req.user.id, cleanReason, ...eligibleIds]
    );

    return res.json({ updated: eligibleIds.length });
  } catch (err) {
    console.error('POST /schedule/reject error:', err);
    return res.status(500).json({ message: 'Không thể từ chối duyệt lịch làm việc.' });
  }
});

export default router;
