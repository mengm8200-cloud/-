import { rmSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { hashPassword } from './auth.js';
import { config } from './config.js';
import { get, openDb, run, tx, type DB } from './db.js';
import { banners, categories } from './seed-data.js';

export const DEMO_USER = { phone: '13800138000', password: '123456', nickname: '拾光会员' };
/** 演示管理员：仅在非生产环境自动创建。生产环境请用 npm run create-admin 创建 */
export const DEMO_ADMIN = { phone: '13900139000', password: 'admin123', nickname: '管理员' };

const yuanToFen = (yuan: number) => Math.round(yuan * 100);

function cartesian(lists: string[][]): string[][] {
  return lists.reduce<string[][]>((acc, list) => acc.flatMap((prev) => list.map((v) => [...prev, v])), [[]]);
}

export function isSeeded(db: DB): boolean {
  return (get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM products')?.n ?? 0) > 0;
}

export function seed(db: DB) {
  tx(db, () => {
    let skuCounter = 0;
    const productIdByTitle = new Map<string, number>();

    categories.forEach((cat, ci) => {
      const catId = Number(
        run(db, 'INSERT INTO categories (name, icon, sort) VALUES ($name, $icon, $sort)', {
          name: cat.name,
          icon: cat.icon,
          sort: ci,
        }).lastInsertRowid,
      );

      cat.products.forEach((p, pi) => {
        const params = [...(p.params ?? []), ['发货地', '浙江杭州'], ['售后', '7 天无理由退货']];
        const detail = [
          `${p.title}，${p.subtitle}。`,
          '精选材质，严格品控，每一件商品出厂前均经过多道质检工序。',
          '支持 7 天无理由退货，收到商品如有任何问题，请联系在线客服处理。',
        ].join('\n');
        // 让创建时间有先后，方便按“新品”排序
        const createdAt = new Date(Date.UTC(2026, 10, 1) - (ci * 4 + pi) * 86400_000)
          .toISOString()
          .slice(0, 19)
          .replace('T', ' ');

        const productId = Number(
          run(
            db,
            `INSERT INTO products (category_id, title, subtitle, emoji, color_from, color_to, specs, params, detail,
               tags, sales, is_hot, is_new, created_at)
             VALUES ($catId, $title, $subtitle, $emoji, $from, $to, $specs, $params, $detail,
               $tags, $sales, $hot, $isNew, $createdAt)`,
            {
              catId,
              title: p.title,
              subtitle: p.subtitle,
              emoji: p.emoji,
              from: p.colors[0],
              to: p.colors[1],
              specs: JSON.stringify(p.specs),
              params: JSON.stringify(params.map(([name, value]) => ({ name, value }))),
              detail,
              tags: JSON.stringify(p.tags ?? []),
              sales: p.sales,
              hot: p.hot ? 1 : 0,
              isNew: p.isNew ? 1 : 0,
              createdAt,
            },
          ).lastInsertRowid,
        );
        productIdByTitle.set(p.title, productId);

        for (const combo of cartesian(p.specs.map((s) => s.values))) {
          const specValues = Object.fromEntries(p.specs.map((s, i) => [s.name, combo[i]]));
          const extra = p.specs.reduce((sum, s, i) => sum + (p.delta?.[s.name]?.[combo[i]] ?? 0), 0);
          const price = yuanToFen(p.price + extra);
          const soldOut = p.soldOut?.some((so) => so.every((v, i) => combo[i] === v));
          skuCounter++;
          run(
            db,
            `INSERT INTO skus (product_id, spec_values, price, original_price, stock)
             VALUES ($productId, $specValues, $price, $original, $stock)`,
            {
              productId,
              specValues: JSON.stringify(specValues),
              price,
              original: Math.round((price * 1.25) / 100) * 100,
              stock: soldOut ? 0 : 20 + ((skuCounter * 37) % 180),
            },
          );
        }
      });
    });

    banners.forEach((b, i) => {
      run(
        db,
        `INSERT INTO banners (title, subtitle, emoji, color_from, color_to, product_id, sort)
         VALUES ($title, $subtitle, $emoji, $from, $to, $productId, $sort)`,
        {
          title: b.title,
          subtitle: b.subtitle,
          emoji: b.emoji,
          from: b.colors[0],
          to: b.colors[1],
          productId: productIdByTitle.get(b.product) ?? null,
          sort: i,
        },
      );
    });

    // 演示账号的密码是公开的，生产环境不创建
    if (process.env.NODE_ENV !== 'production') {
      const userId = Number(
        run(db, 'INSERT INTO users (phone, nickname, password_hash) VALUES ($phone, $nickname, $hash)', {
          phone: DEMO_USER.phone,
          nickname: DEMO_USER.nickname,
          hash: hashPassword(DEMO_USER.password),
        }).lastInsertRowid,
      );
      run(
        db,
        `INSERT INTO addresses (user_id, name, phone, region, detail, is_default)
         VALUES ($userId, '张三', '13800138000', '浙江省 杭州市 西湖区', '文三路 100 号 拾光大厦 8 楼', 1)`,
        { userId },
      );

      run(db, `INSERT INTO users (phone, nickname, password_hash, role) VALUES ($phone, $nickname, $hash, 'admin')`, {
        phone: DEMO_ADMIN.phone,
        nickname: DEMO_ADMIN.nickname,
        hash: hashPassword(DEMO_ADMIN.password),
      });
    }
  });
}

// 直接运行：npm run seed（--reset 会删除旧数据库）
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--reset') && config.dbFile !== ':memory:') {
    for (const suffix of ['', '-wal', '-shm']) rmSync(config.dbFile + suffix, { force: true });
  }
  const db = openDb(config.dbFile);
  if (isSeeded(db)) {
    console.log('数据库已有数据，跳过。使用 --reset 重新初始化。');
  } else {
    seed(db);
    console.log(`演示数据已写入 ${config.dbFile}`);
    if (process.env.NODE_ENV !== 'production') {
      console.log(`演示账号：${DEMO_USER.phone} / ${DEMO_USER.password}`);
      console.log(`演示管理员：${DEMO_ADMIN.phone} / ${DEMO_ADMIN.password}`);
    }
  }
  db.close();
}
