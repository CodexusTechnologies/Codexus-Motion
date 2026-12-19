import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * One code base, every platform.
 * Relative base so the same build runs inside Electron (file://), Capacitor (Android and iOS) and the web.
 * `vite build --mode harmony` writes a single classic script bundle into the HarmonyOS project,
 * because ArkWeb loads it from local rawfile resources.
 */
const classicScript = (): Plugin => ({
  name: 'codexus-classic-script',
  enforce: 'post',
  transformIndexHtml(html) {
    return html.replace(/<script type="module" crossorigin/g, '<script defer').replace(/<link rel="stylesheet" crossorigin/g, '<link rel="stylesheet"');
  },
});

export default defineConfig(({ mode }) => {
  const harmony = mode === 'harmony';
  return {
    base: './',
    plugins: [react(), ...(harmony ? [classicScript()] : [])],
    build: {
      outDir: harmony ? 'harmonyos/entry/src/main/resources/rawfile/www' : 'dist',
      emptyOutDir: true,
      target: 'es2020',
      sourcemap: false,
      modulePreload: harmony ? false : undefined,
      rollupOptions: harmony ? { output: { format: 'iife', inlineDynamicImports: true } } : undefined,
    },
    server: { port: 5173 },
  };
});
