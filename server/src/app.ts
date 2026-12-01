import { existsSync } from 'node:fs';
import express, { type RequestHandler } from 'express';
import { authenticate } from './auth.js';
import type { DB } from './db.js';
import { createNotifier } from './notify.js';
import { config } from './config.js';
import { addressesRouter } from './routes/addresses.js';
import { adminRouter } from './routes/admin.js';
import { authRouter } from './routes/auth.js';
import { cartRouter } from './routes/cart.js';
import { catalogRouter } from './routes/catalog.js';
import { favoritesRouter } from './routes/favorites.js';
import { ordersRouter } from './routes/orders.js';
import { paymentRouter } from './routes/payment.js';
import { createSmsProvider, type SmsProvider } from './sms.js';
import { errorHandler, notFound } from './util.js';

/** 允许手机 App 跨域调用 API（登录态通过 Authorization 头传递，不使用 Cookie） */
function cors(origins: string[]): RequestHandler {
  const allowed = new Set(origins);
  return (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && allowed.has(origin)) {
      res.set({
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
        'Access-Control-Allow-Headers': 'Authorization,Content-Type',
        'Access-Control-Max-Age': '86400',
        Vary: 'Origin',
      });
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
    }
    next();
  };
}

export function createApp(
  db: DB,
  options: { staticDir?: string; uploadDir?: string; sms?: SmsProvider | null } = {},
) {
  const uploadDir = options.uploadDir ?? config.uploadDir;
  const notifier = createNotifier(db, options.sms === undefined ? createSmsProvider() : options.sms);
  const app = express();
  app.disable('x-powered-by');
  app.use('/api', cors(config.corsOrigins));
  // 上传图片（base64）的接口允许更大的请求体；其余接口限制为 100kb。
  // 先解析过的请求体，后面的解析器会自动跳过。
  app.use(['/api/orders/:id/proof', '/api/admin/payment-settings/qrcodes/:method'], express.json({ limit: '8mb' }));
  app.use(express.json({ limit: '100kb' }));

  const api = express.Router();
  api.use(authenticate(db));
  api.get('/health', (_req, res) => {
    res.json({ ok: true });
  });
  api.use('/auth', authRouter(db));
  api.use('/cart', cartRouter(db));
  api.use('/addresses', addressesRouter(db));
  api.use('/favorites', favoritesRouter(db));
  api.use('/orders', ordersRouter(db, uploadDir, notifier));
  api.use('/payment', paymentRouter(db, uploadDir));
  api.use('/admin', adminRouter(db, uploadDir, notifier));
  api.use(catalogRouter(db));
  api.use(() => {
    throw notFound('接口不存在');
  });
  app.use('/api', api);

  // 生产环境：同时托管前端构建产物（手机网页版 + 管理后台），并对前端路由做 SPA 回退
  const staticDir = options.staticDir ?? config.staticDir;
  if (existsSync(staticDir)) {
    app.use(express.static(staticDir, { index: false, maxAge: '1h' }));
    app.use((req, res, next) => {
      if (req.method !== 'GET' || !req.accepts('html')) return next();
      res.set('Cache-Control', 'no-cache').sendFile('index.html', { root: staticDir });
    });
  }

  app.use(errorHandler);
  return app;
}
