// The portraits of the story's characters (ROADMAP M4.D5, ADR 0144): Kai Brenner, Jana Petersen
// and Herbert Zwerg (docs/STORY.md), drawn for the game as flat vector shapes without outlines,
// head and shoulders on a rounded tile of the scene's wall. Every shape takes its colour from a
// scene class in styles.css, so the colour schemes swap the portraits like the scenes; a portrait
// writes no colour of its own (`portrait.test.tsx` checks that). A portrait is decorative and
// hidden from screen readers: the character's name always stands next to it.
//
// - Kai, the chaotic trainer: messy hair in the gnome-hat red, a blue hoodie and a pencil behind
//   his ear that he will look for all day.
// - Jana, the orderly colleague: dark hair in a neat bun, glasses and a moss-green cardigan over a
//   white collar.
// - Herbert, the managing director: bald with a white fringe and moustache, a suit and a tie in
//   lamp amber.
//
// The player has no face of their own: their employee badge on the save slot screen shows the
// game's penguin as their photo (M4.D6, ADR 0145), drawn like the penguin of the office scene,
// its beak the ">" of a prompt (ADR 0040).

import type { CharacterId } from "@penguin-ops/content";

/** The width and height of a portrait's own coordinates. */
export const PORTRAIT_SIZE = 96;

/** Who a portrait shows: a story character, or the penguin as the player's badge photo. */
export type PortraitSubject = CharacterId | "penguin";

/** Every subject of a portrait, the story's characters first. */
export const PORTRAIT_SUBJECTS: readonly PortraitSubject[] = ["kai", "jana", "herbert", "penguin"];

export interface PortraitProps {
  readonly character: PortraitSubject;
  /** The size on screen: `small` next to a sender, `medium` on a badge, `large` on a promotion. */
  readonly size?: "small" | "medium" | "large";
}

export function Portrait({ character, size = "small" }: PortraitProps) {
  return (
    <svg
      className={`portrait portrait--${size}`}
      viewBox={`0 0 ${String(PORTRAIT_SIZE)} ${String(PORTRAIT_SIZE)}`}
      aria-hidden="true"
      focusable="false"
      data-character={character}
    >
      <rect className="scene__wall" width="96" height="96" rx="12" />
      <PortraitFigure character={character} />
    </svg>
  );
}

function PortraitFigure({ character }: { readonly character: PortraitSubject }) {
  switch (character) {
    case "kai":
      return <Kai />;
    case "jana":
      return <Jana />;
    case "herbert":
      return <Herbert />;
    case "penguin":
      return <Penguin />;
  }
}

/** The neck and the head, the same for every character. */
function Head() {
  return (
    <>
      <rect className="scene__skin" x="42" y="56" width="12" height="16" />
      <circle className="scene__skin" cx="48" cy="44" r="18" />
    </>
  );
}

function Kai() {
  return (
    <>
      {/* The hoodie, its hood behind the neck and its two strings. */}
      <rect className="scene__coat" x="16" y="70" width="64" height="40" rx="20" />
      <rect className="scene__coat" x="34" y="62" width="28" height="14" rx="7" />
      <Head />
      <rect className="scene__paper" x="40" y="74" width="2" height="10" />
      <rect className="scene__paper" x="54" y="74" width="2" height="10" />
      {/* Messy hair. */}
      <path
        className="scene__gnome-hat"
        d="M29 44 L28 31 L35 32 L36 22 L44 27 L50 18 L55 26 L63 22 L63 31 L69 34 L67 45 L63 35 L52 31 L40 34 L33 36 Z"
      />
      {/* The pencil behind his ear. */}
      <rect
        className="scene__lamp"
        x="64"
        y="32"
        width="4"
        height="18"
        rx="1"
        transform="rotate(20 66 41)"
      />
      <circle className="scene__dark" cx="41" cy="45" r="2" />
      <circle className="scene__dark" cx="55" cy="45" r="2" />
      <rect className="scene__dark" x="42" y="52" width="12" height="3" rx="1.5" />
    </>
  );
}

function Jana() {
  return (
    <>
      {/* The cardigan over a white collar. */}
      <rect className="scene__moss" x="16" y="70" width="64" height="40" rx="20" />
      <path className="scene__paper" d="M38 68 L48 80 L58 68 Z" />
      {/* The bun and the hair behind the head. */}
      <circle className="scene__wood-dark" cx="48" cy="20" r="8" />
      <circle className="scene__wood-dark" cx="48" cy="42" r="21" />
      <Head />
      {/* The parting, neat and straight. */}
      <path
        className="scene__wood-dark"
        d="M30 40 Q31 26 48 25 Q65 26 66 40 Q58 33 48 32 Q38 33 30 40 Z"
      />
      {/* Glasses: two frames, her eyes behind the lenses, and the bridge. */}
      <rect className="scene__dark" x="34" y="40" width="13" height="10" rx="3" />
      <rect className="scene__dark" x="49" y="40" width="13" height="10" rx="3" />
      <rect className="scene__skin" x="36" y="42" width="9" height="6" rx="2" />
      <rect className="scene__skin" x="51" y="42" width="9" height="6" rx="2" />
      <circle className="scene__dark" cx="40.5" cy="45" r="2" />
      <circle className="scene__dark" cx="55.5" cy="45" r="2" />
      <rect className="scene__dark" x="46" y="43" width="4" height="2" />
      <rect className="scene__dark" x="43" y="54" width="10" height="2" rx="1" />
    </>
  );
}

function Herbert() {
  return (
    <>
      {/* The suit, the shirt and the tie. */}
      <rect className="scene__furniture" x="14" y="70" width="68" height="40" rx="22" />
      <path className="scene__paper" d="M38 68 L48 84 L58 68 Z" />
      <path className="scene__lamp" d="M46 70 L50 70 L52 86 L48 92 L44 86 Z" />
      <Head />
      {/* The white fringe above his ears. */}
      <rect className="scene__paper" x="27" y="38" width="8" height="14" rx="4" />
      <rect className="scene__paper" x="61" y="38" width="8" height="14" rx="4" />
      <rect className="scene__paper" x="36" y="38" width="7" height="2" rx="1" />
      <rect className="scene__paper" x="53" y="38" width="7" height="2" rx="1" />
      <circle className="scene__dark" cx="40" cy="44" r="2" />
      <circle className="scene__dark" cx="56" cy="44" r="2" />
      {/* The moustache over a smile. */}
      <rect className="scene__paper" x="39" y="50" width="18" height="5" rx="2.5" />
      <rect className="scene__dark" x="44" y="57" width="8" height="2" rx="1" />
    </>
  );
}

function Penguin() {
  return (
    <>
      {/* The body with its white belly, cut off by the photo's lower edge. */}
      <ellipse className="scene__dark" cx="48" cy="98" rx="34" ry="34" />
      <ellipse className="scene__paper" cx="52" cy="100" rx="20" ry="28" />
      {/* The head, turned a little to the right like the penguin at its desk. */}
      <circle className="scene__dark" cx="46" cy="44" r="24" />
      <polyline className="scene__beak" points="66,38 78,45 66,52" />
      <circle className="scene__paper" cx="55" cy="40" r="5" />
      <circle className="scene__dark" cx="56" cy="40" r="2.5" />
    </>
  );
}
