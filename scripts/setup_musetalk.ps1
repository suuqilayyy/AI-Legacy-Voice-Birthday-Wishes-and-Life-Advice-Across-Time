param(
  [string]$Python = "python",
  [string]$Target = "third_party/MuseTalk"
)

$ErrorActionPreference = "Stop"
$ProjectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$MuseTalkDir = Join-Path $ProjectRoot $Target

Write-Host "EternalBond · MuseTalk 1.5 setup" -ForegroundColor Cyan
Write-Host "Target: $MuseTalkDir"

if (Test-Path (Join-Path $MuseTalkDir ".git")) {
  git -C $MuseTalkDir pull --ff-only
} else {
  New-Item -ItemType Directory -Force -Path (Split-Path $MuseTalkDir) | Out-Null
  git clone https://github.com/TMElyralab/MuseTalk.git $MuseTalkDir
}

& $Python -m pip install `
  "diffusers==0.32.2" "accelerate==0.28.0" "transformers==4.39.2" `
  "opencv-python==4.9.0.80" "soundfile==0.12.1" "librosa==0.11.0" `
  "einops==0.8.1" omegaconf pyyaml imageio "imageio[ffmpeg]" `
  ffmpeg-python "moviepy<2" mediapipe face-alignment safetensors timm `
  huggingface-hub gdown

& $Python -c "import torch; print('Torch:', torch.__version__, 'CUDA:', torch.cuda.is_available())"

$DownloadScript = @'
from huggingface_hub import snapshot_download
from pathlib import Path
import sys

root = Path(sys.argv[1]) / "models"
root.mkdir(parents=True, exist_ok=True)
snapshot_download("TMElyralab/MuseTalk", local_dir=root, ignore_patterns=["*.md", "*.txt", "*.gitattributes"])
snapshot_download("openai/whisper-tiny", local_dir=root / "whisper", ignore_patterns=["*.md", "*.gitattributes", "flax_model*", "tf_model*"])
snapshot_download("stabilityai/sd-vae-ft-mse", local_dir=root / "sd-vae", ignore_patterns=["*.md", "*.gitattributes"])
'@

$DownloadScript | & $Python - $MuseTalkDir

$Required = @(
  "scripts/inference.py",
  "models/musetalkV15/unet.pth",
  "models/musetalkV15/musetalk.json",
  "models/whisper",
  "models/sd-vae"
)
$Missing = $Required | Where-Object { -not (Test-Path (Join-Path $MuseTalkDir $_)) }
if ($Missing) {
  throw "MuseTalk setup incomplete. Missing: $($Missing -join ', ')"
}

Write-Host "MuseTalk is ready. Set AVATAR_ENGINE=auto or musetalk and restart the backend." -ForegroundColor Green
