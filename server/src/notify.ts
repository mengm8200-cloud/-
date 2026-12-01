/** 管理员通知：买家提交付款凭证后，通过短信提醒管理员及时确认 */
import { config } from './config.js';
import { all, get, run, type DB } from './db.js';
import type { SmsParams, SmsProvider } from './sms.js';
import { sqlTime } from './util.js';

const PHONE = /^1\d{10}$/;

export interface SmsLog {
  id: number;
  kind: string;
  phone: string;
  order_id: number | null;
  status: 'sent' | 'failed' | 'skipped';
  error: string | null;
  created_at: string;
}

export type Notifier = ReturnType<typeof createNotifier>;

export function createNotifier(db: DB, sms: SmsProvider | null, env: Record<string, string | undefined> = process.env) {
  /** 接收通知的手机号：SMS_NOTIFY_PHONES（逗号分隔），未设置时发给所有管理员账号 */
  function recipients(): string[] {
    const configured = env.SMS_NOTIFY_PHONES?.split(/[,，\s]+/).filter((p) => PHONE.test(p));
    if (configured?.length) return [...new Set(configured)];
    return all<{ phone: string }>(db, `SELECT phone FROM users WHERE role = 'admin' ORDER BY id`).map((u) => u.phone);
  }

  const log = (entry: { kind: string; phone: string; orderId?: number; userId?: number; status: string; error?: string }) =>
    run(
      db,
      `INSERT INTO sms_logs (kind, phone, order_id, user_id, status, error, created_at)
       VALUES ($kind, $phone, $orderId, $userId, $status, $error, $now)`,
      {
        kind: entry.kind,
        phone: entry.phone,
        orderId: entry.orderId ?? null,
        userId: entry.userId ?? null,
        status: entry.status,
        error: entry.error ?? null,
        now: sqlTime(),
      },
    );

  const sentToday = () =>
    get<{ n: number }>(db, `SELECT COUNT(*) AS n FROM sms_logs WHERE status = 'sent' AND created_at >= $since`, {
      since: sqlTime(new Date(Date.now() - 24 * 3600_000)),
    })?.n ?? 0;

  async function sendAll(kind: string, params: SmsParams, meta: { orderId?: number; userId?: number } = {}) {
    if (!sms) return;
    for (const phone of recipients()) {
      if (sentToday() >= config.smsDailyLimit) {
        log({ kind, phone, ...meta, status: 'skipped', error: `已达每日 ${config.smsDailyLimit} 条上限` });
        continue;
      }
      try {
        await sms.send(phone, params);
        log({ kind, phone, ...meta, status: 'sent' });
      } catch (err) {
        log({ kind, phone, ...meta, status: 'failed', error: err instanceof Error ? err.message : String(err) });
      }
    }
  }

  return {
    recipients,

    /** 买家提交付款凭证后调用；异步发送，不影响买家的请求 */
    proofSubmitted(order: { id: number; order_no: string; user_id: number; total_amount: number }): Promise<void> {
      if (!sms) return Promise.resolve();
      // 防刷：同一买家一小时内触发的通知次数（按订单计）
      const recent =
        get<{ n: number }>(
          db,
          `SELECT COUNT(DISTINCT order_id) AS n FROM sms_logs
           WHERE kind = 'proof_submitted' AND user_id = $userId AND status != 'skipped' AND created_at >= $since`,
          { userId: order.user_id, since: sqlTime(new Date(Date.now() - 3600_000)) },
        )?.n ?? 0;
      const meta = { orderId: order.id, userId: order.user_id };
      if (recent >= config.smsPerBuyerPerHour) {
        for (const phone of recipients()) {
          log({ kind: 'proof_submitted', phone, ...meta, status: 'skipped', error: '该买家提交过于频繁，已暂停短信提醒' });
        }
        return Promise.resolve();
      }
      const params = { order: order.order_no.slice(-6), amount: (order.total_amount / 100).toFixed(2) };
      return sendAll('proof_submitted', params, meta).catch((err) => console.error('发送短信通知失败', err));
    },

    /** 管理后台“发送测试短信” */
    async test() {
      await sendAll('test', { order: '000000', amount: '0.01' });
    },

    recentLogs(limit = 20): SmsLog[] {
      return all<SmsLog>(db, 'SELECT * FROM sms_logs ORDER BY id DESC LIMIT $limit', { limit });
    },
  };
}
