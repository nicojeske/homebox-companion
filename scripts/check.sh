#!/usr/bin/env bash
# The full check suite, the one CI runs. Usage: scripts/check.sh [python|frontend] (default: both).
# Expects installed deps (uv sync --frozen; cd frontend && npm ci). Live tests stay out (pytest addopts).
set -euo pipefail
cd "$(dirname "$0")/.."
part="${1:-all}"

if [[ $part == all || $part == python ]]; then
	uv run --frozen ruff check . -q
	uv run --frozen ruff format --check . -q
	uv run --frozen ty check
	uv run --frozen vulture --min-confidence 70 --sort-by-size
	uv run --frozen pytest -q -p no:cacheprovider
fi

if [[ $part == all || $part == frontend ]]; then
	cd frontend
	npm run -s check
	npm run -s lint
	npm run -s format:check
	npm test --silent
	npm run -s build
fi
