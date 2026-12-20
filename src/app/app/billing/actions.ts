"use server"

import { randomUUID } from "node:crypto"
import { redirect } from "next/navigation"
import { revalidatePath } from "next/cache"
import { db } from "@/lib/db"
import { fail, type ActionResult } from "@/lib/action"
import { formatGBP } from "@/lib/format"
import { assertStaff, hasRole } from "@/lib/server/auth"
import { audit } from "@/lib/server/audit"
import {
  applyCredit, createInvoice, createRefund, grantCredit, issueCreditNote, recordBankTransfer,
} from "@/lib/server/finance"
import { parsePounds } from "./_lib/money"

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim()

export async function recordBankTransferAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const actor = await assertStaff("OWNER", "FINANCE")
    const amount = parsePounds(fd.get("amount"))
    const reference = str(fd, "reference")
    if (!amount) return fail("Enter a valid amount, e.g. 36.00")
    if (!reference) return fail("Enter the bank reference shown on the statement")
    await recordBankTransfer({ invoiceId: str(fd, "invoiceId"), amountPence: amount, reference, actor })
    revalidatePath("/app/billing")
    return { ok: true, message: `Bank transfer of ${formatGBP(amount)} recorded` }
  } catch (e) {
    return fail(e)
  }
}

export async function creditNoteAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const actor = await assertStaff("OWNER", "FINANCE")
    const amount = parsePounds(fd.get("amount"))
    const reason = str(fd, "reason")
    if (!amount) return fail("Enter a valid amount")
    if (reason.length < 3) return fail("Give a reason for the credit note")
    const cn = await db.$transaction((tx) => issueCreditNote(tx, { invoiceId: str(fd, "invoiceId"), amountPence: amount, reason, actor }))
    revalidatePath("/app/billing")
    return { ok: true, message: `Credit note ${cn.number} issued` }
  } catch (e) {
    return fail(e)
  }
}

export async function refundAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const actor = await assertStaff("OWNER", "FINANCE")
    const amount = parsePounds(fd.get("amount"))
    const reason = str(fd, "reason")
    const key = str(fd, "idempotencyKey") || randomUUID()
    if (!amount) return fail("Enter a valid amount")
    if (reason.length < 3) return fail("Give a reason for the refund")
    await db.$transaction((tx) =>
      createRefund(tx, { paymentId: str(fd, "paymentId"), amountPence: amount, reason, idempotencyKey: `manual-refund-${key}`, actor }),
    )
    revalidatePath("/app/billing")
    return { ok: true, message: `Refund of ${formatGBP(amount)} processed` }
  } catch (e) {
    return fail(e)
  }
}

export async function voidInvoiceAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const actor = await assertStaff("OWNER", "FINANCE")
    const id = str(fd, "invoiceId")
    const reason = str(fd, "reason")
    if (reason.length < 3) return fail("Give a reason for voiding")
    const inv = await db.invoice.findUniqueOrThrow({
      where: { id },
      include: { allocations: { include: { payment: true } }, creditNotes: true },
    })
    if (inv.status === "VOID") return fail("Invoice is already void")
    const settled = inv.allocations.some((a) => ["SUCCEEDED", "PART_REFUNDED", "DISPUTED", "PENDING"].includes(a.payment.status))
    if (settled) return fail("This invoice has payments against it. Refund or credit instead of voiding.")
    if (inv.creditNotes.length) return fail("This invoice has credit notes. It cannot be voided.")
    await db.$transaction(async (tx) => {
      await tx.invoice.update({ where: { id }, data: { status: "VOID", voidReason: reason } })
      await audit({ actor, action: "finance.invoice_void", entityType: "Invoice", entityId: id, summary: `Invoice ${inv.number} voided: ${reason}` }, tx)
    })
    revalidatePath("/app/billing")
    return { ok: true, message: `Invoice ${inv.number} voided` }
  } catch (e) {
    return fail(e)
  }
}

export async function applyCreditAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const actor = await assertStaff("OWNER", "FINANCE")
    const inv = await db.invoice.findUniqueOrThrow({ where: { id: str(fd, "invoiceId") } })
    const applied = await applyCredit({ guardianId: inv.guardianId, invoiceId: inv.id, actor })
    revalidatePath("/app/billing")
    return { ok: true, message: `${formatGBP(applied)} account credit applied` }
  } catch (e) {
    return fail(e)
  }
}

type LineIn = { description: string; quantity: string | number; unit: string; discount?: string }

