import { cookies } from "next/headers";
import { after } from "next/server";
import { NotConfiguredError } from "@/lib/panel/db";
import { fail, ok, readJson } from "@/lib/panel/http";
import { cleanKeys } from "@/lib/panel/scan";
import { DraftError, deleteDraft, writeDraft } from "@/lib/panel/drafts";
import { chooseGoogle, disconnectGoogle, GOOGLE_COOKIE, googleAuthUrl, googleData, googleOptions } from "@/lib/panel/google";
import { chatAboutBrand, cleanMessages } from "@/lib/panel/chat";
import { readFacts, removeFact, saveFact } from "@/lib/panel/knowledge";
import { dropLink, LinkError } from "@/lib/panel/links";
import { connectWordpress, sendToWordpress } from "@/lib/panel/wordpress";
import { studyKeys } from "@/lib/panel/store";
import { hintsOf } from "@/lib/panel/keys";
import { keyHint, logEvent, type EventKind, type UsageEvent } from "@/lib/panel/usage";
import { getSpaceRow, measureAgain, ownStudy, SpaceError, setSpaceTracking, spaceAnswers } from "@/lib/panel/space";

// Escribir un artículo con búsqueda web tarda uno o dos minutos.
export const maxDuration = 300;

type Body = { messages?: unknown; topic?: unknown; text?: unknown; url?: unknown; user?: unknown; password?: unknown; site?: unknown; property?: unknown; id?: unknown; promptId?: unknown; engine?: unknown; key?: unknown; token?: unknown; action?: unknown; runId?: unknown; studyId?: unknown; on?: unknown; keys?: unknown };

const str = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 100) : "");

