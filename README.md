# 拾光商城 🛍️

一个移动端优先的全栈商城 App：React 前端 + Node.js 后端 + SQLite 数据库，开箱即用，自带演示数据。

可直接在手机浏览器中使用（支持“添加到主屏幕”），也可以打包成 Android / iOS App（见 [docs/app.md](docs/app.md)）。

![拾光商城截图：首页、商品详情、购物车、扫码付款、待确认订单、管理后台](docs/screenshots/overview.png)

## 功能

| 模块 | 功能 |
| --- | --- |
| 首页 | 轮播 Banner、分类入口、热销榜单、新品首发、“猜你喜欢”无限加载 |
| 分类 | 左侧分类导航 + 右侧商品列表，支持综合 / 销量 / 价格 / 新品排序 |
| 搜索 | 热门搜索、搜索历史、关键词（标题 / 副标题 / 分类名）检索与排序 |
| 商品详情 | 多图轮播、多规格 SKU 选择（自动禁用售罄组合）、商品参数、收藏 |
| 购物车 | 勾选 / 全选、修改数量（校验库存）、批量删除、失效商品、包邮提示 |
| 下单 | 结算确认、收货地址选择、运费计算（满 99 包邮）、订单备注 |
| 支付 | 扫描商家收款码付款 → 上传支付成功截图并留言 → 管理员 24 小时内核对确认后购买成功（见下文） |
| 订单 | 全部 / 待付款 / 待确认 / 待发货 / 待收货 / 已完成；取消、确认收货、删除、再次购买 |
| 我的 | 登录注册、订单角标、收藏、收货地址管理、修改昵称、退出登录 |
| 管理后台 | 待确认收款列表（显示剩余确认时间，超 24 小时标红）、查看截图与留言、确认收款 / 驳回、发货、收款码设置、短信通知 |
| 短信提醒 | 买家提交付款截图后，自动给管理员发短信（支持阿里云 / 腾讯云短信） |
| 手机 App | Android + iOS（Capacitor），连接你的服务器；GitHub Actions 云端打包 APK 和 TestFlight，无需 Mac |

## 收款流程（收款码 + 人工确认）

```
买家下单 ──► 待付款 ──扫码付款，上传截图并留言──► 待确认 ──管理员确认收款──► 待发货（购买成功）──► 待收货 ──► 已完成
              │                                    │
              │ 30 分钟未提交凭证                   │ 管理员驳回（填写原因）
              ▼                                    ▼
            已取消（自动释放库存）              回到待付款，买家 24 小时内可重新提交，超时自动取消
```

1. **上传收款码**：用管理员账号登录 →「我的」→「管理后台」→「收款码设置」，上传你的微信 / 支付宝收款码（支持 PNG / JPG / WebP）。
2. **买家付款**：收银台展示收款码和应付金额，买家扫码付款后上传支付成功截图、填写留言（**截图和留言均为必填**），提交后订单变为“待确认”，同时**短信通知管理员**。
3. **管理员确认**：管理后台按提交时间列出待确认的订单，显示买家、应收金额、截图和留言，以及距 24 小时时限的剩余时间。核对到账后点「确认收款」，订单变为“待发货”，即购买成功；未到账可「驳回」并填写原因。
4. 已提交凭证的订单**不会被系统自动取消**（买家可能已经付款），超过 24 小时未处理的会在后台标红提醒。

支付截图属于隐私信息：只有下单的买家本人和管理员能查看，且不会被浏览器缓存。

## 短信通知

买家提交付款截图后，服务器会给管理员发一条短信，例如：

> 【拾光商城】您有一笔新的付款待确认：订单尾号844726，金额4799.00元，请在24小时内登录管理后台处理。

短信由**服务器**调用阿里云或腾讯云的短信接口发出，任选其一：

