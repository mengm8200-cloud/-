# 拾光商城 🛍️

一个移动端优先的全栈商城 App：React 前端 + Node.js 后端 + SQLite 数据库，开箱即用，自带演示数据。

可直接在手机浏览器中使用，也支持“添加到主屏幕”以 App 形式打开（PWA）。

![拾光商城截图：首页、商品详情、规格选择、购物车、收银台、订单列表](docs/screenshots/overview.png)

## 功能

| 模块 | 功能 |
| --- | --- |
| 首页 | 轮播 Banner、分类入口、热销榜单、新品首发、“猜你喜欢”无限加载 |
| 分类 | 左侧分类导航 + 右侧商品列表，支持综合 / 销量 / 价格 / 新品排序 |
| 搜索 | 热门搜索、搜索历史、关键词（标题 / 副标题 / 分类名）检索与排序 |
| 商品详情 | 多图轮播、多规格 SKU 选择（自动禁用售罄组合）、商品参数、收藏 |
| 购物车 | 勾选 / 全选、修改数量（校验库存）、批量删除、失效商品、包邮提示 |
| 下单 | 结算确认、收货地址选择、运费计算（满 99 包邮）、订单备注 |
| 支付 | 收银台（30 分钟支付倒计时，超时自动取消并释放库存）、模拟支付 |
| 订单 | 全部 / 待付款 / 待发货 / 待收货 / 已完成；取消、模拟发货、确认收货、删除、再次购买 |
| 我的 | 登录注册、订单角标、收藏、收货地址管理、修改昵称、退出登录 |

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
- 首次启动会自动写入演示数据，演示账号：**13800138000 / 123456**

### 常用命令

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 同时启动前后端开发服务（热更新） |
| `npm test` | 运行后端 API 测试 |
| `npm run typecheck` | 前后端类型检查 |
| `npm run build` | 构建前后端 |
| `npm start` | 生产模式启动（后端同时托管前端构建产物，端口 3001） |
| `npm run seed` | 删除数据库并重新写入演示数据 |

### 生产部署

```bash
npm install
npm run build
JWT_SECRET=请换成随机长字符串 NODE_ENV=production npm start
```

环境变量：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `3001` | 服务端口 |
| `DB_FILE` | `server/data/mall.db` | SQLite 数据库文件路径 |
| `JWT_SECRET` | 开发用默认值 | 登录令牌签名密钥，**生产环境必须设置** |
| `DEMO_MODE` | 开启 | 设为 `false` 关闭“模拟发货”接口 |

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
│       ├── pages/          页面
│       └── styles.css      全局样式
└── server/                 后端
    ├── src/
    │   ├── app.ts          Express 应用（API + 托管前端）
    │   ├── db.ts           表结构与数据库工具
    │   ├── auth.ts         密码哈希（scrypt）、JWT
    │   ├── routes/         auth / catalog / cart / addresses / favorites / orders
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
| POST | `/orders/:id/pay`、`/cancel`、`/ship`、`/confirm` | 支付 / 取消 / 模拟发货 / 确认收货 |
| DELETE | `/orders/:id` | 删除已完成或已取消的订单 |

订单状态：`pending_payment`（待付款）→ `pending_shipment`（待发货）→ `shipped`（待收货）→ `completed`（已完成），待付款可取消为 `cancelled`。

## 上线前还需要做的

这是一个可运行的完整演示，接入真实业务前建议补齐：

- **支付**：目前为模拟支付。接入微信支付 / 支付宝时，应在服务端下单并以**支付回调**为准更新订单状态，而不是由前端直接调用 `/pay`
- **商品图片**：目前由后端按 emoji 生成 SVG 占位图，替换为对象存储 / CDN 上的真实图片即可（`products` 表增加图片字段）
- **商家后台**：商品上下架、库存管理、发货（替代演示用的“模拟发货”接口）
- **登录安全**：短信验证码登录、登录接口限流
- **原生 App**：如需上架应用商店，可用 Capacitor 将前端打包为 iOS / Android 应用
- **数据库**：用户量增长后可迁移到 PostgreSQL / MySQL（SQL 均为标准写法，迁移成本低）
