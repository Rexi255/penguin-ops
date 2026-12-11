// A promotion as a story moment (ROADMAP M3.12c, ADR 0018, ADR 0120): in Story mode, completing
// a chapter that promotes the player shows this card over the game, a modal dialog like the pause
// menu. "Promotion" prints out on yellow label tape, the new rank in display size on white tape,
// then the moment's text from the UI catalogs and a button back to work, which has the focus. Esc
// closes the card too. The tapes print out at the label maker's speed unless "reduce motion" is
// on, through the motion tokens.
//
// Herbert Zwerg, the managing director, promotes the player (ADR 0132), so his portrait, name and
// role stand above the moment's text (M4.D5, ADR 0144).

import { useEffect, useId, useRef } from "react";

import { CharacterCard } from "../portraits/character-card";
import { InlineText } from "../texts/inline-text";
import { RichTextBlocks } from "../texts/rich-text";
import { useTexts } from "../texts/texts-context";

export interface PromotionCardProps {
  /** The ID of the rank the player was promoted to. */
  readonly rank: string;
  /** Closes the card and returns to the game. */
  readonly onContinue: () => void;
}

export function PromotionCard({ rank, onContinue }: PromotionCardProps) {
  const texts = useTexts();
  const headingId = useId();
  const textId = useId();
  const button = useRef<HTMLButtonElement>(null);

  // The button has the focus, so Enter, like Esc, returns to the game at once.
  useEffect(() => {
    button.current?.focus();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.repeat) {
        event.preventDefault();
        onContinue();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [onContinue]);

  return (
    <div className="promotion">
      <div
        className="promotion__dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        aria-describedby={textId}
      >
        <h2 id={headingId} className="promotion__heading">
          <span className="promotion__label">
            <InlineText text={texts.rich("promotion.label")} textKey="promotion.label" />
          </span>{" "}
          <span className="promotion__rank">{texts.rankName(rank)}</span>
        </h2>
        <CharacterCard character="herbert" className="promotion__presenter" size="large" />
        <div id={textId} className="promotion__text">
          <RichTextBlocks text={texts.promotionText(rank)} />
        </div>
        <button ref={button} type="button" className="button" onClick={onContinue}>
          <InlineText text={texts.rich("promotion.continue")} textKey="promotion.continue" />
        </button>
      </div>
    </div>
  );
}
