"""`out`: the only way the Copilot's code hands anything back (AF3-X).

    out.number("crisis_flags_total", 12)
    out.table("flags_by_bot", df)                       # a DataFrame or a list of dicts
    out.chart("flags_by_bot", fig, data=df, title="…")  # a matplotlib figure + its data

Names are lower_snake_case. Numbers must be finite ints or floats. A table keeps at most
500 rows; a chart is saved as SVG with the rows it was drawn from, so every bar can be
checked. Everything else the code prints is only a log.
"""

import io
import json
import math
import os
import re

_DIR = os.environ.get("ALLY_OUT_DIR", "/work/out")
_CAP = int(os.environ.get("ALLY_OUT_KB", "2048")) * 1024
_NAME = re.compile(r"^[a-z][a-z0-9_]{0,40}$")
MAX_ROWS = 500


def _check(name):
    if not isinstance(name, str) or not _NAME.match(name):
        raise ValueError("out: names are lower_snake_case, up to 41 characters")
    return name


def _plain(v):
    try:
        import numpy as np  # noqa: WPS433

        if isinstance(v, np.generic):
            v = v.item()
    except ImportError:
        pass
    if isinstance(v, float) and not math.isfinite(v):
        return None
    if isinstance(v, (str, int, float, bool)) or v is None:
        return v
    return str(v)


def _rows(data):
    if data is None:
        return [], []
    if hasattr(data, "to_dict") and hasattr(data, "columns"):
        frame = data.reset_index() if getattr(data.index, "name", None) else data
        cols = [str(c) for c in frame.columns]
        rows = [[_plain(v) for v in r] for r in frame.itertuples(index=False)]
        return cols, rows
    if isinstance(data, list) and data and isinstance(data[0], dict):
        cols = list(dict.fromkeys(k for r in data for k in r))
        return [str(c) for c in cols], [[_plain(r.get(c)) for c in cols] for r in data]
    raise ValueError("out: give a DataFrame or a list of dicts")


def _used():
    try:
        return sum(os.path.getsize(os.path.join(_DIR, f)) for f in os.listdir(_DIR))
    except OSError:
        return 0


def _write(fname, obj):
    text = json.dumps(obj, ensure_ascii=False)
    if _used() + len(text.encode("utf-8")) > _CAP:
        raise RuntimeError("out: the outputs are over their size limit")
    with open(os.path.join(_DIR, fname), "w", encoding="utf-8") as fh:
        fh.write(text)


class _Out:
    def number(self, name, value):
        _check(name)
        if isinstance(value, bool) or not isinstance(_plain(value), (int, float)):
            raise ValueError("out.number: give a finite number")
        path = os.path.join(_DIR, "numbers.json")
        numbers = {}
        if os.path.exists(path):
            with open(path, encoding="utf-8") as fh:
                numbers = json.load(fh)
        numbers[name] = _plain(value)
        _write("numbers.json", numbers)

    def table(self, name, data):
        _check(name)
        cols, rows = _rows(data)
        _write(
            f"table-{name}.json",
            {
                "name": name,
                "columns": cols,
                "rows": rows[:MAX_ROWS],
                "total_rows": len(rows),
            },
        )

    def chart(self, name, fig, data=None, title=""):
        _check(name)
        buf = io.StringIO()
        fig.savefig(buf, format="svg", bbox_inches="tight")
        cols, rows = _rows(data)
        _write(
            f"chart-{name}.json",
            {
                "name": name,
                "title": str(title)[:120],
                "svg": buf.getvalue(),
                "columns": cols,
                "rows": rows[:MAX_ROWS],
            },
        )


out = _Out()
