"use client";

import { useCallback, useState } from "react";
import { LayoutDashboard, Bot, Trophy, Search, Link2, ListChecks, MessagesSquare, PenLine, BookOpen, ListTodo, MousePointerClick, Globe, Printer, RotateCcw, Calendar, LineChart } from "lucide-react";
import type { ScoredAnswer } from "@/lib/geo-visibility/answers.ts";
import AnswersBrowser from "./AnswersBrowser";
import NextSteps from "./NextSteps";
import type { AuditReport } from "@/lib/geo/audit";
import type { Report } from "@/lib/geo-visibility/report.ts";
import type { Lang } from "@/lib/translations";
import ReportView, { type ReportPart } from "@/components/panel/ReportView";
import Readability from "@/components/geo/Readability";
import { ENGEL_CALENDLY } from "@/components/Calendly";

type Tab = { id: string; label: string; icon: typeof Bot; parts?: ReportPart[] };

/** Scan del que salió el informe: con él se piden las respuestas completas. */
export type ScanRef = { id: string; token: string };

export type DashboardProps = {
  /** Revisión técnica del sitio; puede faltar en mediciones guardadas. */
  audit: AuditReport | null;
  report: Report;
  lang: Lang;
  onReset: () => void;
  resetLabel?: string;
  sampleNote: string;
  scan?: ScanRef | null;
  /** Otra forma de pedir las respuestas (espacio del cliente), en lugar del scan. */
  answers?: () => Promise<ScoredAnswer[]>;
  previous?: { report: Report; date: string };
  trend?: React.ReactNode;
  articles?: React.ReactNode;
  facts?: React.ReactNode;
  traffic?: React.ReactNode;
  initialTab?: string;
  /** "Qué hacer ahora" como sección propia del menú, no dentro del resumen. */
  planTab?: boolean;
};

export type DashboardTab = Tab & { group: "plan" | "visibility" | "actions" };

/** Las secciones del informe y lo que muestra cada una; el diseño alrededor lo pone quien las usa. */
export function useReportTabs({ audit, report, lang, sampleNote, scan, answers, previous, trend, articles, facts, traffic, initialTab, planTab }: DashboardProps) {
  const tabs: DashboardTab[] = [
    ...(planTab ? [{ id: "plan", label: "Qué hacer ahora", icon: ListTodo, group: "plan" as const }] : []),
    { id: "summary", label: "Resumen", icon: LayoutDashboard, parts: ["summary"], group: "visibility" },
    ...(trend ? [{ id: "trend", label: "Tendencia", icon: LineChart, group: "visibility" as const }] : []),
    { id: "engines", label: "Por IA", icon: Bot, parts: ["engines"], group: "visibility" },
    ...(report.competitors.length > 0 ? [{ id: "competition", label: "Competencia", icon: Trophy, parts: ["competition"] as ReportPart[], group: "visibility" as const }] : []),
    ...(report.fanout ? [{ id: "fanout", label: "Qué busca la IA", icon: Search, parts: ["fanout"] as ReportPart[], group: "visibility" as const }] : []),
    ...(report.sources || report.citedWhenBrandIsNot.length > 0
      ? [{ id: "sources", label: "Fuentes", icon: Link2, parts: ["sources"] as ReportPart[], group: "visibility" as const }]
      : []),
    { id: "prompts", label: "Preguntas", icon: ListChecks, parts: ["prompts", "method"], group: "visibility" },
    ...(scan || answers ? [{ id: "answers", label: "Respuestas", icon: MessagesSquare, group: "visibility" as const }] : []),
    ...(articles ? [{ id: "articles", label: "Artículos", icon: PenLine, group: "actions" as const }] : []),
    ...(facts ? [{ id: "facts", label: "Tu marca", icon: BookOpen, group: "actions" as const }] : []),
    ...(traffic ? [{ id: "traffic", label: "Visitas", icon: MousePointerClick, group: "actions" as const }] : []),
    ...(audit ? [{ id: "site", label: "Sitio técnico", icon: Globe, group: "actions" as const }] : []),
  ];
  const [tab, setTab] = useState(initialTab ?? tabs[0].id);
  const fromScan = useCallback(async () => {
    const res = await fetch(`/api/geo/scan/${scan!.id}/answers`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: scan!.token }),
    });
    if (!res.ok) throw new Error(String(res.status));
    return (await res.json()) as ScoredAnswer[];
  }, [scan]);
  const loadAnswers = answers ?? fromScan;
  const site = (audit?.finalUrl ?? report.brand.domains[0] ?? report.brand.name).replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
  const current = tabs.find((t) => t.id === tab) ?? tabs[0];

  const go = (id: string) => {
    setTab(id);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const body = current.parts ? (
    <>
      <ReportView report={report} audience="client" only={current.parts} previous={previous} />
      {current.id === "summary" && !planTab && (
        <div className="mt-5">
          <NextSteps report={report} audit={audit} tabs={tabs.map((t) => t.id)} go={go} />
        </div>
      )}
      <p className="mt-3 text-xs text-zinc-500 leading-relaxed">{sampleNote}</p>
    </>
  ) : current.id === "plan" ? (
    <NextSteps report={report} audit={audit} tabs={tabs.map((t) => t.id)} go={go} />
  ) : current.id === "answers" ? (
    <AnswersBrowser load={loadAnswers} brand={report.brand} />
  ) : current.id === "trend" ? (
    trend
  ) : current.id === "articles" ? (
    articles
  ) : current.id === "facts" ? (
    facts
  ) : current.id === "traffic" ? (
    traffic
  ) : audit ? (
    <Readability report={audit} lang={lang} />
  ) : null;

  /* Al imprimir (o guardar PDF) sale el informe completo, no solo la pestaña abierta. */
  const printDoc = (
    <div className="print-doc hidden print:block">
      <ReportView report={report} audience="client" previous={previous} />
      {audit && (
        <div className="mt-8">
          <Readability report={audit} lang={lang} />
        </div>
      )}
    </div>
  );

  return { tabs, current, tab, setTab, go, body, printDoc, site };
}

