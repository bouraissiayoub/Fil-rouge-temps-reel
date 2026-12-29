import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [vue()],
  server: {
    proxy: {
  '/api': {
    target: 'http://localhost:3000',
    configure: (proxy) => {
      proxy.on('proxyRes', (proxyRes, req, res) => {
        proxyRes.on('error', () => res.end());
        proxyRes.on('aborted', () => res.end());
        proxyRes.on('close', () => { if (!res.writableEnded) res.end(); });
      });
    },
  },
  '/ws': {
  target: 'ws://localhost:3000',
  ws: true,
},
},
  },
})
