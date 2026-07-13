"""Avatar engine adapter inspired by PunithVT/ai-avatar-system (MIT).

Keeps MuseTalk models alive in one JSONL worker and provides a zero-model
FFmpeg fallback.  SadTalker remains in ``app.main`` because it has a richer
set of product-facing controls in this project.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import os
import shutil
import sys
from pathlib import Path
from typing import Any


class AvatarRuntime:
    def __init__(self) -> None:
        self.requested_engine = os.getenv("AVATAR_ENGINE", "auto").strip().lower()
        self.musetalk_dir = Path(os.getenv("MUSETALK_DIR", "third_party/MuseTalk")).resolve()
        python_value = os.getenv("MUSETALK_PYTHON", "")
        self.musetalk_python = str(Path(python_value).resolve()) if python_value else sys.executable
        self.worker_script = Path(__file__).with_name("musetalk_worker.py").resolve()
        self._worker: asyncio.subprocess.Process | None = None
        self._worker_lock = asyncio.Lock()

    def musetalk_ready(self) -> bool:
        required = [
            self.musetalk_dir / "scripts" / "inference.py",
            self.musetalk_dir / "models" / "musetalkV15" / "unet.pth",
            self.musetalk_dir / "models" / "musetalkV15" / "musetalk.json",
            self.musetalk_dir / "models" / "whisper",
            self.musetalk_dir / "models" / "sd-vae",
            self.worker_script,
        ]
        return all(path.exists() for path in required)

    def ffmpeg_path(self) -> str | None:
        configured = os.getenv("FFMPEG_PATH", "").strip()
        if configured and Path(configured).exists():
            return str(Path(configured).resolve())
        system = shutil.which("ffmpeg")
        if system:
            return system
        sadtalker_python = os.getenv("SADTALKER_PYTHON", "").strip()
        if sadtalker_python:
            python_dir = Path(sadtalker_python).resolve().parent
            candidates = [
                python_dir / "Library" / "bin" / "ffmpeg.exe",
                python_dir / "Scripts" / "ffmpeg.exe",
            ]
            for candidate in candidates:
                if candidate.exists():
                    return str(candidate)
        return None

    def available_engines(self, sadtalker_is_ready: bool) -> list[dict[str, Any]]:
        return [
            {
                "id": "auto",
                "name": "智能选择",
                "ready": self.musetalk_ready() or sadtalker_is_ready,
                "description": "优先 MuseTalk，自动回退到 SadTalker 或兼容视频。",
            },
            {
                "id": "musetalk",
                "name": "MuseTalk 1.5",
                "ready": self.musetalk_ready(),
                "description": "低延迟口型同步，模型常驻后连续生成更快。",
            },
            {
                "id": "sadtalker",
                "name": "SadTalker",
                "ready": sadtalker_is_ready,
                "description": "当前本机稳定链路，适合答辩成片生成。",
            },
            {
                "id": "simple",
                "name": "兼容视频",
                "ready": self.ffmpeg_path() is not None,
                "description": "静态照片配音保底，不提供真实口型同步。",
            },
        ]

    def resolve_engine(self, requested: str, sadtalker_is_ready: bool) -> str:
        engine = (requested or self.requested_engine or "auto").strip().lower()
        if engine not in {"auto", "musetalk", "sadtalker", "simple"}:
            raise ValueError(f"Unsupported avatar engine: {engine}")
        if engine == "auto":
            if self.musetalk_ready():
                return "musetalk"
            if sadtalker_is_ready:
                return "sadtalker"
            return "simple"
        if engine == "musetalk" and not self.musetalk_ready():
            return "sadtalker" if sadtalker_is_ready else "simple"
        if engine == "sadtalker" and not sadtalker_is_ready:
            return "simple"
        return engine

    def _worker_environment(self) -> dict[str, str]:
        env = os.environ.copy()
        existing = env.get("PYTHONPATH", "")
        env["PYTHONPATH"] = str(self.musetalk_dir) + (os.pathsep + existing if existing else "")
        env["PYTHONIOENCODING"] = "utf-8"
        env["PYTHONUNBUFFERED"] = "1"
        return env

    async def _ensure_worker(self) -> asyncio.subprocess.Process:
        if self._worker is not None and self._worker.returncode is None:
            return self._worker
        if not self.musetalk_ready():
            raise RuntimeError("MuseTalk models are not ready; run scripts/setup_musetalk.ps1 first")

        process = await asyncio.create_subprocess_exec(
            self.musetalk_python,
            str(self.worker_script),
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            cwd=str(self.musetalk_dir),
            env=self._worker_environment(),
        )
        assert process.stdin is not None and process.stdout is not None
        init = {
            "unet_model_path": str(self.musetalk_dir / "models" / "musetalkV15" / "unet.pth"),
            "unet_config": str(self.musetalk_dir / "models" / "musetalkV15" / "musetalk.json"),
            "whisper_dir": str(self.musetalk_dir / "models" / "whisper"),
            "vae_type": str(self.musetalk_dir / "models" / "sd-vae"),
            "use_float16": os.getenv("MUSETALK_FLOAT16", "true").lower() in {"1", "true", "yes"},
        }
        process.stdin.write((json.dumps(init) + "\n").encode())
        await process.stdin.drain()
        try:
            ready = await asyncio.wait_for(
                process.stdout.readline(),
                timeout=float(os.getenv("MUSETALK_LOAD_TIMEOUT", "600")),
            )
        except asyncio.TimeoutError as exc:
            process.kill()
            raise RuntimeError("MuseTalk worker model loading timed out") from exc
        if ready.decode(errors="replace").strip() != "READY":
            error = (await process.stderr.read()).decode(errors="replace")
            process.kill()
            raise RuntimeError(f"MuseTalk worker failed to start: {error[-1200:]}")
        self._worker = process
        return process

    async def animate_musetalk(
        self, image_path: Path, audio_path: Path, output_path: Path
    ) -> None:
        async with self._worker_lock:
            process = await self._ensure_worker()
            assert process.stdin is not None and process.stdout is not None
            avatar_id = hashlib.md5(str(image_path.resolve()).encode()).hexdigest()
            coord_cache = self.musetalk_dir / "results" / "coords" / f"{avatar_id}.pkl"
            coord_cache.parent.mkdir(parents=True, exist_ok=True)
            payload = {
                "image": str(image_path.resolve()),
                "audio": str(audio_path.resolve()),
                "output": str(output_path.resolve()),
                "coord_cache": str(coord_cache),
            }
            try:
                process.stdin.write((json.dumps(payload) + "\n").encode())
                await process.stdin.drain()
                raw = await asyncio.wait_for(
                    process.stdout.readline(),
                    timeout=float(os.getenv("MUSETALK_INFER_TIMEOUT", "600")),
                )
            except (BrokenPipeError, ConnectionResetError, asyncio.TimeoutError) as exc:
                process.kill()
                self._worker = None
                raise RuntimeError(f"MuseTalk worker stopped during inference: {exc}") from exc
            if not raw:
                self._worker = None
                raise RuntimeError("MuseTalk worker exited before returning a result")
            result = json.loads(raw.decode())
            if result.get("status") != "ok":
                raise RuntimeError(result.get("msg", "MuseTalk inference failed"))
            if not output_path.exists():
                raise RuntimeError("MuseTalk completed without producing a video")

    async def animate_simple(
        self, image_path: Path, audio_path: Path, output_path: Path
    ) -> None:
        ffmpeg = self.ffmpeg_path()
        if ffmpeg is None:
            raise RuntimeError("FFmpeg is required for the compatible video fallback")
        command = [
            ffmpeg, "-y", "-loop", "1", "-i", str(image_path), "-i", str(audio_path),
            "-c:v", "mpeg4", "-q:v", "3", "-c:a", "aac", "-b:a", "192k",
            "-pix_fmt", "yuv420p", "-vf", "scale=720:720:force_original_aspect_ratio=decrease,"
            "pad=720:720:(ow-iw)/2:(oh-ih)/2:color=0xf4efe5", "-shortest", str(output_path),
        ]
        process = await asyncio.create_subprocess_exec(
            *command, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT
        )
        output, _ = await process.communicate()
        if process.returncode != 0 or not output_path.exists():
            detail = output.decode(errors="replace")[-1200:]
            raise RuntimeError(f"FFmpeg compatible video failed: {detail}")


avatar_runtime = AvatarRuntime()
