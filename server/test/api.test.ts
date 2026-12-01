import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { get, openDb, run, type DB } from '../src/db.js';
import { DEMO_ADMIN, DEMO_USER, seed } from '../src/seed.js';
import type { SmsParams } from '../src/sms.js';

let db: DB;
let app: ReturnType<typeof createApp>;

let uploadDir: string;
/** 测试用短信服务：记录发送内容，可模拟发送失败 */
let smsSent: { phone: string; params: SmsParams }[];
let smsFail: string | null;

beforeEach(() => {
  db = openDb(':memory:');
  seed(db);
  uploadDir = mkdtempSync(join(tmpdir(), 'mall-test-'));
  smsSent = [];
  smsFail = null;
  const sms = {
    name: 'test',
    async send(phone: string, params: SmsParams) {
      if (smsFail) throw new Error(smsFail);
      smsSent.push({ phone, params });
    },
  };
  app = createApp(db, { staticDir: '/nonexistent', uploadDir, sms });
});

afterEach(() => {
  rmSync(uploadDir, { recursive: true, force: true });
});

/** 1×1 像素的 PNG */
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const adminLogin = () => login(DEMO_ADMIN.phone, DEMO_ADMIN.password);

/** 管理员上传微信收款码 */
async function setupQrCode() {
  await request(app).put('/api/admin/payment-settings/qrcodes/wechat').set(await adminLogin()).send({ image: PNG }).expect(200);
}

async function login(phone = DEMO_USER.phone, password = DEMO_USER.password) {
  const res = await request(app).post('/api/auth/login').send({ phone, password }).expect(200);
  return { Authorization: `Bearer ${res.body.token}` };
}

async function registerUser(phone: string) {
  const res = await request(app).post('/api/auth/register').send({ phone, password: 'secret1' }).expect(201);
  return { Authorization: `Bearer ${res.body.token}` };
}

/** 取一个库存充足（但低于单品限购 99 件）的 SKU */
function pickSku(minStock = 5) {
  return get<{ id: number; product_id: number; price: number; stock: number }>(
    db,
    'SELECT id, product_id, price, stock FROM skus WHERE stock BETWEEN $minStock AND 90 ORDER BY price DESC LIMIT 1',
    { minStock },
  )!;
}

const stockOf = (skuId: number) => get<{ stock: number }>(db, 'SELECT stock FROM skus WHERE id = $skuId', { skuId })!.stock;

