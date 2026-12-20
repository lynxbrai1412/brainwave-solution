import "server-only"
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto"
import { db, type Tx } from "@/lib/db"
import type { PaymentStatus } from "@/generated/prisma/enums"
import { formatGBP } from "@/lib/format"
import { confirmHeldBooking } from "./booking"
import { enqueueMessage } from "./outbox"
import { getSettings } from "./settings"
import { audit } from "./audit"
import type { CurrentUser } from "./auth"

// ───────────── Numbering ─────────────

async function nextNumber(tx: Tx, seq: "invoice_number_seq" | "credit_note_seq", prefix: string) {
  const rows = await tx.$queryRawUnsafe<{ n: bigint }[]>(`SELECT nextval('${seq}') AS n`)
  const n = Number(rows[0]!.n)
  return `${prefix}-${new Date().getFullYear()}-${String(n).padStart(5, "0")}`
}

// ───────────── Invoices ─────────────

export type LineInput = {
  description: string
  unitPence: number
  quantity?: number
  discountPence?: number
  bookingId?: string | null
  serviceDate?: Date | null
}

export async function createInvoice(
  tx: Tx,
  opts: { guardianId: string; lines: LineInput[]; issue?: boolean; notes?: string; dueDays?: number },
) {
  const dueDays = opts.dueDays ?? (await getSettings()).invoiceDueDays
  const lines = opts.lines.map((l) => {
    const qty = l.quantity ?? 1
    const gross = Math.round(l.unitPence * qty)
    const discount = l.discountPence ?? 0
    return { ...l, quantity: qty, discountPence: discount, totalPence: gross - discount }
  })
  const subtotal = lines.reduce((s, l) => s + Math.round(l.unitPence * l.quantity), 0)
  const discount = lines.reduce((s, l) => s + l.discountPence, 0)
  const number = await nextNumber(tx, "invoice_number_seq", "SS")
  const now = new Date()
  return tx.invoice.create({
    data: {
      number,
      guardianId: opts.guardianId,
      status: opts.issue === false ? "DRAFT" : "ISSUED",
      issuedAt: opts.issue === false ? null : now,
      dueAt: new Date(now.getTime() + dueDays * 86400_000),
      subtotalPence: subtotal,
      discountPence: discount,
      totalPence: subtotal - discount,
      notes: opts.notes,
      lines: {
        create: lines.map((l) => ({
          description: l.description,
          unitPence: l.unitPence,
          quantity: l.quantity,
          discountPence: l.discountPence,
          totalPence: l.totalPence,
          bookingId: l.bookingId ?? null,
          serviceDate: l.serviceDate ?? null,
        })),
      },
    },
    include: { lines: true },
  })
}

/** Recompute paid/credited and derive status. Issued invoices are never destructively edited. */
export async function recalcInvoice(tx: Tx, invoiceId: string) {
  const inv = await tx.invoice.findUniqueOrThrow({
    where: { id: invoiceId },
    include: { allocations: { include: { payment: { include: { refunds: true } } } }, creditNotes: true },
  })
  let paid = 0
  for (const a of inv.allocations) {
    const p = a.payment
    if (!["SUCCEEDED", "PART_REFUNDED", "REFUNDED", "DISPUTED"].includes(p.status)) continue
    // Refunds reduce what has been paid against this invoice (proportional to allocation share).
    const share = p.amountPence ? a.amountPence / p.amountPence : 0
    const refunded = Math.round(p.refundedPence * share)
    paid += a.amountPence - refunded
  }
  const credited = inv.creditNotes.reduce((s, c) => s + c.amountPence, 0)
  let status = inv.status
  // A late payment against an auto-voided (abandoned checkout) invoice revives it so the ledger balances.
  const revive = inv.status === "VOID" && paid > 0
  if (revive || (inv.status !== "VOID" && inv.status !== "DRAFT")) {
    if (paid + credited >= inv.totalPence) status = "PAID"
    else if (paid > 0 || credited > 0) status = "PART_PAID"
    else status = "ISSUED"
  }
  return tx.invoice.update({ where: { id: invoiceId }, data: { paidPence: paid, creditedPence: credited, status } })
}

