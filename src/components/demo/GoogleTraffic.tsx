"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Settings2 } from "lucide-react";
import type { AiTraffic, GoogleData, GoogleInfo, GoogleOptions, SearchData } from "@/lib/panel/google";
import { Bar, num, Section, Stat } from "@/components/panel/report-ui";
import { btn, callAction, field, primary } from "./EngineKey";

const BLUE = "#3987e5";
const short = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("es-MX", { day: "numeric", month: "short" });
/** Los porcentajes de visitas suelen ser menores a 1: un 0% redondeado escondería que sí hay. */
const share = (part: number, total: number) => (total ? `${((part / total) * 100).toLocaleString("es-MX", { maximumFractionDigits: part / total < 0.1 ? 2 : 0 })}%` : "—");
const siteName = (s: string) => s.replace(/^sc-domain:/, "").replace(/^https?:\/\//, "").replace(/\/$/, "");

/** Visitas que mandan las IAs (Analytics) y lo que la gente busca en Google (Search Console), de la cuenta del cliente. */
export default function GoogleTraffic({ token, studyId, info: initial, result }: { token: string; studyId: string; info: GoogleInfo | null; result?: string }) {
  const [connected, setConnected] = useState(!!initial);
  const [data, setData] = useState<GoogleData | null>(null);
  const [options, setOptions] = useState<GoogleOptions | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(result === "error" ? "Google no completó la conexión. Intenta de nuevo." : result === "no" ? "No diste el permiso, así que no conectamos nada." : "");

  const call = useCallback(<T,>(body: object) => callAction<T>("/api/geo/space", { token, studyId, ...body }), [token, studyId]);

  useEffect(() => {
    if (!initial) return;
    let alive = true;
    (async () => {
      try {
        const d = await callAction<GoogleData>("/api/geo/space", { token, studyId, action: "google-data" });
        if (!alive) return;
        setData(d);
        // Recién conectado y sin saber cuál propiedad es: se pregunta de una vez.
        if (!d.info.site || !d.info.property) {
          const o = await callAction<GoogleOptions>("/api/geo/space", { token, studyId, action: "google-options" });
          if (alive && ((!d.info.site && o.sites.length) || (!d.info.property && o.properties.length))) setOptions(o);
        }
      } catch (err) {
        if (alive) setError((err as Error).message);
      }
    })();
    return () => {
      alive = false;
    };
  }, [initial, token, studyId]);

  const attempt = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const alert = error && (
    <p role="alert" className="mt-3 text-sm text-red-400 [overflow-wrap:anywhere]">
      {error}
    </p>
  );

  if (!connected) {
    return (
      <Section title="¿Cuántas visitas te mandan las IAs?" intro="Conecta tu Google Analytics y tu Search Console. Verás las visitas reales que llegan desde ChatGPT, Perplexity, Gemini y otras, y qué busca la gente antes de encontrarte.">
        <button type="button" disabled={busy} onClick={() => attempt(async () => window.location.assign((await call<{ url: string }>({ action: "google-start" })).url))} className={primary}>
          {busy && <Loader2 size={15} className="animate-spin" />} Conectar con Google
        </button>
        <p className="mt-3 text-xs text-zinc-500">Solo lectura: no podemos cambiar nada en tu cuenta. Lo desconectas cuando quieras.</p>
        {alert}
      </Section>
    );
  }

  const disconnect = () => {
    if (!confirm("¿Desconectar Google? Dejaremos de ver tus datos y borraremos el permiso.")) return;
    attempt(async () => {
      await call({ action: "google-disconnect" });
      setConnected(false);
      setData(null);
      setOptions(null);
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto min-w-0 text-sm text-zinc-400 [overflow-wrap:anywhere]">
          {data ? [data.info.propertyName, data.info.site && siteName(data.info.site)].filter(Boolean).join(" · ") || "Google conectado" : "Google conectado"}
        </p>
        <button type="button" disabled={busy} onClick={() => attempt(async () => setOptions(await call<GoogleOptions>({ action: "google-options" })))} className={btn}>
          <Settings2 size={14} /> Cambiar propiedad
        </button>
        <button type="button" disabled={busy} onClick={disconnect} className={btn}>
          Desconectar
        </button>
      </div>

      {options && (
        <Choose
          options={options}
          info={data?.info ?? initial}
          busy={busy}
          onSave={(pick) =>
            attempt(async () => {
              await call({ action: "google-choose", ...pick });
              setOptions(null);
              setData(null);
              setData(await call<GoogleData>({ action: "google-data" }));
            })
          }
        />
      )}

      {alert}
      {data?.errors.map((e) => (
        <p key={e} className="rounded-lg border border-amber-400/30 bg-amber-400/[0.06] px-3 py-2 text-sm text-amber-200 [overflow-wrap:anywhere]">
          {e}
        </p>
      ))}
      {!data && !error && (
        <p className="flex items-center gap-2 text-sm text-zinc-400">
          <Loader2 size={14} className="animate-spin" /> Trayendo tus datos de Google…
        </p>
      )}
      {data?.traffic && <Traffic t={data.traffic} />}
      {data?.search && <Searches s={data.search} />}
    </div>
  );
}

function Choose({ options, info, busy, onSave }: { options: GoogleOptions; info: GoogleInfo | null; busy: boolean; onSave: (pick: { site: string; property: string }) => void }) {
  const [property, setProperty] = useState(info?.property ?? "");
  const [site, setSite] = useState(info?.site ?? "");
  const select = `${field} w-full [&>option]:bg-zinc-900`;
  return (
    <Section title="¿Cuál es la de esta marca?">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-xs text-zinc-400">Google Analytics</span>
          <select value={property} onChange={(e) => setProperty(e.target.value)} className={select}>
            <option value="">{options.properties.length ? "Ninguna" : "Esta cuenta no tiene propiedades"}</option>
            {options.properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-xs text-zinc-400">Search Console</span>
          <select value={site} onChange={(e) => setSite(e.target.value)} className={select}>
            <option value="">{options.sites.length ? "Ninguna" : "Esta cuenta no tiene sitios verificados"}</option>
            {options.sites.map((s) => (
              <option key={s} value={s}>
                {siteName(s)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <button type="button" disabled={busy || (!site && !property)} onClick={() => onSave({ site, property })} className={`${primary} mt-4`}>
        {busy && <Loader2 size={14} className="animate-spin" />} Usar estas
      </button>
    </Section>
  );
}

function Traffic({ t }: { t: AiTraffic }) {
  const max = Math.max(1, ...t.weeks.map((w) => w.sessions));
  const top = t.sources[0];
  return (
    <Section eyebrow="Analytics · últimas 12 semanas" title="Visitas que llegaron desde una IA">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat label="Visitas desde IAs" value={num(t.ai, 0)} foot={`de ${num(t.total, 0)} visitas en total`} />
        <Stat label="Parte de tus visitas" value={share(t.ai, t.total)} foot="sesiones registradas en Analytics" />
        <Stat label="La que más manda" value={top?.name ?? "—"} foot={top ? `${num(top.sessions, 0)} visitas` : "Aún no llega ninguna"} />
      </div>

      {t.ai > 0 && (
        <>
          <h3 className="mt-7 text-sm font-semibold text-white">Por semana</h3>
          <div className="relative mt-6 flex h-36 items-end gap-[2px] border-b border-white/10">
            {t.weeks.map((w, i) => (
              <div key={w.start} tabIndex={0} aria-label={`Semana del ${short(w.start)}: ${w.sessions} visitas`} className="group relative flex h-full flex-1 items-end justify-center outline-none">
                <div className="w-full max-w-10 rounded-t group-hover:brightness-125 group-focus:brightness-125" style={{ height: w.sessions ? `max(${(w.sessions / max) * 100}%, 3px)` : 0, background: BLUE }} />
                {i === t.weeks.length - 1 && (
                  <span className="pointer-events-none absolute -translate-y-1 text-xs text-zinc-300 tabular-nums group-hover:hidden" style={{ bottom: `${(w.sessions / max) * 100}%` }}>
                    {w.sessions}
                  </span>
                )}
                <span className={`pointer-events-none absolute bottom-full z-10 hidden whitespace-nowrap rounded-lg border border-white/10 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-300 group-hover:block group-focus:block ${i < 2 ? "left-0" : i > t.weeks.length - 3 ? "right-0" : ""}`}>
                  <strong className="text-white tabular-nums">{num(w.sessions, 0)}</strong> visitas · semana del {short(w.start)}
                </span>
              </div>
            ))}
          </div>
          <p className="mt-1.5 flex justify-between text-xs text-zinc-500">
            <span>{short(t.weeks[0].start)}</span>
            <span>{short(t.weeks[t.weeks.length - 1].start)}</span>
          </p>

          <div className="mt-7 grid gap-x-10 gap-y-7 lg:grid-cols-2">
            <div>
              <h3 className="mb-2 text-sm font-semibold text-white">Por IA</h3>
              {t.sources.map((s) => (
                <Bar key={s.name} label={s.name} value={s.sessions} max={top.sessions} display={num(s.sessions, 0)} color={BLUE} />
              ))}
            </div>
            <div className="min-w-0">
              <h3 className="mb-2 text-sm font-semibold text-white">A qué página llegan</h3>
              <ul className="divide-y divide-white/[0.06]">
                {t.pages.map((p) => (
                  <li key={p.path} className="flex items-baseline justify-between gap-4 py-1.5 text-sm">
                    <span className="min-w-0 break-all font-mono text-[13px] text-zinc-200">{p.path}</span>
                    <span className="shrink-0 text-zinc-400 tabular-nums">{num(p.sessions, 0)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </>
      )}
      <p className="mt-5 text-xs text-zinc-500">
        Es el mínimo comprobable: mucha gente lee la respuesta y luego entra directo o busca tu nombre, y Analytics no lo atribuye a la IA. Los resúmenes de IA de Google cuentan como búsqueda normal.
      </p>
    </Section>
  );
}

function Searches({ s }: { s: SearchData }) {
  const [onlyQuestions, setOnlyQuestions] = useState(false);
  const [all, setAll] = useState(false);
  const questions = s.queries.filter((q) => q.question);
  const rows = onlyQuestions ? questions : s.queries;
  return (
    <Section eyebrow={`Search Console · ${short(s.from)} al ${short(s.to)}`} title="Lo que la gente busca en Google antes de ver tu sitio" intro="Son preguntas de verdad de tu mercado: sirven para decidir qué artículo escribir.">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat label="Clics" value={num(s.clicks, 0)} foot="desde resultados de Google" />
        <Stat label="Veces que apareciste" value={num(s.impressions, 0)} foot="impresiones en resultados" />
        <Stat label="Búsquedas tipo pregunta" value={num(questions.length, 0)} foot={`de ${num(s.queries.length, 0)} búsquedas distintas`} />
      </div>
      <div className="mt-5 flex gap-2" role="group" aria-label="Filtro de búsquedas">
        {[false, true].map((v) => (
          <button key={String(v)} type="button" aria-pressed={onlyQuestions === v} onClick={() => setOnlyQuestions(v)} className={`rounded-full border px-3 py-1 text-sm ${onlyQuestions === v ? "border-red-500/40 bg-red-600/15 text-white" : "border-white/10 text-zinc-400 hover:text-white"}`}>
            {v ? "Solo preguntas" : "Todas"}
          </button>
        ))}
      </div>
      {rows.length === 0 ? (
        <p className="mt-4 text-sm text-zinc-400">No hay búsquedas para mostrar en este periodo.</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[480px] text-sm">
            <thead>
              <tr className="text-left text-xs text-zinc-500">
                <th className="py-2 pr-3 font-medium">Búsqueda</th>
                <th className="py-2 pr-3 text-right font-medium">Apariciones</th>
                <th className="py-2 pr-3 text-right font-medium">Clics</th>
                <th className="py-2 text-right font-medium">Posición</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, all ? 200 : 15).map((q) => (
                <tr key={q.query} className="border-t border-white/[0.06]">
                  <td className="py-2 pr-3 text-zinc-200">{q.query}</td>
                  <td className="py-2 pr-3 text-right text-zinc-300 tabular-nums">{num(q.impressions, 0)}</td>
                  <td className="py-2 pr-3 text-right text-zinc-300 tabular-nums">{num(q.clicks, 0)}</td>
                  <td className="py-2 text-right text-zinc-400 tabular-nums">{num(q.position)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!all && rows.length > 15 && (
        <button type="button" onClick={() => setAll(true)} className="mt-3 text-sm text-zinc-400 hover:text-white">
          Ver más
        </button>
      )}
    </Section>
  );
}
