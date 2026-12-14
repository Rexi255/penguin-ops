// The employee badge of Gnomefield GmbH (ROADMAP M4.D6, ADR 0145): a card of paper with a strap of
// gnome-hat red along its top edge that carries the company's logo and name and the hole for the
// lanyard; below it the photo, the card's text and, at the right, a label such as the slot's name. The save
// slot screen shows each slot as a badge; the promotion prints a new one (M4.D6b).
//
// The badge draws only its face: the element that holds it, a button on the save slot screen,
// gives it the class `employee-badge`, so that it can be a control or a plain card. The strap, the
// logo, the photo and the company's name are decoration and hidden from screen readers; the
// company's name is drawn as generated content, like a logo, so that it is no text of a button
// that holds the badge (axe's label-content-name-mismatch). The label and the text are the badge's
// content, in the order a screen reader reads them.

import type { ReactNode } from "react";

import { Icon } from "../icons/icon";
import { Portrait } from "../portraits/portrait";
import { useTexts } from "../texts/texts-context";

/** What the badge's photo shows: the penguin for a game, nothing yet, or a lock for a save that cannot be played. */
export type BadgePhoto = "penguin" | "blank" | "locked";

export interface EmployeeBadgeProps {
  readonly photo: BadgePhoto;
  /** The label at the badge's right, such as "Slot 1". */
  readonly label: ReactNode;
  /** The badge's text next to the photo. */
  readonly children: ReactNode;
}

export function EmployeeBadge({ photo, label, children }: EmployeeBadgeProps) {
  const texts = useTexts();
  return (
    <>
      {/* The company's name is a logotype: the strap draws it as generated content from this
          attribute, so it is no text of the control that holds the badge. */}
      <span
        className="employee-badge__strap"
        aria-hidden="true"
        data-company={texts.plain("badge.company")}
      >
        <GnomefieldLogo />
      </span>
      <span className="employee-badge__body">
        <span
          className={`employee-badge__photo employee-badge__photo--${photo}`}
          aria-hidden="true"
        >
          <BadgePhotoContent photo={photo} />
        </span>
        {/* The label comes first, so the badge's text reads in the order of its accessible name;
            the grid places it at the right. */}
        <span className="employee-badge__label">{label}</span>{" "}
        <span className="employee-badge__text">{children}</span>
      </span>
    </>
  );
}

function BadgePhotoContent({ photo }: { readonly photo: BadgePhoto }) {
  switch (photo) {
    case "penguin":
      return <Portrait character="penguin" size="medium" />;
    case "blank":
      return null;
    case "locked":
      return <Icon name="lock" />;
  }
}

/**
 * The logo of Gnomefield GmbH: a garden gnome's face under its pointed hat, with a round nose and
 * a full beard, printed in paper and ink on the red strap.
 */
function GnomefieldLogo() {
  return (
    <svg className="employee-badge__logo" viewBox="0 0 24 24" focusable="false">
      <path className="employee-badge__logo-beard" d="M5 12 H19 Q19 22 12 23 Q5 22 5 12 Z" />
      <path className="employee-badge__logo-hat" d="M3 12 L12 1 L21 12 Z" />
      <circle className="employee-badge__logo-nose" cx="12" cy="13.5" r="2.5" />
    </svg>
  );
}
