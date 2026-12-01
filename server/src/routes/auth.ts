import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { createToken, currentUserId, hashPassword, requireAuth, verifyPassword } from '../auth.js';
import { get, run, type DB } from '../db.js';
import { conflict, HttpError, notFound, parse } from '../util.js';

const phone = z.string().trim().regex(/^1\d{10}$/, '请输入 11 位手机号');
const password = z.string().min(6, '密码至少 6 位').max(32, '密码最多 32 位');
const nickname = z.string().trim().min(1, '昵称不能为空').max(20, '昵称最多 20 个字');

const DUMMY_HASH = hashPassword(randomBytes(8).toString('hex'));

interface UserRow {
  id: number;
  phone: string;
  nickname: string;
  password_hash: string;
  role: string;
  created_at: string;
}

const toUser = (u: UserRow) => ({
  id: u.id,
  phone: u.phone,
  nickname: u.nickname,
  role: u.role === 'admin' ? ('admin' as const) : ('user' as const),
  createdAt: u.created_at.replace(' ', 'T') + 'Z',
});

export function authRouter(db: DB) {
  const router = Router();
  const findByPhone = (p: string) => get<UserRow>(db, 'SELECT * FROM users WHERE phone = $p', { p });
  const findById = (id: number) => get<UserRow>(db, 'SELECT * FROM users WHERE id = $id', { id });

  router.post('/register', (req, res) => {
    const body = parse(z.object({ phone, password, nickname: nickname.optional() }), req.body);
    if (findByPhone(body.phone)) throw conflict('该手机号已注册，请直接登录');
    const id = Number(
      run(db, 'INSERT INTO users (phone, nickname, password_hash) VALUES ($phone, $nickname, $hash)', {
        phone: body.phone,
        nickname: body.nickname ?? `用户${body.phone.slice(-4)}`,
        hash: hashPassword(body.password),
      }).lastInsertRowid,
    );
    res.status(201).json({ token: createToken(id), user: toUser(findById(id)!) });
  });

  router.post('/login', (req, res) => {
    const body = parse(z.object({ phone, password: z.string().min(1, '请输入密码') }), req.body);
    const user = findByPhone(body.phone);
    // 用户不存在时也做一次哈希校验，避免通过响应时间探测手机号是否注册
    const valid = verifyPassword(body.password, user?.password_hash ?? DUMMY_HASH);
    if (!user || !valid) {
      throw new HttpError(401, '手机号或密码错误', 'INVALID_CREDENTIALS');
    }
    res.json({ token: createToken(user.id), user: toUser(user) });
  });

  router.get('/me', requireAuth, (req, res) => {
    const user = findById(currentUserId(req));
    if (!user) throw notFound('用户不存在');
    res.json(toUser(user));
  });

  router.patch('/me', requireAuth, (req, res) => {
    const body = parse(z.object({ nickname }), req.body);
    const id = currentUserId(req);
    run(db, 'UPDATE users SET nickname = $nickname WHERE id = $id', { nickname: body.nickname, id });
    res.json(toUser(findById(id)!));
  });

  return router;
}
