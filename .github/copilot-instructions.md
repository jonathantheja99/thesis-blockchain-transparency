# Copilot instructions — E-Government Transparency Using Blockchain

Authoritative context for GitHub Copilot working in this repository. Read this before
suggesting code or commands. It is designed so you can run and extend the project **without
guessing**.

## Golden rules (to avoid hallucination)

1. **Only use the file paths, commands, endpoints, contract functions, events, and npm
   scripts listed in this document.** If something you need is not listed here, open the
   relevant file and confirm it exists before using it. Do not invent APIs.
2. **If you are unsure, say so and inspect the file** (or ask). Never fabricate a function
   name, endpoint, flag, or config value.
3. **Do not change System B's security guarantees** (`onlyAdmin`, the `verifier` role,
   immutability / no edit-or-delete, forward-only status, on-chain budget). These are the
   thesis's core claims and are covered by tests.
4. **Do not "fix" System A's vulnerabilities.** Its lack of access control and audit trail is
   intentional — it is the vulnerable control system.
5. **Never hardcode a contract address.** Read it from `shared/deployment.latest.json` (or
   `web/public/deployment.json` in the frontend). The deploy script regenerates these.
6. **After changes, verify:** `cd system-b && npx hardhat test` (contracts) and
   `cd web && npm run typecheck` (frontend). Both must pass.

## What this project is

Two systems manage the same government aid fund (*Dana Bantuan*) through one lifecycle —
**register → verify → disburse → audit** — and are compared under five data-manipulation
attacks. **System A** is a centralized Flask + SQLite API (vulnerable control). **System B**
is the `DanaBantuan` Solidity smart contract (immutable, access-controlled, audited). Deep
detail is in [`docs/PROJECT_OVERVIEW.md`](../docs/PROJECT_OVERVIEW.md).

## Tech stack (do not substitute without being asked)

- **System A:** Python 3.10+, Flask, flask-cors, **SQLite** (`system-a/app.py`).
- **System B:** Solidity **0.8.20**, **Hardhat**, **OpenZeppelin** ERC-20, ethers v6
  (`system-b/`). Local chain id **31337**; Sepolia **11155111**.
- **Dashboard:** **Next.js 15 (App Router)**, React 19, Tailwind CSS v4, ethers v6 (`web/`).
- **Experiment:** Node.js + ethers v6 (`experiment/`).

## Repository map

```
system-a/      Flask + SQLite API            (app.py, requirements.txt)
system-b/      Hardhat project               (contracts/DanaBantuan.sol, test/, scripts/deploy.js)
web/           Next.js dashboard             (app/, components/, lib/)
experiment/    statistical harness           (run.js, lib/stats.js, lib/charts.js, lib/report.js)
shared/        auto-generated deployment.*.json (address + ABI) — DO NOT edit by hand
scripts/       start-all.ps1 / start-all.sh  (one-command launcher)
docs/          PROJECT_OVERVIEW.md, PAPER_CHANGES_AND_DIRECTION.md, architecture.svg
postman/       System A Postman collection
```

## How to run (exact commands)

Ports: dashboard **3000**, System A **5000**, local chain **8545**.

**One command (recommended):** from repo root
`powershell -ExecutionPolicy Bypass -File scripts/start-all.ps1` (Windows) or
`bash scripts/start-all.sh` (macOS/Linux/Git-Bash). It starts the chain, deploys, starts
System A, and serves the dashboard.

**Install once:** `npm run install:all` (from root), then
`cd system-a && python -m venv venv && venv/Scripts/pip install -r requirements.txt`.

**Individually:**
- System B chain: `cd system-b && npm run node`
- Deploy (local): `cd system-b && npm run deploy:local` · (Sepolia): `npm run deploy:sepolia`
- Contract tests: `cd system-b && npx hardhat test`  (12 tests, must pass)
- Stats tests: `cd experiment && npm test`  (verifies CI / z-test / t-test formulas)
- System A: `cd system-a && venv\Scripts\activate && python app.py`
- Dashboard: `cd web && npm run dev`  ·  typecheck: `npm run typecheck`
- Experiment: `cd experiment && node run.js --runs 10 --n 100` (add `--scalability`; use
  `--network sepolia --runs 3 --n 20` for Sepolia). Outputs to `experiment/results/`.

