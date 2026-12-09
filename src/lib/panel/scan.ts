import "server-only";
import { randomBytes } from "node:crypto";
import { after } from "next/server";
import type { Report } from "@/lib/geo-visibility/report.ts";
import type { EngineId, Study } from "@/lib/geo-visibility/types.ts";
import { ENGINE_IDS } from "@/lib/geo-visibility/study.ts";
import { internalStepToken } from "./auth";
import { db } from "./db";
import { getInvite, inviteUsable, useInvite } from "./invites";
import { verifyKey, type ApiKeys } from "./keys";
import { auditSite } from "./readability";
import { createRun, createStudy, getRecords, getRun, getStudy, progress, setRunAudit } from "./store";
import { ensureSpace, spaceStudyFor } from "./space";
import { scoreAnswers, type ScoredAnswer } from "@/lib/geo-visibility/answers.ts";
import { suggestStudy } from "./suggest";
import { kickRun } from "./worker";

/**
 * Public visibility scan behind /scan-geo: el mismo tamaño que un estudio del panel
 * (26 preguntas × 3 repeticiones) pero en un solo motor, armado desde la URL del visitante
 * y corrido en segundo plano. Lo que N3 vende es el estudio en los cuatro motores, con
 * seguimiento mensual.
 */

export class ScanError extends Error {
  constructor(public code: "invalid_url" | "invalid_email" | "invalid_key" | "rate_limited" | "busy" | "unavailable") {
    super(code);
  }
}

export type ScanView =
  | { status: "preparing" }
  | { status: "running"; answered: number; total: number }
  | { status: "done"; report: Report }
  | { status: "failed" };

