# Test content of the UI tests

A frozen copy of the game's chapters, levels, worlds, ranks, achievements, handbook and
playground, taken from `content/` on 2026-12-15 (the five prototype levels; the playground on
2026-12-16; the first levels of chapters 3 and 4 on 2026-12-30 and 2026-12-31, for the chapters' titles). The UI tests load it with `loadTestContent()` from `src/content/test-content.ts`,
together with the real UI catalogs from `content/ui/`, so that writing or rewriting the game's
levels does not break the tests of the UI (ADR 0159). The content tests (`tests/content/`) still check the real content.

Change these files only for a test that needs other content, or when the UI catalogs no longer
fit them (for example a new chapter title or achievement text in `content/ui/`). Never use them
in the app.

`progression.yaml` lists the achievements of ADR 0164 in the real order, so that the UI texts
fit; the ones added after 2026-12-15 have conditions that the five test levels never meet.
