import { Router } from 'express';
import pool from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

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
      job_title_id INT UNSIGNED NOT NULL,
      shift_id INT UNSIGNED NOT NULL,
      duty_name VARCHAR(150) NOT NULL,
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

  await pool.query(`
    CREATE TABLE IF NOT EXISTS assignments (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      work_date DATE NOT NULL,
      schedule_slot_id INT UNSIGNED NOT NULL,
      slot_index INT UNSIGNED NOT NULL DEFAULT 1,
      employee_id INT UNSIGNED NOT NULL,
      note VARCHAR(255) NULL,
      updated_by INT UNSIGNED NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uk_assignment_cell (work_date, schedule_slot_id, slot_index),
      KEY idx_assignments_date (work_date),
      KEY idx_assignments_emp (employee_id),
      CONSTRAINT fk_assign_slot FOREIGN KEY (schedule_slot_id) REFERENCES schedule_slots (id) ON DELETE RESTRICT ON UPDATE CASCADE,
      CONSTRAINT fk_assign_emp FOREIGN KEY (employee_id) REFERENCES employees (id) ON DELETE RESTRICT ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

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
      JOIN job_titles jt ON jt.id = sl.job_title_id
      JOIN shifts sh ON sh.id = sl.shift_id
      ORDER BY sl.sort_order ASC, sl.id ASC
    `);
    return res.json(rows);
  } catch (err) {
    console.error('GET /schedule/slots error:', err);
    return res.status(500).json({ message: 'Không tải được cấu hình định biên.' });
  }
});

router.post('/slots', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  try {
    await ensureScheduleTables();
    const { department_id, job_title_id, shift_id, duty_name, headcount = 1, sort_order = 0, is_active = 1 } = req.body || {};
    if (!department_id || !job_title_id || !shift_id || !duty_name?.trim()) {
      return res.status(400).json({ message: 'Vui lòng nhập đầy đủ khoa/phòng, chức danh, ca và tên nhiệm vụ.' });
    }
    const [result] = await pool.query(
      `INSERT INTO schedule_slots (department_id, job_title_id, shift_id, duty_name, headcount, sort_order, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [Number(department_id), Number(job_title_id), Number(shift_id), duty_name.trim(), Math.max(1, Number(headcount) || 1), Number(sort_order) || 0, is_active ? 1 : 0]
    );
    const [rows] = await pool.query('SELECT * FROM schedule_slots WHERE id = ?', [result.insertId]);
    return res.status(201).json(rows[0]);
  } catch (err) {
    console.error('POST /schedule/slots error:', err);
    return res.status(500).json({ message: 'Không thể thêm vị trí phân ca.' });
  }
});

router.put('/slots/:id', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  try {
    await ensureScheduleTables();
    const id = Number(req.params.id);
    const { department_id, job_title_id, shift_id, duty_name, headcount = 1, sort_order = 0, is_active = 1 } = req.body || {};
    if (!department_id || !job_title_id || !shift_id || !duty_name?.trim()) {
      return res.status(400).json({ message: 'Vui lòng nhập đầy đủ khoa/phòng, chức danh, ca và tên nhiệm vụ.' });
    }
    await pool.query(
      `UPDATE schedule_slots
       SET department_id = ?, job_title_id = ?, shift_id = ?, duty_name = ?, headcount = ?, sort_order = ?, is_active = ?
       WHERE id = ?`,
      [Number(department_id), Number(job_title_id), Number(shift_id), duty_name.trim(), Math.max(1, Number(headcount) || 1), Number(sort_order) || 0, is_active ? 1 : 0, id]
    );
    const [rows] = await pool.query('SELECT * FROM schedule_slots WHERE id = ?', [id]);
    if (!rows[0]) return res.status(404).json({ message: 'Không tìm thấy vị trí phân ca.' });
    return res.json(rows[0]);
  } catch (err) {
    console.error('PUT /schedule/slots/:id error:', err);
    return res.status(500).json({ message: 'Không thể cập nhật vị trí phân ca.' });
  }
});

router.delete('/slots/:id', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  try {
    await ensureScheduleTables();
    const id = Number(req.params.id);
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
    const { start, end } = req.query;
    if (!start || !end) {
      return res.status(400).json({ message: 'Thiếu khoảng ngày start/end.' });
    }
    const [rows] = await pool.query(
      `SELECT a.id, DATE_FORMAT(a.work_date, '%Y-%m-%d') AS work_date,
              a.schedule_slot_id, a.slot_index, a.employee_id, a.note,
              e.full_name AS employee_name, e.code AS employee_code,
              e.phone AS employee_phone, e.email AS employee_email,
              d.name AS employee_department_name,
              jt.code AS job_title_code, jt.name AS job_title_name, jt.color AS job_title_color
       FROM assignments a
       JOIN employees e ON e.id = a.employee_id
       JOIN job_titles jt ON jt.id = e.job_title_id
       LEFT JOIN departments d ON d.id = e.primary_department_id
       WHERE a.work_date BETWEEN ? AND ?`,
      [start, end]
    );
    return res.json(rows);
  } catch (err) {
    console.error('GET /schedule/assignments error:', err);
    return res.status(500).json({ message: 'Không tải được dữ liệu phân ca.' });
  }
});

router.put('/assignments', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  try {
    await ensureScheduleTables();
    const { work_date, schedule_slot_id, slot_index = 1, employee_id = null, note = null } = req.body || {};
    if (!work_date || !schedule_slot_id) {
      return res.status(400).json({ message: 'Thiếu ngày hoặc vị trí phân ca.' });
    }
    const idx = Math.max(1, Number(slot_index) || 1);
    if (!employee_id) {
      await pool.query(
        'DELETE FROM assignments WHERE work_date = ? AND schedule_slot_id = ? AND slot_index = ?',
        [work_date, Number(schedule_slot_id), idx]
      );
      return res.json({ cleared: true });
    }

    await pool.query(
      `INSERT INTO assignments (work_date, schedule_slot_id, slot_index, employee_id, note, updated_by)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE employee_id = VALUES(employee_id), note = VALUES(note), updated_by = VALUES(updated_by)`,
      [work_date, Number(schedule_slot_id), idx, Number(employee_id), note || null, req.user.id]
    );
    return res.json({ ok: true });
  } catch (err) {
    console.error('PUT /schedule/assignments error:', err);
    return res.status(500).json({ message: 'Không lưu được phân ca.' });
  }
});

router.post('/copy-week', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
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
      `SELECT DATE_FORMAT(work_date, '%Y-%m-%d') AS work_date, schedule_slot_id, slot_index, employee_id, note
       FROM assignments WHERE work_date BETWEEN ? AND ?`,
      [fmt(fromDate), fmt(fromEnd)]
    );

    let copied = 0;
    for (const row of sourceRows) {
      const src = new Date(`${row.work_date}T00:00:00`);
      const offsetDays = Math.round((src - fromDate) / 86400000);
      const target = new Date(toDate);
      target.setDate(target.getDate() + offsetDays);
      const targetStr = fmt(target);

      await pool.query(
        `INSERT INTO assignments (work_date, schedule_slot_id, slot_index, employee_id, note, updated_by)
         VALUES (?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE employee_id = VALUES(employee_id), note = VALUES(note), updated_by = VALUES(updated_by)`,
        [targetStr, row.schedule_slot_id, row.slot_index, row.employee_id, row.note, req.user.id]
      );
      copied += 1;
    }

    return res.json({ copied });
  } catch (err) {
    console.error('POST /schedule/copy-week error:', err);
    return res.status(500).json({ message: 'Không thể sao chép lịch tuần.' });
  }
});

export default router;
