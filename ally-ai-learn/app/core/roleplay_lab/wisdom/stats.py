"""Plain statistics for side-by-side comparisons, and the words for them.

A variant (ING-034) or a benchmark round (ING-035) compares two sides on a few
numbers: shares (lines judged real, runs that opened a secret, cases passed)
and means (secrets opened, tuning rounds). Each comparison says whether the
difference is real given how many runs each side had, in a sentence a person
can act on, and how many runs would settle it when it is not yet.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from statistics import mean, pstdev
from typing import Optional, Sequence

#: Below this p-value a difference is called real.
ALPHA = 0.05


def _normal_sf(z: float) -> float:
    """P(Z > z) for a standard normal."""
    return 0.5 * math.erfc(z / math.sqrt(2))


@dataclass(frozen=True)
class Comparison:
    name: str
    a: Optional[float]
    b: Optional[float]
    n_a: int
    n_b: int
    #: Two-sided p-value; None when it cannot be computed.
    p: Optional[float]
    #: Runs per side that would likely show a difference this size, when not yet real.
    runs_needed: Optional[int]
    #: What n counts: runs, lines, cases.
    unit: str = "runs"

    @property
    def real(self) -> bool:
        return self.p is not None and self.p < ALPHA

    @property
    def delta(self) -> Optional[float]:
        return None if self.a is None or self.b is None else self.b - self.a

    def sentence(self, *, percent: bool = True, higher_is_better: bool = True) -> str:
        if self.a is None or self.b is None:
            return f"{self.name}: not measured on both sides."
        fmt = (lambda v: f"{v * 100:.0f}%") if percent else (lambda v: f"{v:.2f}")
        sides = (
            f"A {fmt(self.a)} vs B {fmt(self.b)} "
            f"({self.n_a} vs {self.n_b} {self.unit})"
        )
        if self.delta == 0:
            return f"{self.name}: the same, {sides}."
        better = "B" if (self.delta > 0) == higher_is_better else "A"
        if self.real:
            return (
                f"{self.name}: {better} is better, {sides}: a real difference "
                f"(p={self.p:.3f})."
            )
        need = (
            f"; about {self.runs_needed} {self.unit} each would settle a difference "
            "this size"
            if self.runs_needed
            else ""
        )
        p = f"p={self.p:.2f}" if self.p is not None else "no test"
        return (
            f"{self.name}: {better} looks better, {sides}, but that could be "
            f"chance ({p}){need}."
        )


def _runs_needed(effect: float, spread: float) -> Optional[int]:
    """Runs per side for 80% power at ALPHA, for a difference `effect` with
    per-run standard deviation `spread`."""
    if effect == 0 or spread <= 0:
        return None
    z = 1.96 + 0.84
    return max(2, math.ceil(2 * (z * spread / effect) ** 2))


def compare_shares(
    name: str, hits_a: int, n_a: int, hits_b: int, n_b: int, unit: str = "runs"
) -> Comparison:
    """Two proportions (a two-proportion z-test)."""
    if n_a == 0 or n_b == 0:
        return Comparison(name, None, None, n_a, n_b, None, None, unit)
    pa, pb = hits_a / n_a, hits_b / n_b
    pooled = (hits_a + hits_b) / (n_a + n_b)
    se = math.sqrt(pooled * (1 - pooled) * (1 / n_a + 1 / n_b))
    if se == 0:
        return Comparison(name, pa, pb, n_a, n_b, 1.0 if pa == pb else 0.0, None, unit)
    p = 2 * _normal_sf(abs(pb - pa) / se)
    spread = math.sqrt(pooled * (1 - pooled))
    return Comparison(name, pa, pb, n_a, n_b, p, _runs_needed(pb - pa, spread), unit)


def compare_means(name: str, a: Sequence[float], b: Sequence[float]) -> Comparison:
    """Two means (Welch's test with a normal approximation)."""
    if not a or not b:
        return Comparison(
            name,
            mean(a) if a else None,
            mean(b) if b else None,
            len(a),
            len(b),
            None,
            None,
        )
    ma, mb = mean(a), mean(b)
    va = pstdev(a) ** 2 * len(a) / max(1, len(a) - 1)
    vb = pstdev(b) ** 2 * len(b) / max(1, len(b) - 1)
    se = math.sqrt(va / len(a) + vb / len(b))
    if se == 0:
        return Comparison(name, ma, mb, len(a), len(b), 1.0 if ma == mb else 0.0, None)
    p = 2 * _normal_sf(abs(mb - ma) / se)
    spread = math.sqrt((va + vb) / 2)
    return Comparison(name, ma, mb, len(a), len(b), p, _runs_needed(mb - ma, spread))
