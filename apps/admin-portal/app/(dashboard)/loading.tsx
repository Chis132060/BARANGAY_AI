export default function Loading() {
  return (
    <section role="status" aria-live="polite" aria-busy="true" className="mx-auto max-w-7xl space-y-6">
      <p className="text-sm font-medium text-slate-600">Loading section…</p>
      <div aria-hidden="true" className="space-y-6 motion-safe:animate-pulse">
        <div className="space-y-3"><div className="h-8 w-64 max-w-full rounded bg-slate-200" /><div className="h-4 w-96 max-w-full rounded bg-slate-200" /></div>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{Array.from({length:4},(_,i)=><div key={i} className="h-28 rounded-2xl border border-slate-200 bg-white p-4"><div className="h-4 w-24 rounded bg-slate-200"/><div className="mt-5 h-8 w-16 rounded bg-slate-200"/></div>)}</div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">{Array.from({length:7},(_,i)=><div key={i} className="flex gap-4 border-b border-slate-100 pb-4"><div className="h-10 w-10 rounded-lg bg-slate-200"/><div className="flex-1 space-y-2"><div className="h-4 w-1/2 rounded bg-slate-200"/><div className="h-3 w-1/3 rounded bg-slate-100"/></div></div>)}</div>
      </div>
    </section>
  );
}
