---
name: deploy
description: >-
  Commit pending work, push the branch to origin, rebuild the API with docker
  compose when apps/api changed, and when Android app changes are included also
  bump versionName/versionCode in build.gradle.kts, then cut and push the next
  android-vX.Y.Z release tag. Use when the user says /deploy, deploy, "commit
  and push", or asks to ship/release current changes (Thai: ดีพลอย, อัปเดตขึ้นโปรด).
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

## 2. Android version bump (conditional, before commit)

**Only if this deploy included Android changes** (from step 1), bump the in-app version that Settings shows (`BuildConfig.VERSION_NAME` / `VERSION_CODE`) **before** committing:

1. Read latest tag: `git tag -l "android-v*" --sort=-v:refname`
2. Compute next patch (`android-v1.0.8` → `1.0.9`; if none exist, start at `1.0.0`)
3. Compute `versionCode = major*10000 + minor*100 + patch` (same formula as `.github/workflows/android-release.yml`)
4. Update defaults in `apps/android/app/build.gradle.kts`:

```kotlin
versionCode = (findProperty("versionCode") as String?)?.toIntOrNull() ?: <CODE>
versionName = (findProperty("versionName") as String?) ?: "<X.Y.Z>"
```

Include that file in the upcoming commit so Settings shows the new version for local and tagged builds.

If there were **no** Android path changes, skip this step.

## 3. Commit (if dirty)

Follow the repo git commit protocol:

1. Stage relevant files (exclude secrets and incidental lockfile noise). Include the bumped `build.gradle.kts` when step 2 ran.
2. Draft a concise 1–2 sentence message from the diff (why > what).
3. Commit with a PowerShell-safe message, e.g.:

```powershell
git commit -m @"
Commit message here.

"@
```

If the working tree is already clean **and** step 2 did not change files, skip commit.

If the tree was clean but step 2 bumped version, commit that version bump alone.

## 4. Push branch

```powershell
git push -u origin HEAD
```

No force-push. No `--no-verify`. No amend unless normal amend rules apply.

## 5. API docker compose (conditional)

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

## 6. Android release tag (conditional)

**Only if this deploy included Android changes** (from step 1), also:

1. Use the same `android-vX.Y.Z` computed in step 2
2. Annotated tag on current `HEAD`:

```powershell
git tag -a "android-vX.Y.Z" -m "android-vX.Y.Z"
git push origin "android-vX.Y.Z"
```

That triggers `.github/workflows/android-release.yml` (CI still passes `-PversionName` / `-PversionCode` from the tag).

If there were **no** Android path changes, skip tagging and say so briefly.

If the user said **deploy android** only, follow `.cursor/rules/android-deploy.mdc` instead (includes the same gradle bump; tag even when the tree is otherwise clean).

## 7. Report

Return briefly:

- Commit hash / message (or “nothing to commit”)
- Branch push result
- Whether `docker compose up -d --build api` ran (and migrate, if applicable)
- Whether `versionName` / `versionCode` were bumped in `build.gradle.kts` (and the new values)
- Whether an `android-v*` tag was created and pushed
