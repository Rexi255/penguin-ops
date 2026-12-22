// The bash builtins `:`, `true` and `false`: they do nothing and return exit status 0 or 1.
// Unlike the programs of coreutils with the same names, the builtins read no options at all, so
// `true --help` writes nothing.

import type { RegisteredCommand } from "../command-registry";

export const colon: RegisteredCommand = { name: ":", run: () => ({ exitStatus: 0 }) };

export const trueCommand: RegisteredCommand = { name: "true", run: () => ({ exitStatus: 0 }) };

export const falseCommand: RegisteredCommand = { name: "false", run: () => ({ exitStatus: 1 }) };
