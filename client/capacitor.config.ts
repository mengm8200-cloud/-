import type { CapacitorConfig } from '@capacitor/cli';

/**
 * 手机 App 配置。打包步骤见 docs/app.md：
 *   APP_SERVER_URL=https://你的域名 npm run app:apk
 */
const config: CapacitorConfig = {
  // 应用包名：发布后不可更改，可按需换成自己的（如 com.yourname.mall）
  appId: 'com.shiguang.mall',
  appName: '拾光商城',
  // App 专用的前端构建目录（由 scripts/app-sync.mjs 生成，接口地址指向你的服务器）
  webDir: 'dist-app',
  android: {
    // 后端必须使用 HTTPS，禁止混合内容
    allowMixedContent: false,
  },
};

export default config;
