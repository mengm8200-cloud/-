import { createApp } from './app.js';
import { config } from './config.js';
import { openDb } from './db.js';
import { DEMO_USER, isSeeded, seed } from './seed.js';

const db = openDb(config.dbFile);
if (!isSeeded(db)) {
  seed(db);
  console.log(`首次启动，已写入演示数据。演示账号：${DEMO_USER.phone} / ${DEMO_USER.password}`);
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
