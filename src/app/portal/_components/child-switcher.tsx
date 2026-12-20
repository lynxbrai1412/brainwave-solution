"use client"

import Link from "next/link"
import { ChevronsUpDownIcon, SproutIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

export function ChildSwitcher({ kids }: { kids: { id: string; name: string; year: string }[] }) {
  if (kids.length === 0) return null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="h-9 gap-1.5">
          <SproutIcon className="text-primary" />
          <span className="max-w-28 truncate">{kids.length === 1 ? kids[0]!.name : "My children"}</span>
          <ChevronsUpDownIcon className="opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuLabel>Switch child</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {kids.map((k) => (
          <DropdownMenuItem key={k.id} asChild>
            <Link href={`/portal/children/${k.id}`}>
              <span className="flex-1">{k.name}</span>
              <span className="text-xs text-muted-foreground">{k.year}</span>
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
