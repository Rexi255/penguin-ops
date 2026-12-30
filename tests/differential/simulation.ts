// Runs a differential case in the simulation the way `reference-script.ts` runs it on a real system:
// the same line, `bash ../case.sh`, in the same directory, with the output in files.
import {
  buildWorld,
  COMMANDS,
  createCommandLookup,
  createGameClock,
  createSession,
  findHost,
  lookup,
  parse,
  runScript,
  type Session,
  type World,
} from "@penguin-ops/engine";

import type { DifferentialCase } from "./case-files.ts";
import type { Outcome } from "./recording.ts";
import { CASE_LINE, PLAY_DIRECTORY, SETUP_LINE, WORK_DIRECTORY } from "./reference-script.ts";

const HOST = "ws01";
const USER = "alice";
const START = Date.UTC(2026, 11, 22, 10, 30, 0);
const COMMAND_LOOKUP = createCommandLookup(COMMANDS);

/** The simulation stopped the case, because the game does not simulate something in it. */
export interface NotSimulated {
  readonly notSimulated: string;
}

/** What `differentialCase` does in the simulation. */
export function simulate(differentialCase: DifferentialCase): Outcome | NotSimulated {
  const clock = createGameClock(START);
  let world = buildWorld(
    {
      hosts: [
        {
          name: HOST,
          groups: [
            { name: "root", gid: 0 },
            { name: USER, gid: 1000 },
          ],
          users: [
            { name: "root", uid: 0 },
            { name: USER, uid: 1000 },
          ],
          files: {
            "/home/alice/": {},
            [`${PLAY_DIRECTORY}/`]: { owner: USER },
            [`${WORK_DIRECTORY}/`]: { owner: USER },
            [`${PLAY_DIRECTORY}/setup.sh`]: { owner: USER, content: differentialCase.setup },
            [`${PLAY_DIRECTORY}/case.sh`]: { owner: USER, content: differentialCase.script },
          },
        },
      ],
    },
    clock,
  );
  let session = createSession(world, HOST, USER);
  const lines = [
    // Two steps, so that OLDPWD is the same as on the real system.
    `cd ${PLAY_DIRECTORY}`,
    "cd work",
    `HOME=${WORK_DIRECTORY}`,
    "umask 022",
    SETUP_LINE,
    CASE_LINE,
  ];
  for (const line of lines) {
    const parsed = parse(line);
    if (!parsed.ok) {
      throw new Error(`does not parse: ${line}`);
    }
    const result = runScript({
      ...{ world, session, script: parsed.script, commands: COMMAND_LOOKUP, clock },
      terminal: { columns: 80 },
    });
    ({ world, session } = result);
    const event = result.events.at(0);
    if (event !== undefined || result.waiting !== undefined) {
      return { notSimulated: JSON.stringify(event ?? "waits for the terminal") };
    }
    if (line === SETUP_LINE) {
      const message = readFile(world, session, "err");
      if (session.exitStatus !== 0 || message !== "") {
        throw new Error(`the setup of "${differentialCase.topic}" fails: ${message}`);
      }
    }
  }
  return {
    stdout: readFile(world, session, "out"),
    stderr: readFile(world, session, "err"),
    status: session.exitStatus,
  };
}

function readFile(world: World, session: Session, name: string): string {
  const host = findHost(world, HOST);
  if (host === undefined) {
    throw new Error("the world has no host");
  }
  const found = lookup(host.root, session.credentials, "/", `${PLAY_DIRECTORY}/${name}`);
  return found.ok && found.node.kind === "file" ? found.node.content : "";
}
