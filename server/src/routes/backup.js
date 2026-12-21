import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import pool, { SERVER_ROOT } from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { recordAuditLog } from '../middleware/auditLogger.js';

const router = Router();

const BACKUP_DIR = path.join(SERVER_ROOT, 'backups');
const CONFIG_FILE = path.join(BACKUP_DIR, 'backup_config.json');
const MAX_BACKUPS = 3;

// Ordered parent -> child for safe inserts
const BACKUP_TABLES = [
  'departments',
  'job_titles',
  'employees',
  'users',
  'role_permissions',
  'system_settings',
  'shifts',
  'schedule_slots',
  'assignments',
];

function ensureBackupDir() {
  if (!fs.existsSync(BACKUP_DIR)) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
  }
}

function readBackupConfig() {
  ensureBackupDir();
  const defaults = {
    auto_enabled: false,
    frequency: 'daily', // 'daily' | 'weekly'
    time: '02:00',
    last_auto_date: null,
  };
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      return { ...defaults, ...JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')) };
    }
  } catch {
    // ignore
  }
  return defaults;
}

function saveBackupConfig(cfg) {
  ensureBackupDir();
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2), 'utf8');
}

function listBackupFiles() {
  ensureBackupDir();
  return fs
    .readdirSync(BACKUP_DIR)
    .filter((f) => f.endsWith('.json') && f !== 'backup_config.json')
    .map((filename) => {
      const fullPath = path.join(BACKUP_DIR, filename);
      const stat = fs.statSync(fullPath);
      const isAuto = filename.includes('_auto');
      return {
        filename,
        size: stat.size,
        created_at: stat.mtime.toISOString(),
        type: isAuto ? 'auto' : 'manual',
      };
    })
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
}

function pruneOldBackups() {
  const files = listBackupFiles();
  if (files.length <= MAX_BACKUPS) return;
  files.slice(MAX_BACKUPS).forEach((f) => {
    try {
      fs.unlinkSync(path.join(BACKUP_DIR, f.filename));
    } catch {
      // ignore
    }
  });
}

async function createSnapshot(trigger = 'manual') {
  ensureBackupDir();
  const tables = {};
  for (const tableName of BACKUP_TABLES) {
    try {
      const [rows] = await pool.query(`SELECT * FROM \`${tableName}\``);
      tables[tableName] = rows;
    } catch {
      // table may not exist yet
      tables[tableName] = [];
    }
  }

  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  const filename = `backup_${stamp}_${trigger}.json`;
  const payload = {
    meta: {
      app: 'QA Schedule',
      version: 1,
      trigger,
      created_at: now.toISOString(),
    },
    tables,
  };

  fs.writeFileSync(path.join(BACKUP_DIR, filename), JSON.stringify(payload), 'utf8');
  pruneOldBackups();

  const stat = fs.statSync(path.join(BACKUP_DIR, filename));
  return { filename, size: stat.size, created_at: now.toISOString(), type: trigger };
}

async function restoreFromSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== 'object' || !snapshot.tables || typeof snapshot.tables !== 'object') {
    throw new Error('File sao lưu không đúng định dạng.');
  }

  const conn = await pool.getConnection();
  try {
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    await conn.beginTransaction();

    for (const tableName of [...BACKUP_TABLES].reverse()) {
      if (!(tableName in snapshot.tables)) continue;
      try {
        await conn.query(`DELETE FROM \`${tableName}\``);
      } catch {
        // table may not exist yet
      }
    }

    for (const tableName of BACKUP_TABLES) {
      const rows = snapshot.tables[tableName];
      if (!Array.isArray(rows) || !rows.length) continue;
      const cols = Object.keys(rows[0]);
      if (!cols.length) continue;
      const colList = cols.map((c) => `\`${c}\``).join(', ');
      const placeholders = cols.map(() => '?').join(', ');
      for (const row of rows) {
        const vals = cols.map((c) => {
          const v = row[c];
          if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(v)) {
            return v.slice(0, 19).replace('T', ' ');
          }
          return v;
        });
        await conn.query(`INSERT INTO \`${tableName}\` (${colList}) VALUES (${placeholders})`, vals);
      }
    }

    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
    conn.release();
  }
}

function sanitizeFilename(name) {
  const base = path.basename(String(name || ''));
  if (!base.endsWith('.json') || base === 'backup_config.json') {
    return null;
  }
  return base;
}

