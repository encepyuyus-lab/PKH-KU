import { defineConfig } from "vite";
export default defineConfig({
  build: {
    rollupOptions: { input: { produksi: "index.html", admin: "admin.html" } },
  },
});
