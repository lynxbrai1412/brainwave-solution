import Link from "next/link"
import { notFound } from "next/navigation"
import { CheckCircle2Icon, ClockIcon, RotateCcwIcon, XCircleIcon } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { Logo } from "@/components/brand/logo"
import { formatDate, formatGBP, formatTimeRange } from "@/lib/format"
import { loadCheckout } from "../data"

export const metadata = { title: "Booking status", robots: { index: false } }

export default async function CheckoutCompletePage({ params }: { params: Promise<{ paymentId: string }> }) {
  const { paymentId } = await params
  const c = await loadCheckout(paymentId)
  if (!c) notFound()

  const bookingConfirmed = c.booking && ["CONFIRMED", "COMPLETED"].includes(c.booking.status)
  const seatLost = (c.status === "REFUNDED" || c.status === "PART_REFUNDED") && !bookingConfirmed
  const succeeded = c.status === "SUCCEEDED" && bookingConfirmed
  const failed = c.status === "FAILED"
  const holdValid = !!c.expiresAt && c.expiresAt > new Date()
  const accountHref = c.hasAccount ? "/login?next=/portal" : "/register"

  return (
    <div className="min-h-svh bg-background">
      <header className="border-b">
        <div className="mx-auto flex h-16 max-w-2xl items-center px-4"><Link href="/"><Logo /></Link></div>
      </header>
      <main className="mx-auto max-w-2xl space-y-6 px-4 py-10">
        <Card>
          <CardHeader className="items-center text-center">
            {succeeded && <div className="mx-auto rounded-full bg-success/15 p-3 text-success"><CheckCircle2Icon className="size-8" /></div>}
            {failed && <div className="mx-auto rounded-full bg-destructive/10 p-3 text-destructive"><XCircleIcon className="size-8" /></div>}
            {seatLost && <div className="mx-auto rounded-full bg-warning/20 p-3 text-warning-foreground dark:text-warning"><RotateCcwIcon className="size-8" /></div>}
            {!succeeded && !failed && !seatLost && <div className="mx-auto rounded-full bg-muted p-3 text-muted-foreground"><ClockIcon className="size-8" /></div>}
            <CardTitle className="text-2xl">
              {succeeded ? "Your trial is booked" : failed ? "Payment not completed" : seatLost ? "Payment refunded" : "Payment processing"}
            </CardTitle>
            <CardDescription className="max-w-md">
              {succeeded && <>Thank you — we&apos;ve received {formatGBP(c.amountPence)} and {c.learnerFirstName}&apos;s seat is confirmed. A receipt is on its way to your email.</>}
              {failed && <>Your card was declined and no money was taken.{holdValid ? " Your seat is still held for a few more minutes." : " The seat hold has now ended."}</>}
              {seatLost && <>Your payment arrived after the seat hold ended and the session filled up, so we have refunded {formatGBP(c.refundedPence || c.amountPence)} in full. Please choose another time.</>}
              {!succeeded && !failed && !seatLost && <>We&apos;re waiting for confirmation from the payment provider. This page will show the result once it arrives.</>}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {c.booking?.occurrence && (
              <div className="rounded-xl border bg-muted/40 p-4 text-sm">
                <p className="font-medium">{c.description}</p>
                <p className="text-muted-foreground">{formatDate(c.booking.occurrence.startsAt)} · {formatTimeRange(c.booking.occurrence.startsAt, c.booking.occurrence.endsAt)}</p>
              </div>
            )}
            <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
              {failed && holdValid && <Button asChild size="lg"><Link href={`/checkout/${c.id}`}>Try payment again</Link></Button>}
              {(seatLost || (failed && !holdValid)) && <Button asChild size="lg"><Link href="/book-trial">Choose another time</Link></Button>}
              {succeeded && <Button asChild size="lg"><Link href={accountHref}>{c.hasAccount ? "Sign in to your portal" : "Create your family account"}</Link></Button>}
              {!succeeded && !failed && !seatLost && <Button asChild size="lg" variant="outline"><Link href={`/checkout/${c.id}/complete`}>Refresh status</Link></Button>}
            </div>
          </CardContent>
        </Card>

        {succeeded && (
          <Card>
            <CardHeader><CardTitle className="text-lg">What happens next</CardTitle></CardHeader>
            <CardContent className="space-y-4 text-sm">
              <ol className="space-y-3">
                <li className="flex gap-3"><span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">1</span>
                  <span>{c.hasAccount ? "Sign in" : <>Create your family account using <strong>{c.guardianEmail}</strong></>} to see the booking, receipt and any details we still need before the session.</span></li>
                <li className="flex gap-3"><span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">2</span>
                  <span>We&apos;ll email the full address and arrival information. Please arrive a few minutes early.</span></li>
                <li className="flex gap-3"><span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">3</span>
                  <span>After the trial we&apos;ll send a short summary and suggest a suitable group. You choose whether to enrol — nothing happens automatically.</span></li>
              </ol>
              <Separator />
              <div className="grid gap-4 sm:grid-cols-2">
                <div><p className="font-medium">What to bring</p><p className="text-muted-foreground">A water bottle and a pencil case if they have one. We provide all workbooks and resources.</p></div>
                <div><p className="font-medium">Collection</p><p className="text-muted-foreground">We only release children to adults you&apos;ve authorised. Add anyone else who may collect in your portal.</p></div>
              </div>
            </CardContent>
          </Card>
        )}
      </main>
    </div>
  )
}
