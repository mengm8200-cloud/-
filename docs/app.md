# 手机 App（Android / iOS）

App 使用 [Capacitor](https://capacitorjs.com/) 把商城前端打包成原生应用：界面与网页版完全一致，安装在手机上，通过 HTTPS 连接你部署好的服务器（数据、收款码、订单都在服务器上，App 只是客户端）。

```
手机 App（界面打包在安装包内） ──HTTPS──►  你的服务器（https://你的域名）
手机浏览器 / 管理后台          ──HTTPS──►        同一台服务器
```

## 前提

1. **服务器已部署并开启 HTTPS**（见部署包内《部署说明.md》）。App 只能连接 `https://` 地址。
2. 打包 Android 需要：Node.js 22.22+、JDK 21、Android SDK（安装 [Android Studio](https://developer.android.com/studio) 会一并装好，或只装命令行工具）。
3. 打包 iOS 需要：一台 Mac + Xcode，以及 Apple 开发者账号（99 美元 / 年）才能安装到他人手机或上架 App Store。

## 打包 Android 安装包（APK）

```bash
npm install

# 1. 生成正式签名密钥（只需一次，务必妥善备份！丢失后无法给已安装的用户推送升级）
keytool -genkeypair -v -keystore client/android/mall-release.jks -alias mall \
  -keyalg RSA -keysize 2048 -validity 36500

# 2. 告诉构建脚本密钥在哪里（该文件已被 .gitignore 忽略，不要提交）
cat > client/android/keystore.properties <<'EOF'
storeFile=mall-release.jks
storePassword=你设置的密钥库密码
keyAlias=mall
keyPassword=你设置的密钥密码
EOF

# 3. 指定服务器地址并打包（命令行打包需先设置 Android SDK 路径；用 Android Studio 打开过项目则会自动生成 local.properties）
export ANDROID_HOME=$HOME/Android/Sdk
APP_SERVER_URL=https://你的域名 npm run app:apk
```

完成后安装包在 `client/android/app/build/outputs/apk/release/app-release.apk`，发到手机上即可安装（首次安装需在手机设置中允许“安装未知来源应用”）。

- 没有配置 `keystore.properties` 时会使用调试签名，安装包可以安装测试，但不能上架，也无法覆盖升级正式签名的版本。
- 换服务器域名后需要重新打包。
- 修改版本号：`client/android/app/build.gradle` 中的 `versionCode`（每次发布 +1）和 `versionName`。
- 用 Android Studio 打开：`APP_SERVER_URL=https://你的域名 npm run app:sync` 后，用 Android Studio 打开 `client/android` 目录。

## iOS

在 Mac 上执行：

```bash
npm install
cd client && npm install -D @capacitor/ios@^8 && npx cap add ios
APP_SERVER_URL=https://你的域名 npm run app:sync && npx cap sync ios
npx cap open ios      # 用 Xcode 打开，选择开发者账号签名后运行 / 归档上架
```

## 上架应用商店需要注意

- **国内安卓应用商店**（华为、小米、OPPO、vivo、应用宝等）：通常需要**软件著作权证书**，并完成工信部的 **App 备案**（在云服务商处与域名备案类似的流程），以及隐私政策页面。
- **App Store**：需要 Apple 开发者账号；只是把网页“套壳”的应用可能被拒，建议在描述中突出商城功能。
- 不上架也可以：直接把 APK 放在你的网站上供下载安装（安卓），iPhone 用户使用 Safari 打开网址并“添加到主屏幕”。

## App 与网页版的差异

| 项目 | 网页版 | App |
| --- | --- | --- |
| 收款码 | 可点“保存收款码”下载图片 | 提示用户截屏后在微信 / 支付宝“扫一扫”里从相册识别 |
| 返回 | 浏览器返回 | 安卓返回键：先关闭弹窗，再返回上一页，第一页时退出 App |
| 上传截图 | 选择文件 | 调起系统相册 / 文件选择 |
