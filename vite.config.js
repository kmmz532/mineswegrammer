
import { defineConfig } from 'vite';

export default defineConfig({
    base: '/mineswegrammer/',
    optimizeDeps: {
        exclude: ['browsercc']
    },

    server: {
        watch: {
            usePolling: true,
            interval: 1000
        }
    }
});
