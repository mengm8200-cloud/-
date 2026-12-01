import type { ProductSort } from '../api';
import { cx } from '../utils';

export function SortBar({ value, onChange }: { value: ProductSort; onChange: (sort: ProductSort) => void }) {
  const priceActive = value === 'price_asc' || value === 'price_desc';
  const item = (sort: ProductSort, label: string) => (
    <button className={cx('sort-bar__item', value === sort && 'is-active')} onClick={() => onChange(sort)}>
      {label}
    </button>
  );
  return (
    <div className="sort-bar">
      {item('default', '综合')}
      {item('sales', '销量')}
      <button
        className={cx('sort-bar__item', priceActive && 'is-active')}
        onClick={() => onChange(value === 'price_asc' ? 'price_desc' : 'price_asc')}
      >
        价格
        <span className="sort-bar__arrows" aria-hidden="true">
          <i className={cx('up', value === 'price_asc' && 'is-on')} />
          <i className={cx('down', value === 'price_desc' && 'is-on')} />
        </span>
      </button>
      {item('new', '新品')}
    </div>
  );
}
