// Dependency-free statistics for the experiment: descriptive stats, confidence intervals,
// and the two hypothesis tests reported in the paper (two-proportion z-test on manipulation
// success rates; Welch's t-test on timing). p-values use a standard-normal approximation,
// which is appropriate at the sample sizes used here (hundreds–thousands of observations).

export function mean(xs) {
  return xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0;
}

export function variance(xs) {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1); // sample variance
}

export function std(xs) {
  return Math.sqrt(variance(xs));
}

/** Descriptive summary with a 95% confidence interval for the mean. */
export function summarize(xs) {
  const n = xs.length;
  const m = mean(xs);
  const s = std(xs);
  const se = n ? s / Math.sqrt(n) : 0;
  const half = 1.96 * se;
  return {
    n,
    mean: m,
    std: s,
    variance: variance(xs),
    se,
    ci95: [m - half, m + half],
    min: n ? Math.min(...xs) : 0,
    max: n ? Math.max(...xs) : 0,
  };
}

/** Standard-normal CDF via the Abramowitz & Stegun erf approximation. */
export function normalCdf(z) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989422804014327 * Math.exp((-z * z) / 2);
  const p =
    d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z >= 0 ? 1 - p : p;
}

/** 95% Wilson score interval for a proportion (robust at extreme rates like 0% / 100%). */
export function wilsonInterval(successes, n) {
  if (n === 0) return [0, 0];
  const z = 1.96;
  const phat = successes / n;
  const denom = 1 + (z * z) / n;
  const center = (phat + (z * z) / (2 * n)) / denom;
  const margin = (z * Math.sqrt((phat * (1 - phat)) / n + (z * z) / (4 * n * n))) / denom;
  return [Math.max(0, center - margin), Math.min(1, center + margin)];
}

/** Two-proportion z-test. Returns z and a two-sided p-value. */
export function twoProportionTest(x1, n1, x2, n2) {
  if (n1 === 0 || n2 === 0) return { z: 0, p: 1 };
  const p1 = x1 / n1;
  const p2 = x2 / n2;
  const pPool = (x1 + x2) / (n1 + n2);
  const se = Math.sqrt(pPool * (1 - pPool) * (1 / n1 + 1 / n2));
  if (se === 0) {
    // se collapses only when the pooled proportion is 0 or 1, i.e. both groups are
    // entirely failures or entirely successes — so the two proportions are equal and
    // there is no evidence of a difference (p = 1). (The paper's 100%-vs-0% case has a
    // pooled proportion of 0.5, so it takes the normal path below and is highly significant.)
    return { z: 0, p: 1 };
  }
  const z = (p1 - p2) / se;
  const p = 2 * (1 - normalCdf(Math.abs(z)));
  return { z, p };
}

/** Welch's t-test (unequal variances). p-value via normal approximation (large df). */
export function welchTTest(a, b) {
  const n1 = a.length;
  const n2 = b.length;
  if (n1 < 2 || n2 < 2) return { t: 0, df: 0, p: 1 };
  const m1 = mean(a);
  const m2 = mean(b);
  const v1 = variance(a);
  const v2 = variance(b);
  const se = Math.sqrt(v1 / n1 + v2 / n2);
  if (se === 0) return { t: Infinity, df: n1 + n2 - 2, p: 0 };
  const t = (m1 - m2) / se;
  const df =
    (v1 / n1 + v2 / n2) ** 2 /
    ((v1 / n1) ** 2 / (n1 - 1) + (v2 / n2) ** 2 / (n2 - 1));
  const p = 2 * (1 - normalCdf(Math.abs(t)));
  return { t, df, p };
}

/** Format a p-value for reporting. */
export function fmtP(p) {
  if (p === 0 || p < 1e-4) return "< 0.0001";
  return p.toFixed(4);
}
