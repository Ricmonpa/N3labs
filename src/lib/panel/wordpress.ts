import "server-only";
import { assertPublicUrl } from "@/lib/geo/safeFetch";
import { articleHtml } from "@/lib/geo-visibility/html.ts";
import { db } from "./db";
import { UUID } from "./http";
import { getLink, LinkError, saveLink } from "./links";

/**
 * WordPress del cliente, con una "contraseña de aplicación" (WordPress 5.6+), que se revoca desde su
 * propio panel. Solo creamos borradores: publicar lo decide el cliente en su WordPress.
 */
type Secret = { base: string; user: string; password: string };
export type WordpressInfo = { site: string; user: string };

async function call<T>(s: Secret, path: string, body?: object): Promise<T> {
  const url = new URL(`${s.base}/wp-json/wp/v2/${path}`);
  if (url.protocol !== "https:") throw new LinkError("wp_https");
  let res: Response;
  try {
    await assertPublicUrl(url);
    res = await fetch(url, {
      method: body ? "POST" : "GET",
      // Sin seguir redirecciones: la contraseña solo va al sitio que escribió el cliente.
      redirect: "manual",
      headers: {
        Authorization: `Basic ${Buffer.from(`${s.user}:${s.password}`).toString("base64")}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(25_000),
      cache: "no-store",
    });
  } catch {
    throw new LinkError("wp_unreachable");
  }
  if (res.status >= 300 && res.status < 400) {
    let to = "";
    try {
      to = new URL(res.headers.get("location") ?? "", url).origin;
    } catch {
      /* sin destino */
    }
    throw new LinkError("wp_redirect", to);
  }
  if (res.status === 401 || res.status === 403) throw new LinkError("wp_denied");
  const data = (await res.json().catch(() => null)) as T | null;
  if (!res.ok || !data || typeof data !== "object") throw new LinkError("wp_no_api");
  return data;
}

export async function connectWordpress(studyId: string, input: { url: string; user: string; password: string }): Promise<WordpressInfo> {
  let base: string;
  try {
    const u = new URL(/^https?:\/\//i.test(input.url) ? input.url : `https://${input.url}`);
    base = `${u.origin}${u.pathname.replace(/\/(wp-admin|wp-login\.php).*$/, "").replace(/\/$/, "")}`;
  } catch {
    throw new LinkError("wp_unreachable");
  }
  // WordPress muestra la contraseña con espacios; funciona igual sin ellos.
  const secret: Secret = { base, user: input.user.trim(), password: input.password.replace(/\s+/g, "") };
  if (!secret.user || !secret.password) throw new LinkError("wp_denied");
  const me = await call<{ capabilities?: Record<string, boolean> }>(secret, "users/me?context=edit");
  if (!me.capabilities?.edit_posts) throw new LinkError("wp_role");
  const info: WordpressInfo = { site: base.replace(/^https?:\/\//, ""), user: secret.user };
  await saveLink(studyId, "wordpress", secret, info);
  return info;
}

/** Manda el borrador como borrador de WordPress y devuelve la liga para editarlo ahí. */
export async function sendToWordpress(studyId: string, draftId: string): Promise<{ wp_url: string }> {
  const link = await getLink<Secret, WordpressInfo>(studyId, "wordpress");
  if (!link) throw new LinkError("wp_missing");
  if (!UUID.test(draftId)) throw new LinkError("not_found");
  const sql = await db();
  const [draft] = (await sql`SELECT prompt, text, wp_url FROM geo_drafts WHERE id = ${draftId} AND study_id = ${studyId}`) as { prompt: string; text: string; wp_url: string | null }[];
  if (!draft) throw new LinkError("not_found");
  // Ya está allá: otra copia, o pisar lo que el cliente editó, estorbaría.
  if (draft.wp_url) return { wp_url: draft.wp_url };
  const { title, html } = articleHtml(draft.text);
  const post = await call<{ id?: number }>(link.secret, "posts", { title: title || draft.prompt, content: html, status: "draft" });
  if (!post.id) throw new LinkError("wp_no_api");
  const wp_url = `${link.secret.base}/wp-admin/post.php?post=${post.id}&action=edit`;
  await sql`UPDATE geo_drafts SET wp_url = ${wp_url} WHERE id = ${draftId}`;
  return { wp_url };
}