export function amountDue(inv: { totalPence: number; paidPence: number; creditedPence: number; status: string }) {
  if (inv.status === "VOID") return 0
  return Math.max(0, inv.totalPence - inv.paidPence - inv.creditedPence)
}

export function isOverdue(inv: { dueAt: Date | null; status: string; totalPence: number; paidPence: number; creditedPence: number }) {
  return !!inv.dueAt && inv.dueAt < new Date() && ["ISSUED", "PART_PAID"].includes(inv.status) && amountDue(inv) > 0
}

export async function issueCreditNote(
  tx: Tx,
  opts: { invoiceId: string; amountPence: number; reason: string; actor?: CurrentUser | null },
) {
  const inv = await tx.invoice.findUniqueOrThrow({ where: { id: opts.invoiceId } })
  const maxCredit = inv.totalPence - inv.creditedPence
  if (opts.amountPence <= 0 || opts.amountPence > maxCredit) throw new Error(`Credit must be between 1p and ${formatGBP(maxCredit)}`)
  const number = await nextNumber(tx, "credit_note_seq", "CN")
  const cn = await tx.creditNote.create({
    data: { number, invoiceId: inv.id, amountPence: opts.amountPence, reason: opts.reason, approvedById: opts.actor?.id },
  })
  await recalcInvoice(tx, inv.id)
  await audit({ actor: opts.actor, action: "finance.credit_note", entityType: "Invoice", entityId: inv.id, summary: `Credit note ${number} for ${formatGBP(opts.amountPence)}: ${opts.reason}` }, tx)
  return cn
}

// ───────────── Simulated hosted checkout (FIN-02) ─────────────

export const CHECKOUT_MINUTES = 15

export async function createCheckout(opts: {
  guardianId: string
  invoiceId: string
  idempotencyKey: string
}) {
  return db.$transaction(async (tx) => {
    const existing = await tx.payment.findUnique({ where: { idempotencyKey: opts.idempotencyKey } })
    if (existing) return existing
    const inv = await tx.invoice.findUniqueOrThrow({ where: { id: opts.invoiceId } })
    if (inv.guardianId !== opts.guardianId) throw new Error("Not authorised")
    const due = amountDue(inv)
    if (due <= 0) throw new Error("Nothing to pay on this invoice")
    return tx.payment.create({
      data: {
        guardianId: opts.guardianId,
        amountPence: due,
        method: "CARD",
        status: "PENDING",
        providerRef: `sim_pi_${randomUUID().replace(/-/g, "").slice(0, 20)}`,
        idempotencyKey: opts.idempotencyKey,
        checkoutExpiresAt: new Date(Date.now() + CHECKOUT_MINUTES * 60_000),
        allocations: { create: { invoiceId: inv.id, amountPence: due } },
      },
    })
  })
}

function webhookSecret() {
  return process.env.PAYMENT_WEBHOOK_SECRET || process.env.AUTH_SECRET || "dev"
}

export type ProviderEvent = {
  id: string // provider event id
  type: "payment.pending" | "payment.succeeded" | "payment.failed" | "payment.disputed" | "payment.refunded"
  paymentRef: string
  amountPence: number
  currency: string
  createdAt: string
}

export function signEvent(body: string) {
  return createHmac("sha256", webhookSecret()).update(body).digest("hex")
}

export function verifySignature(body: string, signature: string | null) {
  if (!signature) return false
  const expected = Buffer.from(signEvent(body))
  const got = Buffer.from(signature)
  return expected.length === got.length && timingSafeEqual(expected, got)
}

const STATE_RANK: Record<PaymentStatus, number> = {
  INITIATED: 0,
  PENDING: 1,
  FAILED: 2,
  SUCCEEDED: 3,
  DISPUTED: 4,
  PART_REFUNDED: 4,
  REFUNDED: 5,
}

