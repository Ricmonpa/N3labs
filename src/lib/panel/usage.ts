import "server-only";
import { ENGINES } from "@/lib/geo-visibility/engines/index.ts";
import type { EngineId } from "@/lib/geo-visibility/types.ts";
import { ENGINE_IDS } from "@/lib/geo-visibility/study.ts";
import { db } from "./db";
import { hintsOf, openKeys, type KeyHints } from "./keys";
import type { Tracking } from "./store";

/**
 * Uso del N3 GeoTool por cliente, solo para el panel de N3: quién entra, qué funciones usa y con
 * qué llaves. Nunca se guarda una llave, solo su proveedor y sus últimos cuatro caracteres.
 */

export type EventKind =
  | "visita"
  | "medicion"
  | "chat"
  | "articulo"
  | "wordpress"
  | "hechos"
  | "google"
  | "mensual"
  | "error";

export type UsageEvent = {
  space_id?: string | null;
  study_id?: string | null;
  kind: EventKind;
  engine?: string | null;
  /** "escrita": la tecleó en ese momento; "guardada": la que dejó guardada en su espacio. */
  key_source?: "escrita" | "guardada" | null;
  key_hint?: string | null;
  detail?: string | null;
  ok?: boolean;
};

/** Anota un uso. Nunca falla: el registro no puede romper lo que hace el cliente. */
export async function logEvent(e: UsageEvent): Promise<void> {
  try {
    const sql = await db();
    await sql`
      INSERT INTO geo_events (space_id, study_id, kind, engine, key_source, key_hint, detail, ok)
      VALUES (${e.space_id ?? null}, ${e.study_id ?? null}, ${e.kind}, ${e.engine ?? null}, ${e.key_source ?? null},
              ${e.key_hint ?? null}, ${e.detail?.slice(0, 300) ?? null}, ${e.ok ?? true})`;
  } catch (err) {
    console.warn("geo usage: no se pudo anotar", err);
  }
}

/** Una visita por marca cada 30 minutos: recargar la página no cuenta como otra. */
export async function logVisit(spaceId: string, studyId: string): Promise<void> {
  try {
    const sql = await db();
    const rows = (await sql`
      SELECT 1 FROM geo_events WHERE space_id = ${spaceId} AND study_id = ${studyId} AND kind = 'visita'
        AND created_at > now() - interval '30 minutes' LIMIT 1`) as unknown[];
    if (!rows.length) await logEvent({ space_id: spaceId, study_id: studyId, kind: "visita" });
  } catch (err) {
    console.warn("geo usage: no se pudo anotar la visita", err);
  }
}

/** La pista de la llave que se usó: la tecleada o la guardada de ese motor. */
export function keyHint(key: string, saved: KeyHints, engine: string): Pick<UsageEvent, "key_source" | "key_hint"> {
  if (key) return { key_source: "escrita", key_hint: `…${key.slice(-4)}` };
  const hint = saved[engine as EngineId];
  return hint ? { key_source: "guardada", key_hint: hint } : {};
}

export const FEATURES = [
  ["medir", "Midió su marca"],
  ["varias", "Midió con 2 IAs o más"],
  ["mensual", "Medición mensual"],
  ["chat", "N3 AI"],
  ["articulos", "Artículos"],
  ["wordpress", "WordPress"],
  ["hechos", "Datos de la marca"],
  ["google", "Google"],
] as const;
export type Feature = (typeof FEATURES)[number][0];

export type ClientUsage = {
  id: string;
  name: string;
  email: string;
  createdAt: string;
  lastSeen: string | null;
  brands: { name: string; domain: string }[];
  /** Llaves guardadas ahora, por motor (solo la pista). */
  savedKeys: { engine: string; hint: string }[];
  /** Motores con los que ha usado su llave, en cualquier función. */
  engines: string[];
  runs: number;
  aiCalls: number;
  visits: number;
  chats: number;
  articles: number;
  wordpress: number;
  facts: number;
  errors: number;
  features: Feature[];
};

export type ActivityRow = {
  at: string;
  client: string;
  brand: string | null;
  kind: EventKind;
  engine: string | null;
  key_source: string | null;
  key_hint: string | null;
  detail: string | null;
  ok: boolean;
};

export type UsageOverview = {
  clients: ClientUsage[];
  activity: ActivityRow[];
  totals: { clients: number; active7: number; brands: number; runs: number; aiCalls: number; chats: number; articles: number; withKeys: number };
};

const label = (e: string) => ENGINES[e as EngineId]?.label ?? e;

