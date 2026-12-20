import { PhoneCallIcon } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"

export function EmergencyCard() {
  return (
    <Alert className="border-destructive/30 bg-destructive/5">
      <PhoneCallIcon className="text-destructive" />
      <AlertTitle className="text-destructive">If a child is in immediate danger, call 999.</AlertTitle>
      <AlertDescription className="space-y-1">
        <p>
          For concerns about a child in Medway, contact Medway Council children&apos;s services using the current council guidance:{" "}
          <a className="font-medium underline" href="https://www.medway.gov.uk/info/200170/children_and_families/600/concerned_about_a_child" target="_blank" rel="noreferrer">
            Medway Council — concerned about a child
          </a>.
        </p>
        <p>This app records actions; it never delays or replaces a direct referral. Follow the written safeguarding procedure.</p>
      </AlertDescription>
    </Alert>
  )
}
