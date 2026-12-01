/**
 * 生成服务器部署包：release/mall-server-v<版本>.tar.gz / .zip
 *
 * 包内含编译好的后端、网页版前端（含管理后台）以及运行时依赖（node_modules），
 * 服务器上只需安装 Node.js 22.22+，解压、填写 .env 即可运行，无需构建或联网安装依赖。
 *
 * 用法：npm run package
 */
import { execSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const rootPkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const version = rootPkg.version;
const releaseDir = join(root, 'release');
const name = 'mall-server';
const out = join(releaseDir, name);

function run(cmd, args, cwd = root) {
  console.log(`\n> ${cmd} ${args.join(' ')}`);
  const r = spawnSync(cmd, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.status !== 0) process.exit(r.status ?? 1);
}
const installedVersion = (pkg) => JSON.parse(readFileSync(join(root, 'node_modules', pkg, 'package.json'), 'utf8')).version;

// 1. 构建（网页版接口与页面同域，不设置 VITE_API_BASE）
run('npm', ['run', 'build']);

// 2. 组装目录
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(root, 'server/dist'), join(out, 'dist'), { recursive: true });
cpSync(join(root, 'client/dist'), join(out, 'public'), { recursive: true });
cpSync(join(root, 'scripts/package-files'), out, { recursive: true });
cpSync(join(root, '.env.example'), join(out, '.env.example'));

const commit = (() => {
  try {
    return execSync('git rev-parse --short HEAD', { cwd: root }).toString().trim();
  } catch {
    return 'unknown';
  }
})();

writeFileSync(
  join(out, 'package.json'),
  JSON.stringify(
    {
      name,
      version,
      private: true,
      description: '拾光商城服务器（后端 API + 手机网页版 + 管理后台）',
      type: 'module',
      engines: { node: '>=22.22' },
      scripts: {
        start: 'node --disable-warning=ExperimentalWarning dist/index.js',
        'create-admin': 'node --disable-warning=ExperimentalWarning dist/create-admin.js',
      },
      // 与开发时锁定的版本完全一致
      dependencies: { express: installedVersion('express'), zod: installedVersion('zod') },
    },
    null,
    2,
  ) + '\n',
);
writeFileSync(join(out, 'VERSION'), `${version} (${commit}) 构建于 ${new Date().toISOString()}\n`);

// 3. 安装运行时依赖（纯 JavaScript，无原生模块，可跨平台使用）
run('npm', ['install', '--omit=dev', '--no-audit', '--no-fund', '--ignore-scripts'], out);

// 4. 打包
const base = `${name}-v${version}`;
const tgz = join(releaseDir, `${base}.tar.gz`);
const zip = join(releaseDir, `${base}.zip`);
rmSync(tgz, { force: true });
rmSync(zip, { force: true });
run('tar', ['-czf', tgz, '-C', releaseDir, name]);
const hasZip = spawnSync('zip', ['-v'], { stdio: 'ignore' }).status === 0;
if (hasZip) run('zip', ['-qr', zip, name], releaseDir);

const size = (f) => `${(statSync(f).size / 1024 / 1024).toFixed(1)} MB`;
console.log('\n✅ 部署包已生成：');
console.log(`   ${tgz}（${size(tgz)}）`);
if (hasZip && existsSync(zip)) console.log(`   ${zip}（${size(zip)}）`);
console.log('   部署步骤见包内「部署说明.md」');
