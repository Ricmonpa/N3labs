import type { Engine, EngineId } from "../types.ts";
import { openaiEngine } from "./openai.ts";
import { anthropicEngine } from "./anthropic.ts";
import { perplexityEngine } from "./perplexity.ts";
import { geminiEngine } from "./gemini.ts";

export const ENGINES: Record<EngineId, Engine> = {
  openai: openaiEngine,
  anthropic: anthropicEngine,
  perplexity: perplexityEngine,
  gemini: geminiEngine,
};

/** Los motores que existen. Para medir, la llave la pone siempre el cliente: el servidor no tiene. */
export function engineList() {
  return (Object.keys(ENGINES) as EngineId[]).map((id) => ({ id, label: ENGINES[id].label, model: ENGINES[id].model }));
}
