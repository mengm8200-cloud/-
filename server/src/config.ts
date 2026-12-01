import { fileURLToPath } from 'node:url';

const defaultDbFile = fileURLToPath(new URL('../data/mall.db', import.meta.url));

export const config = {
  port: Number(process.env.PORT ?? 3001),
  dbFile: process.env.DB_FILE ?? defaultDbFile,
  /** 满额包邮门槛（分） */
  freeShippingThreshold: 9900,
  /** 运费（分） */
  shippingFee: 1000,
  /** 待付款订单超时自动取消（分钟） */
  paymentTimeoutMinutes: 30,
};
