"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, Download, Loader2, PenLine, Trash2 } from "lucide-react";
import type { ArticleQuestion } from "@/lib/geo-visibility/article.ts";
import { ENGINE_LABEL } from "@/lib/geo-visibility/report.ts";
import type { EngineId } from "@/lib/geo-visibility/types.ts";
import type { Draft } from "@/lib/panel/drafts";
import { Section } from "@/components/panel/report-ui";
import { Markdown } from "./AnswersBrowser";

const ENGINES: EngineId[] = ["gemini", "openai", "anthropic", "perplexity"];
const ERRORS: Record<string, string> = {
  invalid_key: "La llave no funcionó. Revisa que esté completa y activa.",
  no_keys: "Pega la llave de API de la IA que va a escribir.",
  not_found: "No encontramos esta medición. Recarga la página.",
};
const btn = "inline-flex items-center gap-1.5 rounded-lg border border-white/10 hover:border-white/25 text-zinc-200 text-sm px-3 py-1.5 disabled:opacity-50";
const field = "rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/25";

/** Borradores de artículos para las preguntas donde la marca no aparece. Se escriben con la llave del cliente. */
export default function Articles({
  endpoint,
  base,
  runId,
  questions,
  hints,
  initial,
}: {
  endpoint: string;
  /** Lo que identifica al cliente en cada llamada (el token de su espacio); en el panel va vacío. */
  base?: Record<string, unknown>;
  runId: string;
  questions: ArticleQuestion[];
  hints: Partial<Record<EngineId, string>>;
  initial: Draft[];
}) {
  const [drafts, setDrafts] = useState(initial);
  const [engine, setEngine] = useState<EngineId>(ENGINES.find((e) => hints[e]) ?? "gemini");
  const [key, setKey] = useState("");
  const [writing, setWriting] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const [all, setAll] = useState(false);

  // El borrador se abre debajo de la lista de preguntas: se lleva la vista hasta él.
  const article = useRef<HTMLElement>(null);
  useEffect(() => {
    if (open) article.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [open]);

  const ready = !!hints[engine] || !!key.trim();
  const shown = all ? questions : questions.slice(0, 8);
  const current = drafts.find((d) => d.id === open);

  async function call<T>(body: object): Promise<T> {
    const res = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...base, ...body }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(ERRORS[data.error] ?? `No se pudo completar.${data.detail ? ` ${data.detail}` : " Intenta de nuevo."}`);
    return data as T;
  }

  async function write(promptId: string) {
    setWriting(promptId);
    setError("");
    try {
      const d = await call<Draft>({ action: "draft", runId, promptId, engine, key: key.trim() || undefined });
      setDrafts((x) => [d, ...x]);
      setOpen(d.id);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setWriting(null);
    }
  }

  async function remove(id: string) {
    if (!confirm("¿Borrar este borrador? No se puede deshacer.")) return;
    setError("");
    try {
      await call({ action: "draft-delete", id });
      setDrafts((x) => x.filter((d) => d.id !== id));
      setOpen(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  function download(d: Draft) {
    const url = URL.createObjectURL(new Blob([d.text], { type: "text/markdown;charset=utf-8" }));
    Object.assign(document.createElement("a"), { href: url, download: `${d.prompt.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 60)}.md` }).click();
    URL.revokeObjectURL(url);
  }

  const pending = current?.text.match(/\[PENDIENTE/g)?.length ?? 0;

  return (
    <div className="space-y-5">
      <Section title="Artículos para aparecer" intro="Preguntas donde la IA casi no te menciona. Elige una y escribimos el borrador de una página para tu sitio que la conteste.">
        {questions.length === 0 ? (
          <p className="text-sm text-zinc-400">Apareces en al menos la mitad de las respuestas de todas las preguntas. No hace falta escribir nada por ahora.</p>
        ) : (
          <>
            <div className="flex flex-wrap items-end gap-2">
              <label className="block">
                <span className="block text-xs text-zinc-400 mb-1">IA que escribe</span>
                <select value={engine} disabled={!!writing} onChange={(e) => (setEngine(e.target.value as EngineId), setKey(""))} className={`${field} [&>option]:bg-zinc-900`}>
                  {ENGINES.map((e) => (
                    <option key={e} value={e}>
                      {ENGINE_LABEL[e]}
                    </option>
                  ))}
                </select>
              </label>
              {hints[engine] ? (
                <p className="py-2 text-sm text-emerald-400">
                  Usa la llave guardada <span className="font-mono text-zinc-400">{hints[engine]}</span>
                </p>
              ) : (
                <label className="block flex-1 min-w-[14rem]">
                  <span className="block text-xs text-zinc-400 mb-1">Llave de API de {ENGINE_LABEL[engine]}</span>
                  <input type="password" autoComplete="off" spellCheck={false} value={key} disabled={!!writing} onChange={(e) => setKey(e.target.value)} placeholder="Pega la llave" className={`${field} w-full font-mono`} />
                </label>
              )}
            </div>
            <p className="mt-2 text-xs text-zinc-500">Se cobra en la cuenta de esa llave.{!hints[engine] && " La usamos solo para escribir y no la guardamos."}</p>

            <ul className="mt-4 divide-y divide-white/[0.06]">
              {shown.map((q) => {
                const mine = drafts.find((d) => d.prompt_id === q.id);
                return (
                  <li key={q.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                    <div className="min-w-0 flex-1 basis-64">
                      <p className="text-sm text-zinc-200">{q.text}</p>
                      <p className="text-xs text-zinc-500 mt-0.5">
                        {q.topic ? `${q.topic} · ` : ""}apareces en {q.hits} de {q.n} respuestas
                      </p>
                    </div>
                    {mine && (
                      <button type="button" onClick={() => setOpen(mine.id)} className={btn}>
                        Ver borrador
                      </button>
                    )}
                    <button type="button" onClick={() => write(q.id)} disabled={!!writing || !ready} className={btn}>
                      {writing === q.id ? <Loader2 size={14} className="animate-spin" /> : <PenLine size={14} />}
                      {writing === q.id ? "Escribiendo…" : mine ? "Escribir otro" : "Escribir"}
                    </button>
                  </li>
                );
              })}
            </ul>
            {questions.length > shown.length && (
              <button type="button" onClick={() => setAll(true)} className="mt-2 text-sm text-zinc-400 hover:text-white">
                Ver las {questions.length} preguntas
              </button>
            )}
            {writing && <p className="mt-3 text-sm text-amber-200" aria-live="polite">La IA investiga y escribe. Tarda uno o dos minutos; no cierres esta página.</p>}
          </>
        )}
        {error && <p role="alert" className="mt-3 text-sm text-red-400 [overflow-wrap:anywhere]">{error}</p>}
      </Section>

      {drafts.length > 0 && (
        <Section title="Borradores">
          <ul className="space-y-1">
            {drafts.map((d) => (
              <li key={d.id}>
                <button
                  type="button"
                  onClick={() => setOpen(open === d.id ? null : d.id)}
                  aria-expanded={open === d.id}
                  className={`w-full rounded-lg px-3 py-2 text-left text-sm ${open === d.id ? "bg-white/[0.06] text-white" : "text-zinc-300 hover:bg-white/[0.04]"}`}
                >
                  {/^# (.+)$/m.exec(d.text)?.[1] ?? d.prompt}
                  <span className="block text-xs text-zinc-500">
                    {ENGINE_LABEL[d.engine]} · {new Date(d.created_at).toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric" })}
                  </span>
                </button>
              </li>
            ))}
          </ul>

          {current && (
            <article ref={article} className="scroll-mt-20 mt-5 border-t border-white/[0.07] pt-5">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={btn}
                  onClick={async () => {
                    await navigator.clipboard.writeText(current.text);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  }}
                >
                  {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "Copiado" : "Copiar"}
                </button>
                <button type="button" className={btn} onClick={() => download(current)}>
                  <Download size={14} /> Descargar
                </button>
                <button type="button" className={btn} onClick={() => remove(current.id)}>
                  <Trash2 size={14} /> Borrar
                </button>
              </div>
              <p className="mt-4 rounded-lg border border-amber-400/30 bg-amber-400/[0.06] px-3 py-2 text-sm text-amber-200">
                Es un borrador escrito por IA: revisa los datos antes de publicarlo.
                {pending > 0 && (pending === 1 ? " Falta 1 dato tuyo, marcado como PENDIENTE." : ` Faltan ${pending} datos tuyos, marcados como PENDIENTE.`)}
              </p>
              <div className="mt-4 max-w-[70ch] text-[15px] leading-relaxed text-zinc-200 [overflow-wrap:anywhere]">
                <Markdown text={current.text} terms={["[PENDIENTE"]} />
              </div>
              {current.citations.length > 0 && (
                <details className="mt-5 text-sm">
                  <summary className="cursor-pointer text-zinc-400 hover:text-white">Fuentes que consultó ({current.citations.length})</summary>
                  <ul className="mt-2 space-y-1">
                    {current.citations.map((c) => (
                      <li key={c.url}>
                        <a href={c.url} target="_blank" rel="noopener noreferrer nofollow" className="text-sky-300 hover:underline [overflow-wrap:anywhere]">
                          {c.title || c.url}
                        </a>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </article>
          )}
        </Section>
      )}
    </div>
  );
}
