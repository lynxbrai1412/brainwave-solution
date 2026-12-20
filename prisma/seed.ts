/* Study Sprouts — synthetic seed data (NFR-07: no real child data). All people are fictional. */
import "dotenv/config"
import bcrypt from "bcryptjs"
import { PrismaPg } from "@prisma/adapter-pg"
import { PrismaClient } from "../src/generated/prisma/client"
import type { MasteryLevel, Subject, YearGroup } from "../src/generated/prisma/enums"
import { TZDate } from "@date-fns/tz"
import { addDays, startOfDay, startOfWeek, endOfWeek } from "date-fns"
import { OBJECTIVES, ITEMS, STANDARD_SECTIONS, RECEPTION_SECTIONS, keyStage } from "./seed-data"

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) })
const TZ = "Europe/London"
const PASSWORD = "Sprouts2026!"

function london(d: Date) { return new TZDate(d.getTime(), TZ) }
function at(day: Date, hhmm: string) {
  const l = london(day)
  const [h, m] = hhmm.split(":").map(Number)
  return new Date(new TZDate(l.getFullYear(), l.getMonth(), l.getDate(), h!, m!, 0, TZ).getTime())
}
const yearBandRate = (y: YearGroup) => (["RECEPTION", "Y1", "Y2"].includes(y) ? 1800 : 2200)
const rateCode = (y: YearGroup) => (["RECEPTION", "Y1", "Y2"].includes(y) ? "LOWER_HOURLY" : "UPPER_HOURLY")

