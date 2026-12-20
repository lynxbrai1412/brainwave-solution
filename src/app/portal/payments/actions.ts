"use server"

import { randomUUID } from "node:crypto"
import { redirect } from "next/navigation"
import { revalidatePath } from "next/cache"
import { db } from "@/lib/db"
import { fail, type ActionResult } from "@/lib/action"
import { assertGuardian } from "@/lib/server/auth"
import { amountDue, applyCredit, createCheckout } from "@/lib/server/finance"
import { audit } from "@/lib/server/audit"
import { formatGBP } from "@/lib/format"

async function ownInvoice(guardianId: string, invoiceId: string) {
  const inv = await db.invoice.findFirst({ where: { id: invoiceId, guardianId } })
  if (!inv) throw new Error("Invoice not found")
  return inv
}

/** Start the hosted checkout for an invoice. Reuses an unexpired pending checkout (no duplicate charge). */
export async function startPaymentAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  let paymentId: string
  try {
    const user = await assertGuardian()
    const invoiceId = String(fd.get("invoiceId") ?? "")
    const inv = await ownInvoice(user.guardianId, invoiceId)
    if (inv.status === "VOID") return fail("This invoice has been voided.")
    const due = amountDue(inv)
    if (due <= 0) return fail("This invoice is already paid.")
    const pending = await db.payment.findFirst({
      where: {
        guardianId: user.guardianId,
        method: "CARD",
        status: { in: ["PENDING", "INITIATED"] },
        amountPence: due,
        checkoutExpiresAt: { gt: new Date() },
        allocations: { some: { invoiceId } },
      },
      orderBy: { createdAt: "desc" },
    })
    const payment =
      pending ?? (await createCheckout({ guardianId: user.guardianId, invoiceId, idempotencyKey: `checkout-${invoiceId}-${randomUUID()}` }))
    await audit({ actor: user, action: "payment.checkout_started", entityType: "Invoice", entityId: invoiceId, summary: `Checkout started for ${inv.number} (${formatGBP(due)})` })
    paymentId = payment.id
  } catch (e) {
    return fail(e)
  }
  redirect(`/checkout/${paymentId}`)
}

export async function applyCreditAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertGuardian()
    const invoiceId = String(fd.get("invoiceId") ?? "")
    await ownInvoice(user.guardianId, invoiceId)
    const applied = await applyCredit({ guardianId: user.guardianId, invoiceId, actor: user })
    revalidatePath("/portal/payments")
    return { ok: true, message: `${formatGBP(applied)} of account credit applied.` }
  } catch (e) {
    return fail(e)
  }
}
