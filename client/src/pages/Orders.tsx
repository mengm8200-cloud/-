import { useCallback } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api } from '../api';
import { Empty } from '../components/Feedback';
import { LoadMore, NavBar } from '../components/Layout';
import { OrderActions } from '../components/OrderActions';
import { ProductImage } from '../components/Product';
import { useInfinite } from '../hooks';
import type { Order, OrderStatus } from '../types';
import { cx, ORDER_STATUS_TEXT, yuan } from '../utils';

const TABS: { status?: OrderStatus; label: string }[] = [
  { label: '全部' },
  { status: 'pending_payment', label: '待付款' },
  { status: 'pending_review', label: '待确认' },
  { status: 'pending_shipment', label: '待发货' },
  { status: 'shipped', label: '待收货' },
  { status: 'completed', label: '已完成' },
];

export default function Orders() {
  const [params, setParams] = useSearchParams();
  const status = (params.get('status') as OrderStatus | null) ?? undefined;

  return (
    <div className="page orders">
      <NavBar title="我的订单" />
      <div className="tabs">
        {TABS.map((t) => (
          <button
            key={t.label}
            className={cx('tabs__item', t.status === status && 'is-active')}
            onClick={() => setParams(t.status ? { status: t.status } : {}, { replace: true })}
          >
            {t.label}
          </button>
        ))}
      </div>
      <OrderList key={status ?? 'all'} status={status} />
    </div>
  );
}

function OrderList({ status }: { status?: OrderStatus }) {
  const fetchPage = useCallback((page: number) => api.orders({ status, page, pageSize: 10 }), [status]);
  // 订单状态变化频繁，不缓存列表，每次进入都重新加载
  const list = useInfinite(`orders:${status ?? 'all'}`, fetchPage, { cache: false });

  const replace = (order: Order) =>
    list.updateItems((items) =>
      // 在“待付款”等分组下，状态变化后从列表移除
      status && order.status !== status ? items.filter((o) => o.id !== order.id) : items.map((o) => (o.id === order.id ? order : o)),
    );
  const remove = (id: number) => list.updateItems((items) => items.filter((o) => o.id !== id));

  return (
    <div className="orders__list">
      {list.items.map((order) => (
        <OrderCard key={order.id} order={order} onChange={replace} onDeleted={remove} />
      ))}
      <LoadMore
        hasMore={list.hasMore}
        loading={list.loading}
        error={list.error}
        onLoad={list.loadMore}
        isEmpty={list.loaded && list.items.length === 0}
        empty={
          <Empty
            icon="📦"
            title="暂无相关订单"
            action={
              <Link to="/" className="btn btn--outline btn--sm">
                去逛逛
              </Link>
            }
          />
        }
      />
    </div>
  );
}

function OrderCard({ order, onChange, onDeleted }: { order: Order; onChange: (o: Order) => void; onDeleted: (id: number) => void }) {
  const single = order.items.length === 1 ? order.items[0] : null;
  return (
    <div className="card order-card">
      <Link to={`/orders/${order.id}`} className="order-card__link">
        <div className="order-card__head">
          <span className="order-card__no">订单号 {order.orderNo}</span>
          <span className={cx('order-card__status', `status--${order.status}`)}>{ORDER_STATUS_TEXT[order.status]}</span>
        </div>
        {single ? (
          <div className="line-item">
            <ProductImage className="line-item__image" src={single.image} alt={single.title} />
            <div className="line-item__body">
              <div className="line-item__title">{single.title}</div>
              <div className="line-item__spec">{single.specText}</div>
              <div className="line-item__footer">
                <span>¥{yuan(single.price)}</span>
                <span className="line-item__qty">×{single.quantity}</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="order-card__thumbs">
            {order.items.slice(0, 4).map((i) => (
              <ProductImage key={i.id} src={i.image} alt={i.title} />
            ))}
            {order.items.length > 4 && <span className="order-card__more">…</span>}
          </div>
        )}
        <div className="order-card__total">
          共 {order.totalQuantity} 件　实付 <b>¥{yuan(order.totalAmount)}</b>
        </div>
      </Link>
      <OrderActions order={order} onChange={onChange} onDeleted={onDeleted} />
    </div>
  );
}
