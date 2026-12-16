import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  for (const key of ['FIREBASE_SERVICE_ACCOUNT', 'BLOB_READ_WRITE_TOKEN', 'AVATARS_READ_WRITE_TOKEN']) {
    if (env[key] && !process.env[key]) process.env[key] = env[key];
  }

  return {
  plugins: [
    {
      name: 'local-blob-api',
      apply: 'serve',
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          const path = req.url?.split('?')[0];
          if (path !== '/api/blob-token' && path !== '/api/blob-read' && path !== '/api/lawyer-verification-submit' && path !== '/api/submit-proposal' && path !== '/api/accept-proposal' && path !== '/api/submit-credit-purchase' && path !== '/api/submit-rating' && path !== '/api/delete-account' && path !== '/api/submit-report' && path !== '/api/update-case' && path !== '/api/case-proposals' && path !== '/api/my-proposals' && path !== '/api/update-proposal' && path !== '/api/public-profile' && path !== '/api/search-advocates') return next();
          try {
            let body = '';
            for await (const chunk of req) {
              body += chunk.toString();
              if (body.length > 65536) { res.statusCode = 413; res.end(); return; }
            }
            const handler = (await server.ssrLoadModule(`/api/${path.slice('/api/'.length)}.ts`)).default;
            const requestUrl = new URL(req.url || '/', 'http://localhost');
            const request = Object.assign(req, {
              body: body ? JSON.parse(body) : {},
              query: Object.fromEntries(requestUrl.searchParams.entries()),
            });
            const response = Object.assign(res, {
              status(code: number) { res.statusCode = code; return this; },
              json(data: unknown) { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(data)); return this; }
            });
            await handler(request, response);
          } catch {
            if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Local upload service unavailable.' }));
          }
        });
      },
    },
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.png', 'icon.png', 'logo.png', 'splash-icon.png', 'icon-192.png', 'icon-512.png'],
      manifest: {
        id: '/',
        name: 'Haqooq - Legal Marketplace & Justice Portal',
        short_name: 'Haqooq',
        description: 'Connecting citizens with verified lawyers across Pakistan. Post legal matters, review advocate proposals, and consult in real time.',
        theme_color: '#1A365D',
        background_color: '#0F172A',
        display: 'standalone',
        scope: '/',
        start_url: '/',
        icons: [
          {
            src: '/favicon.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: '/splash-icon.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: '/icon.png',
            sizes: '1024x1024',
            type: 'image/png',
            purpose: 'any'
          }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,json}'],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/firestore\.googleapis\.com\/.*/i,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'firestore-cache',
              expiration: {
                maxEntries: 100,
                maxAgeSeconds: 24 * 60 * 60 // 24 hours
              },
              networkTimeoutSeconds: 5
            }
          },
          {
            urlPattern: /^https:\/\/firebasestorage\.googleapis\.com\/.*/i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'firebase-storage-cache',
              expiration: {
                maxEntries: 150,
                maxAgeSeconds: 7 * 24 * 60 * 60 // 7 days
              }
            }
          }
        ]
      }
    })
  ],
  server: {
    port: 3000,
    host: true
  }
};
});
