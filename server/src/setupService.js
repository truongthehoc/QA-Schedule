import fs from 'node:fs';
import path from 'node:path';
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import { SERVER_ROOT, resetPool, saveEnvConfig } from './db.js';

export const CORE_TABLES = [
  'departments',
  'job_titles',
  'employees',
  'users',
  'role_permissions',
  'system_settings',
  'shifts',
  'schedule_slots',
  'assignments',
  'audit_logs',
];

export function normalizeDbConfig(raw = {}) {
  const host = String(raw.host || '127.0.0.1').trim();
  const port = Number(raw.port || 3306);
  const user = String(raw.user || 'root').trim();
  const password = raw.password !== undefined ? String(raw.password) : '';
  const database = String(raw.database || 'qa_schedule').trim();

  if (!host) throw new Error('Vui lòng nhập MySQL Host.');
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Cổng MySQL (Port) không hợp lệ.');
  if (!user) throw new Error('Vui lòng nhập tài khoản MySQL (User).');
  if (!/^[a-zA-Z0-9_]+$/.test(database)) {
    throw new Error('Tên database chỉ nên chứa chữ cái không dấu, số và dấu gạch dưới (_).');
  }

  return { host, port, user, password, database };
}

async function openServerConnection(cfg) {
  return mysql.createConnection({
    host: cfg.host,
    port: cfg.port,
    user: cfg.user,
    password: cfg.password,
    multipleStatements: true,
    charset: 'utf8mb4',
    connectTimeout: 6000,
  });
}

async function inspectTables(conn, dbName) {
  const [dbs] = await conn.query('SHOW DATABASES LIKE ?', [dbName]);
  if (!dbs.length) {
    return { databaseExists: false, existingTables: [], missingTables: [...CORE_TABLES] };
  }
  const [rows] = await conn.query(
    `SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?`,
    [dbName]
  );
  const existingSet = new Set(rows.map((r) => r.name));
  const existingTables = CORE_TABLES.filter((t) => existingSet.has(t));
  const missingTables = CORE_TABLES.filter((t) => !existingSet.has(t));
  return { databaseExists: true, existingTables, missingTables };
}

export async function testMysqlConnection(rawCfg) {
  const cfg = normalizeDbConfig(rawCfg);
  const conn = await openServerConnection(cfg);
  try {
    const [verRows] = await conn.query('SELECT VERSION() AS version');
    const info = await inspectTables(conn, cfg.database);
    return {
      ok: true,
      version: verRows[0]?.version || 'unknown',
      database: cfg.database,
      ...info,
    };
  } finally {
    await conn.end();
  }
}

export async function initializeMysqlDatabase(rawCfg, { seedSampleData = true } = {}) {
  const cfg = normalizeDbConfig(rawCfg);
  const conn = await openServerConnection(cfg);

  try {
    const schemaPath = path.join(SERVER_ROOT, 'schema.sql');
    let schemaSql = fs.readFileSync(schemaPath, 'utf8');
    // Support custom database name selected in the setup UI
    schemaSql = schemaSql.replace(/`qa_schedule`/g, `\`${cfg.database}\``);
    await conn.query(schemaSql);

    await conn.query(`USE \`${cfg.database}\``);

    if (seedSampleData) {
      const seedPath = path.join(SERVER_ROOT, 'seed.sql');
      let seedSql = fs.readFileSync(seedPath, 'utf8');
      seedSql = seedSql.replace(/`qa_schedule`/g, `\`${cfg.database}\``);
      await conn.query(seedSql);

      const passwordHash = await bcrypt.hash('Admin@123', 10);
      await conn.query(
        `INSERT IGNORE INTO users (username, password_hash, full_name, role, employee_id, department_id) VALUES
          ('admin', ?, 'Quản trị hệ thống', 'admin', NULL, NULL),
          ('ql_ngoai', ?, 'Lê Quốc Bảo', 'manager', 3, 1),
          ('ql_capcuu', ?, 'Nguyễn Thành Công', 'manager', 1, 7),
          ('dd_vy', ?, 'Bùi Thảo Vy', 'staff', 7, 7)`,
        [passwordHash, passwordHash, passwordHash, passwordHash]
      );
    }

    const info = await inspectTables(conn, cfg.database);

    saveEnvConfig(cfg);
    await resetPool(cfg);

    return {
      ok: true,
      database: cfg.database,
      seeded: Boolean(seedSampleData),
      ...info,
    };
  } finally {
    await conn.end();
  }
}