export function CallCta() {
  return (
    <div className="mt-8 rounded-2xl border border-red-500/25 bg-gradient-to-br from-red-950/30 to-transparent p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
      <p className="text-sm text-zinc-300">¿Quieres que te ayudemos a subir estos números?</p>
      <a
        href={ENGEL_CALENDLY}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-2 rounded-xl bg-red-600 hover:bg-red-500 text-white font-semibold text-sm px-5 py-2.5 transition-colors"
      >
        <Calendar size={15} />
        Agendar una llamada
      </a>
    </div>
  );
}

/** Resultado del N3 GeoTool como tablero: menú de secciones y una sección a la vez. Al imprimir sale completo. */
export default function GeoToolDashboard(props: DashboardProps) {
  const { onReset, resetLabel = "Nueva medición" } = props;
  const { tabs, current, go, body, printDoc, site } = useReportTabs(props);

  return (
    <>
      <div className="grid lg:grid-cols-[13rem_minmax(0,1fr)] gap-6 print:hidden">
        <nav aria-label="Secciones del informe" className="min-w-0 lg:sticky lg:top-28 lg:self-start">
          <p className="hidden lg:block font-mono text-sm text-white break-all mb-4">{site}</p>
          <ul className="flex lg:flex-col gap-1 overflow-x-auto [scrollbar-width:none] -mx-1 px-1 pb-1 lg:pb-0">
            {tabs.map((t) => {
              const active = t.id === current.id;
              const Icon = t.icon;
              return (
                <li key={t.id} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => go(t.id)}
                    aria-current={active ? "page" : undefined}
                    className={`w-full inline-flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm whitespace-nowrap transition-colors ${
                      active ? "bg-red-600/15 text-white font-semibold border border-red-500/40" : "text-zinc-400 hover:text-white hover:bg-white/[0.04] border border-transparent"
                    }`}
                  >
                    <Icon size={15} className={active ? "text-red-400" : "text-zinc-500"} aria-hidden />
                    {t.label}
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="hidden lg:flex flex-col gap-2 mt-6 pt-6 border-t border-white/[0.06]">
            <Actions onReset={onReset} label={resetLabel} />
          </div>
        </nav>

        <div className="min-w-0">
          <p className="lg:hidden font-mono text-sm text-white break-all mb-4">{site}</p>
          {body}
          <CallCta />
          <div className="lg:hidden flex flex-wrap gap-3 mt-5">
            <Actions onReset={onReset} label={resetLabel} />
          </div>
        </div>
      </div>
      {printDoc}
    </>
  );
}

function Actions({ onReset, label }: { onReset: () => void; label: string }) {
  return (
    <>
      <button
        type="button"
        onClick={() => window.print()}
        className="inline-flex items-center gap-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-white text-sm font-semibold px-4 py-2 transition-colors"
      >
        <Printer size={15} />
        Guardar PDF
      </button>
      <button
        type="button"
        onClick={onReset}
        className="inline-flex items-center gap-2 rounded-lg border border-white/10 hover:border-red-500/50 text-zinc-300 text-sm font-semibold px-4 py-2 transition-colors"
      >
        <RotateCcw size={15} />
        {label}
      </button>
    </>
  );
}
