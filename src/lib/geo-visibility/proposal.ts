import type { AuditReport } from "@/lib/geo/audit";
import type { ScoredAnswer } from "./answers.ts";
import { ENGINE_LABEL, TYPE_LABEL, type Rate, type Report } from "./report.ts";

/**
 * Lo que una propuesta comercial toma de una medición. Todo sale de lo medido: aquí no se
 * estima nada ni se prometen resultados. El precio y el alcance los escribe el equipo.
 */
export type ProposalTopic = { label: string; mine: Rate; leader: string; best: Rate; clear: boolean; questions: string[] };
export type ProposalEvidence = { id: string; engine: string; prompt: string; excerpt: string; competitors: string[] };
/** `goto`: la sección del tablero donde se trabaja esa acción. */
export type ProposalAction = { title: string; text: string; goto: "articles" | "sources" | "site" | "trend" };

export type Proposal = {
  brand: string;
  domain: string;
  engines: string;
  prompts: number;
  runsPerPrompt: number;
  answers: number;
  mine: Rate;
  citation: Rate;
  /** La marca y sus competidores, de más a menos mencionada. */
  ranking: { name: string; rate: Rate; isBrand: boolean }[];
  rank: number;
  tiedWith: string[];
  topicsAre: "topic" | "type";
  topics: ProposalTopic[];
  evidence: ProposalEvidence[];
  actions: ProposalAction[];
};

