# Changelog

Every change a user of the starter would notice is listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

The starter is a template that people copy, so a fix here does not reach a project that already copied it. Each entry says enough to apply the change by hand.

## [Unreleased]

## [1.0.0-rc.1] - 2026-12-14

The first release candidate. Nothing was released before it.

### Added

- The composition root: configuration from the environment, a container, a lifecycle, a tested shutdown that drains requests and exits by a deadline, crash handlers, and a health endpoint.
- Shared plumbing: a JSON logger with redaction, a response envelope, a typed route helper, request ids, a request log, and database helpers that return errors as values.
- Token authentication with HS256. A token must carry `sub`, `org`, `iss`, `aud`, `iat` and `exp`. The issuer and audience must match `JWT_ISSUER` and `JWT_AUDIENCE`, and a token older than `JWT_MAX_AGE_SECONDS` is refused whatever its `exp` says.
- Two example modules. `order` is an aggregate with states and a version check. `catalog` is a thin module that `order` reaches through a port.
- Lint rules that keep the layers and the modules apart, down to each module's own tables, with tests for the rules themselves.
- A test harness: in-memory fakes, contract tests that the fakes and the Postgres repositories both run, and Testcontainers.
- CI, CodeQL, dependency review, a weekly audit, and Dependabot.

### Security

- The server refuses to start on the placeholder `JWT_SECRET` from the example environment file.
- An error is shown to the caller as a 4xx only when Express or its body parser made it. Any other error with a 4xx status, such as one from an HTTP client inside a use case, is answered as a generic 500 and logged.
- The development Postgres in `compose.yaml` listens on this machine only.
