param(
  [string]$SadTalkerDir = "third_party/SadTalker",
  [switch]$CpuOnly,
  [switch]$FullQuality
)

$ErrorActionPreference = "Stop"
$ProjectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$TargetDir = [System.IO.Path]::GetFullPath((Join-Path $ProjectRoot $SadTalkerDir))
$VenvPython = Join-Path $TargetDir ".venv\Scripts\python.exe"
$CondaPython = Join-Path $TargetDir ".conda\python.exe"

function Download-IfMissing {
  param(
    [string]$Url,
    [string]$OutFile,
    [long]$MinBytes = 1024
  )

  $PartFile = "$OutFile.part"
  if (Test-Path $OutFile) {
    if ((Get-Item $OutFile).Length -ge $MinBytes) {
      Write-Host "Already exists: $OutFile"
      return
    } else {
      Write-Host "Incomplete file found, resuming: $OutFile"
      Move-Item -LiteralPath $OutFile -Destination $PartFile -Force
    }
  }

  New-Item -ItemType Directory -Force -Path (Split-Path $OutFile) | Out-Null
  Write-Host "Downloading $Url"

  $SystemCurl = Join-Path $env:SystemRoot "System32\curl.exe"
  if (Test-Path $SystemCurl) {
    & $SystemCurl -L --fail --retry 3 --connect-timeout 30 --continue-at - --output $PartFile $Url
    if ($LASTEXITCODE -ne 0) {
      throw "curl failed while downloading $Url"
    }
    Move-Item -LiteralPath $PartFile -Destination $OutFile -Force
  } elseif (Get-Command curl.exe -ErrorAction SilentlyContinue) {
    & curl.exe -L --fail --retry 3 --connect-timeout 30 --continue-at - --output $PartFile $Url
    if ($LASTEXITCODE -ne 0) {
      throw "curl failed while downloading $Url"
    }
    Move-Item -LiteralPath $PartFile -Destination $OutFile -Force
  } else {
    Invoke-WebRequest -Uri $Url -OutFile $OutFile
  }

  if (-not (Test-Path $OutFile) -or (Get-Item $OutFile).Length -lt $MinBytes) {
    throw "Downloaded file is incomplete: $OutFile"
  }
}

if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
  throw "git is required. Install Git for Windows, then rerun this script."
}

if (-not (Test-Path $TargetDir)) {
  New-Item -ItemType Directory -Force -Path (Split-Path $TargetDir) | Out-Null
  git clone --depth 1 https://github.com/OpenTalker/SadTalker.git $TargetDir
}

