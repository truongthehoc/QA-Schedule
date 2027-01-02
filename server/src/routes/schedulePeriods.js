import { Router } from 'express';
import pool from '../db.js';
import { getDescendantDepartmentIds, requireAuth } from '../middleware/auth.js';
import { getPermissionsForRole } from './permissions.js';

const router = Router();

let tablesEnsured = false;

export async function ensurePeriodTables() {
  if (tablesEnsured) return;

  await pool.query(`
    CREATE TABLE IF NOT EXISTS schedule_periods (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      name VARCHAR(150) NOT NULL,
      start_date DATE NOT NULL,
      end_date DATE NOT NULL,
      mode ENUM('manual', 'auto') NOT NULL DEFAULT 'manual',
      open_at DATETIME NULL,
      close_at DATETIME NULL,
      min_scheduled_days INT UNSIGNED NOT NULL DEFAULT 0,
      status ENUM('draft', 'open', 'closed') NOT NULL DEFAULT 'draft',
      announcement TEXT NULL,
      notify_all TINYINT(1) NOT NULL DEFAULT 1,
      created_by INT UNSIGNED NULL,
      updated_by INT UNSIGNED NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_periods_status (status),
      KEY idx_periods_dates (start_date, end_date)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS schedule_edit_requests (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      period_id INT UNSIGNED NULL,
      department_id INT UNSIGNED NULL,
      assignment_id INT UNSIGNED NULL,
      work_date DATE NULL,
      schedule_slot_id INT UNSIGNED NULL,
      slot_index INT UNSIGNED NULL,
      reason VARCHAR(500) NOT NULL,
      status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
      requested_by INT UNSIGNED NOT NULL,
      requested_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      reviewed_by INT UNSIGNED NULL,
      reviewed_at TIMESTAMP NULL,
      review_note VARCHAR(500) NULL,
      PRIMARY KEY (id),
      KEY idx_edit_req_status (status),
      KEY idx_edit_req_dept (department_id),
      KEY idx_edit_req_user (requested_by)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS system_notifications (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      title VARCHAR(180) NOT NULL,
      message TEXT NULL,
      type VARCHAR(32) NOT NULL DEFAULT 'info',
      period_id INT UNSIGNED NULL,
      created_by INT UNSIGNED NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_sys_notif_created (created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  tablesEnsured = true;
}

export async function createSystemNotification({ title, message = null, type = 'info', periodId = null, userId = null }) {
  try {
    await ensurePeriodTables();
    await pool.query(
      `INSERT INTO system_notifications (title, message, type, period_id, created_by)
       VALUES (?, ?, ?, ?, ?)`,
      [String(title).slice(0, 180), message || null, String(type).slice(0, 32), periodId, userId]
    );
  } catch (err) {
    console.warn('createSystemNotification failed:', err.message);
  }
}

function toSqlDateTime(value) {
  if (!value) return null;
  const str = String(value).trim();
  if (!str) return null;
  // Convert "YYYY-MM-DDTHH:mm" -> "YYYY-MM-DD HH:mm:00"
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(str)) {
    return `${str.slice(0, 10)} ${str.slice(11, 16)}:00`;
  }
  return str;
}

export async function syncAutoPeriodStatuses() {
  await ensurePeriodTables();
  const [autoPeriods] = await pool.query(
    `SELECT id, name, status, open_at, close_at, notify_all, announcement
     FROM schedule_periods
     WHERE mode = 'auto'`
  );
  const now = new Date();
  for (const p of autoPeriods) {
    const openAt = p.open_at ? new Date(p.open_at) : null;
    const closeAt = p.close_at ? new Date(p.close_at) : null;
    let nextStatus = p.status;
    if (closeAt && !Number.isNaN(closeAt.getTime()) && now >= closeAt) {
      nextStatus = 'closed';
    } else if (openAt && !Number.isNaN(openAt.getTime()) && now >= openAt) {
      nextStatus = 'open';
    } else if (openAt && !Number.isNaN(openAt.getTime()) && now < openAt) {
      nextStatus = 'draft';
    }
    if (nextStatus !== p.status) {
      await pool.query('UPDATE schedule_periods SET status = ? WHERE id = ?', [nextStatus, p.id]);
      if (p.notify_all && (nextStatus === 'open' || nextStatus === 'closed')) {
        await createSystemNotification({
          title: nextStatus === 'open' ? `Đã mở kỳ xếp lịch: ${p.name}` : `Đã đóng kỳ xếp lịch: ${p.name}`,
          message:
            p.announcement ||
            (nextStatus === 'open'
              ? 'Kỳ xếp lịch đã tự động mở. Các khoa/phòng có thể xếp lịch và gửi duyệt.'
              : 'Kỳ xếp lịch đã tự động đóng. Bạn chỉ có thể lưu lịch nháp hoặc gửi yêu cầu chỉnh sửa lịch đã duyệt.'),
          type: nextStatus === 'open' ? 'period_open' : 'period_close',
          periodId: p.id,
        });
      }
    }
  }
}

export async function getActiveSchedulePeriod() {
  await syncAutoPeriodStatuses();
  const [rows] = await pool.query(
    `SELECT id, name,
            DATE_FORMAT(start_date, '%Y-%m-%d') AS start_date,
            DATE_FORMAT(end_date, '%Y-%m-%d') AS end_date,
            mode, open_at, close_at, min_scheduled_days, status, announcement, notify_all
     FROM schedule_periods
     WHERE status = 'open'
     ORDER BY start_date DESC, id DESC
     LIMIT 1`
  );
  return rows[0] || null;
}

async function hasPermission(user, permKey) {
  if (user.role === 'admin') return true;
  const perms = await getPermissionsForRole(user.role);
  return perms.includes(permKey);
}

function formatPeriodRow(row) {
  return {
    ...row,
    start_date: row.start_date,
    end_date: row.end_date,
    min_scheduled_days: Number(row.min_scheduled_days) || 0,
    notify_all: Boolean(row.notify_all),
  };
}

// Notifications list (all authenticated users)
router.get('/notifications', requireAuth, async (req, res) => {
  try {
    await ensurePeriodTables();
    const [rows] = await pool.query(
      `SELECT n.id, n.title, n.message, n.type, n.period_id, n.created_at,
              u.full_name AS created_by_name
       FROM system_notifications n
       LEFT JOIN users u ON u.id = n.created_by
       ORDER BY n.created_at DESC, n.id DESC
       LIMIT 30`
    );
    return res.json(rows);
  } catch (err) {
    console.error('GET /schedule-periods/notifications error:', err);
    return res.status(500).json({ message: 'Không tải được thông báo.' });
  }
});

// Active & latest period (all authenticated users)
router.get('/active', requireAuth, async (req, res) => {
  try {
    await syncAutoPeriodStatuses();
    const [rows] = await pool.query(
      `SELECT id, name,
              DATE_FORMAT(start_date, '%Y-%m-%d') AS start_date,
              DATE_FORMAT(end_date, '%Y-%m-%d') AS end_date,
              mode, open_at, close_at, min_scheduled_days, status, announcement, notify_all, updated_at
       FROM schedule_periods
       ORDER BY (status = 'open') DESC, start_date DESC, id DESC
       LIMIT 10`
    );
    const activePeriod = rows.find((r) => r.status === 'open') || null;
    const latestPeriod = rows[0] || null;
    return res.json({
      activePeriod: activePeriod ? formatPeriodRow(activePeriod) : null,
      latestPeriod: latestPeriod ? formatPeriodRow(latestPeriod) : null,
    });
  } catch (err) {
    console.error('GET /schedule-periods/active error:', err);
    return res.status(500).json({ message: 'Không tải được thông tin kỳ xếp lịch.' });
  }
});

// Edit Requests (placed before /:id so Express doesn't match 'edit-requests' as :id)
router.get('/edit-requests', requireAuth, async (req, res) => {
  try {
    await ensurePeriodTables();
    const canApprove = await hasPermission(req.user, 'schedule.approve');
    const [rows] = await pool.query(
      `SELECT r.id, r.period_id, r.department_id, r.assignment_id,
              DATE_FORMAT(r.work_date, '%Y-%m-%d') AS work_date,
              r.schedule_slot_id, r.slot_index, r.reason, r.status,
              r.requested_by, r.requested_at, r.reviewed_by, r.reviewed_at, r.review_note,
              d.name AS department_name,
              p.name AS period_name,
              sl.duty_name,
              sh.start_time, sh.end_time,
              req_u.full_name AS requested_by_name,
              rev_u.full_name AS reviewed_by_name
       FROM schedule_edit_requests r
       LEFT JOIN departments d ON d.id = r.department_id
       LEFT JOIN schedule_periods p ON p.id = r.period_id
       LEFT JOIN schedule_slots sl ON sl.id = r.schedule_slot_id
       LEFT JOIN shifts sh ON sh.id = sl.shift_id
       LEFT JOIN users req_u ON req_u.id = r.requested_by
       LEFT JOIN users rev_u ON rev_u.id = r.reviewed_by
       ${canApprove ? '' : 'WHERE r.requested_by = ?'}
       ORDER BY (r.status = 'pending') DESC, r.requested_at DESC, r.id DESC
       LIMIT 100`,
      canApprove ? [] : [req.user.id]
    );
    return res.json(rows);
  } catch (err) {
    console.error('GET /schedule-periods/edit-requests error:', err);
    return res.status(500).json({ message: 'Không tải được danh sách yêu cầu chỉnh sửa.' });
  }
});

router.post('/edit-requests', requireAuth, async (req, res) => {
  try {
    await ensurePeriodTables();
    const {
      period_id = null,
      department_id = null,
      assignment_id = null,
      work_date = null,
      schedule_slot_id = null,
      slot_index = null,
      reason = '',
    } = req.body || {};
    const cleanReason = String(reason || '').trim();
    if (!cleanReason) {
      return res.status(400).json({ message: 'Vui lòng nhập lý do yêu cầu chỉnh sửa lịch.' });
    }

    let targetDeptId = department_id ? Number(department_id) : null;
    if (!targetDeptId && schedule_slot_id) {
      const [slRows] = await pool.query('SELECT department_id FROM schedule_slots WHERE id = ? LIMIT 1', [Number(schedule_slot_id)]);
      if (slRows[0]) targetDeptId = Number(slRows[0].department_id);
    }
    if (!targetDeptId) {
      const [uRows] = await pool.query(
        `SELECT COALESCE(e.primary_department_id, u.department_id) AS dept_id
         FROM users u
         LEFT JOIN employees e ON e.id = u.employee_id
         WHERE u.id = ? LIMIT 1`,
        [req.user.id]
      );
      if (uRows[0]?.dept_id) targetDeptId = Number(uRows[0].dept_id);
    }

    const [result] = await pool.query(
      `INSERT INTO schedule_edit_requests
         (period_id, department_id, assignment_id, work_date, schedule_slot_id, slot_index, reason, status, requested_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
      [
        period_id ? Number(period_id) : null,
        targetDeptId,
        assignment_id ? Number(assignment_id) : null,
        work_date || null,
        schedule_slot_id ? Number(schedule_slot_id) : null,
        slot_index ? Number(slot_index) : null,
        cleanReason.slice(0, 500),
        req.user.id,
      ]
    );

    await createSystemNotification({
      title: `Yêu cầu chỉnh sửa lịch đã duyệt`,
      message: `${req.user.username} gửi yêu cầu chỉnh sửa${work_date ? ` ngày ${work_date}` : ''}: ${cleanReason}`,
      type: 'edit_request',
      periodId: period_id ? Number(period_id) : null,
      userId: req.user.id,
    });

    const [created] = await pool.query('SELECT * FROM schedule_edit_requests WHERE id = ?', [result.insertId]);
    return res.status(201).json(created[0]);
  } catch (err) {
    console.error('POST /schedule-periods/edit-requests error:', err);
    return res.status(500).json({ message: 'Không thể gửi yêu cầu chỉnh sửa lịch.' });
  }
});

