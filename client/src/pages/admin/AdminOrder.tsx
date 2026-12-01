import { useParams } from 'react-router';
import { api } from '../../api';
import { ErrorState, PageLoading } from '../../components/Feedback';
import { AuthImage } from '../../components/Images';
import { BottomBar, NavBar } from '../../components/Layout';
import { ProductImage } from '../../components/Product';
import { useAsync } from '../../hooks';
import { cx, formatTime, ORDER_STATUS_TEXT, PAY_METHOD_TEXT, yuan } from '../../utils';
import { ReviewDeadline } from './AdminHome';
import { AdminOrderActions, hasAdminActions } from './AdminOrderActions';

export default function AdminOrder() {
  const id = Number(useParams().id);
  const { data: order, setData, error, reload } = useAsync(() => api.admin.order(id), [id]);

  if (!order) {
    return (
      <div className="page">
        <NavBar title="订单审核" />
        {error ? <ErrorState message={error} onRetry={reload} /> : <PageLoading />}
      </div>
    );
  }

  const rows: [string, string | null][] = [
    ['订单编号', order.orderNo],
    ['下单时间', formatTime(order.createdAt)],
    ['提交凭证', order.proofSubmittedAt && formatTime(order.proofSubmittedAt)],
    ['确认时限', order.status === 'pending_review' ? formatTime(order.reviewDeadline) : null],
    ['确认收款', order.paidAt && formatTime(order.paidAt)],
    ['发货时间', order.shippedAt && formatTime(order.shippedAt)],
    ['成交时间', order.completedAt && formatTime(order.completedAt)],
    ['取消原因', order.cancelReason],
    ['订单备注', order.remark || null],
  ];

  return (
    <div className="page admin-order-detail">
      <NavBar title="订单审核" />

      <section className="card admin-order-detail__head">
        <div>
          <span className={cx('order-card__status', `status--${order.status}`)}>{ORDER_STATUS_TEXT[order.status]}</span>
          <ReviewDeadline order={order} />
        </div>
        <div className="admin-order-detail__amount">
          应收 <b>¥{yuan(order.totalAmount)}</b>
        </div>
      </section>

      {order.rejectReason && order.status === 'pending_payment' && (
        <div className="notice notice--danger">已驳回：{order.rejectReason}（等待买家重新提交）</div>
      )}

      <section className="card">
        <h2 className="section-title">支付凭证</h2>
        {order.hasProof ? (
          <div className="proof__body proof__body--large">
            <AuthImage className="proof__image proof__image--large" path={`/admin/orders/${order.id}/proof`} alt="支付截图" />
            <div className="proof__info">
              {order.payMethod && <div>支付方式：{PAY_METHOD_TEXT[order.payMethod]}</div>}
              <div>提交时间：{formatTime(order.proofSubmittedAt)}</div>
              <div className="proof__message">买家留言：{order.proofMessage || '无'}</div>
              <p className="text-muted">点击截图可放大查看，请核对金额、时间与收款账户</p>
            </div>
          </div>
        ) : (
          <p className="text-muted">买家尚未提交支付凭证</p>
        )}
      </section>

      <section className="card cells cells--compact">
        <div className="cell">
          <span className="cell__label">买家</span>
          <span className="cell__value cell__value--right">
            {order.user.nickname} {order.user.phone}
          </span>
        </div>
        {order.address && (
          <div className="cell cell--top">
            <span className="cell__label">收货地址</span>
            <span className="cell__value cell__value--right cell__value--wrap">
              {order.address.name} {order.address.phone}
              <br />
              {order.address.region} {order.address.detail}
            </span>
          </div>
        )}
      </section>

      <section className="card">
        {order.items.map((item) => (
          <div className="line-item" key={item.id}>
            <ProductImage className="line-item__image" src={item.image} alt={item.title} />
            <div className="line-item__body">
              <div className="line-item__title">{item.title}</div>
              <div className="line-item__spec">{item.specText}</div>
              <div className="line-item__footer">
                <span>¥{yuan(item.price)}</span>
                <span className="line-item__qty">×{item.quantity}</span>
              </div>
            </div>
          </div>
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
            <span className="cell__label">应收金额</span>
            <span className="cell__value cell__value--right text-primary">
              <b>¥{yuan(order.totalAmount)}</b>
            </span>
          </div>
        </div>
      </section>

      <section className="card cells cells--compact">
        {rows
          .filter(([, v]) => v)
          .map(([label, value]) => (
            <div className="cell" key={label}>
              <span className="cell__label">{label}</span>
              <span className="cell__value cell__value--right">{value}</span>
            </div>
          ))}
      </section>

      {hasAdminActions(order) && (
        <BottomBar className="order-detail__bar">
          <AdminOrderActions order={order} onChange={setData} />
        </BottomBar>
      )}
    </div>
  );
}
