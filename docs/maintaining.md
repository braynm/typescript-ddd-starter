# Maintaining this repository

Notes for whoever publishes and maintains the starter on GitHub. Users of the starter do not need this page.

## Settings to turn on once

The files in `.github/` only work fully when these repository settings are on. All are under **Settings** on GitHub.

| Setting | Where | Why |
|---|---|---|
| Private vulnerability reporting | Code security | `SECURITY.md` tells people to report through it |
| Secret scanning, with push protection | Code security | Blocks a push that contains a key or a token |
| Dependabot alerts | Code security | Tells you when a dependency gets a known vulnerability |
| Dependency graph | Code security | The dependency review workflow reads it, and fails with `Forbidden` while it is off. Do not count on it being on. Turning on Dependabot alerts turns it on too. |
| Branch protection for `main` | Branches | Require a pull request, and require the `check` job of the CI workflow to pass |
| Code scanning default setup | Code security | Leave it **off**. `.github/workflows/codeql.yml` already runs CodeQL, and the two conflict. |

## Before the first publish

- [x] `CODE_OF_CONDUCT.md` names a contact for reports. It ships with the placeholder `[INSERT CONTACT METHOD]`, so check that none is left.
- [ ] Check the name and year in `LICENSE`.
- [x] `repository`, `homepage`, and `bugs` in `package.json` point at the repository.
- [ ] Make sure you have the right to publish all of it. Code written for an employer may belong to the employer.

## What the workflows do

| Workflow | Runs on | What it does |
|---|---|---|
| `ci.yml` | Every push to `main` and every pull request | Type check, lint, format check, all tests, build |
| `codeql.yml` | Pull requests, pushes to `main`, weekly | Scans the TypeScript code for common security bugs |
| `dependency-review.yml` | Every pull request | Fails if the pull request adds a dependency with a known high or critical vulnerability |
| `audit.yml` | Weekly | Runs `pnpm audit` for new advisories against existing dependencies |

`dependabot.yml` opens pull requests for outdated npm packages and outdated actions, once a week.

Every action is pinned to a full commit hash, with the version in a comment. A tag can be moved to different code, and a hash cannot. Dependabot keeps both the hash and the comment current.

Each workflow starts with `permissions: contents: read`. A job that needs more, such as CodeQL uploading its results, asks for that one permission by name.

## Releasing a version

1. Move the entries under "Unreleased" in `CHANGELOG.md` to a new version heading with today's date.
2. Set the same version in `package.json`.
3. Commit, tag the commit `v<version>`, and push the tag.
4. Create a GitHub release from the tag and paste the changelog entries.

The starter is a template people copy, so a release is a marker, not a package. Nothing is published to npm.

## Drizzle

Drizzle is pinned to `1.0.0-rc.6`. Dependabot may propose a newer release candidate. Treat each as a change to review: run `pnpm check`, then `pnpm db:generate` and confirm it reports no changes.