1. **开通短信服务**：登录 [阿里云短信服务](https://dysms.console.aliyun.com/) 或 [腾讯云短信](https://console.cloud.tencent.com/smsv2) 控制台开通，并充值短信套餐（几分钱一条）。
2. **申请短信签名**：即短信开头【】里的名字，如“拾光商城”。签名需要资质证明（企业营业执照，或个人可用的已备案网站 / 公众号 / 小程序等，以控制台当前要求为准），审核一般 1～2 个工作日。
3. **申请短信模板**：类型选“通知类”（不要选营销类），内容使用下面的示例，审核通过后记下模板 CODE / ID：
   - 阿里云：`您有一笔新的付款待确认：订单尾号${order}，金额${amount}元，请在24小时内登录管理后台处理。`
   - 腾讯云：`您有一笔新的付款待确认：订单尾号{1}，金额{2}元，请在24小时内登录管理后台处理。`（腾讯云还需先创建“短信应用”，获得 SDK AppID）
4. **创建访问密钥**：建议创建一个只有短信权限的子账号（阿里云 RAM 用户授权 `AliyunDysmsFullAccess`；腾讯云子用户授权 `QcloudSMSFullAccess`），使用它的 AccessKey / SecretKey。
5. **填写配置**：在服务器上把 `.env.example` 复制为 `.env`，填写 `SMS_PROVIDER` 和对应的密钥、签名、模板，重启服务。
6. **测试**：管理后台 →「短信通知」→「发送测试短信」。页面会显示配置是否完整、发给哪些号码，以及每条短信的发送结果和失败原因。

说明：

- 默认发给所有**管理员账号的手机号**；也可以用 `SMS_NOTIFY_PHONES=13800000000,13900000000` 指定。
- 短信发送失败不影响买家提交，失败原因会记录在「短信通知」页面。
- 防刷：同一买家每小时最多触发 5 次提醒，全站每天最多发送 100 条（可在 `server/src/config.ts` 调整）。
- 开发环境（未设置 `SMS_PROVIDER`）不会真正发短信，只在服务器日志里打印短信内容。

## 技术栈

- **前端**（`client/`）：React 19、React Router、TypeScript、Vite；手写 CSS，无 UI 库依赖
- **App**（`client/android/`、`client/ios/`）：Capacitor 8，复用同一套前端代码；`.github/workflows/` 云端打包
- **后端**（`server/`）：Express 5、Zod 参数校验、Node.js 内置 `node:sqlite`（无需编译原生模块）
- **测试**：Vitest + Supertest，覆盖账号、购物车、地址、订单状态流转、库存扣减与回滚、越权访问等

## 快速开始

需要 **Node.js 22.22+**。

```bash
npm install
npm run dev
```

- 前端：<http://localhost:5173>（同一局域网内的手机可访问终端里显示的 Network 地址）
- 后端 API：<http://localhost:3001/api>
- 首次启动会自动写入演示数据：
  - 买家演示账号：**13800138000 / 123456**
  - 管理员演示账号：**13900139000 / admin123**（仅在非生产环境自动创建）

### 常用命令

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 同时启动前后端开发服务（热更新） |
| `npm test` | 运行后端 API 测试 |
| `npm run typecheck` | 前后端类型检查 |
| `npm run build` | 构建前后端 |
| `npm start` | 生产模式启动（后端同时托管前端构建产物，端口 3001） |
| `npm run seed` | 删除数据库并重新写入演示数据 |
| `npm run create-admin -- <手机号> <密码>` | 创建管理员，或把已有账号设为管理员并重置密码 |
| `npm run package` | 生成服务器部署包 `release/mall-server-v*.tar.gz`（含依赖，服务器只需装 Node.js） |
| `npm run app:apk` / `npm run app:ios` | 在本机打包 Android / 打开 iOS 工程（需 Android SDK / Mac + Xcode）；推荐用云端打包，见 docs/app.md |

### 生产部署

商城和管理后台是**同一个程序、同一个网址**，需要部署在一台云服务器上，顾客和管理员都通过浏览器或 App 访问。

**推荐使用部署包**：运行 `npm run package` 生成 `release/mall-server-v*.tar.gz`，上传到服务器解压，按包内《部署说明.md》操作即可（服务器上无需构建和安装依赖）。

也可以直接在服务器上用源码部署，完整步骤（购买服务器、域名备案、HTTPS、常驻运行、备份）见 **[docs/deploy.md](docs/deploy.md)**。简要流程：

```bash
npm ci && npm run build
cp .env.example .env        # 填写 JWT_SECRET、短信配置等
npm run create-admin -- 你的手机号 你的管理员密码
npm start                   # 建议用 PM2 常驻运行
```

生产环境不会创建演示管理员，请务必用 `create-admin` 创建自己的管理员账号。

配置项（写在项目根目录的 `.env` 文件中，完整列表见 `.env.example`）：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `3001` | 服务端口 |
| `DB_FILE` | `server/data/mall.db` | SQLite 数据库文件路径 |
| `UPLOAD_DIR` | `server/data/uploads` | 收款码、支付截图的存放目录（请纳入备份） |
| `JWT_SECRET` | 开发用默认值 | 登录令牌签名密钥，**生产环境必须设置** |
| `SMS_PROVIDER` | 开发环境为日志打印，生产环境关闭 | 短信服务：`aliyun` / `tencent` / `none` |
| `SMS_NOTIFY_PHONES` | 所有管理员手机号 | 接收提醒短信的号码，逗号分隔 |

## 目录结构

```
├── client/                 前端（网页版 + App 共用）
│   ├── android/            Android 原生工程（Capacitor）
│   ├── ios/                iOS 原生工程（Capacitor）
│   ├── app.config.json     App 连接的服务器地址
│   ├── capacitor.config.ts App 配置（包名、名称）
│   ├── scripts/app-sync.mjs 构建 App 用前端并同步到原生工程
│   ├── public/             图标、PWA manifest
│   └── src/
│       ├── api.ts          接口封装（自动携带 token，401 时退出登录）
│       ├── types.ts        与后端对应的数据类型
│       ├── router.tsx      路由与登录守卫
│       ├── store/          登录态、购物车角标
│       ├── components/     通用组件（导航栏、标签栏、商品卡片、规格选择、弹窗、Toast…）
│       ├── pages/          页面（admin/ 为管理后台）
│       └── styles.css      全局样式
├── .github/workflows/      云端打包 Android APK / iOS TestFlight
├── scripts/                部署包生成脚本与包内文件（部署说明、PM2、Nginx 示例）
└── server/                 后端
    ├── src/
    │   ├── app.ts          Express 应用（API + 托管前端）
    │   ├── db.ts           表结构与数据库工具
    │   ├── auth.ts         密码哈希（scrypt）、JWT
    │   ├── orders-core.ts  订单序列化与状态流转（买家端、管理端共用）
    │   ├── uploads.ts      图片上传校验（按文件头识别格式）与存取
    │   ├── create-admin.ts 创建管理员命令
    │   ├── sms.ts          短信发送（阿里云 / 腾讯云，自行签名，无需 SDK）
    │   ├── notify.ts       付款凭证提交后的管理员短信提醒、限流与发送记录
    │   ├── routes/         auth / catalog / cart / addresses / favorites / orders / payment / admin
    │   ├── seed.ts         演示数据写入
    │   └── seed-data.ts    演示商品（品牌均为虚构）
    └── test/api.test.ts    API 测试
```

## API 概览

所有接口前缀为 `/api`，金额单位均为**分**。需要登录的接口在请求头携带 `Authorization: Bearer <token>`。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/auth/register`、`/auth/login` | 注册 / 登录，返回 token |
| GET / PATCH | `/auth/me` | 当前用户 / 修改昵称 |
| GET | `/home` | 首页数据 |
| GET | `/categories` | 分类列表 |
| GET | `/products?categoryId=&q=&sort=&page=&pageSize=` | 商品列表 |
| GET | `/products/:id` | 商品详情（含 SKU） |
| GET / POST / DELETE | `/cart` | 购物车 / 加购 / 批量删除 |
| PATCH | `/cart/:id` | 修改数量或勾选 |
| POST | `/cart/select-all` | 全选 / 取消全选 |
| GET / POST / PUT / DELETE | `/addresses[/:id]` | 收货地址 |
| GET / POST / DELETE | `/favorites[/:productId]` | 收藏 |
| POST | `/orders/preview` | 结算预览（校验库存、计算运费） |
| POST | `/orders` | 创建订单（事务内扣减库存） |
| GET | `/orders?status=`、`/orders/:id`、`/orders/stats` | 订单列表 / 详情 / 各状态数量 |
| POST | `/orders/:id/proof` | 提交支付凭证（截图 data URL + 留言） |
| GET | `/orders/:id/proof` | 查看自己提交的截图 |
| POST | `/orders/:id/cancel`、`/orders/:id/confirm` | 取消（仅待付款）/ 确认收货 |
| DELETE | `/orders/:id` | 删除已完成或已取消的订单 |
| GET | `/payment/methods`、`/payment/qrcodes/:method` | 已开通的收款方式 / 收款码图片 |
| GET | `/admin/stats`、`/admin/orders?status=`、`/admin/orders/:id[/proof]` | 管理端：统计 / 订单 / 截图 |
| POST | `/admin/orders/:id/approve`、`/reject`、`/ship` | 管理端：确认收款 / 驳回 / 发货 |
| GET / PUT / DELETE | `/admin/payment-settings[/qrcodes/:method]` | 管理端：收款码设置 |
| GET / POST | `/admin/sms`、`/admin/sms/test` | 管理端：短信配置状态与发送记录 / 发送测试短信 |

订单状态：`pending_payment`（待付款）→ `pending_review`（待确认）→ `pending_shipment`（待发货）→ `shipped`（待收货）→ `completed`（已完成）；待付款可取消为 `cancelled`。

## 上线前还需要做的

接入真实业务前建议补齐：

- **商品管理（最优先）**：目前商品是 40 件演示数据，还没有在后台上架 / 编辑商品、上传商品图片、改库存的功能

- **买家通知**：目前只通知管理员；可再申请模板，在确认收款、驳回、发货时短信通知买家
- **自动收款**：订单量大以后，可申请微信支付 / 支付宝商户号，以支付平台的回调自动确认到账，省去人工核对
- **商家后台**：已有收款确认、发货、收款码、短信；物流单号、数据统计等可继续补充
- **登录安全**：短信验证码登录、登录接口限流
- **App 上架**：国内安卓商店需软件著作权与 App 备案，App Store 需 Apple 开发者账号（见 docs/app.md）
- **数据库**：用户量增长后可迁移到 PostgreSQL / MySQL（SQL 均为标准写法，迁移成本低）
