"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  RecordA,
  health,
  listA,
  registerA,
  manipulateA,
  resetA,
  SYSTEM_A_URL,
} from "@/lib/systemA";
import { mockRecipient } from "@/lib/names";
import { rupiah, shortWallet, randomAddress } from "@/lib/format";

export default function SystemACard() {
  const [online, setOnline] = useState<boolean | null>(null);
  const [records, setRecords] = useState<RecordA[]>([]);
  const [nama, setNama] = useState("");
  const [jumlah, setJumlah] = useState("");
  const [flashId, setFlashId] = useState<number | null>(null);
  const [lastTamper, setLastTamper] = useState<{ before: RecordA; after: RecordA } | null>(null);
  const [busy, setBusy] = useState(false);
  const seedRef = useRef(0); // advances the mock pool per registration (varied names/amounts)

  const refresh = useCallback(async () => {
    try {
      setRecords(await listA());
    } catch {
      /* offline */
    }
  }, []);

  useEffect(() => {
    let active = true;
    const check = async () => {
      const ok = await health();
      if (!active) return false;
      setOnline(ok);
      if (ok) refresh();
      return ok;
    };
    // Poll until System A answers, so loading the dashboard before Flask is ready
    // doesn't leave the card stuck "offline".
    check();
    const id = setInterval(async () => {
      if (await check()) clearInterval(id);
    }, 2500);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [refresh]);

  const doRegister = async () => {
    setBusy(true);
    try {
      const m = mockRecipient(seedRef.current++);
      const name = nama || m.name;
      await registerA(name, randomAddress(), Number(jumlah) || m.amount, m.nik);
      setNama("");
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const doSeed = async () => {
    setBusy(true);
    try {
      for (let k = 0; k < 5; k++) {
        const m = mockRecipient(seedRef.current++);
        await registerA(m.name, randomAddress(), m.amount, m.nik);
      }
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const doTamper = async (rec: RecordA) => {
    setBusy(true);
    try {
      // Silently rewrite the amount to 1 and redirect the wallet — the corruption.
      const res = await manipulateA(rec.id, "0xHACKER_WALLET", 1);
      setLastTamper({ before: res.before, after: res.after });
      setFlashId(rec.id);
      await refresh();
      setTimeout(() => setFlashId(null), 1600);
    } finally {
      setBusy(false);
    }
  };

  const doReset = async () => {
    setBusy(true);
    try {
      await resetA();
      setLastTamper(null);
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="flex flex-col rounded-2xl border-2 border-red-200 bg-white shadow-sm">
      <div className="rounded-t-2xl bg-red-50 px-5 py-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-red-700">System A · Centralized</h2>
            <p className="text-xs text-red-600/80">Python Flask REST API · SQLite database</p>
          </div>
          <StatusDot online={online} />
        </div>
        <div className="mt-3 flex flex-wrap gap-2 text-[11px] font-medium">
          <Badge tone="red">No authentication</Badge>
          <Badge tone="red">No audit trail</Badge>
          <Badge tone="red">Editable &amp; deletable</Badge>
        </div>
      </div>

      <div className="flex-1 space-y-4 p-5">
        {online === false && (
          <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
            System A is offline. Start it: <code className="text-xs">cd system-a &amp;&amp; python app.py</code>
            <br />
            Expected at <code className="text-xs">{SYSTEM_A_URL}</code>
          </p>
        )}

        {/* Register form */}
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex-1">
            <span className="mb-1 block text-xs font-medium text-slate-500">Recipient name</span>
            <input
              value={nama}
              onChange={(e) => setNama(e.target.value)}
              placeholder="Budi Santoso"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-red-400"
            />
          </label>
          <label className="w-32">
            <span className="mb-1 block text-xs font-medium text-slate-500">Amount (Rp)</span>
            <input
              value={jumlah}
              onChange={(e) => setJumlah(e.target.value)}
              placeholder="auto"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-red-400"
            />
          </label>
          <button
            onClick={doRegister}
            disabled={busy || !online}
            className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-40"
          >
            Register
          </button>
          <button
            onClick={doSeed}
            disabled={busy || !online}
            title="Register 5 sample recipients"
            className="rounded-lg border border-red-300 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-40"
          >
            Seed 5
          </button>
        </div>

        {/* Records table */}
        <div className="overflow-hidden rounded-lg border border-slate-200">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-3 py-2">Recipient</th>
                <th className="px-3 py-2">Wallet</th>
                <th className="px-3 py-2 text-right">Amount</th>
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {records.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-3 py-6 text-center text-slate-400">
                    No records yet — register one above.
                  </td>
                </tr>
              )}
              {records.map((r) => (
                <tr
                  key={r.id}
                  className={`border-t border-slate-100 ${flashId === r.id ? "tamper-flash" : ""}`}
                >
                  <td className="px-3 py-2">
                    <div className="font-medium text-slate-800">{r.nama}</div>
                    <div className="font-mono text-[11px] text-slate-400">NIK {r.nik || "—"}</div>
                  </td>
                  <td className="px-3 py-2 font-mono text-xs text-slate-500">{shortWallet(r.alamat_wallet)}</td>
                  <td className={`px-3 py-2 text-right font-mono ${r.jumlah === 1 ? "font-bold text-red-600" : "text-slate-700"}`}>
                    {rupiah(r.jumlah)}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <button
                      onClick={() => doTamper(r)}
                      disabled={busy}
                      className="rounded-md bg-slate-800 px-2.5 py-1 text-xs font-semibold text-white hover:bg-black disabled:opacity-40"
                      title="Silently overwrite this record (PUT /manipulate)"
                    >
                      Tamper
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {lastTamper && (
          <div className="fade-in rounded-lg border border-red-200 bg-red-50 p-3 text-xs">
            <p className="font-semibold text-red-700">⚠ Record silently altered — no trace left behind</p>
            <div className="mt-1 grid grid-cols-2 gap-2 text-slate-600">
              <div>
                <span className="text-slate-400">before:</span> {rupiah(lastTamper.before.jumlah)} →{" "}
                {shortWallet(lastTamper.before.alamat_wallet)}
              </div>
              <div>
                <span className="text-slate-400">after:</span>{" "}
                <span className="font-bold text-red-600">{rupiah(lastTamper.after.jumlah)}</span> →{" "}
                {shortWallet(lastTamper.after.alamat_wallet)}
              </div>
            </div>
            <p className="mt-1 text-red-500">
              The API returned <code>audit_trail: null</code>. A real centralized system keeps no “before”, so
              this change is undetectable.
            </p>
          </div>
        )}
      </div>

      <div className="rounded-b-2xl border-t border-slate-100 px-5 py-3">
        <button onClick={doReset} disabled={busy} className="text-xs text-slate-400 hover:text-slate-600">
          Reset database
        </button>
      </div>
    </section>
  );
}

function StatusDot({ online }: { online: boolean | null }) {
  const color = online == null ? "bg-slate-300" : online ? "bg-green-500" : "bg-red-500";
  const label = online == null ? "checking…" : online ? "online" : "offline";
  return (
    <span className="flex items-center gap-1.5 text-xs text-slate-500">
      <span className={`h-2 w-2 rounded-full ${color}`} /> {label}
    </span>
  );
}

function Badge({ children, tone }: { children: React.ReactNode; tone: "red" | "green" }) {
  const cls = tone === "red" ? "bg-red-100 text-red-700" : "bg-green-100 text-green-700";
  return <span className={`rounded-full px-2 py-0.5 ${cls}`}>{children}</span>;
}
