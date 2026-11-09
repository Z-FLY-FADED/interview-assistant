param([string]$Model = 'Systran/faster-whisper-base')
$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$envDir = Join-Path $project '.venv'
& py -3.13 -m venv $envDir
if ($LASTEXITCODE -ne 0) { throw 'Python 3.13 is required. Install from python.org.' }
$pythonExe = Join-Path $envDir 'Scripts\python.exe'
& $pythonExe -m pip install -r (Join-Path $PSScriptRoot 'requirements-lock.txt')
if ($LASTEXITCODE -ne 0) { throw 'Speech dependencies installation failed.' }
$modelDir = Join-Path $project 'models\whisper-base'
& $pythonExe -c 'import sys; from huggingface_hub import snapshot_download; snapshot_download(repo_id=sys.argv[1],local_dir=sys.argv[2])' $Model $modelDir
if ($LASTEXITCODE -ne 0) { throw 'Model download failed. Retry or select an existing local CTranslate2 Whisper model.' }
Write-Host "Python: $pythonExe"
Write-Host "Model: $modelDir"
