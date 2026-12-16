import "server-only";
import { randomBytes } from "node:crypto";
import { after } from "next/server";
import type { Report } from "@/lib/geo-visibility/report.ts";
import type { EngineId } from "@/lib/geo-visibility/types.ts";
import { ENGINE_IDS } from "@/lib/geo-visibility/study.ts";
import { internalStepToken } from "./auth";
import { db } from "./db";
import { verifyKey, type ApiKeys } from "./keys";
import { auditSite } from "./readability";
import { addStudyKeys, createRun, createStudy, getRecords, getRun, getStudy, progress, setRunAudit } from "./store";
import { ensureSpace, getSpaceRow, spaceStudyFor } from "./space";
import { logEvent } from "./usage";
import { scoreAnswers, type ScoredAnswer } from "@/lib/geo-visibility/answers.ts";
import { suggestStudy } from "./suggest";
import { kickRun } from "./worker";

/**
 * Scan público detrás de /geo y /scan-geo: 26 preguntas × 3 repeticiones en las IAs cuya llave
 * pone el visitante, armado desde su URL y corrido en segundo plano. N3 no paga ninguna consulta.
 */

export class ScanError extends Error {
  constructor(public code: "invalid_url" | "invalid_email" | "invalid_key" | "rate_limited") {
    super(code);
  }
}

/** `home`: la página de la marca en el espacio del cliente; ahí se sigue la medición y queda el resultado. */
export type ScanView =
  | { status: "preparing" }
  | { status: "running"; answered: number; total: number; home?: string }
  | { status: "done"; report: Report; home?: string }
  | { status: "failed"; reason?: string; home?: string };

type ScanRow = {
  id: string;
  token: string;
  status: "preparing" | "running" | "failed";
  run_id: string | null;
  email: string;
  created_at: string;
  error: string | null;
  space: string | null;
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Scans que una persona (correo o IP) puede arrancar al día. Los paga su llave; el límite solo frena abusos. */
const PER_CLIENT = 20;
const PREPARE_TIMEOUT_MIN = 5;

/** Mismo tamaño que un estudio del panel: 26 preguntas × 3 repeticiones = 78 respuestas. */
const RUNS = 3;

/** Mercados que el scan público puede medir. El panel admite más; aquí se eligen desde el formulario. */
export const SCAN_MARKETS = {
  MX: { country: "MX", language: "es-MX", label: "México" },
  US: { country: "US", language: "en-US", label: "Estados Unidos" },
  CA: { country: "CA", language: "en-CA", label: "Canadá" },
} as const;

export type ScanCountry = keyof typeof SCAN_MARKETS;

/** El país pedido, o el que corresponde al idioma de la página. */
export function scanMarket(country: string | undefined, lang: "es" | "en"): ScanCountry {
  const code = (country ?? "").toUpperCase();
  if (code in SCAN_MARKETS) return code as ScanCountry;
  return lang === "en" ? "US" : "MX";
}

function domainOf(raw: string) {
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    if (!url.hostname.includes(".")) return null;
    return { url: url.toString(), domain: url.hostname.toLowerCase().replace(/^www\./, "") };
  } catch {
    return null;
  }
}

/** Las llaves que mandó el visitante, solo de motores conocidos y con texto. */
export function cleanKeys(raw: unknown): ApiKeys {
  if (!raw || typeof raw !== "object") return {};
  const out: ApiKeys = {};
  for (const e of ENGINE_IDS) {
    const v = (raw as Record<string, unknown>)[e];
    if (typeof v === "string" && v.trim()) out[e] = v.trim().slice(0, 400);
  }
  return out;
}

