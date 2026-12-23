---
name: release
description: >
  Cut a new release of homebox-companion. Bumps the version in pyproject.toml,
  commits and pushes it, then creates a GitHub release with `gh` — which is
  what actually triggers the docker-publish.yml build pipeline (it only runs
  on the `release` event, not on push) — and deploys it through ArgoCD. Use
  for "release a new version", "cut a release", "ship a release", "bump the
  version and release", "deploy argo", or /release.
---

Release process for this repo, end to end. The Docker build/publish pipeline
(`.github/workflows/docker-publish.yml`) only runs on `release: [prereleased,
released]` (or manual `workflow_dispatch`) — pushing commits or tags alone
does **not** build anything. Creating the GitHub release is the trigger.

## Repo conventions (verified against existing releases/tags)

- Version lives in `pyproject.toml` under `[project] version = "X.Y.Z"`.
- Release tag name == version string, **no `v` prefix** (e.g. `3.0.10`, not
  `v3.0.10`). The workflow strips a leading `v` if present, but match
  existing convention and skip it.
- Release `name` == tag name == version.
- Release notes are auto-generated (`--generate-notes`) — see existing
  releases for the format (`**Full Changelog**: .../compare/OLD...NEW`).
- Target branch is `main`.
- The workflow re-derives the version from `pyproject.toml` at the tag ref
  and **fails the build if it doesn't match the tag** — the version bump
  commit must be pushed to `main` before the release is created.

## Steps

1. **Check repo state.** `git status` and `git branch --show-current`.
   - Must be on `main` (or about to push the bump commit to `main`).
   - If there are unrelated unstaged/uncommitted changes, don't sweep them
     into the release commit — ask the user how to handle them (stash,
     separate commit, or confirm they belong).

2. **Determine the new version.** Read the current version:
   `grep -Po '^version\s*=\s*"\K[^"]+' pyproject.toml`.
   - If the user specified a version or bump type (patch/minor/major), use
     that.
   - Otherwise default to a **patch** bump and say so — this project ships
     frequent small patch releases (see recent tags: 3.0.2 → 3.0.10).

3. **Bump `pyproject.toml`.** Edit the `version = "..."` line to the new
   version. Nothing else in the file changes.

   Then run `uv lock`. `uv.lock` records the project's own version, so
   skipping this leaves the lock stale and the next `uv sync` dirties it.
   `git diff uv.lock` should show only the `homebox-companion` version line
   changing; if dependencies moved too, stop and show the user.

4. **Commit.**
   ```
   git add pyproject.toml uv.lock
   git commit -m "chore: bump version to X.Y.Z"
   ```
   Follow this session's normal commit message/attribution conventions.

5. **Confirm before pushing/releasing.** Pushing to `main` and creating a
   release are both visible, hard-to-reverse, and kick off a real CI build
   that publishes a public Docker image — confirm with the user before this
   step unless they already explicitly asked you to push through to a
   published release.

6. **Push.**
   ```
   git push origin main
   ```

7. **Create the GitHub release** (this is what triggers the build):
   ```
   gh release create X.Y.Z --title X.Y.Z --target main --generate-notes
   ```
   - Add `--prerelease` only if the user asked for a prerelease (the
     workflow also runs on `prereleased`).
   - Do **not** pass `--draft` — a draft release does not fire the
     `release` event, so the pipeline won't run until it's published.

8. **Wait for the image.** The deploy needs the image to exist, so wait for
   the build to go green before step 9:
   ```
   gh run list --workflow=docker-publish.yml --limit 1   # the release's run id
   gh run watch <id> --exit-status --interval 30         # run in the background
   ```
   A red run ends the release here: report the failing job and stop.

9. **Deploy through ArgoCD** (when the user asked to deploy, or asks after
   step 8). The deployed tag is `homeboxcompanion` → `image.tag` in
   `~/projects/ArgoCD/apps/homebox/values.yaml` (repository
   `ghcr.io/nicojeske/homebox-companion`). Other apps deploy from that repo
   too, so its `main` moves under you:
   ```
   cd ~/projects/ArgoCD && git pull --rebase origin main
   # set image.tag under homeboxcompanion to "X.Y.Z" (leave Homebox's own tag alone)
   git commit -am "chore(homebox): update homebox-companion to X.Y.Z"
   git push origin main
   ```
   `git diff` before the commit shows exactly one `tag:` line changing.

10. **Report back.** The release URL (`gh release view X.Y.Z --json url -q
    .url`), the build result (`linux/amd64` + `linux/arm64` images at
    `ghcr.io/nicojeske/homebox-companion:X.Y.Z`) and the ArgoCD commit.
    Argo picks the tag up on its next sync.

## Notes

- If the user only wants to bump the version without releasing yet, stop
  after step 6 (or even step 4) and say so explicitly — don't create the
  GitHub release unless that's actually wanted. A release without "deploy"
  stops after step 8.
- If `gh release create` fails because the tag/version already exists,
  don't force/delete anything — surface the conflict and ask the user how
  to proceed.
