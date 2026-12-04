// Whether the hidden developer mode is on (ADR 0015, ADR 0127). It is for reviews of levels and
// never part of what players get: only a build that is not packaged (`npm run dev`, the built app
// of the end-to-end tests) turns it on, and only when it was started with the switch. An installed
// app ignores the switch.

/** The command-line switch that turns the developer mode on, for example `npm run dev:developer`. */
export const DEVELOPER_MODE_SWITCH = "--developer-mode";

/**
 * Whether the developer mode is on for an app started with the command line `argv`: never in a
 * packaged app (`app.isPackaged`), otherwise when `argv` holds `DEVELOPER_MODE_SWITCH` exactly.
 */
export function isDeveloperModeOn(isPackaged: boolean, argv: readonly string[]): boolean {
  return !isPackaged && argv.includes(DEVELOPER_MODE_SWITCH);
}
