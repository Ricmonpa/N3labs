import "server-only";
import { randomBytes } from "node:crypto";
import { after } from "next/server";
import type { Report } from "@/lib/geo-visibility/report.ts";
import { taskKey } from "@/lib/geo-visibility/execute.ts";
import type { EngineId, RunRecord } from "@/lib/geo-visibility/types.ts";
import { ENGINE_IDS } from "@/lib/geo-visibility/study.ts";
import { scoreAnswers, type ScoredAnswer } from "@/lib/geo-visibility/answers.ts";
import type { Fact } from "@/lib/geo-visibility/facts.ts";
import { db } from "./db";
import { googleReady, type GoogleInfo } from "./google";
import { listFacts } from "./knowledge";
import { getLink } from "./links";
import type { WordpressInfo } from "./wordpress";
import { listDrafts, type Draft } from "./drafts";
import { hintsOf, openKeys, sealKeys, verifyKey, type ApiKeys, type KeyHints } from "./keys";
import type { AuditReport } from "@/lib/geo/audit";
import { auditLang, auditRun, isAudit, siteOf } from "./readability";
import { kickRun } from "./worker";
import { createRun, getRecords, getRun, getStudy, listTrend, previousRun, progress, setTracking, studyKeys, type RunError, type Tracking, type TrendPoint } from "./store";

/**
 * Espacio de un cliente del N3 GeoTool: se entra con una liga privada, sin contraseña, y agrupa
 * varias marcas (agencias). Cada marca es un estudio del panel; volver a medirla reutiliza sus
 * preguntas, así la tendencia compara lo mismo. La medición mensual corre solo con la llave del
 * cliente, guardada cifrada mientras él la tenga prendida.
 */

const TOKEN = /^[A-Za-z0-9_-]{20,}$/;
/** Repeticiones por pregunta en la medición mensual: igual que el scan. */
const TRACKING_RUNS = 3;
/** Mediciones que una marca puede arrancar al día desde su espacio: frena clics repetidos que gastarían su saldo. */
const RUNS_PER_DAY = 5;

export type SpaceRow = { id: string; token: string; name: string; email: string; created_at: string };

export async function getSpaceRow(token: string): Promise<SpaceRow | null> {
  if (!TOKEN.test(token)) return null;
  const sql = await db();
  const rows = (await sql`SELECT id, token, name, email, created_at FROM geo_spaces WHERE token = ${token}`) as SpaceRow[];
  return rows[0] ?? null;
}

/** El espacio de esa liga, o uno nuevo si no hay liga (o ya no existe). */
export async function ensureSpace(token: string | undefined, name: string, email: string): Promise<SpaceRow> {
  const found = token ? await getSpaceRow(token) : null;
  if (found) return found;
  const sql = await db();
  const rows = (await sql`
    INSERT INTO geo_spaces (token, name, email) VALUES (${randomBytes(24).toString("base64url")}, ${name.slice(0, 120)}, ${email})
    RETURNING id, token, name, email, created_at`) as SpaceRow[];
  return rows[0];
}

/** El estudio de esa marca dentro del espacio (mismo dominio y país), para volver a medirla igual. */
export async function spaceStudyFor(spaceId: string, domain: string, country: string): Promise<string | null> {
  const sql = await db();
  const rows = (await sql`
    SELECT id FROM geo_studies
    WHERE space_id = ${spaceId} AND data->'market'->>'country' = ${country}
      AND EXISTS (SELECT 1 FROM jsonb_array_elements_text(data->'brand'->'domains') d WHERE d = ${domain})
    ORDER BY created_at DESC LIMIT 1`) as { id: string }[];
  return rows[0]?.id ?? null;
}

export type SpaceRun = {
  id: string;
  at: string;
  status: "running" | "done" | "cancelled";
  engines: EngineId[];
  answered: number;
  total: number;
  visibility: number | null;
};

export type SpaceBrand = {
  id: string;
  name: string;
  domain: string;
  country: string;
  tracking: Tracking | null;
  keyHints: KeyHints;
  runs: SpaceRun[];
};

export type SpaceView = { name: string; createdAt: string; brands: SpaceBrand[] };

