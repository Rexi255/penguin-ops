// Guards the packaging decisions of ADR 0002 and ADR 0034. That the installer and the AppImage
// really build and start is shown by `npm run package` and `npm run e2e:packaged` (CI, M0.9),
// which starts the AppImage itself on Linux (ADR 0178).
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import config, {
  appImageFileName,
  FONT_LICENSES_RESOURCE,
  FONTS_DIRECTORY,
  GENERATED_LICENSES_DIRECTORY,
  LICENSES_RESOURCE,
  THIRD_PARTY_NOTICES_FILE,
} from "./electron-builder.config";

describe("electron-builder configuration", () => {
  it("keeps the app id that identifies existing installations", () => {
    expect(config.appId).toBe("io.github.rexi255.penguin-ops");
    expect(config.productName).toBe("PenguinOps");
  });

  it("ships only the build output, without source maps, inside app.asar", () => {
    expect(config.files).toEqual(["out/**/*", "!**/*.map"]);
    expect(config.asar).toBe(true);
  });

  it("ships the license text of every bundled font as a plain file", () => {
    expect(config.extraResources).toContainEqual({
      from: FONTS_DIRECTORY,
      to: FONT_LICENSES_RESOURCE,
      filter: ["*/ofl.txt"],
    });
    const fontsDirectory = join(import.meta.dirname, FONTS_DIRECTORY);
    const fontFolders = readdirSync(fontsDirectory, { withFileTypes: true }).filter((entry) =>
      entry.isDirectory(),
    );
    expect(fontFolders.length).toBeGreaterThan(0);
    for (const folder of fontFolders) {
      expect(existsSync(join(fontsDirectory, folder.name, "ofl.txt")), folder.name).toBe(true);
    }
  });

  it("ships the license texts of the bundled npm packages, written right before packaging", () => {
    expect(config.extraResources).toContainEqual({
      from: GENERATED_LICENSES_DIRECTORY,
      to: LICENSES_RESOURCE,
      filter: [THIRD_PARTY_NOTICES_FILE],
    });
    expect(LICENSES_RESOURCE).toBe("licenses");
    expect(THIRD_PARTY_NOTICES_FILE).toBe("third-party-notices.txt");
    // The writer runs after the build and before electron-builder, into the folder above.
    const manifest = JSON.parse(
      readFileSync(join(import.meta.dirname, "package.json"), "utf8"),
    ) as {
      scripts: { package: string };
    };
    expect(manifest.scripts.package).toBe(
      `electron-vite build && node ../../scripts/write-third-party-notices.ts ${GENERATED_LICENSES_DIRECTORY}/${THIRD_PARTY_NOTICES_FILE} && electron-builder --config electron-builder.config.ts`,
    );
  });

  it("uses the exact Electron version installed from the lockfile", () => {
    const manifest = createRequire(import.meta.url)("electron/package.json") as {
      version: string;
    };
    expect(config.electronVersion).toBe(manifest.version);
    expect(config.electronVersion).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("never publishes from a local build", () => {
    expect(config.publish).toBeNull();
  });

  it("builds an installer wizard that lets the player choose and keeps save games", () => {
    expect(config.win?.target).toEqual([{ target: "nsis", arch: ["x64"] }]);
    expect(config.nsis).toMatchObject({
      oneClick: false,
      allowToChangeInstallationDirectory: true,
      createDesktopShortcut: true,
      createStartMenuShortcut: true,
      deleteAppDataOnUninstall: false,
      installerLanguages: ["en_US", "de_DE"],
    });
  });

  it("builds an AppImage for Linux", () => {
    expect(config.linux?.target).toEqual([{ target: "AppImage", arch: ["x64"] }]);
    expect(config.linux?.executableName).toBe("penguin-ops");
  });

  it("gives the installer, the app and the AppImage the PenguinOps icon", () => {
    expect(config.directories?.buildResources).toBe("build");
    expect(config.win?.icon).toBe("build/icon.ico");
    expect(config.linux?.icon).toBe("build/icons");
    // The wizards fall back to the app icon only when no installer icon is set.
    expect(config.nsis?.installerIcon).toBeUndefined();
    expect(config.nsis?.uninstallerIcon).toBeUndefined();
    for (const path of [config.win?.icon, config.linux?.icon]) {
      expect(existsSync(join(import.meta.dirname, path ?? "missing"))).toBe(true);
    }
  });

  it("names the files as the README tells players to download them", () => {
    expect(config.nsis?.artifactName).toBe("${productName}-Setup-${version}.${ext}");
    expect(config.appImage?.artifactName).toBe("${productName}-${version}.${ext}");
  });

  it("knows the AppImage's file name, which the end-to-end tests start on Linux (ADR 0178)", () => {
    expect(appImageFileName({ productName: "PenguinOps", version: "0.1.0" })).toBe(
      "PenguinOps-0.1.0.AppImage",
    );
    expect(appImageFileName({ productName: "PenguinOps", version: "0.2.0-rc.1" })).toBe(
      "PenguinOps-0.2.0-rc.1.AppImage",
    );
  });
});
