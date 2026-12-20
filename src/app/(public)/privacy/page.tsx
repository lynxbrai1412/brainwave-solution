export const dynamic = "force-dynamic"

import { PolicyPage } from "../_components/policy-page"

export const metadata = { title: "Privacy notice" }

export default function PrivacyPage() {
  return <PolicyPage type="PRIVACY" />
}
