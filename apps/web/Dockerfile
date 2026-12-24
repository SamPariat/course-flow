# syntax=docker/dockerfile:1.20
FROM node:26.15.1-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS build
WORKDIR /repo
ENV CI=true NEXT_TELEMETRY_DISABLED=1
RUN npm install --global pnpm@12.30.1
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/web/package.json apps/web/
COPY tools/static-csp/package.json tools/static-csp/
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
	pnpm install --frozen-lockfile --filter @courseflow/web --filter @courseflow/static-csp
COPY tools/static-csp tools/static-csp
COPY apps/web apps/web
# The public course pages are built from it.
COPY data/catalog data/catalog
ARG NEXT_PUBLIC_SITE_ORIGIN=http://localhost:4300
ARG VERCEL_GIT_COMMIT_SHA=dev
# Set to 1 only by compose.languages.yaml.
ARG MADE_UP_LANGUAGE=""
ENV MADE_UP_LANGUAGE=$MADE_UP_LANGUAGE \
	NEXT_PUBLIC_SITE_ORIGIN=$NEXT_PUBLIC_SITE_ORIGIN VERCEL_GIT_COMMIT_SHA=$VERCEL_GIT_COMMIT_SHA
RUN pnpm --filter @courseflow/web run build

FROM caddy:2.11.9-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0
COPY apps/web/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /repo/apps/web/out /srv
USER 65532:65532
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --start-interval=1s --start-period=20s \
	CMD ["wget", "--quiet", "--spider", "http://127.0.0.1:8080/"]
