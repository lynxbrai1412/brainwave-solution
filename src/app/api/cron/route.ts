import { NextResponse } from "next/server"
import { timingSafeEqual } from "node:crypto"
import { runScheduledJobs } from "@/lib/server/jobs"

function authorised(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret) return false
  const header = request.headers.get("authorization") ?? ""
  const url = new URL(request.url)
  const provided = header.startsWith("Bearer ")
    ? header.slice(7)
    : process.env.NODE_ENV !== "production"
      ? url.searchParams.get("key") ?? ""
      : ""
  const a = Buffer.from(provided)
  const b = Buffer.from(secret)
  return a.length === b.length && timingSafeEqual(a, b)
}

async function handle(request: Request) {
  if (!authorised(request)) return NextResponse.json({ error: "unauthorised" }, { status: 401 })
  const result = await runScheduledJobs()
  return NextResponse.json({ ok: true, ranAt: new Date().toISOString(), result })
}

export const GET = handle
export const POST = handle
