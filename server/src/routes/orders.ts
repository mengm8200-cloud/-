import { randomInt } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { currentUserId, requireAuth } from '../auth.js';
import { config } from '../config.js';
import { all, get, run, tx, type DB, type Params } from '../db.js';
import {
  badRequest,
  conflict,
  HttpError,
  idParam,
  notFound,
  parse,
  parseJson,
  productImage,
  specText,
  sqlTime,
} from '../util.js';
import { findAddress, findDefaultAddress, type Address } from './addresses.js';

export const ORDER_STATUS = ['pending_payment', 'pending_shipment', 'shipped', 'completed', 'cancelled'] as const;
export type OrderStatus = (typeof ORDER_STATUS)[number];

const itemsSchema = z
  .array(z.object({ skuId: idParam, quantity: z.number().int().min(1).max(99) }))
  .min(1, '请选择要购买的商品')
  .max(50, '一次最多购买 50 种商品');

const iso = (t: string | null) => (t ? `${t.replace(' ', 'T')}Z` : null);

export function calcShipping(goodsAmount: number) {
  return goodsAmount >= config.freeShippingThreshold ? 0 : config.shippingFee;
}

interface CheckoutLine {
  skuId: number;
  productId: number;
  title: string;
  specText: string;
  image: string;
  price: number;
  quantity: number;
  stock: number;
}

/** 校验商品与库存并计算金额。同一 SKU 出现多次时合并数量。 */
function buildCheckout(db: DB, rawItems: z.infer<typeof itemsSchema>) {
  const merged = new Map<number, number>();
  for (const { skuId, quantity } of rawItems) merged.set(skuId, (merged.get(skuId) ?? 0) + quantity);

  const lines: CheckoutLine[] = [...merged].map(([skuId, quantity]) => {
    const row = get<{
      product_id: number;
      title: string;
      spec_values: string;
      price: number;
      stock: number;
      on_sale: number;
    }>(
      db,
      `SELECT s.product_id, p.title, s.spec_values, s.price, s.stock, p.on_sale
       FROM skus s JOIN products p ON p.id = s.product_id WHERE s.id = $skuId`,
      { skuId },
    );
    if (!row || !row.on_sale) throw conflict('部分商品已下架，请返回重新选择');
    const spec = specText(parseJson(row.spec_values, {}));
    if (row.stock < quantity) {
      throw conflict(
        row.stock === 0
          ? `「${row.title}${spec ? ` ${spec}` : ''}」已售罄`
          : `「${row.title}${spec ? ` ${spec}` : ''}」库存不足，仅剩 ${row.stock} 件`,
      );
    }
    return {
      skuId,
      productId: row.product_id,
      title: row.title,
      specText: spec,
      image: productImage(row.product_id),
      price: row.price,
      quantity,
      stock: row.stock,
    };
  });

  const goodsAmount = lines.reduce((sum, l) => sum + l.price * l.quantity, 0);
  const shippingFee = calcShipping(goodsAmount);
  return { lines, goodsAmount, shippingFee, totalAmount: goodsAmount + shippingFee };
}

