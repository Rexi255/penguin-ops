// Screenshot tests of the styleguide page (ROADMAP M3.15, ADR 0125): the whole page in every
// colour scheme, compared pixel by pixel with the approved images. The page is English only
// (ADR 0083), so it has no language variants. It runs on the development server like the
// styleguide's other browser tests.
import { expect, test } from "@playwright/test";

import { STYLEGUIDE_PORT } from "../../vite.config";
import { COLOR_SCHEMES } from "./game-data";

test.use({ baseURL: `http://localhost:${String(STYLEGUIDE_PORT)}` });

for (const colorScheme of COLOR_SCHEMES) {
  test(`styleguide page, ${colorScheme}`, async ({ page }) => {
    await page.goto("/styleguide.html");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Styleguide");
    if (colorScheme !== "default") {
      const choice = page.locator(`input[name="sg-color-scheme"][value="${colorScheme}"]`);
      await choice.press("Space");
      await expect(choice).toBeChecked();
      await choice.blur();
    }
    await expect(page.locator("html")).toHaveAttribute("data-color-scheme", colorScheme);
    await page.evaluate(async () => {
      await Promise.all([...document.fonts].map((font) => font.load()));
    });
    await expect(page).toHaveScreenshot(`styleguide-${colorScheme}.png`, { fullPage: true });
  });
}
