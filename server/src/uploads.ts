import { randomUUID } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { Response } from 'express';
import { badRequest, notFound } from './util.js';

/** 只接受这几种位图格式（按文件头识别，不信任客户端声明的类型；拒绝 SVG 等可执行脚本的格式） */
const IMAGE_TYPES = [
  { ext: 'png', mime: 'image/png', test: (b: Buffer) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { ext: 'jpg', mime: 'image/jpeg', test: (b: Buffer) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  {
    ext: 'webp',
    mime: 'image/webp',
    test: (b: Buffer) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP',
  },
] as const;

const MIME_BY_EXT: Record<string, string> = Object.fromEntries(IMAGE_TYPES.map((t) => [t.ext, t.mime]));

/** 解析 data URL（data:image/png;base64,....）为图片二进制，并校验格式与大小 */
export function decodeImage(dataUrl: string, maxBytes: number) {
  const match = /^data:[\w/+.-]*;base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl);
  if (!match) throw badRequest('图片格式不正确');
  const buffer = Buffer.from(match[1], 'base64');
  if (buffer.length === 0) throw badRequest('图片内容为空');
  if (buffer.length > maxBytes) throw badRequest(`图片不能超过 ${Math.floor(maxBytes / 1024 / 1024)}MB`);
  const type = IMAGE_TYPES.find((t) => t.test(buffer));
  if (!type) throw badRequest('仅支持 PNG、JPG、WebP 格式的图片');
  return { buffer, ext: type.ext };
}

/** 保存图片到上传目录，返回随机生成的文件名 */
export function saveImage(dir: string, image: { buffer: Buffer; ext: string }): string {
  mkdirSync(dir, { recursive: true });
  const name = `${randomUUID()}.${image.ext}`;
  writeFileSync(join(dir, name), image.buffer);
  return name;
}

export function removeImage(dir: string, name: string | null | undefined) {
  if (name) rmSync(join(dir, basename(name)), { force: true });
}

/** 发送上传目录中的图片；cache=private 用于支付截图等私密图片 */
export function sendImage(res: Response, dir: string, name: string | null | undefined, cache: 'public' | 'private') {
  const file = name ? basename(name) : '';
  const mime = MIME_BY_EXT[file.split('.').pop() ?? ''];
  if (!file || !mime) throw notFound('图片不存在');
  res.set({
    'Content-Type': mime,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': cache === 'public' ? 'public, max-age=300' : 'private, no-store',
  });
  res.sendFile(file, { root: dir }, (err) => {
    if (err && !res.headersSent) res.status(404).json({ error: { code: 'NOT_FOUND', message: '图片不存在' } });
  });
}
