"use client";

import { useEffect, useState } from "react";
import { Printer } from "lucide-react";
import { list, type Proposal } from "@/lib/geo-visibility/proposal.ts";
import type { Rate } from "@/lib/geo-visibility/report.ts";
import { cardClass, inputClass, labelClass, primaryButton } from "./api";

type Form = { client: string; scope: string; price: string; terms: string; evidence: string; skipped: string[] };
type Sender = { name: string; contact: string };

const SENDER_KEY = "n3-propuesta-firma";
const pct = (r: Rate) => `${Math.round(r.rate * 100)}%`;
const longDate = (iso: string) => new Date(iso).toLocaleDateString("es-MX", { dateStyle: "long", timeZone: "America/Mexico_City" });

function read<T>(key: string): Partial<T> {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "{}") ?? {};
  } catch {
    return {};
  }
}

function Bar({ value, brand }: { value: Rate; brand?: boolean }) {
  return (
    <span className="block h-2.5 w-full bg-zinc-100 rounded-sm">
      <span className={`block h-full rounded-sm ${brand ? "bg-red-600" : "bg-zinc-400"}`} style={{ width: `${Math.round(value.rate * 100)}%` }} />
    </span>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-9">
      <h2 className="text-xl font-bold text-zinc-900 break-after-avoid">{title}</h2>
      {children}
    </section>
  );
}

