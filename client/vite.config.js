import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  base: "/app/",
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      "/app/api": {
        target: "http://127.0.0.1:4300",
        changeOrigin: true,
      },
    },
  },
});
