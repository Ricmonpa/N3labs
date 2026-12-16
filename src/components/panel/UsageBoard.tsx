import { FEATURES, type ActivityRow, type UsageOverview } from "@/lib/panel/usage";

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Mexico_City" }) : "—";

const KIND: Record<ActivityRow["kind"], string> = {
  visita: "Entró",
  medicion: "Medición",
  chat: "N3 AI",
  articulo: "Artículo",
  wordpress: "WordPress",
  hechos: "Datos de la marca",
  google: "Google",
  mensual: "Medición mensual",
  error: "Error",
};

function Tile({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] px-4 py-3">
      <p className="text-2xl font-black tabular-nums text-white">{value.toLocaleString("es-MX")}</p>
      <p className="text-xs text-zinc-400">{label}</p>
      {hint && <p className="mt-0.5 text-[11px] text-zinc-600">{hint}</p>}
    </div>
  );
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const Num = ({ n }: { n: number }) => <span className={n ? "tabular-nums text-white" : "text-zinc-600"}>{n}</span>;

/** Quién usa el N3 GeoTool y cómo: para N3, como evidencia de uso. */
export default function UsageBoard({ usage }: { usage: UsageOverview }) {
  const { totals, clients, activity } = usage;
  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-xs font-semibold tracking-[0.18em] uppercase text-zinc-500">Uso del N3 GeoTool</h2>
        <p className="mt-1 text-xs text-zinc-500">
          Las preguntas a N3 AI y las visitas se anotan desde el 16 de diciembre de 2026; lo demás sale de lo que cada cliente tiene guardado.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Tile label="Clientes" value={totals.clients} hint={plural(totals.active7, "activo en 7 días", "activos en 7 días")} />
        <Tile label="Marcas" value={totals.brands} hint={plural(totals.withKeys, "cliente con llave guardada", "clientes con llave guardada")} />
        <Tile label="Mediciones" value={totals.runs} />
        <Tile label="Llamadas a IA con su llave" value={totals.aiCalls} hint={`${plural(totals.chats, "pregunta", "preguntas")} a N3 AI · ${plural(totals.articles, "artículo", "artículos")}`} />
      </div>

      {clients.length > 0 && (
        <div className="overflow-x-auto rounded-2xl border border-white/[0.07]">
          <table className="w-full min-w-[1080px] text-sm">
            <thead>
              <tr className="text-left text-xs text-zinc-500">
                <th className="px-4 py-2.5 font-medium">Cliente</th>
                <th className="px-4 py-2.5 font-medium">Marcas</th>
                <th className="px-4 py-2.5 font-medium">Llaves</th>
                <th className="px-3 py-2.5 text-right font-medium">Mediciones</th>
                <th className="px-3 py-2.5 text-right font-medium">N3 AI</th>
                <th className="px-3 py-2.5 text-right font-medium">Artículos</th>
                <th className="px-3 py-2.5 text-right font-medium">Llamadas IA</th>
                <th className="px-4 py-2.5 font-medium">Funciones</th>
                <th className="px-4 py-2.5 font-medium">Último uso</th>
              </tr>
            </thead>
            <tbody>
              {clients.map((c) => (
                <tr key={c.id} className="border-t border-white/[0.06] align-top">
                  <td className="px-4 py-2.5">
                    <span className="block text-white">{c.name}</span>
                    <a href={`mailto:${c.email}`} className="block text-xs text-zinc-400 hover:text-red-300">
                      {c.email}
                    </a>
                    <span className="block text-[11px] text-zinc-600">Desde {when(c.createdAt)}</span>
                  </td>
                  <td className="px-4 py-2.5 text-xs text-zinc-300">
                    {c.brands.length ? c.brands.map((b) => <span key={b.domain + b.name} className="block">{b.name || b.domain}</span>) : <span className="text-zinc-600">—</span>}
                  </td>
                  <td className="px-4 py-2.5 text-xs">
                    <span className="block text-zinc-300">{c.engines.length ? `Usó: ${c.engines.join(", ")}` : <span className="text-zinc-600">Sin usar</span>}</span>
                    {c.savedKeys.map((k) => (
                      <span key={k.engine + k.hint} className="block font-mono text-[11px] text-zinc-500">
                        {k.engine} · {k.hint}
                      </span>
                    ))}
                    {!c.savedKeys.length && <span className="block text-[11px] text-zinc-600">Ninguna guardada</span>}
                  </td>
                  <td className="px-3 py-2.5 text-right text-xs"><Num n={c.runs} /></td>
                  <td className="px-3 py-2.5 text-right text-xs"><Num n={c.chats} /></td>
                  <td className="px-3 py-2.5 text-right text-xs">
                    <Num n={c.articles} />
                    {c.wordpress > 0 && <span className="block text-[11px] text-zinc-500">{c.wordpress} a WordPress</span>}
                  </td>
                  <td className="px-3 py-2.5 text-right text-xs"><Num n={c.aiCalls} /></td>
                  <td className="px-4 py-2.5 text-xs">
                    <span className="font-semibold text-white">{c.features.length} de {FEATURES.length}</span>
                    <span className="mt-1 flex flex-wrap gap-1">
                      {FEATURES.map(([id, name]) => {
                        const on = c.features.includes(id);
                        return (
                          <span key={id} className={`rounded-full border px-1.5 py-px text-[10px] ${on ? "border-red-500/40 bg-red-500/10 text-red-200" : "border-white/[0.06] text-zinc-600"}`}>
                            {on ? "✓ " : ""}
                            {name}
                          </span>
                        );
                      })}
                    </span>
                    {c.errors > 0 && <span className="mt-1 block text-[11px] text-amber-400/80">{plural(c.errors, "error", "errores")}</span>}
                  </td>
                  <td className="px-4 py-2.5 text-xs whitespace-nowrap text-zinc-400">
                    {when(c.lastSeen)}
                    {c.visits > 0 && <span className="block text-[11px] text-zinc-600">{plural(c.visits, "visita", "visitas")}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <details className="rounded-2xl border border-white/[0.07]" open={activity.length > 0}>
        <summary className="cursor-pointer px-4 py-3 text-xs font-semibold text-zinc-300">Actividad reciente ({activity.length})</summary>
        {activity.length === 0 ? (
          <p className="px-4 pb-4 text-sm text-zinc-500">Todavía no hay actividad anotada.</p>
        ) : (
          <div className="max-h-[420px] overflow-auto border-t border-white/[0.06]">
            <table className="w-full min-w-[900px] text-xs">
              <tbody>
                {activity.map((a, i) => (
                  <tr key={i} className="border-t border-white/[0.04] align-top first:border-0">
                    <td className="px-4 py-2 whitespace-nowrap text-zinc-500">{when(a.at)}</td>
                    <td className="px-3 py-2 text-white">{a.client}</td>
                    <td className="px-3 py-2 text-zinc-400">{a.brand ?? ""}</td>
                    <td className={`px-3 py-2 whitespace-nowrap ${a.ok ? "text-zinc-200" : "text-amber-400"}`}>{KIND[a.kind] ?? a.kind}</td>
                    <td className="px-3 py-2 whitespace-nowrap font-mono text-[11px] text-zinc-500">
                      {[a.engine, a.key_source && `llave ${a.key_source}`, a.key_hint].filter(Boolean).join(" · ")}
                    </td>
                    <td className="px-4 py-2 text-zinc-400">{a.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </details>
    </section>
  );
}