export async function createManualInvoiceAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  let id: string
  try {
    const actor = await assertStaff("OWNER", "FINANCE")
    const guardianId = str(fd, "guardianId")
    if (!guardianId) return fail("Choose who the invoice is for")
    let raw: LineIn[]
    try {
      raw = JSON.parse(str(fd, "lines") || "[]")
    } catch {
      return fail("Invoice lines could not be read")
    }
    const lines: { description: string; unitPence: number; quantity: number; discountPence: number }[] = []
    for (const [i, l] of raw.entries()) {
      const unit = parsePounds(l.unit)
      const qty = Number(l.quantity)
      const discount = l.discount ? parsePounds(l.discount) : 0
      if (!l.description?.trim()) return fail(`Line ${i + 1}: add a description`)
      if (unit == null || unit <= 0) return fail(`Line ${i + 1}: enter a valid unit price`)
      if (!(qty > 0) || qty > 100) return fail(`Line ${i + 1}: quantity must be between 0 and 100`)
      if (discount == null || discount > Math.round(unit * qty)) return fail(`Line ${i + 1}: discount is invalid`)
      lines.push({ description: l.description.trim(), unitPence: unit, quantity: qty, discountPence: discount })
    }
    if (!lines.length) return fail("Add at least one line")
    const issue = fd.get("issue") === "on"
    const notes = str(fd, "notes") || undefined
    const inv = await db.$transaction(async (tx) => {
      const created = await createInvoice(tx, { guardianId, lines, issue, notes })
      await audit({ actor, action: "finance.invoice_manual", entityType: "Invoice", entityId: created.id, summary: `Manual invoice ${created.number} for ${formatGBP(created.totalPence)} (${issue ? "issued" : "draft"})` }, tx)
      return created
    })
    id = inv.id
  } catch (e) {
    return fail(e)
  }
  redirect(`/app/billing/invoices/${id}`)
}

export async function issueDraftAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const actor = await assertStaff("OWNER", "FINANCE")
    const inv = await db.invoice.findUniqueOrThrow({ where: { id: str(fd, "invoiceId") } })
    if (inv.status !== "DRAFT") return fail("Only drafts can be issued")
    await db.invoice.update({ where: { id: inv.id }, data: { status: "ISSUED", issuedAt: new Date() } })
    await audit({ actor, action: "finance.invoice_issued", entityType: "Invoice", entityId: inv.id, summary: `Invoice ${inv.number} issued` })
    revalidatePath("/app/billing")
    return { ok: true, message: `Invoice ${inv.number} issued` }
  } catch (e) {
    return fail(e)
  }
}

export async function toggleReconciledAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const actor = await assertStaff("OWNER", "FINANCE")
    const p = await db.payment.findUniqueOrThrow({ where: { id: str(fd, "paymentId") } })
    await db.payment.update({ where: { id: p.id }, data: { reconciled: !p.reconciled } })
    await audit({ actor, action: "finance.reconcile", entityType: "Payment", entityId: p.id, summary: `Payment ${p.providerRef ?? p.id} marked ${p.reconciled ? "unreconciled" : "reconciled"}` })
    revalidatePath("/app/billing")
    return { ok: true, message: p.reconciled ? "Marked as unreconciled" : "Marked as reconciled" }
  } catch (e) {
    return fail(e)
  }
}

export async function cancelStaleCheckoutAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const actor = await assertStaff("OWNER", "FINANCE")
    const p = await db.payment.findUniqueOrThrow({ where: { id: str(fd, "paymentId") } })
    if (!["PENDING", "INITIATED"].includes(p.status)) return fail("Payment is no longer pending")
    await db.payment.update({ where: { id: p.id }, data: { status: "FAILED" } })
    await audit({ actor, action: "finance.checkout_expired", entityType: "Payment", entityId: p.id, summary: "Stale checkout closed as failed (no funds received)" })
    revalidatePath("/app/billing")
    return { ok: true, message: "Checkout closed" }
  } catch (e) {
    return fail(e)
  }
}

export async function grantGoodwillCreditAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const actor = await assertStaff("OWNER", "FINANCE")
    if (!hasRole(actor, "OWNER")) return fail("Only the owner can approve goodwill credit")
    const amount = parsePounds(fd.get("amount"))
    const reason = str(fd, "reason")
    const guardianId = str(fd, "guardianId")
    const expires = str(fd, "expiresAt")
    if (!guardianId) return fail("Choose a family")
    if (!amount || amount > 50000) return fail("Enter an amount up to £500")
    if (reason.length < 3) return fail("Give a reason")
    const key = str(fd, "idempotencyKey") || randomUUID()
    await db.$transaction(async (tx) => {
      const c = await grantCredit(tx, {
        guardianId, amountPence: amount, reason: `Goodwill: ${reason}`, sourceRef: `goodwill-${key}`,
        expiresAt: expires ? new Date(`${expires}T23:59:59Z`) : null,
      })
      await audit({ actor, action: "finance.credit_granted", entityType: "Credit", entityId: c.id, summary: `Goodwill credit ${formatGBP(amount)}: ${reason}` }, tx)
    })
    revalidatePath("/app/billing")
    return { ok: true, message: `${formatGBP(amount)} credit granted` }
  } catch (e) {
    return fail(e)
  }
}

