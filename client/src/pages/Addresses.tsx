import { Link, useNavigate, useSearchParams } from 'react-router';
import { api, errorMessage } from '../api';
import { confirmDialog, Empty, ErrorState, PageLoading, toast } from '../components/Feedback';
import { Icon } from '../components/Icon';
import { BottomBar, NavBar } from '../components/Layout';
import { useAsync } from '../hooks';
import type { Address } from '../types';
import { cx } from '../utils';
import { CHECKOUT_ADDRESS_KEY } from './Checkout';

export default function Addresses() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const selecting = params.get('select') === '1';
  const { data: list, setData, error, reload } = useAsync(() => api.addresses(), []);

  const choose = (a: Address) => {
    if (!selecting) return;
    try {
      sessionStorage.setItem(CHECKOUT_ADDRESS_KEY, String(a.id));
    } catch {
      /* ignore */
    }
    navigate(-1);
  };

  const setDefault = async (a: Address) => {
    try {
      await api.updateAddress(a.id, { ...a, isDefault: true });
      setData(await api.addresses());
      toast('已设为默认地址');
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  };

  const remove = async (a: Address) => {
    if (!(await confirmDialog({ title: '删除该地址？', confirmText: '删除', danger: true }))) return;
    try {
      await api.deleteAddress(a.id);
      setData(await api.addresses());
      toast('已删除');
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  };

  return (
    <div className="page addresses">
      <NavBar title={selecting ? '选择收货地址' : '收货地址'} />
      {!list ? (
        error ? <ErrorState message={error} onRetry={reload} /> : <PageLoading />
      ) : list.length === 0 ? (
        <Empty icon="📍" title="还没有收货地址" desc="添加地址后即可快速下单" />
      ) : (
        list.map((a) => (
          <div key={a.id} className={cx('card address-item', selecting && 'is-selectable')} onClick={() => choose(a)}>
            <div className="address-item__main">
              <div className="address-item__contact">
                <b>{a.name}</b> {a.phone}
                {a.isDefault && <span className="tag tag--solid">默认</span>}
              </div>
              <div className="address-item__detail">
                {a.region} {a.detail}
              </div>
            </div>
            {!selecting && (
              <div className="address-item__actions" onClick={(e) => e.stopPropagation()}>
                <button className={cx('address-item__default', a.isDefault && 'is-active')} onClick={() => !a.isDefault && setDefault(a)}>
                  <span className="radio" /> {a.isDefault ? '默认地址' : '设为默认'}
                </button>
                <span className="spacer" />
                <Link to={`/addresses/${a.id}/edit`} className="icon-text">
                  <Icon name="edit" size={16} /> 编辑
                </Link>
                <button className="icon-text" onClick={() => remove(a)}>
                  <Icon name="trash" size={16} /> 删除
                </button>
              </div>
            )}
            {selecting && (
              <Link
                to={`/addresses/${a.id}/edit`}
                className="address-item__edit"
                onClick={(e) => e.stopPropagation()}
                aria-label="编辑地址"
              >
                <Icon name="edit" size={18} />
              </Link>
            )}
          </div>
        ))
      )}
      <BottomBar>
        <Link to={selecting ? '/addresses/new?from=select' : '/addresses/new'} className="btn btn--primary btn--block btn--lg">
          <Icon name="plus" size={18} /> 新增收货地址
        </Link>
      </BottomBar>
    </div>
  );
}
