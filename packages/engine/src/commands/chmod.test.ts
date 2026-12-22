import { describe, expect, test } from "vitest";

import { chmod } from "./chmod";
import { testShell, testWorld } from "./files-testing";

const run = testShell(
  testWorld({
    "/home/alice/run.sh": "echo hi\n",
    "/home/alice/docs/a.txt": "a",
    "/home/alice/docs/sub/b.txt": "b",
    "/home/alice/key": { mode: 0o600 },
    "/etc/hosts": "x",
  }),
  [chmod],
);

const TRY = "Try 'chmod --help' for more information.\n";

describe("chmod", () => {
  test.each([
    ["chmod +x run.sh", "755"],
    ["chmod 600 run.sh", "600"],
    ["chmod u=rwx,go= run.sh", "700"],
    ["chmod -r run.sh", "200"],
    ["chmod -rw,+x run.sh", "111"],
    ["chmod -- -r run.sh", "200"],
    ["chmod --reference=key run.sh", "600"],
  ])("%s", (input, mode) => {
    const result = run(input);
    expect(result).toMatchObject({ out: "", err: "", status: 0 });
    expect(result.mode("/home/alice/run.sh")).toBe(mode);
  });

  test("warns when the umask keeps an option from doing all it says", () => {
    const result = run("chmod 777 run.sh; chmod -w run.sh");
    expect(result.err).toBe("chmod: run.sh: new permissions are r-xr-xrwx, not r-xr-xr-x\n");
    expect(result.mode("/home/alice/run.sh")).toBe("557");
    expect(result.status).toBe(1);
  });

  test("changes a whole tree with -R", () => {
    const result = run("chmod -R go-rwx docs");
    expect(result.mode("/home/alice/docs")).toBe("700");
    expect(result.mode("/home/alice/docs/a.txt")).toBe("600");
    expect(result.mode("/home/alice/docs/sub/b.txt")).toBe("600");
  });

  test("locks itself out of a directory with -R a-x", () => {
    const result = run("chmod -R a-x docs");
    expect(result.err).toBe(
      "chmod: cannot access 'docs/a.txt': Permission denied\n" +
        "chmod: cannot access 'docs/sub': Permission denied\n",
    );
    expect(run("chmod -Rv 000 docs")).toMatchObject({
      out:
        "mode of 'docs' changed from 0755 (rwxr-xr-x) to 0000 (---------)\n" +
        "'docs' could not be accessed\n",
      err: "chmod: cannot read directory 'docs': Permission denied\n",
      status: 1,
    });
  });

  test("reports with -v and -c", () => {
    expect(run("chmod -v 755 run.sh").out).toBe(
      "mode of 'run.sh' changed from 0644 (rw-r--r--) to 0755 (rwxr-xr-x)\n",
    );
    expect(run("chmod -v 644 run.sh").out).toBe("mode of 'run.sh' retained as 0644 (rw-r--r--)\n");
    expect(run("chmod -c 644 run.sh key").out).toBe(
      "mode of 'key' changed from 0600 (rw-------) to 0644 (rw-r--r--)\n",
    );
    expect(run("chmod -v 777 /etc/hosts nope")).toMatchObject({
      out:
        "failed to change mode of '/etc/hosts' from 0644 (rw-r--r--) to 0777 (rwxrwxrwx)\n" +
        "'nope' could not be accessed\n",
      status: 1,
    });
  });

  test.each([
    ["chmod", `missing operand\n${TRY}`],
    ["chmod 755", `missing operand after ‘755’\n${TRY}`],
    ["chmod -x", `missing operand\n${TRY}`],
    ["chmod 789 run.sh", `invalid mode: ‘789’\n${TRY}`],
    ["chmod -w --reference=key run.sh", `cannot combine mode and --reference options\n${TRY}`],
    ["chmod --reference=nope a", "failed to get attributes of 'nope': No such file or directory\n"],
    ["chmod 755 nope", "cannot access 'nope': No such file or directory\n"],
    ["chmod 755 run.sh/x", "cannot access 'run.sh/x': Not a directory\n"],
    ["chmod 777 /etc/hosts", "changing permissions of '/etc/hosts': Operation not permitted\n"],
    [
      "chmod -R --preserve-root 777 /",
      "it is dangerous to operate recursively on '/'\n" +
        "chmod: use --no-preserve-root to override this failsafe\n",
    ],
    [
      "chmod -R --preserve-root 777 /etc/..",
      "it is dangerous to operate recursively on '/etc/..' (same as '/')\n" +
        "chmod: use --no-preserve-root to override this failsafe\n",
    ],
  ])("%s fails", (input, message) => {
    expect(run(input)).toMatchObject({ out: "", err: `chmod: ${message}`, status: 1 });
  });

  test("hides errors with -f", () => {
    expect(run("chmod -f 777 /etc/hosts")).toMatchObject({ out: "", err: "", status: 1 });
  });

  test("lets root change every file", () => {
    expect(run("chmod 600 /etc/hosts", "root").mode("/etc/hosts")).toBe("600");
  });
});
