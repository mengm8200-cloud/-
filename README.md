# 拾光商城 🛍️

一个移动端优先的全栈商城 App：React 前端 + Node.js 后端 + SQLite 数据库，开箱即用，自带演示数据。

可直接在手机浏览器中使用，也支持“添加到主屏幕”以 App 形式打开（PWA）。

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
| 管理后台 | 待确认收款列表（显示剩余确认时间，超 24 小时标红）、查看截图与留言、确认收款 / 驳回、发货、收款码设置 |

## 收款流程（收款码 + 人工确认）

```
买家下单 ──► 待付款 ──扫码付款，上传截图并留言──► 待确认 ──管理员确认收款──► 待发货（购买成功）──► 待收货 ──► 已完成
              │                                    │
              │ 30 分钟未提交凭证                   │ 管理员驳回（填写原因）
              ▼                                    ▼
            已取消（自动释放库存）              回到待付款，买家 24 小时内可重新提交，超时自动取消
```

1. **上传收款码**：用管理员账号登录 →「我的」→「管理后台」→ 右上角「收款码」，上传你的微信 / 支付宝收款码（支持 PNG / JPG / WebP）。
2. **买家付款**：收银台展示收款码和应付金额，买家扫码付款后上传支付成功截图、填写留言（选填），提交后订单变为“待确认”。
3. **管理员确认**：管理后台按提交时间列出待确认的订单，显示买家、应收金额、截图和留言，以及距 24 小时时限的剩余时间。核对到账后点「确认收款」，订单变为“待发货”，即购买成功；未到账可「驳回」并填写原因。
4. 已提交凭证的订单**不会被系统自动取消**（买家可能已经付款），超过 24 小时未处理的会在后台标红提醒。

支付截图属于隐私信息：只有下单的买家本人和管理员能查看，且不会被浏览器缓存。

## 技术栈

- **前端**（`client/`）：React 19、React Router、TypeScript、Vite；手写 CSS，无 UI 库依赖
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

### 生产部署

```bash
npm install
npm run build
NODE_ENV=production npm run create-admin -- 你的手机号 你的管理员密码
JWT_SECRET=请换成随机长字符串 NODE_ENV=production npm start
```

生产环境不会创建演示管理员，请务必用 `create-admin` 创建自己的管理员账号。

环境变量：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `3001` | 服务端口 |
| `DB_FILE` | `server/data/mall.db` | SQLite 数据库文件路径 |
| `UPLOAD_DIR` | `server/data/uploads` | 收款码、支付截图的存放目录（请纳入备份） |
| `JWT_SECRET` | 开发用默认值 | 登录令牌签名密钥，**生产环境必须设置** |

## 目录结构

```
├── client/                 前端
│   ├── public/             图标、PWA manifest
│   └── src/
│       ├── api.ts          接口封装（自动携带 token，401 时退出登录）
│       ├── types.ts        与后端对应的数据类型
│       ├── router.tsx      路由与登录守卫
│       ├── store/          登录态、购物车角标
│       ├── components/     通用组件（导航栏、标签栏、商品卡片、规格选择、弹窗、Toast…）
│       ├── pages/          页面（admin/ 为管理后台）
│       └── styles.css      全局样式
└── server/                 后端
    ├── src/
    │   ├── app.ts          Express 应用（API + 托管前端）
    │   ├── db.ts           表结构与数据库工具
    │   ├── auth.ts         密码哈希（scrypt）、JWT
    │   ├── orders-core.ts  订单序列化与状态流转（买家端、管理端共用）
    │   ├── uploads.ts      图片上传校验（按文件头识别格式）与存取
    │   ├── create-admin.ts 创建管理员命令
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

订单状态：`pending_payment`（待付款）→ `pending_review`（待确认）→ `pending_shipment`（待发货）→ `shipped`（待收货）→ `completed`（已完成）；待付款可取消为 `cancelled`。

## 上线前还需要做的

这是一个可运行的完整演示，接入真实业务前建议补齐：

- **到账通知**：目前靠管理员打开后台查看待确认订单，可以接入短信 / 企业微信 / 邮件通知，买家提交凭证后第一时间提醒管理员
- **自动收款**：订单量大以后，可申请微信支付 / 支付宝商户号，以支付平台的回调自动确认到账，省去人工核对
- **商品图片**：目前由后端按 emoji 生成 SVG 占位图，替换为对象存储 / CDN 上的真实图片即可（`products` 表增加图片字段）
- **商家后台**：已有收款确认与发货；商品上下架、库存管理、物流单号等可继续补充
- **登录安全**：短信验证码登录、登录接口限流
- **原生 App**：如需上架应用商店，可用 Capacitor 将前端打包为 iOS / Android 应用
- **数据库**：用户量增长后可迁移到 PostgreSQL / MySQL（SQL 均为标准写法，迁移成本低）
