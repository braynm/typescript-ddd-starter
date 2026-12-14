# Security policy

## Report a vulnerability

Report it privately. Do not open a public issue, because that shows the problem to everyone before a fix exists.

1. Open this repository on GitHub and go to the **Security** tab.
2. Choose **Report a vulnerability**.
3. Describe the problem, how to reproduce it, and what an attacker could do with it.

You can expect a first answer within 7 days. If the report is confirmed, a fix is prepared in private, released, and then described in the changelog with credit to you, unless you prefer not to be named.

## Supported versions

Only the latest release gets security fixes. The starter is a template that people copy, so a fix here does not reach a project that already copied it. Each fix is described in [CHANGELOG.md](CHANGELOG.md) so those projects can apply it by hand.

## What counts

In scope: a flaw in the starter's own code or defaults. Examples are a way past the token check, a secret that reaches the logs, an error response that leaks internals, or a workflow that exposes credentials.

Out of scope: a vulnerability in an application built from the starter that its own code introduced, and a vulnerability in a dependency that has no fixed version yet. Report the second one to that dependency.

## What the starter leaves to you

The starter is a base, not a finished product. Before you put an application built from it on the internet, decide on each of these yourself. The README's "What is left out" section lists them with the reason.

- How users log in, and how a token is revoked. The starter accepts a token that is signed with `JWT_SECRET`, names the configured issuer and audience, has not expired, and is less than a day old. Nothing revokes a token before that.
- Roles and permissions. The starter only separates one organization's data from another's.
- Rate limiting, CORS, and TLS. Put these in the application or in a proxy in front of it.
- Secrets. `JWT_SECRET` and `DATABASE_URL` come from the environment. Never commit a `.env` file. The server refuses to start on the placeholder secret from `.env.example`.
