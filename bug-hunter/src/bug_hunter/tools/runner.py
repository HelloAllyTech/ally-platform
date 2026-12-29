"""Run an app's tests, lint and typecheck in the sandbox, from ``apps.yaml`` commands.

Results are pass/fail plus the failing test names and a truncated, scrubbed
excerpt. ``passed`` is the exit code with one rule on top: a test run in which zero
tests ran is a failure, for every framework. A filter that matches nothing (Jest
"No tests found", Vitest "No test files found", pytest exit code 5, Flutter with no
matching test) exits 0 and would otherwise look like a green run; chunk 04's oracle
check "passed" three ally-web cases exactly that way.
"""

from __future__ import annotations

import re
import shlex
from dataclasses import dataclass, field
from pathlib import PurePosixPath

from bug_hunter.config import AppConfig, BugHunterConfig
from bug_hunter.safety.phi import scrub
from bug_hunter.tools.sandbox import ExecResult, Sandbox

EXCERPT_MAX_CHARS = 6000
EXCERPT_TAIL_LINES = 120


class RunnerError(ValueError):
    pass


@dataclass(frozen=True)
class RunResult:
    app: str
    kind: str  # test | lint | typecheck
    command: str
    passed: bool
    exit_code: int
    duration_s: float
    failing_tests: list[str] = field(default_factory=list)
    excerpt: str = ""
    timed_out: bool = False
    skipped: bool = False
    no_tests: bool = False  # the command ran but zero tests ran: never a pass

    def summary(self) -> str:
        if self.skipped:
            return f"{self.app} {self.kind}: skipped (no command configured)"
        if self.timed_out:
            state = "timed out"
        elif self.no_tests:
            state = "failed (no tests ran)"
        else:
            state = "passed" if self.passed else "failed"
        line = f"{self.app} {self.kind}: {state} in {self.duration_s}s"
        if self.failing_tests:
            line += f"; {len(self.failing_tests)} failing: " + ", ".join(
                self.failing_tests[:10]
            )
        return line


# --- command templates ----------------------------------------------------------------


def nx_project(file: str) -> str:
    """``apps/<name>/...`` or ``libs/<name>/...`` → ``<name>`` (ally-web)."""
    parts = PurePosixPath(file).parts
    if len(parts) >= 3 and parts[0] in ("apps", "libs"):
        return parts[1]
    raise RunnerError(
        f"{file}: cannot derive the Nx project (expected apps/<p>/… or libs/<p>/…)"
    )


def nx_project_file(file: str) -> str:
    """The path relative to the Nx project dir: vitest's cwd when Nx runs it."""
    parts = PurePosixPath(file).parts
    if len(parts) >= 3 and parts[0] in ("apps", "libs"):
        return "/".join(parts[2:])
    raise RunnerError(
        f"{file}: cannot derive the Nx project (expected apps/<p>/… or libs/<p>/…)"
    )


def test_name_filter(app: AppConfig, name: str) -> str:
    """The name as the framework's filter wants it. Jest ``-t`` and Flutter ``--name``
    take a regular expression, so a test called ``handles (not) this`` matched nothing
    and the run counted as "no tests"; pytest ``-k`` is an expression where ``-``,
    brackets and the words ``and``/``or``/``not`` are operators."""
    if app.lang in ("typescript", "dart"):
        return re.sub(r"([.^$*+?{}\[\]\\|()])", r"\\\1", name)  # metacharacters only
    # pytest: keep the longest leading run of identifier characters; -k matches
    # substrings, so a prefix still selects the test
    match = re.match(r"[A-Za-z0-9_]+", name)
    return match.group(0) if match else name


def nx_name_filter(name: str) -> str:
    """A test name that survives Nx's ``run-script``: it joins the arguments after
    ``--`` with spaces and runs them through ``/bin/sh`` again, unquoted. A name with
    an apostrophe broke that shell ("Unterminated quoted string", bug 178) and a name
    with spaces split into a short pattern plus file filters that ran unrelated test
    files. Every character but ``[A-Za-z0-9_-]`` becomes ``.``, which matches it in
    Vitest's ``--testNamePattern`` regular expression."""
    return re.sub(r"[^A-Za-z0-9_-]", ".", name)