## System A — canonical endpoints (`system-a/app.py`)

Base `http://127.0.0.1:5000`. Field names are Indonesian: `nik`, `nama`, `alamat_wallet`,
`jumlah`.

| Method | Path | Body | Purpose |
|---|---|---|---|
| GET | `/health` | — | status (`has_audit_trail: false`) |
| POST | `/reset` | — | wipe the DB |
| POST | `/register` | `{nik, nama, alamat_wallet, jumlah}` | create (Registered) |
| POST | `/verify/<id>` | — | → Verified |
| POST | `/disburse/<id>` | — | → Disbursed |
| GET | `/recipients` (alias `/transactions`) | — | list |
| GET | `/audit` | — | returns `audit_trail: null` (no trail exists) |
| PUT | `/manipulate/amount/<id>` | `{jumlah_baru}` | **S1** alter amount |
| PUT | `/manipulate/wallet/<id>` | `{alamat_wallet_baru}` | **S2** redirect wallet |
| DELETE | `/manipulate/delete/<id>` | — | **S3** delete/hide |
| POST | `/manipulate/insert` | `{nik, nama, alamat_wallet, jumlah}` | **S4** insert fake |
| PUT | `/manipulate/post-disburse/<id>` | `{jumlah_baru, alamat_wallet_baru}` | **S5** post-disburse edit |
| PUT | `/manipulate/<id>` | `{jumlah_baru, alamat_wallet_baru}` | generic tamper |

Every `/manipulate/*` response includes `audit_trail: null` and `traceable: false` — that is
the point. Do not add real logging/auth to System A.

## System B — canonical contract API (`system-b/contracts/DanaBantuan.sol`)

`DanaBantuan` **is** the ERC-20 token (name "Dana Bantuan Token", symbol "DBT", 18 decimals).
Status enum: `None=0, Registered=1, Verified=2, Disbursed=3`.

Write functions: `registerRecipient(string nik, string name, address wallet, uint256 amount)`
(onlyAdmin), `verifyRecipient(address wallet)` (onlyVerifier), `disburseFunds(address wallet)`
(onlyAdmin, mints `amount * 1e18` DBT), `setVerifier(address)` / `addBudget(uint256)`
(onlyAdmin). Read functions: `getRecipient`, `getRecipientInfo`, `getRecipientCount`,
`getAllRecipients`, `isRegistered`, `remainingBudget`, plus standard ERC-20 reads.
Events: `RecipientRegistered(wallet, nik, name, amount, by, timestamp)`,
`RecipientVerified(wallet, by, timestamp)`, `FundDisbursed(wallet, amount, by, timestamp)`,
`VerifierChanged`, `BudgetAdded`, and ERC-20 `Transfer`/`Approval`.

There is **no** update or delete function; re-registering an existing wallet reverts. Do not
add one.

## Conventions

- **Demo data:** recipient names/NIK/amounts come from `web/lib/names.ts` (frontend) and
  `MOCK_NAMES` / `MOCK_AMOUNTS` in `experiment/run.js`. **Never** use placeholder names like
  "Penerima 1". Amounts are in Rupiah (Rp 600.000–24.000.000).
- **Formatting:** use `web/lib/format.ts` (`rupiah`, `shortWallet`, `randomAddress`).
- **Frontend clients:** talk to System A via `web/lib/systemA.ts` and System B via
  `web/lib/systemB.ts` — reuse these, do not inline fetch/ethers calls in components.
- **Style:** match the surrounding code; keep comments purposeful; avoid em dashes in UI copy.
- **Reproducibility:** the experiment writes `metrics.latest.json` to `experiment/results/`
  and copies it to `web/public/` for the dashboard Results page. Do not commit
  `experiment/results/`, `shared/deployment.*.json`, `system-a/*.db`, or `web/public/deployment.json` (all git-ignored).

## Definition of done for a change

1. Contract change → `npx hardhat test` passes, then re-deploy (`npm run deploy:local`).
2. Frontend change → `npm run typecheck` passes and `npm run build` succeeds.
3. Never break the invariants in "Golden rules". If a request conflicts with them, flag it.
