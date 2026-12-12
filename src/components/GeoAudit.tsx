"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  Radar,
  ArrowRight,
  CheckCircle2,
  Printer,
  RotateCcw,
  Loader2,
  Calendar,
  FolderLock,
  Copy,
} from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import { sendLead, emailRe } from "@/lib/leads";
import type { AuditReport } from "@/lib/geo/audit";
import type { Report } from "@/lib/geo-visibility/report.ts";
import ReportView from "@/components/panel/ReportView";
import Readability from "@/components/geo/Readability";
import { ENGEL_CALENDLY } from "./Calendly";
import GeoToolDashboard from "@/components/demo/GeoToolDashboard";

const ACCESS_KEY = "n3-geo-access";
const PROMPTER_KEY = "n3-prompter-access";
/** The last diagnosis, so a reload (or a phone that dropped the tab) picks it back up. */
const LAST_KEY = "n3-geo-last";
/** Cuánto tiempo se retoma el último diagnóstico al volver a la página. */
const RESUME_MS = 6 * 60 * 60 * 1000;
const POLL_MS = 3000;
/** Mediciones del N3 GeoTool en este navegador, para volver a abrirlas (no se cargan solas). */
const HISTORY_KEY = "n3-geotool-history";
/** Liga privada del espacio del cliente (sus marcas y mediciones en el servidor). */
export const SPACE_KEY = "n3-geotool-space";
const HISTORY_MAX = 10;
type HistoryEntry = { site: string; at: number; report: AuditReport; scan: ScanRef };

type ScanRef = { id: string; token: string };
/** `home`: la página de la marca en el espacio del cliente. */
type ScanState =
  | { status: "starting" }
  | { status: "preparing" }
  | { status: "running"; answered: number; total: number; home?: string }
  | { status: "done"; report: Report; home?: string }
  | { status: "failed"; reason?: string; home?: string };

