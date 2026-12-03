// Schema of `content/progression.yaml` (ROADMAP M3.12, ADR 0118, ADR 0119): the ranks of the
// game in the order the player reaches them, and the achievements with the condition that
// unlocks each. A chapter of `content/chapters.yaml` names the rank that its completion promotes
// the player to (`promotion`); the names of the ranks (`ranks.<rank-id>`) and the title and
// description of every achievement (`achievements.<id>.title`, `.description`) live in the UI
// catalogs, so the file holds only IDs and conditions.
//
// What the schema cannot see is checked by the content loader (`content-loader.ts`): that every
// promotion is a rank, that the promotions rise in the order of the chapters, that every command
// of a `command_used` condition has a handbook entry, and that every rank and achievement has its
// texts.

import { z } from "zod";

import { COMMAND_PATTERN } from "./handbook";
import { idSchema, reportDuplicates } from "./level-schema";

/** The progression file format version that this schema reads. */
export const PROGRESSION_FORMAT_VERSION = 1;

/**
 * What unlocks an achievement (ADR 0119): a number the game has reached, or a command the player
 * has run.
 *
 * - `tickets_solved`: at least `count` tickets are solved;
 * - `extra_goals_reached`: at least `count` extra goals are reached;
 * - `chapters_completed`: at least `count` chapters have every ticket solved;
 * - `xp`: the game has at least `xp` XP;
 * - `command_used`: the player has run the command `command` at least once, in any ticket.
 */
export type AchievementCondition =
  | { readonly kind: "tickets_solved"; readonly count: number }
  | { readonly kind: "extra_goals_reached"; readonly count: number }
  | { readonly kind: "chapters_completed"; readonly count: number }
  | { readonly kind: "xp"; readonly xp: number }
  | { readonly kind: "command_used"; readonly command: string };

/** An achievement: its stable ID and the condition that unlocks it. */
export interface Achievement {
  /** Stable kebab-case ID; save files and the UI catalogs use it. */
  readonly id: string;
  readonly when: AchievementCondition;
}

/** The checked progression file. */
export interface Progression {
  readonly format: typeof PROGRESSION_FORMAT_VERSION;
  /**
   * The rank IDs from the lowest to the highest. A new game starts at the first rank; a chapter
   * promotes to a later one.
   */
  readonly ranks: readonly string[];
  /** The achievements in the order the Personnel file lists them (default: none). */
  readonly achievements: readonly Achievement[];
}

/** The condition types and what each one means, in the order the error messages list them. */
export const ACHIEVEMENT_CONDITIONS = {
  tickets_solved: "At least this many tickets are solved.",
  extra_goals_reached: "At least this many extra goals are reached.",
  chapters_completed: "At least this many chapters have every ticket solved.",
  xp: "The game has at least this many XP.",
  command_used: "The player has run this command at least once.",
} as const;

type ConditionType = keyof typeof ACHIEVEMENT_CONDITIONS;

const CONDITION_LIST = Object.keys(ACHIEVEMENT_CONDITIONS).join(", ");

const countSchema = (type: ConditionType) =>
  z
    .int({ error: "the number must be a whole number" })
    .positive({ error: "the number must be at least 1" })
    .meta({ description: ACHIEVEMENT_CONDITIONS[type] })
    .optional();

// A loose object: the check of `conditionSchema` reports unknown keys itself, with the list of
// conditions.
const conditionObjectSchema = z.looseObject({
  tickets_solved: countSchema("tickets_solved"),
  extra_goals_reached: countSchema("extra_goals_reached"),
  chapters_completed: countSchema("chapters_completed"),
  xp: countSchema("xp"),
  command_used: z
    .string({ error: "a command is a name, for example grep" })
    .regex(COMMAND_PATTERN, { error: "not a valid command name" })
    .meta({ description: ACHIEVEMENT_CONDITIONS.command_used })
    .optional(),
});

type ConditionInput = z.output<typeof conditionObjectSchema>;

const conditionSchema = conditionObjectSchema
  .superRefine((input, context) => {
    const unknown = Object.keys(input).filter((key) => !Object.hasOwn(ACHIEVEMENT_CONDITIONS, key));
    for (const key of unknown) {
      context.addIssue({
        code: "custom",
        path: [key],
        message: `unknown condition "${key}"; the conditions are ${CONDITION_LIST}`,
      });
    }
    const types = presentConditions(input);
    if (unknown.length === 0 && types.length !== 1) {
      context.addIssue({
        code: "custom",
        message:
          types.length === 0
            ? `an achievement needs one condition: ${CONDITION_LIST}`
            : `an achievement has exactly one condition, not ${types.join(" and ")}`,
      });
    }
  })
  .transform(toCondition);

/** The condition types that have a value in the object. */
function presentConditions(input: ConditionInput): ConditionType[] {
  return (Object.keys(ACHIEVEMENT_CONDITIONS) as ConditionType[]).filter(
    (type) => input[type] !== undefined,
  );
}

/** Turns a condition object that passed the checks into an `AchievementCondition`. */
function toCondition(input: ConditionInput): AchievementCondition {
  if (input.tickets_solved !== undefined) {
    return { kind: "tickets_solved", count: input.tickets_solved };
  }
  if (input.extra_goals_reached !== undefined) {
    return { kind: "extra_goals_reached", count: input.extra_goals_reached };
  }
  if (input.chapters_completed !== undefined) {
    return { kind: "chapters_completed", count: input.chapters_completed };
  }
  if (input.xp !== undefined) return { kind: "xp", xp: input.xp };
  if (input.command_used !== undefined)
    return { kind: "command_used", command: input.command_used };
  // The check of conditionSchema runs first, so a condition always has one type here.
  throw new Error("an achievement condition without a type passed the checks");
}

const achievementSchema = z.strictObject({
  id: idSchema("an achievement ID").meta({
    description: "Stable achievement ID; save files and the UI catalogs use it.",
  }),
  when: conditionSchema,
});

/** Schema of `content/progression.yaml`. */
export const progressionSchema = z
  .strictObject({
    format: z
      .literal(PROGRESSION_FORMAT_VERSION, {
        error: `the progression format version must be ${String(PROGRESSION_FORMAT_VERSION)}`,
      })
      .meta({ description: "Progression file format version." }),
    ranks: z
      .array(idSchema("a rank ID"))
      .min(1, { error: "the game needs at least one rank" })
      .superRefine((ranks, context) => {
        reportDuplicates(ranks, "the rank ID", context);
      })
      .meta({
        description:
          "Rank IDs from the lowest to the highest; a new game starts at the first one. " +
          "Stable: save files and text catalogs use them.",
      }),
    achievements: z
      .array(achievementSchema)
      .default([])
      .superRefine((achievements, context) => {
        reportDuplicates(
          achievements.map((achievement) => achievement.id),
          "the achievement ID",
          context,
          (index) => [index, "id"],
        );
      })
      .meta({ description: "The achievements and what unlocks each. Optional." }),
  })
  .transform((file): Progression => file)
  .meta({
    title: "PenguinOps progression",
    description: "The ranks and achievements of the game (docs/LEVEL-AUTHORING.md).",
  });
