import Link from "next/link"
import { ShieldCheckIcon, ShieldAlertIcon } from "lucide-react"
import { db } from "@/lib/db"
import { requireStaff } from "@/lib/server/auth"
import { ROLE_LABEL } from "@/lib/constants"
import { formatDateTime } from "@/lib/format"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { PasswordForm, ProfileForm } from "./forms"

export const metadata = { title: "My account" }

export default async function AccountPage() {
  const user = await requireStaff()
  const row = await db.user.findUniqueOrThrow({ where: { id: user.id }, select: { name: true, email: true, lastLoginAt: true, mfaEnabled: true } })
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {!row.mfaEnabled && (
        <Alert className="lg:col-span-2">
          <ShieldAlertIcon />
          <AlertTitle>Two-step verification is off</AlertTitle>
          <AlertDescription>
            <p>Staff accounts can see children&apos;s records. Protect yours with an authenticator app.</p>
            <Button asChild size="sm" className="mt-2"><Link href="/app/account/security">Set it up</Link></Button>
          </AlertDescription>
        </Alert>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Profile</CardTitle>
          <CardDescription>
            <span className="flex flex-wrap items-center gap-1.5">
              {user.roles.map((r) => <Badge key={r} variant="secondary">{ROLE_LABEL[r] ?? r}</Badge>)}
              {row.mfaEnabled && <Badge variant="outline" className="gap-1"><ShieldCheckIcon className="size-3" /> 2-step on</Badge>}
            </span>
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <ProfileForm name={row.name} email={row.email} />
          {row.lastLoginAt && <p className="text-xs text-muted-foreground">Last sign-in {formatDateTime(row.lastLoginAt)}</p>}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Change password</CardTitle>
          <CardDescription>Changing your password signs you out on every other device.</CardDescription>
        </CardHeader>
        <CardContent><PasswordForm /></CardContent>
      </Card>
    </div>
  )
}
