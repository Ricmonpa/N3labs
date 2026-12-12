import "server-only";
import { articlePrompt, cleanArticle } from "@/lib/geo-visibility/article.ts";
import { scoreAnswers } from "@/lib/geo-visibility/answers.ts";
import { ENGINES } from "@/lib/geo-visibility/engines/index.ts";
import { describeError } from "@/lib/geo-visibility/execute.ts";
import { ENGINE_IDS } from "@/lib/geo-visibility/study.ts";
import type { EngineId, Source } from "@/lib/geo-visibility/types.ts";
import { db } from "./db";
import { UUID } from "./http";
import { listFacts } from "./knowledge";
import { verifyKey } from "./keys";
import { getRecords, getRun, studyKeys } from "./store";
import { readSite } from "./suggest";

/** Borradores de artículos: los escribe la IA con la llave del cliente, nunca con una de N3. */
export type Draft = { id: string; prompt_id: string; prompt: string; engine: EngineId; text: string; citations: Source[]; created_at: string; wp_url: string | null };

export class DraftError extends Error {
  constructor(
    public code: "not_found" | "no_keys" | "invalid_key" | "no_engines" | "draft_failed",
    public detail?: string,
  ) {
    super(code);
  }
}

export async function listDrafts(studyId: string): Promise<Draft[]> {
  const sql = await db();
  return (await sql`
    SELECT id, prompt_id, prompt, engine, text, citations, created_at, wp_url
    FROM geo_drafts WHERE study_id = ${studyId} ORDER BY created_at DESC LIMIT 100`) as Draft[];
}

export async function deleteDraft(studyId: string, id: string) {
  if (!UUID.test(id)) throw new DraftError("not_found");
  const sql = await db();
  await sql`DELETE FROM geo_drafts WHERE id = ${id} AND study_id = ${studyId}`;
}

/** La IA y la llave con que se escribe: la que mandó el cliente (se comprueba y no se guarda) o la de su estudio. */
export async function engineAndKey(studyId: string, input: { engine: string; key?: string }): Promise<{ engine: EngineId; key: string }> {
  const engine = ENGINE_IDS.find((e) => e === input.engine) as EngineId | undefined;
  if (!engine) throw new DraftError("no_engines");
  const key = input.key || (await studyKeys(studyId))[engine];
  if (!key) throw new DraftError("no_keys");
  if (input.key && !(await verifyKey(engine, input.key))) throw new DraftError("invalid_key");
  return { engine, key };
}

/** Escribe un borrador para una pregunta de la medición. `key` se usa una vez y no se guarda; sin ella, la del estudio. */
export async function writeDraft(studyId: string, input: { runId: string; promptId: string; engine: string; key?: string }): Promise<Draft> {
  const run = UUID.test(input.runId) ? await getRun(input.runId) : null;
  const prompt = run?.study.prompts.find((p) => p.id === input.promptId);
  if (!run || run.study_id !== studyId || run.simulated || !prompt || prompt.type === "brand") throw new DraftError("not_found");

  const { engine, key } = await engineAndKey(studyId, input);

  const [site, records, facts] = await Promise.all([readSite(run.study.brand.domains[0] ?? ""), getRecords(run.id), listFacts(studyId)]);
  let text: string;
  let citations: Source[];
  try {
    const answer = await ENGINES[engine].ask(articlePrompt(run.study, prompt, scoreAnswers(run.study, records), site, facts), run.study.market, key);
    text = cleanArticle(answer.text);
    citations = [...new Map(answer.citations.map((c) => [c.url, c])).values()].slice(0, 40);
  } catch (err) {
    console.warn(`geo draft ${studyId}: ${describeError(err)}`);
    throw new DraftError("draft_failed", describeError(err).slice(0, 200));
  }
  if (text.length < 400) throw new DraftError("draft_failed", "La IA devolvió un texto vacío o incompleto.");

  const sql = await db();
  const rows = (await sql`
    INSERT INTO geo_drafts (study_id, prompt_id, prompt, engine, text, citations)
    VALUES (${studyId}, ${prompt.id}, ${prompt.text}, ${engine}, ${text}, ${JSON.stringify(citations)}::jsonb)
    RETURNING id, prompt_id, prompt, engine, text, citations, created_at, wp_url`) as Draft[];
  return rows[0];
}
