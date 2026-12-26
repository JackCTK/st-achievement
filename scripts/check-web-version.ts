/**
 * Fails when a change would deploy the web app without raising `webVersion`.
 *
 * Usage: bun scripts/check-web-version.ts <base> <head>
 *
 * In CI, HEAD is the pull request merged into main and HEAD^1 is main, so the diff is what
 * the merge would push. Which files deploy the web is read from cloudflare-pages.yml, so
 * this check and the deploy cannot disagree.
 */
const WORKFLOW = ".github/workflows/cloudflare-pages.yml";
const VERSION_FILE = "apps/web/src/version.ts";

/** The `on.push.paths` list of a workflow. */
export function deployPaths(workflow: string): string[] {
  type Trigger = { push?: { paths?: unknown } };
  // Bun reads the bare key `on` as the YAML 1.1 boolean, so it arrives as "true".
  const doc = Bun.YAML.parse(workflow) as { on?: Trigger; true?: Trigger } | null;
  const paths = (doc?.on ?? doc?.true)?.push?.paths;
  if (!Array.isArray(paths) || paths.length === 0 || paths.some((p) => typeof p !== "string")) {
    throw new Error(`${WORKFLOW} has no on.push.paths list to compare with`);
  }
  return paths;
}

/** GitHub's rule: patterns apply in order, and a later `!pattern` takes files out again. */
export function deploysWeb(file: string, patterns: readonly string[]): boolean {
  let included = false;
  for (const pattern of patterns) {
    const negated = pattern.startsWith("!");
    if (new Bun.Glob(negated ? pattern.slice(1) : pattern).match(file)) included = !negated;
  }
  return included;
}

/** Reads the same line, in the same shape, as "Resolve web version" in cloudflare-pages.yml. */
export function parseWebVersion(source: string): string | null {
  return source.match(/^export const webVersion = "(\d+\.\d+\.\d+)";\s*$/m)?.[1] ?? null;
}

export function isHigher(next: string, current: string): boolean {
  const a = next.split(".").map(Number);
  const b = current.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i]! > b[i]!;
  }
  return false;
}

function git(...args: string[]): string {
  const run = Bun.spawnSync(["git", ...args]);
  if (!run.success) throw new Error(`git ${args.join(" ")}: ${run.stderr.toString().trim()}`);
  return run.stdout.toString();
}

function check(base: string, head: string): { ok: boolean; message: string } {
  const patterns = deployPaths(git("show", `${head}:${WORKFLOW}`));
  // --no-renames lists both names of a moved file; -z keeps unusual names unquoted.
  const changed = git("diff", "--name-only", "--no-renames", "-z", base, head).split("\0").filter(Boolean);
  const web = changed.filter((file) => deploysWeb(file, patterns));
  if (web.length === 0) return { ok: true, message: "No web deploy in this change; webVersion can stay." };

  const current = parseWebVersion(git("show", `${base}:${VERSION_FILE}`));
  const next = parseWebVersion(git("show", `${head}:${VERSION_FILE}`));
  if (!current || !next) {
    return { ok: false, message: `Could not read webVersion "X.Y.Z" from ${VERSION_FILE} (main: ${current}, this change: ${next}).` };
  }
  if (isHigher(next, current)) return { ok: true, message: `webVersion goes from ${current} to ${next}.` };

  const shown = web.slice(0, 10).map((file) => `  ${file}`).join("\n");
  const more = web.length > 10 ? `\n  and ${web.length - 10} more` : "";
  return {
    ok: false,
    message: `Merging this deploys the web, but webVersion is ${next} and main already has ${current}. Raise it in ${VERSION_FILE}.\nFiles that deploy the web:\n${shown}${more}`,
  };
}

if (import.meta.main) {
  const [base, head] = process.argv.slice(2);
  if (!base || !head) {
    console.error("Usage: bun scripts/check-web-version.ts <base> <head>");
    process.exit(2);
  }
  const result = check(base, head);
  if (result.ok) {
    console.log(result.message);
  } else {
    console.error(result.message);
    // An annotation, so the reason shows on the pull request itself.
    if (process.env.GITHUB_ACTIONS) console.log(`::error file=${VERSION_FILE}::${result.message.split("\n")[0]}`);
    process.exit(1);
  }
}
