import { Router } from 'express';
import { z } from 'zod';
import { currentUserId, requireAuth } from '../auth.js';
import { all, get, run, tx, type DB } from '../db.js';
import { badRequest, idParam, notFound, parse } from '../util.js';

const MAX_ADDRESSES = 20;

const addressBody = z.object({
  name: z.string().trim().min(1, '请填写收货人').max(20, '收货人最多 20 个字'),
  phone: z.string().trim().regex(/^1\d{10}$/, '请输入 11 位手机号'),
  region: z.string().trim().min(2, '请填写所在地区').max(50),
  detail: z.string().trim().min(2, '请填写详细地址').max(100, '详细地址最多 100 个字'),
  isDefault: z.boolean().default(false),
});

interface AddressRow {
  id: number;
  name: string;
  phone: string;
  region: string;
  detail: string;
  is_default: number;
}

export const toAddress = (a: AddressRow) => ({
  id: a.id,
  name: a.name,
  phone: a.phone,
  region: a.region,
  detail: a.detail,
  isDefault: !!a.is_default,
});

export type Address = ReturnType<typeof toAddress>;

export function findAddress(db: DB, userId: number, id: number) {
  const row = get<AddressRow>(db, 'SELECT * FROM addresses WHERE id = $id AND user_id = $userId', { id, userId });
  return row && toAddress(row);
}

export function findDefaultAddress(db: DB, userId: number) {
  const row = get<AddressRow>(
    db,
    'SELECT * FROM addresses WHERE user_id = $userId ORDER BY is_default DESC, id DESC LIMIT 1',
    { userId },
  );
  return row && toAddress(row);
}

export function addressesRouter(db: DB) {
  const router = Router();
  router.use(requireAuth);

  const clearDefault = (userId: number) =>
    run(db, 'UPDATE addresses SET is_default = 0 WHERE user_id = $userId', { userId });
  const count = (userId: number) =>
    get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM addresses WHERE user_id = $userId', { userId })?.n ?? 0;

  router.get('/', (req, res) => {
    const userId = currentUserId(req);
    res.json(
      all<AddressRow>(db, 'SELECT * FROM addresses WHERE user_id = $userId ORDER BY is_default DESC, id DESC', {
        userId,
      }).map(toAddress),
    );
  });

  router.get('/:id', (req, res) => {
    const address = findAddress(db, currentUserId(req), parse(idParam, req.params.id));
    if (!address) throw notFound('地址不存在');
    res.json(address);
  });

  router.post('/', (req, res) => {
    const userId = currentUserId(req);
    const body = parse(addressBody, req.body);
    const id = tx(db, () => {
      const existing = count(userId);
      if (existing >= MAX_ADDRESSES) throw badRequest(`最多保存 ${MAX_ADDRESSES} 个收货地址`);
      // 第一个地址自动设为默认
      const isDefault = body.isDefault || existing === 0;
      if (isDefault) clearDefault(userId);
      return Number(
        run(
          db,
          `INSERT INTO addresses (user_id, name, phone, region, detail, is_default)
           VALUES ($userId, $name, $phone, $region, $detail, $isDefault)`,
          { userId, ...body, isDefault: isDefault ? 1 : 0 },
        ).lastInsertRowid,
      );
    });
    res.status(201).json(findAddress(db, userId, id));
  });

  router.put('/:id', (req, res) => {
    const userId = currentUserId(req);
    const id = parse(idParam, req.params.id);
    const body = parse(addressBody, req.body);
    const current = findAddress(db, userId, id);
    if (!current) throw notFound('地址不存在');
    tx(db, () => {
      // 不允许直接取消默认地址（否则会没有默认地址），可通过把其他地址设为默认来切换
      const isDefault = body.isDefault || current.isDefault;
      if (isDefault) clearDefault(userId);
      run(
        db,
        `UPDATE addresses SET name = $name, phone = $phone, region = $region, detail = $detail, is_default = $isDefault
         WHERE id = $id AND user_id = $userId`,
        { id, userId, ...body, isDefault: isDefault ? 1 : 0 },
      );
    });
    res.json(findAddress(db, userId, id));
  });

  router.delete('/:id', (req, res) => {
    const userId = currentUserId(req);
    const id = parse(idParam, req.params.id);
    const current = findAddress(db, userId, id);
    if (!current) throw notFound('地址不存在');
    tx(db, () => {
      run(db, 'DELETE FROM addresses WHERE id = $id AND user_id = $userId', { id, userId });
      // 删除默认地址后，把最新的一个地址设为默认
      if (current.isDefault) {
        run(
          db,
          `UPDATE addresses SET is_default = 1
           WHERE id = (SELECT id FROM addresses WHERE user_id = $userId ORDER BY id DESC LIMIT 1)`,
          { userId },
        );
      }
    });
    res.status(204).end();
  });

  return router;
}
