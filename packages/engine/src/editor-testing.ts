// Plays keys in the editor of `nano` (ADR 0195) and shows its screen as text. Only tests use it.

import {
  editorKey,
  type EditorOpening,
  type EditorRequest,
  type EditorSize,
  type EditorState,
  openEditor,
  typeInEditor,
} from "./editor";
import { type EditorRow, editorView } from "./editor-view";

export const TEST_SIZE: EditorSize = { rows: 12, columns: 80 };

/** An editor that just opened `text` as the file `notes.txt`. */
export function opened(text: string, opening: Partial<EditorOpening> = {}): EditorState {
  return openEditor({
    name: "notes.txt",
    text,
    message: "Read",
    lineNumbers: false,
    isNextFile: false,
    ...opening,
  });
}

/**
 * Presses `keys`: characters are typed one by one, and names stand in angle brackets, such as
 * `<^X>` or `<Enter>`. Stops after a request, which must be the last key.
 */
export function press(
  state: EditorState,
  keys: string,
  size = TEST_SIZE,
): { readonly state: EditorState; readonly request: EditorRequest | undefined } {
  let current = state;
  let request: EditorRequest | undefined;
  for (const [key] of keys.matchAll(/<[^<>]+>|[^]/gu)) {
    if (request !== undefined) {
      throw new Error(`the editor waits for its command, not for ${key}`);
    }
    const step =
      key.length > 2 && key.startsWith("<")
        ? editorKey(current, key.slice(1, -1), size)
        : typeInEditor(current, key, size);
    ({ state: current } = step);
    ({ request } = step);
  }
  return { state: current, request };
}

/** A row as text: `[…]` around reverse video and `|` before the character under the cursor. */
export function rowText(row: EditorRow): string {
  return row
    .map(({ text, style }) => {
      switch (style) {
        case "plain":
          return text;
        case "reverse":
          return `[${text}]`;
        case "cursor":
          return `|${text}`;
      }
    })
    .join("");
}

/** The rows of the text on the screen, without the empty ones at its end. */
export function textRows(state: EditorState, size = TEST_SIZE): string[] {
  const rows = editorView(state, size).rows.map(rowText);
  return rows.slice(0, rows.findLastIndex((row) => row !== "") + 1);
}

/** The status bar without its style and the spaces around it. */
export function statusText(state: EditorState, size = TEST_SIZE): string {
  return editorView(state, size)
    .status.map(({ text }) => text)
    .join("")
    .trim();
}
