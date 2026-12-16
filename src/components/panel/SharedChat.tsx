"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUp, Loader2 } from "lucide-react";
import { Markdown } from "@/components/demo/AnswersBrowser";

type Msg = { role: "user" | "assistant"; text: string };

const STARTERS = [
  (b: string) => `¿Cómo le va a ${b} en las respuestas de IA? Dame el resumen.`,
  (b: string) => `¿Cómo está ${b} frente a su competencia y en qué temas le ganan?`,
  () => "¿Qué sitios citan más las IAs y en cuáles me conviene aparecer?",
];

/** Experimento: unas preguntas gratis a N3 AI sobre el informe; luego, contacto con un asesor. */
export default function SharedChat({ token, brand, initialRemaining }: { token: string; brand: string; initialRemaining: number }) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [remaining, setRemaining] = useState(initialRemaining);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const terms = [brand];

  useEffect(() => {
    if (messages.length) end.current?.scrollIntoView({ block: "nearest" });
  }, [messages.length, pending]);

  const send = async (q: string) => {
    q = q.trim();
    if (!q || pending || remaining <= 0) return;
    const next: Msg[] = [...messages, { role: "user", text: q }];
    setMessages(next);
    setText("");
    setPending(true);
    setError("");
    try {
      const res = await fetch("/api/geo/informe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, messages: next }) });
      const data = (await res.json().catch(() => ({}))) as { text?: string; remaining?: number; error?: string };
      if (res.ok && data.text) {
        setMessages([...next, { role: "assistant", text: data.text }]);
        setRemaining(data.remaining ?? 0);
      } else if (data.error === "limit") {
        setMessages(messages);
        setRemaining(0);
      } else {
        setMessages(messages);
        setText(q);
        setError("N3 AI no pudo contestar ahora. Intenta de nuevo en un momento.");
      }
    } catch {
      setMessages(messages);
      setText(q);
      setError("No hubo conexión. Intenta de nuevo.");
    } finally {
      setPending(false);
    }
  };

  return (
    <section className="mt-10 rounded-2xl border border-white/10 bg-[#0e0e14] p-5 sm:p-6 print:hidden">
      <h2 className="text-xs font-semibold tracking-[0.2em] uppercase text-red-500">Pregúntale a N3 AI</h2>
      <p className="mt-2 text-sm text-zinc-400">Contesta con los datos de este informe sobre {brand}.</p>

      {messages.length > 0 && (
        <div className="mt-6 space-y-6">
          {messages.map((m, i) =>
            m.role === "user" ? (
              <div key={i} className="flex justify-end">
                <p className="max-w-[85%] whitespace-pre-wrap rounded-3xl bg-white/[0.08] px-4 py-2.5 text-[15px] leading-relaxed text-white">{m.text}</p>
              </div>
            ) : (
              <div key={i} className="min-w-0 text-[15px] leading-relaxed text-zinc-200">
                <Markdown text={m.text} terms={terms} />
              </div>
            ),
          )}
          {pending && (
            <span className="flex gap-1" aria-label="N3 AI está escribiendo">
              {[0, 1, 2].map((d) => (
                <span key={d} className="size-1.5 animate-bounce rounded-full bg-zinc-400" style={{ animationDelay: `${d * 150}ms` }} />
              ))}
            </span>
          )}
          <div ref={end} />
        </div>
      )}

      {error && (
        <p role="alert" className="mt-4 rounded-xl border border-red-500/30 bg-red-500/[0.06] px-4 py-3 text-sm text-red-300">
          {error}
        </p>
      )}

      {remaining > 0 ? (
        <div className="mt-6">
          {messages.length === 0 && (
            <div className="mb-3 flex flex-wrap gap-2">
              {STARTERS.map((s, i) => (
                <button key={i} type="button" disabled={pending} onClick={() => send(s(brand))} className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-left text-sm text-zinc-300 hover:border-white/20 hover:text-white disabled:opacity-50">
                  {s(brand)}
                </button>
              ))}
            </div>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(text);
            }}
            className="flex items-end gap-2 rounded-2xl border border-white/10 bg-[#141419] p-2 focus-within:border-white/20"
          >
            <textarea
              rows={1}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  send(text);
                }
              }}
              placeholder="Pregúntale a N3 AI…"
              aria-label="Pregúntale a N3 AI"
              className="block max-h-40 min-h-9 w-full resize-none bg-transparent px-2 py-1.5 text-[15px] text-white placeholder:text-zinc-500 focus:outline-none"
            />
            <button type="submit" disabled={!text.trim() || pending} aria-label="Enviar" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white text-black hover:opacity-90 disabled:bg-white/15 disabled:text-zinc-500">
              {pending ? <Loader2 size={15} className="animate-spin" /> : <ArrowUp size={16} />}
            </button>
          </form>
          <p className="mt-2 text-xs text-zinc-500">
            {remaining === 1 ? "Te queda 1 pregunta." : `Te quedan ${remaining} preguntas.`}
          </p>
        </div>
      ) : (
        <div className="mt-6 rounded-xl border border-red-500/30 bg-red-500/[0.06] p-5">
          <p className="font-semibold text-white">¿Quieres seguir preguntando?</p>
          <p className="mt-1 text-sm text-zinc-300">Accede a un plan y te contacta un asesor especializado.</p>
          <Link href="/#contacto" className="mt-4 inline-flex rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-500">
            Hablar con un asesor
          </Link>
        </div>
      )}
    </section>
  );
}
