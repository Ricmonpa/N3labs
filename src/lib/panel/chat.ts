import "server-only";
import { ENGINES } from "@/lib/geo-visibility/engines/index.ts";
import { describeError } from "@/lib/geo-visibility/execute.ts";
import type { Report } from "@/lib/geo-visibility/report.ts";
import { DraftError, engineAndKey } from "./drafts";
import { UUID } from "./http";
import { listFacts } from "./knowledge";
import { getRun, getStudy } from "./store";

/**
 * N3 AI: el cliente le pregunta a una IA sobre su marca y contesta con los datos de su medición.
 * Corre con la llave del cliente; N3 no pone tokens.
 */

export type ChatMessage = { role: "user" | "assistant"; text: string };

const MAX_TURNS = 12;
const CONTEXT_CHARS = 60_000;

/** Lo que la IA necesita saber de la medición, sin el detalle que no cabe. */
function reportContext(r: Report) {
  return {
    marca: r.brand,
    competidores: r.competitors.map((c) => c.name),
    mercado: r.market,
    ias: r.engines.map((e) => e.id),
    muestra: { preguntas: r.prompts, repeticiones: r.runsPerPrompt, respuestas: r.responses },
    general: r.overall,
    porIA: r.byEngine,
    participacionDeVoz: r.shareOfVoice,
    lugar: r.standing,
    porTipoDePregunta: r.byType,
    porTema: r.byTopic,
    porPregunta: r.byPrompt,
    sitiosQueMasCitan: r.topCitedDomains,
    citadosCuandoNoApareces: r.citedWhenBrandIsNot,
    sitioPorMarca: r.bySource,
    paginasPropiasCitadas: r.ownPages,
    queBuscaLaIA: r.fanout,
  };
}

export async function chatAboutBrand(
  studyId: string,
  input: { runId: string; engine: string; key?: string; owner: string; messages: ChatMessage[] },
): Promise<{ text: string }> {
  if (!UUID.test(input.runId)) throw new DraftError("not_found");
  const [run, study] = await Promise.all([getRun(input.runId), getStudy(studyId)]);
  if (!run?.report || run.study_id !== studyId || !study) throw new DraftError("not_found");
  const turns = input.messages.slice(-MAX_TURNS);
  const question = turns.at(-1);
  if (question?.role !== "user" || !question.text.trim()) throw new DraftError("draft_failed", "Escribe tu pregunta.");
  const { engine, key } = await engineAndKey(studyId, input);

  const report = run.report as Report;
  const facts = (await listFacts(studyId)).filter((f) => !f.stale).slice(0, 80);
  const data = JSON.stringify(reportContext(report)).slice(0, CONTEXT_CHARS);
  const date = new Date(run.created_at).toLocaleDateString("es-MX", { dateStyle: "long" });
  const history = turns
    .slice(0, -1)
    .map((m) => `${m.role === "user" ? "Cliente" : "N3 AI"}: ${m.text}`)
    .join("\n\n");

  const prompt = `Eres N3 AI, el analista de visibilidad en IA de N3 Thinktech. ${input.owner || "El cliente"} te pregunta sobre ${report.brand.name}.

Reglas:
- Contesta solo con los datos de la medición de abajo (del ${date}) y los datos de la marca. No busques en internet ni uses lo que sepas por tu cuenta.
- Si algo no está en los datos, dilo en una frase y sugiere qué medir.
- Los porcentajes vienen de 0 a 1 en los datos: escríbelos como porcentaje. Cuando des un número, di de cuántas respuestas sale.
- Escribe en español de México, claro y directo, sin relleno. Usa viñetas o una tabla corta cuando ayuden.
- Si la pregunta lo pide, termina con lo que conviene hacer.

<medicion>
${data}
</medicion>
${facts.length ? `\n<datos_de_la_marca>\n${facts.map((f) => `- ${f.topic}: ${f.text}`).join("\n")}\n</datos_de_la_marca>\n` : ""}
${history ? `<conversacion>\n${history}\n</conversacion>\n` : ""}
Pregunta del cliente: ${question.text}`;

  try {
    const answer = await ENGINES[engine].ask(prompt, study.data.market, key);
    const text = answer.text.trim();
    if (!text) throw new Error("La IA no devolvió texto");
    return { text };
  } catch (err) {
    throw new DraftError("draft_failed", describeError(err).slice(0, 200));
  }
}

export function cleanMessages(raw: unknown): ChatMessage[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(-MAX_TURNS).flatMap((m: { role?: unknown; text?: unknown } | null) =>
    (m?.role === "user" || m?.role === "assistant") && typeof m.text === "string" ? [{ role: m.role, text: m.text.slice(0, 4000) }] : [],
  );
}
