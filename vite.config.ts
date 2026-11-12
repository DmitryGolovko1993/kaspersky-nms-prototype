import { defineConfig } from 'vite';
export default defineConfig({ css:{preprocessorOptions:{less:{math:'always',relativeUrls:true,javascriptEnabled:true}}}, build: { outDir: 'dist', target: 'es2022' }, server: { host: '127.0.0.1', proxy: { '/api': 'http://127.0.0.1:4173' } } });
