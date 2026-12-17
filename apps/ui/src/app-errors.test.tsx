// @vitest-environment jsdom
// Tests of the app after a screen failed (ADR 0173): the game screen is replaced by one that
// throws while it is drawn. The app shows the error screen in place of the window turning empty,
// saves the game being played, and leads back to the main menu, from where the next attempt
// starts the error boundary again.
import { DEFAULT_SETTINGS, newSaveGame, parseSave, type SaveGame } from "@penguin-ops/gameplay";
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, type MockInstance, test, vi } from "vitest";

import { App } from "./app";
import { loadTestContent } from "./content/test-content";
import type { SaveFilesApi } from "./desktop-api";
import { EMPTY_SLOT } from "./saves/save-slots";

vi.mock("./screens/game-screen", () => ({
  GameScreen: () => {
    throw new Error("the game screen is broken");
  },
}));

const content = loadTestContent();

/** The real time of the test: 2026-11-20, 10:00 UTC. */
const NOW = 1_795_168_800_000;

const SAVE: SaveGame = {
  ...newSaveGame(
    { playerName: "Max", userName: "max", mode: "story" },
    "first-steps",
    NOW - 3_600_000,
  ),
  playTime: 600_000,
};

function renderApp() {
  const written = new Map<number, string>();
  const writeSlot = vi.fn<SaveFilesApi["writeSlot"]>((slot, text) => {
    written.set(slot, text);
    return Promise.resolve();
  });
  render(
    <App
      info={{ name: "PenguinOps", version: "1.2.3", developerMode: false }}
      content={content}
      locale="en-US"
      settings={{ ...DEFAULT_SETTINGS, language: "en", fullscreen: false }}
      settingsFile={{ write: () => Promise.resolve() }}
      display={{
        setFullscreen: () => Promise.resolve(),
        setFullscreenListener: () => undefined,
      }}
      onSettingsError={vi.fn()}
      sounds={{ play: vi.fn() }}
      reservedUserNames={new Set()}
      slots={[{ kind: "game", save: SAVE }, EMPTY_SLOT, EMPTY_SLOT]}
      saveFiles={{
        writeSlot,
        deleteSlot: () => Promise.resolve(),
        exportSave: () => Promise.resolve("saved"),
        importSave: () => Promise.resolve({ kind: "canceled" }),
      }}
      now={() => NOW}
      setCloseHandler={vi.fn()}
      onSaveError={vi.fn()}
      onQuit={vi.fn()}
    />,
  );
  return { written, writeSlot };
}

/** Silences the messages React and the boundary write for the caught errors. */
let logged: MockInstance<typeof console.error>;
beforeEach(() => {
  logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  logged.mockRestore();
  cleanup();
});

describe("App after a screen failed (ADR 0173)", () => {
  test("shows the error screen and saves the game being played", async () => {
    const { written } = renderApp();
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByRole("alertdialog", { name: "Something went wrong" })).toBeDefined();
    await vi.waitFor(() => {
      expect(written.has(0)).toBe(true);
    });
    const parsed = parseSave(written.get(0) ?? "");
    if (parsed.kind !== "save") {
      throw new Error("The app wrote no save.");
    }
    // The game was saved as it was: the time last played is now.
    expect(parsed.save).toMatchObject({ playerName: "Max", playTime: 600_000, lastPlayed: NOW });
    expect(logged).toHaveBeenCalledWith(
      "PenguinOps could not draw a screen:",
      new Error("the game screen is broken"),
      expect.any(String),
    );
  });

  test("has no accessibility violations (ADR 0122)", async () => {
    // index.html gives the window its title.
    document.title = "PenguinOps";
    renderApp();
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    const results = await axe.run(document, {
      runOnly: {
        type: "tag",
        values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"],
      },
      // jsdom lays nothing out; the token tests cover the colours.
      rules: { "color-contrast": { enabled: false } },
    });
    expect(results.violations.map((violation) => violation.id)).toEqual([]);
  });

  test("leads back to the main menu, from where the next attempt is caught again", async () => {
    renderApp();
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    await userEvent.click(screen.getByRole("button", { name: "Main menu" }));
    expect(screen.getByRole("heading", { level: 1, name: "PenguinOps" })).toBeDefined();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByRole("alertdialog", { name: "Something went wrong" })).toBeDefined();
  });
});