// Auto-backup scheduler (checks every 60s)
let schedulerStarted = false;
export function startBackupScheduler() {
  if (schedulerStarted) return;
  schedulerStarted = true;
  setInterval(async () => {
    try {
      const cfg = readBackupConfig();
      if (!cfg.auto_enabled) return;

      const now = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      const hhmm = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
      const todayKey = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

      if (hhmm !== cfg.time) return;
      if (cfg.last_auto_date === todayKey) return;
      if (cfg.frequency === 'weekly' && now.getDay() !== 0) return;

      const snap = await createSnapshot('auto');
      saveBackupConfig({ ...cfg, last_auto_date: todayKey });
      await recordAuditLog({
        username: 'system',
        userFullName: 'Hệ thống tự động',
        method: 'POST',
        action: 'BACKUP',
        resource: 'backup',
        description: `Tự động sao lưu hệ thống (${snap.filename})`,
        statusCode: 200,
      });
      console.log('✓ Đã tự động sao lưu:', snap.filename);
    } catch (err) {
      console.warn('Auto-backup error:', err.message);
    }
  }, 60 * 1000);
}

router.get('/', requireAuth, requireRole('admin'), (req, res) => {
  return res.json({
    config: readBackupConfig(),
    backups: listBackupFiles(),
    maxBackups: MAX_BACKUPS,
  });
});

router.put('/config', requireAuth, requireRole('admin'), (req, res) => {
  const current = readBackupConfig();
  const next = {
    ...current,
    auto_enabled: Boolean(req.body?.auto_enabled),
    frequency: req.body?.frequency === 'weekly' ? 'weekly' : 'daily',
    time: /^\d{2}:\d{2}$/.test(String(req.body?.time || '')) ? req.body.time : '02:00',
  };
  saveBackupConfig(next);
  return res.json({ config: next });
});

router.post('/create', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const snap = await createSnapshot('manual');
    return res.status(201).json({
      backup: snap,
      backups: listBackupFiles(),
    });
  } catch (err) {
    console.error('POST /backup/create error:', err);
    return res.status(500).json({ message: 'Không thể tạo bản sao lưu.' });
  }
});

router.get('/download/:filename', requireAuth, requireRole('admin'), (req, res) => {
  const safe = sanitizeFilename(req.params.filename);
  if (!safe) return res.status(400).json({ message: 'Tên file không hợp lệ.' });
  const fullPath = path.join(BACKUP_DIR, safe);
  if (!fs.existsSync(fullPath)) return res.status(404).json({ message: 'Không tìm thấy bản sao lưu.' });
  return res.download(fullPath, safe);
});

router.post('/restore/:filename', requireAuth, requireRole('admin'), async (req, res) => {
  const safe = sanitizeFilename(req.params.filename);
  if (!safe) return res.status(400).json({ message: 'Tên file không hợp lệ.' });
  const fullPath = path.join(BACKUP_DIR, safe);
  if (!fs.existsSync(fullPath)) return res.status(404).json({ message: 'Không tìm thấy bản sao lưu.' });

  try {
    const snapshot = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
    await restoreFromSnapshot(snapshot);
    return res.json({ ok: true, message: `Đã khôi phục dữ liệu từ bản sao lưu ${safe}.` });
  } catch (err) {
    console.error('POST /backup/restore error:', err);
    return res.status(500).json({ message: err.message || 'Không thể khôi phục dữ liệu.' });
  }
});

router.post('/restore-upload', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    await restoreFromSnapshot(req.body?.snapshot);
    return res.json({ ok: true, message: 'Đã khôi phục dữ liệu từ file tải lên.' });
  } catch (err) {
    console.error('POST /backup/restore-upload error:', err);
    return res.status(400).json({ message: err.message || 'Không thể khôi phục từ file tải lên.' });
  }
});

router.delete('/:filename', requireAuth, requireRole('admin'), (req, res) => {
  const safe = sanitizeFilename(req.params.filename);
  if (!safe) return res.status(400).json({ message: 'Tên file không hợp lệ.' });
  const fullPath = path.join(BACKUP_DIR, safe);
  if (fs.existsSync(fullPath)) {
    fs.unlinkSync(fullPath);
  }
  return res.json({ ok: true, backups: listBackupFiles() });
});

export default router;
