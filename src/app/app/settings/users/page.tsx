import { ShieldCheckIcon, ShieldOffIcon } from "lucide-react"
import { db } from "@/lib/db"
import { requireStaff } from "@/lib/server/auth"
import { formatDateTime } from "@/lib/format"
import { ROLE_LABEL, STAFF_ROLES } from "@/lib/constants"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { StatusBadge } from "@/components/app/status-badge"
import { ActionDialog } from "../../billing/_components/action-dialog"
import { resetUserMfaAction, setUserActiveAction, updateRolesAction } from "../actions"
import { CreateStaffDialog, ResetPasswordDialog, RoleCheckboxes } from "./user-dialogs"

export default async function UsersPage() {
  const me = await requireStaff("OWNER")
  const staff = await db.user.findMany({ where: { roles: { hasSome: STAFF_ROLES } }, orderBy: [{ active: "desc" }, { name: "asc" }] })
  const parents = await db.user.count({ where: { roles: { has: "PARENT" } } })
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">
          Staff accounts and roles. Changing roles or deactivating signs the person out everywhere immediately. Privileged roles should use two-step verification. {parents} parent account(s) are managed by families themselves.
        </p>
        <CreateStaffDialog />
      </div>
      <Card className="py-0">
        <CardContent className="px-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Name</TableHead>
                <TableHead>Roles</TableHead>
                <TableHead>MFA</TableHead>
                <TableHead className="hidden md:table-cell">Last sign-in</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="pr-4 text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {staff.map((u) => {
                const staffRoles = u.roles.filter((r) => STAFF_ROLES.includes(r))
                const privileged = u.roles.some((r) => r === "OWNER" || r === "FINANCE" || r === "SAFEGUARDING_LEAD")
                return (
                  <TableRow key={u.id}>
                    <TableCell className="pl-4">
                      <div className="font-medium">{u.name}{u.id === me.id && <span className="text-muted-foreground"> (you)</span>}</div>
                      <div className="text-xs text-muted-foreground">{u.email}</div>
                    </TableCell>
                    <TableCell><div className="flex flex-wrap gap-1">{staffRoles.map((r) => <Badge key={r} variant="secondary">{ROLE_LABEL[r]}</Badge>)}</div></TableCell>
                    <TableCell>
                      {u.mfaEnabled ? <span className="inline-flex items-center gap-1 text-sm text-success"><ShieldCheckIcon className="size-4" /> On</span>
                        : <span className={`inline-flex items-center gap-1 text-sm ${privileged ? "text-destructive" : "text-muted-foreground"}`}><ShieldOffIcon className="size-4" /> Off{privileged && " — required"}</span>}
                    </TableCell>
                    <TableCell className="hidden md:table-cell">{u.lastLoginAt ? formatDateTime(u.lastLoginAt) : "Never"}</TableCell>
                    <TableCell>
                      {!u.active ? <StatusBadge status="INACTIVE" label="Deactivated" /> : u.lockedUntil && u.lockedUntil > new Date() ? <StatusBadge status="PAUSED" label="Locked" /> : <StatusBadge status="ACTIVE" label="Active" />}
                    </TableCell>
                    <TableCell className="pr-4">
                      <div className="flex flex-wrap justify-end gap-1">
                        <ActionDialog trigger={<Button size="sm" variant="outline">Roles</Button>} title={`Roles for ${u.name}`} description="Saving signs them out so new permissions apply straight away." action={updateRolesAction} submitLabel="Save roles">
                          <input type="hidden" name="userId" value={u.id} />
                          <RoleCheckboxes idPrefix={u.id} selected={staffRoles} />
                        </ActionDialog>
                        {u.mfaEnabled && (
                          <ActionDialog trigger={<Button size="sm" variant="ghost">Reset MFA</Button>} title={`Reset two-step verification for ${u.name}?`} description="Use only if they have lost their device and you have verified their identity." action={resetUserMfaAction} submitLabel="Reset MFA" destructive>
                            <input type="hidden" name="userId" value={u.id} />
                          </ActionDialog>
                        )}
                        <ResetPasswordDialog userId={u.id} name={u.name} />
                        {u.id !== me.id && (
                          <ActionDialog
                            trigger={<Button size="sm" variant={u.active ? "ghost" : "secondary"} className={u.active ? "text-destructive hover:text-destructive" : ""}>{u.active ? "Deactivate" : "Reactivate"}</Button>}
                            title={u.active ? `Deactivate ${u.name}?` : `Reactivate ${u.name}?`}
                            description={u.active ? "They lose access on their next request. Their records and audit history are kept." : "They will be able to sign in again with their existing password."}
                            action={setUserActiveAction}
                            submitLabel={u.active ? "Deactivate" : "Reactivate"}
                            destructive={u.active}
                          >
                            <input type="hidden" name="userId" value={u.id} />
                            <input type="hidden" name="active" value={u.active ? "false" : "true"} />
                          </ActionDialog>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}
