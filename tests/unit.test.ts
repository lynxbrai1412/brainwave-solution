import { describe, expect, it } from "vitest"
import { yearBand, MAX_SEATS } from "@/lib/constants"
import { pricePence, hourlyCodeFor } from "@/lib/server/pricing"
import { totpCode, verifyTotp, generateSecret } from "@/lib/server/totp"
import { weeklyOccurrences, londonFromISODate } from "@/lib/time"
import { formatGBP, formatTime, formatScore } from "@/lib/format"

describe("pricing (FIN-01, CUR-04)", () => {
  it("bands by school year only", () => {
    expect(yearBand("RECEPTION")).toBe("LOWER")
    expect(yearBand("Y2")).toBe("LOWER")
    expect(yearBand("Y3")).toBe("UPPER")
    expect(yearBand("Y6")).toBe("UPPER")
    expect(hourlyCodeFor("Y4")).toBe("UPPER_HOURLY")
  })
  it("prices per child by duration, rounded to pence (spec §16)", () => {
    expect(pricePence(1800, 60)).toBe(1800)
    expect(pricePence(2200, 60)).toBe(2200)
    expect(pricePence(2200, 45)).toBe(1650) // Year 3, 45 min = £16.50
    expect(pricePence(1800, 45)).toBe(1350)
    expect(4 * pricePence(1800, 60)).toBe(7200)
    expect(2 * pricePence(1800, 60) + 2 * pricePence(2200, 60)).toBe(8000)
    expect(1000 + 3 * pricePence(2200, 60)).toBe(7600)
  })
  it("hard cap is four", () => expect(MAX_SEATS).toBe(4))
})

describe("TOTP (MFA)", () => {
  it("matches RFC 6238 SHA-1 test vector", () => {
    // RFC 6238 secret "12345678901234567890" in base32
    const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"
    expect(totpCode(secret, 59_000)).toBe("287082")
    expect(totpCode(secret, 1111111109_000)).toBe("081804")
  })
  it("verifies a current code and rejects junk", () => {
    const s = generateSecret()
    expect(verifyTotp(s, totpCode(s))).toBe(true)
    expect(verifyTotp(s, "000000") && verifyTotp(s, "111111")).toBe(false)
    expect(verifyTotp(s, "abc")).toBe(false)
  })
})

describe("Europe/London scheduling (SCH-08 DST)", () => {
  it("keeps 16:00 local across the October clock change", () => {
    const occ = weeklyOccurrences({
      dayOfWeek: 1,
      startTime: "16:00",
      durationMins: 60,
      from: londonFromISODate("2026-10-12"),
      until: londonFromISODate("2026-11-03"),
    })
    expect(occ).toHaveLength(4)
    expect(occ.map((o) => formatTime(o.startsAt))).toEqual(["16:00", "16:00", "16:00", "16:00"])
    // BST (UTC+1) before 25 Oct, GMT after.
    expect(occ[0]!.startsAt.toISOString()).toBe("2026-10-12T15:00:00.000Z")
    expect(occ[3]!.startsAt.toISOString()).toBe("2026-11-02T16:00:00.000Z")
  })
})

describe("formatting", () => {
  it("formats GBP and scores", () => {
    expect(formatGBP(1650)).toBe("£16.50")
    expect(formatGBP(345600)).toBe("£3,456.00")
    expect(formatScore(5, 8)).toBe("5/8")
    expect(formatScore(null, null)).toBe("Not assessed")
  })
})
