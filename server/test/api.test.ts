import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { get, openDb, run, type DB } from '../src/db.js';
import { DEMO_USER, seed } from '../src/seed.js';

let db: DB;
let app: ReturnType<typeof createApp>;

beforeEach(() => {
  db = openDb(':memory:');
  seed(db);
  app = createApp(db, { staticDir: '/nonexistent' });
});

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

  it('从购物车下单：扣减库存、清理购物车；支付后累计销量', async () => {
    const headers = await login();
    const sku = pickSku();
    const sales = get<{ sales: number }>(db, 'SELECT sales FROM products WHERE id = $id', { id: sku.product_id })!.sales;
    await request(app).post('/api/cart').set(headers).send({ skuId: sku.id, quantity: 2 }).expect(201);

    const order = await createOrder(headers, [{ skuId: sku.id, quantity: 2 }], true);
    expect(order.status).toBe('pending_payment');
    expect(order.items[0].quantity).toBe(2);
    expect(order.address.name).toBe('张三');
    expect(order.remark).toBe('请尽快发货');
    expect(stockOf(sku.id)).toBe(sku.stock - 2);
    expect((await request(app).get('/api/cart/count').set(headers)).body.count).toBe(0);

    const paid = (await request(app).post(`/api/orders/${order.id}/pay`).set(headers).send({ method: 'wechat' }).expect(200)).body;
    expect(paid.status).toBe('pending_shipment');
    expect(paid.paidAt).toBeTruthy();
    expect(get<{ sales: number }>(db, 'SELECT sales FROM products WHERE id = $id', { id: sku.product_id })!.sales).toBe(sales + 2);

    // 重复支付会被拒绝
    await request(app).post(`/api/orders/${order.id}/pay`).set(headers).send({ method: 'wechat' }).expect(409);
    // 已支付订单不可取消
    await request(app).post(`/api/orders/${order.id}/cancel`).set(headers).expect(409);

    const shipped = (await request(app).post(`/api/orders/${order.id}/ship`).set(headers).expect(200)).body;
    expect(shipped.status).toBe('shipped');
    const done = (await request(app).post(`/api/orders/${order.id}/confirm`).set(headers).expect(200)).body;
    expect(done.status).toBe('completed');

    const stats = (await request(app).get('/api/orders/stats').set(headers)).body;
    expect(stats.completed).toBe(1);

    await request(app).delete(`/api/orders/${order.id}`).set(headers).expect(204);
    await request(app).get(`/api/orders/${order.id}`).set(headers).expect(404);
  });

  it('取消订单会释放库存', async () => {
    const headers = await login();
    const sku = pickSku();
    const order = await createOrder(headers, [{ skuId: sku.id, quantity: 3 }]);
    expect(stockOf(sku.id)).toBe(sku.stock - 3);

    const cancelled = (await request(app).post(`/api/orders/${order.id}/cancel`).set(headers).expect(200)).body;
    expect(cancelled.status).toBe('cancelled');
    expect(stockOf(sku.id)).toBe(sku.stock);
    await request(app).post(`/api/orders/${order.id}/pay`).set(headers).send({ method: 'alipay' }).expect(409);
  });

  it('超时未支付的订单自动取消并释放库存', async () => {
    const headers = await login();
    const sku = pickSku();
    const order = await createOrder(headers, [{ skuId: sku.id, quantity: 1 }]);
    run(db, "UPDATE orders SET expires_at = '2000-01-01 00:00:00' WHERE id = $id", { id: order.id });

    const list = (await request(app).get('/api/orders?status=cancelled').set(headers).expect(200)).body;
    expect(list.items.map((o: { id: number }) => o.id)).toContain(order.id);
    expect(list.items[0].cancelReason).toContain('超时');
    expect(stockOf(sku.id)).toBe(sku.stock);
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
