import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const frontendPort = Number(process.env.SP_FRONTEND_PORT) || 5173
const backendPort = Number(process.env.SP_BACKEND_PORT) || 8080

const shared = {
  port: frontendPort,
  strictPort: true,
  allowedHosts: ['sp-tracking.natt-server.online', 'sp-system.natt-server.online'],
  proxy: {
    '/api': {
      target: `http://127.0.0.1:${backendPort}`,
      changeOrigin: true,
      rewrite: (path) => path.replace(/^\/api/, ''),
    },
  },
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
  ],
  server: shared,
  preview: shared,
})
