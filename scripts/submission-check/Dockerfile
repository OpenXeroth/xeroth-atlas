FROM python:3.12-slim
WORKDIR /app
RUN pip install --no-cache-dir flask gunicorn 'google-auth[requests]'
COPY app.py .
CMD ["gunicorn","--bind=:8080","--threads=4","--timeout=110","app:app"]