const plain = (s: string) =>
  s
    .replace(/\r/g, "")
    .replace(/!?\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\s*\|?[\s:|-]{3,}\|?\s*$/gm, "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*|__|`/g, "")
    .replace(/^\s*[-*•]\s+/gm, "• ")
    .replace(/\n{2,}/g, "\n")
    .trim();

/** Un pedazo textual de la respuesta, desde el párrafo donde aparece el primer competidor. */
function excerptOf(text: string, competitor: string, max = 620): string {
  const clean = plain(text);
  const at = clean.toLowerCase().indexOf(competitor.toLowerCase());
  // Si el competidor aparece pronto, se cita desde el inicio.
  const start = at > max * 0.6 ? clean.lastIndexOf("\n", at) + 1 : 0;
  const rest = clean.slice(start);
  const cut = rest.length > max ? `${rest.slice(0, max).replace(/\s+\S*$/, "")} […]` : rest;
  return start > 0 ? `[…] ${cut}` : cut;
}

/** "a, b y c"; "e" antes de sonido i ("automatización e IA"). */
export const list = (items: string[]) => {
  const last = items[items.length - 1] ?? "";
  return items.length < 2 ? last : `${items.slice(0, -1).join(", ")} ${/^[“"¿¡(]*h?[ií](?![aeou])/i.test(last) || /^IA\b/.test(last) ? "e" : "y"} ${last}`;
};
const isGov = (host: string) => /(^|\.)(gob|gov)(\.[a-z]{2})?$/.test(host);

export function buildProposal(report: Report, answers: ScoredAnswer[], audit: AuditReport | null): Proposal {
  const brand = report.brand.name;
  const ranking = report.shareOfVoice
    .map((x, i) => ({ name: x.name, rate: x.overall, isBrand: i === 0 }))
    .sort((a, b) => b.rate.rate - a.rate.rate || Number(b.isBrand) - Number(a.isBrand));

  const by = report.byTopic?.by ?? "type";
  const topics: ProposalTopic[] = (report.byTopic?.rows ?? [])
    .flatMap((row) => {
      const mine = row.cells[0];
      const best = row.cells.map((c, i) => ({ c, i })).slice(1).sort((a, b) => b.c.rate - a.c.rate)[0];
      if (!best || best.c.rate <= mine.rate) return [];
      const questions = report.byPrompt
        .filter((p) => p.type !== "brand" && (by === "topic" ? p.topic : TYPE_LABEL[p.type]) === row.label)
        .filter((p) => Object.values(p.perEngine).every((e) => e.mention.hits === 0))
        .map((p) => p.text);
      return [{ label: row.label, mine, leader: report.shareOfVoice[best.i].name, best: best.c, clear: mine.high < best.c.low, questions }];
    })
    // Primero las brechas que no caben en el margen de error; dentro de ellas, la más grande.
    .sort((a, b) => Number(b.clear) - Number(a.clear) || b.best.rate - b.mine.rate - (a.best.rate - a.mine.rate));

  const topicRank = new Map(topics.map((t, i) => [t.label, i]));
  const seen = new Set<string>();
  const evidence = answers
    .filter((a) => a.type !== "brand" && !a.mentioned && a.competitors.length > 0)
    .map((a) => {
      const excerpt = excerptOf(a.text, a.competitors[0]);
      const low = excerpt.toLowerCase();
      return {
        id: `${a.engine}-${a.promptId}-${a.run}`,
        key: `${a.engine}|${a.promptId}`,
        rank: topicRank.get((by === "topic" ? a.topic : TYPE_LABEL[a.type]) ?? "") ?? 99,
        shown: a.competitors.filter((c) => low.includes(c.toLowerCase())).length,
        engine: ENGINE_LABEL[a.engine],
        prompt: a.prompt,
        excerpt,
        competitors: a.competitors,
      };
    })
    // Convence más el extracto donde se lee a más competidores; a igualdad, el tema con más brecha.
    .sort((a, b) => b.shown - a.shown || a.rank - b.rank)
    .filter((a) => (seen.has(a.key) ? false : (seen.add(a.key), true)))
    .slice(0, 20)
    .map(({ id, engine, prompt, excerpt, competitors }) => ({ id, engine, prompt, excerpt, competitors }));

  const citation = report.overall.unbranded.citation;
  const actions: ProposalAction[] = [];
  const focus = topics.slice(0, 3);
  if (focus.length) {
    const qs = focus.flatMap((t) => t.questions.slice(0, 1)).map((q) => `“${q}”`);
    actions.push({
      goto: "articles",
      title: by === "topic" ? `Contenido para ${list(focus.map((t) => t.label))}` : "Contenido para las preguntas donde no apareces",
      text: qs.length
        ? `Páginas en tu sitio que respondan de forma directa las preguntas donde hoy no apareces, como ${list(qs)}.`
        : "Páginas en tu sitio que respondan de forma directa las preguntas de estos temas, que es donde más te superan.",
    });
  }
  const sites = report.citedWhenBrandIsNot.filter((d) => !d.competitor && !isGov(d.domain)).slice(0, 5);
  if (sites.length) {
    actions.push({
      goto: "sources",
      title: "Presencia en los sitios que la IA consulta",
      text: `Buscar que hablen de ${brand} los sitios que la IA enlazó en lugar del tuyo: ${list(sites.map((d) => `${d.domain} (${d.runs} ${d.runs === 1 ? "respuesta" : "respuestas"})`))}.`,
    });
  }
  const fails = (audit?.categories ?? []).flatMap((c) => c.checks).filter((c) => c.status === "fail").sort((a, b) => b.max - a.max).slice(0, 3);
  if (fails.length || citation.rate < 0.5) {
    actions.push({
      goto: "site",
      title: "Tu sitio, listo para que la IA lo lea y lo cite",
      text: `La IA enlazó tu sitio en ${citation.hits} de ${citation.n} respuestas.${fails.length ? ` La revisión técnica encontró por corregir: ${list(fails.map((f) => f.label))}.` : ""}`,
    });
  }
  actions.push({ goto: "trend", title: "Volver a medir cada mes", text: "Las mismas preguntas en las mismas IAs, para ver con datos si el trabajo está moviendo tu visibilidad." });

  return {
    brand,
    domain: report.brand.domains[0] ?? "",
    engines: list(report.engines.map((e) => ENGINE_LABEL[e.id])),
    prompts: report.prompts,
    runsPerPrompt: report.runsPerPrompt,
    answers: report.overall.unbranded.mention.n,
    mine: report.overall.unbranded.mention,
    citation,
    ranking,
    rank: report.standing?.rank ?? ranking.findIndex((r) => r.isBrand) + 1,
    tiedWith: report.standing?.tiedWith ?? [],
    topicsAre: by,
    topics,
    evidence,
    actions,
  };
}
