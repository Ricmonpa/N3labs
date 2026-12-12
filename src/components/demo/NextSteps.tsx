import { ArrowRight, Globe, LineChart, Link2, PenLine } from "lucide-react";
import type { AuditReport } from "@/lib/geo/audit";
import { buildProposal, type ProposalAction } from "@/lib/geo-visibility/proposal.ts";
import type { Report } from "@/lib/geo-visibility/report.ts";
import { Section } from "@/components/panel/report-ui";

const META: Record<ProposalAction["goto"], { icon: typeof Globe; cta: string }> = {
  articles: { icon: PenLine, cta: "Escribir artículos" },
  sources: { icon: Link2, cta: "Ver las fuentes" },
  site: { icon: Globe, cta: "Ver la revisión del sitio" },
  trend: { icon: LineChart, cta: "Programar la medición" },
};

/** Qué hacer con el resultado. Son las mismas acciones de la propuesta: salen de lo medido. */
export default function NextSteps({ report, audit, tabs, go }: { report: Report; audit: AuditReport | null; tabs: string[]; go: (id: string) => void }) {
  return (
    <Section eyebrow="Plan" title="Qué hacer ahora" intro="Sale de esta medición, en orden.">
      <ol className="divide-y divide-white/[0.06]">
        {buildProposal(report, [], audit).actions.map((a, i) => {
          const { icon: Icon, cta } = META[a.goto];
          return (
            <li key={a.title} className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-3 gap-y-3 py-4 first:pt-0 last:pb-0 sm:grid-cols-[1.75rem_minmax(0,1fr)_auto] sm:items-center">
              <span className="text-lg font-black text-red-500 tabular-nums">{i + 1}</span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white">{a.title}</p>
                <p className="mt-1 max-w-2xl text-sm text-zinc-400 leading-relaxed">{a.text}</p>
              </div>
              {tabs.includes(a.goto) && (
                <button
                  type="button"
                  onClick={() => go(a.goto)}
                  className="col-start-2 sm:col-start-3 justify-self-start inline-flex items-center gap-2 rounded-lg border border-white/10 hover:border-red-500/50 text-zinc-200 text-sm font-semibold px-3.5 py-2 transition-colors"
                >
                  <Icon size={14} className="text-red-400" /> {cta} <ArrowRight size={13} className="text-zinc-500" />
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </Section>
  );
}
