import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

async function main() {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    multipleStatements: true,
    charset: 'utf8mb4',
  });

  try {
    const schemaSql = fs.readFileSync(path.join(rootDir, 'schema.sql'), 'utf8');
    await connection.query(schemaSql);
    console.log('✓ Đã tạo database & các bảng core.');

    const seedSql = fs.readFileSync(path.join(rootDir, 'seed.sql'), 'utf8');
    await connection.query(seedSql);
    console.log('✓ Đã nạp dữ liệu mẫu khoa/phòng, chức danh, nhân viên.');

    const dbName = process.env.DB_NAME || 'qa_schedule';
    await connection.query(`USE \`${dbName}\``);

    const passwordHash = await bcrypt.hash('Admin@123', 10);
    await connection.query(
      `INSERT IGNORE INTO users (username, password_hash, full_name, role, employee_id, department_id) VALUES
        ('admin', ?, 'Quản trị hệ thống', 'admin', NULL, NULL),
        ('ql_ngoai', ?, 'Lê Quốc Bảo', 'manager', 3, 1),
        ('ql_capcuu', ?, 'Nguyễn Thành Công', 'manager', 1, 7),
        ('dd_vy', ?, 'Bùi Thảo Vy', 'staff', 7, 7)`,
      [passwordHash, passwordHash, passwordHash, passwordHash]
    );
    console.log('✓ Đã tạo tài khoản mẫu (admin / ql_ngoai / ql_capcuu / dd_vy — mật khẩu: Admin@123).');
  } finally {
    await connection.end();
  }
}

main().catch((err) => {
  console.error('Lỗi khởi tạo database:', err.message);
  process.exit(1);
});