export async function getSpace(token: string): Promise<SpaceView | null> {
  const space = await getSpaceRow(token);
  if (!space) return null;
  const sql = await db();
  const studies = (await sql`
    SELECT id, data, tracking, api_keys FROM geo_studies WHERE space_id = ${space.id} ORDER BY updated_at DESC`) as {
    id: string;
    data: { name: string; brand: { name: string; domains: string[] }; market: { country: string } };
    tracking: Tracking | null;
    api_keys: string | null;
  }[];
  const runs = studies.length
    ? ((await sql`
        SELECT r.id, r.study_id, r.created_at, r.status, r.engines, r.total,
               (SELECT count(*) FROM geo_responses x WHERE x.run_id = r.id)::int AS answered,
               (r.report->'overall'->'unbranded'->'mention'->>'rate')::float AS visibility
        FROM geo_runs r WHERE r.study_id = ANY(${studies.map((s) => s.id)}) AND NOT r.simulated
        ORDER BY r.created_at DESC`) as (Omit<SpaceRun, "at"> & { study_id: string; created_at: string })[])
    : [];
  return {
    name: space.name,
    createdAt: space.created_at,
    brands: studies.map((s) => ({
      id: s.id,
      name: s.data.brand.name || s.data.name,
      domain: s.data.brand.domains[0] ?? "",
      country: s.data.market.country,
      tracking: s.tracking,
      keyHints: hintsOf(openKeys(s.api_keys)),
      runs: runs
        .filter((r) => r.study_id === s.id)
        .map((r) => ({ id: r.id, at: r.created_at, status: r.status, engines: r.engines, answered: r.answered, total: r.total, visibility: r.visibility })),
    })),
  };
}

/** Comprueba que el estudio sea de ese espacio. */
export async function ownStudy(token: string, studyId: string): Promise<boolean> {
  const space = await getSpaceRow(token);
  if (!space || !/^[0-9a-f-]{36}$/i.test(studyId)) return false;
  const sql = await db();
  const rows = (await sql`SELECT 1 FROM geo_studies WHERE id = ${studyId} AND space_id = ${space.id}`) as unknown[];
  return rows.length > 0;
}

export type LiveAnswer = Pick<ScoredAnswer, "engine" | "prompt" | "run" | "mentioned" | "competitors">;

export type SpaceBrandDetail = {
  /** Quién entra (para el saludo) y sus otras marcas (para cambiar de una a otra). */
  space: { name: string; brands: { id: string; name: string; domain: string }[] };
  brand: SpaceBrand;
  run: { id: string; at: string; report: Report; audit: AuditReport | null } | null;
  /** La medición en curso, con las últimas respuestas para verla avanzar. */
  running: { answered: number; total: number; latest: LiveAnswer[] } | null;
  /** Por qué falló la última medición, si no dejó resultado. */
  problem: { runId: string; errors: RunError[] } | null;
  previous: { report: Report; date: string } | null;
  trend: TrendPoint[];
  drafts: Draft[];
  facts: Fact[];
  wordpress: WordpressInfo | null;
  /** Null si N3 aún no configura su app de Google: la sección no se muestra. */
  google: { info: GoogleInfo | null } | null;
};

/** Una marca del espacio: la medición elegida (o la última terminada), la anterior y la tendencia. */
export async function getSpaceBrand(token: string, studyId: string, runId?: string): Promise<SpaceBrandDetail | null> {
  const space = await getSpace(token);
  const brand = space?.brands.find((b) => b.id === studyId);
  if (!brand) return null;
  const pick = brand.runs.find((r) => r.id === runId && r.status === "done") ?? brand.runs.find((r) => r.status === "done" && r.visibility !== null);
  const runRow = pick ? await getRun(pick.id) : null;
  const live = brand.runs.find((r) => r.status === "running");
  const [previous, trend, running, drafts, facts, wordpress, google] = await Promise.all([
    runRow ? previousRun(runRow) : null,
    listTrend(studyId),
    live ? liveRun(live.id, live.total) : null,
    listDrafts(studyId),
    listFacts(studyId),
    getLink<object, WordpressInfo>(studyId, "wordpress"),
    googleReady() ? getLink<object, GoogleInfo>(studyId, "google") : null,
  ]);
  // La más reciente terminó sin ninguna respuesta válida: casi siempre es la llave o el saldo.
  const newest = brand.runs[0];
  const problem = newest && newest.status !== "running" && newest.visibility === null ? { runId: newest.id, errors: (await progress(newest.id)).errors } : null;
  return {
    space: { name: space!.name, brands: space!.brands.map((b) => ({ id: b.id, name: b.name, domain: b.domain })) },
    brand,
    run: runRow?.report?.responses.ok ? { id: runRow.id, at: runRow.created_at, report: runRow.report, audit: isAudit(runRow.audit) ? runRow.audit : null } : null,
    running,
    problem,
    previous,
    trend,
    drafts,
    facts,
    wordpress: wordpress?.info ?? null,
    google: googleReady() ? { info: google?.info ?? null } : null,
  };
}

