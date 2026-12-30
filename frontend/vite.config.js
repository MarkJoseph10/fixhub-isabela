import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173
  },
  build: {
    // Vendor code changes rarely; splitting it out lets returning
    // visitors reuse the cached React/router/axios chunk when only
    // FixHub pages change.
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ["react", "react-dom", "react-router-dom"],
          http: ["axios"]
        }
      }
    }
  }
});
