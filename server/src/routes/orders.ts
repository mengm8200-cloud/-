import { randomInt } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { currentUserId, requireAuth } from '../auth.js';
import { config } from '../config.js';
import { all, get, run, tx, type DB, type Params } from '../db.js';
import {
  expireOrders,
  ORDER_STATUS,
  restoreStock,
  serializeOrders,
  transitionOrder,
  type OrderRow,
  type OrderStatus,
} from '../orders-core.js';
import { decodeImage, removeImage, saveImage, sendImage } from '../uploads.js';
import { badRequest, conflict, idParam, notFound, parse, parseJson, productImage, specText, sqlTime } from '../util.js';
import type { Notifier } from '../notify.js';
import { findAddress, findDefaultAddress } from './addresses.js';
import { getQrCode, payMethodSchema } from './payment.js';

const itemsSchema = z
  .array(z.object({ skuId: idParam, quantity: z.number().int().min(1).max(99) }))
  .min(1, '请选择要购买的商品')
  .max(50, '一次最多购买 50 种商品');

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

export function ordersRouter(db: DB, uploadDir: string, notifier: Notifier) {
  const router = Router();
  router.use(requireAuth);

  function loadOrder(userId: number, id: number) {
    expireOrders(db, userId);
    const order = get<OrderRow>(db, 'SELECT * FROM orders WHERE id = $id AND user_id = $userId', { id, userId });
    if (!order) throw notFound('订单不存在');
    return order;
  }

  const orderResponse = (order: OrderRow) => serializeOrders(db, [order])[0];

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
    const rows = all<OrderRow>(db, `SELECT * FROM orders WHERE ${where} ORDER BY id DESC LIMIT $limit OFFSET $offset`, {
      ...params,
      limit: query.pageSize,
      offset: (query.page - 1) * query.pageSize,
    });
    res.json({
      items: serializeOrders(db, rows),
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
    res.json(orderResponse(loadOrder(currentUserId(req), parse(idParam, req.params.id))));
  });

  /**
   * 提交支付凭证：买家扫描商家收款码付款后，上传支付成功截图并留言（两者均必填），
   * 订单进入“待确认”，由管理员核对到账后确认。
   */
  router.post('/:id/proof', (req, res) => {
    const userId = currentUserId(req);
    const id = parse(idParam, req.params.id);
    const body = parse(
      z.object({
        method: payMethodSchema,
        image: z.string({ error: '请上传支付成功截图' }).min(1, '请上传支付成功截图'),
        message: z.string({ error: '请填写留言' }).trim().min(1, '请填写留言').max(200, '留言最多 200 个字'),
      }),
      req.body,
    );
    const order = loadOrder(userId, id);
    if (order.status !== 'pending_payment') {
      throw conflict(order.status === 'cancelled' ? '订单已取消' : '该订单已提交过支付凭证');
    }
    if (!getQrCode(db, body.method)) throw badRequest('商家暂未开通该支付方式');

    const file = saveImage(uploadDir, decodeImage(body.image, config.maxImageBytes));
    try {
      transitionOrder(
        db,
        order,
        'pending_payment',
        `status = 'pending_review', pay_method = $method, proof_image = $file, proof_message = $message,
         proof_submitted_at = $now, reject_reason = NULL, reviewed_at = NULL`,
        { method: body.method, file, message: body.message, now: sqlTime() },
      );
    } catch (err) {
      removeImage(uploadDir, file);
      throw err;
    }
    // 重新提交时删除上一次被驳回的截图
    if (order.proof_image) removeImage(uploadDir, order.proof_image);
    // 短信提醒管理员（异步发送，失败不影响买家提交）
    void notifier.proofSubmitted(order);
    res.json(orderResponse(loadOrder(userId, id)));
  });

  // 买家查看自己提交的支付截图
  router.get('/:id/proof', (req, res) => {
    const order = loadOrder(currentUserId(req), parse(idParam, req.params.id));
    sendImage(res, uploadDir, order.proof_image, 'private');
  });

  router.post('/:id/cancel', (req, res) => {
    const userId = currentUserId(req);
    const id = parse(idParam, req.params.id);
    const { reason } = parse(z.object({ reason: z.string().trim().max(50).default('用户主动取消') }), req.body ?? {});
    const order = loadOrder(userId, id);
    if (order.status === 'pending_review') throw conflict('已提交支付凭证，请联系客服处理');
    transitionOrder(
      db,
      order,
      'pending_payment',
      `status = 'cancelled', cancelled_at = $now, cancel_reason = $reason`,
      { now: sqlTime(), reason },
      () => restoreStock(db, id),
    );
    res.json(orderResponse(loadOrder(userId, id)));
  });

  router.post('/:id/confirm', (req, res) => {
    const userId = currentUserId(req);
    const id = parse(idParam, req.params.id);
    transitionOrder(db, loadOrder(userId, id), 'shipped', `status = 'completed', completed_at = $now`, { now: sqlTime() });
    res.json(orderResponse(loadOrder(userId, id)));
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
    removeImage(uploadDir, order.proof_image);
    res.status(204).end();
  });

  return router;
}
