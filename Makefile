# Every target wraps docker compose; nothing runs on the host.
# Development containers run as you (not root), so files they write to the mounted source are yours.
export SG_UID ?= $(shell id -u)
export SG_GID ?= $(shell id -g)
COMPOSE := docker compose
DEV := docker compose -f compose.yaml -f compose.dev.yaml
TOOLS := $(DEV) run --rm api-tools
# Frontend targets live in make/web.mk. They run in a sub-make so its COMPOSE_PROJECT_NAME (sg_web)
# never leaks into the backend targets above.
WEB_TARGETS := web-image web-install web-dev web-check web-fix web-test web-lock web-shots web-down \
	web-types web-types-check web-e2e web-e2e-prod

.PHONY: up down dev check fix test migrate create-admin logs lock check-users $(WEB_TARGETS)

up: ## Build and start the app as friends use it, wait until healthy
	$(COMPOSE) up -d --build --wait

down: ## Stop the stack (volumes are kept)
	$(DEV) down --remove-orphans

dev: ## Start with source mounted and hot reload
	$(DEV) up -d --build --wait

check: ## Format check, lint, types, import contracts (zero warnings)
	$(TOOLS) sh -c "ruff format --check . && ruff check . && basedpyright && lint-imports"

fix: ## Format and fix imports and safe lint findings
	$(TOOLS) sh -c "ruff check --fix . && ruff format ."

test: ## Unit, integration (real MySQL) and API tests
	$(TOOLS) pytest

migrate: ## Apply database migrations
	$(TOOLS) alembic upgrade head

create-admin: ## Create the first admin from ADMIN_EMAIL; prompts for the password
	$(COMPOSE) exec app python -m app.bootstrap.create_admin

logs: ## Follow the app logs
	$(COMPOSE) logs -f --tail=100 app

lock: ## Re-resolve backend/uv.lock (runs as you, with the pinned uv from the dev image)
	$(DEV) run --rm --no-deps api-tools uv lock

check-users: ## Fail if a running service or the tools container runs as root
	@for service in $$($(DEV) ps --services --status running); do \
		uid=$$($(DEV) exec -T $$service id -u); echo "$$service runs as uid $$uid"; \
		[ "$$uid" != 0 ] || exit 1; \
	done
	@uid=$$($(TOOLS) id -u); echo "api-tools runs as uid $$uid"; [ "$$uid" != 0 ] || exit 1

$(WEB_TARGETS): ## Frontend targets, see make/web.mk
	$(MAKE) -f make/web.mk $@
