---
name: deploy
description: >-
  Commit pending work, push the branch to origin, rebuild the API with docker
  compose when apps/api changed, and when web changes are included bump
  apps/web/src/version.ts (shown in Settings) and push the next web-vX.Y.Z tag.
  Use when the user says /deploy, deploy, "commit and push", or asks to
  ship/release current changes (Thai: ดีพลอย, อัปเดตขึ้นโปรด).
  Android lives in https://github.com/chatethakhun/ctk-apps — deploy there.
---

# Deploy

Run end-to-end without asking for confirmation of each step.

Android client: https://github.com/chatethakhun/ctk-apps (separate repo). If the
user asks to deploy Android from this workspace, tell them to open/work in
ctk-apps instead.

## 1. Inspect

In parallel:

- `git status`
- `git diff` and `git diff --staged`
- `git log -5 --oneline`
- `git status -sb` (ahead/behind)

Detect **Web changes** if any staged/unstaged/untracked path matches:

- `apps/web/**`
- `.github/workflows/cloudflare-pages.yml`

Detect **API changes** if any staged/unstaged/untracked path matches:

- `apps/api/**`
- `docker-compose.yml`
- `docker-compose.*.yml`

Do not commit secrets (`.env`, credentials, keystores, `local.properties`).

## Version component

When bumping web, choose **major**, **minor**, or **patch** from the pending diff. Do not ask. If the user already named a version (`2.0.0`) or a component (“minor”), use that.

Read the latest matching tag (`web-v*`). If none exist, the version stays **`1.0.0`**. That first tag is the baseline; do not bump it.

Otherwise take `MAJOR.MINOR.PATCH` from the tag and apply exactly one step:

- **major** → `MAJOR+1.0.0`
- **minor** → `MAJOR.MINOR+1.0`
- **patch** → `MAJOR.MINOR.PATCH+1`

Use the highest component that fits. Major wins over minor, minor over patch.

**major** — existing users or already-shipped clients break:

- Removed or renamed a route, screen, or setting people already use
- API request or response change that the current web or Android build cannot call
- Auth, storage, or saved-data change that invalidates sessions or local data
- Removed a flow the current release still depends on

**minor** — new behavior, and the previous release still works:

- New screen, flow, or user-facing feature
- New setting, filter, or action
- New API field older clients can ignore

**patch** — same behavior:

- Bug fix
- Layout, spacing, copy, or translation
- Refactor or dependency bump that does not change behavior
- Workflow, docs, or deploy-only edits

In the report, name the component and the reason in one sentence.

## 2. Web version bump (conditional, before commit)

**Only if this deploy included Web changes** (from step 1), bump the version Settings shows **before** committing:

1. Read latest tag: `git tag -l "web-v*" --sort=-v:refname`
2. Use the first tag whose name matches `web-vMAJOR.MINOR.PATCH`. Choose major, minor, or patch with **Version component** (`web-v1.0.8` + patch → `1.0.9`; no tag → `1.0.0`)
3. Update `apps/web/src/version.ts`:

```ts
export const webVersion = "X.Y.Z";
```

Include that file in the upcoming commit. Settings reads this value (a production build may still override it with `VITE_APP_VERSION`).

If there were **no** Web path changes, skip this step.

## 3. Commit (if dirty)

Follow the repo git commit protocol:

1. Stage relevant files (exclude secrets and incidental lockfile noise). Include `apps/web/src/version.ts` when step 2 ran.
2. Draft a concise 1–2 sentence message from the diff (why > what).
3. Commit with a PowerShell-safe message, e.g.:

```powershell
git commit -m @"
Commit message here.

"@
```

If the working tree is already clean **and** step 2 did not change files, skip commit.

If the tree was clean but step 2 bumped a version, commit that version bump alone.

## 4. Push branch

```powershell
git push -u origin HEAD
```

No force-push. No `--no-verify`. No amend unless normal amend rules apply.

## 5. API docker compose (conditional)

**Only if this deploy included API changes** (from step 1: `apps/api/**` or `docker-compose*.yml`), rebuild and restart the API container by running the repo script from the repo root:

```powershell
.\deploy-api.ps1
```

The script runs `docker compose up -d --build api`, then shows the container status and recent logs. The API container runs `apps/api/src/db/migrate.ts` on every start, so new `apps/api/drizzle/**` migrations apply automatically. Do not run `bun run db:migrate` separately.

Check the logs for `Migrations complete` and `API listening`. If the script fails (for example Docker Desktop is not running), stop, report the error, and do not tag web as if the API were live. Web and API are separate deploys, so say which one failed.

If there were **no** API path changes, do not run the script. Say so briefly.

## 6. Web release tag (conditional)

**Only if this deploy included Web changes** (from step 1), also:

1. Use the same `web-vX.Y.Z` computed in step 2
2. Annotated tag on current `HEAD`:

```powershell
git tag -a "web-vX.Y.Z" -m "web-vX.Y.Z"
git push origin "web-vX.Y.Z"
```

Pushing `main` also runs `.github/workflows/cloudflare-pages.yml`, which deploys that version and creates the same tag if it is not on the remote yet. If `git push origin web-vX.Y.Z` fails because the tag already exists, check that it points at `HEAD`. If it does, continue. Do not force-push the tag.

Rollback is not part of `/deploy`. It is a manual run of Deploy Web to Cloudflare Pages with a version input (`1.0.2` or `web-v1.0.2`).

If there were **no** Web path changes, skip tagging and say so briefly.

## 7. Report

Return briefly:

- Commit hash / message (or “nothing to commit”)
- Branch push result
- Whether `deploy-api.ps1` ran (API rebuilt and restarted, migrations complete), or was skipped because the API was not changed
- Whether `webVersion` in `apps/web/src/version.ts` was bumped (new value, and whether that was major, minor, or patch, with the reason)
- Whether a `web-v*` tag was created and pushed