Push-Location $TargetDir
try {
  if (Test-Path $CondaPython) {
    $VenvPython = $CondaPython
  }

  if (-not (Test-Path $VenvPython)) {
    $PythonLauncher = Get-Command py -ErrorAction SilentlyContinue
    $HasPython38 = $false
    if ($PythonLauncher) {
      try {
        & py -3.8 -c "import sys" *> $null
        $HasPython38 = ($LASTEXITCODE -eq 0)
      } catch {
        $HasPython38 = $false
      }
    }

    if ($HasPython38) {
      py -3.8 -m venv .venv
    } elseif (Get-Command conda -ErrorAction SilentlyContinue) {
      conda create -y -p (Join-Path $TargetDir ".conda") python=3.8 ffmpeg
      $VenvPython = $CondaPython
    } else {
      throw "Python 3.8 was not found. Install Python 3.8 or Conda, then rerun this script."
    }
  }

  $CondaEnvDir = Split-Path $CondaPython
  $UsingCondaPython = (Test-Path $CondaPython) -and ((Resolve-Path $VenvPython).Path -eq (Resolve-Path $CondaPython).Path)
  $PipIndexArgs = @("-i", "http://mirrors.aliyun.com/pypi/simple", "--trusted-host", "mirrors.aliyun.com")
  $env:PIP_INDEX_URL = "http://mirrors.aliyun.com/pypi/simple"
  $env:PIP_TRUSTED_HOST = "mirrors.aliyun.com"
  $DepsMarker = Join-Path $TargetDir ".codex-deps-ready"
  $DepsReady = $false

  if (Test-Path $DepsMarker) {
    $DepsReady = $true
  } else {
    & $VenvPython -c "import torch, torchvision, torchaudio, cv2, yaml, safetensors, lmdb, imageio_ffmpeg, scipy, skimage"
    if ($LASTEXITCODE -eq 0) {
      $DepsReady = $true
      $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
      [System.IO.File]::WriteAllText($DepsMarker, "SadTalker dependencies are importable.`n", $utf8NoBom)
    }
  }

  if ($DepsReady) {
    Write-Host "SadTalker Python dependencies already ready."
  } else {
    & $VenvPython -m pip install @PipIndexArgs --upgrade pip setuptools wheel
    if ($LASTEXITCODE -ne 0) { throw "pip bootstrap failed." }

    if ($CpuOnly -and $UsingCondaPython) {
      conda install -y -p $CondaEnvDir pytorch==1.12.1 torchvision==0.13.1 torchaudio==0.12.1 cpuonly -c pytorch
      if ($LASTEXITCODE -ne 0) { throw "conda PyTorch install failed." }
    } elseif ($CpuOnly) {
      & $VenvPython -m pip install @PipIndexArgs torch==1.12.1 torchvision==0.13.1 torchaudio==0.12.1
      if ($LASTEXITCODE -ne 0) { throw "pip PyTorch CPU install failed." }
    } else {
      & $VenvPython -m pip install @PipIndexArgs torch==1.12.1+cu113 torchvision==0.13.1+cu113 torchaudio==0.12.1 --extra-index-url https://download.pytorch.org/whl/cu113
      if ($LASTEXITCODE -ne 0) { throw "pip PyTorch CUDA install failed." }
    }

    & $VenvPython -m pip install @PipIndexArgs cython
    if ($LASTEXITCODE -ne 0) { throw "cython install failed." }

    if ($UsingCondaPython) {
      conda install -y -p $CondaEnvDir -c conda-forge python-lmdb=1.4.1
      if ($LASTEXITCODE -ne 0) { throw "conda python-lmdb install failed." }
    }

    & $VenvPython -m pip install @PipIndexArgs -r requirements.txt
    if ($LASTEXITCODE -ne 0) { throw "SadTalker requirements install failed." }

    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($DepsMarker, "SadTalker dependencies are importable.`n", $utf8NoBom)
  }

  Download-IfMissing "https://www.modelscope.cn/models/Kedreamix/Linly-Talker/resolve/master/checkpoints/mapping_00109-model.pth.tar" (Join-Path $TargetDir "checkpoints\mapping_00109-model.pth.tar") 150000000
  Download-IfMissing "https://www.modelscope.cn/models/Kedreamix/Linly-Talker/resolve/master/checkpoints/mapping_00229-model.pth.tar" (Join-Path $TargetDir "checkpoints\mapping_00229-model.pth.tar") 150000000
  Download-IfMissing "https://www.modelscope.cn/models/Kedreamix/Linly-Talker/resolve/master/checkpoints/SadTalker_V0.0.2_256.safetensors" (Join-Path $TargetDir "checkpoints\SadTalker_V0.0.2_256.safetensors") 700000000
  Download-IfMissing "https://www.modelscope.cn/models/Kedreamix/Linly-Talker/resolve/master/gfpgan/weights/alignment_WFLW_4HG.pth" (Join-Path $TargetDir "gfpgan\weights\alignment_WFLW_4HG.pth") 180000000
  Download-IfMissing "https://www.modelscope.cn/models/Kedreamix/Linly-Talker/resolve/master/gfpgan/weights/detection_Resnet50_Final.pth" (Join-Path $TargetDir "gfpgan\weights\detection_Resnet50_Final.pth") 100000000

  if ($FullQuality) {
    Download-IfMissing "https://www.modelscope.cn/models/Kedreamix/Linly-Talker/resolve/master/checkpoints/SadTalker_V0.0.2_512.safetensors" (Join-Path $TargetDir "checkpoints\SadTalker_V0.0.2_512.safetensors") 650000000
    Download-IfMissing "https://www.modelscope.cn/models/Kedreamix/Linly-Talker/resolve/master/gfpgan/weights/GFPGANv1.4.pth" (Join-Path $TargetDir "gfpgan\weights\GFPGANv1.4.pth") 300000000
    Download-IfMissing "https://www.modelscope.cn/models/Kedreamix/Linly-Talker/resolve/master/gfpgan/weights/parsing_parsenet.pth" (Join-Path $TargetDir "gfpgan\weights\parsing_parsenet.pth") 80000000
  } else {
    Write-Host "Skipping 512/enhancer weights. Use -FullQuality after the demo if you need HD/enhanced output."
  }
} finally {
  Pop-Location
}

$EnvFile = Join-Path $ProjectRoot ".env.local"
if (-not (Test-Path $EnvFile)) {
  Copy-Item (Join-Path $ProjectRoot ".env.local.example") $EnvFile
}

$envText = Get-Content -Raw -Encoding UTF8 $EnvFile
$updates = @{
  "SADTALKER_DIR" = $TargetDir
  "SADTALKER_PYTHON" = $VenvPython
  "SADTALKER_CHECKPOINT_DIR" = (Join-Path $TargetDir "checkpoints")
  "SADTALKER_CPU" = $CpuOnly.IsPresent.ToString().ToLower()
}

foreach ($key in $updates.Keys) {
  $value = $updates[$key]
  if ($envText -match "(?m)^$key=") {
    $envText = [regex]::Replace($envText, "(?m)^$key=.*$", "$key=$value")
  } else {
    $envText = $envText.TrimEnd() + "`r`n$key=$value`r`n"
  }
}

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($EnvFile, $envText, $utf8NoBom)

if (
  -not (Get-Command ffmpeg -ErrorAction SilentlyContinue) -and
  -not (Test-Path (Join-Path (Split-Path $VenvPython) "ffmpeg.exe")) -and
  -not (Test-Path (Join-Path (Split-Path $VenvPython) "Library\bin\ffmpeg.exe"))
) {
  Write-Warning "ffmpeg was not found on PATH or in the SadTalker Python environment. Install it before rendering videos."
}

Write-Host "SadTalker is ready at $TargetDir"
Write-Host "Backend env updated in $EnvFile"
