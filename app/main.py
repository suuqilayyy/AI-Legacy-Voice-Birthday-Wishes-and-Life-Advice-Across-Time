import asyncio
import json
import os
import shutil
import subprocess
import sys
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from fastapi import BackgroundTasks, FastAPI, File, Form, HTTPException, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from openai import AsyncOpenAI
from pydantic import BaseModel, Field

from app.avatar_runtime import avatar_runtime
from app.voice_clone import chatterbox_available, synthesize_cloned_voice

load_dotenv(".env.local")

app = FastAPI(title="AI 遗音 (EternalBond) Digital Human Core")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

api_key = os.getenv("OPENAI_API_KEY")
base_url = os.getenv("OPENAI_BASE_URL")
text_model = os.getenv("OPENAI_TEXT_MODEL", "gpt-5.4")
tts_model = os.getenv("OPENAI_TTS_MODEL", "gpt-4o-mini-tts")
default_voice = os.getenv("OPENAI_TTS_VOICE", "alloy")
tts_provider = os.getenv("TTS_PROVIDER", "auto").lower()
windows_tts_voice = os.getenv("WINDOWS_TTS_VOICE", "")
windows_tts_rate = int(os.getenv("WINDOWS_TTS_RATE", "0"))

media_root = Path(os.getenv("MEDIA_ROOT", "generated")).resolve()
digital_human_root = media_root / "digital_humans"
digital_human_root.mkdir(parents=True, exist_ok=True)
voice_profile_root = media_root / "voice_profiles"
voice_profile_root.mkdir(parents=True, exist_ok=True)
app.mount("/media", StaticFiles(directory=str(media_root)), name="media")

sadtalker_dir = Path(os.getenv("SADTALKER_DIR", "third_party/SadTalker")).resolve()
sadtalker_python_env = os.getenv("SADTALKER_PYTHON")
sadtalker_python = str(Path(sadtalker_python_env).resolve()) if sadtalker_python_env else sys.executable
sadtalker_checkpoint_dir = Path(
    os.getenv("SADTALKER_CHECKPOINT_DIR", str(sadtalker_dir / "checkpoints"))
).resolve()
sadtalker_force_cpu = os.getenv("SADTALKER_CPU", "").lower() in {"1", "true", "yes"}

client_options: dict[str, Any] = {"api_key": api_key or "DUMMY_KEY_IF_MISSING"}
if base_url:
    client_options["base_url"] = base_url
client = AsyncOpenAI(**client_options)

jobs: dict[str, dict[str, Any]] = {}


class BlessingRequest(BaseModel):
    sender_name: str = Field(..., min_length=1, max_length=40)
    receiver_name: str = Field(..., min_length=1, max_length=40)
    occasion: str = Field(..., min_length=1, max_length=80)
    tone: str = Field(..., min_length=1, max_length=40)
    core_memories: str = Field(..., min_length=2, max_length=1600)


class SpeechRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=3000)
    voice: str = Field(default=default_voice, min_length=1, max_length=40)
    voice_profile_id: str | None = Field(default=None, max_length=64)
    language: str = Field(default="zh", min_length=2, max_length=8)


class SpeechResult(BaseModel):
    path: Path
    provider: str
    model: str
    voice: str
    voice_cloned: bool = False
    fallback_reason: str | None = None


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def public_media_url(path: Path) -> str:
    return "/media/" + path.resolve().relative_to(media_root).as_posix()


def job_path(job_id: str) -> Path:
    return digital_human_root / job_id


def voice_profile_path(profile_id: str) -> Path:
    if not profile_id or any(char not in "0123456789abcdef" for char in profile_id.lower()):
        raise ValueError("invalid voice profile id")
    return voice_profile_root / profile_id


