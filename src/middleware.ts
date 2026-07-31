import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE_NAME = "session";
// /api/health: probes (Docker HEALTHCHECK, Coolify) carry no session cookie.
const PUBLIC_PATHS = ["/login", "/forbidden", "/api/health"];

/**
 * UX-level gate only: redirects unauthenticated visitors to /login.
 * Real security lives in the service layer (session validation + permission
 * checks) — the middleware cannot reach the database from the edge runtime.
 */
export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const isPublic = PUBLIC_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );
  if (isPublic) return NextResponse.next();

  const hasSessionCookie = request.cookies.has(SESSION_COOKIE_NAME);
  if (!hasSessionCookie) {
    const loginUrl = new URL("/login", request.url);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    // Everything except Next.js internals and static assets.
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
