import { NotConfiguredError } from "@/lib/panel/db";
import { fail, ok, readJson } from "@/lib/panel/http";
import { cleanKeys } from "@/lib/panel/scan";
import { SpaceError, setSpaceTracking, spaceAnswers } from "@/lib/panel/space";

type Body = { token?: unknown; action?: unknown; runId?: unknown; studyId?: unknown; on?: unknown; keys?: unknown };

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
      default:
        return fail(400, "invalid_action");
    }
  } catch (err) {
    if (err instanceof SpaceError) return fail(err.code === "not_found" ? 404 : 422, err.code);
    if (err instanceof NotConfiguredError) return fail(503, "unavailable");
    console.error("geo space action failed", err);
    return fail(500, "unavailable");
  }
}
