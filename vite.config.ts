import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  // Preserve PDF.js standard font filenames and both licenses in dev and dist.
  publicDir: 'node_modules/pdfjs-dist/standard_fonts',
  plugins: [react(), tailwindcss()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    watch: {
      ignored: ['**/src-tauri/**'],
    },
  },
  envPrefix: ['VITE_', 'TAURI_'],
  build: {
    target: 'es2022',
    // Fontkit is a single ~700 kB module, loaded only for export.
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      output: {
        manualChunks(id) {
          // Keep React's shared CommonJS helper out of the lazy export bundle.
          if (id.includes('commonjsHelpers.js')) return 'commonjs';
          if (id.includes('/node_modules/@pdf-lib/fontkit/')) return 'fontkit';
          if (id.includes('/node_modules/pdfjs-dist/') && !id.includes('?url')) return 'pdfjs';
        },
      },
    },
    minify: !process.env.TAURI_DEBUG ? 'esbuild' : false,
    sourcemap: !!process.env.TAURI_DEBUG,
  },
});
