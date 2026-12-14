# Contributing

Thanks for helping. This guide assumes no experience with open source. If a step is unclear, that is a bug in this guide, and an issue about it is welcome.

## Ways to help

- **Report a bug.** Open an issue with the bug report form. Say what you ran, what you expected, and what happened.
- **Improve the docs.** A confusing sentence or a missing step is worth a pull request on its own.
- **Fix or add code.** For anything larger than a small fix, open an issue first, so nobody builds something that won't be merged.

Found a security problem? Do not open a public issue. Follow [SECURITY.md](SECURITY.md).

## Set up

You need:

- Node.js 22.9 or newer. With [nvm](https://github.com/nvm-sh/nvm), run `nvm use` in the project folder.
- pnpm. Run `corepack enable` once, and Node picks the version this project pins.
- Docker, running. The database tests start their own Postgres in it.

Then:

```sh
git clone <your fork's URL>
cd typescript-ddd-starter
pnpm install
pnpm check
```

`pnpm check` runs the checks CI runs: types, lint, format, and tests. CI also runs `pnpm build`. If `pnpm check` passes on a fresh clone, your setup works.

## Commands

| Command | What it does |
|---|---|
| `pnpm check` | Type check, lint, format check, and every test. Run it before you push. |
| `pnpm test:unit` | The tests that need nothing but Node. Fast. |
| `pnpm test:db` | The tests that run against a real Postgres in Docker. |
| `pnpm test:watch` | Reruns the unit tests as you save. |
| `pnpm lint` | ESLint, including the rules that keep the layers apart. |
| `pnpm format` | Rewrites files to the project's Prettier style. |
| `pnpm dev` | Runs the API and restarts it as you save. Needs the setup in the README's quick start. |

## Make a change

1. Fork the repository and create a branch from `main`. Name it after the change, such as `fix-request-id-header`.
2. Make the change. Keep it to one topic. Two unrelated fixes are two pull requests.
3. Add or update tests. A bug fix comes with a test that failed before the fix. A new behavior comes with a test that shows it.
4. Run `pnpm check`.
5. Add a line under "Unreleased" in [CHANGELOG.md](CHANGELOG.md) if a user of the starter would notice the change.
6. Open a pull request and fill in the template.

## What a change must respect

The starter exists to show a small set of rules clearly. A change that bends one needs a strong reason, stated in the pull request.

- **The layers.** `domain/` imports no outer layer and no library for HTTP or the database. `application/` defines ports and never imports `infra/` or `http/`. One module never imports another module's files or tables. The lint rules enforce this, and `test/lint-rules.test.ts` tests the rules themselves. Fix the import, never the rule.
- **Errors as values.** A failure the caller can act on is returned as a tagged error in a `Result`. `throw` is for bugs only.
- **Parse at the boundary.** Data from a request, the database, or the environment goes through a Zod schema before the rest of the code sees it.
- **Small dependency list.** Every dependency is something each user of the starter must keep updated. Open an issue before adding one.
- **Comments say why.** A comment explains a reason the code can't show. It does not repeat what the code does.

The [docs](docs/) explain each rule with the code that follows it.

## Commit messages

One clear sentence that says what changed, starting with a verb: `Refuse a token without an exp claim`. Add a body when the reason isn't obvious from the change. No prefix format is required.

## Pull request review

A maintainer reads every pull request. Expect questions and requests for changes. That is normal and not a rejection. CI must pass before a merge. Pull requests are squashed into one commit, so the commits inside one don't need to be tidy.

## License

By contributing, you agree that your contribution is licensed under the [MIT License](LICENSE), the same as the rest of the project.
