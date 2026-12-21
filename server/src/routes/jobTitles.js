import { Router } from 'express';
import pool from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.get('/', requireAuth, async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT jt.*,
              (SELECT COUNT(*) FROM employees e WHERE e.job_title_id = jt.id) AS employee_count
       FROM job_titles jt
       ORDER BY jt.sort_order ASC, jt.name ASC`
    );
    return res.json(rows);
  } catch (err) {
    console.error('GET /job-titles error:', err);
    return res.status(500).json({ message: 'Không tải được danh mục chức danh.' });
  }
});

router.post('/', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const { code, name, color = '#0F4C5C', sort_order = 0, is_active = 1 } = req.body || {};
    if (!code?.trim() || !name?.trim()) {
      return res.status(400).json({ message: 'Mã và tên chức danh là bắt buộc.' });
    }
    const [result] = await pool.query(
      `INSERT INTO job_titles (code, name, color, sort_order, is_active) VALUES (?, ?, ?, ?, ?)`,
      [code.trim().toUpperCase(), name.trim(), color, Number(sort_order) || 0, is_active ? 1 : 0]
    );
    const [rows] = await pool.query('SELECT * FROM job_titles WHERE id = ?', [result.insertId]);
    return res.status(201).json(rows[0]);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ message: 'Mã chức danh đã tồn tại.' });
    }
    console.error('POST /job-titles error:', err);
    return res.status(500).json({ message: 'Không thể thêm chức danh.' });
  }
});

router.put('/:id', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { code, name, color = '#0F4C5C', sort_order = 0, is_active = 1 } = req.body || {};
    if (!code?.trim() || !name?.trim()) {
      return res.status(400).json({ message: 'Mã và tên chức danh là bắt buộc.' });
    }
    await pool.query(
      `UPDATE job_titles SET code = ?, name = ?, color = ?, sort_order = ?, is_active = ? WHERE id = ?`,
      [code.trim().toUpperCase(), name.trim(), color, Number(sort_order) || 0, is_active ? 1 : 0, id]
    );
    const [rows] = await pool.query('SELECT * FROM job_titles WHERE id = ?', [id]);
    if (!rows[0]) {
      return res.status(404).json({ message: 'Không tìm thấy chức danh.' });
    }
    return res.json(rows[0]);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ message: 'Mã chức danh đã tồn tại.' });
    }
    console.error('PUT /job-titles/:id error:', err);
    return res.status(500).json({ message: 'Không thể cập nhật chức danh.' });
  }
});

router.delete('/:id', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    await pool.query('DELETE FROM job_titles WHERE id = ?', [Number(req.params.id)]);
    return res.json({ message: 'Đã xóa chức danh.' });
  } catch (err) {
    if (err.code === 'ER_ROW_IS_REFERENCED_2') {
      return res.status(409).json({ message: 'Không thể xóa vì đang có nhân viên mang chức danh này.' });
    }
    console.error('DELETE /job-titles/:id error:', err);
    return res.status(500).json({ message: 'Không thể xóa chức danh.' });
  }
});

export default router;
