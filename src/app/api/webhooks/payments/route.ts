import { NextResponse } from "next/server"
import { processProviderEvent, verifySignature, type ProviderEvent } from "@/lib/server/finance"

const TYPES = new Set(["payment.pending", "payment.succeeded", "payment.failed", "payment.disputed", "payment.refunded"])

/** Payment provider webhook (FIN-02 / FIN-05 / INT-01). Signed, idempotent on provider event id. */
export async function POST(request: Request) {
  const body = await request.text()
  if (!verifySignature(body, request.headers.get("x-sprouts-signature"))) {
    return NextResponse.json({ error: "invalid_signature" }, { status: 400 })
  }
  let event: ProviderEvent
  try {
    event = JSON.parse(body) as ProviderEvent
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 })
  }
  if (!event?.id || !event.paymentRef || !TYPES.has(event.type) || typeof event.amountPence !== "number" || !event.currency) {
    return NextResponse.json({ error: "invalid_event" }, { status: 400 })
  }
  try {
    const result = await processProviderEvent(event)
    return NextResponse.json({ received: true, ...result })
  } catch (e) {
    console.error("[webhook] processing failed", e)
    // 500 → provider retries; processing is idempotent.
    return NextResponse.json({ error: "processing_failed" }, { status: 500 })
  }
}
