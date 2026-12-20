"use client"

import * as React from "react"

export type SaveState = "idle" | "dirty" | "saving" | "saved" | "error"

/** Debounced autosave. `save` returns true on success. Dirty state is derived by comparing against the last saved value. */
export function useAutosave<T>(value: T, save: (v: T) => Promise<boolean>, opts: { delay?: number; enabled?: boolean } = {}) {
  const { delay = 900, enabled = true } = opts
  const [committed, setCommitted] = React.useState(value)
  const [phase, setPhase] = React.useState<"idle" | "saving" | "saved" | "error">("idle")
  const [savedAt, setSavedAt] = React.useState<Date | null>(null)
  const saveRef = React.useRef(save)
  const latest = React.useRef(value)
  React.useEffect(() => {
    saveRef.current = save
    latest.current = value
  })

  const run = React.useCallback(async (v: T) => {
    setPhase("saving")
    const ok = await saveRef.current(v)
    setPhase(ok ? "saved" : "error")
    if (ok) {
      setCommitted(v)
      setSavedAt(new Date())
    }
    return ok
  }, [])

  const flush = React.useCallback(() => run(latest.current), [run])

  const dirty = !Object.is(value, committed)
  React.useEffect(() => {
    if (!enabled || !dirty) return
    const t = setTimeout(() => void run(value), delay)
    return () => clearTimeout(t)
  }, [value, dirty, delay, enabled, run])

  const state: SaveState = phase === "saving" ? "saving" : phase === "error" ? "error" : dirty ? "dirty" : phase
  return { state, savedAt, flush }
}

export function SaveIndicator({ state, savedAt }: { state: SaveState; savedAt: Date | null }) {
  const text =
    state === "saving" ? "Saving…"
    : state === "dirty" ? "Unsaved changes"
    : state === "error" ? "Not saved — kept on this device"
    : state === "saved" && savedAt ? `Saved ${savedAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" })}`
    : ""
  return (
    <span aria-live="polite" className={state === "error" ? "text-xs font-medium text-destructive" : "text-xs text-muted-foreground"}>
      {text}
    </span>
  )
}
