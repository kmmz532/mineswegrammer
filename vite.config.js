
import { defineConfig } from 'vite';

export default defineConfig({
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
