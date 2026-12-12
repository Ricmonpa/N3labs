import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import Gate from "@/components/panel/Gate";
import ProposalBuilder from "@/components/panel/ProposalBuilder";
import { scoreAnswers } from "@/lib/geo-visibility/answers.ts";
import { buildProposal } from "@/lib/geo-visibility/proposal.ts";
import { UUID } from "@/lib/panel/http";
import { isAudit } from "@/lib/panel/readability";
import { getRecords, getRun } from "@/lib/panel/store";

export const dynamic = "force-dynamic";
// El navegador usa este título como nombre del PDF.
export const metadata: Metadata = { title: "Propuesta GEO · N3 Thinktech", robots: { index: false, follow: false } };

async function ProposalPage({ id }: { id: string }) {
  const run = UUID.test(id) ? await getRun(id) : null;
  // Una corrida simulada trae números de mentira: nunca debe llegar a un prospecto.
  if (!run || run.simulated || run.status === "running" || !run.report?.responses.ok) notFound();
  const proposal = buildProposal(run.report, scoreAnswers(run.study, await getRecords(id)), isAudit(run.audit) ? run.audit : null);
  return (
    <div className="space-y-5">
      <Link href={`/panel/corridas/${id}`} className="inline-flex items-center gap-1.5 text-sm text-zinc-400 hover:text-white print:hidden">
        <ArrowLeft size={14} /> Volver a la medición
      </Link>
      <ProposalBuilder runId={id} proposal={proposal} measuredAt={new Date(run.created_at).toISOString()} />
    </div>
  );
}

export default async function Page({ params }: PageProps<"/panel/corridas/[id]/propuesta">) {
  const { id } = await params;
  return (
    <Gate>
      <ProposalPage id={id} />
    </Gate>
  );
}
