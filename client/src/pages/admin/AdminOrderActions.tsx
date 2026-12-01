import { useState } from 'react';
import { api, errorMessage } from '../../api';
import { confirmDialog, promptDialog, toast } from '../../components/Feedback';
import type { AdminOrder } from '../../types';
import { yuan } from '../../utils';

export const hasAdminActions = (order: AdminOrder) =>
  order.status === 'pending_review' || order.status === 'pending_shipment';

/** 管理员操作：确认收款 / 驳回凭证 / 发货 */
export function AdminOrderActions({ order, onChange }: { order: AdminOrder; onChange: (order: AdminOrder) => void }) {
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<AdminOrder | undefined>, success: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const updated = await fn();
      if (updated) {
        toast(success, 'success');
        onChange(updated);
      }
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const approve = () =>
    run(async () => {
      const ok = await confirmDialog({
        title: '确认已收到款项？',
        message: (
          <>
            请核对收款账户中已到账 <b className="text-primary">¥{yuan(order.totalAmount)}</b>。确认后订单将变为“待发货”，买家购买成功。
          </>
        ),
        confirmText: '确认收款',
      });
      return ok ? api.admin.approve(order.id) : undefined;
    }, '已确认收款');

  const reject = () =>
    run(async () => {
      const reason = await promptDialog({
        title: '驳回支付凭证',
        message: '订单将退回“待付款”，买家可在 24 小时内重新提交',
        input: { placeholder: '驳回原因，如：未收到款项 / 金额不符', maxLength: 100 },
        confirmText: '驳回',
        danger: true,
      });
      if (reason === null) return undefined;
      if (!reason) {
        toast('请填写驳回原因');
        return undefined;
      }
      return api.admin.reject(order.id, reason);
    }, '已驳回');

  const ship = () =>
    run(async () => {
      const ok = await confirmDialog({ title: '确认发货？', message: '确认已将商品寄出' });
      return ok ? api.admin.ship(order.id) : undefined;
    }, '已发货');

  if (!hasAdminActions(order)) return null;
  return (
    <div className="order-actions">
      {order.status === 'pending_review' ? (
        <>
          <button className="btn btn--sm btn--outline" disabled={busy} onClick={reject}>
            驳回
          </button>
          <button className="btn btn--sm btn--primary" disabled={busy} onClick={approve}>
            确认收款
          </button>
        </>
      ) : (
        <button className="btn btn--sm btn--primary" disabled={busy} onClick={ship}>
          确认发货
        </button>
      )}
    </div>
  );
}
