import "server-only";
import { db } from "./db";
import { openJson, sealJson } from "./keys";

/** Conexiones de una marca con otros servicios. El secreto va cifrado y nunca sale al navegador; `info` sí. */
export type LinkKind = "wordpress" | "google";

export async function getLink<S, I>(studyId: string, kind: LinkKind): Promise<{ secret: S; info: I } | null> {
  const sql = await db();
  const rows = (await sql`SELECT secret, info FROM geo_links WHERE study_id = ${studyId} AND kind = ${kind}`) as { secret: string; info: I }[];
  const secret = openJson<S>(rows[0]?.secret);
  return rows[0] && secret ? { secret, info: rows[0].info } : null;
}

export async function saveLink(studyId: string, kind: LinkKind, secret: object, info: object) {
  const sql = await db();
  const sealed = sealJson(secret);
  const data = JSON.stringify(info);
  await sql`
    INSERT INTO geo_links (study_id, kind, secret, info) VALUES (${studyId}, ${kind}, ${sealed}, ${data}::jsonb)
    ON CONFLICT (study_id, kind) DO UPDATE SET secret = EXCLUDED.secret, info = EXCLUDED.info, created_at = now()`;
}

export async function setLinkInfo(studyId: string, kind: LinkKind, info: object) {
  const sql = await db();
  await sql`UPDATE geo_links SET info = ${JSON.stringify(info)}::jsonb WHERE study_id = ${studyId} AND kind = ${kind}`;
}

export async function dropLink(studyId: string, kind: LinkKind) {
  const sql = await db();
  await sql`DELETE FROM geo_links WHERE study_id = ${studyId} AND kind = ${kind}`;
}

export class LinkError extends Error {
  constructor(
    public code: string,
    public detail?: string,
  ) {
    super(code);
  }
}
