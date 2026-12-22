// Plays typical mistakes in the levels in `content/` and checks which tips they show, in every
// language: a mistake shows exactly the tip that explains it, no second one that points elsewhere,
// and the way the tip describes still solves the ticket.
import { join } from "node:path";

import { formatProblem, loadContent } from "@penguin-ops/content";
import { createGameClock } from "@penguin-ops/engine";
import {
  levelSetup,
  REFERENCE_PLAYERS,
  REFERENCE_START_TIME,
  runInput,
  startLevel,
} from "@penguin-ops/gameplay";
import { describe, expect, test } from "vitest";

import { readContentFiles } from "./read-content-files";

interface Mistake {
  readonly level: string;
  /** The input lines up to the mistake; only the last one may show tips. */
  readonly mistake: readonly string[];
  /** The tips that the mistake shows. */
  readonly tips: readonly string[];
  /** The input lines that solve the ticket afterwards, without a further tip. */
  readonly rest: readonly string[];
}

const MISTAKES: readonly Mistake[] = [
  {
    level: "welcome-folder",
    mistake: ["cd forms"],
    tips: ["tip-forms-place"],
    rest: ["cd welcome/forms", "cd ..", "cd"],
  },
  {
    level: "welcome-folder",
    mistake: ["cd wellcome"],
    tips: ["tip-spelling"],
    rest: ["cd ~/welcome/forms", "cd ..", "cd"],
  },
  {
    level: "welcome-folder",
    mistake: ["cd welcome/forms", "cd", "cd .."],
    tips: ["tip-home"],
    rest: ["cd ~/welcome", "cd"],
  },
  {
    level: "absolute-paths",
    mistake: ["cd /var/log"],
    tips: ["tip-logs-first"],
    rest: ["ls /etc"],
  },
  {
    level: "what-did-i-do",
    mistake: ["history"],
    tips: ["tip-history-first"],
    rest: ["cd /var/log", "cd", "history"],
  },
  {
    level: "ask-for-help",
    mistake: ["hint"],
    tips: ["tip-hint-first"],
    rest: ["help", "help ls", "hint"],
  },
  {
    level: "herbert-folder",
    mistake: ["cd srv/company"],
    tips: ["tip-leading-slash"],
    rest: ["cd /srv/company", "cd newsletter", "cd ../photos/summer-party-2025"],
  },
  {
    level: "herbert-folder",
    mistake: ["cd /srv/company", "cd newsletter", "cd photos"],
    tips: ["tip-wrong-place"],
    rest: ["cd ../photos/summer-party-2025"],
  },
  {
    level: "herbert-folder",
    mistake: ["cd /srv/compani"],
    tips: ["tip-spelling"],
    rest: ["cd /srv/company", "cd newsletter", "cd ../photos/summer-party-2025"],
  },
  {
    level: "herbert-folder",
    mistake: ["cd /srv/company/photos/summer-party-2025"],
    tips: ["tip-photos-first"],
    rest: ["cd /srv/company", "cd newsletter", "cd ../photos/summer-party-2025"],
  },
  {
    level: "lost-checklist",
    mistake: ["cd tmp/kai"],
    tips: ["tip-leading-slash"],
    rest: ["cd /tmp/kai/stuff-old/new"],
  },
  {
    level: "lost-checklist",
    mistake: ["cd /tmp/kay"],
    tips: ["tip-spelling"],
    rest: ["cd /tmp/kai/stuff-old/new"],
  },
  {
    level: "printer-floor2",
    mistake: ["cat handover.txt"],
    tips: ["tip-spelling"],
    rest: ["cat tickets/printer-floor2.txt"],
  },
  {
    level: "backup-log",
    mistake: ["tail /var/log/backup.log"],
    tips: ["tip-end-first"],
    rest: ["head /var/log/backup.log", "tail /var/log/backup.log"],
  },
  {
    level: "newsletter-subscribers",
    mistake: ["cat /srv/company/newsletter/subscribers.txt"],
    tips: ["tip-last-first"],
    rest: ["cd /srv/company/newsletter", "wc -l subscribers.txt", "tail subscribers.txt"],
  },
  {
    level: "handover",
    mistake: ["head -n 1 /srv/it/bernd/readme.txt"],
    tips: ["tip-part3-first"],
    rest: [
      "cat /srv/it/bernd/.handover.txt",
      "tail /var/log/bernd.log",
      "cat /srv/it/bernd/readme.txt",
    ],
  },
  {
    level: "project-folders",
    mistake: ["mkdir projects/relaunch/docs"],
    tips: ["tip-parent-missing"],
    rest: [
      "mkdir -p projects/relaunch/docs projects/relaunch/drafts",
      "touch projects/relaunch/docs/notes.txt",
    ],
  },
  {
    level: "project-folders",
    mistake: ["mkdir -p projects/relaunch/docs", "touch projects/relaunch/docs/notes.txt"],
    tips: ["tip-drafts-missing"],
    rest: ["mkdir projects/relaunch/drafts"],
  },
  {
    level: "empty-folders",
    mistake: ["rmdir test"],
    tips: ["tip-spelling"],
    rest: ["cd projects", "rmdir old-website test tmp-bernd"],
  },
  {
    level: "switch-backup",
    mistake: ["mv downloads/firmware-3.0.bin network/firmware"],
    tips: ["tip-firmware-first"],
    rest: ["cp network/switch-floor2.conf backup"],
  },
  {
    level: "sort-scans",
    mistake: ["mv scans-inbox/*.jpg scans/documents"],
    tips: ["tip-jpg-in-documents"],
    rest: ["mv scans/documents/*.jpg scans/photos", "mv scans-inbox/*.pdf scans/documents"],
  },
  {
    level: "sort-scans",
    mistake: ["cd scans-inbox", "mv *.pdf documents"],
    tips: ["tip-target"],
    rest: ["mv *.pdf ~/scans/documents", "mv *.jpg ~/scans/photos"],
  },
  {
    level: "sort-scans",
    mistake: ["mv *.pdf ~/scans/documents"],
    tips: ["tip-spelling"],
    rest: ["mv scans-inbox/*.pdf scans/documents", "mv scans-inbox/*.jpg scans/photos"],
  },
  {
    level: "quarter-reports",
    mistake: ["mv reports/report-2025-0[23].txt outbox/q1"],
    tips: ["tip-moved"],
    rest: ["cp ~/outbox/q1/*.txt ~/reports/", "cp reports/report-2025-0[1-3].txt outbox/q1"],
  },
  {
    level: "rename-files",
    mistake: ["cd welcome", "mkdir onboarding", "mv onboarding-documents-2026-final-v3 onboarding"],
    tips: ["tip-nested"],
    rest: [
      "mv ~/welcome/onboarding/onboarding-documents-2026-final-v3 ~/welcome/",
      "rmdir ~/welcome/onboarding",
      "mv onboarding-documents-2026-final-v3 onboarding",
      "rm -r onboarding-documents-2026-final-v2",
    ],
  },
  {
    level: "rename-files",
    mistake: ["cd welcome", "mv onboarding-documents-2026-final-v3 onbording"],
    tips: ["tip-rules-gone"],
    rest: ["mv onbording onboarding", "rm -r onboarding-documents-2026-final-v2"],
  },
  {
    level: "rename-files",
    mistake: ["cd welcome", "rm -r onboarding-documents-2026-final-v3"],
    tips: ["tip-rules-gone"],
    rest: [
      "mkdir ~/welcome/onboarding",
      "touch ~/welcome/onboarding/it-rules.txt",
      "rm -r onboarding-documents-2026-final-v2",
    ],
  },
  {
    level: "herbert-desktop",
    mistake: ["cd desktop", "mv gnome-catalog-2026.pdf catalog"],
    tips: ["tip-catalog-renamed"],
    rest: [
      "mv ~/desktop/catalog ~/desktop/gnome-catalog-2026.pdf",
      "mkdir catalog newsletter",
      "rm *copy*",
      "mv gnome-catalog-2026.pdf catalog",
      "mv *.txt newsletter",
    ],
  },
  {
    level: "herbert-desktop",
    mistake: ["cd desktop", "mv newsletter-draft-01.txt newsletter"],
    tips: ["tip-newsletter-renamed"],
    rest: [
      "mv newsletter newsletter-draft-01.txt",
      "mkdir catalog newsletter",
      "rm *copy*",
      "mv gnome-catalog-2026.pdf catalog",
      "mv *.txt newsletter",
    ],
  },
  {
    level: "herbert-desktop",
    mistake: ["cd desktop", "rm gnome*"],
    tips: ["tip-original-gone"],
    rest: [
      "mkdir catalog newsletter",
      "touch ~/desktop/catalog/gnome-catalog-2026.pdf",
      "mv *.txt newsletter",
    ],
  },
  {
    level: "herbert-desktop",
    mistake: ["cd desktop", "rm newsletter-draft-02.txt"],
    tips: ["tip-draft-gone"],
    rest: [
      "mkdir catalog newsletter",
      "touch ~/desktop/newsletter/newsletter-draft-02.txt",
      "mv newsletter-draft-01.txt newsletter",
      "rm *copy*",
      "mv gnome-catalog-2026.pdf catalog",
    ],
  },
];

