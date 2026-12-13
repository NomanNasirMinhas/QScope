import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Keep the browser on one origin. The QASM fixtures live alongside the backend.
const proxy = { '/api': process.env.QSCOPE_API || 'http://127.0.0.1:8000' }
export default defineConfig({
  plugins: [react()],
  build: { outDir: 'dist/client' },
  server: { host: '127.0.0.1', proxy, fs: { allow: ['.', '../examples'] } },
  preview: { host: '127.0.0.1', proxy },
})
