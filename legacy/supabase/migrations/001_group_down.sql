-- Undoes 001_group.sql. Announcements, shared courses, tests and results are deleted; accounts and everyone's own
-- study data are not touched.
begin;
drop table if exists public.assignment_results, public.assignment_keys, public.assignments, public.shared_courses, public.announcements;
drop function if exists public.submit_assignment(uuid, jsonb);
drop function if exists public.create_assignment(text, date, jsonb, jsonb);
drop function if exists public.delete_my_account();
drop function if exists public.remove_member(text);
drop function if exists public.add_member(text, text);
drop function if exists public.list_members();
drop function if exists public.my_role();
drop function if exists public.is_owner();
alter table public.allowed_emails drop constraint if exists allowed_emails_role_check;
alter table public.allowed_emails drop column if exists role;
commit;