function generateOrderNo() {
  const now = new Date();
  const pad = (n: number, w = 2) => String(n).padStart(w, '0');
  const stamp =
    `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}` +
    `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return stamp + pad(randomInt(0, 1_000_000), 6);
}

function restoreStock(db: DB, orderId: number) {
  run(
    db,
    `UPDATE skus SET stock = stock + (
       SELECT SUM(quantity) FROM order_items oi WHERE oi.order_id = $orderId AND oi.sku_id = skus.id)
     WHERE id IN (SELECT sku_id FROM order_items WHERE order_id = $orderId)`,
    { orderId },
  );
}

/** 关闭超时未支付的订单并释放库存（惰性执行：每次读取订单前调用） */
export function expireOrders(db: DB, userId: number) {
  const now = sqlTime();
  const expired = all<{ id: number }>(
    db,
    `SELECT id FROM orders WHERE user_id = $userId AND status = 'pending_payment' AND expires_at <= $now`,
    { userId, now },
  );
  if (!expired.length) return;
  tx(db, () => {
    for (const { id } of expired) {
      const changed = run(
        db,
        `UPDATE orders SET status = 'cancelled', cancelled_at = $now, cancel_reason = '超时未支付，系统自动取消'
         WHERE id = $id AND status = 'pending_payment'`,
        { id, now },
      ).changes;
      if (changed) restoreStock(db, id);
    }
  });
}

interface OrderRow {
  id: number;
  order_no: string;
  status: OrderStatus;
  goods_amount: number;
  shipping_fee: number;
  total_amount: number;
  address: string;
  remark: string;
  pay_method: string | null;
  cancel_reason: string | null;
  created_at: string;
  expires_at: string;
  paid_at: string | null;
  shipped_at: string | null;
  completed_at: string | null;
  cancelled_at: string | null;
}

interface OrderItemRow {
  id: number;
  order_id: number;
  product_id: number;
  sku_id: number;
  title: string;
  spec_text: string;
  image: string;
  price: number;
  quantity: number;
}

const toOrderItem = (i: OrderItemRow) => ({
  id: i.id,
  productId: i.product_id,
  skuId: i.sku_id,
  title: i.title,
  specText: i.spec_text,
  image: i.image,
  price: i.price,
  quantity: i.quantity,
});

function toOrder(o: OrderRow, items: OrderItemRow[]) {
  return {
    id: o.id,
    orderNo: o.order_no,
    status: o.status,
    goodsAmount: o.goods_amount,
    shippingFee: o.shipping_fee,
    totalAmount: o.total_amount,
    totalQuantity: items.reduce((n, i) => n + i.quantity, 0),
    address: parseJson<Omit<Address, 'id' | 'isDefault'> | null>(o.address, null),
    remark: o.remark,
    payMethod: o.pay_method,
    cancelReason: o.cancel_reason,
    createdAt: iso(o.created_at)!,
    expiresAt: iso(o.expires_at)!,
    paidAt: iso(o.paid_at),
    shippedAt: iso(o.shipped_at),
    completedAt: iso(o.completed_at),
    cancelledAt: iso(o.cancelled_at),
    items: items.map(toOrderItem),
  };
}

export function ordersRouter(db: DB) {
  const router = Router();
  router.use(requireAuth);

  function loadOrder(userId: number, id: number) {
    expireOrders(db, userId);
    const order = get<OrderRow>(db, 'SELECT * FROM orders WHERE id = $id AND user_id = $userId', { id, userId });
    if (!order) throw notFound('订单不存在');
    return order;
  }

  function orderResponse(order: OrderRow) {
    const items = all<OrderItemRow>(db, 'SELECT * FROM order_items WHERE order_id = $id ORDER BY id', { id: order.id });
    return toOrder(order, items);
  }

  /** 状态流转：仅当订单处于 from 状态时才更新，防止重复操作 */
  function transition(userId: number, id: number, from: OrderStatus, set: string, params = {}, after?: () => void) {
    const order = loadOrder(userId, id);
    if (order.status !== from) {
      throw conflict(order.status === 'cancelled' ? '订单已取消' : '订单状态已变化，请刷新后重试');
    }
    tx(db, () => {
      const changed = run(db, `UPDATE orders SET ${set} WHERE id = $id AND status = $from`, {
        id,
        from,
        ...params,
      }).changes;
      if (!changed) throw conflict('订单状态已变化，请刷新后重试');
      after?.();
    });
    return orderResponse(loadOrder(userId, id));
  }

  router.post('/preview', (req, res) => {
    const userId = currentUserId(req);
    const body = parse(z.object({ items: itemsSchema, addressId: idParam.optional() }), req.body);
    const checkout = buildCheckout(db, body.items);
    // 指定的地址不存在（如已删除）时回退到默认地址
    const address = (body.addressId && findAddress(db, userId, body.addressId)) || findDefaultAddress(db, userId);
    res.json({
      items: checkout.lines,
      goodsAmount: checkout.goodsAmount,
      shippingFee: checkout.shippingFee,
      totalAmount: checkout.totalAmount,
      freeShippingThreshold: config.freeShippingThreshold,
      address: address ?? null,
    });
  });

  router.post('/', (req, res) => {
    const userId = currentUserId(req);
    const body = parse(
      z.object({
        items: itemsSchema,
        addressId: idParam,
        remark: z.string().trim().max(100, '备注最多 100 个字').default(''),
        fromCart: z.boolean().default(false),
      }),
      req.body,
    );
    const address = findAddress(db, userId, body.addressId);
    if (!address) throw badRequest('请选择收货地址');

    const orderId = tx(db, () => {
      const checkout = buildCheckout(db, body.items);
      const now = new Date();
      const expiresAt = new Date(now.getTime() + config.paymentTimeoutMinutes * 60_000);

      const id = Number(
        run(
          db,
          `INSERT INTO orders (order_no, user_id, status, goods_amount, shipping_fee, total_amount, address, remark,
             created_at, expires_at)
           VALUES ($orderNo, $userId, 'pending_payment', $goods, $shipping, $total, $address, $remark, $createdAt, $expiresAt)`,
          {
            orderNo: generateOrderNo(),
            userId,
            goods: checkout.goodsAmount,
            shipping: checkout.shippingFee,
            total: checkout.totalAmount,
            address: JSON.stringify({
              name: address.name,
              phone: address.phone,
              region: address.region,
              detail: address.detail,
            }),
            remark: body.remark,
            createdAt: sqlTime(now),
            expiresAt: sqlTime(expiresAt),
          },
        ).lastInsertRowid,
      );

      for (const line of checkout.lines) {
        // 带条件扣减库存，防止并发超卖
        const { changes } = run(db, 'UPDATE skus SET stock = stock - $q WHERE id = $skuId AND stock >= $q', {
          q: line.quantity,
          skuId: line.skuId,
        });
        if (!changes) throw conflict(`「${line.title}」库存不足`);
        run(
          db,
          `INSERT INTO order_items (order_id, product_id, sku_id, title, spec_text, image, price, quantity)
           VALUES ($orderId, $productId, $skuId, $title, $specText, $image, $price, $quantity)`,
          {
            orderId: id,
            productId: line.productId,
            skuId: line.skuId,
            title: line.title,
            specText: line.specText,
            image: line.image,
            price: line.price,
            quantity: line.quantity,
          },
        );
      }

      if (body.fromCart) {
        const skuIds = checkout.lines.map((l) => l.skuId);
        run(
          db,
          `DELETE FROM cart_items WHERE user_id = $userId AND sku_id IN (${skuIds.map((_, i) => `$s${i}`).join(',')})`,
          { userId, ...Object.fromEntries(skuIds.map((s, i) => [`s${i}`, s])) },
        );
      }
      return id;
    });

    res.status(201).json(orderResponse(loadOrder(userId, orderId)));
  });

  router.get('/', (req, res) => {
    const userId = currentUserId(req);
    const query = parse(
      z.object({
        status: z.enum(ORDER_STATUS).optional(),
        page: z.coerce.number().int().min(1).default(1),
        pageSize: z.coerce.number().int().min(1).max(50).default(10),
      }),
      req.query,
    );
    expireOrders(db, userId);
    const where = query.status ? 'user_id = $userId AND status = $status' : 'user_id = $userId';
    const params: Params = query.status ? { userId, status: query.status } : { userId };
    const total = get<{ n: number }>(db, `SELECT COUNT(*) AS n FROM orders WHERE ${where}`, params)?.n ?? 0;
    const orders = all<OrderRow>(db, `SELECT * FROM orders WHERE ${where} ORDER BY id DESC LIMIT $limit OFFSET $offset`, {
      ...params,
      limit: query.pageSize,
      offset: (query.page - 1) * query.pageSize,
    });
    const items = orders.length
      ? all<OrderItemRow>(
          db,
          `SELECT * FROM order_items WHERE order_id IN (${orders.map((o) => o.id).join(',')}) ORDER BY id`,
        )
      : [];
    res.json({
      items: orders.map((o) => toOrder(o, items.filter((i) => i.order_id === o.id))),
      total,
      page: query.page,
      pageSize: query.pageSize,
      hasMore: query.page * query.pageSize < total,
    });
  });

  router.get('/stats', (req, res) => {
    const userId = currentUserId(req);
    expireOrders(db, userId);
    const rows = all<{ status: OrderStatus; n: number }>(
      db,
      'SELECT status, COUNT(*) AS n FROM orders WHERE user_id = $userId GROUP BY status',
      { userId },
    );
    const stats = Object.fromEntries(ORDER_STATUS.map((s) => [s, 0])) as Record<OrderStatus, number>;
    for (const r of rows) stats[r.status] = r.n;
    res.json(stats);
  });

  router.get('/:id', (req, res) => {
    const order = loadOrder(currentUserId(req), parse(idParam, req.params.id));
    res.json(orderResponse(order));
  });

  router.post('/:id/pay', (req, res) => {
    const userId = currentUserId(req);
    const id = parse(idParam, req.params.id);
    const { method } = parse(z.object({ method: z.enum(['wechat', 'alipay', 'card']) }), req.body);
    const order = transition(userId, id, 'pending_payment', 'status = $to, paid_at = $now, pay_method = $method', {
      to: 'pending_shipment',
      now: sqlTime(),
      method,
    }, () => {
      // 支付成功后累计销量
      run(
        db,
        `UPDATE products SET sales = sales + (
           SELECT SUM(quantity) FROM order_items oi WHERE oi.order_id = $id AND oi.product_id = products.id)
         WHERE id IN (SELECT product_id FROM order_items WHERE order_id = $id)`,
        { id },
      );
    });
    res.json(order);
  });

  router.post('/:id/cancel', (req, res) => {
    const userId = currentUserId(req);
    const id = parse(idParam, req.params.id);
    const { reason } = parse(z.object({ reason: z.string().trim().max(50).default('用户主动取消') }), req.body ?? {});
    const order = transition(
      userId,
      id,
      'pending_payment',
      'status = $to, cancelled_at = $now, cancel_reason = $reason',
      { to: 'cancelled', now: sqlTime(), reason },
      () => restoreStock(db, id),
    );
    res.json(order);
  });

  // 演示用：模拟商家发货。正式环境应放到商家后台并做权限控制。
  router.post('/:id/ship', (req, res) => {
    if (process.env.DEMO_MODE === 'false') throw new HttpError(403, '无权限操作', 'FORBIDDEN');
    const userId = currentUserId(req);
    const id = parse(idParam, req.params.id);
    res.json(transition(userId, id, 'pending_shipment', 'status = $to, shipped_at = $now', { to: 'shipped', now: sqlTime() }));
  });

  router.post('/:id/confirm', (req, res) => {
    const userId = currentUserId(req);
    const id = parse(idParam, req.params.id);
    res.json(
      transition(userId, id, 'shipped', 'status = $to, completed_at = $now', { to: 'completed', now: sqlTime() }),
    );
  });

  router.delete('/:id', (req, res) => {
    const userId = currentUserId(req);
    const id = parse(idParam, req.params.id);
    const order = loadOrder(userId, id);
    if (order.status !== 'completed' && order.status !== 'cancelled') {
      throw conflict('只能删除已完成或已取消的订单');
    }
    tx(db, () => {
      run(db, 'DELETE FROM order_items WHERE order_id = $id', { id });
      run(db, 'DELETE FROM orders WHERE id = $id AND user_id = $userId', { id, userId });
    });
    res.status(204).end();
  });

  return router;
}
