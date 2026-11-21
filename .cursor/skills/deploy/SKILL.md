---
name: deploy
description: >-
  Commit pending work, push the branch to origin, rebuild the API with docker
  compose when apps/api changed, and when Android app changes are included also
  bump versionName/versionCode in build.gradle.kts, then cut and push the next
  android-vX.Y.Z release tag. When web changes are included, bump
  apps/web/src/version.ts (shown in Settings) and push the next web-vX.Y.Z tag.
  Use when the user says /deploy, deploy, "commit and push", or asks to
  ship/release current changes (Thai: ดีพลอย, อัปเดตขึ้นโปรด).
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

Detect **Web changes** if any staged/unstaged/untracked path matches:

- `apps/web/**`
- `.github/workflows/cloudflare-pages.yml`

Detect **API changes** if any staged/unstaged/untracked path matches:

- `apps/api/**`
- `docker-compose.yml`
- `docker-compose.*.yml`

Do not commit secrets (`.env`, credentials, keystores, `local.properties`).

## Version component

When step 2 or 2b bumps a version, choose **major**, **minor**, or **patch** from that surface’s pending diff. Do not ask. If the user already named a version (`2.0.0`) or a component (“minor”), use that.

Read the latest matching tag (`android-v*` or `web-v*`). If none exist, the version stays **`1.0.0`**. That first tag is the baseline; do not bump it.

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

Judge the web diff and the Android diff separately. In the report, name the component and the reason in one sentence.

## 2. Android version bump (conditional, before commit)

**Only if this deploy included Android changes** (from step 1), bump the in-app version that Settings shows (`BuildConfig.VERSION_NAME` / `VERSION_CODE`) **before** committing:

1. Read latest tag: `git tag -l "android-v*" --sort=-v:refname`
2. Choose major, minor, or patch with **Version component** (`android-v1.0.8` + patch → `1.0.9`; no tag → `1.0.0`)
3. Compute `versionCode = major*10000 + minor*100 + patch` (same formula as `.github/workflows/android-release.yml`)
4. Update defaults in `apps/android/app/build.gradle.kts`:

```kotlin
versionCode = (findProperty("versionCode") as String?)?.toIntOrNull() ?: <CODE>
versionName = (findProperty("versionName") as String?) ?: "<X.Y.Z>"
```

Include that file in the upcoming commit so Settings shows the new version for local and tagged builds.

If there were **no** Android path changes, skip this step.

## 2b. Web version bump (conditional, before commit)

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

1. Stage relevant files (exclude secrets and incidental lockfile noise). Include the bumped `build.gradle.kts` when step 2 ran, and `apps/web/src/version.ts` when step 2b ran.
2. Draft a concise 1–2 sentence message from the diff (why > what).
3. Commit with a PowerShell-safe message, e.g.:

```powershell
git commit -m @"
Commit message here.

"@
```

If the working tree is already clean **and** step 2 did not change files, skip commit.

If the tree was clean but step 2 or 2b bumped a version, commit that version bump alone.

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

If the user said **deploy android** only, follow `.cursor/rules/android-deploy.mdc` for the commit, push, and tag sequence. Still choose the version with **Version component** in this skill.

## 6b. Web release tag (conditional)

**Only if this deploy included Web changes** (from step 1), also:

1. Use the same `web-vX.Y.Z` computed in step 2b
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
- Whether `docker compose up -d --build api` ran (and migrate, if applicable)
- Whether `versionName` / `versionCode` were bumped in `build.gradle.kts` (new values, and whether that was major, minor, or patch, with the reason)
- Whether an `android-v*` tag was created and pushed
- Whether `webVersion` in `apps/web/src/version.ts` was bumped (new value, and whether that was major, minor, or patch, with the reason)
- Whether a `web-v*` tag was created and pushed
