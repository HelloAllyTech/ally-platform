"""The run's reserve-before-spend ledger: ally-be `pm-agent/util/run-ledger.ts`, line
for line.

Three nested caps: the run cap; the critic's share, held back from the lanes; and a
per-lane cap so one lane cannot starve the others. Every model call reserves its worst
case first and does not start when it can't; settling moves the reservation to what the
call cost.

Lanes run concurrently on one event loop, and `reserve` never awaits, so two lanes can't
both take the last dollar (as in ally-be, where the ledger is synchronous too).
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Dict, Optional

from app.core.product_pm_agent.schemas import ModelPrice


def round4(value: float) -> float:
    return round(value, 4) if math.isfinite(value) else value


def estimate_call_max_usd(
    model: str, input_chars: int, max_tokens: int, prices: Dict[str, ModelPrice]
) -> float:
    """ally-be `estimateCallMaxUsd`. An unpriced model reserves infinity: it never
    runs."""
    price = prices.get(model)
    if price is None:
        return math.inf
    tokens = math.ceil(input_chars / 3) + 800
    return round4(
        tokens / 1e6 * price.input_per_m + max_tokens / 1e6 * price.output_per_m
    )


def actual_call_usd(
    model: str,
    input_tokens: int,
    output_tokens: int,
    cached_tokens: int,
    prices: Dict[str, ModelPrice],
) -> float:
    """ally-be `actualCallUsd`: cache reads at their own rate when known."""
    price = prices.get(model)
    if price is None:
        return math.inf
    cached = max(0, min(cached_tokens, input_tokens))
    cache_rate = (
        price.cache_read_per_m
        if price.cache_read_per_m is not None
        else price.input_per_m
    )
    return round4(
        (input_tokens - cached) / 1e6 * price.input_per_m
        + cached / 1e6 * cache_rate
        + output_tokens / 1e6 * price.output_per_m
    )


@dataclass
class Reservation:
    id: int
    scope: str  # lane | critic
    lane: str
    max_usd: float


class RunLedger:
    def __init__(
        self, run_cap_usd: float, critic_share: float = 0.2, lane_max_share: float = 0.5
    ):
        self.run_cap_usd = max(0.0, run_cap_usd)
        self.critic_share = critic_share
        self.lane_max_share = lane_max_share
        self._next = 1
        self._open: Dict[int, Reservation] = {}
        self._spent = 0.0
        self._critic_spent = 0.0
        self._lane_spent: Dict[str, float] = {}
        self._lane_cap = math.inf

    @property
    def critic_budget_usd(self) -> float:
        return round4(self.run_cap_usd * self.critic_share)

    @property
    def lane_budget_usd(self) -> float:
        return round4(self.run_cap_usd - self.critic_budget_usd)

    def set_lane_count(self, lane_count: int) -> None:
        n = max(1, lane_count)
        share = 1.0 if n == 1 else max(1 / n, self.lane_max_share)
        self._lane_cap = round4(self.lane_budget_usd * min(1.0, share))

    @property
    def spent(self) -> float:
        return round4(self._spent)

    @property
    def reserved(self) -> float:
        return round4(sum(r.max_usd for r in self._open.values()))

    @property
    def remaining_usd(self) -> float:
        return round4(max(0.0, self.run_cap_usd - self._spent - self.reserved))

    @property
    def lane_remaining_usd(self) -> float:
        critic_held = max(0.0, self.critic_budget_usd - self._critic_spent)
        critic_open = sum(r.max_usd for r in self._open.values() if r.scope == "critic")
        return round4(
            max(0.0, self.remaining_usd - max(0.0, critic_held - critic_open))
        )

    def lane_spent_usd(self, lane: str) -> float:
        return round4(self._lane_spent.get(lane, 0.0))

    def reserve(self, scope: str, lane: str, max_usd: float) -> Optional[Reservation]:
        amount = round4(max(0.0, max_usd))
        if not math.isfinite(amount):
            return None
        if scope == "critic":
            if amount > self.remaining_usd:
                return None
        else:
            if amount > self.lane_remaining_usd:
                return None
            lane_open = sum(
                r.max_usd
                for r in self._open.values()
                if r.scope == "lane" and r.lane == lane
            )
            if self.lane_spent_usd(lane) + lane_open + amount > self._lane_cap:
                return None
        reservation = Reservation(self._next, scope, lane, amount)
        self._next += 1
        self._open[reservation.id] = reservation
        return reservation

    def settle(self, reservation: Reservation, actual_usd: float) -> None:
        if self._open.pop(reservation.id, None) is None:
            return
        cost = (
            max(0.0, actual_usd) if math.isfinite(actual_usd) else reservation.max_usd
        )
        self._spent += cost
        if reservation.scope == "critic":
            self._critic_spent += cost
        else:
            self._lane_spent[reservation.lane] = (
                self._lane_spent.get(reservation.lane, 0.0) + cost
            )

    def release(self, reservation: Reservation) -> None:
        self._open.pop(reservation.id, None)
