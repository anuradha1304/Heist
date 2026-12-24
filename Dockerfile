FROM node:22-slim AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM python:3.12-slim
RUN pip install --no-cache-dir uv==0.14.0
WORKDIR /app
COPY pyproject.toml uv.lock ./
COPY src/ src/
RUN uv sync --locked --no-dev
COPY --from=web /web/dist web/dist
RUN useradd heist && mkdir data && chown heist data
USER heist
# Set DATABASE_URL to a Postgres address, or mount a disk at /app/data. Otherwise a restart erases the data.
EXPOSE 8000
# One process only: the worker and the submit lock live inside it.
CMD [".venv/bin/uvicorn", "--factory", "heist.api.app:create_app", "--host", "0.0.0.0", "--port", "8000"]
