import { useCallback, type ReactNode } from 'react';
import { Link } from 'react-router';
import { api, assetUrl } from '../api';
import { useInfinite } from '../hooks';
import type { ProductSummary } from '../types';
import { cx, formatSales, yuanShort } from '../utils';
import { Icon } from './Icon';
import { LoadMore } from './Layout';

export function Price({
  value,
  original,
  size = 'md',
  className,
}: {
  value: number;
  original?: number;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}) {
  const [int, dec] = yuanShort(value).split('.');
  return (
    <span className={cx('price', `price--${size}`, className)}>
      <span className="price__symbol">¥</span>
      <span className="price__int">{int}</span>
      {dec && <span className="price__dec">.{dec}</span>}
      {original !== undefined && original > value && <del className="price__original">¥{yuanShort(original)}</del>}
    </span>
  );
}

export function Stepper({
  value,
  min = 1,
  max,
  onChange,
  disabled,
}: {
  value: number;
  min?: number;
  max: number;
  onChange: (value: number) => void;
  disabled?: boolean;
}) {
  const upper = Math.max(min, max);
  return (
    <div className={cx('stepper', disabled && 'is-disabled')}>
      <button
        className="stepper__btn"
        disabled={disabled || value <= min}
        onClick={() => onChange(value - 1)}
        aria-label="减少"
      >
        <Icon name="minus" size={14} strokeWidth={2.4} />
      </button>
      <input
        className="stepper__input"
        inputMode="numeric"
        value={value}
        disabled={disabled}
        aria-label="数量"
        onChange={(e) => {
          const n = Number(e.target.value.replace(/\D/g, ''));
          if (n) onChange(Math.min(upper, Math.max(min, n)));
        }}
      />
      <button
        className="stepper__btn"
        disabled={disabled || value >= upper}
        onClick={() => onChange(value + 1)}
        aria-label="增加"
      >
        <Icon name="plus" size={14} strokeWidth={2.4} />
      </button>
    </div>
  );
}

export function Checkbox({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean;
  onChange?: (checked: boolean) => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={cx('checkbox', checked && 'is-checked')}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onChange?.(!checked);
      }}
    >
      {checked && <Icon name="check" size={14} strokeWidth={3} />}
    </button>
  );
}

export function ProductImage({ src, alt, className }: { src: string; alt: string; className?: string }) {
  return <img className={cx('product-image', className)} src={assetUrl(src)} alt={alt} loading="lazy" decoding="async" />;
}

/** 双列瀑布流卡片 */
export function ProductCard({ product }: { product: ProductSummary }) {
  return (
    <Link to={`/product/${product.id}`} className="product-card">
      <div className="product-card__cover">
        <ProductImage src={product.image} alt={product.title} />
        {product.stock === 0 && <span className="product-card__soldout">已售罄</span>}
      </div>
      <div className="product-card__body">
        <div className="product-card__title">
          {product.isNew && <span className="tag tag--solid">新品</span>}
          {product.title}
        </div>
        {product.tags.length > 0 && (
          <div className="product-card__tags">
            {product.tags.slice(0, 2).map((t) => (
              <span key={t} className="tag">
                {t}
              </span>
            ))}
          </div>
        )}
        <div className="product-card__footer">
          <Price value={product.price} />
          <span className="product-card__sales">已售 {formatSales(product.sales)}</span>
        </div>
      </div>
    </Link>
  );
}

export function ProductGrid({ products }: { products: ProductSummary[] }) {
  return (
    <div className="product-grid">
      {products.map((p) => (
        <ProductCard key={p.id} product={p} />
      ))}
    </div>
  );
}

/** 横向列表卡片（分类页、收藏页） */
export function ProductRow({ product, extra }: { product: ProductSummary; extra?: ReactNode }) {
  return (
    <Link to={`/product/${product.id}`} className="product-row">
      <ProductImage className="product-row__image" src={product.image} alt={product.title} />
      <div className="product-row__body">
        <div className="product-row__title">{product.title}</div>
        <div className="product-row__subtitle">{product.subtitle}</div>
        <div className="product-row__footer">
          <Price value={product.price} />
          <span className="product-row__sales">{product.stock === 0 ? '已售罄' : `已售 ${formatSales(product.sales)}`}</span>
          {extra}
        </div>
      </div>
    </Link>
  );
}

/** “猜你喜欢”无限加载推荐 */
export function Recommend({ title = '猜你喜欢', cacheKey }: { title?: string; cacheKey: string }) {
  const fetchPage = useCallback((page: number) => api.products({ page, pageSize: 10 }), []);
  const list = useInfinite(`recommend:${cacheKey}`, fetchPage);
  return (
    <section className="recommend">
      <h2 className="section-title section-title--center">
        <Icon name="heart" size={16} filled /> {title}
      </h2>
      <ProductGrid products={list.items} />
      <LoadMore hasMore={list.hasMore} loading={list.loading} error={list.error} onLoad={list.loadMore} />
    </section>
  );
}
