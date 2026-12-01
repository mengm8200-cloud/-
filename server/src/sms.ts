/**
 * 短信发送：支持阿里云短信、腾讯云短信，开发环境默认打印到控制台。
 * 直接调用云厂商 HTTP API（自行签名），不依赖 SDK。
 *
 * 模板变量统一为：order（订单号后 6 位）、amount（金额，元）
 *   阿里云模板示例：您有一笔新的付款待确认：订单尾号${order}，金额${amount}元，请在24小时内登录管理后台处理。
 *   腾讯云模板示例：您有一笔新的付款待确认：订单尾号{1}，金额{2}元，请在24小时内登录管理后台处理。
 */
import { createHash, createHmac, randomUUID } from 'node:crypto';

export interface SmsParams {
  order: string;
  amount: string;
}

export interface SmsProvider {
  /** aliyun | tencent | console */
  name: string;
  send(phone: string, params: SmsParams): Promise<void>;
}

type Env = Record<string, string | undefined>;

const PROVIDER_LABEL: Record<string, string> = {
  aliyun: '阿里云短信',
  tencent: '腾讯云短信',
  console: '开发模式（仅打印到服务器日志，不发送真实短信）',
};

const REQUIRED_ENV: Record<string, string[]> = {
  aliyun: ['ALIYUN_ACCESS_KEY_ID', 'ALIYUN_ACCESS_KEY_SECRET', 'ALIYUN_SMS_SIGN_NAME', 'ALIYUN_SMS_TEMPLATE_CODE'],
  tencent: [
    'TENCENT_SECRET_ID',
    'TENCENT_SECRET_KEY',
    'TENCENT_SMS_SDK_APP_ID',
    'TENCENT_SMS_SIGN_NAME',
    'TENCENT_SMS_TEMPLATE_ID',
  ],
  console: [],
};

/** 当前短信配置状态（用于管理后台展示，不包含任何密钥） */
export function smsConfigStatus(env: Env = process.env) {
  const provider = env.SMS_PROVIDER?.trim().toLowerCase() || (env.NODE_ENV === 'production' ? '' : 'console');
  if (!provider || provider === 'none') return { provider: null, label: '未开启', missing: [] as string[], valid: false };
  const required = REQUIRED_ENV[provider];
  if (!required) {
    return { provider, label: `不支持的服务商：${provider}`, missing: ['SMS_PROVIDER'], valid: false };
  }
  const missing = required.filter((k) => !env[k]?.trim());
  return { provider, label: PROVIDER_LABEL[provider], missing, valid: missing.length === 0 };
}

export function createSmsProvider(env: Env = process.env): SmsProvider | null {
  const status = smsConfigStatus(env);
  if (!status.valid) return null;
  const v = (k: string) => env[k]!.trim();
  switch (status.provider) {
    case 'aliyun':
      return aliyunProvider({
        accessKeyId: v('ALIYUN_ACCESS_KEY_ID'),
        accessKeySecret: v('ALIYUN_ACCESS_KEY_SECRET'),
        signName: v('ALIYUN_SMS_SIGN_NAME'),
        templateCode: v('ALIYUN_SMS_TEMPLATE_CODE'),
      });
    case 'tencent':
      return tencentProvider({
        secretId: v('TENCENT_SECRET_ID'),
        secretKey: v('TENCENT_SECRET_KEY'),
        sdkAppId: v('TENCENT_SMS_SDK_APP_ID'),
        signName: v('TENCENT_SMS_SIGN_NAME'),
        templateId: v('TENCENT_SMS_TEMPLATE_ID'),
        region: env.TENCENT_SMS_REGION?.trim() || 'ap-guangzhou',
      });
    default:
      return consoleProvider();
  }
}

const maskPhone = (p: string) => p.replace(/^(\d{3})\d{4}(\d{4})$/, '$1****$2');

function consoleProvider(): SmsProvider {
  return {
    name: 'console',
    async send(phone, { order, amount }) {
      console.log(`[短信·开发模式] → ${maskPhone(phone)}：您有一笔新的付款待确认：订单尾号${order}，金额${amount}元，请在24小时内登录管理后台处理。`);
    },
  };
}

async function postJson(url: string, init: RequestInit): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(10_000) });
  } catch (err) {
    throw new Error(`连接短信服务失败：${err instanceof Error ? err.message : String(err)}`);
  }
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`短信服务返回异常（HTTP ${res.status}）`);
  }
}

// ---------------- 阿里云短信（RPC 风格，签名版本 1.0 / HMAC-SHA1） ----------------

/** 阿里云要求的 URL 编码：在 encodeURIComponent 基础上再编码 ! ' ( ) * */
export const aliyunEncode = (s: string) =>
  encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

