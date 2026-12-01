import { createApp } from './app.js';
import { config } from './config.js';
import { openDb } from './db.js';
import { DEMO_ADMIN, DEMO_USER, isSeeded, seed } from './seed.js';

const db = openDb(config.dbFile);
const production = process.env.NODE_ENV === 'production';

if (production && !process.env.JWT_SECRET) {
  console.error('缺少 JWT_SECRET：请在 .env 中设置一串足够长的随机字符（可用 openssl rand -hex 32 生成）');
  process.exit(1);
}

if (!isSeeded(db)) {
  seed(db);
  if (production) {
    console.log('首次启动，已写入演示商品。');
  } else {
    console.log(`首次启动，已写入演示数据。演示账号：${DEMO_USER.phone} / ${DEMO_USER.password}`);
    console.log(`演示管理员：${DEMO_ADMIN.phone} / ${DEMO_ADMIN.password}（请在“我的 → 管理后台”上传收款码）`);
  }
}

const hasAdmin = !!db.prepare(`SELECT 1 FROM users WHERE role = 'admin' LIMIT 1`).get();
if (!hasAdmin) {
  console.warn('⚠️  还没有管理员账号，请运行：npm run create-admin -- <手机号> <密码>');
}

const server = createApp(db).listen(config.port, () => {
  console.log(`🛍️  拾光商城已启动：http://localhost:${config.port}`);
});

function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
