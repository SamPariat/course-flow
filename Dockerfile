# syntax=docker/dockerfile:1.7
# Backend stages. Frontend stages (web-dev, web-build) are added when web/ exists.

FROM python:3.13-slim AS api-base
COPY --from=ghcr.io/astral-sh/uv:0.13.15 /uv /usr/local/bin/uv
# The same unprivileged user as the runtime image: no login shell, no password, no sudo.
RUN groupadd --system --gid 10001 sg \
    && useradd --system --uid 10001 --gid 10001 --create-home --shell /usr/sbin/nologin sg
ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PROJECT_ENVIRONMENT=/opt/venv \
    PATH="/opt/venv/bin:$PATH"
WORKDIR /srv/backend

# Development image: all dependency groups, source mounted over /srv/backend by compose.dev.yaml.
# Dependencies are installed as root (so the user cannot change them) and the container then runs
# as ``sg``. Compose may swap in the host user's uid and gid so files written to the mounted
# source (fixes, new migrations, caches) belong to you; HOME and the uv cache then point at /tmp.
FROM api-base AS api-dev
COPY backend/pyproject.toml backend/uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv uv sync --frozen --no-install-project
COPY backend/ ./
# World-writable only in this development image: compose may run it under any uid, and uploads
# in development are throwaway.
RUN mkdir -p /var/lib/sg/uploads /home/sg/.cache/uv \
    && chown -R sg:sg /var/lib/sg /home/sg \
    && chmod 0777 /var/lib/sg/uploads
ENV HOME=/home/sg UV_CACHE_DIR=/home/sg/.cache/uv
USER sg
CMD ["uvicorn", "app.bootstrap.main:create_app", "--factory", "--host", "0.0.0.0", "--port", "8000", "--no-access-log", "--reload"]

FROM api-base AS api-deps
COPY backend/pyproject.toml backend/uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv uv sync --frozen --no-dev --no-install-project

# Runtime image: production dependencies and the app only, non-root.
FROM python:3.13-slim AS runtime
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PATH="/opt/venv/bin:$PATH"
RUN groupadd --system --gid 10001 sg \
    && useradd --system --uid 10001 --gid 10001 --create-home --shell /usr/sbin/nologin sg \
    && mkdir -p /var/lib/sg/uploads && chown -R sg:sg /var/lib/sg && chmod 0750 /var/lib/sg/uploads
COPY --from=api-deps /opt/venv /opt/venv
WORKDIR /srv/backend
COPY backend/app ./app
COPY backend/alembic ./alembic
COPY backend/alembic.ini ./
USER sg
EXPOSE 8000
CMD ["uvicorn", "app.bootstrap.main:create_app", "--factory", "--host", "0.0.0.0", "--port", "8000", "--no-access-log"]
