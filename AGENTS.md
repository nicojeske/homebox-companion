# Agent Guidelines

Instructions for AI/LLM agents working on this codebase.

> **For user documentation**: See [README.md](README.md)

---

## Overview

**Homebox Companion** is an AI-powered companion app for [Homebox](https://github.com/sysadminsmedia/homebox) inventory management. Users take photos of items, and AI vision models automatically identify and catalog them.

---

## Development Commands

```bash
# Python (use uv, not pip)
uv sync                  # Install dependencies
uv add <package>         # Add dependency
uv run <command>         # Run in virtual env

# Linting & Type Checking
uv run ruff check .
uv run ruff format .     # CI fails on unformatted Python
uv run ty check
uv run vulture --min-confidence 70 --sort-by-size

# Testing
uv run pytest                 # Unit tests
uv run pytest -m integration  # Integration tests
uv run pytest -m live         # Live tests (requires Docker)

# Frontend (in frontend/ directory)
npm install
npm run dev
npm run check            # TypeScript/Svelte validation
npm run lint             # ESLint (Svelte + Tailwind)
npm run lint:fix         # ESLint with auto-fix
npm run format:check     # Prettier format check
npm run format           # Prettier auto-format
npm test                 # Vitest: unit tests are *.test.ts (node); component tests are *.component.test.ts beside the component (jsdom, @testing-library/svelte)
```

---

## Build & Run Full App

Build the frontend and run the server locally:

```powershell
# 1. Build frontend (from frontend/ directory)
cd frontend
npm install
npm run build

# 2. Copy build to server static files
Remove-Item -Recurse -Force ../server/static/*
Copy-Item -Recurse -Force build/* ../server/static/

# 3. Run the server (from project root)
cd ..
uv run python -m server.app
```

The app will be available at `http://localhost:8000`.

---

## Environment Variables

```bash
HBC_LLM_API_KEY=sk-your-key             # Required
HBC_LLM_MODEL=gpt-5-mini                # Optional (default)
HBC_LLM_API_BASE=https://...            # Optional, for proxies
HBC_HOMEBOX_URL=https://demo.homebox.software
```

Demo credentials: `demo@example.com` / `demo`

---

## LLM Policy

- Uses **LiteLLM** for multi-provider support
- **Officially supported**: `gpt-5-mini`, `gpt-5-nano` only
- Other models: `HBC_LLM_ALLOW_UNSAFE_MODELS=true` (unsupported)
- Don't suggest alternative models in error messages

---

## Architecture Principles

- **Frontend**: SvelteKit + Svelte 5 runes, thin page views delegating to workflow services
- **Backend**: FastAPI with dependency injection, routes in `server/api/`
- **Package**: `src/homebox_companion/` for reusable Python library code
- **AI Prompts**: Modular builders in `ai/prompts.py`, user customizations **replace** defaults

### Key Patterns

- **Workflow services** (`lib/workflows/`): Single source of truth for scan flow state
- **VisionContext**: Shared dependency for all vision endpoints
- **Field Preferences**: Three-layer override (hardcoded → env vars → config file)
- **Item creation**: Two-step POST (create) → PUT (extended fields) due to Homebox API

### Frontend Design System

Design tokens live in `frontend/src/lib/theme/tokens.js` and reach Tailwind through `tailwind-plugin.js`; the look is described in `DESIGN.md`. Colours are roles that flip per theme (Night default, Day via `<html data-theme>`). **Always use tokens instead of raw values.**

| Category | ✅ Use This | ❌ Avoid |
|----------|-------------|----------|
| **Surfaces** | `bg-oak` (ground), `bg-oak-raised`, `bg-card-stock`, `bg-tab-ledge`; borders `border-card-edge`, `border-ruled-line` | `bg-neutral-*`, `bg-white`, raw hex |
| **Overlays** | `bg-oak/60`, `bg-oak/75` (scrims) | `bg-black/60` |
| **Text** | `text-ink`, `text-ink-faded`, `text-ink-pencil` (hints, 12px+ only on card-stock/oak) | `text-white`, `text-neutral-*`, `text-white/80` |
| **Action colour** | Brass: `bg-brass-fill` + `text-on-brass` for buttons, `text-brass-ink` / `ring-brass-ink` for text and focus; `bg-brass-wash` for selected rows | `primary-*`, `indigo-*`, brass on anything that is not an action or task mode |
| **Semantic colours** | `due-blue` (lent/due), `late-red` (overdue, any failed action, delete), `withdrawn-grey`, `ok-green` (success, fill only: never text), `red-rule` (rule only) | `warning-*`, `success-*`, `error-*`, `amber-*`, `red-*`, `green-*` |
| **Typography** | Families `font-interface`, `font-record` (typed values); sizes `text-count`, `text-headline`, `text-card-name`, `text-typed-entry`, `text-call-number`, `text-stamp`, `text-guide-word`, `text-body`, `text-section-tab`, `text-label`, `text-caption` (12px floor) | `text-sm`, `text-xs`, `text-body-sm`, Inter/system fonts |
| **Shape and space** | `rounded-tag/card/control/section-tab/round`; `p-xs/sm/md/gutter/lg/section`; `shadow-card-lift` etc. | `rounded-xl`, arbitrary `px-[13px]` |
| **Touch targets** | `min-h-touch`, `min-w-touch` (44px; primary buttons 52px) | `min-h-[44px]`, `min-w-[44px]` |
| **Icons** | lucide, default stroke; no sparkles/wand | `Sparkles`, `Wand`, emoji glyphs |

**Canvas operations**: Use `CANVAS_COLORS` from `lib/utils/canvas-colors.ts` (the Night values; photo editors force `data-theme="night"`).

**CSS custom values**: In component `<style>` blocks, use `rgb(var(--color-ink))` or `theme('colors.ink')` instead of hard-coded hex values.

---

## Pre-Commit Checklist

`.githooks/pre-commit` checks staged files (ruff, prettier, eslint); enable it once per clone with `git config core.hooksPath .githooks`. CI (`.github/workflows/ci.yml`) runs the full set on push and PR. Before calling work done, run:

1. `uv run ruff check .` and `uv run ruff format --check .`
2. `uv run ty check`
3. `uv run vulture --min-confidence 70 --sort-by-size`
4. `cd frontend`
5. `npm run check`
6. `npm run lint` (fails on a new arbitrary size such as `gap-[6px]`: use a token)
7. `npm run format:check`
8. `npm audit`

---

## Common Pitfalls

- **Frontend**: Don't modify workflow state directly; use service methods
- **Frontend**: Use design system tokens (see table above), not raw Tailwind colors or the removed `primary`/`neutral`/`success`/`warning`/`error`/`accent` scales
- **Backend**: Extended fields (manufacturer, model, serial) require PUT after create
- **Homebox API**: a PUT resets what it leaves out, lists carry no custom fields, and more probed facts: read `docs/homebox-api.md` before writing to or listing items
- **Svelte 5**: an `$effect` that loads or registers something reads its inputs and `untrack`s what it writes, or it loops (`effect_update_depth_exceeded`); jsdom component tests rarely show the loop, so check the running page
- **AI**: Customizations replace defaults—don't concatenate instructions
- **Service worker** (`frontend/src/service-worker.ts`): precaches hashed build assets keyed by
  `version` from `$service-worker`—a new build gets a new cache automatically. Never cache
  `/api/*` or non-GET requests (auth, SSE chat streams, vision uploads must always hit the network)

