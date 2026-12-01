/** 与后端 API 对应的数据类型。金额单位均为“分”。 */

export interface User {
  id: number;
  phone: string;
  nickname: string;
  createdAt: string;
}

export interface Category {
  id: number;
  name: string;
  icon: string;
}

export interface ProductSummary {
  id: number;
  categoryId: number;
  title: string;
  subtitle: string;
  image: string;
  price: number;
  originalPrice: number;
  sales: number;
  stock: number;
  tags: string[];
  isHot: boolean;
  isNew: boolean;
}

export interface Sku {
  id: number;
  specValues: Record<string, string>;
  price: number;
  originalPrice: number;
  stock: number;
}

export interface SpecGroup {
  name: string;
  values: string[];
}

export interface ProductDetail extends ProductSummary {
  images: string[];
  category: { id: number; name: string };
  specs: SpecGroup[];
  params: { name: string; value: string }[];
  detail: string;
  skus: Sku[];
  isFavorite: boolean;
}

export interface Banner {
  id: number;
  title: string;
  subtitle: string;
  emoji: string;
  colors: [string, string];
  productId: number | null;
}

export interface HomeData {
  banners: Banner[];
  categories: Category[];
  hot: ProductSummary[];
  newArrivals: ProductSummary[];
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

export interface CartItem {
  id: number;
  skuId: number;
  productId: number;
  title: string;
  image: string;
  specText: string;
  price: number;
  quantity: number;
  stock: number;
  selected: boolean;
  available: boolean;
}

export interface Cart {
  items: CartItem[];
  summary: { selectedCount: number; selectedQuantity: number; goodsAmount: number };
}

export interface Address {
  id: number;
  name: string;
  phone: string;
  region: string;
  detail: string;
  isDefault: boolean;
}

export type AddressInput = Omit<Address, 'id'>;

export interface LineItem {
  skuId: number;
  quantity: number;
}

export interface CheckoutLine extends LineItem {
  productId: number;
  title: string;
  specText: string;
  image: string;
  price: number;
  stock: number;
}

export interface CheckoutPreview {
  items: CheckoutLine[];
  goodsAmount: number;
  shippingFee: number;
  totalAmount: number;
  freeShippingThreshold: number;
  address: Address | null;
}

export type OrderStatus = 'pending_payment' | 'pending_shipment' | 'shipped' | 'completed' | 'cancelled';
export type PayMethod = 'wechat' | 'alipay' | 'card';

export interface OrderItem {
  id: number;
  productId: number;
  skuId: number;
  title: string;
  specText: string;
  image: string;
  price: number;
  quantity: number;
}

export interface Order {
  id: number;
  orderNo: string;
  status: OrderStatus;
  goodsAmount: number;
  shippingFee: number;
  totalAmount: number;
  totalQuantity: number;
  address: { name: string; phone: string; region: string; detail: string } | null;
  remark: string;
  payMethod: PayMethod | null;
  cancelReason: string | null;
  createdAt: string;
  expiresAt: string;
  paidAt: string | null;
  shippedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  items: OrderItem[];
}

export type OrderStats = Record<OrderStatus, number>;
