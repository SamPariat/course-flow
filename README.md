<div align="center">
  <img src="apps/web/public/icon-192.png" alt="CourseFlow" width="96" />
  <h1>CourseFlow</h1>
  <p>Plan your university courses day by day, watch each lecture with your notes beside it, and see what is left.</p>
</div>

> [!NOTE]
> CourseFlow is being rebuilt from the app in [`legacy/`](legacy). Accounts, invites, the admin area with its courses, the
> Classroom's Library and the public pages work; the other study screens come over one milestone at a time. A full tour with
> screenshots replaces this page at the end.

## Try it

You need [Docker](https://docs.docker.com/get-started/get-docker/) and [mise](https://mise.jdx.dev). mise installs every
other tool at the exact version this repo uses.

```bash
mise trust && mise install && mise run setup
```

```bash
mise run up:test
```

This runs the whole app with a database of its own. It needs no accounts and no keys.

1. Open <http://localhost:4300/sign-in>, choose another way in, and then the owner code.
2. Enter `local-owner-setup-code`, an e-mail address, a name and a password. Nothing is ever sent to the address.
3. In **Admin → People**, make an invite link. Open it in a private window to join as somebody else.
4. In **Admin → Courses**, open a course, add a note or a link under Material and publish it. Whoever has the course finds it
   in **Classroom → Library**.

`mise run down` stops it and keeps the data. `mise tasks` lists the rest.

## Beta and prod

|          | Beta                      | Prod                                     |
| -------- | ------------------------- | ---------------------------------------- |
| Where    | Your computer             | Website on Vercel, API on Render         |
| Database | A Supabase project        | Another Supabase project                 |
| Settings | `.env.beta`               | `.env.prod`, your copy of the dashboards |
| Start    | `mise run dev`            | Merging to `main`                        |
| Check    | `mise run env:check beta` | `mise run env:check prod`                |

Git ignores both files. The browser tests never read them, so they cannot touch a real database. Never put Supabase's
secret key in either: it goes past every permission rule, and CourseFlow does not use it.

### Beta

1. In [Supabase](https://supabase.com/dashboard), make a project. Under **Connect**, copy the **Session pooler** address.
2. Copy `.env.beta.example` to `.env.beta` and fill it in.
3. Check it, and start:

```bash
mise run env:check beta
```

```bash
mise run dev
```

The site is at <http://localhost:4300>, and the documentation of the REST API at
<http://localhost:4301/swagger/index.html>. Saving a file reloads either. `mise run up` runs the same thing in Docker,
built as it is deployed.

### Prod

1. Make a second Supabase project, in Singapore, near the API. Copy `.env.prod.example` to `.env.prod` and fill it in.
2. In [Vercel](https://vercel.com/new), import this repository and leave the root folder as it is. Enter the Vercel part of
   `.env.prod` for **Production**, and switch on **Automatically expose System Environment Variables**. Only `main` is
   published.
3. In [Render](https://dashboard.render.com/blueprints), make a Blueprint from this repository and enter the Render part.
   If Render gives the API another address than `courseflow-api.onrender.com`, change it in `vercel.json`.
4. Put the address that Vercel gave you into `SITE_URL` and `NEXT_PUBLIC_SITE_ORIGIN`, and deploy both again.

Both are free, with two limits. Vercel's free plan is for personal, non-commercial use only. Render's free API sleeps after
15 quiet minutes, and then the first visitor waits up to a minute.

## How it fits together

```mermaid
flowchart LR
  browser([Browser]) --> site[Next.js site<br/>plain files on Vercel]
  site -- /api --> api[Go API on Render<br/>Gin, hexagonal]
  api --> db[(PostgreSQL<br/>at Supabase)]
  api --> gemini[Gemini]
  browser -- links --> files([Files stay where you keep them,<br/>such as Google Drive])
```

## Settings of the API

| Name                | Default        | What it is                                                                                                                 |
| ------------------- | -------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`      | none, required | PostgreSQL address                                                                                                         |
| `DATABASE_POOL`     | `8`            | Most connections at once                                                                                                   |
| `PORT`              | `8080`         | Port to listen on                                                                                                          |
| `LOG_LEVEL`         | `info`         | `debug`, `info`, `warn` or `error`                                                                                         |
| `TRUSTED_PROXIES`   | none           | Networks whose `X-Forwarded-For` is believed, separated by commas                                                          |
| `SHUTDOWN_TIMEOUT`  | `20s`          | How long running requests get to finish                                                                                    |
| `RENDER_GIT_COMMIT` | `dev`          | The build's commit. Render sets it                                                                                         |
| `SITE_URL`          | none, required | The site's address, such as `https://courseflow.example`. `http` only for this computer                                    |
| `SITE_PROXY_SECRET` | none           | Proves that a request came through the website's host. At least 32 characters. Required unless `SITE_URL` is this computer |
| `COOKIE_SECURE`     | `true`         | `false` only for this computer, which has no HTTPS                                                                         |
| `OWNER_SETUP_CODE`  | none           | Makes the first owner and lets them back in. At least 16 characters                                                        |

The site is built with `NEXT_PUBLIC_SITE_ORIGIN`, the address people see.

## Working on it

`mise run check` has to pass before a merge. Read [`AGENTS.md`](AGENTS.md) first, whether you are a person or an agent.
