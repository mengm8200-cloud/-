# 部署到云服务器

## 它是怎么运行的

```
  买家手机（浏览器 / 添加到主屏幕）        你的手机或电脑（管理员登录）
                 │                                   │
                 └──────────── 访问网址 ─────────────┘
                                 │
                     ┌───────────▼───────────┐
                     │      云服务器          │
                     │  拾光商城程序（Node.js）│──── 调用短信接口 ───► 阿里云 / 腾讯云短信 ──► 你的手机收到短信
                     │  数据库 + 上传的图片    │
                     └───────────────────────┘
```

- **商城和管理后台是同一个程序、同一个网址。** 买家打开网址购物；你用管理员账号登录同一个网址，在「我的 → 管理后台」处理订单。手机、电脑的浏览器都能用，也可以“添加到主屏幕”像 App 一样打开。
- **所有数据都在服务器上**（商品、订单、收款码、支付截图），短信也是服务器发的，所以服务器要一直开着；你的手机不需要一直开着 App。
- 在自己电脑上运行 `npm run dev` 只能自己访问，**要让顾客访问，必须部署到一台有公网地址的云服务器上。**

## 需要准备

| 项目 | 说明 |
| --- | --- |
| 云服务器 | 阿里云 / 腾讯云的“轻量应用服务器”即可，2 核 2G，系统选 Ubuntu 22.04 或 24.04 |
| 域名 | 在云厂商购买。使用中国大陆的服务器，域名需要先完成 **ICP 备案**（在云厂商控制台提交，一般 1～3 周） |
| 短信服务 | 阿里云或腾讯云开通短信，申请**签名**和**模板**并通过审核（见 README「短信通知」） |

## 部署步骤（Ubuntu）

以下命令在服务器上执行（用云厂商控制台的“远程登录”或 SSH 登录服务器）。

**1. 安装 Node.js 22 和 Git**

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs git
node -v   # 应显示 v22.22 或更高
```

**2. 下载代码并构建**

```bash
git clone <你的仓库地址> mall && cd mall
npm ci
npm run build
```

**3. 填写配置**

```bash
cp .env.example .env
nano .env
```

至少填写：`NODE_ENV=production`、`JWT_SECRET`（运行 `openssl rand -hex 32` 生成一串随机字符粘贴进去），以及短信相关配置。

**4. 创建你的管理员账号**

```bash
npm run create-admin -- 你的手机号 你的密码
```

**5. 用 PM2 保持程序常驻（开机自启、崩溃自动重启）**

```bash
sudo npm install -g pm2
pm2 start npm --name mall -- start
pm2 save
pm2 startup   # 按提示复制执行它输出的那行命令
```

此时程序运行在服务器的 3001 端口。查看日志：`pm2 logs mall`；更新代码后：`git pull && npm ci && npm run build && pm2 restart mall`。

**6. 绑定域名并开启 HTTPS（Nginx）**

```bash
sudo apt-get install -y nginx certbot python3-certbot-nginx
sudo nano /etc/nginx/sites-available/mall
```

写入（把 `shop.example.com` 换成你的域名）：

```nginx
server {
    listen 80;
    server_name shop.example.com;

    # 允许上传支付截图、收款码（默认 1MB 不够）
    client_max_body_size 10m;

    location / {
        proxy_pass http://127.0.0.1:3001;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/mall /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d shop.example.com   # 自动申请免费 HTTPS 证书
```

在云厂商控制台的防火墙里放行 80、443 端口（不要对外开放 3001）。完成后，手机浏览器打开 `https://shop.example.com` 即可访问。

**7. 上线后检查**

1. 用管理员账号登录 →「管理后台」→「收款码设置」上传收款码，用另一部手机扫码测试。
2. 「管理后台」→「短信通知」→「发送测试短信」，确认能收到。
3. 用一个普通账号下单、上传截图，确认收到提醒短信、后台能看到订单。

## 备份

所有数据都在 `server/data/` 目录（数据库 `mall.db` 和 `uploads/` 图片）。建议每天备份，例如：

```bash
crontab -e
# 每天凌晨 3 点打包备份，保留最近 30 天
0 3 * * * tar czf ~/mall-backup-$(date +\%F).tgz -C ~/mall/server data && find ~ -name 'mall-backup-*.tgz' -mtime +30 -delete
```

也可以使用云厂商的“自动快照”功能。
