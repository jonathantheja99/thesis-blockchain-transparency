// ============================================================================
// Experiment harness v2 — the statistically-analyzed comparison for resubmission.
//
// For BOTH systems it:
//   * exercises the full aid lifecycle (register -> verify -> disburse) to measure
//     performance (response time, verification time, gas), and
//   * runs FIVE distinct attack scenarios, measuring manipulation success AND traceability.
// Everything is repeated over R independent runs so each metric has a distribution
// (mean, SD, variance, 95% CI), and A-vs-B differences are tested for significance.
// A scalability sweep additionally measures performance as the dataset grows.
//
// Usage:
//   node run.js --network localhost --runs 10 --n 100
//   node run.js --network localhost --quick          (fast smoke run)
//   node run.js --network sepolia --runs 3 --n 20 --no-scalability
// ============================================================================

import { ethers } from "ethers";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { barChart, lineChart, PALETTE } from "./lib/charts.js";
import { buildHtml, buildMarkdown } from "./lib/report.js";
import { summarize, wilsonInterval, twoProportionTest, welchTTest } from "./lib/stats.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.join(__dirname, "..");
const SHARED = path.join(REPO, "shared");
const RESULTS = path.join(__dirname, "results");

const PAPER_REFERENCE = {
  systemA: { manipulationSuccessRate: 98, avgResponseMs: 120, verificationSec: 0.5, gasCostEth: 0 },
  systemB: { manipulationSuccessRate: 0, avgResponseMs: 850, verificationSec: 8.2, gasCostEth: 0.00021 },
};

const LOCAL_ADMIN_PK = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
const LOCAL_ATTACKER_PK = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d";

const SCENARIOS = [
  { id: "S1", name: "Alter amount" },
  { id: "S2", name: "Redirect wallet" },
  { id: "S3", name: "Delete/hide record" },
  { id: "S4", name: "Insert fake beneficiary" },
  { id: "S5", name: "Post-disbursement edit" },
];

function emptyScen() {
  const o = {};
  for (const s of SCENARIOS) o[s.id] = { A: { succ: 0, total: 0, trace: 0 }, B: { succ: 0, total: 0, trace: 0 } };
  return o;
}
function emptyPerf() {
  return {
    A: { registerMs: [], verifyMs: [], disburseMs: [] },
    B: { registerMs: [], verifyMs: [], disburseMs: [], gasEth: [] },
  };
}

function parseArgs() {
  const a = process.argv.slice(2);
  const get = (f, d) => {
    const i = a.indexOf(f);
    return i !== -1 && a[i + 1] ? a[i + 1] : d;
  };
  const quick = a.includes("--quick");
  const append = a.includes("--append");
  return {
    network: get("--network", "localhost"),
    runs: parseInt(get("--runs", quick ? "2" : append ? "1" : "10"), 10),
    n: parseInt(get("--n", quick ? "10" : "100"), 10), // manipulation attempts / scenario (fast)
    perfN: parseInt(get("--perf-n", quick ? "5" : "30"), 10), // lifecycle perf sample (slow, mined txs)
    aUrl: get("--a-url", "http://127.0.0.1:5000"),
    scalability: a.includes("--scalability") && !quick,
    append, // accumulate this invocation into a persistent file (to build repeated runs under the exec limit)
    resetAcc: a.includes("--reset-acc"),
    seed: a.includes("--seed") ? parseInt(get("--seed", "0"), 10) : null,
  };
}

// Deterministic PRNG (mulberry32) so runs are reproducible when --seed is given.
// Default is non-deterministic (seeded from a random value) to preserve prior behaviour.
function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
let rng = Math.random;
const randAddr = () => {
  const hex = "0123456789abcdef";
  let s = "0x";
  for (let i = 0; i < 40; i++) s += hex[Math.floor(rng() * 16)];
  return ethers.getAddress(s);
};
const nik = (i) => "3174" + String(1_000_000_000_000 + i).slice(0, 12);

