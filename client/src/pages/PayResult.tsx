import { Link, useParams } from 'react-router';
import { api } from '../api';
import { PageLoading } from '../components/Feedback';
import { Icon } from '../components/Icon';
import { NavBar } from '../components/Layout';
import { Recommend } from '../components/Product';
import { useAsync } from '../hooks';
import { PAY_METHOD_TEXT, yuan } from '../utils';

export default function PayResult() {
  const id = Number(useParams().id);
  const { data: order } = useAsync(() => api.order(id), [id]);

  return (
    <div className="page">
      <NavBar title="支付结果" onBack={undefined} back={false} />
      {!order ? (
        <PageLoading />
      ) : (
        <section className="result card">
          <Icon name="done" size={64} strokeWidth={1.4} className="result__icon" />
          <h2 className="result__title">支付成功</h2>
          <div className="result__amount">¥{yuan(order.totalAmount)}</div>
          <p className="result__desc">
            {order.payMethod && `${PAY_METHOD_TEXT[order.payMethod]} · `}商家将在 48 小时内为你发货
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
