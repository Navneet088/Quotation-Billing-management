# Clean all QuoteBill business data from the database in .env (Supabase by default).
#
#   powershell -ExecutionPolicy Bypass -File scripts\clean-supabase-data.ps1
#
# What it does:
#   1. Shows which database will be cleaned (host + database, never the password).
#   2. Asks you to type CLEAN.
#   3. Takes a full pg_dump backup into .\backups (unless -SkipBackup).
#   4. Runs backend\prisma\clean-business-data.sql.
#
# Keeps: User (login), Business, CompanyProfile, AppSettings, QuotationTemplate.
# Deletes: customers, suppliers, products, quotations, invoices, expenses, etc.
#
# Options:
#   -Yes          confirmation skip karo (CI / scripted use)
#   -SkipBackup   backup mat lo (NOT recommended)
#   -EnvFile      dusri .env file, e.g. backend\.env for the local database
#
# Requires Docker Desktop (same as scripts\backup-db.ps1).

param(
  [string]$EnvFile = (Join-Path $PSScriptRoot '..\.env'),
  [string]$SqlFile = (Join-Path $PSScriptRoot '..\backend\prisma\clean-business-data.sql'),
  [switch]$SkipBackup,
  [switch]$Yes
)

$ErrorActionPreference = 'Stop'

$EnvFile = (Resolve-Path $EnvFile).Path
$SqlFile = (Resolve-Path $SqlFile).Path

$line = Get-Content $EnvFile | Where-Object { $_ -match '^\s*DATABASE_URL\s*=' } | Select-Object -First 1
if (-not $line) { throw "DATABASE_URL not found in $EnvFile" }

$dbUrl = ($line -split '=', 2)[1].Trim().Trim('"').Trim("'")
if (-not $dbUrl) { throw "DATABASE_URL is empty in $EnvFile" }

try {
  $uri = [Uri]$dbUrl
  $target = "$($uri.Host)$($uri.AbsolutePath)"
} catch {
  $target = '(could not parse host)'
}

Write-Host ""
Write-Host "Target database : $target" -ForegroundColor Cyan
Write-Host "SQL file        : $SqlFile" -ForegroundColor Cyan
Write-Host ""

if (-not $Yes) {
  Write-Host "Yeh customers, products, quotations, invoices, expenses - sab permanently delete karega." -ForegroundColor Yellow
  Write-Host "Login aur company settings safe rahenge." -ForegroundColor Yellow
  $answer = Read-Host "Continue karne ke liye CLEAN type karein"
  if ($answer -cne 'CLEAN') {
    Write-Host "Cancelled. Kuch delete nahi hua." -ForegroundColor DarkGray
    exit 0
  }
}

if (-not $SkipBackup) {
  Write-Host ""
  Write-Host "Step 1/2 - backup le rahe hain..." -ForegroundColor Cyan
  & (Join-Path $PSScriptRoot 'backup-db.ps1') -EnvFile $EnvFile
  if ($LASTEXITCODE -ne 0) {
    throw "Backup failed (exit $LASTEXITCODE). Cleanup aborted."
  }
}

$sqlDir = Split-Path $SqlFile -Parent
$sqlName = Split-Path $SqlFile -Leaf

# Single-quoted string: PowerShell $PGURL ko expand nahi karega, container karega.
$inner = 'psql "$PGURL" -v ON_ERROR_STOP=1 -f /sql/' + $sqlName

Write-Host ""
Write-Host "Step 2/2 - cleanup SQL chala rahe hain..." -ForegroundColor Cyan
docker run --rm --mount "type=bind,source=$sqlDir,target=/sql,readonly" -e "PGURL=$dbUrl" postgres:18-alpine sh -c $inner

if ($LASTEXITCODE -ne 0) {
  throw "Cleanup failed (exit $LASTEXITCODE). Database unchanged because the SQL runs in one transaction."
}

Write-Host ""
Write-Host "Done. Business data clean hai; login/company settings intact hain." -ForegroundColor Green
Write-Host "Ab app par hard refresh (Ctrl+Shift+R) karein." -ForegroundColor Green