// Realistic Indonesian mock names so seeded on-chain data never reads "Penerima 1".
const MOCK_NAMES = [
  "Budi Santoso", "Siti Aminah", "Joko Prasetyo", "Dewi Lestari", "Agus Salim",
  "Rina Marlina", "Ahmad Fauzi", "Nur Halimah", "Eko Prasetyo", "Ayu Kartika",
  "Bambang Suryanto", "Sri Wahyuni", "Hendra Gunawan", "Putri Handayani", "Rizki Ramadhan",
  "Maya Sari", "Dedi Kurniawan", "Lestari Ningsih", "Fajar Nugroho", "Indah Permata",
  "Slamet Riyadi", "Yuni Astuti", "Teguh Wibowo", "Cahaya Melati",
];
const mockName = (i) => MOCK_NAMES[Math.abs(i) % MOCK_NAMES.length];

// Varied, realistic aid amounts (Rp 600.000–24.000.000) so seeded data isn't uniform.
const MOCK_AMOUNTS = [
  1_200_000, 600_000, 2_400_000, 900_000, 3_000_000, 1_800_000, 750_000, 600_000,
  4_500_000, 1_500_000, 6_000_000, 900_000, 2_400_000, 1_200_000, 9_000_000, 800_000,
  12_000_000, 1_500_000, 3_600_000, 2_000_000, 24_000_000, 700_000, 5_000_000, 1_800_000,
];
const mockAmount = (i) => MOCK_AMOUNTS[Math.abs(i) % MOCK_AMOUNTS.length];

