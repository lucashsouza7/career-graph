FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UV_SYSTEM_PYTHON=1

WORKDIR /app

# Install uv (multi-arch: linux/amd64 and linux/arm64)
COPY --from=ghcr.io/astral-sh/uv:0.6.14 /uv /usr/local/bin/uv

COPY pyproject.toml ./
RUN uv pip install --no-cache .

COPY alembic.ini ./
COPY alembic ./alembic
COPY app ./app

RUN groupadd --system appgroup && useradd --system --gid appgroup appuser \
    && mkdir -p /data/secrets \
    && chown -R appuser:appgroup /app /data/secrets \
    && chmod 700 /data/secrets

USER appuser

EXPOSE 8000

CMD ["sh", "-c", "alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port 8000 --no-access-log"]
