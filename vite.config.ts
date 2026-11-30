import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { execSync } from 'node:child_process'

const gitShortSha = () => {
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return '';
  }
};

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  const buildId = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) || gitShortSha() || 'local';
  const isNativeBuild = mode === 'native';
  return {
    base: '/',
    plugins: [
      react(),
      VitePWA({
        // Capacitor serves the bundle from the device. A service worker is useful
        // for the web PWA, but unnecessary inside the Android WebView and can
        // interfere with native plugin injection.
        disable: isNativeBuild,
        registerType: 'autoUpdate',
        includeAssets: ['agrocentro.png', 'vite.svg', 'icon-192.svg', 'icon-512.svg', 'icon-192.png', 'icon-512.png'],
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg}'],
          navigateFallback: 'index.html',
          navigateFallbackDenylist: [/^\/api\//],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/.*\.tile\.openstreetmap\.org\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'map-tiles',
                expiration: {
                  maxEntries: 500,
                  maxAgeSeconds: 60 * 60 * 24 * 30, // 30 days
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        manifest: {
          name: 'AgroField Planner',
          short_name: 'AgroField',
          description: 'Registro de visitas comerciales de Agrocentro, con y sin internet.',
          theme_color: '#086840',
          background_color: '#f1f5f2',
          display: 'standalone',
          start_url: '/',
          icons: [
            {
              src: 'icon-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any'
            },
            {
              src: 'icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any'
            },
            {
              src: 'icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable'
            }
          ]
        },
        devOptions: {
          enabled: true
        }
      })
    ],
    define: {
      'process.env.API_KEY': JSON.stringify(env.API_KEY),
      '__APP_BUILD__': JSON.stringify(buildId)
    }
  }
})
