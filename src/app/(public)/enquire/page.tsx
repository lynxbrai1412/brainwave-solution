import { EnquiryForm } from "./enquiry-form"

export const metadata = { title: "Make an enquiry" }

export default function EnquirePage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
      <div className="mb-8 space-y-2">
        <p className="text-sm font-medium uppercase tracking-wider text-primary">Enquiry</p>
        <h1 className="font-display text-3xl font-semibold sm:text-4xl">Tell us about your child</h1>
        <p className="text-muted-foreground">A quick, no-commitment enquiry. We&apos;ll get back to you within two working days.</p>
      </div>
      <EnquiryForm />
    </div>
  )
}
