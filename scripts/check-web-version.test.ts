import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { deployPaths, deploysWeb, isHigher, parseWebVersion } from "./check-web-version";

const SCRIPT = join(import.meta.dir, "check-web-version.ts");
const WORKFLOW = ".github/workflows/cloudflare-pages.yml";
const VERSION_FILE = "apps/web/src/version.ts";
const workflow = readFileSync(join(import.meta.dir, "..", WORKFLOW), "utf8");
const version = (v: string) => `/** Shown in Settings. */\nexport const webVersion = "${v}";\n`;

let repo = "";

function git(...args: string[]) {
  const run = Bun.spawnSync(["git", "-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], { cwd: repo });
  if (!run.success) throw new Error(run.stderr.toString());
}

function write(files: Record<string, string>) {
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(repo, file)), { recursive: true });
    writeFileSync(join(repo, file), text);
  }
}

/** Merges a pull request with these files into main, as GitHub does for CI, and checks it. */
function checkPullRequest(files: Record<string, string>, remove: string[] = []) {
  git("checkout", "-q", "-B", "pr", "main");
  write(files);
  for (const file of remove) rmSync(join(repo, file));
  git("add", "-A");
  git("commit", "-q", "-m", "change");
  git("checkout", "-q", "-B", "merged", "main");
  git("merge", "-q", "--no-ff", "-m", "merge", "pr");
  const run = Bun.spawnSync([process.execPath, SCRIPT, "HEAD^1", "HEAD"], { cwd: repo });
  return { code: run.exitCode, output: run.stdout.toString() + run.stderr.toString() };
}

/** Rejected by the rule itself: a crash of the script also exits with 1. */
function expectRejected({ code, output }: { code: number; output: string }) {
  expect(output).toMatch(/^(Merging this deploys the web|Could not read webVersion)/m);
  expect(code).toBe(1);
  return output;
}

beforeAll(() => {
  repo = mkdtempSync(join(tmpdir(), "web-version-"));
  git("init", "-q", "-b", "main");
  write({
    [WORKFLOW]: workflow,
    [VERSION_FILE]: version("1.15.0"),
    "apps/web/src/App.vue": "old",
    "apps/web/README.md": "old",
    "apps/api/src/app.ts": "old",
    "README.md": "old",
  });
  git("add", "-A");
  git("commit", "-q", "-m", "main");
});

afterAll(() => rmSync(repo, { recursive: true, force: true }));

describe("a pull request that deploys the web", () => {
  test("fails without a new version", () => {
    const output = expectRejected(checkPullRequest({ "apps/web/src/App.vue": "new" }));
    expect(output).toContain("webVersion is 1.15.0 and main already has 1.15.0");
    expect(output).toContain("  apps/web/src/App.vue");
  });

  test.each(["1.15.1", "1.16.0", "2.0.0"])("passes with %s", (next) => {
    expect(checkPullRequest({ "apps/web/src/App.vue": "new", [VERSION_FILE]: version(next) }).code).toBe(0);
  });

  test("fails when the version file changes but the number is the same", () => {
    expectRejected(checkPullRequest({ [VERSION_FILE]: version("1.15.0") + "// note\n" }));
  });

  test.each(["1.14.9", "1.9.0", "0.99.99"])("fails with the lower %s", (next) => {
    expectRejected(checkPullRequest({ "apps/web/src/App.vue": "new", [VERSION_FILE]: version(next) }));
  });

  test("fails when the deploy could not read the version", () => {
    expectRejected(checkPullRequest({ [VERSION_FILE]: "export const webVersion = '1.16.0';\n" }));
  });

  test("counts deleted files, web docs and the deploy workflow", () => {
    expectRejected(checkPullRequest({}, ["apps/web/src/App.vue"]));
    expectRejected(checkPullRequest({ "apps/web/README.md": "new" }));
    expectRejected(checkPullRequest({ [WORKFLOW]: workflow + "\n# note\n" }));
  });
});

test("a pull request that leaves the web alone passes", () => {
  expect(checkPullRequest({ "README.md": "new", "apps/api/src/app.ts": "new" }).code).toBe(0);
});

test("the paths come from the real deploy workflow", () => {
  expect(deployPaths(workflow)).toEqual(["apps/web/**", WORKFLOW]);
  expect(() => deployPaths("on:\n  push:\n    branches: [main]\n")).toThrow();
});

test("a later ! pattern takes files out, as on GitHub", () => {
  const patterns = ["apps/web/**", "!apps/web/**/*.md"];
  expect(deploysWeb("apps/web/README.md", patterns)).toBe(false);
  expect(deploysWeb("apps/web/.env.example", patterns)).toBe(true);
  expect(deploysWeb("apps/website/a.ts", patterns)).toBe(false);
});

test("versions compare as numbers", () => {
  expect(isHigher("1.10.0", "1.9.9")).toBe(true);
  expect(isHigher("1.9.9", "1.10.0")).toBe(false);
  expect(parseWebVersion(version("1.2.3"))).toBe("1.2.3");
});
