import { defineConfig } from "vite";

// Three.js is the bulk of the bundle; keeping it in its own file lets it cache separately from the app code.
export default defineConfig({
  build: {
    chunkSizeWarningLimit: 700,
    rollupOptions: { output: { manualChunks: (id) => (id.includes("node_modules/three/") ? "three" : undefined) } },
  },
});
