import { Router } from 'express';
import pool from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.get('/', requireAuth, async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT d.*, p.name AS parent_name,
              (SELECT COUNT(*) FROM departments c WHERE c.parent_id = d.id) AS child_count,
              (SELECT COUNT(*) FROM employees e WHERE e.primary_department_id = d.id) AS employee_count,
              (SELECT COUNT(*) FROM users u WHERE u.department_id = d.id) AS user_count
       FROM departments d
       LEFT JOIN departments p ON p.id = d.parent_id
       ORDER BY COALESCE(d.parent_id, 0) ASC, d.sort_order ASC, d.name ASC`
    );
    return res.json(rows);
  } catch (err) {
    console.error('GET /departments error:', err);
    return res.status(500).json({ message: 'Không tải được danh sách khoa/phòng.' });
  }
});

router.post('/', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  try {
    const { code, name, parent_id, sort_order = 0, description = null, is_active = 1 } = req.body || {};
    if (!code?.trim() || !name?.trim()) {
      return res.status(400).json({ message: 'Mã và tên khoa/phòng là bắt buộc.' });
    }
    const [result] = await pool.query(
      `INSERT INTO departments (code, name, parent_id, sort_order, description, is_active)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [code.trim().toUpperCase(), name.trim(), parent_id || null, Number(sort_order) || 0, description || null, is_active ? 1 : 0]
    );
    const [rows] = await pool.query('SELECT * FROM departments WHERE id = ?', [result.insertId]);
    return res.status(201).json(rows[0]);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ message: 'Mã khoa/phòng đã tồn tại.' });
    }
    console.error('POST /departments error:', err);
    return res.status(500).json({ message: 'Không thể thêm khoa/phòng.' });
  }
});

router.post('/import', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  try {
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    if (!items.length) {
      return res.status(400).json({ message: 'Không có dòng dữ liệu nào để import.' });
    }

    const [existingRows] = await pool.query('SELECT id, code FROM departments');
    const codeToId = new Map(existingRows.map((r) => [String(r.code).toUpperCase(), r.id]));

    const inserted = [];
    const skipped = [];
    const errors = [];

    let pending = items.map((raw, idx) => ({
      rowNumber: raw.rowNumber || idx + 2,
      code: String(raw.code || '').trim().toUpperCase(),
      name: String(raw.name || '').trim(),
      parent_code: String(raw.parent_code || '').trim().toUpperCase(),
      sort_order: Number(raw.sort_order) || 0,
      description: raw.description ? String(raw.description).trim() : null,
      is_active:
        raw.is_active === 0 ||
        raw.is_active === '0' ||
        raw.is_active === false ||
        String(raw.is_active || '').toLowerCase() === 'ngưng'
          ? 0
          : 1,
    }));

    // Validate required fields first
    pending = pending.filter((row) => {
      if (!row.code || !row.name) {
        errors.push({ rowNumber: row.rowNumber, code: row.code, message: 'Thiếu mã hoặc tên khoa/phòng.' });
        return false;
      }
      if (codeToId.has(row.code)) {
        skipped.push({ rowNumber: row.rowNumber, code: row.code, name: row.name, message: 'Mã đã tồn tại.' });
        return false;
      }
      return true;
    });

    // Multi-pass insert so parent departments are always inserted before children
    let progressed = true;
    while (pending.length > 0 && progressed) {
      progressed = false;
      const nextPending = [];

      for (const row of pending) {
        if (row.parent_code && !codeToId.has(row.parent_code)) {
          nextPending.push(row);
          continue;
        }
        const parentId = row.parent_code ? codeToId.get(row.parent_code) : null;
        try {
          const [result] = await pool.query(
            `INSERT INTO departments (code, name, parent_id, sort_order, description, is_active)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [row.code, row.name, parentId, row.sort_order, row.description, row.is_active]
          );
          codeToId.set(row.code, result.insertId);
          inserted.push({ rowNumber: row.rowNumber, code: row.code, name: row.name });
          progressed = true;
        } catch (err) {
          if (err.code === 'ER_DUP_ENTRY') {
            skipped.push({ rowNumber: row.rowNumber, code: row.code, name: row.name, message: 'Mã đã tồn tại.' });
          } else {
            errors.push({ rowNumber: row.rowNumber, code: row.code, message: err.message });
          }
        }
      }

      pending = nextPending;
    }

    for (const row of pending) {
      errors.push({
        rowNumber: row.rowNumber,
        code: row.code,
        message: `Không tìm thấy mã cấp trên "${row.parent_code}".`,
      });
    }

    return res.status(201).json({ inserted, skipped, errors });
  } catch (err) {
    console.error('POST /departments/import error:', err);
    return res.status(500).json({ message: 'Lỗi máy chủ khi import khoa/phòng.' });
  }
});

router.put('/:id', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { code, name, parent_id, sort_order = 0, description = null, is_active = 1 } = req.body || {};
    if (!code?.trim() || !name?.trim()) {
      return res.status(400).json({ message: 'Mã và tên khoa/phòng là bắt buộc.' });
    }
    if (parent_id && Number(parent_id) === id) {
      return res.status(400).json({ message: 'Khoa/phòng không thể là cấp trên của chính nó.' });
    }
    await pool.query(
      `UPDATE departments
       SET code = ?, name = ?, parent_id = ?, sort_order = ?, description = ?, is_active = ?
       WHERE id = ?`,
      [code.trim().toUpperCase(), name.trim(), parent_id || null, Number(sort_order) || 0, description || null, is_active ? 1 : 0, id]
    );
    const [rows] = await pool.query('SELECT * FROM departments WHERE id = ?', [id]);
    if (!rows[0]) {
      return res.status(404).json({ message: 'Không tìm thấy khoa/phòng.' });
    }
    return res.json(rows[0]);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ message: 'Mã khoa/phòng đã tồn tại.' });
    }
    console.error('PUT /departments/:id error:', err);
    return res.status(500).json({ message: 'Không thể cập nhật khoa/phòng.' });
  }
});

router.delete('/:id', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    await pool.query('DELETE FROM departments WHERE id = ?', [id]);
    return res.json({ message: 'Đã xóa khoa/phòng.' });
  } catch (err) {
    if (err.code === 'ER_ROW_IS_REFERENCED_2') {
      return res.status(409).json({
        message: 'Không thể xóa vì đang có phòng cấp dưới hoặc nhân viên thuộc khoa/phòng này.',
      });
    }
    console.error('DELETE /departments/:id error:', err);
    return res.status(500).json({ message: 'Không thể xóa khoa/phòng.' });
  }
});

export default router;
