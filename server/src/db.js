import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const SERVER_ROOT = path.resolve(__dirname, '..');
export const ENV_PATH = path.join(SERVER_ROOT, '.env');

dotenv.config({ path: ENV_PATH });

export function getDbConfig() {
  return {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'qa_schedule',
  };
}

function createPoolFromConfig(cfg) {
  return mysql.createPool({
    host: cfg.host,
    port: Number(cfg.port || 3306),
    user: cfg.user,
    password: cfg.password || '',
    database: cfg.database,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    charset: 'utf8mb4',
  });
}

let activePool = createPoolFromConfig(getDbConfig());

export function getPool() {
  return activePool;
}

export async function resetPool(cfg) {
  const prevPool = activePool;
  activePool = createPoolFromConfig(cfg);
  try {
    await prevPool.end();
  } catch {
    // ignore closing previous idle pool
  }
}

export function saveEnvConfig(cfg) {
  let existing = '';
  if (fs.existsSync(ENV_PATH)) {
    existing = fs.readFileSync(ENV_PATH, 'utf8');
  }

  const updates = {
    DB_HOST: cfg.host,
    DB_PORT: String(cfg.port || 3306),
    DB_USER: cfg.user,
    DB_PASSWORD: cfg.password ?? '',
    DB_NAME: cfg.database,
  };

  const lines = existing ? existing.split(/\r?\n/) : [];
  const seen = new Set();
  const nextLines = lines.map((line) => {
    const match = line.match(/^([A-Z0-9_]+)=/);
    if (match && match[1] in updates) {
      seen.add(match[1]);
      return `${match[1]}=${updates[match[1]]}`;
    }
    return line;
  });

  Object.entries(updates).forEach(([k, v]) => {
    if (!seen.has(k)) nextLines.push(`${k}=${v}`);
  });

  fs.writeFileSync(ENV_PATH, nextLines.join('\n').trim() + '\n', 'utf8');

  process.env.DB_HOST = updates.DB_HOST;
  process.env.DB_PORT = updates.DB_PORT;
  process.env.DB_USER = updates.DB_USER;
  process.env.DB_PASSWORD = updates.DB_PASSWORD;
  process.env.DB_NAME = updates.DB_NAME;
}

// Proxy pool so existing route modules always query the active pool
const poolProxy = {
  query: (...args) => activePool.query(...args),
  execute: (...args) => activePool.execute(...args),
  getConnection: (...args) => activePool.getConnection(...args),
};

export default poolProxy;
