import { Router } from 'express';
import bcrypt from 'bcryptjs';
import pool from '../db.js';
import { signToken, requireAuth } from '../middleware/auth.js';

const router = Router();

router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body || {};
    if (!username || !password) {
      return res.status(400).json({ message: 'Vui lòng nhập tên đăng nhập và mật khẩu.' });
    }

    const [rows] = await pool.query(
      `SELECT u.*, e.primary_department_id AS emp_department_id, d.name AS department_name
       FROM users u
       LEFT JOIN employees e ON e.id = u.employee_id
       LEFT JOIN departments d ON d.id = e.primary_department_id
       WHERE u.username = ? LIMIT 1`,
      [username.trim()]
    );

    const user = rows[0];
    if (!user || !user.is_active) {
      return res.status(401).json({ message: 'Tài khoản không tồn tại hoặc đã bị khóa.' });
    }

    const match = await bcrypt.compare(password, user.password_hash);
    if (!match) {
      return res.status(401).json({ message: 'Tên đăng nhập hoặc mật khẩu chưa đúng.' });
    }

    await pool.query('UPDATE users SET last_login_at = NOW() WHERE id = ?', [user.id]);

    const token = signToken(user);
    return res.json({
      token,
      user: {
        id: user.id,
        username: user.username,
        full_name: user.full_name,
        role: user.role,
        employee_id: user.employee_id,
        department_id: user.emp_department_id ?? null,
        department_name: user.department_name,
      },
    });
  } catch (err) {
    console.error('POST /auth/login error:', err);
    return res.status(500).json({ message: 'Lỗi máy chủ khi đăng nhập.' });
  }
});

router.post('/register', async (req, res) => {
  try {
    const { username, password, full_name } = req.body || {};
    if (!username?.trim() || !password || !full_name?.trim()) {
      return res.status(400).json({ message: 'Vui lòng nhập tên đăng nhập, mật khẩu và họ tên.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ message: 'Mật khẩu cần tối thiểu 6 ký tự.' });
    }

    const cleanUsername = username.trim().toLowerCase();
    const passwordHash = await bcrypt.hash(password, 10);

    // Self-registered accounts ALWAYS receive the lowest default role ('staff')
    const [result] = await pool.query(
      `INSERT INTO users (username, password_hash, full_name, role, employee_id, department_id, is_active, last_login_at)
       VALUES (?, ?, ?, 'staff', NULL, NULL, 1, NOW())`,
      [cleanUsername, passwordHash, full_name.trim()]
    );

    const newUser = {
      id: result.insertId,
      username: cleanUsername,
      full_name: full_name.trim(),
      role: 'staff',
      employee_id: null,
      department_id: null,
      department_name: null,
    };
    const token = signToken(newUser);
    return res.status(201).json({ token, user: newUser });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ message: 'Tên đăng nhập này đã được sử dụng.' });
    }
    console.error('POST /auth/register error:', err);
    return res.status(500).json({ message: 'Lỗi máy chủ khi đăng ký tài khoản.' });
  }
});

router.get('/me', requireAuth, async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT u.id, u.username, u.full_name, u.role, u.employee_id,
              e.primary_department_id AS department_id,
              d.name AS department_name
       FROM users u
       LEFT JOIN employees e ON e.id = u.employee_id
       LEFT JOIN departments d ON d.id = e.primary_department_id
       WHERE u.id = ? LIMIT 1`,
      [req.user.id]
    );
    if (!rows[0]) {
      return res.status(404).json({ message: 'Không tìm thấy người dùng.' });
    }
    return res.json(rows[0]);
  } catch (err) {
    console.error('GET /auth/me error:', err);
    return res.status(500).json({ message: 'Lỗi máy chủ.' });
  }
});

router.put('/profile', requireAuth, async (req, res) => {
  try {
    const { full_name, current_password = '', new_password = '' } = req.body || {};
    if (!full_name?.trim()) {
      return res.status(400).json({ message: 'Họ tên hiển thị là bắt buộc.' });
    }

    const [rows] = await pool.query('SELECT * FROM users WHERE id = ? LIMIT 1', [req.user.id]);
    const user = rows[0];
    if (!user) {
      return res.status(404).json({ message: 'Không tìm thấy tài khoản.' });
    }

    if (new_password) {
      if (!current_password) {
        return res.status(400).json({ message: 'Vui lòng nhập mật khẩu hiện tại để đổi mật khẩu.' });
      }
      const ok = await bcrypt.compare(current_password, user.password_hash);
      if (!ok) {
        return res.status(400).json({ message: 'Mật khẩu hiện tại chưa đúng.' });
      }
      if (new_password.length < 6) {
        return res.status(400).json({ message: 'Mật khẩu mới cần tối thiểu 6 ký tự.' });
      }
      const hash = await bcrypt.hash(new_password, 10);
      await pool.query('UPDATE users SET full_name = ?, password_hash = ? WHERE id = ?', [
        full_name.trim(),
        hash,
        req.user.id,
      ]);
    } else {
      await pool.query('UPDATE users SET full_name = ? WHERE id = ?', [full_name.trim(), req.user.id]);
    }

    const [updated] = await pool.query(
      `SELECT u.id, u.username, u.full_name, u.role, u.employee_id,
              e.primary_department_id AS department_id,
              d.name AS department_name
       FROM users u
       LEFT JOIN employees e ON e.id = u.employee_id
       LEFT JOIN departments d ON d.id = e.primary_department_id
       WHERE u.id = ? LIMIT 1`,
      [req.user.id]
    );
    return res.json(updated[0]);
  } catch (err) {
    console.error('PUT /auth/profile error:', err);
    return res.status(500).json({ message: 'Không thể cập nhật thông tin tài khoản.' });
  }
});

export default router;
