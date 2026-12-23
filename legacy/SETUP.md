# Private deployment: Supabase + Vercel

This gives Semester Garden sign-in and sync across devices, for you and the friends you choose. Each account's data is private to it, and the database enforces that (Row Level Security), not just the sign-in screen. Only e-mail addresses you put on the allow-list can have an account at all.

You need a Supabase account and a Vercel account (free plans are enough).

## 1. Create the database

1. In Supabase, create a project.
2. Open **SQL Editor**, paste the whole of [`supabase/schema.sql`](supabase/schema.sql) and run it. It creates the tables, the security policies, the allow-list and two read-only views. Running it again is safe.
3. Under **Project Settings → Data API**, leave the API on with the `public` schema exposed (the defaults).

## 2. Lock down sign-up

1. **Authentication → Sign In / Providers → Email**: turn **off** "Allow new users to sign up". Keep "Confirm email" as you like.
2. The database is a second lock: it refuses to create an account for any e-mail that is not on the allow-list, whatever this setting says.

## 3. Add yourself and your friends

In the SQL Editor (e-mails in lower case):

```sql
insert into public.allowed_emails (email, note) values
  ('you@example.com', 'owner'),
  ('friend@example.com', 'friend');
```

Then create each account under **Authentication → Users → Add user → Create new user**: the e-mail, a password, and tick **Auto Confirm User**. Give each friend their password privately; they can change it in the app under Settings → Account and sync.

Optional, sign-in by e-mailed code (no password needed): under **Authentication → Emails → Templates → Magic Link**, add the code to the message, for example `Your sign-in code: {{ .Token }}`. Set **Authentication → URL Configuration → Site URL** to your Vercel address so the link in the same e-mail also works.

### Account safety

- In the app, changing a password asks for the current one, or for a code e-mailed to the account. For the database to insist on a recent sign-in too, turn on **Secure password change** under **Authentication → Providers → Email**.
- Settings → Account and sync also has **Sign out everywhere**. Other devices stop within the life of their current access token (one hour by default).

### Group features (optional): roles, members, announcements, shared courses, tests, account deletion

1. In the SQL Editor run [`supabase/migrations/001_group.sql`](supabase/migrations/001_group.sql). It only adds things (a `role` column on the allow-list, five new tables, a few functions) and is safe to run again.
2. Make yourself the owner: `update public.allowed_emails set role = 'owner' where email = 'you@example.com';`
3. Run `verify.sql` again (below). Check 9 covers these features.
4. Reload the app: a **Group** tab appears, and Settings offers **Delete my account**.

What the owner can see: the member list, and each member's score on tests the owner set. Nobody's subjects, plans, notes or progress.
Adding someone in the app only allows their address; create or invite the account under **Authentication → Users**, because that needs the secret key, which must never be in the app.

To undo: run [`001_group_down.sql`](supabase/migrations/001_group_down.sql). It deletes announcements, shared courses, tests and results; accounts and study data stay.

### Check the live project

Run [`supabase/verify.sql`](supabase/verify.sql) in the SQL Editor after setting up, and again after any database change. It only reads. Every row should say **OK**: row level security on every table, nothing open to signed-out visitors, every policy tied to the owner and the allow-list, and a second or removed account seeing none of your rows.

SQL cannot read the sign-up switch, so check by eye that **Allow new users to sign up** is off (step 2).

## 4. Get the public keys

**Project Settings → API Keys**: copy the **Project URL** and the **publishable** key (`sb_publishable_…`) or the legacy **anon** key.

Never use the **secret** or **service_role** key in the app. Anything given to the app is readable by whoever opens the page; the build refuses to run if it finds a secret key.

## 5. Deploy on Vercel

1. Put this folder in a Git repository (GitHub, GitLab or Bitbucket) and import it in Vercel, or run `npx vercel` in the folder.
2. Vercel reads `vercel.json`: install `npm ci`, build `npm test && npm run build`, output `dist`. No server routes are needed (the app uses hash routes).
   The app needs **Node 22** (pdf.js and the Supabase client require 22.13 or newer). `package.json` and `.nvmrc` ask for it; if the build still fails on an old Node, set **Settings → General → Node.js Version** to 22.x.
3. In **Project → Settings → Environment Variables** add:
   - `VITE_SUPABASE_URL` = your Project URL
   - `VITE_SUPABASE_ANON_KEY` = the publishable (or anon) key
4. Deploy, then open the site and sign in.

The first time you sign in, the data in that browser is uploaded to your account (a new browser starts with the supplied syllabi). If both the browser and the account already hold work, the app asks which to keep; nothing is lost without asking, and a copy of the browser's data stays on that device.

## Managing access

- **Remove someone:** `delete from public.allowed_emails where email = 'friend@example.com';`. They lose access at once, even if signed in. To delete their account and all their data too, delete the user under Authentication → Users.
- **Add someone later:** add their e-mail to the allow-list first, then create the user.

## How your data is protected

- Every record carries its owner's user id. The policies let a signed-in user read and change only their own records, and only while their e-mail is on the allow-list. Anonymous requests get no access to any table, and nobody but you (in the dashboard) can read the allow-list.
- The app holds only the public key. All access goes through the user's own session, so the database applies the rules above to every request.
- Signing out removes the data from that browser, so the next person using it sees nothing of yours.
- `vercel.json` adds security headers (no framing, a content security policy limited to your site and Supabase).

## Local development with sync

Copy `.env.example` to `.env.local`, fill in the two values, then `npm run dev`. Without them the app runs on browser storage only.

If you change the data model (`src/sync/tables.ts`), run `npm run schema` to regenerate `supabase/schema.sql` and apply the changes to your project.

## Looking up the lecture videos again (optional)

The site already knows the YouTube video of every free lecture. If a channel removes or replaces videos, look them up again on your computer:

1. In the [Google Cloud console](https://console.cloud.google.com/) make a project, enable **YouTube Data API v3**, and create an **API key** under **Credentials**. Restrict it to that API. It is free within the daily limit, which one run stays far below.
2. Put `YOUTUBE_API_KEY=your-key` in `.env.local`. Do not put `VITE_` in front, and do not add it to Vercel: the site never needs it.
3. Run `npm run videos`. It lists any lecture it could not find or that cannot play on other sites, and saves the rest.
4. Deploy again.

No key? Make a sheet with a row for each video (title, link, length), save it as CSV and run `npm run videos -- links.csv`.
