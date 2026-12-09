import type { Report } from "@/lib/geo-visibility/report.ts";
import { pct, range, Section } from "./report-ui";

/** Paso secuencial de un solo tono (azul) según la visibilidad: más oscuro = menos, más intenso = más. */
const cellBg = (rate: number) => `rgba(57, 135, 229, ${0.06 + rate * 0.74})`;

/** Mapa de calor tema × marca: en qué líneas de producto la IA recomienda a cada quien. */
export default function TopicHeatmap({ report }: { report: Report }) {
  const t = report.byTopic;
  if (!t || t.rows.length < 2) return null;
  const b = report.brand.name;
  // Marca primero; competidores por visibilidad general, de mayor a menor.
  const cols = report.shareOfVoice
    .map((x, i) => ({ name: x.name, i, rate: x.overall.rate }))
    .sort((x, y) => (x.i === 0 ? -1 : y.i === 0 ? 1 : y.rate - x.rate));
  const byTopic = t.by === "topic";

  return (
    <Section
      title={byTopic ? "Visibilidad por tema" : "Visibilidad por tipo de pregunta"}
      intro={`Qué tanto menciona la IA a cada marca en cada ${byTopic ? "tema" : "tipo de pregunta"}, sin que nadie la nombre. La brecha compara a ${b} con el competidor más visible de esa fila: ahí se ve dónde ganar terreno primero.`}
    >
      <div className="overflow-x-auto -mx-1 px-1">
        <table className="w-full text-sm border-separate border-spacing-[2px] min-w-[560px]">
          <thead>
            <tr className="text-xs text-zinc-500">
              <th className="sticky left-0 z-10 bg-[#0b0b11] py-2 pr-3 text-left font-medium print:bg-white">{byTopic ? "Tema" : "Tipo"}</th>
              {cols.map((c) => (
                <th key={c.name} className={`px-1 py-2 font-medium text-center ${c.i === 0 ? "text-red-300" : ""}`}>
                  <span className="block max-w-[6.5rem] mx-auto truncate" title={c.name}>
                    {c.name}
                  </span>
                </th>
              ))}
              <th className="pl-2 py-2 font-medium text-right whitespace-nowrap">Brecha</th>
            </tr>
          </thead>
          <tbody>
            {t.rows.map((r) => {
              const mine = r.cells[0];
              const best = r.cells
                .map((c, i) => ({ c, i }))
                .slice(1)
                .sort((x, y) => y.c.rate - x.c.rate)[0];
              const gap = best ? Math.round((mine.rate - best.c.rate) * 100) : null;
              const tie = best ? mine.low <= best.c.high && best.c.low <= mine.high : false;
              const leader = best ? report.shareOfVoice[best.i]?.name : undefined;
              return (
                <tr key={r.label}>
                  <th scope="row" className="sticky left-0 z-10 bg-[#0b0b11] py-1.5 pr-3 text-left font-normal print:bg-white">
                    <span className="block text-zinc-200 print:text-zinc-800">{r.label}</span>
                    <span className="block text-[11px] text-zinc-500">
                      {r.prompts} {r.prompts === 1 ? "pregunta" : "preguntas"} · {mine.n} respuestas
                    </span>
                  </th>
                  {cols.map((c) => {
                    const cell = r.cells[c.i];
                    return (
                      <td
                        key={c.name}
                        title={`${c.name} · ${r.label}: ${cell.hits} de ${cell.n} respuestas (rango probable ${range(cell)})`}
                        className={`rounded text-center tabular-nums py-2 px-1 text-white print:text-black ${c.i === 0 ? "ring-1 ring-inset ring-red-400/60" : ""}`}
                        style={{ background: cellBg(cell.rate) }}
                      >
                        {cell.n ? pct(cell.rate) : "—"}
                      </td>
                    );
                  })}
                  <td
                    className={`pl-2 text-right tabular-nums whitespace-nowrap ${gap === null || tie ? "text-zinc-400" : gap >= 0 ? "text-emerald-400" : "text-red-400"}`}
                    title={leader ? `Contra ${leader}${tie ? ": los rangos se cruzan, puede ser ruido" : ""}` : undefined}
                  >
                    {gap === null ? "—" : `${gap > 0 ? "+" : ""}${gap} pts`}
                    {tie && gap !== null && <span className="block text-[11px] text-zinc-500">empate</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-zinc-500">
        Color más intenso = más visibilidad. Pasa el cursor sobre una celda para ver la muestra y el rango probable. &quot;Empate&quot; significa que la diferencia cabe en el margen de error.
      </p>
    </Section>
  );
}
