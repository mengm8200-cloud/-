import { useEffect, useRef, useState, type ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router';
import { useCart } from '../store/cart';
import { cx } from '../utils';
import { Spinner } from './Feedback';
import { Icon, type IconName } from './Icon';

/** 顶部导航栏 */
export function NavBar({
  title,
  right,
  onBack,
  transparent,
  back = true,
}: {
  title?: ReactNode;
  right?: ReactNode;
  onBack?: () => void;
  transparent?: boolean;
  back?: boolean;
}) {
  const navigate = useNavigate();
  const goBack = () => {
    if (onBack) return onBack();
    // 直接打开的深链接没有历史记录，回到首页
    if (window.history.state?.idx > 0) navigate(-1);
    else navigate('/', { replace: true });
  };
  return (
    <header className={cx('navbar', transparent && 'navbar--transparent')}>
      <div className="navbar__side">
        {back && (
          <button className="navbar__btn" onClick={goBack} aria-label="返回">
            <Icon name="back" size={24} />
          </button>
        )}
      </div>
      <h1 className="navbar__title">{title}</h1>
      <div className="navbar__side navbar__side--right">{right}</div>
    </header>
  );
}

const TABS: { to: string; label: string; icon: IconName }[] = [
  { to: '/', label: '首页', icon: 'home' },
  { to: '/category', label: '分类', icon: 'grid' },
  { to: '/cart', label: '购物车', icon: 'cart' },
  { to: '/mine', label: '我的', icon: 'user' },
];

export function TabBar() {
  const { count } = useCart();
  return (
    <nav className="tabbar">
      {TABS.map((tab) => (
        <NavLink key={tab.to} to={tab.to} end={tab.to === '/'} className={({ isActive }) => cx('tabbar__item', isActive && 'is-active')}>
          <span className="tabbar__icon">
            <Icon name={tab.icon} size={24} />
            {tab.to === '/cart' && count > 0 && <span className="badge">{count > 99 ? '99+' : count}</span>}
          </span>
          <span>{tab.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}

/** 底部弹出层 */
export function Popup({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
}) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCloseRef.current();
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!open) return null;
  return (
    <div className="mask" onClick={onClose}>
      <div className="popup" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        {title && <div className="popup__title">{title}</div>}
        <button className="popup__close" onClick={onClose} aria-label="关闭">
          <Icon name="close" size={20} />
        </button>
        {children}
      </div>
    </div>
  );
}

/** 触底自动加载更多 */
export function LoadMore({
  hasMore,
  loading,
  error,
  onLoad,
  empty,
  isEmpty,
}: {
  hasMore: boolean;
  loading: boolean;
  error: string | null;
  onLoad: () => void;
  isEmpty?: boolean;
  empty?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { rootMargin: '0px 0px 300px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // 可见且还有数据时继续加载；加载完成后若哨兵仍可见（列表太短），会再次触发
  useEffect(() => {
    if (visible && hasMore && !loading && !error) onLoad();
  }, [visible, hasMore, loading, error, onLoad]);

  return (
    <div ref={ref} className="load-more">
      {loading ? (
        <>
          <Spinner size={16} /> <span>加载中…</span>
        </>
      ) : error ? (
        <button className="link" onClick={onLoad}>
          加载失败，点击重试
        </button>
      ) : !hasMore ? (
        isEmpty ? empty : <span className="load-more__end">— 没有更多了 —</span>
      ) : null}
    </div>
  );
}

/** 吸底操作栏（自动处理安全区） */
export function BottomBar({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <>
      <div className="bottom-bar__placeholder" />
      <div className={cx('bottom-bar', className)}>{children}</div>
    </>
  );
}
