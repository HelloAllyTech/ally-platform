"""Ears and voice for a Lab roleplay: the kit a roleplay may use, never must.

A roleplay names its voice with a :class:`VoiceSpec`; this module turns it into
STT and TTS clients with the platform's own provider factories (``app/stt``,
``app/tts``), so every provider the roleplay worker supports works here.
Language codes and turn detection are the guide worker's, reused as they are:
both are about a language, not about the guide.

Staff can choose another voice for a roleplay in the Lab; ally-be sends it in
the dispatch and :func:`with_voice` puts it in place of the default, keeping
the character's gender.
"""

from __future__ import annotations

import copy
from dataclasses import dataclass, field, replace
from typing import Any, Dict, Literal, Optional, Tuple

from app.core.guide.session import provider_language_code
from app.core.guide.speech import default_stt_config
from app.core.guide.speech import resolve_turn_detection as _resolve_turn_detection
from app.core.logger import get_logger

logger = get_logger(__name__)


@dataclass(frozen=True)
class VoiceSpec:
    """How a character sounds. ``tts``/``stt`` are full provider configs
    (``{"provider": ..., "config": {...}}``) when the default is not wanted."""

    gender: Literal["female", "male"]
    #: Google Chirp 3 HD speaker for the default voice (Aoede, Kore, Puck…).
    google_speaker: str = "Aoede"
    tts: Optional[Dict[str, Any]] = field(default=None)
    stt: Optional[Dict[str, Any]] = field(default=None)


@dataclass(frozen=True)
class LabVoice:
    language_code: str
    gender: Literal["female", "male"]
    stt_config: Dict[str, Any]
    tts_config: Dict[str, Any]

    @property
    def stt_meta(self) -> Tuple[str, str]:
        inner = self.stt_config.get("config") or {}
        return (
            str(self.stt_config.get("provider") or "unknown"),
            str(inner.get("model") or "unknown"),
        )

    @property
    def tts_meta(self) -> Tuple[str, str]:
        inner = self.tts_config.get("config") or {}
        model = (
            inner.get("voice_name")
            or inner.get("model")
            or inner.get("model_name")
            or inner.get("voice_id")
            or "unknown"
        )
        return str(self.tts_config.get("provider") or "unknown"), str(model)


def resolve_voice(spec: VoiceSpec, language: Optional[str]) -> LabVoice:
    code = provider_language_code(language)
    tts = spec.tts or {
        "provider": "google",
        "config": {
            "voice_name": f"{code}-Chirp3-HD-{spec.google_speaker}",
            "model_name": "chirp_3",
        },
    }
    return LabVoice(
        language_code=code,
        gender=spec.gender,
        stt_config=spec.stt or default_stt_config(),
        tts_config=tts,
    )


def with_voice(spec: VoiceSpec, provider: str, config: Dict[str, Any]) -> VoiceSpec:
    """``spec`` speaking in another voice: a provider and its config, as
    ally-be's voice catalog keeps them. The gender stays the character's."""
    return replace(
        spec, tts={"provider": provider.lower(), "config": copy.deepcopy(config)}
    )


def describe_voice(spec: VoiceSpec, language: Optional[str]) -> Dict[str, str]:
    """``{"name", "provider"}`` of the voice ``spec`` speaks ``language`` in,
    for people to read: the provider's own voice name
    (``en-IN-Chirp3-HD-Leda``)."""
    provider, name = resolve_voice(spec, language).tts_meta
    return {"name": name, "provider": provider}


def build_stt_client(voice: LabVoice):
    """The STT client; the platform default if the configured one fails."""
    from app.stt import create_stt_client

    try:
        return create_stt_client(
            stt_config=copy.deepcopy(voice.stt_config),
            language_code=voice.language_code,
        )
    except Exception as exc:  # noqa: BLE001 - fall back rather than fail the join
        logger.warning("[ROLEPLAY_LAB] STT config failed (%s); using the default", exc)
        return create_stt_client(language_code=voice.language_code)


def build_tts_client(voice: LabVoice):
    from app.tts import Gender, create_tts_client

    return create_tts_client(
        tts_config=copy.deepcopy(voice.tts_config),
        language_code=voice.language_code,
        gender=Gender.FEMALE if voice.gender == "female" else Gender.MALE,
    )


def resolve_turn_detection(language: Optional[str], vad: Any):
    """``(turn_detection, endpointing kwargs)``: semantic end-of-utterance for
    English and Hindi, VAD otherwise. Always hands-free in the Lab."""
    return _resolve_turn_detection(language, "hands_free", vad)
