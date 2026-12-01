/**
 * 构建 App 用的前端（接口指向你的服务器），并同步到安卓工程。
 * 用法：APP_SERVER_URL=https://shop.example.com npm run app:sync
 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const url = (process.env.APP_SERVER_URL ?? '').trim().replace(/\/+$/, '');

if (!/^https:\/\/[^/\s]+$/.test(url)) {
  console.error('请通过 APP_SERVER_URL 指定已部署的服务器地址（必须是 https，且不带路径），例如：');
  console.error('  APP_SERVER_URL=https://shop.example.com npm run app:sync');
  process.exit(1);
}

function run(cmd, args, env = {}) {
  console.log(`\n> ${cmd} ${args.join(' ')}`);
  const result = spawnSync(cmd, args, { cwd: root, stdio: 'inherit', shell: process.platform === 'win32', env: { ...process.env, ...env } });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

run('npx', ['tsc', '--noEmit']);
run('npx', ['vite', 'build', '--outDir', 'dist-app', '--emptyOutDir'], { VITE_API_BASE: url });
run('npx', ['cap', 'sync', 'android']);
console.log(`\n✅ 已同步到 android/，App 将连接：${url}`);
