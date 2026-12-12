import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import Logo from "@/components/Logo";
import RememberSpace from "@/components/demo/RememberSpace";
import SpaceBrandView from "@/components/demo/SpaceBrandView";
import { getSpaceBrand } from "@/lib/panel/space";
import { kickRun } from "@/lib/panel/worker";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export const metadata: Metadata = {
  title: "Tu marca · N3 GeoTool",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/** Una marca del espacio: su tablero, la tendencia y la medición mensual. */
export default async function SpaceBrandPage({ params, searchParams }: PageProps<"/geotool/[token]/[marca]">) {
  const { token, marca } = await params;
  const { m, google } = await searchParams;
  const detail = await getSpaceBrand(token, marca, typeof m === "string" ? m : undefined).catch(() => null);
  if (!detail) notFound();

  // Si quedó una medición a medias (el cliente cerró la página), la retoma.
  const live = detail.brand.runs.find((r) => r.status === "running");
  if (live) {
    const h = await headers();
    const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
    await kickRun(live.id, origin).catch(() => false);
  }

  return (
    <div className="min-h-screen bg-[#06060c] print:bg-white">
      <RememberSpace token={token} />
      <header className="border-b border-white/[0.06] print:hidden">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link href="/">
            <Logo size="sm" />
          </Link>
          <Link href={`/geotool/${token}`} className="inline-flex items-center gap-1.5 text-sm text-zinc-400 hover:text-white">
            <ArrowLeft size={15} /> Todas mis marcas
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 sm:px-6 py-8">
        <SpaceBrandView token={token} detail={detail} google={typeof google === "string" ? google : undefined} />
      </main>
    </div>
  );
}
