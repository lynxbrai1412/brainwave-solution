"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { SearchIcon, SproutIcon, UsersIcon, HouseIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/ui/kbd"
import {
  CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from "@/components/ui/command"
import { searchAction, type SearchHit } from "@/app/app/search-action"

export function GlobalSearch() {
  const [open, setOpen] = React.useState(false)
  const [q, setQ] = React.useState("")
  const [hits, setHits] = React.useState<SearchHit[]>([])
  const router = useRouter()

  React.useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        setOpen((o) => !o)
      }
    }
    document.addEventListener("keydown", down)
    return () => document.removeEventListener("keydown", down)
  }, [])

  React.useEffect(() => {
    if (q.trim().length < 2) return
    const t = setTimeout(async () => setHits(await searchAction(q)), 150)
    return () => clearTimeout(t)
  }, [q])
  const visible = q.trim().length < 2 ? [] : hits

  const groups = {
    learner: visible.filter((h) => h.kind === "learner"),
    family: visible.filter((h) => h.kind === "family"),
    group: visible.filter((h) => h.kind === "group"),
  }
  const go = (href: string) => {
    setOpen(false)
    setQ("")
    router.push(href)
  }

  return (
    <>
      <Button
        variant="outline"
        className="h-9 w-full justify-start gap-2 bg-background text-muted-foreground sm:w-72"
        onClick={() => setOpen(true)}
      >
        <SearchIcon className="size-4" />
        <span className="flex-1 text-left text-sm">Search learners, families, groups…</span>
        <Kbd className="hidden sm:inline-flex">⌘K</Kbd>
      </Button>
      <CommandDialog open={open} onOpenChange={setOpen} title="Search" description="Search learners, families and groups" shouldFilter={false}>
        <CommandInput placeholder="Type a name…" value={q} onValueChange={setQ} />
        <CommandList>
          <CommandEmpty>{q.length < 2 ? "Type at least two letters." : "No matches you are permitted to see."}</CommandEmpty>
          {groups.learner.length > 0 && (
            <CommandGroup heading="Learners">
              {groups.learner.map((h) => (
                <CommandItem key={h.href} value={h.href} onSelect={() => go(h.href)}>
                  <SproutIcon /> <span>{h.title}</span> <span className="ml-auto text-xs text-muted-foreground">{h.subtitle}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          {groups.family.length > 0 && (
            <CommandGroup heading="Families">
              {groups.family.map((h) => (
                <CommandItem key={h.href} value={h.href} onSelect={() => go(h.href)}>
                  <HouseIcon /> <span>{h.title}</span> <span className="ml-auto text-xs text-muted-foreground">{h.subtitle}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          {groups.group.length > 0 && (
            <CommandGroup heading="Groups">
              {groups.group.map((h) => (
                <CommandItem key={h.href} value={h.href} onSelect={() => go(h.href)}>
                  <UsersIcon /> <span>{h.title}</span> <span className="ml-auto text-xs text-muted-foreground">{h.subtitle}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
        </CommandList>
      </CommandDialog>
    </>
  )
}
