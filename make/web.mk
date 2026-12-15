# Frontend targets. Include from the root Makefile or run directly:
#   make -f make/web.mk web-check
# Each target only wraps `docker compose -f compose.web.yaml`.
COMPOSE_PROJECT_NAME ?= sg_web
export COMPOSE_PROJECT_NAME
WEB_COMPOSE := docker compose -f compose.web.yaml
WEB_TOOLS := $(WEB_COMPOSE) run --rm web-tools

.PHONY: web-image web-install web-dev web-check web-fix web-test web-lock web-shots web-down web-types web-types-check web-e2e web-e2e-prod

web-image: ## Build (or reuse the cached) web tool image
	$(WEB_COMPOSE) --profile tools build web-tools

web-install: web-image ## Install web dependencies into the named volume
	$(WEB_TOOLS) pnpm install --frozen-lockfile

web-dev: web-install ## Vite dev server on http://127.0.0.1:5180
	$(WEB_COMPOSE) up web

web-check: web-install ## prettier, eslint, stylelint, tsc, i18n key parity, API types up to date
	$(WEB_TOOLS) pnpm run check
	$(MAKE) -f $(firstword $(MAKEFILE_LIST)) web-types-check

web-fix: web-install ## Apply prettier, eslint --fix and stylelint --fix
	$(WEB_TOOLS) pnpm run fix

web-test: web-install ## vitest
	$(WEB_TOOLS) pnpm run test

web-lock: web-image ## Refresh pnpm-lock.yaml from package.json
	$(WEB_TOOLS) pnpm install --lockfile-only

web-shots: web-install ## Screenshots into web/screenshots/ (resets the backend dev database)
	mkdir -p web/screenshots
	$(call WITH_FRESH_BACKEND,web-shots)

# ---- Browser containers against a fresh backend -------------------------------
# Runs against the backend's own dev stack (project name and port from the root .env, normally
# sg_webapi on 8020, with PUBLIC_URL=http://localhost:5180). The database is thrown away first, so
# every run starts empty: a fresh admin with a random password (never printed or stored) is
# created, then the given browser container runs with that login. Needs the backend's .env.
BACKEND_COMPOSE := env -u COMPOSE_PROJECT_NAME docker compose -f compose.yaml -f compose.dev.yaml

define WITH_FRESH_BACKEND
	$(BACKEND_COMPOSE) down --volumes --remove-orphans
	$(BACKEND_COMPOSE) up -d --build --wait
	@set -e; \
	password=$$(head -c 18 /dev/urandom | base64 | tr -d '/+=' ); \
	email=$$(grep '^ADMIN_EMAIL=' .env | cut -d= -f2); \
	printf 'E2E Admin\n%s\n%s\n' "$$password" "$$password" \
		| $(BACKEND_COMPOSE) exec -T app python -m app.bootstrap.create_admin >/dev/null; \
	E2E_ADMIN_EMAIL="$$email" E2E_ADMIN_PASSWORD="$$password" \
		$(WEB_COMPOSE) run --rm $(1)
endef

web-e2e: web-install ## Playwright + axe against a fresh backend database (resets the dev database)
	$(call WITH_FRESH_BACKEND,web-e2e)

# ---- Browser tests against the production app ---------------------------------
# Builds and starts the production stack (`make up`'s compose file; project name and port come from
# the root .env) on an empty database, with PUBLIC_URL set to the address the browser uses, creates
# a random-password admin, and runs the same Playwright suite against it. Any Content-Security-Policy
# violation fails a test. The stack is left running; stop it with `make down`.
PROD_COMPOSE := env -u COMPOSE_PROJECT_NAME docker compose -f compose.yaml
PROD_NETWORK := $$(grep '^COMPOSE_PROJECT_NAME=' .env | cut -d= -f2)_default

web-e2e-prod: web-install ## Playwright + axe against the production app from `make up` (resets that database)
	@set -e; \
	port=$$(grep '^APP_PORT=' .env | cut -d= -f2); \
	$(PROD_COMPOSE) down --volumes --remove-orphans; \
	PUBLIC_URL="http://localhost:$$port" $(PROD_COMPOSE) up -d --build --wait; \
	password=$$(head -c 18 /dev/urandom | base64 | tr -d '/+=' ); \
	email=$$(grep '^ADMIN_EMAIL=' .env | cut -d= -f2); \
	printf 'E2E Admin\n%s\n%s\n' "$$password" "$$password" \
		| $(PROD_COMPOSE) exec -T app python -m app.bootstrap.create_admin >/dev/null; \
	APP_NETWORK="$(PROD_NETWORK)" E2E_PORT="$$port" E2E_ADMIN_EMAIL="$$email" E2E_ADMIN_PASSWORD="$$password" \
		$(WEB_COMPOSE) run --rm web-e2e-prod

web-down: ## Stop and remove this project's web containers and volumes
	$(WEB_COMPOSE) --profile tools down --volumes --remove-orphans

# ---- API types ---------------------------------------------------------------
# The OpenAPI document comes from `python -m app.bootstrap.export_openapi`, run in its own
# container (compose.openapi.yaml): no .env, no database, no network. Nothing is installed on the host.
API_TYPES := src/adapters/outbound/http/api-types.d.ts
OPENAPI_COMPOSE := docker compose -f compose.openapi.yaml
OPENAPI_DUMP := $(OPENAPI_COMPOSE) run --rm -T openapi

web-types: web-install ## Regenerate the API types from the backend's OpenAPI document
	$(OPENAPI_COMPOSE) build --quiet
	$(OPENAPI_DUMP) > web/.openapi.tmp.json
	$(WEB_TOOLS) pnpm exec openapi-typescript .openapi.tmp.json -o $(API_TYPES)
	rm -f web/.openapi.tmp.json

web-types-check: web-install ## Fail when the committed API types differ from the backend's OpenAPI document
	$(OPENAPI_COMPOSE) build --quiet
	$(OPENAPI_DUMP) > web/.openapi.tmp.json
	$(WEB_TOOLS) pnpm exec openapi-typescript .openapi.tmp.json -o $(API_TYPES).check
	rm -f web/.openapi.tmp.json
	@if diff -q web/$(API_TYPES) web/$(API_TYPES).check >/dev/null; then \
		rm -f web/$(API_TYPES).check; echo "API types are up to date"; \
	else \
		rm -f web/$(API_TYPES).check; echo "API types are stale: run make web-types" >&2; exit 1; \
	fi

