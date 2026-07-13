"""Optional zero-shot voice cloning through Chatterbox Multilingual TTS.

The dependency is loaded lazily so the default EternalBond installation stays
lightweight. This adapter follows the Chatterbox integration pattern from
PunithVT/ai-avatar-system (MIT).
"""

from __future__ import annotations

import asyncio
import importlib.util
from pathlib import Path
from typing import Any


_model: Any | None = None
_model_lock = asyncio.Lock()


def chatterbox_available() -> bool:
    return (
        importlib.util.find_spec("chatterbox") is not None
        and importlib.util.find_spec("torch") is not None
        and importlib.util.find_spec("torchaudio") is not None
    )


async def _load_model() -> Any:
    global _model
    if _model is not None:
        return _model
    async with _model_lock:
        if _model is not None:
            return _model
        if not chatterbox_available():
            raise RuntimeError("Chatterbox is not installed")
        import torch
        from chatterbox.mtl_tts import ChatterboxMultilingualTTS

        device = "cuda" if torch.cuda.is_available() else "cpu"
        _model = await asyncio.to_thread(ChatterboxMultilingualTTS.from_pretrained, device=device)
        return _model


async def synthesize_cloned_voice(
    text: str,
    speaker_wav: Path,
    output_path: Path,
    language: str = "zh",
) -> None:
    if not speaker_wav.exists():
        raise RuntimeError("Voice reference sample does not exist")
    model = await _load_model()
    import torchaudio

    wave = await asyncio.to_thread(
        model.generate,
        text,
        language_id=language,
        audio_prompt_path=str(speaker_wav),
    )
    output_path.parent.mkdir(parents=True, exist_ok=True)
    await asyncio.to_thread(torchaudio.save, str(output_path), wave, model.sr)
    if not output_path.exists() or output_path.stat().st_size < 1024:
        raise RuntimeError("Chatterbox returned an empty audio file")
