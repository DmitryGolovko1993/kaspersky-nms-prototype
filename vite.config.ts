import { defineConfig } from 'vite';
export default defineConfig({ build: { outDir: 'dist', target: 'es2022' }, server: { host: '127.0.0.1', proxy: { '/api': 'http://127.0.0.1:4173' } } });
