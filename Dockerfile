# Stage 1: Build frontend
FROM --platform=$BUILDPLATFORM node:22-alpine@sha256:e4bf2a82ad0a4037d28035ae71529873c069b13eb0455466ae0bc13363826e34 AS frontend-builder
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm install --silent --no-progress 2>/dev/null
COPY frontend/ ./
RUN npm run build --silent 2>/dev/null

# Stage 2: The embedding model for "Maybe you meant" (ADR 0003), fetched on the build platform:
# the files are the same for amd64 and arm64. The fetch checks each file's pinned sha256.
FROM --platform=$BUILDPLATFORM python:3.14-slim@sha256:5b3879b6f3cb77e712644d50262d05a7c146b7312d784a18eff7ff5462e77033 AS embedding-model
COPY src/homebox_companion/search/embedding_model.py /tmp/embedding_model.py
RUN python /tmp/embedding_model.py /model

# Stage 3: Python runtime
FROM python:3.14-slim@sha256:5b3879b6f3cb77e712644d50262d05a7c146b7312d784a18eff7ff5462e77033
WORKDIR /app

# Install curl for health checks and uv for dependency management
RUN apt-get update -qq && apt-get install -y -qq --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*

# Install uv
COPY --from=ghcr.io/astral-sh/uv:latest /uv /uvx /usr/local/bin/

# Copy Python project files for dependency installation
COPY pyproject.toml uv.lock ./

# Install external dependencies first (a cached layer; --no-cache keeps uv's download cache out of the image)
RUN uv sync --no-dev --no-install-project --no-cache --quiet

# Copy source code
COPY src/ ./src/
COPY server/ ./server/

# Final sync to install the project itself
RUN uv sync --no-dev --no-cache --quiet

# Copy built frontend to server static directory
COPY --from=frontend-builder /app/frontend/build ./server/static/

# Create non-root user for security
RUN useradd --create-home --shell /bin/bash appuser \
    && chown -R appuser:appuser /app

# The embedding model, read-only and baked in, so search works from the first start and offline
# (copied after the chown so its ~135 MB aren't stored twice)
COPY --from=embedding-model /model ./models/embedding/
ENV HBC_SEARCH_MODEL_DIR=/app/models/embedding

USER appuser

# Expose the default port
EXPOSE 8000

# Set default environment variables
# UV_NO_SYNC: `uv run` uses the environment built above as is, instead of syncing (and
# downloading the dev tools) at start, so the container starts offline
ENV UV_NO_SYNC=1
ENV HBC_SERVER_HOST=0.0.0.0
ENV HBC_SERVER_PORT=8000

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD curl -f http://localhost:8000/api/version || exit 1

# Run the server
CMD ["uv", "run", "python", "-m", "server.app"]
