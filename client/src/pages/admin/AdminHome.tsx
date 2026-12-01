import { useCallback, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api } from '../../api';
import { Empty } from '../../components/Feedback';
import { Icon } from '../../components/Icon';
import { AuthImage } from '../../components/Images';
import { LoadMore, NavBar } from '../../components/Layout';
import { useAsync, useInfinite } from '../../hooks';
import type { AdminOrder, OrderStatus } from '../../types';
import { cx, formatDuration, formatTime, maskPhone, ORDER_STATUS_TEXT, PAY_METHOD_TEXT, yuan } from '../../utils';
import { AdminOrderActions } from './AdminOrderActions';

const TABS: { status?: OrderStatus; label: string }[] = [
  { status: 'pending_review', label: '待确认收款' },
  { status: 'pending_shipment', label: '待发货' },
  { label: '全部订单' },
];

export default function AdminHome() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('status');
  const status: OrderStatus | undefined = tab === 'all' ? undefined : ((tab as OrderStatus | null) ?? 'pending_review');
  const [version, setVersion] = useState(0);
  const { data: stats } = useAsync(() => api.admin.stats(), [version]);
  const { data: methods } = useAsync(() => api.admin.paymentSettings(), []);
  const { data: sms } = useAsync(() => api.admin.smsStatus(), []);
  const noQrCode = methods && !methods.some((m) => m.qrcodeUrl);

  return (
    <div className="page admin">
      <NavBar title="管理后台" />

      {noQrCode && (
        <Link to="/admin/payment" className="notice notice--warning">
          <Icon name="wallet" size={16} /> 还没有上传收款码，买家暂时无法付款。<u>去上传</u>
        </Link>
      )}

      <div className="admin-stats">
        <button className="admin-stats__item" onClick={() => setParams({ status: 'pending_review' }, { replace: true })}>
          <b>{stats?.pendingReview ?? '-'}</b>
          <span>待确认收款</span>
          {!!stats?.overdueReview && <em>{stats.overdueReview} 笔已超 24 小时</em>}
        </button>
        <button className="admin-stats__item" onClick={() => setParams({ status: 'pending_shipment' }, { replace: true })}>
          <b>{stats?.pendingShipment ?? '-'}</b>
          <span>待发货</span>
        </button>
        <button className="admin-stats__item" onClick={() => setParams({ status: 'pending_payment' }, { replace: true })}>
          <b>{stats?.pendingPayment ?? '-'}</b>
          <span>待付款</span>
        </button>
      </div>

      <div className="admin-links">
        <Link to="/admin/payment" className="admin-links__item">
          <Icon name="wallet" size={18} />
          <span>收款码设置</span>
          <small>{methods ? `${methods.filter((m) => m.qrcodeUrl).length} 个已开启` : ''}</small>
        </Link>
        <Link to="/admin/sms" className="admin-links__item">
          <Icon name="service" size={18} />
          <span>短信通知</span>
          <small className={sms && (!sms.provider || sms.provider === 'console' || !sms.valid) ? 'text-warning' : ''}>
            {!sms ? '' : !sms.provider ? '未开启' : !sms.valid ? '配置不完整' : sms.provider === 'console' ? '开发模式' : '已开启'}
          </small>
        </Link>
      </div>

      <div className="tabs">
        {TABS.map((t) => (
          <button
            key={t.label}
            className={cx('tabs__item', t.status === status && 'is-active')}
            onClick={() => setParams({ status: t.status ?? 'all' }, { replace: true })}
          >
            {t.label}
          </button>
        ))}
      </div>

      <AdminOrderList key={`${status ?? 'all'}-${version}`} status={status} onChanged={() => setVersion((v) => v + 1)} />
    </div>
  );
}

function AdminOrderList({ status, onChanged }: { status?: OrderStatus; onChanged: () => void }) {
  const fetchPage = useCallback((page: number) => api.admin.orders({ status, page, pageSize: 10 }), [status]);
  const list = useInfinite(`admin:${status ?? 'all'}`, fetchPage, { cache: false });

  return (
    <div className="orders__list">
      {list.items.map((order) => (
        <AdminOrderCard key={order.id} order={order} onChanged={onChanged} />
      ))}
      <LoadMore
        hasMore={list.hasMore}
        loading={list.loading}
        error={list.error}
        onLoad={list.loadMore}
        isEmpty={list.loaded && list.items.length === 0}
        empty={<Empty icon={status === 'pending_review' ? '🎉' : '📦'} title={status === 'pending_review' ? '没有待确认的收款' : '暂无订单'} />}
      />
    </div>
  );
}

export function ReviewDeadline({ order }: { order: AdminOrder }) {
  if (order.status !== 'pending_review' || !order.reviewDeadline) return null;
  const left = new Date(order.reviewDeadline).getTime() - Date.now();
  return left > 0 ? (
    <span className={cx('deadline', left < 4 * 3600_000 && 'is-urgent')}>剩余 {formatDuration(left)}</span>
  ) : (
    <span className="deadline is-overdue">已超时 {formatDuration(left)}</span>
  );
}

function AdminOrderCard({ order, onChanged }: { order: AdminOrder; onChanged: () => void }) {
  return (
    <div className="card order-card admin-order">
      <Link to={`/admin/orders/${order.id}`} className="order-card__link">
        <div className="order-card__head">
          <span className="order-card__no">{order.orderNo}</span>
          <span className={cx('order-card__status', `status--${order.status}`)}>{ORDER_STATUS_TEXT[order.status]}</span>
        </div>
        <div className="admin-order__row">
          <span>
            {order.user.nickname} · {maskPhone(order.user.phone)}
          </span>
          <span className="admin-order__amount">¥{yuan(order.totalAmount)}</span>
        </div>
        <div className="admin-order__goods">
          {order.items.map((i) => `${i.title} ×${i.quantity}`).join('，')}
        </div>
        {order.status === 'pending_review' && (
          <div className="admin-order__proof">
            <AuthImage className="admin-order__thumb" path={`/admin/orders/${order.id}/proof`} alt="支付截图" />
            <div className="admin-order__proof-info">
              <div>
                {order.payMethod && PAY_METHOD_TEXT[order.payMethod]} · {formatTime(order.proofSubmittedAt).slice(5, 16)} 提交
              </div>
              <div className="admin-order__message">留言：{order.proofMessage || '无'}</div>
              <ReviewDeadline order={order} />
            </div>
          </div>
        )}
      </Link>
      <AdminOrderActions order={order} onChange={onChanged} />
    </div>
  );
}
