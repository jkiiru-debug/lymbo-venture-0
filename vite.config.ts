import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const __dirname =
  typeof import.meta.dirname !== 'undefined'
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
      minify: 'oxc' as const,
      target: 'es2020',
      rolldownOptions: {
        output: {
          comments: {
            legal: false,
          },
          codeSplitting: {
            groups: [
              {
                name: 'vendor-react',
                test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
                priority: 30,
              },
              {
                name: 'vendor-three',
                test: /node_modules[\\/]three[\\/]/,
                priority: 28,
              },
              {
                name: 'vendor-charts',
                test: /node_modules[\\/](recharts|d3-[^\\/]+|victory-vendor)[\\/]/,
                priority: 24,
              },
              {
                name: 'vendor-icons',
                test: /node_modules[\\/]lucide-react[\\/]/,
                priority: 15,
              },
            ],
          },
        },
      },
    },
    optimizeDeps: {
      entries: ['index.html', 'src/main.tsx'],
    },
    server: {
      port,
      host,
      strictPort: false,
      allowedHosts: true as const,
      hmr: isHmrDisabled ? (false as const) : { overlay: true },
      ws: isHmrDisabled
        ? (false as const)
        : {
            host,
          },
      watch: isHmrDisabled
        ? null
        : {
            ignored: ['**/data/**', '**/node_modules/**', '**/.git/**', '**/exports/**'],
          },
    },
  };
});
