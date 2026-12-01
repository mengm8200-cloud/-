import { afterEach, describe, expect, it, vi } from 'vitest';
import { aliyunSignature, createSmsProvider, smsConfigStatus, tencentAuthorization } from '../src/sms.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('短信签名算法', () => {
  it('阿里云签名与官方文档示例一致', () => {
    const params = {
      AccessKeyId: 'testId',
      Action: 'SendSms',
      Format: 'XML',
      OutId: '123',
      PhoneNumbers: '15300000001',
      RegionId: 'cn-hangzhou',
      SignName: '阿里云短信测试专用',
      SignatureMethod: 'HMAC-SHA1',
      SignatureNonce: '45e25e9b-0a6f-4070-8c85-2956eda1b466',
      SignatureVersion: '1.0',
      TemplateCode: 'SMS_71390007',
      TemplateParam: '{"customer":"test"}',
      Timestamp: '2017-07-12T02:42:19Z',
      Version: '2017-05-25',
    };
    expect(aliyunSignature(params, 'testSecret')).toBe('zJDF+Lrzhj/ThnlvIToysFRq6t4=');
  });

  it('腾讯云 TC3 签名与官方文档示例一致', () => {
    // 签名只与 SecretKey 有关，SecretId 仅出现在 Credential 中，这里用占位值
    const auth = tencentAuthorization({
      secretId: 'EXAMPLE-SECRET-ID',
      secretKey: 'Gu5t9xGARNpq86cd98joQYCN3EXAMPLE',
      host: 'cvm.tencentcloudapi.com',
      service: 'cvm',
      payload: '{"Limit": 1, "Filters": [{"Values": ["\\u672a\\u547d\\u540d"], "Name": "instance-name"}]}',
      timestamp: 1551113065,
    });
    expect(auth).toBe(
      'TC3-HMAC-SHA256 Credential=EXAMPLE-SECRET-ID/2019-02-25/cvm/tc3_request, ' +
        'SignedHeaders=content-type;host, Signature=72e494ea809ad7a8c8f7a4507b9bddcbaa8e581f516e8da2f66e2c5a96525168',
    );
  });
});

describe('短信配置', () => {
  it('开发环境默认打印到控制台，生产环境默认关闭', () => {
    expect(smsConfigStatus({ NODE_ENV: 'development' }).provider).toBe('console');
    expect(smsConfigStatus({ NODE_ENV: 'production' }).provider).toBeNull();
    expect(createSmsProvider({ NODE_ENV: 'production' })).toBeNull();
  });

  it('配置不完整时列出缺少的变量，且不创建服务', () => {
    const env = { SMS_PROVIDER: 'aliyun', ALIYUN_ACCESS_KEY_ID: 'id' };
    expect(smsConfigStatus(env).missing).toEqual(['ALIYUN_ACCESS_KEY_SECRET', 'ALIYUN_SMS_SIGN_NAME', 'ALIYUN_SMS_TEMPLATE_CODE']);
    expect(createSmsProvider(env)).toBeNull();
    expect(smsConfigStatus({ SMS_PROVIDER: 'foo' }).valid).toBe(false);
  });
});

describe('短信服务请求', () => {
  it('阿里云：请求参数正确，接口返回错误时抛出原因', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ Code: 'OK', Message: 'OK' })));
    vi.stubGlobal('fetch', fetchMock);
    const sms = createSmsProvider({
      SMS_PROVIDER: 'aliyun',
      ALIYUN_ACCESS_KEY_ID: 'id',
      ALIYUN_ACCESS_KEY_SECRET: 'secret',
      ALIYUN_SMS_SIGN_NAME: '拾光商城',
      ALIYUN_SMS_TEMPLATE_CODE: 'SMS_123',
    })!;
    await sms.send('13800138000', { order: '844726', amount: '4799.00' });
    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.host).toBe('dysmsapi.aliyuncs.com');
    expect(url.searchParams.get('PhoneNumbers')).toBe('13800138000');
    expect(url.searchParams.get('SignName')).toBe('拾光商城');
    expect(JSON.parse(url.searchParams.get('TemplateParam')!)).toEqual({ order: '844726', amount: '4799.00' });
    expect(url.searchParams.get('Signature')).toBeTruthy();

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ Code: 'isv.BUSINESS_LIMIT_CONTROL', Message: '触发天级流控' })));
    await expect(sms.send('13800138000', { order: '1', amount: '1' })).rejects.toThrow('触发天级流控');
  });

  it('腾讯云：请求头与模板参数正确，发送状态非 Ok 时抛出原因', async () => {
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ Response: { SendStatusSet: [{ Code: 'Ok', Message: 'send success' }] } })),
    );
    vi.stubGlobal('fetch', fetchMock);
    const sms = createSmsProvider({
      SMS_PROVIDER: 'tencent',
      TENCENT_SECRET_ID: 'sid',
      TENCENT_SECRET_KEY: 'skey',
      TENCENT_SMS_SDK_APP_ID: '1400000000',
      TENCENT_SMS_SIGN_NAME: '拾光商城',
      TENCENT_SMS_TEMPLATE_ID: '123456',
    })!;
    await sms.send('13800138000', { order: '844726', amount: '4799.00' });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(url).toBe('https://sms.tencentcloudapi.com');
    expect(headers['X-TC-Action']).toBe('SendSms');
    expect(headers['X-TC-Region']).toBe('ap-guangzhou');
    expect(headers.Authorization).toMatch(/^TC3-HMAC-SHA256 Credential=sid\//);
    expect(JSON.parse(init.body as string)).toMatchObject({
      PhoneNumberSet: ['+8613800138000'],
      SmsSdkAppId: '1400000000',
      TemplateId: '123456',
      TemplateParamSet: ['844726', '4799.00'],
    });

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ Response: { SendStatusSet: [{ Code: 'LimitExceeded.PhoneNumberDailyLimit', Message: '单个手机号日下发条数超过设定的上限' }] } })),
    );
    await expect(sms.send('13800138000', { order: '1', amount: '1' })).rejects.toThrow('日下发条数');
  });
});
