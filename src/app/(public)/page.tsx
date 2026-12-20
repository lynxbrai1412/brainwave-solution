export const dynamic = "force-dynamic"

import Link from "next/link"
import {
  ArrowRightIcon, BookOpenIcon, CalculatorIcon, CalendarCheckIcon, ClipboardListIcon, MapPinIcon,
  MessageSquareHeartIcon, PencilLineIcon, ShieldCheckIcon, SparklesIcon, UsersIcon, AudioLinesIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { Separator } from "@/components/ui/separator"
import { SeatMeter } from "@/components/app/seat-meter"
import { currentPrice } from "@/lib/server/pricing"
import { formatGBP } from "@/lib/format"

export const metadata = {
  title: "Small-group tuition in Rochester for Reception to Year 6",
}

const SUBJECTS = [
  { icon: AudioLinesIcon, name: "Phonics", text: "Systematic, step-by-step letter sounds, blending and segmenting — matched to what your child has been taught at school." },
  { icon: BookOpenIcon, name: "Reading", text: "Fluency, retrieval, inference and vocabulary, with books and texts chosen for your child's level." },
  { icon: CalculatorIcon, name: "Maths", text: "Number sense, place value, times tables, fractions and problem solving using hands-on resources." },
  { icon: PencilLineIcon, name: "English", text: "Sentences, punctuation, grammar, spelling and composition — writing with purpose and confidence." },
]

const STEPS = [
  { icon: CalendarCheckIcon, title: "Book a £10 trial", text: "Choose your child's year, subject and a time that suits. No obligation to continue." },
  { icon: ClipboardListIcon, title: "Gentle starting point", text: "During the trial we get to know your child with a low-pressure activity — never a test or a label." },
  { icon: UsersIcon, title: "Join a small group", text: "We suggest a suitable group of no more than four. You decide whether to enrol — nothing is automatic." },
  { icon: MessageSquareHeartIcon, title: "Weekly updates", text: "Every week you receive a short, personalised update: what they worked on, what went well, and a next step." },
]

const STAGES = [
  { stage: "Reception (EYFS)", points: ["Listening, rhyme and letter sounds", "Oral blending and segmenting", "Counting, subitising and number bonds within 10", "Mark making and letter formation"] },
  { stage: "Years 1–2 (KS1)", points: ["Systematic synthetic phonics and exception words", "Retrieval, sequencing and simple inference", "Place value, bonds to 20, 2/5/10 times tables", "Sentences, punctuation, expanded noun phrases"] },
  { stage: "Years 3–6 (KS2)", points: ["Inference with evidence, summarising, author's craft", "Times tables to 12×12, fractions, decimals, percentages, ratio", "Paragraphs, fronted adverbials, relative clauses, passive voice", "Planning, drafting, editing and proof-reading"] },
]

const FAQ = [
  { q: "How big are the groups?", a: "Never more than four children. The limit is built into our booking system, so a fifth seat simply cannot be booked." },
  { q: "What happens at the trial?", a: "Your child joins a relaxed 45-minute session. We look at where they are with a gentle activity, then suggest a group that fits. There is no pressure and no automatic sign-up." },
  { q: "How much does it cost?", a: "The trial is £10 per session. Regular sessions are charged per child per hour according to school year: Reception to Year 2 at the lower rate and Year 3 to Year 6 at the higher rate. The price is fixed when you book and shown before you confirm anything." },
  { q: "What if my child is working above or below their school year?", a: "We teach from where your child actually is. The price follows their school year, not the level they are working at." },
  { q: "Do you follow the school curriculum?", a: "Our objectives are aligned with the EYFS framework and the national curriculum for England, as supplementary tuition. We are not a replacement for school, and our practice activities are not official tests." },
  { q: "Who can collect my child?", a: "Only adults you have authorised in your family account. We will never release a child to an adult we cannot verify." },
  { q: "What if I need to cancel?", a: "Cancel at least 24 hours before a session and we add credit to your account for a make-up session. If we ever need to cancel, you receive full credit or a refund." },
]

export default async function HomePage() {
  const [trial, lower, upper] = await Promise.all([
    currentPrice("TRIAL"),
    currentPrice("LOWER_HOURLY"),
    currentPrice("UPPER_HOURLY"),
  ])

  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_70%_60%_at_80%_0%,oklch(0.9_0.06_150/.55),transparent),radial-gradient(ellipse_50%_50%_at_0%_100%,oklch(0.93_0.05_100/.6),transparent)] dark:opacity-25" />
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 sm:px-6 md:py-24 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="space-y-6">
            <Badge variant="outline" className="gap-1.5 border-primary/30 bg-primary/5 px-3 py-1 text-primary">
              <MapPinIcon className="size-3.5" /> Face-to-face in Rochester, Kent
            </Badge>
            <h1 className="font-display text-4xl font-semibold leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl">
              Small groups.<br />Big steps.<br /><span className="text-primary">Every child seen.</span>
            </h1>
            <p className="max-w-xl text-lg text-muted-foreground">
              Workbook-led Phonics, Reading, Maths and English for Reception to Year 6 — in groups of no more than four, with a personalised progress update every week.
            </p>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Button asChild size="lg" className="h-12 px-6 text-base">
                <Link href="/book-trial">Book a {formatGBP(trial.amountPence)} trial <ArrowRightIcon /></Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="h-12 px-6 text-base">
                <Link href="/enquire">Ask a question</Link>
              </Button>
            </div>
            <p className="text-sm text-muted-foreground">No obligation to continue · No automatic renewal</p>
          </div>

          <Card className="relative gap-4 border-primary/15 shadow-xl shadow-primary/5">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardDescription>Example group</CardDescription>
                <SeatMeter taken={3} />
              </div>
              <CardTitle className="text-xl">Monday Maths · Years 3–4</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <ol className="space-y-2.5 text-sm">
                {[
                  ["0–5 min", "Welcome, settle, register"],
                  ["5–12", "Quick-fire retrieval warm-up"],
                  ["12–22", "I do: model with fraction strips"],
                  ["22–35", "We do: guided practice"],
                  ["35–50", "You do: personalised workbook tasks"],
                  ["50–60", "Exit question, homework, safe collection"],
                ].map(([t, a]) => (
                  <li key={t} className="flex gap-3">
                    <span className="w-16 shrink-0 font-mono text-xs leading-5 text-muted-foreground">{t}</span>
                    <span>{a}</span>
                  </li>
                ))}
              </ol>
              <Separator />
              <p className="text-xs text-muted-foreground">Illustrative lesson structure. Pace adapts to age and attention, with movement and practical activities for younger children.</p>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Proposition */}
      <section className="border-y bg-card/60">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-10 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
          {[
            { icon: UsersIcon, t: "Never more than four", d: "Every group is capped at four children." },
            { icon: BookOpenIcon, t: "Workbook-led lessons", d: "Structured practice with hands-on resources." },
            { icon: SparklesIcon, t: "Reception to Year 6", d: "Four subjects, taught from where your child is." },
            { icon: ShieldCheckIcon, t: "Safe and calm", d: "Authorised collection only; clear safeguarding." },
          ].map((f) => (
            <div key={f.t} className="flex gap-3">
              <div className="rounded-xl bg-primary/10 p-2.5 text-primary h-fit"><f.icon className="size-5" /></div>
              <div>
                <p className="font-medium">{f.t}</p>
                <p className="text-sm text-muted-foreground">{f.d}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Subjects */}
      <section id="subjects" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-20 sm:px-6">
        <div className="mb-10 max-w-2xl space-y-2">
          <p className="text-sm font-medium uppercase tracking-wider text-primary">Subjects</p>
          <h2 className="font-display text-3xl font-semibold sm:text-4xl">Four subjects, one joined-up approach</h2>
          <p className="text-muted-foreground">Phonics is its own pathway within early reading, so progress in each area is tracked clearly and never double-counted.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {SUBJECTS.map((s) => (
            <Card key={s.name} className="gap-3 transition-colors hover:border-primary/40">
              <CardHeader>
                <div className="mb-2 w-fit rounded-xl bg-secondary p-2.5 text-secondary-foreground"><s.icon className="size-5" /></div>
                <CardTitle>{s.name}</CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-muted-foreground">{s.text}</CardContent>
            </Card>
          ))}
        </div>

        <div className="mt-12 grid gap-4 lg:grid-cols-3">
          {STAGES.map((st) => (
            <div key={st.stage} className="rounded-2xl border bg-card p-6">
              <p className="mb-3 font-semibold">{st.stage}</p>
              <ul className="space-y-2 text-sm text-muted-foreground">
                {st.points.map((p) => (
                  <li key={p} className="flex gap-2"><span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" />{p}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <p className="mt-4 text-xs text-muted-foreground">Aligned with the EYFS framework and the national curriculum for England as supplementary tuition. Practice tasks are Study Sprouts activities, not official school tests.</p>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="scroll-mt-20 bg-secondary/40">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <div className="mb-10 max-w-2xl space-y-2">
            <p className="text-sm font-medium uppercase tracking-wider text-primary">How it works</p>
            <h2 className="font-display text-3xl font-semibold sm:text-4xl">From first hello to weekly progress</h2>
          </div>
          <ol className="grid gap-6 md:grid-cols-4">
            {STEPS.map((s, i) => (
              <li key={s.title} className="relative space-y-3 rounded-2xl bg-background p-6 shadow-sm">
                <div className="flex items-center gap-3">
                  <span className="flex size-8 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">{i + 1}</span>
                  <s.icon className="size-5 text-primary" aria-hidden="true" />
                </div>
                <p className="font-semibold">{s.title}</p>
                <p className="text-sm text-muted-foreground">{s.text}</p>
              </li>
            ))}
          </ol>

          <div className="mt-12 grid items-center gap-8 lg:grid-cols-2">
            <div className="space-y-3">
              <h3 className="font-display text-2xl font-semibold">What a weekly update looks like</h3>
              <p className="text-muted-foreground">Short, specific and based only on what we actually observed. Each update is reviewed and approved by the tutor before it reaches you — and if something wasn&apos;t assessed, we say so.</p>
            </div>
            <Card className="gap-3 border-dashed">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base">Ava, Year 3 · Maths</CardTitle>
                  <Badge variant="secondary">Example</Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-sm leading-relaxed">
                <p>Attended Monday&apos;s maths session. She compared fractions with the same denominator independently in 4 of 5 examples and correctly explained her choice using fraction strips.</p>
                <p><span className="font-medium">Next:</span> practise locating sixths on a number line.</p>
                <p><span className="font-medium">At home:</span> try drawing and shading equal parts of a rectangle for five minutes.</p>
                <p className="text-xs text-muted-foreground">Fictional example. Tutor approved; not a school grade.</p>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      {/* Prices */}
      <section id="prices" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-20 sm:px-6">
        <div className="mb-10 max-w-2xl space-y-2">
          <p className="text-sm font-medium uppercase tracking-wider text-primary">Prices</p>
          <h2 className="font-display text-3xl font-semibold sm:text-4xl">Clear, simple pricing</h2>
          <p className="text-muted-foreground">Priced per child according to school year. You always see the total before you confirm.</p>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <Card className="gap-4 border-primary/40 ring-1 ring-primary/20">
            <CardHeader>
              <Badge className="w-fit">Start here</Badge>
              <CardTitle className="text-lg">Trial session</CardTitle>
              <CardDescription>Meet us, no strings attached</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <p><span className="text-4xl font-semibold tabular-nums">{formatGBP(trial.amountPence)}</span> <span className="text-muted-foreground">per session</span></p>
              <ul className="space-y-1.5 text-sm text-muted-foreground">
                <li>No obligation to continue</li>
                <li>No automatic renewal</li>
                <li>Gentle starting-point activity</li>
              </ul>
              <Button asChild className="w-full"><Link href="/book-trial">Book a trial</Link></Button>
            </CardContent>
          </Card>
          <Card className="gap-4">
            <CardHeader>
              <CardTitle className="text-lg">Reception – Year 2</CardTitle>
              <CardDescription>Phonics, Reading, Maths, English</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <p><span className="text-4xl font-semibold tabular-nums">{formatGBP(lower.amountPence)}</span> <span className="text-muted-foreground">per child per hour</span></p>
              <ul className="space-y-1.5 text-sm text-muted-foreground">
                <li>Groups of no more than four</li>
                <li>Play-based pace for Reception</li>
                <li>Weekly personalised update</li>
              </ul>
            </CardContent>
          </Card>
          <Card className="gap-4">
            <CardHeader>
              <CardTitle className="text-lg">Year 3 – Year 6</CardTitle>
              <CardDescription>Phonics support, Reading, Maths, English</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <p><span className="text-4xl font-semibold tabular-nums">{formatGBP(upper.amountPence)}</span> <span className="text-muted-foreground">per child per hour</span></p>
              <ul className="space-y-1.5 text-sm text-muted-foreground">
                <li>Groups of no more than four</li>
                <li>Workbook-led with personalised tasks</li>
                <li>Weekly personalised update</li>
              </ul>
            </CardContent>
          </Card>
        </div>
        <p className="mt-4 text-xs text-muted-foreground">The price band follows your child&apos;s school year, not the level they are working at. Prices are fixed at the time of booking.</p>
      </section>

      {/* FAQ */}
      <section id="faq" className="scroll-mt-20 border-t bg-card/50">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-20 sm:px-6 lg:grid-cols-[0.8fr_1.2fr]">
          <div className="space-y-2">
            <p className="text-sm font-medium uppercase tracking-wider text-primary">FAQ</p>
            <h2 className="font-display text-3xl font-semibold sm:text-4xl">Questions families ask</h2>
            <p className="text-muted-foreground">Can&apos;t see your question? <Link href="/enquire" className="font-medium text-primary underline-offset-4 hover:underline">Send us a message</Link>.</p>
          </div>
          <Accordion type="single" collapsible className="w-full">
            {FAQ.map((f, i) => (
              <AccordionItem key={f.q} value={`q${i}`}>
                <AccordionTrigger className="text-left text-base">{f.q}</AccordionTrigger>
                <AccordionContent className="text-muted-foreground">{f.a}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <div className="relative overflow-hidden rounded-3xl bg-primary px-6 py-14 text-center text-primary-foreground sm:px-12">
          <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,oklch(0.75_0.12_140/.5),transparent_50%),radial-gradient(circle_at_90%_90%,oklch(0.35_0.06_160/.6),transparent_55%)]" />
          <div className="relative mx-auto max-w-2xl space-y-5">
            <h2 className="font-display text-3xl font-semibold sm:text-4xl">Ready to see if we&apos;re a good fit?</h2>
            <p className="text-primary-foreground/85">Book a {formatGBP(trial.amountPence)} trial session. If it isn&apos;t right for your child, there&apos;s nothing more to pay.</p>
            <div className="flex flex-col justify-center gap-3 sm:flex-row">
              <Button asChild size="lg" variant="secondary" className="h-12 px-6 text-base"><Link href="/book-trial">Book a trial</Link></Button>
              <Button asChild size="lg" variant="ghost" className="h-12 px-6 text-base text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground"><Link href="/enquire">Make an enquiry</Link></Button>
            </div>
          </div>
        </div>
      </section>
    </>
  )
}
