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

/** 倒计时：不足 1 小时显示 mm:ss，否则 hh:mm:ss */
export function formatCountdown(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/** 时长：3 小时 5 分钟 / 12 分钟 */
export function formatDuration(ms: number) {
  const minutes = Math.max(1, Math.round(Math.abs(ms) / 60_000));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} 分钟`;
  return m ? `${h} 小时 ${m} 分钟` : `${h} 小时`;
}

export const maskPhone = (phone: string) => phone.replace(/^(\d{3})\d{4}(\d{4})$/, '$1****$2');

export const ORDER_STATUS_TEXT: Record<OrderStatus, string> = {
  pending_payment: '待付款',
  pending_review: '待确认',
  pending_shipment: '待发货',
  shipped: '待收货',
  completed: '已完成',
  cancelled: '已取消',
};

export const PAY_METHOD_TEXT: Record<PayMethod, string> = {
  wechat: '微信支付',
  alipay: '支付宝',
};

/** 支付 App 名称（用于“请使用 xx 扫码”） */
export const PAY_APP_NAME: Record<PayMethod, string> = {
  wechat: '微信',
  alipay: '支付宝',
};

const readAsDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.readAsDataURL(blob);
  });

/**
 * 把用户选择的图片转为 data URL 用于上传。
 * 体积不大的 PNG / JPG / WebP 原样上传（保证二维码、截图文字清晰）；
 * 过大或其他格式（如 HEIC、GIF）缩放后转为 JPEG。
 */
export async function prepareImage(file: File, { maxBytes = 1.5 * 1024 * 1024, maxSide = 1800 } = {}): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('请选择图片文件');
  if (['image/png', 'image/jpeg', 'image/webp'].includes(file.type) && file.size <= maxBytes) {
    return readAsDataUrl(file);
  }
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('无法读取该图片，请换一张试试');
  }
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.88);
}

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
