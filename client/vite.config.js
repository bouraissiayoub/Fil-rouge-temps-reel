import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [vue()],
  server: {
    proxy: {
      '/socket.io': {
        target: `http://localhost:${process.env.SERVER_PORT ?? 3000}`,
        ws: true,
      },
    },
  },
})