const copy = {
  es: {
    badge: "Diagnóstico GEO completo · N3",
    title: "¿Las IAs pueden leer tu sitio? ¿Y te recomiendan?",
    urlLabel: "Tu sitio",
    placeholder: "tuempresa.com",
    market: "Dónde vendes",
    name: "Nombre",
    email: "Correo de trabajo",
    cta: "Hacer mi diagnóstico completo",
    privacy: "Te enviamos solo lo relacionado con tu diagnóstico.",
    running: "Revisando tu sitio…",
    runningHint: "Descargamos la página y su robots.txt, y la pedimos como lo haría cada bot. Toma entre 5 y 20 segundos.",
    whatTitle: "Qué incluye",
    what: [
      ["Acceso de bots de IA", "Qué bots permite tu robots.txt y si tu servidor o Cloudflare los rechaza."],
      ["Contenido sin JavaScript", "Cuánto texto llega en el HTML inicial, que es lo que ven muchos bots."],
      ["Entidad y datos estructurados", "JSON-LD página por página: portada, fichas de producto, servicios, contacto y artículos, con lo que falta en cada una."],
      ["¿Te recomienda la IA?", "Preguntas reales de clientes a las IAs de tu llave, con búsqueda web: si te menciona, si enlaza tu sitio y a quién recomienda en tu lugar."],
    ],
    resultFor: "Diagnóstico de",
    part1: "Parte 1 · ¿Te pueden leer?",
    part2: "Parte 2 · ¿Te recomiendan?",
    scanStarting: "Arrancando el estudio…",
    scanPreparing: "Leyendo tu sitio y armando las preguntas que haría tu cliente…",
    scanPreparingHint: "Buscamos en la web qué vendes y quién es tu competencia. Menos de un minuto.",
    scanRunning: "Preguntándole a la IA lo que preguntaría tu cliente",
    scanRunningHint: "Cada pregunta va tres veces, porque la IA no siempre responde igual. Puedes quedarte aquí: el resultado aparece solo.",
    answers: "respuestas",
    buildingTitle: "Estamos armando tu diagnóstico",
    buildingHint: "Las dos partes se entregan juntas, para que veas el panorama completo. Le pedimos unas 80 respuestas a la IA, así que toma entre 4 y 7 minutos.",
    buildingStep1: "Revisión técnica de tu sitio",
    buildingStep1Done: "Lista",
    buildingStep2: "Qué responde la IA sobre ti",
    buildingLeave: "Puedes cerrar esta página y volver al mismo link: el estudio sigue corriendo en nuestro servidor.",
    scanFailed: "Esta parte no pudo correr ahora.",
    scanFailedHint: "Revisa tu llave y su saldo, y vuelve a intentarlo.",
    scanReasons: {
      rate_limited: "Ya hiciste varios diagnósticos hoy.",
      invalid_key: "Una de tus llaves de API no funcionó; revisa que esté completa y activa.",
      draft_failed: "La IA de tu llave no pudo armar las preguntas. No medimos, para no gastar tu saldo en un resultado que no sirve.",
    } as Record<string, string>,
    keysTitle: "Tu llave de API (para medir si te recomiendan)",
    keyPlaceholder: "Pega tu llave",
    subtitle:
      "Revisamos tu página en vivo —si ChatGPT, Claude, Perplexity y Google pueden entrar y entenderla— sin costo y sin IA. Luego le hacemos a la IA de tu llave las preguntas que haría tu cliente, para ver si te recomienda a ti o a tu competencia.",
    noKeyTitle: "Falta saber si te recomiendan",
    noKeyText: "Esta parte le pregunta a la IA y corre con tu llave de API.",
    noKeyCta: "Poner mi llave y medir",
    keyRequired: "Pega al menos una llave de API: con este acceso la medición corre con tu cuenta.",
    keysRequiredTitle: "Tu llave de API (obligatoria)",
    keysText:
      "La revisión técnica de tu sitio no necesita llave. Para medir si te recomiendan, las preguntas corren con tu cuenta del proveedor. Pega la llave de una o varias IAs: Gemini, ChatGPT, Claude o Perplexity. Son unas 80 respuestas por cada IA que pongas. Si tu industria no está en nuestro catálogo, también la usamos para armar las preguntas. Se guarda cifrada mientras corre y se borra al terminar, salvo que elijas guardarla.",
    saveKeys: "Guardar mi llave cifrada",
    saveKeysText: "Para escribir artículos y volver a medir sin pegarla otra vez. La borras cuando quieras desde tu espacio.",
    sampleNote:
      "Muestra: cada pregunta, tres veces, en las IAs que aparecen arriba. Es una foto de hoy, no un promedio, y por eso cada número trae su rango probable.",
    nextTitle: "Mídelo en los cuatro motores, cada mes",
    nextText:
      "El estudio de N3 mide ChatGPT, Claude, Perplexity y Gemini con más preguntas y repeticiones, te dice qué fuentes consulta la IA antes de responder y te entrega el plan para aparecer.",
    nextCta: "Agendar una llamada",
    print: "Guardar como PDF",
    again: "Revisar otro sitio",
    invalidUrl: "Escribe la dirección de tu sitio, por ejemplo tuempresa.com.",
    invalidName: "Escribe tu nombre.",
    invalidEmail: "Escribe un correo válido.",
    errors: {
      invalid_url: "Escribe una dirección web válida, por ejemplo tuempresa.com.",
      not_found: "Ese dominio no existe o no resuelve. Revisa que esté bien escrito.",
      blocked_target: "Esa dirección no se puede revisar (solo sitios públicos).",
      unreachable: "No pudimos conectar con el sitio. Puede estar caído o tardar demasiado.",
      http_error: "El sitio respondió con un error",
      rate_limited: "Hiciste varias revisiones seguidas. Espera unos minutos e intenta de nuevo.",
    } as Record<string, string>,
  },
  en: {
    badge: "Full GEO audit · N3",
    title: "Can AI read your website? And does it recommend you?",
    urlLabel: "Your website",
    placeholder: "yourcompany.com",
    market: "Where you sell",
    name: "Name",
    email: "Work email",
    cta: "Run my full audit",
    privacy: "We'll only send you what relates to your audit.",
    running: "Checking your site…",
    runningHint: "We're downloading the page and its robots.txt, and requesting it the way each bot would. It takes 5 to 20 seconds.",
    whatTitle: "What's included",
    what: [
      ["AI bot access", "Which bots your robots.txt allows, and whether your server or Cloudflare rejects them."],
      ["Content without JavaScript", "How much text arrives in the initial HTML, which is what many bots see."],
      ["Entity and structured data", "JSON-LD page by page: home, product pages, services, contact and articles, with what each one is missing."],
      ["Does AI recommend you?", "Real customer questions to the AIs on your key, with web search: whether it mentions you, links your site, and who it recommends instead."],
    ],
    resultFor: "Audit of",
    part1: "Part 1 · Can AI read you?",
    part2: "Part 2 · Does AI recommend you?",
    scanStarting: "Starting the study…",
    scanPreparing: "Reading your site and writing the questions your customers would ask…",
    scanPreparingHint: "We search the web for what you sell and who you compete with. Under a minute.",
    scanRunning: "Asking the AI what your customers would ask",
    scanRunningHint: "Each question runs three times, because AI doesn't always answer the same way. You can stay here: the result shows up on its own.",
    answers: "answers",
    buildingTitle: "We're putting your audit together",
    buildingHint: "Both parts are delivered together, so you see the whole picture. We ask AI for about 80 answers, so it takes 4 to 7 minutes.",
    buildingStep1: "Technical check of your site",
    buildingStep1Done: "Done",
    buildingStep2: "What AI says about you",
    buildingLeave: "You can close this page and come back to the same link: the study keeps running on our server.",
    scanFailed: "This part couldn't run right now.",
    scanFailedHint: "Check your key and its balance, and try again.",
    scanReasons: {
      rate_limited: "You've already run several audits today.",
      invalid_key: "One of your API keys didn't work; check that it's complete and active.",
      draft_failed: "The AI on your key couldn't write the questions. We didn't measure, so your balance isn't spent on a useless result.",
    } as Record<string, string>,
    keysTitle: "Your API key (to measure if AI recommends you)",
    keyPlaceholder: "Paste your key",
    subtitle:
      "We check your live page —whether ChatGPT, Claude, Perplexity and Google can get in and understand it— free and without AI. Then we ask the AI on your key the questions your customers would ask, to see if it recommends you or your competitors.",
    noKeyTitle: "Next: does AI recommend you?",
    noKeyText: "This part asks the AI and runs on your own API key.",
    noKeyCta: "Add my key and measure",
    keyRequired: "Paste at least one API key: with this access the measurement runs on your account.",
    keysRequiredTitle: "Your API key (required)",
    keysText:
      "The technical check needs no key. To measure whether AI recommends you, the questions run on your provider account. Paste the key for one or more AIs: Gemini, ChatGPT, Claude or Perplexity. It's about 80 answers per AI you add. If your industry isn't in our catalog, we also use it to draft the questions. The key is stored encrypted while it runs and deleted when it finishes, unless you choose to keep it.",
    saveKeys: "Keep my key, encrypted",
    saveKeysText: "To write articles and measure again without pasting it. Delete it any time from your space.",
    sampleNote:
      "Sample: each question, three times, on the AIs listed above. A snapshot of today, not an average, which is why every number comes with its likely range.",
    nextTitle: "Measure it on all four engines, every month",
    nextText:
      "N3's study measures ChatGPT, Claude, Perplexity and Gemini with more questions and repetitions, shows which sources the AI checks before answering, and gives you the plan to show up.",
    nextCta: "Book a call",
    print: "Save as PDF",
    again: "Check another site",
    invalidUrl: "Enter your website, e.g. yourcompany.com.",
    invalidName: "Enter your name.",
    invalidEmail: "Enter a valid email.",
    errors: {
      invalid_url: "Enter a valid web address, e.g. yourcompany.com.",
      not_found: "That domain doesn't exist or doesn't resolve. Check the spelling.",
      blocked_target: "That address can't be checked (public sites only).",
      unreachable: "We couldn't connect to the site. It may be down or too slow.",
      http_error: "The site responded with an error",
      rate_limited: "You ran several checks in a row. Wait a few minutes and try again.",
    } as Record<string, string>,
  },
};

