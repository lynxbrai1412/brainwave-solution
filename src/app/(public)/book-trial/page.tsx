import { ShieldCheckIcon, UsersIcon, HeartHandshakeIcon } from "lucide-react"
import { currentPrice } from "@/lib/server/pricing"
import { getSettings } from "@/lib/server/settings"
import { formatGBP } from "@/lib/format"
import { TrialWizardLoader } from "./trial-wizard-loader"

export const metadata = { title: "Book a £10 trial" }

export default async function BookTrialPage() {
  const [price, settings] = await Promise.all([currentPrice("TRIAL"), getSettings()])
  return (
    <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-[1fr_320px]">
      <div className="min-w-0 space-y-8">
        <div className="space-y-2">
          <p className="text-sm font-medium uppercase tracking-wider text-primary">Trial session</p>
          <h1 className="font-display text-3xl font-semibold sm:text-4xl">Book a {formatGBP(price.amountPence)} trial</h1>
          <p className="text-muted-foreground">Four quick steps. You&apos;ll see the full details before you pay.</p>
        </div>
        <TrialWizardLoader priceText={formatGBP(price.amountPence)} holdMinutes={settings.trialHoldMinutes} />
      </div>
      <aside className="space-y-4 lg:pt-24">
        {[
          { icon: HeartHandshakeIcon, t: "No obligation", d: "A one-off session. Nothing renews automatically and you decide what happens next." },
          { icon: UsersIcon, t: "Never more than four", d: "Your child joins a small, calm group with plenty of attention." },
          { icon: ShieldCheckIcon, t: "Safe collection", d: "We only release children to adults you have authorised." },
        ].map((f) => (
          <div key={f.t} className="flex gap-3 rounded-2xl border bg-card p-4">
            <div className="h-fit rounded-lg bg-primary/10 p-2 text-primary"><f.icon className="size-4" /></div>
            <div>
              <p className="text-sm font-medium">{f.t}</p>
              <p className="text-sm text-muted-foreground">{f.d}</p>
            </div>
          </div>
        ))}
      </aside>
    </div>
  )
}
