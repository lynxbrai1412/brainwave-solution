import Link from "next/link"
import { redirect } from "next/navigation"
import { getCurrentUser } from "@/lib/server/auth"
import { LoginForm } from "./login-form"

export const metadata = { title: "Sign in" }

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; reset?: string }> }) {
  const user = await getCurrentUser()
  if (user) redirect(user.isStaff ? "/app" : "/portal")
  const sp = await searchParams
  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold">Welcome back</h1>
        <p className="text-sm text-muted-foreground">Sign in to your Study Sprouts account.</p>
      </div>
      {sp.reset && <p className="rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm text-success">Password updated — please sign in.</p>}
      <LoginForm next={sp.next} />
      <p className="text-center text-sm text-muted-foreground">
        New family? <Link href="/register" className="font-medium text-primary underline-offset-4 hover:underline">Create an account</Link>
        {" · "}
        <Link href="/book-trial" className="font-medium text-primary underline-offset-4 hover:underline">Book a £10 trial</Link>
      </p>
    </div>
  )
}
