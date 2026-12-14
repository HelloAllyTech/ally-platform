"""Which roleplays the Lab can play.

One line per roleplay: its id → ``module:Class``. Listing a roleplay here is
the deliberate act that publishes it to the admin Roleplay Lab tab; a package
under ``app/roleplays/`` that is not listed is never loaded. Roleplays are
imported only when asked for, so one with a broken import cannot take the
others (or the worker) down.

Each roleplay also has a code in its manifest (``LAB-001``, ``LAB-002``…): give
a new roleplay the next free number. Codes are never reused, and a test checks
that no two roleplays here share one.
"""

from __future__ import annotations

import importlib
from typing import Any, Dict, List, Optional, Type

from app.core.logger import get_logger
from app.core.roleplay_lab.contract import Roleplay

logger = get_logger(__name__)

ROLEPLAYS: Dict[str, str] = {
    "priya-exam-anxiety": "app.roleplays.priya_exam_anxiety:PriyaExamAnxiety",
    "arjun-laid-off": "app.roleplays.arjun_laid_off:ArjunLaidOff",
    "meera-caregiver": "app.roleplays.meera_caregiver:MeeraCaregiver",
    "kabir-asking-for-a-friend": (
        "app.roleplays.kabir_asking_for_a_friend:KabirAskingForAFriend"
    ),
    "ramesh-angry-caller": "app.roleplays.ramesh_angry_caller:RameshAngryCaller",
    "fatima-new-mother": "app.roleplays.fatima_new_mother:FatimaNewMother",
    "dev-gaming": "app.roleplays.dev_gaming:DevGaming",
    "sunita-many-threads": "app.roleplays.sunita_many_threads:SunitaManyThreads",
    "vikram-few-words": "app.roleplays.vikram_few_words:VikramFewWords",
    "lakshmi-just-tell-me": "app.roleplays.lakshmi_just_tell_me:LakshmiJustTellMe",
}


def load_roleplay(roleplay_id: str) -> Optional[Type[Roleplay]]:
    """The roleplay class for ``roleplay_id``, or None if unknown or broken."""
    target = ROLEPLAYS.get(roleplay_id)
    if target is None:
        return None
    module_name, _, class_name = target.partition(":")
    try:
        cls = getattr(importlib.import_module(module_name), class_name)
    except Exception:  # noqa: BLE001 - one broken roleplay must not break the rest
        logger.exception("[ROLEPLAY_LAB] roleplay %r failed to import", roleplay_id)
        return None
    if not (isinstance(cls, type) and issubclass(cls, Roleplay)):
        logger.error("[ROLEPLAY_LAB] %s is not a Roleplay", target)
        return None
    if cls.manifest.id != roleplay_id:
        logger.error(
            "[ROLEPLAY_LAB] %s declares id %r, registered as %r",
            target,
            cls.manifest.id,
            roleplay_id,
        )
        return None
    return cls


def catalog() -> List[Dict[str, Any]]:
    """Every playable roleplay's manifest, in registry order, with its focus
    skills spelled out (``focusSkills``) and its test cases with their latest
    results (``tests``, ING-028), for the Lab's read-only Tests view."""
    from app.ingredients import cases  # the ingredients import this module

    entries = []
    for roleplay_id in ROLEPLAYS:
        cls = load_roleplay(roleplay_id)
        if cls is None:
            continue
        entry = cls.manifest.model_dump()
        try:
            entry["focusSkills"] = cases.focus_summary(cls.manifest)
            entry["tests"] = cases.summary(cls)
        except Exception:  # noqa: BLE001 - the Lab still lists a roleplay
            logger.exception("[ROLEPLAY_LAB] %s: tests unreadable", roleplay_id)
            entry["focusSkills"], entry["tests"] = [], None
        entries.append(entry)
    return entries
