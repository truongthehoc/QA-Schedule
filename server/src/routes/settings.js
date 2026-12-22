import { Router } from 'express';
import pool from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

const DEFAULT_SETTINGS = {
  schedule_name_format: 'title_last_name', // 'title_last_name' | 'full_name' | 'last_name'
  app_name: 'Hệ thống Xếp lịch',
  developer_name: '',
  company_name: 'Thuận Mỹ',
  company_logo: '',
  company_address: '',
  company_tax_code: '',
  theme_primary_color: '#0c4453',
  theme_secondary_color: '#dfeef1',
  theme_bg_color: '',
  seo_title: 'Thuận Mỹ — Quản lý Danh mục & Xếp lịch Bệnh viện',
  seo_description: 'Hệ thống quản lý danh mục khoa/phòng, chức danh, ca làm việc và xếp lịch trực bệnh viện.',
  seo_keywords: 'xếp lịch, lịch trực, bệnh viện, quản lý ca',
  seo_og_image: '',
};

const PUBLIC_KEYS = [
  'app_name',
  'developer_name',
  'company_name',
  'company_logo',
  'company_address',
  'company_tax_code',
  'theme_primary_color',
  'theme_secondary_color',
  'theme_bg_color',
  'seo_title',
  'seo_description',
  'seo_keywords',
  'seo_og_image',
];

let ensured = false;

async function ensureTable() {
  if (ensured) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS system_settings (
      setting_key VARCHAR(64) NOT NULL,
      setting_value LONGTEXT NOT NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (setting_key)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  // Upgrade existing VARCHAR(255) column to LONGTEXT for base64 logo storage
  try {
    await pool.query(`ALTER TABLE system_settings MODIFY setting_value LONGTEXT NOT NULL`);
  } catch {
    // ignore if already LONGTEXT
  }
  ensured = true;
}

export async function readAllSettings() {
  await ensureTable();
  const [rows] = await pool.query('SELECT setting_key, setting_value FROM system_settings');
  const result = { ...DEFAULT_SETTINGS };
  rows.forEach((r) => {
    if (r.setting_key in result) {
      result[r.setting_key] = r.setting_value;
    }
  });
  return result;
}

// Public binary endpoint serving company_logo as a real HTTP image URL for og:image crawlers
router.get('/og-image', async (req, res) => {
  try {
    const all = await readAllSettings();
    const logo = String(all.company_logo || '').trim();
    if (!logo) return res.status(404).end();
    if (/^https?:\/\//i.test(logo)) {
      return res.redirect(302, logo);
    }
    const match = logo.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/s);
    if (!match) return res.status(404).end();
    const mimeType = match[1];
    const buffer = Buffer.from(match[2], 'base64');
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.send(buffer);
  } catch (err) {
    console.error('GET /settings/og-image error:', err);
    return res.status(404).end();
  }
});

// Public branding endpoint for Login page & Favicon before auth
router.get('/public', async (req, res) => {
  try {
    const all = await readAllSettings();
    const pub = {};
    PUBLIC_KEYS.forEach((k) => {
      pub[k] = all[k];
    });
    return res.json(pub);
  } catch (err) {
    console.error('GET /settings/public error:', err);
    return res.json({
      app_name: DEFAULT_SETTINGS.app_name,
      developer_name: '',
      company_name: DEFAULT_SETTINGS.company_name,
      company_logo: '',
      company_address: '',
      company_tax_code: '',
      theme_primary_color: DEFAULT_SETTINGS.theme_primary_color,
      theme_secondary_color: DEFAULT_SETTINGS.theme_secondary_color,
      theme_bg_color: '',
      seo_title: DEFAULT_SETTINGS.seo_title,
      seo_description: DEFAULT_SETTINGS.seo_description,
      seo_keywords: DEFAULT_SETTINGS.seo_keywords,
      seo_og_image: '',
    });
  }
});

router.get('/', requireAuth, async (req, res) => {
  try {
    const result = await readAllSettings();
    return res.json(result);
  } catch (err) {
    console.error('GET /settings error:', err);
    return res.status(500).json({ message: 'Không tải được cấu hình hệ thống.' });
  }
});

router.put('/', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    await ensureTable();
    const entries = Object.entries(req.body || {}).filter(([k]) => k in DEFAULT_SETTINGS);
    for (const [key, value] of entries) {
      await pool.query(
        `INSERT INTO system_settings (setting_key, setting_value)
         VALUES (?, ?)
         ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)`,
        [key, String(value ?? '')]
      );
    }
    const result = await readAllSettings();
    return res.json(result);
  } catch (err) {
    console.error('PUT /settings error:', err);
    return res.status(500).json({ message: 'Không lưu được cấu hình hệ thống.' });
  }
});

export default router;
