import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const src = fileURLToPath(new URL('./src', import.meta.url));
const contract = fileURLToPath(new URL('../packages/contract', import.meta.url));
const DEBUG_TOKEN = 'VITE_APPCHECK_DEBUG_TOKEN';

/**
 * Release builds must never ship an App Check debug token: `import.meta.env` is inlined as a whole
 * object, so a token in .env.local would land in the bundle. Fails the build if it ever does.
 */
function noDebugToken(token: string): Plugin {
  return {
    name: 'kpakam:no-app-check-debug-token',
    apply: 'build',
    generateBundle(_options, bundle) {
      if (token === '') return;
      for (const file of Object.values(bundle)) {
        const text = file.type === 'chunk' ? file.code : typeof file.source === 'string' ? file.source : '';
        if (text.includes(token)) this.error(`${file.fileName} contains the App Check debug token. Release builds must not.`);
      }
    },
  };
}

export default defineConfig(({ command, mode }) => {
  const release = command === 'build' && mode !== 'development' && mode !== 'e2e';
  const token = loadEnv(mode, process.cwd(), 'VITE_')[DEBUG_TOKEN] ?? '';
  // Values already in process.env win over .env files, so this blanks the token for release builds.
  if (release) process.env[DEBUG_TOKEN] = '';
  return config(release ? token : '');
});

function config(leakedToken: string) {
  return {
    resolve: {
      alias: { '@': src, '@contract': contract },
    },
    server: { fs: { allow: ['..'] } },
    build: {
      target: 'es2023',
      sourcemap: true,
      manifest: true,
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'prompt',
        injectRegister: false,
        includeAssets: ['favicon.svg', 'favicon.ico', 'icons/*.png', 'fonts/*.woff2'],
        manifest: {
          name: 'Kpakam — sales and debt book',
          short_name: 'Kpakam',
          description: 'Record sales, expenses, and who owes you, in one sentence. Works offline.',
          theme_color: '#f5f3ee',
          background_color: '#f5f3ee',
          display: 'standalone',
          start_url: '/',
          scope: '/',
          lang: 'en-NG',
          categories: ['business', 'finance', 'productivity'],
          icons: [
            { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,woff2,webmanifest}'],
          navigateFallback: '/index.html',
          cleanupOutdatedCaches: true,
          runtimeCaching: [],
        },
        devOptions: { enabled: false },
      }),
      noDebugToken(leakedToken),
    ],
  };
}
