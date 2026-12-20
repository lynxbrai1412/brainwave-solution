import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Logo } from "@/components/brand/logo"
import { ThemeToggle } from "@/components/app/theme-toggle"
import { MobileNav } from "./_components/mobile-nav"

const LINKS = [
  { href: "/#how-it-works", label: "How it works" },
  { href: "/#subjects", label: "Subjects" },
  { href: "/#prices", label: "Prices" },
  { href: "/#faq", label: "FAQ" },
]

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:shadow">
        Skip to content
      </a>
      <header className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/65">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 sm:px-6">
          <Link href="/" className="rounded-md focus-visible:ring-2 focus-visible:ring-ring" aria-label="Study Sprouts home">
            <Logo />
          </Link>
          <nav className="ml-6 hidden items-center gap-1 md:flex" aria-label="Main">
            {LINKS.map((l) => (
              <Link key={l.href} href={l.href} className="rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">
                {l.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <ThemeToggle />
            <Button asChild variant="ghost" className="hidden md:inline-flex"><Link href="/login">Sign in</Link></Button>
            <Button asChild className="hidden sm:inline-flex"><Link href="/book-trial">Book a £10 trial</Link></Button>
            <MobileNav links={LINKS} />
          </div>
        </div>
      </header>
      <main id="main" className="flex-1">{children}</main>
      <footer className="border-t bg-muted/40">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-4">
          <div className="space-y-3 md:col-span-2">
            <Logo />
            <p className="max-w-sm text-sm text-muted-foreground">
              Face-to-face, workbook-led small-group tuition in Phonics, Reading, Maths and English for Reception to Year 6 in Rochester, Kent.
            </p>
          </div>
          <div className="space-y-2 text-sm">
            <p className="font-medium">Families</p>
            <ul className="space-y-1.5 text-muted-foreground">
              <li><Link className="hover:text-foreground" href="/book-trial">Book a trial</Link></li>
              <li><Link className="hover:text-foreground" href="/enquire">Make an enquiry</Link></li>
              <li><Link className="hover:text-foreground" href="/login">Parent sign in</Link></li>
              <li><Link className="hover:text-foreground" href="/register">Create an account</Link></li>
            </ul>
          </div>
          <div className="space-y-2 text-sm">
            <p className="font-medium">Information</p>
            <ul className="space-y-1.5 text-muted-foreground">
              <li><Link className="hover:text-foreground" href="/privacy">Privacy notice</Link></li>
              <li><Link className="hover:text-foreground" href="/terms">Terms of tuition</Link></li>
            </ul>
          </div>
        </div>
        <div className="border-t">
          <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <p>© {new Date().getFullYear()} Study Sprouts Tutoring · Rochester, Kent</p>
            <p>Worried a child is in immediate danger? Call 999. For other concerns, contact Medway Council children&apos;s services.</p>
          </div>
        </div>
      </footer>
    </div>
  )
}
