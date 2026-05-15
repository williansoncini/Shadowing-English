import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: "./src/test/setup.ts",
    css: true,
    coverage: {
      provider: "v8",
      reporter: ["text", "html"],
      include: [
        "src/pages/**/*.tsx",
        "src/components/DocumentList/**/*.tsx",
        "src/components/Upload/**/*.tsx",
        "src/components/Writing/**/*.tsx",
        "src/components/WordPopover/**/*.tsx",
      ],
      thresholds: {
        statements: 65,
        branches: 60,
        functions: 60,
        lines: 70,
      },
    },
  },
  server: {
    host: "0.0.0.0",
    port: 5173,
    watch: {
      usePolling: true,
      interval: 300,
    },
    hmr: {
      clientPort: 5173,
    },
    proxy: {
      "/api": {
        target: "http://api:8000",
        changeOrigin: true,
      },
    },
  },
});