export default function ProposalBuilder({ runId, proposal: p, measuredAt }: { runId: string; proposal: Proposal; measuredAt: string }) {
  const formKey = `n3-propuesta-${runId}`;
  const [form, setForm] = useState<Form>({ client: "", scope: "", price: "", terms: "", evidence: p.evidence[0]?.id ?? "", skipped: [] });
  const [sender, setSender] = useState<Sender>({ name: "", contact: "" });
  const [loaded, setLoaded] = useState(false);

  // El borrador vive en este navegador: se puede cerrar y seguir después.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage solo existe en el navegador
    setForm((f) => ({ ...f, ...read<Form>(formKey) }));
    setSender((s) => ({ ...s, ...read<Sender>(SENDER_KEY) }));
    setLoaded(true);
  }, [formKey]);
  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(formKey, JSON.stringify(form));
      localStorage.setItem(SENDER_KEY, JSON.stringify(sender));
    } catch {
      /* Sin almacenamiento, la propuesta funciona igual; solo no se guarda el borrador. */
    }
  }, [loaded, formKey, form, sender]);

  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));
  const evidence = p.evidence.find((e) => e.id === form.evidence) ?? p.evidence[0];
  const actions = p.actions.filter((a) => !form.skipped.includes(a.title));
  const gaps = p.topics.slice(0, 5);
  const leader = p.ranking.find((r) => !r.isBrand);
  const missing = [!form.client.trim() && "el prospecto", !form.price.trim() && "el precio", !sender.name.trim() && "quién firma"].filter(Boolean);

  return (
    <div className="grid gap-6 lg:grid-cols-[320px_1fr] print:block">
      <style>{`@media print { @page { size: letter; margin: 16mm; } body { background: #fff !important; } }`}</style>

      <aside className={`${cardClass} space-y-4 self-start lg:sticky lg:top-20 print:hidden`}>
        <h1 className="text-lg font-bold text-white">Propuesta para {p.brand}</h1>
        <label className="block">
          <span className={labelClass}>¿Para quién es?</span>
          <input className={inputClass} value={form.client} onChange={(e) => set({ client: e.target.value })} placeholder="Nombre y puesto" />
        </label>
        <label className="block">
          <span className={labelClass}>Qué incluye</span>
          <textarea className={inputClass} rows={4} value={form.scope} onChange={(e) => set({ scope: e.target.value })} placeholder="Un punto por línea" />
        </label>
        <label className="block">
          <span className={labelClass}>Precio</span>
          <input className={inputClass} value={form.price} onChange={(e) => set({ price: e.target.value })} placeholder="Como quieras que aparezca, con moneda" />
        </label>
        <label className="block">
          <span className={labelClass}>Condiciones (opcional)</span>
          <input className={inputClass} value={form.terms} onChange={(e) => set({ terms: e.target.value })} placeholder="Vigencia, IVA, forma de pago" />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className={labelClass}>Firma</span>
            <input className={inputClass} value={sender.name} onChange={(e) => setSender((s) => ({ ...s, name: e.target.value }))} placeholder="Tu nombre" />
          </label>
          <label className="block">
            <span className={labelClass}>Contacto</span>
            <input className={inputClass} value={sender.contact} onChange={(e) => setSender((s) => ({ ...s, contact: e.target.value }))} placeholder="Correo o teléfono" />
          </label>
        </div>
        {p.evidence.length > 1 && (
          <label className="block">
            <span className={labelClass}>Respuesta que se muestra</span>
            <select className={`${inputClass} [&>option]:bg-zinc-900`} value={evidence?.id} onChange={(e) => set({ evidence: e.target.value })}>
              {p.evidence.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.engine}: {e.prompt}
                </option>
              ))}
            </select>
          </label>
        )}
        <fieldset>
          <legend className={labelClass}>Qué haríamos</legend>
          {p.actions.map((a) => (
            <label key={a.title} className="flex items-start gap-2 py-1 text-sm text-zinc-300">
              <input
                type="checkbox"
                className="mt-1 accent-red-600"
                checked={!form.skipped.includes(a.title)}
                onChange={(e) => set({ skipped: e.target.checked ? form.skipped.filter((t) => t !== a.title) : [...form.skipped, a.title] })}
              />
              {a.title}
            </label>
          ))}
        </fieldset>
        <button type="button" onClick={() => window.print()} className={`${primaryButton} w-full`}>
          <Printer size={15} /> Guardar PDF
        </button>
        {missing.length > 0 && <p className="text-xs text-amber-300">Falta {list(missing as string[])}. Lo vacío no sale en el PDF.</p>}
      </aside>

      <article
        className="min-w-0 rounded-2xl bg-white text-zinc-700 p-6 sm:p-12 text-[15px] leading-relaxed print:p-0 print:rounded-none print:text-[11pt]"
        style={{ printColorAdjust: "exact", WebkitPrintColorAdjust: "exact" }}
      >
        <div className="flex items-baseline justify-between gap-4 border-b border-zinc-200 pb-4">
          <p className="font-black text-zinc-900 tracking-tight">N3 Thinktech</p>
          <p className="text-sm text-zinc-500">Propuesta de visibilidad en IA</p>
        </div>

        <h1 className="mt-8 text-3xl sm:text-4xl font-black text-zinc-900 leading-tight text-balance">
          {p.mine.hits === 0
            ? `La IA no menciona a ${p.brand} si no preguntan por su nombre`
            : `La IA menciona a ${p.brand} en ${pct(p.mine)} de las respuestas`}
        </h1>
        {form.client.trim() && <p className="mt-3 text-zinc-500">Preparada para {form.client.trim()}</p>}

        <Section title="Cómo estás hoy">
          <p className="mt-2">
            Le hicimos a {p.engines} preguntas que haría un cliente que todavía no conoce tu marca. {p.brand} apareció en {p.mine.hits} de {p.answers}{" "}
            respuestas
            {leader && leader.rate.rate > p.mine.rate ? `; ${leader.name}, en ${leader.rate.hits}` : ""}. Quedó en el lugar {p.rank} de {p.ranking.length}
            {p.tiedWith.length ? `, en empate estadístico con ${list(p.tiedWith)}` : ""}.
          </p>
          <ul className="mt-4 space-y-2 break-inside-avoid">
            {p.ranking.map((r) => (
              <li key={r.name} className="grid grid-cols-[minmax(6rem,10rem)_1fr_3rem] items-center gap-3 text-sm">
                <span className={r.isBrand ? "font-bold text-zinc-900" : ""}>{r.name}</span>
                <Bar value={r.rate} brand={r.isBrand} />
                <span className={`text-right tabular-nums ${r.isBrand ? "font-bold text-red-700" : ""}`}>{pct(r.rate)}</span>
              </li>
            ))}
          </ul>
        </Section>

        {gaps.length > 0 && (
          <Section title="Dónde pierdes">
            <table className="mt-3 w-full text-sm break-inside-avoid">
              <thead>
                <tr className="border-b border-zinc-300 text-left text-zinc-500">
                  <th className="py-2 pr-3 font-medium">{p.topicsAre === "topic" ? "Tema" : "Tipo de pregunta"}</th>
                  <th className="py-2 pr-3 font-medium text-right">Tú</th>
                  <th className="py-2 font-medium text-right">Quien más aparece</th>
                </tr>
              </thead>
              <tbody>
                {gaps.map((t) => (
                  <tr key={t.label} className="border-b border-zinc-100">
                    <td className="py-2 pr-3 text-zinc-900">
                      {t.label}
                      {!t.clear && <span className="text-zinc-500"> *</span>}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums font-bold text-red-700">{pct(t.mine)}</td>
                    <td className="py-2 text-right tabular-nums">
                      {t.leader} {pct(t.best)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {gaps.some((t) => !t.clear) && <p className="mt-2 text-xs text-zinc-500">* Diferencia dentro del margen de error de la muestra.</p>}
          </Section>
        )}

        {evidence && (
          <Section title="Esto contesta la IA">
            <div className="break-inside-avoid">
              <p className="mt-3 ml-auto w-fit max-w-[85%] rounded-2xl bg-zinc-100 px-4 py-2 text-zinc-900">{evidence.prompt}</p>
              <p className="mt-3 whitespace-pre-line text-sm">{evidence.excerpt}</p>
              <p className="mt-3 text-xs text-zinc-500">
                Extracto textual de {evidence.engine}. La respuesta completa menciona a {list(evidence.competitors)}. No menciona a {p.brand}.
              </p>
            </div>
          </Section>
        )}

        {actions.length > 0 && (
          <Section title="Qué haríamos">
            <ol className="mt-3 space-y-4">
              {actions.map((a, i) => (
                <li key={a.title} className="grid grid-cols-[1.5rem_1fr] break-inside-avoid">
                  <span className="font-bold text-red-700 tabular-nums">{i + 1}</span>
                  <div>
                    <h3 className="font-bold text-zinc-900">{a.title}</h3>
                    <p className="[overflow-wrap:anywhere]">{a.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </Section>
        )}

        {(form.scope.trim() || form.price.trim()) && (
          <Section title="Inversión">
            <div className="break-inside-avoid">
              {form.scope.trim() && (
                <ul className="mt-3 list-disc pl-5 space-y-1">
                  {form.scope.split("\n").filter((l) => l.trim()).map((l, i) => (
                    <li key={i}>{l.trim()}</li>
                  ))}
                </ul>
              )}
              {form.price.trim() && <p className="mt-4 text-2xl font-black text-zinc-900">{form.price.trim()}</p>}
              {form.terms.trim() && <p className="mt-1 text-sm text-zinc-500">{form.terms.trim()}</p>}
            </div>
          </Section>
        )}

        {(sender.name.trim() || sender.contact.trim()) && (
          <p className="mt-9 break-inside-avoid">
            <strong className="text-zinc-900">{sender.name.trim()}</strong>
            <br />
            N3 Thinktech{sender.contact.trim() && ` · ${sender.contact.trim()}`}
          </p>
        )}

        <p className="mt-9 border-t border-zinc-200 pt-4 text-xs text-zinc-500 break-inside-avoid">
          Medición del {longDate(measuredAt)}: {p.prompts} preguntas, {p.runsPerPrompt} {p.runsPerPrompt === 1 ? "vez" : "veces"} cada una, en {p.engines}. Los
          porcentajes usan las {p.answers} respuestas a preguntas que no nombran a la marca. Con esta muestra, la visibilidad de {p.brand} está entre{" "}
          {Math.round(p.mine.low * 100)}% y {Math.round(p.mine.high * 100)}%. Las respuestas de la IA cambian con el tiempo.
        </p>
      </article>
    </div>
  );
}
