import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api, assetUrl, errorMessage } from '../api';
import { ErrorState, PageLoading, toast } from '../components/Feedback';
import { Icon } from '../components/Icon';
import { BottomBar, NavBar } from '../components/Layout';
import { Price } from '../components/Product';
import { defaultSelection, selectionText, SkuSheet, type SkuAction, type SpecSelection } from '../components/SkuSheet';
import { useAsync } from '../hooks';
import { useAuth } from '../store/auth';
import { useCart } from '../store/cart';
import type { Sku } from '../types';
import { encodeItems, formatSales } from '../utils';

export default function ProductDetail() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const { user } = useAuth();
  const cart = useCart();
  const { data: product, error, reload, setData } = useAsync(() => api.product(id), [id, user?.id]);

  const [selected, setSelected] = useState<SpecSelection>({});
  const [quantity, setQuantity] = useState(1);
  const [sheet, setSheet] = useState<{ open: boolean; mode: SkuAction | 'select' }>({ open: false, mode: 'select' });
  const [submitting, setSubmitting] = useState(false);
  const [imageIndex, setImageIndex] = useState(0);

  useEffect(() => {
    if (product) {
      setSelected(defaultSelection(product));
      setQuantity(1);
    }
    // 仅在切换商品时重置
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product?.id]);

  if (!product) {
    return (
      <div className="page">
        <NavBar title="商品详情" />
        {error ? <ErrorState message={error} onRetry={reload} /> : <PageLoading />}
      </div>
    );
  }

  const requireLogin = () => {
    if (user) return true;
    navigate(`/login?redirect=${encodeURIComponent(`/product/${id}`)}`);
    return false;
  };

  const openSheet = (mode: SkuAction | 'select') => setSheet({ open: true, mode });

  const onConfirm = async (action: SkuAction, sku: Sku) => {
    if (!requireLogin()) return;
    if (action === 'buy') {
      setSheet((s) => ({ ...s, open: false }));
      navigate(`/checkout?items=${encodeItems([{ skuId: sku.id, quantity }])}`);
      return;
    }
    setSubmitting(true);
    try {
      await cart.add(sku.id, quantity);
      toast('已加入购物车', 'success');
      setSheet((s) => ({ ...s, open: false }));
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const toggleFavorite = async () => {
    if (!requireLogin()) return;
    const next = !product.isFavorite;
    setData({ ...product, isFavorite: next });
    try {
      await (next ? api.addFavorite(product.id) : api.removeFavorite(product.id));
      toast(next ? '已收藏' : '已取消收藏');
    } catch (err) {
      setData({ ...product, isFavorite: !next });
      toast(errorMessage(err), 'error');
    }
  };

  const status = selectionText(product, selected);
  const soldOut = product.stock === 0;

  return (
    <div className="page detail">
      <NavBar
        transparent
        right={
          <Link to="/cart" className="navbar__btn" aria-label="购物车">
            <Icon name="cart" size={22} />
            {cart.count > 0 && <span className="badge">{cart.count > 99 ? '99+' : cart.count}</span>}
          </Link>
        }
      />

      <div className="gallery">
        <div
          className="gallery__track"
          onScroll={(e) => setImageIndex(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
        >
          {product.images.map((src, i) => (
            <img key={src} src={assetUrl(src)} alt={`${product.title} 图${i + 1}`} className="gallery__image" />
          ))}
        </div>
        <span className="gallery__indicator">
          {imageIndex + 1}/{product.images.length}
        </span>
      </div>

      <section className="card detail__info">
        <div className="detail__price-row">
          <Price value={product.price} original={product.originalPrice} size="xl" />
          <span className="detail__sales">已售 {formatSales(product.sales)}</span>
        </div>
        <h1 className="detail__title">
          {product.isNew && <span className="tag tag--solid">新品</span>}
          {product.title}
        </h1>
        <p className="detail__subtitle">{product.subtitle}</p>
        {product.tags.length > 0 && (
          <div className="detail__tags">
            {product.tags.map((t) => (
              <span key={t} className="tag">
                {t}
              </span>
            ))}
          </div>
        )}
      </section>

      <section className="card cells">
        <button className="cell" onClick={() => openSheet('select')}>
          <span className="cell__label">已选</span>
          <span className="cell__value">
            {status.text}，{quantity} 件
          </span>
          <Icon name="right" size={16} className="cell__arrow" />
        </button>
        <div className="cell">
          <span className="cell__label">配送</span>
          <span className="cell__value">满 ¥99 包邮 · 付款后 48 小时内发货</span>
        </div>
        <div className="cell">
          <span className="cell__label">服务</span>
          <span className="cell__value cell__value--services">
            <span><Icon name="shield" size={14} /> 正品保障</span>
            <span><Icon name="history" size={14} /> 7 天无理由</span>
            <span><Icon name="truck" size={14} /> 极速退款</span>
          </span>
        </div>
      </section>

      <section className="card">
        <h2 className="section-title">商品参数</h2>
        <table className="params">
          <tbody>
            <tr>
              <th>分类</th>
              <td>{product.category.name}</td>
            </tr>
            {product.params.map((p) => (
              <tr key={p.name}>
                <th>{p.name}</th>
                <td>{p.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card detail__desc">
        <h2 className="section-title">商品详情</h2>
        {product.detail.split('\n').map((line, i) => (
          <p key={i}>{line}</p>
        ))}
        {product.images.map((src) => (
          <img key={src} src={assetUrl(src)} alt="" loading="lazy" />
        ))}
      </section>

      <BottomBar className="detail__bar">
        <Link to="/" className="detail__bar-icon">
          <Icon name="home" size={22} />
          <span>首页</span>
        </Link>
        <button className={product.isFavorite ? 'detail__bar-icon is-active' : 'detail__bar-icon'} onClick={toggleFavorite}>
          <Icon name="heart" size={22} filled={product.isFavorite} />
          <span>{product.isFavorite ? '已收藏' : '收藏'}</span>
        </button>
        <Link to="/cart" className="detail__bar-icon">
          <span className="tabbar__icon">
            <Icon name="cart" size={22} />
            {cart.count > 0 && <span className="badge">{cart.count > 99 ? '99+' : cart.count}</span>}
          </span>
          <span>购物车</span>
        </Link>
        <div className="btn-group">
          <button className="btn btn--warm" disabled={soldOut} onClick={() => openSheet('cart')}>
            加入购物车
          </button>
          <button className="btn btn--primary" disabled={soldOut} onClick={() => openSheet('buy')}>
            {soldOut ? '已售罄' : '立即购买'}
          </button>
        </div>
      </BottomBar>

      <SkuSheet
        product={product}
        open={sheet.open}
        mode={sheet.mode}
        selected={selected}
        quantity={quantity}
        submitting={submitting}
        onSelect={setSelected}
        onQuantity={setQuantity}
        onClose={() => setSheet((s) => ({ ...s, open: false }))}
        onConfirm={onConfirm}
      />
    </div>
  );
}
