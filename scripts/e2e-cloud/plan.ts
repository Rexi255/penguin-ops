// The commands of `npm run e2e:cloud` (ADR 0160). Electron refuses to start as root without
// `--no-sandbox`, and a cloud container runs everything as root. The end-to-end tests therefore
// run as an ordinary user under a virtual display (`xvfb-run`), with Playwright's output in a
// folder that user can write. The app itself is built as root before.

/** The ordinary user that runs the end-to-end tests. */
export const E2E_USER = "e2e";

/** One command line, as the program and its arguments. */
export interface Command {
  readonly program: string;
  readonly args: readonly string[];
}

/** What `npm run e2e:cloud` runs, in this order. */
export interface E2ePlan {
  /** Creates the user, or `undefined` if it exists. */
  readonly createUser: Command | undefined;
  readonly build: Command;
  readonly test: Command;
}

/**
 * The plan for a container where `userExists` tells whether the test user exists. `nodeBin` is
 * the folder of the running Node.js, which the test user gets first in its `PATH`; `outputDir` is
 * Playwright's output folder; `extraArgs` go to `playwright test` (for example a spec file).
 */
export function e2eCloudPlan(options: {
  readonly userExists: boolean;
  readonly nodeBin: string;
  readonly outputDir: string;
  readonly extraArgs: readonly string[];
}): E2ePlan {
  return {
    createUser: options.userExists
      ? undefined
      : { program: "useradd", args: ["--create-home", E2E_USER] },
    build: { program: "npm", args: ["run", "build"] },
    test: {
      program: "runuser",
      args: [
        "-u",
        E2E_USER,
        "--",
        "env",
        // The container's extra certificates are readable by root only; the tests need no network.
        "-u",
        "NODE_EXTRA_CA_CERTS",
        `PATH=${options.nodeBin}:/usr/local/bin:/usr/bin:/bin`,
        `HOME=/home/${E2E_USER}`,
        "xvfb-run",
        "--auto-servernum",
        "npx",
        "playwright",
        "test",
        "--project",
        "built",
        "--output",
        options.outputDir,
        ...options.extraArgs,
      ],
    },
  };
}