def load_voice_profile(profile_id: str | None) -> dict[str, Any] | None:
    if not profile_id:
        return None
    try:
        metadata_path = voice_profile_path(profile_id) / "profile.json"
    except ValueError:
        return None
    if not metadata_path.exists():
        return None
    try:
        return json.loads(metadata_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None


def list_voice_profiles() -> list[dict[str, Any]]:
    profiles: list[dict[str, Any]] = []
    for metadata_path in voice_profile_root.glob("*/profile.json"):
        try:
            profile = json.loads(metadata_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        profiles.append(profile)
    return sorted(profiles, key=lambda item: item.get("created_at", ""), reverse=True)


def persist_job(job: dict[str, Any]) -> None:
    path = job_path(job["id"]) / "job.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(job, ensure_ascii=False, indent=2), encoding="utf-8")


def load_job(job_id: str) -> dict[str, Any] | None:
    if job_id in jobs:
        return jobs[job_id]

    path = job_path(job_id) / "job.json"
    if not path.exists():
        return None

    job = json.loads(path.read_text(encoding="utf-8"))
    jobs[job_id] = job
    return job


def load_latest_completed_job() -> dict[str, Any] | None:
    completed_jobs: list[dict[str, Any]] = []
    for job_file in digital_human_root.glob("*/job.json"):
        try:
            job = json.loads(job_file.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        if job.get("status") == "completed" and job.get("video_url"):
            completed_jobs.append(job)

    if not completed_jobs:
        return None

    latest = max(completed_jobs, key=lambda item: item.get("updated_at") or item.get("created_at") or "")
    jobs[latest["id"]] = latest
    return latest


def update_job(job_id: str, **updates: Any) -> dict[str, Any]:
    job = load_job(job_id)
    if job is None:
        raise RuntimeError(f"Unknown digital human job: {job_id}")

    job.update(updates)
    job["updated_at"] = utc_now()
    jobs[job_id] = job
    persist_job(job)
    return job


def append_job_log(job_id: str, line: str) -> None:
    job = load_job(job_id)
    if job is None:
        return

    logs = [*job.get("logs", []), line.strip()]
    job["logs"] = logs[-80:]
    job["updated_at"] = utc_now()
    jobs[job_id] = job
    persist_job(job)


def sadtalker_ready() -> bool:
    required = [
        sadtalker_dir / "inference.py",
        sadtalker_checkpoint_dir / "mapping_00109-model.pth.tar",
        sadtalker_checkpoint_dir / "mapping_00229-model.pth.tar",
        sadtalker_checkpoint_dir / "SadTalker_V0.0.2_256.safetensors",
    ]
    return all(path.exists() and path.stat().st_size > 1024 for path in required)


def sadtalker_face_weights_ready() -> bool:
    weights_dir = sadtalker_dir / "gfpgan" / "weights"
    required = [
        weights_dir / "alignment_WFLW_4HG.pth",
        weights_dir / "detection_Resnet50_Final.pth",
    ]
    return all(path.exists() and path.stat().st_size > 1024 for path in required)


def windows_tts_available() -> bool:
    return sys.platform == "win32" and shutil.which("powershell") is not None


def sadtalker_runtime_env() -> dict[str, str]:
    env = os.environ.copy()
    python_dir = Path(sadtalker_python).resolve().parent
    path_parts = [str(python_dir), str(python_dir / "Library" / "bin")]
    env["PATH"] = os.pathsep.join(path_parts + [env.get("PATH", "")])
    env["PYTHONIOENCODING"] = "utf-8"
    env["PYTHONUNBUFFERED"] = "1"
    env["TQDM_DISABLE"] = "1"
    return env


def ffmpeg_ready() -> bool:
    return shutil.which("ffmpeg", path=sadtalker_runtime_env().get("PATH")) is not None


async def create_blessing_text(req: BlessingRequest) -> tuple[str, int]:
    if not api_key:
        raise HTTPException(status_code=500, detail="OPENAI_API_KEY not found in .env.local")

    system_prompt = (
        "你是一个传递真实情感的代理。你只能基于用户提供的 core_memories 进行情感渲染。"
        "绝对禁止捏造任何未提及的人物、事件、时间线或物品。"
        "如果不确定如何延展，请保持克制与简短。"
        "输出必须适合被真人语气朗读，避免夸张营销语。"
    )

    user_prompt = f"""
发送者: {req.sender_name}
接收者: {req.receiver_name}
引发时刻: {req.occasion}
情感基调: {req.tone}
核心记忆: {req.core_memories}

请以上述设定和发送者的口吻，生成一段跨时空情感寄语。长度控制在 150 到 220 个中文字符之间。
"""

    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": user_prompt},
    ]

    try:
        try:
            response = await client.chat.completions.create(
                model=text_model,
                messages=messages,
                temperature=0.7,
                max_tokens=420,
            )
        except Exception as first_error:
            if "temperature" not in str(first_error).lower():
                raise
            response = await client.chat.completions.create(
                model=text_model,
                messages=messages,
                max_tokens=420,
            )

        content = response.choices[0].message.content or ""
        tokens_consumed = response.usage.total_tokens if response.usage else 0
        return content.strip(), tokens_consumed
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"OpenAI Generation Error: {exc}") from exc


async def synthesize_openai_speech_to_file(text: str, voice: str, audio_path: Path) -> None:
    if not api_key:
        raise RuntimeError("OPENAI_API_KEY not found in .env.local")

    response = await client.audio.speech.create(
        model=tts_model,
        voice=voice,
        input=text,
        response_format="mp3",
    )

    content = getattr(response, "content", None)
    if content is None and hasattr(response, "read"):
        content = response.read()
        if asyncio.iscoroutine(content):
            content = await content
    if not content:
        raise RuntimeError("OpenAI TTS returned an empty audio payload")

    audio_path.write_bytes(content)


def synthesize_windows_sapi_to_file(text: str, voice: str, audio_path: Path) -> None:
    if not windows_tts_available():
        raise RuntimeError("Windows SAPI TTS is only available on Windows with PowerShell")

    audio_path.parent.mkdir(parents=True, exist_ok=True)
    text_path = audio_path.with_suffix(".txt")
    text_path.write_text(text, encoding="utf-8")
    selected_voice = windows_tts_voice
    script = r"""
Add-Type -AssemblyName System.Speech
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
try {
  $text = Get-Content -Raw -Encoding UTF8 $env:ETERNALBOND_TTS_TEXT_FILE
  $voice = $env:ETERNALBOND_TTS_VOICE
  if ($voice) {
    try { $synth.SelectVoice($voice) } catch { Write-Warning "Voice not found: $voice. Using default voice." }
  } else {
    $zhVoice = $synth.GetInstalledVoices() |
      Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.Name -like "zh-*" } |
      Select-Object -First 1
    if ($zhVoice) {
      $synth.SelectVoice($zhVoice.VoiceInfo.Name)
    }
  }
  $rateValue = 0
  if ([int]::TryParse($env:ETERNALBOND_TTS_RATE, [ref]$rateValue)) {
    $synth.Rate = [Math]::Max(-10, [Math]::Min(10, $rateValue))
  }
  $synth.Volume = 100
  $synth.SetOutputToWaveFile($env:ETERNALBOND_TTS_OUT)
  $synth.Speak($text)
} finally {
  $synth.Dispose()
}
"""
    env = {
        **os.environ,
        "ETERNALBOND_TTS_TEXT_FILE": str(text_path),
        "ETERNALBOND_TTS_OUT": str(audio_path),
        "ETERNALBOND_TTS_VOICE": selected_voice,
        "ETERNALBOND_TTS_RATE": str(windows_tts_rate),
    }
    completed = subprocess.run(
        ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", script],
        env=env,
        capture_output=True,
        text=True,
        timeout=120,
        check=False,
    )
    if completed.returncode != 0:
        detail = (completed.stderr or completed.stdout or "").strip()
        raise RuntimeError(f"Windows SAPI TTS failed: {detail}")
    if not audio_path.exists() or audio_path.stat().st_size < 1024:
        raise RuntimeError("Windows SAPI TTS returned an empty audio file")


async def synthesize_speech_to_file(
    text: str,
    voice: str,
    output_dir: Path,
    voice_profile_id: str | None = None,
    language: str = "zh",
) -> SpeechResult:
    provider = tts_provider if tts_provider in {"auto", "openai", "windows"} else "auto"
    errors: list[str] = []

    profile = load_voice_profile(voice_profile_id)
    if voice_profile_id and profile is None:
        errors.append("声音档案不存在，已使用默认声线")
    if profile is not None:
        reference_path = voice_profile_path(profile["id"]) / profile["filename"]
        cloned_path = output_dir / "voice_cloned.wav"
        try:
            await synthesize_cloned_voice(text, reference_path, cloned_path, language)
            return SpeechResult(
                path=cloned_path,
                provider="chatterbox",
                model="Chatterbox Multilingual",
                voice=profile.get("name", "cloned-voice"),
                voice_cloned=True,
            )
        except Exception as exc:
            errors.append(f"声音克隆未应用: {exc}")

    if provider in {"auto", "openai"}:
        mp3_path = output_dir / "voice.mp3"
        try:
            await synthesize_openai_speech_to_file(text, voice, mp3_path)
            return SpeechResult(
                path=mp3_path,
                provider="openai",
                model=tts_model,
                voice=voice,
                fallback_reason="; ".join(errors) or None,
            )
        except Exception as exc:
            errors.append(f"OpenAI TTS: {exc}")
            if provider == "openai":
                raise

    if provider in {"auto", "windows"}:
        wav_path = output_dir / "voice.wav"
        try:
            await asyncio.to_thread(synthesize_windows_sapi_to_file, text, voice, wav_path)
            return SpeechResult(
                path=wav_path,
                provider="windows-sapi",
                model="System.Speech",
                voice=windows_tts_voice or "auto-zh-CN",
                fallback_reason="; ".join(errors) or None,
            )
        except Exception as exc:
            errors.append(f"Windows SAPI TTS: {exc}")

    raise RuntimeError("; ".join(errors) or "No TTS provider is available")


def latest_mp4(result_dir: Path) -> Path | None:
    videos = list(result_dir.glob("*.mp4")) + list(result_dir.glob("*/*.mp4"))
    if not videos:
        return None
    return max(videos, key=lambda item: item.stat().st_mtime)


async def run_sadtalker_job(
    job_id: str,
    source_image_path: str,
    text: str,
    voice: str,
    engine: str,
    voice_profile_id: str | None,
    language: str,
    pose_style: int,
    expression_scale: float,
    preprocess: str,
    still: bool,
    enhancer: bool,
    size: int,
) -> None:
    job_dir = job_path(job_id)
    source_image = Path(source_image_path)
    result_dir = job_dir / "sadtalker_results"
    final_video = job_dir / "digital_human.mp4"
    speech: SpeechResult | None = None

    try:
        update_job(job_id, status="synthesizing", stage="正在生成声音", progress=20)
        speech = await synthesize_speech_to_file(
            text,
            voice,
            job_dir,
            voice_profile_id=voice_profile_id,
            language=language,
        )
        update_job(
            job_id,
            status="rendering",
            stage="正在驱动数字人",
            progress=45,
            audio_url=public_media_url(speech.path),
            tts_provider=speech.provider,
            voice_cloned=speech.voice_cloned,
            voice_fallback_reason=speech.fallback_reason,
        )

        active_engine = engine
        if active_engine == "musetalk":
            try:
                await avatar_runtime.animate_musetalk(source_image, speech.path, final_video)
                update_job(
                    job_id,
                    status="completed",
                    stage="MuseTalk 数字人已生成",
                    progress=100,
                    active_engine="musetalk",
                    video_url=public_media_url(final_video),
                    audio_url=public_media_url(speech.path),
                )
                return
            except Exception as exc:
                append_job_log(job_id, f"MuseTalk failed, falling back: {exc}")
                active_engine = "sadtalker" if sadtalker_ready() else "simple"
                update_job(
                    job_id,
                    stage=f"MuseTalk 不可用，切换至 {active_engine}",
                    active_engine=active_engine,
                    engine_fallback_reason=str(exc),
                )

        if active_engine == "simple":
            await avatar_runtime.animate_simple(source_image, speech.path, final_video)
            update_job(
                job_id,
                status="completed",
                stage="兼容视频已生成（无口型同步）",
                progress=100,
                active_engine="simple",
                video_url=public_media_url(final_video),
                audio_url=public_media_url(speech.path),
            )
            return

        if not sadtalker_ready():
            raise RuntimeError(
                "SadTalker is not installed. Set SADTALKER_DIR or run scripts/setup_sadtalker.ps1."
            )

        result_dir.mkdir(parents=True, exist_ok=True)
        command = [
            sadtalker_python,
            "inference.py",
            "--driven_audio",
            str(speech.path),
            "--source_image",
            str(source_image),
            "--result_dir",
            str(result_dir),
            "--pose_style",
            str(pose_style),
            "--expression_scale",
            str(expression_scale),
            "--preprocess",
            preprocess,
            "--size",
            str(size),
            "--checkpoint_dir",
            str(sadtalker_checkpoint_dir),
        ]
        if still:
            command.append("--still")
        if enhancer:
            command.extend(["--enhancer", "gfpgan"])
        if sadtalker_force_cpu:
            command.append("--cpu")

        append_job_log(job_id, " ".join(command))
        process = await asyncio.create_subprocess_exec(
            *command,
            cwd=str(sadtalker_dir),
            env=sadtalker_runtime_env(),
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.STDOUT,
        )

        assert process.stdout is not None
        while True:
            raw_chunk = await process.stdout.read(4096)
            if not raw_chunk:
                break
            text_chunk = raw_chunk.decode("utf-8", errors="replace").replace("\r", "\n")
            for line in text_chunk.splitlines():
                line = line.strip()
                if line:
                    append_job_log(job_id, line)

        return_code = await process.wait()
        if return_code != 0:
            raise RuntimeError(f"SadTalker exited with code {return_code}")

        rendered_video = latest_mp4(result_dir)
        if rendered_video is None:
            raise RuntimeError("SadTalker finished but no mp4 file was produced")

        shutil.copyfile(rendered_video, final_video)
        update_job(
            job_id,
            status="completed",
            stage="数字人已生成",
            progress=100,
            active_engine="sadtalker",
            video_url=public_media_url(final_video),
            audio_url=public_media_url(speech.path),
        )
    except Exception as exc:
        append_job_log(job_id, str(exc))
        update_job(
            job_id,
            status="failed",
            stage="生成失败",
            progress=100,
            error=str(exc),
            audio_url=public_media_url(speech.path) if speech and speech.path.exists() else None,
        )


@app.get("/api/v1/health")
async def health():
    return {
        "status": "ok",
        "openai_configured": bool(api_key),
        "text_model": text_model,
        "tts_model": tts_model,
        "tts_provider": tts_provider,
        "windows_tts_available": windows_tts_available(),
        "ffmpeg_ready": ffmpeg_ready(),
        "sadtalker_ready": sadtalker_ready(),
        "sadtalker_face_weights_ready": sadtalker_face_weights_ready(),
        "musetalk_ready": avatar_runtime.musetalk_ready(),
        "chatterbox_ready": chatterbox_available(),
    }


@app.get("/api/v1/get_prompts")
async def get_prompts():
    return {
        "status": "success",
        "data": [
            "你最希望 Ta 在未来哪一个瞬间听到你？",
            "你们之间哪件小事最能证明这份爱真实存在？",
            "如果只能留下一句人生建议，你希望它温柔、坚定，还是幽默？",
        ],
    }


@app.post("/api/v1/generate_blessing")
async def generate_blessing(req: BlessingRequest):
    generated_text, tokens_consumed = await create_blessing_text(req)
    return {
        "status": "success",
        "data": {
            "generated_text": generated_text,
            "tokens_consumed": tokens_consumed,
            "model": text_model,
        },
    }


@app.post("/api/v1/generate_speech")
async def generate_speech(req: SpeechRequest):
    job_id = uuid.uuid4().hex
    output_dir = job_path(job_id)
    output_dir.mkdir(parents=True, exist_ok=True)

    try:
        speech = await synthesize_speech_to_file(
            req.text,
            req.voice,
            output_dir,
            voice_profile_id=req.voice_profile_id,
            language=req.language,
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"TTS Error: {exc}") from exc

    return {
        "status": "success",
        "data": {
            "job_id": job_id,
            "audio_url": public_media_url(speech.path),
            "provider": speech.provider,
            "voice": speech.voice,
            "model": speech.model,
            "voice_cloned": speech.voice_cloned,
            "fallback_reason": speech.fallback_reason,
        },
    }


@app.get("/api/v1/voice_profiles")
async def get_voice_profiles():
    return {"status": "success", "data": list_voice_profiles()}


@app.post("/api/v1/voice_profiles")
async def create_voice_profile(
    sample: UploadFile = File(...),
    name: str = Form("家人声线"),
):
    suffix = Path(sample.filename or "").suffix.lower()
    if suffix not in {".wav", ".mp3", ".m4a", ".aac", ".ogg"}:
        raise HTTPException(status_code=400, detail="声音样本需为 WAV、MP3、M4A、AAC 或 OGG")
    content = await sample.read()
    if not content:
        raise HTTPException(status_code=400, detail="声音样本为空")
    if len(content) > 30 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="声音样本不能超过 30MB")
    clean_name = name.strip()[:40] or "家人声线"
    profile_id = uuid.uuid4().hex
    directory = voice_profile_path(profile_id)
    directory.mkdir(parents=True, exist_ok=True)
    filename = f"reference{suffix}"
    sample_path = directory / filename
    sample_path.write_bytes(content)
    profile = {
        "id": profile_id,
        "name": clean_name,
        "filename": filename,
        "sample_url": public_media_url(sample_path),
        "created_at": utc_now(),
        "clone_ready": chatterbox_available(),
    }
    (directory / "profile.json").write_text(
        json.dumps(profile, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    return {"status": "success", "data": profile}


@app.delete("/api/v1/voice_profiles/{profile_id}")
async def delete_voice_profile(profile_id: str):
    try:
        directory = voice_profile_path(profile_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if not directory.exists():
        raise HTTPException(status_code=404, detail="声音档案不存在")
    shutil.rmtree(directory)
    return {"status": "success"}


@app.get("/api/v1/digital_human/config")
async def digital_human_config():
    return {
        "status": "success",
        "data": {
            "sadtalker_ready": sadtalker_ready(),
            "sadtalker_dir": str(sadtalker_dir),
            "sadtalker_python": sadtalker_python,
            "checkpoint_dir": str(sadtalker_checkpoint_dir),
            "media_root": str(media_root),
            "openai_configured": bool(api_key),
            "text_model": text_model,
            "tts_model": tts_model,
            "tts_provider": tts_provider,
            "windows_tts_available": windows_tts_available(),
            "windows_tts_voice": windows_tts_voice or "default",
            "ffmpeg_ready": ffmpeg_ready(),
            "sadtalker_face_weights_ready": sadtalker_face_weights_ready(),
            "musetalk_ready": avatar_runtime.musetalk_ready(),
            "chatterbox_ready": chatterbox_available(),
            "requested_engine": avatar_runtime.requested_engine,
            "available_engines": avatar_runtime.available_engines(sadtalker_ready()),
            "voice_profiles": list_voice_profiles(),
            "demo_resize_fallback": not sadtalker_face_weights_ready(),
            "default_voice": default_voice,
            "setup": [
                "PowerShell: scripts/setup_sadtalker.ps1",
                "macOS/Linux: bash scripts/setup_sadtalker.sh",
                "Then set SADTALKER_DIR and SADTALKER_PYTHON in .env.local.",
                "Optional MuseTalk: PowerShell scripts/setup_musetalk.ps1",
                "Optional voice clone: pip install chatterbox-tts torchaudio",
            ],
        },
    }


@app.post("/api/v1/digital_human/render")
async def render_digital_human(
    background_tasks: BackgroundTasks,
    portrait: UploadFile = File(...),
    text: str = Form(...),
    voice: str = Form(default_voice),
    engine: str = Form("auto"),
    voice_profile_id: str | None = Form(None),
    language: str = Form("zh"),
    pose_style: int = Form(0),
    expression_scale: float = Form(1.0),
    preprocess: str = Form("full"),
    still: bool = Form(True),
    enhancer: bool = Form(False),
    size: int = Form(256),
):
    clean_text = text.strip()
    if not clean_text:
        raise HTTPException(status_code=400, detail="text is required")
    if len(clean_text) > 3000:
        raise HTTPException(status_code=400, detail="text must be 3000 characters or fewer")
    if preprocess not in {"crop", "extcrop", "resize", "full", "extfull"}:
        raise HTTPException(status_code=400, detail="invalid preprocess mode")
    if size not in {256, 512}:
        raise HTTPException(status_code=400, detail="size must be 256 or 512")
    if not 0 <= pose_style < 46:
        raise HTTPException(status_code=400, detail="pose_style must be between 0 and 45")
    if not 0.2 <= expression_scale <= 2.5:
        raise HTTPException(status_code=400, detail="expression_scale must be between 0.2 and 2.5")
    try:
        active_engine = avatar_runtime.resolve_engine(engine, sadtalker_ready())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if voice_profile_id and load_voice_profile(voice_profile_id) is None:
        raise HTTPException(status_code=400, detail="声音档案不存在")

    effective_preprocess = preprocess
    if preprocess != "resize" and not sadtalker_face_weights_ready():
        effective_preprocess = "resize"

    suffix = Path(portrait.filename or "").suffix.lower()
    if suffix not in {".jpg", ".jpeg", ".png"}:
        raise HTTPException(status_code=400, detail="portrait must be a jpg, jpeg, or png image")

    content = await portrait.read()
    if not content:
        raise HTTPException(status_code=400, detail="portrait file is empty")
    if len(content) > 12 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="portrait must be smaller than 12MB")

    job_id = uuid.uuid4().hex
    output_dir = job_path(job_id)
    output_dir.mkdir(parents=True, exist_ok=True)

    source_image = output_dir / f"source_image{suffix}"
    source_image.write_bytes(content)

    job = {
        "id": job_id,
        "status": "queued",
        "stage": "等待生成",
        "progress": 5,
        "created_at": utc_now(),
        "updated_at": utc_now(),
        "source_image_url": public_media_url(source_image),
        "source_image_path": str(source_image),
        "audio_url": None,
        "video_url": None,
        "error": None,
        "logs": [],
        "requested_engine": engine,
        "active_engine": active_engine,
        "voice_cloned": False,
        "settings": {
            "voice": voice,
            "voice_profile_id": voice_profile_id,
            "language": language,
            "pose_style": pose_style,
            "expression_scale": expression_scale,
            "preprocess": effective_preprocess,
            "requested_preprocess": preprocess,
            "still": still,
            "enhancer": enhancer,
            "size": size,
        },
    }
    jobs[job_id] = job
    persist_job(job)

    background_tasks.add_task(
        run_sadtalker_job,
        job_id,
        str(source_image),
        clean_text,
        voice,
        active_engine,
        voice_profile_id,
        language,
        pose_style,
        expression_scale,
        effective_preprocess,
        still,
        enhancer,
        size,
    )

    return {"status": "success", "data": job}


@app.get("/api/v1/digital_human/latest")
async def latest_digital_human_job():
    return {"status": "success", "data": load_latest_completed_job()}


@app.get("/api/v1/digital_human/jobs/{job_id}")
async def get_digital_human_job(job_id: str):
    job = load_job(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="digital human job not found")
    return {"status": "success", "data": job}


@app.websocket("/ws/digital-human/{job_id}")
async def stream_digital_human_job(websocket: WebSocket, job_id: str):
    await websocket.accept()
    previous = ""
    try:
        while True:
            job = load_job(job_id)
            if job is None:
                await websocket.send_json({"status": "error", "detail": "digital human job not found"})
                await websocket.close(code=4404)
                return
            fingerprint = json.dumps(job, ensure_ascii=False, sort_keys=True)
            if fingerprint != previous:
                await websocket.send_json({"status": "success", "data": job})
                previous = fingerprint
            if job.get("status") in {"completed", "failed"}:
                await websocket.close(code=1000)
                return
            await asyncio.sleep(0.7)
    except WebSocketDisconnect:
        return
