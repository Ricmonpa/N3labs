import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import Gate from "@/components/panel/Gate";
import RunConsole from "@/components/panel/RunConsole";
import ReportView from "@/components/panel/ReportView";
import AnswersExplorer from "@/components/panel/AnswersExplorer";
import RunReadability from "@/components/panel/RunReadability";
import { auditLang } from "@/lib/panel/readability";
import Articles from "@/components/demo/Articles";
import { articleQuestions } from "@/lib/geo-visibility/article.ts";
import { listDrafts } from "@/lib/panel/drafts";
import { UUID } from "@/lib/panel/http";
import { getRun, previousRun, progress, studyKeyHints } from "@/lib/panel/store";

export const dynamic = "force-dynamic";

async function RunPage({ id }: { id: string }) {
  const run = UUID.test(id) ? await getRun(id) : null;
  if (!run) notFound();
  const [{ answered, failed, errors }, previous, drafts, hints] = await Promise.all([progress(id), previousRun(run), listDrafts(run.study_id), studyKeyHints(run.study_id)]);
  const report = run.report?.responses.ok ? run.report : null;
  const date = new Date(run.created_at).toISOString().slice(0, 10);
  const fileName = `${run.study.name}-${date}`.replace(/[^\p{L}\p{N}-]+/gu, "-");

  return (
    <div className="space-y-5">
      <Link href={`/panel/estudios/${run.study_id}`} className="inline-flex items-center gap-1.5 text-sm text-zinc-400 hover:text-white print:hidden">
        <ArrowLeft size={14} /> {run.study.name}
      </Link>
      <RunConsole
        key={run.status}
        runId={id}
        studyId={run.study_id}
        initial={{ status: run.status, total: run.total, answered, failed, errors }}
        shareToken={run.share_token}
        report={report}
        fileName={fileName}
      />
      <h2 className="pt-2 text-xs font-semibold tracking-[0.2em] uppercase text-red-500">¿Te recomiendan?</h2>
      {report ? (
        <ReportView report={report} previous={previous ?? undefined} />
      ) : (
        run.status !== "running" && <p className="text-sm text-zinc-400">Esta corrida no tiene respuestas válidas todavía, así que no hay informe.</p>
      )}
      {answered > 0 && (
        <AnswersExplorer
          runId={id}
          prompts={run.study.prompts}
          brandTerms={[run.study.brand.name, ...(run.study.brand.aliases ?? [])]}
        />
      )}
      {report && !report.simulated && (
        <div className="print:hidden">
          <Articles endpoint={`/api/panel/studies/${run.study_id}/drafts`} runId={id} questions={articleQuestions(report)} hints={hints} initial={drafts} />
        </div>
      )}
      <h2 className="pt-6 text-xs font-semibold tracking-[0.2em] uppercase text-red-500">¿Te pueden leer?</h2>
      <RunReadability audit={run.audit} lang={auditLang(run.study)} startedAt={run.created_at} />
    </div>
  );
}

export default async function Page({ params }: PageProps<"/panel/corridas/[id]">) {
  const { id } = await params;
  return (
    <Gate>
      <RunPage id={id} />
    </Gate>
  );
}
