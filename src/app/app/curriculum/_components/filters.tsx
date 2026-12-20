"use client"

import { useRouter, useSearchParams, usePathname } from "next/navigation"
import { useRef, useTransition } from "react"
import { Input } from "@/components/ui/input"
import { SearchIcon } from "lucide-react"

/** Debounced URL-synced search box (keeps filters in the URL so position is preserved on return). */
export function SearchBox({ placeholder, param = "q" }: { placeholder: string; param?: string }) {
  const router = useRouter()
  const pathname = usePathname()
  const sp = useSearchParams()
  const [, start] = useTransition()
  const t = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  return (
    <div className="relative w-full sm:w-72">
      <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        type="search"
        aria-label={placeholder}
        placeholder={placeholder}
        defaultValue={sp.get(param) ?? ""}
        className="pl-8"
        onChange={(e) => {
          const v = e.target.value
          clearTimeout(t.current)
          t.current = setTimeout(() => {
            const next = new URLSearchParams(sp.toString())
            if (v) next.set(param, v)
            else next.delete(param)
            start(() => router.replace(`${pathname}?${next.toString()}`))
          }, 250)
        }}
      />
    </div>
  )
}
