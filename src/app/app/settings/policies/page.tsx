import { PlusIcon } from "lucide-react"
import { db } from "@/lib/db"
import { requireStaff } from "@/lib/server/auth"
import { formatDate } from "@/lib/format"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { Card, CardContent } from "@/components/ui/card"
import { Field, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { StatusBadge } from "@/components/app/status-badge"
import { ActionDialog } from "../../billing/_components/action-dialog"
import { publishPolicyAction } from "../actions"

const TYPE_LABEL: Record<string, string> = { TERMS: "Terms & conditions", PRIVACY: "Privacy notice", MARKETING: "Marketing consent", IMAGE_USE: "Image use consent", DIGITAL_ACCESS: "Learner digital access", DATA_SHARING: "Data sharing" }

export default async function PoliciesPage() {
  await requireStaff("OWNER")
  const policies = await db.policyVersion.findMany({ orderBy: [{ type: "asc" }, { effectiveAt: "desc" }], include: { _count: { select: { consents: true } } } })
  return (
    <div className="max-w-4xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">Versioned policy text. Each consent records the exact version accepted. Publishing a new version keeps the history; have terms and privacy wording reviewed by an adviser before publishing.</p>
        <ActionDialog wide trigger={<Button><PlusIcon /> Publish new version</Button>} title="Publish a policy version" action={publishPolicyAction} submitLabel="Publish">
          <div className="grid grid-cols-2 gap-3">
            <Field>
              <FieldLabel htmlFor="pv-t">Policy</FieldLabel>
              <Select name="type" defaultValue="TERMS">
                <SelectTrigger id="pv-t"><SelectValue /></SelectTrigger>
                <SelectContent>{Object.entries(TYPE_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <Field><FieldLabel htmlFor="pv-v">Version</FieldLabel><Input id="pv-v" name="version" placeholder="1.1" required /></Field>
          </div>
          <Field><FieldLabel htmlFor="pv-title">Title</FieldLabel><Input id="pv-title" name="title" required /></Field>
          <Field><FieldLabel htmlFor="pv-b">Full text</FieldLabel><Textarea id="pv-b" name="body" rows={10} required /></Field>
        </ActionDialog>
      </div>
      <Card className="py-2">
        <CardContent>
          <Accordion type="multiple">
            {policies.map((p) => (
              <AccordionItem key={p.id} value={p.id}>
                <AccordionTrigger>
                  <span className="flex flex-1 flex-wrap items-center gap-2 text-left">
                    <span className="font-medium">{TYPE_LABEL[p.type] ?? p.type}</span>
                    <span className="text-muted-foreground">v{p.version} · {formatDate(p.effectiveAt)} · {p._count.consents} acceptance(s)</span>
                    <StatusBadge status={p.isCurrent ? "ACTIVE" : "CLOSED"} label={p.isCurrent ? "Current" : "Superseded"} />
                  </span>
                </AccordionTrigger>
                <AccordionContent>
                  <h3 className="mb-2 font-medium">{p.title}</h3>
                  <p className="whitespace-pre-wrap text-sm text-muted-foreground">{p.body}</p>
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </CardContent>
      </Card>
    </div>
  )
}
