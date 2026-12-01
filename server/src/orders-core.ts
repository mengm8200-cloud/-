/** 订单的数据结构、序列化与状态流转，供买家端和管理端共用 */
import { config } from './config.js';
import { all, run, tx, type DB, type Params } from './db.js';
import { conflict, parseJson, sqlTime } from './util.js';

export const ORDER_STATUS = ['pending_payment', 'pending_review', 'pending_shipment', 'shipped', 'completed', 'cancelled'] as const;
export type OrderStatus = (typeof ORDER_STATUS)[number];

export const PAY_METHODS = ['wechat', 'alipay'] as const;
export type PayMethod = (typeof PAY_METHODS)[number];
export const PAY_METHOD_NAME: Record<PayMethod, string> = { wechat: '微信支付', alipay: '支付宝' };

export interface OrderRow {
  id: number;
  order_no: string;
  user_id: number;
  status: OrderStatus;
  goods_amount: number;
  shipping_fee: number;
  total_amount: number;
  address: string;
  remark: string;
  pay_method: string | null;
  proof_image: string | null;
  proof_message: string;
  proof_submitted_at: string | null;
  reject_reason: string | null;
  reviewed_at: string | null;
  cancel_reason: string | null;
  created_at: string;
  expires_at: string;
  paid_at: string | null;
  shipped_at: string | null;
  completed_at: string | null;
  cancelled_at: string | null;
}

export interface OrderItemRow {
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

/** SQLite 时间（UTC，无时区）→ ISO 字符串 */
export const iso = (t: string | null) => (t ? `${t.replace(' ', 'T')}Z` : null);

const addHours = (sql: string, hours: number) => sqlTime(new Date(new Date(iso(sql)!).getTime() + hours * 3600_000));

export function toOrder(o: OrderRow, items: OrderItemRow[]) {
  return {
    id: o.id,
    orderNo: o.order_no,
    status: o.status,
    goodsAmount: o.goods_amount,
    shippingFee: o.shipping_fee,
    totalAmount: o.total_amount,
    totalQuantity: items.reduce((n, i) => n + i.quantity, 0),
    address: parseJson<{ name: string; phone: string; region: string; detail: string } | null>(o.address, null),
    remark: o.remark,
    payMethod: o.pay_method,
    hasProof: !!o.proof_image,
    proofMessage: o.proof_message,
    proofSubmittedAt: iso(o.proof_submitted_at),
    /** 管理员承诺的确认截止时间（提交凭证后 24 小时） */
    reviewDeadline: o.proof_submitted_at ? iso(addHours(o.proof_submitted_at, config.reviewHours)) : null,
    rejectReason: o.reject_reason,
    reviewedAt: iso(o.reviewed_at),
    cancelReason: o.cancel_reason,
    createdAt: iso(o.created_at)!,
    expiresAt: iso(o.expires_at)!,
    paidAt: iso(o.paid_at),
    shippedAt: iso(o.shipped_at),
    completedAt: iso(o.completed_at),
    cancelledAt: iso(o.cancelled_at),
    items: items.map((i) => ({
      id: i.id,
      productId: i.product_id,
      skuId: i.sku_id,
      title: i.title,
      specText: i.spec_text,
      image: i.image,
      price: i.price,
      quantity: i.quantity,
    })),
  };
}

export type Order = ReturnType<typeof toOrder>;

export function orderItems(db: DB, orderIds: number[]): OrderItemRow[] {
  if (!orderIds.length) return [];
  const ids = orderIds.map((id) => Math.trunc(id)).join(',');
  return all<OrderItemRow>(db, `SELECT * FROM order_items WHERE order_id IN (${ids}) ORDER BY id`);
}

export function serializeOrders(db: DB, rows: OrderRow[]) {
  const items = orderItems(
    db,
    rows.map((o) => o.id),
  );
  return rows.map((o) => toOrder(o, items.filter((i) => i.order_id === o.id)));
}

export function restoreStock(db: DB, orderId: number) {
  run(
    db,
    `UPDATE skus SET stock = stock + (
       SELECT SUM(quantity) FROM order_items oi WHERE oi.order_id = $orderId AND oi.sku_id = skus.id)
     WHERE id IN (SELECT sku_id FROM order_items WHERE order_id = $orderId)`,
    { orderId },
  );
}

/** 付款确认后累计销量 */
export function addSales(db: DB, orderId: number) {
  run(
    db,
    `UPDATE products SET sales = sales + (
       SELECT SUM(quantity) FROM order_items oi WHERE oi.order_id = $orderId AND oi.product_id = products.id)
     WHERE id IN (SELECT product_id FROM order_items WHERE order_id = $orderId)`,
    { orderId },
  );
}

/**
 * 关闭超时未付款的订单并释放库存（惰性执行：读取订单前调用）。
 * 只处理“待付款”；已提交支付凭证（待确认）的订单不会被自动取消。
 */
export function expireOrders(db: DB, userId?: number) {
  const now = sqlTime();
  const expired = all<{ id: number }>(
    db,
    `SELECT id FROM orders WHERE status = 'pending_payment' AND expires_at <= $now
     ${userId === undefined ? '' : 'AND user_id = $userId'}`,
    userId === undefined ? { now } : { now, userId },
  );
  if (!expired.length) return;
  tx(db, () => {
    for (const { id } of expired) {
      const changed = run(
        db,
        `UPDATE orders SET status = 'cancelled', cancelled_at = $now, cancel_reason = '超时未付款，系统自动取消'
         WHERE id = $id AND status = 'pending_payment'`,
        { id, now },
      ).changes;
      if (changed) restoreStock(db, id);
    }
  });
}

/** 状态流转：仅当订单仍处于 from 状态时才更新，防止重复或并发操作 */
export function transitionOrder(
  db: DB,
  order: OrderRow,
  from: OrderStatus,
  set: string,
  params: Params = {},
  after?: () => void,
) {
  const stale = () => conflict(order.status === 'cancelled' ? '订单已取消' : '订单状态已变化，请刷新后重试');
  if (order.status !== from) throw stale();
  tx(db, () => {
    const changed = run(db, `UPDATE orders SET ${set} WHERE id = $id AND status = $from`, {
      ...params,
      id: order.id,
      from,
    }).changes;
    if (!changed) throw stale();
    after?.();
  });
}
