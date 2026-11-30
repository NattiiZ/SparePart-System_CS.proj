import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// ตั้งค่าเดียวกันทั้ง dev (vite) และ production (vite preview หลัง vite build)
const shared = {
  port: 5173,
  strictPort: true,
  allowedHosts: ['sp-tracking.natt-server.online'],
  // เรียก backend ผ่าน /api เพื่อให้ใช้ได้ทั้ง localhost และผ่าน Cloudflare Tunnel
  proxy: {
    '/api': {
      target: 'http://127.0.0.1:8080',
      changeOrigin: true,
      rewrite: (path) => path.replace(/^\/api/, ''),
    },
  },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
  ],
  server: shared,
  preview: shared,
})
