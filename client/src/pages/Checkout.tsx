import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { api, errorMessage } from '../api';
import { Empty, PageLoading, toast } from '../components/Feedback';
import { Icon } from '../components/Icon';
import { BottomBar, NavBar } from '../components/Layout';
import { Price, ProductImage } from '../components/Product';
import { useAsync } from '../hooks';
import { useCart } from '../store/cart';
import { decodeItems, yuan, yuanShort } from '../utils';

/** 地址选择页把选中的地址 id 写到这里，返回结算页时读取 */
export const CHECKOUT_ADDRESS_KEY = 'mall.checkoutAddressId';

function readSelectedAddress(): number | undefined {
  try {
    return Number(sessionStorage.getItem(CHECKOUT_ADDRESS_KEY)) || undefined;
  } catch {
    return undefined;
  }
}

export default function Checkout() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const cart = useCart();
  const itemsParam = params.get('items');
  const fromCart = params.get('from') === 'cart';
  const items = useMemo(() => decodeItems(itemsParam), [itemsParam]);
  const [addressId] = useState(readSelectedAddress);
  const [remark, setRemark] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const { data: preview, error, loading } = useAsync(
    () => (items.length ? api.previewOrder(items, addressId) : Promise.reject(new Error('没有要结算的商品'))),
    [itemsParam, addressId],
  );

  if (!preview) {
    return (
      <div className="page">
        <NavBar title="确认订单" />
        {loading ? (
          <PageLoading />
        ) : (
          <Empty
            icon="😢"
            title="无法结算"
            desc={error ?? undefined}
            action={
              <button className="btn btn--outline btn--sm" onClick={() => navigate(-1)}>
                返回修改
              </button>
            }
          />
        )}
      </div>
    );
  }

  const submit = async () => {
    if (!preview.address) {
      toast('请先添加收货地址');
      navigate('/addresses/new?from=checkout');
      return;
    }
    setSubmitting(true);
    try {
      const order = await api.createOrder({ items, addressId: preview.address.id, remark, fromCart });
      try {
        sessionStorage.removeItem(CHECKOUT_ADDRESS_KEY);
      } catch {
        /* ignore */
      }
      if (fromCart) void cart.refresh();
      navigate(`/pay/${order.id}`, { replace: true });
    } catch (err) {
      toast(errorMessage(err), 'error');
      setSubmitting(false);
    }
  };

  const address = preview.address;
  const totalQty = preview.items.reduce((n, i) => n + i.quantity, 0);
  const gap = preview.freeShippingThreshold - preview.goodsAmount;

  return (
    <div className="page checkout">
      <NavBar title="确认订单" />

      <Link to="/addresses?select=1" className="card address-card">
        <Icon name="location" size={22} className="address-card__icon" />
        {address ? (
          <div className="address-card__body">
            <div className="address-card__region">{address.region}</div>
            <div className="address-card__detail">{address.detail}</div>
            <div className="address-card__contact">
              {address.name} {address.phone}
            </div>
          </div>
        ) : (
          <div className="address-card__body address-card__body--empty">请添加收货地址</div>
        )}
        <Icon name="right" size={18} className="cell__arrow" />
        <i className="address-card__stripe" />
      </Link>

      <section className="card">
        {preview.items.map((item) => (
          <div className="line-item" key={item.skuId}>
            <ProductImage className="line-item__image" src={item.image} alt={item.title} />
            <div className="line-item__body">
              <div className="line-item__title">{item.title}</div>
              <div className="line-item__spec">{item.specText}</div>
              <div className="line-item__footer">
                <Price value={item.price} size="sm" />
                <span className="line-item__qty">×{item.quantity}</span>
              </div>
            </div>
          </div>
        ))}
        <div className="cells cells--compact">
          <div className="cell">
            <span className="cell__label">商品金额</span>
            <span className="cell__value cell__value--right">¥{yuan(preview.goodsAmount)}</span>
          </div>
          <div className="cell">
            <span className="cell__label">运费</span>
            <span className="cell__value cell__value--right">
              {preview.shippingFee ? (
                <>
                  <small className="text-muted">再买 ¥{yuanShort(gap)} 包邮　</small>¥{yuan(preview.shippingFee)}
                </>
              ) : (
                '包邮'
              )}
            </span>
          </div>
          <label className="cell">
            <span className="cell__label">订单备注</span>
            <input
              className="cell__input"
              placeholder="选填，请先和商家协商一致"
              maxLength={100}
              value={remark}
              onChange={(e) => setRemark(e.target.value)}
            />
          </label>
        </div>
      </section>

      <BottomBar className="checkout__bar">
        <div className="checkout__total">
          共 {totalQty} 件，合计：
          <Price value={preview.totalAmount} size="lg" />
        </div>
        <button className="btn btn--primary" onClick={submit} disabled={submitting}>
          {submitting ? '提交中…' : '提交订单'}
        </button>
      </BottomBar>
    </div>
  );
}
