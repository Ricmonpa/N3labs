import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { cleanMessages } from "@/lib/panel/chat";
import { NotConfiguredError } from "@/lib/panel/db";
import { DraftError } from "@/lib/panel/drafts";
import { fail, ok, readJson } from "@/lib/panel/http";
import { askShared, SHARED_COOKIE, SharedChatError } from "@/lib/panel/shared-chat";

export const maxDuration = 120;

/** Experimento: preguntas gratis a N3 AI desde el informe compartido. */
export async function POST(request: Request) {
  const body = await readJson<{ token?: unknown; messages?: unknown }>(request);
  const token = typeof body?.token === "string" ? body.token.trim().slice(0, 100) : "";
  const messages = cleanMessages(body?.messages);
  if (!token || messages.at(-1)?.role !== "user" || !messages.at(-1)?.text.trim()) return fail(400, "invalid");

  const jar = await cookies();
  let visitor = jar.get(SHARED_COOKIE)?.value ?? "";
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(visitor)) {
    visitor = randomBytes(16).toString("base64url");
    jar.set(SHARED_COOKIE, visitor, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
  }

  try {
    return ok(await askShared(token, visitor, messages));
  } catch (err) {
    if (err instanceof SharedChatError) return fail(err.code === "limit" ? 429 : 404, err.code);
    if (err instanceof DraftError) return fail(422, err.code, { detail: err.detail });
    if (err instanceof NotConfiguredError) return fail(503, "unavailable");
    console.error("informe chat failed", err);
    return fail(500, "unavailable");
  }
}
