// @vitest-environment jsdom
// Tests of the toasts (ROADMAP M3.11b, M3.12b, ADR 0116, ADR 0119) in both languages: the stack
// of at most three toasts, newest first, in a polite live region named "Notifications"; the tape,
// sender and subject of a mail's toast and the tape, title and description of an achievement's;
// the buttons that open what a toast is about and dismiss it; and the time a toast stays, which
// waits while the pointer or the focus is on it or the game is paused.
import { MANDATORY_LANGUAGES, type MandatoryLanguage } from "@penguin-ops/content";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";

import { loadBundledContent } from "../content/bundled-content";
import { TextsProvider } from "../texts/texts-context";
import { createTexts } from "../texts/ui-texts";
import { mailKey, mailTexts } from "../mail/mail-texts";
import {
  type AchievementView,
  addToasts,
  MAX_TOASTS,
  removeToast,
  type Toast,
  TOAST_DURATION_MS,
  Toasts,
} from "./toasts";

const content = loadBundledContent();

const WELCOME: Toast = { kind: "mail", key: mailKey("first-steps", "welcome") };
const THANKS: Toast = { kind: "mail", key: mailKey("printer-floor2", "printer-thanks") };
const NOT_A_PET: Toast = { kind: "achievement", key: "not-a-pet" };

/** The texts of the achievements in `language`. */
function achievementViews(language: MandatoryLanguage): ReadonlyMap<string, AchievementView> {
  const texts = createTexts(content.uiCatalogs, language);
  return new Map(
    content.achievements.map((achievement) => [
      achievement.id,
      {
        title: texts.achievementText(achievement.id, "title"),
        description: texts.achievementText(achievement.id, "description"),
      },
    ]),
  );
}

const EXPECTED: Readonly<
  Record<
    MandatoryLanguage,
    { region: string; welcome: string; thanks: string; achievement: string; dismiss: string }
  >
> = {
  en: {
    region: "Notifications",
    welcome: "New mail Head of IT Welcome to the team!",
    thanks: "New mail Office, 2nd floor Re: The printer does not print",
    achievement: "Achievement Not a pet Read a file with cat.",
    dismiss: "Dismiss",
  },
  de: {
    region: "Benachrichtigungen",
    welcome: "Neue Mail IT-Leitung Willkommen im Team!",
    thanks: "Neue Mail Büro, 2. Stock AW: Der Drucker druckt nicht",
    achievement: "Erfolg Kein Haustier Lies eine Datei mit cat.",
    dismiss: "Ausblenden",
  },
};

