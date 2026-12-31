// @vitest-environment jsdom
// Tests of the mail panel (ROADMAP M3.11a, ADR 0115) in both languages: the empty state, the list
// of mails newest first with sender, time, subject and the unread state in words, a row that
// opens its mail, the opened mail with its heading, sender, time and body, the button back to the
// list, and where the focus goes.
import { MANDATORY_LANGUAGES, type MandatoryLanguage } from "@penguin-ops/content";
import { GAME_START_TIME, type MailRecord } from "@penguin-ops/gameplay";
import { cleanup, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";

import { loadTestContent } from "../content/test-content";
import { TextsProvider } from "../texts/texts-context";
import { createTexts } from "../texts/ui-texts";
import { MailPanel } from "./mail-panel";
import { mailKey, mailTexts, receivedText } from "./mail-texts";

const content = loadTestContent();

/** The welcome mail, read, and the printer's thanks an hour and two minutes later, unread. */
const MAILS: readonly MailRecord[] = [
  { level: "first-steps", mail: "welcome", received: GAME_START_TIME, read: true },
  {
    level: "printer-floor2",
    mail: "printer-thanks",
    received: GAME_START_TIME + 3_720_000,
    read: false,
  },
];

const EXPECTED: Readonly<
  Record<
    MandatoryLanguage,
    {
      empty: string;
      title: string;
      rows: readonly string[];
      back: string;
      subject: string;
      meta: string;
      body: string;
    }
  >
> = {
  en: {
    empty: "No mail yet.",
    title: "Mail",
    rows: [
      "Office, 2nd floor Mon 9:02 AM Re: The printer does not print Unread",
      "Head of IT Mon 8:00 AM Welcome to the team!",
    ],
    back: "Back to the mail",
    subject: "Re: The printer does not print",
    meta: "From Office, 2nd floorReceived Mon 9:02 AM",
    body: "It prints again! Thank you so much.",
  },
  de: {
    empty: "Noch keine Mails.",
    title: "Mails",
    rows: [
      "Büro, 2. Stock Mo., 09:02 AW: Der Drucker druckt nicht Ungelesen",
      "IT-Leitung Mo., 08:00 Willkommen im Team!",
    ],
    back: "Zurück zu den Mails",
    subject: "AW: Der Drucker druckt nicht",
    meta: "Von Büro, 2. StockEingegangen Mo., 09:02",
    body: "Er druckt wieder! Vielen, vielen Dank.",
  },
};

/** The mail panel with the open mail kept in state, as the game screen keeps it. */
function StatefulMailPanel({
  mails,
  onOpen,
}: {
  readonly mails: readonly MailRecord[];
  readonly onOpen: (level: string, mail: string) => void;
}) {
  const [opened, setOpened] = useState<string | undefined>(undefined);
  const texts = createTexts(content.uiCatalogs, "en");
  return (
    <MailPanel
      mails={mails}
      delivered
      views={mailTexts(content, texts.language)}
      opened={opened}
      onOpen={(level, mail) => {
        onOpen(level, mail);
        setOpened(mailKey(level, mail));
      }}
      onBack={() => {
        setOpened(undefined);
      }}
    />
  );
}

function renderPanel(
  language: MandatoryLanguage,
  mails: readonly MailRecord[] = MAILS,
  onOpen: (level: string, mail: string) => void = () => undefined,
  delivered = true,
) {
  const texts = createTexts(content.uiCatalogs, language);
  return render(
    <TextsProvider texts={texts}>
      <MailPanel
        mails={mails}
        delivered={delivered}
        views={mailTexts(content, language)}
        opened={undefined}
        onOpen={onOpen}
        onBack={() => undefined}
      />
    </TextsProvider>,
  );
}

afterEach(() => {
  cleanup();
});

describe("MailPanel", () => {
  test.each(MANDATORY_LANGUAGES)("shows the empty state without mail in %s", (language) => {
    renderPanel(language, []);
    expect(screen.getByText(EXPECTED[language].empty)).toBeDefined();
    expect(screen.queryByRole("list")).toBeNull();
  });

  test.each([
    ["en", "No mail arrives in Sandbox mode. Mail is part of Career mode."],
    ["de", "Im Sandbox-Modus kommen keine Mails. Mails gehören zum Karriere-Modus."],
  ] as const)("says in %s that no mail arrives in a mode without mail", (language, text) => {
    renderPanel(language, [], () => undefined, false);
    expect(screen.getByText(text)).toBeDefined();
    expect(screen.queryByText(EXPECTED[language].empty)).toBeNull();
  });

  test.each(MANDATORY_LANGUAGES)(
    "lists the mails newest first with the unread state in words in %s",
    (language) => {
      renderPanel(language);
      const expected = EXPECTED[language];
      expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(expected.title);
      const rows = within(screen.getByRole("list")).getAllByRole("button");
      expect(rows.map((row) => row.textContent)).toEqual(expected.rows);
      expect(rows[0]?.classList.contains("mail-row--unread")).toBe(true);
      expect(rows[1]?.classList.contains("mail-row--unread")).toBe(false);
      // The icon is decoration.
      expect(rows[0]?.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    },
  );

  test("a row reports its mail", async () => {
    const onOpen = vi.fn<(level: string, mail: string) => void>();
    renderPanel("en", MAILS, onOpen);
    await userEvent.click(screen.getByRole("button", { name: /Welcome to the team!/u }));
    expect(onOpen).toHaveBeenCalledExactlyOnceWith("first-steps", "welcome");
  });

  test.each(MANDATORY_LANGUAGES)(
    "shows an opened mail with its heading, sender, time and body in %s",
    (language) => {
      const texts = createTexts(content.uiCatalogs, language);
      render(
        <TextsProvider texts={texts}>
          <MailPanel
            mails={MAILS}
            delivered
            views={mailTexts(content, language)}
            opened={mailKey("printer-floor2", "printer-thanks")}
            onOpen={() => undefined}
            onBack={() => undefined}
          />
        </TextsProvider>,
      );
      const expected = EXPECTED[language];
      expect(screen.getByRole("button").textContent).toBe(expected.back);
      const mail = screen.getByRole("article", { name: expected.subject });
      expect(within(mail).getByRole("heading", { level: 2 }).textContent).toBe(expected.subject);
      const paragraphs = [...mail.querySelectorAll("p")].map((paragraph) => paragraph.textContent);
      expect(paragraphs[0]).toBe(expected.meta);
      expect(paragraphs[1]).toBe(expected.body);
      expect(mail.querySelector("code")?.textContent).toBe("10.20.2.50");
    },
  );

  test.each([
    ["first-steps", "welcome", "herbert"],
    ["printer-floor2", "printer-thanks", undefined],
  ] as const)(
    "shows the portrait of a mail's sender only for a story character (%s, ADR 0144)",
    (level, mail, character) => {
      const texts = createTexts(content.uiCatalogs, "en");
      const { container } = render(
        <TextsProvider texts={texts}>
          <MailPanel
            mails={MAILS}
            delivered
            views={mailTexts(content, "en")}
            opened={mailKey(level, mail)}
            onOpen={() => undefined}
            onBack={() => undefined}
          />
        </TextsProvider>,
      );
      const portrait = container.querySelector(".mail__header > .portrait");
      expect(portrait?.getAttribute("data-character") ?? undefined).toBe(character);
    },
  );

  test("opens a mail with the focus on its heading and goes back with the focus on its row", async () => {
    const onOpen = vi.fn<(level: string, mail: string) => void>();
    render(
      <TextsProvider texts={createTexts(content.uiCatalogs, "en")}>
        <StatefulMailPanel mails={MAILS} onOpen={onOpen} />
      </TextsProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: /printer does not print/u }));
    expect(onOpen).toHaveBeenCalledExactlyOnceWith("printer-floor2", "printer-thanks");
    const heading = screen.getByRole("heading", { name: "Re: The printer does not print" });
    expect(document.activeElement).toBe(heading);
    await userEvent.click(screen.getByRole("button", { name: "Back to the mail" }));
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: /printer does not print/u }),
    );
  });

  test("shows the list when the open mail is not among the mails", () => {
    render(
      <TextsProvider texts={createTexts(content.uiCatalogs, "en")}>
        <MailPanel
          mails={MAILS}
          delivered
          views={mailTexts(content, "en")}
          opened={mailKey("disk-full", "gone")}
          onOpen={() => undefined}
          onBack={() => undefined}
        />
      </TextsProvider>,
    );
    expect(screen.getByRole("list")).toBeDefined();
  });

  test("fails for a mail without texts, which the content loader rules out", () => {
    expect(() =>
      renderPanel("en", [
        { level: "disk-full", mail: "gone", received: GAME_START_TIME, read: false },
      ]),
    ).toThrow('There are no texts of the mail "disk-full/gone".');
  });
});

describe("mailTexts", () => {
  test("holds the texts of every mail of every level by its key", () => {
    expect([...mailTexts(content, "en").keys()].sort()).toEqual([
      "first-steps/welcome",
      "printer-floor2/printer-thanks",
      "room-list/thursday",
      "server-room-week/friday",
    ]);
  });
});

describe("receivedText", () => {
  test("is the weekday and the time on UTC in the language", () => {
    expect(receivedText("en", GAME_START_TIME)).toBe("Mon 8:00 AM");
    expect(receivedText("de", GAME_START_TIME)).toBe("Mo., 08:00");
  });
});