/**
 * Process a verified provider webhook (FIN-05 / T03). Idempotent on provider event id;
 * validates amount and currency; an out-of-order event can never regress a settled state.
 */
export async function processProviderEvent(event: ProviderEvent) {
  return db.$transaction(async (tx) => {
    const seen = await tx.paymentEvent.findUnique({ where: { providerEventId: event.id } })
    if (seen) return { outcome: "duplicate" as const }

    const payment = await tx.payment.findUnique({
      where: { providerRef: event.paymentRef },
      include: { allocations: true, guardian: true },
    })
    const record = (outcome: string) =>
      tx.paymentEvent.create({
        data: {
          providerEventId: event.id,
          paymentId: payment?.id,
          type: event.type,
          amountPence: event.amountPence,
          payload: event as never,
          processed: true,
          outcome,
        },
      })

    if (!payment) {
      await record("unknown_payment")
      return { outcome: "unknown_payment" as const }
    }
    if (event.currency !== payment.currency || event.amountPence !== payment.amountPence) {
      await record("amount_mismatch")
      await audit({ action: "payment.mismatch", entityType: "Payment", entityId: payment.id, summary: `Webhook amount/currency mismatch (${event.amountPence} ${event.currency})`, source: "automation" }, tx)
      return { outcome: "amount_mismatch" as const }
    }

    const next: PaymentStatus =
      event.type === "payment.succeeded" ? "SUCCEEDED"
      : event.type === "payment.failed" ? "FAILED"
      : event.type === "payment.disputed" ? "DISPUTED"
      : event.type === "payment.refunded" ? "REFUNDED"
      : "PENDING"

    if (STATE_RANK[next] <= STATE_RANK[payment.status] && !(payment.status === "FAILED" && next === "SUCCEEDED")) {
      await record("ignored_stale")
      return { outcome: "ignored_stale" as const }
    }

    await tx.payment.update({
      where: { id: payment.id },
      data: { status: next, settledAt: next === "SUCCEEDED" ? new Date() : payment.settledAt },
    })
    await record("applied")

    if (next === "SUCCEEDED") {
      await onPaymentSucceeded(tx, payment.id)
    }
    if (next === "FAILED") {
      await audit({ action: "payment.failed", entityType: "Payment", entityId: payment.id, summary: "Card payment failed", source: "automation" }, tx)
    }
    return { outcome: "applied" as const, status: next }
  })
}

/** Allocate, recalc invoices, confirm held bookings, send receipt. */
async function onPaymentSucceeded(tx: Tx, paymentId: string) {
  const payment = await tx.payment.findUniqueOrThrow({
    where: { id: paymentId },
    include: { allocations: true, guardian: true },
  })
  const lostSeats: string[] = []
  for (const a of payment.allocations) {
    await recalcInvoice(tx, a.invoiceId)
    const lines = await tx.invoiceLine.findMany({ where: { invoiceId: a.invoiceId, bookingId: { not: null } } })
    for (const l of lines) {
      const r = await confirmHeldBooking(tx, l.bookingId!)
      if (!r.ok) lostSeats.push(l.bookingId!)
      else {
        // Advance enquiry funnel for trial bookings.
        await tx.enquiry.updateMany({
          where: { trialBookingId: l.bookingId!, status: { in: ["PAYMENT_PENDING", "TRIAL_OFFERED", "NEW", "CONTACTED"] } },
          data: { status: "TRIAL_BOOKED" },
        })
      }
    }
  }
  await audit({ action: "payment.succeeded", entityType: "Payment", entityId: payment.id, summary: `Payment of ${formatGBP(payment.amountPence)} received`, source: "automation" }, tx)

  if (lostSeats.length) {
    // Late success after the hold lapsed and the session filled: refund automatically, never exceed cap.
    await createRefund(tx, {
      paymentId: payment.id,
      amountPence: payment.amountPence,
      reason: "Seat no longer available when payment completed",
      idempotencyKey: `auto-refund-${payment.id}`,
    })
    await enqueueMessage({
      template: "seat_lost_refund",
      recipient: payment.guardian.email,
      subject: "Update about your Study Sprouts booking",
      body: `Your payment completed after the seat hold expired and the session is now full. We have refunded ${formatGBP(payment.amountPence)} in full. Please choose another time or join the waitlist from your portal.`,
      idempotencyKey: `seat-lost-${payment.id}`,
    }, tx)
  } else {
    await enqueueMessage({
      template: "receipt",
      recipient: payment.guardian.email,
      subject: "Your Study Sprouts receipt",
      body: `Thank you — we received ${formatGBP(payment.amountPence)}. Your receipt is available in your parent portal.`,
      idempotencyKey: `receipt-${payment.id}`,
    }, tx)
  }
}

