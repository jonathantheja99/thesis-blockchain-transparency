#!/usr/bin/env bash
# =============================================================================
#  One-command launcher for the whole demo (macOS / Linux / Git-Bash).
#  Boots the local chain, deploys the contract, starts System A + the dashboard.
#  Stop everything with Ctrl-C.
# =============================================================================
set -e
REPO="$(cd "$(dirname "$0")/.." && pwd)"
echo "Repo root: $REPO"

pids=()
cleanup() { echo; echo "Stopping..."; for p in "${pids[@]}"; do kill "$p" 2>/dev/null || true; done; }
trap cleanup EXIT INT TERM

echo "[1/4] Starting local Hardhat node..."
( cd "$REPO/system-b" && npm run node >/tmp/hardhat-node.log 2>&1 ) &
pids+=($!)

echo "      waiting for chain at http://127.0.0.1:8545 ..."
for i in $(seq 1 30); do
  if curl -s -X POST http://127.0.0.1:8545 -H 'Content-Type: application/json' \
       --data '{"jsonrpc":"2.0","method":"eth_blockNumber","params":[],"id":1}' >/dev/null 2>&1; then
    echo "      chain is up."; break
  fi
  sleep 1
done

echo "[2/4] Deploying DanaBantuan contract..."
( cd "$REPO/system-b" && npx hardhat run scripts/deploy.js --network localhost )

echo "[3/4] Starting System A (Flask)..."
PY="$REPO/system-a/venv/Scripts/python.exe"
[ -x "$PY" ] || PY="$REPO/system-a/venv/bin/python"
[ -x "$PY" ] || PY="python"
( cd "$REPO/system-a" && "$PY" app.py >/tmp/system-a.log 2>&1 ) &
pids+=($!)

echo "[4/4] Starting the dashboard (Next.js)..."
( cd "$REPO/web" && npm run dev )

wait