router.post('/edit-requests/:id/approve', requireAuth, async (req, res) => {
  try {
    await ensurePeriodTables();
    const canApprove = await hasPermission(req.user, 'schedule.approve');
    if (!canApprove) {
      return res.status(403).json({ message: 'Bạn chưa được cấp quyền duyệt yêu cầu chỉnh sửa lịch.' });
    }
    const id = Number(req.params.id);
    const reviewNote = String(req.body?.review_note || '').trim().slice(0, 500) || null;
    const [rows] = await pool.query('SELECT * FROM schedule_edit_requests WHERE id = ? LIMIT 1', [id]);
    const reqRow = rows[0];
    if (!reqRow) {
      return res.status(404).json({ message: 'Không tìm thấy yêu cầu chỉnh sửa.' });
    }
    if (reqRow.status !== 'pending') {
      return res.status(409).json({ message: 'Yêu cầu này đã được xử lý trước đó.' });
    }

    let unlocked = 0;
    if (reqRow.schedule_slot_id && reqRow.work_date) {
      const [uRes] = await pool.query(
        `UPDATE assignments
         SET approval_status = 'draft', approved_by = NULL, approved_at = NULL, reject_reason = NULL
         WHERE work_date = ? AND schedule_slot_id = ? AND slot_index = ? AND approval_status IN ('approved', 'pending')`,
        [reqRow.work_date, reqRow.schedule_slot_id, reqRow.slot_index || 1]
      );
      unlocked = uRes.affectedRows || 0;
    } else if (reqRow.department_id) {
      const [depts] = await pool.query('SELECT id, parent_id FROM departments');
      const deptIds = getDescendantDepartmentIds(reqRow.department_id, depts);
      if (deptIds.length > 0) {
        const params = [...deptIds];
        let dateFilter = '';
        if (reqRow.period_id) {
          const [pRows] = await pool.query(
            `SELECT DATE_FORMAT(start_date, '%Y-%m-%d') AS start_date, DATE_FORMAT(end_date, '%Y-%m-%d') AS end_date
             FROM schedule_periods WHERE id = ? LIMIT 1`,
            [reqRow.period_id]
          );
          if (pRows[0]) {
            dateFilter = 'AND a.work_date BETWEEN ? AND ?';
            params.push(pRows[0].start_date, pRows[0].end_date);
          }
        }
        const [uRes] = await pool.query(
          `UPDATE assignments a
           JOIN schedule_slots sl ON sl.id = a.schedule_slot_id
           SET a.approval_status = 'draft', a.approved_by = NULL, a.approved_at = NULL, a.reject_reason = NULL
           WHERE sl.department_id IN (${deptIds.map(() => '?').join(',')})
             AND a.approval_status IN ('approved', 'pending')
             ${dateFilter}`,
          params
        );
        unlocked = uRes.affectedRows || 0;
      }
    }

    await pool.query(
      `UPDATE schedule_edit_requests
       SET status = 'approved', reviewed_by = ?, reviewed_at = NOW(), review_note = ?
       WHERE id = ?`,
      [req.user.id, reviewNote, id]
    );

    await createSystemNotification({
      title: 'Đã cho phép chỉnh sửa lịch',
      message: `Yêu cầu chỉnh sửa #${id} đã được duyệt (${unlocked} ô lịch đã mở khóa để chỉnh sửa).${reviewNote ? ` Ghi chú: ${reviewNote}` : ''}`,
      type: 'edit_approved',
      periodId: reqRow.period_id,
      userId: req.user.id,
    });

    return res.json({ ok: true, unlocked });
  } catch (err) {
    console.error('POST /schedule-periods/edit-requests/:id/approve error:', err);
    return res.status(500).json({ message: 'Không thể duyệt yêu cầu chỉnh sửa.' });
  }
});

