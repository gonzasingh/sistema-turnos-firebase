import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === 'demo' ? [viteSingleFile()] : [])],
  server: { fs: { allow: ['..'] }, proxy: { '^/api/': 'http://127.0.0.1:3001' } },
  build: {
    outDir: mode === 'demo' ? 'dist-demo' : 'dist',
    target: 'es2022',
    chunkSizeWarningLimit: 800,
    assetsInlineLimit: mode === 'demo' ? 100000000 : 4096
  }
}));
