import { db } from "@/lib/db"
import type { YearGroup } from "@/generated/prisma/enums"

export async function resetDb() {
  await db.$executeRawUnsafe(`ALTER TABLE "AuditEvent" DISABLE TRIGGER audit_no_update`)
  await db.$executeRawUnsafe(`ALTER TABLE "PaymentEvent" DISABLE TRIGGER payment_event_no_delete`)
  const tables = await db.$queryRawUnsafe<{ tablename: string }[]>(
    `SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename <> '_prisma_migrations'`,
  )
  await db.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`)
  await db.$executeRawUnsafe(`ALTER TABLE "AuditEvent" ENABLE TRIGGER audit_no_update`)
  await db.$executeRawUnsafe(`ALTER TABLE "PaymentEvent" ENABLE TRIGGER payment_event_no_delete`)
  const from = new Date("2026-01-01T00:00:00Z")
  await db.priceRule.createMany({
    data: [
      { code: "TRIAL", label: "Trial", amountPence: 1000, effectiveFrom: from },
      { code: "LOWER_HOURLY", label: "R–Y2", amountPence: 1800, effectiveFrom: from },
      { code: "UPPER_HOURLY", label: "Y3–Y6", amountPence: 2200, effectiveFrom: from },
    ],
  })
}

let counter = 0

export async function makeGroup(opts: { durationMins?: number; capacity?: number; startsInHours?: number } = {}) {
  counter++
  const tutor = await db.user.create({ data: { email: `tutor${counter}@t.test`, name: "Tutor", passwordHash: "x", roles: ["OWNER", "INSTRUCTOR"] } })
  const loc = await db.location.create({ data: { name: "Loc" } })
  const dur = opts.durationMins ?? 60
  const group = await db.group.create({
    data: {
      name: `Group ${counter}`, subject: "MATHS", yearGroups: ["Y1", "Y4"], locationId: loc.id, tutorId: tutor.id,
      dayOfWeek: 1, startTime: "16:00", durationMins: dur, capacity: opts.capacity ?? 4, startDate: new Date(),
    },
  })
  const startsAt = new Date(Date.now() + (opts.startsInHours ?? 72) * 3600_000)
  const occ = await db.occurrence.create({ data: { groupId: group.id, startsAt, endsAt: new Date(startsAt.getTime() + dur * 60_000) } })
  return { tutor, group, occ }
}

export async function makeOccurrence(groupId: string, startsInHours: number, durationMins = 60) {
  const startsAt = new Date(Date.now() + startsInHours * 3600_000)
  return db.occurrence.create({ data: { groupId, startsAt, endsAt: new Date(startsAt.getTime() + durationMins * 60_000) } })
}

export async function makeFamily(year: YearGroup = "Y3", n = 1) {
  counter++
  const g = await db.guardian.create({ data: { firstName: "Pat", lastName: `Parent${counter}`, email: `parent${counter}@t.test` } })
  const learners = []
  for (let i = 0; i < n; i++) {
    learners.push(
      await db.learner.create({
        data: { firstName: `Kid${counter}-${i}`, lastName: "Test", yearGroup: year, guardians: { create: { guardianId: g.id } } },
      }),
    )
  }
  return { guardian: g, learners, learner: learners[0]! }
}
