#!/usr/bin/env bash
# RX1 F2: give an off-Docker LocalStack the bucket CORS rule the Docker setup job sets
# (ally-be/docker-compose.yml, setup job), so browser uploads from the dashboard reach it.
# Without it a presigned PUT is refused by the browser before any request shows in the app.
#
#   ./scripts/localstack-cors.sh                      # http://localhost:4566
#   ./scripts/localstack-cors.sh http://localhost:4577
set -euo pipefail
ENDPOINT="${1:-http://localhost:4566}"
RULE='{"CORSRules":[{"AllowedOrigins":["*"],"AllowedMethods":["GET","PUT","POST","HEAD","DELETE"],"AllowedHeaders":["*"],"ExposeHeaders":["ETag"],"MaxAgeSeconds":3000}]}'
for bucket in audio-storage-s3-bucket learn-media-public-s3-bucket local-dev-scenario-session-audio assets-s3-bucket; do
  if aws --endpoint-url="$ENDPOINT" s3api put-bucket-cors --bucket "$bucket" --cors-configuration "$RULE" 2>/dev/null; then
    echo "CORS set on $bucket"
  else
    echo "Skipped $bucket (missing at $ENDPOINT?)"
  fi
done
