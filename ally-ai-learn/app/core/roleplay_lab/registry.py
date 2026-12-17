"""Which roleplays the Lab can play.

One line per roleplay: its id → ``module:Class``. Listing a roleplay here is
the deliberate act that publishes it to the admin Roleplay Lab tab; a package
under ``app/roleplays/`` that is not listed is never loaded. Roleplays are
imported only when asked for, so one with a broken import cannot take the
others (or the worker) down.

Each roleplay also has a code in its manifest (``LAB-001``, ``LAB-002``…): give
a new roleplay the next free number. Codes are never reused, and a test checks
that no two roleplays here share one.

A roleplay's package may hold a ``portrait.webp`` (512x512) of its character,
shown in the Lab's call; the router serves it (:func:`portrait_file`).
"""

from __future__ import annotations

import importlib
from pathlib import Path
from typing import Any, Dict, List, Optional, Type

from app.core.logger import get_logger
from app.core.roleplay_lab.contract import Roleplay

logger = get_logger(__name__)

#: The character's portrait, beside the roleplay's code in its package.
PORTRAIT_FILE = "portrait.webp"

ROLEPLAYS: Dict[str, str] = {
    "priya-exam-anxiety": "app.roleplays.priya_exam_anxiety:PriyaExamAnxiety",
    "arjun-laid-off": "app.roleplays.arjun_laid_off:ArjunLaidOff",
    "meera-caregiver": "app.roleplays.meera_caregiver:MeeraCaregiver",
    "kabir-asking-for-a-friend": (
        "app.roleplays.kabir_asking_for_a_friend:KabirAskingForAFriend"
    ),
    "ramesh-angry-caller": "app.roleplays.ramesh_angry_caller:RameshAngryCaller",
    "fatima-new-mother": "app.roleplays.fatima_new_mother:FatimaNewMother",
    "sunita-many-threads": "app.roleplays.sunita_many_threads:SunitaManyThreads",
    "vikram-few-words": "app.roleplays.vikram_few_words:VikramFewWords",
    "lakshmi-just-tell-me": "app.roleplays.lakshmi_just_tell_me:LakshmiJustTellMe",
}


def load_roleplay(roleplay_id: str) -> Optional[Type[Roleplay]]:
    """The roleplay class for ``roleplay_id``, or None if unknown or broken.
    A roleplay not listed here may be one published from the Lab's Build tab,
    loaded from ally-be (``bundles.py``)."""
    target = ROLEPLAYS.get(roleplay_id)
    if target is None:
        return _published(roleplay_id)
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


def _published(roleplay_id: str) -> Optional[Type[Roleplay]]:
    from app.core.roleplay_lab import bundles

    return bundles.load(roleplay_id, Roleplay)


def published_ids() -> List[str]:
    """The roleplays published from the Build tab, after the built-in ones."""
    from app.core.roleplay_lab import bundles

    return [i for i in bundles.published_index() if i not in ROLEPLAYS]


def portrait_file(roleplay_cls: Type[Roleplay]) -> Optional[Path]:
    """The roleplay's portrait, or None if its package has none."""
    module = importlib.import_module(roleplay_cls.__module__)
    path = Path(module.__file__ or "").resolve().parent / PORTRAIT_FILE
    return path if path.is_file() else None


def default_voice(roleplay_cls: Type[Roleplay]) -> Optional[Dict[str, str]]:
    """``{"name", "provider"}`` of the voice the roleplay speaks in when staff
    have chosen none, in its default language; None if it names no voice."""
    from app.core.roleplay_lab.speech import VoiceSpec, describe_voice

    voice = getattr(roleplay_cls, "VOICE", None)
    if not isinstance(voice, VoiceSpec):
        return None
    return describe_voice(voice, roleplay_cls.manifest.languages[0])


def catalog() -> List[Dict[str, Any]]:
    """Every playable roleplay's manifest, in registry order, with its focus
    skills spelled out (``focusSkills``), its test cases with their latest
    results (``tests``, ING-028, with the standard checks, ING-036), its
    release scorecard (``scorecard``) and story stamp (``story``, ING-037),
    whether it has a portrait (``portrait``) and its default ``voice``, for the
    Lab."""
    from app.core.roleplay_lab import scorecard, stamps, story
    from app.ingredients import cases  # the ingredients import this module

    entries = []
    built_in = list(ROLEPLAYS)
    for roleplay_id in built_in + published_ids():
        cls = load_roleplay(roleplay_id)
        if cls is None:
            continue
        entry = cls.manifest.model_dump()
        # Built in (this repository) or published from the Build tab.
        entry["source"] = "code" if roleplay_id in built_in else "build"
        entry["portrait"] = portrait_file(cls) is not None
        entry["voice"] = default_voice(cls)
        try:
            entry["focusSkills"] = cases.focus_summary(cls.manifest)
            entry["tests"] = cases.summary(cls)
            if entry["tests"] and stamps.published(cls):
                # A published roleplay keeps the results it was published with.
                entry["tests"]["current"] = stamps.stamp_current(
                    cls, (cases.load_results(cls) or {}).get("fingerprint")
                )
        except Exception:  # noqa: BLE001 - the Lab still lists a roleplay
            logger.exception("[ROLEPLAY_LAB] %s: tests unreadable", roleplay_id)
            entry["focusSkills"], entry["tests"] = [], None
        try:
            entry["scorecard"] = scorecard.summary(cls)
            entry["story"] = story.summary(cls)
        except Exception:  # noqa: BLE001 - the release gate reads it as missing
            logger.exception("[ROLEPLAY_LAB] %s: scorecard unreadable", roleplay_id)
            entry["scorecard"], entry["story"] = None, None
        entries.append(entry)
    return entries
