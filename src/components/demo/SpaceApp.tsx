"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  ArrowUp,
  ChartNoAxesColumn,
  ChevronsUpDown,
  History,
  Lightbulb,
  Link2,
  Loader2,
  Maximize2,
  Menu,
  Minus,
  Plus,
  Printer,
  RotateCcw,
  SquarePen,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { ENGINE_LABEL } from "@/lib/geo-visibility/report.ts";
import type { EngineId } from "@/lib/geo-visibility/types.ts";
import type { SpaceBrandDetail } from "@/lib/panel/space";
import { Markdown } from "./AnswersBrowser";
import { callAction, type KeyHints } from "./EngineKey";
import { CallCta, useReportTabs, type DashboardProps, type DashboardTab } from "./GeoToolDashboard";

type Msg = { role: "user" | "assistant"; text: string };
type Chat = { id: string; title: string; at: string; messages: Msg[] };

const ENGINES: EngineId[] = ["gemini", "openai", "anthropic", "perplexity"];

// ---------- Chats guardados en este navegador, por marca ----------

const listeners = new Set<() => void>();
const storeKey = (studyId: string) => `n3-chats:${studyId}`;
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  window.addEventListener("storage", fn);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", fn);
  };
};
const readRaw = (studyId: string) => {
  try {
    return localStorage.getItem(storeKey(studyId)) ?? "[]";
  } catch {
    return "[]";
  }
};

function useChats(studyId: string) {
  const raw = useSyncExternalStore(subscribe, () => readRaw(studyId), () => "[]");
  const chats = useMemo<Chat[]>(() => {
    try {
      const list = JSON.parse(raw);
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }, [raw]);
  const write = useCallback(
    (next: (list: Chat[]) => Chat[]) => {
      let list: Chat[] = [];
      try {
        list = JSON.parse(readRaw(studyId));
      } catch {
        /* lista vacía */
      }
      try {
        localStorage.setItem(storeKey(studyId), JSON.stringify(next(list).slice(0, 30)));
      } catch {
        /* sin espacio: el chat sigue en pantalla */
      }
      listeners.forEach((fn) => fn());
    },
    [studyId],
  );
  return { chats, write };
}

const noop = () => () => {};
function useGreeting() {
  return useSyncExternalStore(
    noop,
    () => {
      const h = new Date().getHours();
      return h < 12 ? "Buenos días" : h < 19 ? "Buenas tardes" : "Buenas noches";
    },
    () => "Hola",
  );
}

// ---------- Pantalla ----------

type Props = DashboardProps & {
  token: string;
  detail: SpaceBrandDetail;
  runId: string;
  hints: KeyHints;
  banner?: React.ReactNode;
  measuring: boolean;
};

/** El espacio de una marca como app: barra lateral, inicio para preguntarle a N3 AI y las secciones del informe. */
export default function SpaceApp(props: Props) {
  const { token, detail, runId, hints, banner, onReset, resetLabel, measuring } = props;
  const brand = detail.brand;
  const { tabs, current, setTab, body, printDoc } = useReportTabs({ ...props, planTab: true });
  const [view, setView] = useState<"home" | "tab">(props.initialTab ? "tab" : "home");
  const [open, setOpen] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<"chat" | "history" | null>(null);
  const [menu, setMenu] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const chat = useBrandChat({ token, studyId: brand.id, runId, hints });
  // Los botones del plan cambian de sección: cada una empieza arriba.
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
  }, [current.id]);

  const showTab = (id: string) => {
    setTab(id);
    setView("tab");
    setMenu(false);
    scroller.current?.scrollTo({ top: 0 });
  };
  const newChat = () => {
    chat.select(null);
    setView("home");
    setDrawer(null);
    setMenu(false);
  };
  const openChat = (id: string) => {
    chat.select(id);
    setView("home");
    setDrawer(null);
    setMenu(false);
  };

  const sidebar = (
    <Sidebar
      token={token}
      detail={detail}
      tabs={tabs}
      active={view === "tab" ? current.id : null}
      chats={chat.chats}
      activeChat={view === "home" ? chat.activeId : null}
      onTab={showTab}
      onNew={newChat}
      onChat={openChat}
      onDelete={chat.remove}
      open={open}
      setOpen={setOpen}
    />
  );

  return (
    <>
      <div className="flex h-dvh bg-[#06060c] text-zinc-200 print:hidden">
        <aside className="hidden w-64 shrink-0 lg:flex">{sidebar}</aside>
        {menu && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <aside className="flex w-72 max-w-[85vw] bg-[#06060c] shadow-2xl">{sidebar}</aside>
            <button type="button" aria-label="Cerrar menú" className="flex-1 bg-black/60" onClick={() => setMenu(false)} />
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col p-2 lg:pl-0">
          <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-white/[0.07] bg-[#0e0e14]">
            {view === "tab" ? (
              <header className="flex h-14 shrink-0 items-center gap-2 border-b border-white/[0.07] px-3 sm:px-5">
                <MenuButton onClick={() => setMenu(true)} />
                <h1 className="mr-auto truncate text-base font-semibold text-white">{current.label}</h1>
                <button type="button" onClick={() => window.print()} title="Guardar PDF" aria-label="Guardar PDF" className="rounded-lg border border-white/10 p-2 text-zinc-400 hover:border-white/25 hover:text-white">
                  <Printer size={15} />
                </button>
                <button
                  type="button"
                  onClick={onReset}
                  disabled={measuring}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-sm text-zinc-300 hover:border-white/25 hover:text-white disabled:opacity-60"
                >
                  {measuring ? <Loader2 size={14} className="animate-spin" /> : <RotateCcw size={14} />}
                  <span className="hidden sm:inline">{resetLabel}</span>
                </button>
              </header>
            ) : (
              <div className="absolute left-3 top-3 z-10 lg:hidden">
                <MenuButton onClick={() => setMenu(true)} />
              </div>
            )}

            <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
              {view === "home" ? (
                <ChatMain chat={chat} owner={detail.space.name} brand={brand.name} banner={banner} />
              ) : (
                <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
                  {banner}
                  {body}
                  <CallCta />
                </div>
              )}
            </div>

            {drawer && view === "tab" && <ChatDrawer kind={drawer} chat={chat} brand={brand.name} onClose={() => setDrawer(null)} onExpand={() => { setView("home"); setDrawer(null); }} onPick={(id) => { chat.select(id); setDrawer("chat"); }} />}
          </div>

          {view === "tab" && (
            <div className="flex h-10 shrink-0 items-center justify-end gap-1 px-2">
              <button type="button" onClick={() => setDrawer(drawer === "chat" ? null : "chat")} className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm text-zinc-300 hover:bg-white/[0.05] hover:text-white">
                <N3Mark /> N3 AI
              </button>
              <button type="button" onClick={() => setDrawer(drawer === "history" ? null : "history")} aria-label="Historial de chats" title="Historial de chats" className="rounded-lg p-2 text-zinc-400 hover:bg-white/[0.05] hover:text-white">
                <History size={16} />
              </button>
            </div>
          )}
        </div>
      </div>
      {printDoc}
    </>
  );
}

function MenuButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label="Abrir menú" className="rounded-lg p-2 text-zinc-400 hover:bg-white/[0.06] hover:text-white lg:hidden">
      <Menu size={18} />
    </button>
  );
}

