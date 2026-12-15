# Semester Garden

A study planner for university students: subjects, lectures, books and past papers become a personal, dated plan, and progress shows as a garden. Admins enter the shared catalog; each student's data is private. The interface is in English and Hindi.

- `backend/`: FastAPI (Python 3.13) with MySQL 8.4
- `web/`: React + TypeScript (Vite, TanStack, Radix, Tailwind)

Project rules for contributors and agents are in [`AGENTS.md`](AGENTS.md). The approved plan is in [`docs/plan.md`](docs/plan.md).

## What you need

Only **Docker Desktop** (or Docker Engine with Compose v2), **Git** and **make**. Python, Node, pnpm and MySQL run inside containers; don't install them on your machine.

## Backend

### 1. Configure

```sh
cp .env.example .env
```

Fill in `.env`:

| Setting | What to put |
|---|---|
| `MYSQL_ROOT_PASSWORD`, `MYSQL_PASSWORD` | any strong passwords (used only by the local database) |
| `JWT_SECRET` | at least 32 random characters: `openssl rand -base64 48`. The app refuses to start with a short or placeholder value. |
| `ADMIN_EMAIL` | the email for the first admin account |
| `PUBLIC_URL` | `http://localhost:8000`, or `http://localhost:5180` while you use the frontend dev server (see below) |

The rest can keep its defaults. `.env` is git-ignored: never commit it.

### 2. Run

```sh
make up        # build and start the database and the app, wait until healthy
```

`make up` serves the whole app, the website and the API, at `http://localhost:8000` (only on this machine; the port is `APP_PORT`). The image builds the frontend and the app serves it from `WEB_DIST_DIR` (set in the production image, read-only for the app's user). Check it with `curl http://localhost:8000/healthz`; the API is under `/api/v1`, and its OpenAPI document is at `/api/v1/openapi.json`. Database migrations run automatically on start.

The pages carry a strict Content-Security-Policy (everything from the app's own address, no inline scripts; the one exception is inline `<style>` elements, which the dialogs' library adds). `make dev` and `make web-dev` are for development: `make dev` runs the API with hot reload and no website (and adds the interactive API docs at `/api/v1/docs`), and `make web-dev` is the Vite dev server (below).

For development with hot reload (source mounted into the container):

```sh
make dev
```

### 3. Create the first admin

```sh
make create-admin
```

It uses `ADMIN_EMAIL` from `.env` and asks for the password twice (nothing is echoed). It refuses if an admin already exists. Other people join with an invite code or by sending an access request; the admin manages both.

### Other commands

| Command | What it does |
|---|---|
| `make check` | format check, lint (ruff), types (basedpyright), architecture rules (import-linter) |
| `make test` | unit, integration (real MySQL) and API tests |
| `make fix` | format and apply safe lint fixes |
| `make migrate` | apply database migrations by hand |
| `make logs` | follow the API's JSON logs |
| `make lock` | re-resolve `backend/uv.lock` with the pinned uv |
| `make check-users` | fail if any running service, or the tools container, runs as root |
| `make down` | stop everything (the database volume is kept) |

### No container runs as root

- The API (`make up`) runs as the unprivileged user `sg` (uid 10001, no login shell) with no Linux capabilities, `no-new-privileges`, a read-only filesystem, and writable space only in `/tmp` and the uploads volume.
- The database runs as the `mysql` user (uid 999) with no capabilities.
- The development containers (`make dev`, `make check`, `make test`, `make fix`, `make lock`) run as **your** user, so files they write into `backend/` are yours. `make` reads your uid and gid with `id`, which works on macOS and Linux. If you call `docker compose` yourself on Linux, set `SG_UID=$(id -u) SG_GID=$(id -g)` first; without them the containers use 10001 and cannot write to your checkout.

## Frontend

The frontend runs in its own containers, through `make` targets that start with `web-` (defined in `make/web.mk`):

```sh
make web-dev      # Vite dev server on http://localhost:5180
```

Open `http://localhost:5180`. The first run builds the image and installs dependencies, which takes a few minutes.

Requests to `/api` are forwarded to the backend at `http://localhost:${APP_PORT}` (8000 by default), so start the backend first. Sign-in, sign-up, settings and the admin screens use the real API; the dashboard still shows labelled sample data until its API exists.

**Using both together:** the backend only accepts changes from its own origin. When you use the dev server, set `PUBLIC_URL=http://localhost:5180` in `.env`, run `make up` (or `make dev`) again, and open the app at `http://localhost:5180` (not `127.0.0.1`).

### Other commands

| Command | What it does |
|---|---|
| `make web-check` | Prettier, ESLint, Stylelint, TypeScript, the English/Hindi key check and `web-types-check` |
| `make web-test` | Vitest unit and component tests |
| `make web-e2e` | Playwright and axe browser tests against the real backend. **Resets the backend dev database** and creates a throwaway admin |
| `make web-e2e-prod` | the same browser tests against the production app (`make up`'s image, with its Content-Security-Policy: any violation fails a test). **Resets the `make up` database** of this project and creates a throwaway admin; leaves the app running |
| `make web-shots` | screenshots into `web/screenshots/`, which git ignores (also resets the backend dev database) |
| `make web-types` | regenerate the API types from the backend's OpenAPI document (`python -m app.bootstrap.export_openapi` in a container with no network, no database and no `.env`) |
| `make web-types-check` | fail if the committed API types are out of date |
| `make web-fix` | format and apply lint fixes |
| `make web-install` | install dependencies into the container volume |
| `make web-lock` | refresh `web/pnpm-lock.yaml` |
| `make web-down` | stop and remove the frontend containers and volumes |

The frontend containers run as unprivileged users too (`node`, and `pwuser` for the browser tests).

## Ports and running several copies

Everything binds to `127.0.0.1`, so nothing is reachable from other machines. To run a second copy side by side (for example in a git worktree), give it its own `COMPOSE_PROJECT_NAME` and `APP_PORT` in its `.env` so containers, volumes and ports don't collide.

## Troubleshooting

- **`set MYSQL_ROOT_PASSWORD in .env`** (or a similar message): `.env` is missing or a required value is empty.
- **The app exits with a `JWT_SECRET` error**: use a random value of at least 32 characters.
- **`origin_not_allowed` (403) on sign-in from the dev server**: `PUBLIC_URL` doesn't match the address in your browser; see "Using both together".
- **Port already in use**: change `APP_PORT` in `.env`, or stop whatever is using 8000 or 5180.
