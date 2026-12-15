// @vitest-environment jsdom
// Tests of the developer bench (ROADMAP M3.16, ADR 0127): it plays any level from any step, in
// either language and as either reference player, plays reference solutions in the terminal, shows
// hints and the state of every rule after every input, and returns to the main menu.
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeAll, describe, expect, test, vi } from "vitest";

import { loadBundledContent } from "../content/bundled-content";
import { TextsProvider } from "../texts/texts-context";
import { createTexts } from "../texts/ui-texts";
import { DeveloperScreen } from "./developer-screen";

const content = loadBundledContent();

beforeAll(() => {
  // jsdom lays nothing out, so it has no scrollIntoView; the ticket panel scrolls to new texts.
  Element.prototype.scrollIntoView = vi.fn<Element["scrollIntoView"]>();
  // index.html gives the page its title, and the app its language.
  document.title = "PenguinOps";
  document.documentElement.lang = "en";
});

afterEach(() => {
  cleanup();
});

function renderBench(onBack = vi.fn()) {
  // The app's texts are English; the bench sets the ticket's language itself.
  render(
    <TextsProvider texts={createTexts(content.uiCatalogs, "en")}>
      <DeveloperScreen content={content} language="en" onBack={onBack} />
    </TextsProvider>,
  );
  return onBack;
}

function rules() {
  return within(screen.getByRole("region", { name: "Rules" }));
}

function ticket() {
  return within(screen.getByRole("region", { name: "Ticket" }));
}

/** Matches the element whose whole text is `text`, also across child elements. */
function wholeText(text: string) {
  return (_content: string, element: Element | null) =>
    element?.tagName === "P" && element.textContent === text;
}

function terminal() {
  return within(screen.getByRole("main", { name: "Terminal" }));
}

/** Every rule in the rules panel as "holds <rule>" or "fails <rule>", in document order. */
function ruleLines(): string[] {
  const items = screen.getByRole("region", { name: "Rules" }).querySelectorAll(".developer-rule");
  return [...items].map((item) => {
    const state = item.querySelector(":scope > .developer-rule__state")?.textContent ?? "";
    const rule = item.querySelector(":scope > code")?.textContent ?? "";
    return `${state} ${rule}`;
  });
}

