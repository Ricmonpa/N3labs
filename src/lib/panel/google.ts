import "server-only";
import { randomBytes } from "node:crypto";
import { hostMatches } from "@/lib/geo-visibility/match.ts";
import { openJson, sealJson } from "./keys";
import { dropLink, getLink, LinkError, saveLink, setLinkInfo } from "./links";
import { getStudy } from "./store";

/**
 * Search Console y Analytics del cliente, en solo lectura y con su propia cuenta de Google (OAuth).
 * Cada quien ve únicamente lo que su cuenta ya puede ver. Estas APIs no cobran.
 */
const SCOPES = ["https://www.googleapis.com/auth/webmasters.readonly", "https://www.googleapis.com/auth/analytics.readonly"];
export const GOOGLE_COOKIE = "n3-google";

type Secret = { refresh: string };
export type GoogleInfo = { site: string | null; property: string | null; propertyName: string | null };
export type GoogleOptions = { sites: string[]; properties: { id: string; name: string }[] };

const client = () => {
  const [id, secret] = [process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET];
  return id && secret ? { id, secret } : null;
};
export const googleReady = () => !!client();
const redirectUri = (origin: string) => `${origin}/api/geo/google`;

type State = { token: string; studyId: string; nonce: string; exp: number };

/** Liga de permiso de Google. El `nonce` va también en una cookie: solo quien la pidió puede terminar la conexión. */
export function googleAuthUrl(token: string, studyId: string, origin: string): { url: string; nonce: string } {
  const c = client();
  if (!c) throw new LinkError("google_off");
  const nonce = randomBytes(18).toString("base64url");
  const state = sealJson({ token, studyId, nonce, exp: Date.now() + 15 * 60_000 } satisfies State);
  const q = new URLSearchParams({
    client_id: c.id,
    redirect_uri: redirectUri(origin),
    response_type: "code",
    scope: SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    state,
  });
  return { url: `https://accounts.google.com/o/oauth2/v2/auth?${q}`, nonce };
}

export function readState(raw: string | null, nonce: string | undefined): State | null {
  const s = openJson<State>(raw);
  return s && nonce && s.nonce === nonce && s.exp > Date.now() ? s : null;
}

type Tokens = { access_token: string; refresh_token?: string };

async function tokens(body: Record<string, string>): Promise<Tokens> {
  const c = client();
  if (!c) throw new LinkError("google_off");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({ client_id: c.id, client_secret: c.secret, ...body }),
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  const data = (await res.json().catch(() => null)) as (Partial<Tokens> & { error?: string }) | null;
  if (!res.ok || !data?.access_token) throw new LinkError(data?.error === "invalid_grant" ? "google_expired" : "google_failed", data?.error);
  return { access_token: data.access_token, refresh_token: data.refresh_token };
}

async function api<T>(access: string, url: string, body?: object): Promise<T> {
  const res = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${access}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(25_000),
    cache: "no-store",
  });
  const data = (await res.json().catch(() => null)) as (T & { error?: { message?: string } }) | null;
  if (!res.ok || !data) throw new LinkError("google_failed", data?.error?.message?.slice(0, 200) ?? `HTTP ${res.status}`);
  return data;
}

