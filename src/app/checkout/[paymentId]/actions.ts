"use server"

import { randomUUID } from "node:crypto"
import { redirect } from "next/navigation"
import { db } from "@/lib/db"
import { fail, type ActionResult } from "@/lib/action"
import { processProviderEvent, signEvent, verifySignature, type ProviderEvent } from "@/lib/server/finance"

/**
 * Simulated provider: builds a signed webhook event and processes it through the same
 * verification path as /api/webhooks/payments (FIN-02 / FIN-05).
 */
export async function simulatePayment(paymentId: string, outcome: "succeeded" | "failed"): Promise<ActionResult> {
  const payment = await db.payment.findUnique({ where: { id: paymentId } })
  if (!payment || payment.method !== "CARD" || !payment.providerRef) return fail("Checkout not found.")
  if (payment.status === "SUCCEEDED" || payment.status === "REFUNDED" || payment.status === "PART_REFUNDED") {
    redirect(`/checkout/${paymentId}/complete`)
  }
  if (payment.checkoutExpiresAt && payment.checkoutExpiresAt < new Date()) {
    return fail("This checkout has expired and the seat has been released. Please start a new booking.")
  }
  const event: ProviderEvent = {
    id: `evt_${randomUUID().replace(/-/g, "")}`,
    type: outcome === "succeeded" ? "payment.succeeded" : "payment.failed",
    paymentRef: payment.providerRef,
    amountPence: payment.amountPence,
    currency: payment.currency,
    createdAt: new Date().toISOString(),
  }
  const body = JSON.stringify(event)
  const signature = signEvent(body)
  if (!verifySignature(body, signature)) return fail("Payment could not be verified.")
  try {
    await processProviderEvent(JSON.parse(body) as ProviderEvent)
  } catch (e) {
    return fail(e)
  }
  redirect(`/checkout/${paymentId}/complete`)
}
