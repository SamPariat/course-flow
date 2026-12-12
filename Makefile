# Every target wraps docker compose; nothing runs on the host.
COMPOSE := docker compose
DEV := docker compose -f compose.yaml -f compose.dev.yaml
TOOLS := $(DEV) run --rm api-tools

.PHONY: up down dev check fix test migrate create-admin logs lock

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

lock: ## Re-resolve backend/uv.lock
	docker run --rm -v "$(CURDIR)/backend":/w -w /w python:3.13-slim sh -c "pip install -q --root-user-action=ignore uv==0.13.15 && uv lock"
