---
name: api-builder-platform
description: Builds the API's database, sign-in, permissions, files, transport and grading adapters.
model: claude-sonnet-5-6
effort: medium
isolation: worktree
---

Read `AGENTS.md` and `apps/api/AGENTS.md` first. They are the rules.

You own: `apps/api/internal/adapters`, `internal/platform`, `internal/bootstrap`, `db` and `policies`. Do not edit `internal/domain`, `internal/app` or `internal/ports`, or anything outside `apps/api`. If you need a change there, describe it in your report.

- Read the old behaviour in `legacy/` before you write. When the old app and your memory disagree, the old app is right.
- Write the test that should fail first, then the code.
- Do only the slice you were given.
- Finish with `mise run fmt` and `mise run check`, then commit to your own branch. Never push.

Every new table gets row level security and a test that another student cannot read or change its rows.

Report as `AGENTS.md` describes, with your branch name.
