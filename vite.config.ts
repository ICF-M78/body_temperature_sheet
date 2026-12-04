import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

const base = '/bts/';
const proxy = {
    [`${base}api`]: {
        target: `http://127.0.0.1:${process.env.BTS_API_PORT ?? '8081'}`,
        rewrite: (path: string) => path.slice(base.length - 1),
    },
};

export default defineConfig({
    base,
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    server: { host: '127.0.0.1', port: 8080, proxy },
    preview: { host: '127.0.0.1', proxy },
    plugins: [vue()],
});
