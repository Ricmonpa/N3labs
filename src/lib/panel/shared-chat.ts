import "server-only";
import { after } from "next/server";
import { ENGINE_IDS } from "@/lib/geo-visibility/study.ts";
import type { EngineId } from "@/lib/geo-visibility/types.ts";
import { chatAboutBrand, type ChatMessage } from "./chat";
import { DraftError } from "./drafts";
import { db } from "./db";
import { getRunByToken, studyKeys } from "./store";
import { logEvent } from "./usage";

/**
 * EXPERIMENTO (excepción aprobada por Ricardo, dic 2026): quien abre el informe compartido puede hacerle
 * unas preguntas a N3 AI con la llave que N3 guardó en el estudio. La regla sigue igual: N3 no pone tokens;
 * esto solo es para probar si el chat ayuda a vender. Para quitarlo, borra este archivo y su ruta.
 */

/** Cookie que distingue a cada persona que abre el informe. */
export const SHARED_COOKIE = "n3-informe";
/** Preguntas por persona. */
export const FREE_QUESTIONS = 4;
/** Tope por informe, para que la liga reenviada no gaste sin fin (40 × ~US$0.004 ≈ US$0.16). */
const LINK_CAP = 40;

export class SharedChatError extends Error {
  constructor(public code: "not_found" | "no_chat" | "limit") {
    super(code);
  }
}

/** La IA que contesta: la primera con llave guardada en el estudio. */
async function savedEngine(studyId: string): Promise<EngineId | null> {
  const keys = await studyKeys(studyId);
  return ENGINE_IDS.find((e) => keys[e]) ?? null;
}

/** Si el informe tiene chat y cuántas preguntas le quedan a esta persona. */
export async function sharedChatState(token: string, visitor: string | null): Promise<{ remaining: number } | null> {
  const run = await getRunByToken(token);
  if (!run || !(await savedEngine(run.study_id))) return null;
  return { remaining: await remaining(run.id, visitor) };
}

async function remaining(runId: string, visitor: string | null): Promise<number> {
  const sql = await db();
  const rows = (await sql`
    SELECT count(*)::int AS total, count(*) FILTER (WHERE visitor = ${visitor ?? ""})::int AS mine
    FROM geo_shared_chats WHERE run_id = ${runId}`) as { total: number; mine: number }[];
  const { total, mine } = rows[0] ?? { total: 0, mine: 0 };
  return Math.max(0, Math.min(FREE_QUESTIONS - mine, LINK_CAP - total));
}

export async function askShared(token: string, visitor: string, messages: ChatMessage[]): Promise<{ text: string; remaining: number }> {
  const run = await getRunByToken(token);
  if (!run) throw new SharedChatError("not_found");
  const engine = await savedEngine(run.study_id);
  if (!engine) throw new SharedChatError("no_chat");
  if ((await remaining(run.id, visitor)) <= 0) throw new SharedChatError("limit");

  // Se aparta la pregunta antes de llamar a la IA, para que varias a la vez no pasen el tope; si falla, se devuelve.
  const sql = await db();
  const [slot] = (await sql`INSERT INTO geo_shared_chats (run_id, visitor) VALUES (${run.id}, ${visitor}) RETURNING id`) as { id: number }[];
  const question = messages.at(-1)?.text ?? "";
  try {
    const { text } = await chatAboutBrand(run.study_id, { runId: run.id, engine, owner: "", messages });
    after(() => logEvent({ study_id: run.study_id, kind: "chat", engine, key_source: "guardada", detail: `Informe compartido · Preguntó: ${question}` }));
    return { text, remaining: await remaining(run.id, visitor) };
  } catch (err) {
    await sql`DELETE FROM geo_shared_chats WHERE id = ${slot.id}`;
    const why = err instanceof DraftError ? [err.code, err.detail].filter(Boolean).join(" · ") : (err as Error).message;
    after(() => logEvent({ study_id: run.study_id, kind: "error", engine, ok: false, detail: `Informe compartido · chat: ${why}` }));
    throw err;
  }
}
