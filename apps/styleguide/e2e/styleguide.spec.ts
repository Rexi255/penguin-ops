// Browser tests of the styleguide page (ROADMAP M3.0c, ADR 0083): it shows every design token with
// the real styles, works with the keyboard and has no accessibility violations that axe-core finds.
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

import type { AxeResults } from "axe-core";
import { expect, test, type Page } from "@playwright/test";

const TOKENS_CSS = readFileSync(join(import.meta.dirname, "../../ui/src/tokens.css"), "utf8");
const ICONS_DIR = join(import.meta.dirname, "../../ui/src/icons");

/**
 * The custom properties that tokens.css defines with their default values: the declarations of
 * the first `:root` block. Read with a plain pattern on purpose, independent of the page's own
 * reader in apps/ui.
 */
function definedTokens(): Map<string, string> {
  const rootBlock = /:root\s*\{([^}]*)\}/.exec(TOKENS_CSS.replace(/\/\*[\s\S]*?\*\//g, ""));
  const body = rootBlock?.[1] ?? "";
  return new Map(
    [...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(
      ([, name = "", value = ""]) => [name, value.trim().replace(/\s+/g, " ")] as const,
    ),
  );
}

/** The colour schemes with values of their own (ADR 0111) and their names on the page. */
const SCHEMES = [
  ["retro-crt", "Retro CRT"],
  ["solarized", "Solarized"],
  ["high-contrast", "High contrast"],
] as const;

/**
 * The colour tokens of a scheme: the default values with the declarations of the scheme's
 * `:root[data-color-scheme="…"]` block on top, read with a plain pattern like `definedTokens`.
 */
function schemeColors(scheme: string): Map<string, string> {
  const css = TOKENS_CSS.replace(/\/\*[\s\S]*?\*\//g, "");
  const block = new RegExp(`:root\\[data-color-scheme="${scheme}"\\]\\s*\\{([^}]*)\\}`).exec(css);
  const own = [...(block?.[1] ?? "").matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(
    ([, name = "", value = ""]) => [name, value.trim()] as const,
  );
  expect(own.length, scheme).toBeGreaterThan(0);
  const colors = [...definedTokens()].filter(([name]) => name.startsWith("--color-"));
  return new Map([...colors, ...own]);
}

/** `#rrggbb` as the `rgb(r, g, b)` that getComputedStyle reports. */
function hexToRgb(hex: string): string {
  const channels = [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));
  return `rgb(${channels.join(", ")})`;
}

// The axe-core rule sets that the game must meet: WCAG 2.2 A and AA, and axe's best practices.
const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];

async function runAxe(page: Page): Promise<AxeResults> {
  const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async (tags) => {
    const { axe } = globalThis as unknown as { axe: typeof import("axe-core") };
    return axe.run(document, { runOnly: { type: "tag", values: tags } });
  }, AXE_TAGS);
}

/** Chooses a colour scheme with the switch, by clicking its card like a player would. */
async function chooseScheme(page: Page, name: string): Promise<void> {
  const group = page.getByRole("group", { name: "Colour scheme" });
  await group.getByText(name, { exact: true }).click();
  await expect(group.getByRole("radio", { name })).toBeChecked();
}

async function openStyleguide(page: Page): Promise<void> {
  await page.goto("/styleguide.html");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Styleguide");
}

test("loads without errors in the console", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(message.text());
    }
  });
  page.on("pageerror", (error) => {
    errors.push(error.message);
  });
  await openStyleguide(page);
  expect(errors).toEqual([]);
});

test("shows every design token of tokens.css with its value", async ({ page }) => {
  await openStyleguide(page);
  const tokens = definedTokens();
  expect(tokens.size).toBeGreaterThan(0);
  const shown = await page
    .locator("[data-token]")
    .evaluateAll((rows) => rows.map((row) => row.getAttribute("data-token")));
  expect(shown.toSorted()).toEqual([...tokens.keys()].toSorted());
  for (const [name, value] of tokens) {
    await expect(page.locator(`[data-token="${name}"] .sg-token__value`)).toHaveText(value);
  }
  await expect(page.getByRole("heading", { name: "Unsorted tokens" })).toHaveCount(0);
});

