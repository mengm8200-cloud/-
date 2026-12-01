import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import { api, errorMessage } from '../api';
import { confirmDialog, ErrorState, PageLoading, Spinner, toast } from '../components/Feedback';
import { Icon } from '../components/Icon';
import { BottomBar, NavBar } from '../components/Layout';
import { Price } from '../components/Product';
import { useAsync, useCountdown } from '../hooks';
import type { PayMethod } from '../types';
import { cx, formatCountdown, PAY_METHOD_TEXT, yuan } from '../utils';

const METHODS: { value: PayMethod; icon: string; desc: string }[] = [
  { value: 'wechat', icon: '💚', desc: '推荐使用' },
  { value: 'alipay', icon: '💙', desc: '支持花呗分期' },
  { value: 'card', icon: '💳', desc: '储蓄卡 / 信用卡' },
];

export default function Pay() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const { data: order, error, reload } = useAsync(() => api.order(id), [id]);
  const [method, setMethod] = useState<PayMethod>('wechat');
  const [paying, setPaying] = useState(false);
  const remaining = useCountdown(order?.expiresAt);

  // 倒计时结束：刷新订单（服务端会把它自动取消）
  const expired = !!order && order.status === 'pending_payment' && remaining === 0;
  useEffect(() => {
    if (expired) void reload();
  }, [expired, reload]);

  if (!order) {
    return (
      <div className="page">
        <NavBar title="收银台" />
        {error ? <ErrorState message={error} onRetry={reload} /> : <PageLoading />}
      </div>
    );
  }
  if (order.status !== 'pending_payment') return <Navigate to={`/orders/${order.id}`} replace />;

  const leave = async () => {
    const ok = await confirmDialog({
      title: '确定放弃付款吗？',
      message: `订单将为你保留 ${formatCountdown(remaining)}，超时后自动取消`,
      confirmText: '暂时放弃',
      cancelText: '继续支付',
    });
    if (ok) navigate(`/orders/${order.id}`, { replace: true });
  };

  const pay = async () => {
    setPaying(true);
    try {
      // 演示环境：模拟拉起支付的等待过程。接入真实支付时在此调用支付 SDK，
      // 并以服务端收到的支付回调为准更新订单状态。
      await new Promise((r) => setTimeout(r, 800));
      await api.payOrder(order.id, method);
      navigate(`/pay/${order.id}/result`, { replace: true });
    } catch (err) {
      toast(errorMessage(err), 'error');
      setPaying(false);
      void reload();
    }
  };

  return (
    <div className="page pay">
      <NavBar title="收银台" onBack={leave} />
      <section className="pay__amount">
        <div className="pay__countdown">
          <Icon name="clock" size={14} /> 支付剩余时间 <b>{formatCountdown(remaining)}</b>
        </div>
        <Price value={order.totalAmount} size="xl" />
        <div className="pay__order-no">订单号：{order.orderNo}</div>
      </section>

      <section className="card pay__methods" role="radiogroup" aria-label="支付方式">
        {METHODS.map((m) => (
          <button
            key={m.value}
            role="radio"
            aria-checked={method === m.value}
            className={cx('pay__method', method === m.value && 'is-active')}
            onClick={() => setMethod(m.value)}
          >
            <span className="pay__method-icon">{m.icon}</span>
            <span className="pay__method-name">
              {PAY_METHOD_TEXT[m.value]}
              <small>{m.desc}</small>
            </span>
            <span className="radio" />
          </button>
        ))}
      </section>
      <p className="pay__notice">演示环境：点击支付即模拟支付成功，不会产生真实扣款。</p>

      <BottomBar>
        <button className="btn btn--primary btn--block btn--lg" onClick={pay} disabled={paying}>
          {paying ? (
            <>
              <Spinner size={18} /> 支付中…
            </>
          ) : (
            `${PAY_METHOD_TEXT[method]} ¥${yuan(order.totalAmount)}`
          )}
        </button>
      </BottomBar>
    </div>
  );
}
