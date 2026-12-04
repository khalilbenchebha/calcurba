# syntax=docker/dockerfile:1

# -- Frontend ---------------------------------------------------------------
FROM node:20-alpine AS web
WORKDIR /app/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web/ ./
RUN npm run build

# -- Backend ----------------------------------------------------------------
FROM python:3.12-slim AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    CALC_DB_PATH=/data/calculatrice.sqlite3

RUN apt-get update \
    && apt-get install -y --no-install-recommends fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY pyproject.toml README.md ./
COPY engine ./engine
COPY ai ./ai
COPY api ./api
COPY reporting ./reporting
RUN pip install --no-cache-dir -e ".[api,export]"

COPY rules ./rules
COPY --from=web /app/web/dist ./web/dist

RUN useradd --system --uid 10001 --create-home appuser \
    && mkdir -p /app/storage /data \
    && chown -R appuser:appuser /app/storage /data

USER appuser
EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=4)"

# One worker: the authentication rate limiter is in-memory and SQLite is the
# single writer. Proxy headers are accepted from the compose network.
CMD ["python", "-m", "uvicorn", "api.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1", "--proxy-headers", "--forwarded-allow-ips", "*"]
