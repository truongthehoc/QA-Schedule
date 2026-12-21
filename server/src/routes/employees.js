import { Router } from 'express';
import pool from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.get('/', requireAuth, async (req, res) => {
  try {
    const { q, job_title_id, department_id, active } = req.query;
    const where = [];
    const params = [];

    if (q?.trim()) {
      where.push('(e.code LIKE ? OR e.full_name LIKE ? OR e.short_name LIKE ? OR e.phone LIKE ?)');
      const like = `%${q.trim()}%`;
      params.push(like, like, like, like);
    }
    if (job_title_id) {
      where.push('e.job_title_id = ?');
      params.push(Number(job_title_id));
    }
    if (department_id) {
      where.push('e.primary_department_id = ?');
      params.push(Number(department_id));
    }
    if (active === '0' || active === '1') {
      where.push('e.is_active = ?');
      params.push(Number(active));
    }

    const sql = `
      SELECT e.*,
             jt.code AS job_title_code, jt.name AS job_title_name, jt.color AS job_title_color,
             d.name AS department_name,
             u.id AS user_id, u.username
      FROM employees e
      JOIN job_titles jt ON jt.id = e.job_title_id
      JOIN departments d ON d.id = e.primary_department_id
      LEFT JOIN users u ON u.employee_id = e.id
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY e.code ASC
    `;
    const [rows] = await pool.query(sql, params);
    return res.json(rows);
  } catch (err) {
    console.error('GET /employees error:', err);
    return res.status(500).json({ message: 'Không tải được danh sách nhân viên.' });
  }
});

