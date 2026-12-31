// The screen of the editor `nano` (ADR 0195), a full-screen program like the pager: the title bar,
// the text with the cursor, the status bar with nano's messages and questions, and the shortcuts.
// `editorView` of the engine lays it out in cells. The keys reach the editor through the
// terminal's text field, which keeps the focus under it. The game's own notices stand in the status
// bar in the game's face.

import {
  type EditorNotice,
  type EditorRow,
  type EditorSegment,
  type EditorSize,
  type EditorState,
  editorView,
} from "@penguin-ops/engine";
import { useMemo } from "react";

import { useTexts } from "../texts/texts-context";
import type { Texts } from "../texts/ui-texts";

export interface EditorProps {
  readonly editor: EditorState;
  readonly size: EditorSize;
}

export function Editor({ editor, size }: EditorProps) {
  const texts = useTexts();
  const view = useMemo(() => editorView(editor, size), [editor, size]);
  return (
    <div className="pager" role="document" aria-label={texts.plain("terminal.editor")}>
      {view.title !== undefined && (
        <div className="pager__row">
          <span className="editor__reverse">{view.title}</span>
        </div>
      )}
      {view.rows.map((row, index) => (
        // The rows of a screen are drawn anew with every key, so their place is their key.
        <Row key={index} row={row} />
      ))}
      <div className="editor__bars">
        <div className="pager__row editor__status" role="status">
          {view.notice === undefined ? (
            <Segments row={view.status} />
          ) : (
            <span className="editor__notice">{noticeText(texts, view.notice)}</span>
          )}
        </div>
        {view.shortcuts.map((row, index) => (
          <Row key={index} row={row} />
        ))}
      </div>
    </div>
  );
}

function noticeText(texts: Texts, notice: EditorNotice): string {
  switch (notice.kind) {
    case "help":
      return texts.plain("terminal.editor-help");
    case "large-text":
      return texts.plain("terminal.editor-large-text");
    case "key":
      return texts.plain("terminal.editor-key", { key: notice.key });
  }
}

/** The class of each style; plain text has none. */
const SEGMENT_CLASSES: Readonly<Record<EditorSegment["style"], string | undefined>> = {
  plain: undefined,
  reverse: "editor__reverse",
  cursor: "editor__cursor",
};

function Row({ row }: { readonly row: EditorRow }) {
  return (
    <div className="pager__row">
      <Segments row={row} />
    </div>
  );
}

function Segments({ row }: { readonly row: EditorRow }) {
  return row.map((segment, index) => (
    <span key={index} className={SEGMENT_CLASSES[segment.style]}>
      {segment.text}
    </span>
  ));
}
