// The notices list the runtime packages of the lockfile (ADR 0169). That is complete only while the
// app's code imports nothing else: a development package imported by shipped code would be bundled
// by Vite without its license text. This test reads every source file that ends up in the app and
// checks each package it imports.
import { readdirSync, readFileSync } from "node:fs";
import { builtinModules } from "node:module";
import { join, relative } from "node:path";

import { describe, expect, test } from "vitest";

import { shippedPackages } from "./notices.ts";

const root = join(import.meta.dirname, "..", "..");

/** The folders whose code Vite bundles into the desktop app and the browser version. */
const SHIPPED_SOURCES = [
  "packages/engine/src",
  "packages/content/src",
  "packages/gameplay/src",
  "apps/ui/src",
  "apps/desktop/src",
];

/** Imports that are not third-party packages: the workspaces, Node.js and Electron itself. */
function isOwnOrPlatform(specifier: string): boolean {
  return (
    specifier.startsWith("@penguin-ops/") ||
    specifier.startsWith("node:") ||
    builtinModules.includes(specifier) ||
    specifier === "electron"
  );
}

/** The package name of a bare import: "react-dom/client" → "react-dom", "@a/b/c" → "@a/b". */
function packageName(specifier: string): string {
  const parts = specifier.split("/");
  return (specifier.startsWith("@") ? parts.slice(0, 2) : parts.slice(0, 1)).join("/");
}

/** Every bare module specifier of a source text: static, re-exported and dynamic imports. */
function bareImports(source: string): string[] {
  const pattern =
    /^\s*(?:import|export)\b[^;"'`]*?\bfrom\s*["']([^"'./][^"']*)["']|^\s*import\s*["']([^"'./][^"']*)["']|\bimport\(\s*["']([^"'./][^"']*)["']/gm;
  return [...source.matchAll(pattern)].flatMap((match) => match[1] ?? match[2] ?? match[3] ?? []);
}

function sourceFiles(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true, recursive: true })
    .filter(
      (entry) =>
        entry.isFile() &&
        /\.(?:ts|tsx)$/.test(entry.name) &&
        !/\.test\.(?:ts|tsx)$/.test(entry.name),
    )
    .map((entry) => join(entry.parentPath, entry.name));
}

describe("bareImports", () => {
  test("finds static, side-effect, re-exported and dynamic imports, not relative ones", () => {
    const source = [
      'import { a } from "react";',
      'import type { B } from "zod";',
      'import "yaml";',
      'export { c } from "@formatjs/fast-memoize/lib";',
      'const d = await import("react-dom/client");',
      'import e from "./local";',
      'import f from "../up";',
      'import {\n  h,\n  i,\n} from "@formatjs/icu-messageformat-parser";',
      'const text = `a word from "elsewhere"`;',
      'log("read from " + "x");',
      "import g from 'intl-messageformat';",
    ].join("\n");
    expect(bareImports(source)).toEqual([
      "react",
      "zod",
      "yaml",
      "@formatjs/fast-memoize/lib",
      "react-dom/client",
      "@formatjs/icu-messageformat-parser",
      "intl-messageformat",
    ]);
  });

  test("names the package of an import with a subpath", () => {
    expect(packageName("react-dom/client")).toBe("react-dom");
    expect(packageName("@formatjs/icu-messageformat-parser/types")).toBe(
      "@formatjs/icu-messageformat-parser",
    );
    expect(packageName("zod")).toBe("zod");
  });
});

describe("the shipped code", () => {
  test("imports only packages whose license texts the notices reproduce", () => {
    const listed = new Set(
      shippedPackages(readFileSync(join(root, "package-lock.json"), "utf8")).map(
        (item) => item.name,
      ),
    );
    const unlisted: string[] = [];
    let imported = 0;
    for (const folder of SHIPPED_SOURCES) {
      for (const file of sourceFiles(join(root, folder))) {
        for (const specifier of bareImports(readFileSync(file, "utf8"))) {
          if (isOwnOrPlatform(specifier)) {
            continue;
          }
          imported += 1;
          if (!listed.has(packageName(specifier))) {
            unlisted.push(`${relative(root, file)}: ${specifier}`);
          }
        }
      }
    }
    expect(imported).toBeGreaterThan(0);
    expect(unlisted).toEqual([]);
  });
});
