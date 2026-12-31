import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import config from './config.json' with { type: 'json' }

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const url = new URL(env.VITE_SITE_URL || config.site)
  return {
    base: url.pathname.replace(/\/?$/, '/'),
    plugins: [react()],
    build: { target: 'safari15.4' }
  }
})
