"use client"

import { useEffect, useState, useTransition } from "react"
import { CreditCardIcon, TimerIcon, XCircleIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Spinner } from "@/components/ui/spinner"
import { simulatePayment } from "./actions"

function useCountdown(expiresAt: string | null) {
  const [left, setLeft] = useState<number | null>(null)
  useEffect(() => {
    if (!expiresAt) return
    const tick = () => setLeft(Math.max(0, new Date(expiresAt).getTime() - Date.now()))
    tick()
    const t = setInterval(tick, 1000)
    return () => clearInterval(t)
  }, [expiresAt])
  return left
}

export function CheckoutActions({ paymentId, amountText, expiresAt }: { paymentId: string; amountText: string; expiresAt: string | null }) {
  const left = useCountdown(expiresAt)
  const [pending, start] = useTransition()
  const [which, setWhich] = useState<"succeeded" | "failed" | null>(null)
  const [error, setError] = useState<string | null>(null)
  const expired = left === 0

  const run = (o: "succeeded" | "failed") => {
    setWhich(o)
    setError(null)
    start(async () => {
      const res = await simulatePayment(paymentId, o)
      if (res && !res.ok) setError(res.error)
    })
  }

  const mm = left != null ? Math.floor(left / 60000) : null
  const ss = left != null ? Math.floor((left % 60000) / 1000) : null

  return (
    <div className="space-y-4">
      {left != null && (
        <div
          className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm ${expired ? "bg-destructive/10 text-destructive" : "bg-muted text-muted-foreground"}`}
          role="timer"
          aria-live="off"
        >
          <TimerIcon className="size-4" />
          {expired ? "Seat hold expired" : <>Seat held for <span className="font-mono font-medium tabular-nums text-foreground">{mm}:{String(ss).padStart(2, "0")}</span></>}
        </div>
      )}
      {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
      <Button size="lg" className="h-12 w-full text-base" onClick={() => run("succeeded")} disabled={pending || expired}>
        {pending && which === "succeeded" ? <><Spinner /> Processing payment…</> : <><CreditCardIcon /> Pay {amountText} (test success)</>}
      </Button>
      <Button variant="outline" className="w-full" onClick={() => run("failed")} disabled={pending || expired}>
        {pending && which === "failed" ? <><Spinner /> Processing…</> : <><XCircleIcon /> Simulate declined card</>}
      </Button>
    </div>
  )
}
