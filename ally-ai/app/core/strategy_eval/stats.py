"""Intervals and agreement for the report. Small and dependency-free on purpose."""

from __future__ import annotations

import math
import random
from typing import Dict, List, Optional, Sequence, Tuple

Z95 = 1.959964


def wilson(successes: int, n: int) -> Tuple[Optional[float], Optional[float]]:
    """95% Wilson interval for a proportion; (None, None) when n is 0."""
    if n <= 0:
        return None, None
    p = successes / n
    denom = 1 + Z95**2 / n
    centre = (p + Z95**2 / (2 * n)) / denom
    half = Z95 * math.sqrt(p * (1 - p) / n + Z95**2 / (4 * n * n)) / denom
    return max(0.0, centre - half), min(1.0, centre + half)


def bootstrap_mean(
    values: Sequence[float], iterations: int = 2000, seed: int = 13
) -> Tuple[Optional[float], Optional[float]]:
    """95% percentile bootstrap interval of the mean."""
    if not values:
        return None, None
    rng = random.Random(seed)
    n = len(values)
    means = sorted(
        sum(rng.choice(values) for _ in range(n)) / n for _ in range(iterations)
    )
    return means[int(0.025 * iterations)], means[int(0.975 * iterations) - 1]


def detectable_change(p: float, n: int) -> Optional[float]:
    """Roughly the smallest change in a rate two runs of n cases can tell from noise."""
    if n <= 0:
        return None
    p = min(max(p, 0.05), 0.95)
    return Z95 * math.sqrt(2 * p * (1 - p) / n)


def cohen_kappa(pairs: List[Tuple[bool, bool]]) -> Optional[float]:
    """Kappa for two binary raters; None with no pairs or no variation at all."""
    n = len(pairs)
    if not n:
        return None
    observed = sum(1 for a, b in pairs if a == b) / n
    pa = sum(1 for a, _ in pairs if a) / n
    pb = sum(1 for _, b in pairs if b) / n
    expected = pa * pb + (1 - pa) * (1 - pb)
    if expected >= 1:
        return None
    return (observed - expected) / (1 - expected)


def rate(successes: int, n: int) -> Dict[str, Optional[float]]:
    low, high = wilson(successes, n)
    return {
        "value": successes / n if n else None,
        "low": low,
        "high": high,
        "n": n,
        "successes": successes,
    }
