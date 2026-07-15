#!/usr/bin/env python3
"""
run_mvp.py — one-command launcher for the whole MVP.

Run it and it will (first run installs anything missing):
  1. start the local blockchain (Hardhat)         -> http://127.0.0.1:8545
  2. deploy the DanaBantuan contract to it
  3. start System A (Flask + SQLite)              -> http://127.0.0.1:5000
  4. start the dashboard (Next.js)                -> http://localhost:3000
  5. open the dashboard in your browser

Usage:
    python run_mvp.py            # start everything (auto-installs deps if missing)
    python run_mvp.py --no-open  # don't open the browser
    python run_mvp.py --install  # (re)install all dependencies, then start

On Windows each service opens in its own titled window; close those windows to stop.
On macOS/Linux the services run in the background (logs in ./logs/); stop with:
    pkill -f "hardhat node" ; pkill -f "app.py" ; pkill -f "next"

Requirements: Node.js 18+, Python 3.10+ (this interpreter), and npm on PATH.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import time
import urllib.request
import webbrowser

IS_WIN = os.name == "nt"
ROOT = os.path.dirname(os.path.abspath(__file__))

SYSTEM_A = os.path.join(ROOT, "system-a")
SYSTEM_B = os.path.join(ROOT, "system-b")
WEB = os.path.join(ROOT, "web")
EXPERIMENT = os.path.join(ROOT, "experiment")
LOGS = os.path.join(ROOT, "logs")

CHAIN_URL = "http://127.0.0.1:8545"
SYSTEM_A_URL = "http://127.0.0.1:5000/health"
WEB_URL = "http://localhost:3000"


# ---------------------------------------------------------------------------
# helpers
# ---------------------------------------------------------------------------
def log(msg: str) -> None:
    print(f"  {msg}", flush=True)


def step(msg: str) -> None:
    print(f"\n>> {msg}", flush=True)


def die(msg: str) -> None:
    print(f"\nERROR: {msg}", flush=True)
    _pause()
    sys.exit(1)


def _pause() -> None:
    # Keep the window open if the script was double-clicked on Windows.
    if IS_WIN:
        try:
            input("\nPress Enter to close this window...")
        except EOFError:
            pass


def venv_python() -> str:
    p = os.path.join(SYSTEM_A, "venv", "Scripts", "python.exe") if IS_WIN else os.path.join(SYSTEM_A, "venv", "bin", "python")
    return p if os.path.exists(p) else sys.executable


def run_blocking(cmd: str, cwd: str) -> int:
    """Run a shell command and wait for it, streaming output to this console."""
    return subprocess.run(cmd, cwd=cwd, shell=True).returncode


def start_service(title: str, cmd: str, cwd: str) -> None:
    """Start a long-running service. Windows: its own titled window. POSIX: background + log file."""
    if IS_WIN:
        inner = f'cd /d "{cwd}" && {cmd}'
        subprocess.Popen(f'start "{title}" cmd /k "{inner}"', shell=True)
    else:
        os.makedirs(LOGS, exist_ok=True)
        logfile = open(os.path.join(LOGS, title.replace(" ", "_").replace("/", "-") + ".log"), "w")
        subprocess.Popen(cmd, cwd=cwd, shell=True, stdout=logfile, stderr=subprocess.STDOUT, start_new_session=True)


def wait_for(url: str, label: str, timeout: int = 60, post: bytes | None = None) -> bool:
    """Poll a URL until it responds (or times out)."""
    log(f"waiting for {label} ...")
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            req = urllib.request.Request(url, data=post, headers={"Content-Type": "application/json"} if post else {})
            with urllib.request.urlopen(req, timeout=2) as r:
                if r.status == 200:
                    log(f"{label} is up.")
                    return True
        except Exception:
            time.sleep(1)
    log(f"WARNING: {label} did not respond within {timeout}s (it may still be starting).")
    return False


def check_prereqs() -> None:
    if not shutil.which("node") or not shutil.which("npm"):
        die("Node.js / npm not found on PATH. Install Node 18+ from https://nodejs.org and retry.")


# ---------------------------------------------------------------------------
# dependency install (only what's missing, unless --install forces all)
# ---------------------------------------------------------------------------
def ensure_deps(force: bool) -> None:
    step("Checking dependencies")

    for name, path in [("system-b", SYSTEM_B), ("experiment", EXPERIMENT), ("web", WEB)]:
        if force or not os.path.isdir(os.path.join(path, "node_modules")):
            log(f"installing {name} npm packages (first run can take a few minutes) ...")
            if run_blocking("npm install", path) != 0:
                die(f"'npm install' failed in {name}.")
        else:
            log(f"{name}: node_modules present.")

    venv_dir = os.path.join(SYSTEM_A, "venv")
    if force or not os.path.isdir(venv_dir):
        log("creating System A virtualenv + installing Flask ...")
        if run_blocking(f'"{sys.executable}" -m venv venv', SYSTEM_A) != 0:
            die("Could not create the System A virtualenv.")
        pip = os.path.join(venv_dir, "Scripts", "pip.exe") if IS_WIN else os.path.join(venv_dir, "bin", "pip")
        if run_blocking(f'"{pip}" install -r requirements.txt', SYSTEM_A) != 0:
            die("Installing System A requirements failed.")
    else:
        log("system-a: venv present.")


# ---------------------------------------------------------------------------
# main
# ---------------------------------------------------------------------------
def main() -> None:
    args = sys.argv[1:]
    open_browser = "--no-open" not in args
    force_install = "--install" in args

    print("=" * 64)
    print(" E-Government Transparency — MVP launcher")
    print(" System A (centralized) vs System B (blockchain)")
    print("=" * 64)

    check_prereqs()
    ensure_deps(force_install)

    # 1. local blockchain
    step("[1/4] Starting local blockchain (Hardhat node)")
    start_service("System B - Hardhat node", "npm run node", SYSTEM_B)
    payload = json.dumps({"jsonrpc": "2.0", "method": "eth_blockNumber", "params": [], "id": 1}).encode()
    if not wait_for(CHAIN_URL, "blockchain (:8545)", timeout=60, post=payload):
        die("The local chain did not start. Check the 'Hardhat node' window.")

    # 2. deploy
    step("[2/4] Deploying the DanaBantuan contract")
    if run_blocking("npm run deploy:local", SYSTEM_B) != 0:
        die("Contract deployment failed.")

    # 3. System A
    step("[3/4] Starting System A (Flask + SQLite)")
    py = venv_python()
    start_service("System A - Flask API", f'"{py}" app.py', SYSTEM_A)
    wait_for(SYSTEM_A_URL, "System A (:5000)", timeout=40)

    # 4. dashboard
    step("[4/4] Starting the dashboard (Next.js)")
    start_service("Dashboard - Next.js", "npm run dev", WEB)
    wait_for(WEB_URL, "dashboard (:3000)", timeout=90)

    print("\n" + "=" * 64)
    print(" All services are running:")
    print(f"   Dashboard : {WEB_URL}")
    print("   System A  : http://127.0.0.1:5000/health")
    print("   Chain     : http://127.0.0.1:8545")
    print("\n Tip: on the dashboard, click 'Seed 5' on each card to populate the demo.")
    if IS_WIN:
        print(" To stop: close the three service windows.")
    else:
        print(" To stop: pkill -f 'hardhat node'; pkill -f app.py; pkill -f next")
    print("=" * 64)

    if open_browser:
        time.sleep(2)
        webbrowser.open(WEB_URL)

    _pause()


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\nInterrupted.")