test("draws every colour swatch in the token's colour", async ({ page }) => {
  await openStyleguide(page);
  const colors = [...definedTokens()].filter(([name]) => name.startsWith("--color-"));
  expect(colors.length).toBeGreaterThan(0);
  for (const [name, value] of colors) {
    await expect(page.locator(`[data-token="${name}"] .sg-swatch`)).toHaveCSS(
      "background-color",
      hexToRgb(value),
    );
  }
});

test("lists contrast pairs that all pass", async ({ page }) => {
  await openStyleguide(page);
  const results = page.locator("[data-section=contrast] tbody tr td:last-child");
  expect(await results.count()).toBeGreaterThan(0);
  expect(new Set(await results.allTextContents())).toEqual(new Set(["Passes"]));
});

for (const [scheme, name] of SCHEMES) {
  test(`switches to the ${name} scheme: swatches, values and contrast pairs`, async ({ page }) => {
    await openStyleguide(page);
    await chooseScheme(page, name);
    await expect(page.locator("html")).toHaveAttribute("data-color-scheme", scheme);
    for (const [token, value] of schemeColors(scheme)) {
      const row = page.locator(`[data-token="${token}"]`);
      await expect(row.locator(".sg-swatch"), token).toHaveCSS("background-color", hexToRgb(value));
      await expect(row.locator(".sg-token__value"), token).toHaveText(value);
    }
    await expect(page.locator("body")).toHaveCSS(
      "background-color",
      hexToRgb(schemeColors(scheme).get("--color-surface-ground") ?? ""),
    );
    const results = page.locator("[data-section=contrast] tbody tr td:last-child");
    expect(await results.count()).toBeGreaterThan(0);
    expect(new Set(await results.allTextContents())).toEqual(new Set(["Passes"]));
  });

  test(`has no accessibility violations in the ${name} scheme`, async ({ page }) => {
    await openStyleguide(page);
    await chooseScheme(page, name);
    const results = await runAxe(page);
    expect(results.violations.map((violation) => violation.id)).toEqual([]);
  });
}

test("asks for 7:1 text and visible dividers in the high contrast scheme", async ({ page }) => {
  await openStyleguide(page);
  const table = page.locator("[data-section=contrast] tbody");
  await expect(table.getByText("--color-rule")).toHaveCount(0);
  await chooseScheme(page, "High contrast");
  // One row per surface, the evening ground of ADR 0150 included.
  await expect(table.locator("tr", { hasText: "--color-rule" })).toHaveCount(5);
  await expect(table.locator("tr", { hasText: "--color-text-muted" }).first()).toContainText("7:1");
});

test("goes back to the default scheme", async ({ page }) => {
  await openStyleguide(page);
  await chooseScheme(page, "Solarized");
  await chooseScheme(page, "Default");
  const text = definedTokens().get("--color-text") ?? "";
  await expect(page.locator('[data-token="--color-text"] .sg-swatch')).toHaveCSS(
    "background-color",
    hexToRgb(text),
  );
});

test("measures the spacing tokens in steps of a quarter cell", async ({ page }) => {
  await openStyleguide(page);
  // 1rem is 16 px in the test browser, so one cell height is 24 px.
  await expect(page.locator('[data-token="--space-1"] .sg-measure__pixels')).toHaveText("6 px");
  await expect(page.locator('[data-token="--space-8"] .sg-measure__pixels')).toHaveText("48 px");
  await expect(page.locator('[data-token="--cell-inline"] .sg-measure__pixels')).toHaveText(
    "9.6 px",
  );
});