describe("the developer bench", () => {
  test("starts with the first level, the terminal focused and every rule failing", () => {
    renderBench();
    expect(screen.getByRole("heading", { level: 1, name: "Developer mode" })).toBeDefined();
    expect(screen.getByLabelText<HTMLSelectElement>("Level").value).toBe("first-steps");
    expect(screen.getByLabelText<HTMLSelectElement>("Step").disabled).toBe(true);
    expect(ticket().getByRole("heading", { name: "First steps" })).toBeDefined();
    expect(document.activeElement).toBe(terminal().getByRole("textbox"));
    expect(rules().getByText("Ticket: not solved")).toBeDefined();
    expect(ruleLines()).toEqual([
      "fails cwd_is: ~/welcome",
      'fails output_contains: "No such file or directory"',
    ]);
  });

  test("shows the rules and the output after every input", async () => {
    renderBench();
    await userEvent.keyboard("ls nothing{Enter}");
    expect(rules().getByText(wholeText("tip-spelling: shown"))).toBeDefined();
    expect(rules().getByText(/^ls: cannot access 'nothing'/u)).toBeDefined();
    await userEvent.keyboard("cd welcome{Enter}");
    expect(rules().getByText("Ticket: solved")).toBeDefined();
    expect(ruleLines()[0]).toBe("holds cwd_is: ~/welcome");
    expect(ticket().getAllByText("Solved").length).toBeGreaterThan(0);
  });

  test("jumps to a step of a level with steps", async () => {
    renderBench();
    await userEvent.selectOptions(screen.getByLabelText("Level"), "project-folders");
    const step = screen.getByLabelText<HTMLSelectElement>("Step");
    expect(step.disabled).toBe(false);
    expect([...step.options].map((option) => option.value)).toEqual(["", "folders", "notes"]);
    await userEvent.selectOptions(step, "notes");
    expect(rules().getByText(/: completed$/u).textContent).toBe("folders: completed");
    expect(rules().getByText(/: current$/u).textContent).toBe("notes: current");
    expect(document.activeElement).toBe(terminal().getByRole("textbox"));
  });

  test("plays a reference solution in the terminal", async () => {
    renderBench();
    await userEvent.selectOptions(screen.getByLabelText("Level"), "project-folders");
    await userEvent.selectOptions(screen.getByLabelText("Solution"), "2");
    await userEvent.click(screen.getByRole("button", { name: "Auto-play" }));
    expect(screen.getByRole("main", { name: "Terminal" }).textContent).toContain(
      "alice@it-pc03:~$ mkdir -p ~/projects/relaunch/docs ~/projects/relaunch/drafts",
    );
    expect(rules().getByText("Ticket: solved")).toBeDefined();
    expect(rules().getByText(wholeText("readme (20 XP): reached"))).toBeDefined();
    expect(document.activeElement).toBe(terminal().getByRole("textbox"));
  });

  test("offers every reference solution of the level and starts again with the first", async () => {
    renderBench();
    const solution = screen.getByLabelText<HTMLSelectElement>("Solution");
    expect([...solution.options].map((option) => option.value)).toEqual(["1", "2", "3"]);
    await userEvent.selectOptions(solution, "3");
    await userEvent.selectOptions(screen.getByLabelText("Level"), "disk-full");
    expect(solution.value).toBe("1");
  });

  test("switches the language during the ticket and keeps its progress", async () => {
    renderBench();
    await userEvent.selectOptions(screen.getByLabelText("Level"), "project-folders");
    await userEvent.selectOptions(screen.getByLabelText("Step"), "notes");
    await userEvent.selectOptions(screen.getByLabelText("Language"), "de");
    expect(ticket().getByRole("heading", { name: "Neue Projektordner" })).toBeDefined();
    expect(rules().getByText(/: completed$/u).textContent).toBe("folders: completed");
    await userEvent.keyboard("touch ~/projects/relaunch/docs/notes.txt{Enter}");
    expect(rules().getByText("Ticket: solved")).toBeDefined();
  });

  test("plays as the other reference player", async () => {
    renderBench();
    await userEvent.selectOptions(screen.getByLabelText("Player"), "max-2");
    await userEvent.keyboard("pwd{Enter}");
    expect(terminal().getByText("/home/max-2")).toBeDefined();
  });

  test("restarts the ticket", async () => {
    renderBench();
    await userEvent.keyboard("cd welcome{Enter}");
    expect(rules().getByText("Ticket: solved")).toBeDefined();
    await userEvent.click(screen.getByRole("button", { name: "Restart" }));
    expect(rules().getByText("Ticket: not solved")).toBeDefined();
    expect(screen.getByRole("main", { name: "Terminal" }).textContent).not.toContain("cd welcome");
  });

  test("shows the next hint in the ticket", async () => {
    renderBench();
    await userEvent.click(screen.getByRole("button", { name: "Next hint" }));
    expect(
      ticket().getAllByText(
        "Your home directory contains a few folders. Which command lists them?",
      ),
    ).not.toEqual([]);
  });

  test("returns to the main menu", async () => {
    const onBack = renderBench();
    await userEvent.click(screen.getByRole("button", { name: "Main menu" }));
    expect(onBack).toHaveBeenCalledOnce();
  });

  test("has no accessibility violations that axe-core finds", async () => {
    renderBench();
    await userEvent.selectOptions(screen.getByLabelText("Level"), "disk-full");
    await userEvent.keyboard("ls{Enter}");
    let violations: string[] = [];
    await act(async () => {
      const results = await axe.run(document, {
        runOnly: {
          type: "tag",
          values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"],
        },
        rules: { "color-contrast": { enabled: false } },
      });
      violations = results.violations.map(({ id }) => id);
    });
    expect(violations).toEqual([]);
  });
});
