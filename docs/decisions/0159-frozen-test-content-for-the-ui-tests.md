# 0159. Frozen test content for the UI tests

- Status: Accepted
- Date: 2026-12-15
- Supersedes: –

## Context

The UI tests (`apps/ui/src/**/*.test.ts*`) loaded the game's real content with
`loadBundledContent()`. Many of them depend on its levels: the ticket `first-steps` that `cd
welcome` solves, the single ticket of chapter 0 that ends with a promotion, the mail sender "Head
of IT", the file `~/welcome/checklist.txt`. When M4.3c rewrote and added the levels of chapter 0,
47 UI tests failed although the UI had not changed. M4.3 to M4.7 rewrite every level, mail and
handbook entry of chapters 0 to 2, so every content package would break and repair the same
tests again. Claude named this as friction (ADR 0155), and the owner chose to decouple the tests
first.

## Decision

- `apps/ui/test-content/` holds a frozen copy of the content that the UI tests rely on:
  `chapters.yaml`, `progression.yaml`, `levels/`, `worlds/` and `handbook/`, as they were in
  `content/` on 2026-12-15 (the five prototype levels).
- `loadTestContent()` (`apps/ui/src/content/test-content.ts`) loads these files together with the
  real UI catalogs `content/ui/*.yaml` with the same loader as the app. The UI catalogs stay real
  because they change together with the UI code.
- Every UI test uses `loadTestContent()`. Only the test of `loadBundledContent()` itself and the
  app (`main.tsx`) load the bundled content.
- The real content stays covered by the content tests (`tests/content/`): every reference
  solution in every language, the handbook and the world. The screenshot tests and the
  end-to-end tests keep using the real content, because they show and play the game as it ships;
  their images are drawn locally (ADR 0156).
- The test content changes only when a test needs other content or when the real UI catalogs no
  longer fit it (for example a new chapter title or achievement text). Then the loader's error
  names the problem, and the files are updated in the same commit.

## Alternatives considered

- **Update the UI tests with every content change:** 47 tests in the first package alone, and
  again in every package up to M4.7.
- **Small hand-written content per test file:** the most isolated, but a rewrite of about 25 test
  files, and many tests need a whole game of several chapters.
- **Mock the bundled content module in a setup file:** hides from the reader which content a
  test sees.

## Consequences

- Content packages no longer touch the UI tests; they change the content tests, the screenshots
  and, where the shipped game changes, the end-to-end tests.
- The UI tests no longer notice when the real content and the UI disagree; the content loader
  checks that at start and in the content tests, and the screenshot and end-to-end tests run
  the real game.
- The repository holds a second copy of the prototype levels, about 40 KB.