test("loads every bundled font face", async ({ page }) => {
  await openStyleguide(page);
  const faces = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].map((face) => `${face.family} ${face.weight} ${face.status}`);
  });
  // The page uses every face, so each one has been loaded from its file (ADR 0085).
  expect(faces.toSorted()).toEqual([
    "Barlow Condensed 700 loaded",
    "Inter 100 900 loaded",
    "JetBrains Mono 400 loaded",
    "JetBrains Mono 700 loaded",
  ]);
});

test("sets every font sample in its bundled face, the monospace one without ligatures", async ({
  page,
}) => {
  await openStyleguide(page);
  await expect(page.locator('[data-token="--font-ui"] .sg-font')).toHaveCSS(
    "font-family",
    /^Inter,/,
  );
  const mono = page.locator('[data-token="--font-mono"] .sg-font');
  await expect(mono).toHaveCSS("font-family", /^"JetBrains Mono",/);
  await expect(mono).toHaveCSS("font-variant-ligatures", "none");
  await expect(page.locator('[data-token="--font-tape"] .sg-tape').first()).toHaveCSS(
    "font-family",
    /^"Barlow Condensed",/,
  );
});

test("measures every line height of the type scale in quarter cells", async ({ page }) => {
  await openStyleguide(page);
  const leadings = [...definedTokens().keys()].filter((name) => /^--text-.+-leading$/.test(name));
  expect(leadings.length).toBeGreaterThan(0);
  for (const name of leadings) {
    const pixels = page.locator(`[data-token="${name}"] .sg-measure__pixels`);
    await expect(pixels).toHaveText(/^\d+ px$/);
    // One cell is 24 px at the test browser's 16 px root size, so a quarter cell is 6 px.
    expect(Number.parseInt(await pixels.innerText(), 10) % 6, name).toBe(0);
  }
  await expect(page.locator('[data-token="--text-body-leading"] .sg-measure__pixels')).toHaveText(
    "24 px",
  );
});

test("shows the focus ring when a control is reached with the keyboard", async ({ page }) => {
  await openStyleguide(page);
  const button = page.getByRole("button", { name: "Focus me with Tab" });
  for (
    let step = 0;
    step < 20 && !(await button.evaluate((el) => el === document.activeElement));
    step++
  ) {
    await page.keyboard.press("Tab");
  }
  await expect(button).toBeFocused();
  await expect(button).toHaveCSS("outline-style", "solid");
  await expect(button).toHaveCSS("outline-width", "2px");
  await expect(button).toHaveCSS("outline-offset", "2px");
});

test("prints the tape at the print speed, and at once with reduce motion", async ({ page }) => {
  await openStyleguide(page);
  const tape = page.locator(".sg-tape--printing");
  await expect(tape).toHaveCSS("animation-duration", "0.48s");
  await expect(tape).toHaveCSS("animation-timing-function", "linear");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(tape).toHaveCSS("animation-duration", "0s");

  await page.getByRole("button", { name: "Print again" }).click();
  await expect(page.locator(".sg-tape--printing")).toHaveCount(1);
});

/** Turns an effect on with its switch, by clicking its card like a player would. */
async function turnOn(page: Page, name: string): Promise<void> {
  const group = page.getByRole("group", { name: "Effects" });
  await group.getByText(name, { exact: true }).click();
  await expect(group.getByRole("checkbox", { name })).toBeChecked();
}

/** The colour channels of every pixel of a PNG screenshot, decoded by the browser in `page`. */
async function pixels(page: Page, png: Buffer): Promise<number[]> {
  return page.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d");
    if (context === null) {
      throw new Error("The browser has no 2D canvas.");
    }
    context.drawImage(image, 0, 0);
    return [...context.getImageData(0, 0, image.width, image.height).data];
  }, png.toString("base64"));
}

