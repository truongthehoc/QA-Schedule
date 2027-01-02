import pool from '../db.js';

let ensured = false;

export async function ensureAuditTable() {
  if (ensured) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS audit_logs (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      user_id INT UNSIGNED NULL,
      username VARCHAR(64) NULL,
      user_full_name VARCHAR(150) NULL,
      method VARCHAR(10) NOT NULL,
      action VARCHAR(32) NOT NULL,
      resource VARCHAR(64) NOT NULL,
      description VARCHAR(255) NOT NULL,
      ip_address VARCHAR(64) NULL,
      status_code INT NOT NULL DEFAULT 200,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_audit_created (created_at),
      KEY idx_audit_action (action),
      KEY idx_audit_resource (resource)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  ensured = true;
}

const RESOURCE_LABELS = {
  auth: 'Tài khoản',
  departments: 'Khoa / Phòng',
  'job-titles': 'Chức danh',
  employees: 'Nhân viên',
  shifts: 'Ca làm việc',
  schedule: 'Lịch làm việc',
  'schedule-periods': 'Kỳ xếp lịch',
  users: 'Người dùng',
  permissions: 'Phân quyền',
  settings: 'Cấu hình / Cài đặt',
  backup: 'Sao lưu & Khôi phục',
  setup: 'Cấu hình MySQL',
};

function inferAction(method, urlPath) {
  if (urlPath.includes('/auth/login')) return 'LOGIN';
  if (urlPath.includes('/auth/register')) return 'REGISTER';
  if (urlPath.includes('/import')) return 'IMPORT';
  if (urlPath.includes('/copy-week')) return 'COPY';
  if (urlPath.includes('/schedule/submit')) return 'SUBMIT';
  if (urlPath.includes('/schedule/approve')) return 'APPROVE';
  if (urlPath.includes('/schedule/reject')) return 'REJECT';
  if (urlPath.includes('/schedule-periods') && urlPath.includes('/open')) return 'OPEN_PERIOD';
  if (urlPath.includes('/schedule-periods') && urlPath.includes('/close')) return 'CLOSE_PERIOD';
  if (urlPath.includes('/edit-requests') && urlPath.includes('/approve')) return 'APPROVE_EDIT';
  if (urlPath.includes('/edit-requests') && urlPath.includes('/reject')) return 'REJECT_EDIT';
  if (urlPath.includes('/edit-requests')) return 'REQUEST_EDIT';
  if (urlPath.includes('/backup/restore')) return 'RESTORE';
  if (urlPath.includes('/backup/create')) return 'BACKUP';
  if (method === 'POST') return 'CREATE';
  if (method === 'PUT' || method === 'PATCH') return 'UPDATE';
  if (method === 'DELETE') return 'DELETE';
  return method;
}

function inferResource(urlPath) {
  const clean = urlPath.replace(/^\/api\//, '').split('?')[0];
  return clean.split('/')[0] || 'system';
}

function buildDescription(action, resource, urlPath, body) {
  const resLabel = RESOURCE_LABELS[resource] || resource;
  if (action === 'LOGIN') return `Đăng nhập hệ thống (${body?.username || ''})`;
  if (action === 'REGISTER') return `Tự đăng ký tài khoản (${body?.username || ''})`;
  if (action === 'IMPORT') return `Import Excel vào ${resLabel}`;
  if (action === 'COPY') return `Sao chép lịch tuần trước sang tuần mới`;
  if (action === 'SUBMIT') return `Gửi duyệt lịch làm việc (${body?.start || ''} → ${body?.end || ''})`;
  if (action === 'APPROVE') return `Duyệt lịch làm việc (${body?.start || ''} → ${body?.end || ''})`;
  if (action === 'REJECT') return `Từ chối duyệt lịch làm việc (${body?.start || ''} → ${body?.end || ''})`;
  if (action === 'OPEN_PERIOD') return `Mở kỳ xếp lịch`;
  if (action === 'CLOSE_PERIOD') return `Đóng kỳ xếp lịch`;
  if (action === 'REQUEST_EDIT') return `Gửi yêu cầu chỉnh sửa lịch đã duyệt`;
  if (action === 'APPROVE_EDIT') return `Chấp nhận yêu cầu chỉnh sửa lịch`;
  if (action === 'REJECT_EDIT') return `Từ chối yêu cầu chỉnh sửa lịch`;
  if (action === 'BACKUP') return `Tạo bản sao lưu hệ thống`;
  if (action === 'RESTORE') return `Khôi phục hệ thống từ bản sao lưu`;
  if (urlPath.includes('/auth/profile')) return `Cập nhật thông tin tài khoản cá nhân`;
  if (urlPath.includes('/schedule/assignments')) {
    return body?.employee_id
      ? `Phân ca trực ngày ${body.work_date || ''}`
      : `Bỏ phân công ô lịch ngày ${body?.work_date || ''}`;
  }
  const target = body?.name || body?.full_name || body?.username || body?.code || body?.duty_name || '';
  const verb = action === 'CREATE' ? 'Thêm mới' : action === 'UPDATE' ? 'Cập nhật' : action === 'DELETE' ? 'Xóa' : action;
  return target ? `${verb} ${resLabel}: ${target}` : `${verb} ${resLabel}`;
}

export async function recordAuditLog({
  userId = null,
  username = null,
  userFullName = null,
  method = 'POST',
  action = 'CREATE',
  resource = 'system',
  description = '',
  ipAddress = null,
  statusCode = 200,
}) {
  try {
    await ensureAuditTable();
    await pool.query(
      `INSERT INTO audit_logs (user_id, username, user_full_name, method, action, resource, description, ip_address, status_code)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [userId, username, userFullName, method, action, resource, description.slice(0, 250), ipAddress, statusCode]
    );
  } catch (err) {
    console.warn('auditLog write failed:', err.message);
  }
}

export function auditMiddleware(req, res, next) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    return next();
  }
  const urlPath = req.originalUrl || req.url || '';
  if (urlPath.includes('/audit-logs') || urlPath.includes('/setup/test')) {
    return next();
  }

  const startedBody = req.body ? { ...req.body } : {};
  // Never log passwords
  delete startedBody.password;
  delete startedBody.current_password;
  delete startedBody.new_password;

  res.on('finish', () => {
    const action = inferAction(req.method, urlPath);
    const resource = inferResource(urlPath);
    const description = buildDescription(action, resource, urlPath, startedBody);
    const username = req.user?.username || startedBody.username || 'system';
    const userId = req.user?.id || null;
    const ip =
      (req.headers['x-forwarded-for'] || '').toString().split(',')[0].trim() ||
      req.socket?.remoteAddress ||
      '';

    recordAuditLog({
      userId,
      username,
      userFullName: req.user?.full_name || null,
      method: req.method,
      action,
      resource,
      description,
      ipAddress: ip,
      statusCode: res.statusCode,
    });
  });

  return next();
}
