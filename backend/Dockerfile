# Build from the repository root:  docker build -f backend/Dockerfile -t cost-of-waiting-api .
FROM python:3.13-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PORT=8000 WARM_CACHE=1
WORKDIR /srv
COPY backend/requirements.txt backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt
COPY backend/app backend/app
COPY data data
RUN useradd --create-home --uid 10001 app
USER app
WORKDIR /srv/backend
EXPOSE 8000
# Single worker: results are cached in memory, and the cache warms in the background at startup.
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT} --proxy-headers --forwarded-allow-ips='*'"]
