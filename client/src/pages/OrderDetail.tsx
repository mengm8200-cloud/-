import { useEffect } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api } from '../api';
import { ErrorState, PageLoading, toast } from '../components/Feedback';
import { Icon, type IconName } from '../components/Icon';
import { BottomBar, NavBar } from '../components/Layout';
import { OrderActions } from '../components/OrderActions';
import { ProductImage } from '../components/Product';
import { useAsync, useCountdown } from '../hooks';
import type { Order, OrderStatus } from '../types';
import { formatCountdown, formatTime, ORDER_STATUS_TEXT, PAY_METHOD_TEXT, yuan } from '../utils';

const STATUS_META: Record<OrderStatus, { icon: IconName; desc: string }> = {
  pending_payment: { icon: 'wallet', desc: '' },
  pending_shipment: { icon: 'box', desc: '商家正在打包，将尽快为你发货' },
  shipped: { icon: 'truck', desc: '包裹正在飞奔向你，请注意查收' },
  completed: { icon: 'done', desc: '交易已完成，感谢你的支持' },
  cancelled: { icon: 'close', desc: '' },
};

export default function OrderDetail() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const { data: order, setData, error, reload } = useAsync(() => api.order(id), [id]);
  const remaining = useCountdown(order?.status === 'pending_payment' ? order.expiresAt : undefined);

  const expired = order?.status === 'pending_payment' && remaining === 0;
  useEffect(() => {
    if (expired) void reload();
  }, [expired, reload]);

  if (!order) {
    return (
      <div className="page">
        <NavBar title="订单详情" />
        {error ? <ErrorState message={error} onRetry={reload} /> : <PageLoading />}
      </div>
    );
  }

  const meta = STATUS_META[order.status];
  const desc =
    order.status === 'pending_payment'
      ? `请在 ${formatCountdown(remaining)} 内完成支付，超时订单将自动取消`
      : order.status === 'cancelled'
        ? (order.cancelReason ?? '订单已取消')
        : meta.desc;

  const copyOrderNo = async () => {
    try {
      await navigator.clipboard.writeText(order.orderNo);
      toast('订单号已复制');
    } catch {
      toast('复制失败，请手动复制');
    }
  };

  const timeline: [string, string | null][] = [
    ['下单时间', order.createdAt],
    ['支付时间', order.paidAt],
    ['发货时间', order.shippedAt],
    ['成交时间', order.completedAt],
    ['取消时间', order.cancelledAt],
  ];

  return (
    <div className="page order-detail">
      <NavBar title="订单详情" />
      <section className={`status-banner status-banner--${order.status}`}>
        <div>
          <h2>{ORDER_STATUS_TEXT[order.status]}</h2>
          <p>{desc}</p>
        </div>
        <Icon name={meta.icon} size={48} strokeWidth={1.4} />
      </section>

      {order.address && (
        <section className="card address-card address-card--static">
          <Icon name="location" size={22} className="address-card__icon" />
          <div className="address-card__body">
            <div className="address-card__contact">
              {order.address.name} {order.address.phone}
            </div>
            <div className="address-card__detail">
              {order.address.region} {order.address.detail}
            </div>
          </div>
        </section>
      )}

      <section className="card">
        {order.items.map((item) => (
          <Link to={`/product/${item.productId}`} className="line-item" key={item.id}>
            <ProductImage className="line-item__image" src={item.image} alt={item.title} />
            <div className="line-item__body">
              <div className="line-item__title">{item.title}</div>
              <div className="line-item__spec">{item.specText}</div>
              <div className="line-item__footer">
                <span>¥{yuan(item.price)}</span>
                <span className="line-item__qty">×{item.quantity}</span>
              </div>
            </div>
          </Link>
        ))}
        <div className="cells cells--compact">
          <div className="cell">
            <span className="cell__label">商品金额</span>
            <span className="cell__value cell__value--right">¥{yuan(order.goodsAmount)}</span>
          </div>
          <div className="cell">
            <span className="cell__label">运费</span>
            <span className="cell__value cell__value--right">{order.shippingFee ? `¥${yuan(order.shippingFee)}` : '包邮'}</span>
          </div>
          <div className="cell">
            <span className="cell__label">{order.paidAt ? '实付款' : '需付款'}</span>
            <span className="cell__value cell__value--right text-primary">
              <b>¥{yuan(order.totalAmount)}</b>
            </span>
          </div>
        </div>
      </section>

      <section className="card cells cells--compact order-info">
        <div className="cell">
          <span className="cell__label">订单编号</span>
          <span className="cell__value cell__value--right">
            {order.orderNo}
            <button className="link" onClick={copyOrderNo}>
              复制
            </button>
          </span>
        </div>
        {order.payMethod && (
          <div className="cell">
            <span className="cell__label">支付方式</span>
            <span className="cell__value cell__value--right">{PAY_METHOD_TEXT[order.payMethod]}</span>
          </div>
        )}
        {order.remark && (
          <div className="cell">
            <span className="cell__label">订单备注</span>
            <span className="cell__value cell__value--right">{order.remark}</span>
          </div>
        )}
        {timeline
          .filter(([, t]) => t)
          .map(([label, t]) => (
            <div className="cell" key={label}>
              <span className="cell__label">{label}</span>
              <span className="cell__value cell__value--right">{formatTime(t)}</span>
            </div>
          ))}
      </section>

      <BottomBar className="order-detail__bar">
        <OrderActions
          order={order}
          onChange={(o: Order) => setData(o)}
          onDeleted={() => navigate('/orders', { replace: true })}
        />
      </BottomBar>
    </div>
  );
}
