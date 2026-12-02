import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      // Proxy para el backend en desarrollo
      '/administradores': {
        target: 'http://localhost:3000',
        changeOrigin: true,
        secure: false,
      },
      '/reclamos': {
        target: 'http://localhost:3000',
        changeOrigin: true,
        secure: false,
        bypass(req) {
          const aceptaHtml =
            typeof req.headers.accept === 'string' &&
            req.headers.accept.includes('text/html')
          const esNavegacion =
            (req.method === 'GET' || req.method === 'HEAD') &&
            /^\/reclamos\/?(?:\?|$)/.test(req.url ?? '')

          if (aceptaHtml && esNavegacion) {
            return '/index.html'
          }
        },
      },
      '/categorias': {
        target: 'http://localhost:3000',
        changeOrigin: true,
        secure: false,
      },
      '/ubicaciones': {
        target: 'http://localhost:3000',
        changeOrigin: true,
        secure: false,
      },
      '/uploads': {
        target: 'http://localhost:3000',
        changeOrigin: true,
        secure: false,
      },
      '/grafana': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true,
        secure: false,
        ws: true,
      },
    },
  },
})