function renderToasts(
  toasts: readonly Toast[],
  { language = "en", paused = false }: { language?: MandatoryLanguage; paused?: boolean } = {},
) {
  const onOpen = vi.fn<(toast: Toast) => void>();
  const onDismiss = vi.fn<(toast: Toast) => void>();
  const view = render(
    <TextsProvider texts={createTexts(content.uiCatalogs, language)}>
      <Toasts
        toasts={toasts}
        mailViews={mailTexts(content, language)}
        achievementViews={achievementViews(language)}
        paused={paused}
        onOpen={onOpen}
        onDismiss={onDismiss}
      />
    </TextsProvider>,
  );
  return { onOpen, onDismiss, view };
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("addToasts and removeToast", () => {
  const mail = (key: string): Toast => ({ kind: "mail", key });

  test("adds new toasts at the end and keeps only the newest", () => {
    const news = ["a/1", "a/2", "a/3", "a/4"].map(mail);
    expect(addToasts([], [mail("a/1")])).toEqual([mail("a/1")]);
    const full = addToasts([], news);
    expect(full).toHaveLength(MAX_TOASTS);
    expect(full).toEqual(news.slice(-MAX_TOASTS));
  });

  test("returns the same list when nothing changes", () => {
    const toasts = addToasts([], [mail("a/1")]);
    expect(addToasts(toasts, [])).toBe(toasts);
    expect(removeToast(toasts, mail("a/2"))).toBe(toasts);
    expect(removeToast(toasts, { kind: "achievement", key: "a/1" })).toBe(toasts);
  });

  test("shows news that arrives again only once, as the newest", () => {
    const toasts = addToasts([], [mail("a/1"), mail("a/2")]);
    expect(addToasts(toasts, [mail("a/1")])).toEqual([mail("a/2"), mail("a/1")]);
  });

  test("tells a mail and an achievement with the same key apart", () => {
    const toasts = addToasts([], [mail("x"), { kind: "achievement", key: "x" }]);
    expect(toasts).toHaveLength(2);
    expect(removeToast(toasts, mail("x"))).toEqual([{ kind: "achievement", key: "x" }]);
  });
});

describe("Toasts", () => {
  test.each(MANDATORY_LANGUAGES)(
    "shows the toasts newest first in a polite live region in %s",
    (language) => {
      const expected = EXPECTED[language];
      renderToasts([WELCOME, THANKS, NOT_A_PET], { language });
      const region = screen.getByRole("region", { name: expected.region });
      expect(region.getAttribute("aria-live")).toBe("polite");
      expect(region.getAttribute("aria-relevant")).toBe("additions");
      const opens = within(region)
        .getAllByRole("button")
        .filter((button) => button.classList.contains("toast__open"));
      expect(opens.map((button) => button.textContent)).toEqual([
        expected.achievement,
        expected.thanks,
        expected.welcome,
      ]);
      const dismiss = within(region).getAllByRole("button", { name: expected.dismiss });
      expect(dismiss).toHaveLength(3);
      // Each dismiss button is described by its toast, so the player knows which one it is.
      expect(dismiss[0]?.getAttribute("aria-describedby")).toBe(opens[0]?.id);
    },
  );

  test("keeps the area empty without toasts and never takes the focus", () => {
    const input = document.createElement("input");
    document.body.append(input);
    input.focus();
    const { view } = renderToasts([]);
    expect(within(screen.getByRole("region")).queryAllByRole("button")).toEqual([]);
    view.rerender(
      <TextsProvider texts={createTexts(content.uiCatalogs, "en")}>
        <Toasts
          toasts={[WELCOME]}
          mailViews={mailTexts(content, "en")}
          achievementViews={achievementViews("en")}
          paused={false}
          onOpen={vi.fn()}
          onDismiss={vi.fn()}
        />
      </TextsProvider>,
    );
    expect(document.activeElement).toBe(input);
    input.remove();
  });

  test("prints an achievement on yellow tape and a mail on violet tape", () => {
    renderToasts([WELCOME, NOT_A_PET]);
    expect([...document.querySelectorAll(".toast__tape")].map((tape) => tape.className)).toEqual([
      "toast__tape toast__tape--achievement",
      "toast__tape toast__tape--mail",
    ]);
  });

  test.each([
    ["en", "Promotion You are now Linux Admin."],
    ["de", "Beförderung Du bist jetzt Linux-Admin."],
  ] as const)("shows a promotion on yellow tape with the new rank in %s", (language, name) => {
    renderToasts([{ kind: "promotion", key: "linux-admin" }], { language });
    expect(
      screen.getByRole("button", { name }).querySelector(".toast__tape--achievement"),
    ).not.toBeNull();
  });

  test("opens an achievement's toast and dismisses it", async () => {
    const { onOpen, onDismiss } = renderToasts([NOT_A_PET]);
    await userEvent.click(screen.getByRole("button", { name: EXPECTED.en.achievement }));
    expect(onOpen).toHaveBeenCalledExactlyOnceWith(NOT_A_PET);
    await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(onDismiss).toHaveBeenCalledExactlyOnceWith(NOT_A_PET);
  });

  test("opens the mail of a toast and dismisses a toast", async () => {
    const { onOpen, onDismiss } = renderToasts([WELCOME]);
    await userEvent.click(screen.getByRole("button", { name: EXPECTED.en.welcome }));
    expect(onOpen).toHaveBeenCalledExactlyOnceWith(WELCOME);
    await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(onDismiss).toHaveBeenCalledExactlyOnceWith(WELCOME);
  });

  test("throws for a toast of a mail or an achievement without texts", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() => renderToasts([{ kind: "mail", key: "first-steps/nothing" }])).toThrow(
      'There are no texts of the mail "first-steps/nothing".',
    );
    expect(() => renderToasts([{ kind: "achievement", key: "nothing" }])).toThrow(
      'There are no texts of the achievement "nothing".',
    );
  });

  test("dismisses a toast after its time", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { onDismiss } = renderToasts([WELCOME, THANKS]);
    act(() => {
      vi.advanceTimersByTime(TOAST_DURATION_MS - 1);
    });
    expect(onDismiss).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(onDismiss.mock.calls).toEqual([[THANKS], [WELCOME]]);
  });

  test("waits while the game is paused", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { onDismiss } = renderToasts([WELCOME], { paused: true });
    act(() => {
      vi.advanceTimersByTime(TOAST_DURATION_MS * 3);
    });
    expect(onDismiss).not.toHaveBeenCalled();
  });

  test("waits while the pointer is on a toast and starts its time again after", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { onDismiss } = renderToasts([WELCOME]);
    const toast = screen.getByRole("button", { name: EXPECTED.en.welcome }).parentElement;
    if (toast === null) {
      throw new Error("The toast's button has no parent.");
    }
    act(() => {
      vi.advanceTimersByTime(TOAST_DURATION_MS - 1);
    });
    fireEvent.pointerEnter(toast);
    act(() => {
      vi.advanceTimersByTime(TOAST_DURATION_MS * 2);
    });
    expect(onDismiss).not.toHaveBeenCalled();
    fireEvent.pointerLeave(toast);
    act(() => {
      vi.advanceTimersByTime(TOAST_DURATION_MS - 1);
    });
    expect(onDismiss).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  test("waits while the focus is in a toast, also when it moves between its buttons", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { onDismiss } = renderToasts([WELCOME]);
    const open = screen.getByRole("button", { name: EXPECTED.en.welcome });
    const dismiss = screen.getByRole("button", { name: "Dismiss" });
    act(() => {
      open.focus();
    });
    act(() => {
      dismiss.focus();
    });
    act(() => {
      vi.advanceTimersByTime(TOAST_DURATION_MS * 2);
    });
    expect(onDismiss).not.toHaveBeenCalled();
    act(() => {
      dismiss.blur();
    });
    act(() => {
      vi.advanceTimersByTime(TOAST_DURATION_MS);
    });
    expect(onDismiss).toHaveBeenCalledOnce();
  });
});
