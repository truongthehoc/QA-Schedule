import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import authRoutes from './routes/auth.js';
import departmentRoutes from './routes/departments.js';
import jobTitleRoutes from './routes/jobTitles.js';
import employeeRoutes from './routes/employees.js';
import userRoutes from './routes/users.js';
import setupRoutes from './routes/setup.js';
import settingsRoutes from './routes/settings.js';
import shiftRoutes from './routes/shifts.js';
import scheduleRoutes from './routes/schedule.js';
import permissionRoutes from './routes/permissions.js';
import auditLogRoutes from './routes/auditLogs.js';
import backupRoutes, { startBackupScheduler } from './routes/backup.js';
import { auditMiddleware } from './middleware/auditLogger.js';

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT || 4000);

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
app.use('/api/permissions', permissionRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/departments', departmentRoutes);
app.use('/api/job-titles', jobTitleRoutes);
app.use('/api/employees', employeeRoutes);
app.use('/api/users', userRoutes);
app.use('/api/audit-logs', auditLogRoutes);
app.use('/api/backup', backupRoutes);

app.listen(PORT, () => {
  startBackupScheduler();
  console.log(`QA Schedule API đang chạy tại http://localhost:${PORT}`);
});
