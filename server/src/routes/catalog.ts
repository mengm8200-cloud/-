import { Router } from 'express';
import { z } from 'zod';
import { all, get, type DB, type Params } from '../db.js';
import { productSvg } from '../images.js';
import { hotKeywords } from '../seed-data.js';
import { notFound, parse, parseJson, productImage, idParam } from '../util.js';

interface ProductRow {
  id: number;
  category_id: number;
  title: string;
  subtitle: string;
  tags: string;
  sales: number;
  is_hot: number;
  is_new: number;
  price: number;
  original_price: number;
  stock: number;
}

export function toProductSummary(row: ProductRow) {
  return {
    id: row.id,
    categoryId: row.category_id,
    title: row.title,
    subtitle: row.subtitle,
    image: productImage(row.id),
    price: row.price,
    originalPrice: row.original_price,
    sales: row.sales,
    stock: row.stock,
    tags: parseJson<string[]>(row.tags, []),
    isHot: !!row.is_hot,
    isNew: !!row.is_new,
  };
}

export type ProductSummary = ReturnType<typeof toProductSummary>;

const SUMMARY_SELECT = `
  SELECT p.id, p.category_id, p.title, p.subtitle, p.tags, p.sales, p.is_hot, p.is_new, p.created_at,
         MIN(s.price) AS price, MIN(s.original_price) AS original_price, SUM(s.stock) AS stock
  FROM products p JOIN skus s ON s.product_id = p.id`;

export function queryProductSummaries(db: DB, where: string, params: Params, tail = ''): ProductSummary[] {
  return all<ProductRow>(db, `${SUMMARY_SELECT} WHERE p.on_sale = 1 AND (${where}) GROUP BY p.id ${tail}`, params).map(
    toProductSummary,
  );
}

const SORTS = {
  default: 'p.is_hot DESC, p.sales DESC, p.id ASC',
  sales: 'p.sales DESC, p.id ASC',
  price_asc: 'price ASC, p.id ASC',
  price_desc: 'price DESC, p.id ASC',
  new: 'p.created_at DESC, p.id ASC',
} as const;

const listQuery = z.object({
  categoryId: idParam.optional(),
  q: z.string().trim().max(50).optional(),
  sort: z.enum(Object.keys(SORTS) as [keyof typeof SORTS, ...(keyof typeof SORTS)[]]).default('default'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
});

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export function catalogRouter(db: DB) {
  const router = Router();

  router.get('/categories', (_req, res) => {
    res.json(all(db, 'SELECT id, name, icon FROM categories ORDER BY sort, id'));
  });

  router.get('/home', (_req, res) => {
    const banners = all<{
      id: number;
      title: string;
      subtitle: string;
      emoji: string;
      color_from: string;
      color_to: string;
      product_id: number | null;
    }>(db, 'SELECT * FROM banners ORDER BY sort, id').map((b) => ({
      id: b.id,
      title: b.title,
      subtitle: b.subtitle,
      emoji: b.emoji,
      colors: [b.color_from, b.color_to],
      productId: b.product_id,
    }));
    res.json({
      banners,
      categories: all(db, 'SELECT id, name, icon FROM categories ORDER BY sort, id'),
      hot: queryProductSummaries(db, 'p.is_hot = 1', {}, 'ORDER BY p.sales DESC LIMIT 10'),
      newArrivals: queryProductSummaries(db, 'p.is_new = 1', {}, 'ORDER BY p.created_at DESC LIMIT 6'),
    });
  });

  router.get('/search/hot', (_req, res) => {
    res.json(hotKeywords);
  });

  router.get('/products', (req, res) => {
    const { categoryId, q, sort, page, pageSize } = parse(listQuery, req.query);
    const conditions = ['1 = 1'];
    const params: Params = {};
    if (categoryId) {
      conditions.push('p.category_id = $categoryId');
      params.categoryId = categoryId;
    }
    if (q) {
      // 按空格拆分关键词，每个词都需命中标题、副标题或分类名
      q.split(/\s+/).forEach((word, i) => {
        conditions.push(
          `(p.title LIKE $q${i} ESCAPE '\\' OR p.subtitle LIKE $q${i} ESCAPE '\\'
            OR p.category_id IN (SELECT id FROM categories WHERE name LIKE $q${i} ESCAPE '\\'))`,
        );
        params[`q${i}`] = `%${escapeLike(word)}%`;
      });
    }
    const where = conditions.join(' AND ');
    const total =
      get<{ n: number }>(db, `SELECT COUNT(*) AS n FROM products p WHERE p.on_sale = 1 AND ${where}`, params)?.n ?? 0;
    const items = queryProductSummaries(db, where, { ...params, limit: pageSize, offset: (page - 1) * pageSize },
      `ORDER BY ${SORTS[sort]} LIMIT $limit OFFSET $offset`);
    res.json({ items, total, page, pageSize, hasMore: page * pageSize < total });
  });

  router.get('/products/:id', (req, res) => {
    const id = parse(idParam, req.params.id);
    const summary = queryProductSummaries(db, 'p.id = $id', { id })[0];
    if (!summary) throw notFound('商品不存在或已下架');

    const extra = get<{ specs: string; params: string; detail: string; category_id: number; category_name: string }>(
      db,
      `SELECT p.specs, p.params, p.detail, p.category_id, c.name AS category_name
       FROM products p JOIN categories c ON c.id = p.category_id WHERE p.id = $id`,
      { id },
    )!;
    const skus = all<{ id: number; spec_values: string; price: number; original_price: number; stock: number }>(
      db,
      'SELECT id, spec_values, price, original_price, stock FROM skus WHERE product_id = $id ORDER BY id',
      { id },
    ).map((s) => ({
      id: s.id,
      specValues: parseJson<Record<string, string>>(s.spec_values, {}),
      price: s.price,
      originalPrice: s.original_price,
      stock: s.stock,
    }));
    const isFavorite = req.userId
      ? !!get(db, 'SELECT 1 FROM favorites WHERE user_id = $userId AND product_id = $id', { userId: req.userId, id })
      : false;

    res.json({
      ...summary,
      images: [0, 1, 2].map((v) => productImage(id, v)),
      category: { id: extra.category_id, name: extra.category_name },
      specs: parseJson<{ name: string; values: string[] }[]>(extra.specs, []),
      params: parseJson<{ name: string; value: string }[]>(extra.params, []),
      detail: extra.detail,
      skus,
      isFavorite,
    });
  });

  router.get('/images/products/:file', (req, res) => {
    const match = /^(\d+)-(\d+)\.svg$/.exec(req.params.file);
    if (!match) throw notFound('图片不存在');
    const product = get<{ emoji: string; color_from: string; color_to: string }>(
      db,
      'SELECT emoji, color_from, color_to FROM products WHERE id = $id',
      { id: Number(match[1]) },
    );
    if (!product) throw notFound('图片不存在');
    res
      .type('image/svg+xml')
      .set('Cache-Control', 'public, max-age=86400')
      .send(productSvg(product.emoji, product.color_from, product.color_to, Number(match[2])));
  });

  return router;
}
