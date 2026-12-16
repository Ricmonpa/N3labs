"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, CalendarClock, Check, Loader2, RotateCcw } from "lucide-react";
import type { ScoredAnswer } from "@/lib/geo-visibility/answers.ts";
import { ENGINE_LABEL } from "@/lib/geo-visibility/report.ts";
import type { EngineId } from "@/lib/geo-visibility/types.ts";
import type { SpaceBrandDetail } from "@/lib/panel/space";
import { articleQuestions } from "@/lib/geo-visibility/article.ts";
import Articles from "./Articles";
import BrandFacts from "./BrandFacts";
import GoogleTraffic from "./GoogleTraffic";
import LiveRun from "./LiveRun";
import SpaceApp from "./SpaceApp";
import Logo from "@/components/Logo";
import { ArrowLeft } from "lucide-react";
import TrendChart from "@/components/panel/TrendChart";
import { Section } from "@/components/panel/report-ui";

const ENGINES: EngineId[] = ["gemini", "openai", "anthropic", "perplexity"];
/** Costo aproximado por respuesta en la cuenta del cliente (el mismo que usamos para cotizar). */
const USD_PER_ANSWER = 0.004;
const date = (iso: string) => new Date(iso).toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric" });

async function post<T>(body: unknown): Promise<T> {
  const res = await fetch("/api/geo/space", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? String(res.status));
  return data as T;
}

