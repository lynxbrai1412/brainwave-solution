import Link from "next/link"
import { Logo } from "@/components/brand/logo"

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-svh lg:grid-cols-2">
      <div className="flex flex-col gap-4 p-6 md:p-10">
        <Link href="/" className="w-fit"><Logo /></Link>
        <div className="flex flex-1 items-center justify-center">
          <div className="w-full max-w-sm">{children}</div>
        </div>
        <p className="text-center text-xs text-muted-foreground">
          Study Sprouts Tutoring · Rochester, Kent · <Link href="/privacy" className="underline underline-offset-2">Privacy</Link>
        </p>
      </div>
      <div className="relative hidden overflow-hidden bg-primary lg:block">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,oklch(0.7_0.12_140/.55),transparent_55%),radial-gradient(circle_at_80%_80%,oklch(0.35_0.06_160/.7),transparent_60%)]" />
        <div className="relative flex h-full flex-col justify-end p-12 text-primary-foreground">
          <blockquote className="max-w-md space-y-3">
            <p className="font-display text-3xl leading-tight">Small groups. Big steps. Every child seen.</p>
            <p className="text-sm text-primary-foreground/80">Face-to-face Phonics, Reading, Maths and English for Reception to Year 6 — never more than four children in a group.</p>
          </blockquote>
        </div>
      </div>
    </div>
  )
}
