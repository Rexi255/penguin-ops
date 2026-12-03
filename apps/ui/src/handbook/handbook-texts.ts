// The texts of the handbook's entries in the player's language (ROADMAP M3.11c, ADR 0117): the
// summary as one line, the explanation, and what every option and example does, with English
// where a further language lacks a text (ADR 0074); and the search over them.

import {
  type CatalogText,
  type Content,
  formatText,
  handbookTexts,
  type RichText,
  type RichTextInline,
} from "@penguin-ops/content";

/** The texts the handbook panel shows for one command. */
export interface HandbookView {
  readonly command: string;
  /** What the command does, one paragraph. */
  readonly summary: readonly RichTextInline[];
  readonly text: RichText;
  readonly options: readonly { readonly option: string; readonly description: RichText }[];
  readonly examples: readonly { readonly line: string; readonly description: RichText }[];
}

/**
 * The texts of every handbook entry of `content` in `language`, by command in the handbook's
 * order. Throws if a summary is more than one paragraph.
 */
export function handbookViews(
  content: Content,
  language: string,
): ReadonlyMap<string, HandbookView> {
  const views = new Map<string, HandbookView>();
  for (const [command, texts] of handbookTexts(content.handbook, language)) {
    views.set(command, {
      command,
      summary: oneLine(texts.summary, command),
      text: formatText(texts.text),
      options: texts.options.map(({ option, description }) => ({
        option,
        description: formatText(description),
      })),
      examples: texts.examples.map(({ line, description }) => ({
        line,
        description: formatText(description),
      })),
    });
  }
  return views;
}

/** The inline content of a summary, which must be one paragraph. */
function oneLine(text: CatalogText, command: string): readonly RichTextInline[] {
  const [block, ...rest] = formatText(text);
  if (block?.type !== "paragraph" || rest.length > 0) {
    throw new Error(`The handbook summary of "${command}" must be one paragraph.`);
  }
  return block.content;
}

/** The plain text of inline pieces, without their markup. */
export function plainText(inlines: readonly RichTextInline[]): string {
  return inlines
    .map((inline) => {
      switch (inline.type) {
        case "text":
        case "code":
          return inline.text;
        case "bold":
          return plainText(inline.children);
        case "break":
          return " ";
      }
    })
    .join("");
}

/**
 * The commands of `commands` that match the search `query`: those whose name or summary
 * contains every word of it, ignoring case. An empty query matches every command.
 */
export function searchHandbook(
  commands: readonly string[],
  views: ReadonlyMap<string, HandbookView>,
  query: string,
  language: string,
): readonly string[] {
  const words = query
    .toLocaleLowerCase(language)
    .split(/\s+/u)
    .filter((word) => word !== "");
  if (words.length === 0) {
    return commands;
  }
  return commands.filter((command) => {
    const view = views.get(command);
    const haystack = `${command} ${view === undefined ? "" : plainText(view.summary)}`;
    const lower = haystack.toLocaleLowerCase(language);
    return words.every((word) => lower.includes(word));
  });
}
