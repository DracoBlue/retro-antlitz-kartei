import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Relative base so the build works at any path — GitHub Pages serves project
// sites under /<repo>/, local preview under /.
export default defineConfig({
  base: "./",
  plugins: [react()],
  build: {
    rollupOptions: {
      // Multi-page: the editor (index) and the talking-head scene demo.
      input: {
        main: "index.html",
        scene: "scene.html",
      },
    },
  },
});
