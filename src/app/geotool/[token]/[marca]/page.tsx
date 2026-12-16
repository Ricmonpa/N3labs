import type { Metadata } from "next";
import { headers } from "next/headers";
import { after } from "next/server";
import { notFound } from "next/navigation";
import RememberSpace from "@/components/demo/RememberSpace";
import SpaceBrandView from "@/components/demo/SpaceBrandView";
import { getSpaceBrand, getSpaceRow } from "@/lib/panel/space";
import { logVisit } from "@/lib/panel/usage";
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
  after(async () => {
    const space = await getSpaceRow(token).catch(() => null);
    if (space) await logVisit(space.id, marca);
  });

  // Si quedó una medición a medias (el cliente cerró la página), la retoma.
  const live = detail.brand.runs.find((r) => r.status === "running");
  if (live) {
    const h = await headers();
    const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
    await kickRun(live.id, origin).catch(() => false);
  }

  return (
    <div className="bg-[#06060c] print:bg-white">
      <RememberSpace token={token} />
      <SpaceBrandView token={token} detail={detail} google={typeof google === "string" ? google : undefined} />
    </div>
  );
}
