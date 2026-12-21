import { Router } from 'express';
import bcrypt from 'bcryptjs';
import pool from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.get('/', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT u.id, u.username, u.full_name, u.role, u.employee_id,
              u.is_active, u.last_login_at, u.created_at,
              e.code AS employee_code, e.full_name AS employee_name,
              e.primary_department_id AS department_id,
              d.name AS department_name
       FROM users u
       LEFT JOIN employees e ON e.id = u.employee_id
       LEFT JOIN departments d ON d.id = e.primary_department_id
       ORDER BY u.role ASC, u.username ASC`
    );
    return res.json(rows);
  } catch (err) {
    console.error('GET /users error:', err);
    return res.status(500).json({ message: 'Không tải được danh sách người dùng.' });
  }
});

router.post('/', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const {
      username,
      password,
      full_name,
      role = 'staff',
      employee_id = null,
      is_active = 1,
    } = req.body || {};
    if (!username?.trim() || !password || !full_name?.trim()) {
      return res.status(400).json({ message: 'Tên đăng nhập, mật khẩu và họ tên là bắt buộc.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ message: 'Mật khẩu cần tối thiểu 6 ký tự.' });
    }
    let derivedDeptId = null;
    if (employee_id) {
      const [empRows] = await pool.query('SELECT primary_department_id FROM employees WHERE id = ? LIMIT 1', [Number(employee_id)]);
      derivedDeptId = empRows[0]?.primary_department_id ?? null;
    }
    const passwordHash = await bcrypt.hash(password, 10);
    const [result] = await pool.query(
      `INSERT INTO users (username, password_hash, full_name, role, employee_id, department_id, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        username.trim().toLowerCase(),
        passwordHash,
        full_name.trim(),
        role,
        employee_id ? Number(employee_id) : null,
        derivedDeptId,
        is_active ? 1 : 0,
      ]
    );
    const [rows] = await pool.query(
      `SELECT u.id, u.username, u.full_name, u.role, u.employee_id,
              e.primary_department_id AS department_id,
              d.name AS department_name, u.is_active, u.created_at
       FROM users u
       LEFT JOIN employees e ON e.id = u.employee_id
       LEFT JOIN departments d ON d.id = e.primary_department_id
       WHERE u.id = ?`,
      [result.insertId]
    );
    return res.status(201).json(rows[0]);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ message: 'Tên đăng nhập hoặc nhân viên liên kết đã tồn tại.' });
    }
    console.error('POST /users error:', err);
    return res.status(500).json({ message: 'Không thể tạo người dùng.' });
  }
});

router.put('/:id', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const {
      full_name,
      role = 'staff',
      employee_id = null,
      password = '',
      is_active = 1,
    } = req.body || {};
    if (!full_name?.trim()) {
      return res.status(400).json({ message: 'Họ tên là bắt buộc.' });
    }

    let derivedDeptId = null;
    if (employee_id) {
      const [empRows] = await pool.query('SELECT primary_department_id FROM employees WHERE id = ? LIMIT 1', [Number(employee_id)]);
      derivedDeptId = empRows[0]?.primary_department_id ?? null;
    }

    if (password && password.length > 0) {
      if (password.length < 6) {
        return res.status(400).json({ message: 'Mật khẩu mới cần tối thiểu 6 ký tự.' });
      }
      const passwordHash = await bcrypt.hash(password, 10);
      await pool.query(
        `UPDATE users SET full_name = ?, role = ?, employee_id = ?, department_id = ?, password_hash = ?, is_active = ? WHERE id = ?`,
        [full_name.trim(), role, employee_id ? Number(employee_id) : null, derivedDeptId, passwordHash, is_active ? 1 : 0, id]
      );
    } else {
      await pool.query(
        `UPDATE users SET full_name = ?, role = ?, employee_id = ?, department_id = ?, is_active = ? WHERE id = ?`,
        [full_name.trim(), role, employee_id ? Number(employee_id) : null, derivedDeptId, is_active ? 1 : 0, id]
      );
    }

    const [rows] = await pool.query(
      `SELECT u.id, u.username, u.full_name, u.role, u.employee_id,
              e.primary_department_id AS department_id,
              d.name AS department_name, u.is_active, u.last_login_at
       FROM users u
       LEFT JOIN employees e ON e.id = u.employee_id
       LEFT JOIN departments d ON d.id = e.primary_department_id
       WHERE u.id = ?`,
      [id]
    );
    if (!rows[0]) {
      return res.status(404).json({ message: 'Không tìm thấy người dùng.' });
    }
    return res.json(rows[0]);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ message: 'Nhân viên này đã được liên kết với tài khoản khác.' });
    }
    console.error('PUT /users/:id error:', err);
    return res.status(500).json({ message: 'Không thể cập nhật người dùng.' });
  }
});

router.delete('/:id', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (id === req.user.id) {
      return res.status(400).json({ message: 'Bạn không thể tự xóa tài khoản đang đăng nhập.' });
    }
    await pool.query('DELETE FROM users WHERE id = ?', [id]);
    return res.json({ message: 'Đã xóa người dùng.' });
  } catch (err) {
    console.error('DELETE /users/:id error:', err);
    return res.status(500).json({ message: 'Không thể xóa người dùng.' });
  }
});

export default router;
