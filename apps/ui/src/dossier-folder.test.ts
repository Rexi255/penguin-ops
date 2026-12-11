// Guards the dossier folder of ADR 0143 in styles.css: the dossier is a sheet of paper in a file
// folder with a tab, the folder casts the soft shadow of things on a desk, and everything printed
// on the sheet takes the paper's colours, the focus ring of its heading included.
import { describe, expect, test } from "vitest";

import { readCssRules } from "./css-rules";
import stylesCss from "./styles.css?raw";

const rules = readCssRules(stylesCss);

function declarations(selector: string): ReadonlyMap<string, string> {
  const rule = rules.find((candidate) => candidate.selector === selector);
  if (rule === undefined) {
    throw new Error(`styles.css has no rule for ${selector}`);
  }
  return rule.declarations;
}

describe("the dossier folder", () => {
  test("is a folder with the shadow of things on a desk around a sheet of paper", () => {
    const folder = declarations(".dossier");
    expect(folder.get("background")).toBe("var(--color-folder)");
    expect(folder.get("box-shadow")).toBe("var(--shadow-floating)");
    expect(folder.get("padding")).toBe("var(--space-1)");
    const sheet = declarations(".dossier__sheet");
    expect(sheet.get("background")).toBe("var(--color-paper)");
    expect(sheet.get("color")).toBe("var(--color-paper-ink)");
  });

  test("has a tab above its top edge and keeps room for it", () => {
    const tab = declarations(".dossier::before");
    expect(tab.get("background")).toBe("var(--color-folder)");
    expect(tab.get("inset-block-start")).toBe("calc(-1 * var(--space-2))");
    expect(tab.get("block-size")).toBe("var(--space-2)");
    expect(declarations(".dossier").get("margin-block-start")).toBe("var(--space-2)");
    expect(declarations(".dossier").get("border-start-start-radius")).toBe("0");
  });

  test("prints secondary text in muted ink and unlocked achievements in stamp ink", () => {
    expect(declarations(".dossier__fact dt").get("color")).toBe("var(--color-paper-ink-muted)");
    expect(declarations(".dossier__count").get("color")).toBe("var(--color-paper-ink-muted)");
    expect(declarations(".achievement__description, .achievement__state").get("color")).toBe(
      "var(--color-paper-ink-muted)",
    );
    expect(
      declarations(".achievement--unlocked .icon, .achievement--unlocked .achievement__state").get(
        "color",
      ),
    ).toBe("var(--color-stamp-ink)");
  });

  test("draws the focus ring of its heading in paper ink", () => {
    expect(declarations(".dossier__heading:focus-visible").get("outline-color")).toBe(
      "var(--color-paper-ink)",
    );
  });
});
