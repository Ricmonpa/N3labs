import { elementTexts, removeNonContent, stripToText } from "./html";
import { fetchWithin, linksFrom, LISTING, NOT_A_PAGE, sameSite, sitemapUrls } from "./structured";

export type SitePage = { url: string; title: string; text: string };

const BUDGET_MS = 45_000;
/** Aquí no hay datos del negocio: cuentas, carritos y avisos legales. */
const SKIP = /\/(login|signin|cuenta|account|carrito|cart|checkout|buscar|search|aviso|privacidad|privacy|terminos|terms|legal|cookies?|wp-admin|wp-json)\b/i;
/** Donde una empresa suele explicar qué vende. */
const FACTS = /product|servici|soluci|precio|tarifa|plan|pricing|nosotros|about|quienes|empresa|pregunta|faq|ayuda|contact|sucursal|envio|garant|credit|tarjeta|prestamo|seguro/i;
const NEWS = /\/(blogs?|news|noticias|articulos|posts?)\//i;

/** Las páginas del sitio que más dicen del negocio, con su texto: portada, las que enlaza y las del sitemap. */
export async function sitePages(rawUrl: string, max = 12, chars = 6000): Promise<SitePage[]> {
  const deadline = Date.now() + BUDGET_MS;
  const home = await fetchWithin(rawUrl, deadline);
  if (!home || home.status >= 400) return [];
  const base = new URL(home.finalUrl);
  const links = linksFrom(home.body, base);
  const fromMap = (await sitemapUrls([`${base.origin}/sitemap.xml`], deadline)) ?? [];

  const seen = new Set([base.pathname.replace(/\/$/, "")]);
  const candidates = [...links, ...fromMap].flatMap((raw, i) => {
    let u: URL;
    try {
      u = new URL(raw);
    } catch {
      return [];
    }
    const path = u.pathname.replace(/\/$/, "");
    if (!/^https?:$/.test(u.protocol) || !sameSite(u.hostname, base.hostname) || seen.has(path) || NOT_A_PAGE.test(path) || LISTING.test(path) || SKIP.test(path)) return [];
    seen.add(path);
    const score = (FACTS.test(path) ? 4 : 0) + (i < links.length ? 2 : 0) - (NEWS.test(`${path}/`) ? 5 : 0) - path.split("/").length * 0.5;
    return [{ url: `${u.origin}${u.pathname}`, score }];
  });
  const urls = candidates
    .sort((a, b) => b.score - a.score)
    .slice(0, max - 1)
    .map((c) => c.url);
  const rest = await Promise.all(urls.map(async (url) => ({ url, res: await fetchWithin(url, deadline) })));

  const read = (url: string, body: string): SitePage => ({ url, title: elementTexts(body, "title")[0] ?? "", text: stripToText(removeNonContent(body)).slice(0, chars) });
  return [read(base.toString(), home.body), ...rest.flatMap((r) => (r.res && r.res.status < 400 ? [read(r.url, r.res.body)] : []))].filter((p) => p.text.length > 120);
}
