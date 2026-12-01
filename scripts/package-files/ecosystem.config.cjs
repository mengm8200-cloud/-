// PM2 进程配置：pm2 start ecosystem.config.cjs
// 程序会自动读取本目录下的 .env，无需在这里重复填写配置。
module.exports = {
  apps: [
    {
      name: 'mall',
      script: 'dist/index.js',
      node_args: '--disable-warning=ExperimentalWarning',
      cwd: __dirname,
      instances: 1, // SQLite 数据库请保持单进程
      autorestart: true,
      max_memory_restart: '500M',
      time: true,
    },
  ],
};