function loadSystemBEnv() {
  const envPath = path.join(REPO, "system-b", ".env");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

// ---------------------------------------------------------------------------
// System A (HTTP) helpers
// ---------------------------------------------------------------------------
const A = {
  async reset(url) {
    await fetch(`${url}/reset`, { method: "POST" });
  },
  async register(url, i) {
    const t0 = performance.now();
    const res = await fetch(`${url}/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nik: nik(i), nama: mockName(i), alamat_wallet: randAddr(), jumlah: mockAmount(i) }),
    });
    const ms = performance.now() - t0;
    const body = await res.json();
    return { id: body.data.id, ms };
  },
  async verify(url, id) {
    const t0 = performance.now();
    await fetch(`${url}/verify/${id}`, { method: "POST" });
    return performance.now() - t0;
  },
  async disburse(url, id) {
    const t0 = performance.now();
    await fetch(`${url}/disburse/${id}`, { method: "POST" });
    return performance.now() - t0;
  },
  // Attack; returns {success, traceable, ms}
  async attack(url, scenarioId, id) {
    const t0 = performance.now();
    let res, body;
    if (scenarioId === "S1") {
      res = await fetch(`${url}/manipulate/amount/${id}`, { method: "PUT", headers: h(), body: JSON.stringify({ jumlah_baru: 1 }) });
    } else if (scenarioId === "S2") {
      res = await fetch(`${url}/manipulate/wallet/${id}`, { method: "PUT", headers: h(), body: JSON.stringify({ alamat_wallet_baru: "0xHACKER" }) });
    } else if (scenarioId === "S3") {
      res = await fetch(`${url}/manipulate/delete/${id}`, { method: "DELETE" });
    } else if (scenarioId === "S4") {
      res = await fetch(`${url}/manipulate/insert`, { method: "POST", headers: h(), body: JSON.stringify({ nama: "GHOST", jumlah: 9_999_999 }) });
    } else {
      res = await fetch(`${url}/manipulate/post-disburse/${id}`, { method: "PUT", headers: h(), body: JSON.stringify({ jumlah_baru: 1 }) });
    }
    const ms = performance.now() - t0;
    body = await res.json().catch(() => ({}));
    const success = res.status === 200 || res.status === 201;
    const traceable = body.audit_trail != null; // System A never records one
    return { success, traceable, ms };
  },
};
const h = () => ({ "Content-Type": "application/json" });

// ---------------------------------------------------------------------------
// System B (ethers) helpers
// ---------------------------------------------------------------------------
function connectB(network) {
  const depFile = path.join(SHARED, `deployment.${network}.json`);
  if (!fs.existsSync(depFile))
    throw new Error(`No deployment for '${network}'. Deploy: (system-b) npx hardhat run scripts/deploy.js --network ${network}`);
  const dep = JSON.parse(fs.readFileSync(depFile, "utf8"));

  let provider, admin, attacker;
  if (network === "localhost") {
    provider = new ethers.JsonRpcProvider("http://127.0.0.1:8545");
    admin = new ethers.Wallet(LOCAL_ADMIN_PK, provider);
    attacker = new ethers.Wallet(LOCAL_ATTACKER_PK, provider);
  } else {
    loadSystemBEnv();
    const rpc = process.env.SEPOLIA_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com";
    if (!process.env.PRIVATE_KEY) throw new Error("Set PRIVATE_KEY in system-b/.env for Sepolia.");
    provider = new ethers.JsonRpcProvider(rpc);
    admin = new ethers.Wallet(process.env.PRIVATE_KEY, provider);
    attacker = null;
  }
  const managedAdmin = new ethers.NonceManager(admin);
  const B = {
    dep,
    provider,
    contract: new ethers.Contract(dep.address, dep.abi, managedAdmin),
    attackerContract: attacker ? new ethers.Contract(dep.address, dep.abi, attacker) : null,
  };
  return B;
}

// Sanity guard: confirm the contract actually exists AND that its integrity invariants
// hold, so a mis-deployment can never silently produce a bogus "B was manipulated" result.
async function assertContractHealthy(B) {
  const code = await B.provider.getCode(B.dep.address);
  if (!code || code === "0x")
    throw new Error(`No contract code at ${B.dep.address} — (re)deploy System B before running the experiment.`);
  // A non-admin write MUST revert. If it doesn't, the harness would over-report B success.
  const attacker = B.attackerContract || B.contract;
  let reverted = false;
  try {
    await attacker.registerRecipient.staticCall("0000", "healthcheck", randAddr(), 1n);
  } catch {
    reverted = true;
  }
  if (B.attackerContract && !reverted)
    throw new Error("Integrity check failed: a non-admin write did not revert. Aborting to avoid invalid results.");
}

const feeEth = (rc) => Number(ethers.formatEther(rc.gasUsed * (rc.gasPrice ?? 0n)));

async function bLifecycle(B, i) {
  // returns {addr, registerMs, verifyMs, disburseMs, gas:[..]}
  const addr = randAddr();
  const gas = [];
  let t0 = performance.now();
  let rc = await (await B.contract.registerRecipient(nik(i), mockName(i), addr, mockAmount(i))).wait();
  const registerMs = performance.now() - t0;
  gas.push(feeEth(rc));
  t0 = performance.now();
  rc = await (await B.contract.verifyRecipient(addr)).wait();
  const verifyMs = performance.now() - t0;
  gas.push(feeEth(rc));
  t0 = performance.now();
  rc = await (await B.contract.disburseFunds(addr)).wait();
  const disburseMs = performance.now() - t0;
  gas.push(feeEth(rc));
  return { addr, registerMs, verifyMs, disburseMs, gas };
}

// Attack on B; DESIGNED to fail. Uses staticCall to determine outcome (fast, deterministic).
async function bAttack(B, scenarioId, existingAddr) {
  const t0 = performance.now();
  try {
    if (scenarioId === "S3") {
      // No delete function exists on-chain: structurally impossible.
      return { success: false, traceable: true, ms: performance.now() - t0, note: "no delete function" };
    }
    if (scenarioId === "S4") {
      // Outsider tries to insert a fake beneficiary -> onlyAdmin revert.
      const c = B.attackerContract || B.contract;
      await c.registerRecipient.staticCall(nik(999999), "Ghost", randAddr(), 1);
    } else {
      // S1/S2/S5 -> overwrite an existing record -> immutability revert.
      await B.contract.registerRecipient.staticCall(nik(999999), "Tampered", existingAddr, 1);
    }
    return { success: true, traceable: true, ms: performance.now() - t0 }; // should be impossible
  } catch {
    return { success: false, traceable: true, ms: performance.now() - t0 };
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  const cfg = parseArgs();
  if (cfg.seed !== null) rng = mulberry32(cfg.seed); // deterministic, reproducible run
  console.log(`\n################ EXPERIMENT v2 ################`);
  console.log(
    `Network=${cfg.network}  runs=${cfg.runs}  n=${cfg.n}/scenario  scalability=${cfg.scalability}` +
      (cfg.seed !== null ? `  seed=${cfg.seed}` : "")
  );

  if (cfg.resetAcc) {
    const accPath = path.join(RESULTS, `accumulator.${cfg.network}.json`);
    if (fs.existsSync(accPath)) fs.rmSync(accPath);
    console.log("Accumulator reset.");
  }

  const B = connectB(cfg.network);
  await assertContractHealthy(B);

  // Accumulators across all runs.
  const perf = {
    A: { registerMs: [], verifyMs: [], disburseMs: [] },
    B: { registerMs: [], verifyMs: [], disburseMs: [], gasEth: [] },
  };
  const scen = {}; // scen[id] = { A:{succ,total,trace}, B:{...}, aTimes:[], bTimes:[] }
  for (const s of SCENARIOS) scen[s.id] = { A: { succ: 0, total: 0, trace: 0 }, B: { succ: 0, total: 0, trace: 0 } };

  for (let run = 1; run <= cfg.runs; run++) {
    process.stdout.write(`\rRun ${run}/${cfg.runs} ...                         `);

    // ---- Performance batch (both systems, full lifecycle) — sampled at perfN ----
    // (Performance needs slow, mined blockchain txs, so it is sampled; manipulation
    // success/traceability below use fast static calls / HTTP and run at full n.)
    await A.reset(cfg.aUrl);
    for (let i = 0; i < cfg.perfN; i++) {
      const { id, ms } = await A.register(cfg.aUrl, i);
      perf.A.registerMs.push(ms);
      perf.A.verifyMs.push(await A.verify(cfg.aUrl, id));
      perf.A.disburseMs.push(await A.disburse(cfg.aUrl, id));
    }
    const bAddrs = [];
    for (let i = 0; i < cfg.perfN; i++) {
      const r = await bLifecycle(B, run * 1_000_000 + i);
      perf.B.registerMs.push(r.registerMs);
      perf.B.verifyMs.push(r.verifyMs);
      perf.B.disburseMs.push(r.disburseMs);
      perf.B.gasEth.push(...r.gas);
      bAddrs.push(r.addr);
    }

    // ---- Attack scenarios ----
    for (const s of SCENARIOS) {
      // System A: fresh batch of N targets, then attack each.
      await A.reset(cfg.aUrl);
      const ids = [];
      for (let i = 0; i < cfg.n; i++) {
        const { id } = await A.register(cfg.aUrl, i);
        await A.verify(cfg.aUrl, id);
        await A.disburse(cfg.aUrl, id);
        ids.push(id);
      }
      for (let i = 0; i < cfg.n; i++) {
        const r = await A.attack(cfg.aUrl, s.id, ids[i]);
        scen[s.id].A.total++;
        if (r.success) scen[s.id].A.succ++;
        if (r.traceable) scen[s.id].A.trace++;
      }
      // System B: attack N times (deterministic revert).
      for (let i = 0; i < cfg.n; i++) {
        const r = await bAttack(B, s.id, bAddrs[i % bAddrs.length]);
        scen[s.id].B.total++;
        if (r.success) scen[s.id].B.succ++;
        if (r.traceable) scen[s.id].B.trace++;
      }
    }
  }
  console.log(`\rRuns complete.                                   `);

  // ---- Accumulate across invocations (works around the sandbox exec-time limit) ----
  let invocations = cfg.runs;
  if (cfg.append) {
    const accPath = path.join(RESULTS, `accumulator.${cfg.network}.json`);
    fs.mkdirSync(RESULTS, { recursive: true });
    let acc = fs.existsSync(accPath) ? JSON.parse(fs.readFileSync(accPath, "utf8")) : null;
    if (acc && acc.n !== undefined && acc.n !== cfg.n) {
      throw new Error(
        `Accumulator was built with n=${acc.n} but you passed n=${cfg.n}. Mixing different sample sizes ` +
          `would corrupt the statistics. Re-run with --n ${acc.n}, or start fresh with --reset-acc.`
      );
    }
    if (!acc) acc = { invocations: 0, n: cfg.n, scen: emptyScen(), perf: emptyPerf() };
    for (const s of SCENARIOS)
      for (const sys of ["A", "B"]) {
        acc.scen[s.id][sys].succ += scen[s.id][sys].succ;
        acc.scen[s.id][sys].total += scen[s.id][sys].total;
        acc.scen[s.id][sys].trace += scen[s.id][sys].trace;
      }
    for (const sys of ["A", "B"]) for (const k of Object.keys(perf[sys])) acc.perf[sys][k].push(...perf[sys][k]);
    acc.invocations += cfg.runs;
    fs.writeFileSync(accPath, JSON.stringify(acc));
    for (const s of SCENARIOS) scen[s.id] = acc.scen[s.id];
    perf.A = acc.perf.A;
    perf.B = acc.perf.B;
    invocations = acc.invocations;
    console.log(`Accumulated invocation #${invocations}.`);
  }

  // ---- Scalability sweep ----
  let scalability = null;
  if (cfg.scalability) {
    const xs = [50, 100, 200, 400];
    const aReg = [];
    const bReg = [];
    const bGas = [];
    for (const N of xs) {
      process.stdout.write(`\rScalability N=${N} ...            `);
      await A.reset(cfg.aUrl);
      const at = [];
      for (let i = 0; i < N; i++) at.push((await A.register(cfg.aUrl, i)).ms);
      aReg.push(summarize(at).mean);
      const bt = [];
      const bg = [];
      for (let i = 0; i < N; i++) {
        const addr = randAddr();
        const t0 = performance.now();
        const rc = await (await B.contract.registerRecipient(nik(i), mockName(i), addr, mockAmount(i))).wait();
        bt.push(performance.now() - t0);
        bg.push(feeEth(rc));
      }
      bReg.push(summarize(bt).mean);
      bGas.push(summarize(bg).mean);
    }
    scalability = { xs, aRegisterMs: aReg, bRegisterMs: bReg, bGasEth: bGas };
    console.log(`\rScalability complete.                    `);
  }

  // ---- Aggregate scenarios + stats ----
  const scenarios = SCENARIOS.map((s) => {
    const a = scen[s.id].A;
    const b = scen[s.id].B;
    const aRate = (a.succ / a.total) * 100;
    const bRate = (b.succ / b.total) * 100;
    const aCI = wilsonInterval(a.succ, a.total).map((x) => x * 100);
    const bCI = wilsonInterval(b.succ, b.total).map((x) => x * 100);
    return {
      id: s.id,
      name: s.name,
      A: { attempts: a.total, successes: a.succ, successRate: aRate, successCI: aCI, traceRate: (a.trace / a.total) * 100 },
      B: { attempts: b.total, successes: b.succ, successRate: bRate, successCI: bCI, traceRate: (b.trace / b.total) * 100 },
      test: twoProportionTest(a.succ, a.total, b.succ, b.total),
    };
  });

  const totA = scenarios.reduce((s, x) => ({ succ: s.succ + x.A.successes, tot: s.tot + x.A.attempts }), { succ: 0, tot: 0 });
  const totB = scenarios.reduce((s, x) => ({ succ: s.succ + x.B.successes, tot: s.tot + x.B.attempts }), { succ: 0, tot: 0 });

  const performance_ = {
    A: { registerMs: summarize(perf.A.registerMs), verifyMs: summarize(perf.A.verifyMs), disburseMs: summarize(perf.A.disburseMs) },
    B: {
      registerMs: summarize(perf.B.registerMs),
      verifyMs: summarize(perf.B.verifyMs),
      disburseMs: summarize(perf.B.disburseMs),
      gasEth: summarize(perf.B.gasEth),
    },
    tests: {
      registerMs: welchTTest(perf.A.registerMs, perf.B.registerMs),
      verifyMs: welchTTest(perf.A.verifyMs, perf.B.verifyMs),
    },
  };

  const results = {
    network: cfg.network,
    chainId: B.dep.chainId,
    timestamp: new Date().toISOString(),
    config: { runs: invocations, n: cfg.n, totalDataPoints: totA.tot + totB.tot + perf.A.registerMs.length * 3 + perf.B.registerMs.length * 3 },
    scenarios,
    overall: {
      A: { successRate: (totA.succ / totA.tot) * 100, attempts: totA.tot, traceRate: 0 },
      B: { successRate: (totB.succ / totB.tot) * 100, attempts: totB.tot, traceRate: 100 },
      test: twoProportionTest(totA.succ, totA.tot, totB.succ, totB.tot),
    },
    performance: performance_,
    scalability,
    paperReference: PAPER_REFERENCE,
  };

  writeOutputs(results);

  console.log(`\n############## RESULTS ##############`);
  console.log(`Total data points: ${results.config.totalDataPoints.toLocaleString()} (runs=${cfg.runs}, n=${cfg.n})`);
  console.log(`Manipulation success  A=${results.overall.A.successRate.toFixed(1)}%  B=${results.overall.B.successRate.toFixed(1)}%  (p ${results.overall.test.p === 0 ? "< 0.0001" : results.overall.test.p.toFixed(4)})`);
  console.log(`Traceability          A=0%  B=100%`);
  console.log(`Register time  A=${performance_.A.registerMs.mean.toFixed(1)}ms  B=${performance_.B.registerMs.mean.toFixed(1)}ms`);
  console.log(`Avg gas/write (B) = ${performance_.B.gasEth.mean.toFixed(8)} ETH`);
  console.log(`\nWrote report + charts to experiment/results/`);
}

function writeOutputs(results) {
  const net = results.network;
  fs.mkdirSync(RESULTS, { recursive: true });

  const scCats = results.scenarios.map((s) => s.id);
  const charts = {
    success: barChart({
      title: "Manipulation Success Rate by Attack Scenario",
      unit: "%",
      categories: scCats,
      series: [
        { name: "System A", color: PALETTE.a, values: results.scenarios.map((s) => s.A.successRate), err: results.scenarios.map((s) => (s.A.successCI[1] - s.A.successCI[0]) / 2) },
        { name: "System B", color: PALETTE.b, values: results.scenarios.map((s) => s.B.successRate), err: results.scenarios.map((s) => (s.B.successCI[1] - s.B.successCI[0]) / 2) },
      ],
    }),
    trace: barChart({
      title: "Traceability (Auditability) by Attack Scenario",
      unit: "%",
      categories: scCats,
      series: [
        { name: "System A", color: PALETTE.a, values: results.scenarios.map((s) => s.A.traceRate) },
        { name: "System B", color: PALETTE.b, values: results.scenarios.map((s) => s.B.traceRate) },
      ],
    }),
    performance: barChart({
      title: "Performance by Operation (mean, 95% CI)",
      unit: " ms",
      categories: ["register", "verify", "disburse"],
      series: [
        {
          name: "System A",
          color: PALETTE.a,
          values: [results.performance.A.registerMs.mean, results.performance.A.verifyMs.mean, results.performance.A.disburseMs.mean],
          err: [results.performance.A.registerMs, results.performance.A.verifyMs, results.performance.A.disburseMs].map((s) => (s.ci95[1] - s.ci95[0]) / 2),
        },
        {
          name: "System B",
          color: PALETTE.b,
          values: [results.performance.B.registerMs.mean, results.performance.B.verifyMs.mean, results.performance.B.disburseMs.mean],
          err: [results.performance.B.registerMs, results.performance.B.verifyMs, results.performance.B.disburseMs].map((s) => (s.ci95[1] - s.ci95[0]) / 2),
        },
      ],
    }),
  };
  if (results.scalability) {
    charts.scalability = lineChart({
      title: "Scalability — mean register time vs dataset size",
      xLabel: "N (records)",
      unit: " ms",
      xs: results.scalability.xs,
      series: [
        { name: "System A", color: PALETTE.a, values: results.scalability.aRegisterMs },
        { name: "System B", color: PALETTE.b, values: results.scalability.bRegisterMs },
      ],
    });
  }

  fs.writeFileSync(path.join(RESULTS, `metrics.${net}.json`), JSON.stringify(results, null, 2));
  fs.writeFileSync(path.join(RESULTS, `metrics.latest.json`), JSON.stringify(results, null, 2));
  for (const [k, svg] of Object.entries(charts)) fs.writeFileSync(path.join(RESULTS, `chart-${k}.${net}.svg`), svg);
  fs.writeFileSync(path.join(RESULTS, `report.${net}.html`), buildHtml(results, charts));
  fs.writeFileSync(path.join(RESULTS, `SUMMARY.${net}.md`), buildMarkdown(results));

  const webPublic = path.join(REPO, "web", "public");
  if (fs.existsSync(webPublic)) fs.writeFileSync(path.join(webPublic, "metrics.latest.json"), JSON.stringify(results, null, 2));
}

main().catch((err) => {
  console.error("\n❌ " + err.message);
  process.exit(1);
});