type ScanRow = {
  id: string;
  token: string;
  status: "preparing" | "running" | "failed";
  run_id: string | null;
  email: string;
  created_at: string;
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Scans a single visitor (email or IP) can start per day. */
const PER_CLIENT = 3;
/** Con sus propias llaves el scan no nos cuesta respuestas; el límite solo frena abusos. */
const PER_CLIENT_OWN_KEYS = 20;
/** Scans per day for everyone, so a burst can't run up the bill. */
const DAILY_CAP = Number(process.env.GEO_SCAN_DAILY_CAP ?? 40);
/** A site scanned recently gets the same result instead of a new, paid run. */
const REUSE_HOURS = 24;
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

/** Todas las preguntas propuestas, en Gemini con la llave de N3 o en los motores del visitante. */
function lite(study: Study, engines: EngineId[]): Study {
  return { ...study, runs: RUNS, engines };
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

/** Codes that unlock /scan-geo for a prospect, from GEO_SCAN_CODES (separados por coma). */
export function validCode(code?: string | null) {
  const codes = (process.env.GEO_SCAN_CODES ?? "")
    .split(",")
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean);
  const given = (code ?? "").trim().toLowerCase();
  return !!given && codes.includes(given);
}

/**
 * /scan-geo está abierto: el link se comparte y funciona.
 * Para cerrarlo a invitados, pon GEO_SCAN_REQUIRE_CODE=on y lista los códigos
 * en GEO_SCAN_CODES; entonces solo corre con /scan-geo?c=<código>.
 */
export function scanOpenToEveryone() {
  return process.env.GEO_SCAN_REQUIRE_CODE !== "on";
}

export function scanAllowed(code?: string | null) {
  return !!process.env.GEMINI_API_KEY && (scanOpenToEveryone() || validCode(code));
}

export async function startScan(
  input: { url: string; name: string; email: string; lang: "es" | "en"; country?: string; ip: string; code?: string; invite?: string; keys?: ApiKeys; space?: string },
  origin: string,
) {
  const site = domainOf(input.url.trim());
  if (!site) throw new ScanError("invalid_url");
  const email = input.email.trim().toLowerCase();
  if (!EMAIL.test(email)) throw new ScanError("invalid_email");
  // Un link de invitación del panel siempre corre, aunque el acceso esté cerrado.
  const invite = input.invite ? await getInvite(input.invite) : null;
  const keys = input.keys ?? {};
  const ownEngines = ENGINE_IDS.filter((e) => keys[e]);
  // Con llaves propias el visitante paga todo: corre sin código ni invitación.
  if (!ownEngines.length && !scanAllowed(input.code) && !inviteUsable(invite)) throw new ScanError("unavailable");

  const sql = await db();
  const market = scanMarket(input.country, input.lang);

  if (ownEngines.length) {
    // Se comprueban antes de arrancar (consulta gratuita), para no dejar al visitante esperando un error.
    const checks = await Promise.all(ownEngines.map((e) => verifyKey(e, keys[e]!)));
    if (checks.includes(false)) throw new ScanError("invalid_key");
  } else {
    // El mismo dominio en otro mercado es otro estudio: solo se reutiliza dentro del mismo país.
    const recent = (await sql`
      SELECT id, token FROM geo_scans
      WHERE domain = ${site.domain} AND country = ${market} AND status <> 'failed'
        AND created_at > now() - make_interval(hours => ${REUSE_HOURS})
      ORDER BY created_at DESC LIMIT 1`) as { id: string; token: string }[];
    if (recent[0]) return recent[0];
  }

  const [usage] = (await sql`
    SELECT count(*) FILTER (WHERE email = ${email} OR ip = ${input.ip})::int AS mine, count(*)::int AS everyone
    FROM geo_scans WHERE created_at > now() - interval '24 hours'`) as { mine: number; everyone: number }[];
  if (usage.mine >= (ownEngines.length ? PER_CLIENT_OWN_KEYS : PER_CLIENT)) throw new ScanError("rate_limited");
  // El tope diario cuida el gasto de N3; un scan con llaves propias no lo toca.
  if (!ownEngines.length && usage.everyone >= DAILY_CAP) throw new ScanError("busy");

  // Con llaves propias (N3 GeoTool) la medición queda en el espacio del cliente: su liga privada.
  const space = ownEngines.length ? await ensureSpace(input.space, input.name.trim() || email, email) : null;
  const token = randomBytes(24).toString("base64url");
  const [row] = (await sql`
    INSERT INTO geo_scans (token, domain, url, name, email, ip, lang, country, own_keys, space_id)
    VALUES (${token}, ${site.domain}, ${site.url}, ${input.name.trim().slice(0, 120)}, ${email}, ${input.ip}, ${input.lang}, ${market}, ${ownEngines.length > 0}, ${space?.id ?? null})
    RETURNING id`) as { id: string }[];

  if (invite) await useInvite(invite.token, email);
  after(() => prepare(row.id, site, input.lang, market, email, origin, ownEngines.length ? keys : null, space?.id ?? null));
  return { id: row.id, token, ...(space ? { space: space.token } : {}) };
}

/** Drafts the study from the site, then starts its run. Runs after the response is sent. */
async function prepare(
  scanId: string,
  site: { url: string; domain: string },
  lang: "es" | "en",
  market: ScanCountry,
  email: string,
  origin: string,
  keys: ApiKeys | null,
  spaceId: string | null,
) {
  const sql = await db();
  const url = site.url;
  try {
    // La misma marca en el mismo espacio se vuelve a medir con sus mismas preguntas: así la tendencia compara igual.
    const existing = spaceId ? await spaceStudyFor(spaceId, site.domain, SCAN_MARKETS[market].country) : null;
    const known = existing ? await getStudy(existing) : null;
    if (known) {
      const engines: EngineId[] = ENGINE_IDS.filter((e) => keys?.[e]);
      const audit = await auditSite(url, lang);
      const runId = await createRun(known, { engines, runs: RUNS, simulated: false, keys: keys ?? undefined }, `scan:${email}`);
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
        // Con llaves propias, las preguntas se arman con su llave de Gemini o con plantilla: nunca con la nuestra.
        ...(keys ? { geminiKey: keys.gemini ?? null } : {}),
      }),
      auditSite(url, lang),
    ]);
    // A template study would report on generic questions; better to say it didn't run.
    if (suggestion.source === "template" && !keys) throw new Error(suggestion.warnings.join(" ") || "no AI draft");

    const owner = `scan:${email}`;
    const engines: EngineId[] = keys ? ENGINE_IDS.filter((e) => keys[e]) : ["gemini"];
    const study = await createStudy(lite(suggestion.study, engines), owner);
    if (spaceId) await sql`UPDATE geo_studies SET space_id = ${spaceId} WHERE id = ${study.id}`;
    const runId = await createRun(study, { engines, runs: RUNS, simulated: false, keys: keys ?? undefined }, owner);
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
    SELECT id, token, status, run_id, email, created_at FROM geo_scans WHERE id = ${id} AND token = ${token}`) as ScanRow[];
  const scan = rows[0];
  if (!scan) return null;

  if (scan.status === "failed") return { status: "failed" };

  if (scan.status === "preparing") {
    const stale = Date.now() - new Date(scan.created_at).getTime() > PREPARE_TIMEOUT_MIN * 60_000;
    if (!stale) return { status: "preparing" };
    await sql`UPDATE geo_scans SET status = 'failed', error = 'prepare timed out' WHERE id = ${id}`;
    return { status: "failed" };
  }

  const run = scan.run_id ? await getRun(scan.run_id) : null;
  if (!run) return { status: "failed" };

  if (run.status === "running") {
    await kickRun(run.id, origin);
    const { answered } = await progress(run.id);
    return { status: "running", answered, total: run.total };
  }

  if (run.report?.responses.ok) return { status: "done", report: run.report };
  await sql`UPDATE geo_scans SET status = 'failed', error = 'run ended without answers' WHERE id = ${id}`;
  return { status: "failed" };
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
