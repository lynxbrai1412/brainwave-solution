"use server"

import { z } from "zod"
import { db } from "@/lib/db"
import { fail, type ActionResult } from "@/lib/action"
import { SUBJECTS, YEAR_GROUPS, YEAR_LABEL, SUBJECT_LABEL } from "@/lib/constants"
import { enqueueMessage } from "@/lib/server/outbox"
import { audit } from "@/lib/server/audit"

const schema = z.object({
  guardianName: z.string().trim().min(2, "Please tell us your name").max(120),
  email: z.email("Enter a valid email address").transform((s) => s.toLowerCase().trim()),
  phone: z.string().trim().max(30).optional().transform((s) => s || undefined),
  preferredContact: z.enum(["EMAIL", "PHONE", "SMS"]).default("EMAIL"),
  childFirstName: z.string().trim().max(60).optional().transform((s) => s || undefined),
  yearGroup: z.enum(YEAR_GROUPS as [string, ...string[]], { error: "Choose your child's school year" }),
  subjects: z.array(z.enum(SUBJECTS as [string, ...string[]])).min(1, "Choose at least one subject"),
  availability: z.string().trim().max(300).optional(),
  message: z.string().trim().max(2000).optional(),
  contactConsent: z.literal("on", { error: "Please agree that we can contact you about this enquiry" }),
  marketingConsent: z.string().optional(),
  website: z.string().max(0).optional(), // honeypot
})

export async function submitEnquiry(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const raw = { ...Object.fromEntries(fd), subjects: fd.getAll("subjects") }
  const parsed = schema.safeParse(raw)
  if (!parsed.success) return fail("Please check the highlighted fields", z.flattenError(parsed.error).fieldErrors)
  const d = parsed.data
  if (d.preferredContact !== "EMAIL" && !d.phone) {
    return fail("Please add a mobile number so we can contact you that way", { phone: ["Required for phone or text contact"] })
  }

  const [priorEnquiry, priorGuardian] = await Promise.all([
    db.enquiry.findFirst({ where: { email: d.email } }),
    db.guardian.findFirst({ where: { email: d.email } }),
  ])
  const now = new Date()
  const enquiry = await db.enquiry.create({
    data: {
      guardianName: d.guardianName,
      email: d.email,
      phone: d.phone,
      preferredContact: d.preferredContact,
      childFirstName: d.childFirstName,
      yearGroup: d.yearGroup as never,
      subjects: d.subjects as never,
      availability: d.availability || null,
      message: d.message || null,
      source: "Website enquiry form",
      contactConsent: true,
      marketingConsent: d.marketingConsent === "on",
      possibleDuplicate: !!(priorEnquiry || priorGuardian),
      guardianId: priorGuardian?.id ?? null,
      history: [{ status: "NEW", at: now.toISOString(), note: "Submitted via website" }],
    },
  })

  await enqueueMessage({
    template: "enquiry_ack",
    recipient: d.email,
    subject: "Thanks for your enquiry — Study Sprouts",
    body: `Hello ${d.guardianName.split(" ")[0]}, thank you for getting in touch about ${YEAR_LABEL[d.yearGroup as keyof typeof YEAR_LABEL]} ${d.subjects.map((s) => SUBJECT_LABEL[s as keyof typeof SUBJECT_LABEL]).join(", ")}. We'll reply within two working days. You can book a £10 trial at any time from our website.`,
    idempotencyKey: `enquiry-ack-${enquiry.id}`,
  })
  await audit({
    action: "enquiry.created",
    entityType: "Enquiry",
    entityId: enquiry.id,
    summary: `New enquiry from ${d.guardianName} (${YEAR_LABEL[d.yearGroup as keyof typeof YEAR_LABEL]})${enquiry.possibleDuplicate ? " — possible duplicate contact" : ""}`,
    source: "public",
  })
  return { ok: true, message: "Thank you — your enquiry has been sent." }
}
