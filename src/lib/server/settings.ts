import "server-only"
import { db } from "@/lib/db"
import { DEFAULT_SETTINGS, type OperatingSettings } from "@/lib/constants"

export async function getSettings(): Promise<OperatingSettings> {
  const rows = await db.setting.findMany()
  const out = { ...DEFAULT_SETTINGS } as OperatingSettings
  for (const r of rows) {
    if (r.key in out) (out as Record<string, unknown>)[r.key] = r.value
  }
  return out
}

export async function setSetting(key: keyof OperatingSettings, value: string | number, userId?: string) {
  await db.setting.upsert({
    where: { key },
    create: { key, value, updatedBy: userId },
    update: { value, updatedBy: userId },
  })
}