/** Refund capped to settled net amount (FIN-04). Idempotent on key. */
export async function createRefund(
  tx: Tx,
  opts: { paymentId: string; amountPence: number; reason: string; idempotencyKey: string; actor?: CurrentUser | null },
) {
  const existing = await tx.refund.findUnique({ where: { idempotencyKey: opts.idempotencyKey } })
  if (existing) return existing
  const p = await tx.payment.findUniqueOrThrow({ where: { id: opts.paymentId }, include: { allocations: true } })
  if (!["SUCCEEDED", "PART_REFUNDED"].includes(p.status)) throw new Error("Only settled payments can be refunded")
  const refundable = p.amountPence - p.refundedPence
  if (opts.amountPence <= 0 || opts.amountPence > refundable)
    throw new Error(`Refund must be between 1p and ${formatGBP(refundable)}`)
  const refund = await tx.refund.create({
    data: {
      paymentId: p.id,
      amountPence: opts.amountPence,
      reason: opts.reason,
      approvedById: opts.actor?.id,
      idempotencyKey: opts.idempotencyKey,
    },
  })
  const refunded = p.refundedPence + opts.amountPence
  await tx.payment.update({
    where: { id: p.id },
    data: { refundedPence: refunded, status: refunded >= p.amountPence ? "REFUNDED" : "PART_REFUNDED" },
  })
  for (const a of p.allocations) await recalcInvoice(tx, a.invoiceId)
  await audit({ actor: opts.actor, action: "finance.refund", entityType: "Payment", entityId: p.id, summary: `Refund ${formatGBP(opts.amountPence)}: ${opts.reason}`, source: opts.actor ? "web" : "automation" }, tx)
  return refund
}

/** Manual approved bank transfer (FIN-02). */
export async function recordBankTransfer(opts: {
  invoiceId: string
  amountPence: number
  reference: string
  actor: CurrentUser
}) {
  return db.$transaction(async (tx) => {
    const inv = await tx.invoice.findUniqueOrThrow({ where: { id: opts.invoiceId } })
    const due = amountDue(inv)
    if (opts.amountPence <= 0 || opts.amountPence > due) throw new Error(`Amount must be between 1p and ${formatGBP(due)}`)
    const p = await tx.payment.create({
      data: {
        guardianId: inv.guardianId,
        amountPence: opts.amountPence,
        method: "BANK_TRANSFER",
        status: "SUCCEEDED",
        provider: "bank",
        reference: opts.reference,
        idempotencyKey: `bank-${inv.id}-${opts.reference}`,
        settledAt: new Date(),
        allocations: { create: { invoiceId: inv.id, amountPence: opts.amountPence } },
      },
    })
    await audit({ actor: opts.actor, action: "finance.bank_transfer", entityType: "Invoice", entityId: inv.id, summary: `Bank transfer ${formatGBP(opts.amountPence)} ref ${opts.reference}` }, tx)
    await onPaymentSucceeded(tx, p.id)
    return p
  })
}

