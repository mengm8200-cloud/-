import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public code = 'ERROR',
  ) {
    super(message);
  }
}

export const badRequest = (msg: string) => new HttpError(400, msg, 'BAD_REQUEST');
export const notFound = (msg = '资源不存在') => new HttpError(404, msg, 'NOT_FOUND');
export const conflict = (msg: string) => new HttpError(409, msg, 'CONFLICT');

/** 用 zod 校验数据，失败时抛出 400，并带上第一条可读的错误信息。 */
export function parse<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const result = schema.safeParse(data);
  if (!result.success) {
    const issue = result.error.issues[0];
    const field = issue?.path.join('.');
    throw badRequest(field ? `${field}: ${issue.message}` : (issue?.message ?? '参数错误'));
  }
  return result.data;
}

export const idParam = z.coerce.number().int().positive();

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message } });
    return;
  }
  // express.json() 解析失败 / 请求体过大
  if (err && typeof err === 'object' && 'type' in err) {
    if (err.type === 'entity.parse.failed') {
      res.status(400).json({ error: { code: 'BAD_REQUEST', message: '请求体不是合法的 JSON' } });
      return;
    }
    if (err.type === 'entity.too.large') {
      res.status(413).json({ error: { code: 'TOO_LARGE', message: '上传的内容过大，请压缩后重试' } });
      return;
    }
  }
  console.error(err);
  res.status(500).json({ error: { code: 'INTERNAL', message: '服务器开小差了，请稍后再试' } });
}

/** SQLite datetime 格式（UTC）：YYYY-MM-DD HH:MM:SS */
export function sqlTime(date = new Date()): string {
  return date.toISOString().slice(0, 19).replace('T', ' ');
}

export function parseJson<T>(text: string | null | undefined, fallback: T): T {
  if (!text) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

export function specText(specValues: Record<string, string>): string {
  return Object.values(specValues).join(' / ');
}

export function productImage(productId: number, variant = 0): string {
  return `/api/images/products/${productId}-${variant}.svg`;
}
