import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// 读取项目根目录的 .env（已存在的环境变量优先，不会被覆盖）
const envFile = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

const defaultDbFile = fileURLToPath(new URL('../data/mall.db', import.meta.url));
const defaultUploadDir = fileURLToPath(new URL('../data/uploads', import.meta.url));

export const config = {
  port: Number(process.env.PORT ?? 3001),
  dbFile: process.env.DB_FILE ?? defaultDbFile,
  /** 收款码、支付截图等上传文件的存放目录 */
  uploadDir: process.env.UPLOAD_DIR ?? defaultUploadDir,
  /** 单张上传图片的大小上限（字节） */
  maxImageBytes: 5 * 1024 * 1024,
  /** 满额包邮门槛（分） */
  freeShippingThreshold: 9900,
  /** 运费（分） */
  shippingFee: 1000,
  /** 待付款订单超时自动取消（分钟） */
  paymentTimeoutMinutes: 30,
  /** 提交支付凭证后，承诺管理员确认的时限（小时） */
  reviewHours: 24,
  /** 凭证被驳回后，留给买家重新提交的时间（小时） */
  resubmitHours: 24,
  /** 防刷：同一买家每小时最多触发几次付款通知短信 */
  smsPerBuyerPerHour: 5,
  /** 防刷：每天最多发送多少条短信 */
  smsDailyLimit: 100,
};
