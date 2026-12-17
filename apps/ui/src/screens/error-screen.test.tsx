// @vitest-environment jsdom
// Tests of the error boundary and the error screen (ADR 0173) in both languages: a child that
// throws while it is drawn is replaced by the fallback, the error is reported once, and the error
// screen says what happened and leads to the main menu with its focused button.
import { MANDATORY_LANGUAGES, type MandatoryLanguage } from "@penguin-ops/content";
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, type MockInstance, test, vi } from "vitest";

import { loadTestContent } from "../content/test-content";
import { TextsProvider } from "../texts/texts-context";
import { createTexts } from "../texts/ui-texts";
import { ErrorScreen, ScreenErrorBoundary } from "./error-screen";

const content = loadTestContent();

const TEXTS: Readonly<Record<MandatoryLanguage, { title: string; button: string; text: string }>> =
  {
    en: {
      title: "Something went wrong",
      button: "Main menu",
      text: "PenguinOps ran into an error it did not expect",
    },
    de: {
      title: "Da ist etwas schiefgegangen",
      button: "Zum Hauptmenü",
      text: "PenguinOps ist auf einen Fehler gestoßen",
    },
  };

function Broken(): never {
  throw new Error("broken while drawn");
}

function BrokenEffect() {
  useEffect(() => {
    throw new Error("broken in an effect");
  }, []);
  return <p>drawn</p>;
}

/** Silences the messages React and the boundary write for a caught error. */
let logged: MockInstance<typeof console.error>;
beforeEach(() => {
  logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  logged.mockRestore();
  cleanup();
});

describe("ScreenErrorBoundary", () => {
  test("shows its children while they draw", () => {
    const onError = vi.fn<(error: unknown) => void>();
    render(
      <ScreenErrorBoundary onError={onError} fallback={<p>fallback</p>}>
        <p>screen</p>
      </ScreenErrorBoundary>,
    );
    expect(screen.getByText("screen")).toBeDefined();
    expect(screen.queryByText("fallback")).toBeNull();
    expect(onError).not.toHaveBeenCalled();
  });

  test.each([
    ["while it is drawn", Broken, "broken while drawn"],
    ["in an effect", BrokenEffect, "broken in an effect"],
  ])("shows the fallback after a child failed %s and reports the error once", (_, Child, text) => {
    const onError = vi.fn<(error: unknown) => void>();
    render(
      <ScreenErrorBoundary onError={onError} fallback={<p>fallback</p>}>
        <Child />
      </ScreenErrorBoundary>,
    );
    expect(screen.getByText("fallback")).toBeDefined();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith(new Error(text));
    expect(logged).toHaveBeenCalledWith(
      "PenguinOps could not draw a screen:",
      new Error(text),
      expect.any(String),
    );
  });
});

describe.each(MANDATORY_LANGUAGES)("ErrorScreen in %s", (language) => {
  test("says what happened as an alert dialog and focuses its button", () => {
    render(
      <TextsProvider texts={createTexts(content.uiCatalogs, language)}>
        <ErrorScreen onMainMenu={vi.fn()} />
      </TextsProvider>,
    );
    const dialog = screen.getByRole("alertdialog", { name: TEXTS[language].title });
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    const description = document.getElementById(dialog.getAttribute("aria-describedby") ?? "");
    expect(description?.textContent.startsWith(TEXTS[language].text)).toBe(true);
    expect(screen.getByRole("heading", { level: 1, name: TEXTS[language].title })).toBeDefined();
    expect(screen.getByRole("button", { name: TEXTS[language].button })).toBe(
      document.activeElement,
    );
  });

  test("leads to the main menu with Enter", async () => {
    const onMainMenu = vi.fn<() => void>();
    render(
      <TextsProvider texts={createTexts(content.uiCatalogs, language)}>
        <ErrorScreen onMainMenu={onMainMenu} />
      </TextsProvider>,
    );
    await userEvent.keyboard("{Enter}");
    expect(onMainMenu).toHaveBeenCalledTimes(1);
  });
});
