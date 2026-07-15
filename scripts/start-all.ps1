# =============================================================================
#  One-command launcher for the whole demo (Windows / PowerShell).
#
#  Boots, in order:
#    1. System B — a local Hardhat blockchain node (new window)
#    2. Deploys the DanaBantuan contract to it
#    3. System A — the Flask centralized API (new window)
#    4. The Next.js dashboard (new window)
#
#  Then open http://localhost:3000
#
#  Usage (from the repo root):
#    powershell -ExecutionPolicy Bypass -File scripts/start-all.ps1
# =============================================================================

$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
Write-Host "Repo root: $repo" -ForegroundColor Cyan

function Start-InWindow($title, $workdir, $command) {
    Start-Process powershell -ArgumentList @(
        "-NoExit", "-Command",
        "`$host.UI.RawUI.WindowTitle='$title'; Set-Location '$workdir'; $command"
    )
}

# --- 1. Local blockchain node ---
Write-Host "`n[1/4] Starting local Hardhat node (System B)..." -ForegroundColor Green
Start-InWindow "System B - Hardhat node" "$repo\system-b" "npm run node"

# Wait for the JSON-RPC port to accept connections.
Write-Host "      waiting for chain at http://127.0.0.1:8545 ..."
$ready = $false
for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Seconds 1
    try {
        $r = Invoke-WebRequest -Uri "http://127.0.0.1:8545" -Method POST -Body '{"jsonrpc":"2.0","method":"eth_blockNumber","params":[],"id":1}' -ContentType "application/json" -UseBasicParsing -TimeoutSec 2
        if ($r.StatusCode -eq 200) { $ready = $true; break }
    } catch { }
}
if (-not $ready) { Write-Host "      chain did not come up in time; check the node window." -ForegroundColor Yellow }
else { Write-Host "      chain is up." -ForegroundColor Green }

# --- 2. Deploy the contract ---
Write-Host "`n[2/4] Deploying DanaBantuan contract..." -ForegroundColor Green
Push-Location "$repo\system-b"
npx hardhat run scripts/deploy.js --network localhost
Pop-Location

# --- 3. System A (Flask) ---
Write-Host "`n[3/4] Starting System A (Flask API)..." -ForegroundColor Green
$py = "$repo\system-a\venv\Scripts\python.exe"
if (-not (Test-Path $py)) { $py = "python" }
Start-InWindow "System A - Flask API" "$repo\system-a" "& '$py' app.py"

# --- 4. Dashboard ---
Write-Host "`n[4/4] Starting the dashboard (Next.js)..." -ForegroundColor Green
Start-InWindow "Dashboard - Next.js" "$repo\web" "npm run dev"

Write-Host "`n=============================================" -ForegroundColor Cyan
Write-Host " All services launching in separate windows." -ForegroundColor Cyan
Write-Host " Dashboard:  http://localhost:3000" -ForegroundColor Cyan
Write-Host " System A :  http://127.0.0.1:5000/health" -ForegroundColor Cyan
Write-Host " Chain    :  http://127.0.0.1:8545" -ForegroundColor Cyan
Write-Host "=============================================" -ForegroundColor Cyan
Write-Host " To run the experiment afterwards:" -ForegroundColor Cyan
Write-Host "   cd experiment; npm run run:local" -ForegroundColor White
