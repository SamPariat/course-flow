# syntax=docker/dockerfile:1
# Web stages. `web-dev` is the tool image used by compose.web.yaml (source is
# mounted, dependencies live in a named volume); `web-build` produces the
# static bundle that the final application image copies. Nothing runs as root.

# Node 26 is the current LTS line (checked 2026-12-15). It no longer ships
# corepack, so pnpm is installed through npm at an exact version, as root,
# before dropping to the image's own unprivileged `node` user (uid 1000).
FROM node:26-slim AS web-dev
RUN npm install --global pnpm@12.29.0
# /app/node_modules is created here, owned by `node`, so that the named volume
# mounted on it is initialised with that owner instead of root.
RUN mkdir -p /app/node_modules && chown -R node:node /app
WORKDIR /app
USER node
EXPOSE 5180
CMD ["pnpm", "run", "dev"]

FROM web-dev AS web-build
COPY --chown=node:node package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
RUN pnpm install --frozen-lockfile
COPY --chown=node:node . .
RUN pnpm run build
