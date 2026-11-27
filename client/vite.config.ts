import path from "path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    fs: {
      allow: [path.resolve(__dirname, "..")],
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          pixi: ["pixi.js"],
          vendor: [
            "react",
            "react-dom",
            "colyseus.js",
            "howler",
            "matter-js",
            "peerjs",
          ],
        },
      },
    },
  },
});
