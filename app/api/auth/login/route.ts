import { NextResponse } from "next/server";
import {
  checkLoginRateLimit,
  createAuthenticatedResponse,
  hasTrustedOrigin,
  registerFailedLogin,
  registerSuccessfulLogin,
  validateOwnerPassword,
} from "@/lib/auth";

export async function POST(request: Request) {
  if (!hasTrustedOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const retryAfter = checkLoginRateLimit(request);

  if (retryAfter > 0) {
    return NextResponse.json(
      { error: "Too many login attempts. Please try again later." },
      { status: 429, headers: { "Retry-After": String(retryAfter) } },
    );
  }

  try {
    const payload = (await request.json()) as { password?: unknown };

    if (!validateOwnerPassword(payload.password)) {
      registerFailedLogin(request);
      return NextResponse.json({ error: "Invalid password." }, { status: 401 });
    }

    registerSuccessfulLogin(request);
    return createAuthenticatedResponse();
  } catch {
    return NextResponse.json({ error: "Unable to sign in." }, { status: 400 });
  }
}
