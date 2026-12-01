import { createApp } from './app.js';
import { config } from './config.js';
import { openDb } from './db.js';
import { DEMO_ADMIN, DEMO_USER, isSeeded, seed } from './seed.js';

const db = openDb(config.dbFile);
if (!isSeeded(db)) {
  seed(db);
  console.log(`首次启动，已写入演示数据。演示账号：${DEMO_USER.phone} / ${DEMO_USER.password}`);
  if (process.env.NODE_ENV !== 'production') {
    console.log(`演示管理员：${DEMO_ADMIN.phone} / ${DEMO_ADMIN.password}（请在“我的 → 管理后台”上传收款码）`);
  }
}

const server = createApp(db).listen(config.port, () => {
  console.log(`🛍️  拾光商城 API 已启动：http://localhost:${config.port}/api`);
});

function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
