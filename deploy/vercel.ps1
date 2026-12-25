# Publishes Postmortem to Vercel: signs in (the first time), creates and links the project, runs the
# tests, builds .vercel/output with scripts/build-vercel.ts and uploads it as the production version.
#
#   powershell -ExecutionPolicy Bypass -File deploy\vercel.ps1
#
# Signing in happens in your browser: the script prints a Vercel link, you open it and confirm the code.
# No password or token is typed here. -Site is the address printed on every picture and in the bookmark:
# change it together with the project's domain on Vercel. From .env only PROMO_HANDLE, PROMO_CHALLENGE,
# REPO_URL, YEAR, SHOWCASE_TZ and the WALLET_* addresses are used.
param(
  [string]$Site = 'https://xpostmortem.vercel.app',
  [string]$Project = 'xpostmortem'
)
# Not 'Stop': Windows PowerShell 5.1 turns a program's ordinary stderr output into errors.
# Every step's exit code is checked instead.
$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
# Node from ..\tools\node-*, for a computer where it is unpacked next to the project and not installed.
$node = Get-ChildItem (Join-Path $root '..\tools') -Directory -Filter 'node-*' -ErrorAction SilentlyContinue | Select-Object -Last 1
if ($node) { $env:Path = "$($node.FullName);" + $env:Path }
# Vercel's program lives in this folder, apart from the site's own packages.
$vercel = Join-Path $PSScriptRoot 'node_modules\.bin\vercel.cmd'

function Stop-Deploy([string]$Why) {
  Write-Host $Why -ForegroundColor Red
  exit 1
}
function Invoke-Vercel {
  & $vercel @args --non-interactive
  if ($LASTEXITCODE) { Stop-Deploy "vercel $($args -join ' ') failed: nothing more was done." }
}

foreach ($dir in $root, $PSScriptRoot) {
  if (Test-Path (Join-Path $dir 'node_modules')) { continue }
  Set-Location $dir
  npm ci
  if ($LASTEXITCODE) { Stop-Deploy "npm ci failed in $dir." }
  Set-Location $root
}

# 1. Signed in? --non-interactive, or a signed-out CLI offers a temporary deployment instead of answering.
& $vercel whoami --non-interactive *> $null
if ($LASTEXITCODE) {
  Write-Host ''
  Write-Host 'Open the Vercel link below in your browser, sign in (or sign up, it is free) and confirm the code.' -ForegroundColor Yellow
  & $vercel login
  if ($LASTEXITCODE) { Stop-Deploy 'Not signed in to Vercel: nothing was published. Run this script again.' }
}

# 2. The project: made on the first run, then this folder is linked to it (.vercel\project.json).
if (-not (Test-Path (Join-Path $root '.vercel\project.json'))) {
  & $vercel project inspect $Project --non-interactive *> $null
  if ($LASTEXITCODE) { Invoke-Vercel project create $Project }
  Invoke-Vercel link --yes --project $Project
  # The free visit counter (50,000 page views a month on Hobby; past that only the counting pauses).
  & $vercel project web-analytics enable $Project --non-interactive
  if ($LASTEXITCODE) { Write-Host 'Web Analytics was not switched on; the site works without it.' -ForegroundColor Yellow }
}

# 3. Tests, then the build for the real address.
npm test
if ($LASTEXITCODE) { Stop-Deploy 'Tests failed: nothing was published.' }
$env:PUBLIC_URL = $Site
npm run build:vercel
if ($LASTEXITCODE) { Stop-Deploy 'Build failed: nothing was published.' }

# 4. Upload it as the production version.
Invoke-Vercel deploy --prebuilt --prod --yes

# 5. Does it answer at the address the pictures and the bookmark name?
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
try {
  $r = Invoke-WebRequest "$Site/healthz" -UseBasicParsing -TimeoutSec 30
  Write-Host "Published: $Site (health check $($r.StatusCode))" -ForegroundColor Green
} catch {
  Write-Host "Uploaded, but $Site/healthz does not answer: $($_.Exception.Message)" -ForegroundColor Yellow
  Write-Host "See which address the project got: deploy\node_modules\.bin\vercel project inspect $Project"
}
