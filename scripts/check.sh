#!/usr/bin/env bash
# The full check suite, the one CI runs. Usage: scripts/check.sh [python|frontend] (default: both).
# Installs missing or stale deps first (fresh worktrees have none). Live and perf tests stay out
# of the default pytest run (addopts); CI also runs the perf bounds, which a loaded machine breaks.
set -euo pipefail
cd "$(dirname "$0")/.."
part="${1:-all}"

if [[ $part == all || $part == python ]]; then
	uv sync --frozen -q
	uv run --frozen ruff check . -q
	uv run --frozen ruff format --check . -q
	uv run --frozen ty check
	uv run --frozen vulture --min-confidence 70 --sort-by-size
	uv run --frozen pytest -q -p no:cacheprovider
	if [[ -n ${CI-} ]]; then uv run --frozen pytest -q -p no:cacheprovider -m perf; fi
fi

if [[ $part == all || $part == frontend ]]; then
	cd frontend
	# npm writes node_modules/.package-lock.json on install: missing or older than the lockfile means stale.
	if [[ ! node_modules/.package-lock.json -nt package-lock.json ]]; then npm ci --silent; fi
	npm run -s check
	npm run -s lint
	npm run -s format:check
	npm test --silent
	npm run -s build
fi
