/** 手机 App（Capacitor）专属的初始化，网页版不会执行 */
import { Capacitor } from '@capacitor/core';

export const isApp = Capacitor.isNativePlatform();

export async function setupNativeApp() {
  if (!isApp) return;
  const { App } = await import('@capacitor/app');

  // 安卓返回键：先关闭弹窗 / 大图，再返回上一页，已在第一页则退出 App
  await App.addListener('backButton', ({ canGoBack }) => {
    if (document.querySelector('.image-viewer, .mask')) {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    } else if (canGoBack) {
      window.history.back();
    } else {
      void App.exitApp();
    }
  });
}
