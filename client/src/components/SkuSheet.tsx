import type { ProductDetail, Sku, SpecGroup } from '../types';
import { cx, yuanShort } from '../utils';
import { toast } from './Feedback';
import { Popup } from './Layout';
import { Price, ProductImage, Stepper } from './Product';

export type SkuAction = 'cart' | 'buy';
export type SpecSelection = Record<string, string>;

const MAX_QTY = 99;

/** 在其他已选规格不变的前提下，选择 group=value 后是否仍有可售 SKU */
function isOptionAvailable(skus: Sku[], specs: SpecGroup[], selected: SpecSelection, group: string, value: string) {
  return skus.some(
    (sku) =>
      sku.stock > 0 &&
      sku.specValues[group] === value &&
      specs.every((g) => g.name === group || !selected[g.name] || sku.specValues[g.name] === selected[g.name]),
  );
}

/** 所有规格都选好后对应的 SKU */
export function findSku(product: ProductDetail, selected: SpecSelection): Sku | undefined {
  if (product.specs.some((g) => !selected[g.name])) return undefined;
  return product.skus.find((sku) => product.specs.every((g) => sku.specValues[g.name] === selected[g.name]));
}

/** 默认选中第一个有库存的 SKU */
export function defaultSelection(product: ProductDetail): SpecSelection {
  const sku = product.skus.find((s) => s.stock > 0);
  return sku ? { ...sku.specValues } : {};
}

export function selectionText(product: ProductDetail, selected: SpecSelection) {
  const missing = product.specs.filter((g) => !selected[g.name]).map((g) => g.name);
  if (missing.length) return { done: false, text: `请选择 ${missing.join(' ')}` };
  return { done: true, text: product.specs.map((g) => selected[g.name]).join(' / ') };
}

interface SkuSheetProps {
  product: ProductDetail;
  open: boolean;
  /** select：同时显示“加入购物车”与“立即购买” */
  mode: SkuAction | 'select';
  selected: SpecSelection;
  quantity: number;
  submitting: boolean;
  onSelect: (selected: SpecSelection) => void;
  onQuantity: (quantity: number) => void;
  onClose: () => void;
  onConfirm: (action: SkuAction, sku: Sku) => void;
}

export function SkuSheet({
  product,
  open,
  mode,
  selected,
  quantity,
  submitting,
  onSelect,
  onQuantity,
  onClose,
  onConfirm,
}: SkuSheetProps) {
  const sku = findSku(product, selected);
  const prices = product.skus.map((s) => s.price);
  const [minPrice, maxPrice] = [Math.min(...prices), Math.max(...prices)];
  const status = selectionText(product, selected);
  const maxQty = Math.min(sku?.stock ?? MAX_QTY, MAX_QTY);

  const toggle = (group: string, value: string) => {
    const next = { ...selected };
    if (next[group] === value) delete next[group];
    else next[group] = value;
    onSelect(next);
    const nextSku = findSku(product, next);
    if (nextSku && quantity > nextSku.stock) onQuantity(Math.max(1, nextSku.stock));
  };

  const actions: SkuAction[] = mode === 'select' ? ['cart', 'buy'] : [mode];

  return (
    <Popup open={open} onClose={onClose}>
      <div className="sku">
        <div className="sku__header">
          <ProductImage className="sku__image" src={product.image} alt={product.title} />
          <div className="sku__summary">
            {sku ? (
              <Price value={sku.price} size="lg" />
            ) : (
              <span className="price price--lg">
                <span className="price__symbol">¥</span>
                <span className="price__int">
                  {yuanShort(minPrice)}
                  {maxPrice > minPrice && ` - ${yuanShort(maxPrice)}`}
                </span>
              </span>
            )}
            <div className="sku__stock">
              {sku ? (sku.stock === 0 ? '已售罄' : sku.stock < 10 ? `仅剩 ${sku.stock} 件` : `库存 ${sku.stock} 件`) : ''}
            </div>
            <div className={cx('sku__selected', !status.done && 'is-muted')}>
              {status.done ? `已选：${status.text}` : status.text}
            </div>
          </div>
        </div>

        <div className="sku__body">
          {product.specs.map((group) => (
            <div className="sku__group" key={group.name}>
              <div className="sku__group-name">{group.name}</div>
              <div className="sku__options">
                {group.values.map((value) => {
                  const active = selected[group.name] === value;
                  const available = isOptionAvailable(product.skus, product.specs, selected, group.name, value);
                  return (
                    <button
                      key={value}
                      className={cx('sku__option', active && 'is-active')}
                      disabled={!available && !active}
                      onClick={() => toggle(group.name, value)}
                    >
                      {value}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          <div className="sku__group sku__group--row">
            <div className="sku__group-name">购买数量</div>
            <Stepper value={quantity} max={maxQty} onChange={onQuantity} disabled={sku?.stock === 0} />
          </div>
        </div>

        <div className="sku__footer">
          {actions.map((action) => (
            <button
              key={action}
              className={cx('btn btn--block', action === 'cart' ? 'btn--warm' : 'btn--primary')}
              disabled={submitting || (!!sku && sku.stock === 0)}
              onClick={() => (sku ? onConfirm(action, sku) : toast(status.text))}
            >
              {sku?.stock === 0 ? '已售罄' : action === 'cart' ? '加入购物车' : '立即购买'}
            </button>
          ))}
        </div>
      </div>
    </Popup>
  );
}
