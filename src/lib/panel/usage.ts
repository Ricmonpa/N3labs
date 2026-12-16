import "server-only";
import { ENGINES } from "@/lib/geo-visibility/engines/index.ts";
import type { EngineId } from "@/lib/geo-visibility/types.ts";
import { db } from "./db";
import { hintsOf, openKeys, type KeyHints } from "./keys";

/**
 * Uso del N3 GeoTool por cliente, solo para N3: quién entra, qué funciones usa y con qué llaves.
 * Se guarda en la base y se manda a la pestaña "USO GEOTOOL" del Sheet de leads; los clientes no
 * lo ven en ningún lado. Nunca se guarda una llave, solo su proveedor y sus últimos cuatro caracteres.
 */

// El mismo Apps Script que recibe los leads; con source "uso-geotool" escribe en su propia pestaña.
const SHEET_ENDPOINT =
  process.env.NEXT_PUBLIC_LEADS_ENDPOINT ??
  "https://script.google.com/macros/s/AKfycbz1dH6uvmicCZs2Im7VIttBfcFsE773xVrX4DWT16yYoXik6Ue3jrdlmxyOPB7odh7m/exec";

const ACTION: Record<EventKind, string> = {
  visita: "Entró a su espacio",
  medicion: "Medición",
  chat: "Pregunta a N3 AI",
  articulo: "Artículo",
  wordpress: "WordPress",
  hechos: "Datos de la marca",
  google: "Google",
  mensual: "Medición mensual",
  error: "Error",
};

const label = (e: string) =>
  e
    .split(",")
    .map((x) => ENGINES[x as EngineId]?.label ?? x)
    .join(", ");

/** Manda la fila al Sheet. Solo en producción: las pruebas no llegan a la hoja real. */
async function toSheet(e: UsageEvent) {
  if (process.env.VERCEL_ENV !== "production") return;
  const sql = await db();
  const [space] = e.space_id ? ((await sql`SELECT name, email FROM geo_spaces WHERE id = ${e.space_id}`) as { name: string; email: string }[]) : [];
  const [study] = e.study_id
    ? ((await sql`SELECT data->'brand'->>'name' AS name, data->'brand'->'domains'->>0 AS domain, api_keys FROM geo_studies WHERE id = ${e.study_id}`) as {
        name: string | null;
        domain: string | null;
        api_keys: string | null;
      }[])
    : [];
  const saved = study ? Object.entries(hintsOf(openKeys(study.api_keys))).map(([k, h]) => `${label(k)} ${h}`) : [];
  await fetch(SHEET_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({
      source: "uso-geotool",
      cliente: space?.name ?? "",
      correo: space?.email ?? "",
      marca: study ? [study.name, study.domain].filter(Boolean).join(" · ") : "",
      accion: ACTION[e.kind] ?? e.kind,
      ia: e.engine ? label(e.engine) : "",
      llave: e.key_source ?? "",
      pista: e.key_hint ?? "",
      guardadas: study ? saved.join(", ") || "Ninguna" : "",
      detalle: e.detail ?? "",
      resultado: e.ok === false ? "Error" : "OK",
    }),
    signal: AbortSignal.timeout(10_000),
  });
}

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
  await toSheet({ ...e, detail: e.detail?.slice(0, 300) }).catch((err) => console.warn("geo usage: no llegó al Sheet", err));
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
