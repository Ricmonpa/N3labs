import "server-only";
import { checkedFacts, factKey, factsPrompt, quoteIn, type Fact, type FoundFact } from "@/lib/geo-visibility/facts.ts";
import { ENGINES } from "@/lib/geo-visibility/engines/index.ts";
import { describeError } from "@/lib/geo-visibility/execute.ts";
import { sitePages } from "@/lib/geo/pages";
import { db } from "./db";
import { DraftError, engineAndKey } from "./drafts";
import { UUID } from "./http";
import { getStudy } from "./store";

/**
 * Base de conocimiento de la marca: datos sacados de su propio sitio, cada uno con la frase que lo
 * respalda. Los artículos solo pueden afirmar esto de la marca. La lectura corre con la llave del cliente.
 */

const PAGES_PER_CALL = 4;
const MAX_FACTS = 300;

export async function listFacts(studyId: string): Promise<Fact[]> {
  const sql = await db();
  return (await sql`SELECT id, topic, text, quote, url, stale FROM geo_facts WHERE study_id = ${studyId} AND NOT hidden ORDER BY topic, created_at, id`) as Fact[];
}

export async function readFacts(studyId: string, input: { engine: string; key?: string }): Promise<{ facts: Fact[]; pages: number; added: number }> {
  const study = await getStudy(studyId);
  const domain = study?.data.brand.domains[0];
  if (!study || !domain) throw new DraftError("not_found");
  const { engine, key } = await engineAndKey(studyId, input);

  const pages = await sitePages(`https://${domain}`);
  if (!pages.length) throw new DraftError("draft_failed", "No pudimos leer tu sitio: no respondió o bloquea a los lectores automáticos.");
  const groups = Array.from({ length: Math.ceil(pages.length / PAGES_PER_CALL) }, (_, i) => pages.slice(i * PAGES_PER_CALL, (i + 1) * PAGES_PER_CALL));
  const { brand, market } = study.data;
  const results = await Promise.allSettled(groups.map(async (g) => checkedFacts((await ENGINES[engine].ask(factsPrompt(brand.name, market.language, g), market, key)).text, g)));
  const found: FoundFact[] = results.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
  if (!found.length) {
    const failed = results.find((r) => r.status === "rejected");
    if (failed) console.warn(`geo facts ${studyId}: ${describeError(failed.reason)}`);
    throw new DraftError("draft_failed", failed ? describeError(failed.reason).slice(0, 200) : "La IA no encontró datos comprobables en tus páginas.");
  }

  const sql = await db();
  const known = (await sql`SELECT id, text, quote, url, hidden FROM geo_facts WHERE study_id = ${studyId}`) as { id: string; text: string; quote: string | null; url: string | null; hidden: boolean }[];
  // Si la página de un dato ya no dice lo mismo, se marca: puede ser un precio viejo. Lo que el cliente quitó no regresa.
  const changed = known.flatMap((k) => {
    const page = k.url && k.quote && !k.hidden ? pages.find((p) => p.url === k.url) : undefined;
    return page ? [{ id: k.id, stale: !quoteIn(k.quote!, page.text) }] : [];
  });
  if (changed.length) {
    await sql`UPDATE geo_facts f SET stale = x.stale FROM jsonb_to_recordset(${JSON.stringify(changed)}::jsonb) AS x(id uuid, stale boolean) WHERE f.id = x.id`;
  }
  const have = new Set(known.flatMap((k) => [factKey(k.text), ...(k.quote ? [factKey(k.quote)] : [])]));
  const room = Math.max(0, MAX_FACTS - known.filter((k) => !k.hidden).length);
  // Varias páginas repiten lo mismo (pie, menú): cada dato entra una sola vez.
  const fresh = found
    .filter((f) => {
      const keys = [factKey(f.text), factKey(f.quote)];
      if (keys.some((k) => have.has(k))) return false;
      keys.forEach((k) => have.add(k));
      return true;
    })
    .slice(0, room);
  if (fresh.length) {
    await sql`
      INSERT INTO geo_facts (study_id, topic, text, quote, url)
      SELECT ${studyId}::uuid, x.topic, x.text, x.quote, x.url FROM jsonb_to_recordset(${JSON.stringify(fresh)}::jsonb) AS x(topic text, text text, quote text, url text)`;
  }
  return { facts: await listFacts(studyId), pages: pages.length, added: fresh.length };
}

/** Agrega o corrige un dato. Al corregirlo pasa a ser del cliente: ya no lo respalda la cita de la página. */
export async function saveFact(studyId: string, input: { id?: string; topic: string; text: string }): Promise<Fact[]> {
  const text = input.text.trim().slice(0, 400);
  const topic = input.topic.trim().slice(0, 40) || "General";
  if (!text) throw new DraftError("draft_failed", "Escribe el dato.");
  const sql = await db();
  if (input.id) {
    if (!UUID.test(input.id)) throw new DraftError("not_found");
    await sql`UPDATE geo_facts SET topic = ${topic}, text = ${text}, quote = NULL, url = NULL, stale = false WHERE id = ${input.id} AND study_id = ${studyId}`;
  } else {
    const [{ n }] = (await sql`SELECT count(*)::int AS n FROM geo_facts WHERE study_id = ${studyId} AND NOT hidden`) as { n: number }[];
    if (n >= MAX_FACTS) throw new DraftError("draft_failed", `Llegaste al máximo de ${MAX_FACTS} datos.`);
    await sql`INSERT INTO geo_facts (study_id, topic, text) VALUES (${studyId}, ${topic}, ${text})`;
  }
  return listFacts(studyId);
}

export async function removeFact(studyId: string, id: string) {
  if (!UUID.test(id)) throw new DraftError("not_found");
  const sql = await db();
  await sql`UPDATE geo_facts SET hidden = true WHERE id = ${id} AND study_id = ${studyId}`;
}
