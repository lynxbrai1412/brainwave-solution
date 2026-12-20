"use client"

import * as React from "react"
import { useActionState, useEffect, useRef } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import type { ActionResult } from "@/lib/action"

/**
 * <ActionForm action={serverAction}> — wraps a server action that returns ActionResult,
 * shows a toast on completion and refreshes the route. Field errors are exposed via
 * render-prop `children(state)` when needed.
 */
export function ActionForm({
  action,
  children,
  className,
  onSuccess,
  resetOnSuccess = false,
  refresh = true,
  successToast = true,
  id,
}: {
  action: (prev: ActionResult, formData: FormData) => Promise<ActionResult>
  children: React.ReactNode | ((state: ActionResult, pending: boolean) => React.ReactNode)
  className?: string
  onSuccess?: (state: ActionResult) => void
  resetOnSuccess?: boolean
  refresh?: boolean
  successToast?: boolean
  id?: string
}) {
  const [state, formAction, pending] = useActionState(action, { ok: true } as ActionResult)
  const router = useRouter()
  const formRef = useRef<HTMLFormElement>(null)
  const first = useRef(true)

  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    if (pending) return
    if (state.ok) {
      if (successToast && state.message) toast.success(state.message)
      if (resetOnSuccess) formRef.current?.reset()
      if (refresh) router.refresh()
      onSuccess?.(state)
    } else {
      toast.error(state.error)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, pending])

  return (
    <form ref={formRef} action={formAction} className={className} id={id}>
      {typeof children === "function" ? children(state, pending) : children}
    </form>
  )
}

export function FieldError({ state, name }: { state: ActionResult; name: string }) {
  if (state.ok || !state.fieldErrors?.[name]?.length) return null
  return <p className="text-sm text-destructive" role="alert">{state.fieldErrors[name]![0]}</p>
}
