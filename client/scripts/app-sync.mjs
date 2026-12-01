/**
 * 构建 App 用的前端（接口指向你的服务器），并同步到原生工程。
 *
 * 服务器地址优先取环境变量 APP_SERVER_URL，其次取 client/app.config.json 的 serverUrl。
 * 用法：
 *   npm run app:sync                 同步 Android 和 iOS
 *   node scripts/app-sync.mjs ios    只同步某个平台
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const configured = JSON.parse(readFileSync(new URL('../app.config.json', import.meta.url), 'utf8')).serverUrl ?? '';
const url = (process.env.APP_SERVER_URL || configured).trim().replace(/\/+$/, '');
const platforms = process.argv.slice(2).filter((p) => p === 'android' || p === 'ios');

// 仅供自动化测试：允许连接本机的 http 服务（ALLOW_LOCAL_HTTP=1）
const localTest = process.env.ALLOW_LOCAL_HTTP === '1' && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(url);

if (!localTest && !/^https:\/\/[^/\s]+$/.test(url)) {
  console.error('请指定已部署的服务器地址（必须是 https，且不带路径）：');
  console.error('  在 client/app.config.json 中填写 "serverUrl": "https://你的域名"');
  console.error('  或临时指定：APP_SERVER_URL=https://你的域名 npm run app:sync');
  process.exit(1);
}

function run(cmd, args, env = {}) {
  console.log(`\n> ${cmd} ${args.join(' ')}`);
  const result = spawnSync(cmd, args, { cwd: root, stdio: 'inherit', shell: process.platform === 'win32', env: { ...process.env, ...env } });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

run('npx', ['tsc', '--noEmit']);
run('npx', ['vite', 'build', '--outDir', 'dist-app', '--emptyOutDir'], { VITE_API_BASE: url });
for (const platform of platforms.length ? platforms : ['android', 'ios']) run('npx', ['cap', 'sync', platform]);
console.log(`\n✅ 已同步到原生工程（${platforms.join('、') || 'android、ios'}），App 将连接：${url}`);
