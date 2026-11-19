# Nightly logical backup of the database configured in .env (Supabase or local).
#
#   powershell -ExecutionPolicy Bypass -File scripts\backup-db.ps1
#
# Uses a throwaway postgres:18-alpine container, so no local PostgreSQL client
# is required. Keeps the newest 14 dumps in .\backups.

param(
  [string]$EnvFile = (Join-Path $PSScriptRoot '..\.env'),
  [string]$OutDir = (Join-Path $PSScriptRoot '..\backups'),
  [int]$Keep = 14
)

$ErrorActionPreference = 'Stop'

$EnvFile = (Resolve-Path $EnvFile).Path
$line = Get-Content $EnvFile | Where-Object { $_ -match '^\s*DATABASE_URL\s*=' } | Select-Object -First 1
if (-not $line) { throw "DATABASE_URL not found in $EnvFile" }

$dbUrl = ($line -split '=', 2)[1].Trim().Trim('"').Trim("'")
if (-not $dbUrl) { throw "DATABASE_URL is empty in $EnvFile" }

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$OutDir = (Resolve-Path $OutDir).Path

$stamp = Get-Date -Format 'yyyy-MM-dd-HHmm'
$name = "backup-$stamp.sql"
$inner = 'pg_dump "$PGURL" --no-owner --no-acl -f /backups/' + $name

Write-Host "Dumping database to $OutDir\$name ..."
docker run --rm --mount "type=bind,source=$OutDir,target=/backups" -e "PGURL=$dbUrl" postgres:18-alpine sh -c $inner
if ($LASTEXITCODE -ne 0) { throw "pg_dump failed (exit $LASTEXITCODE)" }

$file = Join-Path $OutDir $name
if (-not (Test-Path $file) -or (Get-Item $file).Length -lt 1024) {
  throw "Backup looks incomplete: $file"
}

Get-ChildItem $OutDir -Filter 'backup-*.sql' |
  Sort-Object LastWriteTime -Descending |
  Select-Object -Skip $Keep |
  Remove-Item -Force

Write-Host "Backup complete: $file ($([math]::Round((Get-Item $file).Length / 1MB, 2)) MB)"
