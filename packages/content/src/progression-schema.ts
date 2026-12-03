// Schema of `content/progression.yaml` (ROADMAP M3.12, ADR 0118): the ranks of the game in the
// order the player reaches them. A chapter of `content/chapters.yaml` names the rank that its
// completion promotes the player to (`promotion`); the names of the ranks live in the UI catalogs
// (`ranks.<rank-id>`), so the file holds only IDs.
//
// What the schema cannot see is checked by the content loader (`content-loader.ts`): that every
// promotion is a rank, that the promotions rise in the order of the chapters, and that every rank
// has a name.

import { z } from "zod";

import { idSchema, reportDuplicates } from "./level-schema";

/** The progression file format version that this schema reads. */
export const PROGRESSION_FORMAT_VERSION = 1;

/** The checked progression file. */
export interface Progression {
  readonly format: typeof PROGRESSION_FORMAT_VERSION;
  /**
   * The rank IDs from the lowest to the highest. A new game starts at the first rank; a chapter
   * promotes to a later one.
   */
  readonly ranks: readonly string[];
}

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
  })
  .transform((file): Progression => file)
  .meta({
    title: "PenguinOps progression",
    description: "The ranks of the game (docs/LEVEL-AUTHORING.md).",
  });
