import { NextResponse, type NextRequest } from "next/server"

// Optimistic gate only: real authorisation happens server-side on every request.
export function proxy(request: NextRequest) {
  const hasSession = request.cookies.has("ss_session")
  if (!hasSession) {
    const url = new URL("/login", request.url)
    url.searchParams.set("next", request.nextUrl.pathname)
    return NextResponse.redirect(url)
  }
  return NextResponse.next()
}

export const config = {
  matcher: ["/app/:path*", "/portal/:path*"],
}
