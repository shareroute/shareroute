import { NextResponse, type NextRequest } from "next/server";
import { isBlocked } from "@/lib/geo";

// Next 16 name for middleware. Vercel sets x-vercel-ip-country on every request.
export async function proxy(req: NextRequest) {
  if (await isBlocked(req.headers)) {
    return NextResponse.rewrite(new URL("/blocked", req.url), { status: 451 });
  }
  return NextResponse.next();
}

export const config = { matcher: ["/((?!_next/|favicon.ico).*)"] };
