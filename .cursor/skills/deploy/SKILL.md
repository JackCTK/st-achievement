---
name: deploy
description: >-
  Prepare a release of the web app and API: commit pending work, bump
  apps/web/src/version.ts when the web will deploy, push a branch and open a
  pull request. Then stop, say what would go live, and merge only after the
  owner approves that release. Use when the user says /deploy, deploy, "commit
  and push", or asks to ship/release current changes (Thai: ดีพลอย,
  อัปเดตขึ้นโปรด). Android lives in https://github.com/JackCTK/ctk-apps-rust.
---

# Deploy

Merging into `main` **is** the production deploy: GitHub Actions ships the web and the API from there. So this skill has two halves:

- **Prepare** (steps 1 to 5): run without asking for each step. Nothing here reaches production.
- **Release** (steps 6 to 8): only after the owner approves this release in step 6.

Android is a separate repo. If the user asks to deploy it, follow `.cursor/rules/android-deploy.mdc`.

## Never without approval

Each of these changes production or `main`. Do none of them before a yes for that exact action:

- Merging any pull request, including docs-only ones, or turning on auto-merge
- Pushing to `main`, or changing its protection
- Running or re-running a deploy workflow (`gh workflow run`, `gh run rerun`), including a web rollback
- `fly deploy` or any other `fly` command that changes the app, and `wrangler pages deploy`

What counts as a yes:

- It comes from the owner, **after** the step 6 summary, and answers that summary.
- `/deploy`, "ship it", or anything else said before the summary starts the preparation. It is not a yes.
- A yes for an earlier release, or for another pull request, does not carry over.
- It covers only the commit in the summary. A new commit, or a newer `main`, needs a new summary and a new yes.
- No answer, or an unclear one, means stop. Leave the pull request open.

## 1. Inspect

Fetch first, or the comparison is against an old `main`:

```powershell
git fetch origin --tags
git status -sb
git log --oneline origin/main..HEAD
```

List every changed file, committed on this branch or not:

```powershell
git diff --name-only --no-renames origin/main...HEAD
git diff --name-only --no-renames HEAD
git ls-files --others --exclude-standard
```

These are: commits on the branch, staged and unstaged edits, and new files. Use all three lists together. A clean working tree does not mean there is nothing to deploy.

**The web will deploy** if any path matches `on.push.paths` in `.github/workflows/cloudflare-pages.yml`, today:

- `apps/web/**` (also `.md` files)
- `.github/workflows/cloudflare-pages.yml`

**The API will deploy** if any path matches `on.push.paths` in `.github/workflows/deploy-api.yml`, today:

- `apps/api/**`, except `.md` files
- `.github/workflows/deploy-api.yml`

If the workflows and these lists differ, the workflows are right. `docker-compose*.yml` only affects the old local container and deploys nothing.

Do not commit secrets (`.env`, credentials, keystores, `local.properties`).

## 2. Web version bump (only if the web will deploy)

The **Web** check fails unless `webVersion` is higher than on `main`. Start from the version on `main`:

```powershell
git show origin/main:apps/web/src/version.ts
git tag -l "web-v*" --sort=-v:refname
```

If the newest `web-v*` tag is higher than that, start from the tag. If the branch already raised the version above both, keep it.

Choose **major**, **minor**, or **patch** from the whole change, committed and not. Do not ask. If the user already named a version (`2.0.0`) or a component ("minor"), use that. Apply exactly one step:

- **major** → `MAJOR+1.0.0`
- **minor** → `MAJOR.MINOR+1.0`
- **patch** → `MAJOR.MINOR.PATCH+1`

Use the highest component that fits.

**major**: existing users or already-shipped clients break:

- Removed or renamed a route, screen, or setting people already use
- API request or response change that the current web or Android build cannot call
- Auth, storage, or saved-data change that invalidates sessions or local data
- Removed a flow the current release still depends on

**minor**: new behavior, and the previous release still works:

- New screen, flow, or user-facing feature
- New setting, filter, or action
- New API field older clients can ignore

