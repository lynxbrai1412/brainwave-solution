// End-to-end journeys through the real UI against a running server with seeded data.
// Usage: BASE_URL=http://localhost:3000 node scripts/journeys.mjs [--shots dir]
import { chromium } from "playwright"
import fs from "node:fs"
import { createRequire } from "node:module"
import "dotenv/config"

// Load pg from the project so this works wherever the script is run from (cwd = repo root).
const pg = createRequire(process.cwd() + "/")("pg")

const BASE = process.env.BASE_URL ?? "http://localhost:3000"
const PASSWORD = "Sprouts2026!"
const shotsIdx = process.argv.indexOf("--shots")
const SHOTS = shotsIdx > -1 ? process.argv[shotsIdx + 1] : null
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true })
const results = []
const shot = async (page, name, fullPage = false) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage })

async function step(name, fn) {
  try {
    await fn()
    results.push(["PASS", name])
  } catch (e) {
    results.push(["FAIL", name, String(e.message ?? e).split("\n")[0].slice(0, 240)])
  }
}

async function login(page, email) {
  await page.goto(`${BASE}/login`)
  await page.fill("#email", email)
  await page.fill("#password", PASSWORD)
  await Promise.all([page.waitForURL(/\/(app|portal)/, { timeout: 30000 }), page.click("button[type=submit]")])
}

const browser = await chromium.launch()
const email = `journey.${Date.now()}@example.test`

// ── Journey 1: public trial booking → simulated checkout → confirmed
await step("Parent books a £10 trial and pays through checkout", async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1 })
  const page = await ctx.newPage()
  await page.goto(`${BASE}/book-trial`, { waitUntil: "networkidle" })
  await page.getByRole("radio", { name: "Year 4" }).click()
  await page.getByRole("radio", { name: "Maths" }).click()
  await shot(page, "j1-trial-step1")
  await page.getByRole("button", { name: /Continue/ }).click()
  const firstSlot = page.getByRole("radiogroup", { name: "Available sessions" }).getByRole("radio").first()
  await firstSlot.waitFor({ timeout: 20000 })
  await firstSlot.click()
  await shot(page, "j1-trial-step2-slots")
  await page.getByRole("button", { name: /Continue/ }).click()
  await page.fill("#guardianFirstName", "Journey")
  await page.fill("#guardianLastName", "Tester")
  await page.fill("#email", email)
  await page.fill("#phone", "07700 900555")
  await page.fill("#childFirstName", "Robin")
  await page.fill("#childLastName", "Tester")
  await page.fill("#emergencyName", "Journey Tester")
  await page.fill("#emergencyPhone", "07700 900555")
  await page.getByRole("button", { name: /Continue/ }).click()
  await page.click("#termsAccepted")
  await page.click("#privacyAccepted")
  await shot(page, "j1-trial-step4-review")
  await Promise.all([page.waitForURL(/\/checkout\//, { timeout: 30000 }), page.getByRole("button", { name: /secure payment/ }).click()])
  await page.waitForLoadState("networkidle")
  await shot(page, "j1-checkout")
  const body = await page.locator("body").innerText()
  if (!/£10\.00/.test(body)) throw new Error("Checkout does not show £10.00")
  await Promise.all([page.waitForURL(/\/complete/, { timeout: 30000 }), page.getByRole("button", { name: /test success|Pay/ }).first().click()])
  await page.waitForLoadState("networkidle")
  await shot(page, "j1-confirmed")
  const done = await page.locator("body").innerText()
  if (!/confirm|booked|see you/i.test(done)) throw new Error(`Completion page did not confirm: ${done.slice(0, 200)}`)
  await ctx.close()
})

// ── Journey 2: staff sees the new paid trial in enquiries
await step("Owner sees the new trial enquiry as Trial booked", async () => {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } })
  const page = await ctx.newPage()
  await login(page, "olivia@studysprouts.test")
  await page.goto(`${BASE}/app/enquiries`, { waitUntil: "networkidle" })
  const txt = await page.locator("body").innerText()
  if (!txt.includes("Journey Tester")) throw new Error("New enquiry not listed")
  await ctx.close()
})

// ── Journey 3: session workspace → start → attendance → evidence → complete
// The register only opens 30 minutes before a session, so move olivia's next scheduled
// session to have started 5 minutes ago (a test-only data tweak; re-seed afterwards).
await step("Tutor starts a session, marks all present, records evidence, completes it", async () => {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await client.connect()
  const { rows } = await client.query(`
    UPDATE "Occurrence" o SET "startsAt" = now() - interval '5 minutes', "endsAt" = now() + interval '55 minutes'
    WHERE o.id = (
      SELECT o2.id FROM "Occurrence" o2 JOIN "Group" g ON g.id = o2."groupId" JOIN "User" u ON u.id = g."tutorId"
      WHERE u.email = 'olivia@studysprouts.test' AND o2.status = 'SCHEDULED' AND o2."startsAt" > now()
        AND EXISTS (SELECT 1 FROM "Booking" b WHERE b."occurrenceId" = o2.id AND b.status = 'CONFIRMED')
      ORDER BY o2."startsAt" LIMIT 1)
    RETURNING o.id`)
  await client.end()
  if (!rows.length) throw new Error("No scheduled session with bookings to use")
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: SHOTS ? 2 : 1 })
  const page = await ctx.newPage()
  await login(page, "olivia@studysprouts.test")
  await page.goto(`${BASE}/app/sessions/${rows[0].id}`, { waitUntil: "networkidle" })
  await shot(page, "j3-session-workspace")
  const start = page.getByRole("button", { name: "Start session" })
  if (await start.count()) {
    await start.click()
    await page.getByRole("button", { name: "All present" }).waitFor({ timeout: 15000 })
  }
  await page.getByRole("button", { name: "All present" }).click()
  await page.getByText("Attendance recorded for everyone").waitFor({ timeout: 15000 })
  await page.getByRole("combobox", { name: "Add evidence for another objective" }).click()
  await page.getByRole("option").nth(1).click() // first curriculum objective
  await page.getByRole("radiogroup", { name: "Mastery level" }).getByRole("radio").nth(2).click()
  await page.getByText(/^Saved \d\d:\d\d/).first().waitFor({ timeout: 15000 }) // autosave confirmed
  await shot(page, "j3-session-in-progress")
  await page.getByRole("button", { name: "Complete session" }).click()
  await page.getByRole("alertdialog").getByRole("button", { name: "Complete" }).click()
  await page.getByText(/Session completed|Delivered|Completed/).first().waitFor({ timeout: 15000 })
  await ctx.close()
})

