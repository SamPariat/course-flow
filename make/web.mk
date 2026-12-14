# Frontend targets. Include from the root Makefile or run directly:
#   make -f make/web.mk web-check
# Each target only wraps `docker compose -f compose.web.yaml`.
COMPOSE_PROJECT_NAME ?= sg_web
export COMPOSE_PROJECT_NAME
WEB_COMPOSE := docker compose -f compose.web.yaml
WEB_TOOLS := $(WEB_COMPOSE) run --rm web-tools

.PHONY: web-image web-install web-dev web-check web-fix web-test web-lock web-shots web-down

web-image: ## Build (or reuse the cached) web tool image
	$(WEB_COMPOSE) --profile tools build web-tools

web-install: web-image ## Install web dependencies into the named volume
	$(WEB_TOOLS) pnpm install --frozen-lockfile

web-dev: web-install ## Vite dev server on http://127.0.0.1:5180
	$(WEB_COMPOSE) up web

web-check: web-install ## prettier, eslint, stylelint, tsc, i18n key parity
	$(WEB_TOOLS) pnpm run check

web-fix: web-install ## Apply prettier, eslint --fix and stylelint --fix
	$(WEB_TOOLS) pnpm run fix

web-test: web-install ## vitest
	$(WEB_TOOLS) pnpm run test

web-lock: web-image ## Refresh pnpm-lock.yaml from package.json
	$(WEB_TOOLS) pnpm install --lockfile-only

web-shots: web-install ## Screenshots of the dashboard and shell into web/screenshots/
	mkdir -p web/screenshots
	$(WEB_COMPOSE) run --rm web-shots

web-down: ## Stop and remove this project's web containers and volumes
	$(WEB_COMPOSE) --profile tools down --volumes --remove-orphans
