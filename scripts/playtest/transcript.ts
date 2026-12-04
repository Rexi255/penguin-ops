// The record of a play test (ROADMAP M3.17, ADR 0128): after every action, what the terminal added,
// the ticket panel and the rules panel of the developer bench when they changed, and a screenshot.
// `transcriptMarkdown` writes it as one Markdown file per language, which Claude reads with the
// screenshots to write the play test's findings.

import type { PlayColorScheme, PlayLanguage } from "./play-file.ts";

/** What one action changed on the bench. */
export interface PlayStep {
  /** The action, as `actionTitle` gives it; "start" for the bench before the first action. */
  readonly title: string;
  /** The screenshot's file name, next to the transcript. */
  readonly screenshot: string;
  /** What the terminal shows since the step before (`terminalDelta`). */
  readonly terminal: string;
  /** The ticket panel's text, when it changed since the step before. */
  readonly ticket: string | undefined;
  /** The rules panel's text, when it changed since the step before. */
  readonly rules: string | undefined;
}

/** A play test in one language. */
export interface PlayRun {
  readonly playFile: string;
  readonly level: string;
  readonly step: string | undefined;
  readonly language: PlayLanguage;
  readonly player: string;
  readonly colorScheme: PlayColorScheme;
  readonly steps: readonly PlayStep[];
  /** The errors and warnings the page reported; a play test expects none. */
  readonly pageErrors: readonly string[];
}

/** The marker of a terminal whose text did not go on from the text before. */
export const SCREEN_CHANGED = "(the screen changed; its whole text follows)\n";

/**
 * What the terminal shows now that it did not show before. The last line of `before` is the
 * input line, which the next action types into, so the text goes on from the lines before it:
 * the result starts with the input line as it was entered. When the screen did not go on from
 * them (a screen clear, a new terminal), the result is the whole text after a marker.
 */
export function terminalDelta(before: string, after: string): string {
  const finished = before.slice(0, before.lastIndexOf("\n") + 1);
  if (after.startsWith(finished)) {
    return after.slice(finished.length);
  }
  return `${SCREEN_CHANGED}${after}`;
}

/** The file name of a step's screenshot: number, language and the action in a few words. */
export function screenshotName(index: number, language: PlayLanguage, title: string): string {
  const words = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .slice(0, 40)
    .replace(/-+$/u, "");
  return `${String(index).padStart(2, "0")}-${language}-${words === "" ? "action" : words}.png`;
}

/** A fenced block whose fence is longer than any run of backticks in `text`. */
function fenced(text: string): string {
  const longest = Math.max(2, ...[...text.matchAll(/`+/gu)].map((match) => match[0].length));
  const fence = "`".repeat(longest + 1);
  return `${fence}text\n${text.replace(/\n$/u, "")}\n${fence}`;
}

/** The transcript of a play test in one language as Markdown. */
export function transcriptMarkdown(run: PlayRun): string {
  const lines = [
    `# Play test: ${run.level} (${run.language})`,
    "",
    `- Play file: ${run.playFile}`,
    `- Level: ${run.level}, ${run.step === undefined ? "from the beginning" : `from the step ${run.step}`}`,
    `- Language: ${run.language}, player: ${run.player}, colour scheme: ${run.colorScheme}`,
    `- Page errors: ${run.pageErrors.length === 0 ? "none" : String(run.pageErrors.length)}`,
    ...run.pageErrors.map((error) => `  - ${error}`),
  ];
  run.steps.forEach((step, index) => {
    lines.push("", `## ${String(index)}. ${step.title}`, "", `Screenshot: ${step.screenshot}`, "");
    lines.push("Terminal:", "", fenced(step.terminal === "" ? "(no change)" : step.terminal));
    if (step.ticket !== undefined) {
      lines.push("", "Ticket panel:", "", fenced(step.ticket));
    }
    if (step.rules !== undefined) {
      lines.push("", "Rules:", "", fenced(step.rules));
    }
  });
  return `${lines.join("\n")}\n`;
}
