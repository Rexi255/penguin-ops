// The content of the UI tests (ADR 0159): the frozen chapters, levels, worlds, ranks,
// achievements and handbook of `apps/ui/test-content/`, with the real UI catalogs of
// `content/ui/`. Tests of the UI use it instead of the bundled content, so that the game's levels
// can change without breaking them. The app never imports this module.

import { CONTENT_FOLDER, type Content, type ContentFile } from "@penguin-ops/content";

import { loadContentFiles } from "./bundled-content";

const TEST_CONTENT_PREFIX = "../../test-content/";
const UI_CATALOG_PREFIX = "../../../../content/";

const TEST_CONTENT_FILES = import.meta.glob<string>("../../test-content/**/*.yaml", {
  query: "?raw",
  import: "default",
  eager: true,
});

const UI_CATALOG_FILES = import.meta.glob<string>("../../../../content/ui/*.yaml", {
  query: "?raw",
  import: "default",
  eager: true,
});

/** Names globbed files by their path inside the content folder (`content/...`). */
function contentFiles(files: Readonly<Record<string, string>>, prefix: string): ContentFile[] {
  return Object.entries(files).map(([key, text]) => {
    if (!key.startsWith(prefix)) {
      throw new Error(`The test content file ${key} lies outside ${prefix}.`);
    }
    return { file: `${CONTENT_FOLDER}/${key.slice(prefix.length)}`, text };
  });
}

/** Loads the test content; throws a `ContentLoadError` that lists every problem. */
export function loadTestContent(): Content {
  return loadContentFiles([
    ...contentFiles(TEST_CONTENT_FILES, TEST_CONTENT_PREFIX),
    ...contentFiles(UI_CATALOG_FILES, UI_CATALOG_PREFIX),
  ]);
}
