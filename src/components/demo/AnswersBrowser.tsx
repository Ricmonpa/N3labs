"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, Loader2, Search, X } from "lucide-react";
import type { ScoredAnswer } from "@/lib/geo-visibility/answers.ts";
import type { Entity } from "@/lib/geo-visibility/types.ts";
import { ENGINE_LABEL } from "@/lib/geo-visibility/report.ts";
import { ENGINE_COLOR, Section } from "@/components/panel/report-ui";

const norm = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

type Filters = { engine: string; mention: "" | "yes" | "no"; kind: "" | "unbranded" | "brand"; topic: string; q: string };

/** Todas las respuestas detrás del informe: filtrables, y cada una se lee como chat. */
export default function AnswersBrowser({ load, brand }: { load: () => Promise<ScoredAnswer[]>; brand: Entity }) {
  const [answers, setAnswers] = useState<ScoredAnswer[] | null>(null);
  const [error, setError] = useState(false);
  const [f, setF] = useState<Filters>({ engine: "", mention: "", kind: "unbranded", topic: "", q: "" });
  const [open, setOpen] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    load()
      .then((a) => alive && setAnswers(a))
      .catch(() => alive && setError(true));
    return () => {
      alive = false;
    };
  }, [load]);

  const engines = useMemo(() => [...new Set((answers ?? []).map((a) => a.engine))], [answers]);
  const topics = useMemo(() => [...new Set((answers ?? []).map((a) => a.topic).filter((t): t is string => !!t))], [answers]);
  const rows = useMemo(() => {
    const q = norm(f.q.trim());
    return (answers ?? []).filter(
      (a) =>
        (!f.engine || a.engine === f.engine) &&
        (!f.mention || a.mentioned === (f.mention === "yes")) &&
        (!f.kind || (f.kind === "brand") === (a.type === "brand")) &&
        (!f.topic || a.topic === f.topic) &&
        (!q || norm(a.prompt).includes(q) || norm(a.text).includes(q)),
    );
  }, [answers, f]);

  const set = (patch: Partial<Filters>) => {
    setF((x) => ({ ...x, ...patch }));
    setOpen(null);
  };

  const select = "rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-sm text-zinc-200 focus:outline-none focus:border-white/25";
  const mentioned = rows.filter((a) => a.mentioned).length;

  return (
    <Section title="Respuestas" intro="Lo que contestó cada IA, una por una. Filtra y abre cualquiera para leerla completa: así puedes revisar de dónde sale cada número del informe.">
      {!answers ? (
        <p className="flex items-center gap-2 text-sm text-zinc-400">
          {error ? "No pudimos cargar las respuestas. Intenta de nuevo en un momento." : (<><Loader2 size={14} className="animate-spin" /> Cargando respuestas…</>)}
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative flex-1 basis-full sm:basis-auto min-w-[16rem]">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-500" />
              <input
                value={f.q}
                onChange={(e) => set({ q: e.target.value })}
                placeholder="Buscar en preguntas y respuestas…"
                className={`${select} w-full pl-8`}
              />
            </label>
            <select aria-label="IA" value={f.engine} onChange={(e) => set({ engine: e.target.value })} className={select}>
              <option value="">Todas las IAs</option>
              {engines.map((e) => (
                <option key={e} value={e}>
                  {ENGINE_LABEL[e]}
                </option>
              ))}
            </select>
            <select aria-label="Mención" value={f.mention} onChange={(e) => set({ mention: e.target.value as Filters["mention"] })} className={select}>
              <option value="">Con y sin mención</option>
              <option value="yes">Te menciona</option>
              <option value="no">No te menciona</option>
            </select>
            <select aria-label="Tipo de pregunta" value={f.kind} onChange={(e) => set({ kind: e.target.value as Filters["kind"] })} className={select}>
              <option value="unbranded">Sin tu nombre</option>
              <option value="brand">Con tu nombre</option>
              <option value="">Todas las preguntas</option>
            </select>
            {topics.length > 1 && (
              <select aria-label="Tema" value={f.topic} onChange={(e) => set({ topic: e.target.value })} className={select}>
                <option value="">Todos los temas</option>
                {topics.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            )}
          </div>

          <p className="mt-3 text-xs text-zinc-500">
            {rows.length} {rows.length === 1 ? "respuesta" : "respuestas"} · {brand.name} aparece en {mentioned}
          </p>

          <div className="mt-2 overflow-x-auto rounded-xl border border-white/[0.07]">
            <table className="w-full text-sm min-w-[640px]">
              <thead>
                <tr className="text-left text-xs text-zinc-500 bg-white/[0.02]">
                  <th className="py-2.5 px-3 font-medium">IA</th>
                  <th className="py-2.5 px-3 font-medium">Pregunta</th>
                  <th className="py-2.5 px-3 font-medium whitespace-nowrap">Te menciona</th>
                  <th className="py-2.5 px-3 font-medium">Competidores</th>
                  <th className="py-2.5 px-3 font-medium whitespace-nowrap">Enlaza tu sitio</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 300).map((a, i) => (
                  <tr
                    key={`${a.engine}-${a.promptId}-${a.run}`}
                    onClick={() => setOpen(i)}
                    className="border-t border-white/[0.06] cursor-pointer hover:bg-white/[0.04] align-top"
                  >
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <EngineTag engine={a.engine} />
                    </td>
                    <td className="py-2.5 px-3">
                      <button type="button" className="text-left text-zinc-200 hover:text-white line-clamp-2">
                        {a.prompt}
                      </button>
                      {a.topic && <span className="block text-[11px] text-zinc-500 mt-0.5">{a.topic}</span>}
                    </td>
                    <td className="py-2.5 px-3">
                      <YesNo yes={a.mentioned} />
                    </td>
                    <td className="py-2.5 px-3">
                      <Competitors names={a.competitors} />
                    </td>
                    <td className="py-2.5 px-3">
                      <YesNo yes={a.cited} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length === 0 && <p className="p-4 text-sm text-zinc-500">Ninguna respuesta con estos filtros.</p>}
          </div>
          {rows.length > 300 && <p className="mt-2 text-xs text-zinc-500">Mostramos las primeras 300. Usa los filtros para acotar.</p>}

          {open !== null && rows[open] && (
            <ChatView
              answer={rows[open]}
              brand={brand}
              position={`${open + 1} de ${rows.length}`}
              onClose={() => setOpen(null)}
              onPrev={open > 0 ? () => setOpen(open - 1) : undefined}
              onNext={open < rows.length - 1 ? () => setOpen(open + 1) : undefined}
            />
          )}
        </>
      )}
    </Section>
  );
}

