import { DraftError, deleteDraft, writeDraft } from "@/lib/panel/drafts";
import { fail, ok, panelRoute, readJson } from "@/lib/panel/http";

// Escribir un artículo con búsqueda web tarda uno o dos minutos.
export const maxDuration = 300;

type Body = { action?: unknown; id?: unknown; runId?: unknown; promptId?: unknown; engine?: unknown; key?: unknown };
const str = (v: unknown, max = 100) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export const POST = panelRoute(async ({ request, id }) => {
  const body = await readJson<Body>(request);
  try {
    if (body?.action === "draft-delete") return ok((await deleteDraft(id, str(body.id)), { ok: true }));
    return ok(await writeDraft(id, { runId: str(body?.runId), promptId: str(body?.promptId), engine: str(body?.engine), key: str(body?.key, 400) }));
  } catch (err) {
    if (err instanceof DraftError) return fail(err.code === "not_found" ? 404 : 422, err.code, { detail: err.detail });
    throw err;
  }
});
