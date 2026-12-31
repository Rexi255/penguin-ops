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
  {
    level: "room-list",
    mistake: ["cat /srv/company/staff.txt"],
    tips: ["tip-whole-list"],
    rest: ["grep olga /srv/company/staff.txt"],
  },
  {
    level: "room-list",
    mistake: ["grep olga /srv/company/stuff.txt"],
    tips: ["tip-spelling"],
    rest: ["grep Olga /srv/company/staff.txt", "grep -i Olga /srv/company/staff.txt"],
  },
  {
    level: "scanner-errors",
    mistake: ["cd /var/log", "cat scanner.log", "grep -c ERROR scanner.log"],
    tips: ["tip-one-spelling"],
    rest: ["grep -ic error scanner.log"],
  },
  {
    level: "scanner-errors",
    mistake: ["grep -i error /var/log/scanner.log"],
    tips: ["tip-count"],
    rest: ["grep -in error /var/log/scanner.log", "grep -ic error /var/log/scanner.log"],
  },
  {
    level: "coffee-monitoring",
    mistake: ["cd /srv/it/bernd", "ls", "cat monitoring/readme.txt", "grep 10.0.4.2 monitoring"],
    tips: ["tip-recursive"],
    rest: ["grep -r 10.0.4.2"],
  },
  {
    level: "label-printer",
    mistake: ["cd /tmp/kai", "find . -name *"],
    tips: ["tip-quotes"],
    rest: ["find . -name '*.conf'", "cp stuff-old/new/final/label-printer.conf ~"],
  },
  {
    level: "label-printer",
    mistake: ["cp /tmp/kai/stuff/labels/label-printer-old.conf ~/label-printer.conf"],
    tips: ["tip-old"],
    rest: ["cp /tmp/kai/stuff-old/new/final/label-printer.conf ~"],
  },
  {
    level: "best-sellers",
    mistake: ["cd /srv/company/sales", "sort -r gnomes-2025.txt"],
    tips: ["tip-numeric"],
    rest: ["sort -nr gnomes-2025.txt"],
  },
  {
    level: "best-sellers",
    mistake: ["cd /srv/company/sales", "sort gnomes-2025.txt"],
    tips: ["tip-numeric"],
    rest: ["sort -k 2 gnomes-2025.txt", "sort -nr gnomes-2025.txt"],
  },
  {
    level: "best-sellers",
    mistake: ["cd /srv/company/sales", "sort -n gnomes-2025.txt"],
    tips: ["tip-reverse"],
    rest: ["sort -k 2 gnomes-2025.txt", "sort -nr gnomes-2025.txt"],
  },
  {
    level: "server-room-door",
    mistake: ["uniq /srv/it/doors/server-room.txt"],
    tips: ["tip-count"],
    rest: ["uniq -c /srv/it/doors/server-room.txt"],
  },
  {
    level: "device-labels",
    mistake: ["cut -f 1,3 /srv/it/inventory.csv"],
    tips: ["tip-delimiter"],
    rest: ["cut -d , -f 1,3 /srv/it/inventory.csv"],
  },
  {
    level: "device-labels",
    mistake: ["cut -d , -f 1,2 /srv/it/inventory.csv"],
    tips: ["tip-third"],
    rest: ["cut -d , -f 1,3 /srv/it/inventory.csv"],
  },
  {
    level: "device-labels",
    mistake: ["cut -d ', ' -f 1,3 /srv/it/inventory.csv"],
    tips: ["tip-one-character"],
    rest: ["cut -d , -f 1,3 /srv/it/inventory.csv"],
  },
  {
    level: "bernds-comments",
    mistake: ["cat /srv/it/bernd/print01.conf"],
    tips: ["tip-everything"],
    rest: ["grep -v '#' /srv/it/bernd/print01.conf"],
  },
  {
    level: "bernds-comments",
    mistake: ["grep '#' /srv/it/bernd/print01.conf"],
    tips: ["tip-other-way"],
    rest: ["grep -v '#' /srv/it/bernd/print01.conf"],
  },
  {
    level: "gnome-of-the-year",
    mistake: ["find /srv/company -name 'winner*'"],
    tips: ["tip-votes-first"],
    rest: [
      "grep -c night-watch /srv/company/gnome-of-the-year/votes.txt",
      "find /srv/company -name 'winner*'",
    ],
  },
  {
    level: "gnome-of-the-year",
    mistake: ["cd /srv/company", "grep night-watch gnome-of-the-year/votes.txt"],
    tips: ["tip-count"],
    rest: ["grep -c night-watch gnome-of-the-year/votes.txt", "find . -name 'winner*'"],
  },
  {
    level: "lost-presentation",
    mistake: ["find / -name gnomefield-2026.odp"],
    tips: ["tip-permission"],
    rest: [
      "grep move /var/log/share.log",
      "mv /srv/company/photos/summer-party-2019/safe-place/gnomefield-2026.odp /srv/company/presentations",
    ],
  },
  {
    level: "lost-presentation",
    mistake: ["find /srv/company -name '*.odp'", "cat /var/log/share.log"],
    tips: ["tip-whole-log"],
    rest: [
      "grep herbert /var/log/share.log",
      "cp /srv/company/photos/summer-party-2019/safe-place/gnomefield-2026.odp /srv/company/presentations",
    ],
  },
  {
    level: "lost-presentation",
    mistake: ["cd /srv/company/photos/summer-party-2019/safe-place", "mv gnomefield-2026.odp ~"],
    tips: ["tip-gone"],
    rest: [
      "find / -name gnomefield-2026.odp 2> /dev/null",
      "mv ~/gnomefield-2026.odp /srv/company/presentations",
      "grep move /var/log/share.log",
    ],
  },
  {
    level: "server-room-week",
    mistake: ["cd /srv/it/doors", "uniq -c server-room-week.txt"],
    tips: ["tip-unsorted"],
    rest: ["sort server-room-week.txt | uniq -c"],
  },
  {
    level: "server-room-week",
    mistake: ["cd /srv/it/doors", "sort server-room-week.txt", "sort server-room-week.txt | uniq"],
    tips: ["tip-count"],
    rest: ["sort server-room-week.txt | uniq -c"],
  },
  {
    level: "printer-again",
    mistake: ["cd /var/log", "cat print01.log", "grep ERROR print01.log"],
    tips: ["tip-all-errors"],
    rest: ["grep ERROR print01.log | tail -n 3"],
  },
  {
    level: "printer-again",
    mistake: ["tail -n 3 /var/log/print01.log | grep ERROR"],
    tips: ["tip-order"],
    rest: ["grep ERROR /var/log/print01.log | tail -n 3"],
  },
  {
    level: "printer-again",
    mistake: ["tail /var/log/print01.log | grep ERROR"],
    tips: ["tip-order"],
    rest: ["grep ERROR /var/log/print01.log | tail -n 3"],
  },
  {
    level: "chart-poster",
    mistake: ["cd /srv/company/sales", "sort -nr gnomes-2025.txt"],
    tips: ["tip-screen"],
    rest: ["sort -nr gnomes-2025.txt > ~/charts.txt"],
  },
  {
    level: "chart-poster",
    mistake: ["cd /srv/company/sales", "sort -nr gnomes-2025.txt > charts.txt"],
    tips: ["tip-permission"],
    rest: ["sort -nr gnomes-2025.txt > ~/charts.txt"],
  },
  {
    level: "chart-poster",
    mistake: ["sort -n /srv/company/sales/gnomes-2025.txt > charts.txt"],
    tips: ["tip-order"],
    rest: ["cat charts.txt", "sort -nr /srv/company/sales/gnomes-2025.txt > charts.txt"],
  },
  {
    level: "chart-poster",
    mistake: ["sort -nr gnomes-2025.txt > charts.txt"],
    tips: ["tip-spelling"],
    rest: ["sort -nr /srv/company/sales/gnomes-2025.txt > charts.txt"],
  },
  {
    level: "weekly-report",
    mistake: ["cat weekly-report.txt", "grep ERROR /var/log/print01.log > ~/weekly-report.txt"],
    tips: ["tip-overwritten"],
    rest: [
      "cp /srv/it/reports/weekly-report.txt ~/weekly-report.txt",
      "grep ERROR /var/log/print01.log >> ~/weekly-report.txt",
      "grep ERROR /var/log/backup.log >> ~/weekly-report.txt",
    ],
  },
  {
    level: "weekly-report",
    mistake: ["cat /var/log/print01.log >> weekly-report.txt"],
    tips: ["tip-whole-log"],
    rest: [
      "cp /srv/it/reports/weekly-report.txt ~/weekly-report.txt",
      "grep ERROR /var/log/print01.log >> ~/weekly-report.txt",
      "grep ERROR /var/log/backup.log >> ~/weekly-report.txt",
    ],
  },
  {
    level: "cable-plan",
    mistake: ["find / -name cable-plan.txt"],
    tips: ["tip-noise"],
    rest: ["find / -name cable-plan.txt 2> /dev/null"],
  },
  {
    level: "cable-plan",
    mistake: ["find / -name cable-plan.txt > /dev/null"],
    tips: ["tip-wrong-half"],
    rest: ["find / -name cable-plan.txt 2> /dev/null"],
  },
  {
    level: "server-room-list",
    mistake: ["cd /srv/it", "cat inventory.csv", "grep 'server room' inventory.csv"],
    tips: ["tip-screen-only"],
    rest: ["grep 'server room' inventory.csv | tee ~/server-room.txt"],
  },
  {
    level: "server-room-list",
    mistake: ["grep 'server room' /srv/it/inventory.csv > ~/server-room.txt"],
    tips: ["tip-file-only"],
    rest: ["cat server-room.txt"],
  },
  {
    level: "server-room-list",
    mistake: ["tee server-room.txt < /srv/it/inventory.csv"],
    tips: ["tip-everything"],
    rest: ["grep 'server room' /srv/it/inventory.csv | tee server-room.txt"],
  },
  {
    level: "server-room-list",
    mistake: ["cd /srv/it", "grep server room inventory.csv"],
    tips: ["tip-quotes"],
    rest: ["grep 'server room' inventory.csv | tee ~/server-room.txt"],
  },
  {
    level: "server-room-list",
    mistake: ["cd /srv/it", "grep server room inventory.csv | tee ~/server-room.txt"],
    tips: ["tip-quotes"],
    rest: ["grep 'server room' inventory.csv | tee ~/server-room.txt"],
  },
  {
    level: "server-room-list",
    mistake: ["grep 'server room' /srv/it/inventory.cvs"],
    tips: ["tip-spelling"],
    rest: ["grep 'server room' /srv/it/inventory.csv | tee ~/server-room.txt"],
  },
  {
    level: "weekly-orders",
    mistake: ["cd /srv/company/sales", "cut -d , -f 2 orders-week-02.csv | uniq -c"],
    tips: ["tip-unsorted"],
    rest: ["cut -d , -f 2 orders-week-02.csv | sort | uniq -c"],
  },
  {
    level: "weekly-orders",
    mistake: ["cd /srv/company/sales", "sort orders-week-02.csv | uniq -c"],
    tips: ["tip-whole-lines"],
    rest: ["cut -d , -f 2 orders-week-02.csv | sort | uniq -c"],
  },
  {
    level: "kais-files",
    mistake: ["find /tmp/kai | wc -l"],
    tips: ["tip-folders"],
    rest: ["find /tmp/kai -type f | wc -l"],
  },
  {
    level: "kais-files",
    mistake: ["cd /tmp/kai", "ls", "ls | wc -l"],
    tips: ["tip-one-level"],
    rest: ["find . -type f | wc -l"],
  },
  {
    level: "kais-files",
    mistake: ["find /tmp/kai -type f"],
    tips: ["tip-count"],
    rest: ["find /tmp/kai -type f | wc -l"],
  },
  {
    level: "one-newsletter-list",
    mistake: ["cd /srv/company/newsletter", "cat signup-*.txt | uniq > ~/subscribers.txt"],
    tips: ["tip-not-yet"],
    rest: ["cat signup-*.txt | sort | uniq > ~/subscribers.txt"],
  },
  {
    level: "one-newsletter-list",
    mistake: ["sort signup-reception.txt"],
    tips: ["tip-spelling"],
    rest: ["sort -u /srv/company/newsletter/signup-*.txt > subscribers.txt"],
  },
  {
    level: "one-newsletter-list",
    mistake: ["sort subscribers.txt > subscribers.txt"],
    tips: ["tip-empty"],
    rest: ["sort -u /srv/company/newsletter/signup-*.txt > subscribers.txt"],
  },
  {
    level: "one-newsletter-list",
    mistake: ["cd /srv/company/newsletter", "sort signup-*.txt | uniq > subscribers.txt"],
    tips: ["tip-permission"],
    rest: ["sort signup-*.txt | uniq > ~/subscribers.txt"],
  },
  {
    level: "intranet-down",
    mistake: ["cd /srv/it/logs", "cut -d ' ' -f 1 web01-access.log | uniq -c"],
    tips: ["tip-unsorted"],
    rest: [
      "cut -d ' ' -f 1 web01-access.log | sort | uniq -c",
      "grep 10.0.3.77 ../addresses.csv",
      "grep 10.0.3.77 web01-access.log > ~/evidence.txt",
    ],
  },
  {
    level: "intranet-down",
    mistake: ["cd /srv/it/logs", "sort web01-access.log | uniq -c"],
    tips: ["tip-whole-lines"],
    rest: [
      "cut -d ' ' -f 1 web01-access.log | sort | uniq -c",
      "grep 10.0.3.77 ../addresses.csv",
      "grep 10.0.3.77 web01-access.log > ~/evidence.txt",
    ],
  },
  {
    level: "intranet-down",
    mistake: [
      "cd /srv/it",
      "cat logs/web01-access.log | cut -d ' ' -f 1 | sort | uniq -c",
      "cat addresses.csv",
    ],
    tips: ["tip-whole-list"],
    rest: ["grep 10.0.3.77 addresses.csv", "grep 10.0.3.77 logs/web01-access.log > ~/evidence.txt"],
  },
  {
    level: "intranet-down",
    mistake: ["cd /srv/it", "cp logs/web01-access.log ~/evidence.txt"],
    tips: ["tip-too-much"],
    rest: [
      "cut -d ' ' -f 1 logs/web01-access.log | sort | uniq -c",
      "grep 10.0.3.77 addresses.csv",
      "grep 10.0.3.77 logs/web01-access.log > ~/evidence.txt",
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