function EngineTag({ engine }: { engine: ScoredAnswer["engine"] }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-zinc-300">
      <span className="h-2 w-2 rounded-full" style={{ background: ENGINE_COLOR[engine] }} />
      {ENGINE_LABEL[engine]}
    </span>
  );
}

function YesNo({ yes }: { yes: boolean }) {
  return (
    <span className={`inline-block rounded-md px-2 py-0.5 text-xs font-medium ${yes ? "bg-emerald-500/15 text-emerald-300" : "bg-white/[0.05] text-zinc-500"}`}>
      {yes ? "Sí" : "No"}
    </span>
  );
}

function Competitors({ names }: { names: string[] }) {
  if (!names.length) return <span className="text-zinc-600">—</span>;
  const shown = names.slice(0, 3);
  return (
    <span className="flex flex-wrap gap-1" title={names.join(", ")}>
      {shown.map((n) => (
        <span key={n} className="rounded-md bg-white/[0.06] px-1.5 py-0.5 text-xs text-zinc-300 whitespace-nowrap">
          {n}
        </span>
      ))}
      {names.length > shown.length && <span className="px-1 text-xs text-zinc-500">+{names.length - shown.length}</span>}
    </span>
  );
}

/** Una respuesta como conversación: tu pregunta a la derecha, la IA a la izquierda. */
function ChatView({
  answer: a,
  brand,
  position,
  onClose,
  onPrev,
  onNext,
}: {
  answer: ScoredAnswer;
  brand: Entity;
  position: string;
  onClose: () => void;
  onPrev?: () => void;
  onNext?: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft" && onPrev) onPrev();
      if (e.key === "ArrowRight" && onNext) onNext();
    };
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose, onPrev, onNext]);

  const terms = [brand.name, ...(brand.aliases ?? [])].filter((t) => t.trim().length >= 2);
  const navBtn = "p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06] disabled:opacity-30 disabled:hover:bg-transparent";

  return createPortal(
    <div className="fixed inset-0 z-[1000] flex justify-end bg-black/60 backdrop-blur-sm" onClick={onClose} role="dialog" aria-modal="true" aria-label="Respuesta completa">
      <div className="flex h-full w-full max-w-3xl flex-col bg-[#0f0f14] border-l border-white/10 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <header className="flex items-center gap-2 border-b border-white/[0.07] px-4 py-3">
          <EngineTag engine={a.engine} />
          <span className="text-xs text-zinc-500">· repetición {a.run}</span>
          <span className="ml-auto text-xs text-zinc-500 tabular-nums">{position}</span>
          <button type="button" onClick={onPrev} disabled={!onPrev} className={navBtn} aria-label="Anterior">
            <ChevronLeft size={16} />
          </button>
          <button type="button" onClick={onNext} disabled={!onNext} className={navBtn} aria-label="Siguiente">
            <ChevronRight size={16} />
          </button>
          <button type="button" onClick={onClose} className={navBtn} aria-label="Cerrar">
            <X size={16} />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6 space-y-6">
          <div className="flex justify-end">
            <p className="max-w-[85%] rounded-3xl bg-white/[0.08] px-4 py-2.5 text-[15px] text-zinc-100">{a.prompt}</p>
          </div>

          <div className="flex gap-3">
            <span className="mt-1 h-7 w-7 shrink-0 rounded-full grid place-items-center text-[11px] font-bold text-white" style={{ background: ENGINE_COLOR[a.engine] }}>
              {ENGINE_LABEL[a.engine][0]}
            </span>
            <div className="min-w-0 flex-1 text-[15px] leading-relaxed text-zinc-200">
              <div className="mb-3 flex flex-wrap gap-1.5 text-xs">
                <span className={`rounded-md px-2 py-0.5 ${a.mentioned ? "bg-emerald-500/15 text-emerald-300" : "bg-red-500/10 text-red-300"}`}>
                  {a.mentioned ? `Menciona a ${brand.name}` : `No menciona a ${brand.name}`}
                </span>
                {a.cited && <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-emerald-300">Enlaza tu sitio</span>}
                {a.competitors.length > 0 && <span className="rounded-md bg-white/[0.06] px-2 py-0.5 text-zinc-400">Competidores: {a.competitors.join(", ")}</span>}
              </div>
              <Markdown text={a.text} terms={terms} />
              {a.citations.length > 0 && (
                <div className="mt-5">
                  <p className="text-xs font-semibold text-zinc-500 mb-2">Fuentes que cita</p>
                  <div className="flex flex-wrap gap-1.5">
                    {[...new Map(a.citations.map((c) => [c.url, c])).values()].slice(0, 30).map((c) => (
                      <a
                        key={c.url}
                        href={c.url}
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                        title={c.title || c.url}
                        className={`rounded-full border px-2.5 py-1 text-xs hover:bg-white/[0.06] ${brand.domains.some((d) => hostOf(c.url).endsWith(d)) ? "border-emerald-400/40 text-emerald-300" : "border-white/10 text-zinc-400"}`}
                      >
                        {hostOf(c.url)}
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** Markdown mínimo y seguro (sin HTML): títulos, listas, tablas, negritas y enlaces; resalta la marca. */
export function Markdown({ text, terms }: { text: string; terms: string[] }) {
  const highlight = useMemo(() => (terms.length ? new RegExp(`(${terms.map(escape).join("|")})`, "gi") : null), [terms]);

  const inline = (s: string, key: string) =>
    s.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g).map((part, i) => {
      const k = `${key}-${i}`;
      const bold = /^\*\*([^*]+)\*\*$/.exec(part);
      if (bold) return <strong key={k} className="font-semibold text-white">{mark(bold[1], k)}</strong>;
      const link = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(part);
      if (link)
        return (
          <a key={k} href={link[2]} target="_blank" rel="noopener noreferrer nofollow" className="text-sky-300 underline decoration-sky-300/30 hover:decoration-sky-300">
            {link[1]}
          </a>
        );
      return <Fragment key={k}>{mark(part.replace(/(^|\s)[*_](\S[^*_]*\S|\S)[*_](?=\s|$|[.,;:])/g, "$1$2"), k)}</Fragment>;
    });

  const mark = (s: string, key: string) =>
    highlight
      ? s.split(highlight).map((p, i) =>
          i % 2 ? (
            <mark key={`${key}-m${i}`} className="rounded bg-red-500/25 px-0.5 text-white">
              {p}
            </mark>
          ) : (
            p
          ),
        )
      : s;

  const rule = /^\s*([-*_])(\s*\1){2,}\s*$/;
  const blocks: React.ReactNode[] = [];
  const lines = text.replace(/\r/g, "").split("\n");
  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trimEnd();
    const k = `b${i}`;
    if (!line.trim()) {
      i++;
      continue;
    }
    if (line.trim().startsWith("|")) {
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        const cells = lines[i].trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
        if (!cells.every((c) => /^:?-{2,}:?$/.test(c))) rows.push(cells);
        i++;
      }
      const [head, ...body] = rows;
      blocks.push(
        <div key={k} className="my-3 overflow-x-auto rounded-lg border border-white/10">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-white/[0.04]">
                {head.map((c, j) => (
                  <th key={j} className="px-3 py-2 text-left font-semibold text-zinc-200">
                    {inline(c, `${k}h${j}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {body.map((r, ri) => (
                <tr key={ri} className="border-t border-white/[0.06]">
                  {r.map((c, j) => (
                    <td key={j} className="px-3 py-2 align-top text-zinc-300">
                      {inline(c, `${k}r${ri}c${j}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }
    if (rule.test(line)) {
      blocks.push(<hr key={k} className="my-4 border-white/10" />);
      i++;
      continue;
    }
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    if (heading) {
      blocks.push(
        <p key={k} className="mt-4 mb-1 font-semibold text-white">
          {inline(heading[1], k)}
        </p>,
      );
      i++;
      continue;
    }
    const item = /^\s*(?:[-*•]|\d+[.)])\s+/;
    if (item.test(line)) {
      const ordered = /^\s*\d+[.)]/.test(line);
      const items: string[] = [];
      while (i < lines.length && item.test(lines[i])) items.push(lines[i++].replace(item, ""));
      const List = ordered ? "ol" : "ul";
      blocks.push(
        <List key={k} className={`my-2 space-y-1 pl-5 ${ordered ? "list-decimal" : "list-disc"} marker:text-zinc-500`}>
          {items.map((t, j) => (
            <li key={j}>{inline(t, `${k}-${j}`)}</li>
          ))}
        </List>,
      );
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !lines[i].trim().startsWith("|") && !/^#{1,6}\s/.test(lines[i]) && !item.test(lines[i]) && !rule.test(lines[i])) para.push(lines[i++].trim());
    blocks.push(
      <p key={k} className="my-2">
        {inline(para.join(" "), k)}
      </p>,
    );
  }
  return <div>{blocks}</div>;
}
