import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api, errorMessage } from '../api';
import { confirmDialog, Empty, ErrorState, PageLoading, toast } from '../components/Feedback';
import { Checkbox, Price, ProductImage, Recommend, Stepper } from '../components/Product';
import { useAsync } from '../hooks';
import { useAuth } from '../store/auth';
import { useCart } from '../store/cart';
import type { Cart as CartData, CartItem } from '../types';
import { cx, encodeItems, yuan, yuanShort } from '../utils';

const FREE_SHIPPING = 9900;

export default function Cart() {
  const { user, restoring } = useAuth();
  if (restoring) return <PageLoading />;
  if (!user) {
    return (
      <div className="cart-page">
        <header className="page-header">
          <h1>购物车</h1>
        </header>
        <Empty
          icon="🛒"
          title="登录后查看购物车"
          desc="登录后可同步购物车中的商品"
          action={
            <Link to="/login?redirect=%2Fcart" className="btn btn--primary btn--sm">
              立即登录
            </Link>
          }
        />
        <Recommend cacheKey="cart" />
      </div>
    );
  }
  return <CartContent />;
}

function CartContent() {
  const navigate = useNavigate();
  const { setCount } = useCart();
  const { data, setData, error, reload } = useAsync(() => api.cart(), []);
  const [editing, setEditing] = useState(false);

  if (!data) {
    return error ? <ErrorState message={error} onRetry={reload} /> : <PageLoading />;
  }

  const items = data.items;
  const available = items.filter((i) => i.available);
  const invalid = items.filter((i) => !i.available);
  const selected = available.filter((i) => i.selected);
  const allSelected = available.length > 0 && selected.length === available.length;
  const goodsAmount = selected.reduce((sum, i) => sum + i.price * i.quantity, 0);
  const selectedQty = selected.reduce((sum, i) => sum + i.quantity, 0);

  /** 乐观更新：先改本地，再请求接口；失败时回滚并提示 */
  const mutate = async (patchLocal: (items: CartItem[]) => CartItem[], request: () => Promise<{ count: number }>) => {
    const prev = data;
    setData({ ...data, items: patchLocal(data.items) } as CartData);
    try {
      const res = await request();
      setCount(res.count);
    } catch (err) {
      setData(prev);
      toast(errorMessage(err), 'error');
    }
  };

  const toggleItem = (item: CartItem, value: boolean) =>
    mutate(
      (list) => list.map((i) => (i.id === item.id ? { ...i, selected: value } : i)),
      () => api.updateCartItem(item.id, { selected: value }),
    );

  const changeQty = (item: CartItem, quantity: number) =>
    mutate(
      (list) => list.map((i) => (i.id === item.id ? { ...i, quantity } : i)),
      () => api.updateCartItem(item.id, { quantity }),
    );

  const toggleAll = (value: boolean) =>
    mutate((list) => list.map((i) => ({ ...i, selected: i.available && value })), () => api.selectAllCart(value));

  const remove = async (ids: number[], title: string) => {
    if (!ids.length) return toast('请先选择商品');
    if (!(await confirmDialog({ title, confirmText: '删除', danger: true }))) return;
    await mutate((list) => list.filter((i) => !ids.includes(i.id)), () => api.removeCartItems(ids));
  };

  const checkout = () => {
    if (!selected.length) return toast('请选择要结算的商品');
    navigate(`/checkout?from=cart&items=${encodeItems(selected.map((i) => ({ skuId: i.skuId, quantity: i.quantity })))}`);
  };

  return (
    <div className="cart-page">
      <header className="page-header">
        <h1>
          购物车<small>{items.length ? `（${items.length}）` : ''}</small>
        </h1>
        {items.length > 0 && (
          <button className="page-header__action" onClick={() => setEditing((v) => !v)}>
            {editing ? '完成' : '管理'}
          </button>
        )}
      </header>

      {items.length === 0 ? (
        <>
          <Empty
            icon="🛒"
            title="购物车空空如也"
            desc="去挑几件喜欢的好物吧"
            action={
              <Link to="/" className="btn btn--primary btn--sm">
                去逛逛
              </Link>
            }
          />
          <Recommend cacheKey="cart" />
        </>
      ) : (
        <>
          {available.length > 0 && (
            <div className="shipping-tip">
              {goodsAmount >= FREE_SHIPPING ? (
                <span>🎉 已满足包邮条件</span>
              ) : (
                <>
                  <span>
                    再买 <b className="text-primary">¥{yuanShort(FREE_SHIPPING - goodsAmount)}</b> 即可包邮
                  </span>
                  <Link to="/" className="shipping-tip__link">
                    去凑单 ›
                  </Link>
                </>
              )}
            </div>
          )}

          {available.length > 0 && (
            <section className="card cart-list">
              {available.map((item) => (
                <CartRow
                  key={item.id}
                  item={item}
                  onToggle={(v) => toggleItem(item, v)}
                  onQuantity={(q) => changeQty(item, q)}
                />
              ))}
            </section>
          )}

          {invalid.length > 0 && (
            <section className="card cart-list cart-list--invalid">
              <div className="section-head">
                <h2 className="section-title">失效商品 {invalid.length} 件</h2>
                <button className="link" onClick={() => remove(invalid.map((i) => i.id), '清空失效商品？')}>
                  清空失效商品
                </button>
              </div>
              {invalid.map((item) => (
                <CartRow key={item.id} item={item} />
              ))}
            </section>
          )}

          <Recommend cacheKey="cart" />

          <div className="cart-bar__placeholder" />
          <div className="cart-bar">
            <div className="cart-bar__all" onClick={() => available.length && toggleAll(!allSelected)}>
              <Checkbox checked={allSelected} onChange={toggleAll} disabled={!available.length} label="全选" />
              <span>全选</span>
            </div>
            {editing ? (
              <button
                className="btn btn--outline-danger"
                onClick={() => remove(selected.map((i) => i.id), `确定删除选中的 ${selected.length} 件商品？`)}
              >
                删除
              </button>
            ) : (
              <>
                <div className="cart-bar__total">
                  <div>
                    合计：<Price value={goodsAmount} size="lg" />
                  </div>
                  <small>{goodsAmount >= FREE_SHIPPING || !goodsAmount ? '不含运费' : `另需运费 ¥${yuan(1000)}`}</small>
                </div>
                <button className="btn btn--primary" onClick={checkout} disabled={!selected.length}>
                  结算{selectedQty ? `(${selectedQty})` : ''}
                </button>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function CartRow({
  item,
  onToggle,
  onQuantity,
}: {
  item: CartItem;
  onToggle?: (v: boolean) => void;
  onQuantity?: (q: number) => void;
}) {
  return (
    <div className={cx('cart-item', !item.available && 'is-invalid')}>
      {item.available ? (
        <Checkbox checked={item.selected} onChange={onToggle} label={`选择 ${item.title}`} />
      ) : (
        <span className="tag tag--gray">失效</span>
      )}
      <Link to={`/product/${item.productId}`} className="cart-item__image">
        <ProductImage src={item.image} alt={item.title} />
      </Link>
      <div className="cart-item__body">
        <Link to={`/product/${item.productId}`} className="cart-item__title">
          {item.title}
        </Link>
        <span className="cart-item__spec">{item.specText}</span>
        {item.available && item.stock < 10 && <span className="cart-item__warn">仅剩 {item.stock} 件</span>}
        <div className="cart-item__footer">
          <Price value={item.price} />
          {item.available ? (
            <Stepper value={item.quantity} max={Math.min(item.stock, 99)} onChange={(q) => onQuantity?.(q)} />
          ) : (
            <span className="cart-item__invalid-text">{item.stock === 0 ? '已售罄' : '已下架'}</span>
          )}
        </div>
      </div>
    </div>
  );
}
