import { Router } from 'express';
import pool from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

const VALID_TYPES = new Set(['normal', 'on_call_night', 'on_call_noon', 'overtime']);

function parseTimeToMinutes(hhmm) {
  const match = String(hhmm || '').match(/^(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

function normalizeTime(hhmm) {
  const mins = parseTimeToMinutes(hhmm);
  if (mins === null) return null;
  const h = String(Math.floor(mins / 60)).padStart(2, '0');
  const m = String(mins % 60).padStart(2, '0');
  return `${h}:${m}`;
}

export function computeShiftDuration(startTime, endTime) {
  const s = parseTimeToMinutes(startTime);
  const e = parseTimeToMinutes(endTime);
  if (s === null || e === null) return { isOvernight: 0, durationMinutes: 0 };
  const isOvernight = e <= s ? 1 : 0;
  const durationMinutes = isOvernight ? 1440 - s + e : e - s;
  return { isOvernight, durationMinutes };
}

let tableEnsured = false;

async function ensureShiftsTable() {
  if (tableEnsured) return;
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
      department_id INT UNSIGNED NULL COMMENT 'NULL = ca dùng chung toàn viện',
      sort_order INT NOT NULL DEFAULT 0,
      note VARCHAR(255) NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uk_shifts_code (code),
      KEY idx_shifts_department (department_id),
      CONSTRAINT fk_shifts_department
        FOREIGN KEY (department_id) REFERENCES departments (id)
        ON DELETE RESTRICT ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // Seed default shifts from Thuận Mỹ Excel templates if table is empty
  const [countRows] = await pool.query('SELECT COUNT(*) AS cnt FROM shifts');
  if (Number(countRows[0]?.cnt || 0) === 0) {
    const [depts] = await pool.query('SELECT id, code FROM departments');
    const deptByCode = new Map(depts.map((d) => [String(d.code).toUpperCase(), d.id]));

    const defaults = [
      ['HC_NGAY',     'Hành chính cả ngày',    '07:00', '16:00', 'normal',        '#FEF3C7', null,                               1, 'Ca hành chính tiêu chuẩn'],
      ['HC_SANG',     'Hành chính sáng',       '07:00', '11:30', 'normal',        '#FFFBEB', null,                               2, null],
      ['HC_SANG_DAI', 'Hành chính sáng (12h30)','07:00', '12:30', 'normal',       '#FFFBEB', null,                               3, 'Phòng khám Ngoại'],
      ['HC_CHIEU',    'Hành chính chiều',      '12:30', '16:00', 'normal',        '#FEF9C3', null,                               4, null],
      ['TRUC_TRUA',   'Trực trưa',             '11:30', '12:30', 'on_call_noon',  '#FDE2E7', null,                               5, null],
      ['TRUC_DEM',    'Trực đêm',              '16:00', '07:00', 'on_call_night', '#FAD1D8', null,                               6, 'Ca trực qua đêm'],
      ['VIP_SOM',     'Khám sớm VIP',          '06:00', '07:00', 'overtime',      '#E0F2FE', deptByCode.get('P_VIP_004') || null, 7, 'Ca riêng PK. VIP 004'],
      ['VIP_TRUA',    'Khám thông trưa VIP',   '11:30', '16:00', 'normal',        '#FEF3C7', deptByCode.get('P_VIP_004') || null, 8, 'Ca riêng PK. VIP 004'],
      ['VIP_TOI',     'Khám ngoài giờ VIP',    '16:00', '19:00', 'overtime',      '#EDE9FE', deptByCode.get('P_VIP_004') || null, 9, 'Ca riêng PK. VIP 004'],
      ['XN_16_19',    'Xét nghiệm ngoài giờ',  '16:00', '19:00', 'overtime',      '#EDE9FE', deptByCode.get('KHOA_XN') || null,  10, 'Ca riêng Khoa Xét nghiệm'],
    ];

    for (const [code, name, start, end, type, color, deptId, sortOrder, note] of defaults) {
      const { isOvernight, durationMinutes } = computeShiftDuration(start, end);
      await pool.query(
        `INSERT IGNORE INTO shifts (code, name, start_time, end_time, is_overnight, duration_minutes, shift_type, color, department_id, sort_order, note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [code, name, start, end, isOvernight, durationMinutes, type, color, deptId, sortOrder, note]
      );
    }
  }
  tableEnsured = true;
}

router.get('/', requireAuth, async (req, res) => {
  try {
    await ensureShiftsTable();
    const { q, scope, shift_type, department_id } = req.query;
    const where = [];
    const params = [];

    if (q?.trim()) {
      where.push('(s.code LIKE ? OR s.name LIKE ? OR d.name LIKE ?)');
      const like = `%${q.trim()}%`;
      params.push(like, like, like);
    }
    if (scope === 'global') {
      where.push('s.department_id IS NULL');
    } else if (scope === 'department') {
      where.push('s.department_id IS NOT NULL');
    }
    if (shift_type && VALID_TYPES.has(shift_type)) {
      where.push('s.shift_type = ?');
      params.push(shift_type);
    }
    if (department_id) {
      where.push('s.department_id = ?');
      params.push(Number(department_id));
    }

    const [rows] = await pool.query(
      `SELECT s.*, d.name AS department_name, d.code AS department_code, 0 AS slot_count
       FROM shifts s
       LEFT JOIN departments d ON d.id = s.department_id
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
       ORDER BY (s.department_id IS NOT NULL) ASC, s.sort_order ASC, s.start_time ASC, s.code ASC`,
      params
    );
    return res.json(rows);
  } catch (err) {
    console.error('GET /shifts error:', err);
    return res.status(500).json({ message: 'Không tải được danh sách ca làm việc.' });
  }
});

router.post('/', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  try {
    await ensureShiftsTable();
    const {
      code,
      name,
      start_time,
      end_time,
      shift_type = 'normal',
      color = '#FEF3C7',
      department_id = null,
      sort_order = 0,
      note = null,
      is_active = 1,
    } = req.body || {};

    const normStart = normalizeTime(start_time);
    const normEnd = normalizeTime(end_time);
    if (!code?.trim() || !name?.trim() || !normStart || !normEnd) {
      return res.status(400).json({ message: 'Vui lòng nhập đầy đủ mã ca, tên ca, giờ bắt đầu và giờ kết thúc.' });
    }
    if (!VALID_TYPES.has(shift_type)) {
      return res.status(400).json({ message: 'Loại ca làm việc không hợp lệ.' });
    }

    const { isOvernight, durationMinutes } = computeShiftDuration(normStart, normEnd);
    const [result] = await pool.query(
      `INSERT INTO shifts (code, name, start_time, end_time, is_overnight, duration_minutes, shift_type, color, department_id, sort_order, note, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        code.trim().toUpperCase(),
        name.trim(),
        normStart,
        normEnd,
        isOvernight,
        durationMinutes,
        shift_type,
        color || '#FEF3C7',
        department_id ? Number(department_id) : null,
        Number(sort_order) || 0,
        note?.trim() || null,
        is_active ? 1 : 0,
      ]
    );
    const [rows] = await pool.query(
      `SELECT s.*, d.name AS department_name, d.code AS department_code, 0 AS slot_count
       FROM shifts s LEFT JOIN departments d ON d.id = s.department_id WHERE s.id = ?`,
      [result.insertId]
    );
    return res.status(201).json(rows[0]);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ message: 'Mã ca làm việc đã tồn tại.' });
    }
    console.error('POST /shifts error:', err);
    return res.status(500).json({ message: 'Không thể thêm ca làm việc.' });
  }
});

