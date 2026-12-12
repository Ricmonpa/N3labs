"use client";

import { useState } from "react";
import { ENGINE_LABEL } from "@/lib/geo-visibility/report.ts";
import type { EngineId } from "@/lib/geo-visibility/types.ts";

const ENGINES: EngineId[] = ["gemini", "openai", "anthropic", "perplexity"];
export const field = "rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/25";
export const btn = "inline-flex items-center gap-1.5 rounded-lg border border-white/10 hover:border-white/25 text-zinc-200 text-sm px-3 py-1.5 disabled:opacity-50";
export const primary = "inline-flex items-center gap-2 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white text-sm font-semibold px-4 py-2";

export type KeyHints = Partial<Record<EngineId, string>>;

/** Con qué IA se trabaja y con qué llave: la guardada por el cliente o una que pega en ese momento. */
export function useEngineKey(hints: KeyHints) {
  const [engine, setEngine] = useState<EngineId>(ENGINES.find((e) => hints[e]) ?? "gemini");
  const [key, setKey] = useState("");
  return {
    engine,
    key,
    hint: hints[engine],
    ready: !!hints[engine] || !!key.trim(),
    body: { engine, key: key.trim() || undefined },
    pick: (e: EngineId) => {
      setEngine(e);
      setKey("");
    },
    setKey,
  };
}

export function EngineKeyFields({ value, label, purpose, disabled }: { value: ReturnType<typeof useEngineKey>; label: string; purpose: string; disabled: boolean }) {
  const { engine, key, hint } = value;
  return (
    <>
      <div className="flex flex-wrap items-end gap-2">
        <label className="block">
          <span className="block text-xs text-zinc-400 mb-1">{label}</span>
          <select value={engine} disabled={disabled} onChange={(e) => value.pick(e.target.value as EngineId)} className={`${field} [&>option]:bg-zinc-900`}>
            {ENGINES.map((e) => (
              <option key={e} value={e}>
                {ENGINE_LABEL[e]}
              </option>
            ))}
          </select>
        </label>
        {hint ? (
          <p className="py-2 text-sm text-emerald-400">
            Usa la llave guardada <span className="font-mono text-zinc-400">{hint}</span>
          </p>
        ) : (
          <label className="block flex-1 min-w-[14rem]">
            <span className="block text-xs text-zinc-400 mb-1">Llave de API de {ENGINE_LABEL[engine]}</span>
            <input type="password" autoComplete="off" spellCheck={false} value={key} disabled={disabled} onChange={(e) => value.setKey(e.target.value)} placeholder="Pega la llave" className={`${field} w-full font-mono`} />
          </label>
        )}
      </div>
      <p className="mt-2 text-xs text-zinc-500">
        Se cobra en la cuenta de esa llave.{!hint && ` La usamos solo para ${purpose} y no la guardamos.`}
      </p>
    </>
  );
}

const ERRORS: Record<string, string> = {
  invalid_key: "La llave no funcionó. Revisa que esté completa y activa.",
  no_keys: "Pega la llave de API de la IA que vas a usar.",
  not_found: "No lo encontramos. Recarga la página.",
  wp_https: "Tu WordPress tiene que abrir con https.",
  wp_unreachable: "No pudimos llegar a ese sitio. Revisa la dirección.",
  wp_redirect: "Esa dirección manda a otra. Escribe la dirección final de tu sitio:",
  wp_denied: "WordPress no aceptó el usuario o la contraseña de aplicación. También puede estar bloqueándola un plugin de seguridad.",
  wp_no_api: "Ese sitio no respondió como WordPress, o tiene apagada su API.",
  wp_role: "Ese usuario no puede crear entradas. Usa uno con rol de autor, editor o administrador.",
  wp_missing: "Conecta tu WordPress primero.",
  google_expired: "Google retiró el permiso. Desconecta y vuelve a conectar tu cuenta.",
  google_missing: "Conecta tu cuenta de Google primero.",
  google_failed: "Google no respondió bien.",
};
/** Errores donde el detalle le sirve al cliente. */
const DETAILED = new Set(["wp_redirect", "google_failed", "draft_failed"]);

/** Llama a una acción del espacio o del panel; si falla, lanza el motivo ya escrito para el cliente. */
export async function callAction<T>(endpoint: string, body: object): Promise<T> {
  const res = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as { error?: string; detail?: string };
  if (res.ok) return data as T;
  const known = ERRORS[data.error ?? ""];
  if (known) throw new Error(DETAILED.has(data.error!) && data.detail ? `${known} ${data.detail}` : known);
  throw new Error(`No se pudo completar. ${data.detail ?? "Intenta de nuevo."}`);
}
