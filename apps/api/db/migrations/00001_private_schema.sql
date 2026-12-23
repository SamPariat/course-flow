-- Every table lives in this schema. Supabase publishes the "public" schema through its own web API, so nothing goes there.

-- +goose Up
-- Give up quickly instead of making students wait behind a lock.
set local lock_timeout = '2s';
set local statement_timeout = '30s';

create schema if not exists courseflow;

comment on schema courseflow is 'CourseFlow. Reached only by the API; never exposed through Supabase.';

revoke all on schema courseflow from public;

-- +goose Down
-- Only for local use: production never migrates down.
-- squawk-ignore ban-drop-schema
drop schema if exists courseflow;