router.post('/edit-requests/:id/reject', requireAuth, async (req, res) => {
  try {
    await ensurePeriodTables();
    const canApprove = await hasPermission(req.user, 'schedule.approve');
    if (!canApprove) {
      return res.status(403).json({ message: 'Bạn chưa được cấp quyền từ chối yêu cầu chỉnh sửa lịch.' });
    }
    const id = Number(req.params.id);
    const reviewNote = String(req.body?.review_note || '').trim().slice(0, 500) || null;
    const [rows] = await pool.query('SELECT * FROM schedule_edit_requests WHERE id = ? LIMIT 1', [id]);
    const reqRow = rows[0];
    if (!reqRow) {
      return res.status(404).json({ message: 'Không tìm thấy yêu cầu chỉnh sửa.' });
    }
    if (reqRow.status !== 'pending') {
      return res.status(409).json({ message: 'Yêu cầu này đã được xử lý trước đó.' });
    }

    await pool.query(
      `UPDATE schedule_edit_requests
       SET status = 'rejected', reviewed_by = ?, reviewed_at = NOW(), review_note = ?
       WHERE id = ?`,
      [req.user.id, reviewNote, id]
    );

    await createSystemNotification({
      title: 'Từ chối yêu cầu chỉnh sửa lịch',
      message: `Yêu cầu chỉnh sửa #${id} đã bị từ chối.${reviewNote ? ` Lý do: ${reviewNote}` : ''}`,
      type: 'edit_rejected',
      periodId: reqRow.period_id,
      userId: req.user.id,
    });

    return res.json({ ok: true });
  } catch (err) {
    console.error('POST /schedule-periods/edit-requests/:id/reject error:', err);
    return res.status(500).json({ message: 'Không thể từ chối yêu cầu chỉnh sửa.' });
  }
});

