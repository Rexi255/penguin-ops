// Schema of `content/playground.yaml` (ROADMAP M4.8a, ADR 0017, ADR 0165): the playground, a
// session on a base world without a ticket, rules, XP or save. The file names the world and how
// the session starts, like the `world` and `start` of a level, but its start files are always
// literal: the playground has no catalogs of its own. Its texts (a title and an intro) live in
// the UI catalogs under `playground.*`.
//
// What the schema cannot see is checked by the content loader (`content-loader.ts`): that the
// world, the start host and the owners and groups of the start files exist, and that the English
// UI catalog holds the playground's texts.

import { z } from "zod";

import { literalFileEntriesSchema } from "./file-entries-schema";
import { idSchema, type LevelStart, startFieldSchemas, toLevelStart } from "./level-schema";

/** The playground file format version that this schema reads. */
export const PLAYGROUND_FORMAT_VERSION = 1;

/** The checked playground. */
export interface Playground {
  readonly format: typeof PLAYGROUND_FORMAT_VERSION;
  /** Base world from `content/worlds/`; unset means the standard office world. */
  readonly world?: string;
  /** How the session starts: host, start directory and the literal start files. */
  readonly start: LevelStart;
}

const playgroundStartSchema = z
  .strictObject({
    ...startFieldSchemas,
    files: literalFileEntriesSchema("start file")
      .prefault({})
      .meta({ description: "Files and directories to create, by path; ~/ is the player's home." }),
  })
  .transform(toLevelStart);

/** Schema of `content/playground.yaml`. */
export const playgroundSchema = z
  .strictObject({
    format: z
      .literal(PLAYGROUND_FORMAT_VERSION, {
        error: `the playground format version must be ${String(PLAYGROUND_FORMAT_VERSION)}`,
      })
      .meta({ description: "Playground format version." }),
    world: idSchema("a world ID")
      .meta({ description: "Base world from content/worlds/. Default: the standard office world." })
      .optional(),
    start: playgroundStartSchema.prefault({}),
  })
  .transform((playground): Playground => ({
    format: playground.format,
    ...(playground.world === undefined ? {} : { world: playground.world }),
    start: playground.start,
  }))
  .meta({
    title: "PenguinOps playground",
    description: "The playground of PenguinOps: content/playground.yaml.",
  });

/** The form of the playground file as the YAML parser reads it. */
export type PlaygroundInput = z.input<typeof playgroundSchema>;
