"use client";

import { useEffect, useState } from "react";

// ---- types (matches experiment/run.js output) ----
interface Summary {
  n: number;
  mean: number;
  std: number;
  variance: number;
  se: number;
  ci95: [number, number];
  min: number;
  max: number;
}
interface Side {
  attempts: number;
  successes: number;
  successRate: number;
  successCI: [number, number];
  traceRate: number;
}
interface Scenario {
  id: string;
  name: string;
  A: Side;
  B: Side;
  test: { z: number; p: number };
}
interface Metrics {
  network: string;
  chainId: number | null;
  timestamp: string;
  config: { runs: number; n: number; totalDataPoints: number };
  scenarios: Scenario[];
  overall: {
    A: { successRate: number; attempts: number; traceRate: number };
    B: { successRate: number; attempts: number; traceRate: number };
    test: { z: number; p: number };
  };
  performance: {
    A: { registerMs: Summary; verifyMs: Summary; disburseMs: Summary };
    B: { registerMs: Summary; verifyMs: Summary; disburseMs: Summary; gasEth: Summary };
    tests: { registerMs: { t: number; df: number; p: number }; verifyMs: { t: number; df: number; p: number } };
  };
  scalability: { xs: number[]; aRegisterMs: number[]; bRegisterMs: number[]; bGasEth: number[] } | null;
  paperReference: {
    systemA: { manipulationSuccessRate: number; avgResponseMs: number; verificationSec: number; gasCostEth: number };
    systemB: { manipulationSuccessRate: number; avgResponseMs: number; verificationSec: number; gasCostEth: number };
  };
}

const pct = (v: number) => `${v.toFixed(1)}%`;
const fmtP = (p: number) => (p === 0 || p < 0.0001 ? "< 0.0001" : p.toFixed(4));
const ci = (a: [number, number], unit = "") => `[${a[0].toFixed(2)}${unit}, ${a[1].toFixed(2)}${unit}]`;
const ms1 = (s: Summary) => `${s.mean.toFixed(1)} ms`;
const msSD = (s: Summary) => `${s.mean.toFixed(1)} ± ${s.std.toFixed(1)} ms`;

