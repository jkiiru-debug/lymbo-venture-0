import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig } from 'vite';

const __dirname = typeof import.meta.dirname !== 'undefined'
  ? import.meta.dirname
  : path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(() => {
  const isHmrDisabled = process.env.DISABLE_HMR !== 'false';
  const host = '0.0.0.0';
  const port = 3000;

  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      sourcemap: false,
      minify: 'esbuild' as const,
      target: 'es2020',
    },
    esbuild: {
      legalComments: 'none' as const,
    },
    optimizeDeps: {
      entries: ['index.html', 'src/main.tsx'],
    },
    server: {
      port,
      host,
      strictPort: false,
      allowedHosts: true as const,
      // In Vite 8, `hmr: false` alone does not disable `server.ws`, which can
      // still bind a standalone WebSocket server on port 24678 in middleware mode.
      hmr: isHmrDisabled ? (false as const) : { overlay: true },
      ws: isHmrDisabled
        ? (false as const)
        : {
            host,
          },
      // Disable file watching when HMR/WS is off; otherwise ignore SQLite WAL writes.
      watch: isHmrDisabled
        ? null
        : {
            ignored: ['**/data/**', '**/node_modules/**', '**/.git/**'],
          },
    },
  };
});