router.put('/:id', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  try {
    await ensureShiftsTable();
    const id = Number(req.params.id);
    const {
      code,
      name,
      start_time,
      end_time,
      shift_type = 'normal',
      color = '#FEF3C7',
      department_id = null,
      sort_order = 0,
      note = null,
      is_active = 1,
    } = req.body || {};

    const normStart = normalizeTime(start_time);
    const normEnd = normalizeTime(end_time);
    if (!code?.trim() || !name?.trim() || !normStart || !normEnd) {
      return res.status(400).json({ message: 'Vui lòng nhập đầy đủ mã ca, tên ca, giờ bắt đầu và giờ kết thúc.' });
    }
    if (!VALID_TYPES.has(shift_type)) {
      return res.status(400).json({ message: 'Loại ca làm việc không hợp lệ.' });
    }

    const { isOvernight, durationMinutes } = computeShiftDuration(normStart, normEnd);
    await pool.query(
      `UPDATE shifts
       SET code = ?, name = ?, start_time = ?, end_time = ?, is_overnight = ?, duration_minutes = ?,
           shift_type = ?, color = ?, department_id = ?, sort_order = ?, note = ?, is_active = ?
       WHERE id = ?`,
      [
        code.trim().toUpperCase(),
        name.trim(),
        normStart,
        normEnd,
        isOvernight,
        durationMinutes,
        shift_type,
        color || '#FEF3C7',
        department_id ? Number(department_id) : null,
        Number(sort_order) || 0,
        note?.trim() || null,
        is_active ? 1 : 0,
        id,
      ]
    );
    const [rows] = await pool.query(
      `SELECT s.*, d.name AS department_name, d.code AS department_code, 0 AS slot_count
       FROM shifts s LEFT JOIN departments d ON d.id = s.department_id WHERE s.id = ?`,
      [id]
    );
    if (!rows[0]) {
      return res.status(404).json({ message: 'Không tìm thấy ca làm việc.' });
    }
    return res.json(rows[0]);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ message: 'Mã ca làm việc đã tồn tại.' });
    }
    console.error('PUT /shifts/:id error:', err);
    return res.status(500).json({ message: 'Không thể cập nhật ca làm việc.' });
  }
});

router.delete('/:id', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  try {
    await ensureShiftsTable();
    await pool.query('DELETE FROM shifts WHERE id = ?', [Number(req.params.id)]);
    return res.json({ message: 'Đã xóa ca làm việc.' });
  } catch (err) {
    if (err.code === 'ER_ROW_IS_REFERENCED_2') {
      return res.status(409).json({ message: 'Không thể xóa vì ca làm việc đang được sử dụng trong định biên/lịch trực.' });
    }
    console.error('DELETE /shifts/:id error:', err);
    return res.status(500).json({ message: 'Không thể xóa ca làm việc.' });
  }
});

export default router;