async function reset() {
  // Disable immutability triggers for a clean reseed (dev only).
  await db.$executeRawUnsafe(`ALTER TABLE "AuditEvent" DISABLE TRIGGER audit_no_update`)
  await db.$executeRawUnsafe(`ALTER TABLE "PaymentEvent" DISABLE TRIGGER payment_event_no_delete`)
  const tables = await db.$queryRawUnsafe<{ tablename: string }[]>(
    `SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename <> '_prisma_migrations'`,
  )
  await db.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`)
  await db.$executeRawUnsafe(`ALTER TABLE "AuditEvent" ENABLE TRIGGER audit_no_update`)
  await db.$executeRawUnsafe(`ALTER TABLE "PaymentEvent" ENABLE TRIGGER payment_event_no_delete`)
  await db.$executeRawUnsafe(`ALTER SEQUENCE invoice_number_seq RESTART WITH 1001`)
  await db.$executeRawUnsafe(`ALTER SEQUENCE credit_note_seq RESTART WITH 101`)
}

async function main() {
  await reset()
  const hash = await bcrypt.hash(PASSWORD, 10)
  const now = new Date()

  // ── Organisation
  const loc = await db.location.create({ data: { name: "Study Sprouts Rochester", address: "Rochester, Kent (exact address shared with booked families)" } })
  const room = await db.room.create({ data: { name: "Sprout Room", locationId: loc.id, capacity: 4 } })
  const room2 = await db.room.create({ data: { name: "Seedling Room", locationId: loc.id, capacity: 4 } })

  const priceFrom = new Date("2026-01-01T00:00:00Z")
  await db.priceRule.createMany({
    data: [
      { code: "TRIAL", label: "Trial session", amountPence: 1000, effectiveFrom: priceFrom },
      { code: "LOWER_HOURLY", label: "Reception–Year 2 (per child per hour)", amountPence: 1800, effectiveFrom: priceFrom },
      { code: "UPPER_HOURLY", label: "Year 3–Year 6 (per child per hour)", amountPence: 2200, effectiveFrom: priceFrom },
    ],
  })

  const terms = await db.policyVersion.create({ data: { type: "TERMS", version: "1.0", title: "Tuition terms and conditions", body: TERMS_BODY } })
  const privacy = await db.policyVersion.create({ data: { type: "PRIVACY", version: "1.0", title: "Privacy notice for families", body: PRIVACY_BODY } })
  await db.policyVersion.create({ data: { type: "MARKETING", version: "1.0", title: "Marketing updates (optional)", body: "Occasional news about new groups and holiday sessions. You can withdraw at any time without affecting tuition." } })
  await db.policyVersion.create({ data: { type: "IMAGE_USE", version: "1.0", title: "Photographs of work or activities (optional)", body: "We may photograph your child's work (never their face unless you separately agree) to share progress with you. Optional and revocable." } })

  // ── Staff
  const owner = await db.user.create({ data: { email: "olivia@studysprouts.test", name: "Olivia Hart", passwordHash: hash, roles: ["OWNER", "INSTRUCTOR", "SAFEGUARDING_LEAD"] } })
  const sam = await db.user.create({ data: { email: "sam@studysprouts.test", name: "Sam Patel", passwordHash: hash, roles: ["INSTRUCTOR"] } })
  await db.user.create({ data: { email: "fiona@studysprouts.test", name: "Fiona Reed", passwordHash: hash, roles: ["FINANCE"] } })

  await db.staffCheck.createMany({
    data: [
      { userId: owner.id, type: "DBS_ENHANCED", reference: "Update Service — verified", verifiedAt: addDays(now, -200), expiresAt: addDays(now, 165) },
      { userId: owner.id, type: "SAFEGUARDING_TRAINING", reference: "Designated lead training", verifiedAt: addDays(now, -330), expiresAt: addDays(now, 35) },
      { userId: owner.id, type: "PAEDIATRIC_FIRST_AID", verifiedAt: addDays(now, -400), expiresAt: addDays(now, 695) },
      { userId: sam.id, type: "DBS_ENHANCED", reference: "Update Service — verified", verifiedAt: addDays(now, -90), expiresAt: addDays(now, 275) },
      { userId: sam.id, type: "SAFEGUARDING_TRAINING", verifiedAt: addDays(now, -60), expiresAt: addDays(now, 305) },
    ],
  })

  // ── Curriculum
  const objMap = new Map<string, string>()
  for (const o of OBJECTIVES) {
    const created = await db.objective.create({
      data: { code: o.code, keyStage: keyStage(o.year), yearGroup: o.year, subject: o.subject, strand: o.strand, topic: o.topic, description: o.description, difficulty: o.difficulty ?? 2, prerequisites: o.prerequisites ?? [], rubric: o.rubric },
    })
    objMap.set(o.code, created.id)
  }
  for (const it of ITEMS) {
    await db.assessmentItem.create({
      data: { objectiveId: objMap.get(it.objective)!, prompt: it.prompt, expectedAnswers: it.expected, workedAnswer: it.worked, rubric: it.rubric, autoMark: it.auto, approved: true },
    })
  }

  const resources: { title: string; type: "WORKBOOK" | "WORKSHEET" | "LESSON_PLAN" | "DECODABLE_TEXT" | "FLASHCARDS" | "MANIPULATIVE" | "PRACTICE_QUESTIONS" | "MARK_SCHEME"; subject: Subject; years: YearGroup[]; objectives: string[]; level?: string; duration?: number; licence: string; status?: "PUBLISHED" | "APPROVED" | "DRAFT" | "REVIEW" | "RETIRED"; content?: string; answerKey?: string; publisher?: string; edition?: string; pages?: string }[] = [
    { title: "Fraction strips: comparing sixths", type: "WORKSHEET", subject: "MATHS", years: ["Y3"], objectives: ["M-Y3-FR-02"], level: "DEVELOPING", duration: 10, licence: "ORIGINAL", content: "1. Shade 2/6 and 5/6 on the strips.\n2. Which is greater? Explain.\n3. Order 1/6, 4/6, 3/6.", answerKey: "1. —\n2. 5/6 (same-size parts, more of them)\n3. 1/6, 3/6, 4/6" },
    { title: "Fractions on a number line (sixths)", type: "WORKSHEET", subject: "MATHS", years: ["Y3"], objectives: ["M-Y3-FR-03"], level: "SECURE", duration: 15, licence: "ORIGINAL", content: "Mark 1/6, 3/6 and 5/6 on the number line from 0 to 1.", answerKey: "Equal intervals of one sixth." },
    { title: "Column addition with regrouping", type: "PRACTICE_QUESTIONS", subject: "MATHS", years: ["Y3"], objectives: ["M-Y3-AS-01"], level: "DEVELOPING", duration: 10, licence: "ORIGINAL", content: "47 + 28\n36 + 45\n59 + 17", answerKey: "75, 81, 76" },
    { title: "Times tables 3, 4, 8 — fluency grid", type: "WORKSHEET", subject: "MATHS", years: ["Y3", "Y4"], objectives: ["M-Y3-MD-01", "M-Y4-MD-01"], level: "DEVELOPING", duration: 5, licence: "ORIGINAL" },
    { title: "Make ten: number bond cards", type: "FLASHCARDS", subject: "MATHS", years: ["Y1"], objectives: ["M-Y1-AS-01"], duration: 7, licence: "ORIGINAL" },
    { title: "Counters and two-part trays", type: "MANIPULATIVE", subject: "MATHS", years: ["RECEPTION", "Y1"], objectives: ["M-R-NU-02", "M-R-NU-03"], duration: 10, licence: "OWNED" },
    { title: "Phase 2 sound cards (s a t p i n)", type: "FLASHCARDS", subject: "PHONICS", years: ["RECEPTION"], objectives: ["P-R-GP-01"], duration: 5, licence: "ORIGINAL" },
    { title: "Decodable reader: 'The Map'", type: "DECODABLE_TEXT", subject: "PHONICS", years: ["Y1"], objectives: ["P-Y1-BL-01"], level: "DEVELOPING", duration: 10, licence: "LICENSED", publisher: "Licensed phonics programme (TBC by owner)", edition: "2025", pages: "1–8" },
    { title: "Retrieval and inference: short texts", type: "WORKSHEET", subject: "READING", years: ["Y2"], objectives: ["R-Y2-RT-01", "R-Y2-IN-01"], level: "DEVELOPING", duration: 12, licence: "ORIGINAL", content: "Read: 'Mia took her coat. Dark clouds covered the sky.'\nQ1 What did Mia take?\nQ2 Why do you think she took it?", answerKey: "Q1 Her coat. Q2 It might rain — the clouds are a clue." },
    { title: "Fronted adverbials: sentence upgrade", type: "WORKSHEET", subject: "ENGLISH", years: ["Y4"], objectives: ["E-Y4-GR-01"], level: "DEVELOPING", duration: 10, licence: "ORIGINAL", content: "Improve: 'The dog barked.' Add a fronted adverbial and a comma.", answerKey: "e.g. 'At midnight, the nervous dog barked loudly.'" },
    { title: "Percentages of amounts", type: "PRACTICE_QUESTIONS", subject: "MATHS", years: ["Y5"], objectives: ["M-Y5-PC-01", "M-Y5-FR-01"], level: "SECURE", duration: 12, licence: "ORIGINAL", content: "25% of £48\n3/4 of 28\n10% of £65", answerKey: "£12, 21, £6.50" },
    { title: "Relative clauses: who, which, where", type: "WORKSHEET", subject: "ENGLISH", years: ["Y5"], objectives: ["E-Y5-GR-01"], level: "DEVELOPING", duration: 10, licence: "ORIGINAL" },
    { title: "Ratio in recipes", type: "PRACTICE_QUESTIONS", subject: "MATHS", years: ["Y6"], objectives: ["M-Y6-RA-01"], level: "SECURE", duration: 12, licence: "ORIGINAL", content: "Flour:sugar = 3:2. For 450 g flour, how much sugar?", answerKey: "300 g" },
    { title: "Author's craft: word choice", type: "WORKSHEET", subject: "READING", years: ["Y6"], objectives: ["R-Y6-AU-01", "R-Y6-FL-01"], level: "SECURE", duration: 15, licence: "ORIGINAL" },
    { title: "Primary Maths Practice Workbook — Year 3", type: "WORKBOOK", subject: "MATHS", years: ["Y3"], objectives: ["M-Y3-FR-01", "M-Y3-FR-02", "M-Y3-AS-01"], licence: "LICENSED", publisher: "Licensed workbook series (TBC by owner)", edition: "3rd", pages: "1–96" },
    { title: "Old fractions sheet (superseded)", type: "WORKSHEET", subject: "MATHS", years: ["Y3"], objectives: ["M-Y3-FR-02"], licence: "ORIGINAL", status: "RETIRED" },
    { title: "Draft: Year 2 money problems", type: "WORKSHEET", subject: "MATHS", years: ["Y2"], objectives: ["M-Y2-MO-01"], licence: "ORIGINAL", status: "REVIEW" },
  ]
  for (const r of resources) {
    await db.resource.create({
      data: {
        title: r.title, type: r.type, subject: r.subject, yearGroups: r.years, level: r.level, durationMins: r.duration,
        licence: r.licence, publisher: r.publisher, edition: r.edition, pageRange: r.pages, content: r.content, answerKey: r.answerKey,
        status: r.status ?? "PUBLISHED", allowedUses: r.licence === "LICENSED" ? "In-session use only; no copying or sharing" : "Print for enrolled learners",
        objectives: { create: r.objectives.map((c) => ({ objectiveId: objMap.get(c)! })) },
      },
    })
  }

  await db.lessonTemplate.createMany({
    data: [
      { title: "Standard 60-minute workbook lesson", subject: "MATHS", yearGroups: ["Y1", "Y2", "Y3", "Y4", "Y5", "Y6"], durationMins: 60, sections: STANDARD_SECTIONS, objectiveCodes: [], resourceIds: [] },
      { title: "Standard 60-minute English lesson", subject: "ENGLISH", yearGroups: ["Y1", "Y2", "Y3", "Y4", "Y5", "Y6"], durationMins: 60, sections: STANDARD_SECTIONS, objectiveCodes: [], resourceIds: [] },
      { title: "Reading comprehension lesson", subject: "READING", yearGroups: ["Y2", "Y3", "Y4", "Y5", "Y6"], durationMins: 60, sections: STANDARD_SECTIONS, objectiveCodes: [], resourceIds: [] },
      { title: "Reception play-based phonics (45 min)", subject: "PHONICS", yearGroups: ["RECEPTION", "Y1"], durationMins: 45, sections: RECEPTION_SECTIONS, objectiveCodes: ["P-R-GP-01", "P-R-BL-01"], resourceIds: [] },
    ],
  })

  // ── Settings & closures
  await db.closure.create({ data: { startDate: at(new Date("2026-12-25T12:00:00Z"), "00:00"), endDate: at(new Date("2026-12-28T12:00:00Z"), "23:59"), reason: "Christmas and Boxing Day bank holidays" } })
  await db.closure.create({ data: { startDate: at(new Date("2027-01-01T12:00:00Z"), "00:00"), endDate: at(new Date("2027-01-01T12:00:00Z"), "23:59"), reason: "New Year's Day" } })

  // ── Families (fictional)
  type Kid = { first: string; last: string; year: YearGroup; subjects: Subject[]; dob: string; school?: string; allergies?: string; support?: string }
  type Fam = { first: string; last: string; email: string; phone: string; kids: Kid[]; second?: { first: string; last: string; email: string; payer: boolean; collect: boolean; reports: boolean } }
  const families: Fam[] = [
    { first: "Jane", last: "Clarke", email: "jane.clarke@example.test", phone: "07700 900101", kids: [
      { first: "Ava", last: "Clarke", year: "Y3", subjects: ["MATHS", "READING"], dob: "2018-05-14", school: "Riverside Primary", allergies: "Peanuts — carries no auto-injector; avoid nut snacks" },
      { first: "Leo", last: "Clarke", year: "Y1", subjects: ["PHONICS", "MATHS"], dob: "2020-09-02", school: "Riverside Primary" } ] },
    { first: "Tom", last: "Okafor", email: "tom.okafor@example.test", phone: "07700 900102", kids: [
      { first: "Mia", last: "Okafor", year: "Y2", subjects: ["READING"], dob: "2019-03-21" } ] },
    { first: "Priya", last: "Shah", email: "priya.shah@example.test", phone: "07700 900103", kids: [
      { first: "Noah", last: "Shah", year: "Y5", subjects: ["ENGLISH", "MATHS"], dob: "2016-07-30", support: "Benefits from extra processing time; agreed with guardian" } ] },
    { first: "Daniel", last: "Brooks", email: "daniel.brooks@example.test", phone: "07700 900104", kids: [
      { first: "Isla", last: "Brooks", year: "Y4", subjects: ["MATHS"], dob: "2017-11-11" } ],
      second: { first: "Emma", last: "Brooks", email: "emma.brooks@example.test", payer: false, collect: true, reports: true } },
    { first: "Grace", last: "Wilson", email: "grace.wilson@example.test", phone: "07700 900105", kids: [
      { first: "Ruby", last: "Wilson", year: "RECEPTION", subjects: ["PHONICS"], dob: "2021-06-18" } ] },
    { first: "Mark", last: "Harris", email: "mark.harris@example.test", phone: "07700 900106", kids: [
      { first: "Oscar", last: "Harris", year: "Y3", subjects: ["MATHS"], dob: "2018-01-09" } ] },
    { first: "Aisha", last: "Rahman", email: "aisha.rahman@example.test", phone: "07700 900107", kids: [
      { first: "Zara", last: "Rahman", year: "Y6", subjects: ["ENGLISH", "READING"], dob: "2015-10-05" } ] },
  ]

  const learners: Record<string, { id: string; year: YearGroup; guardianId: string; email: string }> = {}
  const guardians: Record<string, { id: string; email: string }> = {}
  for (const f of families) {
    const u = await db.user.create({ data: { email: f.email, name: `${f.first} ${f.last}`, passwordHash: hash, roles: ["PARENT"] } })
    const g = await db.guardian.create({ data: { userId: u.id, firstName: f.first, lastName: f.last, email: f.email, phone: f.phone, verified: true, billingRef: `sim_cus_${f.last.toLowerCase()}` } })
    guardians[f.last] = { id: g.id, email: f.email }
    await db.consent.createMany({
      data: [
        { guardianId: g.id, type: "TERMS", policyVersionId: terms.id, granted: true, grantedAt: addDays(now, -60) },
        { guardianId: g.id, type: "PRIVACY", policyVersionId: privacy.id, granted: true, grantedAt: addDays(now, -60) },
        { guardianId: g.id, type: "MARKETING", granted: f.last !== "Okafor", grantedAt: addDays(now, -60) },
      ],
    })
    let g2Id: string | null = null
    if (f.second) {
      const u2 = await db.user.create({ data: { email: f.second.email, name: `${f.second.first} ${f.second.last}`, passwordHash: hash, roles: ["PARENT"] } })
      const g2 = await db.guardian.create({ data: { userId: u2.id, firstName: f.second.first, lastName: f.second.last, email: f.second.email, verified: true } })
      g2Id = g2.id
      await db.consent.create({ data: { guardianId: g2.id, type: "PRIVACY", policyVersionId: privacy.id, granted: true } })
    }
    for (const k of f.kids) {
      const l = await db.learner.create({
        data: {
          firstName: k.first, lastName: k.last, yearGroup: k.year, subjects: k.subjects, dateOfBirth: new Date(k.dob), school: k.school,
          status: "ACTIVE", allergies: k.allergies, supportNeeds: k.support, availability: "Weekdays after 15:30; Saturday mornings",
          learningGoals: `Build confidence and fluency in ${k.subjects.map((s) => s.toLowerCase()).join(" and ")}.`,
          emergencyName: `${f.first} ${f.last}`, emergencyPhone: f.phone, emergencyRelation: "Parent",
          phonicsProgramme: ["RECEPTION", "Y1", "Y2"].includes(k.year) ? "School SSP programme (TBC)" : null,
          guardians: { create: [{ guardianId: g.id, relationship: "Parent" }, ...(g2Id && f.second ? [{ guardianId: g2Id, relationship: "Parent", isPayer: f.second.payer, canCollect: f.second.collect, receivesReports: f.second.reports, hasAuthority: true, canBook: false }] : [])] },
          collectors: { create: [
            { name: `${f.first} ${f.last}`, relationship: "Parent", phone: f.phone },
            ...(k.first === "Ava" || k.first === "Leo" ? [{ name: "Margaret Clarke", relationship: "Grandparent", phone: "07700 900199", passwordHint: "sunflower" }] : []),
            ...(k.first === "Isla" ? [{ name: "Emma Brooks", relationship: "Parent", phone: "07700 900114" }] : []),
          ] },
          consents: { create: [{ guardianId: g.id, type: "IMAGE_USE", granted: k.first !== "Noah" }] },
        },
      })
      learners[k.first] = { id: l.id, year: k.year, guardianId: g.id, email: f.email }
    }
  }

  // ── Groups
  const firstMonday = startOfWeek(addDays(london(now), -42), { weekStartsOn: 1 })
  const groupStart = new Date(firstMonday.getTime())
  const groupDefs = [
    { name: "Monday Maths · Y3–4", subject: "MATHS" as Subject, years: ["Y3", "Y4"] as YearGroup[], day: 1, time: "16:00", dur: 60, tutor: owner.id, roomId: room.id, mixed: true, kids: ["Ava", "Isla", "Oscar"] },
    { name: "Tuesday Phonics · R–Y1", subject: "PHONICS" as Subject, years: ["RECEPTION", "Y1"] as YearGroup[], day: 2, time: "15:45", dur: 45, tutor: owner.id, roomId: room.id, mixed: true, kids: ["Leo", "Ruby"] },
    { name: "Wednesday English · Y5–6", subject: "ENGLISH" as Subject, years: ["Y5", "Y6"] as YearGroup[], day: 3, time: "16:30", dur: 60, tutor: owner.id, roomId: room.id, mixed: true, kids: ["Noah", "Zara"] },
    { name: "Thursday Reading · Y2–3", subject: "READING" as Subject, years: ["Y2", "Y3"] as YearGroup[], day: 4, time: "16:00", dur: 60, tutor: sam.id, roomId: room2.id, mixed: true, kids: ["Mia", "Ava"] },
    { name: "Saturday Maths · Y1–2", subject: "MATHS" as Subject, years: ["Y1", "Y2"] as YearGroup[], day: 6, time: "10:00", dur: 60, tutor: owner.id, roomId: room.id, mixed: true, kids: ["Leo"] },
    { name: "Saturday Trial Sessions", subject: "MATHS" as Subject, years: ["RECEPTION", "Y1", "Y2", "Y3", "Y4", "Y5", "Y6"] as YearGroup[], day: 6, time: "11:30", dur: 45, tutor: owner.id, roomId: room.id, mixed: true, kids: [], trial: true },
  ]
  const closures = await db.closure.findMany()
  const horizon = addDays(now, 56)

  const evidenceObservations = [
    "Explained their reasoning clearly using the manipulatives.",
    "Needed a prompt to start but completed the rest independently.",
    "Spotted and corrected their own error.",
    "Worked carefully and checked answers.",
    "Growing in confidence; volunteered an answer to the group.",
  ]
  const levels: MasteryLevel[] = ["EMERGING", "DEVELOPING", "DEVELOPING", "SECURE", "SECURE", "EXTENDING"]

  for (const gd of groupDefs) {
    const group = await db.group.create({
      data: {
        name: gd.name, subject: gd.subject, yearGroups: gd.years, isTrialGroup: !!gd.trial, locationId: loc.id, roomId: gd.roomId,
        tutorId: gd.tutor, dayOfWeek: gd.day, startTime: gd.time, durationMins: gd.dur, capacity: 4, startDate: groupStart,
        mixedYearApproved: gd.mixed, mixedYearReason: gd.mixed ? "Learners assessed at compatible levels; tutor approved." : null,
      },
    })
    // occurrences
    const occs: { id: string; startsAt: Date; endsAt: Date }[] = []
    let cursor = startOfDay(london(groupStart))
    while (cursor.getDay() !== gd.day) cursor = addDays(cursor, 1) as TZDate
    while (cursor.getTime() < horizon.getTime()) {
      const s = at(new Date(cursor.getTime()), gd.time)
      const closed = closures.some((c) => s >= c.startDate && s <= c.endDate)
      if (!closed) {
        const o = await db.occurrence.create({ data: { groupId: group.id, startsAt: s, endsAt: new Date(s.getTime() + gd.dur * 60_000), plan: gd.subject === "PHONICS" ? RECEPTION_SECTIONS : STANDARD_SECTIONS } })
        occs.push(o)
      }
      cursor = addDays(cursor, 7) as TZDate
    }

    for (const kidName of gd.kids) {
      const k = learners[kidName]!
      const rate = yearBandRate(k.year)
      const enrol = await db.enrolment.create({
        data: { learnerId: k.id, groupId: group.id, status: "ACTIVE", hourlyRatePence: rate, rateCode: rateCode(k.year), startDate: groupStart, acceptedAt: groupStart, acceptedByGuardianId: k.guardianId, termsVersion: "1.0", proposedById: owner.id },
      })
      const objs = OBJECTIVES.filter((o) => o.subject === gd.subject && (o.year === k.year || (k.year === "Y4" && o.year === "Y3"))).map((o) => o.code)
      const fallbackObjs = OBJECTIVES.filter((o) => o.subject === gd.subject && gd.years.includes(o.year)).map((o) => o.code)
      const pool = objs.length ? objs : fallbackObjs
      let wk = 0
      for (const o of occs) {
        if (o.startsAt.getTime() > addDays(now, 28).getTime()) break
        const past = o.endsAt < now
        const price = Math.round((rate * gd.dur) / 60)
        const absent = past && kidName === "Oscar" && wk === 2
        const b = await db.booking.create({
          data: {
            occurrenceId: o.id, learnerId: k.id, enrolmentId: enrol.id, type: "REGULAR", status: past ? "COMPLETED" : "CONFIRMED",
            rateCode: rateCode(k.year), unitPence: rate, durationMins: gd.dur, pricePence: price, bookedByGuardianId: k.guardianId,
            attendance: { create: past ? { status: absent ? "ABSENT" : "PRESENT", checkInAt: o.startsAt, checkOutAt: absent ? null : o.endsAt, collectedByName: absent ? null : "Parent", collectionVerified: !absent, recordedById: gd.tutor, reason: absent ? "Unwell (parent notified)" : null } : {} },
          },
        })
        void b
        if (past && !absent) {
          const code = pool[Math.min(Math.floor(wk / 2), pool.length - 1)]!
          const level = levels[Math.min(wk, levels.length - 1)]!
          const den = 5
          const num = level === "EMERGING" ? 2 : level === "DEVELOPING" ? 3 : level === "SECURE" ? 4 : 5
          await db.evidence.create({
            data: {
              occurrenceId: o.id, learnerId: k.id, objectiveId: objMap.get(code), level, independence: level === "EMERGING" ? "SUPPORTED" : level === "DEVELOPING" ? "PROMPTED" : "INDEPENDENT",
              confidence: Math.min(5, 2 + Math.floor(wk / 2)), scoreNum: num, scoreDen: den, workbookPages: `pp. ${10 + wk * 2}–${11 + wk * 2}`,
              observation: evidenceObservations[(wk + kidName.length) % evidenceObservations.length], homework: "Five minutes of practice from this week's sheet.",
              nextAction: wk % 2 === 0 ? "Consolidate with a second independent task next session." : "Move on to the next objective in the sequence.", recordedById: gd.tutor,
            },
          })
          await db.learnerObjective.upsert({
            where: { learnerId_objectiveId: { learnerId: k.id, objectiveId: objMap.get(code)! } },
            create: { learnerId: k.id, objectiveId: objMap.get(code)!, level, taught: true, lastEvidenceAt: o.endsAt },
            update: { level, lastEvidenceAt: o.endsAt },
          })
        }
        wk++
      }
    }
    // Mark past occurrences delivered (except the most recent past one on Thursday → leave for "needs completing")
    await db.occurrence.updateMany({ where: { groupId: group.id, endsAt: { lt: now } }, data: { status: "DELIVERED", completedAt: now, completedBy: gd.tutor } })
  }

  // ── Trial: an upcoming trial for a new enquiry (held → paid)
  const trialGroup = await db.group.findFirstOrThrow({ where: { isTrialGroup: true } })
  const nextTrial = await db.occurrence.findFirstOrThrow({ where: { groupId: trialGroup.id, startsAt: { gt: now } }, orderBy: { startsAt: "asc" } })
  const sophieUserGuardian = await db.guardian.create({ data: { firstName: "Hannah", lastName: "Lee", email: "hannah.lee@example.test", phone: "07700 900108", verified: true } })
  const sophie = await db.learner.create({
    data: { firstName: "Sophie", lastName: "Lee", yearGroup: "Y2", subjects: ["MATHS"], status: "TRIAL", guardians: { create: { guardianId: sophieUserGuardian.id } } },
  })
  const trialBooking = await db.booking.create({
    data: { occurrenceId: nextTrial.id, learnerId: sophie.id, type: "TRIAL", status: "CONFIRMED", rateCode: "TRIAL", unitPence: 1000, durationMins: 45, pricePence: 1000, bookedByGuardianId: sophieUserGuardian.id, attendance: { create: {} } },
  })
  const trialInv = await db.invoice.create({
    data: { number: "SS-2026-01000", guardianId: sophieUserGuardian.id, status: "PAID", issuedAt: addDays(now, -2), dueAt: addDays(now, -2), subtotalPence: 1000, totalPence: 1000, paidPence: 1000,
      lines: { create: { description: "Trial session — Sophie (Year 2 Maths)", unitPence: 1000, totalPence: 1000, bookingId: trialBooking.id, serviceDate: nextTrial.startsAt } } },
  })
  await db.payment.create({ data: { guardianId: sophieUserGuardian.id, amountPence: 1000, method: "CARD", status: "SUCCEEDED", providerRef: "sim_pi_trial_seed_0001", idempotencyKey: "seed-trial-1", settledAt: addDays(now, -2), allocations: { create: { invoiceId: trialInv.id, amountPence: 1000 } } } })

  // ── Enquiries
  await db.enquiry.createMany({
    data: [
      { guardianName: "Hannah Lee", email: "hannah.lee@example.test", phone: "07700 900108", childFirstName: "Sophie", yearGroup: "Y2", subjects: ["MATHS"], availability: "Saturday mornings", status: "TRIAL_BOOKED", contactConsent: true, source: "Word of mouth", learnerId: sophie.id, trialBookingId: trialBooking.id, guardianId: sophieUserGuardian.id, history: [{ status: "NEW", at: addDays(now, -4).toISOString() }, { status: "TRIAL_BOOKED", at: addDays(now, -2).toISOString() }] },
      { guardianName: "Rachel Green", email: "rachel.green@example.test", phone: "07700 900109", childFirstName: "Ethan", yearGroup: "Y4", subjects: ["MATHS", "ENGLISH"], availability: "Mon or Wed after school", message: "Ethan finds times tables tricky and is losing confidence.", status: "NEW", contactConsent: true, source: "Local Facebook group", history: [{ status: "NEW", at: addDays(now, -1).toISOString() }] },
      { guardianName: "Ben Turner", email: "ben.turner@example.test", childFirstName: "Lily", yearGroup: "RECEPTION", subjects: ["PHONICS"], availability: "Tuesdays", status: "CONTACTED", contactConsent: true, source: "School newsletter", history: [{ status: "NEW", at: addDays(now, -6).toISOString() }, { status: "CONTACTED", at: addDays(now, -5).toISOString() }] },
      { guardianName: "Jane Clarke", email: "jane.clarke@example.test", childFirstName: "Leo", yearGroup: "Y1", subjects: ["READING"], status: "NEW", possibleDuplicate: true, contactConsent: true, message: "Could Leo also join a reading group?", history: [{ status: "NEW", at: addDays(now, -1).toISOString() }] },
    ],
  })

  // ── Waitlist
  await db.waitlistEntry.create({ data: { learnerId: learners["Zara"]!.id, subject: "READING", yearGroup: "Y6", availability: "Thursday after school" } })

  // ── Invoices: monthly in arrears per payer for completed sessions; current block issued.
  const payers = await db.guardian.findMany({ where: { userId: { not: null }, links: { some: { isPayer: true } } }, include: { links: { where: { isPayer: true } } } })
  for (const p of payers) {
    const learnerIds = p.links.map((l) => l.learnerId)
    const bookings = await db.booking.findMany({ where: { learnerId: { in: learnerIds }, type: "REGULAR" }, include: { occurrence: { include: { group: true } }, learner: true }, orderBy: { occurrence: { startsAt: "asc" } } })
    if (!bookings.length) continue
    const past = bookings.filter((b) => b.status === "COMPLETED")
    const future = bookings.filter((b) => b.status === "CONFIRMED")
    const blocks = [past.slice(0, Math.ceil(past.length / 2)), past.slice(Math.ceil(past.length / 2)), future]
    let idx = 0
    for (const block of blocks) {
      if (!block.length) continue
      const total = block.reduce((s, b) => s + b.pricePence, 0)
      const n = await db.$queryRawUnsafe<{ n: bigint }[]>(`SELECT nextval('invoice_number_seq') AS n`)
      const issued = idx === 0 ? addDays(now, -40) : idx === 1 ? addDays(now, -18) : addDays(now, -3)
      const isPaid = idx < 2 && !(idx === 1 && p.lastName === "Harris")
      const inv = await db.invoice.create({
        data: {
          number: `SS-${new Date().getFullYear()}-${String(Number(n[0]!.n)).padStart(5, "0")}`, guardianId: p.id,
          status: isPaid ? "PAID" : "ISSUED", issuedAt: issued, dueAt: addDays(issued, 7), subtotalPence: total, totalPence: total, paidPence: isPaid ? total : 0,
          lines: { create: block.map((b) => ({ description: `${b.learner.firstName} — ${b.occurrence.group.name} (${b.durationMins} min @ £${(b.unitPence / 100).toFixed(2)}/hr)`, unitPence: b.unitPence, quantity: b.durationMins / 60, totalPence: b.pricePence, bookingId: b.id, serviceDate: b.occurrence.startsAt })) },
        },
      })
      if (isPaid) {
        await db.payment.create({ data: { guardianId: p.id, amountPence: total, method: idx === 0 && p.lastName === "Shah" ? "BANK_TRANSFER" : "CARD", status: "SUCCEEDED", providerRef: `sim_pi_seed_${inv.number}`, idempotencyKey: `seed-${inv.id}`, settledAt: addDays(issued, 2), reconciled: idx === 0, reference: p.lastName.toUpperCase(), allocations: { create: { invoiceId: inv.id, amountPence: total } } } })
      }
      idx++
    }
  }

  // ── Weekly reports for past weeks (sent), last week awaiting approval
  const weekStarts: Date[] = []
  for (let w = 5; w >= 1; w--) weekStarts.push(new Date(startOfWeek(addDays(london(now), -7 * w), { weekStartsOn: 1 }).getTime()))
  for (const [name, k] of Object.entries(learners)) {
    for (const ws of weekStarts) {
      const we = new Date(endOfWeek(london(ws), { weekStartsOn: 1 }).getTime())
      const ev = await db.evidence.findMany({ where: { learnerId: k.id, occurrence: { startsAt: { gte: ws, lte: we } } }, include: { objective: true, occurrence: { include: { group: true } } } })
      if (!ev.length) continue
      const isLast = ws.getTime() === weekStarts[weekStarts.length - 1]!.getTime()
      const e = ev[ev.length - 1]!
      const levelWord = e.level.toLowerCase().replace("_", " ")
      await db.weeklyReport.create({
        data: {
          learnerId: k.id, periodStart: ws, periodEnd: we,
          summary: `${name} attended ${e.occurrence!.group.name.split(" · ")[0]}. Working on: ${e.objective?.description ?? "the lesson objective"} — ${levelWord} (${e.scoreNum}/${e.scoreDen}). ${e.observation ?? ""}`.trim(),
          strengths: e.level === "SECURE" || e.level === "EXTENDING" ? e.objective?.description : null,
          target: e.nextAction, homeActivity: "Try five minutes of practice from this week's sheet together.",
          attendanceNote: `${ev.length} attended, 0 absent, 0 cancelled by tutor`, evidenceIds: ev.map((x) => x.id), flags: [],
          status: isLast ? "AWAITING_APPROVAL" : "SENT", approvedById: isLast ? null : owner.id, approvedAt: isLast ? null : we, sentAt: isLast ? null : we,
          recipients: isLast ? [] : [k.guardianId], readAt: isLast ? null : addDays(we, 1),
        },
      })
    }
  }

  // ── Messages
  const jane = await db.user.findUniqueOrThrow({ where: { email: "jane.clarke@example.test" } })
  const t1 = await db.thread.create({ data: { guardianId: guardians["Clarke"]!.id, learnerId: learners["Ava"]!.id, subject: "Fractions homework", category: "QUESTION", status: "OPEN" } })
  await db.message.create({ data: { threadId: t1.id, authorId: jane.id, body: "Hi Olivia — Ava enjoyed the fraction strips! Is there anything else we can do at home to help with number lines?", createdAt: addDays(now, -1) } })
  const tom = await db.user.findUniqueOrThrow({ where: { email: "tom.okafor@example.test" } })
  const t2 = await db.thread.create({ data: { guardianId: guardians["Okafor"]!.id, learnerId: learners["Mia"]!.id, subject: "Quick call about reading targets", category: "CALL_REQUEST", status: "RESOLVED" } })
  await db.message.create({ data: { threadId: t2.id, authorId: tom.id, body: "Could we have a 10-minute call about Mia's reading targets?", createdAt: addDays(now, -9) } })
  await db.message.create({ data: { threadId: t2.id, authorId: owner.id, body: "Of course — I've called and we agreed to focus on inference questions. Thanks Tom!", createdAt: addDays(now, -8) } })

  // ── Incident (restricted)
  const lastMonOcc = await db.occurrence.findFirst({ where: { group: { name: { startsWith: "Monday" } }, endsAt: { lt: now } }, orderBy: { startsAt: "desc" } })
  await db.incident.create({
    data: { learnerId: learners["Oscar"]!.id, occurrenceId: lastMonOcc?.id, category: "COLLECTION", occurredAt: lastMonOcc?.endsAt ?? now, description: "Parent arrived 20 minutes late. Child supervised throughout; parent called at 17:05 and confirmed on way.", actionsTaken: "Child remained with tutor; parent identity verified on arrival.", status: "RESOLVED", followUp: "Reminder of late-collection policy sent.", reportedById: owner.id },
  })

  // ── Audit trail starter
  await db.auditEvent.create({ data: { actorId: owner.id, actorRole: "OWNER", action: "system.seed", entityType: "System", summary: "Synthetic demonstration data loaded (no real child data)" } })

  console.log("Seed complete.")
  console.log(`Staff:   olivia@studysprouts.test (owner/instructor/safeguarding) · sam@studysprouts.test (instructor) · fiona@studysprouts.test (finance)`)
  console.log(`Parents: jane.clarke@example.test · priya.shah@example.test · daniel.brooks@example.test · emma.brooks@example.test …`)
  console.log(`Password for all demo accounts: ${PASSWORD}`)
}

const TERMS_BODY = `1. Service. Study Sprouts provides face-to-face, workbook-led small-group tuition in Phonics, Reading, Maths and English for Reception to Year 6 in Rochester, Kent. Groups never exceed four children.

2. Prices. Trial session: £10 per session, with no obligation to continue and no automatic renewal. Reception–Year 2: £18 per child per hour. Year 3–Year 6: £22 per child per hour. The price band follows your child's school year, not the level they are working at. The price applying to each booking is fixed when you book.

3. Booking and payment. Regular sessions are invoiced in advance for the sessions allocated to your child. Payment is by secure card checkout or bank transfer. We never store card numbers.

4. Cancellations by you. Cancel at least 24 hours before a session to receive account credit for a make-up session (valid for 28 days). Later cancellations and no-shows are not normally credited. Your statutory rights are not affected.

5. Cancellations by us. If we cancel a session (for example illness, closure or severe weather) you will receive full credit or a refund for the unused session.

6. Supervision and collection. Children may only be collected by adults you have authorised. We will never release a child to an unverified adult.

7. Progress information. Weekly updates describe observed progress in tuition. They are not school grades or official assessments.

8. Changes and withdrawal. You may pause or withdraw at any time from your portal; future bookings will be cancelled in line with these terms.`

const PRIVACY_BODY = `Who we are. Study Sprouts Tutoring, Rochester, Kent, is the controller of the personal information you give us.

What we collect. Guardian contact details; your child's name, school year, subjects and availability; learning evidence and progress notes; necessary safety information (emergency contacts, allergies, authorised collectors); payment records (not card numbers).

Why. To provide tuition you have asked for (contract), to keep children safe (legal obligation / vital interests), and — only if you opt in — to send marketing updates (consent).

Sensitive information. Medical and support information is restricted to staff who need it and is never used for automated decisions or shared in routine exports.

Your rights. You can ask to access, correct, restrict or delete your information, or receive a copy. Use "Privacy & data" in your portal or contact us. You can withdraw optional consents at any time without affecting tuition.

Retention. We keep records only as long as needed for tuition, safeguarding and legal obligations.`

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => db.$disconnect())
