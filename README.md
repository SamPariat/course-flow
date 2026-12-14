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
make up        # build and start the database and the API, wait until healthy
```

The API listens on `http://localhost:8000` (only on this machine). Check it with `curl http://localhost:8000/healthz`; the API itself is under `/api/v1`. Database migrations run automatically on start.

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

The frontend runs in its own container. Its commands live in `make/web.mk`:

```sh
make -f make/web.mk web-dev      # Vite dev server on http://localhost:5180
```

Open `http://localhost:5180`. The first run builds the image and installs dependencies, which takes a few minutes.

Requests to `/api` are forwarded to the backend at `http://localhost:${APP_PORT}` (8000 by default), so start the backend first if you want real data. While the frontend is still being connected to the API, some screens show labelled sample data instead.

**Using both together:** the backend only accepts changes from its own origin. When you use the dev server, set `PUBLIC_URL=http://localhost:5180` in `.env`, run `make up` (or `make dev`) again, and open the app at `http://localhost:5180` (not `127.0.0.1`).

### Other commands

| Command | What it does |
|---|---|
| `make -f make/web.mk web-check` | Prettier, ESLint, Stylelint, TypeScript and the English/Hindi key check |
| `make -f make/web.mk web-test` | Vitest |
| `make -f make/web.mk web-fix` | format and apply lint fixes |
| `make -f make/web.mk web-install` | install dependencies into the container volume |
| `make -f make/web.mk web-down` | stop and remove the frontend containers and volumes |

## Ports and running several copies

Everything binds to `127.0.0.1`, so nothing is reachable from other machines. To run a second copy side by side (for example in a git worktree), give it its own `COMPOSE_PROJECT_NAME` and `APP_PORT` in its `.env` so containers, volumes and ports don't collide.

## Troubleshooting

- **`set MYSQL_ROOT_PASSWORD in .env`** (or a similar message): `.env` is missing or a required value is empty.
- **The app exits with a `JWT_SECRET` error**: use a random value of at least 32 characters.
- **`origin_not_allowed` (403) on sign-in from the dev server**: `PUBLIC_URL` doesn't match the address in your browser; see "Using both together".
- **Port already in use**: change `APP_PORT` in `.env`, or stop whatever is using 8000 or 5180.