/** Tablero de una marca del espacio, con la pestaña Tendencia (gráfica, mediciones y medición mensual). */
export default function SpaceBrandView({ token, detail, google }: { token: string; detail: SpaceBrandDetail; /** Cómo terminó la conexión con Google, al volver de ahí. */ google?: string }) {
  const router = useRouter();
  const { brand, run, running, problem, previous, trend } = detail;
  const [starting, setStarting] = useState(false);
  const [measureError, setMeasureError] = useState("");
  const saved = ENGINES.filter((e) => brand.keyHints[e]);

  // Con llave guardada se mide aquí mismo; sin ella, se pide en el formulario con el sitio ya puesto.
  const measure = async () => {
    if (running || starting) return;
    if (!saved.length) return router.push(`/geotool?sitio=${encodeURIComponent(brand.domain)}`);
    const n = run ? run.report.prompts * 3 * saved.length : 0;
    if (!confirm(`Medir ${brand.name} otra vez con tu llave guardada (${saved.map((e) => ENGINE_LABEL[e]).join(", ")}).${n ? ` Son ${n} respuestas: unos US$${(n * USD_PER_ANSWER).toFixed(2)} en tu cuenta.` : ""}`)) return;
    setStarting(true);
    setMeasureError("");
    try {
      await post({ token, action: "measure", studyId: brand.id });
      router.push(`/geotool/${token}/${brand.id}`);
      router.refresh();
    } catch (err) {
      setMeasureError((err as Error).message === "rate_limited" ? "Ya mediste esta marca varias veces hoy. Intenta mañana." : "No se pudo arrancar la medición. Intenta de nuevo.");
    } finally {
      setStarting(false);
    }
  };

  // Mientras mide, refresca la página para ver el avance y el resultado al terminar.
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(t);
  }, [running, router]);

  const answers = useCallback(() => post<ScoredAnswer[]>({ token, action: "answers", runId: run?.id }), [token, run?.id]);

  const notice = !running && (problem || measureError) && (
    <div role="alert" className="mb-5 rounded-xl border border-amber-400/30 bg-amber-400/[0.06] px-4 py-3 text-sm text-amber-100">
      <p className="flex items-center gap-2 font-semibold">
        <AlertTriangle size={15} className="shrink-0 text-amber-300" /> {measureError || "La última medición no obtuvo respuestas"}
      </p>
      {!measureError && (
        <>
          <p className="mt-1 text-amber-100/80">Casi siempre es la llave o el saldo de la cuenta.</p>
          {problem?.errors.map((e) => (
            <p key={e.engine + e.error} className="mt-1 font-mono text-xs text-amber-100/70 [overflow-wrap:anywhere]">
              {ENGINE_LABEL[e.engine]}: {e.error.slice(0, 240)}
            </p>
          ))}
        </>
      )}
    </div>
  );

  const runningBanner = running && (
    <p className="mb-5 flex items-center gap-2 rounded-xl border border-amber-400/30 bg-amber-400/[0.06] px-4 py-3 text-sm text-amber-200">
      <Loader2 size={15} className="animate-spin" /> Midiendo {brand.name}: {running.answered} de {running.total} respuestas. Esta página se actualiza sola.
    </p>
  );

  if (!run) {
    return (
      <div className="min-h-screen bg-[#06060c]">
      <header className="border-b border-white/[0.06]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link href="/">
            <Logo size="sm" />
          </Link>
          <Link href={`/geotool/${token}`} className="inline-flex items-center gap-1.5 text-sm text-zinc-400 hover:text-white">
            <ArrowLeft size={15} /> Todas mis marcas
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 sm:px-6 py-8">
        {running ? (
          <LiveRun brand={brand.name} running={running} />
        ) : (
          <>
            <h1 className="mb-6 text-2xl font-black text-white">{brand.name}</h1>
            {notice || <p className="text-zinc-400">Esta marca aún no tiene una medición terminada.</p>}
            <button
              type="button"
              onClick={measure}
              disabled={starting}
              className="mt-2 inline-flex items-center gap-2 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white text-sm font-semibold px-5 py-2.5"
            >
              {starting ? <Loader2 size={15} className="animate-spin" /> : <RotateCcw size={15} />} Volver a intentar
            </button>
          </>
        )}
      </main>
      </div>
    );
  }

  const done = brand.runs.filter((r) => r.status === "done" && r.visibility !== null);
  const trendTab = (
    <div className="space-y-5">
      {trend.length > 1 ? (
        <TrendChart points={trend} brand={brand.name} />
      ) : (
        <Section title="Tendencia" intro="La gráfica aparece desde la segunda medición. Prende la medición mensual o vuelve a medir la marca cuando quieras.">
          <p className="text-sm text-zinc-500">Por ahora hay una sola medición ({date(run.at)}).</p>
        </Section>
      )}
      <Tracking token={token} detail={detail} prompts={run.report.prompts} />
      <Section title="Mediciones" intro="Abre cualquiera para ver su tablero completo.">
        <ul className="divide-y divide-white/[0.06]">
          {done.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <span className="text-zinc-300">
                {date(r.at)} · <span className="text-zinc-500">{r.engines.map((e) => ENGINE_LABEL[e]).join(", ")}</span>
              </span>
              <span className="flex items-center gap-3">
                <span className="tabular-nums font-semibold text-white">{Math.round(r.visibility! * 100)}%</span>
                {r.id === run.id ? (
                  <span className="text-xs text-zinc-500">viendo</span>
                ) : (
                  <Link href={`?m=${r.id}`} className="text-xs text-red-400 hover:text-red-300">
                    Abrir
                  </Link>
                )}
              </span>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );

  return (
    <SpaceApp
        key={run.id}
        token={token}
        detail={detail}
        runId={run.id}
        hints={brand.keyHints}
        measuring={!!running || starting}
        banner={(runningBanner || notice) && <div className="mb-5">{runningBanner}{notice}</div>}
        audit={run.audit}
        report={run.report}
        lang="es"
        onReset={measure}
        resetLabel={running ? "Midiendo…" : starting ? "Arrancando…" : "Volver a medir"}
        sampleNote={`Medición del ${date(run.at)}: ${run.report.prompts} preguntas, ${run.report.runsPerPrompt} veces cada una. Cada número trae su rango probable.`}
        answers={answers}
        previous={previous ?? undefined}
        trend={trendTab}
        articles={
          <Articles
            endpoint="/api/geo/space"
            base={{ token, studyId: brand.id }}
            runId={run.id}
            questions={articleQuestions(run.report)}
            hints={brand.keyHints}
            initial={detail.drafts}
            wordpress={detail.wordpress}
          />
        }
        facts={<BrandFacts token={token} studyId={brand.id} brand={brand.name} hints={brand.keyHints} initial={detail.facts} />}
        traffic={detail.google && <GoogleTraffic token={token} studyId={brand.id} info={detail.google.info} result={google} />}
        initialTab={google && detail.google ? "traffic" : undefined}
      />
  );
}

