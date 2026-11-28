#!/usr/bin/env bash
# Runs baseline.py inside the local ally-ai container (weaviate client + OpenAI key live
# there; the key is read from the container env and never printed), then scores it.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
docker cp "$here/documents.json" ally-ai-app-1:/tmp/book_spike_documents.json
docker cp "$here/questions.json" ally-ai-app-1:/tmp/book_spike_questions.json
docker exec -i ally-ai-app-1 sh -c 'cd /app && poetry run python -W ignore -' < "$here/baseline.py" \
  | sed -n '/^===JSON===$/,$p' | tail -n +2 > "$here/baseline.raw.json"
docker exec ally-ai-app-1 rm -f /tmp/book_spike_documents.json /tmp/book_spike_questions.json
python3 "$here/score.py" "$here/baseline.raw.json" | tee "$here/baseline.results.md"
