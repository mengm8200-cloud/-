import { Router } from 'express';
import { z } from 'zod';
import { requireAdmin } from '../auth.js';
import { config } from '../config.js';
import { all, get, type DB, type Params } from '../db.js';
import {
  addSales,
  iso,
  expireOrders,
  ORDER_STATUS,
  serializeOrders,
  transitionOrder,
  type OrderRow,
} from '../orders-core.js';
import type { Notifier } from '../notify.js';
import { smsConfigStatus } from '../sms.js';
import { decodeImage, removeImage, saveImage, sendImage } from '../uploads.js';
import { HttpError, idParam, notFound, parse, sqlTime } from '../util.js';
import { getQrCode, payMethodSchema, paymentMethods, setQrCode } from './payment.js';

type AdminOrderRow = OrderRow & { user_phone: string; user_nickname: string };

const ORDER_SELECT = `
  SELECT o.*, u.phone AS user_phone, u.nickname AS user_nickname
  FROM orders o JOIN users u ON u.id = o.user_id`;

/** 超过确认时限（提交凭证 24 小时后）的时间点 */
const overdueBefore = () => sqlTime(new Date(Date.now() - config.reviewHours * 3600_000));

export function adminRouter(db: DB, uploadDir: string, notifier: Notifier) {
  const router = Router();
  router.use(requireAdmin);

  const serialize = (rows: AdminOrderRow[]) =>
    serializeOrders(db, rows).map((order, i) => ({
      ...order,
      user: { id: rows[i].user_id, phone: rows[i].user_phone, nickname: rows[i].user_nickname },
    }));

  function loadOrder(id: number) {
    expireOrders(db);
    const order = get<AdminOrderRow>(db, `${ORDER_SELECT} WHERE o.id = $id`, { id });
    if (!order) throw notFound('订单不存在');
    return order;
  }

  router.get('/stats', (_req, res) => {
    expireOrders(db);
    const count = (where: string, params: Params = {}) =>
      get<{ n: number }>(db, `SELECT COUNT(*) AS n FROM orders WHERE ${where}`, params)?.n ?? 0;
    res.json({
      pendingReview: count(`status = 'pending_review'`),
      overdueReview: count(`status = 'pending_review' AND proof_submitted_at <= $before`, { before: overdueBefore() }),
      pendingShipment: count(`status = 'pending_shipment'`),
      pendingPayment: count(`status = 'pending_payment'`),
    });
  });

  router.get('/orders', (req, res) => {
    const query = parse(
      z.object({
        status: z.enum(ORDER_STATUS).optional(),
        page: z.coerce.number().int().min(1).default(1),
        pageSize: z.coerce.number().int().min(1).max(50).default(10),
      }),
      req.query,
    );
    expireOrders(db);
    const where = query.status ? 'o.status = $status' : '1 = 1';
    const params: Params = query.status ? { status: query.status } : {};
    // 待确认的订单按提交时间正序：最早提交、最紧急的排在前面
    const order = query.status === 'pending_review' ? 'o.proof_submitted_at ASC, o.id ASC' : 'o.id DESC';
    const total = get<{ n: number }>(db, `SELECT COUNT(*) AS n FROM orders o WHERE ${where}`, params)?.n ?? 0;
    const rows = all<AdminOrderRow>(db, `${ORDER_SELECT} WHERE ${where} ORDER BY ${order} LIMIT $limit OFFSET $offset`, {
      ...params,
      limit: query.pageSize,
      offset: (query.page - 1) * query.pageSize,
    });
    res.json({
      items: serialize(rows),
      total,
      page: query.page,
      pageSize: query.pageSize,
      hasMore: query.page * query.pageSize < total,
    });
  });

  router.get('/orders/:id', (req, res) => {
    res.json(serialize([loadOrder(parse(idParam, req.params.id))])[0]);
  });

  router.get('/orders/:id/proof', (req, res) => {
    sendImage(res, uploadDir, loadOrder(parse(idParam, req.params.id)).proof_image, 'private');
  });

  /** 确认收款：订单变为“待发货”，购买成功 */
  router.post('/orders/:id/approve', (req, res) => {
    const id = parse(idParam, req.params.id);
    const now = sqlTime();
    transitionOrder(
      db,
      loadOrder(id),
      'pending_review',
      `status = 'pending_shipment', paid_at = $now, reviewed_at = $now`,
      { now },
      () => addSales(db, id),
    );
    res.json(serialize([loadOrder(id)])[0]);
  });

  /** 驳回凭证：订单回到“待付款”，买家可在限定时间内重新提交，超时自动取消 */
  router.post('/orders/:id/reject', (req, res) => {
    const id = parse(idParam, req.params.id);
    const { reason } = parse(
      z.object({ reason: z.string().trim().min(1, '请填写驳回原因').max(100, '驳回原因最多 100 个字') }),
      req.body,
    );
    const now = new Date();
    transitionOrder(
      db,
      loadOrder(id),
      'pending_review',
      `status = 'pending_payment', reject_reason = $reason, reviewed_at = $now, expires_at = $expiresAt`,
      {
        reason,
        now: sqlTime(now),
        expiresAt: sqlTime(new Date(now.getTime() + config.resubmitHours * 3600_000)),
      },
    );
    res.json(serialize([loadOrder(id)])[0]);
  });

  router.post('/orders/:id/ship', (req, res) => {
    const id = parse(idParam, req.params.id);
    transitionOrder(db, loadOrder(id), 'pending_shipment', `status = 'shipped', shipped_at = $now`, { now: sqlTime() });
    res.json(serialize([loadOrder(id)])[0]);
  });

  // ---------- 短信通知 ----------

  const smsStatus = () => ({
    ...smsConfigStatus(),
    recipients: notifier.recipients(),
    recipientsFromEnv: !!process.env.SMS_NOTIFY_PHONES?.trim(),
    logs: notifier.recentLogs().map((l) => ({
      id: l.id,
      kind: l.kind,
      phone: l.phone,
      orderId: l.order_id,
      status: l.status,
      error: l.error,
      createdAt: iso(l.created_at),
    })),
  });

  router.get('/sms', (_req, res) => {
    res.json(smsStatus());
  });

  router.post('/sms/test', async (_req, res) => {
    const status = smsConfigStatus();
    if (!status.valid) throw new HttpError(400, status.missing.length ? `短信配置不完整，缺少：${status.missing.join('、')}` : '尚未开启短信通知', 'SMS_NOT_CONFIGURED');
    if (!notifier.recipients().length) throw new HttpError(400, '没有接收短信的手机号', 'NO_RECIPIENT');
    const recentTests =
      get<{ n: number }>(db, `SELECT COUNT(*) AS n FROM sms_logs WHERE kind = 'test' AND created_at >= $since`, {
        since: sqlTime(new Date(Date.now() - 3600_000)),
      })?.n ?? 0;
    if (recentTests >= 10) throw new HttpError(429, '测试短信发送过于频繁，请稍后再试', 'TOO_MANY');
    await notifier.test();
    res.json(smsStatus());
  });

  // ---------- 收款码设置 ----------

  router.get('/payment-settings', (_req, res) => {
    res.json(paymentMethods(db));
  });

  router.put('/payment-settings/qrcodes/:method', (req, res) => {
    const method = parse(payMethodSchema, req.params.method);
    const { image } = parse(z.object({ image: z.string({ error: '请选择收款码图片' }).min(1, '请选择收款码图片') }), req.body);
    const file = saveImage(uploadDir, decodeImage(image, config.maxImageBytes));
    const previous = getQrCode(db, method);
    setQrCode(db, method, file);
    removeImage(uploadDir, previous);
    res.json(paymentMethods(db));
  });

  router.delete('/payment-settings/qrcodes/:method', (req, res) => {
    const method = parse(payMethodSchema, req.params.method);
    const previous = getQrCode(db, method);
    setQrCode(db, method, null);
    removeImage(uploadDir, previous);
    res.json(paymentMethods(db));
  });

  return router;
}

