import { useState } from 'react';
import { useNavigate } from 'react-router';
import { api, errorMessage } from '../api';
import { useCart } from '../store/cart';
import type { Order } from '../types';
import { confirmDialog, toast } from './Feedback';

/** 买家在该状态下是否有可执行的操作（待确认、待发货时只需等待） */
export const hasOrderActions = (order: Order) => order.status !== 'pending_review' && order.status !== 'pending_shipment';

interface Props {
  order: Order;
  onChange: (order: Order) => void;
  onDeleted: (id: number) => void;
}

export function OrderActions({ order, onChange, onDeleted }: Props) {
  const navigate = useNavigate();
  const cart = useCart();
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const cancel = () =>
    run(async () => {
      if (!(await confirmDialog({ title: '确定取消订单吗？', message: '取消后商品库存将被释放', confirmText: '取消订单', cancelText: '再想想', danger: true }))) return;
      onChange(await api.cancelOrder(order.id));
      toast('订单已取消');
    });

  const confirmReceipt = () =>
    run(async () => {
      if (!(await confirmDialog({ title: '确认收货', message: '请确认已收到商品且商品完好' }))) return;
      onChange(await api.confirmOrder(order.id));
      toast('已确认收货', 'success');
    });

  const remove = () =>
    run(async () => {
      if (!(await confirmDialog({ title: '删除订单？', message: '删除后将无法恢复', confirmText: '删除', danger: true }))) return;
      await api.deleteOrder(order.id);
      toast('订单已删除');
      onDeleted(order.id);
    });

  const buyAgain = () =>
    run(async () => {
      const results = await Promise.allSettled(order.items.map((i) => api.addToCart(i.skuId, i.quantity)));
      const failed = results.filter((r) => r.status === 'rejected').length;
      await cart.refresh();
      if (failed === results.length) {
        toast('商品已售罄或库存不足', 'error');
        return;
      }
      toast(failed ? `${failed} 件商品库存不足，其余已加入购物车` : '已加入购物车', failed ? 'info' : 'success');
      navigate('/cart');
    });

  const buttons: { label: string; onClick: () => void; primary?: boolean }[] = [];
  switch (order.status) {
    case 'pending_payment':
      buttons.push(
        { label: '取消订单', onClick: cancel },
        { label: order.rejectReason ? '重新提交' : '去支付', onClick: () => navigate(`/pay/${order.id}`), primary: true },
      );
      break;
    case 'shipped':
      buttons.push({ label: '确认收货', onClick: confirmReceipt, primary: true });
      break;
    case 'completed':
    case 'cancelled':
      buttons.push({ label: '删除订单', onClick: remove }, { label: '再次购买', onClick: buyAgain, primary: true });
      break;
  }

  if (!buttons.length) return null;
  return (
    <div className="order-actions">
      {buttons.map((b) => (
        <button
          key={b.label}
          className={b.primary ? 'btn btn--sm btn--outline-primary' : 'btn btn--sm btn--outline'}
          disabled={busy}
          onClick={b.onClick}
        >
          {b.label}
        </button>
      ))}
    </div>
  );
}