**patch**: same behavior:

- Bug fix
- Layout, spacing, copy, or translation
- Refactor or dependency bump that does not change behavior
- Workflow, docs, or deploy-only edits

Update `apps/web/src/version.ts`, keeping the line in this shape because the deploy reads it:

```ts
export const webVersion = "X.Y.Z";
```

## 3. Commit (if dirty)

Never commit on `main`. If that is the current branch, make one first: `git switch -c <name>`.

1. Stage the relevant files (no secrets, no incidental lockfile noise), with `apps/web/src/version.ts` when step 2 changed it.
2. Write a concise 1–2 sentence message (why > what).
3. Commit with a PowerShell-safe message:

```powershell
git commit -m @"
Commit message here.

"@
```

If nothing is uncommitted and step 2 changed nothing, skip this step.

## 4. Push the branch and open a pull request

```powershell
git push -u origin HEAD
gh pr create --fill
```

No force-push. No `--no-verify`. If the branch already has an open pull request, the push updates it.

## 5. Get the checks green on the latest `main`

```powershell
gh pr update-branch
git pull --ff-only
gh pr checks --watch
```

`gh pr update-branch` matters: two pull requests can each raise the version to the same number and both pass, and the second would then go live without a version of its own. If it brings in a newer `webVersion`, redo step 2.

If a check fails, stop and report it. Do not turn the protection off.

## 6. Stop and ask the owner

Get the exact commit: `gh pr view --json number,url,headRefOid`. Then show this summary, ask for a yes, and **end the turn**:

- Pull request link and commit
- **Web**: will deploy, old version → new version, with major/minor/patch and the reason. Or: will not deploy
- **API**: will deploy, with any new files in `apps/api/drizzle/` (migrations run on their own at start and are not undone by a rollback). Or: will not deploy
- What users will notice, in one or two sentences
- State of the **Web** and **API** checks
- How to go back: web, run Deploy Web to Cloudflare Pages with the old version; API, `docs/API_ROLLBACK.md`

If neither deploys, say so, and still ask before merging.

## 7. Merge (only after the yes)

Check that `main` has not moved since the summary. This must print nothing:

```powershell
git fetch origin
git log --oneline <approved commit>..origin/main
```

If it prints commits, go back to step 5 and ask again. Otherwise merge exactly the approved commit:

```powershell
gh pr merge <number> --merge --match-head-commit <approved commit>
```

If GitHub refuses because the head changed, go back to step 5. Do not drop `--match-head-commit`, and do not use `--auto` or `--admin`.

## 8. Watch the deploys

Only the ones the summary named. Pick the run whose commit is the merge commit:

```powershell
gh run list --workflow cloudflare-pages.yml --branch main --limit 3
gh run list --workflow deploy-api.yml --branch main --limit 3
gh run watch <run id> --exit-status
```

- **Web**: the workflow builds, deploys, and creates the tag `web-vX.Y.Z` and the GitHub Release. Do not push the tag yourself. Check with `git fetch origin --tags` and `git rev-list -n 1 web-vX.Y.Z` that it points at the merge commit. If the log says the tag "already points at" another commit, report that this version cannot be rolled back to.
- **API**: runs unit tests, `flyctl deploy --remote-only --ha=false`, and a health check. Fly app `st-achievement-api`, one machine in `sin`. The container runs new migrations on every start, so never run `bun run db:migrate` against production.

If a deploy fails, stop and report which one and why. Web and API deploy separately, so one can be live without the other. Re-running, rolling back, or deploying by hand each needs its own yes. If the owner approves a manual API deploy, follow `apps/api/DEPLOY_FLY.md` and always pass `--ha=false` (a single machine owns the volume).

## 9. Report

Return briefly:

- Commit and pull request link
- Waiting for approval, or approved and merged (merge commit)
- Web: deployed version and whether the tag matches, or not deployed
- API: healthy after the deploy, or not deployed
- Anything that failed or was not checked
