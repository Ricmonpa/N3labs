import { NotConfiguredError } from "@/lib/panel/db";
import { fail, ok, readJson, UUID } from "@/lib/panel/http";
import { getScanAnswers } from "@/lib/panel/scan";

/** Respuestas completas de un scan terminado. POST para que el token no viaje en la URL. */
export async function POST(request: Request, ctx: RouteContext<"/api/geo/scan/[id]/answers">) {
  const { id } = await ctx.params;
  const body = await readJson<{ token?: unknown }>(request);
  const token = typeof body?.token === "string" ? body.token : "";
  if (!UUID.test(id) || !/^[A-Za-z0-9_-]{20,}$/.test(token)) return fail(404, "not_found");

  try {
    const answers = await getScanAnswers(id, token);
    return answers ? ok(answers) : fail(404, "not_found");
  } catch (err) {
    if (err instanceof NotConfiguredError) return fail(503, "unavailable");
    console.error("geo scan answers failed", err);
    return fail(500, "unavailable");
  }
}
