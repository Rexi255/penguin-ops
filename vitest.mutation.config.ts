// Vitest configuration for the mutation tests of the engine (ADR 0015, ADR 0176). Stryker runs
// only the engine's tests: the other workspaces cannot notice a mutant inside the engine any
// better than the engine's own tests, and loading them would slow every run.
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["packages/engine/src/**/*.test.ts"],
    environment: "node",
    // Stryker's instrumented code checks at every mutation point which mutant is active, which
    // makes the tests of the matcher's step budget (ADR 0171) several times slower.
    testTimeout: 60_000,
    // Stryker already runs one test runner per CPU core; each runs its tests in one worker.
    maxWorkers: 1,
  },
});
