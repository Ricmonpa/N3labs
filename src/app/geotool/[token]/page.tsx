import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, CalendarClock, Loader2, Plus } from "lucide-react";
import Logo from "@/components/Logo";
import RememberSpace from "@/components/demo/RememberSpace";
import { getSpace, type SpaceBrand } from "@/lib/panel/space";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Tu espacio · N3 GeoTool",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

const date = (iso: string) => new Date(iso).toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric" });
const pct = (x: number) => `${Math.round(x * 100)}%`;

/** Espacio de un cliente: sus marcas, la última visibilidad de cada una y si se mide sola cada mes. */
export default async function SpacePage({ params }: PageProps<"/geotool/[token]">) {
  const { token } = await params;
  const space = await getSpace(token).catch(() => null);
  if (!space) notFound();

  return (
    <div className="min-h-screen bg-[#06060c]">
      <RememberSpace token={token} />
      <header className="border-b border-white/[0.06]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link href="/">
            <Logo size="sm" />
          </Link>
          <Link
            href="/scan-geo?modo=llave"
            className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm font-semibold px-4 py-2"
          >
            <Plus size={15} /> Medir una marca
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6 py-10">
        <p className="text-[11px] font-semibold tracking-[0.18em] uppercase text-red-500">N3 GeoTool · Tu espacio</p>
        <h1 className="mt-1 text-3xl sm:text-4xl font-black text-white">{space.name}</h1>
        <p className="mt-2 max-w-2xl text-sm text-zinc-400">
          Tus marcas y cómo las recomiendan las IAs con el tiempo. Esta liga es tu acceso: guárdala y no la compartas con quien no deba ver tus datos.
        </p>

        {space.brands.length === 0 ? (
          <div className="mt-10 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-8 text-center">
            <p className="text-zinc-300">Aún no hay marcas en tu espacio.</p>
            <Link href="/scan-geo?modo=llave" className="mt-4 inline-flex items-center gap-1.5 text-red-400 hover:text-red-300 text-sm font-semibold">
              Medir la primera <ArrowRight size={14} />
            </Link>
          </div>
        ) : (
          <ul className="mt-8 grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {space.brands.map((b) => (
              <li key={b.id}>
                <BrandCard token={token} brand={b} />
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}

function BrandCard({ token, brand: b }: { token: string; brand: SpaceBrand }) {
  const done = b.runs.filter((r) => r.status === "done" && r.visibility !== null);
  const [last, prev] = done;
  const running = b.runs.find((r) => r.status === "running");
  const delta = last && prev ? Math.round((last.visibility! - prev.visibility!) * 100) : null;

  return (
    <Link
      href={`/geotool/${token}/${b.id}`}
      className="group block h-full rounded-2xl border border-white/[0.07] bg-white/[0.02] p-5 hover:border-red-500/40 hover:bg-white/[0.04] transition-colors"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-bold text-white truncate">{b.name}</p>
          <p className="font-mono text-xs text-zinc-500 truncate">
            {b.domain} · {b.country}
          </p>
        </div>
        <ArrowRight size={16} className="shrink-0 text-zinc-600 group-hover:text-red-400" />
      </div>

      <div className="mt-5 flex items-end gap-3">
        <span className="text-4xl font-black text-white tabular-nums">{last ? pct(last.visibility!) : "—"}</span>
        {delta !== null && (
          <span className={`mb-1.5 text-sm tabular-nums ${delta > 0 ? "text-emerald-400" : delta < 0 ? "text-red-400" : "text-zinc-400"}`}>
            {delta > 0 ? "▲ +" : delta < 0 ? "▼ " : "= "}
            {delta} pts
          </span>
        )}
      </div>
      <p className="text-xs text-zinc-500">Visibilidad en preguntas que no la nombran</p>

      <div className="mt-4 space-y-1.5 text-xs">
        {running && (
          <p className="flex items-center gap-1.5 text-amber-300">
            <Loader2 size={12} className="animate-spin" /> Midiendo: {running.answered} de {running.total} respuestas
          </p>
        )}
        <p className="text-zinc-400">
          {done.length} {done.length === 1 ? "medición" : "mediciones"}
          {last ? ` · última ${date(last.at)}` : ""}
        </p>
        <p className={`flex items-center gap-1.5 ${b.tracking ? "text-emerald-400" : "text-zinc-500"}`}>
          <CalendarClock size={12} /> {b.tracking ? "Se mide sola cada mes" : "Medición mensual apagada"}
        </p>
      </div>
    </Link>
  );
}
