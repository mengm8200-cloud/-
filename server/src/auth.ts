import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { DB } from './db.js';
import { HttpError } from './util.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      userId?: number;
      userRole?: 'user' | 'admin';
    }
  }
}

const TOKEN_TTL_SECONDS = 7 * 24 * 3600;

function getSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('生产环境必须设置 JWT_SECRET 环境变量');
  }
  return 'dev-only-secret-change-me';
}

// ---------- 密码 ----------

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, 'hex');
  const actual = scryptSync(password, salt, expected.length);
  return timingSafeEqual(expected, actual);
}

// ---------- Token（HS256 JWT） ----------

const b64url = (input: Buffer | string) => Buffer.from(input).toString('base64url');

function sign(data: string): string {
  return createHmac('sha256', getSecret()).update(data).digest('base64url');
}

export function createToken(userId: number): string {
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const payload = b64url(JSON.stringify({ sub: userId, iat: now, exp: now + TOKEN_TTL_SECONDS }));
  return `${header}.${payload}.${sign(`${header}.${payload}`)}`;
}

export function verifyToken(token: string): number | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, payload, signature] = parts;
  const expected = Buffer.from(sign(`${header}.${payload}`));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString()) as { sub?: unknown; exp?: unknown };
    if (typeof data.sub !== 'number' || typeof data.exp !== 'number') return null;
    if (data.exp < Date.now() / 1000) return null;
    return data.sub;
  } catch {
    return null;
  }
}

function readToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) return header.slice(7);
  return null;
}

/**
 * 解析登录态：携带合法 token 且用户仍存在时写入 req.userId。
 * 未登录不会报错，是否必须登录由 requireAuth 决定。
 */
export function authenticate(db: DB) {
  const findUser = db.prepare('SELECT id, role FROM users WHERE id = ?');
  return (req: Request, _res: Response, next: NextFunction) => {
    const token = readToken(req);
    const userId = token ? verifyToken(token) : null;
    const user = userId ? (findUser.get(userId) as { id: number; role: string } | undefined) : undefined;
    if (user) {
      req.userId = user.id;
      req.userRole = user.role === 'admin' ? 'admin' : 'user';
    }
    next();
  };
}

/** 必须登录 */
export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  if (!req.userId) {
    next(new HttpError(401, '请先登录', 'UNAUTHORIZED'));
    return;
  }
  next();
}

/** 必须是管理员（角色每次请求都从数据库读取，撤销后立即生效） */
export function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  if (!req.userId) return next(new HttpError(401, '请先登录', 'UNAUTHORIZED'));
  if (req.userRole !== 'admin') return next(new HttpError(403, '需要管理员权限', 'FORBIDDEN'));
  next();
}

export function currentUserId(req: Request): number {
  if (!req.userId) throw new HttpError(401, '请先登录', 'UNAUTHORIZED');
  return req.userId;
}
