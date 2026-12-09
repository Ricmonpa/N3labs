import { citesEntity, firstMention } from "./match.ts";
import type { EngineId, PromptType, RunRecord, Source, Study } from "./types.ts";

/** Una respuesta de IA ya calificada, para la tabla de respuestas del tablero. */
export type ScoredAnswer = {
  engine: EngineId;
  promptId: string;
  prompt: string;
  type: PromptType;
  topic?: string;
  run: number;
  /** La marca aparece en el texto. */
  mentioned: boolean;
  /** Competidores que aparecen, en orden de primera mención. */
  competitors: string[];
  /** La respuesta enlaza el sitio de la marca. */
  cited: boolean;
  text: string;
  citations: Source[];
};

/** Califica cada respuesta válida con el mismo criterio del informe. Pura: sin I/O. */
export function scoreAnswers(study: Study, records: RunRecord[]): ScoredAnswer[] {
  // La última respuesta válida por llave, igual que el informe.
  const latest = new Map<string, RunRecord>();
  for (const r of records) if (r.ok && r.answer) latest.set(r.key, r);
  const prompts = new Map(study.prompts.map((p) => [p.id, p]));
  const order = new Map(study.prompts.map((p, i) => [p.id, i]));

  return [...latest.values()]
    .map((r) => {
      const a = r.answer!;
      const p = prompts.get(r.promptId);
      return {
        engine: r.engine,
        promptId: r.promptId,
        prompt: r.prompt,
        type: r.promptType,
        topic: p?.topic,
        run: r.run,
        mentioned: firstMention(a.text, study.brand) >= 0,
        competitors: study.competitors
          .map((c) => ({ name: c.name, at: firstMention(a.text, c) }))
          .filter((c) => c.at >= 0)
          .sort((x, y) => x.at - y.at)
          .map((c) => c.name),
        cited: citesEntity(a.citations, study.brand),
        text: a.text,
        citations: a.citations,
      };
    })
    .sort((x, y) => (order.get(x.promptId) ?? 0) - (order.get(y.promptId) ?? 0) || x.engine.localeCompare(y.engine) || x.run - y.run);
}
