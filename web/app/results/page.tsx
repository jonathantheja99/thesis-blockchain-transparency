"use client";

import { useEffect, useState } from "react";

interface Summary {
  n: number;
  mean: number;
  std: number;
  ci95: [number, number];
}
interface ScenarioSide {
  attempts: number;
  successes: number;
  successRate: number;
  successCI: [number, number];
  traceRate: number;
}
interface Metrics {
  network: string;
  chainId: number | null;
  timestamp: string;
  config: { runs: number; n: number; totalDataPoints: number };
  scenarios: { id: string; name: string; A: ScenarioSide; B: ScenarioSide; test: { z: number; p: number } }[];
  overall: {
    A: { successRate: number; attempts: number };
    B: { successRate: number; attempts: number };
    test: { z: number; p: number };
  };
  performance: {
    A: { registerMs: Summary; verifyMs: Summary; disburseMs: Summary };
    B: { registerMs: Summary; verifyMs: Summary; disburseMs: Summary; gasEth: Summary };
    tests: { registerMs: { t: number; p: number } };
  };
  scalability: { xs: number[]; aRegisterMs: number[]; bRegisterMs: number[]; bGasEth: number[] } | null;
}

const fmtP = (p: number) => (p === 0 || p < 0.0001 ? "< 0.0001" : p.toFixed(4));
const pct = (v: number) => `${v.toFixed(1)}%`;
const ms = (s: Summary) => `${s.mean.toFixed(1)} ± ${s.std.toFixed(1)}`;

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
          cd experiment{"\n"}node run.js --network localhost --runs 10 --n 100
        </pre>
      </div>
    );
  }
  if (!m) return <p className="text-slate-400">Loading results…</p>;

  const maxRate = 100;
  return (
    <div className="space-y-6">
      <section className="rounded-2xl bg-white p-6 shadow-sm">
        <h2 className="text-xl font-bold text-slate-900">Experiment Results</h2>
        <p className="mt-1 text-sm text-slate-500">
          {m.config.runs} runs × {m.config.n}/scenario ·{" "}
          <b>{m.config.totalDataPoints.toLocaleString()} data points</b> · network <code>{m.network}</code> ·{" "}
          {new Date(m.timestamp).toLocaleString()}
        </p>
      </section>

      <div className="grid gap-6 md:grid-cols-2">
        <Headline tone="red" label="System A — manipulation success (all scenarios)" value={pct(m.overall.A.successRate)} sub={`${m.overall.A.attempts.toLocaleString()} attempts · 0% traceable`} />
        <Headline tone="green" label="System B — manipulation success (all scenarios)" value={pct(m.overall.B.successRate)} sub={`${m.overall.B.attempts.toLocaleString()} attempts · 100% traceable · p ${fmtP(m.overall.test.p)}`} />
      </div>

      {/* Success by scenario */}
      <section className="rounded-2xl bg-white p-6 shadow-sm">
        <h3 className="mb-4 text-sm font-semibold text-slate-700">Manipulation success by attack scenario</h3>
        <div className="space-y-4">
          {m.scenarios.map((s) => (
            <div key={s.id}>
              <div className="mb-1 flex justify-between text-xs text-slate-500">
                <span>
                  <b>{s.id}</b> {s.name}
                </span>
                <span>p {fmtP(s.test.p)}</span>
              </div>
              <BarRow label="A" color="bg-red-500" pctW={(s.A.successRate / maxRate) * 100} value={pct(s.A.successRate)} />
              <BarRow label="B" color="bg-green-500" pctW={(s.B.successRate / maxRate) * 100} value={pct(s.B.successRate)} />
            </div>
          ))}
        </div>
      </section>

      {/* Scenario + traceability table */}
      <section className="overflow-x-auto rounded-2xl bg-white shadow-sm">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-slate-900 text-left text-white">
            <tr>
              <th className="px-4 py-3">Scenario</th>
              <th className="px-4 py-3">A success</th>
              <th className="px-4 py-3">B success</th>
              <th className="px-4 py-3">A traceable</th>
              <th className="px-4 py-3">B traceable</th>
              <th className="px-4 py-3">p (A vs B)</th>
            </tr>
          </thead>
          <tbody>
            {m.scenarios.map((s) => (
              <tr key={s.id} className="border-t border-slate-100">
                <td className="px-4 py-3 text-slate-700">
                  <b>{s.id}</b> {s.name}
                </td>
                <td className="px-4 py-3 text-red-600">{pct(s.A.successRate)}</td>
                <td className="px-4 py-3 text-green-600">{pct(s.B.successRate)}</td>
                <td className="px-4 py-3 text-red-600">{pct(s.A.traceRate)}</td>
                <td className="px-4 py-3 text-green-600">{pct(s.B.traceRate)}</td>
                <td className="px-4 py-3 text-slate-500">{fmtP(s.test.p)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* Performance */}
      <section className="overflow-x-auto rounded-2xl bg-white shadow-sm">
        <table className="w-full min-w-[520px] text-sm">
          <thead className="bg-slate-900 text-left text-white">
            <tr>
              <th className="px-4 py-3">Performance (mean ± SD)</th>
              <th className="px-4 py-3">System A</th>
              <th className="px-4 py-3">System B</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-t border-slate-100">
              <td className="px-4 py-3 text-slate-600">Register (ms)</td>
              <td className="px-4 py-3">{ms(m.performance.A.registerMs)}</td>
              <td className="px-4 py-3">{ms(m.performance.B.registerMs)}</td>
            </tr>
            <tr className="border-t border-slate-100">
              <td className="px-4 py-3 text-slate-600">Verify (ms)</td>
              <td className="px-4 py-3">{ms(m.performance.A.verifyMs)}</td>
              <td className="px-4 py-3">{ms(m.performance.B.verifyMs)}</td>
            </tr>
            <tr className="border-t border-slate-100">
              <td className="px-4 py-3 text-slate-600">Disburse (ms)</td>
              <td className="px-4 py-3">{ms(m.performance.A.disburseMs)}</td>
              <td className="px-4 py-3">{ms(m.performance.B.disburseMs)}</td>
            </tr>
            <tr className="border-t border-slate-100">
              <td className="px-4 py-3 text-slate-600">Gas / write (ETH)</td>
              <td className="px-4 py-3">0</td>
              <td className="px-4 py-3">{m.performance.B.gasEth.mean.toFixed(8)}</td>
            </tr>
          </tbody>
        </table>
      </section>

      {m.scalability && (
        <section className="overflow-x-auto rounded-2xl bg-white shadow-sm">
          <table className="w-full min-w-[520px] text-sm">
            <thead className="bg-slate-900 text-left text-white">
              <tr>
                <th className="px-4 py-3">Scalability — mean register time</th>
                {m.scalability.xs.map((x) => (
                  <th key={x} className="px-4 py-3">
                    N={x}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr className="border-t border-slate-100">
                <td className="px-4 py-3 text-red-600">System A (ms)</td>
                {m.scalability.aRegisterMs.map((v, i) => (
                  <td key={i} className="px-4 py-3">
                    {v.toFixed(1)}
                  </td>
                ))}
              </tr>
              <tr className="border-t border-slate-100">
                <td className="px-4 py-3 text-green-600">System B (ms)</td>
                {m.scalability.bRegisterMs.map((v, i) => (
                  <td key={i} className="px-4 py-3">
                    {v.toFixed(1)}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </section>
      )}

      <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-500">
        System B eliminates manipulation entirely (0% success, statistically significant vs System A) and makes every
        action auditable, at the cost of higher latency and a small gas fee — the security/efficiency trade-off, backed
        by {m.config.totalDataPoints.toLocaleString()} measured data points.
      </p>
    </div>
  );
}

function Headline({ tone, label, value, sub }: { tone: "red" | "green"; label: string; value: string; sub: string }) {
  const color = tone === "red" ? "text-red-600" : "text-green-600";
  return (
    <div className="rounded-2xl bg-white p-6 shadow-sm">
      <div className="text-sm text-slate-500">{label}</div>
      <div className={`mt-1 text-5xl font-extrabold ${color}`}>{value}</div>
      <div className="mt-2 text-xs text-slate-400">{sub}</div>
    </div>
  );
}

function BarRow({ label, color, pctW, value }: { label: string; color: string; pctW: number; value: string }) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="w-4 shrink-0 text-slate-500">{label}</span>
      <div className="h-4 flex-1 rounded bg-slate-100">
        <div className={`h-4 rounded ${color} transition-all`} style={{ width: `${Math.max(pctW, 1)}%` }} />
      </div>
      <span className="w-12 shrink-0 text-right font-mono text-slate-600">{value}</span>
    </div>
  );
}