router.post('/', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  try {
    const {
      code,
      full_name,
      short_name = null,
      job_title_id,
      primary_department_id,
      phone = null,
      email = null,
      is_active = 1,
    } = req.body || {};
    if (!code?.trim() || !full_name?.trim() || !job_title_id || !primary_department_id) {
      return res.status(400).json({ message: 'Vui lòng nhập đầy đủ mã, họ tên, chức danh và khoa/phòng.' });
    }
    const [result] = await pool.query(
      `INSERT INTO employees (code, full_name, short_name, job_title_id, primary_department_id, phone, email, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        code.trim().toUpperCase(),
        full_name.trim(),
        short_name?.trim() || null,
        Number(job_title_id),
        Number(primary_department_id),
        phone?.trim() || null,
        email?.trim() || null,
        is_active ? 1 : 0,
      ]
    );
    const [rows] = await pool.query('SELECT * FROM employees WHERE id = ?', [result.insertId]);
    return res.status(201).json(rows[0]);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ message: 'Mã nhân viên đã tồn tại.' });
    }
    console.error('POST /employees error:', err);
    return res.status(500).json({ message: 'Không thể thêm nhân viên.' });
  }
});

router.post('/import', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  try {
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    if (!items.length) {
      return res.status(400).json({ message: 'Không có dòng dữ liệu nào để import.' });
    }

    const [existingEmps] = await pool.query('SELECT code FROM employees');
    const existingCodes = new Set(existingEmps.map((e) => String(e.code).toUpperCase()));

    const [titleRows] = await pool.query('SELECT id, code, name FROM job_titles');
    const titleByCode = new Map(titleRows.map((t) => [String(t.code).toUpperCase(), t.id]));
    const titleByName = new Map(titleRows.map((t) => [String(t.name).trim().toLowerCase(), t.id]));

    const [deptRows] = await pool.query('SELECT id, code, name FROM departments');
    const deptByCode = new Map(deptRows.map((d) => [String(d.code).toUpperCase(), d.id]));
    const deptByName = new Map(deptRows.map((d) => [String(d.name).trim().toLowerCase(), d.id]));

    const inserted = [];
    const skipped = [];
    const errors = [];

    for (let idx = 0; idx < items.length; idx += 1) {
      const raw = items[idx] || {};
      const rowNumber = raw.rowNumber || idx + 2;
      const code = String(raw.code || '').trim().toUpperCase();
      const fullName = String(raw.full_name || '').trim();
      const titleKey = String(raw.job_title || '').trim();
      const deptKey = String(raw.department || '').trim();
      const phone = raw.phone ? String(raw.phone).trim() : null;
      const email = raw.email ? String(raw.email).trim() : null;
      const isActive =
        raw.is_active === 0 ||
        raw.is_active === '0' ||
        raw.is_active === false ||
        String(raw.is_active || '').toLowerCase() === 'ngưng' ||
        String(raw.is_active || '').toLowerCase() === 'tạm nghỉ'
          ? 0
          : 1;

      if (!code || !fullName || !titleKey || !deptKey) {
        errors.push({ rowNumber, code, message: 'Thiếu mã NV, họ tên, chức danh hoặc khoa/phòng.' });
        continue;
      }
      if (existingCodes.has(code)) {
        skipped.push({ rowNumber, code, full_name: fullName, message: 'Mã nhân viên đã tồn tại.' });
        continue;
      }

      const jobTitleId =
        titleByCode.get(titleKey.toUpperCase()) || titleByName.get(titleKey.toLowerCase());
      if (!jobTitleId) {
        errors.push({ rowNumber, code, message: `Không tìm thấy chức danh "${titleKey}".` });
        continue;
      }

      const departmentId =
        deptByCode.get(deptKey.toUpperCase()) || deptByName.get(deptKey.toLowerCase());
      if (!departmentId) {
        errors.push({ rowNumber, code, message: `Không tìm thấy khoa/phòng "${deptKey}".` });
        continue;
      }

      try {
        await pool.query(
          `INSERT INTO employees (code, full_name, short_name, job_title_id, primary_department_id, phone, email, is_active)
           VALUES (?, ?, NULL, ?, ?, ?, ?, ?)`,
          [code, fullName, jobTitleId, departmentId, phone, email, isActive]
        );
        existingCodes.add(code);
        inserted.push({ rowNumber, code, full_name: fullName });
      } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') {
          skipped.push({ rowNumber, code, full_name: fullName, message: 'Mã nhân viên đã tồn tại.' });
        } else {
          errors.push({ rowNumber, code, message: err.message });
        }
      }
    }

    return res.status(201).json({ inserted, skipped, errors });
  } catch (err) {
    console.error('POST /employees/import error:', err);
    return res.status(500).json({ message: 'Lỗi máy chủ khi import nhân viên.' });
  }
});

router.put('/:id', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const {
      code,
      full_name,
      short_name = null,
      job_title_id,
      primary_department_id,
      phone = null,
      email = null,
      is_active = 1,
    } = req.body || {};
    if (!code?.trim() || !full_name?.trim() || !job_title_id || !primary_department_id) {
      return res.status(400).json({ message: 'Vui lòng nhập đầy đủ mã, họ tên, chức danh và khoa/phòng.' });
    }
    await pool.query(
      `UPDATE employees
       SET code = ?, full_name = ?, short_name = ?, job_title_id = ?, primary_department_id = ?, phone = ?, email = ?, is_active = ?
       WHERE id = ?`,
      [
        code.trim().toUpperCase(),
        full_name.trim(),
        short_name?.trim() || null,
        Number(job_title_id),
        Number(primary_department_id),
        phone?.trim() || null,
        email?.trim() || null,
        is_active ? 1 : 0,
        id,
      ]
    );
    const [rows] = await pool.query('SELECT * FROM employees WHERE id = ?', [id]);
    if (!rows[0]) {
      return res.status(404).json({ message: 'Không tìm thấy nhân viên.' });
    }
    return res.json(rows[0]);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ message: 'Mã nhân viên đã tồn tại.' });
    }
    console.error('PUT /employees/:id error:', err);
    return res.status(500).json({ message: 'Không thể cập nhật nhân viên.' });
  }
});

router.delete('/:id', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [linkedUsers] = await pool.query('SELECT id, username FROM users WHERE employee_id = ? LIMIT 1', [id]);
    if (linkedUsers.length > 0) {
      return res.status(409).json({
        message: `Không thể xóa vì nhân viên đang liên kết với tài khoản "${linkedUsers[0].username}".`,
      });
    }
    await pool.query('DELETE FROM employees WHERE id = ?', [id]);
    return res.json({ message: 'Đã xóa nhân viên.' });
  } catch (err) {
    console.error('DELETE /employees/:id error:', err);
    return res.status(500).json({ message: 'Không thể xóa nhân viên.' });
  }
});

export default router;