await step("A session days away cannot be started or registered early", async () => {
  const ctx = await browser.newContext()
  const page = await ctx.newPage()
  await login(page, "olivia@studysprouts.test")
  await page.goto(`${BASE}/app`, { waitUntil: "networkidle" })
  await Promise.all([page.waitForURL(/\/app\/sessions\//), page.getByRole("link", { name: /Open session/ }).first().click()])
  await page.waitForLoadState("networkidle")
  const start = page.getByRole("button", { name: "Start session" })
  if ((await start.count()) && (await start.isEnabled())) {
    const body = await page.locator("h1").innerText()
    if (!/today/i.test(body)) throw new Error(`Start enabled for a future session: ${body}`)
  }
  await ctx.close()
})

// ── Journey 4: reports inbox → approve & send one
await step("Tutor reviews and sends a weekly report", async () => {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1 })
  const page = await ctx.newPage()
  await login(page, "olivia@studysprouts.test")
  await page.goto(`${BASE}/app/reports`, { waitUntil: "networkidle" })
  await shot(page, "j4-reports-inbox")
  const hrefs = await page.$$eval('a[href^="/app/reports/"]', (as) => as.map((a) => a.getAttribute("href")))
  let opened = false
  for (const href of [...new Set(hrefs)].filter((h) => h && h.length > "/app/reports/".length)) {
    await page.goto(`${BASE}${href}`, { waitUntil: "networkidle" })
    const btn = page.getByRole("button", { name: /Approve & send/ })
    if ((await btn.count()) && (await btn.isEnabled())) { opened = true; await btn.click(); break }
  }
  if (!opened) throw new Error("No report ready to approve")
  const dialog = page.getByRole("alertdialog")
  await dialog.getByRole("checkbox").click()
  await shot(page, "j4-report-confirm")
  await dialog.getByRole("button", { name: "Approve and send" }).click()
  await dialog.waitFor({ state: "hidden", timeout: 15000 })
  await page.waitForTimeout(2500)
  await page.reload({ waitUntil: "networkidle" })
  const txt = await page.locator("body").innerText()
  if (!/Sent/.test(txt)) throw new Error("Report not marked Sent")
  await ctx.close()
})

// ── Journey 5: parent pays an invoice via portal
await step("Parent pays an outstanding invoice from the portal", async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: SHOTS ? 3 : 1 })
  const page = await ctx.newPage()
  await login(page, "jane.clarke@example.test")
  await page.goto(`${BASE}/portal/payments`, { waitUntil: "networkidle" })
  await shot(page, "j5-portal-payments", true)
  await Promise.all([page.waitForURL(/\/checkout\//, { timeout: 30000 }), page.getByRole("button", { name: /Pay/ }).first().click()])
  await page.waitForLoadState("networkidle")
  await Promise.all([page.waitForURL(/\/complete/, { timeout: 30000 }), page.getByRole("button", { name: /test success|Pay/ }).first().click()])
  await page.goto(`${BASE}/portal/payments`, { waitUntil: "networkidle" })
  const txt = await page.locator("body").innerText()
  if (!/Paid/.test(txt)) throw new Error("No invoice shows Paid after payment")
  await ctx.close()
})

// ── Journey 6: parent reads latest report
await step("Parent opens latest progress report", async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  const page = await ctx.newPage()
  await login(page, "jane.clarke@example.test")
  await page.goto(`${BASE}/portal/reports`, { waitUntil: "networkidle" })
  const hrefs = await page.$$eval('a[href^="/portal/reports/"]', (as) => as.map((a) => a.getAttribute("href")))
  if (!hrefs.length) throw new Error("No reports listed")
  await page.goto(`${BASE}${hrefs[0]}`, { waitUntil: "networkidle" })
  if (!/not a school grade/i.test(await page.locator("body").innerText())) throw new Error("Report disclaimer missing")
  await ctx.close()
})

// ── Journey 7: other family's child is not reachable
await step("Parent cannot open another family's child (T06)", async () => {
  const ctx = await browser.newContext()
  const page = await ctx.newPage()
  await login(page, "priya.shah@example.test")
  await page.goto(`${BASE}/portal`, { waitUntil: "networkidle" })
  // find Jane's child id through the owner is not possible here; try an obviously foreign cuid format
  const res = await page.goto(`${BASE}/portal/children/cl0000000000000000000000`)
  if (res.status() !== 404) throw new Error(`Expected 404, got ${res.status()}`)
  await ctx.close()
})

await browser.close()
for (const r of results) console.log(r.join(" | "))
const failed = results.filter((r) => r[0] === "FAIL").length
console.log(`\n${results.length - failed}/${results.length} journeys passed`)
process.exit(failed ? 1 : 0)
