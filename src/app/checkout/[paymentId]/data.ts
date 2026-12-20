import "server-only"
import { db } from "@/lib/db"

/** Minimal checkout view — only amount, merchant, learner first name and session time. */
export async function loadCheckout(paymentId: string) {
  const payment = await db.payment.findUnique({
    where: { id: paymentId },
    include: {
      guardian: { select: { email: true, userId: true } },
      allocations: {
        include: {
          invoice: {
            select: {
              number: true,
              lines: {
                select: {
                  description: true,
                  booking: {
                    select: {
                      id: true,
                      status: true,
                      type: true,
                      holdExpiresAt: true,
                      learner: { select: { firstName: true } },
                      occurrence: { select: { startsAt: true, endsAt: true } },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  })
  if (!payment || payment.method !== "CARD") return null
  const lines = payment.allocations.flatMap((a) => a.invoice.lines)
  const booking = lines.find((l) => l.booking)?.booking ?? null
  return {
    id: payment.id,
    status: payment.status,
    amountPence: payment.amountPence,
    refundedPence: payment.refundedPence,
    currency: payment.currency,
    providerRef: payment.providerRef,
    expiresAt: payment.checkoutExpiresAt,
    invoiceNumber: payment.allocations[0]?.invoice.number ?? null,
    description: lines[0]?.description ?? "Study Sprouts tuition",
    learnerFirstName: booking?.learner.firstName ?? null,
    booking,
    hasAccount: !!payment.guardian.userId,
    guardianEmail: payment.guardian.email,
  }
}
