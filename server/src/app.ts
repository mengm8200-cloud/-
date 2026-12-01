import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { authenticate } from './auth.js';
import type { DB } from './db.js';
import { addressesRouter } from './routes/addresses.js';
import { authRouter } from './routes/auth.js';
import { cartRouter } from './routes/cart.js';
import { catalogRouter } from './routes/catalog.js';
import { favoritesRouter } from './routes/favorites.js';
import { ordersRouter } from './routes/orders.js';
import { errorHandler, notFound } from './util.js';

export function createApp(db: DB, options: { staticDir?: string } = {}) {
  const app = express();
  app.disable('x-powered-by');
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
  api.use('/orders', ordersRouter(db));
  api.use(catalogRouter(db));
  api.use(() => {
    throw notFound('接口不存在');
  });
  app.use('/api', api);

  // 生产环境：同时托管前端构建产物（client/dist），并对前端路由做 SPA 回退
  const staticDir = options.staticDir ?? fileURLToPath(new URL('../../client/dist', import.meta.url));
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