/** Base de conocimiento y conexiones de una marca; ya se comprobó que es de ese espacio. */
async function brandAction(action: string, studyId: string, token: string, body: Body, origin: string): Promise<unknown> {
  const long = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  switch (action) {
    case "facts-read":
      return readFacts(studyId, { engine: str(body.engine), key: long(body.key, 400) });
    case "fact-save":
      return saveFact(studyId, { id: str(body.id) || undefined, topic: str(body.topic), text: long(body.text, 400) });
    case "fact-remove":
      await removeFact(studyId, str(body.id));
      return { ok: true };
    case "wp-connect":
      return connectWordpress(studyId, { url: long(body.url, 300), user: str(body.user), password: long(body.password, 200) });
    case "wp-send":
      return sendToWordpress(studyId, str(body.id));
    case "wp-disconnect":
      await dropLink(studyId, "wordpress");
      return { ok: true };
    case "google-start": {
      const { url, nonce } = googleAuthUrl(token, studyId, origin);
      (await cookies()).set(GOOGLE_COOKIE, nonce, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/api/geo/google", maxAge: 900 });
      return { url };
    }
    case "google-options":
      return googleOptions(studyId);
    case "google-choose":
      return chooseGoogle(studyId, { site: long(body.site, 300), property: str(body.property) });
    case "google-data":
      return googleData(studyId);
    case "chat":
      return chatAboutBrand(studyId, {
        runId: str(body.runId),
        engine: str(body.engine),
        key: long(body.key, 400),
        owner: (await getSpaceRow(token))?.name.split(/\s+/)[0] ?? "",
        messages: cleanMessages(body.messages),
      });
    default:
      await disconnectGoogle(studyId);
      return { ok: true };
  }
}

/** Qué acción del cliente se anota en el panel de uso, y como qué. */
const TRACKED: Record<string, EventKind> = {
  measure: "medicion",
  tracking: "mensual",
  chat: "chat",
  draft: "articulo",
  "facts-read": "hechos",
  "fact-save": "hechos",
  "wp-connect": "wordpress",
  "wp-send": "wordpress",
  "google-choose": "google",
};

/** Anota la acción después de contestar, para no hacer esperar al cliente. */
function track(token: string, body: Body | null, error: string | null) {
  const action = typeof body?.action === "string" ? body.action : "";
  const kind = TRACKED[action];
  if (!kind || !body) return;
  after(async () => {
    const space = await getSpaceRow(token).catch(() => null);
    if (!space) return;
    const studyId = str(body.studyId);
    const saved = studyId ? hintsOf(await studyKeys(studyId).catch(() => ({}))) : {};
    const engine = str(body.engine);
    const typed = typeof body.key === "string" ? body.key.trim() : "";
    const ev: UsageEvent = { space_id: space.id, study_id: studyId || null, kind: error ? "error" : kind, ok: !error };
    if (engine) Object.assign(ev, { engine }, keyHint(typed, saved, engine));
    const detail: string[] = [];
    if (error) detail.push(`${action}: ${error}`);
    else if (action === "chat" && Array.isArray(body.messages)) {
      const last = body.messages[body.messages.length - 1] as { text?: unknown } | undefined;
      if (typeof last?.text === "string") detail.push(`Preguntó: ${last.text}`);
    } else if (action === "tracking") {
      const sent = Object.keys((body.keys as object) ?? {});
      detail.push(body.on === true ? `Prendió la medición mensual${sent.length ? ` y guardó llave de ${sent.join(", ")}` : ""}` : "Apagó la medición mensual y borró sus llaves");
    } else if (action === "measure") detail.push(`Volvió a medir con ${Object.keys(saved).join(", ") || "sus llaves"}`);
    else if (action === "fact-save") detail.push("Editó un dato de la marca");
    else if (action === "facts-read") detail.push("Leyó su sitio para sacar los datos");
    else if (action === "wp-connect") detail.push("Conectó WordPress");
    else if (action === "wp-send") detail.push("Mandó un artículo a WordPress");
    else if (action === "google-choose") detail.push("Conectó Google");
    else if (action === "draft") detail.push("Escribió un artículo");
    ev.detail = detail.join(" ") || null;
    await logEvent(ev);
  });
}

/** Acciones del espacio de un cliente del N3 GeoTool. El token de su liga privada va en el cuerpo. */
export async function POST(request: Request) {
  const body = await readJson<Body>(request);
  const token = str(body?.token);
  const res = await handle(request, body, token);
  track(token, body, res.ok ? null : await res.clone().json().then((j: { error?: string; detail?: string }) => [j.error, j.detail].filter(Boolean).join(" · ")).catch(() => String(res.status)));
  return res;
}

async function handle(request: Request, body: Body | null, token: string): Promise<Response> {
  try {
    switch (body?.action) {
      case "answers": {
        const answers = await spaceAnswers(token, str(body?.runId));
        return answers ? ok(answers) : fail(404, "not_found");
      }
      case "tracking":
        return ok(await setSpaceTracking(token, str(body?.studyId), body?.on === true, cleanKeys(body?.keys)));
      case "measure":
        await measureAgain(token, str(body.studyId), new URL(request.url).origin);
        return ok({ ok: true });
      case "draft":
      case "draft-delete": {
        const studyId = str(body.studyId);
        if (!(await ownStudy(token, studyId))) return fail(404, "not_found");
        if (body.action === "draft-delete") {
          await deleteDraft(studyId, str(body.id));
          return ok({ ok: true });
        }
        const key = typeof body.key === "string" ? body.key.trim().slice(0, 400) : "";
        return ok(await writeDraft(studyId, { runId: str(body.runId), promptId: str(body.promptId), engine: str(body.engine), key }));
      }
      case "facts-read":
      case "fact-save":
      case "fact-remove":
      case "wp-connect":
      case "wp-send":
      case "wp-disconnect":
      case "google-start":
      case "google-options":
      case "google-choose":
      case "google-data":
      case "chat":
      case "google-disconnect": {
        const studyId = str(body.studyId);
        if (!(await ownStudy(token, studyId))) return fail(404, "not_found");
        return ok(await brandAction(body.action, studyId, token, body, new URL(request.url).origin));
      }
      default:
        return fail(400, "invalid_action");
    }
  } catch (err) {
    if (err instanceof SpaceError) return fail(err.code === "not_found" ? 404 : err.code === "rate_limited" ? 429 : 422, err.code);
    if (err instanceof LinkError) return fail(err.code === "not_found" ? 404 : 422, err.code, { detail: err.detail });
    if (err instanceof DraftError) return fail(err.code === "not_found" ? 404 : 422, err.code, { detail: err.detail });
    if (err instanceof NotConfiguredError) return fail(503, "unavailable");
    console.error("geo space action failed", err);
    return fail(500, "unavailable");
  }
}
