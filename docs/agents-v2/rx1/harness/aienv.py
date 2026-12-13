"""Load env for ally-ai harness: env_sample defaults + keys from env-inputs.env. Never prints values."""
import os, sys
AI = os.environ.get("RX1_REPO", "../../../..") + "/ally-ai"
def load(path, override):
    for line in open(path):
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line: continue
        k, v = line.split("=", 1); k = k.strip(); v = v.strip().strip('"').strip("'")
        if override or k not in os.environ: os.environ[k] = v
load(f"{AI}/env_sample", False)
load(os.environ.get("RX1_ENV", os.path.expanduser("~/.ally-env")), True)
os.environ["ENVIRONMENT"] = os.environ.get("ENVIRONMENT") or "local"
os.environ.pop("VIRTUAL_ENV", None)
sys.path.insert(0, AI)
os.chdir(AI)
os.environ["OPENAI__API_KEY"] = os.environ.get("OPENAI_API_KEY", "")
# ally-ai's settings require an org id; the harness's own client (variants.py) never sends one.
os.environ["OPENAI__ORGANIZATION_ID"] = os.environ.get("OPENAI_ORGANIZATION_ID") or "unused-by-harness"
os.environ.setdefault("SARVAM__API_KEY", os.environ.get("SARVAM_API_KEY", "x"))
os.environ.setdefault("TRANSCRIPTION__PROVIDER", "openai")
os.environ.setdefault("QUEUE__TRANSCRIBE_AND_SUMMARIZE_REQUESTS_QUEUE_URL", "http://localhost:1/none")
os.environ["LANGSMITH__TRACING"] = "false"
