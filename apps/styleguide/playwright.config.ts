// Playwright configuration of the browser tests of apps/ui (ROADMAP M3.0c, M3.15, ADR 0083,
// ADR 0125). Unlike the desktop end-to-end tests they run in Playwright's own Chromium, not in
// Electron. Two projects:
// - "styleguide": the checks of the styleguide page against the development server;
// - "screenshots": screenshot tests of the game's screens (against the built renderer with a stub
//   of the desktop API) and of the styleguide page. Their approved images are drawn on Linux and
//   compared only there (ADR 0125), so the project exists only on Linux.
import { defineConfig, devices, type PlaywrightTestConfig, type Project } from "@playwright/test";

import { STYLEGUIDE_PORT } from "./vite.config";
import { RENDERER_PORT } from "./vite.renderer.config";

const styleguideURL = `http://localhost:${String(STYLEGUIDE_PORT)}`;
const rendererURL = `http://localhost:${String(RENDERER_PORT)}`;

// An installed Chromium to use instead of Playwright's download, for machines that cannot download
// it (for example a cloud container with a preinstalled browser). CI and normal machines leave it
// unset and run `npx playwright install chromium` once.
const executablePath = process.env["STYLEGUIDE_CHROMIUM_PATH"];

const chromium = {
  ...devices["Desktop Chrome"],
  ...(executablePath === undefined ? {} : { launchOptions: { executablePath } }),
};

const projects: Project[] = [
  {
    name: "styleguide",
    testMatch: "styleguide.spec.ts",
    use: { ...chromium, baseURL: styleguideURL },
  },
];
/** One web server of the configuration. */
type WebServer = Exclude<NonNullable<PlaywrightTestConfig["webServer"]>, readonly unknown[]>;

const webServer: WebServer[] = [
  {
    command: "vite",
    cwd: import.meta.dirname,
    url: `${styleguideURL}/styleguide.html`,
    // Locally a running `npm run styleguide` is reused; CI always starts its own server.
    reuseExistingServer: process.env["CI"] === undefined,
    timeout: 60_000,
  },
];
// The screenshot tests and the server of the built renderer they need exist only on Linux.
if (process.platform === "linux") {
  webServer.push({
    // Always a fresh build, so that the screenshots never show an older renderer.
    command:
      "vite build --config vite.renderer.config.ts && vite preview --config vite.renderer.config.ts",
    cwd: import.meta.dirname,
    url: `${rendererURL}/index.html`,
    reuseExistingServer: false,
    timeout: 120_000,
  });
  projects.push({
    name: "screenshots",
    testMatch: "screenshots/**/*.spec.ts",
    use: {
      ...chromium,
      // Grayscale text antialiasing: Chromium otherwise picks subpixel (LCD) antialiasing for
      // some layers and not for others depending on compositing, so that the coloured fringes
      // of a few glyphs changed from one CI run to the next (ADR 0126).
      launchOptions: {
        ...(executablePath === undefined ? {} : { executablePath }),
        args: ["--disable-lcd-text"],
      },
      // The window size of a new game window (apps/desktop/src/main/window.ts); tests of the
      // smallest window set their own size.
      viewport: { width: 1280, height: 800 },
      deviceScaleFactor: 1,
      // Fixed locale and time zone, so that dates and numbers do not depend on the machine.
      locale: "en-US",
      timezoneId: "UTC",
      colorScheme: "dark",
      reducedMotion: "reduce",
      baseURL: rendererURL,
    },
  });
}

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: true,
  retries: 0,
  timeout: 30_000,
  reporter: [["list"]],
  outputDir: "test-results",
  // The approved screenshots in one folder, named by the screenshot and the platform. One folder
  // keeps the way from an image that CI drew (`<name>-actual.png` in test-results) to its
  // approved image (`screenshots/<name>-linux.png`) short; the names are unique (ADR 0125).
  snapshotPathTemplate: "{testDir}/../screenshots/{arg}-{platform}{ext}",
  expect: {
    toHaveScreenshot: {
      // Every pixel must match exactly (ADR 0125): the approved images are drawn by the same
      // Chromium on the same system, which draws a page the same way every time, and any
      // tolerance would hide a changed colour token.
      threshold: 0,
      maxDiffPixels: 0,
      animations: "disabled",
      caret: "hide",
      scale: "css",
    },
  },
  projects,
  webServer,
});
