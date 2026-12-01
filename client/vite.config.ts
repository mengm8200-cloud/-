import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const api = { '/api': process.env.API_TARGET ?? 'http://localhost:3001' };

export default defineConfig({
  plugins: [react()],
  // host: true 便于同一局域网内的手机直接访问开发服务器
  server: { host: true, port: 5173, proxy: api },
  preview: { host: true, port: 4173, proxy: api },
});
