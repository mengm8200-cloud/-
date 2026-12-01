/**
 * 创建管理员，或把已有账号设为管理员并重置密码。
 * 用法：npm run create-admin -- <手机号> <密码> [昵称]
 */
import { hashPassword } from './auth.js';
import { config } from './config.js';
import { get, openDb, run } from './db.js';

const [phone, password, nickname = '管理员'] = process.argv.slice(2);
if (!phone || !/^1\d{10}$/.test(phone) || !password || password.length < 6) {
  console.error('用法：npm run create-admin -- <11 位手机号> <至少 6 位密码> [昵称]');
  process.exit(1);
}

const db = openDb(config.dbFile);
const existing = get<{ id: number }>(db, 'SELECT id FROM users WHERE phone = $phone', { phone });
if (existing) {
  run(db, `UPDATE users SET role = 'admin', password_hash = $hash WHERE id = $id`, {
    id: existing.id,
    hash: hashPassword(password),
  });
  console.log(`已将 ${phone} 设为管理员，并更新了密码`);
} else {
  run(db, `INSERT INTO users (phone, nickname, password_hash, role) VALUES ($phone, $nickname, $hash, 'admin')`, {
    phone,
    nickname,
    hash: hashPassword(password),
  });
  console.log(`已创建管理员 ${phone}`);
}
db.close();
