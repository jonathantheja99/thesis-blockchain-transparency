import SystemACard from "@/components/SystemACard";
import SystemBCard from "@/components/SystemBCard";

export default function Home() {
  return (
    <div className="space-y-6">
      <section className="rounded-2xl bg-white p-6 shadow-sm">
        <h2 className="text-xl font-bold text-slate-900">Live tamper test: can you corrupt the aid-fund records?</h2>
        <p className="mt-2 max-w-3xl text-sm text-slate-600">
          Both systems manage the same government aid fund (<em>Dana Bantuan</em>). Register some recipients on each
          side, then hit <b>Tamper</b>. On <span className="font-semibold text-red-600">System A</span> the record is
          silently rewritten with no trace. On <span className="font-semibold text-green-600">System B</span> the
          blockchain rejects the tamper and every legitimate write leaves a permanent, verifiable log.
        </p>
        <div className="mt-4 flex flex-wrap gap-6 text-sm">
          <Step n={1} text="Register recipients on both systems" />
          <Step n={2} text="Click Tamper on a record in each" />
          <Step n={3} text="Watch A get corrupted, B reject it" />
          <Step n={4} text="See the results & metrics tab" />
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <SystemACard />
        <SystemBCard />
      </div>
    </div>
  );
}

function Step({ n, text }: { n: number; text: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">
        {n}
      </span>
      <span className="text-slate-600">{text}</span>
    </div>
  );
}
