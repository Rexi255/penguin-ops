// Build of the browser version (ADR 0168): index.html starts apps/ui/src/web/main.tsx, which runs
// the game's renderer on the browser's desktop instead of the Electron preload. The output in
// out/ is a static page with relative paths, so it runs from any folder of any web server, such as
// a claude.ai artifact. The version comes from the desktop app's package, like the app's own.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const desktopPackage: unknown = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "../desktop/package.json"), "utf8"),
);

/** The version of the desktop app's package. Throws if it has none. */
export function versionOf(packageJson: unknown): string {
  const version: unknown =
    typeof packageJson === "object" && packageJson !== null
      ? Reflect.get(packageJson, "version")
      : undefined;
  if (typeof version !== "string") {
    throw new Error("apps/desktop/package.json has no version.");
  }
  return version;
}

export default defineConfig({
  root: import.meta.dirname,
  base: "./",
  plugins: [react()],
  define: {
    PENGUIN_OPS_VERSION: JSON.stringify(versionOf(desktopPackage)),
  },
  build: {
    outDir: resolve(import.meta.dirname, "out"),
    emptyOutDir: true,
  },
  server: {
    // The page's code lives in apps/ui.
    fs: { allow: [resolve(import.meta.dirname, "..")] },
  },
  // Keep Vite's dependency cache next to this configuration.
  cacheDir: resolve(import.meta.dirname, "node_modules/.vite"),
});
