export const dynamic = "force-dynamic"

import { PolicyPage } from "../_components/policy-page"

export const metadata = { title: "Terms of tuition" }

export default function TermsPage() {
  return <PolicyPage type="TERMS" />
}
