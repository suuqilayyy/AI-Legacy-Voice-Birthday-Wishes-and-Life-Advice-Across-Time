#!/usr/bin/env bash
set -euo pipefail

SADTALKER_DIR="${1:-third_party/SadTalker}"
PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TARGET_DIR="$(python - <<PY
from pathlib import Path
print(Path("$PROJECT_ROOT", "$SADTALKER_DIR").resolve())
PY
)"

if ! command -v git >/dev/null 2>&1; then
  echo "git is required." >&2
  exit 1
fi

if [ ! -d "$TARGET_DIR" ]; then
  mkdir -p "$(dirname "$TARGET_DIR")"
  git clone --depth 1 https://github.com/OpenTalker/SadTalker.git "$TARGET_DIR"
fi

cd "$TARGET_DIR"
python3.8 -m venv .venv || python3 -m venv .venv
. .venv/bin/activate
python -m pip install --upgrade pip setuptools wheel
python -m pip install torch==1.12.1+cu113 torchvision==0.13.1+cu113 torchaudio==0.12.1 --extra-index-url https://download.pytorch.org/whl/cu113
python -m pip install -r requirements.txt

mkdir -p checkpoints gfpgan/weights
download_if_missing() {
  local url="$1"
  local out="$2"
  if [ -f "$out" ]; then
    echo "Already exists: $out"
  else
    curl -L "$url" -o "$out"
  fi
}

download_if_missing "https://github.com/OpenTalker/SadTalker/releases/download/v0.0.2-rc/mapping_00109-model.pth.tar" "checkpoints/mapping_00109-model.pth.tar"
download_if_missing "https://github.com/OpenTalker/SadTalker/releases/download/v0.0.2-rc/mapping_00229-model.pth.tar" "checkpoints/mapping_00229-model.pth.tar"
download_if_missing "https://github.com/OpenTalker/SadTalker/releases/download/v0.0.2-rc/SadTalker_V0.0.2_256.safetensors" "checkpoints/SadTalker_V0.0.2_256.safetensors"
download_if_missing "https://github.com/OpenTalker/SadTalker/releases/download/v0.0.2-rc/SadTalker_V0.0.2_512.safetensors" "checkpoints/SadTalker_V0.0.2_512.safetensors"
download_if_missing "https://github.com/xinntao/facexlib/releases/download/v0.1.0/alignment_WFLW_4HG.pth" "gfpgan/weights/alignment_WFLW_4HG.pth"
download_if_missing "https://github.com/xinntao/facexlib/releases/download/v0.1.0/detection_Resnet50_Final.pth" "gfpgan/weights/detection_Resnet50_Final.pth"
download_if_missing "https://github.com/TencentARC/GFPGAN/releases/download/v1.3.0/GFPGANv1.4.pth" "gfpgan/weights/GFPGANv1.4.pth"
download_if_missing "https://github.com/xinntao/facexlib/releases/download/v0.2.2/parsing_parsenet.pth" "gfpgan/weights/parsing_parsenet.pth"

ENV_FILE="$PROJECT_ROOT/.env.local"
if [ ! -f "$ENV_FILE" ]; then
  cp "$PROJECT_ROOT/.env.local.example" "$ENV_FILE"
fi

python - <<PY
from pathlib import Path
env_file = Path("$ENV_FILE")
updates = {
    "SADTALKER_DIR": "$TARGET_DIR",
    "SADTALKER_PYTHON": str(Path("$TARGET_DIR", ".venv/bin/python")),
    "SADTALKER_CHECKPOINT_DIR": str(Path("$TARGET_DIR", "checkpoints")),
}
text = env_file.read_text(encoding="utf-8")
for key, value in updates.items():
    lines = text.splitlines()
    for i, line in enumerate(lines):
        if line.startswith(key + "="):
            lines[i] = f"{key}={value}"
            break
    else:
        lines.append(f"{key}={value}")
    text = "\n".join(lines) + "\n"
env_file.write_text(text, encoding="utf-8")
PY

if ! command -v ffmpeg >/dev/null 2>&1; then
  echo "Warning: ffmpeg was not found on PATH. Install it before rendering videos." >&2
fi

echo "SadTalker is ready at $TARGET_DIR"
