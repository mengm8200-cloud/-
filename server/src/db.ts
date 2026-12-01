import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export type DB = DatabaseSync;
export type Params = Record<string, SQLInputValue>;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  phone         TEXT    NOT NULL UNIQUE,
  nickname      TEXT    NOT NULL,
  password_hash TEXT    NOT NULL,
  role          TEXT    NOT NULL DEFAULT 'user', -- user | admin
  created_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS categories (
  id    INTEGER PRIMARY KEY AUTOINCREMENT,
  name  TEXT    NOT NULL,
  icon  TEXT    NOT NULL,
  sort  INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS products (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id INTEGER NOT NULL REFERENCES categories(id),
  title       TEXT    NOT NULL,
  subtitle    TEXT    NOT NULL DEFAULT '',
  emoji       TEXT    NOT NULL DEFAULT '🛍️',
  color_from  TEXT    NOT NULL DEFAULT '#ffd3c4',
  color_to    TEXT    NOT NULL DEFAULT '#ff8a65',
  specs       TEXT    NOT NULL DEFAULT '[]',   -- [{ name, values: [] }]
  params      TEXT    NOT NULL DEFAULT '[]',   -- [{ name, value }]
  detail      TEXT    NOT NULL DEFAULT '',
  tags        TEXT    NOT NULL DEFAULT '[]',
  sales       INTEGER NOT NULL DEFAULT 0,
  is_hot      INTEGER NOT NULL DEFAULT 0,
  is_new      INTEGER NOT NULL DEFAULT 0,
  on_sale     INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);

-- 价格一律以“分”为单位存储，避免浮点误差
CREATE TABLE IF NOT EXISTS skus (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id     INTEGER NOT NULL REFERENCES products(id),
  spec_values    TEXT    NOT NULL DEFAULT '{}', -- { 颜色: '黑色', 存储: '256GB' }
  price          INTEGER NOT NULL CHECK (price >= 0),
  original_price INTEGER NOT NULL CHECK (original_price >= 0),
  stock          INTEGER NOT NULL CHECK (stock >= 0)
);
CREATE INDEX IF NOT EXISTS idx_skus_product ON skus(product_id);

CREATE TABLE IF NOT EXISTS banners (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  title      TEXT    NOT NULL,
  subtitle   TEXT    NOT NULL DEFAULT '',
  emoji      TEXT    NOT NULL,
  color_from TEXT    NOT NULL,
  color_to   TEXT    NOT NULL,
  product_id INTEGER REFERENCES products(id),
  sort       INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS cart_items (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  sku_id     INTEGER NOT NULL REFERENCES skus(id),
  quantity   INTEGER NOT NULL CHECK (quantity > 0),
  selected   INTEGER NOT NULL DEFAULT 1,
  created_at TEXT    NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, sku_id)
);

CREATE TABLE IF NOT EXISTS addresses (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  name       TEXT    NOT NULL,
  phone      TEXT    NOT NULL,
  region     TEXT    NOT NULL,
  detail     TEXT    NOT NULL,
  is_default INTEGER NOT NULL DEFAULT 0,
  created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS favorites (
  user_id    INTEGER NOT NULL REFERENCES users(id),
  product_id INTEGER NOT NULL REFERENCES products(id),
  created_at TEXT    NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, product_id)
);

CREATE TABLE IF NOT EXISTS orders (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no         TEXT    NOT NULL UNIQUE,
  user_id          INTEGER NOT NULL REFERENCES users(id),
  -- pending_payment 待付款 → pending_review 待确认（已提交支付凭证）→ pending_shipment 待发货
  -- → shipped 待收货 → completed 已完成；待付款可取消为 cancelled
  status           TEXT    NOT NULL,
  goods_amount     INTEGER NOT NULL,
  shipping_fee     INTEGER NOT NULL,
  total_amount     INTEGER NOT NULL,
  address          TEXT    NOT NULL,  -- 下单时的收货地址快照 JSON
  remark           TEXT    NOT NULL DEFAULT '',
  pay_method       TEXT,
  proof_image      TEXT,               -- 支付截图文件名（存放在上传目录）
  proof_message    TEXT    NOT NULL DEFAULT '',
  proof_submitted_at TEXT,
  reject_reason    TEXT,               -- 管理员驳回凭证的原因
  reviewed_at      TEXT,
  cancel_reason    TEXT,
  created_at       TEXT    NOT NULL,
  expires_at       TEXT    NOT NULL,
  paid_at          TEXT,
  shipped_at       TEXT,
  completed_at     TEXT,
  cancelled_at     TEXT
);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id, status);

CREATE TABLE IF NOT EXISTS order_items (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id   INTEGER NOT NULL REFERENCES orders(id),
  product_id INTEGER NOT NULL,
  sku_id     INTEGER NOT NULL,
  title      TEXT    NOT NULL,
  spec_text  TEXT    NOT NULL DEFAULT '',
  image      TEXT    NOT NULL,
  price      INTEGER NOT NULL,
  quantity   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- 短信发送记录：用于管理后台排查、以及防刷限流
CREATE TABLE IF NOT EXISTS sms_logs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  kind       TEXT    NOT NULL,           -- proof_submitted 新付款凭证 | test 测试短信
  phone      TEXT    NOT NULL,
  order_id   INTEGER,
  user_id    INTEGER,                    -- 触发通知的买家（用于限流）
  status     TEXT    NOT NULL,           -- sent | failed | skipped
  error      TEXT,
  created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_sms_logs_time ON sms_logs(created_at);
`;

/** 旧版本数据库补齐新增的列（新建的库已在 SCHEMA 中包含，这里不会重复添加） */
const MIGRATIONS: [table: string, column: string, definition: string][] = [
  ['users', 'role', "TEXT NOT NULL DEFAULT 'user'"],
  ['orders', 'proof_image', 'TEXT'],
  ['orders', 'proof_message', "TEXT NOT NULL DEFAULT ''"],
  ['orders', 'proof_submitted_at', 'TEXT'],
  ['orders', 'reject_reason', 'TEXT'],
  ['orders', 'reviewed_at', 'TEXT'],
];

function migrate(db: DatabaseSync) {
  for (const [table, column, definition] of MIGRATIONS) {
    const columns = (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name);
    if (!columns.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

export function openDb(file: string): DB {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON;');
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');
  db.exec(SCHEMA);
  migrate(db);
  return db;
}

/** 在事务中执行 fn；抛错时自动回滚。 */
export function tx<T>(db: DB, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function get<T>(db: DB, sql: string, params: Params = {}): T | undefined {
  return db.prepare(sql).get(params) as T | undefined;
}

export function all<T>(db: DB, sql: string, params: Params = {}): T[] {
  return db.prepare(sql).all(params) as T[];
}

export function run(db: DB, sql: string, params: Params = {}) {
  return db.prepare(sql).run(params);
}
