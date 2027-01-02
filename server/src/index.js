import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import authRoutes from './routes/auth.js';
import departmentRoutes from './routes/departments.js';
import jobTitleRoutes from './routes/jobTitles.js';
import employeeRoutes from './routes/employees.js';
import userRoutes from './routes/users.js';
import setupRoutes from './routes/setup.js';
import settingsRoutes, { readAllSettings } from './routes/settings.js';
import shiftRoutes from './routes/shifts.js';
import scheduleRoutes from './routes/schedule.js';
import schedulePeriodRoutes from './routes/schedulePeriods.js';
import permissionRoutes from './routes/permissions.js';
import auditLogRoutes from './routes/auditLogs.js';
import backupRoutes, { startBackupScheduler } from './routes/backup.js';
import { auditMiddleware } from './middleware/auditLogger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const app = express();
const PORT = Number(process.env.PORT || 3004);

app.use(cors({ origin: process.env.CORS_ORIGIN || '*' }));
app.use(express.json({ limit: '10mb' }));
app.use(auditMiddleware);

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', service: 'QA Schedule API' });
});

app.use('/api/setup', setupRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/shifts', shiftRoutes);
app.use('/api/schedule', scheduleRoutes);
app.use('/api/schedule-periods', schedulePeriodRoutes);
app.use('/api/permissions', permissionRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/departments', departmentRoutes);
app.use('/api/job-titles', jobTitleRoutes);
app.use('/api/employees', employeeRoutes);
app.use('/api/users', userRoutes);
app.use('/api/audit-logs', auditLogRoutes);
app.use('/api/backup', backupRoutes);

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Serve built React frontend (client/dist) with dynamic SEO meta injection for Zalo/FB/Google crawlers
const clientDistDir = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(clientDistDir)) {
  const indexHtmlPath = path.join(clientDistDir, 'index.html');
  app.use(express.static(clientDistDir, { index: false }));
  app.get(/^(?!\/api(?:\/|$)).*/, async (req, res) => {
    try {
      let html = fs.readFileSync(indexHtmlPath, 'utf8');
      const settings = await readAllSettings().catch(() => ({}));
      const fallbackTitle = [settings.company_name, settings.app_name].filter(Boolean).join(' — ') || 'QA Schedule';
      const title = String(settings.seo_title || '').trim() || fallbackTitle;
      const desc = String(settings.seo_description || '').trim();
      const keywords = String(settings.seo_keywords || '').trim();
      const customOgImage = String(settings.seo_og_image || '').trim();
      const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
      const host = String(req.headers['x-forwarded-host'] || req.get('host') || '').split(',')[0].trim();
      const fallbackLogoOgUrl = settings.company_logo && host ? `${proto}://${host}/api/settings/og-image` : '';
      const ogImage = customOgImage || fallbackLogoOgUrl;

      const metaTags = [
        `<title>${escapeHtml(title)}</title>`,
        `<meta property="og:title" content="${escapeHtml(title)}" />`,
        `<meta property="og:type" content="website" />`,
        `<meta name="twitter:card" content="${ogImage ? 'summary_large_image' : 'summary'}" />`,
        `<meta name="twitter:title" content="${escapeHtml(title)}" />`,
      ];
      if (desc) {
        metaTags.push(`<meta name="description" content="${escapeHtml(desc)}" />`);
        metaTags.push(`<meta property="og:description" content="${escapeHtml(desc)}" />`);
        metaTags.push(`<meta name="twitter:description" content="${escapeHtml(desc)}" />`);
      }
      if (keywords) {
        metaTags.push(`<meta name="keywords" content="${escapeHtml(keywords)}" />`);
      }
      if (ogImage) {
        metaTags.push(`<meta property="og:image" content="${escapeHtml(ogImage)}" />`);
        metaTags.push(`<meta name="twitter:image" content="${escapeHtml(ogImage)}" />`);
      }

      html = html.replace(/<title>[\s\S]*?<\/title>/i, metaTags.join('\n    '));
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.send(html);
    } catch {
      return res.sendFile(indexHtmlPath);
    }
  });
}

app.listen(PORT, () => {
  startBackupScheduler();
  console.log(`QA Schedule API đang chạy tại http://localhost:${PORT}`);
});
