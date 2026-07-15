# Paper Revision & Project Direction

**Project:** Enhancing E-Government Transparency Using Blockchain — an Experimental Study
**Group:** Kelompok 14 · **Paper file:** `FinalPaper_Kelompok14 (6).doc`
**Purpose of this document:** After the conference rejection, this note summarises (1) the
overall concept and the direction we are taking the demo/prototype, and (2) the concrete,
section-by-section changes we will make to the paper before resubmission.

Deep technical detail (system design, statistics, full results) is in the companion document
[`PROJECT_OVERVIEW.md`](PROJECT_OVERVIEW.md); this note stays focused on *what changes* and
*where we are going*.

> The reviewers rejected the paper for two reasons: the replicated system was **too
> lightweight** ("*kurang berbobot*") and the experiment used **too little data** ("*data
> sedikit… ±100 data*"). Every change below serves one of these two points.

---

## 1. Overall concept (unchanged thesis, stronger evidence)

The core argument is unchanged: corruption in e-government is partly a *technology* problem,
because centralized databases let a privileged insider alter records undetectably. We test
this by building two systems that manage the same government aid fund (*Dana Bantuan*) and
attempting to corrupt both:

- **System A — centralized (control):** a conventional REST service; realistic but with no
  real access control and no audit trail.
- **System B — blockchain (proposed solution):** a smart contract where records are
  access-controlled, immutable, and fully logged, so tampering is impossible and every action
  is publicly verifiable.

What has changed is the **depth and evidence** behind this argument: both systems now
implement a full aid-disbursement lifecycle, we evaluate **five distinct manipulation
attacks**, and we report a large, statistically-analysed, reproducible dataset.

---

## 2. Direction of the demo / prototype

### 2.1 Where the prototype is now (done)

A complete, runnable project (not a proof of concept):

- **System A**: Python Flask + a real **SQLite** database; full lifecycle
  (register → verify → disburse → audit) plus endpoints for the five attacks; no audit trail.
- **System B**: the `DanaBantuan` Solidity contract (Hardhat + OpenZeppelin) — an **ERC-20
  token (DBT)** minted at disbursement, with `onlyAdmin` + a separate `verifier` role, an
  on-chain budget, immutability, and an event-based audit trail. **12 automated tests pass.**
- **Experiment harness**: runs the five attacks over repeated runs and computes statistics
  (with a `--seed` option for bit-reproducible runs). Current dataset: **11 runs · ≈5,500
  manipulation attempts per system · 12,320 observations** → System A 100% manipulation / 0%
  traceable; System B 0% / 100% (p < 0.0001). The statistical functions themselves are unit-
  tested (`cd experiment && npm test`).
- **Live dashboard** (Next.js): side-by-side demo, live on-chain audit log, results, and an
  architecture page. One-command startup via `python run_mvp.py`.

### 2.2 Near-term direction (before resubmission)

1. **Deploy System B to the public Sepolia testnet** to obtain real Etherscan links and
   real-world gas/latency figures that match the paper (procedure in
   [`PROJECT_OVERVIEW.md` Appendix D](PROJECT_OVERVIEW.md)).
2. **Finalise the figures**: regenerate the results tables/charts (and optionally the
   scalability figure) for inclusion in the paper.
3. **Refresh the paper's figures** to show the dashboard and Etherscan rather than Remix
   screenshots.
4. **Apply the paper edits** in Section 3 below (needs the paper as `.docx`).

### 2.3 Presentation direction

A live walkthrough: register recipients on both systems, attempt a tamper on each (System A
is silently corrupted; System B blocks it and records the attempt as a failed transaction),
show the on-chain audit log, and show the recipient's DBT balance inside MetaMask — all backed
by the reproducible statistics.

### 2.4 Longer-term / future work (for the paper's Future Work section)

Integration with a national digital-identity system; deployment on a lower-cost layer-2
network; a permissioned multi-node configuration for inter-agency governance; formal
verification of the contract; and a pilot with real administrative workflows.

---

## 3. Changes needed for the paper (section by section)

Concrete checklist. Exact replacement wording is provided in
[`PROJECT_OVERVIEW.md` Appendix B](PROJECT_OVERVIEW.md); this table says *what* to change and
*why*.

| Paper section | Current text (PoC) | Change to make | Why (reviewer point) |
|---|---|---|---|
| **Title / Abstract** | Reports 98% vs 0% from a single 100-tx test | Rewrite results sentences: five attacks; 11 runs / 12,320 observations; A 100% / B 0% with 0% vs 100% traceability; p < 0.0001 | Data volume + rigor |
| **I. Introduction** | PoC comparison framing | Add one sentence framing the contribution as a realistic, multi-attack, statistically-evaluated study | Substance |
| **II. Literature Review** | As is | Minor: one line motivating a multi-attack threat model; no major change | — |
| **III.A Methodology — System A** | Flask + in-memory list, 3 endpoints | Describe SQLite database + full lifecycle; keep "no audit trail" as the vulnerability | Substance |
| **III.A Methodology — System B** | `address→amount`, 2 functions, Remix | Describe the full contract: ERC-20 DBT, lifecycle, `onlyAdmin` + verifier role, on-chain budget, events; Hardhat + OpenZeppelin; local + Sepolia | Substance |
| **III.B Methodology — Threat model** | (single manipulation) | **Add a new subsection** listing the five attack scenarios and the traceability metric | Substance + data |
| **III.C Methodology — Protocol & statistics** | Not specified | **Add**: automated harness; sample sizes (11 runs, ≈5,500 attempts/system, 12,320 observations); metrics; Wilson CI, two-proportion z-test, Welch's t-test | Data + rigor |
| **III.D Tools & Environment** | Python 3.11, Flask 2.3, Postman, Remix, Solidity ^0.8.0 | Update to: Python 3.13, Flask, SQLite; Solidity 0.8.20, Hardhat, OpenZeppelin, ethers.js; Next.js dashboard; experiment harness; Hardhat test suite | Substance |
| **IV. Results** | Tables II–V (single values) | Replace with the new tables: success + traceability by scenario (with p-values), and performance with mean ± SD / 95% CI | Data + rigor |
| **IV. Results — Figures** | Remix / MetaMask screenshots | Replace/augment with dashboard + Etherscan + chart figures | Substance |
| **V. Discussion** | Security vs efficiency, qualitative | Add: five-attack robustness, the traceability result, and the statistically-significant trade-off; keep the qualitative discussion | Rigor |
| **VI. Conclusion** | PoC conclusion | Add one sentence on the reproducible implementation (verified contract, tokenized aid, live dashboard, large dataset) | Substance |
| **References** | As is | Add references for OpenZeppelin, Hardhat, and the statistical methods (Wilson interval, Welch's t-test) | Rigor |

---

## 4. Open items / what we need to proceed

1. **Provide the paper as `.docx`.** The current file is binary `.doc`, which cannot be edited
   programmatically without risking the IEEE template. Saving it as `.docx` lets us apply the
   Section 3 edits directly with formatting preserved.
2. **Decide on a Sepolia run** for authentic gas/latency figures and public Etherscan links
   (recommended, matches the original submission's network).
3. **Confirm scope decisions** for the write-up: keeping the ERC-20 token as the aid
   representation, and how prominently to feature the dashboard.

---

## 5. Where to find the detail

- **Deep technical detail** (system design, security-property enforcement, statistical
  methods with formulas, full results): [`PROJECT_OVERVIEW.md`](PROJECT_OVERVIEW.md),
  Sections 1–8.
- **Exact paper replacement wording**: [`PROJECT_OVERVIEW.md` Appendix B](PROJECT_OVERVIEW.md).
- **How to run and reproduce**: [`README.md`](../README.md) and
  [`PROJECT_OVERVIEW.md` Appendices C–D](PROJECT_OVERVIEW.md).

> Note: this note is based on the analysed content of `FinalPaper_Kelompok14 (6).doc`. If that
> revision changed the structure or numbers, share it as `.docx`/PDF and the Section 3
> checklist can be reconciled to its exact section headings.
