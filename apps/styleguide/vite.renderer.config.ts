// Build and preview server of the game's renderer for the screenshot tests (ROADMAP M3.15,
// ADR 0125). It builds apps/ui/index.html like the renderer part of the desktop app's build
// (apps/desktop/electron.vite.config.ts): the same root, entry and React plugin, so the tests see
// the bundle and the strict Content Security Policy that the app ships. The output goes to this
// workspace's out/ folder, never to apps/desktop/out; nothing here is part of the app.
import { resolve } from "node:path";

import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/** The port of the preview server of the built renderer; the screenshot tests use it, too. */
export const RENDERER_PORT = 5191;

const uiRoot = resolve(import.meta.dirname, "../ui");

export default defineConfig({
  root: uiRoot,
  plugins: [react()],
  build: {
    outDir: resolve(import.meta.dirname, "out/renderer"),
    emptyOutDir: true,
    rolldownOptions: { input: resolve(uiRoot, "index.html") },
  },
  preview: {
    port: RENDERER_PORT,
    strictPort: true,
  },
  // Keep Vite's dependency cache out of apps/ui, next to this configuration.
  cacheDir: resolve(import.meta.dirname, "node_modules/.vite-renderer"),
});
