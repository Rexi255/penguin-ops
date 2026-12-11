// A story character next to what they sent (ADR 0144): the portrait, then the character's name
// and role from the UI catalogs. An optional label, such as "From", stands before the name. The
// portrait is decorative; the name and role are the text that screen readers read.

import type { CharacterId } from "@penguin-ops/content";
import type { ReactNode } from "react";

import { InlineText } from "../texts/inline-text";
import { useTexts } from "../texts/texts-context";
import { Portrait } from "./portrait";

export interface CharacterCardProps {
  readonly character: CharacterId;
  /** The class of the card's element, which places it. */
  readonly className: string;
  /** Text before the name, such as the label "From". */
  readonly label?: ReactNode;
  readonly size?: "small" | "large";
}

export function CharacterCard({ character, className, label, size = "small" }: CharacterCardProps) {
  const ui = useTexts();
  const nameKey = `characters.${character}.name` as const;
  const roleKey = `characters.${character}.role` as const;
  return (
    <div className={`character-card ${className}`}>
      <Portrait character={character} size={size} />
      <p className="character-card__text">
        {label !== undefined && <span className="character-card__label">{label} </span>}
        <span className="character-card__name">
          <InlineText text={ui.rich(nameKey)} textKey={nameKey} />
        </span>
        <span className="character-card__role">
          <InlineText text={ui.rich(roleKey)} textKey={roleKey} />
        </span>
      </p>
    </div>
  );
}