const siteHost = (site: string) => {
  if (site.startsWith("sc-domain:")) return site.slice(10);
  try {
    return new URL(site).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

type Sites = { siteEntry?: { siteUrl: string; permissionLevel: string }[] };
type Accounts = { accountSummaries?: { displayName?: string; propertySummaries?: { property: string; displayName?: string }[] }[] };

async function options(access: string): Promise<GoogleOptions> {
  // Si el cliente solo dio uno de los dos permisos, o solo usa uno, el otro queda vacío.
  const quiet = (err: unknown) => {
    console.warn("google options", err instanceof LinkError ? err.detail : err);
    return null;
  };
  const [sites, accounts] = await Promise.all([
    api<Sites>(access, "https://www.googleapis.com/webmasters/v3/sites").catch(quiet),
    api<Accounts>(access, "https://analyticsadmin.googleapis.com/v1beta/accountSummaries?pageSize=200").catch(quiet),
  ]);
  return {
    sites: (sites?.siteEntry ?? []).filter((s) => s.permissionLevel !== "siteUnverifiedUser").map((s) => s.siteUrl),
    properties: (accounts?.accountSummaries ?? []).flatMap((a) =>
      (a.propertySummaries ?? []).map((p) => ({ id: p.property, name: [a.displayName, p.displayName].filter(Boolean).join(" · ") })),
    ),
  };
}

/** Termina la conexión y elige sola la propiedad de Search Console que coincide con la marca. */
export async function connectGoogle(studyId: string, code: string, origin: string) {
  const study = await getStudy(studyId);
  if (!study) throw new LinkError("not_found");
  const t = await tokens({ grant_type: "authorization_code", code, redirect_uri: redirectUri(origin) });
  if (!t.refresh_token) throw new LinkError("google_failed", "Google no dio permiso permanente.");
  const o = await options(t.access_token);
  const { domains } = study.data.brand;
  const mine = o.sites.filter((s) => hostMatches(siteHost(s), domains) || domains.some((d) => hostMatches(d, [siteHost(s)])));
  const only = o.properties.length === 1 ? o.properties[0] : null;
  const info: GoogleInfo = { site: mine.find((s) => s.startsWith("sc-domain:")) ?? mine[0] ?? null, property: only?.id ?? null, propertyName: only?.name ?? null };
  await saveLink(studyId, "google", { refresh: t.refresh_token } satisfies Secret, info);
}

async function session(studyId: string) {
  const link = await getLink<Secret, GoogleInfo>(studyId, "google");
  if (!link) throw new LinkError("google_missing");
  return { info: link.info, access: (await tokens({ grant_type: "refresh_token", refresh_token: link.secret.refresh })).access_token };
}

export async function googleOptions(studyId: string): Promise<GoogleOptions> {
  return options((await session(studyId)).access);
}

export async function chooseGoogle(studyId: string, pick: { site: string; property: string }): Promise<GoogleInfo> {
  const o = await googleOptions(studyId);
  const property = o.properties.find((p) => p.id === pick.property);
  const info: GoogleInfo = { site: o.sites.find((s) => s === pick.site) ?? null, property: property?.id ?? null, propertyName: property?.name ?? null };
  await setLinkInfo(studyId, "google", info);
  return info;
}

export async function disconnectGoogle(studyId: string) {
  const link = await getLink<Secret, GoogleInfo>(studyId, "google");
  await dropLink(studyId, "google");
  // Revocar quita el permiso de toda la cuenta; otra marca del cliente conectada con ella tendrá que reconectarse.
  if (link) await fetch("https://oauth2.googleapis.com/revoke", { method: "POST", body: new URLSearchParams({ token: link.secret.refresh }), signal: AbortSignal.timeout(10_000) }).catch(() => null);
}

// ---------- Datos ----------

/** De dónde llega quien hace clic en una respuesta de IA, como lo registra Analytics. */
const AI_SOURCES: [string, RegExp][] = [
  ["ChatGPT", /chatgpt|openai/i],
  ["Perplexity", /perplexity/i],
  ["Gemini", /gemini\.google|bard\.google/i],
  ["Claude", /claude\.ai|anthropic/i],
  ["Copilot", /copilot/i],
  ["DeepSeek", /deepseek/i],
  ["Grok", /grok\.com|^x\.ai/i],
  ["Meta AI", /^(www\.)?meta\.ai/i],
];
const AI_REGEX = AI_SOURCES.map(([, r]) => r.source).join("|");
const WEEKS = 12;

type GaRow = { dimensionValues?: { value: string }[]; metricValues?: { value: string }[] };
export type AiTraffic = {
  total: number;
  ai: number;
  sources: { name: string; sessions: number }[];
  weeks: { start: string; sessions: number }[];
  pages: { path: string; sessions: number }[];
};
export type SearchData = {
  from: string;
  to: string;
  clicks: number;
  impressions: number;
  queries: { query: string; clicks: number; impressions: number; position: number; question: boolean }[];
};
export type GoogleData = { info: GoogleInfo; traffic: AiTraffic | null; search: SearchData | null; errors: string[] };

const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);
const QUESTION = /^¿|\?$|^(qu[eé]|c[oó]mo|cu[aá]l(es)?|cu[aá]nt[oa]s?|cu[aá]ndo|d[oó]nde|qui[eé]n|por qu[eé]|para qu[eé]|what|how|which|when|where|who|why|can|is|does|best|mejor(es)?)(?=\s)|(^|\s)(vs|versus|recomiendan?|conviene)(?=\s|$)/i;

async function traffic(access: string, property: string): Promise<AiTraffic> {
  const days = WEEKS * 7;
  const dateRanges = [{ startDate: day(days), endDate: day(1) }];
  const metrics = [{ name: "sessions" }];
  const dimensionFilter = { filter: { fieldName: "sessionSource", stringFilter: { matchType: "PARTIAL_REGEXP", value: AI_REGEX } } };
  const { reports = [] } = await api<{ reports?: { rows?: GaRow[] }[] }>(access, `https://analyticsdata.googleapis.com/v1beta/${property}:batchRunReports`, {
    requests: [
      { dateRanges, metrics },
      { dateRanges, metrics, dimensions: [{ name: "date" }, { name: "sessionSource" }], dimensionFilter, limit: 10_000 },
      { dateRanges, metrics, dimensions: [{ name: "landingPage" }], dimensionFilter, orderBys: [{ metric: { metricName: "sessions" }, desc: true }], limit: 10 },
    ],
  });
  const n = (r?: GaRow) => Number(r?.metricValues?.[0]?.value ?? 0);
  const bySource = new Map<string, number>();
  const weeks = Array.from({ length: WEEKS }, (_, i) => ({ start: day(days - i * 7), sessions: 0 }));
  for (const r of reports[1]?.rows ?? []) {
    const [date = "", source = ""] = (r.dimensionValues ?? []).map((d) => d.value);
    const name = AI_SOURCES.find(([, re]) => re.test(source))?.[0] ?? source;
    bySource.set(name, (bySource.get(name) ?? 0) + n(r));
    const iso = `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`;
    const week = weeks.findLast((w) => w.start <= iso) ?? weeks[0];
    week.sessions += n(r);
  }
  const sources = [...bySource].map(([name, sessions]) => ({ name, sessions })).sort((a, b) => b.sessions - a.sessions);
  return {
    total: n(reports[0]?.rows?.[0]),
    ai: sources.reduce((s, x) => s + x.sessions, 0),
    sources,
    weeks,
    pages: (reports[2]?.rows ?? []).map((r) => ({ path: r.dimensionValues?.[0]?.value || "(sin página)", sessions: n(r) })),
  };
}

type GscRow = { keys?: string[]; clicks: number; impressions: number; position: number };

async function search(access: string, site: string): Promise<SearchData> {
  // Search Console publica con dos o tres días de atraso.
  const range = { startDate: day(30), endDate: day(3) };
  const url = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site)}/searchAnalytics/query`;
  const [sum, rows] = await Promise.all([
    api<{ rows?: GscRow[] }>(access, url, range),
    api<{ rows?: GscRow[] }>(access, url, { ...range, dimensions: ["query"], rowLimit: 1000 }),
  ]);
  return {
    from: range.startDate,
    to: range.endDate,
    clicks: sum.rows?.[0]?.clicks ?? 0,
    impressions: sum.rows?.[0]?.impressions ?? 0,
    queries: (rows.rows ?? [])
      .map((r) => ({ query: r.keys?.[0] ?? "", clicks: r.clicks, impressions: r.impressions, position: r.position, question: QUESTION.test(r.keys?.[0] ?? "") }))
      .sort((a, b) => b.impressions - a.impressions),
  };
}

export async function googleData(studyId: string): Promise<GoogleData> {
  const { info, access } = await session(studyId);
  const errors: string[] = [];
  const guard = async <T>(name: string, p: Promise<T> | null): Promise<T | null> => {
    try {
      return await p;
    } catch (err) {
      errors.push(`${name}: ${err instanceof LinkError ? (err.detail ?? err.code) : "no respondió"}`);
      return null;
    }
  };
  const [t, s] = await Promise.all([
    guard("Analytics", info.property ? traffic(access, info.property) : null),
    guard("Search Console", info.site ? search(access, info.site) : null),
  ]);
  return { info, traffic: t, search: s, errors };
}
