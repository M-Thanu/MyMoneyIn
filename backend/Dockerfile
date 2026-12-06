# CPU-only FastAPI inference image. Code only: data and artifacts are mounted read-only at runtime.
FROM python:3.12-slim@sha256:5b5fe805d367f8f5a359ded6ab2652b7f9a206453ee6ee789c0045ba6ec15016
LABEL org.opencontainers.image.source="https://github.com/M-Thanu/MyMoneyIn" \
      org.opencontainers.image.title="mymoneyin-api" \
      org.opencontainers.image.description="MyMoneyIn FastAPI inference service (code only; data mounted at runtime)"
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_DISABLE_PIP_VERSION_CHECK=1 APP_ENV=production PORT=8000 PYTHONPATH=/srv/mymoneyin DATA_DIR=/inputs/data ARTIFACT_DIR=/inputs/artifacts OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/*
WORKDIR /srv/mymoneyin
COPY backend/requirements-serving.txt backend/requirements-serving.txt
RUN pip install --no-cache-dir -r backend/requirements-serving.txt
COPY backend/app backend/app
COPY ml_research/*.py ml_research/config.json ml_research/
RUN useradd --system --uid 10001 --no-create-home mymoneyin
USER mymoneyin
WORKDIR /srv/mymoneyin/backend
EXPOSE 8000
HEALTHCHECK --start-period=60s CMD python -c "import os, urllib.request; urllib.request.urlopen('http://127.0.0.1:' + os.environ['PORT'] + '/ready', timeout=5).close()"
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port \"$PORT\" --no-access-log"]