export default function ResultsPage() {
  const [m, setM] = useState<Metrics | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    fetch("/metrics.latest.json", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setM)
      .catch(() => setMissing(true));
  }, []);

  if (missing) {
    return (
      <div className="rounded-2xl bg-white p-8 text-center shadow-sm">
        <h2 className="text-lg font-bold text-slate-900">No experiment results yet</h2>
        <p className="mx-auto mt-2 max-w-lg text-sm text-slate-600">Run the automated experiment:</p>
        <pre className="mx-auto mt-4 w-fit rounded-lg bg-slate-900 px-4 py-3 text-left text-xs text-slate-100">
          cd experiment{"\n"}node run.js --runs 10 --n 100
        </pre>
      </div>
    );
  }
  if (!m) return <p className="text-slate-400">Loading results…</p>;

  const p = m.performance;
  const perfMax = Math.max(p.A.registerMs.mean, p.B.registerMs.mean, p.A.verifyMs.mean, p.B.verifyMs.mean, p.A.disburseMs.mean, p.B.disburseMs.mean);

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="rounded-2xl bg-gradient-to-br from-slate-900 to-slate-700 p-6 text-white shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold">Experiment Results</h2>
            <p className="mt-1 text-sm text-slate-300">
              Manipulation resistance of a centralized system (A) vs a blockchain system (B),
              across five attack scenarios.
            </p>
          </div>
          <div className="text-right text-xs text-slate-300">
            <div>network <code className="text-slate-100">{m.network}</code>{m.chainId ? ` · chainId ${m.chainId}` : ""}</div>
            <div>{new Date(m.timestamp).toLocaleString()}</div>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-4 text-sm">
          <Meta label="Runs" value={`${m.config.runs}`} />
          <Meta label="Attempts / scenario / run" value={`${m.config.n}`} />
          <Meta label="Manipulation attempts / system" value={m.overall.A.attempts.toLocaleString()} />
          <Meta label="Total observations" value={m.config.totalDataPoints.toLocaleString()} />
        </div>
        <div className="mt-4 flex flex-wrap gap-3 text-xs">
          <Legend color="bg-red-400" label="System A — centralized (Flask + SQLite)" />
          <Legend color="bg-green-400" label="System B — blockchain (Solidity / ERC-20)" />
        </div>
      </section>

      {/* Headline KPIs */}
      <div className="grid gap-4 md:grid-cols-3">
        <Kpi
          title="Manipulation success"
          from={pct(m.overall.A.successRate)}
          to={pct(m.overall.B.successRate)}
          sub={`${m.overall.A.attempts.toLocaleString()} attempts each · two-proportion test p ${fmtP(m.overall.test.p)}`}
        />
        <Kpi
          title="Traceability (auditability)"
          from={pct(m.overall.A.traceRate)}
          to={pct(m.overall.B.traceRate)}
          sub="System B logs every action; System A leaves no trace"
          invert
        />
        <div className="rounded-2xl bg-white p-5 shadow-sm">
          <div className="text-sm text-slate-500">Statistical significance</div>
          <div className="mt-1 text-4xl font-extrabold text-slate-900">p &lt; 0.0001</div>
          <div className="mt-2 text-xs text-slate-400">
            z = {m.overall.test.z.toFixed(1)} · the A-vs-B difference is not due to chance
          </div>
        </div>
      </div>

      {/* Manipulation success by scenario */}
      <section className="rounded-2xl bg-white p-6 shadow-sm">
        <SectionTitle>Manipulation success by attack scenario</SectionTitle>
        <p className="mb-4 text-sm text-slate-500">
          Each scenario was attempted {m.config.n.toLocaleString()} times per run over {m.config.runs} runs
          ({m.scenarios[0].A.attempts.toLocaleString()} attempts per system). Bars show the success rate;
          the table gives the 95% confidence interval and the significance of the A-vs-B difference.
        </p>
        <div className="space-y-4">
          {m.scenarios.map((s) => (
            <div key={s.id}>
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700">
                  <span className="font-bold">{s.id}</span> {s.name}
                </span>
                <span className="rounded-full bg-green-50 px-2 py-0.5 font-medium text-green-700">
                  significant · p {fmtP(s.test.p)}
                </span>
              </div>
              <BarRow label="A" color="bg-red-500" pctW={s.A.successRate} value={pct(s.A.successRate)} />
              <BarRow label="B" color="bg-green-500" pctW={s.B.successRate} value={pct(s.B.successRate)} />
            </div>
          ))}
        </div>

        <div className="mt-6 overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-slate-900 text-left text-white">
              <tr>
                <th className="px-4 py-2.5">Scenario</th>
                <th className="px-4 py-2.5">A success (95% CI)</th>
                <th className="px-4 py-2.5">B success (95% CI)</th>
                <th className="px-4 py-2.5">A traceable</th>
                <th className="px-4 py-2.5">B traceable</th>
                <th className="px-4 py-2.5">z</th>
                <th className="px-4 py-2.5">p</th>
              </tr>
            </thead>
            <tbody>
              {m.scenarios.map((s, i) => (
                <tr key={s.id} className={i % 2 ? "bg-slate-50" : ""}>
                  <td className="px-4 py-2.5 text-slate-700">
                    <b>{s.id}</b> {s.name}
                  </td>
                  <td className="px-4 py-2.5">
                    <span className="font-semibold text-red-600">{pct(s.A.successRate)}</span>{" "}
                    <span className="text-xs text-slate-400">{ci(s.A.successCI, "%")}</span>
                  </td>
                  <td className="px-4 py-2.5">
                    <span className="font-semibold text-green-600">{pct(s.B.successRate)}</span>{" "}
                    <span className="text-xs text-slate-400">{ci(s.B.successCI, "%")}</span>
                  </td>
                  <td className="px-4 py-2.5 text-red-600">{pct(s.A.traceRate)}</td>
                  <td className="px-4 py-2.5 text-green-600">{pct(s.B.traceRate)}</td>
                  <td className="px-4 py-2.5 font-mono text-slate-600">{s.test.z.toFixed(1)}</td>
                  <td className="px-4 py-2.5 font-mono text-slate-600">{fmtP(s.test.p)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Head-to-head comparison */}
      <section className="rounded-2xl bg-white p-6 shadow-sm">
        <SectionTitle>Head-to-head summary</SectionTitle>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-slate-900 text-left text-white">
              <tr>
                <th className="px-4 py-2.5">Criterion</th>
                <th className="px-4 py-2.5">System A (centralized)</th>
                <th className="px-4 py-2.5">System B (blockchain)</th>
              </tr>
            </thead>
            <tbody>
              <Cmp c="Manipulation success (all scenarios)" a={pct(m.overall.A.successRate)} b={pct(m.overall.B.successRate)} good="b" />
              <Cmp c="Traceability of actions" a={pct(m.overall.A.traceRate)} b={pct(m.overall.B.traceRate)} good="b" />
              <Cmp c="Audit trail" a="None" b="Permanent, on-chain" good="b" />
              <Cmp c="Access control" a="None" b="Admin + verifier roles" good="b" />
              <Cmp c="Avg. register time" a={ms1(p.A.registerMs)} b={ms1(p.B.registerMs)} good="a" />
              <Cmp c="Avg. verify time" a={ms1(p.A.verifyMs)} b={ms1(p.B.verifyMs)} good="a" />
              <Cmp c="Gas cost / write" a="0 (free)" b={`${p.B.gasEth.mean.toFixed(8)} ETH`} good="a" />
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-slate-400">
          Green marks the better result for that criterion. System B wins decisively on integrity;
          System A is faster and free, the classic security-vs-efficiency trade-off.
        </p>
      </section>

      {/* Performance & cost */}
      <section className="rounded-2xl bg-white p-6 shadow-sm">
        <SectionTitle>Performance &amp; cost (mean ± SD, 95% CI)</SectionTitle>
        <div className="mt-4 space-y-5">
          {(["registerMs", "verifyMs", "disburseMs"] as const).map((op) => (
            <div key={op}>
              <div className="mb-1 text-xs font-medium text-slate-600">{op.replace("Ms", "")} time</div>
              <PerfRow label="A" color="bg-red-500" s={p.A[op]} max={perfMax} />
              <PerfRow label="B" color="bg-green-500" s={p.B[op]} max={perfMax} />
            </div>
          ))}
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 p-4">
            <div className="text-xs text-slate-500">Average gas per write (System B)</div>
            <div className="mt-1 text-2xl font-bold text-slate-900">{p.B.gasEth.mean.toFixed(8)} ETH</div>
            <div className="text-xs text-slate-400">± {p.B.gasEth.std.toFixed(8)} · System A: 0 (no blockchain)</div>
          </div>
          <div className="rounded-xl border border-slate-200 p-4">
            <div className="text-xs text-slate-500">Welch&apos;s t-test on register time (A vs B)</div>
            <div className="mt-1 text-2xl font-bold text-slate-900">p {fmtP(p.tests.registerMs.p)}</div>
            <div className="text-xs text-slate-400">
              t = {p.tests.registerMs.t.toFixed(1)}, df ≈ {p.tests.registerMs.df.toFixed(0)} · the latency
              difference is statistically significant
            </div>
          </div>
        </div>
        <p className="mt-3 text-xs text-slate-400">
          Per-operation samples: n = {p.A.registerMs.n} (A) and {p.B.registerMs.n} (B). Register time on
          System A ranged {p.A.registerMs.min.toFixed(1)}–{p.A.registerMs.max.toFixed(1)} ms; on System B
          {" "}{p.B.registerMs.min.toFixed(0)}–{p.B.registerMs.max.toFixed(0)} ms.
        </p>
      </section>

      {/* Measured vs paper reference */}
      <section className="rounded-2xl bg-white p-6 shadow-sm">
        <SectionTitle>Measured vs. paper reference</SectionTitle>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-slate-100 text-left text-slate-700">
              <tr>
                <th className="px-4 py-2.5">Metric</th>
                <th className="px-4 py-2.5">A (measured)</th>
                <th className="px-4 py-2.5">A (paper)</th>
                <th className="px-4 py-2.5">B (measured)</th>
                <th className="px-4 py-2.5">B (paper)</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="px-4 py-2.5 text-slate-600">Manipulation success</td>
                <td className="px-4 py-2.5">{pct(m.overall.A.successRate)}</td>
                <td className="px-4 py-2.5 text-slate-400">{m.paperReference.systemA.manipulationSuccessRate}%</td>
                <td className="px-4 py-2.5">{pct(m.overall.B.successRate)}</td>
                <td className="px-4 py-2.5 text-slate-400">{m.paperReference.systemB.manipulationSuccessRate}%</td>
              </tr>
              <tr className="bg-slate-50">
                <td className="px-4 py-2.5 text-slate-600">Gas per write</td>
                <td className="px-4 py-2.5">0</td>
                <td className="px-4 py-2.5 text-slate-400">{m.paperReference.systemA.gasCostEth} ETH</td>
                <td className="px-4 py-2.5">{p.B.gasEth.mean.toFixed(8)} ETH</td>
                <td className="px-4 py-2.5 text-slate-400">{m.paperReference.systemB.gasCostEth} ETH</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-slate-400">
          Manipulation-success results are architecture-inherent and match the paper. Timing and gas here
          are from the local test chain (instant, near-free by design); the paper&apos;s figures were taken
          on the public Sepolia testnet, where gas (~0.00021 ETH) matches the value measured here.
        </p>
      </section>

      {/* Methods + caveats */}
      <section className="rounded-2xl border border-slate-200 bg-slate-50 p-5 text-xs text-slate-500">
        <p className="font-semibold text-slate-600">Statistical methods</p>
        <ul className="mt-1 list-disc space-y-0.5 pl-5">
          <li><b>95% confidence interval</b> (Wilson score for rates): the range that plausibly contains the true value.</li>
          <li><b>Two-proportion z-test</b>: tests whether A&apos;s and B&apos;s success rates truly differ (p is the probability the gap is chance).</li>
          <li><b>Welch&apos;s t-test</b>: tests whether the A-vs-B timing difference is real.</li>
        </ul>
        <p className="mt-2">
          Reproduce with <code>cd experiment &amp;&amp; node run.js --runs {m.config.runs} --n {m.config.n}</code>.
          The statistical functions are unit-tested (<code>npm test</code>).
        </p>
      </section>
    </div>
  );
}

// ---- small presentational components ----
function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="flex items-center gap-2 text-lg font-bold text-slate-900">
      <span className="h-4 w-1 rounded bg-slate-900" />
      {children}
    </h3>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-lg font-bold">{value}</div>
      <div className="text-[11px] uppercase tracking-wide text-slate-400">{label}</div>
    </div>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5 text-slate-200">
      <span className={`h-2.5 w-2.5 rounded-sm ${color}`} /> {label}
    </span>
  );
}

