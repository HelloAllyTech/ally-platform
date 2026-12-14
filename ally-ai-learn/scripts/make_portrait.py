"""Make a Lab roleplay's portrait: a studio headshot of its character.

    poetry run python scripts/make_portrait.py priya_exam_anxiety \\
        "A 19-year-old Indian woman from Rajasthan, slim, dark hair tied back in \\
        a simple ponytail, wearing a plain blue cotton kurta."

One image from the OpenAI image model (``gpt-image-2``, 1024x1024, quality
medium), with the description first and the house style after it, written to
``app/roleplays/<package>/portrait.webp`` at 512x512. Every portrait shares
the style, so the Lab's characters look like one set. Run by an engineer from
a working copy (the create-roleplay skill's "Make its portrait" step); it needs
``OPENAI_API_KEY``. Describe a person, never a real one, and nothing about
their story: age, region, build, hair and plain clothes are enough.

Its token usage is reported as ``roleplay_lab_portrait`` when the worker's
settings load (best-effort; never stops the portrait).
"""

from __future__ import annotations

import argparse
import base64
import io
import sys
from pathlib import Path
from typing import Any, Optional, Sequence

SERVICE = Path(__file__).resolve().parents[1]
ROLEPLAYS = SERVICE / "app" / "roleplays"
MODEL = "gpt-image-2"
SIZE = "1024x1024"
QUALITY = "medium"
OUT_PIXELS = 512
FILE = "portrait.webp"
STYLE = (
    "Professional studio headshot photograph. Head and shoulders, centred, facing the "
    "camera straight on at eye level, the top of the head near the top of the frame "
    "and the shoulders at the bottom edge. Plain seamless light-grey studio backdrop "
    "(#D9DADC), nothing else in the background. Soft, even, diffused studio lighting "
    "from the front, no harsh shadows. Calm, neutral, relaxed expression with a "
    "gentle, closed-mouth look. Natural skin texture, minimal makeup, photorealistic, "
    "85mm lens, sharp focus on the eyes. No props, no jewellery beyond small everyday "
    "items, no text, no logos, no watermark. Dignified and respectful."
)


def prompt(description: str) -> str:
    """The person first, then the house style, verbatim."""
    text = " ".join(description.split()).strip()
    if not text:
        raise ValueError("describe the person in one line")
    if not text.endswith((".", "!", "?")):
        text += "."
    return f"{text} {STYLE}"


def package_dir(package: str) -> Path:
    """``app/roleplays/<package>``; it must exist (a package, not a code)."""
    name = package.strip().strip("/").split("/")[-1]
    path = ROLEPLAYS / name
    if not (path / "__init__.py").is_file():
        raise SystemExit(
            f"No roleplay package {name!r} in app/roleplays/ "
            "(give its folder name, e.g. priya_exam_anxiety)."
        )
    return path


def to_webp(png: bytes, pixels: int = OUT_PIXELS) -> bytes:
    from PIL import Image

    with Image.open(io.BytesIO(png)) as image:
        image = image.convert("RGB").resize((pixels, pixels), Image.LANCZOS)
        out = io.BytesIO()
        image.save(out, format="WEBP", quality=85, method=6)
        return out.getvalue()


def generate(text: str, client: Any = None) -> Any:
    if client is None:
        from openai import OpenAI

        client = OpenAI()
    return client.images.generate(
        model=MODEL, prompt=text, size=SIZE, quality=QUALITY, n=1
    )


def image_bytes(response: Any) -> bytes:
    data = response.data[0]
    if getattr(data, "b64_json", None):
        return base64.b64decode(data.b64_json)
    raise RuntimeError("the image model returned no image data")


def report_usage(response: Any, package: str) -> None:
    """Best-effort usage, as every model call reports it; never raises."""
    try:
        from app.core.llm_usage.emitter import emit_ai_usage
        from app.core.llm_usage.tasks import LLMTask

        usage = getattr(response, "usage", None)
        prompt_tokens = int(getattr(usage, "input_tokens", 0) or 0)
        completion = int(getattr(usage, "output_tokens", 0) or 0)
        emit_ai_usage(
            None,
            service="llm",
            provider="openai",
            model=MODEL,
            task=LLMTask.ROLEPLAY_LAB_PORTRAIT.value,
            prompt_tokens=prompt_tokens,
            completion_tokens=completion,
            total_tokens=prompt_tokens + completion,
            metadata={"roleplayPackage": package},
        )
    except Exception:  # noqa: BLE001 - usage is best-effort
        pass


def make_portrait(
    package: str, description: str, *, client: Any = None, out: Optional[Path] = None
) -> Path:
    """Write the portrait into the package, or to ``out`` (to try a
    description without touching a roleplay)."""
    folder = package_dir(package) if out is None else None
    response = generate(prompt(description), client)
    report_usage(response, folder.name if folder else package)
    target = out if out is not None else folder / FILE
    target.write_bytes(to_webp(image_bytes(response)))
    return target


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python scripts/make_portrait.py",
        description="Make a Lab roleplay's studio-headshot portrait (portrait.webp).",
    )
    parser.add_argument("package", help="the roleplay's folder in app/roleplays/")
    parser.add_argument("description", help="one line describing the person")
    parser.add_argument(
        "--print-prompt", action="store_true", help="show the prompt only"
    )
    parser.add_argument(
        "--out", help="write here instead of the package (to try a description)"
    )
    args = parser.parse_args(argv)
    if args.print_prompt:
        print(prompt(args.description))
        return 0
    out = Path(args.out) if args.out else None
    path = make_portrait(args.package, args.description, out=out)
    print(
        f"Wrote {path} ({OUT_PIXELS}x{OUT_PIXELS}, " f"from {MODEL} {SIZE} {QUALITY})"
    )
    return 0


if __name__ == "__main__":  # pragma: no cover - a command for an engineer
    sys.path.insert(0, str(SERVICE))
    sys.exit(main())