export function aliyunCanonicalQuery(params: Record<string, string>) {
  return Object.keys(params)
    .sort()
    .map((k) => `${aliyunEncode(k)}=${aliyunEncode(params[k])}`)
    .join('&');
}

export function aliyunSignature(params: Record<string, string>, accessKeySecret: string, method = 'GET') {
  const stringToSign = `${method}&${aliyunEncode('/')}&${aliyunEncode(aliyunCanonicalQuery(params))}`;
  return createHmac('sha1', `${accessKeySecret}&`).update(stringToSign).digest('base64');
}

function aliyunProvider(cfg: { accessKeyId: string; accessKeySecret: string; signName: string; templateCode: string }): SmsProvider {
  return {
    name: 'aliyun',
    async send(phone, params) {
      const query: Record<string, string> = {
        AccessKeyId: cfg.accessKeyId,
        Action: 'SendSms',
        Format: 'JSON',
        PhoneNumbers: phone,
        RegionId: 'cn-hangzhou',
        SignName: cfg.signName,
        SignatureMethod: 'HMAC-SHA1',
        SignatureNonce: randomUUID(),
        SignatureVersion: '1.0',
        TemplateCode: cfg.templateCode,
        TemplateParam: JSON.stringify({ order: params.order, amount: params.amount }),
        Timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
        Version: '2017-05-25',
      };
      const signature = aliyunSignature(query, cfg.accessKeySecret);
      const url = `https://dysmsapi.aliyuncs.com/?Signature=${aliyunEncode(signature)}&${aliyunCanonicalQuery(query)}`;
      const data = (await postJson(url, { method: 'GET' })) as { Code?: string; Message?: string };
      if (data.Code !== 'OK') throw new Error(`阿里云短信发送失败：${data.Message ?? data.Code ?? '未知错误'}（${data.Code}）`);
    },
  };
}

// ---------------- 腾讯云短信（API 3.0，TC3-HMAC-SHA256 签名） ----------------

const sha256Hex = (s: string) => createHash('sha256').update(s).digest('hex');
const hmac = (key: string | Buffer, data: string) => createHmac('sha256', key).update(data).digest();

export function tencentAuthorization(opts: {
  secretId: string;
  secretKey: string;
  host: string;
  service: string;
  payload: string;
  timestamp: number;
}) {
  const date = new Date(opts.timestamp * 1000).toISOString().slice(0, 10);
  const canonicalRequest = [
    'POST',
    '/',
    '',
    `content-type:application/json; charset=utf-8\nhost:${opts.host}\n`,
    'content-type;host',
    sha256Hex(opts.payload),
  ].join('\n');
  const scope = `${date}/${opts.service}/tc3_request`;
  const stringToSign = ['TC3-HMAC-SHA256', String(opts.timestamp), scope, sha256Hex(canonicalRequest)].join('\n');
  const signingKey = hmac(hmac(hmac(`TC3${opts.secretKey}`, date), opts.service), 'tc3_request');
  const signature = createHmac('sha256', signingKey).update(stringToSign).digest('hex');
  return `TC3-HMAC-SHA256 Credential=${opts.secretId}/${scope}, SignedHeaders=content-type;host, Signature=${signature}`;
}

function tencentProvider(cfg: {
  secretId: string;
  secretKey: string;
  sdkAppId: string;
  signName: string;
  templateId: string;
  region: string;
}): SmsProvider {
  const host = 'sms.tencentcloudapi.com';
  return {
    name: 'tencent',
    async send(phone, params) {
      const payload = JSON.stringify({
        PhoneNumberSet: [`+86${phone}`],
        SmsSdkAppId: cfg.sdkAppId,
        SignName: cfg.signName,
        TemplateId: cfg.templateId,
        TemplateParamSet: [params.order, params.amount],
      });
      const timestamp = Math.floor(Date.now() / 1000);
      const data = (await postJson(`https://${host}`, {
        method: 'POST',
        headers: {
          Authorization: tencentAuthorization({ ...cfg, host, service: 'sms', payload, timestamp }),
          'Content-Type': 'application/json; charset=utf-8',
          Host: host,
          'X-TC-Action': 'SendSms',
          'X-TC-Timestamp': String(timestamp),
          'X-TC-Version': '2021-01-11',
          'X-TC-Region': cfg.region,
        },
        body: payload,
      })) as {
        Response?: { Error?: { Code: string; Message: string }; SendStatusSet?: { Code: string; Message: string }[] };
      };
      const error = data.Response?.Error;
      if (error) throw new Error(`腾讯云短信发送失败：${error.Message}（${error.Code}）`);
      const status = data.Response?.SendStatusSet?.[0];
      if (!status || status.Code !== 'Ok') {
        throw new Error(`腾讯云短信发送失败：${status?.Message ?? '未知错误'}（${status?.Code ?? '无返回'}）`);
      }
    },
  };
}
