---
name: deploy
description: >-
  Prepare a release of the API (merging never deploys apps/web): commit pending work, push a branch and open a
  pull request. Then stop, say what would go live, and merge only after the
  owner approves that release. Use when the user says /deploy, deploy, "commit
  and push", or asks to ship/release current changes (Thai: ดีพลอย,
  อัปเดตขึ้นโปรด). Android lives in https://github.com/JackCTK/ctk-apps-rust.
---

# Deploy

Merging into `main` **is** the production deploy: GitHub Actions ships the API from there. It does not ship the web: `cloudflare-pages.yml` only runs by hand, to go back to an old `web-v*` version. So this skill has two halves:

- **Prepare** (steps 1 to 4): run without asking for each step. Nothing here reaches production.
- **Release** (steps 5 to 7): only after the owner approves this release in step 5.

Android is a separate repo. If the user asks to deploy it, follow `.cursor/rules/android-deploy.mdc`.

## Never without approval

Each of these changes production or `main`. Do none of them before a yes for that exact action:

- Merging any pull request, including docs-only ones, or turning on auto-merge
- Pushing to `main`, or changing its protection
- Running or re-running a deploy workflow (`gh workflow run`, `gh run rerun`), including a web rollback
- `fly deploy` or any other `fly` command that changes the app, and `wrangler pages deploy`

What counts as a yes:

- It comes from the owner, **after** the step 5 summary, and answers that summary.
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

**The web never deploys from a merge.** The new web app is https://github.com/JackCTK/ctk-apps-web.

**The API will deploy** if any path matches `on.push.paths` in `.github/workflows/deploy-api.yml`, today:

- `apps/api/**`, except `.md` files
- `.github/workflows/deploy-api.yml`

If the workflow and this list differ, the workflow is right. `docker-compose*.yml` only affects the old local container and deploys nothing.

Do not commit secrets (`.env`, credentials, keystores, `local.properties`).

## 2. Commit (if dirty)

Never commit on `main`. If that is the current branch, make one first: `git switch -c <name>`.

1. Stage the relevant files (no secrets, no incidental lockfile noise).
2. Write a concise 1–2 sentence message (why > what).
3. Commit with a PowerShell-safe message:

```powershell
git commit -m @"
Commit message here.

"@
```

If nothing is uncommitted, skip this step.

## 3. Push the branch and open a pull request

```powershell
git push -u origin HEAD
gh pr create --fill
```

No force-push. No `--no-verify`. If the branch already has an open pull request, the push updates it.

## 4. Get the checks green on the latest `main`

```powershell
gh pr update-branch
git pull --ff-only
gh pr checks --watch
```

`gh pr update-branch` matters: the checks then run on what the merge will really deploy.

If a check fails, stop and report it. Do not turn the protection off.

## 5. Stop and ask the owner

Get the exact commit: `gh pr view --json number,url,headRefOid`. Then show this summary, ask for a yes, and **end the turn**:

- Pull request link and commit
- **API**: will deploy, with any new files in `apps/api/drizzle/` (migrations run on their own at start and are not undone by a rollback). Or: will not deploy
- What users will notice, in one or two sentences
- State of the **Web** and **API** checks
- How to go back: `docs/API_ROLLBACK.md`

If it does not deploy, say so, and still ask before merging.

## 6. Merge (only after the yes)

Check that `main` has not moved since the summary. This must print nothing:

```powershell
git fetch origin
git log --oneline <approved commit>..origin/main
```

If it prints commits, go back to step 4 and ask again. Otherwise merge exactly the approved commit:

```powershell
gh pr merge <number> --merge --match-head-commit <approved commit>
```

If GitHub refuses because the head changed, go back to step 4. Do not drop `--match-head-commit`, and do not use `--auto` or `--admin`.

## 7. Watch the deploy

Only if the summary named it. Pick the run whose commit is the merge commit:

```powershell
gh run list --workflow deploy-api.yml --branch main --limit 3
gh run watch <run id> --exit-status
```

- **API**: runs unit tests, `flyctl deploy --remote-only --ha=false`, and a health check. Fly app `st-achievement-api`, one machine in `sin`. The container runs new migrations on every start, so never run `bun run db:migrate` against production.

If the deploy fails, stop and report why. Re-running, rolling back, or deploying by hand each needs its own yes. If the owner approves a manual API deploy, follow `apps/api/DEPLOY_FLY.md` and always pass `--ha=false` (a single machine owns the volume).

## 8. Report

Return briefly:

- Commit and pull request link
- Waiting for approval, or approved and merged (merge commit)
- API: healthy after the deploy, or not deployed
- Anything that failed or was not checked
