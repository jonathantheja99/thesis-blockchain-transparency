export default function ArchitecturePage() {
  return (
    <div className="space-y-8">
      <section className="rounded-2xl bg-white p-6 shadow-sm">
        <h2 className="text-xl font-bold text-slate-900">System Architecture</h2>
        <p className="mt-2 max-w-3xl text-sm text-slate-600">
          One dashboard drives two independent systems that manage the same government aid fund.
          System A is a conventional centralized API; System B is a blockchain smart contract. The
          experiment harness measures both. Everything you see in the Live Demo is wired to the
          components below.
        </p>
      </section>

      {/* Diagram */}
      <section className="rounded-2xl bg-white p-6 shadow-sm">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/architecture.svg" alt="System architecture diagram" className="mx-auto w-full max-w-4xl" />
      </section>

      {/* Two systems side by side */}
      <div className="grid gap-6 md:grid-cols-2">
        <Panel tone="red" title="System A — Centralized" subtitle="The control (vulnerable)">
          <Layer name="Python Flask REST API" detail="register · verify · disburse · + 5 attack endpoints" />
          <Layer name="SQLite database" detail="Single owner · mutable · no audit trail" />
          <Bullets
            tone="red"
            items={[
              "No authentication or access control",
              "No audit trail — PUT silently overwrites a record",
              "Tampering is untraceable → ~98–100% manipulation success",
            ]}
          />
        </Panel>

        <Panel tone="green" title="System B — Blockchain" subtitle="The proposed solution (secure)">
          <Layer name="DanaBantuan smart contract (Solidity + ERC-20)" detail="registerRecipient · disburseFunds · getAllRecipients · DBT token" />
          <Layer name="Ethereum ledger + Events" detail="Local Hardhat chain (demo) · Sepolia testnet (paper)" />
          <Bullets
            tone="green"
            items={[
              "Admin-only writes (onlyAdmin) + cryptographic signing",
              "Immutable — no edit/delete; re-registration reverts",
              "Events = permanent audit trail → 0% manipulation success",
            ]}
          />
        </Panel>
      </div>

      {/* Tech stack */}
      <section className="rounded-2xl bg-white p-6 shadow-sm">
        <h3 className="text-lg font-bold text-slate-900">Technology stack</h3>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stack
            title="System A"
            items={["Python 3", "Flask", "flask-cors", "SQLite", "Postman tests"]}
          />
          <Stack
            title="System B"
            items={["Solidity ^0.8.20", "OpenZeppelin ERC-20", "Hardhat", "ethers.js", "Hardhat test suite"]}
          />
          <Stack title="Dashboard" items={["Next.js 15", "React 19", "Tailwind CSS", "ethers.js", "MetaMask + dev-wallet"]} />
          <Stack title="Experiment" items={["Node.js", "ethers.js", "SVG chart gen", "HTML/Markdown report"]} />
        </div>
      </section>

      {/* Data flow comparison */}
      <section className="rounded-2xl bg-white p-6 shadow-sm">
        <h3 className="text-lg font-bold text-slate-900">Write path: A vs B</h3>
        <div className="mt-4 grid gap-6 md:grid-cols-2">
          <Path
            tone="red"
            title="System A — a write is just a memory edit"
            steps={[
              "HTTP request hits Flask",
              "No auth check",
              "Value overwritten in the list",
              "200 OK — no log, no history",
            ]}
          />
          <Path
            tone="green"
            title="System B — a write is a signed, logged transaction"
            steps={[
              "MetaMask signs the transaction",
              "onlyAdmin + require() checks run on-chain",
              "State written + event emitted (+ ERC-20 mint)",
              "Mined into a block — public & permanent on Etherscan",
            ]}
          />
        </div>
      </section>
    </div>
  );
}

function Panel({
  tone,
  title,
  subtitle,
  children,
}: {
  tone: "red" | "green";
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  const border = tone === "red" ? "border-red-200" : "border-green-200";
  const head = tone === "red" ? "text-red-700" : "text-green-700";
  return (
    <div className={`rounded-2xl border-2 ${border} bg-white p-5 shadow-sm`}>
      <h3 className={`text-lg font-bold ${head}`}>{title}</h3>
      <p className="text-xs text-slate-500">{subtitle}</p>
      <div className="mt-3 space-y-2">{children}</div>
    </div>
  );
}

function Layer({ name, detail }: { name: string; detail: string }) {
  return (
    <div className="rounded-lg bg-slate-50 p-3">
      <div className="text-sm font-semibold text-slate-800">{name}</div>
      <div className="text-xs text-slate-500">{detail}</div>
    </div>
  );
}

function Bullets({ tone, items }: { tone: "red" | "green"; items: string[] }) {
  const color = tone === "red" ? "text-red-600" : "text-green-600";
  const mark = tone === "red" ? "✗" : "✓";
  return (
    <ul className="space-y-1 pt-1 text-sm">
      {items.map((it) => (
        <li key={it} className={color}>
          <span className="font-bold">{mark}</span> <span className="text-slate-700">{it}</span>
        </li>
      ))}
    </ul>
  );
}

function Stack({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="rounded-xl border border-slate-200 p-4">
      <div className="text-sm font-bold text-slate-800">{title}</div>
      <ul className="mt-2 space-y-1 text-xs text-slate-600">
        {items.map((i) => (
          <li key={i}>· {i}</li>
        ))}
      </ul>
    </div>
  );
}

function Path({ tone, title, steps }: { tone: "red" | "green"; title: string; steps: string[] }) {
  const dot = tone === "red" ? "bg-red-500" : "bg-green-500";
  const head = tone === "red" ? "text-red-700" : "text-green-700";
  return (
    <div className="rounded-xl border border-slate-200 p-4">
      <div className={`mb-3 text-sm font-bold ${head}`}>{title}</div>
      <ol className="space-y-2">
        {steps.map((s, i) => (
          <li key={i} className="flex items-start gap-2 text-sm text-slate-700">
            <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${dot}`} />
            {s}
          </li>
        ))}
      </ol>
    </div>
  );
}