type Copy = (typeof copy)["es"];

const inputCls =
  "w-full rounded-xl bg-white/[0.04] border border-white/10 px-4 py-3 text-white text-sm placeholder:text-zinc-600 focus:outline-none focus:border-red-500/60 disabled:opacity-60";

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

/** Mientras corre el estudio: una sola pantalla, para que nadie crea que ya terminó. */
function Building({ scan, c }: { scan: ScanState; c: Copy }) {
  const running = scan.status === "running";
  const ratio = running && scan.total ? scan.answered / scan.total : 0;
  return (
    <div className="glass rounded-2xl p-6 sm:p-8 border border-white/[0.06]" aria-live="polite">
      <h2 className="text-lg font-bold text-white">{c.buildingTitle}</h2>
      <p className="text-zinc-400 text-sm mt-1.5 leading-relaxed">{c.buildingHint}</p>

      <div className="mt-6 flex items-start gap-3">
        <CheckCircle2 size={18} className="text-emerald-400 shrink-0 mt-0.5" aria-hidden />
        <div>
          <p className="text-white text-sm font-semibold">{c.buildingStep1}</p>
          <p className="text-zinc-500 text-sm">{c.buildingStep1Done}</p>
        </div>
      </div>

      <div className="mt-5 flex items-start gap-3">
        <Loader2 size={18} className="animate-spin text-red-500 shrink-0 mt-0.5" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-white text-sm font-semibold">{c.buildingStep2}</p>
          <p className="text-zinc-400 text-sm mt-0.5 leading-relaxed">
            {running ? c.scanRunningHint : scan.status === "preparing" ? c.scanPreparingHint : c.scanStarting}
          </p>
          <div className="mt-4 h-2 rounded-full bg-white/[0.06] overflow-hidden">
            <div
              className={`h-full rounded-full bg-red-600 transition-all duration-700 ${running ? "" : "w-1/12 animate-pulse"}`}
              style={running ? { width: `${Math.max(ratio * 100, 4)}%` } : undefined}
            />
          </div>
          {running && (
            <p className="mt-2 text-xs text-zinc-500 tabular-nums">
              {scan.answered} / {scan.total} {c.answers}
            </p>
          )}
        </div>
      </div>

      <p className="mt-6 text-xs text-zinc-500 leading-relaxed">{c.buildingLeave}</p>
    </div>
  );
}

