import { PlusIcon } from "lucide-react"
import { db } from "@/lib/db"
import { requireStaff } from "@/lib/server/auth"
import { MAX_SEATS } from "@/lib/constants"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { ActionDialog } from "../../billing/_components/action-dialog"
import { saveLocationAction, saveRoomAction } from "../actions"

function RoomDialog({ locationId, room }: { locationId: string; room?: { id: string; name: string; capacity: number } }) {
  return (
    <ActionDialog trigger={<Button size="sm" variant={room ? "ghost" : "outline"}>{room ? "Edit" : <><PlusIcon /> Add room</>}</Button>} title={room ? "Edit room" : "Add room"} action={saveRoomAction} submitLabel="Save room">
      <input type="hidden" name="locationId" value={locationId} />
      {room && <input type="hidden" name="roomId" value={room.id} />}
      <Field><FieldLabel htmlFor={`rn-${room?.id ?? locationId}`}>Room name</FieldLabel><Input id={`rn-${room?.id ?? locationId}`} name="name" defaultValue={room?.name} required /></Field>
      <Field>
        <FieldLabel htmlFor={`rc-${room?.id ?? locationId}`}>Child capacity</FieldLabel>
        <Input id={`rc-${room?.id ?? locationId}`} name="capacity" type="number" min={1} max={MAX_SEATS} defaultValue={room?.capacity ?? MAX_SEATS} />
        <FieldDescription>Never more than {MAX_SEATS} — the service cap applies to every session.</FieldDescription>
      </Field>
    </ActionDialog>
  )
}

function LocationDialog({ loc }: { loc?: { id: string; name: string; address: string | null } }) {
  return (
    <ActionDialog trigger={<Button size="sm" variant={loc ? "ghost" : "default"}>{loc ? "Edit" : <><PlusIcon /> Add location</>}</Button>} title={loc ? "Edit location" : "Add location"} description="Exact addresses are only shared with booked families, never shown publicly." action={saveLocationAction} submitLabel="Save">
      {loc && <input type="hidden" name="locationId" value={loc.id} />}
      <Field><FieldLabel htmlFor={`ln-${loc?.id ?? "new"}`}>Name</FieldLabel><Input id={`ln-${loc?.id ?? "new"}`} name="name" defaultValue={loc?.name} required /></Field>
      <Field><FieldLabel htmlFor={`la-${loc?.id ?? "new"}`}>Address</FieldLabel><Input id={`la-${loc?.id ?? "new"}`} name="address" defaultValue={loc?.address ?? ""} /></Field>
    </ActionDialog>
  )
}

export default async function LocationsPage() {
  await requireStaff("OWNER")
  const locations = await db.location.findMany({ include: { rooms: { include: { _count: { select: { groups: true } } } }, _count: { select: { groups: true } } }, orderBy: { createdAt: "asc" } })
  return (
    <div className="max-w-4xl space-y-4">
      <div className="flex justify-end"><LocationDialog /></div>
      {locations.map((l) => (
        <Card key={l.id}>
          <CardHeader className="flex flex-row items-start justify-between">
            <div><CardTitle className="text-base">{l.name}</CardTitle><CardDescription>{l.address ?? "No address"} · {l._count.groups} group(s)</CardDescription></div>
            <div className="flex gap-1"><LocationDialog loc={l} /><RoomDialog locationId={l.id} /></div>
          </CardHeader>
          <CardContent className="space-y-2">
            {l.rooms.map((r) => (
              <div key={r.id} className="flex items-center justify-between rounded-md border p-3 text-sm">
                <span><span className="font-medium">{r.name}</span> <span className="text-muted-foreground">· up to {r.capacity} children · {r._count.groups} group(s)</span></span>
                <RoomDialog locationId={l.id} room={r} />
              </div>
            ))}
            {!l.rooms.length && <p className="text-sm text-muted-foreground">No rooms yet.</p>}
          </CardContent>
        </Card>
      ))}
    </div>
  )
}