export async function startScan(
  input: { url: string; name: string; email: string; lang: "es" | "en"; country?: string; ip: string; keys: ApiKeys; saveKeys?: boolean; space?: string },
  origin: string,
) {
  const site = domainOf(input.url.trim());
  if (!site) throw new ScanError("invalid_url");
  const email = input.email.trim().toLowerCase();
  if (!EMAIL.test(email)) throw new ScanError("invalid_email");
  // La medición siempre corre con la llave de quien la pide: N3 no pone llaves.
  const keys = input.keys;
  const ownEngines = ENGINE_IDS.filter((e) => keys[e]);
  if (!ownEngines.length) throw new ScanError("invalid_key");

  const sql = await db();
  const market = scanMarket(input.country, input.lang);

  // Se comprueban antes de arrancar (consulta gratuita), para no dejar al visitante esperando un error.
  const checks = await Promise.all(ownEngines.map((e) => verifyKey(e, keys[e]!)));
  if (checks.includes(false)) {
    const bad = ownEngines.filter((_, i) => !checks[i]);
    const known = input.space ? await getSpaceRow(input.space).catch(() => null) : null;
    after(() => logEvent({ space_id: known?.id ?? null, kind: "error", ok: false, engine: bad.join(","), key_source: "escrita", detail: `${email} quiso medir ${site.domain}: llave rechazada de ${bad.join(", ")}` }));
    throw new ScanError("invalid_key");
  }

  const [usage] = (await sql`
    SELECT count(*) FILTER (WHERE email = ${email} OR ip = ${input.ip})::int AS mine
    FROM geo_scans WHERE created_at > now() - interval '24 hours'`) as { mine: number }[];
  if (usage.mine >= PER_CLIENT) throw new ScanError("rate_limited");

  // La medición queda en el espacio del cliente: su liga privada.
  const space = await ensureSpace(input.space, input.name.trim() || email, email);
  const token = randomBytes(24).toString("base64url");
  const [row] = (await sql`
    INSERT INTO geo_scans (token, domain, url, name, email, ip, lang, country, own_keys, space_id)
    VALUES (${token}, ${site.domain}, ${site.url}, ${input.name.trim().slice(0, 120)}, ${email}, ${input.ip}, ${input.lang}, ${market}, true, ${space.id})
    RETURNING id`) as { id: string }[];

  after(() => prepare(row.id, site, input.lang, market, email, origin, keys, input.saveKeys === true, space.id));
  after(() =>
    logEvent({
      space_id: space.id,
      kind: "medicion",
      engine: ownEngines.join(","),
      key_source: "escrita",
      key_hint: ownEngines.map((e) => `${e} …${keys[e]!.slice(-4)}`).join(", "),
      detail: `Midió ${site.domain} con ${ownEngines.length} IA${ownEngines.length > 1 ? "s" : ""}${input.saveKeys ? " y guardó sus llaves" : ""}`,
    }),
  );
  return { id: row.id, token, space: space.token };
}

/** Drafts the study from the site, then starts its run. Runs after the response is sent. */
async function prepare(
  scanId: string,
  site: { url: string; domain: string },
  lang: "es" | "en",
  market: ScanCountry,
  email: string,
  origin: string,
  keys: ApiKeys,
  saveKeys: boolean,
  spaceId: string,
) {
  const sql = await db();
  const url = site.url;
  try {
    // La misma marca en el mismo espacio se vuelve a medir con sus mismas preguntas: así la tendencia compara igual.
    const existing = await spaceStudyFor(spaceId, site.domain, SCAN_MARKETS[market].country);
    const known = existing ? await getStudy(existing) : null;
    if (known) {
      if (saveKeys) await addStudyKeys(known.id, keys);
      const engines: EngineId[] = ENGINE_IDS.filter((e) => keys[e]);
      const audit = await auditSite(url, lang);
      const runId = await createRun(known, { engines, runs: RUNS, simulated: false, keys }, `scan:${email}`);
      await setRunAudit(runId, audit);
      await sql`UPDATE geo_studies SET updated_at = now() WHERE id = ${known.id}`;
      await sql`UPDATE geo_scans SET status = 'running', run_id = ${runId} WHERE id = ${scanId}`;
      await fetch(`${origin}/api/panel/runs/${runId}/step`, {
        method: "POST",
        headers: { "x-panel-step": internalStepToken(runId) },
        signal: AbortSignal.timeout(15_000),
      }).catch((err) => console.warn(`geo scan ${scanId}: could not start run`, err));
      return;
    }

    // La legibilidad se guarda con el estudio, para que el panel lo muestre completo.
    const [suggestion, audit] = await Promise.all([
      suggestStudy({
        url,
        country: SCAN_MARKETS[market].country,
        language: SCAN_MARKETS[market].language,
        catalogFirst: true,
        keys,
      }),
      auditSite(url, lang),
    ]);

    // Una plantilla mediría preguntas genéricas y gastaría su saldo en un resultado que no sirve.
    if (suggestion.source === "template") throw new Error(`draft_failed: ${suggestion.warnings.join(" ")}`);

    const owner = `scan:${email}`;
    const engines: EngineId[] = ENGINE_IDS.filter((e) => keys[e]);
    const study = await createStudy({ ...suggestion.study, runs: RUNS, engines }, owner);
    await sql`UPDATE geo_studies SET space_id = ${spaceId} WHERE id = ${study.id}`;
    if (saveKeys) await addStudyKeys(study.id, keys);
    const runId = await createRun(study, { engines, runs: RUNS, simulated: false, keys }, owner);
    await setRunAudit(runId, audit);
    await sql`UPDATE geo_scans SET status = 'running', run_id = ${runId} WHERE id = ${scanId}`;

    await fetch(`${origin}/api/panel/runs/${runId}/step`, {
      method: "POST",
      headers: { "x-panel-step": internalStepToken(runId) },
      signal: AbortSignal.timeout(15_000),
    }).catch((err) => console.warn(`geo scan ${scanId}: could not start run`, err));
  } catch (err) {
    console.error(`geo scan ${scanId}: prepare failed`, err);
    await sql`UPDATE geo_scans SET status = 'failed', error = ${String(err).slice(0, 500)} WHERE id = ${scanId}`;
  }
}

