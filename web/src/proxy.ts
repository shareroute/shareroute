import { NextResponse, type NextRequest } from "next/server";

// Next 16 name for middleware. Vercel sets x-vercel-ip-country on every request.
export function proxy(req: NextRequest) {
  if (req.headers.get("x-vercel-ip-country") === "US") {
    return NextResponse.rewrite(new URL("/blocked", req.url), { status: 451 });
  }
  return NextResponse.next();
}

export const config = { matcher: ["/((?!_next/|favicon.ico).*)"] };