function PartHeading({ children }: { children: React.ReactNode }) {
  return <h2 className="mt-10 mb-4 text-xs font-semibold tracking-[0.2em] uppercase text-red-500">{children}</h2>;
}

function Visibility({ scan, c }: { scan: ScanState; c: Copy }) {
  if (scan.status === "done") {
    return (
      <>
        <ReportView report={scan.report} audience="client" />
        <p className="mt-3 text-xs text-zinc-500 leading-relaxed">{c.sampleNote}</p>
      </>
    );
  }

  if (scan.status === "failed") {
    return (
      <div className="glass rounded-2xl p-6 sm:p-8 border border-amber-500/25">
        <p className="text-amber-300 font-semibold text-sm">{c.scanFailed}</p>
        <p className="text-zinc-300 text-sm mt-1 leading-relaxed">
          {scan.reason && c.scanReasons[scan.reason] ? `${c.scanReasons[scan.reason]} ` : ""}
          {c.scanFailedHint}
        </p>
      </div>
    );
  }

  const running = scan.status === "running";
  const ratio = running && scan.total ? scan.answered / scan.total : 0;
  return (
    <div className="glass rounded-2xl p-6 sm:p-8 border border-white/[0.06]" aria-live="polite">
      <p className="text-white font-semibold text-sm flex items-center gap-2">
        <Loader2 size={15} className="animate-spin text-red-500" />
        {running ? c.scanRunning : scan.status === "preparing" ? c.scanPreparing : c.scanStarting}
      </p>
      <p className="text-zinc-400 text-sm mt-1.5 leading-relaxed">{running ? c.scanRunningHint : c.scanPreparingHint}</p>
      <div className="mt-5 h-2 rounded-full bg-white/[0.06] overflow-hidden">
        <div
          className={`h-full rounded-full bg-red-600 transition-all duration-700 ${running ? "" : "w-1/12 animate-pulse"}`}
          style={running ? { width: `${Math.max(ratio * 100, 4)}%` } : undefined}
        />
      </div>
      {running && (
        <p className="mt-2 text-xs text-zinc-500 tabular-nums">
          {scan.answered} / {scan.total} {c.answers}
        </p>
      )}
    </div>
  );
}

