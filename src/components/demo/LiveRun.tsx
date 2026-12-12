import { Check, Loader2, Minus } from "lucide-react";
import { ENGINE_LABEL } from "@/lib/geo-visibility/report.ts";
import type { SpaceBrandDetail } from "@/lib/panel/space";
import { ENGINE_COLOR, Swatch } from "@/components/panel/report-ui";

/** La medición en vivo: avance y las últimas respuestas conforme llegan. */
export default function LiveRun({ brand, running }: { brand: string; running: NonNullable<SpaceBrandDetail["running"]> }) {
  const { answered, total, latest } = running;
  const ratio = total ? answered / total : 0;
  return (
    <section className="rounded-2xl border border-white/[0.07] bg-gradient-to-br from-red-950/30 to-transparent p-5 sm:p-8" aria-live="polite">
      <p className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.18em] uppercase text-red-500">
        <Loader2 size={13} className="animate-spin" /> Midiendo en vivo
      </p>
      <h1 className="mt-2 text-2xl sm:text-4xl font-black text-white">¿Las IAs recomiendan a {brand}?</h1>
      <p className="mt-2 max-w-2xl text-sm text-zinc-400 leading-relaxed">
        Les hacemos las preguntas que haría tu cliente, tres veces cada una. Toma unos minutos. Puedes cerrar esta página: la medición sigue sola y el resultado queda aquí.
      </p>

      <div className="mt-6 flex items-baseline justify-between gap-3">
        <span className="text-4xl sm:text-5xl font-black text-white tabular-nums">{Math.round(ratio * 100)}%</span>
        <span className="text-sm text-zinc-400 tabular-nums">
          {answered} de {total} respuestas
        </span>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/[0.06]">
        <div className="h-full rounded-full bg-red-600 transition-all duration-1000" style={{ width: `${Math.max(ratio * 100, 2)}%` }} />
      </div>

      {latest.length > 0 && (
        <>
          <h2 className="mt-8 text-sm font-semibold text-white">Últimas respuestas</h2>
          <ul className="mt-2 divide-y divide-white/[0.06]">
            {latest.map((a) => (
              <li key={`${a.engine}-${a.prompt}-${a.run}`} className="grid gap-x-6 gap-y-1 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,17rem)]">
                <div className="min-w-0">
                  <p className="text-sm text-zinc-200">{a.prompt}</p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs text-zinc-500">
                    <Swatch color={ENGINE_COLOR[a.engine]} /> {ENGINE_LABEL[a.engine]}
                  </p>
                </div>
                <div className="min-w-0 text-sm">
                  <p className={`flex items-center gap-1.5 ${a.mentioned ? "text-emerald-400" : "text-zinc-400"}`}>
                    {a.mentioned ? <Check size={14} /> : <Minus size={14} />} {a.mentioned ? "Te menciona" : "No te menciona"}
                  </p>
                  {a.competitors.length > 0 && <p className="mt-0.5 truncate text-xs text-zinc-500">Nombra a {a.competitors.join(", ")}</p>}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