describe('商品目录', () => {
  it('首页返回轮播、分类与热销商品', async () => {
    const res = await request(app).get('/api/home').expect(200);
    expect(res.body.banners).toHaveLength(3);
    expect(res.body.categories).toHaveLength(10);
    expect(res.body.hot.length).toBeGreaterThan(0);
    expect(res.body.hot.every((p: { isHot: boolean }) => p.isHot)).toBe(true);
  });

  it('商品列表支持分页、分类、搜索与排序', async () => {
    const page1 = await request(app).get('/api/products?pageSize=5').expect(200);
    expect(page1.body.items).toHaveLength(5);
    expect(page1.body.total).toBe(40);
    expect(page1.body.hasMore).toBe(true);

    const cat = await request(app).get('/api/products?categoryId=1&pageSize=50').expect(200);
    expect(cat.body.items.every((p: { categoryId: number }) => p.categoryId === 1)).toBe(true);

    const search = await request(app).get('/api/products').query({ q: '耳机' }).expect(200);
    expect(search.body.items.map((p: { title: string }) => p.title)).toEqual(['声浪 Air3 真无线降噪耳机']);

    // 按分类名也能搜到
    const byCategory = await request(app).get('/api/products').query({ q: '食品生鲜', pageSize: 50 }).expect(200);
    expect(byCategory.body.total).toBe(4);

    // LIKE 通配符需被转义
    const wildcard = await request(app).get('/api/products').query({ q: '%' }).expect(200);
    expect(wildcard.body.total).toBe(0);

    const sorted = await request(app).get('/api/products?sort=price_asc&pageSize=50').expect(200);
    const prices = sorted.body.items.map((p: { price: number }) => p.price);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));

    await request(app).get('/api/products?sort=bogus').expect(400);
  });

  it('商品详情包含 SKU 与规格', async () => {
    const res = await request(app).get('/api/products/1').expect(200);
    expect(res.body.skus.length).toBe(9); // 3 颜色 × 3 存储
    expect(res.body.specs.map((s: { name: string }) => s.name)).toEqual(['颜色', '存储']);
    expect(res.body.price).toBe(Math.min(...res.body.skus.map((s: { price: number }) => s.price)));
    expect(res.body.isFavorite).toBe(false);
    await request(app).get('/api/products/9999').expect(404);
    await request(app).get('/api/products/abc').expect(400);
  });

  it('生成商品 SVG 图', async () => {
    const res = await request(app).get('/api/images/products/1-0.svg').expect(200);
    expect(res.headers['content-type']).toContain('image/svg+xml');
    await request(app).get('/api/images/products/9999-0.svg').expect(404);
  });

  it('允许手机 App 跨域调用 API，其他来源不放行', async () => {
    const pre = await request(app)
      .options('/api/cart')
      .set('Origin', 'https://localhost')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'authorization,content-type')
      .expect(204);
    expect(pre.headers['access-control-allow-origin']).toBe('https://localhost');
    expect(pre.headers['access-control-allow-headers']).toContain('Authorization');

    const ios = await request(app).get('/api/categories').set('Origin', 'capacitor://localhost').expect(200);
    expect(ios.headers['access-control-allow-origin']).toBe('capacitor://localhost');

    const evil = await request(app).get('/api/categories').set('Origin', 'https://evil.example').expect(200);
    expect(evil.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('未知接口返回 404 JSON', async () => {
    const res = await request(app).get('/api/nope').expect(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});

describe('账号', () => {
  it('注册、重复注册、登录与获取用户信息', async () => {
    const reg = await request(app)
      .post('/api/auth/register')
      .send({ phone: '13900000000', password: 'abc123', nickname: '小明' })
      .expect(201);
    expect(reg.body.user.nickname).toBe('小明');
    expect(reg.body.user).not.toHaveProperty('password_hash');

    await request(app).post('/api/auth/register').send({ phone: '13900000000', password: 'abc123' }).expect(409);
    await request(app).post('/api/auth/register').send({ phone: '123', password: 'abc123' }).expect(400);
    await request(app).post('/api/auth/login').send({ phone: '13900000000', password: 'wrong!' }).expect(401);

    const headers = await login('13900000000', 'abc123');
    const me = await request(app).get('/api/auth/me').set(headers).expect(200);
    expect(me.body.phone).toBe('13900000000');

    const renamed = await request(app).patch('/api/auth/me').set(headers).send({ nickname: '大明' }).expect(200);
    expect(renamed.body.nickname).toBe('大明');
  });

  it('未登录或 token 无效时拒绝访问', async () => {
    await request(app).get('/api/auth/me').expect(401);
    await request(app).get('/api/cart').set({ Authorization: 'Bearer not.a.token' }).expect(401);
    const headers = await login();
    const tampered = headers.Authorization.slice(0, -2) + 'xx';
    await request(app).get('/api/cart').set({ Authorization: tampered }).expect(401);
  });
});

describe('购物车', () => {
  it('加购会合并数量，并校验库存', async () => {
    const headers = await login();
    const sku = pickSku();

    await request(app).post('/api/cart').set(headers).send({ skuId: sku.id, quantity: 2 }).expect(201);
    const res = await request(app).post('/api/cart').set(headers).send({ skuId: sku.id, quantity: 1 }).expect(201);
    expect(res.body.count).toBe(3);

    const cart = await request(app).get('/api/cart').set(headers).expect(200);
    expect(cart.body.items).toHaveLength(1);
    expect(cart.body.items[0].quantity).toBe(3);
    expect(cart.body.summary.goodsAmount).toBe(sku.price * 3);

    const over = await request(app).post('/api/cart').set(headers).send({ skuId: sku.id, quantity: 99 }).expect(409);
    expect(over.body.error.message).toMatch(/最多|库存/);

    const soldOut = get<{ id: number }>(db, 'SELECT id FROM skus WHERE stock = 0 LIMIT 1')!;
    await request(app).post('/api/cart').set(headers).send({ skuId: soldOut.id }).expect(409);
  });

  it('修改数量、勾选、全选与删除', async () => {
    const headers = await login();
    const sku = pickSku();
    await request(app).post('/api/cart').set(headers).send({ skuId: sku.id }).expect(201);
    const itemId = (await request(app).get('/api/cart').set(headers)).body.items[0].id;

    await request(app).patch(`/api/cart/${itemId}`).set(headers).send({ quantity: 4 }).expect(200);
    await request(app).patch(`/api/cart/${itemId}`).set(headers).send({ quantity: sku.stock + 1 }).expect(409);
    await request(app).patch(`/api/cart/${itemId}`).set(headers).send({ selected: false }).expect(200);
    let cart = (await request(app).get('/api/cart').set(headers)).body;
    expect(cart.items[0].quantity).toBe(4);
    expect(cart.summary.selectedCount).toBe(0);

    await request(app).post('/api/cart/select-all').set(headers).send({ selected: true }).expect(200);
    cart = (await request(app).get('/api/cart').set(headers)).body;
    expect(cart.summary.selectedQuantity).toBe(4);

    // 其他用户无法操作
    const other = await registerUser('13700000000');
    await request(app).patch(`/api/cart/${itemId}`).set(other).send({ quantity: 1 }).expect(404);

    const del = await request(app).delete('/api/cart').set(headers).send({ ids: [itemId] }).expect(200);
    expect(del.body.count).toBe(0);
  });
});

describe('收货地址', () => {
  it('首个地址自动默认，切换与删除默认地址', async () => {
    const headers = await registerUser('13600000000');
    const body = { name: '李四', phone: '13600000000', region: '上海市 浦东新区', detail: '世纪大道 1 号' };

    const a = (await request(app).post('/api/addresses').set(headers).send(body).expect(201)).body;
    expect(a.isDefault).toBe(true);
    const b = (await request(app).post('/api/addresses').set(headers).send({ ...body, isDefault: true }).expect(201)).body;
    expect(b.isDefault).toBe(true);

    let list = (await request(app).get('/api/addresses').set(headers)).body;
    expect(list.filter((x: { isDefault: boolean }) => x.isDefault)).toHaveLength(1);
    expect(list[0].id).toBe(b.id);

    await request(app).delete(`/api/addresses/${b.id}`).set(headers).expect(204);
    list = (await request(app).get('/api/addresses').set(headers)).body;
    expect(list).toHaveLength(1);
    expect(list[0].isDefault).toBe(true);

    await request(app).post('/api/addresses').set(headers).send({ ...body, phone: '110' }).expect(400);
  });
});

describe('订单', () => {
  async function createOrder(headers: Record<string, string>, items: { skuId: number; quantity: number }[], fromCart = false) {
    const preview = (await request(app).post('/api/orders/preview').set(headers).send({ items }).expect(200)).body;
    const res = await request(app)
      .post('/api/orders')
      .set(headers)
      .send({ items, addressId: preview.address.id, fromCart, remark: '请尽快发货' })
      .expect(201);
    return res.body;
  }

  const submitProof = (headers: Record<string, string>, orderId: number, body: object = {}) =>
    request(app)
      .post(`/api/orders/${orderId}/proof`)
      .set(headers)
      .send({ method: 'wechat', image: PNG, message: '已付款，付款人张三', ...body });

  it('预览订单：满 99 包邮，否则收运费', async () => {
    const headers = await login();
    const cheap = get<{ id: number; price: number }>(db, 'SELECT id, price FROM skus WHERE price < 5000 AND stock > 0 LIMIT 1')!;
    const preview = (await request(app).post('/api/orders/preview').set(headers).send({ items: [{ skuId: cheap.id, quantity: 1 }] }).expect(200)).body;
    expect(preview.shippingFee).toBe(1000);
    expect(preview.totalAmount).toBe(cheap.price + 1000);
    expect(preview.address.isDefault).toBe(true);

    const big = (await request(app).post('/api/orders/preview').set(headers).send({ items: [{ skuId: cheap.id, quantity: 20 }] }).expect(200)).body;
    expect(big.shippingFee).toBe(0);
  });

  it('完整流程：下单 → 提交支付截图 → 管理员确认 → 发货 → 确认收货', async () => {
    await setupQrCode();
    const headers = await login();
    const admin = await adminLogin();
    const sku = pickSku();
    const sales = get<{ sales: number }>(db, 'SELECT sales FROM products WHERE id = $id', { id: sku.product_id })!.sales;
    await request(app).post('/api/cart').set(headers).send({ skuId: sku.id, quantity: 2 }).expect(201);

    const order = await createOrder(headers, [{ skuId: sku.id, quantity: 2 }], true);
    expect(order.status).toBe('pending_payment');
    expect(order.address.name).toBe('张三');
    expect(stockOf(sku.id)).toBe(sku.stock - 2);
    expect((await request(app).get('/api/cart/count').set(headers)).body.count).toBe(0);

    // 买家提交支付凭证
    const submitted = (await submitProof(headers, order.id).expect(200)).body;
    expect(submitted.status).toBe('pending_review');
    expect(submitted.hasProof).toBe(true);
    expect(submitted.proofMessage).toBe('已付款，付款人张三');
    expect(submitted.payMethod).toBe('wechat');
    const deadline = new Date(submitted.reviewDeadline).getTime() - new Date(submitted.proofSubmittedAt).getTime();
    expect(deadline).toBe(24 * 3600_000);
    expect(submitted.paidAt).toBeNull();

    // 待确认期间：不能重复提交、不能自行取消、未确认前不计销量
    await submitProof(headers, order.id).expect(409);
    await request(app).post(`/api/orders/${order.id}/cancel`).set(headers).expect(409);
    expect(get<{ sales: number }>(db, 'SELECT sales FROM products WHERE id = $id', { id: sku.product_id })!.sales).toBe(sales);

    // 管理员看到待确认订单（含买家信息）
    const stats = (await request(app).get('/api/admin/stats').set(admin).expect(200)).body;
    expect(stats.pendingReview).toBe(1);
    expect(stats.overdueReview).toBe(0);
    const reviewList = (await request(app).get('/api/admin/orders?status=pending_review').set(admin).expect(200)).body;
    expect(reviewList.items[0].id).toBe(order.id);
    expect(reviewList.items[0].user.phone).toBe(DEMO_USER.phone);

    // 管理员确认收款 → 购买成功
    const approved = (await request(app).post(`/api/admin/orders/${order.id}/approve`).set(admin).expect(200)).body;
    expect(approved.status).toBe('pending_shipment');
    expect(approved.paidAt).toBeTruthy();
    expect(get<{ sales: number }>(db, 'SELECT sales FROM products WHERE id = $id', { id: sku.product_id })!.sales).toBe(sales + 2);
    await request(app).post(`/api/admin/orders/${order.id}/approve`).set(admin).expect(409);

    // 发货只能由管理员操作
    await request(app).post(`/api/orders/${order.id}/ship`).set(headers).expect(404);
    const shipped = (await request(app).post(`/api/admin/orders/${order.id}/ship`).set(admin).expect(200)).body;
    expect(shipped.status).toBe('shipped');

    const done = (await request(app).post(`/api/orders/${order.id}/confirm`).set(headers).expect(200)).body;
    expect(done.status).toBe('completed');

    await request(app).delete(`/api/orders/${order.id}`).set(headers).expect(204);
    await request(app).get(`/api/orders/${order.id}`).set(headers).expect(404);
    expect(readdirSync(uploadDir).length).toBe(1); // 订单删除后截图一并删除，只剩收款码
  });

  it('管理员驳回凭证：订单回到待付款，买家可重新提交', async () => {
    await setupQrCode();
    const headers = await login();
    const admin = await adminLogin();
    const order = await createOrder(headers, [{ skuId: pickSku().id, quantity: 1 }]);
    await submitProof(headers, order.id).expect(200);

    await request(app).post(`/api/admin/orders/${order.id}/reject`).set(admin).send({ reason: '' }).expect(400);
    const rejected = (await request(app).post(`/api/admin/orders/${order.id}/reject`).set(admin).send({ reason: '金额不符' }).expect(200)).body;
    expect(rejected.status).toBe('pending_payment');
    expect(rejected.rejectReason).toBe('金额不符');
    // 给买家 24 小时重新提交
    expect(new Date(rejected.expiresAt).getTime() - Date.now()).toBeGreaterThan(23 * 3600_000);

    const resubmitted = (await submitProof(headers, order.id, { message: '已补款' }).expect(200)).body;
    expect(resubmitted.status).toBe('pending_review');
    expect(resubmitted.rejectReason).toBeNull();
    expect(readdirSync(uploadDir).length).toBe(2); // 收款码 + 最新一张截图，旧截图已删除
  });

  it('校验支付凭证：未开通的支付方式、非图片内容、截图和留言必填', async () => {
    const headers = await login();
    const order = await createOrder(headers, [{ skuId: pickSku().id, quantity: 1 }]);
    const noQr = await submitProof(headers, order.id).expect(400);
    expect(noQr.body.error.message).toContain('暂未开通');

    await setupQrCode();
    await submitProof(headers, order.id, { method: 'alipay' }).expect(400);
    const svg = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>').toString('base64')}`;
    const bad = await submitProof(headers, order.id, { image: svg }).expect(400);
    expect(bad.body.error.message).toContain('PNG');
    await submitProof(headers, order.id, { image: 'not-a-data-url' }).expect(400);
    await submitProof(headers, order.id, { image: undefined }).expect(400);
    // 留言必填
    const noMessage = await submitProof(headers, order.id, { message: undefined }).expect(400);
    expect(noMessage.body.error.message).toContain('请填写留言');
    await submitProof(headers, order.id, { message: '   ' }).expect(400);
    await submitProof(headers, order.id, { message: 'x'.repeat(201) }).expect(400);
    expect(get<{ status: string }>(db, 'SELECT status FROM orders WHERE id = $id', { id: order.id })!.status).toBe('pending_payment');
  });

  it('支付截图仅本人和管理员可见', async () => {
    await setupQrCode();
    const headers = await login();
    const order = await createOrder(headers, [{ skuId: pickSku().id, quantity: 1 }]);
    await submitProof(headers, order.id).expect(200);

    const own = await request(app).get(`/api/orders/${order.id}/proof`).set(headers).expect(200);
    expect(own.headers['content-type']).toBe('image/png');
    expect(own.headers['cache-control']).toContain('no-store');
    await request(app).get(`/api/admin/orders/${order.id}/proof`).set(await adminLogin()).expect(200);

    const other = await registerUser('13400000000');
    await request(app).get(`/api/orders/${order.id}/proof`).set(other).expect(404);
    await request(app).get(`/api/admin/orders/${order.id}/proof`).set(other).expect(403);
    await request(app).get(`/api/orders/${order.id}/proof`).expect(401);
  });

  it('管理接口需要管理员权限', async () => {
    const user = await login();
    await request(app).get('/api/admin/stats').expect(401);
    await request(app).get('/api/admin/stats').set(user).expect(403);
    await request(app).put('/api/admin/payment-settings/qrcodes/wechat').set(user).send({ image: PNG }).expect(403);
    expect((await request(app).get('/api/auth/me').set(await adminLogin())).body.role).toBe('admin');
    expect((await request(app).get('/api/auth/me').set(user)).body.role).toBe('user');
  });

  it('收款码：上传、对外展示、更换与删除', async () => {
    const admin = await adminLogin();
    expect((await request(app).get('/api/payment/methods').expect(200)).body).toEqual([]);
    await request(app).get('/api/payment/qrcodes/wechat').expect(404);

    await setupQrCode();
    const methods = (await request(app).get('/api/payment/methods').expect(200)).body;
    expect(methods).toHaveLength(1);
    expect(methods[0]).toMatchObject({ method: 'wechat', name: '微信支付' });
    const img = await request(app).get('/api/payment/qrcodes/wechat').expect(200);
    expect(img.headers['content-type']).toBe('image/png');

    await request(app).put('/api/admin/payment-settings/qrcodes/wechat').set(admin).send({ image: PNG }).expect(200);
    expect(readdirSync(uploadDir)).toHaveLength(1); // 更换后旧图删除

    await request(app).delete('/api/admin/payment-settings/qrcodes/wechat').set(admin).expect(200);
    expect((await request(app).get('/api/payment/methods')).body).toEqual([]);
    expect(readdirSync(uploadDir)).toHaveLength(0);
  });

  it('取消订单会释放库存', async () => {
    const headers = await login();
    const sku = pickSku();
    const order = await createOrder(headers, [{ skuId: sku.id, quantity: 3 }]);
    expect(stockOf(sku.id)).toBe(sku.stock - 3);

    const cancelled = (await request(app).post(`/api/orders/${order.id}/cancel`).set(headers).expect(200)).body;
    expect(cancelled.status).toBe('cancelled');
    expect(stockOf(sku.id)).toBe(sku.stock);
    await setupQrCode();
    await submitProof(headers, order.id).expect(409);
  });

  it('超时未付款自动取消；已提交凭证的订单不会被自动取消', async () => {
    await setupQrCode();
    const headers = await login();
    const sku = pickSku();
    const unpaid = await createOrder(headers, [{ skuId: sku.id, quantity: 1 }]);
    const reviewing = await createOrder(headers, [{ skuId: sku.id, quantity: 1 }]);
    await submitProof(headers, reviewing.id).expect(200);
    run(db, "UPDATE orders SET expires_at = '2000-01-01 00:00:00'");

    const list = (await request(app).get('/api/orders?status=cancelled').set(headers).expect(200)).body;
    expect(list.items.map((o: { id: number }) => o.id)).toEqual([unpaid.id]);
    expect(list.items[0].cancelReason).toContain('超时');
    expect((await request(app).get(`/api/orders/${reviewing.id}`).set(headers)).body.status).toBe('pending_review');
    expect(stockOf(sku.id)).toBe(sku.stock - 1);

    // 超过 24 小时仍未确认的，在管理端标记为超时，但不会自动取消
    run(db, "UPDATE orders SET proof_submitted_at = '2000-01-01 00:00:00' WHERE id = $id", { id: reviewing.id });
    const stats = (await request(app).get('/api/admin/stats').set(await adminLogin())).body;
    expect(stats.overdueReview).toBe(1);
  });

  it('库存不足时整单回滚', async () => {
    const headers = await login();
    const ok = pickSku();
    const scarce = get<{ id: number; stock: number }>(db, 'SELECT id, stock FROM skus WHERE stock > 0 AND id != $id ORDER BY stock LIMIT 1', { id: ok.id })!;
    const address = (await request(app).get('/api/addresses').set(headers)).body[0];

    const res = await request(app)
      .post('/api/orders')
      .set(headers)
      .send({ addressId: address.id, items: [{ skuId: ok.id, quantity: 1 }, { skuId: scarce.id, quantity: scarce.stock + 1 }] })
      .expect(409);
    expect(res.body.error.message).toContain('库存不足');
    expect(stockOf(ok.id)).toBe(ok.stock);
    expect(get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM orders')!.n).toBe(0);
  });

  it('不能访问他人的订单与地址', async () => {
    const headers = await login();
    const order = await createOrder(headers, [{ skuId: pickSku().id, quantity: 1 }]);
    const other = await registerUser('13500000000');
    await request(app).get(`/api/orders/${order.id}`).set(other).expect(404);
    await request(app).post(`/api/orders/${order.id}/cancel`).set(other).expect(404);

    const myAddress = (await request(app).get('/api/addresses').set(headers)).body[0];
    await request(app)
      .post('/api/orders')
      .set(other)
      .send({ addressId: myAddress.id, items: [{ skuId: pickSku().id, quantity: 1 }] })
      .expect(400);
  });
});

describe('短信通知', () => {
  async function submittedOrder(headers: Record<string, string>) {
    const address = (await request(app).get('/api/addresses').set(headers)).body[0];
    const order = (
      await request(app)
        .post('/api/orders')
        .set(headers)
        .send({ addressId: address.id, items: [{ skuId: pickSku().id, quantity: 1 }] })
        .expect(201)
    ).body;
    await request(app).post(`/api/orders/${order.id}/proof`).set(headers).send({ method: 'wechat', image: PNG, message: '已付款' }).expect(200);
    return order;
  }

  const logs = () => db.prepare('SELECT * FROM sms_logs ORDER BY id').all() as { status: string; error: string | null; kind: string }[];

  it('买家提交凭证后短信通知管理员（订单尾号 + 金额）', async () => {
    await setupQrCode();
    const order = await submittedOrder(await login());
    await vi.waitFor(() => expect(smsSent).toHaveLength(1));
    expect(smsSent[0]).toEqual({
      phone: DEMO_ADMIN.phone,
      params: { order: order.orderNo.slice(-6), amount: (order.totalAmount / 100).toFixed(2) },
    });
    expect(logs()[0]).toMatchObject({ kind: 'proof_submitted', status: 'sent' });
  });

  it('短信发送失败不影响买家提交，并记录失败原因', async () => {
    await setupQrCode();
    smsFail = '签名未审核通过';
    const order = await submittedOrder(await login());
    expect((await request(app).get(`/api/orders/${order.id}`).set(await login())).body.status).toBe('pending_review');
    await vi.waitFor(() => expect(logs()).toHaveLength(1));
    expect(logs()[0]).toMatchObject({ status: 'failed', error: '签名未审核通过' });
  });

  it('同一买家频繁提交时暂停短信提醒（防刷）', async () => {
    await setupQrCode();
    const headers = await login();
    for (let i = 0; i < 6; i++) await submittedOrder(headers);
    await vi.waitFor(() => expect(logs()).toHaveLength(6));
    expect(smsSent).toHaveLength(5);
    expect(logs()[5]).toMatchObject({ status: 'skipped' });
  });

  it('可通过 SMS_NOTIFY_PHONES 指定接收号码', async () => {
    process.env.SMS_NOTIFY_PHONES = '13711112222, 13733334444';
    try {
      await setupQrCode();
      await submittedOrder(await login());
      await vi.waitFor(() => expect(smsSent).toHaveLength(2));
      expect(smsSent.map((s) => s.phone)).toEqual(['13711112222', '13733334444']);
    } finally {
      delete process.env.SMS_NOTIFY_PHONES;
    }
  });

  it('管理后台查看短信状态并发送测试短信', async () => {
    const admin = await adminLogin();
    await request(app).get('/api/admin/sms').set(await login()).expect(403);
    const status = (await request(app).get('/api/admin/sms').set(admin).expect(200)).body;
    expect(status.recipients).toEqual([DEMO_ADMIN.phone]);
    expect(status.logs).toEqual([]);
    expect(JSON.stringify(status)).not.toMatch(/SECRET|secret/);

    const after = (await request(app).post('/api/admin/sms/test').set(admin).expect(200)).body;
    expect(smsSent).toEqual([{ phone: DEMO_ADMIN.phone, params: { order: '000000', amount: '0.01' } }]);
    expect(after.logs[0]).toMatchObject({ kind: 'test', status: 'sent' });
  });
});

describe('收藏', () => {
  it('收藏、列表与取消收藏', async () => {
    const headers = await login();
    await request(app).post('/api/favorites/3').set(headers).expect(201);
    await request(app).post('/api/favorites/3').set(headers).expect(201); // 幂等
    await request(app).post('/api/favorites/5').set(headers).expect(201);

    const list = (await request(app).get('/api/favorites').set(headers).expect(200)).body;
    expect(list.map((p: { id: number }) => p.id).sort()).toEqual([3, 5]);
    expect((await request(app).get('/api/products/3').set(headers)).body.isFavorite).toBe(true);

    await request(app).delete('/api/favorites/3').set(headers).expect(200);
    expect((await request(app).get('/api/favorites').set(headers)).body).toHaveLength(1);
    await request(app).post('/api/favorites/9999').set(headers).expect(404);
  });
});
