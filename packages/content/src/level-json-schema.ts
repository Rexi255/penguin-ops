// The JSON Schemas of level, world and playground files, generated from the zod schemas (ADR 0010,
// ADR 0068, ADR 0076, ADR 0165). Editors use them for completion and error highlighting in
// level.yaml, the world files and playground.yaml; VS Code's YAML extension finds them
// through .vscode/settings.json. The zod schema stays the authority: the JSON Schema cannot
// express every check (for example duplicate IDs or that a file path takes no "/" at its end).
// The generated files content/schemas/level.schema.json, world.schema.json and
// playground.schema.json are kept up to date by a test.

import { z } from "zod";

import { levelSchema } from "./level-schema";
import { playgroundSchema } from "./playground-schema";
import { baseWorldSchema } from "./world-schema";

/** Returns the JSON Schema (draft 7, which every editor reads) of `level.yaml` files. */
export function levelJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(levelSchema, { target: "draft-7", io: "input", unrepresentable: "throw" });
}

/** Returns the JSON Schema (draft 7) of `content/worlds/<world-id>.yaml` files. */
export function worldJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(baseWorldSchema, {
    target: "draft-7",
    io: "input",
    unrepresentable: "throw",
  });
}

/** Returns the JSON Schema (draft 7) of `content/playground.yaml`. */
export function playgroundJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(playgroundSchema, {
    target: "draft-7",
    io: "input",
    unrepresentable: "throw",
  });
}