// Periods CRUD
router.get('/', requireAuth, async (req, res) => {
  try {
    await syncAutoPeriodStatuses();
    const [rows] = await pool.query(
      `SELECT id, name,
              DATE_FORMAT(start_date, '%Y-%m-%d') AS start_date,
              DATE_FORMAT(end_date, '%Y-%m-%d') AS end_date,
              mode, open_at, close_at, min_scheduled_days, status, announcement, notify_all,
              created_by, updated_by, created_at, updated_at
       FROM schedule_periods
       ORDER BY start_date DESC, id DESC`
    );
    return res.json(rows.map(formatPeriodRow));
  } catch (err) {
    console.error('GET /schedule-periods error:', err);
    return res.status(500).json({ message: 'Không tải được danh sách kỳ xếp lịch.' });
  }
});

router.post('/', requireAuth, async (req, res) => {
  try {
    await ensurePeriodTables();
    if (!(await hasPermission(req.user, 'schedule_periods.manage'))) {
      return res.status(403).json({ message: 'Bạn chưa được cấp quyền quản lý / mở đóng kỳ xếp lịch.' });
    }
    const {
      name,
      start_date,
      end_date,
      mode = 'manual',
      open_at = null,
      close_at = null,
      min_scheduled_days = 0,
      status = 'draft',
      announcement = '',
      notify_all = true,
    } = req.body || {};

    if (!name?.trim() || !start_date || !end_date) {
      return res.status(400).json({ message: 'Vui lòng nhập tên kỳ, ngày bắt đầu và ngày kết thúc.' });
    }
    if (end_date < start_date) {
      return res.status(400).json({ message: 'Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.' });
    }
    const safeMode = mode === 'auto' ? 'auto' : 'manual';
    const safeStatus = ['draft', 'open', 'closed'].includes(status) ? status : 'draft';
    const safeMinDays = Math.max(0, Number(min_scheduled_days) || 0);
    const cleanAnnouncement = String(announcement || '').trim() || null;

    const [result] = await pool.query(
      `INSERT INTO schedule_periods
         (name, start_date, end_date, mode, open_at, close_at, min_scheduled_days, status, announcement, notify_all, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        name.trim(),
        start_date,
        end_date,
        safeMode,
        safeMode === 'auto' ? toSqlDateTime(open_at) : null,
        safeMode === 'auto' ? toSqlDateTime(close_at) : null,
        safeMinDays,
        safeStatus,
        cleanAnnouncement,
        notify_all ? 1 : 0,
        req.user.id,
        req.user.id,
      ]
    );

    if (safeMode === 'auto') {
      await syncAutoPeriodStatuses();
    } else if (notify_all && safeStatus === 'open') {
      await createSystemNotification({
        title: `Đã mở kỳ xếp lịch: ${name.trim()}`,
        message: cleanAnnouncement || `Kỳ xếp lịch từ ${start_date} đến ${end_date} đã mở. Tối thiểu ${safeMinDays} ngày.`,
        type: 'period_open',
        periodId: result.insertId,
        userId: req.user.id,
      });
    }

    const [rows] = await pool.query(
      `SELECT id, name,
              DATE_FORMAT(start_date, '%Y-%m-%d') AS start_date,
              DATE_FORMAT(end_date, '%Y-%m-%d') AS end_date,
              mode, open_at, close_at, min_scheduled_days, status, announcement, notify_all, created_at, updated_at
       FROM schedule_periods WHERE id = ? LIMIT 1`,
      [result.insertId]
    );
    return res.status(201).json(formatPeriodRow(rows[0]));
  } catch (err) {
    console.error('POST /schedule-periods error:', err);
    return res.status(500).json({ message: 'Không thể tạo kỳ xếp lịch.' });
  }
});

router.put('/:id', requireAuth, async (req, res) => {
  try {
    await ensurePeriodTables();
    if (!(await hasPermission(req.user, 'schedule_periods.manage'))) {
      return res.status(403).json({ message: 'Bạn chưa được cấp quyền quản lý / mở đóng kỳ xếp lịch.' });
    }
    const id = Number(req.params.id);
    const {
      name,
      start_date,
      end_date,
      mode = 'manual',
      open_at = null,
      close_at = null,
      min_scheduled_days = 0,
      status = 'draft',
      announcement = '',
      notify_all = true,
    } = req.body || {};

    if (!name?.trim() || !start_date || !end_date) {
      return res.status(400).json({ message: 'Vui lòng nhập tên kỳ, ngày bắt đầu và ngày kết thúc.' });
    }
    if (end_date < start_date) {
      return res.status(400).json({ message: 'Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.' });
    }
    const safeMode = mode === 'auto' ? 'auto' : 'manual';
    const safeStatus = ['draft', 'open', 'closed'].includes(status) ? status : 'draft';
    const safeMinDays = Math.max(0, Number(min_scheduled_days) || 0);
    const cleanAnnouncement = String(announcement || '').trim() || null;

    await pool.query(
      `UPDATE schedule_periods
       SET name = ?, start_date = ?, end_date = ?, mode = ?, open_at = ?, close_at = ?,
           min_scheduled_days = ?, status = ?, announcement = ?, notify_all = ?, updated_by = ?
       WHERE id = ?`,
      [
        name.trim(),
        start_date,
        end_date,
        safeMode,
        safeMode === 'auto' ? toSqlDateTime(open_at) : null,
        safeMode === 'auto' ? toSqlDateTime(close_at) : null,
        safeMinDays,
        safeStatus,
        cleanAnnouncement,
        notify_all ? 1 : 0,
        req.user.id,
        id,
      ]
    );

    if (safeMode === 'auto') {
      await syncAutoPeriodStatuses();
    }

    const [rows] = await pool.query(
      `SELECT id, name,
              DATE_FORMAT(start_date, '%Y-%m-%d') AS start_date,
              DATE_FORMAT(end_date, '%Y-%m-%d') AS end_date,
              mode, open_at, close_at, min_scheduled_days, status, announcement, notify_all, created_at, updated_at
       FROM schedule_periods WHERE id = ? LIMIT 1`,
      [id]
    );
    if (!rows[0]) return res.status(404).json({ message: 'Không tìm thấy kỳ xếp lịch.' });
    return res.json(formatPeriodRow(rows[0]));
  } catch (err) {
    console.error('PUT /schedule-periods/:id error:', err);
    return res.status(500).json({ message: 'Không thể cập nhật kỳ xếp lịch.' });
  }
});

router.post('/:id/open', requireAuth, async (req, res) => {
  try {
    await ensurePeriodTables();
    if (!(await hasPermission(req.user, 'schedule_periods.manage'))) {
      return res.status(403).json({ message: 'Bạn chưa được cấp quyền mở kỳ xếp lịch.' });
    }
    const id = Number(req.params.id);
    const [rows] = await pool.query(
      `SELECT id, name, DATE_FORMAT(start_date, '%Y-%m-%d') AS start_date, DATE_FORMAT(end_date, '%Y-%m-%d') AS end_date,
              min_scheduled_days, announcement, notify_all
       FROM schedule_periods WHERE id = ? LIMIT 1`,
      [id]
    );
    const period = rows[0];
    if (!period) return res.status(404).json({ message: 'Không tìm thấy kỳ xếp lịch.' });

    await pool.query(
      `UPDATE schedule_periods SET status = 'open', mode = 'manual', updated_by = ? WHERE id = ?`,
      [req.user.id, id]
    );

    if (period.notify_all) {
      await createSystemNotification({
        title: `Đã mở kỳ xếp lịch: ${period.name}`,
        message:
          period.announcement ||
          `Kỳ xếp lịch (${period.start_date} → ${period.end_date}) đã được mở.${period.min_scheduled_days > 0 ? ` Tối thiểu ${period.min_scheduled_days} ngày xếp lịch trước khi gửi duyệt.` : ''}`,
        type: 'period_open',
        periodId: id,
        userId: req.user.id,
      });
    }

    return res.json({ ok: true, status: 'open' });
  } catch (err) {
    console.error('POST /schedule-periods/:id/open error:', err);
    return res.status(500).json({ message: 'Không thể mở kỳ xếp lịch.' });
  }
});

router.post('/:id/close', requireAuth, async (req, res) => {
  try {
    await ensurePeriodTables();
    if (!(await hasPermission(req.user, 'schedule_periods.manage'))) {
      return res.status(403).json({ message: 'Bạn chưa được cấp quyền đóng kỳ xếp lịch.' });
    }
    const id = Number(req.params.id);
    const [rows] = await pool.query(
      `SELECT id, name, DATE_FORMAT(start_date, '%Y-%m-%d') AS start_date, DATE_FORMAT(end_date, '%Y-%m-%d') AS end_date,
              announcement, notify_all
       FROM schedule_periods WHERE id = ? LIMIT 1`,
      [id]
    );
    const period = rows[0];
    if (!period) return res.status(404).json({ message: 'Không tìm thấy kỳ xếp lịch.' });

    await pool.query(
      `UPDATE schedule_periods SET status = 'closed', mode = 'manual', updated_by = ? WHERE id = ?`,
      [req.user.id, id]
    );

    if (period.notify_all) {
      await createSystemNotification({
        title: `Đã đóng kỳ xếp lịch: ${period.name}`,
        message:
          period.announcement ||
          `Kỳ xếp lịch (${period.start_date} → ${period.end_date}) đã đóng. Nếu cần chỉnh sửa lịch đã duyệt, vui lòng gửi yêu cầu chỉnh sửa.`,
        type: 'period_close',
        periodId: id,
        userId: req.user.id,
      });
    }

    return res.json({ ok: true, status: 'closed' });
  } catch (err) {
    console.error('POST /schedule-periods/:id/close error:', err);
    return res.status(500).json({ message: 'Không thể đóng kỳ xếp lịch.' });
  }
});

router.delete('/:id', requireAuth, async (req, res) => {
  try {
    await ensurePeriodTables();
    if (!(await hasPermission(req.user, 'schedule_periods.manage'))) {
      return res.status(403).json({ message: 'Bạn chưa được cấp quyền xóa kỳ xếp lịch.' });
    }
    const id = Number(req.params.id);
    await pool.query('DELETE FROM schedule_periods WHERE id = ?', [id]);
    return res.json({ message: 'Đã xóa kỳ xếp lịch.' });
  } catch (err) {
    console.error('DELETE /schedule-periods/:id error:', err);
    return res.status(500).json({ message: 'Không thể xóa kỳ xếp lịch.' });
  }
});

export default router;