def single_test_command(app: AppConfig, file: str, name: str | None) -> str:
    if not app.test_one:
        raise RunnerError(
            f"{app.path}: no single-test command configured; run the suite"
        )
    template = app.test_one
    if name is None:
        # drop the flag that carries {name}: "-t {name}", "--name {name}",
        # "--testNamePattern={name}"
        template = re.sub(r"\s+(?:\S+\s+\{name\}|\S*\{name\}\S*)", "", template)
    if not name:
        pattern = ""
    elif "{project}" in template:
        pattern = nx_name_filter(name)  # already one safe shell word
    else:
        pattern = shlex.quote(test_name_filter(app, name))
    values = {"file": shlex.quote(file), "name": pattern}
    if "{project}" in template:
        values["project"] = nx_project(file)
    if "{project_file}" in template:
        values["project_file"] = shlex.quote(nx_project_file(file))
    return template.format(**values)


# --- output parsing ----

_JEST_FAIL = re.compile(r"^\s*● (.+?)(?: › (.+))?$", re.MULTILINE)
_JEST_FAIL_SUITE = re.compile(r"^\s*FAIL\s+(\S+)", re.MULTILINE)
_VITEST_FAIL = re.compile(r"^\s*(?:FAIL|×|✗)\s+(.+?)(?:\s+\d+ms)?$", re.MULTILINE)
_PYTEST_FAIL = re.compile(r"^(?:FAILED|ERROR)\s+(\S+::\S+)", re.MULTILINE)
_FLUTTER_FAIL = re.compile(
    r"^\d+:\d+ \+\d+(?: ~\d+)? -\d+: (.+?) \[E\]\s*$", re.MULTILINE
)
# "● Console" heads the console output Jest buffers per suite; it is not a test
_NOISE = re.compile(
    r"^(?:Test Suites:|Tests:|Snapshots:|Time:|Ran all test suites|Console$)"
)

# Terminal colour codes. Vitest colours its report whenever CI is set, and the
# sandbox sets CI=true, so its "×" and "FAIL" lines started with escape codes and no
# failing test was ever parsed (PR #770, 2026-12-23). Stripped before any parsing.
_ANSI = re.compile(r"\x1b\[[0-9;?]*[A-Za-z]")


def plain(text: str) -> str:
    return _ANSI.sub("", text)


# "Zero tests ran" per framework, matched against stdout + stderr of a test run.
# Explicit messages count whatever the exit code. The summary-count patterns count
# only on exit 0: a Jest suite that fails to compile also prints "Tests: 0 total",
# and that is a genuine failure, not an empty run.
_NO_TESTS_EXPLICIT = {
    "typescript": re.compile(
        r"^(?:No tests found|No test files found|No test suite found)", re.MULTILINE
    ),
    "python": re.compile(
        r"^(?:=+ )?no tests ran|^collected 0 items|\d+ deselected / 0 selected",
        re.MULTILINE,
    ),
    "dart": re.compile(r"^No tests (?:were found|match|ran)", re.MULTILINE),
}
_NO_TESTS_SUMMARY = {
    "typescript": re.compile(
        r"^\s*Tests:\s+0 total"  # jest
        r"|^\s*(?:Test Files|Tests)\s+no tests",  # vitest (filter excluded all)
        re.MULTILINE,
    ),
    "python": re.compile(r"(?!x)x"),  # pytest signals it with exit code 5
    "dart": re.compile(r"^\d+:\d+ \+0(?: ~\d+)?: All tests passed!", re.MULTILINE),
}
PYTEST_EXIT_NO_TESTS_COLLECTED = 5


