"""Model cost for the wisdom tools' runs: the tuning tools' meter.

The wisdom commands count and price their model calls with the tuning tools'
:class:`~app.core.roleplay_lab.devtools.common.ModelMeter` (one price table,
one way of counting); this adds only the cost as a rounded number.
"""

from __future__ import annotations

from app.core.roleplay_lab.devtools.common import ModelMeter


class CostMeter(ModelMeter):
    """``make_model`` for a text Lab, with every call's cost counted."""

    @property
    def usd(self) -> float:
        return round(self.cost, 4)
