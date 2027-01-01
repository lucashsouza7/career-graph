FROM python:3.15-slim

LABEL org.opencontainers.image.licenses="MIT"

ARG APP_VERSION=1.0.1
ARG APP_GIT_SHA=""

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UV_SYSTEM_PYTHON=1 \
    APP_VERSION=${APP_VERSION} \
    APP_GIT_SHA=${APP_GIT_SHA} \
    HF_HOME=/data/models/hf \
    HF_HUB_CACHE=/data/models/hf/hub \
    HF_XET_CACHE=/data/models/hf/xet \
    XDG_CACHE_HOME=/data/models/.cache \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright

WORKDIR /app

# Install uv (multi-arch: linux/amd64 and linux/arm64)
COPY --from=ghcr.io/astral-sh/uv:0.6.14 /uv /usr/local/bin/uv

COPY pyproject.toml ./
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        libatomic1 \
        libpango-1.0-0 \
        libpangoft2-1.0-0 \
        libpangocairo-1.0-0 \
        libgdk-pixbuf-2.0-0 \
        libffi-dev \
        shared-mime-info \
        fonts-dejavu-core \
    && python -m pip install --no-cache-dir --upgrade pip setuptools \
    && uv pip install --no-cache . \
    && playwright install --with-deps chromium \
    && chmod -R a+rX /ms-playwright \
    && printf '%s\n' "${APP_VERSION}" > /app/VERSION \
    && rm -rf /var/lib/apt/lists/*

COPY alembic.ini ./
COPY alembic ./alembic
COPY app ./app

RUN groupadd --system appgroup && useradd --system --create-home --gid appgroup appuser \
    && mkdir -p /data/secrets /data/models/hf /data/models/.cache /home/appuser/.cache \
    && chown -R appuser:appgroup /app /data/secrets /data/models /home/appuser \
    && chmod 700 /data/secrets /data/models

USER appuser

EXPOSE 8000

CMD ["sh", "-c", "alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port 8000 --no-access-log"]
