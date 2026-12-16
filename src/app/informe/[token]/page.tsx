import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Logo from "@/components/Logo";
import ReportView from "@/components/panel/ReportView";
import PrintButton from "@/components/panel/PrintButton";
import Readability from "@/components/geo/Readability";
import { auditLang, isAudit } from "@/lib/panel/readability";
import TrendChart from "@/components/panel/TrendChart";
import { getRunByToken, listTrend, previousRun } from "@/lib/panel/store";
import { cookies } from "next/headers";
import SharedChat from "@/components/panel/SharedChat";
import { SHARED_COOKIE, sharedChatState } from "@/lib/panel/shared-chat";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Informe de visibilidad en IA · N3",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function SharedReport({ params }: PageProps<"/informe/[token]">) {
  const { token } = await params;
  const run = await getRunByToken(token).catch(() => null);
  if (!run?.report?.responses.ok) notFound();
  // Solo lo medido hasta este informe: una medición posterior no cambia lo que ya se compartió.
  const visitor = (await cookies()).get(SHARED_COOKIE)?.value ?? null;
  const [previous, trend, chat] = await Promise.all([
    previousRun(run).catch(() => null),
    listTrend(run.study_id).then((t) => t.filter((p) => p.at <= run.created_at)).catch(() => []),
    sharedChatState(token, visitor).catch(() => null),
  ]);

  return (
    <div className="min-h-screen bg-[#06060c] print:bg-white">
      <header className="border-b border-white/[0.06] print:border-zinc-300">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link href="/">
            <Logo size="sm" />
          </Link>
          <PrintButton />
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 sm:px-6 py-8">
        <ReportView report={run.report} audience="client" previous={previous ?? undefined} />
        {trend.length > 1 && (
          <div className="mt-5">
            <TrendChart points={trend} brand={run.study.brand.name} />
          </div>
        )}
        {isAudit(run.audit) && (
          <section className="mt-10">
            <h2 className="mb-4 text-xs font-semibold tracking-[0.2em] uppercase text-red-500">¿Te pueden leer?</h2>
            <Readability report={run.audit} lang={auditLang(run.study)} />
          </section>
        )}
        {chat && <SharedChat token={token} brand={run.study.brand.name} initialRemaining={chat.remaining} />}
        <p className="mt-8 text-center text-xs text-zinc-500 print:hidden">
          Preparado por N3 Thinktech IA Laboratory ·{" "}
          <Link href="/#contacto" className="text-red-400 hover:text-red-300">
            Hablar con el equipo
          </Link>
        </p>
      </main>
    </div>
  );
}
