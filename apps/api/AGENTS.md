# The API

Go 1.27, Gin, PostgreSQL 17. GraphQL for app data; REST under `/api/v1` for sign-in, uploads, exports and health.

## Layers (hexagonal)

```text
cmd/api                       main: calls bootstrap, nothing else
internal/domain               entities and rules. Standard library only
internal/ports                interfaces the use cases need
internal/app                  use cases: one struct each, with an Execute method
internal/adapters/inbound     HTTP and GraphQL
internal/adapters/outbound    PostgreSQL, files, Google sign-in, Gemini
internal/platform             logging
internal/bootstrap            settings and wiring. The only package that knows every adapter
db/migrations                 goose
policies                      Cedar
```

`depguard` refuses any other direction, and adapters never import each other.

## Rules

- **Structs with constructors and methods.** No package-level state, no `init`.
- Request structs carry `json` and `validate` tags and are read with `InputReader`, which refuses unknown fields.
- Every use case names its Cedar action and asks the `Authorizer` first. Postgres row level security checks again.
- Something the caller may not see is "not found", never "not allowed".
- The API never writes a sentence for students. It answers with a code and values; the website picks the words.
- Wrap errors with what you were doing: `fmt.Errorf("open database: %w", err)`. Never put values in them.
- Log with `slog.LogAttrs`, a fixed message and the `logging.Key…` names. Secrets are `logging.Secret`.
- Tables go in the `courseflow` schema. A migration sets `lock_timeout`, and one that was merged is never edited.
- Planner sums must match `tests/fixtures`. Wrap products in `float64()`, so every processor rounds the same.
- After changing a REST handler's comments: `mise run gen`.

## Tests

Beside the code, `t.Parallel()`, with the cases that should fail as well as those that work. Tests that need PostgreSQL
start with `//go:build integration` and run with `mise run test:db`.
