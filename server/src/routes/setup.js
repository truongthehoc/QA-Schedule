import { Router } from 'express';
import { getDbConfig } from '../db.js';
import { initializeMysqlDatabase, testMysqlConnection } from '../setupService.js';

const router = Router();

router.get('/status', async (req, res) => {
  const cfg = getDbConfig();
  const safeConfig = {
    host: cfg.host,
    port: cfg.port,
    user: cfg.user,
    database: cfg.database,
  };

  try {
    const info = await testMysqlConnection(cfg);
    return res.json({
      connected: true,
      initialized: info.databaseExists && info.missingTables.length === 0,
      version: info.version,
      databaseExists: info.databaseExists,
      existingTables: info.existingTables,
      missingTables: info.missingTables,
      config: safeConfig,
    });
  } catch (err) {
    return res.json({
      connected: false,
      initialized: false,
      message: err.message || 'Không thể kết nối MySQL.',
      config: safeConfig,
    });
  }
});

router.post('/test', async (req, res) => {
  try {
    const result = await testMysqlConnection(req.body || {});
    return res.json(result);
  } catch (err) {
    return res.status(400).json({
      ok: false,
      message: err.message || 'Kết nối MySQL thất bại.',
    });
  }
});

router.post('/init', async (req, res) => {
  try {
    const { seedSampleData = true, ...cfg } = req.body || {};
    const result = await initializeMysqlDatabase(cfg, { seedSampleData });
    return res.json(result);
  } catch (err) {
    return res.status(400).json({
      ok: false,
      message: err.message || 'Không thể khởi tạo database MySQL.',
    });
  }
});

export default router;
