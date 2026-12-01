# 手机 App（Android + iOS）

App 使用 [Capacitor](https://capacitorjs.com/) 把商城前端打包成原生应用，Android 与 iOS 共用同一套代码，界面与网页版一致。App 通过 HTTPS 连接你部署好的服务器，数据、收款码、订单都在服务器上。

```
Android App ─┐
iOS App     ─┼──HTTPS──►  你的服务器（https://你的域名）
手机浏览器   ─┘            （商城 + 管理后台）
```

<img src="screenshots/app/ios-home.jpg" alt="iOS 模拟器中运行的拾光商城" width="260" align="right">

**不需要自己的 Mac 或安卓开发环境**：仓库里配置了 GitHub Actions 云端打包，推送代码后自动构建：

| 平台 | 工作流 | 产物 |
| --- | --- | --- |
| Android | `.github/workflows/app-android.yml` | APK 安装包（在运行页面的 Artifacts 下载） |
| iOS | `.github/workflows/app-ios.yml` | 上传到 TestFlight（配置 Apple 账号后）；每次构建还会在 iPhone 模拟器中运行 App 并截图到 `docs/screenshots/app/`（右图） |

## 第 1 步：填写服务器地址（两个平台共用）

服务器部署好并开启 HTTPS 后，把地址填到 `client/app.config.json`：

```json
{
  "serverUrl": "https://你的域名"
}
```

提交后云端会重新打包。没填地址时打出来的是“测试包”，只用于检查能否编译，装上后无法使用。

也可以不改文件：在 GitHub 仓库的 Actions 页面选择 “App · Android” 或 “App · iOS” → Run workflow，在 `server_url` 里填地址。

## Android

### 下载安装包

GitHub 仓库 → Actions → “App · Android” → 打开最新一次运行 → 页面底部 **Artifacts** 下载 `shiguang-mall-android-v*.apk`（解压 zip 得到 APK），发到手机安装即可（首次安装需允许“安装未知来源应用”）。

### 正式签名（发布前必须配置）

签名决定了 App 的“身份”：以后发布的新版本必须用同一个密钥签名，用户才能直接覆盖升级。**密钥丢失将无法再给已安装的用户推送升级，务必备份。**

1. 生成密钥（任意装有 JDK 的电脑上执行，按提示设置密码）：
   ```bash
   keytool -genkeypair -v -keystore mall-release.jks -alias mall -keyalg RSA -keysize 2048 -validity 36500
   ```
2. 转成 base64：`base64 -w0 mall-release.jks`（macOS：`base64 -i mall-release.jks`）
3. GitHub 仓库 → Settings → Secrets and variables → Actions → New repository secret，添加：

| Secret | 内容 |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | 第 2 步输出的 base64 文本 |
| `ANDROID_KEYSTORE_PASSWORD` | 密钥库密码 |
| `ANDROID_KEY_ALIAS` | `mall` |
| `ANDROID_KEY_PASSWORD` | 密钥密码 |

未配置时使用调试签名，能安装测试，但不能上架，也不能覆盖升级正式签名的版本。

### 发布渠道

- **直接分发**：把 APK 放到你的网站或发给顾客下载安装，无需审核。
- **国内应用商店**（华为、小米、OPPO、vivo、应用宝等）：一般需要**软件著作权证书**、**App 备案**（工信部要求，在云服务商处办理，流程类似域名备案）和隐私政策页面。

## iOS

iPhone 上安装 App 必须经过苹果签名，需要你的 **Apple 开发者账号**。

### 一次性准备

1. **加入 Apple Developer Program**（个人或公司，99 美元 / 年）：<https://developer.apple.com/programs/>
2. **在 App Store Connect 创建 App**：<https://appstoreconnect.apple.com> → App → “+” 新建 App，平台 iOS，名称“拾光商城”（若被占用可换名），**套装 ID 选择 `com.shiguang.mall`**（列表里没有时，先在开发者网站 Identifiers 中注册这个 ID），SKU 随意填写。
3. **创建 API 密钥**：App Store Connect → 用户和访问 → 集成 → App Store Connect API → 团队密钥 → 生成，访问权限选 **管理（Admin）**。记下 **Issuer ID** 和 **密钥 ID**，并下载 `AuthKey_XXXXXXXXXX.p8`（只能下载一次）。
4. **查团队 ID**：<https://developer.apple.com/account> → 会员资格详细信息 → 团队 ID（10 位）。
5. GitHub 仓库 → Settings → Secrets and variables → Actions，添加：

| Secret | 内容 |
| --- | --- |
| `ASC_KEY_ID` | 密钥 ID |
| `ASC_ISSUER_ID` | Issuer ID |
| `ASC_PRIVATE_KEY` | `.p8` 文件的完整内容（用文本编辑器打开后全部复制） |
| `APPLE_TEAM_ID` | 团队 ID |

### 安装测试与上架

配置完成并填写服务器地址后，每次构建会自动上传到 **TestFlight**（App Store Connect → TestFlight，处理约 10～30 分钟）。在 TestFlight 中添加测试员，测试员在 iPhone 上安装 “TestFlight” App 即可安装拾光商城。

测试没问题后，在 App Store Connect 填写 App 介绍、截图、隐私政策网址等，选择构建版本提交审核。在中国大陆的 App Store 上架还需要填写 **App 备案号**。

> 关于付款：App 内销售的是实物商品，按 App Store 审核规则可以使用 App 外的付款方式（扫码转账），不需要接入苹果内购。

## 在自己电脑上打包（可选）

- Android：安装 Android Studio，然后执行 `npm install && npm run app:sync`，用 Android Studio 打开 `client/android`；或配置好 `ANDROID_HOME` 后执行 `npm run app:apk`。
- iOS：在 Mac 上安装 Xcode，执行 `npm install && npm run app:ios`，会自动打开 Xcode 项目，选择开发者账号签名后运行或归档。

## App 与网页版的差异

| 项目 | 网页版 | App |
| --- | --- | --- |
| 收款码 | 可点“保存收款码”下载图片 | 提示截屏后在微信 / 支付宝“扫一扫”里从相册识别 |
| 返回 | 浏览器返回 | 安卓返回键：先关闭弹窗，再返回上一页，第一页时退出 App |
| 上传截图 | 选择文件 | 调起系统相册 / 相机 |
| 修改应用名称、包名、版本号 | — | 名称与包名见 `client/capacitor.config.ts`（包名发布后不可更改）；版本号见 `client/android/app/build.gradle` 和 iOS 工程的 `MARKETING_VERSION` |
