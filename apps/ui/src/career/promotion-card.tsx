// A promotion as a story moment (ROADMAP M3.12c, ADR 0018, ADR 0120): in Story mode, completing
// a chapter that promotes the player covers the whole window with this moment, a modal dialog like
// the pause menu (M4.D6b, ADR 0146). "Promotion" prints out on yellow label tape, the new rank in
// display size on white tape; then the badge printer prints the player's new employee badge with
// the penguin's photo, the player's name and the new rank. Next to it stand Herbert Zwerg, who
// promotes the player (ADR 0132, ADR 0144), the moment's text from the UI catalogs and a button
// back to work, which has the focus. Esc closes the moment too. The tapes and the badge print out
// unless "reduce motion" is on, through the motion tokens.
//
// The badge repeats the heading's rank and the player's own name, so it is hidden from screen
// readers like the printer that holds it.

import { useEffect, useId, useRef } from "react";

import { CharacterCard } from "../portraits/character-card";
import { EmployeeBadge } from "./employee-badge";
import { InlineText } from "../texts/inline-text";
import { RichTextBlocks } from "../texts/rich-text";
import { useTexts } from "../texts/texts-context";

export interface PromotionCardProps {
  /** The ID of the rank the player was promoted to. */
  readonly rank: string;
  /** The player's user name, printed on the new badge. */
  readonly userName: string;
  /** Closes the card and returns to the game. */
  readonly onContinue: () => void;
}

export function PromotionCard({ rank, userName, onContinue }: PromotionCardProps) {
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
        <div className="promotion__stage">
          <div className="promotion__printer" aria-hidden="true">
            <span className="promotion__printer-body">
              <span className="promotion__printer-light" />
              <span className="promotion__printer-slot" />
            </span>
            <span className="promotion__tray">
              <span className="promotion__badge employee-badge">
                <EmployeeBadge
                  photo="penguin"
                  label={
                    <InlineText
                      text={texts.rich("promotion.badge-label")}
                      textKey="promotion.badge-label"
                    />
                  }
                >
                  {/* The player's name is a value: shown as typed, never read as markup. */}
                  <span className="promotion__badge-name">{userName}</span>
                  <span className="career__rank">{texts.rankName(rank)}</span>
                </EmployeeBadge>
              </span>
            </span>
          </div>
          <div className="promotion__words">
            <CharacterCard character="herbert" className="promotion__presenter" size="large" />
            <div id={textId} className="promotion__text">
              <RichTextBlocks text={texts.promotionText(rank)} />
            </div>
            <button ref={button} type="button" className="button" onClick={onContinue}>
              <InlineText text={texts.rich("promotion.continue")} textKey="promotion.continue" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
