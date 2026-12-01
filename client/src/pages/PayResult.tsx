import { Link, Navigate, useParams } from 'react-router';
import { api } from '../api';
import { PageLoading } from '../components/Feedback';
import { Icon } from '../components/Icon';
import { NavBar } from '../components/Layout';
import { Recommend } from '../components/Product';
import { useAsync } from '../hooks';
import { formatTime, PAY_METHOD_TEXT, yuan } from '../utils';

export default function PayResult() {
  const id = Number(useParams().id);
  const { data: order } = useAsync(() => api.order(id), [id]);

  if (order?.status === 'pending_payment') return <Navigate to={`/pay/${order.id}`} replace />;
  const reviewing = order?.status === 'pending_review';

  return (
    <div className="page">
      <NavBar title={reviewing ? '提交成功' : '购买结果'} back={false} />
      {!order ? (
        <PageLoading />
      ) : (
        <section className="result card">
          <Icon
            name={reviewing ? 'clock' : order.status === 'cancelled' ? 'close' : 'done'}
            size={64}
            strokeWidth={1.4}
            className={reviewing ? 'result__icon result__icon--waiting' : 'result__icon'}
          />
          <h2 className="result__title">
            {reviewing ? '支付凭证已提交' : order.status === 'cancelled' ? '订单已取消' : '购买成功'}
          </h2>
          <div className="result__amount">¥{yuan(order.totalAmount)}</div>
          <p className="result__desc">
            {reviewing ? (
              <>
                管理员将在 24 小时内（{formatTime(order.reviewDeadline).slice(5, 16)} 前）核对到账，
                <br />
                确认后即购买成功，请留意订单状态
              </>
            ) : (
              <>
                {order.payMethod && `${PAY_METHOD_TEXT[order.payMethod]} · `}
                {order.status === 'pending_shipment' ? '商家将尽快为你发货' : ''}
              </>
            )}
          </p>
          <div className="result__actions">
            <Link to="/" className="btn btn--outline" replace>
              返回首页
            </Link>
            <Link to={`/orders/${order.id}`} className="btn btn--primary" replace>
              查看订单
            </Link>
          </div>
        </section>
      )}
      <Recommend title="为你推荐" cacheKey="pay-result" />
    </div>
  );
}
