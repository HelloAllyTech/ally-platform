#!/bin/bash
# MESH demo, local only: starts the sandbox (ro1-* containers), ally-ai on :3094, the demo
# backend on :8094 and the admin on :8194. Never touches the main stack or :8001/:8081/:3001.
# Run: bash ~/Desktop/ally/ally-platform-pl1/.demo/start.sh      Stop: bash .../stop.sh
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
PL1="$(dirname "$HERE")"; RO1="$(dirname "$PL1")/ally-platform-ro1"
LOGS="$HERE/logs"; mkdir -p "$LOGS"
NODE24="$(ls -d ~/.nvm/versions/node/v24*/bin | head -1)"; NODE22=~/.nvm/versions/node/v22.23.3/bin

echo "1/5 Docker"
docker info >/dev/null 2>&1 || { open -a Docker; for i in $(seq 1 60); do docker info >/dev/null 2>&1 && break; sleep 3; done; }
docker start ro1-postgres ro1-redis ro1-localstack ro1-weaviate >/dev/null && sleep 8

echo "2/5 Queues (LocalStack forgets them on restart)"
export AWS_ACCESS_KEY_ID=test AWS_SECRET_ACCESS_KEY=test AWS_DEFAULT_REGION=us-east-1
for q in sqs-ai-transcription-request-queue sqs-ai-transcription-response-queue sqs-audio-file-retry-queue \
  sqs-learn-message-and-event-queue sqs-kb-ingest-queue sqs-whatsapp-inbound-queue sqs-lab-run-queue \
  sqs-audio-upload-queue sqs-ai-transcription-request-dlq sqs-kb-ingest-dlq sqs-learn-message-and-event-dlq \
  sqs-audio-file-retry-queue-dlq sqs-lab-run-dlq sqs-whatsapp-inbound-dlq; do
  aws --endpoint-url http://localhost:4694 sqs create-queue --queue-name "$q" >/dev/null 2>&1
done
for b in audio-storage-s3-bucket learn-media-public-s3-bucket assets-s3-bucket scenario-session-audio-storage-s3-bucket your-results-bucket-name; do
  aws --endpoint-url http://localhost:4694 s3 mb "s3://$b" >/dev/null 2>&1
done

echo "3/5 ally-ai on :3094"
lsof -nP -iTCP:3094 -sTCP:LISTEN >/dev/null 2>&1 || (cd "$RO1/ally-ai" && VIRTUAL_ENV="$PWD/.venv" nohup "$PWD/.venv/bin/uvicorn" app.main:app --host 127.0.0.1 --port 3094 > "$LOGS/ally-ai.log" 2>&1 &)

echo "4/5 Backend on :8094"
lsof -nP -iTCP:8094 -sTCP:LISTEN >/dev/null 2>&1 || (cd "$PL1/ally-be" && PATH="$NODE24:$PATH" nohup node dist/main > "$LOGS/backend.log" 2>&1 &)

echo "5/5 Admin on :8194"
lsof -nP -iTCP:8194 -sTCP:LISTEN >/dev/null 2>&1 || (nohup "$NODE22/node" "$HERE/spa-serve.mjs" "$PL1/ally-web/dist/apps/ally-admin-dashboard" 8194 > "$LOGS/admin.log" 2>&1 &)

for i in $(seq 1 40); do curl -s -o /dev/null http://localhost:8094/api/v1/platform/switches && break; sleep 3; done
echo "Ready: open http://localhost:8194  (admin@example.com, code 1234)"
