import { Router } from 'express';
import { currentUserId, requireAuth } from '../auth.js';
import { get, run, type DB } from '../db.js';
import { idParam, notFound, parse } from '../util.js';
import { queryProductSummaries } from './catalog.js';

export function favoritesRouter(db: DB) {
  const router = Router();
  router.use(requireAuth);

  router.get('/', (req, res) => {
    const userId = currentUserId(req);
    // 按收藏时间倒序
    const items = queryProductSummaries(
      db,
      'p.id IN (SELECT product_id FROM favorites WHERE user_id = $userId)',
      { userId },
      `ORDER BY (SELECT created_at FROM favorites f WHERE f.user_id = $userId AND f.product_id = p.id) DESC, p.id DESC`,
    );
    res.json(items);
  });

  router.post('/:productId', (req, res) => {
    const userId = currentUserId(req);
    const productId = parse(idParam, req.params.productId);
    if (!get(db, 'SELECT 1 FROM products WHERE id = $productId', { productId })) throw notFound('商品不存在');
    run(db, 'INSERT OR IGNORE INTO favorites (user_id, product_id) VALUES ($userId, $productId)', {
      userId,
      productId,
    });
    res.status(201).json({ isFavorite: true });
  });

  router.delete('/:productId', (req, res) => {
    const userId = currentUserId(req);
    const productId = parse(idParam, req.params.productId);
    run(db, 'DELETE FROM favorites WHERE user_id = $userId AND product_id = $productId', { userId, productId });
    res.json({ isFavorite: false });
  });

  return router;
}