async function liveRun(runId: string, total: number) {
  const sql = await db();
  const [run, { answered }, rows] = await Promise.all([
    getRun(runId),
    progress(runId),
    sql`SELECT record FROM geo_responses WHERE run_id = ${runId} AND ok ORDER BY created_at DESC LIMIT 6` as unknown as Promise<{ record: RunRecord }[]>,
  ]);
  if (!run) return null;
  const scored = new Map(scoreAnswers(run.study, rows.map((r) => r.record)).map((a) => [taskKey(a.engine, a.promptId, a.run), a]));
  const latest = rows.flatMap((r) => {
    const a = scored.get(r.record.key);
    return a ? [{ engine: a.engine, prompt: a.prompt, run: a.run, mentioned: a.mentioned, competitors: a.competitors }] : [];
  });
  return { answered, total, latest };
}

/** Vuelve a medir la marca con sus mismas preguntas y las llaves que el cliente tiene guardadas. */
export async function measureAgain(token: string, studyId: string, origin: string): Promise<void> {
  if (!(await ownStudy(token, studyId))) throw new SpaceError("not_found");
  const study = await getStudy(studyId);
  if (!study) throw new SpaceError("not_found");
  const keys = await studyKeys(studyId);
  const engines = ENGINE_IDS.filter((e) => keys[e]);
  if (!engines.length) throw new SpaceError("no_keys");
  const sql = await db();
  const [recent] = (await sql`
    SELECT count(*) FILTER (WHERE status = 'running')::int AS live, count(*)::int AS today
    FROM geo_runs WHERE study_id = ${studyId} AND created_at > now() - interval '24 hours'`) as { live: number; today: number }[];
  if (recent.live) return;
  if (recent.today >= RUNS_PER_DAY) throw new SpaceError("rate_limited");
  const runId = await createRun(study, { engines, runs: TRACKING_RUNS, simulated: false, keys }, study.created_by);
  const site = siteOf(study.data);
  if (site) after(() => auditRun(runId, site, auditLang(study.data)));
  await kickRun(runId, origin);
}

export async function spaceAnswers(token: string, runId: string): Promise<ScoredAnswer[] | null> {
  if (!/^[0-9a-f-]{36}$/i.test(runId)) return null;
  const run = await getRun(runId);
  if (!run || run.status === "running" || !(await ownStudy(token, run.study_id))) return null;
  return scoreAnswers(run.study, await getRecords(runId));
}

export class SpaceError extends Error {
  constructor(public code: "not_found" | "invalid_key" | "no_keys" | "rate_limited") {
    super(code);
  }
}

/**
 * Prende o apaga la medición mensual. Al prenderla se guardan cifradas las llaves que mande
 * (se comprueban antes); al apagarla se borran. Nunca usa las llaves de N3.
 */
export async function setSpaceTracking(token: string, studyId: string, on: boolean, keys: ApiKeys): Promise<{ tracking: Tracking | null; keyHints: KeyHints }> {
  if (!(await ownStudy(token, studyId))) throw new SpaceError("not_found");
  const sql = await db();
  if (!on) {
    await setTracking(studyId, null);
    await sql`UPDATE geo_studies SET api_keys = NULL WHERE id = ${studyId}`;
    return { tracking: null, keyHints: {} };
  }
  const rows = (await sql`SELECT api_keys FROM geo_studies WHERE id = ${studyId}`) as { api_keys: string | null }[];
  const merged: ApiKeys = { ...openKeys(rows[0]?.api_keys) };
  for (const e of ENGINE_IDS) {
    const k = keys[e];
    if (!k) continue;
    if (!(await verifyKey(e, k))) throw new SpaceError("invalid_key");
    merged[e] = k;
  }
  const engines = ENGINE_IDS.filter((e) => merged[e]);
  if (!engines.length) throw new SpaceError("no_keys");
  const tracking: Tracking = { every: "monthly", engines, runs: TRACKING_RUNS };
  await sql`UPDATE geo_studies SET api_keys = ${sealKeys(merged)} WHERE id = ${studyId}`;
  await setTracking(studyId, tracking);
  return { tracking, keyHints: hintsOf(merged) };
}
