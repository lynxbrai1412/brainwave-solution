import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { LockIcon, ShieldCheckIcon } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Separator } from "@/components/ui/separator"
import { Button } from "@/components/ui/button"
import { SproutMark } from "@/components/brand/logo"
import { formatDate, formatGBP, formatTimeRange } from "@/lib/format"
import { loadCheckout } from "./data"
import { CheckoutActions } from "./checkout-client"

export const metadata = { title: "Secure checkout", robots: { index: false } }

export default async function CheckoutPage({ params }: { params: Promise<{ paymentId: string }> }) {
  const { paymentId } = await params
  const c = await loadCheckout(paymentId)
  if (!c) notFound()
  if (["SUCCEEDED", "REFUNDED", "PART_REFUNDED", "DISPUTED"].includes(c.status)) redirect(`/checkout/${c.id}/complete`)
  const expired = !!c.expiresAt && c.expiresAt < new Date()

  return (
    <div className="min-h-svh bg-[oklch(0.97_0.005_250)] dark:bg-[oklch(0.17_0.01_250)]">
      <div className="border-b bg-background">
        <div className="mx-auto flex h-14 max-w-lg items-center justify-between px-4">
          <span className="flex items-center gap-2 text-sm font-semibold"><LockIcon className="size-4 text-info" /> Secure checkout</span>
          <Badge variant="outline" className="border-warning/50 bg-warning/15 text-warning-foreground dark:text-warning">Test mode</Badge>
        </div>
      </div>
      <main className="mx-auto max-w-lg space-y-4 px-4 py-8">
        <p className="text-center text-xs text-muted-foreground">Simulated payment provider — no real money is taken.</p>
        <Card>
          <CardHeader className="gap-3">
            <div className="flex items-center gap-3">
              <SproutMark className="size-10" />
              <div>
                <CardDescription>Pay</CardDescription>
                <CardTitle>Study Sprouts Tutoring</CardTitle>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="flex items-end justify-between">
              <div className="space-y-1 text-sm">
                <p className="font-medium">{c.learnerFirstName ? `Trial session for ${c.learnerFirstName}` : "Study Sprouts tuition"}</p>
                {c.booking?.occurrence && (
                  <p className="text-muted-foreground">{formatDate(c.booking.occurrence.startsAt)} · {formatTimeRange(c.booking.occurrence.startsAt, c.booking.occurrence.endsAt)}</p>
                )}
                {c.invoiceNumber && <p className="text-xs text-muted-foreground">Invoice {c.invoiceNumber}</p>}
              </div>
              <p className="text-3xl font-semibold tabular-nums">{formatGBP(c.amountPence)}</p>
            </div>
            <Separator />
            {c.status === "FAILED" && !expired && (
              <Alert variant="destructive">
                <AlertTitle>Your last payment attempt was declined</AlertTitle>
                <AlertDescription>No money was taken. You can try again while your seat is still held.</AlertDescription>
              </Alert>
            )}
            {expired ? (
              <div className="space-y-3">
                <Alert>
                  <AlertTitle>This checkout has expired</AlertTitle>
                  <AlertDescription>The seat hold has ended and the seat has been released. Nothing was charged.</AlertDescription>
                </Alert>
                <Button asChild className="w-full"><Link href="/book-trial">Choose a session again</Link></Button>
              </div>
            ) : (
              <CheckoutActions paymentId={c.id} amountText={formatGBP(c.amountPence)} expiresAt={c.expiresAt?.toISOString() ?? null} />
            )}
          </CardContent>
        </Card>
        <div className="flex gap-3 rounded-xl border bg-background p-4 text-xs text-muted-foreground">
          <ShieldCheckIcon className="size-4 shrink-0 text-info" />
          <p>In the live service, payment happens on an established provider&apos;s hosted page. Card details are entered there and never reach or are stored by Study Sprouts. This test page collects no card details.</p>
        </div>
        <p className="text-center text-xs text-muted-foreground">Reference {c.providerRef}</p>
      </main>
    </div>
  )
}