export default function GeoAudit({
  keyRequired = false,
  initialUrl = "",
}: { /** N3 GeoTool: sin llave no arranca. En /geo, sin llave solo se hace la revisión técnica. */ keyRequired?: boolean; initialUrl?: string } = {}) {
  const { lang } = useLanguage();
  const c = copy[lang];
  const router = useRouter();

  const [url, setUrl] = useState(initialUrl);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [country, setCountry] = useState(lang === "en" ? "US" : "MX");
  const [keys, setKeys] = useState<Record<string, string>>({});
  const [saveKeys, setSaveKeys] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [report, setReport] = useState<AuditReport | null>(null);
  const [scanRef, setScanRef] = useState<ScanRef | null>(null);
  const [scan, setScan] = useState<ScanState | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [space, setSpace] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  // Las dos partes se entregan juntas: mientras el estudio corre, no se muestra nada del informe.
  const waiting = !!scan && scan.status !== "done" && scan.status !== "failed";
  // En el N3 GeoTool, el resultado terminado se ve como tablero.
  const dashboard = keyRequired && !!report && scan?.status === "done";

  // Prefill from an earlier sign-up and pick up the last diagnosis after a reload.
  // Solo se retoma un diagnóstico reciente (alguien que recargó a medio estudio) y nunca si llega con un sitio nuevo:
  // antes se retomaba para siempre y mostraba diagnósticos de hace meses.
  useEffect(() => {
    const lead = readJson<{ name?: string; email?: string }>(ACCESS_KEY) ?? readJson<{ name?: string; email?: string }>(PROMPTER_KEY);
    if (lead?.name) setName(lead.name);
    if (lead?.email) setEmail(lead.email);
    const mySpace = readJson<string>(SPACE_KEY);
    setSpace(mySpace);
    // Con espacio, las mediciones viven ahí; la lista del navegador queda para las de antes.
    if (keyRequired && !mySpace) setHistory(readJson<HistoryEntry[]>(HISTORY_KEY) ?? []);
    // En el N3 GeoTool cada medición corre en vivo: nunca se retoma nada guardado.
    const last = initialUrl || keyRequired ? null : readJson<{ report: AuditReport; scan: ScanRef | null; at?: number }>(LAST_KEY);
    if (last?.report && last.at && Date.now() - last.at < RESUME_MS) {
      setReport(last.report);
      if (last.scan) {
        setScanRef(last.scan);
        setScan({ status: "starting" });
      }
    }
  }, []);

  /** Si la medición no arranca, se vuelve al formulario con lo ya escrito y el motivo. */
  const backToForm = (reason?: string) => {
    setReport(null);
    setScan(null);
    setScanRef(null);
    setError(`${(reason && c.scanReasons[reason]) || c.scanFailed} ${reason === "rate_limited" ? "" : c.scanFailedHint}`.trim());
  };

  // Poll the visibility study until it's done.
  useEffect(() => {
    if (!scanRef) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        const res = await fetch(`/api/geo/scan/${scanRef.id}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: scanRef.token }),
        });
        if (stopped) return;
        if (res.status === 404) return setScan({ status: "failed" });
        if (res.ok) {
          const data = (await res.json()) as ScanState;
          if (keyRequired) {
            // La medición se sigue y se queda en el espacio del cliente, no en esta página.
            if (data.status !== "starting" && data.status !== "preparing" && data.home) return router.replace(data.home);
            if (data.status === "failed") return backToForm(data.reason);
          }
          setScan(data);
          if (data.status === "done" || data.status === "failed") return;
        }
      } catch {
        /* network blip: try again */
      }
      if (!stopped) timer = setTimeout(tick, POLL_MS);
    };
    tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [scanRef]);

  const startScan = async (auditedUrl: string): Promise<ScanRef | null> => {
    setScan({ status: "starting" });
    try {
      const res = await fetch("/api/geo/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: auditedUrl,
          name,
          email,
          lang,
          country,
          keys: Object.fromEntries(Object.entries(keys).filter(([, v]) => v.trim())),
          saveKeys,
          ...(space ? { space } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (keyRequired) backToForm(data.error);
        else setScan({ status: "failed", reason: data.error });
        return null;
      }
      if (typeof data.space === "string") {
        setSpace(data.space);
        writeJson(SPACE_KEY, data.space);
      }
      setScanRef({ id: data.id, token: data.token });
      return { id: data.id, token: data.token };
    } catch {
      if (keyRequired) backToForm();
      else setScan({ status: "failed" });
      return null;
    }
  };

  const hasKey = Object.values(keys).some((v) => v.trim());
  const run = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!url.trim()) return setError(c.invalidUrl);
    if (!name.trim()) return setError(c.invalidName);
    if (!emailRe.test(email.trim())) return setError(c.invalidEmail);
    if (keyRequired && !hasKey) return setError(c.keyRequired);

    setReport(null);
    setScan(null);
    setScanRef(null);
    setLoading(true);
    try {
      const res = await fetch("/api/geo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, lang }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = c.errors[data.error] ?? c.errors.unreachable;
        setError(data.error === "http_error" && data.status ? `${msg} (${data.status}).` : msg);
        return;
      }
      const audit = data as AuditReport;
      setReport(audit);
      window.scrollTo({ top: 0, behavior: "smooth" });

      const lead = await sendLead({
        name,
        email,
        lang,
        source: "geo-audit",
        auditedUrl: audit.finalUrl,
        score: audit.score === null ? "parcial" : String(audit.score),
      });
      writeJson(ACCESS_KEY, lead);

      // Sin llave no se le pregunta nada a la IA: solo queda la revisión técnica.
      const ref = hasKey ? await startScan(audit.finalUrl) : null;
      writeJson(LAST_KEY, { report: audit, scan: ref, at: Date.now() });
      if (keyRequired && ref && !readJson<string>(SPACE_KEY)) {
        const next = [{ site: audit.finalUrl, at: Date.now(), report: audit, scan: ref }, ...history].slice(0, HISTORY_MAX);
        setHistory(next);
        writeJson(HISTORY_KEY, next);
      }
    } catch {
      setError(c.errors.unreachable);
    } finally {
      setLoading(false);
    }
  };

  const openEntry = (h: HistoryEntry) => {
    setError("");
    setReport(h.report);
    setScan({ status: "starting" });
    setScanRef(h.scan);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const reset = () => {
    setReport(null);
    setScan(null);
    setScanRef(null);
    setUrl("");
    setError("");
    try {
      localStorage.removeItem(LAST_KEY);
    } catch {
      /* ignore */
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <section className="relative px-6 pt-32 pb-24 grid-bg">
      <div
        className="absolute top-24 left-1/2 -translate-x-1/2 w-[520px] max-w-full h-[380px] rounded-full blur-[140px] pointer-events-none print:hidden"
        style={{ background: "rgba(220, 38, 38, 0.08)" }}
      />

      <div className={`relative z-10 mx-auto ${dashboard ? "max-w-6xl" : "max-w-3xl"}`}>
        {!report && (
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-red-500/30 bg-red-500/10 text-red-400 text-xs font-medium mb-5">
              <Radar size={12} className="text-red-500" />
              {c.badge}
            </span>
            <h1 className="text-[clamp(2rem,5vw,3.2rem)] font-black text-white leading-tight mb-4">{c.title}</h1>
            <p className="text-zinc-400 text-base font-light leading-relaxed max-w-2xl">{c.subtitle}</p>

            {keyRequired && space && (
              <div className="mt-8 glass rounded-2xl p-4 sm:p-6 flex flex-wrap items-center gap-3">
                <FolderLock size={18} className="text-red-400 shrink-0" />
                <div className="min-w-[14rem] flex-1">
                  <h2 className="text-sm font-bold text-white">Tu espacio</h2>
                  <p className="text-xs text-zinc-500">Todas tus marcas, su tendencia y la medición mensual. Guarda la liga: con ella entras desde cualquier dispositivo.</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(`${window.location.origin}/geotool/${space}`);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  }}
                  className="shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-white/10 hover:border-white/30 text-zinc-300 text-sm px-3 py-2"
                >
                  <Copy size={14} /> {copied ? "Copiada" : "Copiar liga"}
                </button>
                <a
                  href={`/geotool/${space}`}
                  className="shrink-0 inline-flex items-center gap-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm font-semibold px-4 py-2"
                >
                  Abrir <ArrowRight size={14} />
                </a>
              </div>
            )}

            {keyRequired && history.length > 0 && (
              <div className="mt-8 glass rounded-2xl p-4 sm:p-6">
                <h2 className="text-sm font-bold text-white">Tus mediciones</h2>
                <ul className="mt-3 divide-y divide-white/[0.06]">
                  {history.map((h) => (
                    <li key={h.scan.id} className="flex items-center justify-between gap-3 py-2.5">
                      <span className="min-w-0">
                        <span className="block font-mono text-sm text-white truncate">{h.site}</span>
                        <span className="block text-xs text-zinc-500">
                          {new Date(h.at).toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" })}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => openEntry(h)}
                        className="shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-white/10 hover:border-red-500/50 text-zinc-200 text-sm font-semibold px-4 py-2 transition-colors"
                      >
                        Abrir <ArrowRight size={14} />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <form onSubmit={run} noValidate className="mt-8 glass rounded-2xl p-4 sm:p-6 grid sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label htmlFor="geo-url" className="block text-xs font-semibold text-zinc-400 mb-1.5">
                  {c.urlLabel}
                </label>
                <input
                  id="geo-url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder={c.placeholder}
                  inputMode="url"
                  autoComplete="url"
                  autoCapitalize="none"
                  disabled={loading}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="geo-country" className="block text-xs font-semibold text-zinc-400 mb-1.5">
                  {c.market}
                </label>
                <select
                  id="geo-country"
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  disabled={loading}
                  className={inputCls}
                >
                  <option value="MX">México</option>
                  <option value="US">{lang === "en" ? "United States" : "Estados Unidos"}</option>
                  <option value="CA">{lang === "en" ? "Canada" : "Canadá"}</option>
                </select>
              </div>
              <div>
                <label htmlFor="geo-name" className="block text-xs font-semibold text-zinc-400 mb-1.5">
                  {c.name}
                </label>
                <input id="geo-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" disabled={loading} className={inputCls} />
              </div>
              <div>
                <label htmlFor="geo-email" className="block text-xs font-semibold text-zinc-400 mb-1.5">
                  {c.email}
                </label>
                <input
                  id="geo-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  autoCapitalize="none"
                  disabled={loading}
                  className={inputCls}
                />
              </div>
              <details
                open={keyRequired || undefined}
                className={`sm:col-span-2 group rounded-xl border px-3 py-2 ${keyRequired ? "border-red-500/40 bg-red-500/[0.04]" : "border-white/[0.07]"}`}
              >
                <summary className={`cursor-pointer list-none text-xs font-semibold hover:text-white ${keyRequired ? "text-white" : "text-zinc-400"}`}>
                  {keyRequired ? c.keysRequiredTitle : c.keysTitle}
                </summary>
                <p className="mt-2 text-xs text-zinc-500 leading-relaxed">{c.keysText}</p>
                <div className="mt-3 grid sm:grid-cols-2 gap-2">
                  {(
                    [
                      ["gemini", "Gemini (Google)"],
                      ["openai", "ChatGPT (OpenAI)"],
                      ["anthropic", "Claude (Anthropic)"],
                      ["perplexity", "Perplexity"],
                    ] as const
                  ).map(([id, label]) => (
                    <label key={id} className="block">
                      <span className="block text-[11px] text-zinc-500 mb-1">{label}</span>
                      <input
                        type="password"
                        autoComplete="off"
                        spellCheck={false}
                        value={keys[id] ?? ""}
                        onChange={(e) => setKeys((k) => ({ ...k, [id]: e.target.value }))}
                        placeholder={c.keyPlaceholder}
                        disabled={loading}
                        className={`${inputCls} font-mono text-xs`}
                      />
                    </label>
                  ))}
                </div>
                {keyRequired && (
                  <label className="mt-3 mb-1 flex items-start gap-2.5 cursor-pointer">
                    <input type="checkbox" checked={saveKeys} onChange={(e) => setSaveKeys(e.target.checked)} disabled={loading} className="mt-0.5 h-4 w-4 shrink-0 accent-red-600" />
                    <span className="text-xs leading-relaxed">
                      <span className="font-semibold text-zinc-200">{c.saveKeys}</span> <span className="text-zinc-500">{c.saveKeysText}</span>
                    </span>
                  </label>
                )}
              </details>
              <button
                type="submit"
                disabled={loading}
                className="sm:col-span-2 mt-1 inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white font-semibold text-sm px-6 py-3.5 transition-colors"
              >
                {loading ? <Loader2 size={16} className="animate-spin" /> : <ArrowRight size={16} />}
                {c.cta}
              </button>
              <p className="sm:col-span-2 text-center text-[11px] text-zinc-500">{c.privacy}</p>
            </form>

            {error && (
              <p role="alert" ref={(el) => el?.scrollIntoView({ block: "center" })} className="mt-4 rounded-xl border border-red-500/40 bg-red-500/[0.06] px-4 py-3 text-sm text-red-300">
                {error}
              </p>
            )}

            {loading && (
              <div className="mt-6 glass rounded-2xl p-5" aria-live="polite">
                <p className="text-white font-semibold text-sm flex items-center gap-2">
                  <Loader2 size={15} className="animate-spin text-red-500" />
                  {c.running}
                </p>
                <p className="text-zinc-400 text-sm mt-1.5">{c.runningHint}</p>
              </div>
            )}

            <div className="mt-12">
              <h2 className="text-xs font-semibold tracking-[0.2em] uppercase text-red-500 mb-4">{c.whatTitle}</h2>
              <div className="grid sm:grid-cols-2 gap-3">
                {c.what.map(([t, d]) => (
                  <div key={t} className="glass rounded-xl p-4 border border-white/[0.05]">
                    <p className="text-white text-sm font-semibold">{t}</p>
                    <p className="text-zinc-400 text-sm mt-1 leading-relaxed">{d}</p>
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        )}

        {report && waiting && (
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-red-500/30 bg-red-500/10 text-red-400 text-xs font-medium">
              <Radar size={12} className="text-red-500" />
              {c.badge}
            </span>
            <p className="mt-4 text-sm text-zinc-400">{c.resultFor}</p>
            <p className="font-mono text-lg text-white break-all mb-6">{report.finalUrl}</p>
            <Building scan={scan!} c={c} />
          </motion.div>
        )}

        {dashboard && report && scan?.status === "done" && (
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
            <GeoToolDashboard audit={report} report={scan.report} lang={lang} onReset={reset} sampleNote={c.sampleNote} scan={scanRef} />
          </motion.div>
        )}

        {report && !waiting && !dashboard && (
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-red-500/30 bg-red-500/10 text-red-400 text-xs font-medium">
              <Radar size={12} className="text-red-500" />
              {c.badge}
            </span>
            <p className="mt-4 text-sm text-zinc-400">{c.resultFor}</p>
            <p className="font-mono text-lg text-white break-all">{report.finalUrl}</p>

            <PartHeading>{c.part1}</PartHeading>
            <Readability report={report} lang={lang} />

            <PartHeading>{c.part2}</PartHeading>
            {scan ? (
              <Visibility scan={scan} c={c} />
            ) : (
              <div className="glass rounded-2xl p-6 sm:p-8 border border-red-500/25 print:hidden">
                <p className="text-white font-bold">{c.noKeyTitle}</p>
                <p className="text-zinc-400 text-sm mt-1.5 leading-relaxed">{c.noKeyText}</p>
                <a
                  href={`/scan-geo?sitio=${encodeURIComponent(report.finalUrl)}`}
                  className="mt-5 inline-flex items-center gap-2 rounded-xl bg-red-600 hover:bg-red-500 text-white font-semibold text-sm px-6 py-3 transition-colors"
                >
                  <ArrowRight size={15} />
                  {c.noKeyCta}
                </a>
              </div>
            )}

            <div className="mt-8 rounded-2xl border border-red-500/25 bg-gradient-to-br from-red-950/30 to-transparent p-6 sm:p-8 print:hidden">
              <h2 className="text-lg font-bold text-white">{c.nextTitle}</h2>
              <p className="text-zinc-400 text-sm mt-1.5 leading-relaxed">{c.nextText}</p>
              <a
                href={ENGEL_CALENDLY}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-red-600 hover:bg-red-500 text-white font-semibold text-sm px-6 py-3 transition-colors"
              >
                <Calendar size={15} />
                {c.nextCta}
              </a>
            </div>

            <div className="flex flex-wrap gap-3 mt-5 print:hidden">
              <button
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-white text-sm font-semibold px-5 py-2.5 transition-colors"
              >
                <Printer size={15} />
                {c.print}
              </button>
              <button
                onClick={reset}
                className="inline-flex items-center gap-2 rounded-xl border border-white/10 hover:border-red-500/50 text-zinc-300 text-sm font-semibold px-5 py-2.5 transition-colors"
              >
                <RotateCcw size={15} />
                {c.again}
              </button>
            </div>
          </motion.div>
        )}
      </div>
    </section>
  );
}
