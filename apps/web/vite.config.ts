import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwind()],
  server: { host: true, port: 5173, allowedHosts: true, watch: process.env.CHOKIDAR_USEPOLLING ? { usePolling: true, interval: 300 } : undefined, proxy: { "/ws": { target: "ws://localhost:3000", ws: true }, "/api": "http://localhost:3000" } },
  build: { outDir: "dist" },
});
