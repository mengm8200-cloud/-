import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** 相对于本文件（src/ 或 dist/）的路径 */
const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

/** 是否在源码仓库中运行（否则是解压后的部署包） */
const inRepo = (() => {
  try {
    return JSON.parse(readFileSync(here('../../package.json'), 'utf8')).name === 'shiguang-mall';
  } catch {
    return false;
  }
})();

// 读取 .env：部署包放在包根目录，源码仓库放在仓库根目录（已存在的环境变量优先，不会被覆盖）
const envFile = here(inRepo ? '../../.env' : '../.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const defaultDbFile = here('../data/mall.db');
const defaultUploadDir = here('../data/uploads');
/** 前端构建产物：部署包中为 public/，源码仓库中为 client/dist/ */
const defaultStaticDir = here(inRepo ? '../../client/dist' : '../public');

/** App（Capacitor）内网页的来源：安卓为 https://localhost，iOS 为 capacitor://localhost */
const APP_ORIGINS = ['https://localhost', 'capacitor://localhost', 'http://localhost'];

export const config = {
  port: Number(process.env.PORT ?? 3001),
  dbFile: process.env.DB_FILE ?? defaultDbFile,
  /** 收款码、支付截图等上传文件的存放目录 */
  uploadDir: process.env.UPLOAD_DIR ?? defaultUploadDir,
  staticDir: process.env.STATIC_DIR ?? defaultStaticDir,
  /** 允许跨域访问 API 的来源（手机 App），可用 CORS_ORIGINS 追加，逗号分隔 */
  corsOrigins: [
    ...APP_ORIGINS,
    ...(process.env.CORS_ORIGINS ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  ],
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
