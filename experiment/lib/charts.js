// Tiny dependency-free SVG chart generator. Produces self-contained <svg> strings that
// drop straight into slides or the HTML report — no headless browser, no native canvas.

const PALETTE = {
  a: "#ef4444", // System A — red (vulnerable)
  b: "#22c55e", // System B — green (secure)
  paper: "#94a3b8", // paper reference — grey
  axis: "#334155",
  grid: "#e2e8f0",
  text: "#0f172a",
  subtext: "#64748b",
};

function esc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Grouped vertical bar chart.
 * @param {object} opts
 * @param {string} opts.title
 * @param {string} opts.unit           label appended to values / y-axis
 * @param {string[]} opts.categories   x-axis groups, e.g. ["System A","System B"]
 * @param {{name:string,color:string,values:number[]}[]} opts.series
 * @param {boolean} [opts.logScale]    use log scale (helps when values span orders of magnitude)
 */
export function barChart({ title, unit = "", categories, series, logScale = false }) {
  const W = 720;
  const H = 420;
  const pad = { top: 64, right: 24, bottom: 70, left: 70 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const allValues = series.flatMap((s) => s.values);
  const rawMax = Math.max(...allValues, 0);
  const maxVal = rawMax <= 0 ? 1 : rawMax;

  const scaleY = (v) => {
    if (logScale) {
      const lv = Math.log10(Math.max(v, 0.0001) + 1);
      const lmax = Math.log10(maxVal + 1);
      return plotH - (lv / lmax) * plotH;
    }
    return plotH - (v / maxVal) * plotH;
  };

  const groupW = plotW / categories.length;
  const barGap = 8;
  const barW = (groupW - barGap * (series.length + 1)) / series.length;

  let bars = "";
  let labels = "";
  categories.forEach((cat, ci) => {
    const gx = pad.left + ci * groupW;
    series.forEach((s, si) => {
      const v = s.values[ci] ?? 0;
      const x = gx + barGap + si * (barW + barGap);
      const y = pad.top + scaleY(v);
      const h = pad.top + plotH - y;
      bars += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(h, 0).toFixed(1)}" rx="4" fill="${s.color}"><title>${esc(s.name)} — ${esc(cat)}: ${v}${esc(unit)}</title></rect>`;
      const valLabel = formatNum(v) + unit;
      bars += `<text x="${(x + barW / 2).toFixed(1)}" y="${(y - 6).toFixed(1)}" text-anchor="middle" font-size="12" font-weight="600" fill="${PALETTE.text}">${esc(valLabel)}</text>`;
      // Optional 95% CI error bar (s.err[ci] = half-width in data units).
      if (s.err && s.err[ci] != null && !logScale) {
        const cx = x + barW / 2;
        const yTop = pad.top + scaleY(v + s.err[ci]);
        const yBot = pad.top + scaleY(Math.max(v - s.err[ci], 0));
        const cap = Math.min(barW / 3, 6);
        bars += `<line x1="${cx}" y1="${yTop.toFixed(1)}" x2="${cx}" y2="${yBot.toFixed(1)}" stroke="${PALETTE.axis}" stroke-width="1.5"/>`;
        bars += `<line x1="${(cx - cap).toFixed(1)}" y1="${yTop.toFixed(1)}" x2="${(cx + cap).toFixed(1)}" y2="${yTop.toFixed(1)}" stroke="${PALETTE.axis}" stroke-width="1.5"/>`;
        bars += `<line x1="${(cx - cap).toFixed(1)}" y1="${yBot.toFixed(1)}" x2="${(cx + cap).toFixed(1)}" y2="${yBot.toFixed(1)}" stroke="${PALETTE.axis}" stroke-width="1.5"/>`;
      }
    });
    labels += `<text x="${(gx + groupW / 2).toFixed(1)}" y="${(pad.top + plotH + 24).toFixed(1)}" text-anchor="middle" font-size="14" font-weight="600" fill="${PALETTE.text}">${esc(cat)}</text>`;
  });

  // Gridlines (linear only, keep it clean for log).
  let grid = "";
  if (!logScale) {
    const ticks = 4;
    for (let i = 0; i <= ticks; i++) {
      const val = (maxVal / ticks) * i;
      const y = pad.top + scaleY(val);
      grid += `<line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${(W - pad.right).toFixed(1)}" y2="${y.toFixed(1)}" stroke="${PALETTE.grid}" stroke-width="1"/>`;
      grid += `<text x="${(pad.left - 8).toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="${PALETTE.subtext}">${formatNum(val)}</text>`;
    }
  }

  // Legend
  let legend = "";
  const legendY = 40;
  let lx = pad.left;
  series.forEach((s) => {
    legend += `<rect x="${lx}" y="${legendY - 10}" width="12" height="12" rx="2" fill="${s.color}"/>`;
    legend += `<text x="${lx + 18}" y="${legendY}" font-size="12" fill="${PALETTE.text}">${esc(s.name)}</text>`;
    lx += 24 + s.name.length * 7.2;
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="Segoe UI, Arial, sans-serif">
  <rect width="${W}" height="${H}" fill="#ffffff"/>
  <text x="${W / 2}" y="26" text-anchor="middle" font-size="17" font-weight="700" fill="${PALETTE.text}">${esc(title)}${logScale ? "  (log scale)" : ""}</text>
  ${legend}
  ${grid}
  <line x1="${pad.left}" y1="${pad.top}" x2="${pad.left}" y2="${pad.top + plotH}" stroke="${PALETTE.axis}" stroke-width="1.5"/>
  <line x1="${pad.left}" y1="${pad.top + plotH}" x2="${W - pad.right}" y2="${pad.top + plotH}" stroke="${PALETTE.axis}" stroke-width="1.5"/>
  ${bars}
  ${labels}
</svg>`;
}

/**
 * Simple multi-series line chart (used for the scalability sweep: metric vs N).
 * @param {object} opts
 * @param {string} opts.title
 * @param {string} opts.xLabel
 * @param {string} opts.unit
 * @param {number[]} opts.xs           x-axis values (e.g. [100,250,500,1000])
 * @param {{name:string,color:string,values:number[]}[]} opts.series
 */
export function lineChart({ title, xLabel = "N", unit = "", xs, series }) {
  const W = 720;
  const H = 420;
  const pad = { top: 60, right: 24, bottom: 60, left: 70 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const allY = series.flatMap((s) => s.values);
  const maxY = Math.max(...allY, 0) || 1;
  const maxX = Math.max(...xs);
  const minX = Math.min(...xs);

  const sx = (x) => pad.left + ((x - minX) / (maxX - minX || 1)) * plotW;
  const sy = (y) => pad.top + plotH - (y / maxY) * plotH;

  let grid = "";
  const ticks = 4;
  for (let i = 0; i <= ticks; i++) {
    const val = (maxY / ticks) * i;
    const y = sy(val);
    grid += `<line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${W - pad.right}" y2="${y.toFixed(1)}" stroke="${PALETTE.grid}"/>`;
    grid += `<text x="${pad.left - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="${PALETTE.subtext}">${formatNum(val)}</text>`;
  }
  let xlabels = "";
  xs.forEach((x) => {
    xlabels += `<text x="${sx(x).toFixed(1)}" y="${(pad.top + plotH + 20).toFixed(1)}" text-anchor="middle" font-size="11" fill="${PALETTE.text}">${x}</text>`;
  });

  let lines = "";
  let legend = "";
  let lx = pad.left;
  series.forEach((s) => {
    const pts = xs.map((x, i) => `${sx(x).toFixed(1)},${sy(s.values[i] ?? 0).toFixed(1)}`).join(" ");
    lines += `<polyline points="${pts}" fill="none" stroke="${s.color}" stroke-width="2.5"/>`;
    xs.forEach((x, i) => {
      lines += `<circle cx="${sx(x).toFixed(1)}" cy="${sy(s.values[i] ?? 0).toFixed(1)}" r="3.5" fill="${s.color}"><title>${esc(s.name)} @ ${x}: ${formatNum(s.values[i] ?? 0)}${esc(unit)}</title></circle>`;
    });
    legend += `<rect x="${lx}" y="30" width="12" height="12" rx="2" fill="${s.color}"/>`;
    legend += `<text x="${lx + 18}" y="40" font-size="12" fill="${PALETTE.text}">${esc(s.name)}</text>`;
    lx += 30 + s.name.length * 7.2;
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="Segoe UI, Arial, sans-serif">
  <rect width="${W}" height="${H}" fill="#ffffff"/>
  <text x="${W / 2}" y="24" text-anchor="middle" font-size="17" font-weight="700" fill="${PALETTE.text}">${esc(title)}</text>
  ${legend}
  ${grid}
  <line x1="${pad.left}" y1="${pad.top}" x2="${pad.left}" y2="${pad.top + plotH}" stroke="${PALETTE.axis}" stroke-width="1.5"/>
  <line x1="${pad.left}" y1="${pad.top + plotH}" x2="${W - pad.right}" y2="${pad.top + plotH}" stroke="${PALETTE.axis}" stroke-width="1.5"/>
  ${lines}
  ${xlabels}
  <text x="${(pad.left + plotW / 2).toFixed(1)}" y="${H - 12}" text-anchor="middle" font-size="12" fill="${PALETTE.subtext}">${esc(xLabel)}</text>
</svg>`;
}

function formatNum(v) {
  if (v === 0) return "0";
  if (Math.abs(v) >= 1000) return v.toLocaleString("en-US", { maximumFractionDigits: 0 });
  if (Math.abs(v) < 1 && v !== 0) return v.toPrecision(2).replace(/\.?0+$/, "");
  return Number(v.toFixed(2)).toString();
}

export { PALETTE };
