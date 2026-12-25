FROM node:22-alpine AS web
WORKDIR /web
COPY web/package*.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM python:3.12-slim
WORKDIR /app
COPY api/requirements.txt api/
RUN pip install --no-cache-dir -r api/requirements.txt
COPY api/app api/app
COPY --from=web /web/dist web/dist
RUN useradd --create-home app
USER app
WORKDIR /app/api
EXPOSE 8000
# X-Forwarded-For is believed only from a private-network proxy; otherwise anyone could invent an address
ENV FORWARDED_ALLOW_IPS=127.0.0.1,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,100.64.0.0/10
# one worker: live updates and login limits are held in memory
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
