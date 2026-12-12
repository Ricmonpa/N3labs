import type { Report } from "@/lib/geo-visibility/report.ts";
import { pct, range, Section } from "./report-ui";

/** Sitio × marca: cuando la IA cita ese sitio, a quién nombra. Y qué páginas propias enlaza. */
export default function SourceBrandMap({ report }: { report: Report }) {
  const rows = report.bySource ?? [];
  const pages = report.ownPages ?? [];
  const b = report.brand.name;
  const cols = report.shareOfVoice
    .map((x, i) => ({ name: x.name, i, rate: x.overall.rate }))
    .sort((x, y) => (x.i === 0 ? -1 : y.i === 0 ? 1 : y.rate - x.rate));

  return (
    <>
      {rows.length > 1 && cols.length > 1 && (
        <Section
          title="Qué sitio acompaña a qué marca"
          intro={`Cuando la IA cita cada sitio, qué tan seguido nombra a cada marca. Los sitios donde aparece tu competencia y ${b} no, son los primeros por trabajar.`}
        >
          <div className="overflow-x-auto -mx-1 px-1">
            <table className="w-full text-sm border-separate border-spacing-[2px] min-w-[560px]">
              <thead>
                <tr className="text-xs text-zinc-500">
                  <th className="sticky left-0 z-10 bg-[#0b0b11] py-2 pr-3 text-left font-medium print:bg-white">Sitio</th>
                  {cols.map((c) => (
                    <th key={c.name} className={`px-1 py-2 font-medium text-center ${c.i === 0 ? "text-red-300" : ""}`}>
                      <span className="block max-w-[6.5rem] mx-auto truncate" title={c.name}>
                        {c.name}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.domain}>
                    <th scope="row" className="sticky left-0 z-10 bg-[#0b0b11] py-1.5 pr-3 text-left font-normal print:bg-white">
                      <span className="block max-w-[9rem] sm:max-w-[14rem] truncate font-mono text-[13px] text-zinc-200 print:text-zinc-800" title={r.domain}>
                        {r.domain}
                      </span>
                      <span className="block text-[11px] text-zinc-500">{r.cells[0].n} respuestas</span>
                    </th>
                    {cols.map((c) => {
                      const cell = r.cells[c.i];
                      return (
                        <td
                          key={c.name}
                          title={`Cuando cita ${r.domain}, nombra a ${c.name} en ${cell.hits} de ${cell.n} respuestas (rango probable ${range(cell)})`}
                          className={`rounded text-center tabular-nums py-2 px-1 text-white print:text-black ${c.i === 0 ? "ring-1 ring-inset ring-red-400/60" : ""}`}
                          style={{ background: `rgba(57, 135, 229, ${0.06 + cell.rate * 0.74})` }}
                        >
                          {pct(cell.rate)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-zinc-500">Solo preguntas que no te nombran. Muestra que van juntos, no que el sitio sea la causa.</p>
        </Section>
      )}

      {report.ownPages && (
        <Section title="Tus páginas que la IA enlaza" intro={pages.length ? "Estas ya funcionan como fuente: mantenlas al día y úsalas de modelo para las nuevas." : undefined}>
          {pages.length ? (
            <ul className="divide-y divide-white/[0.06]">
              {pages.map((p) => (
                <li key={p.url} className="flex items-baseline justify-between gap-4 py-2 text-sm">
                  <a href={p.url} target="_blank" rel="noopener noreferrer nofollow" className="min-w-0 break-all font-mono text-[13px] text-zinc-200 hover:text-white hover:underline print:text-zinc-800">
                    {p.url.replace(/^https?:\/\/(www\.)?/, "")}
                  </a>
                  <span className="shrink-0 text-zinc-400 tabular-nums">
                    {p.answers} {p.answers === 1 ? "respuesta" : "respuestas"}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-zinc-400">Ninguna respuesta enlazó una página de {b}. La IA contesta con lo que dicen otros sitios.</p>
          )}
          {pages.length > 0 && report.engines.some((e) => e.id === "gemini") && (
            <p className="mt-3 text-xs text-zinc-500">Gemini solo informa el dominio, no la página exacta: sus enlaces cuentan como la portada.</p>
          )}
        </Section>
      )}
    </>
  );
}
