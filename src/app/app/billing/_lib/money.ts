/** Parse a pounds string ("12.50", "£12.50") into integer pence; null if invalid. */
export function parsePounds(input: FormDataEntryValue | null | undefined): number | null {
  if (input == null) return null
  const s = String(input).replace(/[£,\s]/g, "")
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null
  return Math.round(parseFloat(s) * 100)
}

export function penceToPoundsInput(p: number) {
  return (p / 100).toFixed(2)
}
