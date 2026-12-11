// The dossier in the side panel's Dossier tab (ROADMAP M3.12b, ADR 0119): the player's personnel
// file with the rank on white label tape, the XP and the solved tickets, then every achievement
// in the order of `content/progression.yaml`. An unlocked achievement says so in words, with the
// game's weekday and time when it was unlocked, next to the solved icon; one that is not
// unlocked yet says "Not yet" next to the lock, so neither the icon nor its colour alone carries
// the state. The heading of the achievements can take the focus, so a toast that opens the
// dossier gives it there.
//
// The dossier is a sheet of paper in a file folder with a tab (M4.D4d, ADR 0143); the folder is
// decorative and drawn by the styles around the sheet.

import type { Achievement } from "@penguin-ops/content";
import type { AchievementRecord } from "@penguin-ops/gameplay";
import type { RefObject } from "react";

import { Icon } from "../icons/icon";
import { receivedText } from "../mail/mail-texts";
import { InlineText, Inlines } from "../texts/inline-text";
import { useTexts } from "../texts/texts-context";
import type { AchievementView } from "../toasts/toasts";

export interface DossierPanelProps {
  /** The ID of the player's rank. */
  readonly rank: string;
  /** The game's XP. */
  readonly xp: number;
  /** How many tickets the player has solved. */
  readonly ticketsSolved: number;
  /** Every achievement of the content, in its order. */
  readonly achievements: readonly Achievement[];
  /** The achievements the player has unlocked. */
  readonly unlocked: readonly AchievementRecord[];
  /** The texts of every achievement by its ID. */
  readonly views: ReadonlyMap<string, AchievementView>;
  /** The heading of the achievements, which a toast gives the focus. */
  readonly headingRef?: RefObject<HTMLHeadingElement | null>;
}

export function DossierPanel({
  rank,
  xp,
  ticketsSolved,
  achievements,
  unlocked,
  views,
  headingRef,
}: DossierPanelProps) {
  const texts = useTexts();
  const unlockedAt = new Map(unlocked.map((record) => [record.id, record.unlocked]));
  const count = achievements.filter((achievement) => unlockedAt.has(achievement.id)).length;
  return (
    <div className="dossier">
      <div className="dossier__sheet">
        <dl className="dossier__facts">
          <div className="dossier__fact">
            <dt>
              <InlineText text={texts.rich("dossier.rank")} textKey="dossier.rank" />
            </dt>
            <dd>
              <span className="career__rank">{texts.rankName(rank)}</span>
            </dd>
          </div>
          <div className="dossier__fact">
            <dt>
              <InlineText text={texts.rich("dossier.xp")} textKey="dossier.xp" />
            </dt>
            <dd>
              <InlineText text={texts.rich("career.xp", { xp })} textKey="career.xp" />
            </dd>
          </div>
          <div className="dossier__fact">
            <dt>
              <InlineText text={texts.rich("dossier.tickets")} textKey="dossier.tickets" />
            </dt>
            <dd>{new Intl.NumberFormat(texts.language).format(ticketsSolved)}</dd>
          </div>
        </dl>
        <h2 ref={headingRef} className="dossier__heading" tabIndex={-1}>
          <InlineText text={texts.rich("dossier.achievements")} textKey="dossier.achievements" />
        </h2>
        <p className="dossier__count">
          <InlineText
            text={texts.rich("dossier.unlocked-count", {
              unlocked: count,
              count: achievements.length,
            })}
            textKey="dossier.unlocked-count"
          />
        </p>
        <ul className="achievements">
          {achievements.map((achievement) => {
            const view = views.get(achievement.id);
            if (view === undefined) {
              throw new Error(`There are no texts of the achievement "${achievement.id}".`);
            }
            const time = unlockedAt.get(achievement.id);
            return (
              <li
                key={achievement.id}
                className={`achievement achievement--${time === undefined ? "locked" : "unlocked"}`}
              >
                <Icon name={time === undefined ? "lock" : "solved"} />
                <div className="achievement__text">
                  <p className="achievement__title">
                    <Inlines inlines={view.title} />
                  </p>
                  <p className="achievement__description">
                    <Inlines inlines={view.description} />
                  </p>
                  <p className="achievement__state">
                    {time === undefined ? (
                      <InlineText text={texts.rich("dossier.locked")} textKey="dossier.locked" />
                    ) : (
                      <InlineText
                        text={texts.rich("dossier.unlocked", {
                          time: receivedText(texts.language, time),
                        })}
                        textKey="dossier.unlocked"
                      />
                    )}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
