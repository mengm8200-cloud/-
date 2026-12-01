import { Link } from 'react-router';
import { api } from '../api';
import { toast } from '../components/Feedback';
import { Icon, type IconName } from '../components/Icon';
import { Recommend } from '../components/Product';
import { useAsync } from '../hooks';
import { useAuth } from '../store/auth';
import type { OrderStatus } from '../types';
import { maskPhone } from '../utils';

const ORDER_ENTRIES: { status: OrderStatus; label: string; icon: IconName }[] = [
  { status: 'pending_payment', label: '待付款', icon: 'wallet' },
  { status: 'pending_review', label: '待确认', icon: 'clock' },
  { status: 'pending_shipment', label: '待发货', icon: 'box' },
  { status: 'shipped', label: '待收货', icon: 'truck' },
  { status: 'completed', label: '已完成', icon: 'done' },
];

export default function Mine() {
  const { user } = useAuth();
  const { data: stats } = useAsync(() => (user ? api.orderStats() : Promise.resolve(null)), [user?.id]);
  const isAdmin = user?.role === 'admin';
  const { data: adminStats } = useAsync(() => (isAdmin ? api.admin.stats() : Promise.resolve(null)), [isAdmin]);
  const guard = (to: string) => (user ? to : `/login?redirect=${encodeURIComponent(to)}`);

  return (
    <div className="mine">
      <header className="mine__header">
        {user ? (
          <Link to="/settings" className="mine__user">
            <span className="avatar">{user.nickname.slice(0, 1)}</span>
            <span className="mine__info">
              <span className="mine__name">{user.nickname}</span>
              <span className="mine__phone">{maskPhone(user.phone)}</span>
            </span>
            <Icon name="right" size={18} />
          </Link>
        ) : (
          <Link to="/login?redirect=%2Fmine" className="mine__user">
            <span className="avatar avatar--guest">
              <Icon name="user" size={30} />
            </span>
            <span className="mine__info">
              <span className="mine__name">登录 / 注册</span>
              <span className="mine__phone">登录后享受更多会员权益</span>
            </span>
            <Icon name="right" size={18} />
          </Link>
        )}
      </header>

      <section className="card mine__orders">
        <div className="section-head">
          <h2 className="section-title">我的订单</h2>
          <Link to={guard('/orders')} className="section-more">
            全部订单 <Icon name="right" size={14} />
          </Link>
        </div>
        <div className="mine__order-grid">
          {ORDER_ENTRIES.map((e) => (
            <Link key={e.status} to={guard(`/orders?status=${e.status}`)} className="mine__order-entry">
              <span className="tabbar__icon">
                <Icon name={e.icon} size={26} />
                {!!stats?.[e.status] && e.status !== 'completed' && <span className="badge">{stats[e.status]}</span>}
              </span>
              <span>{e.label}</span>
            </Link>
          ))}
        </div>
      </section>

      {isAdmin && (
        <section className="card cells">
          <Link to="/admin" className="cell">
            <Icon name="shield" size={20} className="cell__icon text-primary" />
            <span className="cell__label cell__label--grow">管理后台</span>
            {!!adminStats?.pendingReview && <span className="pill">{adminStats.pendingReview} 笔待确认收款</span>}
            <Icon name="right" size={16} className="cell__arrow" />
          </Link>
        </section>
      )}

      <section className="card cells">
        <Link to={guard('/favorites')} className="cell">
          <Icon name="heart" size={20} className="cell__icon" />
          <span className="cell__label cell__label--grow">我的收藏</span>
          <Icon name="right" size={16} className="cell__arrow" />
        </Link>
        <Link to={guard('/addresses')} className="cell">
          <Icon name="location" size={20} className="cell__icon" />
          <span className="cell__label cell__label--grow">收货地址</span>
          <Icon name="right" size={16} className="cell__arrow" />
        </Link>
        <button className="cell" onClick={() => toast('客服热线：400-000-0000（演示）')}>
          <Icon name="service" size={20} className="cell__icon" />
          <span className="cell__label cell__label--grow">联系客服</span>
          <Icon name="right" size={16} className="cell__arrow" />
        </button>
        <Link to={guard('/settings')} className="cell">
          <Icon name="settings" size={20} className="cell__icon" />
          <span className="cell__label cell__label--grow">设置</span>
          <Icon name="right" size={16} className="cell__arrow" />
        </Link>
      </section>

      <Recommend cacheKey="mine" />
    </div>
  );
}
