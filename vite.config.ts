import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// BASE_PATH permite publicar numa subpasta (ex.: GitHub Pages em /meu-treino/).
const base = process.env.BASE_PATH ?? '/';
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

/**
 * Abertura do app (index.html): o logo do menu (o mesmo desenho de AppLogo.tsx) e a fonte do nome
 * (Bebas Neue, só as letras latinas) entram no próprio HTML, para a abertura aparecer na hora, sem internet.
 */
function splashAssets(): Plugin {
  return {
    name: 'splash-assets',
    transformIndexHtml(html) {
      const logo = readFileSync(new URL('./src/components/AppLogo.tsx', import.meta.url), 'utf8');
      const shapes = /const SHAPES = '([^']*)'/.exec(logo)?.[1] ?? '';
      const font = readFileSync(new URL('./node_modules/@fontsource/bebas-neue/files/bebas-neue-latin-400-normal.woff2', import.meta.url)).toString('base64');
      const svg = `<svg class="mark" viewBox="12 14 216 216"><defs><mask id="splash-logo" maskUnits="userSpaceOnUse" x="0" y="0" width="240" height="240"><rect width="240" height="240" fill="#000"/><g fill="#fff">${shapes}</g></mask></defs><rect width="240" height="240" fill="currentColor" mask="url(#splash-logo)"/></svg>`;
      return html.replace('<!--splash-logo-->', svg).replace('__SPLASH_FONT__', `data:font/woff2;base64,${font}`);
    },
  };
}

export default defineConfig({
  base,
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [
    splashAssets(),
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'apple-touch-icon-180x180.png', 'icon.svg'],
      manifest: {
        name: 'Meu Treino',
        short_name: 'Meu Treino',
        description: 'Seus treinos, cargas e progresso num só lugar.',
        lang: 'pt-BR',
        start_url: '.',
        scope: '.',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#000000',
        theme_color: '#000000',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Avisos de fim do descanso (notificações): public/push-sw.js.
        importScripts: ['push-sw.js'],
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        runtimeCaching: [
          {
            urlPattern: ({ url }) =>
              url.hostname === 'static.exercisedb.dev' || url.hostname === 'raw.githubusercontent.com',
            handler: 'CacheFirst',
            options: {
              cacheName: 'midia-exercicios',
              expiration: { maxEntries: 600, maxAgeSeconds: 60 * 60 * 24 * 180 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
});
