"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, BookOpen, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import type { Fact } from "@/lib/geo-visibility/facts.ts";
import { Section } from "@/components/panel/report-ui";
import { btn, callAction, EngineKeyFields, field, primary, useEngineKey, type KeyHints } from "./EngineKey";

type Editing = { id?: string; topic: string; text: string };

const pathOf = (url: string) => {
  try {
    const u = new URL(url);
    return `${u.hostname.replace(/^www\./, "")}${u.pathname.replace(/\/$/, "")}`;
  } catch {
    return url;
  }
};

/** Base de conocimiento: lo que los artículos pueden afirmar de la marca, con la página que lo respalda. */
export default function BrandFacts({ token, studyId, brand, hints, initial }: { token: string; studyId: string; brand: string; hints: KeyHints; initial: Fact[] }) {
  const [facts, setFacts] = useState(initial);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [busy, setBusy] = useState<"read" | "save" | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [rereading, setRereading] = useState(false);
  const ai = useEngineKey(hints);

  const topics = useMemo(() => {
    const m = new Map<string, Fact[]>();
    for (const f of facts) m.set(f.topic, [...(m.get(f.topic) ?? []), f]);
    return [...m].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  }, [facts]);
  const stale = facts.filter((f) => f.stale).length;

  const call = <T,>(body: object) => callAction<T>("/api/geo/space", { token, studyId, ...body });
  const attempt = async (kind: "read" | "save", fn: () => Promise<void>) => {
    setBusy(kind);
    setError("");
    setNote("");
    try {
      await fn();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const read = () =>
    attempt("read", async () => {
      const r = await call<{ facts: Fact[]; pages: number; added: number }>({ action: "facts-read", ...ai.body });
      setFacts(r.facts);
      setRereading(false);
      setNote(`Leímos ${r.pages} ${r.pages === 1 ? "página" : "páginas"}. ${r.added ? `${r.added} ${r.added === 1 ? "dato nuevo" : "datos nuevos"}.` : "No hay datos nuevos."}`);
    });

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing?.text.trim()) return;
    attempt("save", async () => {
      setFacts(await call<Fact[]>({ action: "fact-save", ...editing }));
      setEditing(null);
    });
  };

  const remove = (id: string) =>
    attempt("save", async () => {
      await call({ action: "fact-remove", id });
      setFacts((x) => x.filter((f) => f.id !== id));
    });

  const reader = (
    <div>
      <EngineKeyFields value={ai} label="IA que lee" purpose="leer tu sitio" disabled={!!busy} />
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" onClick={read} disabled={!!busy || !ai.ready} className={primary}>
          {busy === "read" ? <Loader2 size={15} className="animate-spin" /> : <BookOpen size={15} />}
          {busy === "read" ? "Leyendo tu sitio…" : facts.length ? "Leer otra vez" : "Leer mi sitio"}
        </button>
        <span className="text-xs text-zinc-500">Hasta 12 páginas, en 3 consultas a la IA.</span>
      </div>
      {busy === "read" && (
        <p className="mt-3 text-sm text-amber-200" aria-live="polite">
          Tarda uno o dos minutos; no cierres esta página.
        </p>
      )}
    </div>
  );

  const form = editing && (
    <form onSubmit={save} className="my-3 grid gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3 sm:grid-cols-[12rem_minmax(0,1fr)]">
      <input aria-label="Tema" list="fact-topics" value={editing.topic} maxLength={40} onChange={(e) => setEditing({ ...editing, topic: e.target.value })} placeholder="Tema" className={field} />
      <datalist id="fact-topics">
        {topics.map(([t]) => (
          <option key={t} value={t} />
        ))}
      </datalist>
      <textarea aria-label="Dato" autoFocus rows={2} value={editing.text} maxLength={400} onChange={(e) => setEditing({ ...editing, text: e.target.value })} placeholder="Ej.: Entregamos en todo México en 3 días hábiles." className={field} />
      <div className="flex gap-2 sm:col-start-2">
        <button type="submit" disabled={!!busy || !editing.text.trim()} className={primary}>
          {busy === "save" && <Loader2 size={14} className="animate-spin" />} Guardar
        </button>
        <button type="button" onClick={() => setEditing(null)} className="px-3 text-sm text-zinc-400 hover:text-white">
          Cancelar
        </button>
      </div>
    </form>
  );

  return (
    <Section title={`Lo que sabemos de ${brand}`} intro="Los artículos solo afirman de tu marca lo que está aquí o en tu portada. Cada dato trae la frase de tu sitio que lo respalda; corrige o quita lo que no vaya.">
      {facts.length === 0 || rereading ? reader : null}

      {(facts.length > 0 || !busy) && (
        <div className={`flex flex-wrap items-center gap-2 ${facts.length === 0 || rereading ? "mt-5 border-t border-white/[0.06] pt-5" : ""}`}>
          {facts.length > 0 && (
            <p className="mr-auto text-sm text-zinc-400">
              <span className="font-semibold text-white tabular-nums">{facts.length}</span> {facts.length === 1 ? "dato" : "datos"} en {topics.length} {topics.length === 1 ? "tema" : "temas"}
            </p>
          )}
          <button type="button" onClick={() => setEditing({ topic: "", text: "" })} disabled={!!busy} className={btn}>
            <Plus size={14} /> Agregar un dato
          </button>
          {facts.length > 0 && !rereading && (
            <button type="button" onClick={() => setRereading(true)} disabled={!!busy} className={btn}>
              <BookOpen size={14} /> Leer mi sitio otra vez
            </button>
          )}
        </div>
      )}

      {note && <p className="mt-3 text-sm text-emerald-400">{note}</p>}
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-400 [overflow-wrap:anywhere]">
          {error}
        </p>
      )}
      {stale > 0 && (
        <p className="mt-3 flex items-start gap-2 rounded-lg border border-amber-400/30 bg-amber-400/[0.06] px-3 py-2 text-sm text-amber-200">
          <AlertTriangle size={15} className="mt-0.5 shrink-0" />
          {stale === 1 ? "Un dato ya no aparece igual en tu página" : `${stale} datos ya no aparecen igual en tu página`}. No los usamos en artículos hasta que los corrijas o los quites.
        </p>
      )}
      {editing && !editing.id && form}

      <div className="mt-5 space-y-6">
        {topics.map(([topic, items]) => (
          <div key={topic}>
            <h3 className="text-sm font-semibold text-white">
              {topic} <span className="font-normal text-zinc-500 tabular-nums">{items.length}</span>
            </h3>
            <ul className="mt-1 divide-y divide-white/[0.06]">
              {items.map((f) =>
                editing?.id === f.id ? (
                  <li key={f.id}>{form}</li>
                ) : (
                  <li key={f.id} className="flex items-start gap-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className={`text-sm ${f.stale ? "text-zinc-500 line-through" : "text-zinc-200"}`}>{f.text}</p>
                      {f.quote && f.url ? (
                        <details className="mt-0.5 text-xs text-zinc-500">
                          <summary className="cursor-pointer hover:text-zinc-300 [overflow-wrap:anywhere]">{pathOf(f.url)}</summary>
                          <p className="mt-1 border-l-2 border-white/10 pl-3 text-zinc-400">“{f.quote}”</p>
                          <a href={f.url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-sky-300 hover:underline">
                            Abrir la página
                          </a>
                        </details>
                      ) : (
                        <p className="mt-0.5 text-xs text-zinc-500">Lo escribiste tú</p>
                      )}
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <button type="button" aria-label="Corregir" title="Corregir" disabled={!!busy} onClick={() => setEditing({ id: f.id, topic: f.topic, text: f.text })} className="rounded-md p-2 text-zinc-500 hover:bg-white/[0.06] hover:text-white">
                        <Pencil size={14} />
                      </button>
                      <button type="button" aria-label="Quitar" title="Quitar" disabled={!!busy} onClick={() => remove(f.id)} className="rounded-md p-2 text-zinc-500 hover:bg-white/[0.06] hover:text-red-400">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </li>
                ),
              )}
            </ul>
          </div>
        ))}
      </div>
    </Section>
  );
}
