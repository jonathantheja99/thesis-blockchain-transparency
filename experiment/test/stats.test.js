// Reference-checked tests for the statistical functions that produce every number in the
// paper's Results (95% CIs, p-values, z/t statistics). Run with: npm test  (node --test).
// Values are checked against textbook/known results so a formula error can't slip through.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mean,
  variance,
  std,
  summarize,
  normalCdf,
  wilsonInterval,
  twoProportionTest,
  welchTTest,
} from "../lib/stats.js";

const approx = (a, b, tol = 1e-3, msg = "") => assert.ok(Math.abs(a - b) <= tol, `${msg} expected ${b}, got ${a}`);

test("mean / variance / std (known values)", () => {
  const xs = [1, 2, 3, 4, 5];
  approx(mean(xs), 3, 1e-9);
  approx(variance(xs), 2.5, 1e-9); // sample variance (n-1)
  approx(std(xs), Math.sqrt(2.5), 1e-9);
  approx(mean([]), 0, 1e-9);
  approx(variance([7]), 0, 1e-9);
});

test("summarize reports a 95% CI for the mean", () => {
  const s = summarize([1, 2, 3, 4, 5]);
  assert.equal(s.n, 5);
  approx(s.mean, 3, 1e-9);
  approx(s.std, Math.sqrt(2.5), 1e-9);
  // CI = mean ± 1.96 * sd/sqrt(n)
  const half = 1.96 * Math.sqrt(2.5) / Math.sqrt(5);
  approx(s.ci95[0], 3 - half, 1e-9);
  approx(s.ci95[1], 3 + half, 1e-9);
});

test("normalCdf matches the standard normal table", () => {
  approx(normalCdf(0), 0.5);
  approx(normalCdf(1.96), 0.975);
  approx(normalCdf(-1.96), 0.025);
  approx(normalCdf(1.645), 0.95, 2e-3);
  approx(normalCdf(2.576), 0.995, 2e-3);
});

test("wilsonInterval matches published values", () => {
  // 50/100 → approx [0.4038, 0.5962]
  const a = wilsonInterval(50, 100);
  approx(a[0], 0.4038, 1e-3);
  approx(a[1], 0.5962, 1e-3);
  // 0/100 → lower clamps to 0, upper ≈ 0.037
  const b = wilsonInterval(0, 100);
  approx(b[0], 0, 1e-9);
  approx(b[1], 0.037, 2e-3);
  // 100/100 → upper clamps to 1, lower ≈ 0.963
  const c = wilsonInterval(100, 100);
  approx(c[0], 0.963, 2e-3);
  approx(c[1], 1, 1e-9);
  assert.deepEqual(wilsonInterval(0, 0), [0, 0]);
});

test("twoProportionTest — known moderate case", () => {
  // 80/100 vs 60/100 → z ≈ 3.086, p ≈ 0.00203
  const r = twoProportionTest(80, 100, 60, 100);
  approx(r.z, 3.086, 5e-3);
  approx(r.p, 0.00203, 5e-3);
});

test("twoProportionTest — the experiment's 100% vs 0% case", () => {
  // A: 100/100, B: 0/100 → highly significant
  const r = twoProportionTest(100, 100, 0, 100);
  approx(r.z, 14.142, 1e-2);
  assert.ok(r.p < 1e-6, `p should be ~0, got ${r.p}`);
});

test("twoProportionTest — equal proportions are NOT significant (edge case)", () => {
  // Both 0% (se collapses): difference is zero → p must be 1, not 0.
  const r = twoProportionTest(0, 100, 0, 100);
  approx(r.p, 1, 1e-9);
  // Both 100%
  const r2 = twoProportionTest(100, 100, 100, 100);
  approx(r2.p, 1, 1e-9);
});

test("welchTTest — known example", () => {
  // a: mean 3 var 2.5 ; b: mean 6 var 10 ; n1=n2=5 → t ≈ -1.897, df ≈ 5.88
  const r = welchTTest([1, 2, 3, 4, 5], [2, 4, 6, 8, 10]);
  approx(r.t, -1.897, 5e-3);
  approx(r.df, 5.882, 1e-2);
});
