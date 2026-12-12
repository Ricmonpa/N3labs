import { NotConfiguredError } from "@/lib/panel/db";
import { fail, ok, readJson } from "@/lib/panel/http";
import { cleanKeys } from "@/lib/panel/scan";
import { DraftError, deleteDraft, writeDraft } from "@/lib/panel/drafts";
import { measureAgain, ownStudy, SpaceError, setSpaceTracking, spaceAnswers } from "@/lib/panel/space";

// Escribir un artículo con búsqueda web tarda uno o dos minutos.
export const maxDuration = 300;

type Body = { id?: unknown; promptId?: unknown; engine?: unknown; key?: unknown; token?: unknown; action?: unknown; runId?: unknown; studyId?: unknown; on?: unknown; keys?: unknown };

const str = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 100) : "");

/** Acciones del espacio de un cliente del N3 GeoTool. El token de su liga privada va en el cuerpo. */
export async function POST(request: Request) {
  const body = await readJson<Body>(request);
  const token = str(body?.token);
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
      default:
        return fail(400, "invalid_action");
    }
  } catch (err) {
    if (err instanceof SpaceError) return fail(err.code === "not_found" ? 404 : err.code === "rate_limited" ? 429 : 422, err.code);
    if (err instanceof DraftError) return fail(err.code === "not_found" ? 404 : 422, err.code, { detail: err.detail });
    if (err instanceof NotConfiguredError) return fail(503, "unavailable");
    console.error("geo space action failed", err);
    return fail(500, "unavailable");
  }
}