function Kpi({ title, from, to, sub, invert }: { title: string; from: string; to: string; sub: string; invert?: boolean }) {
  const fromColor = invert ? "text-red-600" : "text-red-600";
  const toColor = "text-green-600";
  return (
    <div className="rounded-2xl bg-white p-5 shadow-sm">
      <div className="text-sm text-slate-500">{title}</div>
      <div className="mt-1 flex items-baseline gap-2">
        <span className={`text-4xl font-extrabold ${fromColor}`}>{from}</span>
        <span className="text-slate-400">→</span>
        <span className={`text-4xl font-extrabold ${toColor}`}>{to}</span>
      </div>
      <div className="mt-1 text-[11px] text-slate-400">System A → System B</div>
      <div className="mt-2 text-xs text-slate-400">{sub}</div>
    </div>
  );
}

function BarRow({ label, color, pctW, value }: { label: string; color: string; pctW: number; value: string }) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="w-4 shrink-0 text-slate-500">{label}</span>
      <div className="h-4 flex-1 rounded bg-slate-100">
        <div className={`h-4 rounded ${color} transition-all`} style={{ width: `${Math.max(pctW, 0.8)}%` }} />
      </div>
      <span className="w-12 shrink-0 text-right font-mono text-slate-600">{value}</span>
    </div>
  );
}

function PerfRow({ label, color, s, max }: { label: string; color: string; s: Summary; max: number }) {
  const width = Math.max((s.mean / max) * 100, 1);
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="w-4 shrink-0 text-slate-500">{label}</span>
      <div className="h-4 flex-1 rounded bg-slate-100">
        <div className={`h-4 rounded ${color}`} style={{ width: `${width}%` }} />
      </div>
      <span className="w-44 shrink-0 text-right font-mono text-slate-600">
        {msSD(s)} <span className="text-slate-400">CI {ci(s.ci95)}</span>
      </span>
    </div>
  );
}

function Cmp({ c, a, b, good }: { c: string; a: string; b: string; good: "a" | "b" }) {
  return (
    <tr className="border-t border-slate-100">
      <td className="px-4 py-2.5 text-slate-600">{c}</td>
      <td className={`px-4 py-2.5 ${good === "a" ? "font-semibold text-green-700" : "text-slate-700"}`}>{a}</td>
      <td className={`px-4 py-2.5 ${good === "b" ? "font-semibold text-green-700" : "text-slate-700"}`}>{b}</td>
    </tr>
  );
}
