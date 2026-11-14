---
name: deploy
description: >-
  Commit pending work, push the branch to origin, rebuild the API with docker
  compose when apps/api changed, and when Android app changes are included also
  cut and push the next android-vX.Y.Z release tag. Use when the user says
  /deploy, deploy, "commit and push", or asks to ship/release current changes
  (Thai: ดีพลอย, อัปเดตขึ้นโปรด).
---

# Deploy

Run end-to-end without asking for confirmation of each step.

## 1. Inspect

In parallel:

- `git status`
- `git diff` and `git diff --staged`
- `git log -5 --oneline`
- `git status -sb` (ahead/behind)

Detect **Android changes** if any staged/unstaged/untracked path matches:

- `apps/android/**`
- `.github/workflows/android-release.yml`

Detect **API changes** if any staged/unstaged/untracked path matches:

- `apps/api/**`
- `docker-compose.yml`
- `docker-compose.*.yml`

Do not commit secrets (`.env`, credentials, keystores, `local.properties`).

## 2. Commit (if dirty)

Follow the repo git commit protocol:

1. Stage relevant files (exclude secrets and incidental lockfile noise).
2. Draft a concise 1–2 sentence message from the diff (why > what).
3. Commit with a PowerShell-safe message, e.g.:

```powershell
git commit -m @"
Commit message here.

"@
```

If the working tree is already clean, skip commit.

## 3. Push branch

```powershell
git push -u origin HEAD
```

No force-push. No `--no-verify`. No amend unless normal amend rules apply.

## 4. API docker compose (conditional)

**Only if this deploy included API changes** (from step 1), also rebuild and restart the API container from the repo root:

```powershell
docker compose up -d --build api
```

If the diff also includes new or changed files under `apps/api/drizzle/**`, run migrations after the container is up (prefer the repo script when available):

```powershell
bun run db:migrate
```

If `bun` is unavailable locally, use the equivalent migrate command the repo already documents for Docker/API, or report that migrate still needs to be run.

If there were **no** API path changes, skip docker compose and say so briefly.

## 5. Android release (conditional)

**Only if this deploy included Android changes** (from step 1), also:

1. Read latest tag: `git tag -l "android-v*" --sort=-v:refname`
2. Bump patch (`android-v1.0.8` → `android-v1.0.9`; if none exist, start at `android-v1.0.0`)
3. Annotated tag on current `HEAD`:

```powershell
git tag -a "android-vX.Y.Z" -m "android-vX.Y.Z"
git push origin "android-vX.Y.Z"
```

That triggers `.github/workflows/android-release.yml`.

If there were **no** Android path changes, skip tagging and say so briefly.

If the user said **deploy android** only, follow `.cursor/rules/android-deploy.mdc` instead (tag even when the tree is clean).

## 6. Report

Return briefly:

- Commit hash / message (or “nothing to commit”)
- Branch push result
- Whether `docker compose up -d --build api` ran (and migrate, if applicable)
- Whether an `android-v*` tag was created and pushed
