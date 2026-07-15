"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ethers } from "ethers";
import {
  Connection,
  ConnMode,
  Deployment,
  RecipientB,
  STATUS_LABEL,
  TxResult,
  attemptTamper,
  connect,
  disburse,
  explorerUrl,
  getAllRecipients,
  getDeployment,
  isLocalChain,
  registerRecipient,
  verifyRecipient,
} from "@/lib/systemB";
import { mockRecipient } from "@/lib/names";
import { rupiah, shortWallet } from "@/lib/format";


export default function SystemBCard() {
  const [dep, setDep] = useState<Deployment | null>(null);
  const [depError, setDepError] = useState<string | null>(null);
  const [conn, setConn] = useState<Connection | null>(null);
  const [recipients, setRecipients] = useState<RecipientB[]>([]);
  const [nama, setNama] = useState("");
  const [jumlah, setJumlah] = useState("");
  const [busy, setBusy] = useState(false);
  const [lastTx, setLastTx] = useState<TxResult | null>(null);
  const [tamperMsg, setTamperMsg] = useState<string | null>(null);
  const [tamperHash, setTamperHash] = useState<string | null>(null);
  const [flashWallet, setFlashWallet] = useState<string | null>(null);
  const seedRef = useRef(0); // advances the mock pool per registration (varied names/amounts)

  useEffect(() => {
    let active = true;
    let id: ReturnType<typeof setInterval> | undefined;
    const load = async () => {
      try {
        const d = await getDeployment();
        if (!active) return true;
        setDep(d);
        setDepError(null);
        return true;
      } catch (e: any) {
        if (!active) return true;
        setDepError(e.message);
        return false;
      }
    };
    // Poll until the contract is deployed, so opening the dashboard before deployment
    // (or before the chain is up) recovers automatically once it becomes available.
    load().then((ok) => {
      if (!ok) id = setInterval(async () => (await load()) && id && clearInterval(id), 2500);
    });
    return () => {
      active = false;
      if (id) clearInterval(id);
    };
  }, []);

  const refresh = useCallback(async () => {
    if (!dep) return;
    try {
      setRecipients(await getAllRecipients(dep));
    } catch {
      /* node may be down */
    }
  }, [dep]);

  useEffect(() => {
    if (dep) refresh();
  }, [dep, refresh]);

  const doConnect = async (mode: ConnMode) => {
    if (!dep) return;
    setBusy(true);
    try {
      setConn(await connect(dep, mode));
      await refresh();
    } catch (e: any) {
      setTamperMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  const doRegister = async () => {
    if (!conn || !dep) return;
    setBusy(true);
    setTamperMsg(null);
    try {
      const m = mockRecipient(seedRef.current++);
      const name = nama || m.name;
      const wallet = ethers.Wallet.createRandom().address;
      const res = await registerRecipient(conn, m.nik, name, wallet, BigInt(jumlah || m.amount));
      setLastTx(res);
      setNama("");
      await refresh();
    } catch (e: any) {
      setTamperMsg(e.reason || e.shortMessage || e.message);
    } finally {
      setBusy(false);
    }
  };

  const doSeed = async () => {
    if (!conn || !dep) return;
    setBusy(true);
    setTamperMsg(null);
    try {
      const wallets: string[] = [];
      for (let k = 0; k < 5; k++) {
        const m = mockRecipient(seedRef.current++);
        const wallet = ethers.Wallet.createRandom().address;
        const res = await registerRecipient(conn, m.nik, m.name, wallet, BigInt(m.amount));
        setLastTx(res);
        wallets.push(wallet);
      }
      // Advance the first recipient through the full lifecycle so the demo shows a
      // Registered / Verified / Disbursed mix (and a minted DBT balance).
      if (conn.isAdmin && wallets[0]) {
        await verifyRecipient(conn, wallets[0]);
        await disburse(conn, wallets[0]);
      }
      await refresh();
    } catch (e: any) {
      setTamperMsg(e.reason || e.shortMessage || e.message);
    } finally {
      setBusy(false);
    }
  };

  const doTamper = async (wallet: string) => {
    if (!conn) return;
    setBusy(true);
    setTamperMsg(null);
    setTamperHash(null);
    try {
      const asAttacker = conn.mode === "dev"; // in dev mode we can use a real non-admin wallet
      const res = await attemptTamper(conn, wallet, asAttacker);
      setTamperMsg(
        res.reverted
          ? `🛡️ Tamper BLOCKED by the blockchain — ${res.reason}`
          : "Unexpected: tamper succeeded (should be impossible)"
      );
      setTamperHash(res.hash);
      setFlashWallet(wallet);
      setTimeout(() => setFlashWallet(null), 1600);
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const doVerify = async (wallet: string) => {
    if (!conn) return;
    setBusy(true);
    setTamperMsg(null);
    try {
      const res = await verifyRecipient(conn, wallet);
      setLastTx(res);
      await refresh();
    } catch (e: any) {
      setTamperMsg(e.reason || e.shortMessage || e.message);
    } finally {
      setBusy(false);
    }
  };

  const doDisburse = async (wallet: string) => {
    if (!conn) return;
    setBusy(true);
    try {
      const res = await disburse(conn, wallet);
      setLastTx(res);
      await refresh();
    } catch (e: any) {
      setTamperMsg(e.reason || e.shortMessage || e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="flex flex-col rounded-2xl border-2 border-green-200 bg-white shadow-sm">
      <div className="rounded-t-2xl bg-green-50 px-5 py-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-green-700">System B · Blockchain</h2>
            <p className="text-xs text-green-600/80">
              Solidity smart contract ·{" "}
              {dep ? (isLocalChain(dep) ? "local Hardhat chain" : dep.network) : "…"}
            </p>
          </div>
          <ConnBadge conn={conn} />
        </div>
        <div className="mt-3 flex flex-wrap gap-2 text-[11px] font-medium">
          <Badge tone="green">Admin-only writes</Badge>
          <Badge tone="green">Immutable</Badge>
          <Badge tone="green">On-chain audit trail</Badge>
        </div>
      </div>

      <div className="flex-1 space-y-4 p-5">
        {depError && (
          <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
            {depError} Deploy it:{" "}
            <code className="text-xs">cd system-b &amp;&amp; npx hardhat run scripts/deploy.js --network localhost</code>
          </p>
        )}

        {dep && (
          <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-500">
            <div>
              Contract: <span className="font-mono text-slate-700">{dep.address}</span>
            </div>
            <div>
              Admin: <span className="font-mono text-slate-700">{dep.admin.slice(0, 10)}…</span>
            </div>
          </div>
        )}

        {/* Connect controls */}
        {!conn && dep && (
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => doConnect("metamask")}
              disabled={busy}
              className="rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-40"
            >
              Connect MetaMask
            </button>
            {isLocalChain(dep) && (
              <button
                onClick={() => doConnect("dev")}
                disabled={busy}
                className="rounded-lg border border-green-600 px-4 py-2 text-sm font-semibold text-green-700 hover:bg-green-50 disabled:opacity-40"
              >
                Use Dev-Wallet (no MetaMask)
              </button>
            )}
          </div>
        )}

        {/* Register form */}
        {conn && (
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex-1">
              <span className="mb-1 block text-xs font-medium text-slate-500">Recipient name</span>
              <input
                value={nama}
                onChange={(e) => setNama(e.target.value)}
                placeholder="Budi Santoso"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-green-400"
              />
            </label>
            <label className="w-32">
              <span className="mb-1 block text-xs font-medium text-slate-500">Amount (Rp)</span>
              <input
                value={jumlah}
                onChange={(e) => setJumlah(e.target.value)}
                placeholder="auto"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-green-400"
              />
            </label>
            <button
              onClick={doRegister}
              disabled={busy || !conn.isAdmin}
              title={conn.isAdmin ? "" : "Connected wallet is not the admin"}
              className="rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-40"
            >
              Register on-chain
            </button>
            <button
              onClick={doSeed}
              disabled={busy || !conn.isAdmin}
              title="Register 5 sample recipients and run one through the full lifecycle"
              className="rounded-lg border border-green-600 px-3 py-2 text-sm font-semibold text-green-700 hover:bg-green-50 disabled:opacity-40"
            >
              Seed 5
            </button>
          </div>
        )}
        {conn && !conn.isAdmin && (
          <p className="text-xs text-amber-600">
            Connected wallet is not the admin — writes will be rejected by <code>onlyAdmin</code> (that is the
            access-control demo).
          </p>
        )}

        {/* Recipients table */}
        <div className="overflow-hidden rounded-lg border border-slate-200">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-3 py-2">Name</th>
                <th className="px-3 py-2">Wallet</th>
                <th className="px-3 py-2 text-right">Amount</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {recipients.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-3 py-6 text-center text-slate-400">
                    {conn ? "No recipients yet — register one." : "Connect a wallet to begin."}
                  </td>
                </tr>
              )}
              {recipients.map((r) => (
                <tr
                  key={r.wallet}
                  className={`border-t border-slate-100 ${flashWallet === r.wallet ? "tamper-flash" : ""}`}
                >
                  <td className="px-3 py-2">
                    <div className="font-medium text-slate-800">{r.name}</div>
                    <div className="font-mono text-[11px] text-slate-400">NIK {r.nik || "—"}</div>
                  </td>
                  <td className="px-3 py-2 font-mono text-xs text-slate-500">{shortWallet(r.wallet)}</td>
                  <td className="px-3 py-2 text-right font-mono text-slate-700">{rupiah(r.amount)}</td>
                  <td className="px-3 py-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs ${
                        r.status === 3
                          ? "bg-green-100 text-green-700"
                          : r.status === 2
                          ? "bg-blue-100 text-blue-700"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {STATUS_LABEL[r.status] ?? "?"}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right">
                    {conn && (
                      <div className="flex justify-end gap-1">
                        <button
                          onClick={() => doTamper(r.wallet)}
                          disabled={busy}
                          className="rounded-md bg-slate-800 px-2.5 py-1 text-xs font-semibold text-white hover:bg-black disabled:opacity-40"
                          title="Try to overwrite this record (will revert)"
                        >
                          Tamper
                        </button>
                        {conn.isAdmin && r.status === 1 && (
                          <button
                            onClick={() => doVerify(r.wallet)}
                            disabled={busy}
                            className="rounded-md border border-blue-600 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-40"
                          >
                            Verify
                          </button>
                        )}
                        {conn.isAdmin && r.status === 2 && (
                          <button
                            onClick={() => doDisburse(r.wallet)}
                            disabled={busy}
                            className="rounded-md border border-green-600 px-2.5 py-1 text-xs font-semibold text-green-700 hover:bg-green-50 disabled:opacity-40"
                          >
                            Disburse
                          </button>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {tamperMsg && (
          <div className="fade-in rounded-lg border border-green-200 bg-green-50 p-3 text-xs text-green-800">
            <p>{tamperMsg}</p>
            {tamperHash && dep && (
              <p className="mt-1 text-green-700">
                The blocked attempt is permanently recorded as a{" "}
                <b>failed transaction</b>:{" "}
                {explorerUrl(dep, tamperHash) ? (
                  <a href={explorerUrl(dep, tamperHash)!} target="_blank" rel="noreferrer" className="underline">
                    view on Etherscan →
                  </a>
                ) : (
                  <span className="font-mono">{tamperHash.slice(0, 18)}… (local chain)</span>
                )}
              </p>
            )}
          </div>
        )}

        {lastTx && dep && (
          <div className="fade-in rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
            <p className="font-semibold text-slate-700">✅ Transaction confirmed (permanent on-chain record)</p>
            <div className="mt-1 space-y-0.5 text-slate-500">
              <div>
                tx: <span className="font-mono">{lastTx.hash.slice(0, 18)}…</span>
              </div>
              <div>
                gas used: {Number(lastTx.gasUsed).toLocaleString()} · fee: {Number(lastTx.feeEth).toFixed(8)} ETH ·
                block #{lastTx.blockNumber}
              </div>
              {explorerUrl(dep, lastTx.hash) && (
                <a
                  href={explorerUrl(dep, lastTx.hash)!}
                  target="_blank"
                  rel="noreferrer"
                  className="text-green-700 underline"
                >
                  View on Etherscan →
                </a>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="rounded-b-2xl border-t border-slate-100 px-5 py-3 text-xs text-slate-400">
        Every write is a signed transaction with a permanent event log — nothing can be silently edited or deleted.
      </div>
    </section>
  );
}

function ConnBadge({ conn }: { conn: Connection | null }) {
  if (!conn) return <span className="text-xs text-slate-400">not connected</span>;
  return (
    <span className="flex items-center gap-1.5 text-xs text-slate-500">
      <span className="h-2 w-2 rounded-full bg-green-500" />
      {conn.mode === "dev" ? "dev-wallet" : "MetaMask"} · {conn.address.slice(0, 6)}…
    </span>
  );
}

function Badge({ children, tone }: { children: React.ReactNode; tone: "red" | "green" }) {
  const cls = tone === "red" ? "bg-red-100 text-red-700" : "bg-green-100 text-green-700";
  return <span className={`rounded-full px-2 py-0.5 ${cls}`}>{children}</span>;
}
