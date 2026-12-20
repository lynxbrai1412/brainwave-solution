"use client"

import Link from "next/link"
import { LogOutIcon, ShieldIcon, UserIcon } from "lucide-react"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { initials } from "@/lib/format"
import { logoutAction } from "@/app/(auth)/actions"

export function UserMenu({ name, email, roleLabel, securityHref, accountHref }: { name: string; email: string; roleLabel: string; securityHref?: string; accountHref?: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="h-9 gap-2 px-1.5" aria-label="Account menu">
          <Avatar className="size-7">
            <AvatarFallback className="bg-primary/15 text-xs font-semibold text-primary">{initials(name)}</AvatarFallback>
          </Avatar>
          <span className="hidden text-sm font-medium md:inline">{name.split(" ")[0]}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="font-normal">
          <div className="text-sm font-medium">{name}</div>
          <div className="truncate text-xs text-muted-foreground">{email}</div>
          <div className="mt-1 text-xs text-muted-foreground">{roleLabel}</div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {securityHref && (
          <DropdownMenuItem asChild>
            <Link href={securityHref}><ShieldIcon /> Security &amp; MFA</Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem asChild>
          <Link href={accountHref ?? securityHref?.replace(/\/security$/, "") ?? "/"}><UserIcon /> My account</Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <form action={logoutAction}>
          <DropdownMenuItem asChild>
            <button type="submit" className="w-full"><LogOutIcon /> Sign out</button>
          </DropdownMenuItem>
        </form>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