/** Prender o apagar la medición mensual con la llave del cliente. */
function Tracking({ token, detail, prompts }: { token: string; detail: SpaceBrandDetail; prompts: number }) {
  const router = useRouter();
  const [tracking, setTracking] = useState(detail.brand.tracking);
  const [hints, setHints] = useState(detail.brand.keyHints);
  const [keys, setKeys] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const chosen = ENGINES.filter((e) => keys[e]?.trim() || hints[e]);
  const monthly = prompts * 3 * Math.max(chosen.length, 1) * USD_PER_ANSWER;
  const last = detail.brand.runs.find((r) => r.status === "done");
  const next = last ? new Date(new Date(last.at).getTime() + 30 * 86_400_000) : null;

  const save = async (on: boolean) => {
    setBusy(true);
    setError("");
    try {
      const r = await post<{ tracking: typeof tracking; keyHints: typeof hints }>({
        token,
        action: "tracking",
        studyId: detail.brand.id,
        on,
        keys: Object.fromEntries(Object.entries(keys).filter(([, v]) => v.trim())),
      });
      setTracking(r.tracking);
      setHints(r.keyHints);
      setKeys({});
      router.refresh();
    } catch (err) {
      const code = (err as Error).message;
      setError(code === "invalid_key" ? "Una de las llaves no funcionó. Revisa que esté completa y activa." : code === "no_keys" ? "Pon al menos una llave." : "No se pudo guardar. Intenta de nuevo.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section
      eyebrow="Medición mensual"
      title={tracking ? "Se mide sola cada mes" : "Que se mida sola cada mes"}
      intro={
        tracking
          ? `Cada 30 días medimos ${detail.brand.name} con tus llaves y las mismas preguntas, para que la tendencia compare igual.`
          : "Guardamos tus llaves cifradas y cada 30 días medimos tu marca con las mismas preguntas. Las puedes borrar cuando quieras. Nunca usamos llaves de N3."
      }
    >
      {tracking ? (
        <div className="space-y-3 text-sm">
          <p className="flex flex-wrap gap-2">
            {tracking.engines.map((e) => (
              <span key={e} className="inline-flex items-center gap-1.5 rounded-md bg-emerald-500/10 px-2 py-1 text-emerald-300">
                <Check size={13} /> {ENGINE_LABEL[e]} <span className="font-mono text-xs text-emerald-400/70">{hints[e]}</span>
              </span>
            ))}
          </p>
          {next && <p className="text-zinc-400">Próxima medición: alrededor del {date(next.toISOString())}.</p>}
          <p className="text-xs text-zinc-500">
            Costo aproximado en tus cuentas: US${(prompts * 3 * tracking.engines.length * USD_PER_ANSWER).toFixed(2)} al mes.
          </p>
          <button
            type="button"
            onClick={() => save(false)}
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-lg border border-white/10 hover:border-red-500/50 text-zinc-300 text-sm font-semibold px-4 py-2 disabled:opacity-50"
          >
            {busy && <Loader2 size={14} className="animate-spin" />} Apagar y borrar mis llaves
          </button>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save(true);
          }}
          className="space-y-3"
        >
          <div className="grid sm:grid-cols-2 gap-2">
            {ENGINES.map((e) => (
              <label key={e} className="block">
                <span className="block text-[11px] text-zinc-500 mb-1">{ENGINE_LABEL[e]}</span>
                <input
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  value={keys[e] ?? ""}
                  onChange={(ev) => setKeys((k) => ({ ...k, [e]: ev.target.value }))}
                  placeholder={hints[e] ? `Guardada ${hints[e]}` : "Pega tu llave de API"}
                  disabled={busy}
                  className="w-full rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 font-mono text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/25"
                />
              </label>
            ))}
          </div>
          <p className="text-xs text-zinc-500">
            {prompts} preguntas × 3 × {Math.max(chosen.length, 1)} {chosen.length > 1 ? "IAs" : "IA"}: unos US${monthly.toFixed(2)} al mes en tus cuentas.
          </p>
          {error && <p className="text-sm text-red-400">{error}</p>}
          <button
            type="submit"
            disabled={busy || !chosen.length}
            className="inline-flex items-center gap-2 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white text-sm font-semibold px-4 py-2"
          >
            {busy ? <Loader2 size={14} className="animate-spin" /> : <CalendarClock size={14} />} Activar medición mensual
          </button>
          {Object.keys(hints).length > 0 && (
            <button type="button" onClick={() => save(false)} disabled={busy} className="ml-3 text-sm text-zinc-400 hover:text-white disabled:opacity-50">
              Borrar mis llaves guardadas
            </button>
          )}
        </form>
      )}
    </Section>
  );
}