const loaded = loadContent(readContentFiles(join(import.meta.dirname, "..", "..")).files);

/** Plays the lines and returns the tips each one showed and whether the ticket is solved. */
function play(level: string, language: string, lines: readonly string[]) {
  if (!loaded.ok) {
    throw new Error(loaded.problems.map(formatProblem).join("\n"));
  }
  const clock = createGameClock(REFERENCE_START_TIME);
  const setup = levelSetup(loaded.value, level, language, REFERENCE_PLAYERS[0]);
  let session = startLevel(setup, clock);
  const tips = lines.map((line) => {
    const result = runInput(session, line, { clock, terminal: { columns: 80 } });
    if (result.kind === "incomplete") {
      throw new Error(`the command line \`${line}\` is incomplete`);
    }
    session = result.session;
    return result.game.flatMap((event) => (event.kind === "tip" ? [event.say] : []));
  });
  return { tips, solved: session.solved };
}

describe.each(["en", "de"])("tips for typical mistakes (%s)", (language) => {
  test.each(MISTAKES)("$level: $mistake shows $tips", ({ level, mistake, tips, rest }) => {
    const played = play(level, language, [...mistake, ...rest]);
    const silent = (lines: readonly string[]) => lines.map(() => []);
    expect(played.tips).toEqual([...silent(mistake.slice(1)), tips, ...silent(rest)]);
    expect(played.solved).toBe(true);
  });
});
