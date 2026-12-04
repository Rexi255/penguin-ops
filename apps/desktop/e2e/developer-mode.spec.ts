// End-to-end test that release builds disable the hidden developer mode (ROADMAP M3.16, ADR 0015,
// ADR 0127). Both projects start the app with `--developer-mode`: the built app, which is not
// packaged, turns the developer mode on and offers the developer bench in the main menu; the
// packaged app, which is what players install, ignores the switch. `developer-bench.spec.ts` plays
// a level on the bench of the built app.
import type { DesktopApi } from "@penguin-ops/ui";

import { expect, test } from "./app";

test.use({ appArguments: ["--developer-mode"] });

/** The main menu's entries: with the developer bench only in a build that is not packaged. */
function menuEntries(packaged: boolean): string[] {
  return packaged ? ["Play", "Settings", "Quit"] : ["Play", "Settings", "Developer mode", "Quit"];
}

test("a packaged app ignores --developer-mode, a build that is not packaged turns it on", async ({
  page,
  packaged,
}) => {
  const menu = page.getByRole("navigation", { name: "Main menu" });
  await expect(menu.getByRole("button")).toHaveText(menuEntries(packaged));
  const info = await page.evaluate(() =>
    (Reflect.get(window, "penguinOps") as DesktopApi).getAppInfo(),
  );
  expect(info.developerMode).toBe(!packaged);
});
