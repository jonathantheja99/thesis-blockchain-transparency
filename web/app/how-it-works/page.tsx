"use client";

import { useCallback, useEffect, useState } from "react";
import { AuditEntry, Deployment, explorerUrl, getAuditLog, getDeployment } from "@/lib/systemB";

export default function HowItWorksPage() {
  return (
    <div className="space-y-8">
      <section className="rounded-2xl bg-white p-6 shadow-sm">
        <h2 className="text-xl font-bold text-slate-900">How System B works</h2>
        <p className="mt-2 max-w-3xl text-sm text-slate-600">
          Every action on the blockchain goes through a smart-contract function that checks
          permissions, enforces immutability, and writes a permanent event to the ledger. Below
          is the <b>live audit log</b> read straight from the contract, followed by the exact
          mechanism — which function runs, and what makes each condition pass or fail.
        </p>
      </section>

      <AuditLog />
      <Mechanism />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Live audit log
// ---------------------------------------------------------------------------
function AuditLog() {
  const [dep, setDep] = useState<Deployment | null>(null);
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const d = await getDeployment();
      setDep(d);
      setEntries(await getAuditLog(d));
      setErr(null);
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const kindStyle: Record<string, string> = {
    register: "bg-green-100 text-green-700",
    verify: "bg-blue-100 text-blue-700",
    disburse: "bg-emerald-100 text-emerald-700",
    transfer: "bg-purple-100 text-purple-700",
    mint: "bg-emerald-100 text-emerald-700",
  };

  return (
    <section className="rounded-2xl bg-white p-6 shadow-sm">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-bold text-slate-900">Live on-chain audit log</h3>
        <button
          onClick={load}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
        >
          ↻ Refresh
        </button>
      </div>
      <p className="mt-1 text-xs text-slate-500">
        Read directly from the contract&apos;s events — this is the tamper-proof history. Blocked
        tamper attempts don&apos;t appear here (they change nothing); they show up as{" "}
        <b>failed transactions</b> on the explorer instead.
      </p>

      {err && (
        <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          {err} — start the chain and deploy the contract, or connect on the Live Demo tab first.
        </p>
      )}

      {!err && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th className="px-3 py-2">Action</th>
                <th className="px-3 py-2">Function</th>
                <th className="px-3 py-2">Details</th>
                <th className="px-3 py-2">Caller</th>
                <th className="px-3 py-2">Block</th>
                <th className="px-3 py-2">Tx</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center text-slate-400">
                    Loading events…
                  </td>
                </tr>
              )}
              {!loading && entries.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center text-slate-400">
                    No events yet. Register a recipient on the Live Demo tab to create the first log entry.
                  </td>
                </tr>
              )}
              {entries.map((e, i) => (
                <tr key={`${e.txHash}-${i}`} className="border-t border-slate-100 align-top">
                  <td className="px-3 py-2">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${kindStyle[e.kind]}`}>
                      {e.kind}
                    </span>
                  </td>
                  <td className="px-3 py-2 font-mono text-xs text-slate-600">{e.fn}</td>
                  <td className="px-3 py-2 text-slate-700">{e.description}</td>
                  <td className="px-3 py-2 font-mono text-xs text-slate-500">{e.actor.slice(0, 10)}…</td>
                  <td className="px-3 py-2 text-slate-400">#{e.block}</td>
                  <td className="px-3 py-2">
                    {dep && explorerUrl(dep, e.txHash) ? (
                      <a
                        href={explorerUrl(dep, e.txHash)!}
                        target="_blank"
                        rel="noreferrer"
                        className="font-mono text-xs text-green-700 underline"
                      >
                        {e.txHash.slice(0, 10)}…
                      </a>
                    ) : (
                      <span className="font-mono text-xs text-slate-400">{e.txHash.slice(0, 10)}…</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Mechanism walkthrough (static, annotated)
// ---------------------------------------------------------------------------
function Mechanism() {
  return (
    <section className="space-y-6">
      <h3 className="text-lg font-bold text-slate-900">The mechanism — what triggers each condition</h3>

      <Flow />

      <Func
        title="registerRecipient(nik, name, wallet, amount)"
        subtitle="Lifecycle step 1 — the only way to create a record; enforces the program budget."
        checks={[
          ["onlyAdmin", "msg.sender must equal the admin (deployer). Any other caller → revert. This is access control."],
          ["wallet ≠ 0x0 / nik ≠ empty", "Identity and address must be real."],
          ["amount > 0", "No zero-value records."],
          ["!alreadyRegistered", "IMMUTABILITY: a wallet can be registered only once. Re-registering reverts, so there is no way to silently overwrite — unlike System A's PUT /manipulate."],
          ["within budget", "totalAllocated + amount ≤ totalBudget — on-chain fiscal control."],
        ]}
        emits={["RecipientRegistered(...)  // permanent audit entry"]}
        code={`function registerRecipient(string _nik, string _name, address _wallet, uint256 _amount)
    external onlyAdmin
{
    require(_wallet != address(0), "...kosong.");
    require(bytes(_nik).length > 0, "...NIK kosong.");
    require(_amount > 0,          "...lebih dari 0.");
    require(!recipients[_wallet].exists, "...sudah terdaftar (immutable).");
    require(totalAllocated + _amount <= totalBudget, "...melebihi anggaran.");

    recipients[_wallet] = Recipient({ nik:_nik, name:_name, ..., status: Registered });
    totalAllocated += _amount;
    emit RecipientRegistered(_wallet, _nik, _name, _amount, msg.sender, block.timestamp);
}`}
      />

      <Func
        title="verifyRecipient(wallet) → disburseFunds(wallet)"
        subtitle="Lifecycle steps 2 & 3 — separation of duties, forward-only status, DBT minted at disbursement."
        checks={[
          ["onlyVerifier / onlyAdmin", "Verification and disbursement are separate roles (separation of duties)."],
          ["forward-only status", "Registered → Verified → Disbursed. Status can never move backward or skip — a record can't be 'un-disbursed' or silently reset."],
          ["disburse requires Verified", "Funds (DBT) are minted only after eligibility is verified."],
        ]}
        emits={["RecipientVerified(...)", "FundDisbursed(...)", "Transfer(0x0 → wallet, amount·10¹⁸)  // ERC-20 mint"]}
        code={`function verifyRecipient(address _wallet) external onlyVerifier {
    require(recipients[_wallet].status == Status.Registered, "...tidak valid.");
    recipients[_wallet].status = Status.Verified;
    emit RecipientVerified(_wallet, msg.sender, block.timestamp);
}
function disburseFunds(address _wallet) external onlyAdmin {
    require(recipients[_wallet].status == Status.Verified, "...harus diverifikasi.");
    recipients[_wallet].status = Status.Disbursed;
    _mint(_wallet, recipients[_wallet].amount * (10 ** decimals()));  // real DBT
    emit FundDisbursed(_wallet, recipients[_wallet].amount, msg.sender, block.timestamp);
}`}
      />

      <Func
        title="disburseFunds(wallet)"
        subtitle="A separate, one-time, logged action — proving even follow-ups leave a trace."
        checks={[
          ["onlyAdmin", "Only the admin can disburse."],
          ["recipient exists", "Can only disburse a registered recipient."],
          ["!alreadyDisbursed", "Can only be done once."],
        ]}
        emits={["FundDisbursed(...)"]}
        code={`function disburseFunds(address _wallet) external onlyAdmin {
    require(recipients[_wallet].exists,    "...tidak ditemukan.");
    require(!recipients[_wallet].disbursed,"...sudah dicairkan.");
    recipients[_wallet].disbursed = true;
    emit FundDisbursed(_wallet, recipients[_wallet].amount, msg.sender, block.timestamp);
}`}
      />

      <div className="rounded-2xl border-2 border-red-200 bg-white p-5 shadow-sm">
        <h4 className="font-bold text-red-700">Why tampering is impossible (and always traceable)</h4>
        <ul className="mt-2 space-y-1.5 text-sm text-slate-700">
          <li>
            <b>No edit/delete function exists.</b> The contract simply has no way to change or remove a
            record. (The test suite even asserts no <code>update/edit/delete/remove</code> function is present.)
          </li>
          <li>
            <b>Overwrite reverts.</b> Calling <code>registerRecipient</code> on an existing wallet fails the{" "}
            <code>!exists</code> check.
          </li>
          <li>
            <b>Outsiders revert.</b> Any non-admin write fails <code>onlyAdmin</code>.
          </li>
          <li>
            <b>Even a blocked attempt leaves a trace.</b> When you click <i>Tamper</i>, the failing transaction
            is still broadcast and permanently recorded on the explorer as a <b>FAILED</b> transaction — it
            changed nothing, but the attempt is public forever.
          </li>
          <li>
            <b>The only write path emits events.</b> Because every successful state change goes through a
            function that emits a log (plus the ERC-20 <code>Transfer</code>), nothing can change
            &ldquo;without leaving a trace.&rdquo;
          </li>
        </ul>
      </div>
    </section>
  );
}

function Flow() {
  const steps = [
    ["1", "User action", "Admin clicks Register / Disburse (or an attacker clicks Tamper)."],
    ["2", "Sign", "MetaMask cryptographically signs the transaction with the caller's private key."],
    ["3", "Contract checks", "onlyAdmin + require() guards run on-chain."],
    ["4", "Pass → write + event", "State is written and an event is emitted (permanent audit entry)."],
    ["4b", "Fail → revert", "State is untouched; the failed tx is still recorded on the explorer."],
    ["5", "Verify", "Anyone can read the event log / balance on Etherscan — free and public."],
  ];
  return (
    <div className="rounded-2xl bg-white p-5 shadow-sm">
      <h4 className="mb-3 font-bold text-slate-900">Request flow</h4>
      <div className="flex flex-wrap gap-3">
        {steps.map(([n, t, d]) => (
          <div key={n} className="flex-1 min-w-[150px] rounded-xl border border-slate-200 p-3">
            <div className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">
              {n}
            </div>
            <div className="mt-2 text-sm font-semibold text-slate-800">{t}</div>
            <div className="mt-0.5 text-xs text-slate-500">{d}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Func({
  title,
  subtitle,
  checks,
  emits,
  code,
}: {
  title: string;
  subtitle: string;
  checks: [string, string][];
  emits: string[];
  code: string;
}) {
  return (
    <div className="rounded-2xl border-2 border-green-200 bg-white p-5 shadow-sm">
      <h4 className="font-mono text-base font-bold text-green-700">{title}</h4>
      <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>

      <div className="mt-3 grid gap-4 md:grid-cols-2">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-400">Conditions checked</div>
          <ul className="mt-1.5 space-y-1.5 text-sm">
            {checks.map(([name, desc]) => (
              <li key={name}>
                <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-700">{name}</code>{" "}
                <span className="text-slate-600">{desc}</span>
              </li>
            ))}
          </ul>
          <div className="mt-3 text-xs font-semibold uppercase tracking-wide text-slate-400">Emits (audit log)</div>
          <ul className="mt-1.5 space-y-1 text-sm text-slate-700">
            {emits.map((e) => (
              <li key={e} className="font-mono text-xs">
                {e}
              </li>
            ))}
          </ul>
        </div>
        <pre className="overflow-x-auto rounded-lg bg-slate-900 p-3 text-[11px] leading-relaxed text-slate-100">
          <code>{code}</code>
        </pre>
      </div>
    </div>
  );
}