/** Where a scan is. Also restarts the run's background work if it stalled. */
export async function getScan(id: string, token: string, origin: string): Promise<ScanView | null> {
  const sql = await db();
  const rows = (await sql`
    SELECT s.id, s.token, s.status, s.run_id, s.email, s.created_at, s.error, p.token AS space
    FROM geo_scans s LEFT JOIN geo_spaces p ON p.id = s.space_id
    WHERE s.id = ${id} AND s.token = ${token}`) as ScanRow[];
  const scan = rows[0];
  if (!scan) return null;

  if (scan.status === "failed") return { status: "failed", ...(scan.error?.includes("draft_failed") ? { reason: "draft_failed" } : {}) };

  if (scan.status === "preparing") {
    const stale = Date.now() - new Date(scan.created_at).getTime() > PREPARE_TIMEOUT_MIN * 60_000;
    if (!stale) return { status: "preparing" };
    await sql`UPDATE geo_scans SET status = 'failed', error = 'prepare timed out' WHERE id = ${id}`;
    return { status: "failed" };
  }

  const run = scan.run_id ? await getRun(scan.run_id) : null;
  if (!run) return { status: "failed" };

  const home = scan.space ? `/geotool/${scan.space}/${run.study_id}` : undefined;
  if (run.status === "running") {
    await kickRun(run.id, origin);
    const { answered } = await progress(run.id);
    return { status: "running", answered, total: run.total, home };
  }

  if (run.report?.responses.ok) return { status: "done", report: run.report, home };
  await sql`UPDATE geo_scans SET status = 'failed', error = 'run ended without answers' WHERE id = ${id}`;
  // Corrió y nada contestó: en el espacio se ve qué respondió el proveedor.
  return { status: "failed", home };
}

/** Las respuestas completas de un scan terminado, ya calificadas. Null si el token no coincide o no ha terminado. */
export async function getScanAnswers(id: string, token: string): Promise<ScoredAnswer[] | null> {
  const sql = await db();
  const rows = (await sql`SELECT run_id FROM geo_scans WHERE id = ${id} AND token = ${token}`) as { run_id: string | null }[];
  const runId = rows[0]?.run_id;
  if (!runId) return null;
  const run = await getRun(runId);
  if (!run || run.status === "running") return null;
  return scoreAnswers(run.study, await getRecords(runId));
}

export type ScanLead = {
  id: string;
  name: string;
  email: string;
  domain: string;
  country: string;
  status: string;
  own_keys: boolean;
  created_at: string;
  run_id: string | null;
  share_token: string | null;
  engines: EngineId[] | null;
  visibility: number | null;
};

/** Prospectos que pidieron su diagnóstico, del más reciente al más viejo. */
export async function listScanLeads(limit = 50): Promise<ScanLead[]> {
  const sql = await db();
  return (await sql`
    SELECT s.id, s.name, s.email, s.domain, s.country, s.status, s.own_keys, s.created_at, s.run_id,
           r.share_token, r.engines,
           (r.report->'overall'->'unbranded'->'mention'->>'rate')::float AS visibility
    FROM geo_scans s LEFT JOIN geo_runs r ON r.id = s.run_id
    ORDER BY s.created_at DESC LIMIT ${limit}`) as ScanLead[];
}