/** Spend account credit against an invoice. Row locks prevent spending credit twice. */
export async function applyCredit(opts: { guardianId: string; invoiceId: string; actor?: CurrentUser | null }) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Credit" WHERE "guardianId" = ${opts.guardianId} FOR UPDATE`
    const inv = await tx.invoice.findUniqueOrThrow({ where: { id: opts.invoiceId } })
    if (inv.guardianId !== opts.guardianId) throw new Error("Not authorised")
    let due = amountDue(inv)
    const credits = await tx.credit.findMany({
      where: { guardianId: opts.guardianId, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
      orderBy: { createdAt: "asc" },
    })
    let applied = 0
    for (const c of credits) {
      const avail = c.amountPence - c.usedPence
      if (avail <= 0 || due <= 0) continue
      const use = Math.min(avail, due)
      await tx.credit.update({ where: { id: c.id }, data: { usedPence: c.usedPence + use } })
      applied += use
      due -= use
    }
    if (!applied) throw new Error("No available credit")
    const p = await tx.payment.create({
      data: {
        guardianId: opts.guardianId,
        amountPence: applied,
        method: "CREDIT",
        status: "SUCCEEDED",
        provider: "account-credit",
        idempotencyKey: `credit-${inv.id}-${Date.now()}`,
        settledAt: new Date(),
        allocations: { create: { invoiceId: inv.id, amountPence: applied } },
      },
    })
    await onPaymentSucceeded(tx, p.id)
    await audit({ actor: opts.actor, action: "finance.apply_credit", entityType: "Invoice", entityId: inv.id, summary: `Applied ${formatGBP(applied)} account credit` }, tx)
    return applied
  })
}

export async function availableCredit(guardianId: string) {
  const credits = await db.credit.findMany({
    where: { guardianId, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
  })
  return credits.reduce((s, c) => s + Math.max(0, c.amountPence - c.usedPence), 0)
}

/** Grant account credit once per source (e.g. tutor cancellation). */
export async function grantCredit(
  tx: Tx,
  opts: { guardianId: string; amountPence: number; reason: string; sourceRef: string; expiresAt?: Date | null },
) {
  return tx.credit.upsert({
    where: { sourceRef: opts.sourceRef },
    create: { guardianId: opts.guardianId, amountPence: opts.amountPence, reason: opts.reason, sourceRef: opts.sourceRef, expiresAt: opts.expiresAt ?? null },
    update: {},
  })
}

/** Which guardian pays for a learner (first active payer link). */
export async function payerFor(tx: Tx, learnerId: string) {
  const link = await tx.guardianLearner.findFirst({
    where: { learnerId, isPayer: true, OR: [{ effectiveTo: null }, { effectiveTo: { gt: new Date() } }] },
    include: { guardian: true },
    orderBy: { effectiveFrom: "asc" },
  })
  return link?.guardian ?? null
}

/** Daily reconciliation exceptions (FIN-06). */
export async function reconciliationExceptions() {
  const [unallocated, mismatched, staleCheckouts, disputed, overpaid] = await Promise.all([
    db.payment.findMany({ where: { status: "SUCCEEDED", allocations: { none: {} } }, include: { guardian: true } }),
    db.paymentEvent.findMany({ where: { outcome: { in: ["amount_mismatch", "unknown_payment"] } }, orderBy: { receivedAt: "desc" }, take: 50 }),
    db.payment.findMany({ where: { status: { in: ["PENDING", "INITIATED"] }, checkoutExpiresAt: { lt: new Date() } }, include: { guardian: true } }),
    db.payment.findMany({ where: { status: "DISPUTED" }, include: { guardian: true } }),
    db.invoice.findMany({ where: { status: "PAID" }, include: { guardian: true } }).then((all) =>
      all.filter((i) => i.paidPence + i.creditedPence > i.totalPence),
    ),
  ])
  return { unallocated, mismatched, staleCheckouts, disputed, overpaid }
}
