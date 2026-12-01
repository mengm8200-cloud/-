import { Router } from 'express';
import { z } from 'zod';
import { get, run, type DB } from '../db.js';
import { PAY_METHOD_NAME, PAY_METHODS, type PayMethod } from '../orders-core.js';
import { sendImage } from '../uploads.js';
import { parse } from '../util.js';

export const payMethodSchema = z.enum(PAY_METHODS, { error: '不支持的支付方式' });

const qrKey = (method: PayMethod) => `qrcode.${method}`;

/** 管理员上传的收款码文件名，未设置时返回 undefined */
export function getQrCode(db: DB, method: PayMethod): string | undefined {
  return get<{ value: string }>(db, 'SELECT value FROM settings WHERE key = $key', { key: qrKey(method) })?.value;
}

export function setQrCode(db: DB, method: PayMethod, file: string | null) {
  if (file) {
    run(
      db,
      'INSERT INTO settings (key, value) VALUES ($key, $value) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
      { key: qrKey(method), value: file },
    );
  } else {
    run(db, 'DELETE FROM settings WHERE key = $key', { key: qrKey(method) });
  }
}

/** 所有支付方式及其收款码地址（文件名随上传变化，用作缓存版本号） */
export function paymentMethods(db: DB) {
  return PAY_METHODS.map((method) => {
    const file = getQrCode(db, method);
    return {
      method,
      name: PAY_METHOD_NAME[method],
      qrcodeUrl: file ? `/api/payment/qrcodes/${method}?v=${file.slice(0, 8)}` : null,
    };
  });
}

export function paymentRouter(db: DB, uploadDir: string) {
  const router = Router();

  // 买家结算时可用的收款方式（仅返回已上传收款码的）
  router.get('/methods', (_req, res) => {
    res.json(paymentMethods(db).filter((m) => m.qrcodeUrl));
  });

  router.get('/qrcodes/:method', (req, res) => {
    const method = parse(payMethodSchema, req.params.method);
    sendImage(res, uploadDir, getQrCode(db, method), 'public');
  });

  return router;
}
