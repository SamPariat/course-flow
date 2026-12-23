<div align="center">
  <img src="apps/web/public/icon-192.png" alt="CourseFlow" width="96" />
  <h1>CourseFlow</h1>
  <p>Plan your university courses day by day, watch each lecture with your notes beside it, and see what is left.</p>
</div>

> [!NOTE]
> CourseFlow is being rebuilt from the app in [`legacy/`](legacy). The foundation is in place; the screens come over one
> milestone at a time. A full tour with screenshots replaces this page at the end.

## Start

You need [Docker](https://docs.docker.com/get-started/get-docker/) and [mise](https://mise.jdx.dev). mise installs every
other tool at the exact version this repo uses.

```bash
mise trust && mise install && mise run setup
```

```bash
mise run dev
```

| Address                                    | What is there                                |
| ------------------------------------------ | -------------------------------------------- |
| <http://localhost:4300>                    | The site                                     |
| <http://localhost:4301/swagger/index.html> | REST documentation, only with `mise run dev` |
| <http://localhost:4312>                    | A stand-in for Google sign-in                |

`mise run up` runs the same thing in Docker, built as it is deployed. `mise tasks` lists the rest.

## How it fits together

```mermaid
flowchart LR
  browser([Browser]) --> site[Next.js site<br/>plain files on a CDN]
  site -- /api --> api[Go API<br/>Gin, hexagonal]
  api --> db[(PostgreSQL)]
  api --> gemini[Gemini]
  api --> google[Google sign-in]
  browser <-- signed links --> files[(File storage)]
```

## Settings of the API

| Name                | Default        | What it is                                                        |
| ------------------- | -------------- | ----------------------------------------------------------------- |
| `DATABASE_URL`      | none, required | PostgreSQL address                                                |
| `DATABASE_POOL`     | `8`            | Most connections at once                                          |
| `PORT`              | `8080`         | Port to listen on                                                 |
| `LOG_LEVEL`         | `info`         | `debug`, `info`, `warn` or `error`                                |
| `TRUSTED_PROXIES`   | none           | Networks whose `X-Forwarded-For` is believed, separated by commas |
| `SHUTDOWN_TIMEOUT`  | `20s`          | How long running requests get to finish                           |
| `RENDER_GIT_COMMIT` | `dev`          | The build's commit. Render sets it                                |

The site is built with `NEXT_PUBLIC_SITE_ORIGIN`, the address people see.

## Working on it

`mise run check` has to pass before a merge. Read [`AGENTS.md`](AGENTS.md) first, whether you are a person or an agent.
