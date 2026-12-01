/** 与后端 API 对应的数据类型。金额单位均为“分”。 */

export interface User {
  id: number;
  phone: string;
  nickname: string;
  role: 'user' | 'admin';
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

export type OrderStatus =
  | 'pending_payment'
  | 'pending_review'
  | 'pending_shipment'
  | 'shipped'
  | 'completed'
  | 'cancelled';
export type PayMethod = 'wechat' | 'alipay';

export interface PaymentMethodInfo {
  method: PayMethod;
  name: string;
  /** 收款码图片地址；管理端未上传时为 null */
  qrcodeUrl: string | null;
}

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
  /** 是否已上传支付截图 */
  hasProof: boolean;
  proofMessage: string;
  proofSubmittedAt: string | null;
  /** 管理员确认截止时间（提交凭证后 24 小时） */
  reviewDeadline: string | null;
  /** 支付凭证被驳回的原因 */
  rejectReason: string | null;
  reviewedAt: string | null;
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

export interface AdminOrder extends Order {
  user: { id: number; phone: string; nickname: string };
}

export interface AdminStats {
  pendingReview: number;
  /** 超过 24 小时仍未确认的订单数 */
  overdueReview: number;
  pendingShipment: number;
  pendingPayment: number;
}

export interface SmsLogItem {
  id: number;
  kind: 'proof_submitted' | 'test';
  phone: string;
  orderId: number | null;
  status: 'sent' | 'failed' | 'skipped';
  error: string | null;
  createdAt: string;
}

export interface SmsStatus {
  /** aliyun | tencent | console；未开启为 null */
  provider: string | null;
  label: string;
  /** 缺少的配置项（环境变量名） */
  missing: string[];
  valid: boolean;
  recipients: string[];
  recipientsFromEnv: boolean;
  logs: SmsLogItem[];
}