function N3Mark({ size = 18 }: { size?: number }) {
  return (
    <span className="inline-flex shrink-0 items-center justify-center rounded-md bg-red-600 font-black text-white" style={{ width: size, height: size, fontSize: size * 0.5 }}>
      N3
    </span>
  );
}

// ---------- Barra lateral ----------

function Sidebar({
  token,
  detail,
  tabs,
  active,
  chats,
  activeChat,
  onTab,
  onNew,
  onChat,
  onDelete,
  open,
  setOpen,
}: {
  token: string;
  detail: SpaceBrandDetail;
  tabs: DashboardTab[];
  active: string | null;
  chats: Chat[];
  activeChat: string | null;
  onTab: (id: string) => void;
  onNew: () => void;
  onChat: (id: string) => void;
  onDelete: (id: string) => void;
  open: string | null;
  setOpen: (v: string | null) => void;
}) {
  const { brand, space } = detail;
  const item = (on: boolean) =>
    `flex w-full items-center gap-2.5 rounded-lg px-2.5 py-[7px] text-left text-sm transition-colors ${on ? "bg-white/[0.08] font-medium text-white" : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100"}`;
  const group = (g: DashboardTab["group"], title?: string) => (
    <div className={title ? "mt-5" : "mt-2"}>
      {title && <p className="px-2.5 pb-1 text-xs font-medium text-zinc-500">{title}</p>}
      {tabs
        .filter((t) => t.group === g)
        .map((t) => (
          <button key={t.id} type="button" onClick={() => onTab(t.id)} aria-current={active === t.id ? "page" : undefined} className={item(active === t.id)}>
            <t.icon size={16} className={active === t.id || t.group === "plan" ? "text-red-400" : "text-zinc-500"} aria-hidden />
            {t.label}
          </button>
        ))}
    </div>
  );

  return (
    <div className="flex min-h-0 w-full flex-col p-3">
      <div className="relative">
        <button type="button" onClick={() => setOpen(open === "brands" ? null : "brands")} aria-expanded={open === "brands"} className="flex w-full items-center gap-2.5 rounded-xl p-2 text-left hover:bg-white/[0.04]">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.06] text-sm font-bold text-white">{brand.name.slice(0, 1).toUpperCase()}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-white">{brand.name}</span>
            <span className="block truncate text-xs text-zinc-500">{brand.domain}</span>
          </span>
          <ChevronsUpDown size={15} className="shrink-0 text-zinc-500" />
        </button>
        {open === "brands" && (
          <div className="absolute inset-x-0 top-full z-20 mt-1 rounded-xl border border-white/10 bg-[#141419] p-1 shadow-2xl">
            {space.brands.map((b) => (
              <Link key={b.id} href={`/geotool/${token}/${b.id}`} onClick={() => setOpen(null)} className={`block rounded-lg px-2.5 py-2 text-sm ${b.id === brand.id ? "bg-white/[0.06] text-white" : "text-zinc-300 hover:bg-white/[0.04]"}`}>
                <span className="block truncate">{b.name}</span>
                <span className="block truncate text-xs text-zinc-500">{b.domain}</span>
              </Link>
            ))}
            <Link href="/geotool" className="mt-1 flex items-center gap-2 rounded-lg border-t border-white/[0.06] px-2.5 py-2 text-sm text-zinc-300 hover:bg-white/[0.04]">
              <Plus size={14} /> Medir otra marca
            </Link>
          </div>
        )}
      </div>

      <button type="button" onClick={onNew} className="mt-3 flex w-full items-center gap-2.5 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-2 text-sm font-medium text-white hover:bg-white/[0.06]">
        <SquarePen size={16} className="text-zinc-400" /> Nuevo chat
      </button>

      <nav aria-label="Secciones" className="-mx-1 mt-1 min-h-0 flex-1 overflow-y-auto px-1 [scrollbar-color:rgba(255,255,255,0.1)_transparent] [scrollbar-width:thin]">
        {group("plan")}
        {group("visibility", "Visibilidad")}
        {group("actions", "Acciones")}
        {chats.length > 0 && (
          <div className="mt-5">
            <p className="px-2.5 pb-1 text-xs font-medium text-zinc-500">Chats</p>
            {chats.slice(0, 12).map((c) => (
              <div key={c.id} className="group relative">
                <button type="button" onClick={() => onChat(c.id)} className={`${item(activeChat === c.id)} pr-8`}>
                  <span className="truncate">{c.title}</span>
                </button>
                <button type="button" onClick={() => onDelete(c.id)} aria-label={`Borrar el chat ${c.title}`} className="absolute right-1 top-1/2 hidden -translate-y-1/2 rounded-md p-1.5 text-zinc-500 hover:text-red-400 group-hover:block focus:block">
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        )}
      </nav>

      <Link href={`/geotool/${token}`} className="mt-2 flex items-center gap-2.5 rounded-xl border-t border-white/[0.06] p-2 pt-3 hover:bg-white/[0.03]">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/[0.08] text-sm font-semibold text-white">{space.name.slice(0, 1).toUpperCase()}</span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-white">{space.name}</span>
          <span className="block text-xs text-zinc-500">Todas mis marcas</span>
        </span>
      </Link>
    </div>
  );
}

// ---------- N3 AI ----------

function useBrandChat({ token, studyId, runId, hints }: { token: string; studyId: string; runId: string; hints: KeyHints }) {
  const { chats, write } = useChats(studyId);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [engine, setEngine] = useState<EngineId>(ENGINES.find((e) => hints[e]) ?? "gemini");
  const [key, setKey] = useState("");
  const active = chats.find((c) => c.id === activeId) ?? null;
  const ready = !!hints[engine] || !!key.trim();

  const send = async (text: string) => {
    const q = text.trim();
    if (!q || pending) return;
    if (!ready) return setError(`Pega tu llave de API de ${ENGINE_LABEL[engine]} para que N3 AI conteste.`);
    const id = active?.id ?? crypto.randomUUID();
    const messages: Msg[] = [...(active?.messages ?? []), { role: "user", text: q }];
    const save = (msgs: Msg[]) =>
      write((list) => [{ id, title: active?.title ?? q.slice(0, 60), at: new Date().toISOString(), messages: msgs }, ...list.filter((c) => c.id !== id)]);
    save(messages);
    setActiveId(id);
    setPending(true);
    setError("");
    try {
      const r = await callAction<{ text: string }>("/api/geo/space", { token, studyId, action: "chat", runId, engine, key: key.trim() || undefined, messages });
      save([...messages, { role: "assistant", text: r.text }]);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPending(false);
    }
  };

  return {
    chats,
    active,
    activeId,
    pending,
    error,
    engine,
    key,
    hint: hints[engine],
    send,
    setKey,
    pickEngine: (e: EngineId) => {
      setEngine(e);
      setKey("");
      setError("");
    },
    select: (id: string | null) => {
      setActiveId(id);
      setError("");
    },
    remove: (id: string) => {
      write((list) => list.filter((c) => c.id !== id));
      if (id === activeId) setActiveId(null);
    },
  };
}
type ChatApi = ReturnType<typeof useBrandChat>;

const STARTERS = [
  { label: "Rendimiento de marca", icon: ChartNoAxesColumn, q: (b: string) => `¿Cómo le va a ${b} en las respuestas de IA? Dame el resumen.` },
  { label: "Comparar competidores", icon: Users, q: (b: string) => `¿Cómo está ${b} frente a su competencia y en qué temas le ganan?` },
  { label: "Fuentes más citadas", icon: Link2, q: () => "¿Qué sitios citan más las IAs y en cuáles me conviene aparecer?" },
  { label: "Ideas de contenido", icon: Lightbulb, q: (b: string) => `¿Qué contenido debería publicar ${b} para que las IAs la recomienden más?` },
];

/** Inicio: saludo y caja de pregunta. Con un chat abierto, la conversación. */
function ChatMain({ chat, owner, brand, banner }: { chat: ChatApi; owner: string; brand: string; banner?: React.ReactNode }) {
  const greeting = useGreeting();
  const first = owner.split(/\s+/)[0];

  if (!chat.active) {
    return (
      <div className="relative flex min-h-full flex-col items-center justify-center overflow-hidden px-4 py-16">
        <Backdrop />
        <div className="relative w-full max-w-2xl">
          {banner}
          <h2 className="text-center text-3xl font-bold tracking-tight text-white sm:text-4xl">
            {greeting}, {first}
          </h2>
          <p className="mt-3 text-center text-base text-zinc-400">Pregúntale a N3 AI lo que quieras sobre {brand} en las respuestas de IA</p>
          <div className="mt-8">
            <Composer chat={chat} autoFocus />
          </div>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {STARTERS.map((s) => (
              <button key={s.label} type="button" disabled={chat.pending} onClick={() => chat.send(s.q(brand))} className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-sm text-zinc-300 hover:border-white/20 hover:text-white disabled:opacity-50">
                <s.icon size={14} className="text-zinc-500" /> {s.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-full flex-col">
      <div className="mx-auto w-full max-w-3xl flex-1 px-4 pb-6 pt-14 sm:pt-8">
        {banner}
        <Thread chat={chat} brand={brand} />
      </div>
      <div className="sticky bottom-0 bg-gradient-to-t from-[#0e0e14] via-[#0e0e14] to-transparent px-4 pb-4 pt-6">
        <div className="mx-auto max-w-3xl">
          <Composer chat={chat} />
        </div>
      </div>
    </div>
  );
}

function Thread({ chat, brand, compact }: { chat: ChatApi; brand: string; compact?: boolean }) {
  const end = useRef<HTMLDivElement>(null);
  const count = chat.active?.messages.length ?? 0;
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [count, chat.pending]);
  const terms = useMemo(() => [brand], [brand]);

  return (
    <div className={compact ? "space-y-5" : "space-y-8"}>
      {chat.active?.messages.map((m, i) =>
        m.role === "user" ? (
          <div key={i} className="flex justify-end">
            <p className="max-w-[85%] whitespace-pre-wrap rounded-3xl bg-white/[0.08] px-4 py-2.5 text-[15px] leading-relaxed text-white">{m.text}</p>
          </div>
        ) : (
          <div key={i} className="flex gap-3">
            <N3Mark size={24} />
            <div className="min-w-0 flex-1 text-[15px] leading-relaxed text-zinc-200">
              <Markdown text={m.text} terms={terms} />
            </div>
          </div>
        ),
      )}
      {chat.pending && (
        <div className="flex items-center gap-3">
          <N3Mark size={24} />
          <span className="flex gap-1" aria-label="N3 AI está escribiendo">
            {[0, 1, 2].map((d) => (
              <span key={d} className="size-1.5 animate-bounce rounded-full bg-zinc-400" style={{ animationDelay: `${d * 150}ms` }} />
            ))}
          </span>
        </div>
      )}
      {chat.error && !chat.pending && (
        <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/[0.06] px-4 py-3 text-sm text-red-300 [overflow-wrap:anywhere]">
          {chat.error}
        </p>
      )}
      <div ref={end} />
    </div>
  );
}

function Composer({ chat, autoFocus }: { chat: ChatApi; autoFocus?: boolean }) {
  const [text, setText] = useState("");
  const area = useRef<HTMLTextAreaElement>(null);
  const submit = () => {
    if (!text.trim() || chat.pending) return;
    chat.send(text);
    setText("");
  };
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [text]);

  return (
    <div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="rounded-2xl border border-white/10 bg-[#141419] shadow-[0_8px_30px_rgba(0,0,0,0.35)] focus-within:border-white/20"
      >
        <textarea
          ref={area}
          rows={1}
          autoFocus={autoFocus}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
          placeholder="Pregúntale a N3 AI…"
          aria-label="Pregúntale a N3 AI"
          className="block max-h-[200px] w-full resize-none bg-transparent px-4 pb-2 pt-3.5 text-[15px] text-white placeholder:text-zinc-500 focus:outline-none"
        />
        <div className="flex flex-wrap items-center gap-2 px-3 pb-3">
          <select
            value={chat.engine}
            onChange={(e) => chat.pickEngine(e.target.value as EngineId)}
            aria-label="IA que contesta"
            className="rounded-lg border border-white/10 bg-transparent px-2 py-1 text-xs text-zinc-300 focus:outline-none [&>option]:bg-zinc-900"
          >
            {ENGINES.map((e) => (
              <option key={e} value={e}>
                {ENGINE_LABEL[e]}
              </option>
            ))}
          </select>
          {chat.hint ? (
            <span className="text-xs text-zinc-500">
              llave guardada <span className="font-mono">{chat.hint}</span>
            </span>
          ) : (
            <input
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={chat.key}
              onChange={(e) => chat.setKey(e.target.value)}
              placeholder={`Tu llave de ${ENGINE_LABEL[chat.engine]}`}
              aria-label={`Llave de API de ${ENGINE_LABEL[chat.engine]}`}
              className="w-44 min-w-0 flex-1 rounded-lg border border-white/10 bg-transparent px-2 py-1 font-mono text-xs text-white placeholder:text-zinc-600 focus:border-white/25 focus:outline-none sm:flex-none"
            />
          )}
          <button
            type="submit"
            disabled={!text.trim() || chat.pending}
            aria-label="Enviar"
            className="ml-auto flex size-8 items-center justify-center rounded-full bg-white text-black transition-opacity hover:opacity-90 disabled:bg-white/15 disabled:text-zinc-500"
          >
            {chat.pending ? <Loader2 size={15} className="animate-spin" /> : <ArrowUp size={16} />}
          </button>
        </div>
      </form>
      <p className="mt-2 text-center text-[11px] text-zinc-600">Contesta con los datos de tu medición, usando tu llave: cada pregunta cuesta unos centavos de dólar en tu cuenta.</p>
    </div>
  );
}

/** Chat lateral desde cualquier sección, como el asistente de Athena. */
function ChatDrawer({ kind, chat, brand, onClose, onExpand, onPick }: { kind: "chat" | "history"; chat: ChatApi; brand: string; onClose: () => void; onExpand: () => void; onPick: (id: string) => void }) {
  return (
    <div className="absolute inset-y-2 right-2 z-30 flex w-[min(26rem,calc(100%-1rem))] flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#141419] shadow-2xl">
      <div className="flex h-12 shrink-0 items-center gap-1 border-b border-white/[0.07] px-3">
        <p className="mr-auto truncate text-sm font-semibold text-white">{kind === "history" ? "Historial de chats" : (chat.active?.title ?? "Nuevo chat")}</p>
        {kind === "chat" && (
          <>
            <button type="button" onClick={() => chat.select(null)} title="Nuevo chat" aria-label="Nuevo chat" className="rounded-md p-1.5 text-zinc-400 hover:bg-white/[0.06] hover:text-white">
              <SquarePen size={15} />
            </button>
            <button type="button" onClick={onExpand} title="Abrir en grande" aria-label="Abrir en grande" className="rounded-md p-1.5 text-zinc-400 hover:bg-white/[0.06] hover:text-white">
              <Maximize2 size={15} />
            </button>
          </>
        )}
        <button type="button" onClick={onClose} title="Minimizar" aria-label="Minimizar" className="rounded-md p-1.5 text-zinc-400 hover:bg-white/[0.06] hover:text-white">
          {kind === "chat" ? <Minus size={15} /> : <X size={15} />}
        </button>
      </div>

      {kind === "history" ? (
        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {chat.chats.length === 0 ? (
            <p className="px-3 py-10 text-center text-sm text-zinc-500">Aún no hay conversaciones. Inicia un chat para verlas aquí.</p>
          ) : (
            chat.chats.map((c) => (
              <button key={c.id} type="button" onClick={() => onPick(c.id)} className="block w-full rounded-lg px-3 py-2 text-left hover:bg-white/[0.05]">
                <span className="block truncate text-sm text-zinc-200">{c.title}</span>
                <span className="block text-xs text-zinc-500">{new Date(c.at).toLocaleDateString("es-MX", { day: "numeric", month: "short" })}</span>
              </button>
            ))
          )}
        </div>
      ) : (
        <>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {chat.active ? (
              <Thread chat={chat} brand={brand} compact />
            ) : (
              <>
                <p className="text-xl font-semibold leading-snug text-white">¿Qué te gustaría analizar?</p>
                <ul className="mt-4 divide-y divide-white/[0.07]">
                  {STARTERS.map((s) => (
                    <li key={s.label}>
                      <button type="button" disabled={chat.pending} onClick={() => chat.send(s.q(brand))} className="flex w-full items-center justify-between py-3 text-left text-sm text-zinc-300 hover:text-white">
                        {s.label} <span aria-hidden className="text-zinc-600">›</span>
                      </button>
                    </li>
                  ))}
                </ul>
                {chat.error && (
                  <p role="alert" className="mt-3 text-sm text-red-300">
                    {chat.error}
                  </p>
                )}
              </>
            )}
          </div>
          <div className="shrink-0 border-t border-white/[0.07] p-3">
            <Composer chat={chat} />
          </div>
        </>
      )}
    </div>
  );
}

/** Fondo del inicio: una franja de luz curva y anillos tenues, en los tonos de N3. */
function Backdrop() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <svg className="absolute left-1/2 top-[-55%] h-[150%] w-[150%] -translate-x-1/2 text-white/[0.04]" viewBox="0 0 1000 1000" fill="none">
        {[160, 240, 320, 400, 480].map((r) => (
          <circle key={r} cx="500" cy="300" r={r} stroke="currentColor" />
        ))}
      </svg>
      <svg className="absolute inset-x-0 top-0 h-[60%] w-full" viewBox="0 0 1200 400" preserveAspectRatio="none" fill="none">
        <defs>
          <linearGradient id="n3-wave" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#94a3b8" stopOpacity="0" />
            <stop offset="0.3" stopColor="#94a3b8" stopOpacity="0.35" />
            <stop offset="0.6" stopColor="#dc2626" stopOpacity="0.7" />
            <stop offset="1" stopColor="#f87171" stopOpacity="0" />
          </linearGradient>
          <filter id="n3-blur" x="-20%" y="-200%" width="140%" height="500%">
            <feGaussianBlur stdDeviation="28" />
          </filter>
          <filter id="n3-soft" x="-20%" y="-200%" width="140%" height="500%">
            <feGaussianBlur stdDeviation="3" />
          </filter>
        </defs>
        <path d="M-50 300 C 250 120, 520 90, 760 170 S 1100 260, 1250 150" stroke="url(#n3-wave)" strokeWidth="60" strokeOpacity="0.4" filter="url(#n3-blur)" />
        <path d="M-50 300 C 250 120, 520 90, 760 170 S 1100 260, 1250 150" stroke="url(#n3-wave)" strokeWidth="2" strokeOpacity="0.35" filter="url(#n3-soft)" />
      </svg>
      <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-[#0e0e14] to-transparent" />
    </div>
  );
}
