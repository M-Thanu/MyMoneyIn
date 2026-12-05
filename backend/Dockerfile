FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 APP_ENV=production PORT=8000
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/*
WORKDIR /srv/mymoneyin
COPY backend/requirements.txt backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt
COPY backend/app backend/app
COPY artifacts artifacts
COPY data/processed data/processed
COPY data/documentation/source_manifest.csv data/documentation/source_manifest.csv
COPY data/research/training_table.csv data/research/training_table.csv
RUN useradd --system --no-create-home mymoneyin && \
    test -s artifacts/models.joblib
USER mymoneyin
WORKDIR /srv/mymoneyin/backend
EXPOSE 8000
HEALTHCHECK CMD python -c "import os, urllib.request; urllib.request.urlopen('http://127.0.0.1:' + os.environ['PORT'] + '/health', timeout=5).close()"
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port \"$PORT\""]
