"""The analyze sandbox's runner (AF3-X): the image's entrypoint, run as uid 65534.

stdin:  one JSON object {"code": str, "files": {name: csv text}, "limits": {...}}
stdout: one JSON object {"ok": bool, "tables": [...], "charts": [...], "numbers": {...},
        "log": str, "error": str | None, "ms": int}

The Copilot's code runs in a child process with its own rlimits and a wall clock, in a
fresh /work tmpfs. It has no network (the container has no network device), a read-only
root and nothing from any other run. Only what it hands to `out` comes back.
"""

import json
import os
import resource
import shutil
import signal
import subprocess
import sys
import time

WORK = "/work"
IN_DIR = os.path.join(WORK, "in")
OUT_DIR = os.path.join(WORK, "out")
JOB = os.path.join(WORK, "job.py")
LOG = os.path.join(WORK, "log.txt")
MAX_LOG = 4000

DEFAULTS = {
    "wall_s": 15,
    "cpu_s": 12,
    "mem_mb": 400,
    "file_mb": 8,
    "procs": 16,
    "out_kb": 2048,
}

PRELUDE = """\
import sys as _sys
_sys.path.insert(0, "/opt/runner")
from ally_out import out  # noqa: E402
import os as _os
_os.chdir("/work/in")
del _sys, _os
"""


def _limits(lim):
    def apply():
        os.setsid()
        mb = 1024 * 1024
        resource.setrlimit(resource.RLIMIT_CPU, (lim["cpu_s"], lim["cpu_s"]))
        resource.setrlimit(resource.RLIMIT_AS, (lim["mem_mb"] * mb, lim["mem_mb"] * mb))
        resource.setrlimit(
            resource.RLIMIT_FSIZE, (lim["file_mb"] * mb, lim["file_mb"] * mb)
        )
        resource.setrlimit(resource.RLIMIT_NPROC, (lim["procs"], lim["procs"]))
        resource.setrlimit(resource.RLIMIT_NOFILE, (64, 64))
        resource.setrlimit(resource.RLIMIT_CORE, (0, 0))

    return apply


def _emit(payload):
    sys.stdout.write(json.dumps(payload, ensure_ascii=False))
    sys.stdout.flush()


def _safe_name(name):
    base = os.path.basename(str(name))
    keep = "".join(c for c in base if c.isalnum() or c in "._-")[:60]
    return keep or "file.csv"


def main():
    started = time.monotonic()
    try:
        req = json.loads(sys.stdin.read() or "{}")
    except ValueError:
        _emit({"ok": False, "error": "bad_request", "ms": 0})
        return
    lim = dict(DEFAULTS)
    for k, v in (req.get("limits") or {}).items():
        if k in lim and isinstance(v, int) and 0 < v <= DEFAULTS[k]:
            lim[k] = v  # a request may only tighten a limit, never loosen one
    for d in (IN_DIR, OUT_DIR):
        os.makedirs(d, exist_ok=True)
    os.makedirs("/tmp/mpl", exist_ok=True)
    if os.path.isdir("/opt/mpl"):
        for f in os.listdir("/opt/mpl"):
            src = os.path.join("/opt/mpl", f)
            if os.path.isfile(src):
                shutil.copy(src, "/tmp/mpl")
    for name, text in (req.get("files") or {}).items():
        with open(os.path.join(IN_DIR, _safe_name(name)), "w", encoding="utf-8") as fh:
            fh.write(str(text))
    with open(JOB, "w", encoding="utf-8") as fh:
        fh.write(PRELUDE + "\n" + str(req.get("code") or ""))

    env = {
        "PATH": "/usr/local/bin:/usr/bin:/bin",
        "HOME": "/tmp",
        "MPLCONFIGDIR": "/tmp/mpl",
        "MPLBACKEND": "Agg",
        "PYTHONDONTWRITEBYTECODE": "1",
        "ALLY_OUT_DIR": OUT_DIR,
        "ALLY_OUT_KB": str(lim["out_kb"]),
        "OPENBLAS_NUM_THREADS": "1",
        "OMP_NUM_THREADS": "1",
    }
    error = None
    # The code's prints go to a file under the file-size limit, never into this
    # process's memory: a print flood ends the code, not the runner.
    log_fh = open(LOG, "wb")
    proc = subprocess.Popen(
        [sys.executable, "-I", "-B", JOB],
        stdin=subprocess.DEVNULL,
        stdout=log_fh,
        stderr=subprocess.STDOUT,
        env=env,
        cwd=IN_DIR,
        preexec_fn=_limits(lim),
    )
    try:
        proc.wait(timeout=lim["wall_s"])
    except subprocess.TimeoutExpired:
        error = "timeout"
    # Whatever it started goes too (its process group).
    try:
        os.killpg(proc.pid, signal.SIGKILL)
    except OSError:
        pass
    proc.wait()
    log_fh.close()
    with open(LOG, "rb") as fh:
        fh.seek(max(0, os.path.getsize(LOG) - MAX_LOG))
        log = fh.read()
    code = proc.returncode
    if error is None and code != 0:
        if code in (-signal.SIGXCPU, -signal.SIGKILL):
            error = "killed"
        elif code == -signal.SIGXFSZ:
            error = "output_too_large"
        else:
            error = "code_failed"
    text = (log or b"").decode("utf-8", "replace")
    # A log at the file-size limit is a print flood, whatever the code said last.
    if code != 0 and os.path.getsize(LOG) >= lim["file_mb"] * 1024 * 1024 - 65536:
        error = "output_too_large"
    if "MemoryError" in text and error == "code_failed":
        error = "memory"

    result = {"tables": [], "charts": [], "numbers": {}}
    total = 0
    cap = lim["out_kb"] * 1024
    try:
        names = sorted(os.listdir(OUT_DIR))
    except OSError:
        names = []
    for name in names:
        path = os.path.join(OUT_DIR, name)
        size = os.path.getsize(path)
        total += size
        if total > cap:
            error = error or "output_too_large"
            result = {"tables": [], "charts": [], "numbers": {}}
            break
        try:
            with open(path, encoding="utf-8") as fh:
                item = json.load(fh)
        except (OSError, ValueError):
            continue
        if name == "numbers.json" and isinstance(item, dict):
            result["numbers"] = item
        elif name.startswith("table-"):
            result["tables"].append(item)
        elif name.startswith("chart-"):
            result["charts"].append(item)

    _emit(
        {
            "ok": error is None,
            "error": error,
            "log": text[-MAX_LOG:],
            "ms": int((time.monotonic() - started) * 1000),
            **result,
        }
    )


if __name__ == "__main__":
    main()
