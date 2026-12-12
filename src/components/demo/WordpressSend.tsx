"use client";

import { useState } from "react";
import { ExternalLink, Loader2, Send } from "lucide-react";
import type { Draft } from "@/lib/panel/drafts";
import type { WordpressInfo } from "@/lib/panel/wordpress";
import { btn, callAction, field, primary } from "./EngineKey";

/** Manda un borrador al WordPress del cliente, siempre como borrador. La primera vez pide la conexión. */
export default function WordpressSend({
  endpoint,
  base,
  draft,
  info,
  onInfo,
  onSent,
}: {
  endpoint: string;
  base: Record<string, unknown>;
  draft: Draft;
  info: WordpressInfo | null;
  onInfo: (info: WordpressInfo | null) => void;
  onSent: (url: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [f, setF] = useState({ url: "", user: "", password: "" });

  const attempt = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const send = async () => onSent((await callAction<{ wp_url: string }>(endpoint, { ...base, action: "wp-send", id: draft.id })).wp_url);

  if (draft.wp_url) {
    return (
      <a href={draft.wp_url} target="_blank" rel="noopener noreferrer" className={btn}>
        <ExternalLink size={14} /> Abrir en WordPress
      </a>
    );
  }

  return (
    <>
      <button type="button" disabled={busy} onClick={() => (info ? attempt(send) : setOpen((x) => !x))} className={btn}>
        {busy ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} Enviar a WordPress
      </button>
      {info && (
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            attempt(async () => {
              await callAction(endpoint, { ...base, action: "wp-disconnect" });
              onInfo(null);
            })
          }
          className="px-1 text-xs text-zinc-500 hover:text-white"
        >
          Desconectar {info.site}
        </button>
      )}
      {open && !info && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            attempt(async () => {
              onInfo(await callAction<WordpressInfo>(endpoint, { ...base, action: "wp-connect", ...f }));
              setF({ url: "", user: "", password: "" });
              setOpen(false);
              await send();
            });
          }}
          className="basis-full rounded-xl border border-white/10 bg-white/[0.03] p-4"
        >
          <p className="text-sm font-semibold text-white">Conecta tu WordPress</p>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-zinc-400">
            En tu WordPress entra a Usuarios → Perfil → Contraseñas de aplicación, ponle “N3 GeoTool” y copia la que te dé. No es tu contraseña normal, y la borras ahí mismo cuando quieras. El artículo llega como borrador: tú lo publicas.
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            <label className="block">
              <span className="mb-1 block text-xs text-zinc-400">Dirección de tu sitio</span>
              <input value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="tuempresa.com" autoCapitalize="none" inputMode="url" className={`${field} w-full`} />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-zinc-400">Usuario</span>
              <input value={f.user} onChange={(e) => setF({ ...f, user: e.target.value })} autoCapitalize="none" autoComplete="off" className={`${field} w-full`} />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-zinc-400">Contraseña de aplicación</span>
              <input type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete="off" placeholder="xxxx xxxx xxxx xxxx" className={`${field} w-full font-mono`} />
            </label>
          </div>
          <button type="submit" disabled={busy || !f.url.trim() || !f.user.trim() || !f.password.trim()} className={`${primary} mt-3`}>
            {busy && <Loader2 size={14} className="animate-spin" />} Conectar y enviar
          </button>
        </form>
      )}
      {error && (
        <p role="alert" className="basis-full text-sm text-red-400 [overflow-wrap:anywhere]">
          {error}
        </p>
      )}
    </>
  );
}
