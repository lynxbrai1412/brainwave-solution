// Browser smoke test: signs in as each role, visits key routes, checks for errors
// and role-scoping. Usage: BASE_URL=http://localhost:3000 node scripts/smoke.mjs [--shots dir]
import { chromium } from "playwright"
import fs from "node:fs"
import path from "node:path"

const BASE = process.env.BASE_URL ?? "http://localhost:3000"
const PASSWORD = "Sprouts2026!"
const shotsIdx = process.argv.indexOf("--shots")
const SHOTS = shotsIdx > -1 ? process.argv[shotsIdx + 1] : null
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true })

const PUBLIC = ["/", "/book-trial", "/enquire", "/privacy", "/terms", "/login", "/register", "/forgot-password"]
const OWNER = [
  "/app", "/app/enquiries", "/app/calendar", "/app/groups", "/app/groups/new", "/app/families", "/app/learners",
  "/app/curriculum", "/app/curriculum/templates", "/app/resources", "/app/assessments", "/app/assessments/new",
  "/app/reports", "/app/messages", "/app/billing", "/app/safeguarding", "/app/analytics", "/app/settings",
  "/app/audit", "/app/account", "/app/account/security",
]
const PARENT = ["/portal", "/portal/bookings", "/portal/payments", "/portal/reports", "/portal/messages", "/portal/account"]

const failures = []
let checked = 0

async function login(page, email) {
  await page.goto(`${BASE}/login`)
  await page.fill("#email", email)
  await page.fill("#password", PASSWORD)
  await Promise.all([page.waitForURL(/\/(app|portal)/, { timeout: 20000 }), page.click("button[type=submit]")])
}

async function visit(page, route, label, { expectBlocked = false } = {}) {
  const errors = []
  const onErr = (m) => m.type() === "error" && !/favicon|Download the React DevTools/.test(m.text()) && errors.push(m.text())
  const onPageErr = (e) => errors.push(String(e))
  page.on("console", onErr)
  page.on("pageerror", onPageErr)
  const res = await page.goto(`${BASE}${route}`, { waitUntil: "networkidle" }).catch((e) => ({ status: () => 0, e }))
  const status = res.status()
  const body = await page.locator("body").innerText().catch(() => "")
  page.off("console", onErr)
  page.off("pageerror", onPageErr)
  checked++
  const serverError = status >= 500 || /Application error|Unhandled Runtime Error|Internal Server Error/.test(body)
  if (expectBlocked) {
    const blocked = status === 403 || status === 404 || /forbidden|not found|403|404/i.test(body) || !page.url().includes(route)
    if (!blocked) failures.push(`${label} ${route}: expected to be blocked but got ${status}`)
  } else if (serverError || status >= 400) {
    failures.push(`${label} ${route}: HTTP ${status}${serverError ? " (error page)" : ""}`)
  } else if (errors.length) {
    failures.push(`${label} ${route}: console errors → ${errors.slice(0, 2).join(" | ").slice(0, 300)}`)
  }
  if (SHOTS && !expectBlocked) {
    const name = `${label}${route.replace(/\//g, "_") || "_home"}.png`
    await page.screenshot({ path: path.join(SHOTS, name), fullPage: false })
  }
}

async function firstLink(page, prefix) {
  const hrefs = await page.$$eval(`a[href^="${prefix}"]`, (as) => as.map((a) => a.getAttribute("href")))
  return hrefs.find((h) => h && h.length > prefix.length && !h.endsWith("/new") && !h.includes("?"))
}

const browser = await chromium.launch()
try {
  // Public
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } })
    const page = await ctx.newPage()
    for (const r of PUBLIC) await visit(page, r, "public")
    await visit(page, "/app", "anon", { expectBlocked: true })
    await visit(page, "/portal", "anon", { expectBlocked: true })
    await ctx.close()
  }
  // Owner
  {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } })
    const page = await ctx.newPage()
    await login(page, "olivia@studysprouts.test")
    for (const r of OWNER) await visit(page, r, "owner")
    // detail pages discovered from lists
    for (const [list, prefix] of [
      ["/app/enquiries", "/app/enquiries/"], ["/app/families", "/app/families/"], ["/app/learners", "/app/learners/"],
      ["/app/groups", "/app/groups/"], ["/app/resources", "/app/resources/"], ["/app/reports", "/app/reports/"],
      ["/app/billing", "/app/billing/invoices/"], ["/app/messages", "/app/messages/"], ["/app/calendar", "/app/sessions/"],
      ["/app/assessments", "/app/assessments/"],
    ]) {
      await page.goto(`${BASE}${list}`, { waitUntil: "networkidle" })
      const href = await firstLink(page, prefix)
      if (href) await visit(page, href, "owner-detail")
      else failures.push(`owner: no detail link found on ${list} for ${prefix}`)
    }
    await ctx.close()
  }
  // Instructor (no billing/settings)
  {
    const ctx = await browser.newContext()
    const page = await ctx.newPage()
    await login(page, "sam@studysprouts.test")
    for (const r of ["/app", "/app/calendar", "/app/learners", "/app/reports"]) await visit(page, r, "instructor")
    for (const r of ["/app/billing", "/app/settings", "/app/audit", "/app/safeguarding"]) await visit(page, r, "instructor", { expectBlocked: true })
    await ctx.close()
  }
  // Finance (no learners/safeguarding)
  {
    const ctx = await browser.newContext()
    const page = await ctx.newPage()
    await login(page, "fiona@studysprouts.test")
    for (const r of ["/app", "/app/billing"]) await visit(page, r, "finance")
    for (const r of ["/app/learners", "/app/safeguarding", "/app/settings"]) await visit(page, r, "finance", { expectBlocked: true })
    await ctx.close()
  }
  // Parent (mobile)
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
    const page = await ctx.newPage()
    await login(page, "jane.clarke@example.test")
    for (const r of PARENT) await visit(page, r, "parent")
    await page.goto(`${BASE}/portal`, { waitUntil: "networkidle" })
    const child = await firstLink(page, "/portal/children/")
    if (child) await visit(page, child, "parent-detail")
    await page.goto(`${BASE}/portal/payments`, { waitUntil: "networkidle" })
    const inv = await firstLink(page, "/portal/payments/")
    if (inv) await visit(page, inv, "parent-detail")
    await page.goto(`${BASE}/portal/reports`, { waitUntil: "networkidle" })
    const rep = await firstLink(page, "/portal/reports/")
    if (rep) await visit(page, rep, "parent-detail")
    for (const r of ["/app", "/app/billing"]) await visit(page, r, "parent", { expectBlocked: true })
    await ctx.close()
  }
} finally {
  await browser.close()
}

console.log(`Checked ${checked} page loads.`)
if (failures.length) {
  console.log(`\n${failures.length} problem(s):`)
  for (const f of failures) console.log(" - " + f)
  process.exit(1)
} else {
  console.log("All smoke checks passed.")
}
