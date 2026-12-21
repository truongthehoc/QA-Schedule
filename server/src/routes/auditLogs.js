import { Router } from 'express';
import pool from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { ensureAuditTable } from '../middleware/auditLogger.js';

const router = Router();

router.get('/', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    await ensureAuditTable();
    const { q, action, resource, limit = 500 } = req.query;
    const where = [];
    const params = [];

    if (q?.trim()) {
      where.push('(a.username LIKE ? OR a.description LIKE ? OR a.ip_address LIKE ? OR u.full_name LIKE ?)');
      const like = `%${q.trim()}%`;
      params.push(like, like, like, like);
    }
    if (action?.trim()) {
      where.push('a.action = ?');
      params.push(action.trim());
    }
    if (resource?.trim()) {
      where.push('a.resource = ?');
      params.push(resource.trim());
    }

    const safeLimit = Math.min(Math.max(10, Number(limit) || 500), 1000);
    const [rows] = await pool.query(
      `SELECT a.id, a.user_id, a.username, COALESCE(u.full_name, a.user_full_name, a.username) AS user_full_name,
              a.method, a.action, a.resource, a.description, a.ip_address, a.status_code, a.created_at
       FROM audit_logs a
       LEFT JOIN users u ON u.id = a.user_id
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
       ORDER BY a.id DESC
       LIMIT ?`,
      [...params, safeLimit]
    );
    return res.json(rows);
  } catch (err) {
    console.error('GET /audit-logs error:', err);
    return res.status(500).json({ message: 'Không tải được nhật ký hệ thống.' });
  }
});

export default router;
