// End-to-end test of the developer bench (ROADMAP M3.16, ADR 0127) in the built app started with
// `--developer-mode`. The packaged project leaves this file out (playwright.config.ts): a packaged
// app has no developer mode, which `developer-mode.spec.ts` proves.
import { expect, test } from "./app";

test.use({ appArguments: ["--developer-mode"] });

test("the developer bench plays a reference solution and shows the rules", async ({ page }) => {
  await page.getByRole("button", { name: "Developer mode" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Developer mode" })).toBeVisible();
  await page.getByLabel("Level").selectOption("project-folders");
  await page.getByLabel("Solution").selectOption("2");
  await page.getByRole("button", { name: "Auto-play" }).click();
  await expect(
    page.getByRole("region", { name: "Rules" }).getByText("Ticket: solved"),
  ).toBeVisible();
  await expect(page.getByRole("main", { name: "Terminal" })).toContainText(
    "mkdir -p ~/projects/relaunch/docs ~/projects/relaunch/drafts",
  );
  await page.getByLabel("Language").selectOption("de");
  await expect(page.getByRole("heading", { name: "Neue Projektordner" })).toBeVisible();
  await page.getByRole("button", { name: "Main menu" }).click();
  await expect(page.getByRole("navigation", { name: "Main menu" })).toBeVisible();
});
