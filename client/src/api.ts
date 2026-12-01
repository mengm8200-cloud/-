import type {
  Address,
  AddressInput,
  AdminOrder,
  AdminStats,
  Cart,
  Category,
  CheckoutPreview,
  HomeData,
  LineItem,
  Order,
  OrderStats,
  OrderStatus,
  Page,
  PayMethod,
  PaymentMethodInfo,
  SmsStatus,
  ProductDetail,
  ProductSummary,
  User,
} from './types';
import { storage } from './utils';

const TOKEN_KEY = 'mall.token';

/**
 * 后端地址。网页版与后端同域部署，留空即可；
 * 手机 App 打包时通过 VITE_API_BASE 指定，如 https://shop.example.com
 */
export const API_BASE = ((import.meta.env.VITE_API_BASE as string | undefined) ?? '').replace(/\/+$/, '');

/** 服务器返回的相对地址（/api/...）转为可直接加载的地址 */
export const assetUrl = (url: string) => (url.startsWith('/api/') ? API_BASE + url : url);

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code = 'ERROR',
  ) {
    super(message);
  }
}

export const tokenStore = {
  get: () => storage.get(TOKEN_KEY),
  set: (token: string) => storage.set(TOKEN_KEY, token),
  clear: () => storage.remove(TOKEN_KEY),
};

/** 任意接口返回 401 时派发，AuthProvider 监听后清理登录态 */
export const UNAUTHORIZED_EVENT = 'mall:unauthorized';

async function send(method: string, path: string, body?: unknown): Promise<Response> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = tokenStore.get();
  if (token) headers.Authorization = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, '网络连接失败，请检查网络', 'NETWORK');
  }

  if (!res.ok) {
    const data = await res.json().catch(() => null);
    if (res.status === 401 && token) {
      tokenStore.clear();
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    }
    throw new ApiError(res.status, data?.error?.message ?? `请求失败（${res.status}）`, data?.error?.code);
  }
  return res;
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await send(method, path, body);
  if (res.status === 204) return undefined as T;
  return (await res.json().catch(() => null)) as T;
}

/** 需要登录才能查看的图片（如支付截图）：带 token 请求后返回 Blob */
export async function fetchBlob(path: string): Promise<Blob> {
  return (await send('GET', path)).blob();
}

const qs = (params: Record<string, string | number | undefined>) => {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') search.set(k, String(v));
  const s = search.toString();
  return s ? `?${s}` : '';
};

export type ProductSort = 'default' | 'sales' | 'price_asc' | 'price_desc' | 'new';

export const api = {
  // 账号
  login: (phone: string, password: string) =>
    request<{ token: string; user: User }>('POST', '/auth/login', { phone, password }),
  register: (phone: string, password: string, nickname?: string) =>
    request<{ token: string; user: User }>('POST', '/auth/register', { phone, password, nickname }),
  me: () => request<User>('GET', '/auth/me'),
  updateMe: (nickname: string) => request<User>('PATCH', '/auth/me', { nickname }),

  // 商品
  home: () => request<HomeData>('GET', '/home'),
  categories: () => request<Category[]>('GET', '/categories'),
  products: (params: { categoryId?: number; q?: string; sort?: ProductSort; page?: number; pageSize?: number }) =>
    request<Page<ProductSummary>>('GET', `/products${qs(params)}`),
  product: (id: number) => request<ProductDetail>('GET', `/products/${id}`),
  hotKeywords: () => request<string[]>('GET', '/search/hot'),

  // 购物车
  cart: () => request<Cart>('GET', '/cart'),
  cartCount: () => request<{ count: number }>('GET', '/cart/count'),
  addToCart: (skuId: number, quantity: number) => request<{ count: number }>('POST', '/cart', { skuId, quantity }),
  updateCartItem: (id: number, patch: { quantity?: number; selected?: boolean }) =>
    request<{ count: number }>('PATCH', `/cart/${id}`, patch),
  selectAllCart: (selected: boolean) => request<{ count: number }>('POST', '/cart/select-all', { selected }),
  removeCartItems: (ids: number[]) => request<{ count: number }>('DELETE', '/cart', { ids }),

  // 地址
  addresses: () => request<Address[]>('GET', '/addresses'),
  address: (id: number) => request<Address>('GET', `/addresses/${id}`),
  createAddress: (input: AddressInput) => request<Address>('POST', '/addresses', input),
  updateAddress: (id: number, input: AddressInput) => request<Address>('PUT', `/addresses/${id}`, input),
  deleteAddress: (id: number) => request<void>('DELETE', `/addresses/${id}`),

  // 收藏
  favorites: () => request<ProductSummary[]>('GET', '/favorites'),
  addFavorite: (productId: number) => request<{ isFavorite: boolean }>('POST', `/favorites/${productId}`),
  removeFavorite: (productId: number) => request<{ isFavorite: boolean }>('DELETE', `/favorites/${productId}`),

  // 订单
  previewOrder: (items: LineItem[], addressId?: number) =>
    request<CheckoutPreview>('POST', '/orders/preview', { items, addressId }),
  createOrder: (input: { items: LineItem[]; addressId: number; remark: string; fromCart: boolean }) =>
    request<Order>('POST', '/orders', input),
  orders: (params: { status?: OrderStatus; page?: number; pageSize?: number }) =>
    request<Page<Order>>('GET', `/orders${qs(params)}`),
  order: (id: number) => request<Order>('GET', `/orders/${id}`),
  orderStats: () => request<OrderStats>('GET', '/orders/stats'),
  cancelOrder: (id: number) => request<Order>('POST', `/orders/${id}/cancel`, {}),
  /** 提交支付凭证：image 为图片的 data URL */
  submitPaymentProof: (id: number, input: { method: PayMethod; image: string; message: string }) =>
    request<Order>('POST', `/orders/${id}/proof`, input),
  confirmOrder: (id: number) => request<Order>('POST', `/orders/${id}/confirm`),
  deleteOrder: (id: number) => request<void>('DELETE', `/orders/${id}`),

  // 支付
  paymentMethods: () => request<PaymentMethodInfo[]>('GET', '/payment/methods'),

  // 管理后台
  admin: {
    stats: () => request<AdminStats>('GET', '/admin/stats'),
    orders: (params: { status?: OrderStatus; page?: number; pageSize?: number }) =>
      request<Page<AdminOrder>>('GET', `/admin/orders${qs(params)}`),
    order: (id: number) => request<AdminOrder>('GET', `/admin/orders/${id}`),
    approve: (id: number) => request<AdminOrder>('POST', `/admin/orders/${id}/approve`),
    reject: (id: number, reason: string) => request<AdminOrder>('POST', `/admin/orders/${id}/reject`, { reason }),
    ship: (id: number) => request<AdminOrder>('POST', `/admin/orders/${id}/ship`),
    paymentSettings: () => request<PaymentMethodInfo[]>('GET', '/admin/payment-settings'),
    uploadQrCode: (method: PayMethod, image: string) =>
      request<PaymentMethodInfo[]>('PUT', `/admin/payment-settings/qrcodes/${method}`, { image }),
    deleteQrCode: (method: PayMethod) => request<PaymentMethodInfo[]>('DELETE', `/admin/payment-settings/qrcodes/${method}`),
    smsStatus: () => request<SmsStatus>('GET', '/admin/sms'),
    smsTest: () => request<SmsStatus>('POST', '/admin/sms/test'),
  },
};

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return '出错了，请稍后再试';
}
