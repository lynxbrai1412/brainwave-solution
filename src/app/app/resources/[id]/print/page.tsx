import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeftIcon, ShieldAlertIcon } from "lucide-react"
import { db } from "@/lib/db"
import { requireStaff } from "@/lib/server/auth"
import { Button } from "@/components/ui/button"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { SUBJECT_LABEL, YEAR_LABEL } from "@/lib/constants"
import { PRINTABLE_LICENCES } from "../../_lib"
import { PrintControls } from "./print-controls"

export const metadata = { title: "Print resource" }

export default async function PrintResourcePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ answers?: string; large?: string }>
}) {
  await requireStaff("OWNER", "INSTRUCTOR")
  const { id } = await params
  const sp = await searchParams
  const r = await db.resource.findUnique({ where: { id }, include: { objectives: { include: { objective: true } } } })
  if (!r) notFound()
  const printable = PRINTABLE_LICENCES.includes(r.licence ?? "")
  const includeAnswers = sp.answers === "1"
  const extraLarge = sp.large === "1"

  return (
    <div className="space-y-6">
      {/* Hide the app chrome when printing; learner sheet contains no other child data. */}
      <style>{`@media print { [data-slot=sidebar], [data-slot=sidebar-gap], header { display: none !important; } main { padding: 0 !important; max-width: none !important; } [data-slot=sidebar-inset] { margin: 0 !important; box-shadow: none !important; } .print-page { box-shadow: none !important; border: none !important; margin: 0 !important; } .page-break { break-before: page; } }`}</style>
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" size="sm" asChild className="-ml-2"><Link href={`/app/resources/${r.id}`}><ArrowLeftIcon /> Back to resource</Link></Button>
        {printable && <PrintControls includeAnswers={includeAnswers} extraLarge={extraLarge} hasAnswers={!!r.answerKey} />}
      </div>

      {!printable ? (
        <Alert variant="destructive" className="no-print">
          <ShieldAlertIcon />
          <AlertTitle>Printing restricted by licence</AlertTitle>
          <AlertDescription>
            This resource is {r.licence?.toLowerCase() ?? "unlicensed"}. Use the original licensed copy{r.pageRange ? ` (pages ${r.pageRange})` : ""} in the session.
          </AlertDescription>
        </Alert>
      ) : (
        <>
          <article
            className={`print-page mx-auto max-w-[210mm] rounded-xl border bg-white p-[14mm] text-black shadow-sm ${extraLarge ? "text-[20pt] leading-[1.9]" : "text-[15pt] leading-[1.8]"}`}
            style={{ fontFamily: "var(--font-geist-sans), Arial, sans-serif", letterSpacing: "0.01em" }}
          >
            <header className="mb-8 flex items-start justify-between gap-6 border-b-2 border-black pb-4">
              <div>
                <p className="text-[0.6em] font-semibold tracking-widest uppercase">Study Sprouts practice</p>
                <h1 className="text-[1.4em] font-bold leading-tight">{r.title}</h1>
                <p className="text-[0.65em]">{SUBJECT_LABEL[r.subject]} · {r.yearGroups.map((y) => YEAR_LABEL[y]).join(", ")}</p>
              </div>
              <div className="shrink-0 text-[0.7em]">
                <p>First name:</p>
                <div className="mt-2 h-8 w-48 border-b-2 border-black" />
                <p className="mt-3">Date:</p>
                <div className="mt-2 h-8 w-48 border-b-2 border-black" />
              </div>
            </header>
            {r.objectives.length > 0 && (
              <p className="mb-6 rounded-md border-2 border-black px-4 py-2 text-[0.75em]">
                <strong>I am learning to:</strong> {r.objectives.map((o) => o.objective.description).join("; ")}
              </p>
            )}
            <div className="whitespace-pre-wrap">{r.content || "Use with the session's practical activity."}</div>
            <div className="mt-10 space-y-6" aria-hidden="true">
              {[0, 1, 2].map((i) => <div key={i} className="h-10 border-b border-dashed border-black/60" />)}
            </div>
            <footer className="mt-10 text-[0.55em] text-black/70">Study Sprouts practice — not an official school test.</footer>
          </article>

          {includeAnswers && r.answerKey && (
            <article className="print-page page-break mx-auto max-w-[210mm] rounded-xl border bg-white p-[14mm] text-[13pt] leading-relaxed text-black shadow-sm">
              <h2 className="mb-1 text-xl font-bold">Answer key — tutor copy</h2>
              <p className="mb-6 text-sm">{r.title}</p>
              <div className="whitespace-pre-wrap">{r.answerKey}</div>
            </article>
          )}
        </>
      )}
    </div>
  )
}