def no_tests_ran(app: AppConfig, result: ExecResult) -> bool:
    """True when the test command ran but no test did (empty filter, missing file)."""
    if app.lang == "python" and result.exit_code == PYTEST_EXIT_NO_TESTS_COLLECTED:
        return True
    text = plain(f"{result.stdout}\n{result.stderr}")
    if _NO_TESTS_EXPLICIT[app.lang].search(text):
        return True
    return result.exit_code == 0 and bool(_NO_TESTS_SUMMARY[app.lang].search(text))


def parse_failing_tests(app: AppConfig, output: str) -> list[str]:
    found: list[str] = []
    output = plain(output)
    if app.lang == "python":
        found = [m.group(1) for m in _PYTEST_FAIL.finditer(output)]
    elif app.lang == "dart":
        found = [m.group(1).strip() for m in _FLUTTER_FAIL.finditer(output)]
    elif app.lang == "typescript":
        found = [
            " › ".join(part for part in m.groups() if part)
            for m in _JEST_FAIL.finditer(output)
            if not _NOISE.match(m.group(1))
        ]
        if not found:
            found = [m.group(1).strip() for m in _VITEST_FAIL.finditer(output)]
        if not found:
            found = [m.group(1) for m in _JEST_FAIL_SUITE.finditer(output)]
    seen: dict[str, None] = {}
    for item in found:
        seen.setdefault(item.strip(), None)
    return list(seen)


def make_excerpt(result: ExecResult) -> str:
    text, stderr = plain(result.stdout), plain(result.stderr)
    if stderr.strip():
        text = f"{text}\n--- stderr ---\n{stderr}" if text.strip() else stderr
    lines = text.splitlines()
    if len(lines) > EXCERPT_TAIL_LINES:
        lines = [
            f"… ({len(lines) - EXCERPT_TAIL_LINES} earlier lines omitted)"
        ] + lines[-EXCERPT_TAIL_LINES:]
    excerpt = "\n".join(lines)
    if len(excerpt) > EXCERPT_MAX_CHARS:
        excerpt = "…" + excerpt[-EXCERPT_MAX_CHARS:]
    if result.timed_out:
        excerpt = f"[timed out after {result.duration_s}s]\n{excerpt}"
    return scrub(excerpt)


# --- runner ----


class Runner:
    def __init__(self, config: BugHunterConfig, sandbox: Sandbox):
        self.config = config
        self.sandbox = sandbox
        self.app = sandbox.app
        self.app_config = config.app(self.app)

    def _run(self, kind: str, command: str | None) -> RunResult:
        if not command:
            return RunResult(self.app, kind, "", True, 0, 0.0, skipped=True)
        result = self.sandbox.exec(command)
        no_tests = kind == "test" and no_tests_ran(self.app_config, result)
        passed = result.ok and not no_tests
        return RunResult(
            app=self.app,
            kind=kind,
            command=command,
            passed=passed,
            exit_code=result.exit_code,
            duration_s=result.duration_s,
            failing_tests=(
                []
                if passed
                # Jest reports on stderr; the other runners on stdout
                else parse_failing_tests(
                    self.app_config, f"{result.stdout}\n{result.stderr}"
                )
            ),
            excerpt=make_excerpt(result),
            timed_out=result.timed_out,
            no_tests=no_tests,
        )

    def run_tests(
        self, target: str | None = None, name: str | None = None
    ) -> RunResult:
        """Full suite, or one file (``target``, app-relative), optionally one test."""
        if target is None:
            return self._run("test", self.app_config.test)
        return self._run("test", single_test_command(self.app_config, target, name))

    def run_tests_command(self, command: str) -> RunResult:
        """A test command already rendered (e.g. one Nx project's suite)."""
        return self._run("test", command)

    def run_format(self, command: str) -> RunResult:
        """The app's formatter on specific files (already rendered)."""
        return self._run("format", command)

    def run_lint(self) -> RunResult:
        return self._run("lint", self.app_config.lint)

    def run_typecheck(self) -> RunResult:
        return self._run("typecheck", self.app_config.typecheck)
