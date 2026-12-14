# syntax=docker/dockerfile:1
# Web stages. `web-dev` is the tool image used by compose.web.yaml (source is
# mounted, dependencies live in a named volume); `web-build` produces the
# static bundle that the final application image copies.

# Node 26 is the current LTS line (checked 2026-12-15). It no longer ships
# corepack, so pnpm is installed through npm at an exact version.
FROM node:26-slim AS web-dev
RUN npm install --global pnpm@12.29.0
WORKDIR /app
EXPOSE 5180
CMD ["pnpm", "run", "dev"]

FROM web-dev AS web-build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm run build