test("turns the terminal's effects on with their switches and off with reduce motion", async ({
  page,
}) => {
  await openStyleguide(page);
  const terminal = page.locator(".sg-effects-demo__terminal .terminal");
  await expect(terminal).toHaveCSS("text-shadow", "none");
  await expect(terminal).toHaveCSS("background-image", "none");

  await turnOn(page, "Glow");
  await turnOn(page, "Scanlines");
  await expect(page.locator("html")).toHaveAttribute("data-glow", "on");
  await expect(terminal).toHaveCSS("text-shadow", /0px 0px 6px/);
  await expect(terminal).toHaveCSS("background-image", /^repeating-linear-gradient\(/);
  // The glow lights only the terminal's text colour (ADR 0112).
  await expect(terminal.locator(".terminal__prompt-user")).toHaveCSS("text-shadow", "none");
  await expect(terminal.locator(".terminal__prompt-directory")).toHaveCSS("text-shadow", "none");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(terminal).toHaveCSS("text-shadow", "none");
  await expect(terminal).toHaveCSS("background-image", "none");
  await page.evaluate(() => {
    document.documentElement.dataset["reduceMotion"] = "off";
  });
  await expect(terminal).toHaveCSS("background-image", /^repeating-linear-gradient\(/);
});

test("glows no brighter than the contrast check of the design token test assumes", async ({
  page,
}) => {
  // The design token test checks the glowing text on its ground lit with the glow's opacity times
  // GLOW_PEAK_COVERAGE (token-contrast.ts, ADR 0112). This measures the real glow around dense
  // characters on the terminal's ground: no pixel outside the characters may be lit more.
  const strength = Number(
    /--effect-glow: 0 0 [\d.]+rem color-mix\(in srgb, currentColor (\d+)%, transparent\)/.exec(
      TOKENS_CSS,
    )?.[1],
  );
  const peak = Number(
    /GLOW_PEAK_COVERAGE = ([\d.]+);/.exec(
      readFileSync(join(import.meta.dirname, "../../ui/src/token-contrast.ts"), "utf8"),
    )?.[1],
  );
  expect(strength).toBeGreaterThan(0);
  expect(peak).toBeGreaterThan(0);

  await openStyleguide(page);
  const line = page.locator(".sg-effects-demo__dense");
  const dark = await pixels(page, await line.screenshot());
  await turnOn(page, "Glow");
  await expect(page.locator(".sg-effects-demo__terminal .terminal")).not.toHaveCSS(
    "text-shadow",
    "none",
  );
  const lit = await pixels(page, await line.screenshot());
  expect(lit.length).toBe(dark.length);

  const [groundRed, groundGreen, groundBlue] = [1, 3, 5].map((start) =>
    parseInt((definedTokens().get("--color-surface-terminal") ?? "").slice(start, start + 2), 16),
  );
  const textGreen = parseInt((definedTokens().get("--color-text") ?? "").slice(3, 5), 16);
  let brightest = 0;
  for (let index = 0; index < dark.length; index += 4) {
    // Only the ground between the characters: a pixel of a character keeps its own colour.
    const isGround =
      dark[index] === groundRed &&
      dark[index + 1] === groundGreen &&
      dark[index + 2] === groundBlue;
    if (isGround) {
      const share = ((lit[index + 1] ?? 0) - (groundGreen ?? 0)) / (textGreen - (groundGreen ?? 0));
      brightest = Math.max(brightest, share);
    }
  }
  expect(brightest).toBeGreaterThan(0);
  expect(brightest).toBeLessThanOrEqual((strength / 100) * peak);
});

test("shows every icon file at one cell, in the colour of its text, hidden from screen readers", async ({
  page,
}) => {
  await openStyleguide(page);
  const files = readdirSync(ICONS_DIR)
    .filter((file) => file.endsWith(".svg"))
    .map((file) => file.slice(0, -".svg".length));
  expect(files.length).toBeGreaterThan(0);
  const shown = await page
    .locator("[data-icon]")
    .evaluateAll((items) => items.map((item) => item.getAttribute("data-icon")));
  expect(shown.toSorted()).toEqual(files.toSorted());

  const text = hexToRgb(definedTokens().get("--color-text") ?? "");
  for (const name of files) {
    const icon = page.locator(`[data-icon="${name}"] .sg-icon__actual svg`);
    // One cell is 24 px at the test browser's 16 px root size.
    expect(await icon.boundingBox(), name).toMatchObject({ width: 24, height: 24 });
    await expect(icon, name).toHaveCSS("stroke", text);
    await expect(icon, name).toHaveAttribute("aria-hidden", "true");
  }
  // Every icon on the page is hidden from screen readers; its label names it.
  await expect(page.locator('svg:not([aria-hidden="true"])')).toHaveCount(0);
});

test("labels the side panel tabs and draws the cable icons in their cable colours", async ({
  page,
}) => {
  await openStyleguide(page);
  await expect(
    page.getByRole("list", { name: "Side panel tabs" }).getByRole("listitem"),
  ).toHaveText(["Tickets", "Mail", "Handbook"]);
  const items = page.locator("[data-cable]");
  expect(await items.count()).toBeGreaterThan(0);
  for (const item of await items.all()) {
    const cable = (await item.getAttribute("data-cable")) ?? "";
    const colour = definedTokens().get(`--color-cable-${cable}`) ?? "";
    expect(colour, cable).toMatch(/^#[0-9a-f]{6}$/);
    await expect(item.locator("svg")).toHaveCSS("stroke", hexToRgb(colour));
    await expect(item).not.toHaveText("");
  }
});

test("shows the logo files on the surfaces and the signet at its small sizes", async ({ page }) => {
  await openStyleguide(page);
  const section = page.locator("[data-section=logo]");
  const logos = section.getByRole("img", { name: "PenguinOps" });
  await expect(logos).toHaveCount(10);
  // Every image is loaded from a brand file (not a data URL) and is not broken.
  for (const logo of await logos.all()) {
    await expect(logo).toHaveAttribute("src", /assets\/brand\/svg\/logo-[\w-]+\.svg(?:\?|$)/);
    expect(await logo.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  }

  for (const surface of await section.locator("[data-surface]").all()) {
    const token = (await surface.getAttribute("data-surface")) ?? "";
    const colour = definedTokens().get(token) ?? "";
    expect(colour, token).toMatch(/^#[0-9a-f]{6}$/);
    await expect(surface.locator(".sg-logo__stage")).toHaveCSS(
      "background-color",
      hexToRgb(colour),
    );
    // Two cells high: 48 px at the test browser's 16 px root size.
    expect((await surface.locator("img").boundingBox())?.height, token).toBe(48);
  }
  await expect(section.locator('[data-surface="--color-tape-secondary"] img')).toHaveAttribute(
    "src",
    /logo-horizontal-light\.svg(?:\?|$)/,
  );

  for (const size of [16, 24, 32, 48, 64]) {
    const signet = section.locator(`[data-size="${String(size)}"] img`);
    expect(await signet.boundingBox()).toMatchObject({ width: size, height: size });
    // Icons up to 24 px use the simplified drawing (ADR 0181).
    await expect(signet).toHaveAttribute(
      "src",
      size <= 24 ? /logo-signet-small\.svg(?:\?|$)/ : /logo-signet\.svg(?:\?|$)/,
    );
  }
});

test("has no accessibility violations", async ({ page }) => {
  await openStyleguide(page);
  const results = await runAxe(page);
  const violations = results.violations.map(
    (violation) =>
      `${violation.id}: ${violation.help} (${violation.nodes.map((node) => node.target.join(" ")).join(", ")})`,
  );
  expect(violations).toEqual([]);
});

test("has no accessibility violations on a narrow window", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openStyleguide(page);
  const results = await runAxe(page);
  expect(results.violations.map((violation) => violation.id)).toEqual([]);
});
