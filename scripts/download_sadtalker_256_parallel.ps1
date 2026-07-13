param(
  [string]$TargetFile = "third_party/SadTalker/checkpoints/SadTalker_V0.0.2_256.safetensors",
  [string]$Url = "https://github.com/OpenTalker/SadTalker/releases/download/v0.0.2-rc/SadTalker_V0.0.2_256.safetensors",
  [long]$TotalBytes = 725066984,
  [long]$ChunkBytes = 16777216,
  [int]$MaxParallel = 3,
  [int]$MaxRounds = 12
)

$ErrorActionPreference = "Stop"
$ProjectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$TargetPath = [System.IO.Path]::GetFullPath((Join-Path $ProjectRoot $TargetFile))
$TargetDir = Split-Path $TargetPath
$ChunkDir = "$TargetPath.chunks"
$Curl = Join-Path $env:SystemRoot "System32\curl.exe"

if (-not (Test-Path $Curl)) {
  $Curl = (Get-Command curl.exe -ErrorAction Stop).Source
}

New-Item -ItemType Directory -Force -Path $TargetDir | Out-Null
New-Item -ItemType Directory -Force -Path $ChunkDir | Out-Null

$ExistingBytes = 0
if (Test-Path $TargetPath) {
  $ExistingBytes = (Get-Item $TargetPath).Length
}

if ($ExistingBytes -ge $TotalBytes) {
  Write-Host "Already complete: $TargetPath"
  exit 0
}

Write-Host "Keeping existing prefix bytes: $ExistingBytes / $TotalBytes"

$chunks = @()
for ($start = $ExistingBytes; $start -lt $TotalBytes; $start += $ChunkBytes) {
  $end = [Math]::Min($start + $ChunkBytes - 1, $TotalBytes - 1)
  $part = Join-Path $ChunkDir ("chunk_{0}_{1}.bin" -f $start, $end)
  $expected = $end - $start + 1
  $chunks += [PSCustomObject]@{
    Start = $start
    End = $end
    Path = $part
    Expected = $expected
  }
}

function Test-ChunkComplete {
  param([object]$Chunk)
  return (Test-Path $Chunk.Path) -and ((Get-Item $Chunk.Path).Length -eq $Chunk.Expected)
}

for ($round = 1; $round -le $MaxRounds; $round++) {
  $pending = @($chunks | Where-Object { -not (Test-ChunkComplete $_) })
  if ($pending.Count -eq 0) {
    break
  }

  Write-Host "Download round $round/$MaxRounds, pending chunks: $($pending.Count)"
  $active = @()

  foreach ($chunk in $pending) {
    while ($active.Count -ge $MaxParallel) {
      $finished = @($active | Where-Object { $_.Process.HasExited })
      foreach ($item in $finished) {
        if ($item.Process.ExitCode -ne 0 -or -not (Test-ChunkComplete $item.Chunk)) {
          Write-Warning "Chunk failed, will retry later: $($item.Chunk.Start)-$($item.Chunk.End), exit=$($item.Process.ExitCode)"
          Remove-Item -LiteralPath $item.Chunk.Path -Force -ErrorAction SilentlyContinue
        }
      }
      $active = @($active | Where-Object { -not $_.Process.HasExited })
      Start-Sleep -Seconds 1
    }

    Remove-Item -LiteralPath $chunk.Path -Force -ErrorAction SilentlyContinue
    $range = "$($chunk.Start)-$($chunk.End)"
    Write-Host "Starting chunk $range"
    $proc = Start-Process -FilePath $Curl -ArgumentList @(
      "-L",
      "--http1.1",
      "--fail",
      "--retry",
      "5",
      "--retry-all-errors",
      "--retry-delay",
      "2",
      "--connect-timeout",
      "45",
      "--max-time",
      "900",
      "--range",
      $range,
      "--output",
      $chunk.Path,
      $Url
    ) -PassThru -WindowStyle Hidden
    $active += [PSCustomObject]@{ Process = $proc; Chunk = $chunk }
  }

  while ($active.Count -gt 0) {
    $finished = @($active | Where-Object { $_.Process.HasExited })
    foreach ($item in $finished) {
      if ($item.Process.ExitCode -ne 0 -or -not (Test-ChunkComplete $item.Chunk)) {
        Write-Warning "Chunk failed, will retry later: $($item.Chunk.Start)-$($item.Chunk.End), exit=$($item.Process.ExitCode)"
        Remove-Item -LiteralPath $item.Chunk.Path -Force -ErrorAction SilentlyContinue
      }
    }
    $active = @($active | Where-Object { -not $_.Process.HasExited })
    Start-Sleep -Seconds 1
  }
}

foreach ($chunk in $chunks) {
  if (-not (Test-Path $chunk.Path)) {
    throw "Missing chunk: $($chunk.Path)"
  }
  $length = (Get-Item $chunk.Path).Length
  if ($length -ne $chunk.Expected) {
    throw "Incomplete chunk $($chunk.Path): $length / $($chunk.Expected)"
  }
}

$TempPath = "$TargetPath.parallel"
Remove-Item -LiteralPath $TempPath -Force -ErrorAction SilentlyContinue

$outStream = [System.IO.File]::Open($TempPath, [System.IO.FileMode]::CreateNew, [System.IO.FileAccess]::Write)
try {
  if ($ExistingBytes -gt 0) {
    $prefixStream = [System.IO.File]::OpenRead($TargetPath)
    try {
      $prefixStream.CopyTo($outStream)
    } finally {
      $prefixStream.Dispose()
    }
  }

  foreach ($chunk in $chunks) {
    $chunkStream = [System.IO.File]::OpenRead($chunk.Path)
    try {
      $chunkStream.CopyTo($outStream)
    } finally {
      $chunkStream.Dispose()
    }
  }
} finally {
  $outStream.Dispose()
}

$finalLength = (Get-Item $TempPath).Length
if ($finalLength -ne $TotalBytes) {
  throw "Combined file has wrong size: $finalLength / $TotalBytes"
}

Move-Item -LiteralPath $TempPath -Destination $TargetPath -Force
Write-Host "Completed: $TargetPath"