export async function usageOverview(): Promise<UsageOverview> {
  const sql = await db();
  const [spaces, studies, runs, drafts, facts, links, events, activity] = (await Promise.all([
    sql`SELECT id, name, email, created_at FROM geo_spaces ORDER BY created_at DESC`,
    sql`SELECT id, space_id, data->'brand'->>'name' AS name, data->'brand'->'domains'->>0 AS domain, tracking, api_keys
        FROM geo_studies WHERE space_id IS NOT NULL`,
    sql`SELECT r.study_id, r.engines, r.created_at,
               (SELECT count(*) FROM geo_responses x WHERE x.run_id = r.id)::int AS answered
        FROM geo_runs r JOIN geo_studies s ON s.id = r.study_id
        WHERE s.space_id IS NOT NULL AND NOT r.simulated`,
    sql`SELECT d.study_id, d.engine, (d.wp_url IS NOT NULL) AS wp FROM geo_drafts d JOIN geo_studies s ON s.id = d.study_id WHERE s.space_id IS NOT NULL`,
    sql`SELECT f.study_id, count(*)::int AS n FROM geo_facts f JOIN geo_studies s ON s.id = f.study_id
        WHERE s.space_id IS NOT NULL AND NOT f.hidden GROUP BY f.study_id`,
    sql`SELECT l.study_id, l.kind FROM geo_links l JOIN geo_studies s ON s.id = l.study_id WHERE s.space_id IS NOT NULL`,
    sql`SELECT space_id, kind, engine, ok, created_at FROM geo_events WHERE space_id IS NOT NULL`,
    sql`SELECT e.created_at AS at, coalesce(p.name, '—') AS client, s.data->'brand'->>'name' AS brand,
               e.kind, e.engine, e.key_source, e.key_hint, e.detail, e.ok
        FROM geo_events e
        LEFT JOIN geo_spaces p ON p.id = e.space_id
        LEFT JOIN geo_studies s ON s.id = e.study_id
        ORDER BY e.created_at DESC LIMIT 80`,
  ])) as [
    { id: string; name: string; email: string; created_at: string }[],
    { id: string; space_id: string; name: string | null; domain: string | null; tracking: Tracking | null; api_keys: string | null }[],
    { study_id: string; engines: string[]; created_at: string; answered: number }[],
    { study_id: string; engine: string; wp: boolean }[],
    { study_id: string; n: number }[],
    { study_id: string; kind: string }[],
    { space_id: string; kind: EventKind; engine: string | null; ok: boolean; created_at: string }[],
    ActivityRow[],
  ];

  // La base puede devolver las fechas como Date: todo se compara como texto ISO.
  const iso = (v: unknown) => new Date(v as string).toISOString();
  for (const r of [...spaces, ...runs, ...events]) r.created_at = iso(r.created_at);
  for (const a of activity) a.at = iso(a.at);

  const weekAgo = Date.now() - 7 * 864e5;
  const latest = (a: string | null, b: string | null) => (!a ? b : !b ? a : a > b ? a : b);

  const clients: ClientUsage[] = spaces.map((sp) => {
    const mine = studies.filter((s) => s.space_id === sp.id);
    const ids = new Set(mine.map((s) => s.id));
    const myRuns = runs.filter((r) => ids.has(r.study_id));
    const myDrafts = drafts.filter((d) => ids.has(d.study_id));
    const myEvents = events.filter((e) => e.space_id === sp.id);
    const myLinks = links.filter((l) => ids.has(l.study_id));
    const count = (k: EventKind) => myEvents.filter((e) => e.kind === k && e.ok).length;

    const savedKeys = mine.flatMap((s) => Object.entries(hintsOf(openKeys(s.api_keys))).map(([e, h]) => ({ engine: label(e), hint: `${h} (${s.name ?? s.domain})` })));
    const used = new Set<string>([
      ...myRuns.flatMap((r) => r.engines),
      ...myDrafts.map((d) => d.engine),
      ...myEvents.filter((e) => e.ok && e.engine).map((e) => e.engine!),
    ]);
    const engines = ENGINE_IDS.filter((e) => used.has(e)).map(label);
    const chats = count("chat");
    const factsN = facts.filter((f) => ids.has(f.study_id)).reduce((n, f) => n + f.n, 0);
    const wordpress = myDrafts.filter((d) => d.wp).length;

    const features: Feature[] = [];
    if (myRuns.length) features.push("medir");
    if (engines.length >= 2) features.push("varias");
    if (mine.some((s) => s.tracking)) features.push("mensual");
    if (chats) features.push("chat");
    if (myDrafts.length) features.push("articulos");
    if (wordpress || myLinks.some((l) => l.kind === "wordpress")) features.push("wordpress");
    if (factsN) features.push("hechos");
    if (myLinks.some((l) => l.kind === "google")) features.push("google");

    let lastSeen: string | null = null;
    for (const e of myEvents) lastSeen = latest(lastSeen, e.created_at);
    for (const r of myRuns) lastSeen = latest(lastSeen, r.created_at);

    return {
      id: sp.id,
      name: sp.name,
      email: sp.email,
      createdAt: sp.created_at,
      lastSeen,
      brands: mine.map((s) => ({ name: s.name ?? "", domain: s.domain ?? "" })),
      savedKeys,
      engines,
      runs: myRuns.length,
      // Cada respuesta medida, pregunta a N3 AI, artículo y lectura del sitio es una llamada pagada con su llave.
      aiCalls: myRuns.reduce((n, r) => n + r.answered, 0) + chats + myDrafts.length + count("hechos"),
      visits: count("visita"),
      chats,
      articles: myDrafts.length,
      wordpress,
      facts: factsN,
      errors: myEvents.filter((e) => !e.ok).length,
      features,
    };
  });

  clients.sort((a, b) => (b.lastSeen ?? b.createdAt).localeCompare(a.lastSeen ?? a.createdAt));

  return {
    clients,
    activity,
    totals: {
      clients: clients.length,
      active7: clients.filter((c) => c.lastSeen && Date.parse(c.lastSeen) > weekAgo).length,
      brands: studies.length,
      runs: runs.length,
      aiCalls: clients.reduce((n, c) => n + c.aiCalls, 0),
      chats: clients.reduce((n, c) => n + c.chats, 0),
      articles: drafts.length,
      withKeys: clients.filter((c) => c.savedKeys.length).length,
    },
  };
}
