import type {
  Address,
  AddressInput,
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
  ProductDetail,
  ProductSummary,
  User,
} from './types';
import { storage } from './utils';

const TOKEN_KEY = 'mall.token';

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

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = tokenStore.get();
  if (token) headers.Authorization = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, '网络连接失败，请检查网络', 'NETWORK');
  }

  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && token) {
      tokenStore.clear();
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    }
    throw new ApiError(res.status, data?.error?.message ?? `请求失败（${res.status}）`, data?.error?.code);
  }
  return data as T;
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
  payOrder: (id: number, method: PayMethod) => request<Order>('POST', `/orders/${id}/pay`, { method }),
  cancelOrder: (id: number) => request<Order>('POST', `/orders/${id}/cancel`, {}),
  shipOrder: (id: number) => request<Order>('POST', `/orders/${id}/ship`),
  confirmOrder: (id: number) => request<Order>('POST', `/orders/${id}/confirm`),
  deleteOrder: (id: number) => request<void>('DELETE', `/orders/${id}`),
};

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return '出错了，请稍后再试';
}
