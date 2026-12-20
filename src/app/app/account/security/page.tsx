import QRCode from "qrcode"
import { ShieldCheckIcon } from "lucide-react"
import { db } from "@/lib/db"
import { requireStaff } from "@/lib/server/auth"
import { otpauthUrl } from "@/lib/server/totp"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { readPendingEnrolment } from "../_lib/enrolment"
import { CancelEnrolment, ConfirmEnrolmentForm, DisableMfaForm, StartEnrolment } from "./mfa-forms"

export const metadata = { title: "Two-step verification" }

export default async function SecurityPage() {
  const user = await requireStaff()
  const row = await db.user.findUniqueOrThrow({ where: { id: user.id }, select: { mfaEnabled: true, email: true } })

  if (row.mfaEnabled) {
    return (
      <Card className="max-w-xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><ShieldCheckIcon className="size-5 text-emerald-600" /> Two-step verification is on</CardTitle>
          <CardDescription>You&apos;ll be asked for a 6-digit code from your authenticator app each time you sign in.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">To turn it off, enter a current code. Lost your device? Ask the owner to reset two-step verification for you.</p>
          <DisableMfaForm />
        </CardContent>
      </Card>
    )
  }

  const pending = await readPendingEnrolment(user.id)
  if (!pending) {
    return (
      <Card className="max-w-xl">
        <CardHeader>
          <CardTitle>Protect your account <Badge variant="outline" className="ml-1 align-middle">Off</Badge></CardTitle>
          <CardDescription>Use an authenticator app such as Google Authenticator, Microsoft Authenticator or 1Password.</CardDescription>
        </CardHeader>
        <CardContent><StartEnrolment /></CardContent>
      </Card>
    )
  }

  const url = otpauthUrl(pending, row.email)
  const qr = await QRCode.toDataURL(url, { margin: 1, width: 220 })
  const grouped = pending.match(/.{1,4}/g)?.join(" ") ?? pending
  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle>Scan and confirm</CardTitle>
        <CardDescription>This setup expires in 10 minutes. Nothing is saved until you confirm a code.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6 sm:grid-cols-[auto_1fr]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={qr} alt="QR code for your authenticator app" width={220} height={220} className="rounded-lg border bg-white p-2" />
        <div className="space-y-4">
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            <li>Open your authenticator app and add an account.</li>
            <li>Scan the QR code, or type the key below.</li>
            <li>Enter the 6-digit code the app shows.</li>
          </ol>
          <div>
            <p className="text-xs font-medium text-muted-foreground">Manual key</p>
            <code className="mt-1 block rounded-md bg-muted px-3 py-2 font-mono text-sm tracking-wider break-all select-all">{grouped}</code>
          </div>
          <ConfirmEnrolmentForm />
          <CancelEnrolment />
        </div>
      </CardContent>
    </Card>
  )
}
