import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // This config file runs in Node and lacks the VITE_ prefix, so the key
  // stays server-side.
  const env = loadEnv(mode, process.cwd(), '')

  return {
    plugins: [react()],
    server: {
      // Mirrors functions/api/[[path]].js so the frontend calls "/api/..." in
      // development and production alike. The Function is the real thing in
      // production; this is its development stand-in. Routes are not
      // allowlisted here — the backend's own auth and the Function's ALLOWED
      // list are what gate public access.
      proxy: {
        '/api': {
          target: env.API_BASE_URL ?? 'http://localhost:3001',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api/, ''),
          headers: {
            authorization: `Bearer ${env.API_KEYS ?? ''}`,
          },
        },
      },
    },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: './tests/setup.js',
    },
  }
})
