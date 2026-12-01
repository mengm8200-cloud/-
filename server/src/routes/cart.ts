import { Router } from 'express';
import { z } from 'zod';
import { currentUserId, requireAuth } from '../auth.js';
import { all, get, run, type DB } from '../db.js';
import { conflict, idParam, notFound, parse, parseJson, productImage, specText } from '../util.js';

const MAX_QTY = 99;

interface CartRow {
  id: number;
  sku_id: number;
  quantity: number;
  selected: number;
  product_id: number;
  title: string;
  spec_values: string;
  price: number;
  stock: number;
  on_sale: number;
}

export function cartRouter(db: DB) {
  const router = Router();
  router.use(requireAuth);

  const findSku = (skuId: number) =>
    get<{ id: number; stock: number; on_sale: number }>(
      db,
      'SELECT s.id, s.stock, p.on_sale FROM skus s JOIN products p ON p.id = s.product_id WHERE s.id = $skuId',
      { skuId },
    );

  const cartCount = (userId: number) =>
    get<{ n: number | null }>(db, 'SELECT SUM(quantity) AS n FROM cart_items WHERE user_id = $userId', { userId })?.n ?? 0;

  function assertStock(stock: number, quantity: number) {
    if (stock <= 0) throw conflict('该规格已售罄');
    if (quantity > stock) throw conflict(`库存不足，最多可购买 ${stock} 件`);
  }

  router.get('/', (req, res) => {
    const userId = currentUserId(req);
    const items = all<CartRow>(
      db,
      `SELECT c.id, c.sku_id, c.quantity, c.selected, s.product_id, p.title, s.spec_values, s.price, s.stock, p.on_sale
       FROM cart_items c
       JOIN skus s ON s.id = c.sku_id
       JOIN products p ON p.id = s.product_id
       WHERE c.user_id = $userId
       ORDER BY c.created_at DESC, c.id DESC`,
      { userId },
    ).map((r) => {
      const available = !!r.on_sale && r.stock > 0;
      return {
        id: r.id,
        skuId: r.sku_id,
        productId: r.product_id,
        title: r.title,
        image: productImage(r.product_id),
        specText: specText(parseJson(r.spec_values, {})),
        price: r.price,
        quantity: r.quantity,
        stock: r.stock,
        // 失效商品不可勾选
        selected: available && !!r.selected,
        available,
      };
    });
    const selected = items.filter((i) => i.selected);
    res.json({
      items,
      summary: {
        selectedCount: selected.length,
        selectedQuantity: selected.reduce((n, i) => n + i.quantity, 0),
        goodsAmount: selected.reduce((n, i) => n + i.price * i.quantity, 0),
      },
    });
  });

  router.get('/count', (req, res) => {
    res.json({ count: cartCount(currentUserId(req)) });
  });

  router.post('/', (req, res) => {
    const userId = currentUserId(req);
    const body = parse(
      z.object({ skuId: idParam, quantity: z.number().int().min(1).max(MAX_QTY).default(1) }),
      req.body,
    );
    const sku = findSku(body.skuId);
    if (!sku || !sku.on_sale) throw notFound('商品不存在或已下架');
    const existing = get<{ quantity: number }>(
      db,
      'SELECT quantity FROM cart_items WHERE user_id = $userId AND sku_id = $skuId',
      { userId, skuId: body.skuId },
    );
    const quantity = (existing?.quantity ?? 0) + body.quantity;
    if (quantity > MAX_QTY) throw conflict(`单个商品最多购买 ${MAX_QTY} 件`);
    assertStock(sku.stock, quantity);
    run(
      db,
      `INSERT INTO cart_items (user_id, sku_id, quantity) VALUES ($userId, $skuId, $quantity)
       ON CONFLICT (user_id, sku_id) DO UPDATE SET quantity = excluded.quantity, selected = 1`,
      { userId, skuId: body.skuId, quantity },
    );
    res.status(201).json({ count: cartCount(userId) });
  });

  router.patch('/:id', (req, res) => {
    const userId = currentUserId(req);
    const id = parse(idParam, req.params.id);
    const body = parse(
      z.object({ quantity: z.number().int().min(1).max(MAX_QTY).optional(), selected: z.boolean().optional() }),
      req.body,
    );
    const item = get<{ sku_id: number }>(db, 'SELECT sku_id FROM cart_items WHERE id = $id AND user_id = $userId', {
      id,
      userId,
    });
    if (!item) throw notFound('购物车中没有该商品');
    if (body.quantity !== undefined) {
      assertStock(findSku(item.sku_id)?.stock ?? 0, body.quantity);
      run(db, 'UPDATE cart_items SET quantity = $q WHERE id = $id', { q: body.quantity, id });
    }
    if (body.selected !== undefined) {
      run(db, 'UPDATE cart_items SET selected = $s WHERE id = $id', { s: body.selected ? 1 : 0, id });
    }
    res.json({ count: cartCount(userId) });
  });

  router.post('/select-all', (req, res) => {
    const userId = currentUserId(req);
    const { selected } = parse(z.object({ selected: z.boolean() }), req.body);
    run(db, 'UPDATE cart_items SET selected = $s WHERE user_id = $userId', { s: selected ? 1 : 0, userId });
    res.json({ count: cartCount(userId) });
  });

  router.delete('/', (req, res) => {
    const userId = currentUserId(req);
    const { ids } = parse(z.object({ ids: z.array(idParam).min(1).max(200) }), req.body);
    const placeholders = ids.map((_, i) => `$id${i}`).join(',');
    run(db, `DELETE FROM cart_items WHERE user_id = $userId AND id IN (${placeholders})`, {
      userId,
      ...Object.fromEntries(ids.map((id, i) => [`id${i}`, id])),
    });
    res.json({ count: cartCount(userId) });
  });

  return router;
}
