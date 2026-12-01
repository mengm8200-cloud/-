import type { LineItem, OrderStatus, PayMethod } from './types';

/** 分 → 元，固定两位小数：12990 → "129.90" */
export const yuan = (fen: number) => (fen / 100).toFixed(2);

/** 分 → 元，去掉多余的 0：12990 → "129.9"，429900 → "4299" */
export const yuanShort = (fen: number) => (fen / 100).toFixed(2).replace(/\.?0+$/, '');

/** 销量展示：12850 → "1.2万+" */
export function formatSales(n: number) {
  if (n >= 10000) return `${Math.floor(n / 1000) / 10}万+`;
  return String(n);
}

const pad = (n: number) => String(n).padStart(2, '0');

export function formatTime(iso: string | null | undefined) {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function formatCountdown(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

export const maskPhone = (phone: string) => phone.replace(/^(\d{3})\d{4}(\d{4})$/, '$1****$2');

export const ORDER_STATUS_TEXT: Record<OrderStatus, string> = {
  pending_payment: '待付款',
  pending_shipment: '待发货',
  shipped: '待收货',
  completed: '已完成',
  cancelled: '已取消',
};

export const PAY_METHOD_TEXT: Record<PayMethod, string> = {
  wechat: '微信支付',
  alipay: '支付宝',
  card: '银行卡',
};

/** 结算商品编码到 URL：[{skuId:1,quantity:2}] ⇄ "1x2" */
export const encodeItems = (items: LineItem[]) => items.map((i) => `${i.skuId}x${i.quantity}`).join(',');
export function decodeItems(text: string | null): LineItem[] {
  if (!text) return [];
  return text
    .split(',')
    .map((part) => part.split('x').map(Number))
    .filter(([skuId, quantity]) => Number.isInteger(skuId) && skuId > 0 && Number.isInteger(quantity) && quantity > 0)
    .map(([skuId, quantity]) => ({ skuId, quantity }));
}

/** localStorage 在隐私模式等场景可能不可用，统一兜底 */
export const storage = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* ignore */
    }
  },
  remove(key: string) {
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  },
  getJson<T>(key: string, fallback: T): T {
    const raw = storage.get(key);
    if (!raw) return fallback;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  },
  setJson(key: string, value: unknown) {
    storage.set(key, JSON.stringify(value));
  },
};

export const cx = (...classes: (string | false | null | undefined)[]) => classes.filter(Boolean).join(' ');
